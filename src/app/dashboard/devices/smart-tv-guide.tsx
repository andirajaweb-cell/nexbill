"use client";
import { AlertTriangle } from "lucide-react";
import { useDashboardLang } from "@/lib/i18n/dashboard-lang";
import "@/lib/i18n/dict-devices-smarttv";

/**
 * Panduan Smart TV Samsung (Tizen) & LG (webOS) lewat NexbillAgent 1.6+ (lihat bagian "Smart TV" di
 * nexbill-agent-dist/index.js). TV dikontrol lewat API jaringan lokalnya sendiri: standby saat sesi
 * selesai, menyala + pindah HDMI saat sesi mulai — tanpa smart plug yang memutus listrik, tanpa ADB.
 * Langkah 1 merujuk ke tab "Pakai PC Windows" untuk memasang agent-nya.
 */
export function SmartTvGuide() {
  const { t } = useDashboardLang();
  return (
    <div className="space-y-3">
      <p>{t("devices.guide.smartTv.intro", "TV Samsung (Tizen, 2016 ke atas) dan LG (webOS) dikontrol NexbillAgent lewat WiFi outlet, seperti aplikasi remote di HP: saat sesi selesai TV masuk standby atau membuka screensaver, dan saat sesi mulai TV menyala lalu pindah ke HDMI konsol. Tidak perlu smart plug, tidak perlu ADB. Nama menu di TV bisa sedikit berbeda per model.")}</p>
      <div className="space-y-3">
        <div className="space-y-1">
          <div className="text-neutral-300 font-medium">{t("devices.guide.smartTv.step1Heading", "Langkah 1 — Pastikan NexbillAgent 1.6 atau lebih baru berjalan")}</div>
          <p>{t("devices.guide.smartTv.step1Body", "NexbillAgent harus berjalan di PC kasir yang satu WiFi dengan TV. Belum terpasang? Ikuti Langkah 1–3 di tab \"Pakai PC Windows\". Sudah terpasang versi lama? Unduh versi terbaru lalu timpa file lamanya — config.json (token) tetap tersimpan. Memakai HP Android (Termux)? Ketik nexbill-update di Termux untuk memperbarui ke versi terbaru.")}</p>
        </div>
        <div className="space-y-1">
          <div className="text-neutral-300 font-medium">{t("devices.guide.smartTv.step2Heading", "Langkah 2 — Siapkan TV (sekali per TV)")}</div>
          <p>{t("devices.guide.smartTv.step2Body", "Sambungkan TV ke WiFi outlet, lalu catat IP TV dari menu Jaringan › Status. Samsung: buka Pengaturan › Umum › Jaringan › Pengaturan Ahli, aktifkan \"Nyalakan dengan perangkat seluler\" (IP Remote). LG: buka Pengaturan › Umum › Perangkat, aktifkan \"Nyalakan lewat Wi-Fi\" (Mobile TV On). Di router, kunci IP TV (DHCP reservation) supaya tidak berubah.")}</p>
        </div>
        <div className="space-y-1">
          <div className="text-neutral-300 font-medium">{t("devices.guide.smartTv.step3Heading", "Langkah 3 — Tambahkan di NEXBILL")}</div>
          <p>{t("devices.guide.smartTv.step3Body", "Di tab Tambah Perangkat pilih \"TV (Android/Google TV, Samsung, LG)\", lalu Jenis TV: Samsung atau LG. Isi IP TV. MAC TV boleh dikosongkan — NexbillAgent membacanya sendiri saat TV menyala. Simpan, lalu hubungkan perangkat ke unitnya di menu Rental PS (Tipe TV: Smart TV).")}</p>
        </div>
        <div className="space-y-1">
          <div className="text-neutral-300 font-medium">{t("devices.guide.smartTv.step4Heading", "Langkah 4 — Izinkan NEXBILL di TV (sekali per TV)")}</div>
          <p>{t("devices.guide.smartTv.step4Body", "Saat TV menyala, tekan Nyalakan atau Matikan di kartu perangkat (atau \"Deteksi TV\" di Pengaturan › Layar). TV menampilkan permintaan dari \"NEXBILL\": pilih Izinkan (Samsung) atau Terima (LG) dalam 60 detik, lalu ulangi perintahnya. Izin tersimpan di NexbillAgent, jadi tidak ditanya lagi. Bisa juga dari PC kasir: buka layar \"Hubungkan TV\" NexbillAgent (pintasan di Desktop), isi IP, pilih Samsung atau LG, tekan Pasangkan — lalu klik Tambahkan pada TV itu di kartu Hubungkan TV halaman ini.")}</p>
        </div>
        <div className="space-y-1">
          <div className="text-neutral-300 font-medium">{t("devices.guide.smartTv.step5Heading", "Langkah 5 — Uji satu sesi")}</div>
          <p>{t("devices.guide.smartTv.step5Body", "Mulai sesi di unit itu: TV menyala, dan pindah ke HDMI konsol bila port HDMI diisi di Pengaturan › Layar. Selesaikan sesi: TV masuk standby atau membuka screensaver NEXBILL. Menyalakan dari standby penuh bisa butuh 5–10 detik.")}</p>
        </div>
      </div>
      <div className="rounded-lg border border-amber-400/25 bg-amber-400/5 p-3 space-y-1.5">
        <div className="flex items-center gap-1.5 font-medium text-amber-200">
          <AlertTriangle size={14} /> {t("devices.guide.smartTv.troubleHeading", "Kalau ada masalah")}
        </div>
        <ul className="list-disc space-y-1 pl-4">
          <li>{t("devices.guide.smartTv.trouble1", "Muncul \"belum bisa mengontrol TV Samsung/LG\" — perbarui NexbillAgent di PC kasir ke versi 1.6 atau lebih baru.")}</li>
          <li>{t("devices.guide.smartTv.trouble2", "Permintaan izin terlanjur ditolak di Samsung — buka Pengaturan › Umum › Manajer Perangkat Eksternal › Manajer Koneksi Perangkat › Daftar Perangkat, ubah NEXBILL menjadi Izinkan. Di LG cukup ulangi perintah dan pilih Terima.")}</li>
          <li>{t("devices.guide.smartTv.trouble3", "TV tidak menyala dari standby — pastikan pengaturan di Langkah 2 aktif dan TV satu WiFi dengan PC kasir, atau isi MAC TV di Kontrol Perangkat.")}</li>
        </ul>
      </div>
    </div>
  );
}
