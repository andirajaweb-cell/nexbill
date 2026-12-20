import { PaymentGateway, PaymentMethod, PaymentRequest } from "./types";
import { findReusablePendingPayment } from "./pending-rules";
import { cashGateway } from "./adapters/cash";
import { bukupayGateway } from "./adapters/bukupay";
import { ipaymuCrossBorderGateway, ipaymuHostedGateway } from "./adapters/ipaymu";
import { manualGateway } from "./adapters/manual";
import { db, type DbOrTx } from "@/db/client";
import { payments, orders, receivables } from "@/db/schema";
import { eq, and, sql, ne } from "drizzle-orm";
import { postSalesJournal, postReceivableSettlement, postDepositJournal } from "@/lib/accounting/postings";
import { applyLoyaltyAndSpending } from "@/lib/membership/loyalty";
import { resyncIfReceivableStale } from "@/lib/accounting/reconciliation-resync";
import { runAfterResponse } from "@/lib/push/defer";
import { notifyPaymentReceived } from "@/lib/push/triggers";

// Partial, not Record<PaymentMethod, PaymentGateway>: several PaymentMethod keys (the outlet-
// facing ipaymu_qris/va_*/dana/shopeepay/alfamart/indomaret channels — see the comment below)
// deliberately have NO live gateway registered anymore. resolveGateway()'s fallback already
// handles a missing entry by returning the generic manual/staff-confirmed gateway, so this was
// always meant to be a lookup table with gaps, not a totally-exhaustive one.
const registry: Partial<Record<PaymentMethod, PaymentGateway>> = {
  cash: cashGateway,
  bukupay: bukupayGateway,
  transfer: manualGateway("transfer", "TRF"),
  card: manualGateway("card", "CARD"),
  // qris/dana/gopay deliberately have NO live gateway (the Fastpay H2H adapter that used to back
  // all three was deleted 2026-09-16 — NEXBILL never held a Fastpay merchant account, so those
  // channels were running on mock numbers). They now fall through resolveGateway() to
  // manualGateway: the outlet shows its OWN static QRIS or e-wallet account and the cashier marks
  // the payment received. That is the correct shape anyway — a customer paying an outlet must land
  // in the OUTLET's account, never in a NEXBILL-held aggregator balance.
  // NEXBILL's IPAYMU_VA/IPAYMU_API_KEY account is provisioned for merchant/outlet → NEXBILL
  // payments only (subscription invoices, platform purchases — see lib/subscription/service.ts
  // and dashboard/billing). Both keys below back THAT flow, never outlet POS/Rental checkout.
  ipaymu_crossborder: ipaymuCrossBorderGateway,
  ipaymu_hosted: ipaymuHostedGateway,
  // The outlet-facing "ipaymu_qris"/"ipaymu_va_bca"/etc. channels (and their "Aktifkan Kanal
  // iPaymu" quick-add panel on dashboard/payments) were removed 2026-09-13 — that offered outlets
  // a way to collect CUSTOMER payments through NEXBILL's own shared iPaymu account, which would
  // have deposited the customer's money into NEXBILL's balance instead of the outlet's. Any
  // pre-existing paymentMethods row still using one of those keys (from before this fix) now
  // resolves via resolveGateway()'s fallback below to the generic manual/staff-confirmed gateway
  // instead — still usable at checkout, just no longer actually calling iPaymu.
};

export interface OrderPaymentSummary {
  order: typeof orders.$inferSelect;
  payments: (typeof payments.$inferSelect)[];
  paidTotal: number;
  remaining: number;
  fullyPaid: boolean;
}

/** Sum of successful payments against an order vs. its total — the basis for split/partial payment and the "partial" order status. */
export async function getOrderPaymentSummary(orderId: string, dbc: DbOrTx = db): Promise<OrderPaymentSummary | null> {
  const [order] = await dbc.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) return null;

  const allPayments = await dbc.select().from(payments).where(eq(payments.orderId, orderId));
  const paidTotal = allPayments.filter((p) => p.status === "success").reduce((s, p) => s + p.amount, 0);
  const remaining = Math.max(0, Math.round((order.total - paidTotal) * 100) / 100);

  return { order, payments: allPayments, paidTotal, remaining, fullyPaid: remaining <= 0.5 };
}

