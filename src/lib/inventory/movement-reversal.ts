import { and, eq, like, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { journalEntries, products, purchaseInvoices, stockMovements, stockOpnames } from "@/db/schema";
import { lockEntity, voidJournal } from "@/lib/accounting/journal";
import { logAudit } from "@/lib/audit/log";
import { onStockIn, onStockOut } from "./costing";
import { REVERSAL_NOTE_PREFIX, reversalPolicy } from "./movement-reversal-rules";

const BLOCK_MESSAGE: Record<string, string> = {
  purchase: "Baris belanja supplier dibatalkan lewat tab Belanja Supplier (Edit atau Hapus invoice-nya), supaya hutang/kas dan jurnalnya ikut dikoreksi.",
  opname: "Baris stock opname dibatalkan lewat Riwayat Stock Opname (Edit atau Hapus opname-nya).",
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
    const [opn] = m.refOrderId ? await tx.select({ id: stockOpnames.id }).from(stockOpnames).where(eq(stockOpnames.id, m.refOrderId)).limit(1) : [];
    const [rev] = await tx
      .select({ id: stockMovements.id })
      .from(stockMovements)
      .where(and(eq(stockMovements.refOrderId, m.id), like(stockMovements.note, `${REVERSAL_NOTE_PREFIX}%`)))
      .limit(1);
    const policy = reversalPolicy({ type: m.type, note: m.note, refId: m.refOrderId, refIsPurchaseInvoice: !!inv, refIsOpname: !!opn, alreadyReversed: !!rev });
    if (!policy.allowed) throw Object.assign(new Error(BLOCK_MESSAGE[policy.block]), { status: 400 });

    const delta = -m.qty;
    const now = new Date().toISOString();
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
        createdAt: m.createdAt,
        updatedAt: now,
      })
      .returning();

    if (policy.kind !== "ledger_only") {
      await tx.update(products).set({ stockQty: sql`${products.stockQty} + ${delta}` }).where(eq(products.id, m.productId));
      // FIFO: lapisan biaya mengikuti arah pembalikan (no-op di outlet rata-rata).
      if (delta > 0) await onStockIn(tx, { productId: m.productId, qty: delta, unitCost: m.unitCost, source: "restock", refId: m.id, stockBefore: p.stockQty });
      else if (delta < 0) await onStockOut(tx, { productId: m.productId, qty: -delta });
    }
    let voidedJournal: string | null = null;
    if (policy.kind === "adjustment") {
      const [j] = await tx
        .select({ id: journalEntries.id })
        .from(journalEntries)
        .where(and(eq(journalEntries.outletId, input.outletId), eq(journalEntries.sourceType, "inventory_adjustment"), eq(journalEntries.sourceId, m.id), eq(journalEntries.status, "posted")))
        .limit(1);
      if (j) {
        await voidJournal(j.id, `${REVERSAL_NOTE_PREFIX}: ${reason}`, tx);
        voidedJournal = j.id;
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
