import { revalidateTag, unstable_cache } from "next/cache";
import { and, asc, eq, gt, inArray, like, sql } from "drizzle-orm";
import { within } from "@/lib/async/within";
import { db } from "@/db/client";
import { activitySyncState, outletMemberships, outlets, staffUsers, subscriptionInvoices, subscriptions } from "@/db/schema";
import { isDemoEmail } from "@/lib/auth/demo-account";
import { isCustomerPayment } from "@/lib/leads/signup-rules";
import { businessRoot } from "@/lib/outlets/business-root";
import { CUSTOMER_LOGO_PREFIX, customerLogoKey } from "@/lib/testimonials/store";
import { parseLogoState, publicLogos, safeLogoUrl, type LogoBusiness, type LogoState, type PublicLogo } from "./rules";

/** Pilihan per usaha disimpan di activity_sync_state (kunci "customer_logo:<outlet pusat>") — tanpa migrasi. */
const TAG = "customer-logos";

async function rootResolver() {
  const [owners, members] = await Promise.all([
    db.select({ id: staffUsers.id, home: staffUsers.outletId, email: staffUsers.email }).from(staffUsers).where(eq(staffUsers.role, "owner")),
    db.select({ staffUserId: outletMemberships.staffUserId, outletId: outletMemberships.outletId }).from(outletMemberships),
  ]);
  return { owners, members, root: businessRoot(owners, members) };
}

/** onlyOutletId: hanya usaha pemilik outlet itu — dipakai dashboard, supaya tidak membaca semua merchant. */
export async function loadLogoBusinesses(onlyOutletId?: string): Promise<LogoBusiness[]> {
  const { owners, members, root } = await rootResolver();
  const only = onlyOutletId ? root(onlyOutletId) : null;
  const ids = only ? [...new Set([only, onlyOutletId!, ...members.map((m) => m.outletId).filter((id) => root(id) === only)])] : null;
  const [os, subs, invoices, states] = await Promise.all([
    db.select({ id: outlets.id, name: outlets.name, logoUrl: outlets.logoUrl, isActive: outlets.isActive }).from(outlets).where(ids ? inArray(outlets.id, ids) : undefined).orderBy(asc(outlets.createdAt)),
    db.select({ outletId: subscriptions.outletId }).from(subscriptions).where(and(inArray(subscriptions.status, ["active", "grace"]), ids ? inArray(subscriptions.outletId, ids) : undefined)),
    db.select({ outletId: subscriptionInvoices.outletId, type: subscriptionInvoices.type, amount: subscriptionInvoices.amount }).from(subscriptionInvoices).where(and(eq(subscriptionInvoices.status, "paid"), gt(subscriptionInvoices.amount, 0), ids ? inArray(subscriptionInvoices.outletId, ids) : undefined)),
    db.select({ key: activitySyncState.key, payload: activitySyncState.payload }).from(activitySyncState).where(only ? eq(activitySyncState.key, customerLogoKey(only)) : like(activitySyncState.key, `${CUSTOMER_LOGO_PREFIX}%`)),
  ]);
  const active = new Set(subs.map((s) => root(s.outletId)));
  const paid = new Set(invoices.filter(isCustomerPayment).map((i) => root(i.outletId)));
  const demo = new Set(owners.filter((o) => isDemoEmail(o.email)).map((o) => root(o.home)));
  const state = new Map(states.map((s) => [s.key, s.payload]));
  // Outlet pusat belum punya logo → pakai logo cabang pertama yang punya.
  const branchLogo = new Map<string, string>();
  for (const o of os) if (o.isActive && safeLogoUrl(o.logoUrl) && !branchLogo.has(root(o.id))) branchLogo.set(root(o.id), o.logoUrl!);
  return os
    .filter((o) => root(o.id) === o.id && !demo.has(o.id))
    .map((o) => ({
      id: o.id,
      name: o.name.trim(),
      logoUrl: safeLogoUrl(o.logoUrl) ?? branchLogo.get(o.id) ?? null,
      active: o.isActive,
      paying: o.isActive && active.has(o.id) && paid.has(o.id),
      state: parseLogoState(state.get(customerLogoKey(o.id))),
    }));
}

export async function logoBusinessOf(outletId: string): Promise<LogoBusiness | null> {
  return (await loadLogoBusinesses(outletId))[0] ?? null;
}

/**
 * Digabung di database (jsonb ||), jadi pilihan pemilik dan admin yang tersimpan bersamaan tidak saling
 * menimpa. keep = nilai yang sudah ada menang (tanggal pemberitahuan pertama tidak boleh bergeser).
 */
export async function patchLogoState(businessId: string, patch: LogoState, keep = false): Promise<void> {
  const json = JSON.stringify(patch);
  const now = new Date().toISOString();
  const old = sql`coalesce(${activitySyncState.payload}, '{}')::jsonb`;
  await db
    .insert(activitySyncState)
    .values({ key: customerLogoKey(businessId), payload: json, updatedAt: now })
    .onConflictDoUpdate({ target: activitySyncState.key, set: { payload: keep ? sql`(${json}::jsonb || ${old})::text` : sql`(${old} || ${json}::jsonb)::text`, updatedAt: now } });
  if (patch.ownerHidden !== undefined || patch.adminHidden !== undefined || patch.pinnedAt !== undefined) revalidateTag(TAG, { expire: 0 });
}

const cached = unstable_cache(async (): Promise<PublicLogo[]> => publicLogos(await loadLogoBusinesses(), Date.now()), ["public-customer-logos"], { tags: [TAG], revalidate: 3600 });

/** Database bermasalah atau lambat → kosong; halaman publik tidak boleh gagal karenanya. */
export const publicCustomerLogos = (): Promise<PublicLogo[]> => within(cached, []);
