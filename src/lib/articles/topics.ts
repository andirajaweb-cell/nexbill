import type { ArticleTopic } from "./types";

/** Hub topik /artikel/topik/<slug> — urutan = urutan tampil di halaman Artikel. */
export const ARTICLE_TOPICS: ArticleTopic[] = [
  {
    key: "billing",
    slug: "billing-rental-ps",
    label: "Billing & Timer PS",
    heading: "Panduan Billing & Timer Rental PS",
    intro: "Cara kerja billing PlayStation, timer per unit, paket sewa, dan pilihan billing offline atau online — supaya setiap menit main tercatat dan tertagih.",
    metaTitle: "Billing Rental PS: Panduan Timer, Tarif & Paket Sewa",
    metaDescription: "Kumpulan panduan billing PS untuk rental PlayStation: cara kerja timer, billing Android, offline vs online, paket sewa, dan cara memilih aplikasi billing.",
  },
  {
    key: "perangkat",
    slug: "tv-dan-perangkat-rental-ps",
    label: "TV Otomatis & Perangkat",
    heading: "TV Mati Otomatis & Perangkat Rental PS",
    intro: "Membuat TV mati sendiri saat waktu habis, memilih TV dan smart plug, merawat konsol, sampai menyiapkan WiFi outlet.",
    metaTitle: "TV Mati Otomatis & Perangkat Rental PS — Panduan Lengkap",
    metaDescription: "Panduan perangkat rental PS: cara membuat TV mati otomatis, memilih TV dan smart plug, perawatan PS4/PS5 untuk rental, dan kebutuhan internet outlet.",
  },
  {
    key: "kasir",
    slug: "aplikasi-kasir-rental-ps",
    label: "Aplikasi & Kasir",
    heading: "Aplikasi Rental PS & Kasir Game Center",
    intro: "Memilih aplikasi rental PS, alur kasir dari mulai main sampai bayar, QRIS, booking online, dan sistem member.",
    metaTitle: "Aplikasi Rental PS & Kasir Game Center — Panduan Memilih",
    metaDescription: "Panduan aplikasi rental PS dan kasir game center: fitur wajib, alur transaksi, pembayaran QRIS, booking online, dan sistem member rental PS.",
  },
  {
    key: "operasional",
    slug: "operasional-rental-ps",
    label: "Operasional & Karyawan",
    heading: "Operasional Harian & Karyawan Rental PS",
    intro: "SOP buka-tutup outlet, aturan untuk pelanggan, gaji dan shift penjaga, mencegah kecurangan, dan membaca jam ramai.",
    metaTitle: "Operasional Rental PS: SOP, Karyawan & Anti Kecurangan",
    metaDescription: "Panduan operasional rental PS: contoh SOP, tata tertib pelanggan, gaji dan shift penjaga, cara mencegah kecurangan karyawan, dan membaca jam ramai.",
  },
  {
    key: "keuangan",
    slug: "keuangan-rental-ps",
    label: "Keuangan & Laporan",
    heading: "Keuangan, Laporan & Pajak Rental PS",
    intro: "Pembukuan sederhana, menghitung keuntungan, stok makanan-minuman, HPP menu, dan pajak usaha rental PS.",
    metaTitle: "Keuangan Rental PS: Pembukuan, Laba, Stok & Pajak",
    metaDescription: "Panduan keuangan rental PS: laporan keuangan sederhana, cara hitung keuntungan, stok snack tanpa selisih, HPP minuman, dan pajak usaha rental PS.",
  },
  {
    key: "pemasaran",
    slug: "promosi-rental-ps",
    label: "Promosi & Pelanggan",
    heading: "Promosi Rental PS & Menambah Pelanggan",
    intro: "Ide promosi yang terukur, Google Maps, turnamen, nama usaha yang mudah dicari, dan cara membuat pelanggan kembali.",
    metaTitle: "Promosi Rental PS: Ide Marketing & Cara Tambah Pelanggan",
    metaDescription: "Panduan promosi rental PS: ide promosi murah, daftar Google Maps, turnamen, inspirasi nama rental PS, dan cara membuat pelanggan datang lagi.",
  },
  {
    key: "bisnis",
    slug: "bisnis-rental-ps",
    label: "Memulai Bisnis",
    heading: "Memulai & Mengembangkan Bisnis Rental PS",
    intro: "Izin usaha, desain ruangan, peluang usaha, dan langkah mengembangkan rental PS dari satu outlet.",
    metaTitle: "Bisnis Rental PS: Izin, Desain Ruangan & Peluang Usaha",
    metaDescription: "Panduan bisnis rental PS: izin usaha lewat OSS, desain ruangan, peluang dan risiko usaha rental PlayStation, sampai rencana menambah unit dan cabang.",
  },
];

export const topicByKey = (key: string) => ARTICLE_TOPICS.find((t) => t.key === key);
export const topicBySlug = (slug: string) => ARTICLE_TOPICS.find((t) => t.slug === slug);
