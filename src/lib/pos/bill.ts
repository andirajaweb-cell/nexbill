import { db } from "@/db/client";
import { orders, orderItems, outlets, products, payments, recipes, rentalSessions, promos } from "@/db/schema";
import { eq, and, inArray } from "drizzle-orm";
import { deductStockForItem } from "@/lib/inventory/stock";
import { validateVoucher, consumeVoucher } from "@/lib/pos/vouchers";
import { resolveKitchenStatus } from "@/lib/kitchen/routing";
import { roundBillTotal } from "@/lib/pos/rounding";

export interface BillItemInput {
  productId?: string | null;
  description: string;
  qty: number;
  unitPrice: number;
}

/**
 * Create the single unified bill for a rental session, called the moment the
 * session starts. F&B items get appended to this same order throughout the
 * session (see addItemsToBill) instead of spawning separate invoices, and
 * stopRentalSession finalizes it by inserting the rental charge line rather
 * than creating a new order.
 */
export async function openBillForSession(params: {
  outletId: string;
  customerId?: string | null;
  rentalSessionId: string;
  staffUserId?: string | null;
  shiftId?: string | null;
}) {
  const [order] = await db
    .insert(orders)
    .values({
      outletId: params.outletId,
      customerId: params.customerId,
      rentalSessionId: params.rentalSessionId,
      status: "open",
      subtotal: 0,
      discount: 0,
      tax: 0,
      serviceCharge: 0,
      total: 0,
      staffUserId: params.staffUserId,
      shiftId: params.shiftId,
      source: "pos",
    })
    .returning();
  return order;
}

export async function getOpenBillForSession(rentalSessionId: string) {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.rentalSessionId, rentalSessionId), eq(orders.status, "open")))
    .limit(1);
  return order ?? null;
}

/** Recompute subtotal/tax/service-charge/total from current (non-cancelled) items + the bill's persisted discount/tax/service-charge settings. */
export async function recomputeBillTotals(orderId: string) {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) throw new Error("Bill tidak ditemukan.");

  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  const activeItems = items.filter((i) => i.kitchenStatus !== "cancelled");
  const subtotal = activeItems.reduce((s, i) => s + i.lineTotal, 0);

  const [outlet] = await db.select().from(outlets).where(eq(outlets.id, order.outletId)).limit(1);
  const taxableBase = Math.max(0, subtotal - order.discount);
  const tax = order.applyTax ? Math.round((taxableBase * (outlet?.taxPercent ?? 0)) / 100) : 0;
  const serviceCharge = order.applyServiceCharge ? Math.round((taxableBase * (outlet?.serviceChargePercent ?? 0)) / 100) : 0;
  const { total, adjustment: roundingAdjustment } = roundBillTotal(taxableBase + tax + serviceCharge, outlet?.billTotalRoundingUnit, outlet?.billTotalRoundingMode);

  const [updated] = await db.update(orders).set({ subtotal, tax, serviceCharge, total, roundingAdjustment }).where(eq(orders.id, orderId)).returning();
  return updated;
}

/** Add F&B (or any product) items to an already-open bill mid-session — no new invoice, stock deducts immediately. */
export async function addItemsToBill(orderId: string, items: BillItemInput[], staffUserId?: string) {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) throw new Error("Bill tidak ditemukan.");
  if (order.status !== "open") throw new Error("Bill sudah ditutup, tidak bisa menambah item baru.");

  // Batch-resolve kitchen routing for every product in this call up front (one query each,
  // regardless of how many line items reference the same product) instead of a query per item —
  // see lib/kitchen/routing.ts's resolveKitchenStatus for the actual decision logic.
  const productIds = Array.from(new Set(items.map((i) => i.productId).filter((id): id is string => !!id)));
  const productRows = productIds.length
    ? await db.select({ id: products.id, category: products.category, sendToKitchen: products.sendToKitchen }).from(products).where(inArray(products.id, productIds))
    : [];
  const productById = new Map(productRows.map((p) => [p.id, p]));
  const recipeRows = productIds.length ? await db.select({ productId: recipes.productId }).from(recipes).where(inArray(recipes.productId, productIds)) : [];
  const productIdsWithRecipe = new Set(recipeRows.map((r) => r.productId));

  for (const item of items) {
    if (item.qty <= 0) throw new Error("Qty item harus lebih dari 0.");
    const lineTotal = item.qty * item.unitPrice;
    const kitchenStatus = item.productId
      ? resolveKitchenStatus(productById.get(item.productId), productIdsWithRecipe.has(item.productId))
      : "served";
    await db.insert(orderItems).values({
      orderId,
      productId: item.productId ?? null,
      description: item.description,
      qty: item.qty,
      unitPrice: item.unitPrice,
      lineTotal,
      itemType: "product",
      kitchenStatus,
    });
    if (item.productId) {
      await deductStockForItem(item.productId, item.qty, orderId, staffUserId ?? undefined);
    }
  }

  return recomputeBillTotals(orderId);
}

/** Insert (first time) or update (on extend-then-stop-again edge cases) the rental charge line — called from stopRentalSession.
 * When rentalSessionId is provided, the existing-row lookup is scoped to that session too — this
 * matters when a single order carries rental items from more than one session (e.g. two TVs billed
 * together before any merge), so stopping one session's rental never overwrites another's line item. */
