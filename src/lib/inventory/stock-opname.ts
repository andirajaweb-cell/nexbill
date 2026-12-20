import { db } from "@/db/client";
import { stockOpnames, stockOpnameItems, products, stockMovements, journalEntries, journalLines, purchaseInvoices, recipes, orders, auditLogs, staffUsers } from "@/db/schema";
import { pickRestorableMovements, type SnapshotMovement } from "./ledger-repair-rules";
import { and, eq, sql, inArray, isNull, gt } from "drizzle-orm";
import { autoFillLowStockPurchaseOrders } from "@/lib/inventory/auto-po";
import { postInventoryAdjustmentJournal } from "@/lib/accounting/inventory-postings";
import { getMappedAccountId } from "@/lib/accounting/account-mapping";
import { getAccountIdByCode } from "@/lib/accounting/coa";
import { lockEntity, postJournal, voidJournal, type JournalSourceType } from "@/lib/accounting/journal";
import { isPeriodLocked } from "@/lib/accounting/periods";
import { isStockTracked } from "./stock-tracking-rules";
import { logAudit } from "@/lib/audit/log";
import { opnameDateFromCountDate } from "./opname-date";
import { REVERSAL_NOTE_PREFIX, flagLikelyDuplicates, invoiceCorrectionHistory, reversalPolicy } from "./movement-reversal-rules";
import { buildStockCard, effectiveMovementTime, isValidIdempotencyKey, isoDateKeys, itemCountedAt, legacyOpnameNoteDate, movementsAfterCountSplit, opnameDifference, stockAtCountTime } from "./opname-timing";

// PARALLEL_CHUNK_SIZE used to live here, bounding how many stock updates ran per Promise.all
// batch. completeStockOpname now applies them sequentially inside a single transaction instead —
// a transaction holds one connection, so batching across it gained nothing while making a partial
// failure possible. See that function's comment for why correctness won over the speed.

export interface CreateStockOpnameInput {
  outletId: string;
  warehouseId?: string;
  staffUserId?: string;
  items: { productId: string; actualQty: number }[];
  /** Tanggal hitung fisik (YYYY-MM-DD, zona outlet). Kosong = sekarang. */
  countDate?: string | null;
  /** Jam hitung fisik ("HH:mm", WIB). Kosong = sekarang (hari ini) / 12.00 (tanggal lampau). */
  countTime?: string | null;
  /** Kunci sesi hitung (Mode Hitung) — disimpan di notes sebagai "idem:<kunci>", lihat findOpnameByIdempotencyKey. */
  idempotencyKey?: string | null;
}

const IDEM_PREFIX = "idem:";
export { isValidIdempotencyKey };

/**
 * Kirim ulang hasil hitung yang SAMA (klik ganda, jaringan putus sesudah server selesai) tidak boleh
 * menerapkan opname dua kali. Opname selesai dengan kunci ini dikembalikan apa adanya; draf gagal
 * dengan kunci ini dihapus supaya percobaan ulang dibuat bersih (tanggal/jam mungkin sudah dibetulkan).
 */
export async function findOpnameByIdempotencyKey(outletId: string, key: string): Promise<{ opname: typeof stockOpnames.$inferSelect; itemsApplied: number } | null> {
  const rows = await db.select().from(stockOpnames).where(and(eq(stockOpnames.outletId, outletId), eq(stockOpnames.notes, IDEM_PREFIX + key)));
  for (const r of rows.filter((x) => x.status === "draft")) {
    await db.delete(stockOpnameItems).where(eq(stockOpnameItems.stockOpnameId, r.id));
    await db.delete(stockOpnames).where(and(eq(stockOpnames.id, r.id), eq(stockOpnames.status, "draft")));
  }
  const done = rows.find((x) => x.status === "completed");
  if (!done) return null;
  const items = await db.select({ d: stockOpnameItems.differenceQty }).from(stockOpnameItems).where(eq(stockOpnameItems.stockOpnameId, done.id));
  return { opname: done, itemsApplied: items.filter((i) => i.d !== 0).length };
}


type Reader = Pick<typeof db, "select">;

export interface RawMovement {
  id: string;
  productId: string;
  type: string;
  qty: number;
  note: string | null;
  createdAt: string;
  refId: string | null;
  staffUserId?: string | null;
}

/**
 * Tanggal transaksi tiap mutasi (lihat effectiveMovementTime): belanja → tanggal belanja; koreksi
 * opname → jam hitung opname-nya. Mutasi opname baru (sejak 2026-12-15) sudah dicatat dengan
 * created_at = jam hitung dan ref = id opname; mutasi opname LAMA tanpa ref dicocokkan lewat catatan
 * "Stock opname d/m/yyyy" + produk + jumlah selisih yang sama di stock_opname_items.
 */
