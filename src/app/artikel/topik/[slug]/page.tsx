import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SITE_URL } from "@/lib/site-config";
import { Breadcrumb } from "@/components/seo/Breadcrumb";
import { PillarFooter, PillarNav } from "@/components/pillar/PillarPage";
import { ARTICLE_TOPICS, blogCards, sortCards, staticCards, topicBySlug, topicPath } from "@/lib/articles";
import { ArticleCardList, ArticleCta } from "@/components/articles/ArticleCards";
import { listArticleOverrides } from "@/lib/seo/service";
import { applyOverridesToCards, type ArticleOverride } from "@/lib/articles/overrides";

export const dynamicParams = false;
// Artikel bawaan bisa diedit/disembunyikan dari Platform Admin → halaman topik diperbarui tiap 5 menit.
export const revalidate = 300;

export function generateStaticParams() {
  return ARTICLE_TOPICS.map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const t = topicBySlug(slug);
  if (!t) return { title: "Topik tidak ditemukan", robots: { index: false } };
  const url = `${SITE_URL}${topicPath(t.slug)}`;
  return {
    title: t.metaTitle,
    description: t.metaDescription,
    alternates: { canonical: url },
    openGraph: { type: "website", title: t.metaTitle, description: t.metaDescription, url },
  };
}

export default async function TopicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = topicBySlug(slug);
  if (!t) notFound();
  let overrides: ArticleOverride[] = [];
  try {
    overrides = await listArticleOverrides();
  } catch {
    overrides = [];
  }
  const cards = sortCards([...applyOverridesToCards(staticCards(), overrides), ...blogCards()].filter((c) => c.topic === t.key));
  const others = ARTICLE_TOPICS.filter((x) => x.key !== t.key);

  return (
    <div className="min-h-screen bg-[#050810] text-[#eef2fb]">
      <PillarNav lang="id" />
      <main className="mx-auto max-w-5xl px-4 pb-16">
        <div className="pt-6">
          <Breadcrumb items={[{ label: "Beranda", href: "/" }, { label: "Artikel", href: "/artikel" }, { label: t.label }]} />
        </div>
        <header className="mt-6">
          <p className="text-sm font-semibold uppercase tracking-wider text-cyan-300">Topik · {cards.length} artikel</p>
          <h1 className="mt-2 text-3xl font-black leading-tight sm:text-4xl">{t.heading}</h1>
          <p className="mt-4 max-w-3xl text-lg leading-relaxed text-neutral-400">{t.intro}</p>
        </header>
        <div className="mt-8">
          <ArticleCardList cards={cards} />
        </div>
        <nav className="mt-12" aria-label="Topik lain">
          <h2 className="text-lg font-bold">Topik lain</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {others.map((o) => (
              <li key={o.key}>
                <Link href={topicPath(o.slug)} className="inline-flex rounded-full border border-white/10 px-3 py-1.5 text-sm text-neutral-300 hover:border-cyan-400/40 hover:text-white">{o.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <ArticleCta />
      </main>
      <PillarFooter lang="id" />
    </div>
  );
}
