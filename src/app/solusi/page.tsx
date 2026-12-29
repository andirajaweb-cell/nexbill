import type { Metadata } from "next";
import Link from "next/link";
import { AdsCtaBand, AdsLanding, AdsSection, waCta } from "@/components/landing/AdsLanding";
import { SITE_URL } from "@/lib/site-config";
import { solutionPath, SOLUTIONS } from "@/lib/solutions/data";

export const metadata: Metadata = {
  title: "Solusi Rental PS Sesuai Kebutuhan",
  description: "Rental rumahan, banyak unit, konsol campuran PS3–PS5, sewa bawa pulang, atau banyak cabang: lihat cara NEXBILL bekerja untuk situasi Anda.",
  alternates: { canonical: `${SITE_URL}/solusi` },
  openGraph: { title: "Solusi rental PS sesuai kebutuhan — NEXBILL", description: "Pilih situasi yang paling mirip dengan outlet Anda.", url: `${SITE_URL}/solusi` },
};

const CARDS = [
  ...SOLUTIONS.map((s) => ({ name: s.name, card: s.card, href: solutionPath(s.slug) })),
  { name: "Rental PS multi-cabang", card: "Lebih dari satu lokasi, dipantau dari satu akun.", href: "/sistem-rental-ps" },
];

export default function SolusiPage() {
  return (
    <AdsLanding
      current="solusi"
      breadcrumb="Solusi"
      kicker="Solusi per kebutuhan"
      h1="Rental PS Anda yang seperti apa?"
      lede="Kebutuhan rental tiga unit di rumah berbeda dengan outlet dua puluh unit yang punya tiga kasir. Pilih yang paling mirip dengan usaha Anda."
      primaryCta={{ label: "Coba Gratis 30 Hari", href: "/daftar" }}
      secondaryCta={waCta()}
    >
      <AdsSection title="Pilih situasi Anda">
        <div className="grid gap-4 sm:grid-cols-2">
          {CARDS.map((c) => (
            <Link key={c.href} href={c.href} className="group rounded-2xl border border-white/10 bg-white/[0.03] p-5 transition-colors hover:border-cyan-400/40">
              <h3 className="text-lg font-semibold text-white group-hover:text-cyan-300">{c.name}</h3>
              <p className="mt-1.5 text-[15px] leading-relaxed text-neutral-400">{c.card}</p>
            </Link>
          ))}
        </div>
      </AdsSection>
      <AdsCtaBand title="Belum yakin yang mana?" sub="Ceritakan jumlah unit, jenis TV, dan siapa yang menjaga. Kami bantu pilihkan, termasuk bila paket paling murah sudah cukup." primary={waCta("Tanya via WhatsApp")} secondary={{ label: "Lihat harga", href: "/harga" }} />
    </AdsLanding>
  );
}