export async function effectiveTimes(exec: Reader, movements: RawMovement[]): Promise<Map<string, string>> {
  const refIds = [...new Set(movements.map((m) => m.refId).filter((x): x is string => !!x))];
  const docDate = new Map<string, string>();
  for (let i = 0; i < refIds.length; i += 500) {
    const chunk = refIds.slice(i, i + 500);
    for (const r of await exec.select({ id: purchaseInvoices.id, d: purchaseInvoices.invoiceDate }).from(purchaseInvoices).where(inArray(purchaseInvoices.id, chunk))) docDate.set(r.id, r.d);
    for (const r of await exec.select({ id: stockOpnames.id, d: stockOpnames.opnameDate }).from(stockOpnames).where(inArray(stockOpnames.id, chunk))) docDate.set(r.id, r.d);
  }

  // Opname lama: cari opname selesai untuk produk yang sama, selisih sama, tanggal sama.
  const legacy = movements.filter((m) => !m.refId && m.type === "adjustment" && legacyOpnameNoteDate(m.note));
  const legacyDate = new Map<string, string>();
  if (legacy.length) {
    const pids = [...new Set(legacy.map((m) => m.productId))];
    const cands: { productId: string; diff: number; opnameDate: string }[] = [];
    for (let i = 0; i < pids.length; i += 500) {
      cands.push(
        ...(await exec
          .select({ productId: stockOpnameItems.productId, diff: stockOpnameItems.differenceQty, opnameDate: stockOpnames.opnameDate })
          .from(stockOpnameItems)
          .innerJoin(stockOpnames, eq(stockOpnames.id, stockOpnameItems.stockOpnameId))
          .where(and(inArray(stockOpnameItems.productId, pids.slice(i, i + 500)), eq(stockOpnames.status, "completed"))))
      );
    }
    for (const m of legacy) {
      const day = legacyOpnameNoteDate(m.note)!;
      // "Koreksi"/"Pembatalan" opname tidak sama dengan selisih awalnya — cukup tanggal & produk.
      const exactDiff = /^stock opname/i.test(m.note ?? "");
      const hit = cands
        .filter((c) => c.productId === m.productId && isoDateKeys(c.opnameDate).includes(day) && (!exactDiff || c.diff === m.qty) && Date.parse(c.opnameDate) <= Date.parse(m.createdAt))
        .sort((x, y) => Date.parse(y.opnameDate) - Date.parse(x.opnameDate))[0];
      if (hit) legacyDate.set(m.id, hit.opnameDate);
    }
  }

  return new Map(movements.map((m) => [m.id, effectiveMovementTime(m.createdAt, (m.refId ? docDate.get(m.refId) : null) ?? legacyDate.get(m.id) ?? null)]));
}

async function movementsCreatedAfter(exec: Reader, productIds: string[], afterIso: string | null): Promise<RawMovement[]> {
  const out: RawMovement[] = [];
  for (let i = 0; i < productIds.length; i += 500) {
    const chunk = productIds.slice(i, i + 500);
    out.push(
      ...(await exec
        .select({ id: stockMovements.id, productId: stockMovements.productId, type: stockMovements.type, qty: stockMovements.qty, note: stockMovements.note, createdAt: stockMovements.createdAt, refId: stockMovements.refOrderId, staffUserId: stockMovements.staffUserId })
        .from(stockMovements)
        .where(afterIso ? and(inArray(stockMovements.productId, chunk), gt(stockMovements.createdAt, afterIso)) : inArray(stockMovements.productId, chunk)))
    );
  }
  return out;
}

/**
 * Rincian mutasi per produk yang terjadi (tanggal transaksi) SESUDAH waktu hitung produk itu —
 * barang masuk dan keluar. Dipakai saat menerapkan opname dan untuk pratinjau kolom Stok di Mode
 * Hitung, supaya keduanya selalu sama.
 */
export async function movementsAfterCountedAtSplit(exec: Reader, countedAt: Map<string, string>): Promise<Map<string, { in: number; out: number }>> {
  const ids = [...countedAt.keys()];
  const earliest = [...countedAt.values()].sort((a, b) => Date.parse(a) - Date.parse(b))[0];
  if (!ids.length || !earliest) return new Map();
  // created_at selalu ≥ tanggal transaksi, jadi mutasi yang dicatat sebelum waktu hitung terawal
  // pasti terjadi sebelumnya dan tidak perlu diambil.
  const later = await movementsCreatedAfter(exec, ids, earliest);
  const eff = await effectiveTimes(exec, later);
  return movementsAfterCountSplit(later.map((m) => ({ productId: m.productId, qty: m.qty, effectiveAt: eff.get(m.id) ?? m.createdAt })), countedAt);
}

/** Σ mutasi bersih sesudah waktu hitung (masuk − keluar). */
export async function movementsAfterCountedAt(exec: Reader, countedAt: Map<string, string>): Promise<Map<string, number>> {
  const split = await movementsAfterCountedAtSplit(exec, countedAt);
  return new Map([...split].map(([id, v]) => [id, v.in - v.out]));
}

/**
 * Stok sistem tiap produk outlet pada waktu `atIso` (rumus di stockAtCountTime):
 *   stok pada jam hitung = stok sekarang − masuk sesudahnya + keluar sesudahnya.
 * Angka ini sama persis dengan `systemQty` yang dipakai bila opname dengan waktu hitung itu diterapkan.
 */
export async function stockAtTime(
  outletId: string,
  atIso: string
): Promise<{ stock: Record<string, number>; breakdown: Record<string, { now: number; in: number; out: number }> }> {
  const rows = await db.select({ id: products.id, stockQty: products.stockQty }).from(products).where(eq(products.outletId, outletId));
  const after = await movementsAfterCountedAtSplit(db, new Map(rows.map((r) => [r.id, atIso])));
  const stock: Record<string, number> = {};
  const breakdown: Record<string, { now: number; in: number; out: number }> = {};
  for (const r of rows) {
    const a = after.get(r.id);
    stock[r.id] = stockAtCountTime(r.stockQty, a);
    if (a && (a.in || a.out)) breakdown[r.id] = { now: r.stockQty, in: a.in, out: a.out };
  }
  return { stock, breakdown };
}