export async function upsertRentalLineItem(orderId: string, params: { description: string; amount: number; rentalSessionId?: string }) {
  const conditions = [eq(orderItems.orderId, orderId), eq(orderItems.itemType, "rental")];
  if (params.rentalSessionId) conditions.push(eq(orderItems.rentalSessionId, params.rentalSessionId));

  const [existing] = await db
    .select()
    .from(orderItems)
    .where(and(...conditions))
    .limit(1);

  if (existing) {
    await db
      .update(orderItems)
      .set({ description: params.description, qty: 1, unitPrice: params.amount, lineTotal: params.amount })
      .where(eq(orderItems.id, existing.id));
  } else {
    await db.insert(orderItems).values({
      orderId,
      productId: null,
      rentalSessionId: params.rentalSessionId ?? null,
      description: params.description,
      qty: 1,
      unitPrice: params.amount,
      lineTotal: params.amount,
      itemType: "rental",
      kitchenStatus: "served",
    });
  }

  return recomputeBillTotals(orderId);
}

/** Apply discount/voucher/tax/service-charge at checkout time (after the rental has stopped, before payment). */
export async function updateBillCheckoutOptions(
  orderId: string,
  opts: { discount?: number; voucherCode?: string | null; applyTax?: boolean; applyServiceCharge?: boolean }
) {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) throw new Error("Bill tidak ditemukan.");

  let discount = opts.discount ?? order.discount;
  let voucherId = order.voucherId;

  if (opts.voucherCode) {
    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
    const subtotalNow = items.filter((i) => i.kitchenStatus !== "cancelled").reduce((s, i) => s + i.lineTotal, 0);
    const validation = await validateVoucher(order.outletId, opts.voucherCode, subtotalNow, order.customerId);
    if (!validation.valid) throw new Error(validation.reason);
    voucherId = validation.voucher!.id;
    discount = (opts.discount ?? 0) + validation.discountAmount;
    await consumeVoucher(voucherId);
  }

  await db
    .update(orders)
    .set({
      discount,
      voucherId,
      applyTax: opts.applyTax ?? order.applyTax,
      applyServiceCharge: opts.applyServiceCharge ?? order.applyServiceCharge,
    })
    .where(eq(orders.id, orderId));

  return recomputeBillTotals(orderId);
}

export interface BillBreakdown {
  order: typeof orders.$inferSelect;
  items: (typeof orderItems.$inferSelect)[];
  rentalSubtotal: number;
  fnbSubtotal: number;
  miscSubtotal: number;
  accessorySubtotal: number;
  fnbItemCount: number;
  payments: (typeof payments.$inferSelect)[];
  paidTotal: number;
  balanceDue: number;
  /** Ringkasan sesi rental untuk rincian bill (jam main, rencana, tambahan waktu, jeda, paket). null untuk order non-rental. */
  rentalSession?: {
    startedAt: string;
    endedAt: string | null;
    playedMinutes: number;
    plannedMinutes: number | null;
    extendedMinutes: number;
    pausedMinutes: number;
    ratePerHour: number;
    customerName: string | null;
    packageName: string | null;
  } | null;
}

/** Full bill view used by the invoice screen and the live billing board — subtotals split by Rental vs F&B vs accessory vs misc, plus payment/split-payment status. */
export async function getBillBreakdown(orderId: string): Promise<BillBreakdown | null> {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) return null;

  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  const activeItems = items.filter((i) => i.kitchenStatus !== "cancelled");

  const rentalSubtotal = activeItems.filter((i) => i.itemType === "rental").reduce((s, i) => s + i.lineTotal, 0);
  const fnbSubtotal = activeItems.filter((i) => i.itemType === "product").reduce((s, i) => s + i.lineTotal, 0);
  const miscSubtotal = activeItems.filter((i) => i.itemType === "misc").reduce((s, i) => s + i.lineTotal, 0);
  const accessorySubtotal = activeItems.filter((i) => i.itemType === "accessory").reduce((s, i) => s + i.lineTotal, 0);
  const fnbItemCount = activeItems.filter((i) => i.itemType === "product").length;

  const orderPayments = await db.select().from(payments).where(eq(payments.orderId, orderId));
  const paidTotal = orderPayments.filter((p) => p.status === "success").reduce((s, p) => s + p.amount, 0);
  const balanceDue = Math.max(0, Math.round((order.total - paidTotal) * 100) / 100);

  let rentalSession: BillBreakdown["rentalSession"] = null;
  if (order.rentalSessionId) {
    const [s] = await db.select().from(rentalSessions).where(eq(rentalSessions.id, order.rentalSessionId)).limit(1);
    if (s) {
      const end = s.endedAt ? Date.parse(s.endedAt) : Date.now();
      const pauseMs = (s.accumulatedPauseMs || 0) + (s.status === "paused" && s.pausedAt && !s.endedAt ? Date.now() - Date.parse(s.pausedAt) : 0);
      const [promo] = s.promoId ? await db.select({ name: promos.name }).from(promos).where(eq(promos.id, s.promoId)).limit(1) : [];
      rentalSession = {
        startedAt: s.startedAt,
        endedAt: s.endedAt,
        playedMinutes: Math.max(0, Math.round((end - Date.parse(s.startedAt) - pauseMs) / 60000)),
        plannedMinutes: s.plannedMinutes,
        extendedMinutes: s.extendedMinutes || 0,
        pausedMinutes: Math.round(pauseMs / 60000),
        ratePerHour: s.ratePerHour,
        customerName: s.customerName,
        packageName: promo?.name ?? null,
      };
    }
  }

  return { order, items, rentalSubtotal, fnbSubtotal, miscSubtotal, accessorySubtotal, fnbItemCount, payments: orderPayments, paidTotal, balanceDue, rentalSession };
}
