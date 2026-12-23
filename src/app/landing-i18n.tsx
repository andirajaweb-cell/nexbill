"use client";

// Client-side language switcher for the NEXBILL marketing site (homepage + /about). Deliberately
// NOT tied to routing (no /en, /ms, /th, /vi, /fil sub-paths) — picking a language just swaps the
// text shown at the current URL via React context + localStorage, per explicit choice over the
// route-per-language alternative (simpler to ship, no SEO benefit, which is an accepted trade-off
// here). Prices are NOT written in this file — the #harga section reads them live from
// /api/public/pricing (already converted per language by the market-risk system); this file only
// translates the copy around them.
//
// Translation quality note: EN is straightforward. MS/TH/VI/FIL were translated to be accurate
// and natural, but were not reviewed by native speakers — worth a spot-check pass before treating
// this as final, especially for idiom-heavy lines (the intro headline, hero note, FAQ answers).
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type Lang = "id" | "en" | "ms" | "th" | "vi" | "fil";

export const LANGUAGES: { code: Lang; label: string; short: string }[] = [
  { code: "id", label: "Bahasa Indonesia", short: "ID" },
  { code: "en", label: "English", short: "EN" },
  { code: "ms", label: "Bahasa Malaysia", short: "MY" },
  { code: "th", label: "ภาษาไทย", short: "TH" },
  { code: "vi", label: "Tiếng Việt", short: "VN" },
  { code: "fil", label: "Filipino", short: "PH" },
];

// Icons/emoji are language-agnostic — kept as flat arrays indexed by position instead of repeating
// them inside every language's copy of PAIN_POINTS/FEATURES.
// Extended from 3 -> 8 icons when 5 more pain points were added (rate errors, idle units, lost
// gear, deposit leaks, hidden profit) — order must stay in lockstep with each language's
// `solusi.points` array in LANDING_COPY below, since page.tsx indexes into this array positionally
// (PAIN_ICONS[i]), not by matching on the word/title text.
export const PAIN_ICONS = ["💸", "📺", "🕹️", "🧮", "💤", "🎮", "🔓", "🕵️"];
export const FEATURE_ICONS = ["⏱️", "🖥️", "🔌", "🧾", "📅", "💰", "👤", "🏬", "🔐"];

interface PainPoint { word: string; title: string; desc: string }
interface Feature { title: string; desc: string }
interface Faq { q: string; a: string }
interface Stat { num: string; label: string }

export interface LandingCopy {
  nav: { home: string; solusi: string; fitur: string; harga: string; faq: string; artikel: string; about: string; daftar: string; login: string; masuk: string; daftarAkun: string; produk: string; demo: string; mFitur: string; mTv: string; mBilling: string; mAplikasi: string; mSoftware: string; mSistem: string; mBlog: string; mCaraMulai: string };
  hero: { eyebrow: string; lede: string; cta: string };
  intro: {
    /** H1 halaman (SEO) — kata kunci utama, tampil kecil di atas headline intro. */
    h1: string;
    headlinePre: string; headlineHighlight: string; sub: string;
    ctaPrimary: string; ctaGhost: string; note: string;
    trustStrong: string; trustSuffix: string; mediaBadge: string; stats: Stat[];
    floatingUnits: { label: string; value: string };
    floatingBooking: { label: string; value: string };
    floatingRevenue: { label: string; value: string };
  };
  showcase: {
    kicker: string; title: string; sub: string;
    dashboardLabel: string; unitLabel: string; unitHint: string;
    quote: string; quoteAuthor: string;
    bookingLabel: string; screenshotHint: string;
    statNum: string; statLabel: string; kasirLabel: string; videoHint: string; laporanLabel: string;
  };
  solusi: { kicker: string; title: string; sub: string; points: PainPoint[] };
  fitur: { kicker: string; title: string; sub: string; catalogCta: string; catalogNote: string; gapCta: string; items: Feature[] };
  // Competitive-gap section (page.tsx, between #fitur and #harga) — features most generic PS
  // rental billing/POS software doesn't have. Deliberately does not name any competitor by name
  // (see docs/SEO-ARCHITECTURE.md §8 guardrails: no misleading/unsubstantiated claims) — every
  // item here is a real, already-shipped NEXBILL feature, framed generically against "kebanyakan
  // software billing rental PS" rather than any specific named product.
  // Sejak 2026-10-11: hanya fitur yang TIDAK tercantum di situs resmi 9 aplikasi billing rental PS lain
  // (dicek 10 Okt 2026, lihat dokumen SWOT). `note` wajib tampil — menjelaskan dasar perbandingannya.
  gap: { kicker: string; title: string; sub: string; items: Feature[]; colUs: string; colOthers: string; yes: string; notListed: string; note: string };
  // "Kasir tanpa PC" (2026-10): HP Android + printer Bluetooth + notifikasi + scan kamera.
  mobile: { kicker: string; title: string; sub: string; items: Feature[]; note: string; cta: string };
  // "Coba Demo" (2026-10): kredensial akun demo publik — lihat src/lib/demo-public.ts.
  // Mockup HP + Android/Google Play + "Bekerja dengan" (landing-showcase.tsx).
  appShowcase: import("./landing-showcase").ShowcaseCopy;
  demo: { kicker: string; title: string; sub: string; emailLabel: string; passwordLabel: string; cta: string; copy: string; copied: string; note: string; signup: string };
  // Ajakan ke Kalkulator Kebocoran (/kalkulator-kebocoran) — di bawah SOLUSI dan di footer.
  leak: { kicker: string; title: string; sub: string; items: Feature[]; cta: string; note: string; footerLabel: string };
  // Struktur harga 2026-10 (lihat src/lib/subscription/pricing.ts): dua kartu Starter (per unit,
  // minimal N unit) & Pro (flat per outlet), toggle bulanan/tahunan. Angka harga TIDAK ditulis di
  // sini — diambil live dari /api/public/pricing (fallback ke DEFAULT_PRICING di page.tsx).
  harga: {
    kicker: string; title: string; sub: string;
    monthly: string; annual: string; annualNote: string; perYear: string;
    trialNote: string; multiNote: string;
    starter: { plan: string; tagline: string; priceSuffix: string; minNote: string; feats: string[]; cta: string };
    pro: { badge: string; plan: string; tagline: string; priceSuffix: string; feats: string[]; cta: string };
    payLabel: string; payBadges: string[];
    addonTag: string; addonTitle: string; addonFromPrefix: string; addonPriceSuffix: string; addonDesc: string;
    compatNeedLabel: string; compatNeedText: string; compatSkipLabel: string; compatSkipText: string;
  };
  faq: { kicker: string; headline: string; sub: string; items: Faq[] };
  footer: { alamatLabel: string; teleponLabel: string; emailLabel: string; copyright: string; refundLabel: string; termsLabel: string; privacyLabel: string; followUs: string; deleteAccountLabel: string; colProduk: string; colSolusi: string; colSumber: string; colPerusahaan: string };
  // Kontak WhatsApp admin untuk berlangganan (whatsapp-contact.tsx, nomor di lib/site-config.ts).
  contact: { waLabel: string; ctaTitle: string; ctaSub: string; ctaButton: string; fab: string; message: string };
  cookieBanner: { message: string; accept: string; decline: string; policyLinkLabel: string };
  about: {
    heroTitle: string; heroLede: string; stats: Stat[];
    values: { num: string; title: string; desc: string }[];
    ctaTitle: string; ctaButton: string;
  };
  // Internal links to the SEO pillar pages under the homepage's "Pelajari NEXBILL Lebih Dalam"
  // section (see page.tsx). href is per-language since EN routes to the /en/* pillar pages while
  // MS/TH/VI/FIL (no translated pillar pages yet) route to the ID originals — see the comment on
  // each language's pillarLinks entry below.
  pillarLinks: { heading: string; items: { label: string; href: string }[] };
}

