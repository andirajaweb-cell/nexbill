import { mentionsCompetitor } from "@/lib/seo/rules";

/**
 * Testimoni pelanggan (G11, 2026-12-29) — aturan MURNI, diuji di rules.test.ts.
 *
 * Yang boleh tampil di nexbill.id hanya teks yang ditulis pemilik outlet sendiri di dashboard, dengan
 * izin publikasi yang dicentang olehnya, dan sudah disetujui admin. Admin tidak bisa mengubah teksnya.
 * Mengubah isi = menunggu persetujuan lagi; mencabut = data dihapus dan langsung hilang dari situs.
 */
export type TestimonialStatus = "pending" | "published" | "rejected";

export interface Testimonial {
  outletId: string;
  outletName: string;
  text: string;
  authorName: string;
  city: string | null;
  /** Pemilik boleh memilih nama outletnya tidak ditampilkan. */
  showOutlet: boolean;
  status: TestimonialStatus;
  /** Alasan admin bila ditolak / disembunyikan — tampil ke pemilik outlet. */
  adminNote: string | null;
  consentAt: string;
  consentBy: string;
  updatedAt: string;
  customerSince: string | null;
}

export interface PublicTestimonial {
  text: string;
  author: string;
  place: string | null;
  since: string | null;
}

export const TEXT_MIN = 40;
export const TEXT_MAX = 500;
/** Minimal sesi rental sebelum outlet diminta/bisa memberi testimoni: ia harus benar-benar sudah memakai. */
export const MIN_SESSIONS = 30;

export type TestimonialError = "consent" | "short" | "long" | "name" | "contact";

const line = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f<>]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "");

export function parseSubmission(raw: unknown): { ok: true; value: Pick<Testimonial, "text" | "authorName" | "city" | "showOutlet"> } | { ok: false; error: TestimonialError } {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const text = line(b.text, TEXT_MAX + 1);
  const authorName = line(b.authorName, 60);
  if (b.consent !== true) return { ok: false, error: "consent" };
  if (text.length < TEXT_MIN) return { ok: false, error: "short" };
  if (text.length > TEXT_MAX) return { ok: false, error: "long" };
  if (authorName.length < 2) return { ok: false, error: "name" };
  // Tautan dan nomor HP tidak ikut tayang (spam / data pribadi).
  if (/https?:\/\/|www\.|(?:\+?62|0)8[\d\s-]{7,}/i.test(`${text} ${authorName}`)) return { ok: false, error: "contact" };
  return { ok: true, value: { text, authorName, city: line(b.city, 60) || null, showOutlet: b.showOutlet !== false } };
}

/** Alasan testimoni belum boleh diterbitkan; null = boleh. */
export function publishBlocker(t: Pick<Testimonial, "text" | "consentAt">, facts: { demo: boolean; sessions: number }): string | null {
  if (facts.demo) return "Akun demo tidak boleh dijadikan testimoni.";
  if (!t.consentAt) return "Belum ada izin publikasi dari pemilik outlet.";
  if (facts.sessions < MIN_SESSIONS) return `Outlet ini baru mencatat ${facts.sessions} sesi (minimal ${MIN_SESSIONS}).`;
  if (mentionsCompetitor([t.text])) return "Teks menyebut produk pesaing. Minta pemilik outlet mengubahnya.";
  return null;
}

/** Bentuk yang keluar ke publik — tanpa id outlet, id staf, atau catatan admin. */
export function toPublic(t: Testimonial): PublicTestimonial {
  return {
    text: t.text,
    author: t.authorName,
    place: [t.showOutlet ? t.outletName : null, t.city].filter(Boolean).join(", ") || null,
    since: t.customerSince?.slice(0, 7) ?? null,
  };
}

export type DashboardAsk = "testimonial" | "referral" | null;

/**
 * Ajakan di Ringkasan, hanya untuk pelanggan bayar yang sudah rutin memakai: minta cerita dulu,
 * setelah itu (atau setelah ditutup) ajak pakai program referral bila belum pernah mengajak siapa pun.
 */
export function dashboardAsk(f: { paying: boolean; demo: boolean; sessions: number; hasTestimonial: boolean; referrals: number }, dismissed: readonly string[]): DashboardAsk {
  if (!f.paying || f.demo || f.sessions < MIN_SESSIONS) return null;
  if (!f.hasTestimonial && !dismissed.includes("testimonial")) return "testimonial";
  if (f.referrals === 0 && !dismissed.includes("referral")) return "referral";
  return null;
}