/** Kartu stok satu produk (lihat buildStockCard): semua mutasi + saldo berjalan + selisih terhadap stok sistem. */
export async function getStockCard(outletId: string, productId: string) {
  const [p] = await db.select({ id: products.id, name: products.name, unit: products.unit, stockQty: products.stockQty }).from(products).where(and(eq(products.id, productId), eq(products.outletId, outletId))).limit(1);
  if (!p) throw Object.assign(new Error("Produk tidak ditemukan."), { status: 404 });
  const moves = await movementsCreatedAfter(db, [p.id], null);
  const eff = await effectiveTimes(db, moves);
  const card = buildStockCard(
    moves.map((m) => ({ id: m.id, type: m.type, qty: m.qty, note: m.note, createdAt: m.createdAt, effectiveAt: eff.get(m.id) ?? m.createdAt })),
    p.stockQty
  );

  // Pembatalan baris dobel (movement-reversal-rules.ts): baris mana yang boleh dibatalkan, sudah
  // dibatalkan, atau tampak dobel.
  const refIds = [...new Set(moves.map((m) => m.refId).filter((x): x is string => !!x))];
  const invoiceIds = new Set<string>();
  const opnameIds = new Set<string>();
  const orderIds = new Set<string>();
  const docStaff = new Map<string, string>();
  for (let i = 0; i < refIds.length; i += 500) {
    const chunk = refIds.slice(i, i + 500);
    for (const r of await db.select({ id: purchaseInvoices.id, staff: purchaseInvoices.staffUserId }).from(purchaseInvoices).where(inArray(purchaseInvoices.id, chunk))) {
      invoiceIds.add(r.id);
      if (r.staff) docStaff.set(r.id, r.staff);
    }
    for (const r of await db.select({ id: stockOpnames.id, staff: stockOpnames.staffUserId }).from(stockOpnames).where(inArray(stockOpnames.id, chunk))) {
      opnameIds.add(r.id);
      if (r.staff) docStaff.set(r.id, r.staff);
    }
    for (const r of await db.select({ id: orders.id, staff: orders.staffUserId }).from(orders).where(inArray(orders.id, chunk))) {
      orderIds.add(r.id);
      if (r.staff) docStaff.set(r.id, r.staff);
    }
  }
  // "Diinput oleh": staf yang tercatat di baris itu; bila kosong (baris lama/otomatis), staf pembuat
  // dokumen sumbernya (kasir order, pembuat invoice belanja, penghitung opname).
  const staffOf = (m: RawMovement): { id: string; fromDocument: boolean } | null =>
    m.staffUserId ? { id: m.staffUserId, fromDocument: false } : m.refId && docStaff.has(m.refId) ? { id: docStaff.get(m.refId)!, fromDocument: true } : null;
  const staffIds = [...new Set(moves.map((m) => staffOf(m)?.id).filter((x): x is string => !!x))];
  const staffNames = new Map<string, { name: string; role: string }>();
  for (let i = 0; i < staffIds.length; i += 500) {
    for (const r of await db.select({ id: staffUsers.id, name: staffUsers.name, role: staffUsers.role }).from(staffUsers).where(inArray(staffUsers.id, staffIds.slice(i, i + 500)))) staffNames.set(r.id, { name: r.name, role: r.role });
  }
  const reversedIds = new Set(moves.filter((m) => (m.note ?? "").startsWith(REVERSAL_NOTE_PREFIX) && m.refId).map((m) => m.refId as string));
  const duplicates = flagLikelyDuplicates(moves);
  // Invoice Belanja Supplier yang diedit: batal + catat ulang adalah riwayat koreksi, bukan belanja dobel.
  const invoiceHistory = invoiceCorrectionHistory(moves, invoiceIds);
  const byId = new Map(moves.map((m) => [m.id, m]));
  const rows = card.rows.map((r) => {
    const m = byId.get(r.id)!;
    const policy = reversalPolicy({ type: m.type, note: m.note, refId: m.refId, refIsPurchaseInvoice: !!m.refId && invoiceIds.has(m.refId), refIsOpname: !!m.refId && opnameIds.has(m.refId), alreadyReversed: reversedIds.has(m.id), refIsDeletedOrder: !!m.refId && !invoiceIds.has(m.refId) && !opnameIds.has(m.refId) && !orderIds.has(m.refId) });
    return {
      ...r,
      reversible: policy.allowed,
      reversalKind: policy.allowed ? policy.kind : null,
      blocked: policy.allowed ? null : policy.block,
      reversed: reversedIds.has(m.id),
      isReversal: (m.note ?? "").startsWith(REVERSAL_NOTE_PREFIX),
      likelyDuplicate: duplicates.has(m.id) && !invoiceHistory.corrected.has(m.id),
      /** Baris riwayat koreksi invoice yang sudah tergantikan (Σ nol) — disembunyikan secara bawaan. */
      superseded: invoiceHistory.superseded.has(m.id),
      /**
       * Pasangan "baris asli yang dibatalkan + baris pembatalannya" (jumlahnya nol, tanggal transaksi
       * sama) — disembunyikan secara bawaan supaya kartu stok bersih; datanya tetap ada untuk audit.
       */
      cancelledPair: reversedIds.has(m.id) || ((m.note ?? "").startsWith(REVERSAL_NOTE_PREFIX) && !!m.refId && byId.has(m.refId)),
      staffName: (() => {
        const st = staffOf(m);
        return st ? staffNames.get(st.id)?.name ?? null : null;
      })(),
      staffRole: (() => {
        const st = staffOf(m);
        return st ? staffNames.get(st.id)?.role ?? null : null;
      })(),
      /** true = nama diambil dari dokumen sumber (baris itu sendiri tidak mencatat staf). */
      staffFromDocument: staffOf(m)?.fromDocument ?? false,
    };
  });
  return { product: p, ...card, rows };
}

/**
 * Cek rumus kartu stok untuk seluruh produk outlet: stok sistem harus = Σ masuk − Σ keluar di kartu
 * stok. Produk dengan selisih (`gap`) biasanya produk lama yang dibuat sebelum "Stok awal" dicatat.
 */
export async function getLedgerGaps(outletId: string): Promise<{ productId: string; name: string; stockQty: number; ledgerBalance: number; gap: number }[]> {
  const rows = await db.select({ id: products.id, name: products.name, stockQty: products.stockQty }).from(products).where(eq(products.outletId, outletId));
  if (!rows.length) return [];
  const sums = new Map<string, number>();
  const ids = rows.map((r) => r.id);
  for (let i = 0; i < ids.length; i += 500) {
    const agg = await db
      .select({ productId: stockMovements.productId, total: sql<number>`coalesce(sum(${stockMovements.qty}), 0)::float8` })
      .from(stockMovements)
      .where(inArray(stockMovements.productId, ids.slice(i, i + 500)))
      .groupBy(stockMovements.productId);
    for (const a of agg) sums.set(a.productId, Number(a.total));
  }
  return rows
    .map((r) => ({ productId: r.id, name: r.name, stockQty: r.stockQty, ledgerBalance: sums.get(r.id) ?? 0, gap: r.stockQty - (sums.get(r.id) ?? 0) }))
    .filter((r) => r.gap !== 0);
}