export const LANDING_COPY: Record<Lang, LandingCopy> = {
  id: {
    nav: { home: "Beranda", solusi: "Solusi", fitur: "Fitur", harga: "Harga", faq: "FAQ", artikel: "Artikel", about: "Tentang", daftar: "Daftar", login: "Login", masuk: "Masuk", daftarAkun: "Daftar Akun", produk: "Produk", demo: "Demo", mFitur: "Fitur lengkap", mTv: "Kontrol TV otomatis", mBilling: "Billing rental PS", mAplikasi: "Aplikasi rental PS", mSoftware: "Software rental PS", mSistem: "Sistem rental PS", mBlog: "Blog", mCaraMulai: "Cara mulai" },
    hero: {
      eyebrow: "⚡ All-in-One Rental Billing System untuk PlayStation",
      lede: "Satu sistem untuk kelola sewa PS Anda dari ujung ke ujung — kasir, kontrol unit otomatis, booking online, sampai laporan keuangan real-time.",
      cta: "Mulai Gratis",
    },
    intro: {
      h1: "Aplikasi Billing Rental PS & Kasir PlayStation",
      headlinePre: "Rental PS makin ramai. ",
      headlineHighlight: "Jangan biarkan uang & unit lepas kendali.",
      sub: "NEXBILL adalah pusat kontrol bisnis rental PlayStation Anda. Kelola billing, unit, booking online, member, deposit, hingga laporan laba secara otomatis dalam satu dashboard.",
      ctaPrimary: "Coba NEXBILL Gratis 30 Hari →",
      ctaGhost: "Lihat Cara Kerjanya",
      note: "Tanpa kartu kredit • Setup dibantu • Bisa berhenti kapan saja",
      trustStrong: "Pembukuan standar SAK EMKM",
      trustSuffix: "— dibangun dan dipakai setiap hari di outlet rental PS kami sendiri",
      mediaBadge: "Dashboard Real-Time",
      floatingUnits: { label: "UNIT AKTIF", value: "12" },
      floatingBooking: { label: "BOOKING", value: "19:00" },
      floatingRevenue: { label: "OMZET HARI INI", value: "Rp2.450.000" },
      stats: [
        { num: "Support", label: "Kompatibel Android TV, Samsung, LG, VIDAA, Coocaa & TV Analog" },
        { num: "Real-Time", label: "Pantau omzet & unit jalan dari HP" },
        { num: "Per Detik", label: "Tagihan dihitung otomatis, tanpa hitung manual" },
        { num: "24 Jam", label: "Sistem booking online mandiri" },
      ],
    },
    showcase: {
      kicker: "Lihat Langsung", title: "Semua fitur, satu tampilan",
      sub: "Geser untuk lihat cuplikan dashboard, video demo unit, dan cerita dari outlet yang sudah pakai NEXBILL.",
      dashboardLabel: "Dashboard Real-Time",
      unitLabel: "Kontrol Unit Otomatis", unitHint: "Drag untuk geser →",
      quote: "Sejak pakai NEXBILL, tutup shift cuma 5 menit — dulu bisa satu jam.", quoteAuthor: "— Outlet Gaming Corner, Jakarta",
      bookingLabel: "Booking Online 24 Jam", screenshotHint: "Ganti dengan screenshot",
      statNum: "Tanpa PC",
      statLabel: "Kontrol TV lewat HP Android, tanpa komputer kasir",
      kasirLabel: "Video Demo Kasir", videoHint: "Ganti dengan video",
      laporanLabel: "Laporan Keuangan Otomatis",
    },
    solusi: {
      kicker: "Kenapa Butuh Sistem Ini", title: "Masalah yang sering dialami pemilik rental PS",
      sub: "Bukan karena sepi pelanggan — kebanyakan kebocoran rental PS terjadi diam-diam di pencatatan shift harian.",
      points: [
        { word: "KAS BOCOR", title: "Kebocoran kas yang gak kelihatan", desc: "Selisih hitung durasi antar shift — dikali puluhan transaksi sehari, bisa jadi kebocoran jutaan rupiah sebulan tanpa disadari siapa pun." },
        { word: "UNIT KACAU", title: "Manajemen Unit PS/TV Berantakan", desc: "Tiap unit (PS4, PS5) punya kondisi berbeda. Tanpa pencatatan per unit, pelanggan gampang komplain karena salah dikasih unit." },
        { word: "TV MANUAL", title: "Matiin/Nyalain TV Masih Manual", desc: "Kasir harus jalan ke setiap unit untuk nyalain/matiin TV dan PS secara manual setiap sesi — buang waktu dan rawan lewat batas waktu." },
        { word: "TARIF SALAH", title: "Salah Hitung Tarif Sewa", desc: "Tarif per jam, paket hemat, dan harga member gampang ketuker kalau dihitung manual — pelanggan komplain atau outlet rugi karena kurang tagih." },
        { word: "UNIT NGANGGUR", title: "Unit Nganggur Tanpa Disadari", desc: "Konsol yang jarang disewa tetap kena biaya listrik & perawatan tanpa menghasilkan — tanpa data pemakaian per unit, sulit tahu mana yang perlu dipromosikan atau dijual." },
        { word: "BARANG RUSAK", title: "Stik & Aksesori Hilang atau Rusak", desc: "Stik, memory card, sampai kabel gampang raib atau rusak tanpa ketahuan siapa penyewa terakhir — outlet nombok beli baru tanpa ada yang bisa dimintai tanggung jawab." },
        { word: "DEPOSIT BOCOR", title: "Deposit Pelanggan Tidak Terkontrol", desc: "Deposit dicatat di kertas atau diingat-ingat kasir — gampang lupa dikembalikan, atau malah kepakai buat nutup kas yang bolong." },
        { word: "PROFIT SAMAR", title: "Pemilik Tidak Tahu Untung Sebenarnya", desc: "Omzet ramai bukan berarti untung — tanpa laporan biaya vs pemasukan yang rapi, pemilik baru sadar rugi pas sudah telat." },
      ],
    },
    fitur: {
      kicker: "Fitur Lengkap", title: "Semua yang dibutuhkan rental PS, dalam satu sistem",
      sub: "Bukan cuma kasir. Dua belas modul ini menutupi seluruh alur operasional outlet — dari sesi pertama pelanggan duduk, layar TV di tiap bilik, sampai laporan laba rugi akhir bulan.",
      catalogCta: "Lihat Katalog Fitur Lengkap", catalogNote: "18 kategori, 100+ fitur — bisa dicetak atau disimpan sebagai PDF.", gapCta: "Lihat 7 keunggulan yang belum ada di aplikasi lain",
      items: [
        { title: "Timer Sewa Presisi Detik", desc: "Tap start, sistem hitung durasi & tagihan otomatis sampai ke detik — akurat untuk tarif per jam, paket hemat, maupun harga member, tanpa stopwatch atau kalkulator manual." },
        { title: "Manajemen Unit PS4, PS5 & PS6", desc: "Setiap unit dicatat terpisah lengkap dengan kondisi, tipe TV, dan riwayat pemakaian. Pelanggan booking online tahu persis unit generasi mana yang kosong dan spesifikasinya." },
        { title: "Kontrol TV & Konsol Otomatis", desc: "TV dan konsol otomatis menyala saat sesi dimulai dan mati saat waktu habis — lewat aplikasi NEXBILL TV, NexbillAgent, atau smart plug. TV Samsung (Tizen) sudah teruji menyala dan masuk standby lewat WiFi tanpa smart plug — begitu pula TV LG. TV VIDAA (Hisense/Toshiba) dan Coocaa ikut dikontrol NexbillAgent lewat WiFi: pindah ke HDMI konsol saat sesi mulai dan standby saat selesai. Bila satu jalur gagal NEXBILL otomatis pindah ke jalur cadangan." },
        { title: "Kasir & POS Multi Pembayaran", desc: "Transaksi sewa, makanan/minuman, dan aksesoris jadi satu tagihan. Terima tunai, QRIS, e-wallet, hingga kartu — tanpa hitung manual pisah-pisah nota." },
        { title: "Booking Online 24 Jam", desc: "Pelanggan cek slot kosong dan booking sendiri lewat halaman outlet Anda kapan saja, lengkap dengan kode booking untuk cek status dan check-in cepat di kasir." },
        { title: "Manajemen Shift & Laporan Keuangan", desc: "Tutup shift dengan hitung uang per pecahan yang otomatis dicocokkan sistem. Laba rugi dan arus kas tersusun rapi tanpa rekap manual di Excel." },
        { title: "Member & CRM Pelanggan", desc: "Sistem keanggotaan dengan saldo/poin, riwayat kunjungan, dan skor kepercayaan pelanggan (bank data fraud) — kenali pelanggan bermasalah sebelum outlet Anda dirugikan." },
        { title: "Multi-Outlet & Multi-Cabang", desc: "Kelola banyak cabang dari satu akun owner. Pantau omzet, staf, dan performa tiap outlet secara terpisah maupun gabungan, real-time langsung dari HP." },
        { title: "Hak Akses Staf & Jejak Audit", desc: "Setiap staf login dengan akun dan hak aksesnya sendiri — semua transaksi tercatat by user, jadi jelas siapa yang bertanggung jawab kalau ada selisih." },
        { title: "Aplikasi NEXBILL TV", desc: "Pasang di Android TV dan hubungkan dengan kode 6 digit — tanpa PC dan tanpa ADB. Kasir bisa mulai, tambah waktu, dan akhiri sesi dari remote TV dengan PIN staf; timer tetap jalan saat internet putus. Segera hadir: aplikasi NEXBILL TV untuk TV Samsung (Tizen)." },
        { title: "Kalender Bisnis (Pro)", desc: "Cuaca BMKG per desa outlet, libur nasional, libur sekolah & ujian, dan jadwal sepak bola — dibandingkan dengan transaksi outlet sendiri untuk mengantisipasi hari sepi dan ramai." },
        { title: "AI yang paham seluruh outlet", desc: "Tanya dengan bahasa sehari-hari: AI membaca rental & booking, shift, stok F&B, NEXBILL TV, Kalender Bisnis, dan keuangan, lalu menyarankan promo dan stok untuk 7 hari ke depan. Termasuk paket Pro; Starter lewat Add-on." },
      ],
    },
    gap: {
      kicker: "Hanya di NEXBILL",
      title: "Yang belum ada di aplikasi billing rental PS lain",
      sub: "Hampir semua aplikasi billing rental PS sudah punya argo, kasir, booking, dan kontrol TV. Tujuh hal di bawah ini yang membedakan NEXBILL.",
      colUs: "NEXBILL", colOthers: "Aplikasi lain*", yes: "Ada", notListed: "Tidak disebut",
      items: [
        { title: "Pembukuan lengkap otomatis", desc: "Jurnal, neraca, arus kas, piutang/hutang, dan tutup buku tersusun sendiri dari transaksi kasir — bukan sekadar rekap omzet." },
        { title: "Laporan siap untuk akuntan, bank & pajak", desc: "Laporan keuangan format SAK EMKM lengkap dengan Catatan atas Laporan Keuangan (CALK), bisa diekspor ke PDF/Excel." },
        { title: "Aset & penyusutan otomatis", desc: "Konsol, TV, dan peralatan tercatat sebagai aset; penyusutannya dihitung dan dibukukan tiap bulan." },
        { title: "PPOB terhubung ke kas & pembukuan", desc: "Pulsa, token listrik, dan tarik tunai masuk ke kas shift yang sama dan ikut tercatat di laporan keuangan." },
        { title: "Selisih kas dipecah per sumber", desc: "Saat tutup shift, selisih dicek per sumber: tunai, QRIS, PPOB, setoran, dan pindah kas — ketahuan dari mana uangnya kurang." },
        { title: "6 bahasa", desc: "Indonesia, Inggris, Melayu, Thai, Filipino, dan Vietnam — untuk staf dari mana saja dan outlet di luar Indonesia." },
        { title: "Kalender Bisnis: cuaca + jadwal sepak bola", desc: "Prakiraan cuaca BMKG per desa outlet, jadwal liga pilihan termasuk liga Indonesia, dan insight 7 hari ke depan dibandingkan dengan transaksi outlet Anda." },
      ],
      note: "*Dibandingkan dengan halaman resmi 9 aplikasi billing rental PS lain pada 10 Oktober 2026. \"Tidak disebut\" berarti fitur itu tidak tercantum di situs mereka; bisa saja berubah sejak saat itu. Baris Kalender Bisnis dicek ulang pada 29 Oktober 2026.",
    },
    appShowcase: {
      kicker: "Aplikasi Android",
      title: "Dashboard lengkap di genggaman",
      sub: "Pantau omzet, jalankan billing, dan layani kasir langsung dari HP — tampilan yang sama dengan dashboard, dirancang untuk layar kecil.",
      androidTitle: "NEXBILL untuk Android",
      androidSub: "Pasang aplikasi NEXBILL di HP atau tablet Android: struk Bluetooth, scan barcode, dan notifikasi sesi & booking walau aplikasi ditutup.",
      playSoon: "Segera hadir di Google Play",
      playBeta: "Ikut uji tertutup di Google Play →",
      worksWith: "Bekerja dengan",
      altDashboard: "Dashboard NEXBILL di HP: ringkasan pendapatan hari ini",
      altRental: "Billing rental PS di HP: timer sisa waktu dan tagihan berjalan",
      bullets: ["Billing rental PS & kasir F&B langsung dari HP — tanpa PC kasir", "Struk Bluetooth sekali ketuk dan scan barcode dengan kamera", "Notifikasi sesi hampir habis, booking baru & QRIS masuk walau aplikasi ditutup"],
      availableOn: "Tersedia untuk",
      chipRevenueLabel: "Pendapatan hari ini",
      chipTimeLabel: "Sisa waktu · PS 1",
      worksWithSub: "Terhubung dengan perangkat dan pembayaran yang sudah Anda pakai.",
      caps: {"tuya": "Smart plug", "tasmota": "Relay MQTT", "googleTv": "Kontrol TV otomatis", "qris": "Pembayaran QR", "ipaymu": "Payment gateway", "samsungTizen": "TV Samsung otomatis via WiFi", "lgWebos": "TV LG otomatis via WiFi", "vidaa": "TV Hisense/Toshiba via WiFi", "coolita": "TV Coocaa via WiFi"},
    },
    demo: {
      kicker: "Coba Demo",
      title: "Coba NEXBILL sekarang, tanpa daftar",
      sub: "Masuk dengan akun demo dan jelajahi semua fitur: billing rental PS, kasir, booking, laporan, sampai akuntansi.",
      emailLabel: "Email",
      passwordLabel: "Password",
      cta: "Masuk ke Demo",
      copy: "Salin",
      copied: "Tersalin",
      note: "Akun demo dipakai bersama banyak orang — jangan masukkan data asli. Data dapat direset sewaktu-waktu.",
      signup: "Atau daftar gratis untuk outlet Anda",
    },
    leak: {
      kicker: "Kalkulator Kebocoran",
      title: "Berapa uang outlet Anda bocor tiap bulan?",
      sub: "Isi angka outlet Anda sendiri — hasilnya langsung terlihat per bulan dan per tahun, lalu dibandingkan dengan biaya langganan NEXBILL.",
      items: [
        { title: "Selisih kas", desc: "Kas kurang di setiap tutup shift." },
        { title: "Menit tak tertagih", desc: "Lupa mulai/stop timer, dibulatkan ke bawah, atau \"bonus\" dari staf." },
        { title: "Listrik TV tanpa sesi", desc: "TV dan konsol yang tetap menyala saat tidak ada yang main." },
      ],
      cta: "Hitung kebocoran outlet saya",
      note: "Gratis, tanpa daftar. Hasil bisa dikirim lewat WhatsApp.",
      footerLabel: "Kalkulator Kebocoran",
    },
    mobile: {
      kicker: "Kasir tanpa PC", title: "Cukup HP Android — outlet langsung jalan",
      sub: "Tidak perlu beli komputer kasir. Buka NEXBILL di HP Android, sambungkan printer thermal Bluetooth, dan semua operasional harian berjalan dari genggaman.",
      items: [
        { title: "HP jadi mesin kasir", desc: "Mulai/stop sesi rental, kasir F&B, booking, member, dan tutup shift langsung dari HP. Scan barcode produk dan QR kartu member pakai kamera HP." },
        { title: "Struk Bluetooth sekali ketuk", desc: "Cetak struk ke printer thermal 58/80mm lewat Bluetooth tanpa dialog print. Printer Bluetooth Classic juga bisa lewat aplikasi RawBT." },
        { title: "Kontrol TV dari HP", desc: "TV dengan smart plug WiFi menyala/mati otomatis dari HP. Android TV cukup memasang aplikasi NEXBILL TV (kode 6 digit, tanpa PC), atau memakai Relay Agent di perangkat outlet." },
        { title: "Notifikasi walau aplikasi ditutup", desc: "Sesi hampir habis, pesanan dari QR pelanggan, booking online, pembayaran QRIS, dan ringkasan tutup shift langsung muncul di HP." },
      ],
      note: "Komputer tetap bisa dipakai kapan saja — data sama, real-time di semua perangkat.",
      cta: "Coba gratis 30 hari",
    },
    harga: {
      kicker: "Harga", title: "Bayar sesuai skala outlet Anda",
      sub: "Mulai dari Starter per unit PS untuk operasional harian, atau Pro flat per outlet dengan semua fitur. Coba gratis 30 hari dengan semua fitur Pro terbuka.",
      monthly: "Bulanan", annual: "Tahunan", annualNote: "Bayar {n} bulan, aktif 12 bulan", perYear: "/tahun",
      trialNote: "Gratis 30 hari, semua fitur Pro terbuka. Satu-satunya biaya di luar langganan adalah Smart Plug (opsional) untuk TV non-Android.",
      multiNote: "Punya banyak cabang? Setiap outlet Pro ke-2 dan seterusnya hemat {pct}% — semua cabang ditagih dalam satu invoice.",
      starter: {
        plan: "Starter", tagline: "Untuk operasional rental harian", priceSuffix: "/unit/bulan", minNote: "Minimal {n} unit · mulai {amount}/bulan",
        feats: [
          "Billing & timer sewa presisi detik",
          "Kasir F&B, booking online & membership",
          "Bank Data penilaian customer (fraud)",
          "Kontrol TV otomatis (Android TV & smart plug)",
          "QR pelanggan per bilik & peringatan waktu di TV",
          "Laporan penjualan, shift & laba rugi ringkas",
          "Catat pengeluaran & rental ke rumah (bawa pulang)",
          "AI tersedia sebagai Add-on",
        ],
        cta: "Mulai dengan Starter",
      },
      pro: {
        badge: "⚡ Paling Lengkap", plan: "Pro", tagline: "Semua fitur, unit tak terbatas", priceSuffix: "/outlet/bulan",
        feats: [
          "Unit PS tak terbatas + semua fitur Starter",
          "Pembukuan lengkap SAK EMKM: neraca, arus kas, tutup buku",
          "Manajemen aset & penyusutan, PPOB",
          "Kontrol anti-fraud shift otomatis",
          "AI Business Assistant terhubung ke semua fitur — termasuk",
          "Kalender Bisnis: cuaca, libur nasional & sekolah, jadwal bola",
          "Multi-cabang dalam satu akun owner",
          "Setup awal via remote — gratis, tanpa biaya jasa",
          "Update fitur baru gratis selamanya & support prioritas via WhatsApp",
        ],
        cta: "Mulai dengan Pro",
      },
      payLabel: "Dibayar aman lewat iPaymu — semua metode diterima",
      payBadges: ["QRIS", "Transfer Bank / VA", "E-Wallet", "Kartu Kredit & Debit", "Gerai Retail"],
      addonTag: "Opsional", addonTitle: "Smart Plug Terintegrasi Sistem NEXBILL", addonFromPrefix: "Mulai dari ", addonPriceSuffix: "/unit, sekali beli",
      addonDesc: "Satu-satunya biaya di luar langganan — untuk kontrol otomatis nyala/mati TV & konsol",
      compatNeedLabel: "Perlu Smart Plug:", compatNeedText: "TV analog/tabung, TV digital biasa, & smart TV lain yang belum didukung (mis. Viva OS)",
      compatSkipLabel: "Tidak perlu:", compatSkipText: "Android TV, TV Samsung (Tizen), LG (webOS), VIDAA (Hisense/Toshiba), dan Coocaa (Coolita OS) — dikontrol langsung lewat software NEXBILL (TV masuk standby lewat WiFi); smart plug tetap bisa jadi alternatif atau jalur cadangan",
    },
    faq: {
      kicker: "FAQ", headline: "Pertanyaan yang wajar ditanyakan sebelum pakai NEXBILL.",
      sub: "Bukan FAQ template. Ini pertanyaan yang paling sering muncul dari pemilik outlet rental PS saat mempertimbangkan sistem baru.",
      items: [
        { q: "Apa sebenarnya NEXBILL itu?", a: "NEXBILL adalah sistem billing rental all-in-one khusus outlet PlayStation — mencakup kasir & timer sewa presisi detik, kontrol otomatis TV/konsol, booking online, manajemen member, sampai laporan keuangan, semuanya dalam satu dashboard tanpa perlu menggabung-gabungkan aplikasi terpisah." },
        { q: "Kenapa harus pindah dari pencatatan manual/Excel ke NEXBILL?", a: "Karena kebocoran kas rental PS biasanya bukan dari kehilangan uang tunai, tapi dari selisih hitung durasi manual yang berulang tiap shift — dikali puluhan transaksi sehari, itu bisa jadi kebocoran jutaan rupiah sebulan tanpa disadari siapa pun. NEXBILL menghitung otomatis sampai ke detik dan mencatat setiap transaksi by user, sehingga celah itu praktis tertutup." },
        { q: "NEXBILL cocok untuk outlet seperti apa?", a: "Cocok untuk outlet satu cabang maupun yang sudah punya banyak cabang, baik yang masih menyewakan PS4 klasik, sudah upgrade ke PS5 dengan TV 4K, maupun bersiap menyambut era PS6. Juga cocok untuk warnet atau gaming center yang menjadikan sewa konsol sebagai salah satu layanannya." },
        { q: "Berapa lama proses setup dan kapan bisa langsung dipakai?", a: "Proses setup awal biasanya hanya 30–60 menit lewat remote (TeamViewer/AnyDesk/WhatsApp), termasuk input data unit dan harga sewa tiap konsol. Begitu selesai, sistem langsung bisa dipakai hari itu juga — tidak perlu masa pelatihan berhari-hari." },
        { q: "Apakah NEXBILL bisa dipakai di semua jenis TV dan perangkat?", a: "Bisa. NEXBILL kompatibel dengan TV analog, TV Smart OS, TV Android, TV Samsung (Tizen), LG (webOS), VIDAA (Hisense/Toshiba), dan Coocaa (Coolita OS). Android TV, Samsung, LG, VIDAA, dan Coocaa bisa nyala-mati otomatis tanpa alat tambahan; TV lain cukup memakai smart plug (opsional). Tanpa itu pun fitur kasir, booking, dan laporan tetap berjalan penuh tanpa perangkat tambahan apa pun — bisa diakses dari HP, tablet, atau komputer kasir." },
        { q: "Bagaimana cara mulai berlangganan dan bagaimana alur pemakaiannya sehari-hari?", a: "Daftar lewat halaman ini, coba gratis 30 hari, lalu tim kami bantu setup data outlet Anda dari jarak jauh. Sehari-hari, kasir cukup tap start/stop di tiap unit — sistem otomatis menghitung tagihan, mengontrol TV, dan mencatat semuanya ke laporan; tutup shift pun tinggal hitung uang fisik dan sistem yang mencocokkan." },
        { q: "Apakah butuh koneksi internet terus-menerus?", a: "Tidak harus. Mode Offline membuat kasir tetap bisa memulai, menjeda, menambah waktu, dan mengakhiri sesi saat internet putus — termasuk dari remote TV lewat aplikasi NEXBILL TV. Semua tercatat di perangkat lalu tersinkron otomatis begitu internet kembali. Laporan, booking online, dan sinkron antar-perangkat tetap butuh internet." },
        { q: "Apakah ada kontrak jangka panjang atau biaya tersembunyi?", a: "Tidak ada kontrak jangka panjang dan tidak ada biaya tersembunyi. Harga paket jelas di atas — Starter per unit PS atau Pro per outlet — dan Anda bisa naik/turun paket atau berhenti berlangganan kapan saja." },
        { q: "Kalau ada kendala di malam hari atau hari libur, bagaimana?", a: "Ada support 24 jam lewat Telegram dan WhatsApp, juga di menu Customer Service di dashboard. Pertanyaan umum langsung dijawab dari panduan NEXBILL; yang perlu dicek tim otomatis jadi tiket, dan balasan tim masuk ke chat yang sama. Balasan manusia diberikan di jam kerja." },
      ],
    },
    footer: { alamatLabel: "Alamat:", teleponLabel: "Telepon:", emailLabel: "Email:", copyright: "© 2026 NEXBILL Billing System. Semua hak dilindungi.", refundLabel: "Kebijakan Refund", termsLabel: "Syarat & Ketentuan", privacyLabel: "Kebijakan Privasi", followUs: "Ikuti NEXBILL", colProduk: "Produk", colSolusi: "Kategori", colSumber: "Sumber Daya", colPerusahaan: "Perusahaan", deleteAccountLabel: "Hapus Akun" },
    contact: { waLabel: "WhatsApp:", ctaTitle: "Mau berlangganan atau tanya paket?", ctaSub: "Chat admin NEXBILL di WhatsApp", ctaButton: "Chat Admin via WhatsApp", fab: "Tanya Admin", message: "Halo Admin NEXBILL, saya ingin berlangganan NEXBILL untuk rental PS saya. Nama outlet: " },
    cookieBanner: {
      message: "Kami menggunakan cookie untuk meningkatkan pengalaman Anda di situs ini dan menganalisis traffic. Dengan melanjutkan, Anda menyetujui penggunaan cookie sesuai Kebijakan Cookie kami.",
      accept: "Terima",
      decline: "Tolak",
      policyLinkLabel: "Kebijakan Cookie",
    },
    about: {
      heroTitle: "Kami bangun tulang punggung bisnis rental PlayStation.",
      heroLede: "NEXBILL lahir dari pengalaman langsung mengelola outlet rental PS — bukan software generik yang dipaksakan ke industri ini, tapi sistem yang dirancang dari lantai kasir sampai laporan laba rugi, supaya pemilik outlet bisa fokus melayani pelanggan, bukan pusing hitung manual di buku kas.",
      stats: [
        { num: "SAK EMKM", label: "Neraca, laba rugi & arus kas otomatis" },
        { num: "Per Detik", label: "Tagihan dihitung otomatis, tanpa hitung manual" },
        { num: "24 Jam", label: "Sistem booking online mandiri" },
        { num: "Support", label: "Prioritas via WhatsApp, kapan saja" },
      ],
      values: [
        { num: "01", title: "Dibangun dari lapangan", desc: "Bukan software generik yang ditempel-tempelkan — setiap fitur lahir dari alur kerja nyata kasir rental PS, dari buka shift sampai tutup kas." },
        { num: "02", title: "Transparan sampai ke detik", desc: "Timer sewa dihitung presisi per detik, laporan keuangan tersusun otomatis — tidak ada selisih yang bisa bersembunyi di baliknya." },
        { num: "03", title: "Tumbuh bareng outlet Anda", desc: "Dari satu outlet satu unit sampai multi-cabang puluhan konsol, sistemnya sama — cuma skalanya yang berubah." },
      ],
      ctaTitle: "Siap kelola rental PS Anda dengan lebih rapi?", ctaButton: "Mulai Gratis 30 Hari",
    },
    pillarLinks: {
      heading: "Pelajari NEXBILL Lebih Dalam",
      items: [
        { label: "Cara kerja billing rental PS presisi detik", href: "/billing-rental-ps" },
        { label: "Aplikasi rental PS untuk operasional harian", href: "/aplikasi-rental-ps" },
        { label: "Cakupan lengkap software rental PS", href: "/software-rental-ps" },
        { label: "Sistem rental PS untuk multi-cabang", href: "/sistem-rental-ps" },
        { label: "Panduan buka usaha rental PS: modal & cara memulai", href: "/blog/usaha-rental-ps" },
        { label: "Cara pasang billing rental PS dengan timer otomatis", href: "/blog/usaha-rental-ps/cara-pasang-billing-rental-ps" },
      ],
    },
  },

  en: {
    nav: { home: "Home", solusi: "Solutions", fitur: "Features", harga: "Pricing", faq: "FAQ", artikel: "Articles", about: "About", daftar: "Sign Up", login: "Login", masuk: "Log In", daftarAkun: "Create Account", produk: "Product", demo: "Demo", mFitur: "All features", mTv: "Automatic TV control", mBilling: "PS rental billing", mAplikasi: "PS rental app", mSoftware: "PS rental software", mSistem: "PS rental system", mBlog: "Blog", mCaraMulai: "Getting started" },
    hero: {
      eyebrow: "⚡ All-in-One Rental Billing System for PlayStation",
      lede: "One system to manage your PS rental end-to-end — POS, automatic unit control, online booking, down to real-time financial reports.",
      cta: "Start Free",
    },
    intro: {
      h1: "PlayStation Rental Billing & POS Software",
      headlinePre: "Your PS rental business is busier than ever, but ",
      headlineHighlight: "where does the cash actually go?",
      sub: "NEXBILL is an all-in-one rental billing system for PS4, PS5, and PS6 — combining POS, automatic unit control, online booking, customer membership, and P&L reporting in one smart dashboard.",
      ctaPrimary: "Try Free for 30 Days →",
      ctaGhost: "See All Features",
      note: "No long-term contract · Setup handled by our team · Cancel anytime",
      trustStrong: "Full double-entry bookkeeping",
      trustSuffix: "— built and used every day at our own PS rental outlet",
      mediaBadge: "Real-Time Dashboard",
      floatingUnits: { label: "ACTIVE UNITS", value: "12" },
      floatingBooking: { label: "BOOKING", value: "7:00 PM" },
      floatingRevenue: { label: "TODAY'S REVENUE", value: "Rp2.450.000" },
      stats: [
        { num: "Support", label: "Works with Android TV, Samsung, LG, VIDAA, Coocaa & Analog TVs" },
        { num: "Real-Time", label: "Track revenue & units running from your phone" },
        { num: "Per Second", label: "Bills calculated automatically, no manual counting" },
        { num: "24/7", label: "Self-service online booking" },
      ],
    },
    showcase: {
      kicker: "See It Live", title: "Every feature, one view",
      sub: "Swipe through dashboard previews, unit control demos, and stories from outlets already running on NEXBILL.",
      dashboardLabel: "Real-Time Dashboard",
      unitLabel: "Automatic Unit Control", unitHint: "Drag to scroll →",
      quote: "Since switching to NEXBILL, closing a shift takes 5 minutes — it used to take an hour.", quoteAuthor: "— Gaming Corner Outlet, Jakarta",
      bookingLabel: "24/7 Online Booking", screenshotHint: "Screenshot coming soon",
      statNum: "No PC",
      statLabel: "Control TVs from an Android phone, no cashier computer",
      kasirLabel: "POS Demo Video", videoHint: "Video coming soon",
      laporanLabel: "Automated Financial Reports",
    },
    solusi: {
      kicker: "Why You Need This System", title: "Problems most PS rental owners run into",
      sub: "It's rarely about a lack of customers — most PS rental leakage happens quietly in the daily shift log.",
      points: [
        { word: "CASH LEAKS", title: "Invisible cash leakage", desc: "Small duration-counting discrepancies between shifts — multiplied by dozens of transactions a day, that can add up to millions in losses a month without anyone noticing." },
        { word: "UNIT CHAOS", title: "Messy PS/TV unit management", desc: "Every unit (PS4, PS5) is in different condition. Without per-unit tracking, customers easily complain about being handed the wrong unit." },
        { word: "MANUAL TV", title: "Still turning TVs on/off by hand", desc: "Staff have to walk to every unit to manually switch the TV and console on or off each session — wasting time and risking sessions running past their limit." },
        { word: "RATE ERRORS", title: "Miscalculated rental rates", desc: "Hourly rates, saver packages, and member pricing easily get mixed up when calculated by hand — customers complain, or the outlet loses money from undercharging." },
        { word: "IDLE UNITS", title: "Idle units nobody notices", desc: "A console that rarely gets rented still costs power and upkeep while earning nothing — without per-unit usage data, it's hard to know which one to promote or sell." },
        { word: "LOST GEAR", title: "Controllers & gear lost or broken", desc: "Controllers, memory cards, even cables go missing or get damaged with no record of who rented last — the outlet eats the replacement cost with no one to hold accountable." },
        { word: "DEPOSIT LEAKS", title: "Customer deposits go untracked", desc: "Deposits noted on paper or just remembered by staff — easy to forget to return, or worse, quietly used to cover a cash shortfall." },
        { word: "HIDDEN PROFIT", title: "Owners don't know real profit", desc: "Busy doesn't mean profitable — without a clean report of costs versus revenue, owners often don't realize they're losing money until it's too late." },
      ],
    },
    fitur: {
      kicker: "Full Feature Set", title: "Everything a PS rental needs, in one system",
      sub: "It's not just a POS. These twelve modules cover the entire outlet workflow — from the moment a customer sits down, to the TV screen in every booth, to the month-end P&L report.",
      catalogCta: "See the Full Feature Catalog", catalogNote: "18 categories, 100+ features — printable or save as PDF.", gapCta: "See 7 advantages other apps don't have yet",
      items: [
        { title: "Per-Second Precision Rental Timer", desc: "Tap start, and the system automatically calculates duration and billing down to the second — accurate for hourly rates, saver packages, or member pricing, with no stopwatch or manual calculator needed." },
        { title: "PS4, PS5 & PS6 Unit Management", desc: "Every unit is tracked separately with its condition, TV type, and usage history. Online booking customers know exactly which generation of unit is free and its specs." },
        { title: "Automatic TV & Console Control", desc: "TVs and consoles turn on automatically when a session starts and off when time runs out — through the NEXBILL TV app, NexbillAgent, or smart plugs. Samsung (Tizen) TVs are field-tested to turn on and go to standby over WiFi with no smart plug — LG TVs too. VIDAA (Hisense/Toshiba) and Coocaa TVs are also controlled by NexbillAgent over WiFi: they switch to the console HDMI when a session starts and go to standby when it ends. If one path fails NEXBILL switches to the backup path automatically." },
        { title: "POS with Multiple Payment Methods", desc: "Rental, food & drink, and accessory transactions become one bill. Accept cash, QRIS, e-wallets, and cards — no more manually splitting up receipts." },
        { title: "24/7 Online Booking", desc: "Customers check open slots and book themselves through your outlet's page anytime, complete with a booking code to check status and check in fast at the counter." },
        { title: "Shift Management & Financial Reports", desc: "Close a shift by counting cash by denomination, automatically reconciled by the system. Profit & loss and cash flow stay tidy with no manual Excel recaps." },
        { title: "Membership & Customer CRM", desc: "A membership system with balance/points, visit history, and a customer trust score (fraud database) — spot problem customers before they cost your outlet." },
        { title: "Multi-Outlet & Multi-Branch", desc: "Manage many branches from one owner account. Track revenue, staff, and performance per outlet or combined, in real time, straight from your phone." },
        { title: "Staff Access Rights & Audit Trail", desc: "Every staff member logs in with their own account and permissions — every transaction is recorded by user, so it's clear who's responsible if something doesn't add up." },
        { title: "NEXBILL TV app", desc: "Install it on Android TV and pair with a 6-digit code — no PC, no ADB. Staff can start, extend, and end sessions from the TV remote with a staff PIN; the timer keeps running when the internet drops. Coming soon: the NEXBILL TV app for Samsung (Tizen) TVs." },
        { title: "Business Calendar (Pro)", desc: "BMKG weather for the outlet's village, public holidays, school holidays & exams, and football fixtures — compared with your own sales so you can plan for quiet and busy days." },
        { title: "AI that understands the whole outlet", desc: "Ask in plain language: the AI reads rentals & bookings, shifts, F&B stock, NEXBILL TV, the Business Calendar, and finance, then suggests promos and stock for the next 7 days. Included in Pro; Starter via Add-on." },
      ],
    },
    gap: {
      kicker: "Only in NEXBILL",
      title: "What other PS rental billing apps don't offer yet",
      sub: "Almost every PS rental billing app already has timers, a cashier, booking and TV control. These seven things set NEXBILL apart.",
      colUs: "NEXBILL", colOthers: "Other apps*", yes: "Yes", notListed: "Not listed",
      items: [
        { title: "Full automatic bookkeeping", desc: "Journals, balance sheet, cash flow, receivables/payables and period closing build themselves from cashier transactions — not just a revenue recap." },
        { title: "Reports ready for accountants, banks & tax", desc: "Financial statements in the SAK EMKM format with Notes to the Financial Statements (CALK), exportable to PDF/Excel." },
        { title: "Automatic assets & depreciation", desc: "Consoles, TVs and equipment are recorded as assets; depreciation is calculated and posted every month." },
        { title: "Bill payments (PPOB) linked to cash & books", desc: "Phone credit, electricity tokens and cash withdrawals go into the same shift cash and appear in the financial reports." },
        { title: "Cash differences split by source", desc: "At shift close, differences are checked per source: cash, QRIS, PPOB, deposits and transfers — you see where the money went missing." },
        { title: "6 languages", desc: "Indonesian, English, Malay, Thai, Filipino and Vietnamese — for staff from anywhere and outlets outside Indonesia." },
        { title: "Business Calendar: weather + football fixtures", desc: "BMKG weather forecasts for the outlet's village, fixtures from chosen leagues including Indonesia's league, and a next-7-days outlook compared with your own sales." },
      ],
      note: "*Compared with the official pages of 9 other PS rental billing apps on 10 October 2026. \"Not listed\" means the feature is not mentioned on their site; this may have changed since. The Business Calendar row was re-checked on 29 October 2026.",
    },
    appShowcase: {
      kicker: "Android App",
      title: "The full dashboard in your hand",
      sub: "Track revenue, run billing, and serve customers right from your phone — the same dashboard, designed for small screens.",
      androidTitle: "NEXBILL for Android",
      androidSub: "Install the NEXBILL app on an Android phone or tablet: Bluetooth receipts, barcode scanning, and session & booking alerts even when the app is closed.",
      playSoon: "Coming soon to Google Play",
      playBeta: "Join the closed test on Google Play →",
      worksWith: "Works with",
      altDashboard: "NEXBILL dashboard on a phone: today's revenue summary",
      altRental: "PS rental billing on a phone: time-left timer and running bill",
      bullets: ["PS rental billing & F&B cashier right from your phone — no cashier PC", "One-tap Bluetooth receipts and camera barcode scanning", "Alerts for ending sessions, new bookings & QRIS payments even when the app is closed"],
      availableOn: "Available for",
      chipRevenueLabel: "Today's revenue",
      chipTimeLabel: "Time left · PS 1",
      worksWithSub: "Connects with the devices and payments you already use.",
      caps: {"tuya": "Smart plugs", "tasmota": "MQTT relays", "googleTv": "Automatic TV control", "qris": "QR payments", "ipaymu": "Payment gateway", "samsungTizen": "Samsung TV auto-control via WiFi", "lgWebos": "LG TV auto-control via WiFi", "vidaa": "Hisense/Toshiba TVs via WiFi", "coolita": "Coocaa TVs via WiFi"},
    },
    demo: {
      kicker: "Try the Demo",
      title: "Try NEXBILL now — no sign-up",
      sub: "Log in with the demo account and explore every feature: PS rental billing, cashier, booking, reports, all the way to accounting.",
      emailLabel: "Email",
      passwordLabel: "Password",
      cta: "Open the Demo",
      copy: "Copy",
      copied: "Copied",
      note: "The demo account is shared by many people — don't enter real data. Data may be reset at any time.",
      signup: "Or sign up free for your outlet",
    },
    leak: {
      kicker: "Leakage Calculator",
      title: "How much money does your outlet lose each month?",
      sub: "Enter your own outlet's numbers — see the result per month and per year, compared with the cost of NEXBILL.",
      items: [
        { title: "Cash shortfall", desc: "Cash short at every shift close." },
        { title: "Unbilled minutes", desc: "Timer started late or stopped early, rounded down, or a \"bonus\" from staff." },
        { title: "TV power with no session", desc: "TVs and consoles left on when nobody is playing." },
      ],
      cta: "Calculate my outlet's leakage",
      note: "Free, no sign-up. Share the result via WhatsApp.",
      footerLabel: "Leakage Calculator",
    },
    mobile: {
      kicker: "Cashier without a PC", title: "Just an Android phone — your outlet is ready",
      sub: "No need to buy a cashier computer. Open NEXBILL on an Android phone, pair a Bluetooth thermal printer, and run daily operations from your hand.",
      items: [
        { title: "Your phone is the cashier", desc: "Start/stop rental sessions, F&B cashier, bookings, members, and shift close right from the phone. Scan product barcodes and member-card QR codes with the phone camera." },
        { title: "One-tap Bluetooth receipts", desc: "Print receipts to 58/80mm thermal printers over Bluetooth with no print dialog. Bluetooth Classic printers also work via the RawBT app." },
        { title: "Control TVs from your phone", desc: "TVs on WiFi smart plugs switch on/off automatically from the phone. Android TVs just need the NEXBILL TV app (6-digit code, no PC), or the Relay Agent on an outlet device." },
        { title: "Alerts even when the app is closed", desc: "Sessions ending, customer QR orders, online bookings, QRIS payments, and shift summaries show up on your phone." },
      ],
      note: "A computer still works any time — same data, real-time on every device.",
      cta: "Try free for 30 days",
    },
    harga: {
      kicker: "Pricing", title: "Pay for the size of your outlet",
      sub: "Start with Starter, priced per PS unit for daily operations, or go Pro — one flat price per outlet with every feature. Try it free for 30 days with all Pro features unlocked.",
      monthly: "Monthly", annual: "Yearly", annualNote: "Pay {n} months, get 12", perYear: "/year",
      trialNote: "Free for 30 days with every Pro feature unlocked. The only cost beyond your subscription is an optional Smart Plug for non-Android TVs.",
      multiNote: "Running several branches? Every additional Pro outlet saves {pct}% — all branches on one invoice.",
      starter: {
        plan: "Starter", tagline: "For day-to-day rental operations", priceSuffix: "/unit/month", minNote: "Minimum {n} units · from {amount}/month",
        feats: [
          "Rental billing & per-second timers",
          "F&B cashier, online booking & membership",
          "Customer trust-score database (fraud)",
          "Automatic TV control (Android TV & smart plug)",
          "Customer QR per booth & on-TV time warnings",
          "Sales, shift & P&L summary reports",
          "Expense tracking & home rental (take-home)",
          "AI available as an add-on",
        ],
        cta: "Start with Starter",
      },
      pro: {
        badge: "⚡ Most Complete", plan: "Pro", tagline: "Every feature, unlimited units", priceSuffix: "/outlet/month",
        feats: [
          "Unlimited PS units + everything in Starter",
          "Full double-entry books: balance sheet, cash flow, period close",
          "Asset management & depreciation, bill payments (PPOB)",
          "Automatic shift anti-fraud controls",
          "AI Business Assistant connected to every feature — included",
          "Business Calendar: weather, public & school holidays, football fixtures",
          "Multi-branch under one owner account",
          "Initial remote setup — free, no service fee",
          "Free new feature updates forever & priority WhatsApp support",
        ],
        cta: "Start with Pro",
      },
      payLabel: "Paid securely via iPaymu — every payment method accepted",
      payBadges: ["QRIS", "Bank Transfer / VA", "E-Wallet", "Credit & Debit Card", "Retail Outlets"],
      addonTag: "Optional", addonTitle: "Smart Plug Integrated with NEXBILL", addonFromPrefix: "Starting from ", addonPriceSuffix: "/unit, one-time purchase",
      addonDesc: "The only cost beyond your subscription — for automatic TV & console on/off control",
      compatNeedLabel: "Smart Plug needed:", compatNeedText: "Analog/CRT TVs, standard digital TVs, & other smart TVs not yet supported (e.g. Viva OS)",
      compatSkipLabel: "Not needed:", compatSkipText: "Android TV, Samsung (Tizen), LG (webOS), VIDAA (Hisense/Toshiba) and Coocaa (Coolita OS) TVs — controlled directly through NEXBILL's software (the TV goes to standby over WiFi); a smart plug can still serve as an alternative or backup path",
    },
    faq: {
      kicker: "FAQ", headline: "Fair questions to ask before using NEXBILL.",
      sub: "Not a generic FAQ template. These are the questions PS rental owners actually ask most when considering a new system.",
      items: [
        { q: "What exactly is NEXBILL?", a: "NEXBILL is an all-in-one rental billing system built specifically for PlayStation outlets — covering POS with per-second precision timers, automatic TV/console control, online booking, membership management, and financial reports, all in one dashboard without stitching together separate apps." },
        { q: "Why switch from manual/Excel tracking to NEXBILL?", a: "Because PS rental cash leakage usually isn't from missing cash, but from small manual duration-counting discrepancies repeated every shift — multiplied by dozens of transactions a day, that can add up to millions in losses a month without anyone noticing. NEXBILL calculates automatically down to the second and logs every transaction by user, closing that gap almost entirely." },
        { q: "What kind of outlet is NEXBILL a good fit for?", a: "It fits single-branch outlets as well as those already running multiple branches, whether still renting out classic PS4s, already upgraded to PS5 with 4K TVs, or getting ready for the PS6 era. It also suits internet cafés or gaming centers that offer console rental as one of their services." },
        { q: "How long does setup take, and when can I start using it?", a: "Initial setup usually takes just 30–60 minutes remotely (TeamViewer/AnyDesk/WhatsApp), including entering unit data and rental rates for each console. Once done, the system is ready to use that same day — no multi-day training period needed." },
        { q: "Can NEXBILL be used with every type of TV and device?", a: "Yes. NEXBILL works with analog TVs, Smart OS TVs, Android TV, Samsung (Tizen), LG (webOS), VIDAA (Hisense/Toshiba), and Coocaa (Coolita OS) TVs. Android TV, Samsung, LG, VIDAA and Coocaa TVs switch on and off automatically with no extra hardware; other TVs just need a smart plug (optional). Even without one, POS, booking, and reporting features run fully without any extra hardware — accessible from a phone, tablet, or POS computer." },
        { q: "How do I start subscribing, and what does day-to-day use look like?", a: "Sign up on this page, try it free for 30 days, and our team helps set up your outlet's data remotely. Day to day, staff just tap start/stop on each unit — the system automatically calculates the bill, controls the TV, and logs everything to reports; closing a shift is just counting physical cash while the system reconciles it." },
        { q: "Do I need a constant internet connection?", a: "Not necessarily. Offline Mode lets staff start, pause, extend, and end sessions when the internet drops — including from the TV remote with the NEXBILL TV app. Everything is stored on the device and synced automatically once the connection is back. Reports, online booking, and syncing between devices still need internet." },
        { q: "Is there a long-term contract or any hidden fees?", a: "No long-term contract and no hidden fees. Plan prices are listed above — Starter per PS unit or Pro per outlet — and you can upgrade, downgrade, or cancel anytime." },
        { q: "What if something goes wrong at night or on a holiday?", a: "There's 24-hour support on Telegram and WhatsApp, plus the Customer Service menu in the dashboard. Common questions are answered right away from the NEXBILL guides; anything the team needs to check becomes a ticket automatically, and the team's reply arrives in the same chat. Human replies are given during working hours." },
      ],
    },
    footer: { alamatLabel: "Address:", teleponLabel: "Phone:", emailLabel: "Email:", copyright: "© 2026 NEXBILL Billing System. All rights reserved.", refundLabel: "Refund Policy", termsLabel: "Terms & Conditions", privacyLabel: "Privacy Policy", followUs: "Follow NEXBILL", colProduk: "Product", colSolusi: "Categories", colSumber: "Resources", colPerusahaan: "Company", deleteAccountLabel: "Delete Account" },
    contact: { waLabel: "WhatsApp:", ctaTitle: "Want to subscribe or ask about plans?", ctaSub: "Chat with the NEXBILL admin on WhatsApp", ctaButton: "Chat Admin on WhatsApp", fab: "Ask Admin", message: "Hello NEXBILL Admin, I would like to subscribe to NEXBILL for my PlayStation rental. Outlet name: " },
    cookieBanner: {
      message: "We use cookies to improve your experience on this site and analyze traffic. By continuing, you agree to our use of cookies per our Cookie Policy.",
      accept: "Accept",
      decline: "Decline",
      policyLinkLabel: "Cookie Policy",
    },
    about: {
      heroTitle: "We build the backbone of the PlayStation rental business.",
      heroLede: "NEXBILL was born from hands-on experience running a PS rental outlet — not generic software forced onto this industry, but a system designed from the register floor up to the P&L report, so outlet owners can focus on serving customers instead of manual bookkeeping.",
      stats: [
        { num: "Full Books", label: "Automatic balance sheet, P&L and cash flow" },
        { num: "Per Second", label: "Bills calculated automatically, no manual counting" },
        { num: "24/7", label: "Self-service online booking" },
        { num: "Support", label: "Priority via WhatsApp, anytime" },
      ],
      values: [
        { num: "01", title: "Built from the ground up", desc: "Not generic software bolted on — every feature comes from the real day-to-day workflow of a PS rental cashier, from opening a shift to closing the till." },
        { num: "02", title: "Transparent down to the second", desc: "Rental timers run with per-second precision, financial reports compile automatically — no discrepancy has anywhere to hide." },
        { num: "03", title: "Grows alongside your outlet", desc: "From one outlet with one unit to multiple branches with dozens of consoles, it's the same system — only the scale changes." },
      ],
      ctaTitle: "Ready to run your PS rental more smoothly?", ctaButton: "Start Free for 30 Days",
    },
    pillarLinks: {
      heading: "Learn More About NEXBILL",
      items: [
        { label: "How second-precise PS rental billing works", href: "/en/playstation-rental-billing-software" },
        { label: "A PS rental app for daily operations", href: "/en/playstation-rental-app" },
        { label: "The full scope of PS rental software", href: "/en/playstation-rental-management-software" },
        { label: "A PS rental system for multiple branches", href: "/en/ps-rental-system" },
        { label: "Starting a PS rental business: costs & first steps", href: "/en/blog/ps-rental-business" },
        { label: "How to set up PS rental billing with automatic timers", href: "/en/blog/ps-rental-business/how-to-set-up-ps-rental-billing" },
      ],
    },
  },

  ms: {
    nav: { home: "Laman Utama", solusi: "Solusi", fitur: "Ciri-ciri", harga: "Harga", faq: "Soalan Lazim", artikel: "Artikel", about: "Tentang", daftar: "Daftar", login: "Log Masuk", masuk: "Log Masuk", daftarAkun: "Daftar Akaun", produk: "Produk", demo: "Demo", mFitur: "Semua ciri", mTv: "Kawalan TV automatik", mBilling: "Billing sewa PS", mAplikasi: "Aplikasi sewa PS", mSoftware: "Perisian sewa PS", mSistem: "Sistem sewa PS", mBlog: "Blog", mCaraMulai: "Cara mula" },
    hero: {
      eyebrow: "⚡ Sistem Billing Sewa All-in-One untuk PlayStation",
      lede: "Satu sistem untuk uruskan sewaan PS anda dari hujung ke hujung — kaunter jualan, kawalan unit automatik, tempahan atas talian, sehingga laporan kewangan masa nyata.",
      cta: "Mula Percuma",
    },
    intro: {
      h1: "Aplikasi Billing Sewa PS & Kaunter PlayStation",
      headlinePre: "Perniagaan sewa PS anda makin meriah, tapi ",
      headlineHighlight: "ke mana perginya duit tunai itu?",
      sub: "NEXBILL ialah sistem billing sewaan all-in-one untuk PS4, PS5, hingga PS6 — menggabungkan kaunter jualan, kawalan unit automatik, tempahan atas talian, keahlian pelanggan, sehingga laporan untung rugi dalam satu papan pemuka pintar.",
      ctaPrimary: "Cuba Percuma 30 Hari →",
      ctaGhost: "Lihat Semua Ciri",
      note: "Tiada kontrak jangka panjang · Persediaan dibantu pasukan kami · Boleh berhenti bila-bila masa",
      trustStrong: "Perakaunan lengkap automatik",
      trustSuffix: "— dibina dan digunakan setiap hari di outlet sewa PS kami sendiri",
      mediaBadge: "Papan Pemuka Masa Nyata",
      floatingUnits: { label: "UNIT AKTIF", value: "12" },
      floatingBooking: { label: "TEMPAHAN", value: "7:00 PTG" },
      floatingRevenue: { label: "HASIL HARI INI", value: "Rp2.450.000" },
      stats: [
        { num: "Sokongan", label: "Serasi Android TV, Samsung, LG, VIDAA, Coocaa & TV Analog" },
        { num: "Masa Nyata", label: "Pantau hasil jualan & unit yang berjalan dari telefon" },
        { num: "Sesaat", label: "Bil dikira automatik, tanpa kiraan manual" },
        { num: "24 Jam", label: "Sistem tempahan atas talian sendiri" },
      ],
    },
    showcase: {
      kicker: "Lihat Sendiri", title: "Semua ciri, satu paparan",
      sub: "Leret untuk lihat pratonton papan pemuka, video demo unit, dan cerita daripada outlet yang sudah guna NEXBILL.",
      dashboardLabel: "Papan Pemuka Masa Nyata",
      unitLabel: "Kawalan Unit Automatik", unitHint: "Seret untuk skrol →",
      quote: "Sejak guna NEXBILL, tutup syif cuma ambil masa 5 minit — dulu boleh sampai sejam.", quoteAuthor: "— Outlet Gaming Corner, Jakarta",
      bookingLabel: "Tempahan Atas Talian 24 Jam", screenshotHint: "Tangkapan skrin akan datang",
      statNum: "Tanpa PC",
      statLabel: "Kawal TV melalui telefon Android, tanpa komputer juruwang",
      kasirLabel: "Video Demo Kaunter Jualan", videoHint: "Video akan datang",
      laporanLabel: "Laporan Kewangan Automatik",
    },
    solusi: {
      kicker: "Kenapa Perlukan Sistem Ini", title: "Masalah yang selalu dihadapi pemilik outlet sewa PS",
      sub: "Bukan kerana kurang pelanggan — kebanyakan kebocoran sewa PS berlaku senyap-senyap dalam catatan syif harian.",
      points: [
        { word: "DUIT BOCOR", title: "Kebocoran duit yang tidak kelihatan", desc: "Beza kiraan tempoh antara syif — didarab dengan puluhan transaksi sehari, boleh jadi kebocoran berjuta rupiah sebulan tanpa disedari sesiapa." },
        { word: "UNIT KUCAR-KACIR", title: "Pengurusan Unit PS/TV Bercelaru", desc: "Setiap unit (PS4, PS5) ada keadaan berbeza. Tanpa catatan per unit, pelanggan mudah komplen kerana diberi unit yang salah." },
        { word: "TV MANUAL", title: "Hidup/Matikan TV Masih Manual", desc: "Kaunter jualan perlu berjalan ke setiap unit untuk hidup/matikan TV dan PS secara manual setiap sesi — membazir masa dan berisiko terlebih tempoh." },
        { word: "KADAR SILAP", title: "Silap Kira Kadar Sewa", desc: "Kadar sejam, pakej jimat, dan harga ahli mudah tertukar bila dikira secara manual — pelanggan komplen atau outlet rugi kerana kurang caj." },
        { word: "UNIT MENGANGGUR", title: "Unit Menganggur Tanpa Disedari", desc: "Konsol yang jarang disewa tetap kena kos elektrik & penyelenggaraan tanpa menjana pendapatan — tanpa data penggunaan per unit, sukar tahu mana yang perlu dipromosi atau dijual." },
        { word: "BARANG ROSAK", title: "Stik & Aksesori Hilang atau Rosak", desc: "Stik, kad memori, hingga kabel mudah hilang atau rosak tanpa rekod siapa penyewa terakhir — outlet menanggung kos ganti tanpa sesiapa boleh dipertanggungjawabkan." },
        { word: "DEPOSIT BOCOR", title: "Deposit Pelanggan Tidak Terkawal", desc: "Deposit dicatat atas kertas atau hanya diingati kakitangan — mudah terlupa nak pulangkan, atau lebih teruk, digunakan senyap-senyap untuk tampung tunai yang kurang." },
        { word: "UNTUNG KABUR", title: "Pemilik Tak Tahu Untung Sebenar", desc: "Sibuk tak semestinya untung — tanpa laporan kos berbanding pendapatan yang kemas, pemilik selalunya sedar rugi bila sudah terlambat." },
      ],
    },
    fitur: {
      kicker: "Ciri Lengkap", title: "Semua yang diperlukan outlet sewa PS, dalam satu sistem",
      sub: "Bukan sekadar kaunter jualan. Dua belas modul ini merangkumi seluruh aliran operasi outlet — dari saat pertama pelanggan duduk, skrin TV di setiap bilik, sehingga laporan untung rugi akhir bulan.",
      catalogCta: "Lihat Katalog Ciri Penuh", catalogNote: "18 kategori, 100+ ciri — boleh dicetak atau disimpan sebagai PDF.", gapCta: "Lihat 7 kelebihan yang belum ada dalam aplikasi lain",
      items: [
        { title: "Pemasa Sewa Ketepatan Saat", desc: "Tekan mula, sistem kira tempoh & bil automatik sehingga ke saat — tepat untuk kadar sejam, pakej jimat, mahupun harga ahli, tanpa jam randik atau kalkulator manual." },
        { title: "Pengurusan Unit PS4, PS5 & PS6", desc: "Setiap unit dicatat berasingan lengkap dengan keadaan, jenis TV, dan sejarah penggunaan. Pelanggan tempahan atas talian tahu tepat unit generasi mana yang kosong dan spesifikasinya." },
        { title: "Kawalan TV & Konsol Automatik", desc: "TV dan konsol hidup automatik apabila sesi bermula dan mati apabila masa tamat — melalui aplikasi NEXBILL TV, NexbillAgent, atau smart plug. TV Samsung (Tizen) sudah diuji hidup dan masuk mod siap sedia melalui WiFi tanpa smart plug — begitu juga TV LG. TV VIDAA (Hisense/Toshiba) dan Coocaa turut dikawal NexbillAgent melalui WiFi: bertukar ke HDMI konsol apabila sesi bermula dan siap sedia apabila tamat. Jika satu laluan gagal NEXBILL bertukar ke laluan sandaran secara automatik." },
        { title: "Kaunter Jualan & POS Pelbagai Pembayaran", desc: "Transaksi sewaan, makanan/minuman, dan aksesori jadi satu bil. Terima tunai, QRIS, e-wallet, hingga kad — tanpa kira manual berasingan setiap resit." },
        { title: "Tempahan Atas Talian 24 Jam", desc: "Pelanggan semak slot kosong dan tempah sendiri melalui laman outlet anda bila-bila masa, lengkap dengan kod tempahan untuk semak status dan daftar masuk pantas di kaunter." },
        { title: "Pengurusan Syif & Laporan Kewangan", desc: "Tutup syif dengan kira duit mengikut nilai mata wang yang disepadankan automatik oleh sistem. Untung rugi dan aliran tunai tersusun kemas tanpa rekap manual di Excel." },
        { title: "Keahlian & CRM Pelanggan", desc: "Sistem keahlian dengan baki/mata ganjaran, sejarah lawatan, dan skor kepercayaan pelanggan (pangkalan data fraud) — kenal pasti pelanggan bermasalah sebelum outlet anda rugi." },
        { title: "Multi-Outlet & Multi-Cawangan", desc: "Uruskan banyak cawangan dari satu akaun pemilik. Pantau hasil jualan, staf, dan prestasi setiap outlet secara berasingan mahupun gabungan, masa nyata terus dari telefon." },
        { title: "Hak Akses Staf & Rekod Audit", desc: "Setiap staf log masuk dengan akaun dan hak akses sendiri — semua transaksi direkod mengikut pengguna, jadi jelas siapa bertanggungjawab jika ada percanggahan." },
        { title: "Aplikasi NEXBILL TV", desc: "Pasang pada Android TV dan sambung dengan kod 6 digit — tanpa PC dan tanpa ADB. Staf boleh memulakan, menambah masa, dan menamatkan sesi dari alat kawalan TV dengan PIN staf; pemasa terus berjalan walaupun internet terputus. Akan datang: aplikasi NEXBILL TV untuk TV Samsung (Tizen)." },
        { title: "Kalendar Perniagaan (Pro)", desc: "Cuaca BMKG mengikut kampung outlet, cuti umum, cuti sekolah & peperiksaan, dan jadual bola sepak — dibandingkan dengan transaksi outlet sendiri untuk menjangka hari lengang dan sibuk." },
        { title: "AI yang memahami seluruh outlet", desc: "Tanya dalam bahasa harian: AI membaca sewaan & tempahan, syif, stok F&B, NEXBILL TV, Kalendar Perniagaan, dan kewangan, lalu mencadangkan promosi dan stok untuk 7 hari akan datang. Termasuk pelan Pro; Starter melalui Add-on." },
      ],
    },
    gap: {
      kicker: "Hanya di NEXBILL",
      title: "Yang belum ada dalam aplikasi billing sewa PS lain",
      sub: "Hampir semua aplikasi billing sewa PS sudah ada pemasa, juruwang, tempahan dan kawalan TV. Tujuh perkara di bawah inilah yang membezakan NEXBILL.",
      colUs: "NEXBILL", colOthers: "Aplikasi lain*", yes: "Ada", notListed: "Tidak dinyatakan",
      items: [
        { title: "Perakaunan lengkap automatik", desc: "Jurnal, kunci kira-kira, aliran tunai, penghutang/pemiutang dan tutup buku tersusun sendiri daripada transaksi juruwang — bukan sekadar rekap jualan." },
        { title: "Laporan sedia untuk akauntan, bank & cukai", desc: "Penyata kewangan format SAK EMKM lengkap dengan Nota kepada Penyata Kewangan (CALK), boleh dieksport ke PDF/Excel." },
        { title: "Aset & susut nilai automatik", desc: "Konsol, TV dan peralatan direkod sebagai aset; susut nilainya dikira dan dibukukan setiap bulan." },
        { title: "PPOB bersambung ke tunai & perakaunan", desc: "Prabayar, token elektrik dan pengeluaran tunai masuk ke tunai syif yang sama dan direkod dalam laporan kewangan." },
        { title: "Perbezaan tunai dipecah mengikut sumber", desc: "Semasa tutup syif, perbezaan disemak mengikut sumber: tunai, QRIS, PPOB, setoran dan pindahan — nampak dari mana wang berkurang." },
        { title: "6 bahasa", desc: "Indonesia, Inggeris, Melayu, Thai, Filipino dan Vietnam — untuk staf dari mana-mana dan outlet di luar Indonesia." },
        { title: "Kalendar Perniagaan: cuaca + jadual bola sepak", desc: "Ramalan cuaca BMKG mengikut kampung outlet, jadual liga pilihan termasuk liga Indonesia, dan gambaran 7 hari akan datang dibandingkan dengan transaksi outlet anda." },
      ],
      note: "*Dibandingkan dengan halaman rasmi 9 aplikasi billing sewa PS lain pada 10 Oktober 2026. \"Tidak dinyatakan\" bermaksud ciri itu tidak tercatat di laman mereka; mungkin telah berubah sejak itu. Baris Kalendar Perniagaan disemak semula pada 29 Oktober 2026.",
    },
    appShowcase: {
      kicker: "Aplikasi Android",
      title: "Papan pemuka lengkap dalam genggaman",
      sub: "Pantau hasil jualan, jalankan bil dan layan pelanggan terus dari telefon — paparan yang sama dengan papan pemuka, direka untuk skrin kecil.",
      androidTitle: "NEXBILL untuk Android",
      androidSub: "Pasang aplikasi NEXBILL pada telefon atau tablet Android: resit Bluetooth, imbas kod bar, dan notifikasi sesi & tempahan walaupun aplikasi ditutup.",
      playSoon: "Akan datang di Google Play",
      playBeta: "Sertai ujian tertutup di Google Play →",
      worksWith: "Berfungsi dengan",
      altDashboard: "Papan pemuka NEXBILL pada telefon: ringkasan hasil hari ini",
      altRental: "Bil sewa PS pada telefon: pemasa baki masa dan bil semasa",
      bullets: ["Bil sewa PS & juruwang F&B terus dari telefon — tanpa PC juruwang", "Resit Bluetooth sekali ketik dan imbas kod bar dengan kamera", "Notifikasi sesi hampir tamat, tempahan baru & QRIS masuk walaupun aplikasi ditutup"],
      availableOn: "Tersedia untuk",
      chipRevenueLabel: "Hasil hari ini",
      chipTimeLabel: "Baki masa · PS 1",
      worksWithSub: "Bersambung dengan peranti dan pembayaran yang anda sudah gunakan.",
      caps: {"tuya": "Smart plug", "tasmota": "Geganti MQTT", "googleTv": "Kawalan TV automatik", "qris": "Bayaran QR", "ipaymu": "Gerbang pembayaran", "samsungTizen": "TV Samsung automatik via WiFi", "lgWebos": "TV LG automatik via WiFi", "vidaa": "TV Hisense/Toshiba via WiFi", "coolita": "TV Coocaa via WiFi"},
    },
    demo: {
      kicker: "Cuba Demo",
      title: "Cuba NEXBILL sekarang, tanpa daftar",
      sub: "Log masuk dengan akaun demo dan terokai semua ciri: bil sewa PS, juruwang, tempahan, laporan, hingga perakaunan.",
      emailLabel: "E-mel",
      passwordLabel: "Kata laluan",
      cta: "Masuk ke Demo",
      copy: "Salin",
      copied: "Disalin",
      note: "Akaun demo dikongsi ramai orang — jangan masukkan data sebenar. Data boleh ditetapkan semula bila-bila masa.",
      signup: "Atau daftar percuma untuk outlet anda",
    },
    leak: {
      kicker: "Kalkulator Ketirisan",
      title: "Berapa wang outlet anda tiris setiap bulan?",
      sub: "Isi angka outlet anda sendiri — hasil terus dipaparkan sebulan dan setahun, kemudian dibandingkan dengan kos langganan NEXBILL.",
      items: [
        { title: "Kekurangan tunai", desc: "Tunai kurang pada setiap tutup syif." },
        { title: "Minit tidak dicaj", desc: "Lupa mula/henti pemasa, dibundarkan ke bawah, atau \"bonus\" daripada staf." },
        { title: "Elektrik TV tanpa sesi", desc: "TV dan konsol yang terus menyala ketika tiada yang bermain." },
      ],
      cta: "Kira ketirisan outlet saya",
      note: "Percuma, tanpa daftar. Hasil boleh dihantar melalui WhatsApp.",
      footerLabel: "Kalkulator Ketirisan",
    },
    mobile: {
      kicker: "Juruwang tanpa PC", title: "Cukup telefon Android — outlet terus beroperasi",
      sub: "Tidak perlu membeli komputer juruwang. Buka NEXBILL di telefon Android, sambungkan pencetak terma Bluetooth, dan semua operasi harian berjalan dari genggaman.",
      items: [
        { title: "Telefon jadi mesin juruwang", desc: "Mula/henti sesi sewa, juruwang F&B, tempahan, ahli dan tutup syif terus dari telefon. Imbas kod bar produk dan QR kad ahli dengan kamera telefon." },
        { title: "Resit Bluetooth sekali ketik", desc: "Cetak resit ke pencetak terma 58/80mm melalui Bluetooth tanpa dialog cetak. Pencetak Bluetooth Classic juga boleh melalui aplikasi RawBT." },
        { title: "Kawal TV dari telefon", desc: "TV dengan palam pintar WiFi hidup/mati automatik dari telefon. Android TV cukup memasang aplikasi NEXBILL TV (kod 6 digit, tanpa PC), atau menggunakan Relay Agent pada peranti outlet." },
        { title: "Pemberitahuan walaupun aplikasi ditutup", desc: "Sesi hampir tamat, pesanan QR pelanggan, tempahan dalam talian, bayaran QRIS dan ringkasan syif terus muncul di telefon." },
      ],
      note: "Komputer masih boleh digunakan bila-bila masa — data sama, masa nyata di semua peranti.",
      cta: "Cuba percuma 30 hari",
    },
    harga: {
      kicker: "Harga", title: "Bayar ikut saiz outlet anda",
      sub: "Mula dengan Starter yang dikira setiap unit PS untuk operasi harian, atau Pro dengan satu harga rata setiap outlet dan semua ciri. Cuba percuma 30 hari dengan semua ciri Pro dibuka.",
      monthly: "Bulanan", annual: "Tahunan", annualNote: "Bayar {n} bulan, aktif 12 bulan", perYear: "/tahun",
      trialNote: "Percuma 30 hari dengan semua ciri Pro dibuka. Satu-satunya kos di luar langganan ialah Smart Plug (pilihan) untuk TV bukan Android.",
      multiNote: "Ada banyak cawangan? Setiap outlet Pro ke-2 dan seterusnya jimat {pct}% — semua cawangan dalam satu invois.",
      starter: {
        plan: "Starter", tagline: "Untuk operasi rental harian", priceSuffix: "/unit/bulan", minNote: "Minimum {n} unit · dari {amount}/bulan",
        feats: [
          "Bil & pemasa sewa ketepatan saat",
          "Juruwang F&B, tempahan dalam talian & keahlian",
          "Pangkalan data skor kepercayaan pelanggan (penipuan)",
          "Kawalan TV automatik (Android TV & smart plug)",
          "QR pelanggan setiap bilik & amaran masa di TV",
          "Laporan jualan, syif & ringkasan untung rugi",
          "Rekod perbelanjaan & sewa ke rumah",
          "AI tersedia sebagai Add-on",
        ],
        cta: "Mula dengan Starter",
      },
      pro: {
        badge: "⚡ Paling Lengkap", plan: "Pro", tagline: "Semua ciri, unit tanpa had", priceSuffix: "/outlet/bulan",
        feats: [
          "Unit PS tanpa had + semua ciri Starter",
          "Simpan kira penuh: kunci kira-kira, aliran tunai, tutup buku",
          "Pengurusan aset & susut nilai, PPOB",
          "Kawalan anti-penipuan syif automatik",
          "AI Business Assistant bersambung ke semua ciri — termasuk",
          "Kalendar Perniagaan: cuaca, cuti umum & sekolah, jadual bola",
          "Pelbagai cawangan dalam satu akaun pemilik",
          "Persediaan awal jarak jauh — percuma, tiada caj perkhidmatan",
          "Kemas kini ciri baharu percuma selamanya & sokongan keutamaan WhatsApp",
        ],
        cta: "Mula dengan Pro",
      },
      payLabel: "Dibayar dengan selamat melalui iPaymu — semua kaedah diterima",
      payBadges: ["QRIS", "Pindahan Bank / VA", "E-Wallet", "Kad Kredit & Debit", "Kedai Runcit"],
      addonTag: "Pilihan", addonTitle: "Smart Plug Bersepadu dengan Sistem NEXBILL", addonFromPrefix: "Bermula dari ", addonPriceSuffix: "/unit, bayaran sekali",
      addonDesc: "Satu-satunya kos di luar langganan — untuk kawalan automatik hidup/mati TV & konsol",
      compatNeedLabel: "Perlukan Smart Plug:", compatNeedText: "TV analog/tiub, TV digital biasa, & smart TV lain yang belum disokong (cth. Viva OS)",
      compatSkipLabel: "Tidak perlu:", compatSkipText: "Android TV, TV Samsung (Tizen), LG (webOS), VIDAA (Hisense/Toshiba), dan Coocaa (Coolita OS) — dikawal terus melalui perisian NEXBILL (TV masuk siap sedia melalui WiFi); smart plug masih boleh jadi alternatif atau laluan sandaran",
    },
    faq: {
      kicker: "Soalan Lazim", headline: "Soalan wajar ditanya sebelum guna NEXBILL.",
      sub: "Bukan templat FAQ generik. Ini soalan yang paling kerap ditanya pemilik outlet sewa PS semasa mempertimbangkan sistem baharu.",
      items: [
        { q: "Apa sebenarnya NEXBILL?", a: "NEXBILL ialah sistem billing sewaan all-in-one khusus untuk outlet PlayStation — merangkumi kaunter jualan & pemasa sewa ketepatan saat, kawalan automatik TV/konsol, tempahan atas talian, pengurusan keahlian, sehingga laporan kewangan, semuanya dalam satu papan pemuka tanpa perlu gabungkan pelbagai aplikasi berasingan." },
        { q: "Kenapa perlu beralih daripada catatan manual/Excel kepada NEXBILL?", a: "Kerana kebocoran duit sewa PS biasanya bukan daripada kehilangan wang tunai, tetapi daripada beza kiraan tempoh manual yang berulang setiap syif — didarab dengan puluhan transaksi sehari, itu boleh jadi kebocoran berjuta rupiah sebulan tanpa disedari sesiapa. NEXBILL mengira automatik sehingga ke saat dan merekod setiap transaksi mengikut pengguna, jadi celah itu praktikalnya tertutup." },
        { q: "NEXBILL sesuai untuk outlet jenis apa?", a: "Sesuai untuk outlet satu cawangan mahupun yang sudah ada banyak cawangan, sama ada masih menyewakan PS4 klasik, sudah naik taraf ke PS5 dengan TV 4K, mahupun bersedia menyambut era PS6. Turut sesuai untuk kafe siber atau gaming center yang menjadikan sewa konsol sebagai salah satu perkhidmatan." },
        { q: "Berapa lama proses persediaan dan bila boleh terus digunakan?", a: "Proses persediaan awal biasanya cuma 30–60 minit melalui jarak jauh (TeamViewer/AnyDesk/WhatsApp), termasuk input data unit dan harga sewa setiap konsol. Sebaik siap, sistem terus boleh digunakan pada hari itu juga — tiada tempoh latihan berhari-hari." },
        { q: "Adakah NEXBILL boleh digunakan pada semua jenis TV dan peranti?", a: "Boleh. NEXBILL serasi dengan TV analog, TV Smart OS, Android TV, TV Samsung (Tizen), LG (webOS), VIDAA (Hisense/Toshiba), dan Coocaa (Coolita OS). Android TV, Samsung, LG, VIDAA, dan Coocaa boleh hidup-mati automatik tanpa peranti tambahan; TV lain hanya perlukan smart plug (pilihan). Tanpanya pun ciri kaunter jualan, tempahan, dan laporan tetap berfungsi penuh tanpa sebarang peranti tambahan — boleh diakses dari telefon, tablet, atau komputer kaunter." },
        { q: "Bagaimana cara mula melanggan dan bagaimana aliran penggunaan hariannya?", a: "Daftar melalui laman ini, cuba percuma 30 hari, kemudian pasukan kami bantu sediakan data outlet anda dari jarak jauh. Setiap hari, staf cuma perlu tekan mula/henti pada setiap unit — sistem automatik kira bil, kawal TV, dan rekod semuanya ke laporan; tutup syif pun tinggal kira wang tunai fizikal dan sistem yang menyepadankan." },
        { q: "Perlukah sambungan internet berterusan?", a: "Tidak semestinya. Mod Luar Talian membolehkan staf memulakan, menjeda, menambah masa, dan menamatkan sesi semasa internet terputus — termasuk dari alat kawalan TV melalui aplikasi NEXBILL TV. Semua disimpan dalam peranti lalu disegerakkan automatik sebaik internet pulih. Laporan, tempahan dalam talian, dan penyegerakan antara peranti tetap memerlukan internet." },
        { q: "Adakah kontrak jangka panjang atau bayaran tersembunyi?", a: "Tiada kontrak jangka panjang dan tiada bayaran tersembunyi. Harga pelan tertera di atas — Starter setiap unit PS atau Pro setiap outlet — dan anda boleh naik/turun pelan atau berhenti melanggan bila-bila masa." },
        { q: "Bagaimana jika ada masalah pada waktu malam atau hari cuti?", a: "Ada sokongan 24 jam melalui Telegram dan WhatsApp, serta menu Khidmat Pelanggan dalam dashboard. Soalan biasa dijawab serta-merta daripada panduan NEXBILL; yang perlu disemak pasukan menjadi tiket secara automatik, dan balasan pasukan masuk ke chat yang sama. Balasan manusia diberikan pada waktu bekerja." },
      ],
    },
    footer: { alamatLabel: "Alamat:", teleponLabel: "Telefon:", emailLabel: "E-mel:", copyright: "© 2026 NEXBILL Billing System. Hak cipta terpelihara.", refundLabel: "Dasar Bayaran Balik", termsLabel: "Terma & Syarat", privacyLabel: "Dasar Privasi", followUs: "Ikuti NEXBILL", colProduk: "Produk", colSolusi: "Kategori", colSumber: "Sumber", colPerusahaan: "Syarikat", deleteAccountLabel: "Padam Akaun" },
    contact: { waLabel: "WhatsApp:", ctaTitle: "Mahu melanggan atau bertanya tentang pakej?", ctaSub: "Sembang dengan admin NEXBILL di WhatsApp", ctaButton: "Sembang Admin di WhatsApp", fab: "Tanya Admin", message: "Helo Admin NEXBILL, saya ingin melanggan NEXBILL untuk rental PS saya. Nama outlet: " },
    cookieBanner: {
      message: "Kami menggunakan kuki untuk meningkatkan pengalaman anda di laman ini dan menganalisis trafik. Dengan meneruskan, anda bersetuju dengan penggunaan kuki mengikut Dasar Kuki kami.",
      accept: "Terima",
      decline: "Tolak",
      policyLinkLabel: "Dasar Kuki",
    },
    about: {
      heroTitle: "Kami membina tulang belakang perniagaan sewa PlayStation.",
      heroLede: "NEXBILL lahir daripada pengalaman langsung menguruskan outlet sewa PS — bukan perisian generik yang dipaksakan ke industri ini, tetapi sistem yang direka dari lantai kaunter jualan sehingga laporan untung rugi, supaya pemilik outlet boleh fokus melayan pelanggan, bukan pening kira manual dalam buku tunai.",
      stats: [
        { num: "Akaun Lengkap", label: "Kunci kira-kira, untung rugi & aliran tunai automatik" },
        { num: "Sesaat", label: "Bil dikira automatik, tanpa kiraan manual" },
        { num: "24 Jam", label: "Sistem tempahan atas talian sendiri" },
        { num: "Sokongan", label: "Keutamaan melalui WhatsApp, bila-bila masa" },
      ],
      values: [
        { num: "01", title: "Dibina dari lapangan", desc: "Bukan perisian generik yang ditampal — setiap ciri lahir daripada aliran kerja sebenar kaunter jualan sewa PS, dari buka syif sehingga tutup tunai." },
        { num: "02", title: "Telus sehingga ke saat", desc: "Pemasa sewa dikira dengan tepat sesaat, laporan kewangan tersusun automatik — tiada percanggahan yang boleh bersembunyi di sebaliknya." },
        { num: "03", title: "Berkembang bersama outlet anda", desc: "Dari satu outlet satu unit sehingga multi-cawangan puluhan konsol, sistemnya sama — cuma skalanya yang berubah." },
      ],
      ctaTitle: "Bersedia uruskan sewa PS anda dengan lebih kemas?", ctaButton: "Mula Percuma 30 Hari",
    },
    // MS/TH/VI/FIL pillar articles don't exist as separate translated pages yet (only ID and EN
    // do — see src/app/en/*) — these link to the ID originals for now, with just the link LABEL
    // translated, rather than 404ing or silently falling back to English.
    pillarLinks: {
      heading: "Ketahui Lebih Lanjut Tentang NEXBILL",
      items: [
        { label: "Cara kerja billing sewa PS tepat ke saat", href: "/billing-rental-ps" },
        { label: "Aplikasi sewa PS untuk operasi harian", href: "/aplikasi-rental-ps" },
        { label: "Skop lengkap perisian sewa PS", href: "/software-rental-ps" },
        { label: "Sistem sewa PS untuk pelbagai cawangan", href: "/sistem-rental-ps" },
        { label: "Starting a PS rental business: costs & first steps", href: "/en/blog/ps-rental-business" },
        { label: "How to set up PS rental billing with automatic timers", href: "/en/blog/ps-rental-business/how-to-set-up-ps-rental-billing" },
      ],
    },
  },

  th: {
    nav: { home: "หน้าแรก", solusi: "โซลูชัน", fitur: "ฟีเจอร์", harga: "ราคา", faq: "คำถามที่พบบ่อย", artikel: "บทความ", about: "เกี่ยวกับเรา", daftar: "สมัครสมาชิก", login: "เข้าสู่ระบบ", masuk: "เข้าสู่ระบบ", daftarAkun: "สร้างบัญชี", produk: "ผลิตภัณฑ์", demo: "เดโม", mFitur: "ฟีเจอร์ทั้งหมด", mTv: "ควบคุมทีวีอัตโนมัติ", mBilling: "ระบบบิลเช่า PS", mAplikasi: "แอปเช่า PS", mSoftware: "ซอฟต์แวร์เช่า PS", mSistem: "ระบบเช่า PS", mBlog: "บล็อก", mCaraMulai: "เริ่มต้นใช้งาน" },
    hero: {
      eyebrow: "⚡ ระบบคิดเงินร้านเช่า PlayStation แบบครบวงจร",
      lede: "ระบบเดียวจัดการร้านเช่า PS ของคุณครบทุกขั้นตอน — แคชเชียร์ ควบคุมเครื่องอัตโนมัติ จองออนไลน์ ไปจนถึงรายงานการเงินแบบเรียลไทม์",
      cta: "เริ่มใช้งานฟรี",
    },
    intro: {
      h1: "โปรแกรมคิดเงินร้านเช่า PS และแคชเชียร์ PlayStation",
      headlinePre: "ร้านเช่า PS ของคุณคึกคักขึ้นเรื่อยๆ แต่ ",
      headlineHighlight: "เงินสดหายไปไหนกันแน่?",
      sub: "NEXBILL คือระบบคิดเงินร้านเช่าแบบครบวงจรสำหรับ PS4, PS5 ไปจนถึง PS6 — รวมแคชเชียร์ ควบคุมเครื่องอัตโนมัติ จองออนไลน์ ระบบสมาชิก ไปจนถึงรายงานกำไรขาดทุนไว้ในแดชบอร์ดอัจฉริยะเดียว",
      ctaPrimary: "ทดลองใช้ฟรี 30 วัน →",
      ctaGhost: "ดูฟีเจอร์ทั้งหมด",
      note: "ไม่มีสัญญาผูกมัดระยะยาว · ทีมงานช่วยติดตั้งให้ · ยกเลิกได้ทุกเมื่อ",
      trustStrong: "ระบบบัญชีคู่ครบถ้วนอัตโนมัติ",
      trustSuffix: "— สร้างและใช้งานทุกวันในร้านเช่า PS ของเราเอง",
      mediaBadge: "แดชบอร์ดเรียลไทม์",
      floatingUnits: { label: "เครื่องที่ใช้งานอยู่", value: "12" },
      floatingBooking: { label: "การจอง", value: "19:00 น." },
      floatingRevenue: { label: "รายได้วันนี้", value: "Rp2.450.000" },
      stats: [
        { num: "รองรับ", label: "ใช้ได้กับ Android TV, Samsung, LG, VIDAA, Coocaa และทีวีอนาล็อก" },
        { num: "เรียลไทม์", label: "ดูยอดขายและสถานะเครื่องผ่านมือถือ" },
        { num: "ทุกวินาที", label: "คำนวณบิลอัตโนมัติ ไม่ต้องนับเอง" },
        { num: "24 ชม.", label: "ระบบจองออนไลน์ด้วยตัวเอง" },
      ],
    },
    showcase: {
      kicker: "ดูของจริง", title: "ทุกฟีเจอร์ในหน้าจอเดียว",
      sub: "เลื่อนดูตัวอย่างแดชบอร์ด วิดีโอสาธิตการควบคุมเครื่อง และเรื่องราวจากร้านที่ใช้ NEXBILL อยู่แล้ว",
      dashboardLabel: "แดชบอร์ดเรียลไทม์",
      unitLabel: "ควบคุมเครื่องอัตโนมัติ", unitHint: "ลากเพื่อเลื่อน →",
      quote: "ตั้งแต่ใช้ NEXBILL ปิดกะใช้เวลาแค่ 5 นาที — เมื่อก่อนใช้เวลาเป็นชั่วโมง", quoteAuthor: "— ร้าน Gaming Corner, จาการ์ตา",
      bookingLabel: "จองออนไลน์ 24 ชั่วโมง", screenshotHint: "ภาพหน้าจอเร็วๆ นี้",
      statNum: "ไม่ต้องใช้ PC",
      statLabel: "ควบคุมทีวีผ่านมือถือ Android ไม่ต้องมีคอมพิวเตอร์แคชเชียร์",
      kasirLabel: "วิดีโอสาธิตแคชเชียร์", videoHint: "วิดีโอเร็วๆ นี้",
      laporanLabel: "รายงานการเงินอัตโนมัติ",
    },
    solusi: {
      kicker: "ทำไมต้องใช้ระบบนี้", title: "ปัญหาที่เจ้าของร้านเช่า PS มักเจอ",
      sub: "ไม่ใช่เพราะลูกค้าน้อย — การรั่วไหลของร้านเช่า PS ส่วนใหญ่เกิดขึ้นเงียบๆ ในบันทึกกะประจำวัน",
      points: [
        { word: "เงินรั่ว", title: "เงินสดรั่วไหลแบบมองไม่เห็น", desc: "ความคลาดเคลื่อนในการคิดเวลาระหว่างกะ — คูณด้วยธุรกรรมหลายสิบครั้งต่อวัน อาจกลายเป็นเงินรั่วหลักล้านรูเปียห์ต่อเดือนโดยไม่มีใครรู้ตัว" },
        { word: "เครื่องวุ่นวาย", title: "จัดการเครื่อง PS/ทีวีสับสน", desc: "แต่ละเครื่อง (PS4, PS5) มีสภาพต่างกัน หากไม่มีการบันทึกแยกรายเครื่อง ลูกค้าจะร้องเรียนง่ายเพราะได้รับเครื่องผิด" },
        { word: "ทีวีแบบแมนวล", title: "เปิด/ปิดทีวียังต้องทำเอง", desc: "พนักงานต้องเดินไปที่แต่ละเครื่องเพื่อเปิด/ปิดทีวีและ PS ด้วยมือทุกรอบ — เสียเวลาและเสี่ยงเกินเวลาที่กำหนด" },
        { word: "คิดราคาผิด", title: "คำนวณอัตราค่าเช่าผิดพลาด", desc: "อัตรารายชั่วโมง แพ็กเกจประหยัด และราคาสมาชิกสับสนง่ายเมื่อคำนวณด้วยมือ — ลูกค้าร้องเรียน หรือร้านขาดทุนเพราะเก็บเงินน้อยไป" },
        { word: "เครื่องว่างงาน", title: "เครื่องว่างงานโดยไม่รู้ตัว", desc: "เครื่องที่แทบไม่มีคนเช่ายังคงมีค่าไฟและค่าบำรุงรักษาโดยไม่สร้างรายได้ — หากไม่มีข้อมูลการใช้งานรายเครื่อง ก็ยากที่จะรู้ว่าเครื่องไหนควรโปรโมทหรือขายทิ้ง" },
        { word: "อุปกรณ์เสียหาย", title: "จอย/อุปกรณ์หายหรือเสียหาย", desc: "จอย เมมโมรี่การ์ด ไปจนถึงสายไฟหายหรือเสียหายโดยไม่รู้ว่าใครเช่าคนล่าสุด — ร้านต้องควักเงินซื้อใหม่โดยไม่มีใครรับผิดชอบ" },
        { word: "เงินมัดจำรั่ว", title: "เงินมัดจำลูกค้าไม่มีการควบคุม", desc: "เงินมัดจำจดบนกระดาษหรือจำเอาโดยพนักงาน — ลืมคืนง่าย หรือแย่กว่านั้นถูกนำไปใช้เงียบๆ เพื่อปิดยอดเงินสดที่ขาด" },
        { word: "กำไรไม่ชัด", title: "เจ้าของไม่รู้กำไรที่แท้จริง", desc: "ร้านคึกคักไม่ได้แปลว่ากำไร — หากไม่มีรายงานต้นทุนเทียบรายได้ที่ชัดเจน เจ้าของมักรู้ตัวว่าขาดทุนตอนที่สายไปแล้ว" },
      ],
    },
    fitur: {
      kicker: "ฟีเจอร์ครบครัน", title: "ทุกสิ่งที่ร้านเช่า PS ต้องการ ในระบบเดียว",
      sub: "ไม่ใช่แค่แคชเชียร์ สิบสองโมดูลนี้ครอบคลุมการทำงานทั้งหมดของร้าน — ตั้งแต่ลูกค้านั่งลงครั้งแรก หน้าจอทีวีในแต่ละห้อง ไปจนถึงรายงานกำไรขาดทุนสิ้นเดือน",
      catalogCta: "ดูแคตตาล็อกฟีเจอร์ทั้งหมด", catalogNote: "18 หมวด ฟีเจอร์กว่า 100 รายการ — พิมพ์หรือบันทึกเป็น PDF ได้", gapCta: "ดู 7 ข้อได้เปรียบที่แอปอื่นยังไม่มี",
      items: [
        { title: "นาฬิกาจับเวลาเช่าละเอียดถึงวินาที", desc: "แตะเริ่ม ระบบคำนวณระยะเวลาและค่าบริการอัตโนมัติถึงวินาที — แม่นยำทั้งอัตรารายชั่วโมง แพ็กเกจประหยัด หรือราคาสมาชิก โดยไม่ต้องใช้นาฬิกาจับเวลาหรือเครื่องคิดเลข" },
        { title: "จัดการเครื่อง PS4, PS5 และ PS6", desc: "แต่ละเครื่องถูกบันทึกแยกกันพร้อมสภาพ ประเภททีวี และประวัติการใช้งาน ลูกค้าที่จองออนไลน์รู้ชัดเจนว่าเครื่องรุ่นไหนว่างและสเปกเป็นอย่างไร" },
        { title: "ควบคุมทีวีและเครื่องเล่นอัตโนมัติ", desc: "ทีวีและเครื่องเล่นเปิดอัตโนมัติเมื่อเริ่มรอบและปิดเมื่อหมดเวลา — ผ่านแอป NEXBILL TV, NexbillAgent หรือสมาร์ทปลั๊ก ทีวี Samsung (Tizen) ผ่านการทดสอบจริงแล้วว่าเปิดและเข้าสแตนด์บายผ่าน WiFi ได้โดยไม่ต้องใช้สมาร์ทปลั๊ก (LG ก็เช่นกัน) ทีวี VIDAA (Hisense/Toshiba) และ Coocaa ก็ควบคุมด้วย NexbillAgent ผ่าน WiFi: สลับไป HDMI ของคอนโซลเมื่อเริ่มรอบและเข้าสแตนด์บายเมื่อจบ และหากเส้นทางหนึ่งล้มเหลว NEXBILL จะสลับไปเส้นทางสำรองโดยอัตโนมัติ" },
        { title: "แคชเชียร์และ POS รับชำระหลายช่องทาง", desc: "รวมรายการค่าเช่า อาหาร/เครื่องดื่ม และอุปกรณ์เสริมเป็นบิลเดียว รับเงินสด QRIS อีวอลเล็ต ไปจนถึงบัตร โดยไม่ต้องคิดแยกใบเสร็จเอง" },
        { title: "จองออนไลน์ 24 ชั่วโมง", desc: "ลูกค้าเช็กช่วงเวลาว่างและจองเองผ่านหน้าร้านของคุณได้ทุกเมื่อ พร้อมรหัสการจองสำหรับเช็กสถานะและเช็กอินที่แคชเชียร์ได้รวดเร็ว" },
        { title: "จัดการกะและรายงานการเงิน", desc: "ปิดกะด้วยการนับเงินแยกตามมูลค่าที่ระบบจับคู่ให้อัตโนมัติ กำไรขาดทุนและกระแสเงินสดเป็นระเบียบโดยไม่ต้องสรุปมือใน Excel" },
        { title: "ระบบสมาชิกและ CRM ลูกค้า", desc: "ระบบสมาชิกพร้อมยอดคงเหลือ/แต้ม ประวัติการมาใช้บริการ และคะแนนความน่าเชื่อถือของลูกค้า (ฐานข้อมูลทุจริต) — สังเกตลูกค้ามีปัญหาก่อนร้านคุณเสียหาย" },
        { title: "หลายร้านและหลายสาขา", desc: "จัดการหลายสาขาจากบัญชีเจ้าของเดียว ดูยอดขาย พนักงาน และผลงานของแต่ละร้านแยกหรือรวมกันแบบเรียลไทม์จากมือถือ" },
        { title: "สิทธิ์การเข้าถึงพนักงานและบันทึกตรวจสอบ", desc: "พนักงานแต่ละคนล็อกอินด้วยบัญชีและสิทธิ์ของตัวเอง — ทุกธุรกรรมถูกบันทึกตามผู้ใช้ ชัดเจนว่าใครรับผิดชอบหากมีความคลาดเคลื่อน" },
        { title: "แอป NEXBILL TV", desc: "ติดตั้งบน Android TV แล้วจับคู่ด้วยรหัส 6 หลัก — ไม่ต้องใช้ PC และ ADB พนักงานเริ่ม เพิ่มเวลา และจบเซสชันได้จากรีโมททีวีด้วย PIN พนักงาน ตัวจับเวลายังทำงานแม้อินเทอร์เน็ตหลุด เร็วๆ นี้: แอป NEXBILL TV สำหรับทีวี Samsung (Tizen)" },
        { title: "ปฏิทินธุรกิจ (Pro)", desc: "สภาพอากาศ BMKG ตามหมู่บ้านของร้าน วันหยุดราชการ ปิดเทอมและช่วงสอบ และตารางฟุตบอล — เทียบกับยอดขายของร้านเองเพื่อเตรียมรับวันเงียบและวันคึกคัก" },
        { title: "AI ที่เข้าใจทั้งร้าน", desc: "ถามด้วยภาษาทั่วไป: AI อ่านข้อมูลการเช่าและการจอง กะ สต็อก F&B, NEXBILL TV ปฏิทินธุรกิจ และการเงิน แล้วแนะนำโปรโมชันและสต็อกสำหรับ 7 วันข้างหน้า รวมในแพ็กเกจ Pro ส่วน Starter ผ่าน Add-on" },
      ],
    },
    gap: {
      kicker: "มีเฉพาะ NEXBILL",
      title: "สิ่งที่แอปบิลลิ่งร้านเช่า PS อื่นยังไม่มี",
      sub: "แอปคิดเงินร้านเช่า PS แทบทุกตัวมีตัวจับเวลา แคชเชียร์ การจอง และควบคุมทีวีแล้ว เจ็ดเรื่องด้านล่างนี้คือสิ่งที่ทำให้ NEXBILL แตกต่าง",
      colUs: "NEXBILL", colOthers: "แอปอื่น*", yes: "มี", notListed: "ไม่ได้ระบุ",
      items: [
        { title: "บัญชีครบวงจรอัตโนมัติ", desc: "สมุดรายวัน งบดุล งบกระแสเงินสด ลูกหนี้/เจ้าหนี้ และการปิดงวด สร้างเองจากรายการแคชเชียร์ — ไม่ใช่แค่สรุปยอดขาย" },
        { title: "รายงานพร้อมส่งนักบัญชี ธนาคาร และภาษี", desc: "งบการเงินรูปแบบ SAK EMKM พร้อมหมายเหตุประกอบงบการเงิน (CALK) ส่งออกเป็น PDF/Excel ได้" },
        { title: "สินทรัพย์และค่าเสื่อมราคาอัตโนมัติ", desc: "คอนโซล ทีวี และอุปกรณ์ถูกบันทึกเป็นสินทรัพย์ คำนวณและลงบัญชีค่าเสื่อมราคาทุกเดือน" },
        { title: "PPOB เชื่อมกับเงินสดและบัญชี", desc: "เติมเงินมือถือ โทเคนไฟฟ้า และถอนเงินสด เข้าเงินสดกะเดียวกันและปรากฏในรายงานการเงิน" },
        { title: "แยกเงินขาดเกินตามแหล่งที่มา", desc: "ตอนปิดกะ ตรวจเงินขาดเกินแยกตามแหล่ง: เงินสด QRIS PPOB เงินฝาก และการโอน — รู้ว่าเงินหายจากตรงไหน" },
        { title: "6 ภาษา", desc: "อินโดนีเซีย อังกฤษ มาเลย์ ไทย ฟิลิปปินส์ และเวียดนาม — สำหรับพนักงานจากทุกที่และร้านนอกอินโดนีเซีย" },
        { title: "ปฏิทินธุรกิจ: สภาพอากาศ + ตารางฟุตบอล", desc: "พยากรณ์อากาศ BMKG ตามหมู่บ้านของร้าน ตารางลีกที่เลือกรวมถึงลีกอินโดนีเซีย และภาพรวม 7 วันข้างหน้าเทียบกับยอดขายของร้านคุณ" },
      ],
      note: "*เปรียบเทียบกับหน้าเว็บทางการของแอปบิลลิ่งร้านเช่า PS อื่น 9 ตัว เมื่อ 10 ตุลาคม 2026 \"ไม่ได้ระบุ\" หมายถึงฟีเจอร์นั้นไม่มีอยู่ในเว็บไซต์ของเขา ซึ่งอาจเปลี่ยนไปแล้ว แถวปฏิทินธุรกิจตรวจสอบซ้ำเมื่อ 29 ตุลาคม 2026",
    },
    appShowcase: {
      kicker: "แอป Android",
      title: "แดชบอร์ดครบในมือคุณ",
      sub: "ดูยอดขาย เปิดบิล และบริการลูกค้าได้จากมือถือ — หน้าจอเดียวกับแดชบอร์ด ออกแบบมาสำหรับจอเล็ก",
      androidTitle: "NEXBILL สำหรับ Android",
      androidSub: "ติดตั้งแอป NEXBILL บนมือถือหรือแท็บเล็ต Android: ใบเสร็จผ่านบลูทูธ สแกนบาร์โค้ด และแจ้งเตือนเซสชันและการจองแม้ปิดแอป",
      playSoon: "เร็วๆ นี้บน Google Play",
      playBeta: "ร่วมทดสอบแบบปิดบน Google Play →",
      worksWith: "ใช้งานร่วมกับ",
      altDashboard: "แดชบอร์ด NEXBILL บนมือถือ: สรุปรายได้วันนี้",
      altRental: "บิลร้านเช่า PS บนมือถือ: นาฬิกาเวลาที่เหลือและยอดที่กำลังคิด",
      bullets: ["บิลร้านเช่า PS และแคชเชียร์ F&B จากมือถือ — ไม่ต้องมี PC", "ใบเสร็จบลูทูธแตะครั้งเดียว และสแกนบาร์โค้ดด้วยกล้อง", "แจ้งเตือนเซสชันใกล้หมด การจองใหม่ และ QRIS เข้า แม้ปิดแอป"],
      availableOn: "พร้อมใช้บน",
      chipRevenueLabel: "รายได้วันนี้",
      chipTimeLabel: "เวลาที่เหลือ · PS 1",
      worksWithSub: "เชื่อมต่อกับอุปกรณ์และการชำระเงินที่คุณใช้อยู่แล้ว",
      caps: {"tuya": "ปลั๊กอัจฉริยะ", "tasmota": "รีเลย์ MQTT", "googleTv": "ควบคุมทีวีอัตโนมัติ", "qris": "ชำระเงิน QR", "ipaymu": "เพย์เมนต์เกตเวย์", "samsungTizen": "ควบคุมทีวี Samsung ผ่าน WiFi", "lgWebos": "ควบคุมทีวี LG ผ่าน WiFi", "vidaa": "ทีวี Hisense/Toshiba ผ่าน WiFi", "coolita": "ทีวี Coocaa ผ่าน WiFi"},
    },
    demo: {
      kicker: "ทดลองเดโม",
      title: "ลองใช้ NEXBILL ได้เลย ไม่ต้องสมัคร",
      sub: "เข้าสู่ระบบด้วยบัญชีเดโมและสำรวจทุกฟีเจอร์: บิลลิ่งร้านเช่า PS แคชเชียร์ การจอง รายงาน จนถึงบัญชี",
      emailLabel: "อีเมล",
      passwordLabel: "รหัสผ่าน",
      cta: "เข้าสู่เดโม",
      copy: "คัดลอก",
      copied: "คัดลอกแล้ว",
      note: "บัญชีเดโมใช้ร่วมกันหลายคน — อย่าใส่ข้อมูลจริง ข้อมูลอาจถูกรีเซ็ตได้ตลอดเวลา",
      signup: "หรือสมัครฟรีสำหรับร้านของคุณ",
    },
    leak: {
      kicker: "เครื่องคิดเลขเงินรั่วไหล",
      title: "ร้านของคุณเสียเงินไปเท่าไรในแต่ละเดือน?",
      sub: "กรอกตัวเลขของร้านคุณเอง — ดูผลต่อเดือนและต่อปีทันที เทียบกับค่าใช้จ่าย NEXBILL",
      items: [
        { title: "เงินสดขาด", desc: "เงินสดขาดทุกครั้งที่ปิดกะ" },
        { title: "นาทีที่ไม่ได้คิดเงิน", desc: "ลืมเริ่ม/หยุดจับเวลา ปัดเศษลง หรือพนักงาน \"แถม\"" },
        { title: "ค่าไฟทีวีที่ไม่มีเซสชัน", desc: "ทีวีและเครื่องเกมที่เปิดทิ้งไว้ตอนไม่มีคนเล่น" },
      ],
      cta: "คำนวณเงินรั่วไหลของร้านฉัน",
      note: "ฟรี ไม่ต้องสมัคร ส่งผลทาง WhatsApp ได้",
      footerLabel: "เครื่องคิดเลขเงินรั่วไหล",
    },
    mobile: {
      kicker: "แคชเชียร์ไม่ต้องมี PC", title: "แค่มือถือ Android — ร้านพร้อมใช้งาน",
      sub: "ไม่ต้องซื้อคอมพิวเตอร์แคชเชียร์ เปิด NEXBILL บนมือถือ Android จับคู่เครื่องพิมพ์ความร้อนบลูทูธ แล้วบริหารงานประจำวันได้จากมือถือ",
      items: [
        { title: "มือถือคือเครื่องแคชเชียร์", desc: "เริ่ม/หยุดเซสชันเช่า แคชเชียร์อาหาร การจอง สมาชิก และปิดกะได้จากมือถือ สแกนบาร์โค้ดสินค้าและ QR บัตรสมาชิกด้วยกล้องมือถือ" },
        { title: "ใบเสร็จบลูทูธแตะครั้งเดียว", desc: "พิมพ์ใบเสร็จไปยังเครื่องพิมพ์ความร้อน 58/80 มม. ผ่านบลูทูธโดยไม่ต้องเปิดหน้าต่างพิมพ์ เครื่องพิมพ์บลูทูธแบบ Classic ใช้ผ่านแอป RawBT ได้" },
        { title: "ควบคุมทีวีจากมือถือ", desc: "ทีวีที่ใช้ปลั๊กอัจฉริยะ WiFi เปิด/ปิดอัตโนมัติจากมือถือ ส่วน Android TV แค่ติดตั้งแอป NEXBILL TV (รหัส 6 หลัก ไม่ต้องใช้ PC) หรือใช้ Relay Agent บนอุปกรณ์ของร้าน" },
        { title: "แจ้งเตือนแม้ปิดแอป", desc: "เซสชันใกล้หมด คำสั่งจาก QR ลูกค้า การจองออนไลน์ การชำระ QRIS และสรุปกะ แสดงบนมือถือทันที" },
      ],
      note: "ยังใช้คอมพิวเตอร์ได้ทุกเมื่อ — ข้อมูลเดียวกัน อัปเดตแบบเรียลไทม์ทุกอุปกรณ์",
      cta: "ทดลองใช้ฟรี 30 วัน",
    },
    harga: {
      kicker: "ราคา", title: "จ่ายตามขนาดร้านของคุณ",
      sub: "เริ่มต้นด้วย Starter คิดตามจำนวนเครื่อง PS สำหรับงานประจำวัน หรือเลือก Pro ราคาเดียวต่อสาขาพร้อมทุกฟีเจอร์ ทดลองใช้ฟรี 30 วันโดยเปิดทุกฟีเจอร์ Pro",
      monthly: "รายเดือน", annual: "รายปี", annualNote: "จ่าย {n} เดือน ใช้ได้ 12 เดือน", perYear: "/ปี",
      trialNote: "ฟรี 30 วัน เปิดทุกฟีเจอร์ Pro ค่าใช้จ่ายเดียวนอกค่าสมาชิกคือสมาร์ทปลั๊ก (ไม่บังคับ) สำหรับทีวีที่ไม่ใช่ Android",
      multiNote: "มีหลายสาขา? สาขา Pro ที่ 2 เป็นต้นไปประหยัด {pct}% ต่อสาขา — ทุกสาขารวมในใบแจ้งหนี้เดียว",
      starter: {
        plan: "Starter", tagline: "สำหรับงานเช่าประจำวัน", priceSuffix: "/เครื่อง/เดือน", minNote: "ขั้นต่ำ {n} เครื่อง · เริ่ม {amount}/เดือน",
        feats: [
          "บิลและตัวจับเวลาเช่าละเอียดถึงวินาที",
          "แคชเชียร์อาหาร จองออนไลน์ และสมาชิก",
          "ฐานข้อมูลคะแนนความน่าเชื่อถือลูกค้า (ทุจริต)",
          "ควบคุมทีวีอัตโนมัติ (Android TV และสมาร์ทปลั๊ก)",
          "QR ลูกค้าประจำบูธและแจ้งเตือนเวลาบนทีวี",
          "รายงานยอดขาย กะ และสรุปกำไรขาดทุน",
          "บันทึกค่าใช้จ่ายและเช่ากลับบ้าน",
          "AI เป็นส่วนเสริม",
        ],
        cta: "เริ่มด้วย Starter",
      },
      pro: {
        badge: "⚡ ครบที่สุด", plan: "Pro", tagline: "ทุกฟีเจอร์ ไม่จำกัดเครื่อง", priceSuffix: "/สาขา/เดือน",
        feats: [
          "ไม่จำกัดเครื่อง PS + ทุกอย่างใน Starter",
          "บัญชีครบถ้วน: งบดุล กระแสเงินสด ปิดบัญชี",
          "จัดการสินทรัพย์และค่าเสื่อมราคา PPOB",
          "ระบบป้องกันการทุจริตกะอัตโนมัติ",
          "รวม AI Business Assistant ที่เชื่อมกับทุกฟีเจอร์",
          "ปฏิทินธุรกิจ: สภาพอากาศ วันหยุดราชการและปิดเทอม ตารางฟุตบอล",
          "หลายสาขาในบัญชีเจ้าของเดียว",
          "ติดตั้งเริ่มต้นทางไกล — ฟรี ไม่มีค่าบริการ",
          "อัปเดตฟีเจอร์ใหม่ฟรีตลอดไปและซัพพอร์ตด่วนทาง WhatsApp",
        ],
        cta: "เริ่มด้วย Pro",
      },
      payLabel: "ชำระเงินปลอดภัยผ่าน iPaymu — รับทุกช่องทางการชำระเงิน",
      payBadges: ["QRIS", "โอนผ่านธนาคาร / VA", "อีวอลเล็ต", "บัตรเครดิต/เดบิต", "เคาน์เตอร์ร้านสะดวกซื้อ"],
      addonTag: "ทางเลือกเสริม", addonTitle: "สมาร์ทปลั๊กที่เชื่อมต่อกับระบบ NEXBILL", addonFromPrefix: "เริ่มต้นที่ ", addonPriceSuffix: "/ชิ้น ซื้อครั้งเดียว",
      addonDesc: "ค่าใช้จ่ายเดียวนอกเหนือจากค่าสมัครสมาชิก — สำหรับควบคุมเปิด/ปิดทีวีและเครื่องเล่นอัตโนมัติ",
      compatNeedLabel: "ต้องใช้สมาร์ทปลั๊ก:", compatNeedText: "ทีวีอนาล็อก/จอตู้ ทีวีดิจิทัลทั่วไป และสมาร์ททีวีอื่นที่ยังไม่รองรับ (เช่น Viva OS)",
      compatSkipLabel: "ไม่จำเป็น:", compatSkipText: "Android TV, ทีวี Samsung (Tizen), LG (webOS), VIDAA (Hisense/Toshiba) และ Coocaa (Coolita OS) — ควบคุมได้โดยตรงผ่านซอฟต์แวร์ NEXBILL (ทีวีเข้าสแตนด์บายผ่าน WiFi) ยังใช้สมาร์ทปลั๊กเป็นทางเลือกหรือเส้นทางสำรองได้",
    },
    faq: {
      kicker: "คำถามที่พบบ่อย", headline: "คำถามที่ควรถามก่อนใช้ NEXBILL",
      sub: "ไม่ใช่ FAQ ทั่วไป นี่คือคำถามที่เจ้าของร้านเช่า PS ถามบ่อยที่สุดเมื่อพิจารณาระบบใหม่",
      items: [
        { q: "NEXBILL คืออะไรกันแน่?", a: "NEXBILL คือระบบคิดเงินร้านเช่าแบบครบวงจรสำหรับร้าน PlayStation โดยเฉพาะ — ครอบคลุมแคชเชียร์และนาฬิกาจับเวลาละเอียดถึงวินาที ควบคุมทีวี/เครื่องเล่นอัตโนมัติ จองออนไลน์ จัดการสมาชิก ไปจนถึงรายงานการเงิน ทั้งหมดในแดชบอร์ดเดียวโดยไม่ต้องรวมแอปหลายตัวเอง" },
        { q: "ทำไมต้องเปลี่ยนจากการจดมือ/Excel มาใช้ NEXBILL?", a: "เพราะเงินรั่วของร้านเช่า PS มักไม่ได้มาจากเงินสดหาย แต่มาจากความคลาดเคลื่อนในการคิดเวลาด้วยมือที่เกิดซ้ำทุกกะ — คูณด้วยธุรกรรมหลายสิบครั้งต่อวัน อาจกลายเป็นเงินรั่วหลักล้านต่อเดือนโดยไม่มีใครรู้ตัว NEXBILL คำนวณอัตโนมัติถึงวินาทีและบันทึกทุกธุรกรรมตามผู้ใช้ ทำให้ช่องโหว่นั้นแทบปิดสนิท" },
        { q: "NEXBILL เหมาะกับร้านแบบไหน?", a: "เหมาะทั้งร้านสาขาเดียวและร้านที่มีหลายสาขาแล้ว ไม่ว่าจะยังให้เช่า PS4 รุ่นคลาสสิก อัปเกรดเป็น PS5 กับทีวี 4K แล้ว หรือเตรียมพร้อมสำหรับยุค PS6 นอกจากนี้ยังเหมาะกับร้านอินเทอร์เน็ตหรือศูนย์เกมที่ให้บริการเช่าเครื่องเล่นเป็นหนึ่งในบริการ" },
        { q: "ติดตั้งใช้เวลานานแค่ไหน แล้วเริ่มใช้ได้เมื่อไหร่?", a: "การติดตั้งเริ่มต้นมักใช้เวลาแค่ 30–60 นาทีผ่านระบบทางไกล (TeamViewer/AnyDesk/WhatsApp) รวมถึงการกรอกข้อมูลเครื่องและราคาเช่าของแต่ละเครื่อง เสร็จแล้วใช้งานได้ทันทีในวันนั้นเลย ไม่ต้องผ่านการฝึกอบรมหลายวัน" },
        { q: "NEXBILL ใช้ได้กับทีวีและอุปกรณ์ทุกประเภทหรือไม่?", a: "ได้ NEXBILL รองรับทีวีอนาล็อก ทีวี Smart OS, Android TV, ทีวี Samsung (Tizen), LG (webOS), VIDAA (Hisense/Toshiba) และ Coocaa (Coolita OS) โดย Android TV, Samsung, LG, VIDAA และ Coocaa เปิด/ปิดอัตโนมัติได้โดยไม่ต้องใช้อุปกรณ์เสริม ส่วนทีวีอื่นใช้สมาร์ทปลั๊ก (ทางเลือกเสริม) และแม้ไม่มีสมาร์ทปลั๊ก ฟีเจอร์แคชเชียร์ การจอง และรายงานยังทำงานได้เต็มรูปแบบโดยไม่ต้องใช้อุปกรณ์เสริมใดๆ — เข้าถึงได้จากมือถือ แท็บเล็ต หรือคอมพิวเตอร์แคชเชียร์" },
        { q: "เริ่มสมัครสมาชิกยังไง และใช้งานประจำวันเป็นอย่างไร?", a: "สมัครผ่านหน้านี้ ทดลองใช้ฟรี 30 วัน จากนั้นทีมงานช่วยตั้งค่าข้อมูลร้านของคุณจากระยะไกล ในแต่ละวัน พนักงานแค่แตะเริ่ม/หยุดที่แต่ละเครื่อง — ระบบคำนวณค่าบริการ ควบคุมทีวี และบันทึกทุกอย่างลงรายงานอัตโนมัติ ปิดกะก็แค่นับเงินสดจริงแล้วให้ระบบจับคู่ให้" },
        { q: "จำเป็นต้องมีอินเทอร์เน็ตตลอดเวลาหรือไม่?", a: "ไม่จำเป็นเสมอไป โหมดออฟไลน์ช่วยให้พนักงานเริ่ม หยุดชั่วคราว เพิ่มเวลา และจบเซสชันได้แม้อินเทอร์เน็ตหลุด — รวมถึงจากรีโมททีวีผ่านแอป NEXBILL TV ทุกอย่างบันทึกไว้ในอุปกรณ์และซิงก์อัตโนมัติเมื่ออินเทอร์เน็ตกลับมา รายงาน การจองออนไลน์ และการซิงก์ระหว่างอุปกรณ์ยังต้องใช้อินเทอร์เน็ต" },
        { q: "มีสัญญาผูกมัดระยะยาวหรือค่าใช้จ่ายแอบแฝงหรือไม่?", a: "ไม่มีสัญญาผูกมัดระยะยาวและไม่มีค่าใช้จ่ายแอบแฝง ราคาแพ็กเกจแสดงไว้ด้านบน — Starter คิดต่อเครื่อง PS หรือ Pro คิดต่อสาขา — และคุณอัปเกรด ลดแพ็กเกจ หรือยกเลิกได้ทุกเมื่อ" },
        { q: "ถ้ามีปัญหาตอนกลางคืนหรือวันหยุดล่ะ?", a: "มีซัพพอร์ต 24 ชั่วโมงทาง Telegram และ WhatsApp รวมถึงเมนูบริการลูกค้าในแดชบอร์ด คำถามทั่วไปตอบได้ทันทีจากคู่มือ NEXBILL เรื่องที่ทีมต้องตรวจจะกลายเป็นทิกเก็ตอัตโนมัติ และคำตอบจากทีมจะเข้ามาในแชตเดียวกัน ทีมงานตอบกลับในเวลาทำการ" },
      ],
    },
    footer: { alamatLabel: "ที่อยู่:", teleponLabel: "โทรศัพท์:", emailLabel: "อีเมล:", copyright: "© 2026 NEXBILL Billing System สงวนลิขสิทธิ์", refundLabel: "นโยบายการคืนเงิน", termsLabel: "ข้อกำหนดและเงื่อนไข", privacyLabel: "นโยบายความเป็นส่วนตัว", followUs: "ติดตาม NEXBILL", colProduk: "ผลิตภัณฑ์", colSolusi: "หมวดหมู่", colSumber: "แหล่งข้อมูล", colPerusahaan: "บริษัท", deleteAccountLabel: "ลบบัญชี" },
    contact: { waLabel: "WhatsApp:", ctaTitle: "ต้องการสมัครใช้งานหรือสอบถามแพ็กเกจ?", ctaSub: "แชตกับแอดมิน NEXBILL ทาง WhatsApp", ctaButton: "แชตกับแอดมินทาง WhatsApp", fab: "ถามแอดมิน", message: "สวัสดีแอดมิน NEXBILL ฉันต้องการสมัครใช้ NEXBILL สำหรับร้านเช่า PS ของฉัน ชื่อร้าน: " },
    cookieBanner: {
      message: "เราใช้คุกกี้เพื่อปรับปรุงประสบการณ์ของคุณบนเว็บไซต์นี้และวิเคราะห์การเข้าชม การใช้งานต่อถือว่าคุณยอมรับการใช้คุกกี้ตามนโยบายคุกกี้ของเรา",
      accept: "ยอมรับ",
      decline: "ปฏิเสธ",
      policyLinkLabel: "นโยบายคุกกี้",
    },
    about: {
      heroTitle: "เราสร้างกระดูกสันหลังของธุรกิจร้านเช่า PlayStation",
      heroLede: "NEXBILL เกิดจากประสบการณ์ตรงในการบริหารร้านเช่า PS — ไม่ใช่ซอฟต์แวร์ทั่วไปที่ยัดเยียดให้กับอุตสาหกรรมนี้ แต่เป็นระบบที่ออกแบบตั้งแต่หน้าแคชเชียร์ไปจนถึงรายงานกำไรขาดทุน เพื่อให้เจ้าของร้านโฟกัสกับการบริการลูกค้า แทนที่จะปวดหัวกับการคำนวณมือในสมุดบัญชี",
      stats: [
        { num: "บัญชีครบ", label: "งบดุล งบกำไรขาดทุน และกระแสเงินสดอัตโนมัติ" },
        { num: "ทุกวินาที", label: "คำนวณบิลอัตโนมัติ ไม่ต้องนับเอง" },
        { num: "24 ชม.", label: "ระบบจองออนไลน์ด้วยตัวเอง" },
        { num: "ซัพพอร์ต", label: "ให้ความสำคัญผ่าน WhatsApp ได้ทุกเมื่อ" },
      ],
      values: [
        { num: "01", title: "สร้างขึ้นจากหน้างานจริง", desc: "ไม่ใช่ซอฟต์แวร์ทั่วไปที่แปะเข้าไป — ทุกฟีเจอร์เกิดจากขั้นตอนการทำงานจริงของแคชเชียร์ร้านเช่า PS ตั้งแต่เปิดกะจนถึงปิดเงินสด" },
        { num: "02", title: "โปร่งใสถึงระดับวินาที", desc: "นาฬิกาจับเวลาเช่าคำนวณละเอียดถึงวินาที รายงานการเงินรวบรวมอัตโนมัติ — ไม่มีความคลาดเคลื่อนใดซ่อนอยู่ได้" },
        { num: "03", title: "เติบโตไปพร้อมกับร้านของคุณ", desc: "ตั้งแต่ร้านเดียวเครื่องเดียวไปจนถึงหลายสาขาหลายสิบเครื่อง ระบบเดียวกัน เปลี่ยนแค่ขนาด" },
      ],
      ctaTitle: "พร้อมบริหารร้านเช่า PS ให้เป็นระเบียบมากขึ้นหรือยัง?", ctaButton: "เริ่มฟรี 30 วัน",
    },
    // MS/TH/VI/FIL pillar articles don't exist as separate translated pages yet (only ID and EN
    // do — see src/app/en/*) — these link to the ID originals for now, with just the link LABEL
    // translated, rather than 404ing or silently falling back to English.
    pillarLinks: {
      heading: "เรียนรู้เพิ่มเติมเกี่ยวกับ NEXBILL",
      items: [
        { label: "วิธีการทำงานของระบบคิดค่าเช่า PS แบบละเอียดถึงวินาที", href: "/billing-rental-ps" },
        { label: "แอปเช่า PS สำหรับการดำเนินงานประจำวัน", href: "/aplikasi-rental-ps" },
        { label: "ขอบเขตครบถ้วนของซอฟต์แวร์เช่า PS", href: "/software-rental-ps" },
        { label: "ระบบเช่า PS สำหรับหลายสาขา", href: "/sistem-rental-ps" },
        { label: "Starting a PS rental business: costs & first steps", href: "/en/blog/ps-rental-business" },
        { label: "How to set up PS rental billing with automatic timers", href: "/en/blog/ps-rental-business/how-to-set-up-ps-rental-billing" },
      ],
    },
  },

  vi: {
    nav: { home: "Trang chủ", solusi: "Giải pháp", fitur: "Tính năng", harga: "Bảng giá", faq: "Hỏi đáp", artikel: "Bài viết", about: "Giới thiệu", daftar: "Đăng ký", login: "Đăng nhập", masuk: "Đăng nhập", daftarAkun: "Tạo tài khoản", produk: "Sản phẩm", demo: "Demo", mFitur: "Mọi tính năng", mTv: "Điều khiển TV tự động", mBilling: "Tính tiền thuê PS", mAplikasi: "Ứng dụng thuê PS", mSoftware: "Phần mềm thuê PS", mSistem: "Hệ thống thuê PS", mBlog: "Blog", mCaraMulai: "Bắt đầu" },
    hero: {
      eyebrow: "⚡ Hệ thống tính tiền cho thuê PlayStation trọn gói",
      lede: "Một hệ thống duy nhất quản lý toàn bộ hoạt động cho thuê PS của bạn — thu ngân, điều khiển thiết bị tự động, đặt chỗ trực tuyến, đến báo cáo tài chính theo thời gian thực.",
      cta: "Dùng thử miễn phí",
    },
    intro: {
      h1: "Phần mềm tính tiền cho thuê PS & thu ngân PlayStation",
      headlinePre: "Cửa hàng cho thuê PS của bạn ngày càng đông khách, nhưng ",
      headlineHighlight: "tiền mặt lại chạy đi đâu?",
      sub: "NEXBILL là hệ thống tính tiền cho thuê trọn gói dành cho PS4, PS5 đến PS6 — hợp nhất thu ngân, điều khiển thiết bị tự động, đặt chỗ trực tuyến, hội viên khách hàng, đến báo cáo lãi lỗ trong một bảng điều khiển thông minh duy nhất.",
      ctaPrimary: "Dùng thử miễn phí 30 ngày →",
      ctaGhost: "Xem tất cả tính năng",
      note: "Không hợp đồng dài hạn · Đội ngũ hỗ trợ cài đặt · Hủy bất cứ lúc nào",
      trustStrong: "Sổ sách kế toán kép tự động",
      trustSuffix: "— được xây dựng và dùng mỗi ngày tại cửa hàng cho thuê PS của chính chúng tôi",
      mediaBadge: "Bảng điều khiển thời gian thực",
      floatingUnits: { label: "THIẾT BỊ ĐANG HOẠT ĐỘNG", value: "12" },
      floatingBooking: { label: "ĐẶT CHỖ", value: "19:00" },
      floatingRevenue: { label: "DOANH THU HÔM NAY", value: "Rp2.450.000" },
      stats: [
        { num: "Hỗ trợ", label: "Tương thích Android TV, Samsung, LG, VIDAA, Coocaa & TV analog" },
        { num: "Thời gian thực", label: "Theo dõi doanh thu & thiết bị đang chạy từ điện thoại" },
        { num: "Từng giây", label: "Tự động tính tiền, không cần tính tay" },
        { num: "24/7", label: "Hệ thống đặt chỗ trực tuyến tự phục vụ" },
      ],
    },
    showcase: {
      kicker: "Xem trực tiếp", title: "Mọi tính năng, một màn hình",
      sub: "Vuốt để xem trước bảng điều khiển, video demo điều khiển thiết bị, và câu chuyện từ các cửa hàng đã dùng NEXBILL.",
      dashboardLabel: "Bảng điều khiển thời gian thực",
      unitLabel: "Điều khiển thiết bị tự động", unitHint: "Kéo để cuộn →",
      quote: "Từ khi dùng NEXBILL, đóng ca chỉ mất 5 phút — trước đây mất cả tiếng đồng hồ.", quoteAuthor: "— Cửa hàng Gaming Corner, Jakarta",
      bookingLabel: "Đặt chỗ trực tuyến 24/7", screenshotHint: "Ảnh chụp màn hình sắp ra mắt",
      statNum: "Không cần PC",
      statLabel: "Điều khiển TV bằng điện thoại Android, không cần máy tính thu ngân",
      kasirLabel: "Video demo thu ngân", videoHint: "Video sắp ra mắt",
      laporanLabel: "Báo cáo tài chính tự động",
    },
    solusi: {
      kicker: "Vì sao cần hệ thống này", title: "Những vấn đề chủ cửa hàng cho thuê PS thường gặp",
      sub: "Không phải vì thiếu khách — phần lớn thất thoát ở cửa hàng cho thuê PS xảy ra âm thầm trong ghi chép ca làm việc hằng ngày.",
      points: [
        { word: "THẤT THOÁT", title: "Thất thoát tiền mặt vô hình", desc: "Chênh lệch tính thời gian giữa các ca — nhân với hàng chục giao dịch mỗi ngày, có thể trở thành khoản thất thoát hàng triệu mỗi tháng mà không ai nhận ra." },
        { word: "THIẾT BỊ LỘN XỘN", title: "Quản lý thiết bị PS/TV rối ren", desc: "Mỗi thiết bị (PS4, PS5) có tình trạng khác nhau. Không ghi chép theo từng thiết bị, khách hàng dễ phàn nàn vì bị giao nhầm thiết bị." },
        { word: "TV THỦ CÔNG", title: "Bật/tắt TV vẫn phải làm thủ công", desc: "Nhân viên phải đi đến từng thiết bị để bật/tắt TV và PS thủ công mỗi phiên — tốn thời gian và dễ chạy quá thời hạn." },
        { word: "SAI GIÁ", title: "Tính Sai Giá Thuê", desc: "Giá theo giờ, gói tiết kiệm, và giá hội viên dễ bị nhầm lẫn khi tính thủ công — khách hàng phàn nàn, hoặc cửa hàng lỗ vì tính thiếu tiền." },
        { word: "THIẾT BỊ RẢNH", title: "Thiết Bị Rảnh Mà Không Ai Biết", desc: "Máy console ít được thuê vẫn tốn tiền điện và bảo trì mà không sinh ra doanh thu — không có dữ liệu sử dụng theo từng thiết bị, khó biết cái nào cần quảng bá hay bán đi." },
        { word: "ĐỒ THẤT LẠC", title: "Tay Cầm & Phụ Kiện Mất Hoặc Hỏng", desc: "Tay cầm, thẻ nhớ, cho đến dây cáp dễ bị mất hoặc hỏng mà không ghi lại ai thuê cuối cùng — cửa hàng phải tự bỏ tiền mua lại mà không ai chịu trách nhiệm." },
        { word: "CỌC THẤT THOÁT", title: "Tiền Cọc Khách Hàng Không Kiểm Soát", desc: "Tiền cọc ghi trên giấy hoặc chỉ nhớ miệng — dễ quên trả lại, hoặc tệ hơn là bị dùng âm thầm để bù vào khoản tiền mặt thiếu hụt." },
        { word: "LỢI NHUẬN MỜ", title: "Chủ Quán Không Biết Lợi Nhuận Thật", desc: "Đông khách không có nghĩa là có lãi — nếu không có báo cáo chi phí so với doanh thu rõ ràng, chủ quán thường chỉ nhận ra đang lỗ khi đã quá muộn." },
      ],
    },
    fitur: {
      kicker: "Tính năng đầy đủ", title: "Mọi thứ cửa hàng cho thuê PS cần, trong một hệ thống",
      sub: "Không chỉ là thu ngân. Mười hai module này bao quát toàn bộ quy trình vận hành cửa hàng — từ lúc khách hàng ngồi xuống, màn hình TV ở từng phòng, đến báo cáo lãi lỗ cuối tháng.",
      catalogCta: "Xem danh mục tính năng đầy đủ", catalogNote: "18 nhóm, hơn 100 tính năng — có thể in hoặc lưu thành PDF.", gapCta: "Xem 7 ưu điểm mà ứng dụng khác chưa có",
      items: [
        { title: "Đồng hồ tính giờ thuê chính xác đến giây", desc: "Chạm bắt đầu, hệ thống tự động tính thời lượng & hóa đơn chính xác đến từng giây — đúng cho giá theo giờ, gói tiết kiệm, hay giá hội viên, không cần đồng hồ bấm giờ hay máy tính thủ công." },
        { title: "Quản lý thiết bị PS4, PS5 & PS6", desc: "Mỗi thiết bị được ghi nhận riêng biệt kèm tình trạng, loại TV, và lịch sử sử dụng. Khách đặt chỗ trực tuyến biết chính xác thiết bị thế hệ nào đang trống và thông số của nó." },
        { title: "Điều khiển TV & máy chơi game tự động", desc: "TV và máy chơi game tự động bật khi phiên bắt đầu và tắt khi hết giờ — qua ứng dụng NEXBILL TV, NexbillAgent hoặc ổ cắm thông minh. TV Samsung (Tizen) đã được kiểm chứng bật và về chế độ chờ qua WiFi mà không cần ổ cắm thông minh — TV LG cũng vậy. TV VIDAA (Hisense/Toshiba) và Coocaa cũng được NexbillAgent điều khiển qua WiFi: chuyển sang HDMI máy chơi game khi phiên bắt đầu và về chế độ chờ khi kết thúc. Khi một đường lỗi NEXBILL tự chuyển sang đường dự phòng." },
        { title: "Thu ngân & POS đa phương thức thanh toán", desc: "Giao dịch thuê, đồ ăn/thức uống, và phụ kiện gộp thành một hóa đơn. Nhận tiền mặt, QRIS, ví điện tử, đến thẻ — không cần tính tay từng hóa đơn riêng." },
        { title: "Đặt chỗ trực tuyến 24/7", desc: "Khách hàng kiểm tra chỗ trống và tự đặt qua trang cửa hàng của bạn bất cứ lúc nào, kèm mã đặt chỗ để kiểm tra trạng thái và check-in nhanh tại quầy." },
        { title: "Quản lý ca làm & báo cáo tài chính", desc: "Đóng ca bằng cách đếm tiền theo mệnh giá được hệ thống tự động đối chiếu. Lãi lỗ và dòng tiền được sắp xếp gọn gàng, không cần tổng hợp thủ công trên Excel." },
        { title: "Hội viên & CRM khách hàng", desc: "Hệ thống hội viên với số dư/điểm thưởng, lịch sử ghé thăm, và điểm tin cậy khách hàng (cơ sở dữ liệu gian lận) — nhận diện khách hàng có vấn đề trước khi cửa hàng bạn chịu thiệt." },
        { title: "Đa cửa hàng & đa chi nhánh", desc: "Quản lý nhiều chi nhánh từ một tài khoản chủ sở hữu. Theo dõi doanh thu, nhân viên, và hiệu suất từng cửa hàng riêng lẻ hoặc gộp chung, theo thời gian thực ngay trên điện thoại." },
        { title: "Phân quyền nhân viên & nhật ký kiểm toán", desc: "Mỗi nhân viên đăng nhập bằng tài khoản và quyền hạn riêng — mọi giao dịch được ghi nhận theo người dùng, rõ ràng ai chịu trách nhiệm nếu có chênh lệch." },
        { title: "Ứng dụng NEXBILL TV", desc: "Cài trên Android TV và ghép nối bằng mã 6 số — không cần PC, không cần ADB. Nhân viên bắt đầu, thêm giờ và kết thúc phiên ngay trên remote TV bằng PIN nhân viên; đồng hồ vẫn chạy khi mất mạng. Sắp ra mắt: ứng dụng NEXBILL TV cho TV Samsung (Tizen)." },
        { title: "Lịch kinh doanh (Pro)", desc: "Thời tiết BMKG theo phường/xã của cửa hàng, ngày lễ, nghỉ học & kỳ thi, và lịch bóng đá — đối chiếu với giao dịch của chính cửa hàng để chuẩn bị cho ngày vắng và ngày đông." },
        { title: "AI hiểu toàn bộ cửa hàng", desc: "Hỏi bằng ngôn ngữ đời thường: AI đọc dữ liệu cho thuê & đặt chỗ, ca làm, tồn kho F&B, NEXBILL TV, Lịch kinh doanh và tài chính, rồi gợi ý khuyến mãi và nhập hàng cho 7 ngày tới. Có trong gói Pro; gói Starter qua Add-on." },
      ],
    },
    gap: {
      kicker: "Chỉ có ở NEXBILL",
      title: "Những gì các ứng dụng tính tiền cho thuê PS khác chưa có",
      sub: "Hầu hết ứng dụng tính tiền cho thuê PS đều đã có hẹn giờ, thu ngân, đặt chỗ và điều khiển TV. Bảy điều dưới đây làm NEXBILL khác biệt.",
      colUs: "NEXBILL", colOthers: "Ứng dụng khác*", yes: "Có", notListed: "Không nêu",
      items: [
        { title: "Sổ sách kế toán đầy đủ tự động", desc: "Nhật ký, bảng cân đối, lưu chuyển tiền tệ, công nợ phải thu/phải trả và khóa sổ tự lập từ giao dịch thu ngân — không chỉ là tổng kết doanh thu." },
        { title: "Báo cáo sẵn sàng cho kế toán, ngân hàng & thuế", desc: "Báo cáo tài chính theo chuẩn SAK EMKM kèm Thuyết minh báo cáo tài chính (CALK), xuất được PDF/Excel." },
        { title: "Tài sản & khấu hao tự động", desc: "Máy chơi game, TV và thiết bị được ghi nhận là tài sản; khấu hao được tính và ghi sổ hằng tháng." },
        { title: "PPOB gắn với tiền mặt & sổ sách", desc: "Nạp tiền điện thoại, mã điện và rút tiền mặt đi vào cùng quỹ ca và hiện trong báo cáo tài chính." },
        { title: "Chênh lệch tiền chia theo nguồn", desc: "Khi đóng ca, chênh lệch được kiểm theo từng nguồn: tiền mặt, QRIS, PPOB, nộp tiền và chuyển quỹ — biết tiền thiếu từ đâu." },
        { title: "6 ngôn ngữ", desc: "Indonesia, Anh, Mã Lai, Thái, Philippines và Việt Nam — cho nhân viên ở bất kỳ đâu và cửa hàng ngoài Indonesia." },
        { title: "Lịch kinh doanh: thời tiết + lịch bóng đá", desc: "Dự báo thời tiết BMKG theo phường/xã của cửa hàng, lịch các giải đã chọn gồm cả giải Indonesia, và tổng quan 7 ngày tới đối chiếu với giao dịch của cửa hàng." },
      ],
      note: "*So sánh với trang chính thức của 9 ứng dụng tính tiền cho thuê PS khác vào ngày 10/10/2026. \"Không nêu\" nghĩa là tính năng không được ghi trên trang của họ; có thể đã thay đổi từ đó. Dòng Lịch kinh doanh được kiểm tra lại ngày 29/10/2026.",
    },
    appShowcase: {
      kicker: "Ứng dụng Android",
      title: "Toàn bộ dashboard trong tay bạn",
      sub: "Theo dõi doanh thu, tính tiền và phục vụ khách ngay trên điện thoại — giao diện giống dashboard, thiết kế cho màn hình nhỏ.",
      androidTitle: "NEXBILL cho Android",
      androidSub: "Cài ứng dụng NEXBILL trên điện thoại hoặc máy tính bảng Android: in hóa đơn Bluetooth, quét mã vạch và thông báo phiên chơi & đặt chỗ kể cả khi đóng ứng dụng.",
      playSoon: "Sắp có trên Google Play",
      playBeta: "Tham gia thử nghiệm kín trên Google Play →",
      worksWith: "Hoạt động với",
      altDashboard: "Dashboard NEXBILL trên điện thoại: tóm tắt doanh thu hôm nay",
      altRental: "Tính tiền thuê PS trên điện thoại: đồng hồ thời gian còn lại và hóa đơn đang chạy",
      bullets: ["Tính tiền thuê PS & thu ngân F&B ngay trên điện thoại — không cần máy tính", "In hóa đơn Bluetooth một chạm và quét mã vạch bằng camera", "Thông báo phiên sắp hết, đặt chỗ mới & QRIS về kể cả khi đóng ứng dụng"],
      availableOn: "Có trên",
      chipRevenueLabel: "Doanh thu hôm nay",
      chipTimeLabel: "Thời gian còn lại · PS 1",
      worksWithSub: "Kết nối với thiết bị và cổng thanh toán bạn đang dùng.",
      caps: {"tuya": "Ổ cắm thông minh", "tasmota": "Rơ-le MQTT", "googleTv": "Điều khiển TV tự động", "qris": "Thanh toán QR", "ipaymu": "Cổng thanh toán", "samsungTizen": "Điều khiển TV Samsung qua WiFi", "lgWebos": "Điều khiển TV LG qua WiFi", "vidaa": "TV Hisense/Toshiba qua WiFi", "coolita": "TV Coocaa qua WiFi"},
    },
    demo: {
      kicker: "Dùng thử Demo",
      title: "Dùng thử NEXBILL ngay — không cần đăng ký",
      sub: "Đăng nhập bằng tài khoản demo và khám phá mọi tính năng: tính tiền thuê PS, thu ngân, đặt chỗ, báo cáo, đến kế toán.",
      emailLabel: "Email",
      passwordLabel: "Mật khẩu",
      cta: "Vào bản Demo",
      copy: "Sao chép",
      copied: "Đã sao chép",
      note: "Tài khoản demo được nhiều người dùng chung — đừng nhập dữ liệu thật. Dữ liệu có thể bị đặt lại bất cứ lúc nào.",
      signup: "Hoặc đăng ký miễn phí cho cửa hàng của bạn",
    },
    leak: {
      kicker: "Máy tính thất thoát",
      title: "Mỗi tháng tiệm của bạn thất thoát bao nhiêu tiền?",
      sub: "Nhập số liệu của chính tiệm bạn — xem ngay kết quả theo tháng và theo năm, so với chi phí NEXBILL.",
      items: [
        { title: "Thiếu tiền mặt", desc: "Thiếu tiền mỗi lần chốt ca." },
        { title: "Phút không tính tiền", desc: "Quên bật/tắt đồng hồ, làm tròn xuống, hoặc nhân viên \"tặng thêm\"." },
        { title: "Điện TV khi không có phiên", desc: "TV và máy chơi game vẫn bật khi không ai chơi." },
      ],
      cta: "Tính thất thoát của tiệm tôi",
      note: "Miễn phí, không cần đăng ký. Gửi kết quả qua WhatsApp.",
      footerLabel: "Máy tính thất thoát",
    },
    mobile: {
      kicker: "Thu ngân không cần PC", title: "Chỉ cần điện thoại Android — cửa hàng sẵn sàng",
      sub: "Không cần mua máy tính thu ngân. Mở NEXBILL trên điện thoại Android, ghép máy in nhiệt Bluetooth và vận hành hằng ngày ngay trong tay.",
      items: [
        { title: "Điện thoại là máy thu ngân", desc: "Bắt đầu/dừng phiên thuê, thu ngân F&B, đặt chỗ, thành viên và đóng ca ngay trên điện thoại. Quét mã vạch sản phẩm và QR thẻ thành viên bằng camera." },
        { title: "In hóa đơn Bluetooth một chạm", desc: "In hóa đơn ra máy in nhiệt 58/80mm qua Bluetooth không cần hộp thoại in. Máy in Bluetooth Classic dùng được qua ứng dụng RawBT." },
        { title: "Điều khiển TV từ điện thoại", desc: "TV gắn ổ cắm thông minh WiFi tự bật/tắt từ điện thoại. Android TV chỉ cần cài ứng dụng NEXBILL TV (mã 6 số, không cần PC), hoặc dùng Relay Agent trên thiết bị tại cửa hàng." },
        { title: "Thông báo kể cả khi đóng ứng dụng", desc: "Phiên sắp hết, gọi món từ QR của khách, đặt chỗ online, thanh toán QRIS và tóm tắt ca hiện ngay trên điện thoại." },
      ],
      note: "Vẫn dùng máy tính bất cứ lúc nào — cùng dữ liệu, cập nhật thời gian thực trên mọi thiết bị.",
      cta: "Dùng thử miễn phí 30 ngày",
    },
    harga: {
      kicker: "Bảng giá", title: "Trả theo quy mô cửa hàng của bạn",
      sub: "Bắt đầu với Starter tính theo từng máy PS cho vận hành hằng ngày, hoặc chọn Pro một giá cố định mỗi cơ sở với mọi tính năng. Dùng thử miễn phí 30 ngày với toàn bộ tính năng Pro.",
      monthly: "Hàng tháng", annual: "Hàng năm", annualNote: "Trả {n} tháng, dùng 12 tháng", perYear: "/năm",
      trialNote: "Miễn phí 30 ngày, mở toàn bộ tính năng Pro. Chi phí duy nhất ngoài gói là Smart Plug (tùy chọn) cho TV không phải Android.",
      multiNote: "Có nhiều chi nhánh? Mỗi cơ sở Pro thứ 2 trở đi tiết kiệm {pct}% — mọi chi nhánh trong một hóa đơn.",
      starter: {
        plan: "Starter", tagline: "Cho vận hành cho thuê hằng ngày", priceSuffix: "/máy/tháng", minNote: "Tối thiểu {n} máy · từ {amount}/tháng",
        feats: [
          "Tính tiền & hẹn giờ thuê chính xác đến giây",
          "Thu ngân F&B, đặt chỗ online & hội viên",
          "Cơ sở dữ liệu đánh giá độ tin cậy khách hàng (gian lận)",
          "Điều khiển TV tự động (Android TV & smart plug)",
          "QR khách hàng từng phòng & cảnh báo thời gian trên TV",
          "Báo cáo doanh thu, ca làm & tóm tắt lãi lỗ",
          "Ghi chi phí & cho thuê mang về",
          "AI là tiện ích mua thêm",
        ],
        cta: "Bắt đầu với Starter",
      },
      pro: {
        badge: "⚡ Đầy đủ nhất", plan: "Pro", tagline: "Mọi tính năng, không giới hạn máy", priceSuffix: "/cơ sở/tháng",
        feats: [
          "Không giới hạn máy PS + mọi tính năng Starter",
          "Sổ sách đầy đủ: bảng cân đối, dòng tiền, khóa sổ",
          "Quản lý tài sản & khấu hao, PPOB",
          "Kiểm soát chống gian lận ca tự động",
          "Trợ lý AI kinh doanh kết nối mọi tính năng — đã bao gồm",
          "Lịch kinh doanh: thời tiết, ngày lễ & nghỉ học, lịch bóng đá",
          "Nhiều chi nhánh trong một tài khoản chủ",
          "Cài đặt ban đầu từ xa — miễn phí, không phí dịch vụ",
          "Cập nhật tính năng mới miễn phí mãi mãi & hỗ trợ ưu tiên qua WhatsApp",
        ],
        cta: "Bắt đầu với Pro",
      },
      payLabel: "Thanh toán an toàn qua iPaymu — chấp nhận mọi phương thức",
      payBadges: ["QRIS", "Chuyển khoản ngân hàng / VA", "Ví điện tử", "Thẻ tín dụng & ghi nợ", "Cửa hàng bán lẻ"],
      addonTag: "Tùy chọn", addonTitle: "Smart Plug Tích hợp với Hệ thống NEXBILL", addonFromPrefix: "Bắt đầu từ ", addonPriceSuffix: "/thiết bị, mua một lần",
      addonDesc: "Chi phí duy nhất ngoài gói đăng ký — dùng để điều khiển bật/tắt TV & máy chơi game tự động",
      compatNeedLabel: "Cần Smart Plug:", compatNeedText: "TV analog/CRT, TV kỹ thuật số thông thường, & smart TV khác chưa được hỗ trợ (vd. Viva OS)",
      compatSkipLabel: "Không cần:", compatSkipText: "Android TV, TV Samsung (Tizen), LG (webOS), VIDAA (Hisense/Toshiba) và Coocaa (Coolita OS) — điều khiển trực tiếp qua phần mềm NEXBILL (TV về chế độ chờ qua WiFi); vẫn có thể dùng ổ cắm thông minh làm phương án thay thế hoặc dự phòng",
    },
    faq: {
      kicker: "Hỏi đáp", headline: "Những câu hỏi nên đặt ra trước khi dùng NEXBILL.",
      sub: "Không phải mẫu FAQ chung chung. Đây là những câu hỏi chủ cửa hàng cho thuê PS thường hỏi nhất khi cân nhắc một hệ thống mới.",
      items: [
        { q: "NEXBILL thực chất là gì?", a: "NEXBILL là hệ thống tính tiền cho thuê trọn gói dành riêng cho cửa hàng PlayStation — bao gồm thu ngân & đồng hồ tính giờ thuê chính xác đến giây, điều khiển TV/máy chơi game tự động, đặt chỗ trực tuyến, quản lý hội viên, đến báo cáo tài chính, tất cả trong một bảng điều khiển mà không cần ghép nhiều ứng dụng riêng lẻ." },
        { q: "Vì sao nên chuyển từ ghi chép thủ công/Excel sang NEXBILL?", a: "Vì thất thoát tiền mặt ở cửa hàng cho thuê PS thường không phải do mất tiền mặt, mà do chênh lệch tính thời gian thủ công lặp lại mỗi ca — nhân với hàng chục giao dịch mỗi ngày, có thể trở thành khoản thất thoát hàng triệu mỗi tháng mà không ai nhận ra. NEXBILL tính tự động đến từng giây và ghi nhận mọi giao dịch theo người dùng, nên lỗ hổng đó gần như được bịt kín." },
        { q: "NEXBILL phù hợp với cửa hàng như thế nào?", a: "Phù hợp cho cả cửa hàng một chi nhánh lẫn đã có nhiều chi nhánh, dù vẫn cho thuê PS4 đời cũ, đã nâng cấp lên PS5 với TV 4K, hay đang chuẩn bị cho thời kỳ PS6. Cũng phù hợp với tiệm net hoặc trung tâm game có dịch vụ cho thuê máy chơi game." },
        { q: "Quá trình cài đặt mất bao lâu và khi nào có thể dùng ngay?", a: "Quá trình cài đặt ban đầu thường chỉ mất 30–60 phút qua kết nối từ xa (TeamViewer/AnyDesk/WhatsApp), bao gồm nhập dữ liệu thiết bị và giá thuê từng máy. Xong là dùng được ngay trong ngày — không cần đào tạo nhiều ngày." },
        { q: "NEXBILL có dùng được với mọi loại TV và thiết bị không?", a: "Có. NEXBILL tương thích với TV analog, TV Smart OS, Android TV, TV Samsung (Tizen), LG (webOS), VIDAA (Hisense/Toshiba) và Coocaa (Coolita OS). Android TV, Samsung, LG, VIDAA và Coocaa bật/tắt tự động mà không cần thiết bị thêm; TV khác chỉ cần Smart Plug (tùy chọn). Kể cả không có, tính năng thu ngân, đặt chỗ, và báo cáo vẫn hoạt động đầy đủ mà không cần thêm thiết bị nào — truy cập được từ điện thoại, máy tính bảng, hoặc máy tính thu ngân." },
        { q: "Làm sao để bắt đầu đăng ký, và quy trình sử dụng hằng ngày ra sao?", a: "Đăng ký qua trang này, dùng thử miễn phí 30 ngày, sau đó đội ngũ của chúng tôi giúp cài đặt dữ liệu cửa hàng của bạn từ xa. Hằng ngày, nhân viên chỉ cần chạm bắt đầu/dừng trên từng thiết bị — hệ thống tự động tính hóa đơn, điều khiển TV, và ghi nhận mọi thứ vào báo cáo; đóng ca chỉ cần đếm tiền mặt thực tế và hệ thống sẽ đối chiếu." },
        { q: "Có cần kết nối internet liên tục không?", a: "Không nhất thiết. Chế độ ngoại tuyến cho phép nhân viên bắt đầu, tạm dừng, thêm giờ và kết thúc phiên khi mất mạng — kể cả trên remote TV qua ứng dụng NEXBILL TV. Mọi thứ được lưu trên thiết bị và tự đồng bộ khi có mạng trở lại. Báo cáo, đặt chỗ trực tuyến và đồng bộ giữa các thiết bị vẫn cần internet." },
        { q: "Có hợp đồng dài hạn hay phí ẩn nào không?", a: "Không có hợp đồng dài hạn và không có phí ẩn. Giá các gói được ghi rõ ở trên — Starter theo từng máy PS hoặc Pro theo từng cơ sở — và bạn có thể nâng, hạ gói hoặc hủy bất cứ lúc nào." },
        { q: "Nếu gặp sự cố vào ban đêm hoặc ngày lễ thì sao?", a: "Có hỗ trợ 24 giờ qua Telegram và WhatsApp, cùng menu Chăm sóc khách hàng trong dashboard. Câu hỏi thường gặp được trả lời ngay từ hướng dẫn NEXBILL; việc cần đội ngũ kiểm tra tự động thành phiếu hỗ trợ, và phản hồi của đội ngũ gửi về cùng cuộc trò chuyện. Nhân viên trả lời trong giờ làm việc." },
      ],
    },
    footer: { alamatLabel: "Địa chỉ:", teleponLabel: "Điện thoại:", emailLabel: "Email:", copyright: "© 2026 NEXBILL Billing System. Bảo lưu mọi quyền.", refundLabel: "Chính sách hoàn tiền", termsLabel: "Điều khoản & Điều kiện", privacyLabel: "Chính sách quyền riêng tư", followUs: "Theo dõi NEXBILL", colProduk: "Sản phẩm", colSolusi: "Danh mục", colSumber: "Tài nguyên", colPerusahaan: "Công ty", deleteAccountLabel: "Xóa tài khoản" },
    contact: { waLabel: "WhatsApp:", ctaTitle: "Muốn đăng ký hoặc hỏi về gói?", ctaSub: "Nhắn tin với quản trị viên NEXBILL qua WhatsApp", ctaButton: "Nhắn Admin qua WhatsApp", fab: "Hỏi Admin", message: "Xin chào Admin NEXBILL, tôi muốn đăng ký NEXBILL cho tiệm cho thuê PS của tôi. Tên cửa hàng: " },
    cookieBanner: {
      message: "Chúng tôi sử dụng cookie để cải thiện trải nghiệm của bạn trên trang web này và phân tích lưu lượng truy cập. Tiếp tục sử dụng nghĩa là bạn đồng ý với việc sử dụng cookie theo Chính sách Cookie của chúng tôi.",
      accept: "Chấp nhận",
      decline: "Từ chối",
      policyLinkLabel: "Chính sách Cookie",
    },
    about: {
      heroTitle: "Chúng tôi xây dựng nền tảng cho ngành cho thuê PlayStation.",
      heroLede: "NEXBILL ra đời từ kinh nghiệm trực tiếp vận hành cửa hàng cho thuê PS — không phải phần mềm chung chung áp đặt lên ngành này, mà là hệ thống được thiết kế từ quầy thu ngân đến báo cáo lãi lỗ, để chủ cửa hàng có thể tập trung phục vụ khách hàng thay vì đau đầu tính toán thủ công trong sổ sách.",
      stats: [
        { num: "Sổ sách đủ", label: "Bảng cân đối, lãi lỗ và dòng tiền tự động" },
        { num: "Từng giây", label: "Tự động tính tiền, không cần tính tay" },
        { num: "24/7", label: "Hệ thống đặt chỗ trực tuyến tự phục vụ" },
        { num: "Hỗ trợ", label: "Ưu tiên qua WhatsApp, bất cứ lúc nào" },
      ],
      values: [
        { num: "01", title: "Xây dựng từ thực tế vận hành", desc: "Không phải phần mềm chung chung lắp ghép — mỗi tính năng đều xuất phát từ quy trình làm việc thực tế của thu ngân cửa hàng cho thuê PS, từ mở ca đến đóng quỹ." },
        { num: "02", title: "Minh bạch đến từng giây", desc: "Đồng hồ tính giờ thuê chạy chính xác đến từng giây, báo cáo tài chính tự động tổng hợp — không có chênh lệch nào có thể ẩn giấu." },
        { num: "03", title: "Phát triển cùng cửa hàng của bạn", desc: "Từ một cửa hàng một máy đến đa chi nhánh hàng chục máy, hệ thống vẫn vậy — chỉ quy mô thay đổi." },
      ],
      ctaTitle: "Sẵn sàng quản lý cửa hàng cho thuê PS gọn gàng hơn?", ctaButton: "Dùng thử miễn phí 30 ngày",
    },
    // MS/TH/VI/FIL pillar articles don't exist as separate translated pages yet (only ID and EN
    // do — see src/app/en/*) — these link to the ID originals for now, with just the link LABEL
    // translated, rather than 404ing or silently falling back to English.
    pillarLinks: {
      heading: "Tìm hiểu thêm về NEXBILL",
      items: [
        { label: "Cách tính phí thuê PS chính xác đến từng giây", href: "/billing-rental-ps" },
        { label: "Ứng dụng cho thuê PS cho vận hành hàng ngày", href: "/aplikasi-rental-ps" },
        { label: "Phạm vi đầy đủ của phần mềm cho thuê PS", href: "/software-rental-ps" },
        { label: "Hệ thống cho thuê PS cho nhiều chi nhánh", href: "/sistem-rental-ps" },
        { label: "Starting a PS rental business: costs & first steps", href: "/en/blog/ps-rental-business" },
        { label: "How to set up PS rental billing with automatic timers", href: "/en/blog/ps-rental-business/how-to-set-up-ps-rental-billing" },
      ],
    },
  },

  fil: {
    nav: { home: "Home", solusi: "Solusyon", fitur: "Mga Feature", harga: "Presyo", faq: "FAQ", artikel: "Mga Artikulo", about: "Tungkol Sa Amin", daftar: "Mag-sign Up", login: "Mag-login", masuk: "Mag-login", daftarAkun: "Gumawa ng Account", produk: "Produkto", demo: "Demo", mFitur: "Lahat ng feature", mTv: "Awtomatikong TV control", mBilling: "Billing ng rental PS", mAplikasi: "App sa rental PS", mSoftware: "Software sa rental PS", mSistem: "Sistema ng rental PS", mBlog: "Blog", mCaraMulai: "Paano magsimula" },
    hero: {
      eyebrow: "⚡ All-in-One Rental Billing System para sa PlayStation",
      lede: "Isang sistema para pamahalaan ang PS rental mo mula simula hanggang katapusan — cashier, automatic na kontrol ng unit, online booking, hanggang real-time na financial reports.",
      cta: "Sumubok Nang Libre",
    },
    intro: {
      h1: "PS Rental Billing at Cashier App para sa PlayStation",
      headlinePre: "Lumalago na ang PS rental business mo, pero ",
      headlineHighlight: "saan ba talaga napupunta ang pera?",
      sub: "Ang NEXBILL ay isang all-in-one rental billing system para sa PS4, PS5, hanggang PS6 — pinagsasama ang cashier, automatic na kontrol ng unit, online booking, membership ng customer, hanggang profit-and-loss report sa isang matalinong dashboard.",
      ctaPrimary: "Subukan Nang Libre sa 30 Araw →",
      ctaGhost: "Tingnan Lahat ng Feature",
      note: "Walang long-term contract · Tutulungan kami sa setup · Puwedeng mag-cancel anumang oras",
      trustStrong: "Kumpletong double-entry bookkeeping",
      trustSuffix: "— binuo at ginagamit araw-araw sa sarili naming PS rental outlet",
      mediaBadge: "Real-Time Dashboard",
      floatingUnits: { label: "ACTIVE NA UNIT", value: "12" },
      floatingBooking: { label: "BOOKING", value: "7:00 PM" },
      floatingRevenue: { label: "KITA NGAYONG ARAW", value: "Rp2.450.000" },
      stats: [
        { num: "Support", label: "Compatible sa Android TV, Samsung, LG, VIDAA, Coocaa at Analog TV" },
        { num: "Real-Time", label: "Subaybayan ang kita & unit gamit ang phone" },
        { num: "Bawat Segundo", label: "Awtomatikong bill, walang manwal na bilang" },
        { num: "24 Oras", label: "Self-service na online booking system" },
      ],
    },
    showcase: {
      kicker: "Tingnan Mismo", title: "Lahat ng feature, isang view",
      sub: "I-swipe para makita ang preview ng dashboard, demo video ng unit control, at mga kwento mula sa mga outlet na gumagamit na ng NEXBILL.",
      dashboardLabel: "Real-Time Dashboard",
      unitLabel: "Automatic na Unit Control", unitHint: "I-drag para mag-scroll →",
      quote: "Simula nang gamitin ang NEXBILL, 5 minuto na lang ang pag-close ng shift — dati isang oras.", quoteAuthor: "— Gaming Corner Outlet, Jakarta",
      bookingLabel: "24 Oras na Online Booking", screenshotHint: "Screenshot, malapit na",
      statNum: "Walang PC",
      statLabel: "Kontrolin ang TV gamit ang Android phone, walang cashier computer",
      kasirLabel: "Demo Video ng Cashier", videoHint: "Video, malapit na",
      laporanLabel: "Automated na Financial Reports",
    },
    solusi: {
      kicker: "Bakit Kailangan Ang Sistemang Ito", title: "Mga problemang madalas kinakaharap ng may-ari ng PS rental",
      sub: "Hindi ito dahil sa kakulangan ng customer — karamihan sa tagas ng pera sa PS rental ay tahimik na nangyayari sa daily shift record.",
      points: [
        { word: "TUMUTULONG PERA", title: "Hindi nakikitang pagtagas ng pera", desc: "Pagkakaiba sa pagbibilang ng oras sa bawat shift — i-multiply sa dose-dosenang transaksyon araw-araw, puwedeng maging milyun-milyong piso na natatapon bawat buwan nang hindi napapansin ninuman." },
        { word: "GULONG UNIT", title: "Magulong pamamahala ng PS/TV unit", desc: "Iba-iba ang kondisyon ng bawat unit (PS4, PS5). Kung walang per-unit na record, madaling magreklamo ang customer dahil mali ang naibigay na unit." },
        { word: "MANUAL NA TV", title: "Manu-mano pa rin ang pag-on/off ng TV", desc: "Kailangang lumakad ng staff papunta sa bawat unit para i-on/off ang TV at PS nang manu-mano bawat session — nakakasayang ng oras at malaki ang tsansang lumampas sa oras." },
        { word: "MALING RATE", title: "Maling Kwenta sa Rate ng Renta", desc: "Ang bawat-oras na rate, saver package, at presyo ng miyembro ay madaling magulo kapag kinuwenta nang manu-mano — nagrereklamo ang customer, o nalulugi ang outlet dahil kulang ang singil." },
        { word: "TAMAD NA UNIT", title: "May Unit na Tamad Pero Hindi Napapansin", desc: "Ang console na bihirang paupahan ay tumatakbo pa rin ang gastos sa kuryente at maintenance kahit walang kinikita — kung walang datos ng paggamit kada unit, mahirap malaman kung alin ang dapat i-promote o ibenta." },
        { word: "SIRANG GAMIT", title: "Stick at Accessories Nawawala o Sira", desc: "Ang stick, memory card, hanggang cable ay madaling mawala o masira nang walang record kung sino ang huling nag-renta — ang outlet ang nagbabayad ng kapalit nang walang mananagot." },
        { word: "DEPOSITO KULANG", title: "Deposito ng Customer Walang Kontrol", desc: "Nakasulat lang sa papel o tinatandaan ng staff ang deposito — madaling makalimutang ibalik, o mas malala, ginagamit nang tahimik para takpan ang kulang sa cash." },
        { word: "KITA HINDI KLARO", title: "Hindi Alam ng May-ari ang Totoong Kita", desc: "Ang busy na outlet ay hindi laging kumikita — kung walang malinaw na ulat ng gastos kumpara sa kita, kadalasan nalalaman lang ng may-ari na nalulugi na siya nang huli na." },
      ],
    },
    fitur: {
      kicker: "Kumpletong Feature", title: "Lahat ng kailangan ng PS rental, sa isang sistema",
      sub: "Hindi lang cashier. Ang labindalawang module na ito ang sumasaklaw sa buong daloy ng operasyon ng outlet — mula sa unang pag-upo ng customer, sa screen ng TV sa bawat booth, hanggang sa profit-and-loss report sa katapusan ng buwan.",
      catalogCta: "Tingnan ang Buong Katalogo ng Feature", catalogNote: "18 kategorya, 100+ feature — puwedeng i-print o i-save bilang PDF.", gapCta: "Tingnan ang 7 na kalamangan na wala pa sa ibang app",
      items: [
        { title: "Rental Timer na Tumpak Hanggang Segundo", desc: "I-tap ang start, awtomatikong bibilangin ng sistema ang tagal at bayarin hanggang sa segundo — tumpak para sa per-hour rate, savings package, o presyo ng miyembro, walang kailangang stopwatch o manual na kalkulator." },
        { title: "Pamamahala ng PS4, PS5 & PS6 Unit", desc: "Bawat unit ay naitatala nang hiwalay kasama ang kondisyon, uri ng TV, at history ng paggamit. Alam mismo ng customer na nag-book online kung aling generation ng unit ang bakante at ano ang specs nito." },
        { title: "Automatic na Kontrol ng TV & Konsol", desc: "Awtomatikong nagbubukas ang TV at konsol kapag nagsimula ang session at nagsasara kapag naubos ang oras — sa NEXBILL TV app, NexbillAgent, o smart plug. Subok na ang Samsung (Tizen) TV na mag-on at mag-standby sa WiFi nang walang smart plug — pati LG TV. Kinokontrol din ng NexbillAgent sa WiFi ang VIDAA (Hisense/Toshiba) at Coocaa TV: lilipat sa HDMI ng console pagsimula ng session at mag-i-standby pagkatapos. Kapag pumalya ang isang daan, awtomatikong lilipat ang NEXBILL sa backup na daan." },
        { title: "Cashier at POS na Maraming Paraan ng Bayad", desc: "Nagiging isang bill ang transaksyon ng rental, pagkain/inumin, at accessories. Tumatanggap ng cash, QRIS, e-wallet, hanggang card — hindi na kailangang bilangin nang hiwalay bawat resibo." },
        { title: "24 Oras na Online Booking", desc: "Tinitingnan at nagbo-book mismo ng customer ang bukas na slot sa page ng outlet mo anumang oras, kumpleto sa booking code para i-check ang status at mabilis na check-in sa kahera." },
        { title: "Pamamahala ng Shift & Financial Reports", desc: "I-close ang shift sa pamamagitan ng pagbilang ng pera per denomination na awtomatikong itutugma ng sistema. Maayos ang profit-and-loss at cash flow nang walang manual na recap sa Excel." },
        { title: "Membership at Customer CRM", desc: "Sistema ng membership na may balance/points, history ng bisita, at trust score ng customer (fraud database) — makilala agad ang problemadong customer bago pa masaktan ang outlet mo." },
        { title: "Multi-Outlet & Multi-Branch", desc: "Pamahalaan ang maraming branch mula sa isang owner account. Subaybayan ang kita, staff, at performance ng bawat outlet nang hiwalay o pinagsama, real-time mula sa phone." },
        { title: "Access Rights ng Staff & Audit Trail", desc: "Bawat staff ay naglo-log in gamit ang sariling account at access rights — lahat ng transaksyon ay naitatala ayon sa user, kaya malinaw kung sino ang may pananagutan kung may hindi tumutugma." },
        { title: "NEXBILL TV app", desc: "I-install sa Android TV at i-pair gamit ang 6-digit na code — walang PC at walang ADB. Puwedeng magsimula, magdagdag ng oras, at tumapos ng session ang staff mula sa remote ng TV gamit ang PIN ng staff; tuloy ang timer kahit mawala ang internet. Malapit na: NEXBILL TV app para sa Samsung (Tizen) TV." },
        { title: "Business Calendar (Pro)", desc: "BMKG weather ayon sa barangay ng outlet, holiday, bakasyon at exam sa paaralan, at iskedyul ng football — ikinukumpara sa sariling benta ng outlet para mapaghandaan ang matumal at abalang araw." },
        { title: "AI na nakakaintindi sa buong outlet", desc: "Magtanong sa pang-araw-araw na wika: binabasa ng AI ang rental at booking, shift, F&B stock, NEXBILL TV, Business Calendar, at finance, saka nagmumungkahi ng promo at stock para sa susunod na 7 araw. Kasama sa Pro; Starter sa pamamagitan ng Add-on." },
      ],
    },
    gap: {
      kicker: "Sa NEXBILL lang",
      title: "Ang wala pa sa ibang PS rental billing app",
      sub: "Halos lahat ng PS rental billing app ay may timer, cashier, booking at TV control na. Ang pito na ito ang nagpapaiba sa NEXBILL.",
      colUs: "NEXBILL", colOthers: "Ibang app*", yes: "Mayroon", notListed: "Hindi nakalista",
      items: [
        { title: "Kumpletong awtomatikong bookkeeping", desc: "Journal, balance sheet, cash flow, receivable/payable at pagsasara ng period ay kusang nabubuo mula sa cashier — hindi lang recap ng benta." },
        { title: "Ulat na handa para sa accountant, bangko at buwis", desc: "Financial statements sa format na SAK EMKM kasama ang Notes to the Financial Statements (CALK), puwedeng i-export sa PDF/Excel." },
        { title: "Awtomatikong asset at depreciation", desc: "Naitatala bilang asset ang console, TV at kagamitan; kinukuwenta at itinatala ang depreciation bawat buwan." },
        { title: "PPOB na konektado sa cash at libro", desc: "Load, electricity token at cash withdrawal ay pumapasok sa parehong shift cash at lumalabas sa financial report." },
        { title: "Kulang sa cash na hinati ayon sa pinagmulan", desc: "Sa pagsasara ng shift, sinusuri ang kulang ayon sa pinagmulan: cash, QRIS, PPOB, deposito at paglipat — makikita kung saan nawala ang pera." },
        { title: "6 na wika", desc: "Indonesian, English, Malay, Thai, Filipino at Vietnamese — para sa staff saanman at outlet sa labas ng Indonesia." },
        { title: "Business Calendar: panahon + iskedyul ng football", desc: "BMKG weather forecast ayon sa barangay ng outlet, iskedyul ng piniling liga kasama ang liga ng Indonesia, at pananaw sa susunod na 7 araw na ikinukumpara sa sariling benta." },
      ],
      note: "*Inihambing sa opisyal na pahina ng 9 na ibang PS rental billing app noong 10 Oktubre 2026. Ang \"Hindi nakalista\" ay nangangahulugang hindi binanggit ang feature sa kanilang site; maaaring nagbago na ito. Muling sinuri ang hanay ng Business Calendar noong 29 Oktubre 2026.",
    },
    appShowcase: {
      kicker: "Android App",
      title: "Buong dashboard sa iyong kamay",
      sub: "Bantayan ang kita, patakbuhin ang billing, at pagsilbihan ang customer mula sa phone — parehong dashboard, ginawa para sa maliit na screen.",
      androidTitle: "NEXBILL para sa Android",
      androidSub: "I-install ang NEXBILL app sa Android phone o tablet: Bluetooth na resibo, pag-scan ng barcode, at alerto sa session at booking kahit sarado ang app.",
      playSoon: "Malapit na sa Google Play",
      playBeta: "Sumali sa closed test sa Google Play →",
      worksWith: "Gumagana kasama ng",
      altDashboard: "NEXBILL dashboard sa phone: buod ng kita ngayong araw",
      altRental: "Billing ng PS rental sa phone: timer ng natitirang oras at tumatakbong bill",
      bullets: ["PS rental billing at F&B cashier mula sa phone — walang cashier PC", "Isang-tap na Bluetooth na resibo at pag-scan ng barcode gamit ang camera", "Alerto sa patapos na session, bagong booking at QRIS kahit sarado ang app"],
      availableOn: "Available para sa",
      chipRevenueLabel: "Kita ngayong araw",
      chipTimeLabel: "Natitirang oras · PS 1",
      worksWithSub: "Kumokonekta sa mga device at bayad na gamit mo na.",
      caps: {"tuya": "Smart plug", "tasmota": "MQTT relay", "googleTv": "Awtomatikong kontrol ng TV", "qris": "QR na bayad", "ipaymu": "Payment gateway", "samsungTizen": "Samsung TV auto-control sa WiFi", "lgWebos": "LG TV auto-control sa WiFi", "vidaa": "Hisense/Toshiba TV sa WiFi", "coolita": "Coocaa TV sa WiFi"},
    },
    demo: {
      kicker: "Subukan ang Demo",
      title: "Subukan ang NEXBILL ngayon — walang sign-up",
      sub: "Mag-log in gamit ang demo account at tuklasin ang lahat ng feature: billing ng PS rental, cashier, booking, report, hanggang accounting.",
      emailLabel: "Email",
      passwordLabel: "Password",
      cta: "Buksan ang Demo",
      copy: "Kopyahin",
      copied: "Nakopya",
      note: "Ginagamit ng maraming tao ang demo account — huwag maglagay ng totoong data. Maaaring ma-reset ang data anumang oras.",
      signup: "O mag-sign up nang libre para sa iyong outlet",
    },
    leak: {
      kicker: "Leakage Calculator",
      title: "Magkano ang nawawalang pera ng outlet ninyo bawat buwan?",
      sub: "Ilagay ang sariling numero ng outlet — makikita agad ang resulta bawat buwan at bawat taon, kumpara sa gastos ng NEXBILL.",
      items: [
        { title: "Kulang na cash", desc: "Kulang ang cash sa bawat pagsara ng shift." },
        { title: "Minutong hindi nasingil", desc: "Nakalimutang simulan/ihinto ang timer, binilog pababa, o \"bonus\" ng staff." },
        { title: "Kuryente ng TV na walang session", desc: "TV at console na nakabukas kahit walang naglalaro." },
      ],
      cta: "Kalkulahin ang leakage ng outlet ko",
      note: "Libre, walang sign-up. Puwedeng ipadala ang resulta sa WhatsApp.",
      footerLabel: "Leakage Calculator",
    },
    mobile: {
      kicker: "Cashier na walang PC", title: "Android phone lang — handa na ang outlet",
      sub: "Hindi na kailangang bumili ng cashier computer. Buksan ang NEXBILL sa Android phone, i-pair ang Bluetooth thermal printer, at patakbuhin ang araw-araw na operasyon mula sa kamay mo.",
      items: [
        { title: "Ang phone ang cashier", desc: "Simulan/itigil ang rental session, F&B cashier, booking, member, at pagsara ng shift mula sa phone. I-scan ang barcode ng produkto at QR ng member card gamit ang camera." },
        { title: "Bluetooth na resibo sa isang tap", desc: "Mag-print ng resibo sa 58/80mm thermal printer sa Bluetooth nang walang print dialog. Gumagana rin ang Bluetooth Classic printer sa RawBT app." },
        { title: "Kontrolin ang TV mula sa phone", desc: "Awtomatikong nag-o-on/off mula sa phone ang mga TV na may WiFi smart plug. Para sa Android TV, i-install lang ang NEXBILL TV app (6-digit na code, walang PC), o gamitin ang Relay Agent sa device ng outlet." },
        { title: "Notification kahit sarado ang app", desc: "Patapos na session, order mula sa customer QR, online booking, QRIS payment, at buod ng shift ay lumalabas agad sa phone." },
      ],
      note: "Puwede pa ring gumamit ng computer anumang oras — parehong data, real-time sa lahat ng device.",
      cta: "Subukan nang libre sa 30 araw",
    },
    harga: {
      kicker: "Presyo", title: "Magbayad ayon sa laki ng outlet mo",
      sub: "Magsimula sa Starter na kada PS unit para sa araw-araw na operasyon, o mag-Pro — isang flat na presyo kada outlet na may lahat ng feature. Subukan nang libre sa 30 araw na bukas ang lahat ng Pro feature.",
      monthly: "Buwanan", annual: "Taunan", annualNote: "Magbayad ng {n} buwan, aktibo 12 buwan", perYear: "/taon",
      trialNote: "Libre sa 30 araw na bukas ang lahat ng Pro feature. Ang tanging gastos sa labas ng subscription ay ang opsyonal na Smart Plug para sa hindi Android na TV.",
      multiNote: "Maraming branch? Bawat ika-2 Pro outlet pataas ay tipid ng {pct}% — lahat ng branch sa iisang invoice.",
      starter: {
        plan: "Starter", tagline: "Para sa araw-araw na operasyon ng rental", priceSuffix: "/unit/buwan", minNote: "Minimum {n} unit · simula {amount}/buwan",
        feats: [
          "Billing at timer ng renta na tumpak hanggang segundo",
          "F&B cashier, online booking at membership",
          "Database ng trust score ng customer (fraud)",
          "Awtomatikong kontrol ng TV (Android TV at smart plug)",
          "Customer QR bawat booth at babala ng oras sa TV",
          "Ulat ng benta, shift at buod ng P&L",
          "Pagtala ng gastos at home rental (take-home)",
          "AI bilang add-on",
        ],
        cta: "Magsimula sa Starter",
      },
      pro: {
        badge: "⚡ Pinakakumpleto", plan: "Pro", tagline: "Lahat ng feature, walang limitasyong unit", priceSuffix: "/outlet/buwan",
        feats: [
          "Walang limitasyong PS unit + lahat ng nasa Starter",
          "Kumpletong libro: balance sheet, cash flow, pagsara ng libro",
          "Asset management at depreciation, PPOB",
          "Awtomatikong anti-fraud na kontrol sa shift",
          "AI Business Assistant na konektado sa lahat ng feature — kasama na",
          "Business Calendar: panahon, holiday at bakasyon sa paaralan, iskedyul ng football",
          "Multi-branch sa iisang owner account",
          "Paunang remote setup — libre, walang service fee",
          "Libreng bagong feature update habambuhay at priority support sa WhatsApp",
        ],
        cta: "Magsimula sa Pro",
      },
      payLabel: "Secure na bayad sa pamamagitan ng iPaymu — tinatanggap lahat ng paraan ng pagbabayad",
      payBadges: ["QRIS", "Bank Transfer / VA", "E-Wallet", "Credit & Debit Card", "Retail Outlet"],
      addonTag: "Opsyonal", addonTitle: "Smart Plug na Naka-integrate sa Sistema ng NEXBILL", addonFromPrefix: "Simula sa ", addonPriceSuffix: "/unit, isang beses na bili",
      addonDesc: "Ang tanging gastos sa labas ng subscription — para sa automatic na on/off na kontrol ng TV & konsol",
      compatNeedLabel: "Kailangan ang Smart Plug:", compatNeedText: "Analog/tube TV, karaniwang digital TV, & ibang smart TV na hindi pa suportado (hal. Viva OS)",
      compatSkipLabel: "Hindi kailangan:", compatSkipText: "Android TV, Samsung (Tizen), LG (webOS), VIDAA (Hisense/Toshiba), at Coocaa (Coolita OS) na TV — direktang kinokontrol ng software ng NEXBILL (nag-standby ang TV sa WiFi); puwede pa ring gumamit ng smart plug bilang alternatibo o backup",
    },
    faq: {
      kicker: "FAQ", headline: "Mga tanong na makatwirang itanong bago gamitin ang NEXBILL.",
      sub: "Hindi ito generic na FAQ template. Ito ang mga tanong na pinaka-madalas itanong ng may-ari ng PS rental outlet kapag isinasaalang-alang ang bagong sistema.",
      items: [
        { q: "Ano ba talaga ang NEXBILL?", a: "Ang NEXBILL ay all-in-one rental billing system na ginawa mismo para sa PlayStation outlet — kasama ang cashier at rental timer na tumpak hanggang segundo, automatic na kontrol ng TV/konsol, online booking, pamamahala ng membership, hanggang financial reports, lahat sa isang dashboard nang hindi na kailangang pagsamahin ang magkakahiwalay na app." },
        { q: "Bakit dapat lumipat mula sa manual/Excel na record-keeping papunta sa NEXBILL?", a: "Dahil ang pagtagas ng pera sa PS rental ay karaniwang hindi dahil sa nawawalang cash, kundi mula sa maliit na pagkakaiba sa manual na pagbibilang ng oras na paulit-ulit bawat shift — i-multiply sa dose-dosenang transaksyon araw-araw, puwede itong maging milyun-milyong piso na natatapon bawat buwan nang hindi napapansin ninuman. Awtomatikong binibilang ng NEXBILL hanggang sa segundo at itinatala ang bawat transaksyon ayon sa user, kaya halos nasasarhan na ang butas na iyon." },
        { q: "Anong klaseng outlet ang bagay sa NEXBILL?", a: "Bagay ito sa outlet na iisang branch pati na rin sa mga may maraming branch na, ubos man ang paupahang PS4 na klasiko, na-upgrade na sa PS5 na may 4K TV, o naghahanda para sa panahon ng PS6. Bagay din ito sa internet café o gaming center na nag-aalok ng console rental bilang isa sa mga serbisyo nito." },
        { q: "Gaano katagal ang proseso ng setup at kailan puwedeng gamitin agad?", a: "Karaniwang 30–60 minuto lang ang paunang setup sa pamamagitan ng remote (TeamViewer/AnyDesk/WhatsApp), kasama ang pag-input ng data ng unit at presyo ng rental ng bawat konsol. Pagkatapos, magagamit na ang sistema sa araw ding iyon — walang kailangang training na ilang araw." },
        { q: "Puwede bang gamitin ang NEXBILL sa lahat ng uri ng TV at device?", a: "Oo. Compatible ang NEXBILL sa analog TV, Smart OS TV, Android TV, Samsung (Tizen), LG (webOS), VIDAA (Hisense/Toshiba), at Coocaa (Coolita OS) na TV. Awtomatikong nag-o-on/off ang Android TV, Samsung, LG, VIDAA at Coocaa TV nang walang dagdag na device; smart plug (opsyonal) lang ang kailangan ng ibang TV. Kahit wala nito, buong gumagana pa rin ang cashier, booking, at reporting features nang walang anumang karagdagang device — puwedeng i-access mula sa phone, tablet, o computer ng cashier." },
        { q: "Paano magsisimulang mag-subscribe, at ano ang daily na daloy ng paggamit?", a: "Mag-sign up sa page na ito, subukan nang libre sa 30 araw, at tutulungan ka ng team namin na i-setup ang data ng outlet mo mula sa malayo. Sa araw-araw, i-tap lang ng staff ang start/stop sa bawat unit — awtomatikong binibilang ng sistema ang bayarin, kinokontrol ang TV, at itinatala lahat sa reports; ang pag-close ng shift ay pagbibilang na lang ng physical na pera habang itinutugma ito ng sistema." },
        { q: "Kailangan ba ng patuloy na koneksyon sa internet?", a: "Hindi palagi. Sa Offline Mode, puwedeng magsimula, mag-pause, magdagdag ng oras, at tumapos ng session ang staff kahit mawala ang internet — kasama mula sa remote ng TV gamit ang NEXBILL TV app. Nakatala ang lahat sa device at awtomatikong nagsi-sync pagbalik ng internet. Kailangan pa rin ng internet para sa report, online booking, at pag-sync sa pagitan ng mga device." },
        { q: "May long-term contract ba o anumang nakatagong bayad?", a: "Walang long-term contract at walang nakatagong bayad. Nakalista sa itaas ang presyo ng plano — Starter kada PS unit o Pro kada outlet — at puwede kang mag-upgrade, mag-downgrade, o mag-cancel anumang oras." },
        { q: "Paano kung may problema sa gabi o sa holiday?", a: "May 24-oras na support sa Telegram at WhatsApp, pati sa Customer Service menu sa dashboard. Agad sinasagot ang karaniwang tanong mula sa mga gabay ng NEXBILL; ang kailangang suriin ng team ay awtomatikong nagiging ticket, at darating sa parehong chat ang sagot ng team. Sumasagot ang tao sa oras ng trabaho." },
      ],
    },
    footer: { alamatLabel: "Address:", teleponLabel: "Telepono:", emailLabel: "Email:", copyright: "© 2026 NEXBILL Billing System. Nakalaan ang lahat ng karapatan.", refundLabel: "Patakaran sa Refund", termsLabel: "Mga Tuntunin at Kundisyon", privacyLabel: "Patakaran sa Privacy", followUs: "I-follow ang NEXBILL", colProduk: "Produkto", colSolusi: "Mga Kategorya", colSumber: "Mga Mapagkukunan", colPerusahaan: "Kompanya", deleteAccountLabel: "Burahin ang Account" },
    contact: { waLabel: "WhatsApp:", ctaTitle: "Gusto mong mag-subscribe o magtanong tungkol sa plano?", ctaSub: "Mag-chat sa admin ng NEXBILL sa WhatsApp", ctaButton: "I-chat ang Admin sa WhatsApp", fab: "Tanong sa Admin", message: "Hello NEXBILL Admin, gusto kong mag-subscribe sa NEXBILL para sa aking PS rental. Pangalan ng outlet: " },
    cookieBanner: {
      message: "Gumagamit kami ng cookies para mapahusay ang karanasan mo sa site na ito at suriin ang traffic. Sa pagpapatuloy, sumasang-ayon ka sa paggamit namin ng cookies ayon sa aming Patakaran sa Cookie.",
      accept: "Tanggapin",
      decline: "Tanggihan",
      policyLinkLabel: "Patakaran sa Cookie",
    },
    about: {
      heroTitle: "Binubuo namin ang gulugod ng negosyong PlayStation rental.",
      heroLede: "Ipinanganak ang NEXBILL mula sa aktwal na karanasan sa pagpapatakbo ng PS rental outlet — hindi generic na software na ipinilit sa industriyang ito, kundi isang sistema na dinisenyo mula sa cashier floor hanggang sa profit-and-loss report, para makapag-focus ang may-ari ng outlet sa pagsisilbi sa customer, hindi sa manual na pagkukuwenta sa cash book.",
      stats: [
        { num: "Buong Libro", label: "Awtomatikong balance sheet, P&L at cash flow" },
        { num: "Bawat Segundo", label: "Awtomatikong bill, walang manwal na bilang" },
        { num: "24 Oras", label: "Self-service na online booking system" },
        { num: "Support", label: "Priority sa WhatsApp, anumang oras" },
      ],
      values: [
        { num: "01", title: "Binuo mula sa aktwal na larangan", desc: "Hindi generic na software na idinikit lang — bawat feature ay nagmula sa totoong daily workflow ng cashier ng PS rental, mula sa pagbukas ng shift hanggang sa pagsara ng cash." },
        { num: "02", title: "Transparent hanggang segundo", desc: "Tumpak na binibilang ang rental timer bawat segundo, awtomatikong nabubuo ang financial reports — walang pagkakaibang puwedeng magtago." },
        { num: "03", title: "Lumalago kasabay ng outlet mo", desc: "Mula sa isang outlet na iisang unit hanggang sa multi-branch na may dose-dosenang konsol, iisa ang sistema — laki lang ng scale ang nagbabago." },
      ],
      ctaTitle: "Handa ka na bang pamahalaan ang PS rental mo nang mas maayos?", ctaButton: "Sumubok Nang Libre sa 30 Araw",
    },
    // MS/TH/VI/FIL pillar articles don't exist as separate translated pages yet (only ID and EN
    // do — see src/app/en/*) — these link to the ID originals for now, with just the link LABEL
    // translated, rather than 404ing or silently falling back to English.
    pillarLinks: {
      heading: "Alamin Pa Nang Higit Tungkol sa NEXBILL",
      items: [
        { label: "Paano gumagana ang billing ng PS rental na tumpak hanggang segundo", href: "/billing-rental-ps" },
        { label: "App para sa PS rental para sa pang-araw-araw na operasyon", href: "/aplikasi-rental-ps" },
        { label: "Kumpletong saklaw ng software para sa PS rental", href: "/software-rental-ps" },
        { label: "Sistema ng PS rental para sa maraming sangay", href: "/sistem-rental-ps" },
        { label: "Starting a PS rental business: costs & first steps", href: "/en/blog/ps-rental-business" },
        { label: "How to set up PS rental billing with automatic timers", href: "/en/blog/ps-rental-business/how-to-set-up-ps-rental-billing" },
      ],
    },
  },
};

