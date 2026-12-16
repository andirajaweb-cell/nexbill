import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { products, purchaseInvoices, purchaseOrderItems, purchaseOrders, stockMovements } from "@/db/schema";
import { lockEntity } from "@/lib/accounting/journal";
import { logAudit } from "@/lib/audit/log";
import { assertSupplierUsable } from "./suppliers";
import { getCostMethod, onStockOut } from "./costing";
import { recomputeCostPricesExcludingRef } from "./cost-replay";
import { voidPurchaseInvoice } from "./purchase-invoice-correction";
import { validatePoItems, type PoItemInput } from "./purchase-order-rules";

const fail = (message: string, status = 400) => Object.assign(new Error(message), { status });

async function loadPo(outletId: string, poId: string) {
  const [po] = await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, poId)).limit(1);
  if (!po || po.outletId !== outletId) throw fail("Purchase order tidak ditemukan.", 404);
  return po;
}

/**
 * Edit PO (Inventory › Purchase Order). Sebelum ada barang diterima: supplier, item (produk, qty,
 * harga), catatan, dan tanggal perkiraan bebas diubah. Setelah ada penerimaan: hanya catatan &
 * tanggal perkiraan — jumlah/harga barang yang sudah masuk dikoreksi lewat invoice-nya di Belanja
 * Supplier (Edit), supaya stok, HPP, hutang, dan jurnal ikut benar.
 */
export async function updatePurchaseOrder(input: {
  outletId: string;
  poId: string;
  supplierId?: string;
  notes?: string | null;
  expectedDate?: string | null;
  items?: PoItemInput[];
  staffUserId?: string;
}) {
  const before = await loadPo(input.outletId, input.poId);
  if (before.status === "cancelled") throw fail("PO ini sudah dibatalkan.");
  const result = await db.transaction(async (tx) => {
    await lockEntity(tx, `purchase_order:${input.poId}`);
    const items = await tx.select().from(purchaseOrderItems).where(eq(purchaseOrderItems.purchaseOrderId, input.poId));
    const anyReceived = items.some((i) => i.qtyReceived > 0) || before.status === "received" || before.status === "partially_received";
    const patch: Partial<typeof purchaseOrders.$inferInsert> = {};
    if (input.notes !== undefined) patch.notes = input.notes?.trim() ? input.notes.trim().slice(0, 500) : null;
    if (input.expectedDate !== undefined) patch.expectedDate = input.expectedDate || null;

    const changesGoods = input.items !== undefined || (input.supplierId !== undefined && input.supplierId !== before.supplierId);
    if (changesGoods && anyReceived) {
      throw fail("Barang PO ini sudah diterima — ubah jumlah/harga lewat invoice-nya di tab Belanja Supplier (Edit), atau hapus PO-nya. Di sini hanya catatan & tanggal perkiraan yang bisa diubah.");
    }
    if (input.supplierId !== undefined && input.supplierId !== before.supplierId) {
      await assertSupplierUsable(input.outletId, input.supplierId);
      patch.supplierId = input.supplierId;
    }
    if (input.items !== undefined) {
      const check = validatePoItems(input.items);
      if (!check.ok) throw fail(check.error);
      const ids = [...new Set(check.items.map((i) => i.productId))];
      const owned = await tx.select({ id: products.id }).from(products).where(and(inArray(products.id, ids), eq(products.outletId, input.outletId)));
      if (owned.length !== ids.length) throw fail("Ada produk yang tidak ditemukan di outlet ini.");
      await tx.delete(purchaseOrderItems).where(eq(purchaseOrderItems.purchaseOrderId, input.poId));
      await tx.insert(purchaseOrderItems).values(check.items.map((i) => ({ purchaseOrderId: input.poId, productId: i.productId, qtyOrdered: i.qtyOrdered, unitCost: i.unitCost })));
      patch.totalAmount = check.total;
    }
    if (Object.keys(patch).length) await tx.update(purchaseOrders).set(patch).where(eq(purchaseOrders.id, input.poId));
    const [after] = await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, input.poId)).limit(1);
    return { after, oldItems: items };
  });
  await logAudit({
    outletId: input.outletId,
    staffUserId: input.staffUserId,
    action: "edit_purchase_order",
    entityType: "purchase_order",
    entityId: input.poId,
    before: { po: before, items: result.oldItems },
    after: { po: result.after, items: input.items ?? null },
  });
  return result.after;
}