export const OPENING_RECONCILE_NOTE = "Saldo awal kartu stok (rekonsiliasi)";

/**
 * Melengkapi kartu stok produk lama: satu baris "Saldo awal kartu stok" sebesar selisihnya, bertanggal
 * SEBELUM mutasi pertamanya, sehingga Σ kartu stok = stok sistem. Stok sistem dan nilai persediaan
 * TIDAK berubah (tanpa jurnal) — ini hanya melengkapi riwayat yang dulu tidak tercatat.
 */
/**
 * Pulihkan baris kartu stok yang ikut terhapus saat invoice dari Penerimaan PO dihapus permanen
 * (lihat ledger-repair-rules.ts). Hanya menambah baris riwayat — stok sistem & jurnal tidak berubah.
 */
export async function restoreDeletedPoInvoiceMovements(outletId: string, staffUserId?: string): Promise<{ restored: number }> {
  const gaps = await getLedgerGaps(outletId);
  if (!gaps.length) return { restored: 0 };
  const logs = await db
    .select({ beforeData: auditLogs.beforeData, createdAt: auditLogs.createdAt })
    .from(auditLogs)
    .where(and(eq(auditLogs.outletId, outletId), eq(auditLogs.action, "permanently_delete_purchase_invoice")));
  const productIds = new Set(gaps.map((g) => g.productId));
  const snapshots: SnapshotMovement[][] = [];
  for (const l of [...logs].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    try {
      const before = JSON.parse(l.beforeData ?? "null") as { movements?: SnapshotMovement[] } | null;
      const list = (before?.movements ?? []).filter((m) => productIds.has(m.productId));
      if (list.length) snapshots.push(list);
    } catch {
      // log rusak dilewati
    }
  }
  if (!snapshots.length) return { restored: 0 };
  const ids = snapshots.flat().map((m) => m.id);
  const existing = new Set<string>();
  for (let i = 0; i < ids.length; i += 500) {
    for (const r of await db.select({ id: stockMovements.id }).from(stockMovements).where(inArray(stockMovements.id, ids.slice(i, i + 500)))) existing.add(r.id);
  }
  const rows = pickRestorableMovements(snapshots, existing, new Map(gaps.map((g) => [g.productId, g.gap])));
  if (!rows.length) return { restored: 0 };
  const now = new Date().toISOString();
  await db.insert(stockMovements).values(
    rows.map((m) => ({
      id: m.id,
      productId: m.productId,
      type: m.type as "purchase_in" | "sale_out" | "adjustment" | "waste",
      qty: m.qty,
      unitCost: m.unitCost ?? null,
      note: m.note ?? null,
      refOrderId: m.refOrderId ?? null,
      staffUserId: null,
      createdAt: m.createdAt,
      updatedAt: now,
    }))
  );
  await logAudit({ outletId, staffUserId, action: "stock_ledger_restore_po_invoice_rows", entityType: "product", entityId: outletId, after: { restored: rows.length, ids: rows.map((r) => r.id).slice(0, 100) } });
  return { restored: rows.length };
}

export async function reconcileLedgerOpening(outletId: string, staffUserId?: string): Promise<{ products: number; restored: number }> {
  // Pertama pulihkan baris yang terhapus karena bug invoice PO (tepat di tanggal aslinya); sisanya
  // baru dilengkapi dengan baris "Saldo awal kartu stok".
  const { restored } = await restoreDeletedPoInvoiceMovements(outletId, staffUserId);
  return db.transaction(async (tx) => {
    const gaps = await getLedgerGaps(outletId);
    if (!gaps.length) return { products: 0, restored };
    const ids = gaps.map((g) => g.productId);
    await tx.select({ id: products.id }).from(products).where(inArray(products.id, ids)).for("update");
    const firstAt = new Map<string, string>();
    const created = new Map<string, string>();
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      for (const r of await tx.select({ productId: stockMovements.productId, first: sql<string>`min(${stockMovements.createdAt})` }).from(stockMovements).where(inArray(stockMovements.productId, chunk)).groupBy(stockMovements.productId)) firstAt.set(r.productId, r.first);
      for (const r of await tx.select({ id: products.id, createdAt: products.createdAt }).from(products).where(inArray(products.id, chunk))) created.set(r.id, r.createdAt);
    }
    const now = new Date().toISOString();
    await tx.insert(stockMovements).values(
      gaps.map((g) => {
        const first = firstAt.get(g.productId);
        const base = first ? Math.min(Date.parse(first) - 1000, Date.parse(created.get(g.productId) ?? first)) : Date.parse(created.get(g.productId) ?? now);
        return { productId: g.productId, type: "adjustment" as const, qty: g.gap, note: OPENING_RECONCILE_NOTE, staffUserId: staffUserId ?? null, createdAt: new Date(base).toISOString(), updatedAt: now };
      })
    );
    await logAudit({ outletId, staffUserId, action: "stock_ledger_reconcile", entityType: "product", entityId: outletId, after: { products: gaps.length, gaps: gaps.slice(0, 50) } });
    return { products: gaps.length, restored };
  });
}

