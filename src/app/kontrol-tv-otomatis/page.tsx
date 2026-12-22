import type { Metadata } from "next";
import { SITE_URL } from "@/lib/site-config";
import { AdsCards, AdsCtaBand, AdsLanding, AdsSection, AdsSteps, waCta } from "@/components/landing/AdsLanding";

// Halaman tujuan sitelink "TV Mati-Nyala Otomatis" (Google Ads, 2026-12-06). Fakta mengikuti
// fitur yang ada: aplikasi NEXBILL TV, NexbillAgent (ADB), TV Samsung/LG via LAN (standby),
// smart plug (Tuya/NEXBILL/Tasmota), failover bertingkat, dan aturan masa coba
// (lib/subscription/config.ts: smart plug terkunci saat trial, TV tanpa batas jumlah).

export const metadata: Metadata = {
  title: "TV Rental PS Mati & Nyala Otomatis | NEXBILL",
  description: "TV menyala saat sesi mulai, mati saat waktu habis: Android TV, Samsung, LG, VIDAA & Coocaa lewat WiFi, TV analog lewat smart plug, plus jalur cadangan.",
  alternates: { canonical: `${SITE_URL}/kontrol-tv-otomatis` },
  openGraph: { title: "TV rental PS mati-nyala otomatis — NEXBILL", description: "Android TV, Samsung, LG, VIDAA, Coocaa, sampai TV analog. Tidak perlu jalan ke tiap unit.", url: `${SITE_URL}/kontrol-tv-otomatis` },
};

const TV_ROWS: { tv: string; how: string; extra: string }[] = [
  { tv: "Android TV / Google TV", how: "Aplikasi NEXBILL TV (kode 6 digit) atau NexbillAgent", extra: "Tidak perlu alat tambahan" },
  { tv: "TV Samsung (Tizen) & LG (webOS)", how: "Kontrol lewat WiFi dari NexbillAgent — TV menyala & masuk standby (Samsung Tizen sudah teruji di outlet)", extra: "Tanpa smart plug (smart plug tetap bisa jadi alternatif/cadangan) · aplikasi NEXBILL TV untuk Tizen segera hadir" },
  { tv: "TV VIDAA (Hisense/Toshiba) & Coocaa (Coolita OS)", how: "Kontrol lewat WiFi dari NexbillAgent 1.8 — pindah ke HDMI konsol saat sesi mulai & standby saat selesai", extra: "Tanpa smart plug (smart plug tetap bisa jadi alternatif/cadangan) · VIDAA dipasangkan sekali dengan PIN di TV" },
  { tv: "TV analog / tabung / TV digital biasa", how: "Smart plug WiFi memutus & menyambung listrik", extra: "Smart plug (opsional, sekali beli)" },
  { tv: "Smart TV OS lain (mis. Viva)", how: "Smart plug WiFi", extra: "Smart plug (opsional, sekali beli)" },
];

const FAQ = [
  { q: "Apakah TV Samsung atau LG perlu smart plug?", a: "Tidak. NexbillAgent di jaringan outlet mengirim perintah lewat WiFi sehingga TV masuk standby — bukan diputus listriknya. Pasangkan TV sekali di layar Hubungkan TV pada agent." },
  { q: "Bagaimana kalau satu cara kontrol gagal?", a: "Atur jalur cadangan di perangkat unit. Urutannya: aplikasi TV → ADB → kontrol LAN → smart plug. Kalau satu jalur tidak merespons, NEXBILL otomatis mencoba jalur berikutnya." },
  { q: "Bisa dicoba di masa gratis 30 hari?", a: "Bisa. Selama masa coba, kontrol TV bisa dicoba di semua TV outlet (Android/Google TV, Samsung, LG). Kontrol smart plug aktif setelah berlangganan." },
  { q: "Kalau internet outlet putus?", a: "Aplikasi NEXBILL TV tetap menjalankan timer dan sesi bisa dikelola dari remote TV dengan PIN staf. Semua tersinkron saat internet kembali. Smart plug berbasis cloud membutuhkan internet." },
  { q: "Smart plug apa yang bisa dipakai?", a: "Smart plug NEXBILL, smart plug Tuya / Smart Life, dan perangkat Tasmota/Sonoff (MQTT). Panduan setup lengkap tersedia di dashboard dan lewat chat support." },
];

