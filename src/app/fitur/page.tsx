import type { Metadata } from "next";
import { SITE_URL } from "@/lib/site-config";
import { AdsCards, AdsCtaBand, AdsLanding, AdsSection, CtaLink, waCta } from "@/components/landing/AdsLanding";

// Halaman tujuan sitelink "Fitur Lengkap" (Google Ads, 2026-12-06). Isi mengikuti fitur yang
// sudah ada di beranda (landing-i18n.tsx: fitur, gap, mobile) dan katalog fitur — tanpa klaim baru.

export const metadata: Metadata = {
  title: "Fitur Aplikasi Billing Rental PS Lengkap | NEXBILL",
  description: "Timer sewa presisi detik, kasir multi pembayaran, kontrol TV otomatis, booking online 24 jam, member, shift, pembukuan SAK EMKM, multi-cabang, dan mode offline — dalam satu aplikasi.",
  alternates: { canonical: `${SITE_URL}/fitur` },
  openGraph: { title: "Fitur lengkap NEXBILL untuk rental PS", description: "Billing, kasir, kontrol TV, booking, laporan — satu sistem.", url: `${SITE_URL}/fitur` },
};

const FAQ = [
  { q: "Apakah butuh komputer kasir?", a: "Tidak harus. NEXBILL bisa dipakai penuh dari HP Android — termasuk struk Bluetooth dan scan barcode. Komputer tetap bisa dipakai dengan data yang sama." },
  { q: "Bagaimana kalau internet putus?", a: "Mode Offline membuat kasir tetap bisa memulai, menjeda, menambah waktu, dan mengakhiri sesi. Semua tersinkron otomatis saat internet kembali. Laporan, booking online, dan sinkron antar-perangkat tetap butuh internet." },
  { q: "Fitur mana yang hanya ada di Pro?", a: "Pro menambahkan unit tak terbatas, pembukuan lengkap SAK EMKM, aset & penyusutan, PPOB, anti-fraud shift, AI Business Assistant, Kalender Bisnis, dan multi-cabang. Billing, kasir, booking, member, dan kontrol TV ada di semua paket." },
  { q: "Bahasa apa saja yang didukung?", a: "Indonesia, Inggris, Melayu, Thai, Filipino, dan Vietnam." },
];