/** Snapshot current system stock vs. counted actual stock — differences are applied when the opname is completed. */
export async function createStockOpname(input: CreateStockOpnameInput) {
  if (!Array.isArray(input.items) || input.items.length === 0) throw Object.assign(new Error("Belum ada produk yang dihitung."), { status: 400 });
  for (const item of input.items) {
    if (!Number.isInteger(item.actualQty) || item.actualQty < 0) {
      throw Object.assign(new Error("Hasil hitung fisik harus bilangan bulat 0 atau lebih."), { status: 400 });
    }
  }
  // Was one SELECT + one INSERT per counted product, sequentially — a full-catalog physical
  // count did 2x the SKU count in round trips. Now one batch SELECT (inArray) to snapshot
  // current system stock, then a single bulk INSERT for every counted line.
  const productIds = input.items.map((i) => i.productId);
  if (new Set(productIds).size !== productIds.length) {
    throw Object.assign(new Error("Ada produk yang dihitung lebih dari sekali dalam satu stock opname."), { status: 400 });
  }
  const productRows = productIds.length ? await db.select().from(products).where(inArray(products.id, productIds)) : [];
  const stockQtyById = new Map(productRows.map((p) => [p.id, p.stockQty]));
  const untracked = productRows.filter((p) => !isStockTracked(p));
  if (untracked.length > 0) {
    throw Object.assign(new Error(`Produk tidak dilacak stoknya tidak ikut stock opname: ${untracked.map((p) => p.name).join(", ")}.`), { status: 400 });
  }
  const inactive = productRows.filter((p) => p.isActive === false);
  if (inactive.length > 0) {
    throw Object.assign(new Error(`Produk nonaktif tidak ikut stock opname: ${inactive.map((p) => p.name).join(", ")}.`), { status: 400 });
  }
  // Produk ber-resep: penjualannya memotong bahan baku, bukan stok produk ini — selisih hitungnya palsu.
  const withRecipe = productIds.length ? new Set((await db.select({ productId: recipes.productId }).from(recipes).where(inArray(recipes.productId, productIds))).map((r) => r.productId)) : new Set<string>();
  if (withRecipe.size > 0) {
    throw Object.assign(new Error(`Produk ber-resep tidak dihitung langsung — hitung bahan bakunya: ${productRows.filter((p) => withRecipe.has(p.id)).map((p) => p.name).join(", ")}.`), { status: 400 });
  }
  if (productRows.length !== productIds.length || productRows.some((p) => p.outletId !== input.outletId)) {
    throw Object.assign(new Error("Ada produk yang tidak ditemukan di outlet ini."), { status: 400 });
  }

  // Header dibuat SETELAH validasi: dulu dibuat lebih dulu, sehingga setiap hitungan yang ditolak
  // meninggalkan draf kosong di Riwayat Stock Opname.
  const [opname] = await db
    .insert(stockOpnames)
    .values({
      outletId: input.outletId,
      warehouseId: input.warehouseId,
      staffUserId: input.staffUserId,
      status: "draft",
      opnameDate: opnameDateFromCountDate(input.countDate, new Date(), input.countTime),
      notes: isValidIdempotencyKey(input.idempotencyKey) ? IDEM_PREFIX + input.idempotencyKey : null,
    })
    .returning();

  const rows = input.items.map((item) => {
    const systemQty = stockQtyById.get(item.productId) ?? 0;
    return {
      stockOpnameId: opname.id,
      productId: item.productId,
      systemQty,
      actualQty: item.actualQty,
      differenceQty: item.actualQty - systemQty,
    };
  });
  if (rows.length > 0) await db.insert(stockOpnameItems).values(rows);

  return opname;
}

/**
 * Apply the counted differences to actual stock (adjustment stock movements) and lock the opname.
 * `countedAgoMs` (Mode Hitung Stok, hari ini): per produk, berapa ms sebelum diterapkan barang itu
 * dihitung — lihat itemCountedAt. Tanpa itu, waktu hitung = opnameDate.
 */
