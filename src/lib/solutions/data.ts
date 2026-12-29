import { DEFAULT_PRICING } from "@/lib/subscription/pricing";

/**
 * Halaman solusi per kebutuhan (/solusi/<slug>, G13 2026-12-29). Tiap halaman menjawab situasi yang
 * BERBEDA — bukan salinan halaman pilar dengan kata kunci diganti (dijaga data.test.ts).
 * Fakta produk hanya dari fitur yang sudah ada (lib/help/content, lib/subscription/plan-matrix.ts).
 * Halaman warnet/PC gaming sengaja belum dibuat sampai NEXBILL PC Agent dirilis untuk umum.
 */
export interface Solution {
  slug: string;
  /** Nama pendek untuk menu, kartu, dan tautan. */
  name: string;
  metaTitle: string;
  description: string;
  h1: string;
  lede: string;
  /** Ringkasan di kartu hub. */
  card: string;
  situation: { title: string; items: { title: string; desc: string }[] };
  /** Sehari di outlet: alur kerja konkret. */
  flow: { title: string; steps: { title: string; desc: string }[] };
  plan: { title: string; text: string; points: string[] };
  /** Kapan NEXBILL kurang cocok / batasannya — ditulis apa adanya. */
  limits: string[];
  faq: { q: string; a: string }[];
  related: { label: string; href: string }[];
}

const P = DEFAULT_PRICING;
const rp = (n: number) => `Rp${n.toLocaleString("id-ID")}`;
const starter = (units: number) => rp(Math.max(units, P.starterMinUnits) * P.starterPerUnit);
/** Mulai jumlah unit ini, Pro (flat) lebih murah daripada Starter (per unit). */
export const PRO_CHEAPER_FROM = Math.floor(P.proFlat / P.starterPerUnit) + 1;

export const solutionPath = (slug: string) => `/solusi/${slug}`;

