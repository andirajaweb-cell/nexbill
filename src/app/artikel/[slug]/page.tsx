import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SITE_URL } from "@/lib/site-config";
import { Breadcrumb } from "@/components/seo/Breadcrumb";
import { PillarFooter, PillarNav, pillarFaqJsonLd } from "@/components/pillar/PillarPage";
import { MarkdownArticle, markdownHeadings } from "@/components/seo/MarkdownArticle";
import { getArticleRowBySlug } from "@/lib/seo/service";
import { resolveArticleSource } from "@/lib/articles/overrides";
import { firstArticleImage, parseJson, removeFirstArticleImage } from "@/lib/seo/rules";
import {
  STATIC_ARTICLES,
  formatArticleDate,
  readingMinutes,
  staticArticleBySlug,
  staticArticlePath,
  topicByKey,
  topicPath,
  type ArticleCard,
} from "@/lib/articles";
import { ArticleCardList, ArticleCta } from "@/components/articles/ArticleCards";

/**
 * /artikel/<slug>:
 *  1. Artikel statis (lib/articles) — ditulis tangan, dibangun saat build.
 *  2. Artikel dari modul AI SEO (Platform Admin › AI SEO) — hanya yang sudah DITERBITKAN admin,
 *     diperbarui tiap 5 menit (ISR). Artikel diarsipkan → 404.
 *  Artikel bawaan yang diedit di Platform Admin: salinan DB yang DITERBITKAN menggantikan versi kode,
 *  salinan yang DIARSIPKAN menyembunyikannya (lib/articles/overrides.ts).
 */
export const revalidate = 300;

export function generateStaticParams() {
  return STATIC_ARTICLES.map((a) => ({ slug: a.slug }));
}

async function loadDb(slug: string) {
  try {
    return await getArticleRowBySlug(slug);
  } catch {
    return null; // tabel belum dimigrasi / DB sesaat tidak tersedia → versi kode (atau 404), bukan halaman galat
  }
}

interface View {
  slug: string;
  title: string;
  metaTitle: string;
  description: string | null;
  body: string;
  faq: { q: string; a: string }[];
  publishedAt: string;
  updatedAt: string;
  keywords: string[];
  topicKey: string | null;
  related: ArticleCard[];
  /** Gambar sampul (hero) + isi tanpa gambar itu, supaya tidak tampil dua kali. */
  coverSrc: string | null;
  coverAlt: string;
}

async function load(slug: string): Promise<View | null> {
  const s = staticArticleBySlug(slug);
  const row = await loadDb(slug);
  const source = resolveArticleSource(!!s, row?.status ?? null);
  if (source === "hidden" || source === "none") return null;
  if (s && source === "static") {
    const cover = s.image ? { src: s.image, alt: s.imageAlt || s.title } : firstArticleImage(s.body);
    return {
      slug: s.slug,
      title: s.title,
      metaTitle: s.metaTitle || s.title,
      description: s.description,
      body: s.image ? s.body : cover ? removeFirstArticleImage(s.body) : s.body,
      coverSrc: cover?.src ?? null,
      coverAlt: cover?.alt ?? s.title,
      faq: s.faq,
      publishedAt: s.publishedAt,
      updatedAt: s.updatedAt ?? s.publishedAt,
      keywords: s.keywords,
      topicKey: s.topic,
      related: s.related
        .map((r) => staticArticleBySlug(r))
        .filter((r): r is NonNullable<typeof r> => !!r)
        .map((r) => ({ href: staticArticlePath(r.slug), title: r.title, description: r.description, keywords: r.keywords.slice(0, 2), date: r.updatedAt ?? r.publishedAt, topic: r.topic, image: r.image ?? firstArticleImage(r.body)?.src ?? null, imageAlt: r.imageAlt ?? r.title })),
    };
  }
  const a = row;
  if (!a) return null;
  const dbCover = firstArticleImage(a.bodyMd);
  return {
    slug: a.slug,
    title: a.title,
    metaTitle: a.metaTitle || a.title,
    description: a.metaDescription,
    body: dbCover ? removeFirstArticleImage(a.bodyMd) : a.bodyMd,
    coverSrc: dbCover?.src ?? null,
    coverAlt: dbCover?.alt ?? a.title,
    faq: parseJson<{ q: string; a: string }[]>(a.faqJson, []),
    // Salinan artikel bawaan tetap memakai tanggal terbit, keyword, topik, dan artikel terkait versi kode.
    publishedAt: s?.publishedAt ?? a.publishedAt ?? a.createdAt,
    updatedAt: a.updatedAt,
    keywords: s?.keywords ?? [],
    topicKey: s?.topic ?? null,
    related: s
      ? s.related
          .map((r) => staticArticleBySlug(r))
          .filter((r): r is NonNullable<typeof r> => !!r)
          .map((r) => ({ href: staticArticlePath(r.slug), title: r.title, description: r.description, keywords: r.keywords.slice(0, 2), date: r.updatedAt ?? r.publishedAt, topic: r.topic, image: r.image ?? firstArticleImage(r.body)?.src ?? null, imageAlt: r.imageAlt ?? r.title }))
      : [],
  };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const a = await load(slug);
  if (!a) return { title: "Artikel tidak ditemukan", robots: { index: false } };
  const url = `${SITE_URL}/artikel/${a.slug}`;
  const coverUrl = a.coverSrc ? (a.coverSrc.startsWith("/") ? `${SITE_URL}${a.coverSrc}` : a.coverSrc) : null;
  return {
    title: a.metaTitle,
    description: a.description ?? undefined,
    keywords: a.keywords.length ? a.keywords : undefined,
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      title: a.metaTitle,
      description: a.description ?? undefined,
      url,
      publishedTime: a.publishedAt,
      modifiedTime: a.updatedAt,
      // Gambar pertama di isi artikel jadi gambar pratinjau (tanpa gambar → og:image bawaan situs).
      ...(coverUrl ? { images: [{ url: coverUrl, alt: a.coverAlt }] } : {}),
    },
  };
}

