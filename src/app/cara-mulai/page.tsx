import type { Metadata } from "next";
import { SITE_URL } from "@/lib/site-config";
import { AdsCards, AdsChecklist, AdsCtaBand, AdsLanding, AdsSection, AdsSteps, waCta } from "@/components/landing/AdsLanding";

// Halaman tujuan sitelink "Cara Mulai" (Google Ads, 2026-12-06). Langkah mengikuti wizard /daftar
// (data outlet, unit & jenis TV, shift, staf, akun owner) dan FAQ beranda (setup remote 30–60 menit).

export const metadata: Metadata = {
  title: "Cara Mulai Pakai Billing Rental PS NEXBILL",
  description: "Daftar gratis, atur unit dan tarif, hubungkan TV (opsional), lalu jalankan sesi pertama hari itu juga. Setup dibantu tim lewat remote, cukup HP Android atau komputer.",
  alternates: { canonical: `${SITE_URL}/cara-mulai` },
  openGraph: { title: "Cara mulai pakai NEXBILL", description: "Dari daftar sampai sesi pertama, hari itu juga.", url: `${SITE_URL}/cara-mulai` },
};

const FAQ = [
  { q: "Berapa lama sampai bisa dipakai?", a: "Pendaftaran beberapa menit. Setup awal bersama tim biasanya 30–60 menit lewat remote (TeamViewer/AnyDesk/WhatsApp), termasuk input unit dan tarif. Sistem bisa dipakai hari itu juga." },
  { q: "Harus beli komputer atau alat baru?", a: "Tidak. Cukup HP Android atau komputer dengan browser dan internet. Printer thermal Bluetooth dan smart plug bersifat opsional." },
  { q: "Bisa pindah dari catatan manual atau aplikasi lain?", a: "Bisa. Mulai dengan memasukkan unit, tarif, dan produk F&B; tim membantu saat setup. Data lama tidak menghalangi Anda mulai mencatat dengan NEXBILL hari ini." },
  { q: "Kalau ada kendala setelah mulai?", a: "Chat support 24 jam lewat WhatsApp, Telegram, atau Customer Service di dashboard. Pertanyaan umum dijawab langsung dari panduan; yang perlu dicek tim jadi tiket dan dibalas di chat yang sama." },
];

export default function CaraMulaiPage() {
  return (
    <AdsLanding
      current="cara-mulai"
      breadcrumb="Cara Mulai"
      kicker="Cara Mulai"
      h1="Dari daftar sampai sesi pertama, hari itu juga"
      lede="Tidak perlu pelatihan berhari-hari. Daftar, atur unit dan tarif, lalu kasir langsung bisa tekan mulai — tim NEXBILL membantu setup lewat remote."
      primaryCta={{ label: "Daftar Gratis Sekarang", href: "/daftar" }}
      secondaryCta={waCta("Minta Dibantu Setup")}
      trust={["Gratis 30 hari", "Setup dibantu", "Cukup HP Android"]}
      faqTitle="Pertanyaan soal memulai"
      faq={FAQ}
    >
      <AdsSection kicker="5 langkah" title="Langkah memulai NEXBILL">
        <AdsSteps
          steps={[
            { title: "Daftar gratis", desc: "Isi nama outlet, jumlah unit dan jenis TV, jumlah shift dan staf, lalu buat akun owner (bisa dengan Google). Langsung dapat rekomendasi paket." },
            { title: "Atur unit & tarif", desc: "Masukkan unit PS4/PS5, tarif per jam, paket hemat, dan harga member. Tambahkan produk F&B bila ada." },
            { title: "Buat akun staf", desc: "Setiap kasir login dengan akunnya sendiri sehingga transaksi tercatat per orang." },
            { title: "Hubungkan TV (opsional)", desc: "Android TV pakai aplikasi NEXBILL TV, Samsung/LG lewat NexbillAgent, TV lain lewat smart plug. Bisa menyusul kapan saja." },
            { title: "Jalankan sesi pertama", desc: "Tekan mulai di satu unit, terima pembayaran, dan lihat laporan shift terisi otomatis." },
          ]}
        />
      </AdsSection>

      <AdsSection kicker="Yang perlu disiapkan" title="Cukup ini untuk mulai">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <div className="mb-3 text-base font-semibold text-white">Wajib</div>
            <AdsChecklist items={["HP Android atau komputer dengan browser", "Koneksi internet di outlet", "Daftar unit, tarif, dan produk F&B"]} />
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <div className="mb-3 text-base font-semibold text-white">Opsional</div>
            <AdsChecklist items={["Printer thermal Bluetooth 58/80mm", "Smart plug untuk TV non-Android", "Android TV untuk aplikasi NEXBILL TV"]} />
          </div>
        </div>
      </AdsSection>

      <AdsSection kicker="Didampingi" title="Anda tidak sendirian saat mulai">
        <AdsCards
          cols={3}
          items={[
            { title: "Setup lewat remote", desc: "Tim membantu input data awal, biasanya 30–60 menit." },
            { title: "Panduan di dashboard", desc: "Panduan instalasi langkah demi langkah untuk TV, agent, dan smart plug." },
            { title: "Chat 24 jam", desc: "WhatsApp, Telegram, dan Customer Service di dashboard." },
          ]}
        />
      </AdsSection>

      <AdsCtaBand
        title="Mulai hari ini, gratis 30 hari"
        sub="Tanpa kartu kredit. Kalau tidak cocok, berhenti kapan saja."
        primary={{ label: "Daftar Gratis Sekarang", href: "/daftar" }}
        secondary={{ label: "Coba Demo Dulu", href: "/demo" }}
      />
    </AdsLanding>
  );
}
