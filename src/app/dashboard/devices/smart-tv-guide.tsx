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
      <p>{t("devices.guide.smartTv.intro", "TV Samsung (Tizen), LG (webOS), VIDAA (Hisense/Toshiba), dan Coocaa (Coolita OS) dikontrol NexbillAgent lewat WiFi outlet, seperti aplikasi remote di HP: saat sesi mulai TV menyala lalu pindah ke HDMI konsol, saat sesi selesai TV masuk standby. Tidak perlu smart plug, tidak perlu ADB. Samsung & LG butuh NexbillAgent 1.6+; VIDAA & Coocaa butuh 1.8+. Pemasangan sekali per TV sedikit berbeda: Samsung/LG menampilkan permintaan izin di layar TV, VIDAA menampilkan PIN 4 angka, Coocaa tersambung tanpa izin. Nama menu di TV bisa sedikit berbeda per model.")}</p>
      <div className="space-y-3">
        <div className="space-y-1">
          <div className="text-neutral-300 font-medium">{t("devices.guide.smartTv.step1Heading", "Langkah 1 — Pastikan NexbillAgent terbaru berjalan (Samsung/LG 1.6+, VIDAA/Coocaa 1.8+)")}</div>
          <p>{t("devices.guide.smartTv.step1Body", "NexbillAgent harus berjalan di PC kasir yang satu WiFi dengan TV. Belum terpasang? Ikuti Langkah 1–3 di tab \"Pakai PC Windows\". Sudah terpasang versi lama? Unduh versi terbaru lalu timpa file lamanya — config.json (token) tetap tersimpan. Memakai HP Android (Termux)? Ketik nexbill-update di Termux untuk memperbarui ke versi terbaru.")}</p>
        </div>
        <div className="space-y-1">
          <div className="text-neutral-300 font-medium">{t("devices.guide.smartTv.step2Heading", "Langkah 2 — Siapkan TV (sekali per TV)")}</div>
          <p>{t("devices.guide.smartTv.step2Body", "Sambungkan TV ke WiFi outlet, lalu catat IP TV dari menu Jaringan › Status. Samsung: Pengaturan › Umum › Jaringan › Pengaturan Ahli, aktifkan \"Nyalakan dengan perangkat seluler\" (IP Remote). LG: Pengaturan › Umum › Perangkat, aktifkan \"Nyalakan lewat Wi-Fi\" (Mobile TV On). VIDAA & Coocaa: di pengaturan Jaringan TV, aktifkan \"Wake on LAN\" / \"Wake on Wireless Network\" bila ada. Di router, kunci IP TV (DHCP reservation) supaya tidak berubah.")}</p>
        </div>
        <div className="space-y-1">
          <div className="text-neutral-300 font-medium">{t("devices.guide.smartTv.step3Heading", "Langkah 3 — Tambahkan di NEXBILL")}</div>
          <p>{t("devices.guide.smartTv.step3Body", "Di tab Tambah Perangkat pilih \"TV (Android/Google TV, Samsung, LG, VIDAA, Coocaa)\", lalu Jenis TV: Samsung, LG, VIDAA, atau Coocaa. Isi IP TV. MAC TV boleh dikosongkan — NexbillAgent membacanya sendiri saat TV menyala. Simpan, lalu hubungkan perangkat ke unitnya di menu Rental PS (Tipe TV: Smart TV).")}</p>
        </div>
        <div className="space-y-1">
          <div className="text-neutral-300 font-medium">{t("devices.guide.smartTv.step4Heading", "Langkah 4 — Pasangkan NEXBILL ke TV (sekali per TV)")}</div>
          <p>{t("devices.guide.smartTv.step4Body", "Dari PC kasir, buka layar \"Hubungkan TV\" NexbillAgent (pintasan di Desktop), isi IP, pilih merek, lalu tekan Pasangkan. Samsung menampilkan permintaan \"NEXBILL\" → pilih Izinkan dalam 60 detik. LG → pilih Terima. VIDAA → menampilkan PIN 4 angka di layar TV; ketik PIN itu di kolom yang muncul. Coocaa → tersambung langsung tanpa izin. Setelah itu klik Tambahkan pada TV tersebut di kartu Hubungkan TV halaman ini. Izin tersimpan di NexbillAgent, jadi tidak ditanya lagi.")}</p>
        </div>
        <div className="space-y-1">
          <div className="text-neutral-300 font-medium">{t("devices.guide.smartTv.step5Heading", "Langkah 5 — Uji satu sesi")}</div>
          <p>{t("devices.guide.smartTv.step5Body", "Mulai sesi di unit itu: TV menyala, dan pindah ke HDMI konsol bila port HDMI diisi di Pengaturan › Layar. Selesaikan sesi: TV masuk standby. Menyalakan dari standby penuh bisa butuh 5–10 detik. Catatan: screensaver NEXBILL belum bisa dibuka di TV VIDAA & Coocaa, jadi kedua jenis ini cukup ditidurkan saat sesi selesai.")}</p>
        </div>
      </div>
      <div className="rounded-lg border border-amber-400/25 bg-amber-400/5 p-3 space-y-1.5">
        <div className="flex items-center gap-1.5 font-medium text-amber-200">
          <AlertTriangle size={14} /> {t("devices.guide.smartTv.troubleHeading", "Kalau ada masalah")}
        </div>
        <ul className="list-disc space-y-1 pl-4">
          <li>{t("devices.guide.smartTv.trouble1", "Muncul \"belum bisa mengontrol TV ...\" — perbarui NexbillAgent di PC kasir: Samsung/LG butuh versi 1.6+, VIDAA/Coocaa butuh 1.8+.")}</li>
          <li>{t("devices.guide.smartTv.trouble2", "Izin terlanjur ditolak di Samsung — buka Pengaturan › Umum › Manajer Perangkat Eksternal › Manajer Koneksi Perangkat › Daftar Perangkat, ubah NEXBILL menjadi Izinkan. Di LG ulangi perintah dan pilih Terima. PIN VIDAA salah atau kedaluwarsa — tekan Pasangkan lagi supaya PIN baru tampil, lalu ketik ulang dalam 60 detik.")}</li>
          <li>{t("devices.guide.smartTv.trouble3", "TV tidak menyala dari standby — pastikan pengaturan di Langkah 2 aktif (Samsung/LG: IP Remote / Mobile TV On; VIDAA/Coocaa: Wake on LAN) dan TV satu WiFi dengan PC kasir, atau isi MAC TV di Kontrol Perangkat. Coocaa tidak pindah HDMI — di layar Hubungkan TV atur \"Pindah HDMI\" ke urutan menu Source TV itu bila tombol HDMI langsung tidak bekerja.")}</li>
          <li>{t("devices.guide.smartTv.trouble4", "TV VIDAA keluaran baru menolak login atau tidak merespons PIN — sebagian firmware VIDAA terbaru hanya menerima koneksi dengan sertifikat khusus yang belum tersedia di NexbillAgent. Untuk TV seperti itu, pakai smart plug sebagai gantinya di Kontrol Perangkat. VIDAA keluaran lama tetap tersambung seperti biasa.")}</li>
        </ul>
      </div>
    </div>
  );
}