export default async function ArtikelPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = await load(slug);
  if (!a) notFound();
  const url = `${SITE_URL}/artikel/${a.slug}`;
  const topic = a.topicKey ? topicByKey(a.topicKey) : null;
  const headings = markdownHeadings(a.body);
  const articleLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: a.title,
    description: a.description ?? undefined,
    keywords: a.keywords.length ? a.keywords.join(", ") : undefined,
    datePublished: a.publishedAt,
    dateModified: a.updatedAt,
    mainEntityOfPage: url,
    inLanguage: "id-ID",
    image: a.coverSrc ? (a.coverSrc.startsWith("/") ? `${SITE_URL}${a.coverSrc}` : a.coverSrc) : undefined,
    author: { "@type": "Organization", name: "NEXBILL", url: SITE_URL },
    publisher: { "@type": "Organization", name: "NEXBILL", logo: { "@type": "ImageObject", url: `${SITE_URL}/brand/nexbill-logo-square.png` } },
  };
  const updated = a.updatedAt.slice(0, 10) !== a.publishedAt.slice(0, 10);

  return (
    <div className="min-h-screen bg-[#050810] text-[#eef2fb]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(articleLd) }} />
      {a.faq.length > 0 && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(pillarFaqJsonLd(a.faq)) }} />}
      <PillarNav lang="id" />
      <main className="mx-auto max-w-3xl px-4 pb-16">
        <div className="pt-6">
          <Breadcrumb
            items={[
              { label: "Beranda", href: "/" },
              { label: "Artikel", href: "/artikel" },
              ...(topic ? [{ label: topic.label, href: topicPath(topic.slug) }] : []),
              { label: a.title },
            ]}
          />
        </div>
        {a.keywords.length > 0 && (
          <div className="mt-5 flex flex-wrap gap-1.5">
            {a.keywords.slice(0, 3).map((k) => (
              <span key={k} className="rounded-full border border-white/10 px-2.5 py-0.5 text-[11px] text-neutral-400">{k}</span>
            ))}
          </div>
        )}
        <h1 className="mt-3 text-[28px] font-black leading-[1.2] sm:text-4xl">{a.title}</h1>
        <p className="mt-3 text-sm text-neutral-500">
          NEXBILL · {formatArticleDate(a.publishedAt)}
          {updated && <> · diperbarui {formatArticleDate(a.updatedAt)}</>} · {readingMinutes(a.body)} menit baca
        </p>
        {a.description && <p className="mt-5 text-lg leading-relaxed text-neutral-300">{a.description}</p>}

        {a.coverSrc && (
          <figure className="mt-6 overflow-hidden rounded-2xl border border-white/10">
            {/* eslint-disable-next-line @next/next/no-img-element -- sampul dari berkas situs / pustaka media */}
            <img src={a.coverSrc} alt={a.coverAlt} className="aspect-[16/9] w-full object-cover" />
          </figure>
        )}

        {headings.length >= 3 && (
          <nav aria-label="Daftar isi" className="mt-8 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <p className="text-sm font-semibold text-white">Daftar isi</p>
            <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-[15px] text-neutral-400">
              {headings.map((h) => (
                <li key={h.id}><a href={`#${h.id}`} className="hover:text-cyan-300">{h.text}</a></li>
              ))}
            </ol>
          </nav>
        )}

        <div className="mt-8">
          <MarkdownArticle md={a.body} anchors />
        </div>

        {a.faq.length > 0 && (
          <section className="mt-12 border-t border-white/5 pt-8">
            <h2 className="text-2xl font-bold">Pertanyaan yang sering ditanyakan</h2>
            <div className="mt-4 divide-y divide-white/5">
              {a.faq.map((f) => (
                <details key={f.q} className="group py-1">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-3 font-medium text-white">
                    {f.q}
                    <span aria-hidden="true" className="text-xl text-neutral-500 group-open:rotate-45">+</span>
                  </summary>
                  <p className="pb-4 text-[15px] leading-relaxed text-neutral-400">{f.a}</p>
                </details>
              ))}
            </div>
          </section>
        )}

        <ArticleCta />

        {a.related.length > 0 && (
          <section className="mt-12">
            <h2 className="text-xl font-bold">Artikel terkait</h2>
            <div className="mt-4">
              <ArticleCardList cards={a.related} />
            </div>
          </section>
        )}
        <p className="mt-10 text-sm">
          {topic && (
            <Link href={topicPath(topic.slug)} className="text-cyan-300 hover:underline">← Semua artikel {topic.label}</Link>
          )}
          {topic && " · "}
          <Link href="/artikel" className="text-cyan-300 hover:underline">Semua artikel</Link>
        </p>
      </main>
      <PillarFooter lang="id" />
    </div>
  );
}
