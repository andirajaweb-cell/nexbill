import type { Metadata } from "next";
import Link from "next/link";
import { SITE_URL } from "@/lib/site-config";
import { Breadcrumb } from "@/components/seo/Breadcrumb";
import { PillarFooter, PillarNav } from "@/components/pillar/PillarPage";
import { listPublishedArticles } from "@/lib/seo/service";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Artikel Usaha & Billing Rental PS",
  description: "Kumpulan artikel praktis seputar usaha rental PlayStation: modal, operasional, billing, kasir, dan kontrol TV otomatis.",
  alternates: { canonical: `${SITE_URL}/artikel` },
};

export default async function ArtikelIndexPage() {
  let items: Awaited<ReturnType<typeof listPublishedArticles>> = [];
  try {
    items = await listPublishedArticles();
  } catch {
    items = [];
  }
  return (
    <div className="min-h-screen bg-[#050810] text-[#eef2fb]">
      <PillarNav lang="id" />
      <main className="mx-auto max-w-3xl px-4 pb-16">
        <div className="pt-6">
          <Breadcrumb items={[{ label: "Beranda", href: "/" }, { label: "Artikel" }]} />
        </div>
        <h1 className="mt-5 text-3xl font-black sm:text-4xl">Artikel Usaha & Billing Rental PS</h1>
        <p className="mt-3 text-neutral-400">
          Panduan praktis untuk pemilik dan calon pemilik rental PlayStation. Lihat juga <Link href="/blog" className="text-cyan-300 hover:underline">Blog NEXBILL</Link>.
        </p>
        <ul className="mt-8 space-y-4">
          {items.map((a) => (
            <li key={a.slug} className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <Link href={`/artikel/${a.slug}`} className="text-lg font-semibold text-white hover:text-cyan-300">{a.title}</Link>
              {a.metaDescription && <p className="mt-1.5 text-[15px] leading-relaxed text-neutral-400">{a.metaDescription}</p>}
            </li>
          ))}
          {items.length === 0 && <li className="text-neutral-500">Belum ada artikel. Kunjungi <Link href="/blog" className="text-cyan-300 hover:underline">Blog NEXBILL</Link>.</li>}
        </ul>
      </main>
      <PillarFooter lang="id" />
    </div>
  );
}
