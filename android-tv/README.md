# NEXBILL TV — aplikasi Android TV untuk layar bilik

Aplikasi kecil yang dipasang langsung di Android TV / Google TV. Ini cara kontrol TV paling mudah di NEXBILL: **tanpa PC, tanpa HP relay, tanpa Developer options, tanpa ADB**.

## Cara kerja

1. Aplikasi membuka halaman `https://dashboard.nexbill.id/tv?app=1` di dalam WebView. Halaman ini sama dengan TV Screensaver: pairing kode 6 digit, screensaver, dan layar "Waktu Habis".
2. Setelah pairing, halaman `/tv` memberi token layar ke aplikasi lewat jembatan JavaScript `NexbillTvApp.setToken()`. Aplikasi lalu mengambil `/api/tv/state` sendiri setiap 5 detik (`PollService`).
3. Saat ada sesi berjalan di kasir, aplikasi menampilkan gambar dari input HDMI konsol (`TvView`) dengan timer di pojok kanan atas.
4. Saat waktu habis atau tidak ada sesi, HDMI dihentikan (gambar **dan** suara), dan halaman `/tv` menutup layar.
5. Timer tetap dihitung di TV kalau internet putus, jadi layar tetap terkunci tepat waktu.
6. Saat internet jalan, semua kontrol sesi dari dashboard berlaku di TV dalam ±5 detik (satu putaran polling), tanpa ADB/relay: **mulai** membuka HDMI, **perpanjang** menambah timer, **jeda** mengunci layar ("DIJEDA", sejak 1.2.2), **lanjutkan** membuka lagi, **pindah unit** mengunci TV lama dan membuka TV baru, **selesai** mengunci layar.
7. Server mengenali aplikasi dari User-Agent `NexbillTvApp/<versi>`; unit yang layarnya memakai aplikasi tampil "Siap — aplikasi NEXBILL TV" di Pengaturan › TV Screensaver (ADB tidak diperlukan).
8. **Satu TV = satu outlet** (1.2.2): aplikasi mengirim sidik TV (hash ANDROID_ID, header `X-Nexbill-Device` dan saat pairing). Pairing ke outlet lain ditolak selama TV masih terdaftar di outlet pertamanya; setiap pairing memberi token baru sehingga satu layar hanya dipegang satu TV. Panduan kasir: Pusat Bantuan › NEXBILL TV.

Kalau merek TV tidak mengizinkan HDMI tampil di dalam aplikasi, aplikasi beralih ke mode **Pindah input TV**. TV dipindah ke input HDMI-nya, timer tampil sebagai overlay, dan layar NEXBILL dibawa kembali saat waktu habis. Mode ini butuh izin *Tampil di atas aplikasi lain*.

## Dikendalikan dari dashboard, remote hanya saat offline (1.2.8)

- Saat TV terhubung (status server segar), tombol OK **tidak** membuka PIN/panel kasir. TV menampilkan info "Sesi dikelola dari dashboard" dengan pilihan Menu staf (PIN) untuk setelan TV. Sesi (mulai, tambah waktu, jeda, akhiri) diatur dari Rental PS; TV mengikuti otomatis.
- Perintah dari dashboard (kartu unit › Kontrol TV): buka layar game untuk staf 5/10/15/30 menit, kunci ke screensaver, muat ulang layar. Dikirim lewat `/api/tv/state` (`command`), dijalankan sekali, dikonfirmasi dengan `?ack=<id>` (server: `lib/tv/remote-command.ts`, tanpa migrasi).
- Saat internet putus: OK/Menu → panel kasir dengan PIN seperti sebelumnya.
- Layar PIN lebih ringkas: 6 kotak PIN dan 3 kolom tombol memakai lebar yang sama (sejajar presisi) dan diskalakan sesuai layar TV.

## Sesi dari TV & internet putus (versi 1.2.0)

- **Tampilan utama = screensaver.** Online: halaman `/tv` dari server. Internet putus (halaman tidak bisa dimuat): screensaver bawaan aplikasi — nama outlet, unit, jam, status (Tersedia / Waktu habis), dan jumlah transaksi yang menunggu dikirim.
- **Kasir di TV:** tekan **OK** di remote → **PIN layar** (Pengaturan › TV Screensaver) → panel kasir:
  - **Mulai sesi** — pilih paket promo unit ini, durasi (harga ± dari tarif per jam), atau Bebas (stop manual);
  - **Tambah waktu** / **Akhiri sesi** — juga untuk sesi yang dimulai dari dashboard;
  - **Status sinkron** — antrean yang menunggu, yang ditolak server (bisa dicoba lagi / dihapus dari TV);
  - **Pengaturan TV** — menu staf di bawah.
