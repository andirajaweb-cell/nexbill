import { revalidateTag, unstable_cache } from "next/cache";
import { and, count, eq, gt, like } from "drizzle-orm";
import { within } from "@/lib/async/within";
import { db } from "@/db/client";
import { activitySyncState, outlets, referralPartners, rentalSessions, staffUsers, subscriptionInvoices, subscriptions } from "@/db/schema";
import { isDemoEmail } from "@/lib/auth/demo-account";
import { isCustomerPayment } from "@/lib/leads/signup-rules";
import { TESTIMONIAL_PREFIX, testimonialKey } from "./store";
import { publishBlocker, toPublic, type PublicTestimonial, type Testimonial } from "./rules";

/**
 * Penyimpanan testimoni: satu baris per outlet di activity_sync_state (kunci "testimonial:<outletId>")
 * supaya tidak perlu migrasi. Ikut dihapus saat outlet/akun dihapus (lib/admin/delete-outlet.ts,
 * lib/account-deletion/service.ts).
 */
const TAG = "testimonials";

function parse(payload: string | null): Testimonial | null {
  try {
    const t = JSON.parse(payload ?? "null") as Testimonial | null;
    return t && typeof t.text === "string" ? t : null;
  } catch {
    return null;
  }
}

/** Buang cache halaman publik saat itu juga — pencabutan izin tidak menunggu. */
export function refreshPublicTestimonials() {
  revalidateTag(TAG, { expire: 0 });
}

export async function getTestimonial(outletId: string): Promise<Testimonial | null> {
  const [row] = await db.select({ payload: activitySyncState.payload }).from(activitySyncState).where(eq(activitySyncState.key, testimonialKey(outletId))).limit(1);
  return parse(row?.payload ?? null);
}

async function save(t: Testimonial) {
  const row = { payload: JSON.stringify(t), updatedAt: t.updatedAt };
  await db.insert(activitySyncState).values({ key: testimonialKey(t.outletId), ...row }).onConflictDoUpdate({ target: activitySyncState.key, set: row });
}

export interface OutletFacts {
  outletName: string;
  paying: boolean;
  demo: boolean;
  sessions: number;
  customerSince: string | null;
}

export async function outletFacts(outletId: string): Promise<OutletFacts> {
  const [[outlet], [sub], owners, [sessions], invoices] = await Promise.all([
    db.select({ name: outlets.name, createdAt: outlets.createdAt }).from(outlets).where(eq(outlets.id, outletId)).limit(1),
    db.select({ status: subscriptions.status }).from(subscriptions).where(eq(subscriptions.outletId, outletId)).limit(1),
    db.select({ email: staffUsers.email }).from(staffUsers).where(and(eq(staffUsers.outletId, outletId), eq(staffUsers.role, "owner"))),
    db.select({ n: count() }).from(rentalSessions).where(eq(rentalSessions.outletId, outletId)),
    db.select({ type: subscriptionInvoices.type, amount: subscriptionInvoices.amount }).from(subscriptionInvoices).where(and(eq(subscriptionInvoices.outletId, outletId), eq(subscriptionInvoices.status, "paid"), gt(subscriptionInvoices.amount, 0))),
  ]);
  return {
    outletName: outlet?.name ?? "",
    // Cabang ditagih lewat faktur gabungan outlet pusat, jadi status langganan aktif juga dihitung.
    paying: sub?.status === "active" || invoices.some(isCustomerPayment),
    demo: owners.some((o) => isDemoEmail(o.email)),
    sessions: sessions?.n ?? 0,
    customerSince: outlet?.createdAt ?? null,
  };
}

