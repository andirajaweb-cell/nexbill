import { and, eq, inArray, like, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { journalEntries, journalLines, orders, products, purchaseInvoices, stockMovements, stockOpnames } from "@/db/schema";
import { getMappedAccountId } from "../account-mapping";
import { postJournal } from "../journal";
import { isPeriodLocked, periodOf, periodLabel } from "../periods";
import { computeTrialBalance } from "../reports";
import { cogsAccountIdForCategory } from "../postings";
import { checkInventoryValuation } from "./prudence";
import { logAudit } from "@/lib/audit/log";
import { effectiveTimes, type RawMovement } from "@/lib/inventory/stock-opname";
import { REVERSAL_NOTE_PREFIX, invoiceCorrectionHistory } from "@/lib/inventory/movement-reversal-rules";
import { isStockTracked } from "@/lib/inventory/stock-tracking-rules";
import {
  HPP_FIX_REF_PREFIX,
  classifyMovement,
  hppFixEntryDate,
  planMonthlyHpp,
  replayProductValue,
  type MonthHppPlan,
  type OrderHppRow,
  type TraceKind,
  type TraceMovement,
} from "./inventory-trace-rules";

/*
 * Pelacak selisih Persediaan → Koreksi Persediaan (3400). Lihat inventory-trace-rules.ts.
 * Hasilnya: komposisi saldo 3400 per penyebab, rincian per order/produk/faktur, dan rencana koreksi
 * HPP per bulan (Dr HPP / Cr 3400) untuk order lunas yang HPP-nya tercatat kurang — keputusan pemilik
 * 2026-12-20: barang yang terjual masuk HPP pada bulan penjualannya; selisih fisik (opname,
 * penyesuaian) tetap di 3400 (keputusan 2026-12-15).
 */

const round = (n: number) => Math.round(n * 100) / 100;

export interface InventoryTraceReport {
  checkedAt: string;
  /** Saldo Koreksi Persediaan (3400) sekarang (+ = kredit). */
  correctionBalance: number;
  bookValue: number;
  stockValue: number;
  /** Komposisi saldo 3400 (efek ke 3400, + = menambah saldo). */
  composition: {
    hppShortfall: number;
    hppCorrected: number;
    physical: Record<string, number>;
    unpaidOrders: number;
    purchaseDiff: number;
    valuationDiff: number;
    other: number;
  };
  months: (MonthHppPlan & { label: string; locked: boolean })[];
  orders: { orderId: string; period: string; expected: number; recorded: number; diff: number; products: string[] }[];
  products: { productId: string; name: string; unitsSold: number; unitsShort: number; unitsNoCost: number; expected: number; shortfall: number }[];
  purchases: { invoiceId: string; stockValue: number; journal: number; diff: number }[];
  physicalRows: { kind: TraceKind; bucket: string; product: string; value: number }[];
  fixable: number;
}

async function loadTrace(outletId: string) {
  const prods = (
    await db
      .select({ id: products.id, name: products.name, category: products.category, costPrice: products.costPrice, lowStockThreshold: products.lowStockThreshold })
      .from(products)
      .where(eq(products.outletId, outletId))
  ).filter((p) => p.category !== "device_rental" && isStockTracked(p));
  const ids = prods.map((p) => p.id);
  const moves: (RawMovement & { unitCost: number | null })[] = [];
  for (let i = 0; i < ids.length; i += 500) {
    moves.push(
      ...(await db
        .select({ id: stockMovements.id, productId: stockMovements.productId, type: stockMovements.type, qty: stockMovements.qty, note: stockMovements.note, createdAt: stockMovements.createdAt, refId: stockMovements.refOrderId, unitCost: stockMovements.unitCost })
        .from(stockMovements)
        .where(inArray(stockMovements.productId, ids.slice(i, i + 500))))
    );
  }
  const eff = await effectiveTimes(db, moves);
  const refIds = [...new Set(moves.map((m) => m.refId).filter((x): x is string => !!x))];
  const orderStatus = new Map<string, string>();
  const invoiceIds = new Set<string>();
  const opnameIds = new Set<string>();
  for (let i = 0; i < refIds.length; i += 500) {
    const chunk = refIds.slice(i, i + 500);
    for (const r of await db.select({ id: orders.id, status: orders.status }).from(orders).where(inArray(orders.id, chunk))) orderStatus.set(r.id, r.status);
    for (const r of await db.select({ id: purchaseInvoices.id }).from(purchaseInvoices).where(inArray(purchaseInvoices.id, chunk))) invoiceIds.add(r.id);
    for (const r of await db.select({ id: stockOpnames.id }).from(stockOpnames).where(inArray(stockOpnames.id, chunk))) opnameIds.add(r.id);
  }
  const movementIds = new Set(moves.map((m) => m.id));
  return { prods, moves, eff, orderStatus, invoiceIds, opnameIds, movementIds };
}

/** HPP tercatat per order (kredit bersih akun Persediaan 116x, semua status — pasangan batal saling menutup) + tanggal jurnalnya. */
async function recordedCogsByOrder(outletId: string) {
  const rows = (await db.execute(sql`
    SELECT je.source_id AS id,
      COALESCE(SUM(CASE WHEN a.code LIKE '116%' THEN jl.credit - jl.debit ELSE 0 END), 0)::float8 AS inv,
      MIN(CASE WHEN je.status = 'posted' AND je.reversal_of_entry_id IS NULL THEN je.entry_date END) AS d
    FROM journal_entries je
    JOIN journal_lines jl ON jl.journal_entry_id = je.id
    JOIN accounts a ON a.id = jl.account_id
    WHERE je.outlet_id = ${outletId} AND je.source_type = 'pos' AND je.source_id IS NOT NULL
    GROUP BY je.source_id`)) as unknown as { id: string; inv: number; d: string | null }[];
  return new Map(rows.map((r) => [r.id, { inv: Number(r.inv), date: r.d }]));
}

async function purchaseJournalByInvoice(outletId: string) {
  const rows = (await db.execute(sql`
    SELECT je.source_id AS id, COALESCE(SUM(jl.debit - jl.credit), 0)::float8 AS inv
    FROM journal_entries je
    JOIN journal_lines jl ON jl.journal_entry_id = je.id
    JOIN accounts a ON a.id = jl.account_id
    WHERE je.outlet_id = ${outletId} AND je.source_type = 'purchase_invoice' AND je.source_id IS NOT NULL AND a.code LIKE '116%'
    GROUP BY je.source_id`)) as unknown as { id: string; inv: number }[];
  return new Map(rows.map((r) => [r.id, Number(r.inv)]));
}

/** Koreksi HPP yang sudah dibuat per bulan (kredit bersih 3400 jurnal KOREKSI-HPP-YYYY-MM, semua status). */
async function correctedByMonth(outletId: string, correctionAccountId: string) {
  const entries = await db
    .select({ id: journalEntries.id, reference: journalEntries.reference })
    .from(journalEntries)
    .where(and(eq(journalEntries.outletId, outletId), like(journalEntries.reference, `${HPP_FIX_REF_PREFIX}%`)));
  const out = new Map<string, number>();
  if (!entries.length) return out;
  const periodOfEntry = new Map(entries.map((e) => [e.id, (e.reference ?? "").slice(HPP_FIX_REF_PREFIX.length, HPP_FIX_REF_PREFIX.length + 7)]));
  for (let i = 0; i < entries.length; i += 500) {
    for (const l of await db
      .select({ entryId: journalLines.journalEntryId, accountId: journalLines.accountId, debit: journalLines.debit, credit: journalLines.credit })
      .from(journalLines)
      .where(inArray(journalLines.journalEntryId, entries.slice(i, i + 500).map((e) => e.id)))) {
      if (l.accountId !== correctionAccountId) continue;
      const p = periodOfEntry.get(l.entryId)!;
      out.set(p, round((out.get(p) ?? 0) + Number(l.credit) - Number(l.debit)));
    }
  }
  return out;
}

export async function getInventoryTrace(outletId: string): Promise<InventoryTraceReport> {
  const [data, recorded, purchaseGl, tb, valuation, correctionAccountId] = await Promise.all([
    loadTrace(outletId),
    recordedCogsByOrder(outletId),
    purchaseJournalByInvoice(outletId),
    computeTrialBalance(outletId),
    checkInventoryValuation(outletId),
    getMappedAccountId(outletId, "product", "opname_correction", "3400"),
  ]);
  const { prods, moves, eff, orderStatus, invoiceIds, opnameIds, movementIds } = data;
  const already = await correctedByMonth(outletId, correctionAccountId);

  const byProduct = new Map<string, typeof moves>();
  for (const m of moves) byProduct.set(m.productId, [...(byProduct.get(m.productId) ?? []), m]);

  // Per order: nilai barang keluar bersih, porsi per kategori, nama produk.
  const orderVal = new Map<string, { expected: number; byCategory: Record<string, number>; products: Set<string>; firstAt: string }>();
  const productRows: InventoryTraceReport["products"] = [];
  const physical: Record<string, number> = {};
  const physicalRows: InventoryTraceReport["physicalRows"] = [];
  let unpaidOrders = 0;
  const purchaseStock = new Map<string, number>();
  let replayValue = 0;
  const productOrderShare = new Map<string, Map<string, number>>(); // productId → order → nilai

  for (const p of prods) {
    const list = byProduct.get(p.id) ?? [];
    if (!list.length) continue;
    // Baris yang disembunyikan kartu stok (riwayat edit invoice & pasangan batal) jumlahnya nol —
    // dilewati supaya tidak mengganggu harga rata-rata.
    const history = invoiceCorrectionHistory(list, invoiceIds);
    const reversed = new Set(list.filter((m) => (m.note ?? "").startsWith(REVERSAL_NOTE_PREFIX) && m.refId).map((m) => m.refId as string));
    const kinds = new Map<string, TraceKind>();
    const traced: TraceMovement[] = [];
    for (const m of list) {
      if (history.superseded.has(m.id) || reversed.has(m.id)) continue;
      if ((m.note ?? "").startsWith(REVERSAL_NOTE_PREFIX) && m.refId && movementIds.has(m.refId)) continue;
      const c = classifyMovement(m, { orderStatus, invoiceIds, opnameIds, movementIds });
      kinds.set(c.bucket, c.kind);
      traced.push({ id: m.id, type: m.type, qty: m.qty, unitCost: m.unitCost, effectiveAt: eff.get(m.id) ?? m.createdAt, createdAt: m.createdAt, bucket: c.bucket });
    }
    const r = replayProductValue(traced, p.costPrice ?? 0);
    replayValue += r.value;
    let sold = 0;
    let short = 0;
    let noCost = 0;
    let expected = 0;
    const share = new Map<string, number>();
    for (const [bucket, v] of r.buckets) {
      const kind = kinds.get(bucket) ?? "adjustment";
      const net = round(v.out - v.in);
      if (kind === "order") {
        const id = bucket.slice("order:".length);
        const o = orderVal.get(id) ?? { expected: 0, byCategory: {}, products: new Set<string>(), firstAt: "" };
        o.expected += net;
        o.byCategory[p.category] = (o.byCategory[p.category] ?? 0) + net;
        o.products.add(p.name);
        const at = traced.filter((m) => m.bucket === bucket).map((m) => m.effectiveAt).sort()[0] ?? "";
        if (!o.firstAt || (at && at < o.firstAt)) o.firstAt = at;
        orderVal.set(id, o);
        share.set(id, net);
        sold += v.unitsOut;
        short += v.unitsShort;
        noCost += v.unitsNoCost;
        expected += net;
      } else if (kind === "purchase") {
        const id = bucket.slice("purchase:".length);
        purchaseStock.set(id, round((purchaseStock.get(id) ?? 0) + v.in - v.out));
      } else if (kind === "order_unpaid") {
        unpaidOrders -= net;
      } else {
        // Efek ke 3400: barang masuk menambah, barang keluar mengurangi.
        physical[kind] = round((physical[kind] ?? 0) - net);
        if (Math.abs(net) >= 1) physicalRows.push({ kind, bucket, product: p.name, value: round(-net) });
      }
    }
    productOrderShare.set(p.id, share);
    if (sold || short) productRows.push({ productId: p.id, name: p.name, unitsSold: sold, unitsShort: short, unitsNoCost: noCost, expected: round(expected), shortfall: 0 });
  }

  // Order lunas: bandingkan nilai barang keluar dengan HPP tercatat.
  const orderRows: OrderHppRow[] = [];
  const orderNames = new Map<string, string[]>();
  for (const [id, o] of orderVal) {
    const rec = recorded.get(id);
    const recordedInv = round(rec?.inv ?? 0);
    const date = rec?.date ?? o.firstAt;
    orderRows.push({ orderId: id, period: periodOf(date || new Date().toISOString()), expected: round(o.expected), recorded: recordedInv, diff: round(o.expected - recordedInv), byCategory: o.byCategory });
    orderNames.set(id, [...o.products]);
  }
  // Order lunas tanpa baris kartu stok tetapi ada HPP tercatat (mis. baris stoknya terhapus).
  for (const [id, rec] of recorded) {
    if (orderVal.has(id) || Math.abs(rec.inv) < 0.5) continue;
    const st = orderStatus.get(id);
    if (st && st !== "paid" && st !== "partial") continue;
    orderRows.push({ orderId: id, period: periodOf(rec.date ?? new Date().toISOString()), expected: 0, recorded: round(rec.inv), diff: round(-rec.inv), byCategory: { other: 0 } });
  }

  // Porsi selisih per produk (dibagi menurut nilai produk itu di ordernya).
  const shortfallByProduct = new Map<string, number>();
  const orderDiff = new Map(orderRows.map((o) => [o.orderId, o]));
  for (const [pid, share] of productOrderShare) {
    let s = 0;
    for (const [oid, v] of share) {
      const o = orderDiff.get(oid);
      if (!o || Math.abs(o.expected) < 0.01) continue;
      s += (o.diff * v) / o.expected;
    }
    shortfallByProduct.set(pid, round(s));
  }
  for (const r of productRows) r.shortfall = shortfallByProduct.get(r.productId) ?? 0;

  const months = planMonthlyHpp(orderRows, already);
  const monthsOut: InventoryTraceReport["months"] = [];
  for (const m of months) monthsOut.push({ ...m, label: periodLabel(m.period), locked: await isPeriodLocked(outletId, hppFixEntryDate(m.period, new Date().toISOString())) });

  const purchases: InventoryTraceReport["purchases"] = [];
  let purchaseDiff = 0;
  for (const id of new Set([...purchaseStock.keys(), ...purchaseGl.keys()])) {
    const sv = round(purchaseStock.get(id) ?? 0);
    const gl = round(purchaseGl.get(id) ?? 0);
    const d = round(gl - sv);
    purchaseDiff += d;
    if (Math.abs(d) >= 1) purchases.push({ invoiceId: id, stockValue: sv, journal: gl, diff: d });
  }

  const corr = tb.find((r) => r.accountId === correctionAccountId);
  const correctionBalance = round(corr?.balance ?? 0);
  const hppShortfall = round(orderRows.reduce((s, o) => s + o.diff, 0));
  const hppCorrected = round([...already.values()].reduce((s, v) => s + v, 0));
  const valuationDiff = round(valuation.stockValue - replayValue);
  const physicalTotal = Object.values(physical).reduce((s, v) => s + v, 0);
  const explained = -hppShortfall + hppCorrected + physicalTotal + unpaidOrders - purchaseDiff + valuationDiff;

  return {
    checkedAt: new Date().toISOString(),
    correctionBalance,
    bookValue: valuation.bookValue,
    stockValue: valuation.stockValue,
    composition: {
      hppShortfall,
      hppCorrected,
      physical,
      unpaidOrders: round(unpaidOrders),
      purchaseDiff: round(purchaseDiff),
      valuationDiff,
      other: round(correctionBalance - explained),
    },
    months: monthsOut,
    orders: orderRows
      .filter((o) => Math.abs(o.diff) >= 1)
      .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
      .slice(0, 300)
      .map((o) => ({ orderId: o.orderId, period: o.period, expected: o.expected, recorded: o.recorded, diff: o.diff, products: orderNames.get(o.orderId) ?? [] })),
    products: productRows.filter((r) => Math.abs(r.shortfall) >= 1 || r.unitsShort > 0).sort((a, b) => b.shortfall - a.shortfall),
    purchases: purchases.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 100),
    physicalRows: physicalRows.sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 150),
    fixable: round(months.reduce((s, m) => s + m.delta, 0)),
  };
}

