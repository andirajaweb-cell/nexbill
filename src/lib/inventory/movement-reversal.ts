import { and, eq, isNull, like, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { journalEntries, orders, products, purchaseInvoices, stockMovements, stockOpnameItems, stockOpnames } from "@/db/schema";
import { postInventoryAdjustmentJournal } from "@/lib/accounting/inventory-postings";
import { isoDateKeys, legacyOpnameNoteDate } from "./opname-timing";
import { lockEntity, voidJournal } from "@/lib/accounting/journal";
import { logAudit } from "@/lib/audit/log";
import { onStockIn, onStockOut } from "./costing";
import { REVERSAL_NOTE_PREFIX, reversalPolicy } from "./movement-reversal-rules";

const BLOCK_MESSAGE: Record<string, string> = {
  purchase: "Baris belanja supplier dibatalkan lewat tab Belanja Supplier (Edit atau Hapus invoice-nya), supaya hutang/kas dan jurnalnya ikut dikoreksi.",
  source_document: "Baris ini berasal dari dokumen lain (pembatalan penjualan, sparepart, koreksi invoice) — batalkan lewat dokumen sumbernya.",
  system: "Baris buatan sistem ini tidak bisa dibatalkan dari kartu stok.",
  already_reversed: "Baris ini sudah dibatalkan.",
  is_reversal: "Baris pembatalan tidak bisa dibatalkan lagi.",
};

/**
 * Membatalkan satu baris kartu stok yang dobel dengan baris pembalik (lihat movement-reversal-rules.ts).
 * Satu transaksi: kunci produk & baris → cek belum dibatalkan → baris pembalik (tanggal transaksi
 * sama dengan aslinya) → stok sistem dikembalikan → lapisan FIFO → jurnal penyesuaian manual dibatalkan.
 */
export async function reverseStockMovement(input: { outletId: string; movementId: string; reason: string; staffUserId?: string }) {
  const reason = input.reason.trim().slice(0, 200);
  if (reason.length < 3) throw Object.assign(new Error("Tulis alasan pembatalan (mis. \"input dobel\")."), { status: 400 });

  const result = await db.transaction(async (tx) => {
    await lockEntity(tx, `stock_movement_reversal:${input.movementId}`);
    const [m] = await tx.select().from(stockMovements).where(eq(stockMovements.id, input.movementId)).limit(1);
    if (!m) throw Object.assign(new Error("Baris kartu stok tidak ditemukan."), { status: 404 });
    const [p] = await tx.select({ id: products.id, outletId: products.outletId, name: products.name, stockQty: products.stockQty }).from(products).where(eq(products.id, m.productId)).for("update");
    if (!p || p.outletId !== input.outletId) throw Object.assign(new Error("Baris kartu stok tidak ditemukan."), { status: 404 });

    const [inv] = m.refOrderId ? await tx.select({ id: purchaseInvoices.id }).from(purchaseInvoices).where(eq(purchaseInvoices.id, m.refOrderId)).limit(1) : [];
    const [opn] = m.refOrderId ? await tx.select({ id: stockOpnames.id, opnameDate: stockOpnames.opnameDate }).from(stockOpnames).where(eq(stockOpnames.id, m.refOrderId)).limit(1) : [];
    const [rev] = await tx
      .select({ id: stockMovements.id })
      .from(stockMovements)
      .where(and(eq(stockMovements.refOrderId, m.id), like(stockMovements.note, `${REVERSAL_NOTE_PREFIX}%`)))
      .limit(1);
    const [ord] = m.refOrderId ? await tx.select({ id: orders.id }).from(orders).where(eq(orders.id, m.refOrderId)).limit(1) : [];
    const policy = reversalPolicy({ type: m.type, note: m.note, refId: m.refOrderId, refIsPurchaseInvoice: !!inv, refIsOpname: !!opn, alreadyReversed: !!rev, refIsDeletedOrder: !!m.refOrderId && !inv && !opn && !ord });
    if (!policy.allowed) throw Object.assign(new Error(BLOCK_MESSAGE[policy.block]), { status: 400 });

    const delta = -m.qty;
    const now = new Date().toISOString();

    // Opname: cari opname-nya (ref baru, atau catatan "Stock opname d/m/yyyy" untuk baris lama)
    // supaya tanggal transaksi pembalik = jam hitung opname dan rinciannya ikut diperbarui.
    let opname: { id: string; opnameDate: string } | null = opn ?? null;
    if (policy.kind === "opname" && !opname) {
      const day = legacyOpnameNoteDate(m.note);
      if (day) {
        const cands = await tx
          .select({ id: stockOpnames.id, opnameDate: stockOpnames.opnameDate })
          .from(stockOpnameItems)
          .innerJoin(stockOpnames, eq(stockOpnames.id, stockOpnameItems.stockOpnameId))
          .where(and(eq(stockOpnameItems.productId, m.productId), eq(stockOpnames.outletId, input.outletId), eq(stockOpnames.status, "completed")));
        opname = cands.filter((c) => isoDateKeys(c.opnameDate).includes(day) && Date.parse(c.opnameDate) <= Date.parse(m.createdAt)).sort((a, b) => Date.parse(b.opnameDate) - Date.parse(a.opnameDate))[0] ?? null;
      }
    }
    const effectiveAt = opname && Date.parse(opname.opnameDate) < Date.parse(m.createdAt) ? opname.opnameDate : m.createdAt;
    const [row] = await tx
      .insert(stockMovements)
      .values({
        productId: m.productId,
        type: "adjustment",
        qty: delta,
        unitCost: m.unitCost,
        note: `${REVERSAL_NOTE_PREFIX}: ${m.note || m.type} — ${reason}`,
        refOrderId: m.id,
        staffUserId: input.staffUserId ?? null,
        // Tanggal transaksi = baris aslinya: baris dobel dianggap tidak pernah terjadi, jadi stok pada
        // tanggal mana pun (Mode Hitung) ikut benar. Waktu pembatalan ada di updated_at.
        createdAt: effectiveAt,
        updatedAt: now,
      })
      .returning();

    if (policy.kind !== "ledger_only") {
      await tx.update(products).set({ stockQty: sql`${products.stockQty} + ${delta}` }).where(eq(products.id, m.productId));
      // FIFO: lapisan biaya mengikuti arah pembalikan (no-op di outlet rata-rata). Untuk opname,
      // postInventoryAdjustmentJournal di bawah yang menggeser lapisannya.
      if (policy.kind !== "opname" && policy.kind !== "opening" && policy.kind !== "deleted_order") {
        if (delta > 0) await onStockIn(tx, { productId: m.productId, qty: delta, unitCost: m.unitCost, source: "restock", refId: m.id, stockBefore: p.stockQty });
        else if (delta < 0) await onStockOut(tx, { productId: m.productId, qty: -delta });
      }
    }
    let voidedJournal: string | null = null;
    if (policy.kind === "adjustment") {
      const [j] = await tx
        .select({ id: journalEntries.id })
        .from(journalEntries)
        // Bukan jurnal PEMBALIK (sourceId-nya sama): penyesuaian lama yang sudah dipindah ke Koreksi
        // Persediaan punya pembalik + jurnal ulang — yang dibatalkan harus jurnal ulangnya (bug 2026-12-15,
        // lihat audit/stock-reversal.ts).
        .where(
          and(
            eq(journalEntries.outletId, input.outletId),
            eq(journalEntries.sourceType, "inventory_adjustment"),
            eq(journalEntries.sourceId, m.id),
            eq(journalEntries.status, "posted"),
            isNull(journalEntries.reversalOfEntryId)
          )
        )
        .limit(1);
      if (j) {
        await voidJournal(j.id, `${REVERSAL_NOTE_PREFIX}: ${reason}`, tx);
        voidedJournal = j.id;
      }
    }
    if (policy.kind === "deleted_order") {
      // Stok yang dikembalikan saat transaksi dihapus permanen, dibatalkan: stok turun lagi dan
      // Persediaan ikut turun supaya Neraca = kartu stok. Penjualannya sendiri tidak bisa dipulihkan
      // (order, item, pembayaran, jurnalnya sudah terhapus) — lawannya Koreksi Persediaan (ekuitas).
      voidedJournal = await postInventoryAdjustmentJournal(
        {
          outletId: input.outletId,
          reason: "adjustment",
          lines: [{ productId: m.productId, qtyDelta: delta }],
          reference: `HAPUS-TRX-BTL-${m.id.slice(0, 8)}`,
          description: `${REVERSAL_NOTE_PREFIX}: ${m.note} — ${p.name} (${delta > 0 ? "+" : ""}${delta})`,
          sourceId: m.id,
          staffUserId: input.staffUserId,
        },
        tx
      );
    }
    if (policy.kind === "opening") {
      // Stok awal dihapus: jurnal Stok Awal dibalik (Ekuitas Saldo Awal ↔ Persediaan). Lapisan FIFO
      // ikut digeser di dalam postInventoryAdjustmentJournal.
      voidedJournal = await postInventoryAdjustmentJournal(
        {
          outletId: input.outletId,
          reason: "opening",
          lines: [{ productId: m.productId, qtyDelta: delta }],
          reference: `STOK-AWAL-BTL-${m.id.slice(0, 8)}`,
          description: `${REVERSAL_NOTE_PREFIX}: Stok awal — ${p.name} (${delta > 0 ? "+" : ""}${delta})`,
          sourceId: m.productId,
          staffUserId: input.staffUserId,
        },
        tx
      );
    }
    if (policy.kind === "opname") {
      // Jurnal opname satu untuk semua produk — dibalik khusus baris ini (Koreksi Persediaan, ekuitas).
      voidedJournal = await postInventoryAdjustmentJournal(
        {
          outletId: input.outletId,
          reason: "opname",
          lines: [{ productId: m.productId, qtyDelta: delta }],
          reference: `OPN-BTL-${m.id.slice(0, 8)}`,
          description: `${REVERSAL_NOTE_PREFIX}: ${m.note || "stock opname"} — ${p.name} (${delta > 0 ? "+" : ""}${delta})`,
          sourceId: opname?.id ?? m.id,
          staffUserId: input.staffUserId,
        },
        tx
      );
      // Rincian opname ikut disesuaikan agar Riwayat Stock Opname sama dengan kartu stok.
      if (opname) {
        const [item] = await tx.select().from(stockOpnameItems).where(and(eq(stockOpnameItems.stockOpnameId, opname.id), eq(stockOpnameItems.productId, m.productId))).limit(1);
        if (item) await tx.update(stockOpnameItems).set({ actualQty: item.actualQty + delta, differenceQty: item.differenceQty + delta }).where(eq(stockOpnameItems.id, item.id));
      }
    }
    return { original: m, reversal: row, product: p, kind: policy.kind, voidedJournal };
  });

  await logAudit({
    outletId: input.outletId,
    staffUserId: input.staffUserId,
    action: "reverse_stock_movement",
    entityType: "stock_movement",
    entityId: input.movementId,
    before: { product: result.product.name, type: result.original.type, qty: result.original.qty, note: result.original.note },
    after: { reversalId: result.reversal.id, qty: result.reversal.qty, kind: result.kind, voidedJournal: result.voidedJournal, reason },
  });
  return { reversalId: result.reversal.id, kind: result.kind };
}
