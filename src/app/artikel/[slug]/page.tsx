import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SITE_URL } from "@/lib/site-config";
import { Breadcrumb } from "@/components/seo/Breadcrumb";
import { PillarFooter, PillarNav, pillarFaqJsonLd } from "@/components/pillar/PillarPage";
import { MarkdownArticle } from "@/components/seo/MarkdownArticle";
import { getPublishedArticle } from "@/lib/seo/service";
import { parseJson } from "@/lib/seo/rules";

/**
 * Artikel dari modul AI SEO (Platform Admin › AI SEO) — hanya yang sudah DITERBITKAN admin.
 * Server-rendered, diperbarui tiap 5 menit (ISR). Artikel diarsipkan → 404.
 */
export const revalidate = 300;

async function load(slug: string) {
  try {
    return await getPublishedArticle(slug);
  } catch {
    return null; // tabel belum dimigrasi / DB sesaat tidak tersedia → 404, bukan halaman galat
  }
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const a = await load(slug);
  if (!a) return { title: "Artikel tidak ditemukan", robots: { index: false } };
  const url = `${SITE_URL}/artikel/${a.slug}`;
  return {
    title: a.metaTitle || a.title,
    description: a.metaDescription ?? undefined,
    alternates: { canonical: url },
    openGraph: { type: "article", title: a.metaTitle || a.title, description: a.metaDescription ?? undefined, url, publishedTime: a.publishedAt ?? undefined, modifiedTime: a.updatedAt },
  };
}

export default async function ArtikelPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = await load(slug);
  if (!a) notFound();
  const faq = parseJson<{ q: string; a: string }[]>(a.faqJson, []);
  const url = `${SITE_URL}/artikel/${a.slug}`;
  const articleLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: a.title,
    description: a.metaDescription ?? undefined,
    datePublished: a.publishedAt ?? a.createdAt,
    dateModified: a.updatedAt,
    mainEntityOfPage: url,
    author: { "@type": "Organization", name: "NEXBILL", url: SITE_URL },
    publisher: { "@type": "Organization", name: "NEXBILL", logo: { "@type": "ImageObject", url: `${SITE_URL}/brand/nexbill-logo-square.png` } },
  };
  const published = new Date(a.publishedAt ?? a.createdAt).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="min-h-screen bg-[#050810] text-[#eef2fb]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(articleLd) }} />
      {faq.length > 0 && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(pillarFaqJsonLd(faq)) }} />}
      <PillarNav lang="id" />
      <main className="mx-auto max-w-3xl px-4 pb-16">
        <div className="pt-6">
          <Breadcrumb items={[{ label: "Beranda", href: "/" }, { label: "Artikel", href: "/artikel" }, { label: a.title }]} />
        </div>
        <h1 className="mt-5 text-[28px] font-black leading-[1.2] sm:text-4xl">{a.title}</h1>
        <p className="mt-3 text-sm text-neutral-500">NEXBILL · {published}</p>
        {a.metaDescription && <p className="mt-5 text-lg leading-relaxed text-neutral-300">{a.metaDescription}</p>}
        <div className="mt-8">
          <MarkdownArticle md={a.bodyMd} />
        </div>

        {faq.length > 0 && (
          <section className="mt-12 border-t border-white/5 pt-8">
            <h2 className="text-2xl font-bold">Pertanyaan yang sering ditanyakan</h2>
            <div className="mt-4 divide-y divide-white/5">
              {faq.map((f) => (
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

        <section className="mt-12 rounded-3xl border border-blue-400/25 bg-gradient-to-br from-blue-500/15 to-cyan-400/5 p-6">
          <h2 className="text-xl font-bold">Kelola rental PS lebih rapi dengan NEXBILL</h2>
          <p className="mt-2 text-neutral-300">Billing sampai detik, TV mati-nyala otomatis, kasir dari HP. Gratis 30 hari, tanpa kartu kredit.</p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <Link href="/daftar" className="inline-flex min-h-12 items-center justify-center rounded-full bg-blue-500 px-6 font-semibold text-white hover:bg-blue-400">Coba Gratis 30 Hari</Link>
            <Link href="/demo" className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/15 px-6 font-semibold text-neutral-100 hover:border-white/35">Lihat Demo</Link>
          </div>
        </section>
      </main>
      <PillarFooter lang="id" />
    </div>
  );
}