/**
 * Any of the 8 built-in methods resolves to its real gateway adapter above. A
 * custom method an owner added via the Pembayaran page (not in `registry`)
 * automatically falls back to the same generic manual/staff-confirmed gateway
 * that already backs "transfer" and "card" — no code change needed per new
 * channel, since there's no live API to call for a channel we don't know about.
 */
function resolveGateway(method: PaymentMethod): PaymentGateway {
  const known = registry[method];
  if (known) return known;
  const prefix = method.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) || "PAY";
  return manualGateway(method, prefix);
}

export async function initiatePayment(req: PaymentRequest) {
  const gateway = resolveGateway(req.method);
  if (req.amount <= 0) throw new Error("Jumlah pembayaran harus lebih dari 0.");

  return db.transaction(async (tx) => {
    // Serialize concurrent payment attempts for THIS order before the remaining-balance check
    // below even runs. Found in production: a Rp5.000 order ended up with THREE successful cash
    // payments of Rp5.000 each against it (Rp15.000 total) — every one individually looked like a
    // legitimate payment because getOrderPaymentSummary's "remaining" read the same stale, still-
    // fully-unpaid balance each time, since none of the earlier calls had committed yet. The most
    // likely trigger is a cashier double/triple-tapping "Bayar" on a touchscreen POS while waiting
    // on a slow response — there was no debounce on the button AND no idempotency here, so nothing
    // stopped 3 near-simultaneous calls from each creating and confirming their own payment row.
    // (This is also why the order sat "missing_gl" indefinitely: postSalesJournal's debit=credit
    // balance check correctly refused to post the resulting imbalanced journal, so the General
    // Ledger itself was never corrupted — but the extra phantom cash was still sitting in
    // Transaction Center / shift cash totals, which read straight from this `payments` table.)
    //
    // Same advisory-lock pattern as postSalesJournal's own race fix: transaction-scoped, released
    // automatically on commit/rollback, and safe under this project's pgbouncer transaction-mode
    // pooling (see the doc comment in db/client.ts) specifically because pg_advisory_xact_lock is
    // tied to the transaction rather than the underlying connection. A second concurrent call for
    // the SAME order blocks here until the first transaction finishes; by the time it wakes up,
    // the first payment is already committed, so its own remaining-balance check correctly sees
    // the reduced balance and rejects (rather than duplicating) an amount that no longer fits —
    // legitimate sequential split payments (cash then QRIS for the rest) are unaffected since the
    // client already awaits each call before firing the next one.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${req.orderId}))`);

    const summary = await getOrderPaymentSummary(req.orderId, tx);
    if (!summary) throw new Error("Order tidak ditemukan.");
    if (req.amount > summary.remaining + 0.5) {
      throw new Error(`Jumlah pembayaran (${req.amount}) melebihi sisa tagihan (${summary.remaining}).`);
    }

    // Bayar QRIS/transfer yang belum dikonfirmasi ditekan lagi (bug 2026-12-20: kartu "Arahkan
    // pelanggan membayar ke" QRIS Rp34.000 muncul berkali-kali) — pembayaran tertunda dengan metode &
    // nominal sama dipakai ulang, bukan dibuat baru. Ganti metode/nominal tetap membuat yang baru.
    const reusable = findReusablePendingPayment(summary.payments, req.method, req.amount, Date.now());
    if (reusable) return reusable;

    const result = await gateway.createPayment({ ...req, outletId: summary.order.outletId });

    const [row] = await tx
      .insert(payments)
      .values({
        orderId: req.orderId,
        method: req.method,
        amount: req.amount,
        status: result.status,
        providerRef: result.providerRef,
        qrString: result.qrString,
        qrImageUrl: result.qrImageUrl,
        feeAmount: result.feeAmount ?? 0,
        rawResponse: JSON.stringify(result.rawResponse ?? {}),
        expiresAt: result.expiresAt,
        shiftId: req.shiftId ?? null,
      })
      .returning();

    return row;
  });
}

