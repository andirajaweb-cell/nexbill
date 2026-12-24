import { db } from "@/db/client";
import {
  busiestHour,
  emptyWeekHourGrid,
  occupancyPct,
  openMinutesFromShifts,
  periodMinutes,
  slotHoursInPeriod,
  spreadSessionMinutes,
  summarizeZones,
  topSlots,
  weekHourOccupancy,
} from "./occupancy";
import { orders, orderItems, payments, rentalSessions, rentalUnits, products, stockMovements, customers, membershipTiers, recipes, shifts, fixedAssets } from "@/db/schema";
import { and, eq, inArray, isNotNull, isNull, lte, gte, ne, or, sql, type SQL } from "drizzle-orm";
import { paybackPct } from "@/lib/assets/pc-assets";
import { computeItemCogs } from "@/lib/accounting/postings";
import { computeProfitLoss } from "@/lib/accounting/reports";
import { OUTLET_UTC_OFFSET_MS, outletDateYmd } from "@/lib/time/outlet-time";
import { allocateByDay, billedMinutesInRange, overlapShare, splitIntervalByDay } from "@/lib/rental/day-split";

/*
 * Laporan operasional (Laporan & Analitik). Aturan yang dipakai SAMA dengan Transaction Center dan
 * jurnal penjualan, supaya angka di sini bisa dicocokkan dengan Transaksi dan Accounting:
 *
 *  - Tanggal = Business Date order (COALESCE(business_date, created_at)) — tanggal yang dipakai
 *    postSalesJournal untuk jurnal pendapatannya. Dulu memakai created_at (jam sesi DIMULAI), jadi
 *    sesi yang lewat tengah malam jatuh di hari berbeda dengan Laba Rugi.
 *  - Order yang diakui = "paid" DAN "partial" (sisanya dicatat sebagai piutang, pendapatannya sudah
 *    masuk jurnal). Dulu hanya "paid", jadi penjualan yang belum lunas hilang dari laporan padahal
 *    ada di Laba Rugi.
 *  - Item yang di-void (kitchen_status = cancelled) tidak dihitung — sama dengan tagihan & jurnal.
 *  - from/to sudah dinormalkan ke batas hari WIB oleh route (lib/reports/range.ts).
 */

const businessDate = sql`COALESCE(${orders.businessDate}, ${orders.createdAt})`;
const RECOGNIZED_STATUSES = ["paid", "partial"] as const;