/**
 * Tombol penyelesaian: per bulan, jurnal Dr HPP / Cr Koreksi Persediaan (3400) sebesar HPP yang kurang
 * dicatat (atau kebalikannya bila lebih). Idempoten lewat referensi KOREKSI-HPP-YYYY-MM; jurnal manual
 * sehingga bisa dibatalkan dari rincian akun bila perlu.
 */
export async function fixHppShortfall(outletId: string, staffUserId?: string): Promise<{ changed: number; amount: number; months: { period: string; amount: number }[] }> {
  const report = await getInventoryTrace(outletId);
  const correctionAccountId = await getMappedAccountId(outletId, "product", "opname_correction", "3400");
  const nowIso = new Date().toISOString();
  const done: { period: string; amount: number }[] = [];
  for (const m of report.months) {
    if (Math.abs(m.delta) < 1) continue;
    const date = hppFixEntryDate(m.period, nowIso);
    const entryDate = (await isPeriodLocked(outletId, date)) ? nowIso : date;
    const lines: { accountId: string; debit: number; credit: number; description: string }[] = [];
    const byAccount = new Map<string, number>();
    for (const [cat, amt] of Object.entries(m.byCategory)) {
      const acc = (await cogsAccountIdForCategory(outletId, cat)) ?? (await cogsAccountIdForCategory(outletId, "other"));
      if (!acc) continue;
      byAccount.set(acc, round((byAccount.get(acc) ?? 0) + amt));
    }
    let net = 0;
    for (const [accountId, amt] of byAccount) {
      if (Math.abs(amt) < 0.01) continue;
      lines.push({ accountId, debit: amt > 0 ? amt : 0, credit: amt < 0 ? -amt : 0, description: "HPP barang terjual yang belum tercatat" });
      net = round(net + amt);
    }
    if (Math.abs(net) < 0.01) continue;
    lines.push({ accountId: correctionAccountId, debit: net < 0 ? -net : 0, credit: net > 0 ? net : 0, description: "Koreksi persediaan" });
    await postJournal({
      outletId,
      entryDate,
      reference: `${HPP_FIX_REF_PREFIX}${m.period}`,
      description: `Koreksi HPP ${m.label}: ${m.orders} order — barang terjual saat stok minus / sebelum ada harga modal / harga faktur dikoreksi sesudah terjual (dipindah dari Koreksi Persediaan)`,
      sourceType: "manual",
      staffUserId,
      lines,
    });
    done.push({ period: m.period, amount: net });
  }
  const amount = round(done.reduce((s, d) => s + d.amount, 0));
  await logAudit({
    outletId,
    staffUserId,
    action: "accounting_hpp_correction",
    entityType: "accounting_audit",
    entityId: "inventory_trace",
    after: { months: done, amount, topOrders: report.orders.slice(0, 50).map((o) => ({ orderId: o.orderId, period: o.period, diff: o.diff })) },
  });
  return { changed: done.length, amount, months: done };
}
