import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdsCards, AdsChecklist, AdsCtaBand, AdsLanding, AdsSection, AdsSteps, waCta } from "@/components/landing/AdsLanding";
import { PublicCustomerLogos } from "@/components/marketing/PublicCustomerLogos";
import { PublicTestimonials } from "@/components/marketing/PublicTestimonials";
import { SITE_URL } from "@/lib/site-config";
import { solutionBySlug, solutionPath, SOLUTIONS } from "@/lib/solutions/data";

export const dynamicParams = false;
export const generateStaticParams = () => SOLUTIONS.map((s) => ({ slug: s.slug }));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const s = solutionBySlug((await params).slug);
  if (!s) return {};
  const url = `${SITE_URL}${solutionPath(s.slug)}`;
  return { title: s.metaTitle, description: s.description, alternates: { canonical: url }, openGraph: { title: s.metaTitle, description: s.description, url } };
}

const pill = "inline-flex min-h-10 items-center rounded-full border border-white/10 px-4 text-sm text-neutral-300 hover:border-cyan-400/40 hover:text-cyan-300";

export default async function SolutionPage({ params }: { params: Promise<{ slug: string }> }) {
  const s = solutionBySlug((await params).slug);
  if (!s) notFound();
  return (
    <AdsLanding
      current="solusi-detail"
      breadcrumb={s.name}
      breadcrumbParent={{ label: "Solusi", href: "/solusi" }}
      kicker={s.name}
      h1={s.h1}
      lede={s.lede}
      primaryCta={{ label: "Coba Gratis 30 Hari", href: "/daftar" }}
      secondaryCta={waCta("Tanya untuk rental saya", `Halo Admin NEXBILL, saya ingin tanya soal ${s.name}. Nama outlet: `)}
      trust={["Tanpa kartu kredit", "Setup dibantu dari jauh"]}
      faq={s.faq}
    >
      <AdsSection title={s.situation.title}>
        <AdsCards items={s.situation.items} />
      </AdsSection>
      <AdsSection title={s.flow.title}>
        <AdsSteps steps={s.flow.steps} />
      </AdsSection>
      <AdsSection title={s.plan.title} sub={s.plan.text}>
        <AdsChecklist items={s.plan.points} />
        <Link href="/harga" className="mt-5 inline-block text-[15px] font-semibold text-cyan-300 hover:underline">Lihat perbandingan paket lengkap →</Link>
      </AdsSection>
      <AdsSection title="Yang perlu Anda tahu sebelum mulai">
        <ul className="max-w-3xl space-y-3">
          {s.limits.map((x) => (
            <li key={x} className="rounded-2xl border border-amber-400/20 bg-amber-400/5 p-4 text-[15px] leading-relaxed text-neutral-300">{x}</li>
          ))}
        </ul>
      </AdsSection>
      <PublicCustomerLogos />
      <PublicTestimonials />
      <AdsCtaBand title="Coba di outlet Anda sendiri" sub="Gratis 30 hari dengan semua fitur Pro terbuka, tanpa kartu kredit." primary={{ label: "Coba Gratis 30 Hari", href: "/daftar" }} secondary={waCta()} />
      <nav aria-label="Halaman terkait" className="flex flex-wrap gap-2 pb-10">
        {s.related.map((r) => (
          <Link key={r.href} href={r.href} className={pill}>{r.label}</Link>
        ))}
        {SOLUTIONS.filter((x) => x.slug !== s.slug).map((x) => (
          <Link key={x.slug} href={solutionPath(x.slug)} className={pill}>{x.name}</Link>
        ))}
      </nav>
    </AdsLanding>
  );
}