- **Offline:** sesi disimpan di TV (`LocalStore`), timer & kunci layar tetap jalan walau TV dinyalakan ulang, dan waktu habis dicatat tepat pada jamnya. Begitu online, `PollService` mengirim antrean ke `POST /api/tv/sync` (format Mode Offline kasir, idempoten per aksi) — sesi masuk ke dashboard dan tagihannya ke **Order Terbuka** di Kasir.
- **Terpisah per outlet:** outlet & unit selalu diambil dari token layar; TV hanya bisa mengatur unit yang dipasangkan ke layar itu, dan hanya mulai/tambah waktu/stop (bukan pembayaran). Tanpa PIN layar, sesi tidak bisa dimulai dari TV.
- **PIN saat offline:** dicocokkan dengan PIN terakhir yang berhasil dipakai di TV itu saat online — masukkan PIN sekali saat online setelah pairing.
- Harga, paket, dan durasi diambil dari `GET /api/tv/catalog` (disimpan di TV, disegarkan tiap 10 menit).

**Menu staf:** tekan OK → PIN → Pengaturan TV (sebelum dipasangkan: tahan OK 3 detik atau tombol Menu). Sejak 1.2.3 setiap pilihan (juga di panel kasir) punya keterangan singkat di bawah judulnya, dan baris pertama **Petunjuk menu ini** berisi urutan setup TV baru + pemakaian harian. Isinya:

- petunjuk menu ini;
- buka layar game 10 menit (tes, tidak ditagih — sesi sungguhan lewat panel kasir; disembunyikan saat ada sesi) / akhiri mode staf (hanya saat mode staf aktif);
- pilih input HDMI (menampilkan input yang dipakai sekarang);
- ganti mode tampilan;
- izin overlay (menampilkan Diizinkan / Belum diizinkan);
- jadikan aplikasi utama TV;
- penjaga layar;
- muat ulang layar;
- cek pembaruan;
- info perangkat.

## Bahasa, PIN, tutup aplikasi, alur kembali (1.2.5)

- **6 bahasa** (Indonesia, English, Melayu, ไทย, Filipino, Tiếng Việt): menu staf › **Bahasa** atau tombol bahasa di layar **Hubungkan TV**. Disimpan di TV (`Lang.java`), berlaku untuk seluruh teks aplikasi (activity & PollService lewat `attachBaseContext`) dan halaman `/tv` (dikirim sebagai `?lang=`; teks halaman di `src/app/tv/tv-i18n.ts`). "Ikuti bahasa TV" = bahasa sistem.
- **Tampilan PIN staf** (menu staf): **Layar penuh di aplikasi** (bawaan — `PinPad.java`: 6 titik, papan angka 3×4 yang dipilih tombol arah, tombol angka remote langsung mengisi, Back = batal) atau **Pop-up** (kotak dialog + keyboard TV, perilaku lama).
- **Tutup aplikasi** (menu staf): konfirmasi → PIN staf (bila outlet memakai PIN) → keluar. Penjaga layar dijeda 30 menit, lalu NEXBILL TV kembali ke depan sendiri.
- **Perbaikan "Kembali ke screensaver" membuka panel kasir**: di aplikasi, halaman `/tv` dulu ikut pindah ke PIN/panel web saat tombol arah ditekan, lalu OK pada "Kembali ke screensaver" diambil aplikasi → panel kasir. Kini di aplikasi halaman `/tv` selalu screensaver (PIN & panel hanya dari aplikasi), dan panel kasir serta menu staf punya tombol **Kembali ke screensaver**.
- **Layar Hubungkan TV 2 kolom**: kiri = judul, kolom kode 6 digit, status, 3 langkah; kanan = tombol angka (fokus awal di "1") + pilihan bahasa.

## Riwayat sesi di TV (1.2.4)

Panel kasir › **Riwayat sesi** → pilih periode (Hari ini, Kemarin, Minggu ini mulai Senin, 7 hari terakhir, Bulan ini, Bulan lalu). Isinya:

- ringkasan: jumlah sesi, total lama main, perkiraan tagihan, dan jumlah **terkirim/tercatat · menunggu · ditolak**;
- per sesi: tanggal, jam mulai–selesai, lama main, perkiraan tagihan, paket/asal (dari TV / dari dashboard), dan status kirim ke dashboard: **✓ Terkirim (jam)**, **⏳ Belum terkirim**, **✗ Ditolak** (buka Status sinkron), **✗ Dihapus dari TV**, atau **✓ Tercatat di dashboard** (sesi dashboard tanpa aksi dari TV);
- pilih satu sesi → rincian (unit, mulai, selesai, durasi dipesan, ID sesi) dan tombol ke Status sinkron bila belum terkirim.

Data di `LocalStore` (`session_history`): dicatat saat mulai/tambah waktu/akhiri/habis di TV, dari status server untuk sesi dashboard (`observeServerState`, dibaca saat sesi berganti atau tiap 60 detik), "terkirim" ditandai `SyncEngine` begitu semua aksi sesi diterima dashboard. Disimpan 62 hari / maks. 1000 baris; riwayat outlet lain tidak ditampilkan. Tagihan di riwayat adalah perkiraan — nilai final ada di Kasir.

## Akhiri sesi dari TV (perbaikan 1.2.3)

Dulu, setelah kasir menekan **Akhiri sesi**, waktu terlihat masih berjalan:

1. Halaman `/tv` (screensaver) menampilkan sisa waktu dari status server terakhir sampai stop tersinkron — kini aplikasi memberi tahu halaman lewat `NexbillTvApp.localStatus()` dan event `nexbill:refresh`, sehingga layar langsung menampilkan **SESI SELESAI** (dengan catatan "Mengirim ke kasir…" / "Belum tercatat di kasir").
2. Begitu stop diterima server, sesi lokal dilepas dan status server yang diminta SEBELUM stop sampai (masih "sedang dipakai") dipakai lagi — layar game terbuka kembali dengan timer berjalan beberapa detik. Kini sesi lokal hanya dilepas setelah status yang diminta SESUDAH sinkron tiba (`StateRepo.serverCaughtUp`), dan status diambil ulang segera setelah sinkron.
3. Sinkron dari tombol TV dan dari `PollService` bisa berjalan bersamaan sehingga salah satunya ditolak "sedang diproses" — `SyncEngine.syncQueue` kini `synchronized`.
4. Mode staf yang masih aktif ikut ditutup saat sesi diakhiri; tambah waktu pada sesi yang dijeda dari dashboard tidak lagi membuka layar game.

## Yang perlu disiapkan di dashboard

- Pengaturan › Feature Management: **TV Screensaver** aktif.
- Rental PS: tipe TV unit = **Android TV**.
- Pengaturan › TV Screensaver: tambah layar untuk unit itu. Kode 6 digitnya diketik di aplikasi.

Panduan untuk merchant ada di Kontrol Perangkat › Panduan › tab **Aplikasi NEXBILL TV**.

## Build

Proyek ini tidak memakai pustaka tambahan, hanya framework Android (AGP 8.9.1, Gradle 8.11.1, JDK 17).

### Cara 1 — `build.ps1` di PC Windows (tanpa Android Studio)

Memakai JDK 17 dan Android SDK yang **sudah dipasang Bubblewrap** saat membangun aplikasi NEXBILL Android (`../android/build.ps1`). Kalau itu belum pernah dijalankan, jalankan dulu sekali.

```
cd "C:\AGENTIC\POS Rental PS\pos-rental-ps\android-tv"
powershell -ExecutionPolicy Bypass -File .\build.ps1 -Step debug     # APK uji saja, tanpa kunci
powershell -ExecutionPolicy Bypass -File .\build.ps1                 # APK uji + APK/AAB rilis bertanda tangan
powershell -ExecutionPolicy Bypass -File .\build.ps1 -Step publish   # rilis + terbitkan ke nexbill.id/tvapk
```

- Pertama kali build rilis, skrip membuat kunci upload `nexbill-tv-upload.keystore` dan meminta password. **Catat password-nya dan simpan cadangan file kunci di luar PC** (mis. Google Drive pribadi). Tanpa kunci yang sama, versi baru tidak bisa memperbarui aplikasi yang sudah terpasang di TV — semua TV harus uninstall dulu. File kunci sudah ditolak `.gitignore`.
- `-Step publish` menyalin APK rilis ke `public/downloads/nexbill-tv/nexbill-tv.apk` dan menulis `latest.json` (versi, ukuran, SHA-256). Commit kedua file itu lalu push.
- Skrip menolak build kalau `versionName`/`versionCode` di `app/build.gradle` tidak sama dengan `APP_VERSION`/`VERSION_CODE` di `Config.java`. Naikkan keduanya setiap rilis.

