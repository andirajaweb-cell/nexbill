import type { StaticArticle } from "../types";

export const PERANGKAT_ARTICLES: StaticArticle[] = [
  {
    slug: "tv-mati-otomatis-rental-ps",
    topic: "perangkat",
    title: "Cara Membuat TV Mati Otomatis Saat Waktu Rental PS Habis",
    metaTitle: "Cara Membuat TV Mati Otomatis Saat Waktu Rental PS Habis",
    description: "Tiga cara membuat TV rental PS mati atau terkunci otomatis saat waktu habis: aplikasi di Android TV, standby lewat WiFi untuk TV pintar, dan smart plug untuk TV biasa.",
    keywords: ["TV mati otomatis rental PS", "auto shutdown TV rental PS", "kontrol TV rental PS", "billing PS TV mati sendiri"],
    publishedAt: "2026-12-13",
    related: ["smart-plug-rental-ps", "tv-untuk-rental-ps", "timer-rental-ps", "billing-ps"],
    body: `
## Kenapa TV Harus Mati Sendiri?

Timer yang akurat belum menjamin pendapatan aman. Selama TV masih menyala setelah waktu habis, pelanggan tetap bisa bermain — terutama saat penjaga sedang sibuk melayani kasir atau mengantar minuman. Lima menit lewat di satu unit tampak sepele, tetapi terjadi di banyak unit setiap hari.

TV yang mati atau terkunci otomatis menyelesaikan masalah ini dari akarnya:

- **Tidak ada main lewat waktu** tanpa sepengetahuan kasir.
- **Penjaga tidak perlu menegur pelanggan**, sehingga suasana lebih nyaman.
- **Unit tidak bisa dinyalakan diam-diam** untuk teman tanpa sesi tercatat.
- **Hemat listrik**, karena TV tidak menyala percuma saat unit kosong.

## Tiga Cara Mematikan TV Otomatis

Cara yang tepat bergantung pada jenis TV yang Anda pakai.

### 1. Aplikasi di Android TV atau Google TV

Untuk TV berbasis Android TV atau Google TV (banyak merek memakai sistem ini), aplikasi khusus dipasang langsung di TV. Aplikasi terhubung ke sistem billing lewat internet:

- Saat sesi dimulai, layar terbuka dan pelanggan bisa main.
- Saat waktu hampir habis, muncul peringatan di layar.
- Saat waktu habis, layar terkunci sehingga game tidak bisa dimainkan.

**Kelebihan:** tidak perlu alat tambahan, peringatan tampil langsung di layar pelanggan. **Yang perlu diperhatikan:** aplikasi harus tetap terpasang dan TV terhubung ke WiFi.

### 2. Perintah standby lewat WiFi untuk TV pintar

Beberapa TV pintar seperti Samsung (Tizen) dan LG (webOS) bisa menerima perintah lewat jaringan lokal. Sebuah program kecil di komputer atau perangkat di outlet mengirim perintah "standby" saat waktu habis dan "nyala" saat sesi dimulai.

**Kelebihan:** tanpa alat tambahan, TV benar-benar masuk standby. **Yang perlu diperhatikan:** TV dan perangkat pengirim harus berada di jaringan WiFi yang sama, IP TV sebaiknya dikunci di router, dan izin kontrol jaringan harus disetujui di TV saat pertama kali.

### 3. Smart plug (stop kontak WiFi)

Untuk TV biasa yang tidak pintar, listrik TV diputus lewat stop kontak WiFi. Saat waktu habis, smart plug mati dan TV ikut mati.

**Kelebihan:** bisa untuk hampir semua TV dan monitor. **Yang perlu diperhatikan:** pilih TV yang otomatis menyala kembali saat listrik masuk, dan jangan memutus listrik konsol saat sedang menyimpan data game. Penjelasan lengkap di [smart plug untuk rental PS](/artikel/smart-plug-rental-ps).

## Memilih Cara Sesuai TV Anda

- **Android TV / Google TV** → aplikasi di TV.
- **Samsung atau LG smart TV** → standby lewat WiFi.
- **TV biasa, monitor, atau TV pintar merek lain** → smart plug.
- **Campuran** → gabungkan; sistem billing yang baik bisa mengatur cara berbeda di setiap unit.

Belum punya TV? Pertimbangan memilih TV dibahas di [memilih TV untuk rental PS](/artikel/tv-untuk-rental-ps).

## Jalur Cadangan: Kalau Satu Cara Gagal

Perangkat bisa gagal: aplikasi TV tertutup, WiFi sesaat putus, atau perangkat pengirim mati. Karena itu sistem yang baik punya **jalur cadangan**. Contohnya, TV utama dikontrol lewat WiFi, tetapi stop kontaknya juga smart plug. Bila perintah standby gagal, smart plug memutus listrik sebagai cadangan.

Saat merancang, pikirkan juga mode offline: apakah layar tetap terkunci tepat waktu ketika internet outlet putus?

## Langkah Memasang TV Mati Otomatis

1. **Data semua unit**: merek dan tipe TV, apakah Android TV, Samsung, LG, atau TV biasa.
2. **Pastikan WiFi outlet stabil** dan semua TV terhubung ke jaringan yang sama.
3. **Kunci IP setiap TV** di pengaturan router (DHCP reservation) agar alamatnya tidak berubah.
4. **Pasang satu unit dulu** sebagai uji coba: mulai sesi, tunggu habis, cek TV terkunci atau mati.
5. **Uji skenario gagal**: cabut WiFi sebentar, matikan perangkat pengirim, lihat apakah cadangan bekerja.
6. **Baru pasang di semua unit** setelah satu unit berjalan lancar beberapa hari.

Panduan memasang billing dari awal ada di [cara pasang billing rental PS](/blog/usaha-rental-ps/cara-pasang-billing-rental-ps).

## Masalah yang Sering Terjadi dan Solusinya

- **TV tidak merespons perintah** → cek apakah IP TV berubah dan apakah izin kontrol di TV sudah disetujui.
- **TV mati tapi tidak menyala lagi saat sesi baru** → aktifkan pengaturan "nyala saat listrik masuk" untuk TV yang memakai smart plug, atau gunakan perintah nyala lewat jaringan.
- **Pelanggan mencabut kabel WiFi atau mengganti input** → letakkan router dan smart plug di tempat yang tidak terjangkau pelanggan.
- **Aplikasi TV tertutup** → pastikan aplikasi diatur sebagai launcher atau berjalan otomatis saat TV menyala.

## Berapa Biaya Tambahannya?

Biaya kontrol TV otomatis bergantung pada TV yang sudah Anda punya. Android TV dan smart TV yang mendukung perintah jaringan umumnya tidak butuh alat tambahan. TV biasa butuh satu smart plug per unit. Bandingkan biaya itu dengan kebocoran waktu yang tertutup setiap bulan — hitung dengan [kalkulator kebocoran](/kalkulator-kebocoran).

## Kontrol TV Otomatis di NEXBILL

NEXBILL mendukung ketiga cara: aplikasi NEXBILL TV di Android TV/Google TV dengan kode 6 digit tanpa PC, TV Samsung (Tizen) dan LG (webOS) yang masuk standby lewat WiFi melalui NexbillAgent, serta smart plug WiFi untuk TV lain — lengkap dengan jalur cadangan otomatis bila satu cara gagal. Lihat detailnya di halaman [TV mati-nyala otomatis](/kontrol-tv-otomatis).
`.trim(),
    faq: [
      { q: "Apakah TV mati otomatis bisa untuk TV biasa?", a: "Bisa, memakai smart plug yang memutus listrik TV saat waktu habis. Pilih TV yang otomatis menyala saat listrik masuk." },
      { q: "Apakah PS ikut mati?", a: "Umumnya yang dikontrol adalah TV atau layar, bukan konsol. Memutus listrik konsol secara mendadak tidak disarankan karena berisiko merusak data." },
      { q: "Bagaimana kalau internet putus?", a: "Pilih sistem dengan mode offline yang tetap mengunci layar tepat waktu walau internet putus." },
      { q: "Perlu komputer untuk kontrol TV?", a: "Untuk Android TV tidak perlu. Untuk Samsung/LG lewat WiFi dibutuhkan perangkat di outlet yang menjalankan program pengirim perintah, misalnya PC kasir." },
    ],
  },
  {
    slug: "smart-plug-rental-ps",
    topic: "perangkat",
    title: "Smart Plug untuk Rental PS: Cara Kerja, Kelebihan, dan Batasannya",
    metaTitle: "Smart Plug untuk Rental PS: Cara Kerja, Kelebihan & Batasan",
    description: "Panduan smart plug untuk rental PS: cara kerja stop kontak WiFi, cara memilih daya yang tepat, pengaturan TV agar menyala lagi, risiko, dan tips pemasangan yang aman.",
    keywords: ["smart plug rental PS", "stop kontak WiFi rental PS", "smart plug TV rental", "colokan pintar rental PS"],
    publishedAt: "2026-12-12",
    related: ["tv-mati-otomatis-rental-ps", "tv-untuk-rental-ps", "internet-wifi-rental-ps", "perawatan-ps-rental"],
    body: `
## Apa Itu Smart Plug?

Smart plug adalah stop kontak yang bisa dinyalakan dan dimatikan lewat jaringan WiFi. Di rumah, smart plug biasa dipakai untuk lampu atau kipas. Di rental PS, smart plug dipakai untuk **memutus listrik TV saat waktu sewa habis**, sehingga pelanggan tidak bisa terus bermain.

Smart plug menjadi pilihan utama untuk TV yang tidak bisa dikontrol lewat aplikasi: TV biasa, monitor, atau TV pintar yang tidak mendukung perintah jaringan.

## Cara Kerja Smart Plug di Rental PS

1. Smart plug dipasang di antara stop kontak dinding dan steker TV.
2. Smart plug terhubung ke WiFi outlet.
3. Sistem billing dihubungkan ke smart plug.
4. Saat sesi dimulai, billing menyalakan smart plug dan TV menyala.
5. Saat waktu habis, billing mematikan smart plug dan TV mati.

Sebagian smart plug dikendalikan lewat layanan cloud pabrikan, sebagian lain bisa dikendalikan langsung di jaringan lokal. Kontrol lokal biasanya lebih cepat dan tetap bekerja walau internet outlet sedang bermasalah.

## Kelebihan Smart Plug

- **Bisa untuk hampir semua TV dan monitor**, tanpa peduli merek atau umur.
- **Harganya relatif terjangkau** dibanding mengganti TV.
- **Pemasangan mudah**: tinggal colok dan sambungkan ke WiFi.
- **Bisa menjadi cadangan** untuk TV yang sudah dikontrol lewat aplikasi atau WiFi.
- **Hemat listrik** karena TV benar-benar mati saat unit kosong.

## Batasan yang Perlu Dipahami

- **TV harus bisa menyala sendiri saat listrik masuk.** Banyak TV kembali ke standby setelah listrik putus. Cari pengaturan seperti "power on" atau "auto power" di menu TV. Bila tidak ada, TV harus dinyalakan dengan remote setiap sesi baru.
- **Jangan memutus listrik konsol.** Mematikan PS secara mendadak berisiko merusak data atau sistem. Pasang smart plug di TV, bukan di konsol.
- **Bergantung pada WiFi.** Smart plug yang kehilangan WiFi tidak menerima perintah. Pastikan sinyal kuat di setiap bilik.
- **Perhatikan daya.** TV besar memakai daya lebih tinggi; pilih smart plug yang kapasitasnya jauh di atas kebutuhan TV.

## Cara Memilih Smart Plug untuk Rental PS

### 1. Kapasitas daya

Lihat label daya TV (watt) dan pilih smart plug dengan batas daya di atasnya dengan selisih aman. Jangan menumpuk banyak perangkat dalam satu smart plug.

### 2. Dukungan kontrol

Pastikan smart plug didukung oleh sistem billing yang Anda pakai. Tanyakan ke penyedia billing merek atau platform apa saja yang bisa dihubungkan.

### 3. Kualitas fisik

Pilih yang kokoh, punya sertifikasi kelistrikan, dan tidak panas saat dipakai lama. Smart plug di rental PS bekerja belasan jam sehari.

### 4. Bentuk steker

Sesuaikan dengan stop kontak di outlet. Hindari adaptor bertumpuk yang membuat sambungan longgar.

## Langkah Pemasangan yang Aman

1. **Matikan TV**, lalu pasang smart plug di stop kontak dinding.
2. **Sambungkan smart plug ke WiFi outlet** lewat aplikasi pabrikan.
3. **Aktifkan pengaturan nyala otomatis** di TV, lalu uji: matikan dan nyalakan smart plug, pastikan TV ikut menyala.
4. **Hubungkan smart plug ke sistem billing** dan pasangkan dengan unit yang benar.
5. **Uji satu sesi penuh**: mulai, tunggu habis, pastikan TV mati.
6. **Beri label** pada setiap smart plug sesuai nama unit agar tidak tertukar.
7. **Rapikan kabel** dan letakkan smart plug di tempat yang tidak mudah dijangkau pelanggan.

## Keamanan Kelistrikan

- Gunakan stop kontak dinding dengan grounding.
- Jangan memakai terminal murahan bertumpuk untuk TV, konsol, dan pengisi daya stik sekaligus.
- Periksa smart plug sebulan sekali: apakah ada bau terbakar, bunyi, atau panas berlebih.
- Bila listrik di outlet sering naik-turun, pertimbangkan stabilizer atau pengaman tegangan.

## Smart Plug Sebagai Jalur Cadangan

Banyak outlet memakai smart plug bukan sebagai cara utama, tetapi sebagai cadangan. Contohnya, Android TV dikontrol lewat aplikasi, tetapi steker TV tetap dipasang smart plug. Bila aplikasi gagal mengunci layar, smart plug memutus listrik. Cara ini menggabungkan kenyamanan peringatan di layar dengan kepastian TV benar-benar berhenti. Perbandingan cara-cara kontrol ada di [TV mati otomatis](/artikel/tv-mati-otomatis-rental-ps).

## Masalah Umum dan Solusinya

- **Smart plug sering offline** → dekatkan router atau tambah access point; hindari WiFi pelanggan yang padat.
- **TV mati tapi tidak menyala lagi** → aktifkan nyala otomatis di TV, atau pertimbangkan cara kontrol lain.
- **Unit tertukar** → cek label dan pasangan unit di sistem billing.
- **Respons lambat** → pilih smart plug yang bisa dikontrol di jaringan lokal.

## Contoh Pemakaian di Outlet 8 Unit

Misalkan outlet punya 8 unit: 4 unit memakai Android TV, 2 unit TV Samsung, dan 2 unit TV biasa lama. Pemilik memasang aplikasi di 4 Android TV, perintah WiFi untuk 2 TV Samsung, dan smart plug untuk 2 TV biasa. Agar lebih aman, 2 TV Samsung juga diberi smart plug sebagai cadangan. Hasilnya, semua unit berhenti tepat waktu dengan biaya alat tambahan hanya untuk 4 smart plug, bukan 8.

## Smart Plug di NEXBILL

NEXBILL mendukung smart plug WiFi (NEXBILL, Tuya/Smart Life, Tasmota) untuk TV yang tidak bisa dikontrol lewat aplikasi, dan bisa dipakai sebagai jalur cadangan otomatis bila cara lain gagal. Lihat [TV mati-nyala otomatis](/kontrol-tv-otomatis) untuk daftar cara kontrol yang didukung.
`.trim(),
    faq: [
      { q: "Boleh pasang smart plug di PS?", a: "Tidak disarankan. Memutus listrik konsol mendadak berisiko merusak data. Pasang smart plug di TV atau monitor." },
      { q: "Kenapa TV tidak menyala lagi setelah smart plug hidup?", a: "Banyak TV kembali ke standby setelah listrik putus. Aktifkan pengaturan nyala otomatis di menu TV bila tersedia." },
      { q: "Apakah smart plug butuh internet?", a: "Smart plug butuh WiFi. Jenis yang bisa dikontrol di jaringan lokal tetap bekerja walau koneksi internet outlet bermasalah." },
      { q: "Berapa daya smart plug yang aman untuk TV?", a: "Pilih kapasitas yang jauh di atas daya TV yang tertera di label, dan jangan dipakai bersama perangkat lain." },
    ],
  },
  {
    slug: "tv-untuk-rental-ps",
    topic: "perangkat",
    title: "Memilih TV untuk Rental PS: Android TV, Smart TV, atau TV Biasa?",
    metaTitle: "TV untuk Rental PS: Pilih Android TV, Smart TV, atau TV Biasa?",
    description: "Panduan memilih TV untuk rental PS: ukuran layar, input lag, port HDMI, ketahanan, kemudahan dikontrol otomatis, serta kelebihan Android TV, smart TV, dan TV biasa.",
    keywords: ["TV untuk rental PS", "TV rental PS terbaik", "ukuran TV rental PS", "TV untuk PS5 rental"],
    publishedAt: "2026-12-11",
    related: ["tv-mati-otomatis-rental-ps", "smart-plug-rental-ps", "desain-ruangan-rental-ps", "perawatan-ps-rental"],
    body: `
## TV Adalah Separuh Pengalaman Pelanggan

Pelanggan rental PS menatap layar berjam-jam. TV yang buram, lambat merespons, atau terlalu kecil membuat mereka pindah ke rental lain walau konsolnya sama. Di sisi lain, TV juga menentukan seberapa mudah Anda mengontrol unit secara otomatis. Jadi memilih TV bukan hanya soal gambar, tetapi juga soal operasional.

## Faktor Utama Memilih TV

### 1. Ukuran layar

Ukuran mengikuti jarak duduk dan luas bilik:

- **Bilik sempit (jarak 1–1,5 meter):** 32 inci sudah nyaman.
- **Bilik standar (1,5–2 meter):** 40–43 inci paling umum.
- **Ruang VIP atau sofa (lebih dari 2 meter):** 50 inci ke atas.

Layar terlalu besar di jarak dekat justru melelahkan mata.

### 2. Input lag dan mode game

Input lag adalah jeda antara tombol stik ditekan dan gambar bergerak. Untuk game kompetitif seperti sepak bola dan fighting, jeda ini terasa. Cari TV yang punya **mode game** dan aktifkan di setiap unit.

### 3. Resolusi

- **Full HD** cukup untuk PS3 dan PS4 standar.
- **4K** layak untuk PS5 dan unit premium, terutama di ruang VIP.

### 4. Port HDMI

Minimal dua port HDMI yang berfungsi baik. Port bisa longgar karena sering dicabut-pasang, jadi cadangan port berguna.

### 5. Ketahanan

TV rental menyala belasan jam sehari. Pilih merek dengan layanan purna jual mudah dijangkau di kota Anda, dan perhatikan sirkulasi udara di belakang TV.

### 6. Kemudahan dikontrol otomatis

Ini yang sering dilupakan. Jenis TV menentukan cara mematikannya saat waktu habis — lihat bagian berikut.

## Android TV, Smart TV, atau TV Biasa?

### Android TV / Google TV

**Kelebihan:** aplikasi billing bisa dipasang langsung di TV, sehingga layar bisa dikunci dan peringatan waktu tampil di depan pelanggan tanpa alat tambahan. **Perlu diperhatikan:** TV harus selalu tersambung WiFi, dan aplikasi harus berjalan otomatis saat TV menyala.

### Smart TV Samsung atau LG

**Kelebihan:** bisa diperintah masuk standby dan menyala lewat jaringan WiFi. **Perlu diperhatikan:** butuh perangkat di outlet yang mengirim perintah, IP TV dikunci di router, dan izin kontrol disetujui di TV.

### TV biasa atau monitor

**Kelebihan:** harga lebih murah, pilihan banyak. **Perlu diperhatikan:** kontrol otomatis hanya lewat smart plug, sehingga TV sebaiknya punya fitur nyala otomatis saat listrik masuk.

Perbandingan cara kontrolnya ada di [TV mati otomatis](/artikel/tv-mati-otomatis-rental-ps).

## Monitor Gaming atau TV?

Monitor gaming punya input lag rendah dan refresh rate tinggi, cocok untuk bilik kompetitif dengan jarak duduk dekat. Tetapi monitor umumnya tidak punya speaker bagus dan tidak bisa menjalankan aplikasi. Bila memakai monitor, siapkan speaker atau headset dan rencanakan kontrol lewat smart plug.

## Pengaturan TV Sebelum Dipakai

1. Aktifkan **mode game** atau mode PC.
2. Matikan fitur penghemat daya yang membuat layar meredup sendiri.
3. Matikan pembaruan otomatis di jam operasional bila bisa diatur.
4. Kunci menu pengaturan dengan PIN bila TV mendukung, agar pelanggan tidak mengubah input atau pengaturan.
5. Atur kecerahan dan volume standar yang sama di semua unit.
6. Kunci IP TV di router bila TV dikontrol lewat jaringan.

## Menghitung Anggaran TV

*Gunakan harga dari toko di kota Anda; angka berikut hanya cara hitung.* Bila satu TV 43 inci dipakai 12 jam sehari dan diperkirakan bertahan beberapa tahun, bagi harga TV dengan perkiraan jam pakai untuk mendapatkan biaya per jam. Angka ini ikut masuk ke perhitungan tarif dan [modal buka usaha rental PS](/blog/usaha-rental-ps/modal-buka-usaha-rental-ps). TV murah yang cepat rusak bisa lebih mahal per jam dibanding TV yang sedikit lebih mahal tetapi awet.

## Penempatan TV di Bilik

- Pasang di dinding atau meja kokoh setinggi mata saat duduk.
- Beri jarak dari dinding untuk sirkulasi udara.
- Hindari pantulan cahaya lampu atau jendela.
- Sembunyikan kabel dan stop kontak dari jangkauan pelanggan.

Tata letak bilik yang nyaman dibahas di [desain ruangan rental PS](/artikel/desain-ruangan-rental-ps).

## Rangkuman

- Ukuran menyesuaikan jarak duduk; 40–43 inci paling umum.
- Mode game dan input lag rendah penting untuk game kompetitif.
- Pilih jenis TV dengan memikirkan cara kontrol otomatisnya sejak awal.
- Hitung biaya TV per jam, bukan hanya harga beli.

## Membeli TV Bekas untuk Rental

TV bekas bisa menekan modal, tetapi periksa dengan teliti sebelum membeli:

- Nyalakan minimal setengah jam dan perhatikan apakah ada garis, titik mati, atau warna pudar.
- Coba semua port HDMI dengan konsol, bukan hanya satu.
- Cek apakah remote asli masih ada dan semua tombol berfungsi.
- Tanyakan jenis sistem TV bila berencana mengontrolnya otomatis.
- Minta garansi toko, walau hanya beberapa hari.

## Semua Jenis TV Bisa Dikontrol NEXBILL

NEXBILL mengontrol Android TV/Google TV lewat aplikasi NEXBILL TV, TV Samsung dan LG lewat WiFi, dan TV lain lewat smart plug, dengan jalur cadangan otomatis. Lihat [TV mati-nyala otomatis](/kontrol-tv-otomatis).
`.trim(),
    faq: [
      { q: "Ukuran TV berapa yang paling cocok untuk rental PS?", a: "Untuk bilik standar dengan jarak duduk 1,5–2 meter, 40–43 inci paling umum. Bilik sempit cukup 32 inci." },
      { q: "Apakah wajib Android TV?", a: "Tidak wajib. Android TV memudahkan kontrol lewat aplikasi, tetapi smart TV Samsung/LG bisa dikontrol lewat WiFi dan TV biasa lewat smart plug." },
      { q: "PS5 perlu TV 4K?", a: "Tidak wajib, tetapi 4K memberi pengalaman terbaik untuk PS5 dan cocok untuk unit premium atau ruang VIP." },
      { q: "Bagaimana mencegah pelanggan mengubah pengaturan TV?", a: "Kunci menu dengan PIN bila didukung, simpan remote di kasir, dan sembunyikan tombol fisik serta kabel dari jangkauan pelanggan." },
    ],
  },
  {
    slug: "perawatan-ps-rental",
    topic: "perangkat",
    title: "Perawatan PS untuk Rental: Jadwal Bersih Debu, Stik, dan Tanda Perlu Servis",
    metaTitle: "Perawatan PS untuk Rental: Jadwal Bersih, Stik & Tanda Servis",
    description: "Panduan perawatan PS4 dan PS5 untuk rental: jadwal harian sampai bulanan, membersihkan debu, merawat stik, mencegah overheat, dan tanda konsol harus segera diservis.",
    keywords: ["perawatan PS rental", "cara merawat PS4 rental", "perawatan stik PS", "PS overheat rental"],
    publishedAt: "2026-12-10",
    related: ["tv-untuk-rental-ps", "sop-rental-ps", "desain-ruangan-rental-ps", "laporan-keuangan-rental-ps"],
    body: `
## Konsol Rental Bekerja Jauh Lebih Keras

PS di rumah mungkin menyala dua jam sehari. PS di rental bisa menyala dua belas jam atau lebih, setiap hari, dipegang banyak orang. Debu lebih cepat menumpuk, stik lebih cepat aus, dan panas lebih sering terjadi. Tanpa perawatan rutin, unit rusak di saat paling ramai — dan setiap hari unit rusak adalah pendapatan yang hilang.

Kabar baiknya, sebagian besar kerusakan bisa dicegah dengan jadwal sederhana.

## Jadwal Perawatan Harian

Dilakukan penjaga saat buka atau tutup toko:

- **Lap stik** dengan kain mikrofiber kering atau sedikit lembap. Jangan menyemprot cairan langsung ke stik.
- **Cek semua stik menyala dan terisi**. Isi daya stik cadangan.
- **Pastikan ventilasi konsol tidak tertutup** tas, jaket, atau barang pelanggan.
- **Cek kabel HDMI dan daya** tidak tertekuk atau terinjak.
- **Matikan konsol dengan benar** saat tutup toko, bukan dengan mencabut listrik.

## Jadwal Mingguan

- **Bersihkan debu di lubang ventilasi** konsol dengan kuas lembut atau blower tangan. Lakukan saat konsol mati dan dingin.
- **Bersihkan meja dan area di sekitar konsol**; debu lantai cepat terhisap kipas.
- **Cek analog stik**: apakah ada drift (karakter bergerak sendiri)?
- **Cek port HDMI dan USB** apakah longgar.
- **Restart dan perbarui sistem** di luar jam operasional bila ada pembaruan.

## Jadwal Bulanan atau Per Beberapa Bulan

- **Pembersihan bagian dalam** oleh teknisi atau orang yang berpengalaman, terutama untuk unit yang sering panas.
- **Penggantian thermal paste** sesuai saran teknisi untuk unit yang sudah lama dipakai berat.
- **Cek ruang penyimpanan** dan hapus data yang tidak perlu agar konsol tidak lambat.
- **Inventaris stik dan kabel**: catat yang sudah aus dan siapkan pengganti.

Pembongkaran konsol bisa memengaruhi garansi. Untuk unit yang masih bergaransi, gunakan layanan resmi.

## Mencegah Overheat

Panas adalah musuh utama konsol rental. Cara mencegahnya:

1. **Beri jarak minimal beberapa sentimeter** di sekitar ventilasi konsol.
2. **Jangan menaruh konsol di dalam lemari tertutup** tanpa aliran udara.
3. **Jaga suhu ruangan**; kipas angin atau AC membantu banyak, terutama di siang hari.
4. **Letakkan konsol sesuai posisi yang dianjurkan pabrik** dengan dudukan yang stabil.
5. **Bersihkan debu rutin**, karena debu menghambat kipas.

Tanda konsol terlalu panas: kipas sangat bising, konsol mati sendiri, atau muncul peringatan suhu di layar.

## Merawat Stik Agar Awet

Stik adalah komponen yang paling cepat rusak di rental.

- **Siapkan stik cadangan**, minimal satu untuk setiap beberapa unit.
- **Isi daya dengan charger yang sesuai** dan jangan biarkan stik terus tercolok saat dipakai bila tidak perlu.
- **Simpan stik di tempat yang tidak jatuh** saat tidak dipakai.
- **Pasang pelindung analog (thumb grip)** untuk mengurangi aus.
- **Catat stik yang mulai drift** dan segera ganti atau servis.
- **Tegaskan aturan** soal stik yang dibanting atau dirusak; tulis di [peraturan untuk pelanggan](/artikel/peraturan-rental-ps).

## Tanda Konsol Harus Segera Diservis

- Kipas berbunyi sangat keras atau berisik tidak normal.
- Konsol mati sendiri di tengah permainan.
- Gambar putus-putus atau tidak muncul padahal kabel HDMI baik.
- Game sering crash atau loading sangat lama.
- Ada bau terbakar.

Begitu muncul tanda ini, **hentikan pemakaian unit** dan tandai sebagai unit dalam perbaikan di sistem billing, agar kasir tidak menerima pelanggan di unit itu.

## Catat Biaya Perawatan

Biaya stik pengganti, servis, kabel, dan thermal paste adalah biaya operasional nyata. Catat setiap pengeluaran agar laba yang terlihat di laporan adalah laba sebenarnya. Caranya dibahas di [laporan keuangan rental PS](/artikel/laporan-keuangan-rental-ps). Dengan catatan ini Anda juga tahu unit mana yang paling sering rusak dan sebaiknya diganti.

## Checklist Perawatan untuk Ditempel

- Harian: lap stik, cek daya stik, ventilasi bebas, kabel aman, matikan dengan benar.
- Mingguan: bersihkan debu ventilasi, cek drift analog, cek port, pembaruan sistem.
- Bulanan: cek suhu dan kebisingan, inventaris stik dan kabel, jadwalkan servis bila perlu.

Gabungkan checklist ini ke dalam [SOP rental PS](/artikel/sop-rental-ps) supaya menjadi kebiasaan penjaga, bukan tugas yang diingat-ingat.

## Peralatan Perawatan yang Perlu Ada di Outlet

- Kain mikrofiber beberapa lembar.
- Kuas lembut dan blower tangan untuk debu ventilasi.
- Obeng kecil yang sesuai, bila ada teknisi yang terbiasa membongkar.
- Kabel HDMI, kabel daya, dan kabel pengisi stik cadangan.
- Thumb grip cadangan untuk analog stik.
- Buku atau lembar catatan kerusakan per unit.

## Siapa yang Bertanggung Jawab?

Tunjuk satu orang sebagai penanggung jawab perawatan di setiap shift. Tanpa penanggung jawab, tugas perawatan mudah saling lempar. Buat lembar ceklis sederhana yang diparaf setiap hari, dan tinjau mingguan. Penjaga yang merawat unit dengan baik bisa diberi apresiasi — unit yang jarang rusak berarti pendapatan yang tidak hilang.

## Pengeluaran Perawatan di NEXBILL

Di NEXBILL, biaya servis dan stik pengganti bisa dicatat sebagai pengeluaran, sementara konsol dan TV bisa dicatat sebagai aset dengan penyusutan di paket Pro. Lihat [fitur lengkap](/fitur).
`.trim(),
    faq: [
      { q: "Seberapa sering PS rental harus dibersihkan?", a: "Bagian luar dan ventilasi setiap minggu; pembersihan bagian dalam beberapa bulan sekali tergantung debu dan intensitas pemakaian." },
      { q: "Bagaimana mengatasi stik drift?", a: "Bersihkan dan cek di stik lain. Bila tetap drift, servis atau ganti komponen analog. Siapkan stik cadangan agar unit tetap jalan." },
      { q: "Apakah aman mematikan PS dengan mencabut listrik?", a: "Tidak. Matikan lewat menu sistem agar data tersimpan dengan benar." },
      { q: "Berapa stik cadangan yang perlu disiapkan?", a: "Sebagai patokan, satu stik cadangan untuk setiap beberapa unit, ditambah lagi bila outlet sering penuh." },
    ],
  },
  {
    slug: "internet-wifi-rental-ps",
    topic: "perangkat",
    title: "Internet dan WiFi untuk Rental PS: Berapa Mbps dan Cara Mengatur Jaringan",
    metaTitle: "Internet & WiFi Rental PS: Berapa Mbps & Cara Atur Jaringan",
    description: "Kebutuhan internet rental PS: berapa Mbps untuk game online dan billing, kabel LAN vs WiFi, memisahkan jaringan pelanggan, mengunci IP TV, dan menyiapkan cadangan koneksi.",
    keywords: ["internet rental PS", "WiFi rental PS", "berapa Mbps untuk rental PS", "jaringan rental PS"],
    publishedAt: "2026-12-09",
    related: ["billing-ps-offline-vs-online", "tv-mati-otomatis-rental-ps", "smart-plug-rental-ps", "sop-rental-ps"],
    body: `
## Kenapa Internet Penting untuk Rental PS?

Dulu rental PS bisa jalan tanpa internet. Sekarang internet dipakai untuk banyak hal sekaligus:

- **Game online** seperti mode pertandingan daring.
- **Pembaruan game dan sistem** yang ukurannya bisa puluhan gigabyte.
- **Sistem billing online**, pembayaran QRIS, dan booking online.
- **Kontrol TV otomatis** lewat aplikasi atau WiFi.
- **WiFi untuk pelanggan** yang menunggu.

Semuanya berbagi satu koneksi. Kalau tidak diatur, satu unduhan besar bisa membuat game online di unit lain tersendat dan billing terlambat merespons.

## Berapa Mbps yang Dibutuhkan?

Tidak ada angka pasti karena bergantung pada jumlah unit, jumlah yang main online bersamaan, dan kebiasaan unduh. Sebagai cara berpikir:

- **Billing dan kontrol TV** hanya mengirim data kecil. Yang penting **stabil**, bukan cepat.
- **Game online** juga relatif kecil per unit, tetapi sangat sensitif terhadap **ping dan stabilitas**.
- **Unduhan pembaruan** adalah pemakai terbesar. Jadwalkan di luar jam operasional.

Mulailah dari paket yang cukup untuk jumlah unit Anda, lalu ukur di jam ramai. Bila game online sering lag saat ramai, baru naikkan kecepatan atau pisahkan jaringan. Pilih penyedia dengan gangguan paling jarang di daerah Anda — tanyakan ke usaha sekitar yang sudah memakainya.

## Kabel LAN atau WiFi?

### Kabel LAN untuk konsol

Bila memungkinkan, sambungkan konsol dengan kabel LAN. Koneksi kabel lebih stabil, ping lebih rendah, dan tidak terganggu oleh banyaknya perangkat WiFi pelanggan. Untuk unit yang sering dipakai game online kompetitif, kabel sangat dianjurkan.

### WiFi untuk TV, smart plug, dan perangkat kasir

TV, smart plug, dan HP kasir umumnya memakai WiFi. Pastikan sinyal kuat di setiap bilik. Untuk ruangan luas atau bersekat, tambahkan access point atau sistem mesh.

## Pisahkan Jaringan Operasional dan Pelanggan

Ini langkah yang paling sering dilupakan tetapi paling berpengaruh:

1. **Jaringan operasional**: konsol, TV, smart plug, perangkat kasir. Kata sandi hanya diketahui pemilik dan penjaga.
2. **Jaringan tamu**: untuk HP pelanggan. Banyak router menyediakan fitur guest network.

Manfaatnya: pelanggan tidak bisa mengakses perangkat operasional, dan unduhan pelanggan tidak mengganggu billing serta kontrol TV. Bila router mendukung pembatasan kecepatan, batasi jaringan tamu.

## Kunci IP Perangkat di Router

TV yang dikontrol lewat jaringan dan smart plug dikenali dari alamat IP. Bila IP berubah setelah router restart, perintah billing bisa salah alamat atau gagal. Solusinya:

1. Buka pengaturan router, cari menu DHCP reservation atau static lease.
2. Daftarkan setiap TV dan smart plug dengan IP tetap.
3. Beri nama perangkat sesuai unit, misalnya TV-PS4-03.
4. Catat daftar IP di tempat aman.

Langkah ini sangat membantu kestabilan [TV mati otomatis](/artikel/tv-mati-otomatis-rental-ps).

## Menyiapkan Cadangan Koneksi

Internet bisa putus kapan saja. Siapkan:

- **Modem atau HP cadangan** dengan kuota untuk perangkat kasir saat internet utama putus.
- **Sistem billing dengan mode offline** agar sesi tetap berjalan dan layar tetap terkunci tepat waktu. Lihat [billing offline vs online](/artikel/billing-ps-offline-vs-online).
- **UPS kecil untuk router dan modem** supaya listrik berkedip tidak memutus koneksi.

## Jadwal Pembaruan Game dan Sistem

Pembaruan besar di jam ramai membuat unit tidak bisa dipakai dan koneksi penuh. Atur:

- Pembaruan otomatis hanya di luar jam operasional, atau
- Satu jadwal pembaruan rutin, misalnya pagi sebelum buka.

Masukkan jadwal ini ke [SOP rental PS](/artikel/sop-rental-ps).

## Keamanan Jaringan

- Ganti kata sandi bawaan router.
- Gunakan enkripsi WPA2 atau lebih baru.
- Ganti kata sandi WiFi tamu secara berkala.
- Jangan tempel kata sandi jaringan operasional di dinding.
- Matikan fitur WPS bila tidak dipakai.

## Checklist Jaringan Outlet

- Paket internet stabil dari penyedia dengan gangguan paling jarang di daerah Anda.
- Konsol memakai kabel LAN bila memungkinkan.
- Sinyal WiFi kuat di setiap bilik.
- Jaringan operasional dan tamu terpisah.
- IP TV dan smart plug dikunci di router.
- Cadangan koneksi dan UPS untuk router.
- Pembaruan dijadwalkan di luar jam ramai.

## Tata Letak Router dan Access Point

Letakkan router di tengah ruangan dan di posisi tinggi, bukan di sudut lantai di balik meja kasir. Dinding beton, lemari besi, dan akuarium meredam sinyal. Bila bilik dipisah sekat tebal, satu router tidak akan cukup — tambahkan access point yang terhubung dengan kabel ke router utama agar kecepatannya tidak terbagi. Simpan router di tempat terkunci atau tinggi agar tidak dicabut atau di-reset pelanggan.

## Cara Mengecek Kualitas Koneksi Sendiri

1. Ukur kecepatan dan ping di jam sepi dan jam ramai dengan aplikasi uji kecepatan, lalu catat hasilnya.
2. Bandingkan hasil kabel LAN dan WiFi di bilik terjauh.
3. Perhatikan apakah ping melonjak saat ada unduhan besar.
4. Catat setiap gangguan dari penyedia (tanggal dan lamanya). Data ini berguna saat memutuskan ganti penyedia atau menambah koneksi cadangan.

## NEXBILL Tetap Jalan Saat Internet Putus

NEXBILL punya mode offline: sesi tetap berjalan dan layar terkunci tepat waktu saat internet putus, lalu tersinkron saat online. Lihat [fitur lengkap](/fitur).
`.trim(),
    faq: [
      { q: "Berapa Mbps internet untuk rental PS 10 unit?", a: "Tergantung berapa unit yang main online bersamaan dan kebiasaan unduh. Billing dan kontrol TV butuh koneksi stabil, bukan cepat. Ukur di jam ramai lalu sesuaikan." },
      { q: "Lebih baik kabel LAN atau WiFi untuk PS?", a: "Kabel LAN lebih stabil dan ping lebih rendah, sangat dianjurkan untuk game online kompetitif." },
      { q: "Perlukah memisahkan WiFi pelanggan?", a: "Sangat perlu. Jaringan tamu mencegah pelanggan mengakses perangkat operasional dan menjaga koneksi billing tetap lancar." },
      { q: "Kenapa kontrol TV sering gagal setelah router restart?", a: "Kemungkinan IP TV berubah. Kunci IP setiap TV dan smart plug di router dengan DHCP reservation." },
    ],
  },
];