function rangeConditions(column: SQL | unknown, from?: string, to?: string): SQL[] {
  const conditions: SQL[] = [];
  if (from) conditions.push(sql`${column} >= ${from}`);
  if (to) conditions.push(sql`${column} <= ${to}`);
  return conditions;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Pendapatan RENTAL yang diakui per tanggal WIB, dengan sesi lintas tengah malam DIBAGI PER MENIT
 * (lib/rental/day-split.ts allocateByDay) — SAMA PERSIS dengan jurnal Laba Rugi (postCrossDayRentalSplit)
 * dan Transaction Center. Dulu Laporan Penjualan menaruh seluruh total order rental di satu hari
 * (Business Date), sehingga pada periode harian (Hari Ini/Kemarin) yang memotong sesi, angkanya beda
 * dengan Pusat Transaksi & Laba Rugi. Diperbaiki 2026-12-24.
 *
 * Kunci: fetch sesi yang OVERLAP [from,to] (startedAt<=to AND endedAt>=from), bukan hanya yang Business
 * Date-nya di dalam periode — supaya porsi "kemarin" dari sesi yang selesai "hari ini" tetap muncul saat
 * melihat "Kemarin". Hanya porsi tanggal di dalam [from,to] yang dihitung. Order non-rental (F&B/produk,
 * instan) tidak lewat sini — ditangani pemanggil (penuh di Business Date).
 */
async function rentalRevenueByDay(outletId: string, from?: string, to?: string): Promise<Map<string, number>> {
  const endedExpr = sql`COALESCE(${rentalSessions.endedAt}, ${rentalSessions.startedAt})`;
  const overlap: SQL[] = [];
  if (from) overlap.push(sql`${endedExpr} >= ${from}`);
  if (to) overlap.push(sql`${rentalSessions.startedAt} <= ${to}`);
  const sessions = await db
    .select({ id: rentalSessions.id, startedAt: rentalSessions.startedAt, endedAt: rentalSessions.endedAt })
    .from(rentalSessions)
    .where(and(eq(rentalSessions.outletId, outletId), eq(rentalSessions.status, "finished"), ...overlap));
  const byDay = new Map<string, number>();
  if (!sessions.length) return byDay;
  const sessById = new Map(sessions.map((x) => [x.id, x]));
  const ord = await db
    .select({ id: orders.id, total: orders.total, businessDate: orders.businessDate, createdAt: orders.createdAt, rentalSessionId: orders.rentalSessionId })
    .from(orders)
    .where(and(eq(orders.outletId, outletId), inArray(orders.status, [...RECOGNIZED_STATUSES]), inArray(orders.rentalSessionId, sessions.map((x) => x.id))));
  const fromDay = from ? outletDateYmd(new Date(from)) : null;
  const toDay = to ? outletDateYmd(new Date(to)) : null;
  const add = (day: string, amount: number) => {
    if (amount === 0) return;
    if (fromDay && day < fromDay) return;
    if (toDay && day > toDay) return;
    byDay.set(day, round2((byDay.get(day) ?? 0) + amount));
  };
  for (const o of ord) {
    const total = o.total ?? 0;
    const bizDay = outletDateYmd(new Date(o.businessDate ?? o.createdAt));
    const sess = o.rentalSessionId ? sessById.get(o.rentalSessionId) : null;
    if (!sess?.endedAt) {
      add(bizDay, total); // tanpa sesi/akhir sesi → perilaku lama (penuh di Business Date)
      continue;
    }
    // Sama dengan Laba Rugi: potong di Business Date bila sesi (anehnya) selesai sesudahnya.
    const end = Date.parse(sess.endedAt) <= Date.parse(o.businessDate ?? o.createdAt) ? sess.endedAt : (o.businessDate ?? o.createdAt);
    const parts = splitIntervalByDay(sess.startedAt, end);
    if (parts.length < 2) {
      add(bizDay, total); // satu hari saja — tak perlu dibagi
      continue;
    }
    for (const a of allocateByDay(total, parts)) add(a.day, a.amount);
  }
  return byDay;
}

async function recognizedOrders(outletId: string, from?: string, to?: string, extra: SQL[] = []) {
  return db
    .select()
    .from(orders)
    .where(and(eq(orders.outletId, outletId), inArray(orders.status, [...RECOGNIZED_STATUSES]), ...rangeConditions(businessDate, from, to), ...extra));
}

/**
 * Pendapatan diakui per hari (kalender WIB atas Business Date) — aturan yang sama dengan Laporan
 * Penjualan. Dipakai AI Insights (tren/forecast/anomali) supaya angkanya cocok dengan Laporan.
 */
export async function dailyRecognizedRevenue(outletId: string, from?: string, to?: string): Promise<Map<string, number>> {
  const rows = await db
    .select({ total: orders.total, businessDate: orders.businessDate, createdAt: orders.createdAt, rentalSessionId: orders.rentalSessionId })
    .from(orders)
    .where(and(eq(orders.outletId, outletId), inArray(orders.status, [...RECOGNIZED_STATUSES]), ...rangeConditions(businessDate, from, to)));
  const map = new Map<string, number>();
  // Non-rental (instan) tetap penuh di Business Date; rental dibagi per menit (sama dengan Laba Rugi).
  for (const o of rows) {
    if (o.rentalSessionId) continue;
    const day = outletDateYmd(new Date(o.businessDate ?? o.createdAt));
    map.set(day, (map.get(day) ?? 0) + (o.total ?? 0));
  }
  for (const [day, amount] of await rentalRevenueByDay(outletId, from, to)) {
    map.set(day, round2((map.get(day) ?? 0) + amount));
  }
  return map;
}

const REVENUE_GROUP_LABEL: Record<string, string> = {
  "41": "Rental PS",
  "42": "F&B",
  "43": "Produk / merchandise",
  "44": "PPOB (fee admin)",
  "45": "Pendapatan member",
  "46": "Pendapatan operasional lain (booking fee, service charge, pembulatan)",
  "48": "Home Rental",
  "49": "Diskon & retur penjualan",
};

/** Sales report: revenue by day, by category (rental vs POS/F&B), by payment method, plus discount/tax/service-charge totals — and the same period's revenue in Accounting for reconciliation. */
export async function computeSalesReport(outletId: string, from?: string, to?: string) {
  const [recognized, pl] = await Promise.all([recognizedOrders(outletId, from, to), computeProfitLoss(outletId, from, to)]);

  // Pendapatan rental diakui per menit (sesi lintas tengah malam dibagi ke tiap tanggal) — sama dengan
  // Laba Rugi & Pusat Transaksi. POS/F&B (instan) tetap penuh di Business Date.
  const rentalByDay = await rentalRevenueByDay(outletId, from, to);
  const revenueRental = round2([...rentalByDay.values()].reduce((s, v) => s + v, 0));
  const revenuePos = recognized.filter((o) => !o.rentalSessionId).reduce((s, o) => s + o.total, 0);
  const totalDiscount = recognized.reduce((s, o) => s + o.discount, 0);
  const totalTax = recognized.reduce((s, o) => s + o.tax, 0);
  const totalServiceCharge = recognized.reduce((s, o) => s + o.serviceCharge, 0);
  const partial = recognized.filter((o) => o.status === "partial");

  const byDayMap = new Map<string, { rental: number; pos: number }>();
  // POS/F&B penuh di Business Date WIB; rental diambil dari pembagian per menit (rentalByDay).
  for (const o of recognized) {
    if (o.rentalSessionId) continue;
    const day = outletDateYmd(new Date(o.businessDate ?? o.createdAt));
    const cur = byDayMap.get(day) ?? { rental: 0, pos: 0 };
    cur.pos += o.total;
    byDayMap.set(day, cur);
  }
  for (const [day, amount] of rentalByDay) {
    const cur = byDayMap.get(day) ?? { rental: 0, pos: 0 };
    cur.rental = round2(cur.rental + amount);
    byDayMap.set(day, cur);
  }
  const byDay = Array.from(byDayMap.entries())
    .map(([date, v]) => ({ date, rental: v.rental, pos: v.pos, total: v.rental + v.pos }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const orderIds = recognized.map((o) => o.id);
  const paidPayments = orderIds.length ? await db.select().from(payments).where(and(inArray(payments.orderId, orderIds), eq(payments.status, "success"))) : [];
  const byMethodMap = new Map<string, number>();
  for (const p of paidPayments) byMethodMap.set(p.method, (byMethodMap.get(p.method) ?? 0) + p.amount);
  const byPaymentMethod = Array.from(byMethodMap.entries()).map(([method, amount]) => ({ method, amount })).sort((a, b) => b.amount - a.amount);
  const totalPaid = paidPayments.reduce((s, p) => s + p.amount, 0);

  // Accounting side for the same period (Laba Rugi): operating revenue per COA group + other income.
  const groups = new Map<string, number>();
  for (const r of pl.revenue) {
    if (!r.isPostingAllowed || r.code.startsWith("47") || r.code.startsWith("7")) continue;
    const g = r.code.slice(0, 2);
    groups.set(g, (groups.get(g) ?? 0) + r.balance);
  }
  const accountingGroups = [...groups.entries()]
    .filter(([, amount]) => Math.round(amount) !== 0)
    .map(([group, amount]) => ({ group: `${group}xx`, label: REVENUE_GROUP_LABEL[group] ?? `Pendapatan ${group}xx`, amount }))
    .sort((a, b) => a.group.localeCompare(b.group));

  return {
    from,
    to,
    ordersCount: recognized.length,
    partialCount: partial.length,
    receivableFromPartial: partial.reduce((s, o) => s + Math.max(0, o.total - paidPayments.filter((p) => p.orderId === o.id).reduce((x, p) => x + p.amount, 0)), 0),
    revenueRental,
    revenuePos,
    totalRevenue: revenueRental + revenuePos,
    totalPaid,
    totalDiscount,
    totalTax,
    totalServiceCharge,
    byDay,
    byPaymentMethod,
    accounting: {
      operatingRevenue: pl.netRevenue,
      otherIncome: pl.otherIncome,
      groups: accountingGroups,
    },
  };
}

/** Rental report: per-unit revenue/session-count/avg-duration + overall utilization for a period. */
/**
 * `kind`: "console" = unit PlayStation/konsol saja (tab Rental), "pc" = seat PC gaming saja (tab PC Gaming,
 * termasuk seat yang belum dipakai sama sekali, okupansi, dan ringkasan per zona), kosong = semua unit.
 */
function peakHoursOf(heat: number[][], slots: number[][], seats: number) {
  const occupancy = weekHourOccupancy(heat, slots, Math.max(1, seats));
  return { occupancy, top: topSlots(occupancy, 5) };
}

export async function computeRentalReport(outletId: string, from?: string, to?: string, kind?: "console" | "pc") {
  const allUnits = await db.select().from(rentalUnits).where(eq(rentalUnits.outletId, outletId));
  const units = kind ? allUnits.filter((u) => (kind === "pc" ? u.unitKind === "pc" : u.unitKind !== "pc")) : allUnits;
  const kindUnitIds = new Set(units.map((u) => u.id));
  // Jumlah sesi dihitung di hari sesi SELESAI (Business Date order-nya). Menit & pendapatan sesi yang
  // melewati tengah malam dibagi per menit ke tiap tanggal (lib/rental/day-split.ts) — sama dengan
  // Transaction Center dan jurnal Laba Rugi. Sesi yang tagihannya dibatalkan tidak dihitung.
  const endedExpr = sql`COALESCE(${rentalSessions.endedAt}, ${rentalSessions.startedAt})`;
  const overlapConds: SQL[] = [];
  if (from) overlapConds.push(sql`${endedExpr} >= ${from}`);
  if (to) overlapConds.push(sql`${rentalSessions.startedAt} <= ${to}`);
  const sessionsAll = await db
    .select()
    .from(rentalSessions)
    .where(and(eq(rentalSessions.outletId, outletId), eq(rentalSessions.status, "finished"), ...overlapConds));
  const sessionIds = sessionsAll.map((s) => s.id);
  const cancelledSessionIds = new Set(
    sessionIds.length
      ? (await db.select({ id: orders.rentalSessionId }).from(orders).where(and(inArray(orders.rentalSessionId, sessionIds), eq(orders.status, "cancelled")))).map((o) => o.id)
      : []
  );
  const sessions = sessionsAll.filter((s) => !cancelledSessionIds.has(s.id) && (!kind || kindUnitIds.has(s.rentalUnitId)));

  const unitById = new Map(units.map((u) => [u.id, u]));
  const perUnitMap = new Map<string, { unitName: string; consoleType: string; sessionsCount: number; revenue: number; totalMinutes: number; endedMinutes: number }>();
  const minutesOf = (s: (typeof sessions)[number]) => {
    const start = new Date(s.startedAt).getTime();
    const end = s.endedAt ? new Date(s.endedAt).getTime() : start;
    return Math.max(0, (end - start - s.accumulatedPauseMs) / 60000);
  };
  const endIso = (s: (typeof sessions)[number]) => s.endedAt ?? s.startedAt;
  const endsInRange = (s: (typeof sessions)[number]) => (!from || endIso(s) >= from) && (!to || endIso(s) <= to);
  /** Menit tagihan sesi yang jatuh di periode ini (sesi lintas tengah malam dibagi per menit). */
  const minutesIn = (s: (typeof sessions)[number]) => (s.endedAt ? billedMinutesInRange(s.startedAt, s.endedAt, s.accumulatedPauseMs, from, to) : 0);
  const shareIn = (s: (typeof sessions)[number]) => (s.endedAt ? overlapShare(s.startedAt, s.endedAt, from, to) : endsInRange(s) ? 1 : 0);

  let totalRevenue = 0;
  let totalSessions = 0;
  let totalMinutes = 0;
  let endedMinutes = 0;
  // Laporan PC: jam sibuk (hari × jam lokal) seluruh seat + jam tersibuk per seat.
  const nowMs = Date.now();
  const lo = from ? Date.parse(from) : Number.NEGATIVE_INFINITY;
  const hi = Math.min(to ? Date.parse(to) : nowMs, nowMs);
  const heat = emptyWeekHourGrid();
  const hourlyByUnit = new Map<string, number[]>();
  for (const s of sessions) {
    const share = shareIn(s);
    const ended = endsInRange(s);
    if (share <= 0 && !ended) continue;
    if (kind === "pc" && s.endedAt) {
      const hourly = hourlyByUnit.get(s.rentalUnitId) ?? new Array<number>(24).fill(0);
      spreadSessionMinutes(heat, s.startedAt, s.endedAt, s.accumulatedPauseMs, lo, hi, OUTLET_UTC_OFFSET_MS, hourly);
      hourlyByUnit.set(s.rentalUnitId, hourly);
    }
    const unit = unitById.get(s.rentalUnitId);
    const cur = perUnitMap.get(s.rentalUnitId) ?? { unitName: unit?.name ?? "?", consoleType: unit?.consoleType ?? "?", sessionsCount: 0, revenue: 0, totalMinutes: 0, endedMinutes: 0 };
    const revenue = (s.totalAmount ?? 0) * share;
    const minutes = minutesIn(s);
    cur.revenue += revenue;
    cur.totalMinutes += minutes;
    totalRevenue += revenue;
    totalMinutes += minutes;
    if (ended) {
      cur.sessionsCount += 1;
      cur.endedMinutes += minutesOf(s);
      totalSessions += 1;
      endedMinutes += minutesOf(s);
    }
    perUnitMap.set(s.rentalUnitId, cur);
  }

  // Laporan PC: seat aktif yang belum dipakai sama sekali tetap ditampilkan (okupansi 0%) — justru itu
  // yang perlu dilihat pemilik warnet.
  if (kind === "pc") {
    for (const u of units) {
      if (u.isActive === false || perUnitMap.has(u.id)) continue;
      perUnitMap.set(u.id, { unitName: u.name, consoleType: u.consoleType, sessionsCount: 0, revenue: 0, totalMinutes: 0, endedMinutes: 0 });
    }
  }
  const periodMin = periodMinutes(from, to, nowMs);
  // Jam buka = gabungan shift kasir di periode ini (lib/reports/occupancy.ts) — hanya laporan PC.
  let openMin: number | null = null;
  if (kind === "pc" && from && to) {
    const shiftRows = await db
      .select({ openedAt: shifts.openedAt, closedAt: shifts.closedAt })
      .from(shifts)
      .where(and(eq(shifts.outletId, outletId), lte(shifts.openedAt, to), or(isNull(shifts.closedAt), gte(shifts.closedAt, from))));
    openMin = openMinutesFromShifts(shiftRows, from, to, nowMs);
  }
  // Balik modal per seat PC: pendapatan SEUMUR seat ÷ harga perolehan aset tetap yang tertaut ke seat itu
  // (kategori apa pun, aset yang sudah dilepas tidak dihitung) — lib/assets/pc-assets.ts.
  const assetCostByUnit = new Map<string, number>();
  const lifetimeRevenueByUnit = new Map<string, number>();
  const pcUnitIds = kind === "pc" ? units.map((u) => u.id) : [];
  if (pcUnitIds.length) {
    const [assetRows, revenueRows] = await Promise.all([
      db
        .select({ unitId: fixedAssets.rentalUnitId, cost: sql<number>`coalesce(sum(${fixedAssets.acquisitionCost}), 0)` })
        .from(fixedAssets)
        .where(and(eq(fixedAssets.outletId, outletId), inArray(fixedAssets.rentalUnitId, pcUnitIds), ne(fixedAssets.status, "disposed")))
        .groupBy(fixedAssets.rentalUnitId),
      db
        .select({ unitId: rentalSessions.rentalUnitId, revenue: sql<number>`coalesce(sum(${rentalSessions.totalAmount}), 0)` })
        .from(rentalSessions)
        .where(
          and(
            eq(rentalSessions.outletId, outletId),
            eq(rentalSessions.status, "finished"),
            inArray(rentalSessions.rentalUnitId, pcUnitIds),
            sql`not exists (select 1 from ${orders} where ${orders.rentalSessionId} = ${rentalSessions.id} and ${orders.status} = 'cancelled')`
          )
        )
        .groupBy(rentalSessions.rentalUnitId),
    ]);
    for (const r of assetRows) if (r.unitId) assetCostByUnit.set(r.unitId, Number(r.cost) || 0);
    for (const r of revenueRows) lifetimeRevenueByUnit.set(r.unitId, Number(r.revenue) || 0);
  }

  const perUnit = Array.from(perUnitMap.entries())
    .map(([unitId, v]) => ({
      unitId,
      unitName: v.unitName,
      consoleType: v.consoleType,
      zone: unitById.get(unitId)?.zone ?? null,
      sessionsCount: v.sessionsCount,
      revenue: Math.round(v.revenue * 100) / 100,
      totalMinutes: Math.round(v.totalMinutes),
      avgDurationMinutes: v.sessionsCount ? Math.round(v.endedMinutes / v.sessionsCount) : 0,
      occupancyPct: occupancyPct(v.totalMinutes, periodMin),
      occupancyOpenPct: occupancyPct(v.totalMinutes, openMin),
      busiestHour: kind === "pc" ? busiestHour(hourlyByUnit.get(unitId) ?? []) : null,
      assetCost: assetCostByUnit.get(unitId) ?? null,
      lifetimeRevenue: kind === "pc" ? Math.round(lifetimeRevenueByUnit.get(unitId) ?? 0) : null,
      paybackPct: paybackPct(lifetimeRevenueByUnit.get(unitId) ?? 0, assetCostByUnit.get(unitId) ?? 0),
    }))
    .sort((a, b) => b.revenue - a.revenue);

  const avgDurationMinutes = totalSessions ? Math.round(endedMinutes / totalSessions) : 0;
  const activeUnitCount = units.filter((u) => u.isActive !== false).length;

  return {
    from,
    to,
    unitCount: units.length,
    totalSessions,
    totalRevenue: Math.round(totalRevenue * 100) / 100,
    totalMinutes: Math.round(totalMinutes),
    avgDurationMinutes,
    excludedCancelled: cancelledSessionIds.size,
    perUnit,
    // Okupansi keseluruhan (dasar 24 jam × seat aktif) dan ringkasan zona — dipakai laporan PC Gaming.
    occupancyPct: occupancyPct(totalMinutes, periodMin === null ? null : periodMin * Math.max(1, activeUnitCount)),
    perZone: kind === "pc" ? summarizeZones(perUnit, periodMin, openMin) : [],
    // Okupansi terhadap jam buka (shift kasir); null = outlet tidak memakai shift di periode ini.
    openMinutes: openMin === null ? null : Math.round(openMin),
    occupancyOpenPct: occupancyPct(totalMinutes, openMin === null ? null : openMin * Math.max(1, activeUnitCount)),
    // Jam sibuk: okupansi % per [hari 0=Minggu][jam 0–23] waktu outlet + 5 slot teramai.
    peakHours: kind === "pc" && from && Number.isFinite(lo) && hi > lo ? peakHoursOf(heat, slotHoursInPeriod(lo, hi, OUTLET_UTC_OFFSET_MS), activeUnitCount) : null,
  };
}

/**
 * Inventory & HPP report: qty/revenue/COGS/margin per product sold, waste, low stock.
 *
 * HPP per produk memakai harga pokok yang BENAR-BENAR tercatat saat stok keluar untuk order itu
 * (stock_movements.unit_cost — outlet FIFO), dan harga modal saat ini bila tidak ada catatannya
 * (rata-rata tertimbang / order lama / produk resep). Total HPP buku besar untuk periode yang sama
 * ikut dikembalikan supaya selisihnya terlihat, bukan disembunyikan.
 */
export async function computeInventoryReport(outletId: string, from?: string, to?: string) {
  const [paidOrders, pl, outletProducts] = await Promise.all([
    recognizedOrders(outletId, from, to),
    computeProfitLoss(outletId, from, to),
    db.select({ id: products.id, name: products.name }).from(products).where(eq(products.outletId, outletId)),
  ]);
  const orderIds = paidOrders.map((o) => o.id);
  const items = orderIds.length
    ? (await db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds))).filter((i) => i.kitchenStatus !== "cancelled")
    : [];

  const productIds = [...new Set(items.map((i) => i.productId).filter((id): id is string => Boolean(id)))];
  const [movements, recipeRows] = await Promise.all([
    orderIds.length && productIds.length
      ? db
          .select({ orderId: stockMovements.refOrderId, productId: stockMovements.productId, qty: stockMovements.qty, unitCost: stockMovements.unitCost })
          .from(stockMovements)
          .where(and(inArray(stockMovements.refOrderId, orderIds), eq(stockMovements.type, "sale_out"), isNotNull(stockMovements.unitCost), inArray(stockMovements.productId, productIds)))
      : Promise.resolve([]),
    productIds.length ? db.select({ productId: recipes.productId }).from(recipes).where(inArray(recipes.productId, productIds)) : Promise.resolve([]),
  ]);
  const recorded = new Map<string, { qty: number; cost: number }>();
  for (const m of movements) {
    const key = `${m.orderId}|${m.productId}`;
    const cur = recorded.get(key) ?? { qty: 0, cost: 0 };
    cur.qty += Math.abs(m.qty);
    cur.cost += Math.abs(m.qty) * (m.unitCost ?? 0);
    recorded.set(key, cur);
  }
  const recipeIds = new Set(recipeRows.map((r) => r.productId));
  const currentUnitCost = new Map<string, number>();
  for (const pid of productIds) currentUnitCost.set(pid, await computeItemCogs(pid, 1));

  const productMap = new Map<string, { name: string; qty: number; revenue: number; cogs: number; estimated: boolean }>();
  for (const item of items) {
    if (!item.productId) continue;
    const cur = productMap.get(item.productId) ?? { name: item.description, qty: 0, revenue: 0, cogs: 0, estimated: false };
    cur.qty += item.qty;
    cur.revenue += item.lineTotal;
    const rec = !recipeIds.has(item.productId) ? recorded.get(`${item.orderId}|${item.productId}`) : undefined;
    if (rec && rec.qty > 0) {
      cur.cogs += (rec.cost / rec.qty) * item.qty;
    } else {
      cur.cogs += (currentUnitCost.get(item.productId) ?? 0) * item.qty;
      cur.estimated = true;
    }
    productMap.set(item.productId, cur);
  }

  const perProduct = [...productMap.entries()]
    .map(([productId, v]) => {
      const margin = v.revenue - v.cogs;
      return { productId, name: v.name, qty: v.qty, revenue: v.revenue, cogs: Math.round(v.cogs), margin: Math.round(margin), marginPercent: v.revenue > 0 ? Math.round((margin / v.revenue) * 1000) / 10 : 0, estimated: v.estimated };
    })
    .sort((a, b) => b.revenue - a.revenue);

  const totalRevenue = perProduct.reduce((s, p) => s + p.revenue, 0);
  const totalCogs = perProduct.reduce((s, p) => s + p.cogs, 0);

  // Waste — ONLY this outlet's products (stock_movements has no outlet column; the old query
  // summed every outlet's waste and showed "?" for products it couldn't name).
  const outletProductIds = outletProducts.map((p) => p.id);
  const wasteRows = outletProductIds.length
    ? await db
        .select({ productId: stockMovements.productId, qty: stockMovements.qty })
        .from(stockMovements)
        .where(and(eq(stockMovements.type, "waste"), inArray(stockMovements.productId, outletProductIds), ...rangeConditions(stockMovements.createdAt, from, to)))
    : [];
  const wasteByProduct = new Map<string, number>();
  for (const w of wasteRows) wasteByProduct.set(w.productId, (wasteByProduct.get(w.productId) ?? 0) + Math.abs(w.qty));
  const productNameById = new Map(outletProducts.map((p) => [p.id, p.name]));
  const waste = [...wasteByProduct.entries()].map(([productId, qty]) => ({ productId, name: productNameById.get(productId) ?? "?", qty })).sort((a, b) => b.qty - a.qty);

  const lowStock = await db
    .select({ id: products.id, name: products.name, stockQty: products.stockQty, lowStockThreshold: products.lowStockThreshold })
    .from(products)
    .where(sql`${products.outletId} = ${outletId} AND ${products.stockQty} <= ${products.lowStockThreshold} AND ${products.isActive} = true`);

  return {
    from,
    to,
    totalRevenue,
    totalCogs,
    totalMargin: totalRevenue - totalCogs,
    glCogs: pl.totalCogs,
    anyEstimated: perProduct.some((p) => p.estimated),
    perProduct,
    waste,
    lowStock,
  };
}

/** Customer report: top spenders (all-time totalSpending), visit count within the period, and membership tier distribution. */
export async function computeCustomerReport(outletId: string, from?: string, to?: string) {
  const allCustomers = await db.select().from(customers).where(eq(customers.outletId, outletId));
  const tiers = await db.select().from(membershipTiers).where(eq(membershipTiers.outletId, outletId));
  const tierNameById = new Map(tiers.map((t) => [t.id, t.name]));

  const periodOrders = await recognizedOrders(outletId, from, to, [sql`${orders.customerId} IS NOT NULL`]);

  const visitsByCustomer = new Map<string, { visits: number; spending: number }>();
  for (const o of periodOrders) {
    if (!o.customerId) continue;
    const cur = visitsByCustomer.get(o.customerId) ?? { visits: 0, spending: 0 };
    cur.visits += 1;
    cur.spending += o.total;
    visitsByCustomer.set(o.customerId, cur);
  }

  const topCustomers = allCustomers
    .map((c) => ({
      customerId: c.id,
      name: c.name ?? c.phone ?? "-",
      tierName: c.membershipTierId ? tierNameById.get(c.membershipTierId) ?? "-" : "-",
      totalSpendingAllTime: c.totalSpending,
      loyaltyPoints: c.loyaltyPoints,
      visitsInPeriod: visitsByCustomer.get(c.id)?.visits ?? 0,
      spendingInPeriod: visitsByCustomer.get(c.id)?.spending ?? 0,
    }))
    .sort((a, b) => b.totalSpendingAllTime - a.totalSpendingAllTime)
    .slice(0, 20);

  const tierDistributionMap = new Map<string, number>();
  for (const c of allCustomers) {
    const key = c.membershipTierId ? tierNameById.get(c.membershipTierId) ?? "Lainnya" : "Belum Ada Tier";
    tierDistributionMap.set(key, (tierDistributionMap.get(key) ?? 0) + 1);
  }
  const tierDistribution = Array.from(tierDistributionMap.entries()).map(([tierName, count]) => ({ tierName, count }));

  const activeInPeriod = visitsByCustomer.size;
  const spendingInPeriod = [...visitsByCustomer.values()].reduce((s, v) => s + v.spending, 0);

  return { from, to, totalCustomers: allCustomers.length, activeInPeriod, spendingInPeriod, topCustomers, tierDistribution };
}
