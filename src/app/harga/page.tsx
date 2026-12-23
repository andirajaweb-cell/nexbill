import type { Metadata } from "next";
import { SITE_URL } from "@/lib/site-config";
import { Fragment } from "react";
import { DEFAULT_PRICING } from "@/lib/subscription/pricing";
import { PLAN_MATRIX_UI, resolvePlanMatrix, type MatrixCell } from "@/lib/subscription/plan-matrix";
import { AdsCards, AdsChecklist, AdsCtaBand, AdsLanding, AdsSection, CtaLink, waCta } from "@/components/landing/AdsLanding";

// Halaman tujuan sitelink "Harga" (Google Ads, 2026-12-06). Angka dari DEFAULT_PRICING — sama
// dengan kartu harga di beranda & halaman pilar; jangan tulis angka manual di sini.
const P = DEFAULT_PRICING;
const rp = (n: number) => `Rp${Math.round(n).toLocaleString("id-ID")}`;
const breakEvenUnits = Math.ceil(P.proFlat / P.starterPerUnit);

export const metadata: Metadata = {
  title: `Harga Billing Rental PS — Mulai ${rp(P.starterPerUnit)}/unit | NEXBILL`,
  description: `Paket Starter ${rp(P.starterPerUnit)}/unit/bulan (minimal ${P.starterMinUnits} unit) atau Pro ${rp(P.proFlat)}/outlet/bulan dengan unit tak terbatas. Coba gratis 30 hari, tanpa kartu kredit.`,
  alternates: { canonical: `${SITE_URL}/harga` },
  openGraph: { title: "Harga NEXBILL — billing rental PS", description: `Mulai ${rp(P.starterPerUnit)}/unit/bulan. Coba gratis 30 hari.`, url: `${SITE_URL}/harga` },
};

// "Bandingkan paket" lengkap — sumber yang sama dengan tabel di beranda (lib/subscription/plan-matrix.ts),
// selalu tampil supaya calon merchant tidak melewatkan fitur apa pun.
const MATRIX = resolvePlanMatrix("id", { minUnits: P.starterMinUnits, multiDiscountPct: P.multiOutletDiscountPct });
const MUI = PLAN_MATRIX_UI.id;

function MatrixMark({ c }: { c: MatrixCell }) {
  if (c.kind === "yes") return <span className="font-bold text-emerald-400" aria-label={MUI.yes} title={MUI.yes}>✓</span>;
  if (c.kind === "no") return <span className="text-neutral-600" aria-label={MUI.no} title={MUI.no}>—</span>;
  return <span className="text-xs leading-snug text-neutral-300">{c.text}</span>;
}

const EXAMPLES = [5, 10, 20, 40].map((units) => {
  const starter = P.starterPerUnit * Math.max(units, P.starterMinUnits);
  const cheaper = starter <= P.proFlat ? "Starter" : "Pro";
  return { units, starter, pro: P.proFlat, cheaper };
});

const FAQ = [
  { q: "Apakah benar gratis 30 hari?", a: "Ya. Selama 30 hari semua fitur Pro terbuka tanpa kartu kredit. Setelah itu Anda pilih Starter atau Pro; kalau tidak lanjut, data tetap aman dan akses terkunci sampai Anda berlangganan." },
  { q: "Lebih hemat Starter atau Pro?", a: `Starter dihitung per unit PS (${rp(P.starterPerUnit)}/unit/bulan, minimal ${P.starterMinUnits} unit). Pro flat ${rp(P.proFlat)}/outlet/bulan dengan unit tak terbatas. Mulai sekitar ${breakEvenUnits} unit, Pro jadi lebih murah — dan Pro juga membuka pembukuan lengkap, aset, PPOB, anti-fraud shift, AI, dan multi-cabang.` },
  { q: "Ada diskon bayar tahunan?", a: `Ada. Bayar tahunan cukup bayar ${P.annualMonthsCharged} bulan, aktif 12 bulan.` },
  { q: "Punya beberapa cabang, bagaimana hitungannya?", a: `Setiap outlet Pro ke-2 dan seterusnya hemat ${P.multiOutletDiscountPct}%, dan semua cabang ditagih dalam satu invoice.` },
  { q: "Ada biaya lain di luar langganan?", a: "Satu-satunya biaya di luar langganan adalah smart plug (opsional, sekali beli) untuk menyalakan/mematikan TV non-Android otomatis. Android TV dan TV Samsung/LG tidak perlu smart plug. Tidak ada biaya setup dan tidak ada kontrak jangka panjang." },
  { q: "Bayarnya pakai apa?", a: "Lewat iPaymu: QRIS, transfer bank / virtual account, e-wallet, kartu kredit & debit, atau gerai retail." },
];