export default function KontrolTvPage() {
  return (
    <AdsLanding
      current="kontrol-tv"
      breadcrumb="Kontrol TV Otomatis"
      kicker="Kontrol TV & Konsol"
      h1="TV rental PS menyala dan mati sendiri sesuai waktu sewa"
      lede="Kasir cukup tekan mulai. TV menyala saat sesi dimulai dan mati saat waktu habis — tidak perlu jalan ke tiap unit, tidak ada sesi yang lewat batas waktu."
      primaryCta={{ label: "Coba Gratis 30 Hari", href: "/daftar" }}
      secondaryCta={waCta("Tanya Jenis TV Saya")}
      trust={["Android TV, Samsung, LG & TV analog", "Jalur cadangan otomatis", "Tetap jalan saat internet putus"]}
      faqTitle="Pertanyaan soal kontrol TV"
      faq={FAQ}
    >
      <AdsSection kicker="Cocokkan dengan TV Anda" title="TV Anda jenis apa?" sub="Satu outlet boleh mencampur beberapa cara sekaligus.">
        <div className="space-y-3 sm:hidden">
          {TV_ROWS.map((r) => (
            <div key={r.tv} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <div className="text-base font-semibold text-white">{r.tv}</div>
              <p className="mt-1 text-[15px] text-neutral-300">{r.how}</p>
              <p className="mt-1 text-sm text-emerald-300/90">{r.extra}</p>
            </div>
          ))}
        </div>
        <div className="hidden overflow-hidden rounded-2xl border border-white/10 sm:block">
          <table className="w-full text-left text-[15px]">
            <thead className="bg-white/[0.04] text-xs uppercase tracking-wider text-neutral-400">
              <tr>
                <th className="px-4 py-3 font-semibold">Jenis TV</th>
                <th className="px-4 py-3 font-semibold">Cara kontrol</th>
                <th className="px-4 py-3 font-semibold">Alat tambahan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {TV_ROWS.map((r) => (
                <tr key={r.tv}>
                  <td className="px-4 py-3 font-semibold text-white">{r.tv}</td>
                  <td className="px-4 py-3 text-neutral-300">{r.how}</td>
                  <td className="px-4 py-3 text-emerald-300/90">{r.extra}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AdsSection>

      <AdsSection kicker="Cara kerja" title="Dari tekan mulai sampai TV mati">
        <AdsSteps
          steps={[
            { title: "Kasir mulai sesi", desc: "Dari HP, komputer, atau remote TV (aplikasi NEXBILL TV dengan PIN staf)." },
            { title: "TV & konsol menyala", desc: "Perintah dikirim ke TV lewat jalur yang Anda pilih — aplikasi TV, ADB, WiFi (Samsung, LG, VIDAA, Coocaa), atau smart plug." },
            { title: "Peringatan waktu di layar", desc: "Pelanggan melihat sisa waktu dan bisa tambah waktu lewat QR di bilik." },
            { title: "Waktu habis, TV mati", desc: "Sesi berakhir, TV masuk standby atau listrik diputus, dan tagihan masuk ke kasir." },
          ]}
        />
      </AdsSection>

      <AdsSection kicker="Andal" title="Kalau satu jalur gagal, pindah otomatis">
        <AdsCards
          cols={3}
          items={[
            { tag: "Failover", title: "Jalur cadangan bertingkat", desc: "Aplikasi TV → ADB → kontrol LAN → smart plug. Jalur berikutnya dicoba otomatis bila yang utama tidak merespons." },
            { tag: "Offline", title: "Tahan internet putus", desc: "Aplikasi NEXBILL TV menjalankan timer sendiri dan menyinkronkan sesi saat internet kembali." },
            { tag: "Setup", title: "Dipandu langkah demi langkah", desc: "Panduan instalasi di dashboard dan chat support 24 jam untuk setup TV, NexbillAgent, dan smart plug." },
          ]}
        />
      </AdsSection>

      <AdsCtaBand
        title="Kirim jenis TV Anda, kami bantu pilihkan caranya"
        sub="Sebutkan merek dan tipe TV di outlet Anda — admin menjelaskan perlu smart plug atau tidak."
        primary={{ label: "Coba Gratis 30 Hari", href: "/daftar" }}
        secondary={waCta("Tanya via WhatsApp")}
      />
    </AdsLanding>
  );
}
