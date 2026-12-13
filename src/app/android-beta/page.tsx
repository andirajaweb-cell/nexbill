import type { Metadata } from "next";
import Link from "next/link";
import { NexbillLogo } from "@/components/brand/NexbillLogo";
import { PLAY_LISTING_URL, PLAY_OPT_IN_URL, playTesterGroupUrl } from "@/lib/android-beta";
import { salesWhatsappLink } from "@/lib/site-config";
import { BETA_COPY, BETA_LANGS, type BetaLang } from "./copy";

/**
 * Panduan uji tertutup aplikasi Android (lib/android-beta.ts). Dikirim ke pendaftar trial lewat
 * layar sukses /daftar dan email verifikasi. Email TIDAK dikirim lewat URL (privasi); layar sukses
 * /daftar yang menampilkan email pendaftar. Utilitas, bukan halaman pemasaran → noindex.
 */
export const metadata: Metadata = {
  title: "Pasang Aplikasi Android NEXBILL (Uji Tertutup)",
  robots: { index: false, follow: true },
};

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-cyan-500/15 text-sm font-bold text-cyan-300">{n}</span>
        <div className="space-y-3">
          <h2 className="text-base font-semibold text-white">{title}</h2>
          <div className="space-y-3 text-sm leading-relaxed text-neutral-300">{children}</div>
        </div>
      </div>
    </li>
  );
}

function ActionLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center rounded-full bg-blue-500 px-5 text-sm font-semibold text-white hover:bg-blue-400">
      {children}
    </a>
  );
}

export default async function AndroidBetaPage({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const sp = await searchParams;
  const lang: BetaLang = BETA_LANGS.includes(sp.lang as BetaLang) ? (sp.lang as BetaLang) : "id";
  const t = BETA_COPY[lang];
  const group = playTesterGroupUrl();

  return (
    <div className="min-h-screen bg-[#05070f] px-4 py-10 text-[#eef2fb]">
      <main className="mx-auto max-w-2xl space-y-6">
        <Link href="/" aria-label="NEXBILL" className="inline-block"><NexbillLogo height={22} /></Link>
        <div>
          <h1 className="text-2xl font-black leading-tight sm:text-3xl">{t.title}</h1>
          <p className="mt-3 leading-relaxed text-neutral-400">{t.intro}</p>
        </div>

        <ol className="space-y-4">
          <Step n={1} title={t.step1Title}>
            {group ? (
              <>
                <p>{t.step1Group}</p>
                <ActionLink href={group}>{t.step1GroupButton}</ActionLink>
              </>
            ) : (
              <>
                <p>{t.step1Admin}</p>
                <ActionLink href={salesWhatsappLink(t.step1AdminMessage.replace("{email}", "…"))}>{t.step1AdminButton}</ActionLink>
              </>
            )}
          </Step>
          <Step n={2} title={t.step2Title}>
            <p>{t.step2Body}</p>
            <ActionLink href={PLAY_OPT_IN_URL}>{t.step2Button}</ActionLink>
          </Step>
          <Step n={3} title={t.step3Title}>
            <p>{t.step3Body}</p>
            <ActionLink href={PLAY_LISTING_URL}>{t.step3Button}</ActionLink>
          </Step>
          <Step n={4} title={t.step4Title}>
            <p>{t.step4Body}</p>
          </Step>
        </ol>

        <section className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-5 text-sm">
          <h2 className="font-semibold text-amber-200">{t.troubleTitle}</h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-neutral-300">
            {t.trouble.map((x) => <li key={x}>{x}</li>)}
          </ul>
          <a href={salesWhatsappLink(t.step1AdminMessage.replace("{email}", "…"))} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-cyan-300 hover:underline">WhatsApp Admin →</a>
        </section>

        <p className="text-sm text-neutral-500">{t.browserNote}</p>
        <nav className="flex flex-wrap gap-3 text-xs text-neutral-500" aria-label="Language">
          {BETA_LANGS.map((l) => (
            <Link key={l} href={`/android-beta?lang=${l}`} className={l === lang ? "text-cyan-300" : "hover:text-white"}>{l.toUpperCase()}</Link>
          ))}
        </nav>
      </main>
    </div>
  );
}
