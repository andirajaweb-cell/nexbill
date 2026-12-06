import type { Metadata } from "next";
import { SITE_URL } from "@/lib/site-config";
import { DEMO_PUBLIC_EMAIL, DEMO_PUBLIC_PASSWORD } from "@/lib/demo-public";
import { AdsCards, AdsCtaBand, AdsLanding, AdsSection, AdsSteps, CtaLink, waCta } from "@/components/landing/AdsLanding";

// Halaman tujuan sitelink "Coba Demo" (Google Ads, 2026-12-06). Akun demo publik — sama dengan
// section "Coba Demo" di beranda (lib/demo-public.ts); /login?demo=1 mengisi form otomatis.
const DEMO_HREF = "/login?demo=1&lang=id";

export const metadata: Metadata = {
  title: "Demo Billing Rental PS Tanpa Daftar | NEXBILL",
  description: "Coba langsung dashboard NEXBILL dengan akun demo: billing rental PS, kasir, booking online, laporan, sampai akuntansi. Tanpa daftar, buka dari HP.",
  alternates: { canonical: `${SITE_URL}/demo` },
  openGraph: { title: "Coba demo NEXBILL — tanpa daftar", description: "Jelajahi billing rental PS, kasir, booking & laporan dengan akun demo.", url: `${SITE_URL}/demo` },
};

const FAQ = [
  { q: "Perlu daftar atau isi data untuk demo?", a: "Tidak. Tekan tombol Masuk ke Demo — email dan password demo terisi otomatis." },
  { q: "Boleh dicoba sesuka hati?", a: "Boleh. Akun demo dipakai bersama banyak orang, jadi jangan masukkan data asli. Data demo bisa direset sewaktu-waktu." },
  { q: "Bisa dibuka dari HP?", a: "Bisa. Dashboard NEXBILL dirancang untuk HP maupun komputer — tampilan dan datanya sama." },
  { q: "Setelah demo, bagaimana memakai untuk outlet saya?", a: "Daftar gratis 30 hari untuk outlet Anda sendiri. Data outlet Anda terpisah dari akun demo, dan tim membantu setup lewat remote." },
];

export default function DemoPage() {
  return (
    <AdsLanding
      current="demo"
      breadcrumb="Coba Demo"
      kicker="Coba Demo"
      h1="Coba NEXBILL sekarang, tanpa daftar"
      lede="Masuk dengan akun demo dan rasakan sendiri cara kerja billing rental PS: mulai sesi, kasir, booking, tutup shift, sampai laporan keuangan."
      primaryCta={{ label: "Masuk ke Demo", href: DEMO_HREF }}
      secondaryCta={{ label: "Daftar Gratis untuk Outlet Saya", href: "/daftar" }}
      trust={["Tanpa daftar", "Bisa dari HP", "Gratis"]}
      faqTitle="Pertanyaan soal demo"
      faq={FAQ}
    >
      <AdsSection kicker="Akun demo" title="Data login demo" sub="Terisi otomatis saat Anda menekan Masuk ke Demo.">
        <div className="max-w-md rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <dl className="space-y-3 text-[15px]">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-neutral-400">Email</dt>
              <dd className="select-all font-mono text-white">{DEMO_PUBLIC_EMAIL}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-neutral-400">Password</dt>
              <dd className="select-all font-mono text-white">{DEMO_PUBLIC_PASSWORD}</dd>
            </div>
          </dl>
          <CtaLink cta={{ label: "Masuk ke Demo", href: DEMO_HREF }} className="mt-5 w-full" />
          <p className="mt-3 text-xs leading-relaxed text-neutral-500">Akun demo dipakai bersama — jangan masukkan data asli. Data dapat direset sewaktu-waktu.</p>
        </div>
      </AdsSection>

      <AdsSection kicker="Panduan singkat" title="Coba 5 hal ini di demo" sub="Sekitar 5 menit untuk melihat alur harian outlet.">
        <AdsSteps
          steps={[
            { title: "Mulai sesi di satu unit", desc: "Buka menu Rental, pilih unit, tekan mulai. Timer dan tagihan berjalan otomatis sampai ke detik." },
            { title: "Tambah pesanan makanan/minuman", desc: "Masukkan F&B ke sesi yang sama — sewa dan jajan jadi satu tagihan." },
            { title: "Bayar dan cetak struk", desc: "Akhiri sesi, pilih metode bayar (tunai, QRIS, e-wallet), lalu lihat struknya." },
            { title: "Lihat booking online", desc: "Cek bagaimana pelanggan bisa memesan slot sendiri lewat halaman outlet." },
            { title: "Buka laporan", desc: "Lihat penjualan hari ini, rekap shift, sampai laba rugi dan neraca." },
          ]}
        />
      </AdsSection>

      <AdsSection kicker="Yang bisa dijelajahi" title="Semua modul terbuka di demo">
        <AdsCards
          cols={3}
          items={[
            { title: "Billing & timer", desc: "Tarif per jam, paket hemat, dan harga member dihitung otomatis." },
            { title: "Kasir & POS", desc: "Sewa, F&B, dan aksesoris dalam satu tagihan, multi pembayaran." },
            { title: "Booking 24 jam", desc: "Pelanggan cek slot kosong dan booking sendiri dengan kode booking." },
            { title: "Shift & kas", desc: "Tutup shift dengan hitung uang per pecahan yang dicocokkan sistem." },
            { title: "Member & CRM", desc: "Saldo/poin, riwayat kunjungan, dan skor kepercayaan pelanggan." },
            { title: "Pembukuan", desc: "Jurnal, neraca, arus kas, dan laporan format SAK EMKM." },
          ]}
        />
      </AdsSection>

      <AdsCtaBand
        title="Cocok? Pakai untuk outlet Anda sendiri"
        sub="Gratis 30 hari dengan semua fitur Pro. Data outlet Anda terpisah dari demo."
        primary={{ label: "Coba Gratis 30 Hari", href: "/daftar" }}
        secondary={waCta()}
      />
    </AdsLanding>
  );
}