### Cara 2 — GitHub Actions (otomatis)

Setiap push yang mengubah `android-tv/**` menjalankan `.github/workflows/nexbill-tv.yml`: build APK debug + lint dengan JDK 17 dan Android SDK asli. Hasilnya bisa diunduh di tab **Actions › run terbaru › Artifacts › nexbill-tv-debug-apk**. Ini juga pemeriksaan kompilasi yang sesungguhnya — kalau merah, buka log langkah "Build APK debug". APK rilis tetap dibuat di PC (Cara 1), karena kunci upload tidak pernah diunggah ke GitHub.

### Cara 3 — Android Studio

Buka folder `android-tv`, tunggu Gradle sync, lalu *Build › Build App Bundle(s) / APK(s)*.

## Memasang di TV (tanpa flashdisk)

1. Di TV, buka Google Play → pasang aplikasi gratis **Downloader** (by AFTVnews).
2. Buka Downloader → ketik `nexbill.id/tvapk` → **Go** → **Install**. Kalau TV bertanya, izinkan Downloader memasang aplikasi tidak dikenal.
3. Buka NEXBILL TV → ketik kode 6 digit dari Pengaturan › TV Screensaver.

`nexbill.id/tvapk` dialihkan ke `public/downloads/nexbill-tv/nexbill-tv.apk` (lihat `src/app/tvapk/route.ts`). Memperbarui = ulangi langkah 2; pairing dan pengaturan tetap tersimpan selama APK ditandatangani kunci yang sama. Menu staf punya **Cek pembaruan aplikasi** yang membaca `latest.json`. Aplikasi sengaja tidak memasang pembaruan sendiri, karena itu dilarang kebijakan Google Play.

## Rilis ke Play Store

1. `build.ps1` (Cara 1) → `app/build/outputs/bundle/release/app-release.aab`.
2. Di Play Console, buat aplikasi baru **NEXBILL TV** (package `id.nexbill.tv`) dan aktifkan **Play App Signing**. Supaya TV yang sudah memasang APK dari `nexbill.id/tvapk` bisa langsung diperbarui dari Play Store, pilih memakai kunci sendiri dan unggah `nexbill-tv-upload.keystore` sebagai kunci penandatanganan aplikasi.
3. Di *Advanced settings › Form factors*, tambahkan **Android TV**. Google meninjau aplikasi TV secara terpisah dan meminta:
   - banner TV 1280×720 (`app/src/main/res/drawable/banner.png`);
   - screenshot TV 1920×1080;
   - aplikasi bisa dipakai penuh dengan remote.
4. Isi formulir **Foreground service**. Tipenya `specialUse`, alasannya timer billing bilik. Siapkan video singkat: sesi dimulai di kasir → TV menampilkan game + timer → waktu habis → layar terkunci.
5. Data safety: aplikasi tidak mengumpulkan data pribadi. Yang disimpan hanya token layar dan pilihan input HDMI di TV.
6. Kalau di langkah 2 memakai kunci buatan Google, tanda tangan APK dari Play Store berbeda dengan APK manual — TV yang memakai APK manual perlu uninstall sekali lalu pasang dari Play Store.

## Catatan pengujian

- Kode Java ini sudah dikompilasi terhadap stub API Android. Build dengan Android SDK asli terjadi di GitHub Actions / `build.ps1`; **belum dicoba di TV sungguhan**. Kalau build gagal, kirim pesan galatnya.
- Uji di outlet uji (XTREAM ps):
  1. Pairing.
  2. Pilih HDMI.
  3. Mulai sesi 5 menit → game tampil + timer.
  4. Peringatan sisa waktu.
  5. Waktu habis → layar NEXBILL dan suara berhenti.
  6. Cabut internet di tengah sesi → TV tetap terkunci tepat waktu.
  7. Restart TV → aplikasi menyala sendiri, terutama bila sudah dijadikan aplikasi utama.
- `TvView` dengan input HDMI didukung di banyak Android TV, tapi tidak dijamin di semua merek. Itulah alasan mode cadangan *Pindah input TV*.
