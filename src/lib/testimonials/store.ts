import { inArray } from "drizzle-orm";
import type { db } from "@/db/client";
import { activitySyncState } from "@/db/schema";

/** Terpisah dari service.ts (yang memakai next/cache) karena penghapusan akun juga berjalan di scheduler VPS. */
export const TESTIMONIAL_PREFIX = "testimonial:";
export const testimonialKey = (outletId: string) => `${TESTIMONIAL_PREFIX}${outletId}`;

/** Pilihan tampil logo usaha di nexbill.id (lib/customer-logos). */
export const CUSTOMER_LOGO_PREFIX = "customer_logo:";
export const customerLogoKey = (outletId: string) => `${CUSTOMER_LOGO_PREFIX}${outletId}`;

/** Hapus testimoni & pilihan logo saat outlet/akun dihapus. Hilang dari situs paling lama 1 jam (umur cache halaman publik). */
export const deleteTestimonials = (tx: Pick<typeof db, "delete">, outletIds: string[]) => tx.delete(activitySyncState).where(inArray(activitySyncState.key, outletIds.flatMap((id) => [testimonialKey(id), customerLogoKey(id)])));
