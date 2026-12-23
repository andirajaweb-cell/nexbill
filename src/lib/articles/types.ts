/**
 * Artikel SEO statis nexbill.id/artikel (2026-12-13). Isi ditulis tangan dalam markdown terbatas
 * (lihat parseMarkdown di lib/seo/rules.ts: ##, ###, -, 1., **tebal**, *miring*, [tautan](/path)).
 * Aturan konten publik (CLAUDE.md): tidak menyebut/menyerang pesaing, klaim produk hanya dari
 * NEXBILL_FACTS (lib/seo/facts.ts), angka contoh ditandai sebagai contoh.
 */
export interface StaticArticle {
  slug: string;
  topic: TopicKey;
  title: string;
  /** <title> — ≤ 65 karakter idealnya. Kosong = title. */
  metaTitle?: string;
  /** Meta description & ringkasan kartu (±120–160 karakter). */
  description: string;
  /** Keyword utama dulu, lalu turunannya — tampil sebagai label di kartu. */
  keywords: string[];
  publishedAt: string;
  updatedAt?: string;
  /** Gambar sampul kartu & hero artikel (opsional). URL berkas situs (/…) atau pustaka media Supabase. */
  image?: string;
  imageAlt?: string;
  body: string;
  faq: { q: string; a: string }[];
  /** Slug artikel statis lain yang terkait. */
  related: string[];
}

export type TopicKey = "billing" | "perangkat" | "kasir" | "operasional" | "keuangan" | "pemasaran" | "bisnis";

export interface ArticleTopic {
  key: TopicKey;
  slug: string;
  label: string;
  heading: string;
  intro: string;
  metaTitle: string;
  metaDescription: string;
}
