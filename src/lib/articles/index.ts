import { BLOG_ARTICLES, articlePath } from "@/components/blog/blog-data";
import { firstArticleImage } from "@/lib/seo/rules";
import type { StaticArticle, TopicKey } from "./types";
import { BILLING_ARTICLES } from "./content/billing";
import { PERANGKAT_ARTICLES } from "./content/perangkat";
import { KASIR_ARTICLES } from "./content/kasir";
import { OPERASIONAL_ARTICLES } from "./content/operasional";
import { KEUANGAN_ARTICLES } from "./content/keuangan";
import { PEMASARAN_ARTICLES } from "./content/pemasaran";
import { BISNIS_ARTICLES } from "./content/bisnis";

export { ARTICLE_TOPICS, topicByKey, topicBySlug } from "./topics";
export type { StaticArticle, TopicKey, ArticleTopic } from "./types";

/** Semua artikel statis /artikel/<slug>. */
export const STATIC_ARTICLES: StaticArticle[] = [
  ...BILLING_ARTICLES,
  ...PERANGKAT_ARTICLES,
  ...KASIR_ARTICLES,
  ...OPERASIONAL_ARTICLES,
  ...KEUANGAN_ARTICLES,
  ...PEMASARAN_ARTICLES,
  ...BISNIS_ARTICLES,
];

export const staticArticleBySlug = (slug: string) => STATIC_ARTICLES.find((a) => a.slug === slug);
export const staticArticlePath = (slug: string) => `/artikel/${slug}`;
export const topicPath = (slug: string) => `/artikel/topik/${slug}`;

/** Kartu di halaman Artikel — artikel statis, artikel blog, dan artikel AI SEO yang diterbitkan. */
export interface ArticleCard {
  href: string;
  title: string;
  description: string;
  keywords: string[];
  date: string;
  topic: TopicKey | null;
  /** Gambar sampul (opsional) — tampil di atas tag pada kartu. */
  image?: string | null;
  imageAlt?: string | null;
}

/** Artikel blog (/blog, dua bahasa) ikut tampil di hub Artikel, dikelompokkan ke topik yang cocok. */
const BLOG_TOPIC: Record<string, { topic: TopicKey; keywords: string[] }> = {
  pricing: { topic: "billing", keywords: ["tarif sewa PS", "harga sewa PS per jam"] },
  ps4VsPs5: { topic: "billing", keywords: ["harga sewa PS5", "sewa PS4 per jam"] },
  billingSetup: { topic: "billing", keywords: ["cara pasang billing rental PS", "timer rental PS"] },
  breakEven: { topic: "keuangan", keywords: ["BEP rental PS", "balik modal rental PS"] },
  cashierMistakes: { topic: "operasional", keywords: ["kasir rental PS", "kas bocor"] },
  closeShift: { topic: "operasional", keywords: ["tutup shift kasir", "selisih kas"] },
  multiBranch: { topic: "bisnis", keywords: ["cabang rental PS", "multi outlet"] },
  startupCost: { topic: "bisnis", keywords: ["modal rental PS", "biaya buka rental PS"] },
  startGuide: { topic: "bisnis", keywords: ["cara memulai usaha rental PS", "usaha rental PS pemula"] },
  homeVillage: { topic: "bisnis", keywords: ["rental PS di rumah", "usaha rental PS di desa"] },
};

export function blogCards(): ArticleCard[] {
  return BLOG_ARTICLES.map((a) => ({
    href: articlePath(a.key, "id"),
    title: a.title.id,
    description: a.summary.id,
    keywords: BLOG_TOPIC[a.key]?.keywords ?? [],
    date: a.publishedAt,
    topic: BLOG_TOPIC[a.key]?.topic ?? null,
  }));
}

export function staticCards(): ArticleCard[] {
  return STATIC_ARTICLES.map((a) => ({
    href: staticArticlePath(a.slug),
    title: a.title,
    description: a.description,
    keywords: a.keywords.slice(0, 2),
    date: a.updatedAt ?? a.publishedAt,
    topic: a.topic,
    image: a.image ?? firstArticleImage(a.body)?.src ?? null,
    imageAlt: a.imageAlt ?? firstArticleImage(a.body)?.alt ?? a.title,
  }));
}

/** Terbaru dulu; judul sebagai pemecah seri supaya urutan stabil. */
export function sortCards(cards: ArticleCard[]): ArticleCard[] {
  return [...cards].sort((a, b) => (a.date === b.date ? a.title.localeCompare(b.title) : a.date < b.date ? 1 : -1));
}

export function formatArticleDate(iso: string): string {
  return new Date(iso.length === 10 ? `${iso}T12:00:00+07:00` : iso).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });
}

/** Perkiraan menit baca (±200 kata/menit). */
export function readingMinutes(md: string): number {
  return Math.max(3, Math.round(md.split(/\s+/).filter(Boolean).length / 200));
}