export async function completeStockOpname(stockOpnameId: string, opts: { countedAgoMs?: Record<string, unknown> } = {}) {
  const [opname] = await db.select().from(stockOpnames).where(eq(stockOpnames.id, stockOpnameId)).limit(1);
  if (!opname) throw new Error("Stock opname tidak ditemukan.");
  if (opname.status === "completed") throw new Error("Stock opname sudah selesai diproses.");

  const items = await db.select().from(stockOpnameItems).where(eq(stockOpnameItems.stockOpnameId, stockOpnameId));

  /*
   * Movements, every per-product adjustment, and the opname's own "completed" flag all commit as
   * one unit — and that flag is what makes this safe to retry.
   *
   * The previous version applied each piece separately, which created a genuinely dangerous
   * failure mode: if it died partway through the per-product updates, some products had already
   * been adjusted but the opname was still marked in-progress. The guard at the top of this
   * function only rejects an opname already marked "completed", so a staff member simply clicking
   * "Selesaikan" again would sail past it and apply the SAME differences a second time to the
   * products that had succeeded. A stock count that silently double-corrects is worse than one
   * that fails outright, because nothing about the result looks wrong.
   *
   * The per-product updates run sequentially here rather than chunked-parallel as before: a
   * transaction runs on a single connection, so Promise.all across it buys nothing and risks
   * interleaving. Stock opname is an occasional operation over a catalog of at most a few hundred
   * products — correctness is worth far more than the milliseconds this gives up.
   */
  const updatedOpname = await db.transaction(async (tx) => {
    // Kunci + cek status DI DALAM transaksi. Dulu status hanya dicek di luar, jadi klik "Terapkan"
    // berulang saat proses masih jalan menerapkan opname yang sama berkali-kali (data nyata:
    // OPN-95606b26 diterapkan 6x — stok bergeser 6x lipat dan 6 jurnal koreksi tercatat).
    await lockEntity(tx, `stock_opname:${stockOpnameId}`);
    const [fresh] = await tx.select({ status: stockOpnames.status }).from(stockOpnames).where(eq(stockOpnames.id, stockOpnameId)).limit(1);
    if (!fresh || fresh.status === "completed") {
      throw Object.assign(new Error("Stock opname sudah selesai diproses."), { status: 409 });
    }

    // Selisih dihitung ULANG terhadap stok SAAT INI (baris produk dikunci FOR UPDATE), bukan memakai
    // selisih yang disimpan saat draf dibuat. Dulu selisih lama ditambahkan begitu saja: bila ada
    // penjualan/belanja di antara hitung dan terapkan (atau draf lama diterapkan belakangan), stok
    // akhir tidak sama dengan hitungan fisik.
    const ids = items.map((i) => i.productId);
    const current = ids.length
      ? await tx.select({ id: products.id, stockQty: products.stockQty }).from(products).where(inArray(products.id, ids)).for("update")
      : [];
    const stockNow = new Map(current.map((p) => [p.id, p.stockQty]));

    // 2026-12-13: hasil hitung berlaku pada SAAT DIHITUNG, bukan saat tombol Terapkan ditekan.
    // Dulu stok langsung disamakan dengan hitungan, sehingga penjualan/belanja/koreksi yang tercatat
    // di antara hitung dan terapkan (hitung pagi–terapkan sore, atau hitung kemarin–input hari ini)
    // ikut terhapus — dan opname berikutnya selalu selisih sebesar transaksi itu. Sekarang stok akhir
    // = hasil hitung + mutasi tercatat sesudah waktu hitung (lihat opname-timing.ts).
    const nowMs = Date.now();
    const countedAt = new Map(items.map((i) => [i.productId, itemCountedAt(opname.opnameDate, opts.countedAgoMs?.[i.productId], nowMs)]));
    const afterCount = await movementsAfterCountedAt(tx, countedAt);

    const changed: { productId: string; differenceQty: number }[] = [];
    for (const item of items) {
      const now = stockNow.get(item.productId);
      if (now === undefined) continue;
      const { systemQty, differenceQty } = opnameDifference(item.actualQty, now, afterCount.get(item.productId) ?? 0);
      if (systemQty !== item.systemQty || differenceQty !== item.differenceQty) {
        await tx.update(stockOpnameItems).set({ systemQty, differenceQty }).where(eq(stockOpnameItems.id, item.id));
      }
      if (differenceQty !== 0) changed.push({ productId: item.productId, differenceQty });
    }

    // stockMovements rows are independent of each other — one bulk insert instead of N.
    if (changed.length > 0) {
      await tx.insert(stockMovements).values(
        changed.map((item) => ({
          productId: item.productId,
          // Selalu "adjustment": dulu kekurangan dicatat sebagai "waste", sehingga selisih hitung
          // ikut muncul sebagai barang rusak di Laporan Inventori.
          type: "adjustment" as const,
          qty: item.differenceQty,
          note: `Stock opname ${new Date(opname.opnameDate).toLocaleDateString("id-ID")}`,
          staffUserId: opname.staffUserId,
          // Tanggal transaksi = jam barang dihitung (selisih hitung berlaku saat itu), waktu dicatat
          // tersimpan di updated_at. Ref = opname agar kartu stok bisa merujuk dokumen sumbernya.
          refOrderId: opname.id,
          createdAt: countedAt.get(item.productId) ?? opname.opnameDate,
          updatedAt: new Date(nowMs).toISOString(),
        }))
      );
    }

    // Each product has its own delta, so this can't collapse into a single statement without a
    // hand-rolled SQL CASE.
    for (const item of changed) {
      await tx
        .update(products)
        .set({ stockQty: sql`${products.stockQty} + ${item.differenceQty}` })
        .where(eq(products.id, item.productId));
    }

    // Nilai selisih (harga modal) dikoreksi ke Persediaan dalam transaksi yang sama, lawannya akun
    // ekuitas "Koreksi Persediaan" (bawaan 3400) — sejak 2026-11-11 TIDAK masuk Laba Rugi (lihat
    // CONTRA.opname di inventory-postings.ts). Periode tertutup membuat postJournal gagal sehingga
    // seluruh opname dibatalkan, bukan setengah jalan.
    await postInventoryAdjustmentJournal(
      {
        outletId: opname.outletId,
        reason: "opname",
        lines: changed.map((item) => ({ productId: item.productId, qtyDelta: item.differenceQty })),
        reference: `OPN-${opname.id.slice(0, 8)}`,
        description: `Selisih stock opname ${new Date(opname.opnameDate).toLocaleDateString("id-ID")}`,
        sourceId: opname.id,
        staffUserId: opname.staffUserId ?? undefined,
      },
      tx
    );

    const [row] = await tx.update(stockOpnames).set({ status: "completed" }).where(eq(stockOpnames.id, stockOpnameId)).returning();
    return { row, applied: changed.length };
  });

  // A physical count can easily reveal a product is lower than the system thought — check
  // whether anything just crossed its minimum stock now that the correction is applied.
  await autoFillLowStockPurchaseOrders(opname.outletId);

  return { opname: updatedOpname.row, itemsApplied: updatedOpname.applied };
}

/**
 * Memindahkan jurnal koreksi stok LAMA dari Laba Rugi ke akun Koreksi Persediaan (ekuitas):
 *  - selisih stock opname (5310 / mapping "opname_difference"), dan
 *  - "Penyesuaian Barang" Tambah/Kurangi/Set ke jumlah (5340 / mapping "adjustment").
 * Barang rusak/waste (5320) TIDAK dipindahkan — itu memang beban. Stok tidak berubah, hanya
 * jurnalnya: jurnal lama di-void (pembalik bertanggal sama), lalu dicatat ulang dengan akun lawan
 * diganti. Idempoten: jurnal yang sudah tidak menyentuh 5310/5340 dilewati.
 */
const REPOST_MARK = " — koreksi persediaan";
const MOVED_REASON = "Dipindahkan ke Koreksi Persediaan";

/**
 * Perbaikan data (2026-11-12): tombol pindahkan yang diklik beberapa kali bersamaan dulu bisa
 * mencatat ulang jurnal yang SAMA berkali-kali (contoh nyata: OPN-95606b26 tercatat 6x Rp1.371.404),
 * sehingga Ekuitas Saldo Awal jadi minus jutaan. Untuk tiap jurnal asal yang di-void karena
 * dipindahkan, hanya boleh ada SATU catatan ulang; sisanya di-void. Idempoten.
 */
