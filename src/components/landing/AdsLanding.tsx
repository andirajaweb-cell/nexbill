import type { ReactNode } from "react";
import Link from "next/link";
import { Breadcrumb } from "@/components/seo/Breadcrumb";
import { PillarFooter, PillarNav, pillarFaqJsonLd } from "@/components/pillar/PillarPage";
import { salesWhatsappLink } from "@/lib/site-config";

/**
 * Kerangka halaman tujuan iklan & sitelink Google Ads (2026-12-06): /harga, /demo, /fitur,
 * /kontrol-tv-otomatis, /cara-mulai. Dirancang untuk pengunjung HP dari iklan:
 * - Server Component murni — tanpa JavaScript halaman, tanpa video/animasi berat, tanpa layar
 *   loading; isi langsung tampil (LCP cepat = Quality Score & Landing page experience lebih baik).
 * - Tombol utama selebar layar di HP, area sentuh ≥ 48px, teks dasar 16px (tidak memicu zoom).
 * - Bar CTA tetap di bawah layar HP (Daftar Gratis + WhatsApp) dengan ruang safe-area iPhone.
 * - Baris "Jelajahi" yang bisa digeser supaya calon user bisa pindah antar-topik sitelink.
 * Klik WhatsApp / demo / daftar tercatat sebagai lead oleh GoogleAdsTag (tanpa kode di sini).
 */

export type AdsPageKey = "harga" | "demo" | "fitur" | "kontrol-tv" | "cara-mulai" | "solusi" | "solusi-detail" | "mitra";

const EXPLORE: { key: AdsPageKey | "kalkulator"; label: string; href: string }[] = [
  { key: "harga", label: "Harga & paket", href: "/harga" },
  { key: "demo", label: "Coba demo", href: "/demo" },
  { key: "fitur", label: "Fitur lengkap", href: "/fitur" },
  { key: "kontrol-tv", label: "TV otomatis", href: "/kontrol-tv-otomatis" },
  { key: "cara-mulai", label: "Cara mulai", href: "/cara-mulai" },
  { key: "solusi", label: "Solusi per kebutuhan", href: "/solusi" },
  { key: "kalkulator", label: "Hitung kebocoran kas", href: "/kalkulator-kebocoran" },
];

const WA_MESSAGE = "Halo Admin NEXBILL, saya lihat iklan NEXBILL dan ingin tanya untuk rental PS saya. Nama outlet: ";

export interface AdsCta {
  label: string;
  href: string;
}

export interface AdsLandingProps {
  current: AdsPageKey;
  breadcrumb: string;
  /** Induk di antara Beranda dan halaman ini (mis. Solusi). */
  breadcrumbParent?: { label: string; href: string };
  kicker: string;
  h1: string;
  lede: string;
  primaryCta: AdsCta;
  secondaryCta?: AdsCta;
  /** Poin singkat di bawah tombol hero (mis. "Tanpa kartu kredit"). */
  trust?: string[];
  children: ReactNode;
  faqTitle?: string;
  faq?: { q: string; a: string }[];
}

function isExternal(href: string) {
  return /^https?:\/\//.test(href);
}

export function CtaLink({ cta, variant = "primary", className = "" }: { cta: AdsCta; variant?: "primary" | "ghost" | "wa"; className?: string }) {
  const base = "inline-flex min-h-12 items-center justify-center rounded-full px-6 text-[15px] font-semibold transition-colors active:scale-[0.98]";
  const look =
    variant === "primary"
      ? "bg-blue-500 text-white hover:bg-blue-400"
      : variant === "wa"
        ? "bg-[#25D366] text-[#05210f] hover:bg-[#3ee07c]"
        : "border border-white/15 text-neutral-100 hover:border-white/35";
  const cls = `${base} ${look} ${className}`;
  if (isExternal(cta.href)) {
    return (
      <a href={cta.href} className={cls} target="_blank" rel="noopener noreferrer">
        {cta.label}
      </a>
    );
  }
  return (
    <Link href={cta.href} className={cls}>
      {cta.label}
    </Link>
  );
}

export function waCta(label = "Tanya Admin via WhatsApp", message = WA_MESSAGE): AdsCta {
  return { label, href: salesWhatsappLink(message) };
}

/** Bagian halaman dengan judul. */
export function AdsSection({ id, kicker, title, sub, children }: { id?: string; kicker?: string; title: string; sub?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 border-t border-white/5 py-12 sm:py-16">
      <div className="max-w-2xl">
        {kicker && <div className="text-xs font-semibold uppercase tracking-widest text-cyan-400">{kicker}</div>}
        <h2 className="mt-2 text-2xl font-bold leading-tight sm:text-3xl">{title}</h2>
        {sub && <p className="mt-3 text-base leading-relaxed text-neutral-400">{sub}</p>}
      </div>
      <div className="mt-7">{children}</div>
    </section>
  );
}