export const SOLUTIONS: Solution[] = [
  {
    slug: "rental-ps-rumahan",
    name: "Rental PS rumahan & kecil",
    metaTitle: "Aplikasi untuk Rental PS Rumahan & Kecil",
    description: "Punya 2–8 unit PS di rumah? Jalankan timer, tagihan, dan TV otomatis dari HP Android, tanpa komputer kasir. Coba gratis 30 hari.",
    h1: "Rental PS di rumah, dijaga sambil mengerjakan hal lain",
    lede: "Cocok untuk 2–8 unit yang dijaga sendiri atau bergantian dengan keluarga. HP Android Anda jadi kasirnya: mulai sesi, terima bayaran, dan lihat pemasukan hari itu tanpa membeli komputer.",
    card: "2–8 unit, dijaga sendiri, kasir cukup dari HP.",
    situation: {
      title: "Yang biasanya merepotkan di rental rumahan",
      items: [
        { title: "Harus ingat jam selesai tiap anak", desc: "Mencatat jam di kertas lalu bolak-balik mengecek. Begitu Anda ke dapur atau melayani warung, waktu main lewat tanpa tertagih." },
        { title: "Uang rental tercampur uang rumah", desc: "Pemasukan masuk ke dompet yang sama dengan belanja harian, jadi sulit tahu rentalnya untung atau tidak." },
        { title: "Yang menjaga berganti-ganti", desc: "Pagi istri, sore anak, malam Anda. Tarif dan catatannya berbeda-beda tergantung siapa yang jaga." },
        { title: "Tempat dan modal terbatas", desc: "Meja kasir, komputer, dan printer terasa berlebihan untuk beberapa unit." },
      ],
    },
    flow: {
      title: "Sehari di rental rumahan dengan NEXBILL",
      steps: [
        { title: "Buka dari HP", desc: "Buka shift dan isi uang kembalian awal. Mulai dari sini uang rental terpisah dari uang rumah." },
        { title: "Ada yang main, tekan Mulai", desc: "Pilih unit dan paketnya. Dengan aplikasi NEXBILL TV di Android TV, layar pindah ke konsol saat sesi mulai." },
        { title: "Tinggalkan saja", desc: "Peringatan sisa waktu muncul di TV dan layar terkunci saat waktu habis. Notifikasi masuk ke HP walau aplikasinya ditutup." },
        { title: "Tutup hari itu", desc: "Hitung uang di laci, sistem mencocokkannya dengan catatan. Pemasukan sewa dan jajanan terlihat terpisah." },
      ],
    },
    plan: {
      title: "Paket yang pas: Starter",
      text: `Starter ${rp(P.starterPerUnit)} per unit per bulan dengan tagihan minimal ${P.starterMinUnits} unit. Jadi untuk 2 sampai ${P.starterMinUnits} unit biayanya sama, ${starter(1)} per bulan; 8 unit ${starter(8)} per bulan.`,
      points: ["Timer, kasir jajanan, booking online, dan member sudah termasuk", "Pencatatan pengeluaran dan laba rugi ringkas sudah termasuk", "Struk bisa lewat printer Bluetooth dari HP", "Tidak wajib membeli alat bila TV-nya Android TV"],
    },
    limits: [
      "Dengan 1–2 unit yang hanya ramai akhir pekan, buku tulis mungkin masih cukup. Coba gratis dulu, lalu bandingkan waktu yang dihemat.",
      "TV biasa (bukan smart TV yang didukung) perlu smart plug supaya bisa mati sendiri, dan smart plug baru bisa dipakai setelah berlangganan.",
    ],
    faq: [
      { q: "Saya hanya punya 3 unit. Bayarnya berapa?", a: `Tagihan minimal Starter adalah ${P.starterMinUnits} unit, jadi ${starter(3)} per bulan. Anda bisa menambah sampai ${P.starterMinUnits} unit tanpa biaya tambahan.` },
      { q: "Apakah perlu WiFi yang kencang?", a: "Tidak perlu kencang, tetapi perlu internet untuk sinkron. Saat internet putus, Mode Offline membuat sesi tetap bisa dimulai dan diakhiri, lalu datanya terkirim saat internet kembali." },
      { q: "Keluarga yang ikut menjaga perlu akun sendiri?", a: "Sebaiknya ya. Dengan akun masing-masing, transaksi tercatat atas nama penjaganya dan mereka hanya melihat menu yang Anda izinkan." },
    ],
    related: [
      { label: "Panduan usaha rental PS di rumah dan desa", href: "/blog/usaha-rental-ps/usaha-rental-ps-di-rumah-dan-desa" },
      { label: "Hitung modal membuka rental PS", href: "/blog/usaha-rental-ps/modal-buka-usaha-rental-ps" },
    ],
  },
  {
    slug: "rental-ps-banyak-unit",
    name: "Rental PS banyak unit & kasir bergantian",
    metaTitle: "Sistem Kasir Rental PS Banyak Unit",
    description: "Untuk rental 10 unit ke atas dengan beberapa kasir: papan lobi, hak akses per staf, serah terima shift, dan QR pesanan di tiap bilik.",
    h1: "Belasan sampai puluhan unit, beberapa kasir, satu catatan",
    lede: "Saat unit bertambah, masalahnya bukan lagi menghitung waktu, tetapi mengatur antrean, pergantian kasir, dan uang yang berpindah tangan. NEXBILL mencatat ketiganya atas nama orang yang mengerjakannya.",
    card: "10+ unit, ada shift kasir, pelanggan antre.",
    situation: {
      title: "Yang mulai terasa di atas 10 unit",
      items: [
        { title: "Antrean tidak jelas", desc: "Pelanggan bertanya berkali-kali unit mana yang kosong dan kapan giliran mereka." },
        { title: "Selisih kas tanpa pemilik", desc: "Dua kasir memakai satu laci. Ketika uang kurang, tidak ada yang tahu terjadi di jam siapa." },
        { title: "Kasir meninggalkan meja", desc: "Mengantar mi instan, menyalakan TV, menerima tambah waktu. Di jam ramai, meja kasir justru kosong." },
        { title: "Pemilik tidak di tempat", desc: "Kabar dari outlet hanya lewat chat, dan baru lengkap setelah tutup buku." },
      ],
    },
    flow: {
      title: "Alur di jam ramai",
      steps: [
        { title: "Lobi melihat sendiri", desc: "Papan Lobi di TV atau monitor menampilkan unit yang kosong dan sisa waktu unit yang terisi, diperbarui langsung." },
        { title: "Pelanggan memesan dari bilik", desc: "QR di tiap bilik dipakai untuk memesan makanan atau minta tambah waktu. Kasir tinggal menyetujui dari layar." },
        { title: "Kasir berganti dengan hitungan", desc: "Kasir lama menghitung uang per pecahan dan menutup shift; kasir berikutnya membuka shift baru. Selisih menempel pada shift yang bersangkutan." },
        { title: "Pemilik memantau dari luar", desc: "Omzet, unit yang jalan, dan pembatalan transaksi terlihat dari HP, lengkap dengan nama stafnya." },
      ],
    },
    plan: {
      title: `Hitung dulu: Starter atau Pro?`,
      text: `Starter dihitung per unit, Pro tarif tetap ${rp(P.proFlat)} per outlet. Dari sisi harga saja, Pro baru lebih murah mulai ${PRO_CHEAPER_FROM} unit. Di bawah itu, pilih Pro bila Anda memerlukan fiturnya.`,
      points: [`15 unit Starter: ${starter(15)} per bulan`, `25 unit Starter: ${starter(25)} per bulan`, `Pro: ${rp(P.proFlat)} per bulan, unit tidak dibatasi`, "Hanya di Pro: deteksi shift berisiko, pembukuan lengkap, aset & penyusutan, dan multi-cabang"],
    },
    limits: [
      "Kontrol TV massal perlu jaringan WiFi yang stabil di seluruh ruangan. Rapikan jaringan dulu sebelum memasang belasan TV.",
      "Sistem mencatat siapa mengerjakan apa, tetapi tetap perlu aturan Anda sendiri: satu akun untuk satu orang dan uang dihitung setiap ganti shift.",
    ],
    faq: [
      { q: "Memindahkan 20 unit sekaligus apakah harus tutup toko?", a: "Tidak. Pasang beberapa unit dulu selama masa coba, jalankan berdampingan dengan cara lama, lalu tambahkan sisanya setelah kasir terbiasa. Tim NEXBILL membantu setup dari jauh." },
      { q: "Bisakah kasir dilarang membatalkan transaksi?", a: "Bisa. Hak akses diatur per staf, dan setiap pembatalan tercatat atas nama yang melakukannya." },
      { q: "Pelanggan pindah unit di tengah sesi, bagaimana?", a: "Sesi bisa dipindah ke unit lain tanpa membuat tagihan baru, jadi waktu dan pesanannya ikut berpindah." },
    ],
    related: [
      { label: "Kelola lebih dari satu cabang", href: "/sistem-rental-ps" },
      { label: "Mencegah kecurangan karyawan", href: "/artikel/kecurangan-karyawan-rental-ps" },
    ],
  },
  {
    slug: "rental-ps3-ps4-ps5",
    name: "Rental campuran PS3, PS4 & PS5",
    metaTitle: "Billing Rental PS3, PS4 & PS5 Beda Tarif",
    description: "PS3, PS4, dan PS5 di satu rental dengan tarif dan TV berbeda? Atur harga per unit, paket per konsol, dan cara mematikan tiap jenis TV.",
    h1: "PS3, PS4, dan PS5 dalam satu rental, tarifnya tidak tertukar",
    lede: "Outlet yang tumbuh bertahap jarang punya konsol dan TV yang seragam. NEXBILL menyimpan jenis konsol, TV, dan tarif di tiap unit, jadi kasir tidak perlu menghafal harganya.",
    card: "Konsol dan TV campur, tarif beda-beda.",
    situation: {
      title: "Repotnya konsol campuran",
      items: [
        { title: "Tarif salah pasang", desc: "Bilik PS5 tertagih harga PS4 karena kasir baru belum hafal. Selisihnya kecil per sesi, tetapi berulang." },
        { title: "Paket berlaku di konsol yang salah", desc: "Promo tiga jam untuk PS4 ikut dipakai di PS5." },
        { title: "TV-nya beda generasi", desc: "Ada TV tabung untuk PS3, Android TV untuk PS5. Satu cara kontrol tidak cukup untuk semuanya." },
        { title: "Sulit menilai konsol mana yang layak ditambah", desc: "Rasanya PS5 paling ramai, tetapi tidak ada catatan pemakaian per unit untuk memastikannya." },
      ],
    },
    flow: {
      title: "Cara mengaturnya",
      steps: [
        { title: "Daftarkan tiap unit", desc: "Beri nama (misalnya PS5 Bilik 1), pilih jenis konsol, jenis TV, dan tarif per jamnya." },
        { title: "Buat paket per konsol", desc: "Paket bisa dibatasi untuk PS3, PS4, atau PS5 saja, sehingga tidak muncul di konsol lain." },
        { title: "Pilih kontrol sesuai TV", desc: "Android TV memakai aplikasi NEXBILL TV. TV Samsung dan LG lewat WiFi dengan NexbillAgent. TV tabung dan TV digital biasa memakai smart plug." },
        { title: "Bandingkan setelah sebulan", desc: "Lihat pendapatan tiap unit sebelum memutuskan menambah PS5 atau mempertahankan PS3." },
      ],
    },
    plan: {
      title: "Harga langganan sama untuk semua konsol",
      text: `Starter menghitung jumlah unit, bukan jenisnya: unit PS3 maupun PS5 sama-sama ${rp(P.starterPerUnit)} per bulan. Campuran 4 PS3, 6 PS4, dan 2 PS5 berarti 12 unit, ${starter(12)} per bulan.`,
      points: ["Tarif per jam berbeda di tiap unit", "Paket harga tetap per jenis konsol", "Cara kontrol TV boleh dicampur dalam satu outlet", "Tarif happy hour, malam, dan akhir pekan otomatis"],
    },
    limits: [
      "Smart plug memutus listrik. Untuk konsol, pasang smart plug pada TV-nya saja supaya konsol tidak mati mendadak saat menyimpan data.",
      "Kontrol lewat WiFi untuk TV VIDAA dan Coocaa sudah tersedia, tetapi belum teruji di outlet. Uji dulu di satu TV selama masa coba.",
    ],
    faq: [
      { q: "PS2 atau konsol lain bisa dicatat?", a: "Jenis konsol yang tersedia mulai dari PS2 sampai PS5. Timer dan tagihannya bekerja sama, karena yang dikontrol adalah TV-nya." },
      { q: "Kalau unit PS4 diganti PS5, riwayatnya hilang?", a: "Tidak perlu. Tambahkan PS5 sebagai unit baru dan nonaktifkan yang lama, sehingga catatan lama tetap utuh untuk perbandingan." },
      { q: "TV saya tidak ada di daftar. Bagaimana mengeceknya?", a: "Kirim merek dan tipe TV lewat WhatsApp. Kami bantu cek caranya sebelum Anda membeli alat apa pun." },
    ],
    related: [
      { label: "Cara kontrol tiap jenis TV", href: "/kontrol-tv-otomatis" },
      { label: "Harga sewa PS4 dibanding PS5", href: "/blog/billing-dan-operasional/harga-sewa-ps4-vs-ps5" },
    ],
  },
  {
    slug: "sewa-ps-bawa-pulang",
    name: "Sewa PS dibawa pulang",
    metaTitle: "Aplikasi Sewa PS Harian Dibawa Pulang",
    description: "Kelola sewa PS harian yang dibawa pulang: jadwal booking, jaminan, data penyewa, denda telat, dan cek kelengkapan saat barang kembali.",
    h1: "Sewa PS dibawa pulang tanpa was-was barangnya",
    lede: "Menyewakan konsol ke rumah pelanggan bukan soal menit, tetapi soal barang: siapa yang membawa, kapan kembali, dan lengkap atau tidak. Modul Home Rental NEXBILL mencatat dari pemesanan sampai pengembalian.",
    card: "Harian atau mingguan, pakai jaminan & denda.",
    situation: {
      title: "Risiko sewa bawa pulang",
      items: [
        { title: "Konsol dijanjikan dua kali", desc: "Pesanan lewat chat di akhir pekan bertabrakan karena jadwalnya hanya diingat." },
        { title: "Kembali tidak lengkap", desc: "Kabel HDMI atau satu stik tertinggal, dan baru ketahuan saat penyewa berikutnya datang." },
        { title: "Telat tanpa denda", desc: "Aturannya ada, tetapi sungkan menagih karena tidak tertulis di struk." },
        { title: "Uang jaminan terpakai", desc: "Jaminan tercampur dengan pendapatan, lalu repot saat harus dikembalikan." },
      ],
    },
    flow: {
      title: "Dari pesan sampai kembali",
      steps: [
        { title: "Catat pesanan di kalender", desc: "Pilih penyewa, barang atau paket (misalnya PS4 + TV), dan tanggalnya. Klik tanggal untuk melihat semua pesanan hari itu." },
        { title: "Serah terima", desc: "Pilih barang fisik berdasarkan kodenya, cek kelengkapan, lalu terima pembayaran dan jaminan. Aturan sewa tercetak di struk." },
        { title: "Barang kembali", desc: "Daftar kelengkapan wajib dicentang. Denda telat dihitung otomatis dan biaya kerusakan dipotong dari jaminan lebih dulu." },
        { title: "Nilai penyewanya", desc: "Bintang dan catatan tersimpan. Pesanan dari penyewa berisiko tinggi harus Anda setujui dulu." },
      ],
    },
    plan: {
      title: "Sudah termasuk di Starter dan Pro",
      text: "Modul Home Rental tersedia di semua paket dan bisa berjalan bersama rental di tempat. Tarifnya bisa diatur per 12 jam, harian, hari tambahan, dan mingguan.",
      points: ["Biaya antar-jemput tetap atau menurut jarak", "Jaminan dicatat terpisah dari pendapatan", "Tiap barang punya kode dan status sendiri", "Daftar hitam untuk penyewa bermasalah"],
    },
    limits: [
      "Pengingat otomatis ke penyewa (jadwal ambil dan jatuh tempo) belum tersedia. Saat ini Anda perlu mengingatkan sendiri lewat WhatsApp.",
      "Aplikasi mencatat dan menilai risiko, tetapi tidak melacak lokasi konsol dan bukan pengganti asuransi.",
      "Bila menu Home Rental belum terlihat di dashboard Anda, minta tim NEXBILL mengaktifkannya.",
    ],
    faq: [
      { q: "Data apa yang sebaiknya diminta dari penyewa?", a: "Modulnya menyediakan isian identitas, alamat, dan nomor WhatsApp, serta data orang tua untuk penyewa di bawah umur. Minta seperlunya dan jelaskan untuk apa datanya." },
      { q: "Bagaimana kalau biaya kerusakan melebihi jaminan?", a: "Jaminan dipotong lebih dulu, lalu sisanya ditagih sebagai pembayaran biasa dengan metode yang Anda pilih." },
      { q: "Bisa hanya memakai modul ini tanpa rental di tempat?", a: "Bisa dicoba. Selama 30 hari gratis, jalankan beberapa pesanan sungguhan untuk melihat apakah alurnya cocok dengan usaha Anda." },
    ],
    related: [
      { label: "Semua fitur NEXBILL", href: "/fitur" },
      { label: "Bandingkan paket", href: "/harga" },
    ],
  },
];

export const solutionBySlug = (slug: string) => SOLUTIONS.find((s) => s.slug === slug) ?? null;