export async function removeDuplicateCorrectionReposts(outletId: string): Promise<{ voided: number; amount: number }> {
  const rows = await db
    .select()
    .from(journalEntries)
    .where(and(eq(journalEntries.outletId, outletId), eq(journalEntries.sourceType, "inventory_adjustment"), isNull(journalEntries.reversalOfEntryId)));
  const key = (sourceId: string | null, reference: string | null, description: string) => `${sourceId ?? ""}|${reference ?? ""}|${description}`;
  const expected = new Map<string, number>();
  for (const r of rows) {
    if (r.status === "void" && (r.voidReason ?? "").startsWith(MOVED_REASON)) {
      const k = key(r.sourceId, r.reference, r.description);
      expected.set(k, (expected.get(k) ?? 0) + 1);
    }
  }
  const reposts = new Map<string, typeof rows>();
  for (const r of rows) {
    if (r.status !== "posted" || !r.description.includes(REPOST_MARK)) continue;
    const base = r.description.slice(0, r.description.indexOf(REPOST_MARK));
    const k = key(r.sourceId, r.reference, base);
    reposts.set(k, [...(reposts.get(k) ?? []), r]);
  }
  let voided = 0;
  let amount = 0;
  for (const [k, list] of reposts) {
    const keep = Math.max(1, expected.get(k) ?? 1);
    if (list.length <= keep) continue;
    const extras = [...list].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)).slice(keep);
    for (const e of extras) {
      const lines = await db.select().from(journalLines).where(eq(journalLines.journalEntryId, e.id));
      await voidJournal(e.id, "Duplikat pemindahan ke Koreksi Persediaan (klik ganda)");
      voided++;
      amount += lines.reduce((s, l) => s + l.debit, 0);
    }
  }
  return { voided, amount: Math.round(amount) };
}

export async function reclassifyOpnameJournals(outletId: string): Promise<{ moved: number; amount: number; skipped: number; duplicatesVoided: number }> {
  const correctionId = await getMappedAccountId(outletId, "product", "opname_correction", "3400");
  const legacyIds = new Set([
    await getMappedAccountId(outletId, "product", "opname_difference", "5310").catch(() => ""),
    await getAccountIdByCode(outletId, "5310").catch(() => ""),
    await getMappedAccountId(outletId, "product", "adjustment", "5340").catch(() => ""),
    await getAccountIdByCode(outletId, "5340").catch(() => ""),
  ].filter((id) => id && id !== correctionId));
  if (legacyIds.size === 0) {
    const dup = await removeDuplicateCorrectionReposts(outletId);
    return { moved: 0, amount: 0, skipped: 0, duplicatesVoided: dup.voided };
  }

  const entries = await db
    .select()
    .from(journalEntries)
    .where(
      and(
        eq(journalEntries.outletId, outletId),
        eq(journalEntries.sourceType, "inventory_adjustment"),
        eq(journalEntries.status, "posted"),
        isNull(journalEntries.reversalOfEntryId)
      )
    );

  let moved = 0;
  let amount = 0;
  let skipped = 0;
  for (const entry of entries) {
    const lines = await db.select().from(journalLines).where(eq(journalLines.journalEntryId, entry.id));
    // Jurnal koreksi "Pembatalan kartu stok salah jurnal" (audit/stock-reversal.ts) SENGAJA mendebit
    // 5340 untuk menetralkan kredit 5340 yang hidup lagi — memindahkannya ke ekuitas membuat HPP minus
    // lagi (terjadi 2026-12-20). Dilewati.
    if ((entry.reference ?? "").startsWith("KOREKSI-BTL-")) {
      skipped++;
      continue;
    }
    const legacy = lines.filter((l) => legacyIds.has(l.accountId));
    if (legacy.length === 0) {
      skipped++;
      continue;
    }
    const done = await db.transaction(async (tx) => {
      // Kunci + baca ulang DI DALAM transaksi: dua klik bersamaan dulu sama-sama melihat "posted",
      // void kedua diam-diam dilewati, lalu KEDUANYA mencatat ulang → jurnal ganda.
      await lockEntity(tx, `journal:${entry.id}`);
      const [fresh] = await tx.select({ status: journalEntries.status }).from(journalEntries).where(eq(journalEntries.id, entry.id)).limit(1);
      if (!fresh || fresh.status !== "posted") return false;
      await voidJournal(entry.id, `${MOVED_REASON} (koreksi stok tidak masuk Laba Rugi)`, tx);
      const locked = await isPeriodLocked(outletId, entry.entryDate, tx);
      await postJournal(
        {
          outletId,
          entryDate: locked ? new Date().toISOString() : entry.entryDate,
          reference: entry.reference ?? undefined,
          description: `${entry.description}${REPOST_MARK}${locked ? ` (asal periode ${entry.entryDate.slice(0, 7)})` : ""}`,
          sourceType: entry.sourceType as JournalSourceType,
          sourceId: entry.sourceId ?? undefined,
          staffUserId: entry.staffUserId ?? undefined,
          lines: lines.map((l) => ({
            accountId: legacyIds.has(l.accountId) ? correctionId : l.accountId,
            debit: l.debit,
            credit: l.credit,
            description: legacyIds.has(l.accountId) ? "Koreksi persediaan" : (l.description ?? undefined),
          })),
        },
        tx
      );
      return true;
    });
    if (!done) {
      skipped++;
      continue;
    }
    moved++;
    amount += legacy.reduce((s, l) => s + l.debit - l.credit, 0);
  }
  const dup = await removeDuplicateCorrectionReposts(outletId);
  return { moved, amount: Math.round(amount), skipped, duplicatesVoided: dup.voided };
}

/**
 * Koreksi / hapus riwayat stock opname (Owner/Superuser — dicek di route).
 *
 * Opname yang sudah diterapkan telah mengubah stok dan membukukan selisihnya ke Persediaan ↔
 * Koreksi Persediaan. Karena itu koreksi TIDAK menulis ulang angka lama diam-diam:
 *  - Edit hasil hitung: selisih koreksi (hitung baru − hitung lama) diterapkan ke stok SAAT INI
 *    sebagai gerakan "adjustment" + jurnal Koreksi Persediaan, lalu baris opname diperbarui.
 *  - Hapus: semua selisih opname dibalik (stok dikembalikan, jurnal pembalik dicatat), baru
 *    catatan opname dihapus.
 * Penjualan/belanja yang terjadi sesudah opname tetap utuh. Semua dalam satu transaksi database;
 * periode akuntansi yang sudah dikunci membuat seluruh proses gagal (bukan setengah jalan).
 * Draf (belum diterapkan) cukup diubah/dihapus tanpa menyentuh stok.
 */