// --- Context / provider / hook ---

const STORAGE_KEY = "nexbill_landing_lang";

const LanguageContext = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: LandingCopy } | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  // Always starts at "id" — including on the client's very first render, NOT just during SSR.
  // The previous version read localStorage inside the useState initializer itself, which runs
  // once per mount on BOTH the server (where it always fell through to "id", since window is
  // undefined there) AND the client's first render (where window DOES exist, so a visitor who'd
  // previously picked "en" got lang="en" immediately). React hydration compares the server's HTML
  // against exactly that first client render — "id" vs "en" text differing right there is exactly
  // what threw "Hydration failed because the server rendered text didn't match the client" (nav
  // links being the first thing that diverged). Reading localStorage in a useEffect instead means
  // it only ever runs AFTER hydration has already reconciled successfully — both sides start
  // "id", matching a real language switch in afterward (one extra render, but a correct, silent
  // one, not a mismatch).
  const [lang, setLangState] = useState<Lang>("id");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY) as Lang | null;
      if (saved && saved in LANDING_COPY) setLangState(saved);
    } catch {
      // localStorage unavailable (e.g. privacy mode) — silently keep the "id" default.
    }
  }, []);

  const setLang = (l: Lang) => {
    setLangState(l);
    try {
      window.localStorage.setItem(STORAGE_KEY, l);
    } catch {
      // ignore write failures — language just won't persist across reloads this time.
    }
  };

  const value = useMemo(() => ({ lang, setLang, t: LANDING_COPY[lang] }), [lang]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useLanguage() must be used inside <LanguageProvider>");
  return ctx;
}