export default function HargaPage() {
  return (
    <AdsLanding
      current="harga"
      breadcrumb="Harga"
      kicker="Harga NEXBILL"
      h1={`Mulai ${rp(P.starterPerUnit)} per unit PS per bulan`}
      lede={`Pilih Starter yang dihitung per unit, atau Pro ${rp(P.proFlat)} per outlet dengan unit tak terbatas. Coba dulu 30 hari dengan semua fitur Pro — tanpa kartu kredit, bisa berhenti kapan saja.`}
      primaryCta={{ label: "Coba Gratis 30 Hari", href: "/daftar" }}
      secondaryCta={waCta("Tanya Paket via WhatsApp")}
      trust={["Tanpa kartu kredit", "Tanpa kontrak", `Tahunan bayar ${P.annualMonthsCharged} bulan`]}
      faqTitle="Pertanyaan soal harga"
      faq={FAQ}
    >
      <AdsSection kicker="Paket" title="Dua paket, harga jelas" sub="Semua harga per bulan. Tahunan: bayar 10 bulan, aktif 12 bulan.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div id="starter" className="scroll-mt-24 rounded-3xl border border-white/10 bg-white/[0.03] p-6">
            <div className="text-sm font-semibold uppercase tracking-wider text-neutral-400">Starter</div>
            <div className="mt-2 flex flex-wrap items-baseline gap-1">
              <span className="text-4xl font-black text-white">{rp(P.starterPerUnit)}</span>
              <span className="text-neutral-400">/unit/bulan</span>
            </div>
            <p className="mt-1 text-sm text-emerald-300/90">
              Minimal {P.starterMinUnits} unit · mulai {rp(P.starterPerUnit * P.starterMinUnits)}/bulan
            </p>
            <div className="mt-5">
              <AdsChecklist
                items={[
                  "Billing & timer sewa presisi detik",
                  "Kasir F&B, booking online & membership",
                  "Kontrol TV otomatis (Android TV, Samsung/LG & smart plug)",
                  "QR pelanggan per bilik & peringatan waktu di TV",
                  "Laporan penjualan, shift & laba rugi ringkas",
                  "AI tersedia sebagai Add-on",
                ]}
              />
            </div>
            <CtaLink cta={{ label: "Mulai dengan Starter", href: "/daftar" }} variant="ghost" className="mt-6 w-full" />
          </div>
          <div id="pro" className="scroll-mt-24 rounded-3xl border border-cyan-400/40 bg-gradient-to-b from-blue-500/10 to-transparent p-6">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold uppercase tracking-wider text-neutral-300">Pro</div>
              <span className="rounded-full bg-cyan-400/15 px-3 py-1 text-xs font-semibold text-cyan-300">Paling lengkap</span>
            </div>
            <div className="mt-2 flex flex-wrap items-baseline gap-1">
              <span className="text-4xl font-black text-white">{rp(P.proFlat)}</span>
              <span className="text-neutral-400">/outlet/bulan</span>
            </div>
            <p className="mt-1 text-sm text-emerald-300/90">Unit tak terbatas · cabang ke-2 dst hemat {P.multiOutletDiscountPct}%</p>
            <div className="mt-5">
              <AdsChecklist
                items={[
                  "Semua fitur Starter + unit PS tak terbatas",
                  "Pembukuan lengkap SAK EMKM: neraca, arus kas, tutup buku",
                  "Manajemen aset & penyusutan, PPOB",
                  "Kontrol anti-fraud shift otomatis",
                  "AI Business Assistant & Kalender Bisnis",
                  "Multi-cabang dalam satu akun owner",
                  "Setup awal via remote gratis & support prioritas WhatsApp",
                ]}
              />
            </div>
            <CtaLink cta={{ label: "Mulai dengan Pro", href: "/daftar" }} className="mt-6 w-full" />
          </div>
        </div>
      </AdsSection>

      <AdsSection id="bandingkan-paket" kicker="Bandingkan paket" title="Semua fitur, per paket" sub={MUI.sub}>
        <div className="overflow-hidden rounded-2xl border border-white/10">
          <table className="w-full table-fixed text-left text-sm sm:text-[15px]">
            <thead className="bg-white/[0.04]">
              <tr>
                <th scope="col" className="w-[58%] px-3 py-3 text-xs font-semibold uppercase tracking-wider text-neutral-400 sm:w-auto sm:px-4">{MUI.feature}</th>
                <th scope="col" className="px-2 py-3 text-center font-bold text-white">
                  Starter
                  <span className="block text-[11px] font-normal text-neutral-400">{rp(P.starterPerUnit)}/unit</span>
                </th>
                <th scope="col" className="bg-cyan-400/[0.05] px-2 py-3 text-center font-bold text-white">
                  Pro
                  <span className="block text-[11px] font-normal text-neutral-400">{rp(P.proFlat)}/outlet</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {MATRIX.map((g) => (
                <Fragment key={g.key}>
                  <tr>
                    <th scope="colgroup" colSpan={3} className="bg-violet-500/10 px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-cyan-300 sm:px-4">{g.label}</th>
                  </tr>
                  {g.rows.map((r) => (
                    <tr key={r.key} className="border-t border-white/5">
                      <th scope="row" className="px-3 py-2.5 font-normal leading-snug text-neutral-300 [overflow-wrap:anywhere] sm:px-4">{r.label}</th>
                      <td className="px-2 py-2.5 text-center"><MatrixMark c={r.starter} /></td>
                      <td className="bg-cyan-400/[0.05] px-2 py-2.5 text-center"><MatrixMark c={r.pro} /></td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-neutral-500">{MUI.trial}</p>
      </AdsSection>

      <AdsSection kicker="Contoh hitungan" title="Berapa biaya untuk outlet Anda?" sub={`Starter dihitung per unit; Pro flat. Mulai sekitar ${breakEvenUnits} unit, Pro lebih hemat.`}>
        <div className="overflow-hidden rounded-2xl border border-white/10">
          <table className="w-full text-left text-[15px]">
            <thead className="bg-white/[0.04] text-xs uppercase tracking-wider text-neutral-400">
              <tr>
                <th className="px-4 py-3 font-semibold">Unit PS</th>
                <th className="px-4 py-3 font-semibold">Starter</th>
                <th className="px-4 py-3 font-semibold">Pro</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {EXAMPLES.map((e) => (
                <tr key={e.units}>
                  <td className="px-4 py-3 font-semibold text-white">{e.units} unit</td>
                  <td className={`px-4 py-3 ${e.cheaper === "Starter" ? "font-semibold text-emerald-300" : "text-neutral-400"}`}>{rp(e.starter)}</td>
                  <td className={`px-4 py-3 ${e.cheaper === "Pro" ? "font-semibold text-emerald-300" : "text-neutral-400"}`}>{rp(e.pro)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-neutral-500">Per bulan, bayar bulanan. Hijau = lebih hemat untuk jumlah unit itu.</p>
      </AdsSection>

      <AdsSection kicker="Termasuk" title="Yang Anda dapat sejak hari pertama">
        <AdsCards
          cols={3}
          items={[
            { title: "Gratis 30 hari", desc: "Semua fitur Pro terbuka, tanpa kartu kredit." },
            { title: "Setup dibantu", desc: "Tim membantu input unit dan tarif lewat remote, biasanya 30–60 menit." },
            { title: "Support 24 jam", desc: "Chat lewat WhatsApp, Telegram, atau Customer Service di dashboard. Balasan manusia di jam kerja." },
            { title: "Data aman", desc: "Kalau berhenti berlangganan, data tidak hilang — akses dibuka lagi saat lanjut." },
            { title: "Pembayaran lengkap", desc: "QRIS, virtual account, e-wallet, kartu, dan gerai retail lewat iPaymu." },
            { title: "Bisa ganti paket", desc: "Naik atau turun paket kapan saja, tanpa kontrak jangka panjang." },
          ]}
        />
      </AdsSection>

      <AdsCtaBand
        title="Coba dulu, putuskan setelah lihat hasilnya"
        sub="Daftar beberapa menit, jalankan sesi rental pertama hari ini juga. Ragu pilih paket? Admin bantu hitungkan lewat WhatsApp."
        primary={{ label: "Coba Gratis 30 Hari", href: "/daftar" }}
        secondary={waCta("Hitungkan Paket Saya")}
      />
    </AdsLanding>
  );
}