/** Kirim / ubah testimoni oleh pemilik outlet. Selalu kembali ke "menunggu persetujuan". */
export async function submitTestimonial(outletId: string, staffId: string, value: Pick<Testimonial, "text" | "authorName" | "city" | "showOutlet">): Promise<Testimonial> {
  const f = await outletFacts(outletId);
  const now = new Date().toISOString();
  const t: Testimonial = { ...value, outletId, outletName: f.outletName, status: "pending", adminNote: null, consentAt: now, consentBy: staffId, updatedAt: now, customerSince: f.customerSince };
  await save(t);
  refreshPublicTestimonials();
  return t;
}

/** Izin dicabut: datanya dihapus, bukan sekadar disembunyikan. */
export async function withdrawTestimonial(outletId: string): Promise<void> {
  await db.delete(activitySyncState).where(eq(activitySyncState.key, testimonialKey(outletId)));
  refreshPublicTestimonials();
}

export async function reviewTestimonial(outletId: string, input: { action: "publish" | "reject"; seenUpdatedAt: string; note?: string | null }): Promise<Testimonial> {
  const t = await getTestimonial(outletId);
  if (!t) throw new Error("Testimoni sudah dicabut oleh pemilik outlet.");
  // Yang disetujui harus persis teks yang dilihat admin.
  if (t.updatedAt !== input.seenUpdatedAt) throw new Error("Isinya baru saja diubah pemilik outlet. Muat ulang lalu periksa lagi.");
  if (input.action === "publish") {
    const blocked = publishBlocker(t, await outletFacts(outletId));
    if (blocked) throw new Error(blocked);
  }
  const next: Testimonial = { ...t, status: input.action === "publish" ? "published" : "rejected", adminNote: input.action === "publish" ? null : input.note?.trim().slice(0, 300) || null, updatedAt: new Date().toISOString() };
  // Dicek ulang di database: pencabutan/perubahan di sela-sela pemeriksaan tidak boleh tertimpa.
  const changed = await db
    .update(activitySyncState)
    .set({ payload: JSON.stringify(next), updatedAt: next.updatedAt })
    .where(and(eq(activitySyncState.key, testimonialKey(outletId)), eq(activitySyncState.updatedAt, t.updatedAt)))
    .returning({ key: activitySyncState.key });
  if (!changed.length) throw new Error("Isinya baru saja berubah. Muat ulang lalu periksa lagi.");
  refreshPublicTestimonials();
  return next;
}

export async function listTestimonials(): Promise<(Testimonial & { facts: OutletFacts })[]> {
  const rows = await db.select({ payload: activitySyncState.payload }).from(activitySyncState).where(like(activitySyncState.key, `${TESTIMONIAL_PREFIX}%`));
  const list = rows.map((r) => parse(r.payload)).filter((t): t is Testimonial => !!t);
  const withFacts = await Promise.all(list.map(async (t) => ({ ...t, facts: await outletFacts(t.outletId) })));
  const rank = { pending: 0, published: 1, rejected: 2 } as const;
  return withFacts.sort((a, b) => rank[a.status] - rank[b.status] || b.updatedAt.localeCompare(a.updatedAt));
}

const cachedPublished = unstable_cache(
  async (): Promise<PublicTestimonial[]> => {
    const rows = await db.select({ payload: activitySyncState.payload }).from(activitySyncState).where(like(activitySyncState.key, `${TESTIMONIAL_PREFIX}%`));
    return rows
      .map((r) => parse(r.payload))
      .filter((t): t is Testimonial => t?.status === "published")
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 6)
      .map(toPublic);
  },
  ["public-testimonials"],
  { tags: [TAG], revalidate: 3600 }
);

/** Testimoni yang tayang. Database bermasalah atau lambat → kosong; halaman publik tidak boleh gagal karenanya. */
export const publicTestimonials = (): Promise<PublicTestimonial[]> => within(cachedPublished, []);

export async function referralCount(outletId: string): Promise<number> {
  const [p] = await db.select({ n: referralPartners.totalReferrals }).from(referralPartners).where(eq(referralPartners.outletId, outletId)).limit(1);
  return p?.n ?? 0;
}

