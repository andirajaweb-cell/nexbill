import { NextResponse } from "next/server";
import { db } from "@/db/client";
import { outlets, subscriptionInvoices, subscriptions, subscriptionPlans, subscriptionEvents } from "@/db/schema";
import { eq } from "drizzle-orm";
import { renewalDates, renewalReminderTag } from "@/lib/subscription/renewal-reminder";
import { requirePlatformAdmin } from "@/lib/auth/platform-session";
import { describeError } from "@/lib/api/error";

/** All subscription invoices across every outlet — the platform's own "penjualan langganan" ledger. */
export async function GET() {
  try {
    await requirePlatformAdmin();

    const allOutlets = await db.select({ id: outlets.id, name: outlets.name }).from(outlets);
    const outletById = new Map(allOutlets.map((o) => [o.id, o.name]));

    const invoices = await db.select().from(subscriptionInvoices);
    const rows = invoices
      .map((i) => ({ ...i, outletName: outletById.get(i.outletId) ?? "?" }))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const totalPaid = rows.filter((r) => r.status === "paid").reduce((s, r) => s + r.amount, 0);
    const totalUnpaid = rows.filter((r) => r.status === "unpaid").reduce((s, r) => s + r.amount, 0);

    // Revenue grouped by month (based on paidAt) — powers a simple trend view without needing a chart lib.
    const byMonth = new Map<string, number>();
    for (const r of rows) {
      if (r.status !== "paid" || !r.paidAt) continue;
      const month = r.paidAt.slice(0, 7);
      byMonth.set(month, (byMonth.get(month) ?? 0) + r.amount);
    }
    const revenueByMonth = Array.from(byMonth.entries()).map(([month, amount]) => ({ month, amount })).sort((a, b) => a.month.localeCompare(b.month));

    // Status langganan per outlet: kapan terakhir bayar, kapan habis, batas akhir masa tenggang,
    // dan apakah pengingat H-5 periode ini sudah terkirim.
    const [subs, plans, reminders] = await Promise.all([
      db.select().from(subscriptions),
      db.select({ id: subscriptionPlans.id, name: subscriptionPlans.name }).from(subscriptionPlans),
      db.select({ subscriptionId: subscriptionEvents.subscriptionId, note: subscriptionEvents.note, createdAt: subscriptionEvents.createdAt }).from(subscriptionEvents).where(eq(subscriptionEvents.type, "renewal_reminder")),
    ]);
    const planName = new Map(plans.map((p) => [p.id, p.name]));
    const RENEWAL_TYPES = new Set(["subscription_fee", "cart_order", "group_renewal"]);
    const lastPaid = new Map<string, { paidAt: string; amount: number; invoiceNumber: string }>();
    for (const r of rows) {
      if (r.status !== "paid" || !r.paidAt || !RENEWAL_TYPES.has(r.type)) continue;
      const keys = [r.outletId, ...(r.billingGroupId ? [`group:${r.billingGroupId}`] : [])];
      for (const k of keys) {
        const cur = lastPaid.get(k);
        if (!cur || cur.paidAt < r.paidAt) lastPaid.set(k, { paidAt: r.paidAt, amount: r.amount, invoiceNumber: r.invoiceNumber });
      }
    }
    const subscriptionRows = subs
      .map((sub) => {
        const dates = sub.status === "trial" || sub.status === "trial_expired" ? renewalDates(sub.trialEndsAt, null) : renewalDates(sub.currentPeriodEnd, sub.graceUntil);
        const own = lastPaid.get(sub.outletId);
        const group = sub.billingGroupId ? lastPaid.get(`group:${sub.billingGroupId}`) : undefined;
        const paid = own && group ? (own.paidAt > group.paidAt ? own : group) : (own ?? group ?? null);
        const tag = sub.currentPeriodEnd ? renewalReminderTag(sub.currentPeriodEnd) : null;
        const reminder = tag ? reminders.filter((e) => e.subscriptionId === sub.id && (e.note ?? "").includes(tag)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] : undefined;
        return {
          id: sub.id,
          outletId: sub.outletId,
          outletName: outletById.get(sub.outletId) ?? "?",
          status: sub.status,
          planName: sub.planId ? (planName.get(sub.planId) ?? null) : null,
          billingCycle: sub.billingCycle,
          lastPaidAt: paid?.paidAt ?? null,
          lastPaidAmount: paid?.amount ?? null,
          lastPaidInvoice: paid?.invoiceNumber ?? null,
          periodEnd: sub.status === "trial" || sub.status === "trial_expired" ? sub.trialEndsAt : sub.currentPeriodEnd,
          graceUntil: sub.status === "trial" || sub.status === "trial_expired" || sub.status === "free_forever" ? null : (dates?.graceUntil ?? null),
          daysLeft: sub.status === "free_forever" ? null : (dates?.daysLeft ?? null),
          reminderSentAt: reminder?.createdAt ?? null,
        };
      })
      .sort((a, b) => (a.daysLeft ?? 99999) - (b.daysLeft ?? 99999));

    return NextResponse.json({ invoices: rows, totalPaid, totalUnpaid, revenueByMonth, subscriptions: subscriptionRows });
  } catch (err: unknown) {
    if (err instanceof Error && err.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Belum login." }, { status: 401 });
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}
