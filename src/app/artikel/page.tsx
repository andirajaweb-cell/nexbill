import type { Metadata } from "next";
import Link from "next/link";
import { SITE_URL } from "@/lib/site-config";
import { Breadcrumb } from "@/components/seo/Breadcrumb";
import { PillarFooter, PillarNav } from "@/components/pillar/PillarPage";
import { listArticleOverrides, listPublishedArticles } from "@/lib/seo/service";
import { applyOverridesToCards, type ArticleOverride } from "@/lib/articles/overrides";
import { ARTICLE_TOPICS, blogCards, sortCards, staticCards, topicPath, type ArticleCard } from "@/lib/articles";
import { ArticleCardList, ArticleCta } from "@/components/articles/ArticleCards";

/**
 * Menu utama "Artikel" (2026-12-13): hub semua artikel — artikel statis (lib/articles), artikel blog
 * (/blog), dan artikel AI SEO yang sudah DITERBITKAN admin (dibaca ulang tiap 5 menit).
 */
export const revalidate = 300;

const TITLE = "Artikel & Panduan Lengkap Bisnis Rental PS";
const DESCRIPTION =
  "Panduan lengkap rental PS: billing & timer, TV mati otomatis, aplikasi kasir, QRIS, SOP karyawan, pembukuan, stok, pajak, sampai promosi. Gratis & terus diperbarui.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/artikel` },
  openGraph: { type: "website", title: TITLE, description: DESCRIPTION, url: `${SITE_URL}/artikel` },
};

const PER_TOPIC = 6;

export default async function ArtikelIndexPage() {
  let published: Awaited<ReturnType<typeof listPublishedArticles>> = [];
  try {
    published = await listPublishedArticles();
  } catch {
    published = [];
  }
  // Artikel bawaan yang diedit/disembunyikan di Platform Admin (lib/articles/overrides.ts).
  let overrides: ArticleOverride[] = [];
  try {
    overrides = await listArticleOverrides();
  } catch {
    overrides = [];
  }
  const overrideSlugs = new Set(overrides.map((o) => o.slug));
  const aiCards: ArticleCard[] = published.filter((a) => !overrideSlugs.has(a.slug)).map((a) => ({
    href: `/artikel/${a.slug}`,
    title: a.title,
    description: a.metaDescription ?? "",
    keywords: [],
    date: a.publishedAt ?? a.updatedAt,
    topic: null,
    image: a.image,
    imageAlt: a.imageAlt,
  }));
  const all = sortCards([...applyOverridesToCards(staticCards(), overrides), ...blogCards()]);
  const latest = sortCards([...all, ...aiCards]).slice(0, 6);
  const total = all.length + aiCards.length;

  const listLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/artikel`,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: total,
      itemListElement: [...all, ...aiCards].map((c, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE_URL}${c.href}`, name: c.title })),
    },
  };

  return (
    <div className="min-h-screen bg-[#050810] text-[#eef2fb]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(listLd) }} />
      <PillarNav lang="id" />
      <main className="mx-auto max-w-5xl px-4 pb-16">
        <div className="pt-6">
          <Breadcrumb items={[{ label: "Beranda", href: "/" }, { label: "Artikel" }]} />
        </div>

        <header className="mt-6">
          <p className="text-sm font-semibold uppercase tracking-wider text-cyan-300">Panduan & Tips Rental PS</p>
          <h1 className="mt-2 text-3xl font-black leading-tight sm:text-5xl">{TITLE}</h1>
          <p className="mt-4 max-w-3xl text-lg leading-relaxed text-neutral-400">
            {total} panduan praktis untuk pemilik dan calon pemilik rental PlayStation — dari billing dan timer, TV mati otomatis,
            kasir anti bocor, sampai pembukuan, pajak, dan promosi. Ditulis untuk dipraktikkan, bukan sekadar teori.
          </p>
        </header>

        <section className="mt-10" aria-labelledby="topik">
          <h2 id="topik" className="text-xl font-bold">Jelajahi per topik</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ARTICLE_TOPICS.map((t) => {
              const n = all.filter((c) => c.topic === t.key).length;
              return (
                <li key={t.key}>
                  <Link href={topicPath(t.slug)} className="block h-full rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition-colors hover:border-cyan-400/40">
                    <span className="block font-semibold text-white">{t.label}</span>
                    <span className="mt-1 block text-sm leading-relaxed text-neutral-400">{t.intro}</span>
                    <span className="mt-2 block text-xs font-semibold text-cyan-300">{n} artikel →</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="mt-12" aria-labelledby="terbaru">
          <h2 id="terbaru" className="text-xl font-bold">Artikel terbaru</h2>
          <div className="mt-4">
            <ArticleCardList cards={latest} showTopic />
          </div>
        </section>

        {ARTICLE_TOPICS.map((t) => {
          const cards = all.filter((c) => c.topic === t.key);
          if (cards.length === 0) return null;
          return (
            <section key={t.key} className="mt-12" aria-labelledby={`t-${t.key}`}>
              <div className="flex items-baseline justify-between gap-4">
                <h2 id={`t-${t.key}`} className="text-xl font-bold">{t.heading}</h2>
                <Link href={topicPath(t.slug)} className="shrink-0 text-sm font-semibold text-cyan-300 hover:underline">Lihat semua ({cards.length}) →</Link>
              </div>
              <div className="mt-4">
                <ArticleCardList cards={cards.slice(0, PER_TOPIC)} />
              </div>
            </section>
          );
        })}

        {aiCards.length > 0 && (
          <section className="mt-12" aria-labelledby="lainnya">
            <h2 id="lainnya" className="text-xl font-bold">Artikel lainnya</h2>
            <div className="mt-4">
              <ArticleCardList cards={sortCards(aiCards)} />
            </div>
          </section>
        )}

        <ArticleCta />
      </main>
      <PillarFooter lang="id" />
    </div>
  );
}
