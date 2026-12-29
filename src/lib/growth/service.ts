import { and, count, eq, gt, gte, inArray, like, lt, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { activitySyncState, auditLogs, outletMemberships, outlets, platformLeadActivities, platformLeads, rentalSessions, staffUsers, subscriptionInvoices, subscriptions } from "@/db/schema";
import { attributionOfProfile, signupChannel } from "@/lib/analytics/attribution";
import type { AdsVisitPayload } from "@/lib/analytics/google-ads";
import { isDemoEmail } from "@/lib/auth/demo-account";
import { isCustomerPayment } from "@/lib/leads/signup-rules";
import { CONSENT_YES_TAG, FOLLOW_UP_NAME } from "@/lib/nurture/rules";
import { profileOf } from "@/lib/nurture/preferences";
import { PARTNER_CATEGORY } from "@/lib/partners/rules";
import { buildGrowth, channelOfVisit, monthRange, type MonthSpend, type TrialOutlet } from "./rules";

const SPEND_KEY = "growth_ad_spend";
/** Calon mitra dari /mitra bukan calon pelanggan. */
const notPartner = sql`coalesce(${platformLeads.category}, '') <> ${PARTNER_CATEGORY}`;

/** Semua usaha yang pernah trial: cabang digabung ke outlet pusat, akun demo dikeluarkan. */
export async function loadTrialOutlets(): Promise<TrialOutlet[]> {
  const [os, subs, invoices, owners, members, active] = await Promise.all([
    db.select({ id: outlets.id, createdAt: outlets.createdAt, profile: outlets.onboardingProfile }).from(outlets),
    db.select({ outletId: subscriptions.outletId, status: subscriptions.status, trialEndsAt: subscriptions.trialEndsAt }).from(subscriptions),
    db.select({ outletId: subscriptionInvoices.outletId, type: subscriptionInvoices.type, amount: subscriptionInvoices.amount }).from(subscriptionInvoices).where(and(eq(subscriptionInvoices.status, "paid"), gt(subscriptionInvoices.amount, 0))),
    db.select({ id: staffUsers.id, home: staffUsers.outletId, email: staffUsers.email }).from(staffUsers).where(eq(staffUsers.role, "owner")),
    db.select({ staffUserId: outletMemberships.staffUserId, outletId: outletMemberships.outletId }).from(outletMemberships),
    db.selectDistinct({ outletId: rentalSessions.outletId }).from(rentalSessions),
  ]);
  const home = new Map(owners.map((o) => [o.id, o.home]));
  const rootOf = new Map<string, string>();
  for (const m of members) {
    const h = home.get(m.staffUserId);
    if (h && h !== m.outletId && !rootOf.has(m.outletId)) rootOf.set(m.outletId, h);
  }
  // Pemilik yang outlet asalnya sendiri tercatat sebagai cabang orang lain: ikuti satu tingkat saja, tanpa berputar.
  const root = (id: string) => {
    const r = rootOf.get(id);
    return r && rootOf.get(r) !== id ? r : id;
  };
  const demo = new Set(owners.filter((o) => isDemoEmail(o.email)).map((o) => o.home));
  const paid = new Set(invoices.filter(isCustomerPayment).map((i) => root(i.outletId)));
  const activated = new Set(active.map((a) => root(a.outletId)));
  const sub = new Map(subs.map((s) => [s.outletId, s]));
  return os
    .filter((o) => root(o.id) === o.id && !demo.has(o.id))
    .map((o) => ({
      id: o.id,
      createdAt: o.createdAt,
      status: sub.get(o.id)?.status ?? "trial",
      trialEndsAt: sub.get(o.id)?.trialEndsAt ?? null,
      everPaid: paid.has(o.id),
      activated: activated.has(o.id),
      channel: signupChannel(attributionOfProfile(o.profile)),
    }));
}

async function loadAllSpend(): Promise<Record<string, MonthSpend>> {
  const [row] = await db.select({ payload: activitySyncState.payload }).from(activitySyncState).where(eq(activitySyncState.key, SPEND_KEY)).limit(1);
  try {
    return (JSON.parse(row?.payload ?? "{}") as Record<string, MonthSpend>) ?? {};
  } catch {
    return {};
  }
}

export async function saveSpend(month: string, spend: MonthSpend) {
  const payload = JSON.stringify({ ...(await loadAllSpend()), [month]: spend });
  const now = new Date().toISOString();
  await db.insert(activitySyncState).values({ key: SPEND_KEY, payload, updatedAt: now }).onConflictDoUpdate({ target: activitySyncState.key, set: { payload, updatedAt: now } });
}

export async function loadGrowth(month: string, nowMs = Date.now()) {
  const { start, end } = monthRange(month);
  const inMonth = (iso: string) => iso >= start && iso < end;
  const [visitRows, leadRows, all, spend, consentRows, followUps, profiles, gaps, declined] = await Promise.all([
    db.select({ data: auditLogs.afterData }).from(auditLogs).where(and(eq(auditLogs.action, "ads_visit"), eq(auditLogs.entityType, "marketing"), gte(auditLogs.createdAt, start), lt(auditLogs.createdAt, end))),
    // Hanya prospek yang datang sendiri; hasil pencarian Google Maps adalah daftar yang kita hubungi.
    db.select({ outletId: platformLeads.convertedOutletId }).from(platformLeads).where(and(notPartner, inArray(platformLeads.source, ["whatsapp", "website"]), gte(platformLeads.createdAt, start), lt(platformLeads.createdAt, end))),
    loadTrialOutlets(),
    loadAllSpend(),
    db.select({ n: sql<number>`count(distinct ${platformLeadActivities.leadId})::int` }).from(platformLeadActivities).where(and(like(platformLeadActivities.content, `${CONSENT_YES_TAG}%`), gte(platformLeadActivities.createdAt, start), lt(platformLeadActivities.createdAt, end))),
    db.select({ n: count() }).from(platformLeadActivities).where(and(eq(platformLeadActivities.createdByName, FOLLOW_UP_NAME), eq(platformLeadActivities.type, "whatsapp"), gte(platformLeadActivities.createdAt, start), lt(platformLeadActivities.createdAt, end))),
    db.select({ profile: outlets.onboardingProfile }).from(outlets).where(and(gte(outlets.createdAt, start), lt(outlets.createdAt, end))),
    db.select({ n: count() }).from(platformLeadActivities).where(like(platformLeadActivities.content, "#knowledge-gap%")),
    db.select({ n: count() }).from(platformLeads).where(and(eq(platformLeads.status, "tidak_tertarik"), notPartner, inArray(platformLeads.source, ["whatsapp", "website"]), gte(platformLeads.createdAt, start), lt(platformLeads.createdAt, end))),
  ]);

  const visits = visitRows.map((r) => {
    try {
      return channelOfVisit(JSON.parse(r.data ?? "{}") as Partial<AdsVisitPayload>);
    } catch {
      return "unknown" as const;
    }
  });
  const channelByOutlet = new Map(all.map((o) => [o.id, o.channel]));
  const nurture = profiles.map((p) => profileOf(p.profile).nurture).filter((n) => !!n);
  return {
    month,
    ...buildGrowth({
      visits,
      leads: leadRows.map((l) => ({ channel: (l.outletId && channelByOutlet.get(l.outletId)) || "unknown", signedUp: !!l.outletId })),
      outlets: all.filter((o) => inMonth(o.createdAt)),
      spend: spend[month] ?? {},
      nowIso: new Date(nowMs).toISOString(),
    }),
    spend: spend[month] ?? {},
    leadsDeclined: declined[0]?.n ?? 0,
    openQuestions: gaps[0]?.n ?? 0,
    nurture: {
      emailConsent: nurture.length,
      emailsSent: nurture.reduce((s, n) => s + Object.keys(n?.sent ?? {}).length, 0),
      emailStopped: nurture.filter((n) => n?.stoppedAt).length,
      waConsent: consentRows[0]?.n ?? 0,
      waSent: followUps[0]?.n ?? 0,
    },
  };
}
export type GrowthData = Awaited<ReturnType<typeof loadGrowth>>;