/**
 * Runs once, the moment an order's cumulative successful payments first cover its
 * total (or the first payment already fully covers it — the common instant-pay
 * case): posts the accounting journal (aggregating cash across every split
 * payment, and a Piutang Usaha line if there's still a shortfall — see
 * postSalesJournal) and applies membership loyalty points. Best-effort — a bug
 * here must never make the cashier's payment confirmation itself fail, so
 * failures are logged rather than thrown. Check server logs / the Journal page
 * if numbers look off.
 */
async function runPostPaymentSideEffects(orderId: string) {
  try {
    await postSalesJournal(orderId);
  } catch (err) {
    console.error(`Gagal posting jurnal untuk order ${orderId}:`, err);
  }
  try {
    await applyLoyaltyAndSpending(orderId);
  } catch (err) {
    console.error(`Gagal update loyalty/membership untuk order ${orderId}:`, err);
  }
}

/**
 * Recomputes an order's status from its successful payments after one just
 * settled, and routes the accounting side effect to the right place:
 *
 * - No existing receivable + now fully paid (the common case: one payment
 *   covers the whole order) → posts the full sales journal + loyalty, exactly
 *   as before.
 * - No existing receivable + still short of the total → this is the FIRST
 *   partial payment: revenue is recognized in full right now via
 *   postSalesJournal, which books the shortfall to Piutang Usaha and creates
 *   the receivable (order status becomes "partial").
 * - An existing receivable for this order → revenue was already recognized;
 *   this payment (whatever its size) settles that receivable via
 *   postReceivableSettlement instead of touching revenue again. Loyalty only
 *   fires once the order is fully paid off.
 *
 * Idempotent throughout: markPaymentSuccess/markPaymentByProviderRef only
 * call this once per payment (their own status-transition guard), and
 * postSalesJournal/postReceivableSettlement have their own guards against
 * double-posting, so a stray retry/duplicate webhook is always safe.
 */
export async function settleOrderAfterPayment(orderId: string, paymentId: string) {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order || order.status === "paid") return;

  const successPayments = await db.select().from(payments).where(and(eq(payments.orderId, orderId), eq(payments.status, "success")));
  const paidTotal = successPayments.reduce((s, p) => s + p.amount, 0);
  const fullyPaid = paidTotal >= order.total - 0.5;
  const newStatus = fullyPaid ? "paid" : paidTotal > 0 ? "partial" : order.status;

  if (newStatus !== order.status) {
    await db.update(orders).set({ status: newStatus }).where(eq(orders.id, orderId));
  }
  // Lunas: pembayaran lain yang masih "menunggu konfirmasi" (mis. QRIS yang batal dipakai) dibatalkan,
  // supaya tidak bisa dikonfirmasi belakangan dan membuat bill terbayar dua kali.
  if (fullyPaid) {
    await db
      .update(payments)
      .set({ status: "expired" })
      .where(and(eq(payments.orderId, orderId), eq(payments.status, "pending"), ne(payments.kind, "deposit")));
  }

  const [existingReceivable] = await db.select().from(receivables).where(eq(receivables.orderId, orderId)).limit(1);

  if (existingReceivable) {
    const [justSucceeded] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
    if (justSucceeded) {
      try {
        await postReceivableSettlement(existingReceivable.id, justSucceeded);
      } catch (err) {
        console.error(`Gagal posting pelunasan piutang untuk order ${orderId}:`, err);
      }
    }
    if (fullyPaid) {
      // Fully collected now — Piutang for this order must be zero. If it isn't (the total changed
      // after the receivable was booked, or this re-evaluation came without a payment id), rebuild
      // the order's journals from its current state. See resyncIfReceivableStale.
      try {
        await resyncIfReceivableStale(orderId);
      } catch (err) {
        console.error(`Gagal menyelaraskan piutang untuk order ${orderId}:`, err);
      }
      try {
        await applyLoyaltyAndSpending(orderId);
      } catch (err) {
        console.error(`Gagal update loyalty/membership untuk order ${orderId}:`, err);
      }
    }
    return;
  }

  if (fullyPaid) {
    await runPostPaymentSideEffects(orderId);
  } else if (newStatus === "partial") {
    try {
      await postSalesJournal(orderId);
    } catch (err) {
      console.error(`Gagal posting jurnal (sebagian/piutang) untuk order ${orderId}:`, err);
    }
  }
}