/** Kartu fitur/poin dalam grid 1 kolom (HP) → 2/3 kolom (layar lebar). */
export function AdsCards({ items, cols = 2 }: { items: { title: string; desc: string; tag?: string }[]; cols?: 2 | 3 }) {
  return (
    <div className={`grid gap-4 ${cols === 3 ? "sm:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-2"}`}>
      {items.map((it) => (
        <div key={it.title} className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          {it.tag && <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-300/90">{it.tag}</div>}
          <div className="mt-1 text-base font-semibold text-white">{it.title}</div>
          <p className="mt-1.5 text-[15px] leading-relaxed text-neutral-400">{it.desc}</p>
        </div>
      ))}
    </div>
  );
}

/** Langkah bernomor. */
export function AdsSteps({ steps }: { steps: { title: string; desc: string; extra?: ReactNode }[] }) {
  return (
    <ol className="space-y-4">
      {steps.map((s, i) => (
        <li key={s.title} className="flex gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <span className="grid h-9 w-9 flex-none place-items-center rounded-full bg-blue-500/15 text-sm font-bold text-blue-300">{i + 1}</span>
          <div className="min-w-0">
            <div className="text-base font-semibold text-white">{s.title}</div>
            <p className="mt-1 text-[15px] leading-relaxed text-neutral-400">{s.desc}</p>
            {s.extra}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Daftar centang. */
export function AdsChecklist({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2.5">
      {items.map((x) => (
        <li key={x} className="flex items-start gap-2.5 text-[15px] leading-relaxed text-neutral-300">
          <span aria-hidden="true" className="mt-0.5 text-cyan-400">✓</span>
          <span>{x}</span>
        </li>
      ))}
    </ul>
  );
}

/** Ajakan penutup sebelum FAQ. */
export function AdsCtaBand({ title, sub, primary, secondary }: { title: string; sub?: string; primary: AdsCta; secondary?: AdsCta }) {
  return (
    <section className="my-12 rounded-3xl border border-blue-400/25 bg-gradient-to-br from-blue-500/15 to-cyan-400/5 p-6 sm:p-10">
      <h2 className="text-2xl font-bold leading-tight sm:text-3xl">{title}</h2>
      {sub && <p className="mt-3 max-w-2xl text-base leading-relaxed text-neutral-300">{sub}</p>}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <CtaLink cta={primary} className="w-full sm:w-auto" />
        {secondary && <CtaLink cta={secondary} variant={secondary.href.includes("wa.me") ? "wa" : "ghost"} className="w-full sm:w-auto" />}
      </div>
    </section>
  );
}

export function AdsLanding(props: AdsLandingProps) {
  const explore = EXPLORE.filter((x) => x.key !== props.current);
  return (
    <div className="min-h-screen bg-[#050810] pb-28 text-[#eef2fb] sm:pb-0">
      {props.faq?.length ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(pillarFaqJsonLd(props.faq)) }} /> : null}
      <PillarNav lang="id" />

      <main className="mx-auto max-w-6xl px-4">
        {/* HERO — teks saja, langsung tampil */}
        <section className="pb-10 pt-6 sm:pb-14 sm:pt-10">
          <Breadcrumb items={[{ label: "Beranda", href: "/" }, ...(props.breadcrumbParent ? [props.breadcrumbParent] : []), { label: props.breadcrumb }]} />
          <div className="mt-5 text-xs font-semibold uppercase tracking-widest text-cyan-400">{props.kicker}</div>
          <h1 className="mt-3 max-w-3xl text-[28px] font-black leading-[1.15] sm:text-4xl md:text-5xl">{props.h1}</h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-neutral-300 sm:text-lg">{props.lede}</p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <CtaLink cta={props.primaryCta} className="w-full sm:w-auto" />
            {props.secondaryCta && <CtaLink cta={props.secondaryCta} variant={props.secondaryCta.href.includes("wa.me") ? "wa" : "ghost"} className="w-full sm:w-auto" />}
          </div>
          {props.trust?.length ? (
            <ul className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-sm text-neutral-400">
              {props.trust.map((x) => (
                <li key={x} className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="text-emerald-400">●</span>
                  {x}
                </li>
              ))}
            </ul>
          ) : null}

          {/* Jelajahi — bisa digeser di HP */}
          <nav aria-label="Jelajahi NEXBILL" className="-mx-4 mt-8 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <ul className="flex w-max gap-2">
              {explore.map((x) => (
                <li key={x.href}>
                  <Link href={x.href} className="inline-flex min-h-10 items-center whitespace-nowrap rounded-full border border-white/10 bg-white/[0.03] px-4 text-sm text-neutral-300 hover:border-cyan-400/40 hover:text-cyan-300">
                    {x.label} →
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </section>

        {props.children}

        {props.faq?.length ? (
          <section id="faq" className="scroll-mt-20 border-t border-white/5 py-12 sm:py-16">
            <h2 className="max-w-2xl text-2xl font-bold sm:text-3xl">{props.faqTitle ?? "Pertanyaan yang sering ditanyakan"}</h2>
            <div className="mt-6 max-w-2xl divide-y divide-white/5">
              {props.faq.map((item) => (
                <details key={item.q} className="group py-1">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-3 text-base font-medium text-white">
                    {item.q}
                    <span aria-hidden="true" className="text-xl text-neutral-500 transition-transform group-open:rotate-45">+</span>
                  </summary>
                  <p className="pb-4 text-[15px] leading-relaxed text-neutral-400">{item.a}</p>
                </details>
              ))}
            </div>
          </section>
        ) : null}
      </main>

      <PillarFooter lang="id" />

      {/* Bar CTA tetap di bawah layar HP */}
      <div
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#050810]/95 px-3 pt-3 backdrop-blur sm:hidden"
        style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
      >
        <div className="flex gap-2">
          <Link href="/daftar" className="inline-flex min-h-12 flex-1 items-center justify-center rounded-full bg-blue-500 text-[15px] font-semibold text-white active:scale-[0.98]">
            Coba Gratis 30 Hari
          </Link>
          <a
            href={salesWhatsappLink(WA_MESSAGE)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Tanya admin NEXBILL lewat WhatsApp"
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-[#25D366] px-5 text-[15px] font-semibold text-[#05210f] active:scale-[0.98]"
          >
            WhatsApp
          </a>
        </div>
      </div>
    </div>
  );
}