/**
 * Hapus PO.
 *  - Belum ada barang diterima & belum ada invoice → PO dan itemnya dihapus permanen (tidak pernah
 *    memengaruhi stok/jurnal).
 *  - Sudah diterima → semua efeknya dibatalkan dulu: setiap invoice-nya dibatalkan lewat jalur yang
 *    sama dengan Hapus invoice di Belanja Supplier (stok, harga modal, hutang, pembayaran, jurnal
 *    dibalik), penerimaan tanpa invoice dibalik stoknya, lalu PO ditandai "cancelled" (tetap ada
 *    sebagai jejak karena invoice yang dibatalkan merujuknya).
 */
export async function deletePurchaseOrder(input: { outletId: string; poId: string; reason: string; staffUserId?: string }) {
  const reason = input.reason.trim().slice(0, 200) || "PO dihapus";
  const po = await loadPo(input.outletId, input.poId);
  const items = await db.select().from(purchaseOrderItems).where(eq(purchaseOrderItems.purchaseOrderId, po.id));
  const invoices = await db.select({ id: purchaseInvoices.id, status: purchaseInvoices.status }).from(purchaseInvoices).where(eq(purchaseInvoices.purchaseOrderId, po.id));

  if (!items.some((i) => i.qtyReceived > 0) && invoices.length === 0) {
    await db.transaction(async (tx) => {
      await lockEntity(tx, `purchase_order:${po.id}`);
      await tx.delete(purchaseOrderItems).where(eq(purchaseOrderItems.purchaseOrderId, po.id));
      await tx.delete(purchaseOrders).where(eq(purchaseOrders.id, po.id));
    });
    await logAudit({ outletId: input.outletId, staffUserId: input.staffUserId, action: "delete_purchase_order", entityType: "purchase_order", entityId: po.id, before: { po, items }, after: { deleted: true, reason } });
    return { deleted: true as const, invoicesCancelled: 0, stockReversed: 0 };
  }
  if (po.status === "cancelled" && invoices.every((i) => i.status === "cancelled") && !items.some((i) => i.qtyReceived > 0)) {
    throw fail("PO ini sudah dibatalkan sebelumnya.");
  }

  // 1) Invoice dari PO ini — masing-masing transaksi sendiri (jalur yang sudah teruji di Belanja Supplier).
  let invoicesCancelled = 0;
  for (const inv of invoices) {
    if (inv.status === "cancelled") continue;
    await voidPurchaseInvoice(inv.id, `PO dihapus: ${reason}`, input.staffUserId);
    invoicesCancelled++;
  }

  // 2) Penerimaan tanpa invoice (qtyReceived yang tersisa) → stok dibalik, lalu PO dibatalkan.
  const stockReversed = await db.transaction(async (tx) => {
    await lockEntity(tx, `purchase_order:${po.id}`);
    const fresh = await tx.select().from(purchaseOrderItems).where(eq(purchaseOrderItems.purchaseOrderId, po.id));
    const left = fresh.filter((i) => i.qtyReceived > 0);
    const isFifo = (await getCostMethod(po.outletId, tx)) === "fifo";
    for (const it of left) {
      if (isFifo) await onStockOut(tx, { productId: it.productId, qty: it.qtyReceived, preferRefId: po.id });
      await tx.insert(stockMovements).values({
        productId: it.productId,
        type: "adjustment",
        qty: -it.qtyReceived,
        unitCost: it.unitCost,
        note: `Pembatalan penerimaan PO ${po.poNumber ?? po.id.slice(0, 8)} — ${reason}`,
        refOrderId: po.id,
        staffUserId: input.staffUserId ?? null,
      });
      await tx.update(products).set({ stockQty: sql`${products.stockQty} - ${it.qtyReceived}` }).where(eq(products.id, it.productId));
      await tx.update(purchaseOrderItems).set({ qtyReceived: 0 }).where(eq(purchaseOrderItems.id, it.id));
    }
    if (left.length && !isFifo) await recomputeCostPricesExcludingRef([...new Set(left.map((i) => i.productId))], po.id, tx);
    await tx.update(purchaseOrders).set({ status: "cancelled" }).where(and(eq(purchaseOrders.id, po.id), ne(purchaseOrders.status, "cancelled")));
    return left.length;
  });

  await logAudit({
    outletId: input.outletId,
    staffUserId: input.staffUserId,
    action: "cancel_purchase_order",
    entityType: "purchase_order",
    entityId: po.id,
    before: { po, items },
    after: { status: "cancelled", reason, invoicesCancelled, stockReversed },
  });
  return { deleted: false as const, invoicesCancelled, stockReversed };
}