/**
 * Records a payment collected as an ADVANCE DEPOSIT against an order whose
 * real final total isn't known yet — specifically, "bayar di muka" when a
 * rental session starts (see StartSessionInput.prepay in
 * lib/rental/sessions.ts). The order's total at that point is just a
 * placeholder estimate (see upsertRentalLineItem), not the real invoice
 * amount, so unlike initiatePayment() this deliberately:
 *  - skips the "amount can't exceed remaining balance" check (there's no
 *    reliable "remaining" yet), and
 *  - never triggers settleOrderAfterPayment (no premature "paid" status
 *    flip, no journal posted against the wrong/estimated total).
 * Settlement is deferred until stopRentalSession sets the real total and
 * explicitly re-evaluates it — see the settleOrderAfterPayment call there.
 * The payment row itself is real from the moment it's created/confirmed and
 * counts toward paidTotal in getOrderPaymentSummary immediately.
 */
export async function recordDeposit(req: PaymentRequest) {
  if (req.amount <= 0) throw new Error("Jumlah DP harus lebih dari 0.");
  const gateway = resolveGateway(req.method);
  const [order] = await db.select({ outletId: orders.outletId }).from(orders).where(eq(orders.id, req.orderId)).limit(1);
  const result = await gateway.createPayment({ ...req, outletId: order?.outletId });

  const [row] = await db
    .insert(payments)
    .values({
      orderId: req.orderId,
      method: req.method,
      amount: req.amount,
      status: result.status,
      kind: "deposit",
      providerRef: result.providerRef,
      qrString: result.qrString,
      qrImageUrl: result.qrImageUrl,
      feeAmount: result.feeAmount ?? 0,
      rawResponse: JSON.stringify(result.rawResponse ?? {}),
      expiresAt: result.expiresAt,
      shiftId: req.shiftId ?? null,
    })
    .returning();
  return row;
}

/**
 * Confirms a still-pending deposit (e.g. cash DP, or a QRIS DP once scanned) — deliberately
 * does NOT call settleOrderAfterPayment, same reasoning as recordDeposit(). Does, however, post
 * the Customer Deposit LIABILITY journal (Dr Kas/Bank, Cr 2131) right away, best-effort: the cash
 * is physically in hand the moment this flips to "success", and accounting principle (b) of the
 * requested architecture — "Customer Deposit dicatat sebagai Liability sampai digunakan" — means
 * that cash must appear on the books now, not silently wait until the session eventually stops.
 */
export async function confirmDeposit(paymentId: string, confirmation?: PaymentConfirmation) {
  const [existing] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
  if (!existing) return null;
  if (existing.status === "success") return existing;
  // Conditional on still not being "success": two concurrent confirms can't both win.
  const [updated] = await db
    .update(payments)
    .set({ status: "success", paidAt: confirmation?.paidAt ?? new Date().toISOString(), ...confirmationPatch(existing, confirmation) })
    .where(and(eq(payments.id, paymentId), ne(payments.status, "success")))
    .returning();
  if (!updated) return existing;
  if (updated) {
    try {
      await postDepositJournal(updated.id);
    } catch (err) {
      console.error(`Gagal posting jurnal DP untuk payment ${updated.id}:`, err);
    }
  }
  return updated;
}

/**
 * Idempotent: replaying this for an already-successful payment (double-click, retried webhook)
 * is a safe no-op. A "deposit"-kind payment (see recordDeposit/confirmDeposit above) routes to
 * postDepositJournal instead of settleOrderAfterPayment — same reasoning as confirmDeposit: a DP
 * must never flip the order to "paid"/"partial" against its placeholder total or recognize
 * revenue early, it only needs its cash journaled as a liability. In practice deposits are
 * confirmed via confirmDeposit(), but an async gateway (QRIS DP) could route its success webhook
 * through this generic path instead, so it needs to branch the same way defensively.
 */
