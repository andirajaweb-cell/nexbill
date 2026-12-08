"use client";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { useDashboardLang } from "@/lib/i18n/dashboard-lang";
import "@/lib/i18n/dict-devices-cozylife-guide";
import type { GuideLevel } from "./tv-app-guide";

/**
 * Panduan smart plug CozyLife untuk merchant yang tidak terbiasa dengan teknologi. Bahasa sederhana,
 * lima bagian berurutan + daftar masalah yang memakai potongan pesan galat asli NexbillAgent 1.7
 * (lihat cozylifeCommand di nexbill-agent-dist/index.js). Tampilan "Ringkas" (level quick) dirender
 * oleh setup-guide.tsx; komponen ini hanya untuk tampilan Lengkap.
 */
export function CozylifeGuide({ level }: { level: GuideLevel }) {
  const { t } = useDashboardLang();
  if (level !== "full") return null;
  return (
    <div className="space-y-3">
      <p>{t("devices.guide.cozylife.full.intro", "Panduan ini untuk smart plug (stopkontak pintar) yang dipasang lewat aplikasi CozyLife. Setelah selesai, NEXBILL bisa menyalakan dan mematikan listrik TV/konsol di unit itu otomatis mengikuti sesi. Ikuti bagian 1 sampai 5 berurutan — sekali saja untuk setiap plug, sekitar 15–20 menit.")}</p>
      <div className="space-y-1.5 rounded-lg border border-cyan-400/20 bg-cyan-400/5 p-3">
        <div className="flex items-center gap-1.5 font-medium text-cyan-200">
          <CheckCircle2 size={14} /> {t("devices.guide.cozylife.full.need.title", "Yang perlu disiapkan")}
        </div>
        <ul className="list-disc space-y-1 pl-4">
          <li>{t("devices.guide.cozylife.full.need.1", "Smart plug yang bisa dipasang di aplikasi CozyLife. Di dusnya sering hanya tertulis \"Smart Plug\" atau \"Smart Socket\" tanpa merek — itu wajar.")}</li>
          <li>{t("devices.guide.cozylife.full.need.2", "HP dengan aplikasi CozyLife (unduh gratis dari Play Store atau App Store).")}</li>
          <li>{t("devices.guide.cozylife.full.need.3", "Nama WiFi outlet dan kata sandinya. Plug hanya bisa memakai WiFi 2.4 GHz (bukan 5 GHz).")}</li>
          <li>{t("devices.guide.cozylife.full.need.4", "NexbillAgent versi 1.7 atau lebih baru yang sudah menyala di PC kasir atau HP Android outlet, tersambung ke WiFi yang sama dengan plug. Belum ada? Pasang dulu lewat bagian \"TV via NexbillAgent\" di bawah.")}</li>
          <li>{t("devices.guide.cozylife.full.need.5", "Bisa membuka halaman pengaturan router (untuk Bagian 2 dan 3). Kalau belum pernah, tidak apa-apa — ikuti langkahnya pelan-pelan, atau minta bantuan teknisi internet outlet.")}</li>
        </ul>
      </div>
        <div className="space-y-1.5 rounded-lg border border-neutral-800 bg-white/[0.02] p-3">
          <div className="font-medium text-neutral-200">{t("devices.guide.cozylife.full.p1.title", "Bagian 1 — Pasang plug di aplikasi CozyLife")}</div>
          <ol className="list-decimal space-y-1 pl-4">
            <li>{t("devices.guide.cozylife.full.p1.1", "Buka aplikasi CozyLife, lalu daftar atau masuk dengan email/nomor HP.")}</li>
            <li>{t("devices.guide.cozylife.full.p1.2", "Colokkan plug ke stopkontak. Kalau lampunya berkedip cepat, plug siap dipasang. Kalau tidak berkedip, tekan dan tahan tombol di plug sekitar 5 detik sampai lampunya berkedip cepat.")}</li>
            <li>{t("devices.guide.cozylife.full.p1.3", "Sambungkan HP ke WiFi 2.4 GHz outlet. Di aplikasi, tekan tanda + (Tambah perangkat), pilih jenis Socket/Plug, lalu ikuti petunjuk di layar: pilih WiFi outlet dan isi kata sandinya.")}</li>
            <li>{t("devices.guide.cozylife.full.p1.4", "Tunggu sampai muncul tanda berhasil, lalu beri nama yang mudah dikenali, misalnya \"Plug PS 1\".")}</li>
            <li>{t("devices.guide.cozylife.full.p1.5", "Coba nyalakan dan matikan sekali dari aplikasi. Kalau plug bunyi \"klik\" dan lampunya berubah, Bagian 1 selesai.")}</li>
          </ol>
        </div>
        <div className="space-y-1.5 rounded-lg border border-neutral-800 bg-white/[0.02] p-3">
          <div className="font-medium text-neutral-200">{t("devices.guide.cozylife.full.p2.title", "Bagian 2 — Cari alamat IP plug")}</div>
          <p className="text-neutral-500">{t("devices.guide.cozylife.full.p2.why", "Alamat IP itu seperti \"nomor rumah\" plug di WiFi outlet, contohnya 192.168.1.60. NEXBILL butuh nomor ini supaya tahu ke plug mana perintah harus dikirim.")}</p>
          <ol className="list-decimal space-y-1 pl-4">
            <li>{t("devices.guide.cozylife.full.p2.1", "Di HP atau PC yang tersambung WiFi outlet, buka browser lalu ketik alamat router di kolom alamat. Biasanya 192.168.1.1 atau 192.168.0.1 — lihat stiker di bawah router, di situ juga tertulis username dan password untuk masuk.")}</li>
            <li>{t("devices.guide.cozylife.full.p2.2", "Setelah masuk, cari menu daftar perangkat yang tersambung. Namanya beda-beda per merek router, misalnya \"DHCP Client List\", \"Attached Devices\", \"Connected Devices\", atau \"Daftar Perangkat\".")}</li>
            <li>{t("devices.guide.cozylife.full.p2.3", "Cara paling mudah menemukan plug: lihat daftarnya, lalu cabut plug dari stopkontak, tunggu 1 menit, dan muat ulang halaman. Perangkat yang hilang dari daftar itulah plug-nya. Setelah itu colokkan lagi plug-nya.")}</li>
            <li>{t("devices.guide.cozylife.full.p2.4", "Catat alamat IP plug itu (empat angka dipisah titik, contoh 192.168.1.60) dan MAC address-nya kalau ada. Simpan di tempat yang mudah dicari.")}</li>
          </ol>
        </div>
        <div className="space-y-1.5 rounded-lg border border-neutral-800 bg-white/[0.02] p-3">
          <div className="font-medium text-neutral-200">{t("devices.guide.cozylife.full.p3.title", "Bagian 3 — Kunci IP supaya tidak berubah")}</div>
          <p className="text-neutral-500">{t("devices.guide.cozylife.full.p3.why", "Kenapa perlu? Setelah listrik padam atau router menyala ulang, router bisa memberi plug \"nomor rumah\" yang baru. Kalau itu terjadi, NEXBILL tetap mengirim ke nomor lama dan plug tidak merespon.")}</p>
          <ol className="list-decimal space-y-1 pl-4">
            <li>{t("devices.guide.cozylife.full.p3.1", "Di halaman router, cari menu \"DHCP Reservation\", \"Address Reservation\", \"Static Lease\", atau \"IP & MAC Binding\" (biasanya di dalam menu LAN atau DHCP).")}</li>
            <li>{t("devices.guide.cozylife.full.p3.2", "Tambahkan plug tadi: pilih dari daftar atau isi MAC address-nya, isi alamat IP yang sama dengan catatan di Bagian 2, lalu Simpan.")}</li>
            <li>{t("devices.guide.cozylife.full.p3.3", "Tidak menemukan menunya? Minta teknisi internet outlet: \"tolong kunci IP untuk perangkat ini\". Bagian ini boleh dilewati dulu, tapi kalau suatu hari plug tidak bisa dikontrol, cek lagi IP-nya (Bagian 2) dan perbarui di NEXBILL.")}</li>
          </ol>
        </div>
        <div className="space-y-1.5 rounded-lg border border-neutral-800 bg-white/[0.02] p-3">
          <div className="font-medium text-neutral-200">{t("devices.guide.cozylife.full.p4.title", "Bagian 4 — Tambahkan plug di NEXBILL")}</div>
          <ol className="list-decimal space-y-1 pl-4">
            <li>{t("devices.guide.cozylife.full.p4.1", "Pastikan NexbillAgent menyala: jendela agent terbuka di PC kasir, atau Termux berjalan di HP. Versinya terlihat di baris paling atas jendela agent dan harus 1.7 atau lebih baru.")}</li>
            <li>{t("devices.guide.cozylife.full.p4.2", "Di halaman Kontrol Perangkat ini, buka Tambah Perangkat.")}</li>
            <li>{t("devices.guide.cozylife.full.p4.3", "Isi Nama dengan nama yang mudah dikenali, misalnya \"Plug PS 1\".")}</li>
            <li>{t("devices.guide.cozylife.full.p4.4", "Di pilihan jenis perangkat, pilih \"Smart plug CozyLife (lewat NexbillAgent)\".")}</li>
            <li>{t("devices.guide.cozylife.full.p4.5", "Isi IP plug dari catatan Bagian 2. Kalau outlet punya lebih dari satu agent, pilih agent yang satu WiFi dengan plug.")}</li>
            <li>{t("devices.guide.cozylife.full.p4.6", "Tekan Simpan.")}</li>
          </ol>
        </div>
        <div className="space-y-1.5 rounded-lg border border-neutral-800 bg-white/[0.02] p-3">
          <div className="font-medium text-neutral-200">{t("devices.guide.cozylife.full.p5.title", "Bagian 5 — Uji, lalu hubungkan ke unit rental")}</div>
          <ol className="list-decimal space-y-1 pl-4">
            <li>{t("devices.guide.cozylife.full.p5.1", "Colokkan TV atau konsol ke plug. Di Panel Kontrol, tekan Matikan — listrik ke TV/konsol harus putus. Tekan Nyalakan — listriknya kembali. Beri jeda beberapa detik setiap kali menekan.")}</li>
            <li>{t("devices.guide.cozylife.full.p5.2", "Hubungkan plug ke unitnya di bagian \"Hubungkan Perangkat ke Unit Rental\". Mulai sekarang plug menyala saat sesi dimulai dan mati saat sesi selesai.")}</li>
            <li>{t("devices.guide.cozylife.full.p5.3", "Punya TV Android, Samsung, atau LG yang juga dikontrol NEXBILL? Plug ini bisa jadi cadangan: edit perangkat TV, lalu pilih \"Cadangan: (nama plug)\". Listrik hanya diputus kalau cara utama gagal.")}</li>
            <li>{t("devices.guide.cozylife.full.p5.4", "Saat internet outlet putus tapi WiFi masih menyala, plug tetap bisa dikontrol lewat Kontrol Lokal NexbillAgent (lihat kartu Kontrol Lokal di halaman ini).")}</li>
          </ol>
        </div>
      <div className="space-y-1.5 rounded-lg border border-neutral-800 p-3">
        <div className="font-medium text-neutral-200">{t("devices.guide.cozylife.full.tips.title", "Penting diingat")}</div>
        <ul className="list-disc space-y-1 pl-4">
          <li>{t("devices.guide.cozylife.full.tips.1", "PC atau HP yang menjalankan NexbillAgent harus selalu menyala selama outlet buka. Tanpa agent, NEXBILL tidak bisa menjangkau plug CozyLife.")}</li>
          <li>{t("devices.guide.cozylife.full.tips.2", "Jangan melebihi beban yang tertulis di plug (misalnya 10A/16A/20A). TV dan konsol aman; jangan dipakai untuk AC atau pemanas.")}</li>
          <li>{t("devices.guide.cozylife.full.tips.3", "Kalau plug di-reset atau WiFi outlet diganti (nama/kata sandi baru), ulangi Bagian 1–3 dan perbarui IP-nya di NEXBILL (tombol Edit pada perangkat).")}</li>
          <li>{t("devices.guide.cozylife.full.tips.4", "Aplikasi CozyLife di HP tetap boleh dipakai. NEXBILL tetap bekerja, tapi sebaiknya jangan mematikan plug dari aplikasi saat sesi sedang berjalan.")}</li>
        </ul>
      </div>
      <div className="space-y-2 rounded-lg border border-amber-400/25 bg-amber-400/5 p-3">
        <div className="flex items-center gap-1.5 font-medium text-amber-200">
          <AlertTriangle size={14} /> {t("devices.guide.cozylife.full.faq.title", "Kalau ada masalah")}
        </div>
          <div>
            <div className="font-medium text-neutral-300">{t("devices.guide.cozylife.full.faq.q1", "Muncul \"belum bisa mengontrol smart plug CozyLife\"")}</div>
            <p>{t("devices.guide.cozylife.full.faq.a1", "NexbillAgent masih versi lama. Unduh NexbillAgent terbaru dari bagian TV di bawah, lalu timpa file lama. Token tetap tersimpan, tidak perlu minta ulang. Di HP Android (Termux), ketik nexbill-update.")}</p>
          </div>
          <div>
            <div className="font-medium text-neutral-300">{t("devices.guide.cozylife.full.faq.q2", "Muncul \"Smart plug ... tidak merespon\"")}</div>
            <p>{t("devices.guide.cozylife.full.faq.a2", "Plug mati, terputus dari WiFi, atau IP-nya berubah. Cek dulu di aplikasi CozyLife apakah plug masih bisa dikontrol. Kalau bisa, cari lagi IP-nya (Bagian 2), perbarui di NEXBILL, dan kunci IP-nya (Bagian 3).")}</p>
          </div>
          <div>
            <div className="font-medium text-neutral-300">{t("devices.guide.cozylife.full.faq.q3", "Muncul \"menolak koneksi\"")}</div>
            <p>{t("devices.guide.cozylife.full.faq.a3", "IP yang diisi kemungkinan bukan plug CozyLife, melainkan perangkat lain. Ulangi Bagian 2 dengan cara cabut-colok plug untuk memastikan IP-nya benar.")}</p>
          </div>
          <div>
            <div className="font-medium text-neutral-300">{t("devices.guide.cozylife.full.faq.q4", "Muncul \"tidak terjangkau dari agent ini\"")}</div>
            <p>{t("devices.guide.cozylife.full.faq.a4", "Agent dan plug berada di WiFi berbeda (misalnya WiFi tamu), atau router memakai \"isolasi\" (AP/client isolation) yang membuat perangkat WiFi tidak bisa saling terhubung. Sambungkan keduanya ke WiFi utama yang sama, dan minta teknisi mematikan isolasi itu.")}</p>
          </div>
          <div>
            <div className="font-medium text-neutral-300">{t("devices.guide.cozylife.full.faq.q5", "Plug tidak bisa dipasang di aplikasi CozyLife")}</div>
            <p>{t("devices.guide.cozylife.full.faq.a5", "Pastikan HP dan plug memakai WiFi 2.4 GHz dan lampu plug berkedip cepat saat dipasang. Kalau tetap gagal, kemungkinan plug ini dibuat untuk aplikasi lain (misalnya Smart Life/Tuya). Pasang lewat aplikasi itu, lalu di NEXBILL pilih jenis perangkat Tuya.")}</p>
          </div>
        <p className="text-neutral-500">{t("devices.guide.cozylife.full.faq.more", "Masih belum berhasil? Hubungi tim NEXBILL lewat menu Chat/Bantuan dan sebutkan pesan galat yang muncul.")}</p>
      </div>
    </div>
  );
}
