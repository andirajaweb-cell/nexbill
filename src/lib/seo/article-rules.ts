import type { SocialPack, YoutubePack } from "./rules";

/**
 * Aturan modul Artikel (Platform Admin › AI SEO › Artikel) — MURNI, diuji article-rules.test.ts.
 * Artikel ditulis manual, diunggah dari berkas, atau ditulis AI; semuanya masuk tabel seo_contents
 * sebagai DRAF dan memakai audit, "Perbaiki dengan AI", penerbitan, dan distribusi yang sama.
 */

export const ARTICLE_TITLE_MAX = 160;
export const ARTICLE_BODY_MIN = 50;
export const ARTICLE_BODY_MAX = 40000;

export interface NewArticleInput {
  title?: unknown;
  bodyMd?: unknown;
  keyword?: unknown;
  metaTitle?: unknown;
  metaDescription?: unknown;
}

export interface NewArticle {
  title: string;
  bodyMd: string;
  keyword: string | null;
  metaTitle: string | null;
  metaDescription: string | null;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function validateNewArticle(input: NewArticleInput): { ok: true; value: NewArticle } | { ok: false; error: string } {
  const title = str(input.title).replace(/\s+/g, " ").slice(0, ARTICLE_TITLE_MAX);
  const bodyMd = str(input.bodyMd).replace(/\r\n?/g, "\n").slice(0, ARTICLE_BODY_MAX);
  if (!title) return { ok: false, error: "Judul artikel wajib diisi." };
  if (bodyMd.replace(/\s+/g, "").length < ARTICLE_BODY_MIN) return { ok: false, error: `Isi artikel minimal ${ARTICLE_BODY_MIN} karakter.` };
  const keyword = str(input.keyword).replace(/\s+/g, " ").slice(0, 120);
  return {
    ok: true,
    value: {
      title,
      bodyMd,
      keyword: keyword || null,
      metaTitle: str(input.metaTitle).slice(0, 80) || null,
      metaDescription: str(input.metaDescription).slice(0, 200) || null,
    },
  };
}

/** Meta title ideal 30–60 karakter, meta description 70–160 (sama dengan penghitung di editor). */
export function metaTitleNeedsWork(v: string | null | undefined): boolean {
  const n = (v ?? "").trim().length;
  return n < 30 || n > 60;
}
export function metaDescriptionNeedsWork(v: string | null | undefined): boolean {
  const n = (v ?? "").trim().length;
  return n < 70 || n > 160;
}

const hasSocial = (s: SocialPack | null | undefined) => !!s && !!(s.instagram || s.facebook || s.tiktok || s.x);
const hasYoutube = (y: YoutubePack | null | undefined) => !!y && !!(y.title || y.description || y.shortScript);

export interface CurrentArticleExtras {
  metaTitle: string | null;
  metaDescription: string | null;
  faqCount: number;
  social: SocialPack | null;
  youtube: YoutubePack | null;
}

export interface Enrichment {
  metaTitle: string;
  metaDescription: string;
  faq: { q: string; a: string }[];
  social: SocialPack;
  youtube: YoutubePack;
}

export type EnrichedField = "metaTitle" | "metaDescription" | "faq" | "social" | "youtube";

/**
 * Hanya bagian yang KOSONG atau belum memenuhi syarat yang diisi AI — tulisan admin yang sudah baik
 * tidak pernah ditimpa. `force` = isi ulang semuanya (tombol "Buat ulang semua").
 */
export function buildEnrichmentPatch(
  current: CurrentArticleExtras,
  enr: Enrichment,
  force = false
): { patch: { metaTitle?: string; metaDescription?: string; faq?: { q: string; a: string }[]; social?: SocialPack; youtube?: YoutubePack }; filled: EnrichedField[] } {
  const patch: ReturnType<typeof buildEnrichmentPatch>["patch"] = {};
  const filled: EnrichedField[] = [];
  if (enr.metaTitle && (force || metaTitleNeedsWork(current.metaTitle))) {
    patch.metaTitle = enr.metaTitle;
    filled.push("metaTitle");
  }
  if (enr.metaDescription && (force || metaDescriptionNeedsWork(current.metaDescription))) {
    patch.metaDescription = enr.metaDescription;
    filled.push("metaDescription");
  }
  if (enr.faq.length && (force || current.faqCount === 0)) {
    patch.faq = enr.faq;
    filled.push("faq");
  }
  if (hasSocial(enr.social) && (force || !hasSocial(current.social))) {
    patch.social = enr.social;
    filled.push("social");
  }
  if (hasYoutube(enr.youtube) && (force || !hasYoutube(current.youtube))) {
    patch.youtube = enr.youtube;
    filled.push("youtube");
  }
  return { patch, filled };
}

export const ENRICHED_FIELD_LABEL: Record<EnrichedField, string> = {
  metaTitle: "meta title",
  metaDescription: "meta description",
  faq: "FAQ",
  social: "paket media sosial",
  youtube: "paket YouTube",
};

/** Slug yang sudah dipakai artikel statis (kode) tidak boleh dipakai artikel AI SEO — artikel statis selalu menang. */
export function slugTakenByStatic(slug: string, staticSlugs: ReadonlySet<string>): boolean {
  return staticSlugs.has(slug);
}
