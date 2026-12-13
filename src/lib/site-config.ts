// The marketing/landing site's own canonical domain — split out of src/app/layout.tsx, which
// used to be the only place this lived. That worked fine as long as every importer was itself a
// Server Component (sitemap.ts, robots.ts, and ~20 metadata-exporting pages all import it that
// way), but src/components/seo/Breadcrumb.tsx also imports it and IS reachable from a Client
// Component (src/app/about/page.tsx has "use client"). Importing anything — even a plain string
// constant — from layout.tsx pulls that whole module into whatever bundle needs it; when that
// bundle is a client one, Next.js refuses to build at all, because layout.tsx also exports
// `metadata`, and `metadata` is only ever allowed to exist in a server-only module ("You are
// attempting to export 'metadata' from a component marked with 'use client'"). Moving the
// constant to this small, framework-agnostic file means it can be imported from server OR client
// code with no such entanglement. layout.tsx re-exports it from here so its ~20 existing
// `import { SITE_URL } from "@/app/layout"` call sites keep working unchanged.
export const SITE_URL = "https://www.nexbill.id";
/** Host aplikasi (login/dashboard). Tautan dari halaman publik ke sini memakai rel="nofollow" karena
 *  /dashboard diblokir robots.txt — Bing melaporkan tautan internal ke URL terblokir sebagai Error. */
export const DASHBOARD_URL = "https://dashboard.nexbill.id";

/**
 * WhatsApp resmi NEXBILL (2026-11-22, menggantikan +62 8557 3333 20) — satu-satunya nomor kontak:
 * berlangganan/tanya paket (footer, tombol mengambang, bagian Harga situs utama), Kebijakan
 * Privasi, Hapus Akun, dan email penghapusan akun. Ganti nomor di sini saja.
 */
export const SALES_WHATSAPP = { display: "+62 856 0332 2222", e164: "6285603322222" } as const;

/** Tautan wa.me dengan pesan pembuka yang sudah terisi. */
export function salesWhatsappLink(message?: string): string {
  return `https://wa.me/${SALES_WHATSAPP.e164}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
}

/**
 * Identitas organisasi untuk JSON-LD Organization (app/layout.tsx) — satu sumber dengan footer &
 * Kebijakan Privasi. ORG_SOCIAL_PROFILES = profil RESMI di SOCIAL_LINKS (di bawah). Play Store ditambahkan otomatis setelah aplikasi rilis produksi
 * (lib/android-beta.ts, ANDROID_CLOSED_TESTING = false).
 */
export const ORG_CONTACT = {
  email: "sales@nexbill.id",
  street: "Komp. Bumi Adipura Jl. Tulip V No. 40 RT.02/RW 04, Kel. Rancabolang, Kec. Gedebage",
  city: "Kota Bandung",
  region: "Jawa Barat",
  postalCode: "40295",
  country: "ID",
} as const;

/**
 * Akun media sosial resmi NEXBILL (2026-12-13) — tautan + logo di footer landing (SocialLinks) dan
 * `sameAs` JSON-LD Organization. Logo = berkas RESMI di public/brands/ (lihat README di sana);
 * selama berkas belum ada, footer menampilkan nama platform sebagai teks.
 */
export const SOCIAL_LINKS = [
  { key: "tiktok", label: "TikTok", url: "https://www.tiktok.com/@nexbill.id", logo: "/brands/social-tiktok.svg" },
  { key: "instagram", label: "Instagram", url: "https://www.instagram.com/nexbill.id/", logo: "/brands/social-instagram.svg" },
  { key: "facebook", label: "Facebook", url: "https://www.facebook.com/nexbill.id/", logo: "/brands/social-facebook.svg" },
  { key: "youtube", label: "YouTube", url: "https://www.youtube.com/@NexBillID", logo: "/brands/social-youtube.svg" },
] as const;

export const ORG_SOCIAL_PROFILES: string[] = SOCIAL_LINKS.map((s) => s.url);
