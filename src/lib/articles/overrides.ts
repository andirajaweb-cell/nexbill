import type { ArticleCard } from "./index";

/**
 * Artikel bawaan (statis, src/lib/articles/content) yang dikelola dari Platform Admin › AI SEO › Artikel
 * — MURNI, diuji overrides.test.ts. Tanpa migrasi: "override" adalah baris seo_contents dengan slug SAMA
 * dengan artikel statis.
 *
 *   tidak ada baris  → versi kode tampil (seperti sebelumnya)
 *   draf             → versi kode TETAP tampil (sedang diedit, situs tidak berubah)
 *   published        → versi database MENGGANTIKAN versi kode (halaman, kartu hub & topik, sitemap)
 *   archived         → artikel DISEMBUNYIKAN (404, hilang dari hub/topik/sitemap) = "hapus" artikel bawaan
 *
 * "Kembalikan versi bawaan" = hapus baris override → versi kode tampil lagi.
 */

export interface ArticleOverride {
  slug: string;
  status: string;
  title: string;
  metaDescription: string | null;
  publishedAt: string | null;
  updatedAt: string;
  /** Gambar pertama isi artikel versi DB (sampul kartu), bila ada. */
  image?: string | null;
  imageAlt?: string | null;
}

export type ArticleSource = "static" | "db" | "hidden" | "none";

/** Sumber yang tampil di /artikel/<slug>. `dbStatus` = status baris seo_contents dengan slug itu (null = tidak ada). */
export function resolveArticleSource(staticExists: boolean, dbStatus: string | null): ArticleSource {
  if (dbStatus === "published") return "db";
  if (staticExists) return dbStatus === "archived" ? "hidden" : "static";
  return "none";
}

/** Slug dari href kartu "/artikel/<slug>". */
const slugOfHref = (href: string) => (href.startsWith("/artikel/") ? href.slice("/artikel/".length) : null);

/**
 * Kartu artikel statis setelah override: yang diterbitkan versi DB memakai judul/ringkasan/tanggal DB
 * (topik & keyword tetap dari versi kode), yang diarsipkan dibuang.
 */
export function applyOverridesToCards(cards: ArticleCard[], overrides: ArticleOverride[]): ArticleCard[] {
  const bySlug = new Map(overrides.map((o) => [o.slug, o]));
  const out: ArticleCard[] = [];
  for (const c of cards) {
    const slug = slugOfHref(c.href);
    const o = slug ? bySlug.get(slug) : undefined;
    const source = resolveArticleSource(true, o?.status ?? null);
    if (source === "hidden") continue;
    if (source === "db" && o) out.push({ ...c, title: o.title, description: o.metaDescription || c.description, date: o.publishedAt ?? o.updatedAt, image: o.image ?? c.image, imageAlt: o.imageAlt ?? c.imageAlt });
    else out.push(c);
  }
  return out;
}

/** Slug artikel statis yang disembunyikan admin. */
export function hiddenStaticSlugs(overrides: ArticleOverride[], staticSlugs: ReadonlySet<string>): Set<string> {
  return new Set(overrides.filter((o) => staticSlugs.has(o.slug) && o.status === "archived").map((o) => o.slug));
}

export { BANNED_COMPETITOR_RE } from "@/lib/seo/rules";