/** Who manually confirmed a payment ("Tandai Diterima") — see payments.confirmedBy/confirmationRef. */
export interface PaymentConfirmation {
  staffUserId?: string | null;
  reference?: string | null;
  /** Drawer shift of the confirmer — used only when the payment has no shift yet. */
  shiftId?: string | null;
  /** When the money was really received (Mode Offline replay: cash taken while the internet was down). Defaults to now. */
  paidAt?: string | null;
}

function confirmationPatch(existing: typeof payments.$inferSelect, c?: PaymentConfirmation) {
  if (!c) return {};
  return {
    confirmedBy: c.staffUserId ?? null,
    confirmationRef: c.reference?.trim() ? c.reference.trim().slice(0, 80) : null,
    ...(existing.shiftId ? {} : { shiftId: c.shiftId ?? null }),
  };
}

export async function markPaymentSuccess(paymentId: string, confirmation?: PaymentConfirmation) {
  const [existing] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
  if (!existing) return null;
  if (existing.status === "success") return existing;
  if (existing.status === "expired") throw new Error("Pembayaran ini sudah dibatalkan karena bill sudah lunas dengan metode lain.");

  // Bill sudah lunas lewat pembayaran lain (mis. QRIS menunggu konfirmasi, lalu pelanggan bayar tunai):
  // pembayaran tertunda ini tidak boleh ikut dikonfirmasi — kalau tidak, uang tercatat dua kali.
  if (existing.kind !== "deposit") {
    const [ord] = await db.select({ total: orders.total }).from(orders).where(eq(orders.id, existing.orderId)).limit(1);
    const done = await db.select({ amount: payments.amount }).from(payments).where(and(eq(payments.orderId, existing.orderId), eq(payments.status, "success")));
    const paid = done.reduce((sum, p) => sum + p.amount, 0);
    if (ord && paid >= ord.total - 0.5) {
      await db.update(payments).set({ status: "expired" }).where(and(eq(payments.id, paymentId), eq(payments.status, "pending")));
      throw new Error("Bill ini sudah lunas dengan pembayaran lain — pembayaran tertunda ini dibatalkan supaya tidak tercatat dua kali.");
    }
  }

  // Conditional on still not being "success": a double-clicked "Tandai Diterima" (or a webhook
  // racing a manual confirm) can't settle the same payment twice.
  const [payment] = await db
    .update(payments)
    .set({ status: "success", paidAt: confirmation?.paidAt ?? new Date().toISOString(), ...confirmationPatch(existing, confirmation) })
    .where(and(eq(payments.id, paymentId), ne(payments.status, "success")))
    .returning();
  if (!payment) return existing;

  if (payment) {
    if (payment.kind === "deposit") {
      try {
        await postDepositJournal(payment.id);
      } catch (err) {
        console.error(`Gagal posting jurnal DP untuk payment ${payment.id}:`, err);
      }
    } else {
      await settleOrderAfterPayment(payment.orderId, payment.id);
    }
  }
  return payment;
}

/** Idempotent: a payment already in a terminal state (success/failed) ignores a replayed webhook. Branches deposit-kind payments to postDepositJournal instead of settleOrderAfterPayment — see markPaymentSuccess above. */
export async function markPaymentByProviderRef(providerRef: string, status: "success" | "failed") {
  const [payment] = await db.select().from(payments).where(eq(payments.providerRef, providerRef)).limit(1);
  if (!payment) return null;
  if (payment.status === "success" || payment.status === "failed") return payment;

  const [updated] = await db
    .update(payments)
    .set({ status, paidAt: status === "success" ? new Date().toISOString() : null })
    .where(eq(payments.id, payment.id))
    .returning();

  if (status === "success" && updated) {
    // Push ke HP staf: pembayaran non-tunai dikonfirmasi gateway (QRIS/VA/e-wallet).
    runAfterResponse(() => notifyPaymentReceived(updated));
    if (updated.kind === "deposit") {
      try {
        await postDepositJournal(updated.id);
      } catch (err) {
        console.error(`Gagal posting jurnal DP untuk payment ${updated.id}:`, err);
      }
    } else {
      await settleOrderAfterPayment(updated.orderId, updated.id);
    }
  }
  return updated;
}

export * from "./types";