export default function FiturPage() {
  return (
    <AdsLanding
      current="fitur"
      breadcrumb="Fitur"
      kicker="Fitur Lengkap"
      h1="Semua yang dibutuhkan rental PS, dalam satu aplikasi"
      lede="Bukan cuma kasir. Dari pelanggan duduk, TV menyala otomatis, sampai laporan laba rugi akhir bulan — semuanya tercatat rapi dan bisa dipantau dari HP."
      primaryCta={{ label: "Coba Gratis 30 Hari", href: "/daftar" }}
      secondaryCta={{ label: "Coba Demo Tanpa Daftar", href: "/demo" }}
      trust={["Bisa dari HP Android", "Tetap jalan saat internet putus", "6 bahasa"]}
      faqTitle="Pertanyaan soal fitur"
      faq={FAQ}
    >
      <AdsSection kicker="Operasional harian" title="Kasir dan sesi rental">
        <AdsCards
          cols={3}
          items={[
            { title: "Timer sewa presisi detik", desc: "Tap mulai, durasi dan tagihan dihitung otomatis — tarif per jam, paket hemat, dan harga member." },
            { title: "Kasir & POS multi pembayaran", desc: "Sewa, makanan/minuman, dan aksesoris jadi satu tagihan. Tunai, QRIS, e-wallet, sampai kartu." },
            { title: "Manajemen unit PS4, PS5 & PS6", desc: "Setiap unit tercatat terpisah dengan kondisi, tipe TV, dan riwayat pemakaian." },
            { title: "Booking online 24 jam", desc: "Pelanggan cek slot kosong dan booking sendiri lewat halaman outlet, lengkap dengan kode booking." },
            { title: "Member & CRM", desc: "Saldo/poin, riwayat kunjungan, dan skor kepercayaan pelanggan untuk mengenali pelanggan bermasalah." },
            { title: "QR pelanggan per bilik", desc: "Pelanggan pesan makanan atau tambah waktu dari QR di bilik, dan peringatan waktu muncul di TV." },
          ]}
        />
      </AdsSection>

      <AdsSection kicker="Kontrol perangkat" title="TV dan konsol menyala & mati sendiri" sub="Lewat aplikasi NEXBILL TV, NexbillAgent, WiFi TV Samsung/LG, atau smart plug — dengan jalur cadangan otomatis.">
        <AdsCards
          items={[
            { title: "Aplikasi NEXBILL TV", desc: "Pasang di Android TV, hubungkan dengan kode 6 digit — tanpa PC. Mulai, tambah waktu, dan akhiri sesi dari remote TV dengan PIN staf." },
            { title: "Semua jenis TV", desc: "Android TV, TV Samsung & LG (standby lewat WiFi), sampai TV analog lewat smart plug." },
          ]}
        />
        <CtaLink cta={{ label: "Lihat cara kerja TV otomatis →", href: "/kontrol-tv-otomatis" }} variant="ghost" className="mt-5 w-full sm:w-auto" />
      </AdsSection>

      <AdsSection kicker="Uang & laporan" title="Kas tidak bocor, laporan tersusun sendiri">
        <AdsCards
          cols={3}
          items={[
            { title: "Shift & tutup kas", desc: "Hitung uang per pecahan, sistem mencocokkan otomatis. Selisih dipecah per sumber: tunai, QRIS, PPOB, setoran." },
            { title: "Hak akses & jejak audit", desc: "Setiap staf login sendiri, setiap transaksi tercatat per user — jelas siapa yang bertanggung jawab." },
            { title: "Pembukuan SAK EMKM (Pro)", desc: "Jurnal, neraca, arus kas, piutang/hutang, dan tutup buku dari transaksi kasir. Ekspor PDF/Excel." },
            { title: "Aset & penyusutan (Pro)", desc: "Konsol, TV, dan peralatan tercatat sebagai aset; penyusutan dibukukan tiap bulan." },
            { title: "PPOB (Pro)", desc: "Pulsa, token listrik, dan tarik tunai masuk ke kas shift dan laporan yang sama." },
            { title: "Multi-cabang (Pro)", desc: "Pantau omzet, staf, dan performa tiap outlet terpisah maupun gabungan dari satu akun owner." },
          ]}
        />
      </AdsSection>

      <AdsSection kicker="Lebih dari kasir" title="Bantu ambil keputusan">
        <AdsCards
          items={[
            { title: "AI yang paham seluruh outlet", desc: "Tanya dengan bahasa sehari-hari; AI membaca rental, shift, stok, dan keuangan lalu menyarankan promo dan stok 7 hari ke depan. Termasuk Pro; Starter lewat Add-on." },
            { title: "Kalender Bisnis (Pro)", desc: "Cuaca BMKG per desa outlet, libur nasional & sekolah, dan jadwal sepak bola dibandingkan dengan transaksi outlet." },
            { title: "Kasir tanpa PC", desc: "HP Android jadi mesin kasir: struk Bluetooth sekali ketuk, scan barcode dengan kamera, notifikasi walau aplikasi ditutup." },
            { title: "Mode Offline", desc: "Sesi tetap bisa dimulai dan diakhiri saat internet putus, lalu tersinkron otomatis." },
          ]}
        />
        <a
          href="/downloads/katalog-fitur-nexbill.html?lang=id"
          className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-full border border-white/15 px-6 text-[15px] font-semibold text-neutral-100 hover:border-white/35 sm:w-auto"
        >
          Lihat katalog 100+ fitur
        </a>
      </AdsSection>

      <AdsCtaBand
        title="Lihat sendiri di outlet Anda"
        sub="Gratis 30 hari dengan semua fitur Pro terbuka, tanpa kartu kredit."
        primary={{ label: "Coba Gratis 30 Hari", href: "/daftar" }}
        secondary={waCta()}
      />
    </AdsLanding>
  );
}