async function applyCorrection(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  opname: typeof stockOpnames.$inferSelect,
  deltas: { productId: string; qty: number }[],
  note: string,
  reference: string,
  staffUserId?: string
) {
  const lines = deltas.filter((d) => d.qty !== 0);
  if (lines.length === 0) return;
  await tx.select({ id: products.id }).from(products).where(inArray(products.id, lines.map((l) => l.productId))).for("update");
  // Koreksi/pembatalan opname berlaku pada tanggal hitung opname itu (bukan saat diedit), dengan ref ke opname.
  const nowIsoStr = new Date().toISOString();
  const effectiveAt = Date.parse(opname.opnameDate) < Date.parse(nowIsoStr) ? opname.opnameDate : nowIsoStr;
  await tx.insert(stockMovements).values(
    lines.map((l) => ({ productId: l.productId, type: "adjustment" as const, qty: l.qty, note, staffUserId: staffUserId ?? null, refOrderId: opname.id, createdAt: effectiveAt, updatedAt: nowIsoStr }))
  );
  for (const l of lines) {
    await tx.update(products).set({ stockQty: sql`${products.stockQty} + ${l.qty}` }).where(eq(products.id, l.productId));
  }
  await postInventoryAdjustmentJournal(
    { outletId: opname.outletId, reason: "opname", lines: lines.map((l) => ({ productId: l.productId, qtyDelta: l.qty })), reference, description: note, sourceId: opname.id, staffUserId },
    tx
  );
}

export async function editStockOpname(input: { stockOpnameId: string; outletId: string; items: { itemId: string; actualQty: number }[]; staffUserId?: string }) {
  for (const it of input.items) {
    if (!Number.isInteger(it.actualQty) || it.actualQty < 0) throw Object.assign(new Error("Hasil hitung fisik harus bilangan bulat 0 atau lebih."), { status: 400 });
  }
  const result = await db.transaction(async (tx) => {
    await lockEntity(tx, `stock_opname:${input.stockOpnameId}`);
    const [opname] = await tx.select().from(stockOpnames).where(eq(stockOpnames.id, input.stockOpnameId)).limit(1);
    if (!opname || opname.outletId !== input.outletId) throw Object.assign(new Error("Stock opname tidak ditemukan."), { status: 404 });
    const items = await tx.select().from(stockOpnameItems).where(eq(stockOpnameItems.stockOpnameId, opname.id));
    const byId = new Map(items.map((i) => [i.id, i]));
    const changes: { item: (typeof items)[number]; actualQty: number }[] = [];
    for (const it of input.items) {
      const item = byId.get(it.itemId);
      if (!item) throw Object.assign(new Error("Baris stock opname tidak ditemukan."), { status: 400 });
      if (item.actualQty !== it.actualQty) changes.push({ item, actualQty: it.actualQty });
    }
    if (changes.length === 0) return { changed: 0, before: [], after: [] };

    const date = new Date(opname.opnameDate).toLocaleDateString("id-ID");
    if (opname.status === "completed") {
      await applyCorrection(
        tx,
        opname,
        changes.map((c) => ({ productId: c.item.productId, qty: c.actualQty - c.item.actualQty })),
        `Koreksi stock opname ${date}`,
        `OPN-KOR-${opname.id.slice(0, 8)}`,
        input.staffUserId
      );
    }
    for (const c of changes) {
      await tx
        .update(stockOpnameItems)
        .set({ actualQty: c.actualQty, differenceQty: c.item.differenceQty + (c.actualQty - c.item.actualQty) })
        .where(eq(stockOpnameItems.id, c.item.id));
    }
    return {
      changed: changes.length,
      before: changes.map((c) => ({ productId: c.item.productId, actualQty: c.item.actualQty })),
      after: changes.map((c) => ({ productId: c.item.productId, actualQty: c.actualQty })),
      status: opname.status,
    };
  });
  if (result.changed > 0) {
    await logAudit({ outletId: input.outletId, staffUserId: input.staffUserId, action: "edit_stock_opname", entityType: "stock_opname", entityId: input.stockOpnameId, before: result.before, after: result.after });
    await autoFillLowStockPurchaseOrders(input.outletId);
  }
  return { changed: result.changed };
}

export async function deleteStockOpname(input: { stockOpnameId: string; outletId: string; staffUserId?: string }) {
  const snapshot = await db.transaction(async (tx) => {
    await lockEntity(tx, `stock_opname:${input.stockOpnameId}`);
    const [opname] = await tx.select().from(stockOpnames).where(eq(stockOpnames.id, input.stockOpnameId)).limit(1);
    if (!opname || opname.outletId !== input.outletId) throw Object.assign(new Error("Stock opname tidak ditemukan."), { status: 404 });
    const items = await tx.select().from(stockOpnameItems).where(eq(stockOpnameItems.stockOpnameId, opname.id));
    if (opname.status === "completed") {
      await applyCorrection(
        tx,
        opname,
        items.map((i) => ({ productId: i.productId, qty: -i.differenceQty })),
        `Pembatalan stock opname ${new Date(opname.opnameDate).toLocaleDateString("id-ID")}`,
        `OPN-BATAL-${opname.id.slice(0, 8)}`,
        input.staffUserId
      );
    }
    await tx.delete(stockOpnameItems).where(eq(stockOpnameItems.stockOpnameId, opname.id));
    await tx.delete(stockOpnames).where(eq(stockOpnames.id, opname.id));
    return { opname, items };
  });
  await logAudit({ outletId: input.outletId, staffUserId: input.staffUserId, action: "delete_stock_opname", entityType: "stock_opname", entityId: input.stockOpnameId, before: snapshot });
  if (snapshot.opname.status === "completed") await autoFillLowStockPurchaseOrders(input.outletId);
  return { deletedId: input.stockOpnameId, reverted: snapshot.opname.status === "completed" ? snapshot.items.filter((i) => i.differenceQty !== 0).length : 0 };
}
