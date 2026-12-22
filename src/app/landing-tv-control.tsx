"use client";
import { useState } from "react";
import Link from "next/link";
import { useLanguage, type Lang } from "./landing-i18n";
import { salesWhatsappLink } from "@/lib/site-config";

/*
 * Landing — kontrol TV tanpa ADB, aplikasi NEXBILL TV, TV merek apa pun, fitur inti, halaman
 * pelanggan, dan cek kompatibilitas perangkat (2026-12-21).
 *
 * Setiap klaim di sini harus bisa dibuktikan dari kode:
 *  - tanpa ADB / input HDMI bawaan TV / layar siaga: android-tv (TvInputManager + TvView/passthrough);
 *  - penjaga sesi ±1 detik: android-tv PollService (tick 500 ms, GUARD_RETRY_MS 800 ms);
 *  - tidak harus satu WiFi, router restart tidak memutus pairing: NEXBILL TV memakai token cloud;
 *  - Samsung/LG/VIDAA/Coocaa lewat NexbillAgent di PC Windows (lib/relay/capabilities.ts);
 *  - happy hour/jam malam: lib/rental/rate-rules.ts; bayar di muka (DP), pindah unit, jeda: modul rental;
 *  - QR bilik → kasir menerima → Kitchen Display: lib/unit-qr/service.ts; papan lobi: /lobi/[slug].
 * Tidak menyebut produk/pesaing mana pun (CLAUDE.md).
 */

type Item = { title: string; desc: string };
type CompatKey = "android" | "lan" | "other" | "unknown";
interface Copy {
  why: { kicker: string; title: string; sub: string; items: Item[] };
  tvApp: { kicker: string; title: string; sub: string; items: Item[]; cta: string };
  brands: { kicker: string; title: string; sub: string; cards: { tag: string; name: string; models: string; via: string; points: string[] }[]; note: string };
  core: { kicker: string; title: string; sub: string; items: Item[] };
  customer: { kicker: string; title: string; sub: string; items: Item[] };
  compat: {
    kicker: string;
    title: string;
    sub: string;
    bullets: string[];
    question: string;
    options: Record<CompatKey, { label: string; hint: string }>;
    results: Record<CompatKey, { badge: string; title: string; desc: string }>;
    cta: string;
    waMessage: string;
  };
}

const ID: Copy = {
  why: {
    kicker: "Kenapa NEXBILL",
    title: "Tanpa ADB. Tanpa potong listrik. Tanpa ribet.",
    sub: "Pasang NEXBILL TV seperti aplikasi biasa, lalu mulai sesi dari kasir. TV langsung pindah ke PlayStation.",
    items: [
      { title: "Tanpa ADB & mode developer", desc: "NEXBILL TV dipasang seperti aplikasi biasa. Pindah HDMI memakai input bawaan TV, bukan port debug yang harus dipasangkan ulang." },
      { title: "Atur dari mana saja", desc: "Cukup HP, tablet, atau laptop apa saja. Tidak harus satu WiFi dengan TV, dan router restart tidak memutus pairing. Owner memantau sesi, omzet kasir, dan TV dari rumah atau luar kota." },
      { title: "Tanpa potong listrik TV", desc: "TV dan PlayStation tetap menyala. Layar cukup dipindah antara HDMI game dan layar siaga NEXBILL." },
      { title: "Tanpa server di toko", desc: "Billing berjalan di browser HP, tablet, atau laptop kasir. Tidak ada server lokal yang harus dirawat — dan saat internet putus, Mode Offline tetap menjalankan sesi." },
      { title: "Tombol Home tidak bisa curang", desc: "Penjaga sesi aktif mengembalikan layar ke HDMI PlayStation dalam ±1 detik bila tombol Home ditekan saat sesi berjalan." },
      { title: "Ramah cashflow", desc: "Langganan bulanan, bisa berhenti kapan saja, tanpa modal jutaan di muka. Paket tahunan: bayar 10 bulan, aktif 12 bulan." },
    ],
  },
  tvApp: {
    kicker: "Aplikasi NEXBILL TV",
    title: "Satu aplikasi di TV untuk auto HDMI, layar siaga, dan pengamanan sesi",
    sub: "Dipasang seperti aplikasi biasa di Android TV / Google TV dan dihubungkan dengan kode 6 digit — tanpa PC, tanpa ADB, tanpa mode developer.",
    items: [
      { title: "Auto HDMI", desc: "Sesi dimulai dari kasir → TV langsung menampilkan HDMI PlayStation. Sesi selesai → kembali ke layar siaga." },
      { title: "Layar siaga outlet", desc: "Saat unit kosong, TV menampilkan nama outlet, harga, QR booking, jam, dan status unit. Staf membukanya dengan PIN." },
      { title: "Peringatan waktu", desc: "Sisa waktu tampil di layar dan peringatan muncul menjelang habis, jadi pelanggan bisa menambah waktu sebelum layar terkunci." },
      { title: "Penjaga sesi aktif", desc: "Tombol Home saat sesi berjalan dikembalikan ke game dalam ±1 detik. Timer tetap jalan dan layar terkunci tepat waktu saat internet putus." },
    ],
    cta: "Lihat semua cara kontrol TV",
  },
  brands: {
    kicker: "Semua jenis TV",
    title: "TV merek apa pun, billing tetap otomatis",
    sub: "Android / Google TV memakai aplikasi NEXBILL TV. Samsung, LG, VIDAA, dan Coolita dikendalikan NexbillAgent dari satu PC di toko, tanpa alat tambahan di tiap TV. Perangkat lain ikut billing lewat stop kontak pintar.",
    cards: [
      { tag: "Paling lengkap", name: "Android TV / Google TV", models: "Xiaomi, TCL, Sony, Polytron & TV Android lain", via: "Aplikasi NEXBILL TV", points: ["Pindah ke HDMI PlayStation otomatis", "Penjaga tombol Home ±1 detik", "Layar siaga, timer, dan PIN staf"] },
      { tag: "Tanpa aplikasi di TV", name: "Samsung (Tizen) & LG (webOS)", models: "Smart TV Samsung & LG", via: "NexbillAgent di PC toko", points: ["Pindah HDMI saat sesi mulai", "Masuk standby saat selesai — listrik tidak diputus", "Izinkan sekali di layar TV"] },
      { tag: "Baru", name: "VIDAA & Coolita OS", models: "Hisense / Toshiba (VIDAA), Coocaa (Coolita OS)", via: "NexbillAgent 1.8 di PC toko", points: ["Pindah HDMI PlayStation saat sesi mulai", "VIDAA dipasangkan sekali dengan PIN di TV", "Standby saat waktu habis"] },
      { tag: "Tanpa PC", name: "Stop kontak pintar", models: "Tuya / Smart Life, Tasmota", via: "Smart plug WiFi", points: ["Listrik nyala saat sesi mulai, mati saat selesai", "Untuk TV biasa, TV analog, atau lampu meja", "Juga bisa jadi jalur cadangan TV mana pun"] },
    ],
    note: "Setiap unit bisa punya jalur cadangan: bila satu cara gagal, NEXBILL otomatis pindah ke cara berikutnya, dan listrik baru diputus smart plug bila semua jalur TV gagal.",
  },
  core: {
    kicker: "Fitur inti",
    title: "Yang dipakai kasir setiap hari",
    sub: "Fondasi billing rental yang sudah berjalan di outlet sungguhan.",
    items: [
      { title: "Auto HDMI & penjaga sesi", desc: "Mulai sesi langsung ke PlayStation; tombol Home saat sesi aktif dikembalikan ke HDMI game." },
      { title: "Open, paket, bayar di awal atau akhir", desc: "Main bebas atau paket jam, bayar dimuka (DP) atau di akhir — sesuai cara outlet melayani pelanggan." },
      { title: "Saldo waktu member", desc: "Sisa menit paket disimpan ke akun member dan dipakai lagi di kunjungan berikutnya." },
      { title: "Jeda & pindah unit", desc: "Jeda sesi, atau pindahkan ke unit lain — waktu dan tagihan ikut pindah." },
      { title: "F&B satu tagihan", desc: "Snack, minuman, dan aksesoris digabung dengan tagihan bermain, dibayar tunai, QRIS, atau split." },
      { title: "Happy hour & tarif malam", desc: "Tarif otomatis mengikuti jadwal yang Anda tentukan: jam sepi, jam malam lewat tengah malam, atau akhir pekan." },
      { title: "Shift, omzet & laporan owner", desc: "Tutup shift dengan hitung uang per pecahan, selisih per sumber kas, dan laporan yang terlihat realtime dari HP owner." },
      { title: "Member, poin & riwayat main", desc: "Kenali pelanggan setia, beri poin dan voucher, dan lihat riwayat kunjungannya." },
    ],
  },
  customer: {
    kicker: "Untuk pelanggan",
    title: "Pelanggan melayani diri sendiri, kasir tidak ditanya terus",
    sub: "Halaman khusus pelanggan dari QR di bilik dan papan lobi yang selalu terbaru.",
    items: [
      { title: "Pesan makanan dari QR bilik", desc: "Pelanggan scan QR di bilik untuk pesan makanan atau tambah waktu. Pesanan muncul sebagai notifikasi di kasir, lalu masuk ke layar dapur dan tagihan sesi." },
      { title: "Saldo waktu di ID member", desc: "Sisa menit sewa otomatis tersimpan di akun member — pelanggan tinggal datang lagi dan memakainya." },
      { title: "Papan lobi realtime", desc: "Buka link papan lobi di TV atau monitor lobi. Status tiap unit ikut berubah saat kasir memulai, menjeda, atau menghentikan sesi, lengkap dengan QR booking." },
    ],
  },
  compat: {
    kicker: "Cek kompatibilitas perangkat",
    title: "Mulai dari TV yang sudah Anda miliki",
    sub: "Pilih tipe perangkat untuk melihat jalur pemasangan yang paling sesuai. Pengecekan model dilakukan sebelum aktivasi agar Anda tidak membeli perangkat yang tidak diperlukan.",
    bullets: [
      "Android / Google TV memasang aplikasi NEXBILL TV langsung",
      "Samsung, LG, VIDAA, dan Coolita dikendalikan NexbillAgent dari satu PC di toko",
      "TV lain, TV analog, atau lampu meja ikut billing lewat smart plug",
      "Timer sesi aktif tetap berjalan saat internet putus; data tersinkron begitu online",
    ],
    question: "TV apa yang Anda gunakan?",
    options: {
      android: { label: "Android / Google TV", hint: "TV punya Play Store" },
      lan: { label: "Samsung, LG, VIDAA, Coolita", hint: "Smart TV non-Android" },
      other: { label: "TV lain / analog", hint: "Atau monitor & lampu meja" },
      unknown: { label: "Belum tahu", hint: "Perlu dibantu cek" },
    },
    results: {
      android: { badge: "Bisa dipasang langsung", title: "Aplikasi NEXBILL TV", desc: "Unduh NEXBILL TV di TV, masukkan kode 6 digit dari dashboard, lalu pilih input HDMI tempat PlayStation dicolok. Tanpa PC, tanpa ADB. Tim NEXBILL membantu memeriksa model dan akses HDMI-nya sebelum aktivasi." },
      lan: { badge: "Tanpa aplikasi di TV", title: "NexbillAgent di satu PC toko", desc: "Pasang NexbillAgent di PC Windows kasir yang selalu menyala dan satu WiFi dengan TV, lalu pasangkan tiap TV sekali (Izinkan di TV, atau PIN untuk VIDAA). TV pindah HDMI saat sesi mulai dan standby saat selesai, tanpa memutus listrik." },
      other: { badge: "Lewat smart plug", title: "Stop kontak pintar WiFi", desc: "TV biasa, TV analog, atau lampu meja dinyalakan saat sesi mulai dan dimatikan saat selesai lewat smart plug Tuya / Smart Life. Kasir, booking, dan laporan tetap jalan penuh tanpa alat apa pun." },
      unknown: { badge: "Dibantu cek", title: "Kirim merek & model TV Anda", desc: "Foto label di belakang TV atau sebutkan merek dan modelnya lewat WhatsApp. Tim NEXBILL memberi tahu jalur yang cocok sebelum Anda membeli apa pun." },
    },
    cta: "Kirim model TV untuk dicek",
    waMessage: "Halo Admin NEXBILL, saya ingin cek kompatibilitas TV untuk rental PS. Merek/model TV: ",
  },
};

const EN: Copy = {
  why: {
    kicker: "Why NEXBILL",
    title: "No ADB. No power cuts. No hassle.",
    sub: "Install NEXBILL TV like any other app, then start sessions from the cashier. The TV switches to the PlayStation right away.",
    items: [
      { title: "No ADB or developer mode", desc: "NEXBILL TV installs like a normal app. HDMI switching uses the TV's built-in inputs, not a debug port that has to be paired again." },
      { title: "Manage from anywhere", desc: "Any phone, tablet, or laptop works. It doesn't need the TV's WiFi, and a router restart doesn't break pairing. Owners watch sessions, cashier revenue, and TVs from home or out of town." },
      { title: "No cutting TV power", desc: "The TV and PlayStation stay on. The screen just switches between the game HDMI and the NEXBILL standby screen." },
      { title: "No server in the store", desc: "Billing runs in the browser of the cashier's phone, tablet, or laptop. No local server to maintain — and when the internet drops, Offline Mode keeps sessions running." },
      { title: "The Home button can't cheat", desc: "The active-session guard brings the screen back to the PlayStation HDMI in about 1 second if Home is pressed during a session." },
      { title: "Cashflow friendly", desc: "Monthly subscription, cancel any time, no big upfront cost. Yearly plan: pay 10 months, get 12." },
    ],
  },
  tvApp: {
    kicker: "NEXBILL TV app",
    title: "One TV app for auto HDMI, a standby screen, and session protection",
    sub: "Installed like any app on Android TV / Google TV and paired with a 6-digit code — no PC, no ADB, no developer mode.",
    items: [
      { title: "Auto HDMI", desc: "Session starts at the cashier → the TV shows the PlayStation HDMI. Session ends → back to the standby screen." },
      { title: "Outlet standby screen", desc: "When a unit is free, the TV shows the outlet name, prices, booking QR, clock, and unit status. Staff unlock it with a PIN." },
      { title: "Time warnings", desc: "Time left is on screen and a warning appears near the end, so customers can extend before the screen locks." },
      { title: "Active-session guard", desc: "Pressing Home during a session returns to the game in about 1 second. The timer keeps running and the screen locks on time even when the internet drops." },
    ],
    cta: "See every way to control TVs",
  },
  brands: {
    kicker: "Every TV",
    title: "Any TV brand, billing stays automatic",
    sub: "Android / Google TVs use the NEXBILL TV app. Samsung, LG, VIDAA, and Coolita are controlled by NexbillAgent from one PC in the store, with no extra device per TV. Other devices join billing through smart plugs.",
    cards: [
      { tag: "Most complete", name: "Android TV / Google TV", models: "Xiaomi, TCL, Sony, Polytron & other Android TVs", via: "NEXBILL TV app", points: ["Switches to the PlayStation HDMI automatically", "Home-button guard in about 1 second", "Standby screen, timer, and staff PIN"] },
      { tag: "No app on the TV", name: "Samsung (Tizen) & LG (webOS)", models: "Samsung & LG smart TVs", via: "NexbillAgent on the store PC", points: ["Switches HDMI when a session starts", "Goes to standby when it ends — power isn't cut", "Allow once on the TV screen"] },
      { tag: "New", name: "VIDAA & Coolita OS", models: "Hisense / Toshiba (VIDAA), Coocaa (Coolita OS)", via: "NexbillAgent 1.8 on the store PC", points: ["Switches to the PlayStation HDMI when a session starts", "VIDAA pairs once with a PIN on the TV", "Standby when time is up"] },
      { tag: "No PC", name: "Smart plugs", models: "Tuya / Smart Life, Tasmota", via: "WiFi smart plug", points: ["Power on when a session starts, off when it ends", "For regular TVs, analog TVs, or table lights", "Also a backup path for any TV"] },
    ],
    note: "Each unit can have a backup path: if one method fails, NEXBILL switches to the next automatically, and the smart plug cuts power only when every TV path has failed.",
  },
  core: {
    kicker: "Core features",
    title: "What cashiers use every day",
    sub: "A rental billing foundation already running in real outlets.",
    items: [
      { title: "Auto HDMI & session guard", desc: "Starting a session goes straight to the PlayStation; Home during an active session returns to the game HDMI." },
      { title: "Open, packages, pay first or last", desc: "Open play or hour packages, paid upfront (deposit) or at the end — however your outlet serves customers." },
      { title: "Member time balance", desc: "Leftover package minutes are saved to the member's account and used on the next visit." },
      { title: "Pause & move units", desc: "Pause a session, or move it to another unit — the time and bill move with it." },
      { title: "F&B on one bill", desc: "Snacks, drinks, and accessories join the play bill, paid in cash, QRIS, or split." },
      { title: "Happy hour & night rates", desc: "Rates follow the schedule you set: quiet hours, late night past midnight, or weekends." },
      { title: "Shifts, revenue & owner reports", desc: "Close shifts by counting cash per denomination, see differences per cash source, and follow reports live on the owner's phone." },
      { title: "Members, points & play history", desc: "Recognise loyal customers, give points and vouchers, and see their visit history." },
    ],
  },
  customer: {
    kicker: "For customers",
    title: "Customers serve themselves, cashiers aren't asked all day",
    sub: "A customer page from the QR in each booth and a lobby board that's always up to date.",
    items: [
      { title: "Order food from the booth QR", desc: "Customers scan the QR in the booth to order food or add time. The order appears as a notification at the cashier, then goes to the kitchen screen and the session bill." },
      { title: "Time balance on the member ID", desc: "Leftover rental minutes are saved to the member account automatically — customers just come back and use them." },
      { title: "Live lobby board", desc: "Open the lobby board link on a TV or lobby monitor. Each unit's status updates when the cashier starts, pauses, or stops a session, with a booking QR." },
    ],
  },
  compat: {
    kicker: "Check device compatibility",
    title: "Start with the TV you already have",
    sub: "Pick your device type to see the best setup path. We check the model before activation so you don't buy hardware you don't need.",
    bullets: [
      "Android / Google TVs install the NEXBILL TV app directly",
      "Samsung, LG, VIDAA, and Coolita are controlled by NexbillAgent from one PC in the store",
      "Other TVs, analog TVs, or table lights join billing through smart plugs",
      "Active session timers keep running when the internet drops; data syncs once online",
    ],
    question: "Which TV do you use?",
    options: {
      android: { label: "Android / Google TV", hint: "The TV has Play Store" },
      lan: { label: "Samsung, LG, VIDAA, Coolita", hint: "Non-Android smart TV" },
      other: { label: "Other / analog TV", hint: "Or monitors & table lights" },
      unknown: { label: "Not sure", hint: "Help me check" },
    },
    results: {
      android: { badge: "Installs directly", title: "NEXBILL TV app", desc: "Download NEXBILL TV on the TV, enter the 6-digit code from the dashboard, then choose the HDMI input the PlayStation is plugged into. No PC, no ADB. The NEXBILL team helps check the model and HDMI access before activation." },
      lan: { badge: "No app on the TV", title: "NexbillAgent on one store PC", desc: "Install NexbillAgent on the always-on Windows cashier PC on the same WiFi as the TVs, then pair each TV once (Allow on the TV, or a PIN for VIDAA). The TV switches HDMI when a session starts and goes to standby when it ends, without cutting power." },
      other: { badge: "Through a smart plug", title: "WiFi smart plug", desc: "Regular TVs, analog TVs, or table lights turn on when a session starts and off when it ends through a Tuya / Smart Life smart plug. Cashier, booking, and reports still run fully with no device at all." },
      unknown: { badge: "We'll help check", title: "Send your TV brand & model", desc: "Send a photo of the label on the back of the TV, or its brand and model, on WhatsApp. The NEXBILL team tells you the right path before you buy anything." },
    },
    cta: "Send my TV model to check",
    waMessage: "Hi NEXBILL Admin, I'd like to check TV compatibility for my PS rental. TV brand/model: ",
  },
};

const MS: Copy = {
  why: {
    kicker: "Kenapa NEXBILL",
    title: "Tanpa ADB. Tanpa putus elektrik. Tanpa leceh.",
    sub: "Pasang NEXBILL TV seperti aplikasi biasa, kemudian mulakan sesi dari kaunter. TV terus bertukar ke PlayStation.",
    items: [
      { title: "Tanpa ADB & mod pembangun", desc: "NEXBILL TV dipasang seperti aplikasi biasa. Tukar HDMI menggunakan input terbina TV, bukan port nyahpepijat yang perlu dipasangkan semula." },
      { title: "Urus dari mana-mana", desc: "Cukup telefon, tablet, atau komputer riba apa-apa. Tidak perlu WiFi yang sama dengan TV, dan router dimulakan semula tidak memutuskan pemasangan. Pemilik memantau sesi, hasil kaunter, dan TV dari rumah atau luar bandar." },
      { title: "Tanpa putus elektrik TV", desc: "TV dan PlayStation kekal hidup. Skrin hanya bertukar antara HDMI permainan dan skrin siap sedia NEXBILL." },
      { title: "Tanpa pelayan di kedai", desc: "Bil berjalan dalam pelayar telefon, tablet, atau komputer riba juruwang. Tiada pelayan tempatan untuk diselenggara — dan apabila internet terputus, Mod Luar Talian terus menjalankan sesi." },
      { title: "Butang Home tidak boleh menipu", desc: "Pengawal sesi aktif mengembalikan skrin ke HDMI PlayStation dalam ±1 saat jika Home ditekan semasa sesi." },
      { title: "Mesra aliran tunai", desc: "Langganan bulanan, boleh berhenti bila-bila masa, tanpa modal besar di muka. Pelan tahunan: bayar 10 bulan, aktif 12 bulan." },
    ],
  },
  tvApp: {
    kicker: "Aplikasi NEXBILL TV",
    title: "Satu aplikasi TV untuk auto HDMI, skrin siap sedia, dan keselamatan sesi",
    sub: "Dipasang seperti aplikasi biasa pada Android TV / Google TV dan disambung dengan kod 6 digit — tanpa PC, tanpa ADB, tanpa mod pembangun.",
    items: [
      { title: "Auto HDMI", desc: "Sesi bermula di kaunter → TV terus memaparkan HDMI PlayStation. Sesi tamat → kembali ke skrin siap sedia." },
      { title: "Skrin siap sedia outlet", desc: "Apabila unit kosong, TV memaparkan nama outlet, harga, QR tempahan, jam, dan status unit. Staf membukanya dengan PIN." },
      { title: "Amaran masa", desc: "Baki masa dipaparkan dan amaran muncul menjelang tamat, supaya pelanggan boleh menambah masa sebelum skrin dikunci." },
      { title: "Pengawal sesi aktif", desc: "Butang Home semasa sesi dikembalikan ke permainan dalam ±1 saat. Pemasa terus berjalan dan skrin dikunci tepat masa walaupun internet terputus." },
    ],
    cta: "Lihat semua cara kawalan TV",
  },
  brands: {
    kicker: "Semua jenis TV",
    title: "TV jenama apa pun, bil tetap automatik",
    sub: "Android / Google TV menggunakan aplikasi NEXBILL TV. Samsung, LG, VIDAA, dan Coolita dikawal NexbillAgent dari satu PC di kedai, tanpa alat tambahan pada setiap TV. Peranti lain ikut bil melalui palam pintar.",
    cards: [
      { tag: "Paling lengkap", name: "Android TV / Google TV", models: "Xiaomi, TCL, Sony, Polytron & TV Android lain", via: "Aplikasi NEXBILL TV", points: ["Tukar ke HDMI PlayStation secara automatik", "Pengawal butang Home ±1 saat", "Skrin siap sedia, pemasa, dan PIN staf"] },
      { tag: "Tanpa aplikasi di TV", name: "Samsung (Tizen) & LG (webOS)", models: "Smart TV Samsung & LG", via: "NexbillAgent di PC kedai", points: ["Tukar HDMI apabila sesi bermula", "Siap sedia apabila tamat — elektrik tidak diputuskan", "Benarkan sekali pada skrin TV"] },
      { tag: "Baharu", name: "VIDAA & Coolita OS", models: "Hisense / Toshiba (VIDAA), Coocaa (Coolita OS)", via: "NexbillAgent 1.8 di PC kedai", points: ["Tukar ke HDMI PlayStation apabila sesi bermula", "VIDAA dipasangkan sekali dengan PIN pada TV", "Siap sedia apabila masa tamat"] },
      { tag: "Tanpa PC", name: "Palam pintar", models: "Tuya / Smart Life, Tasmota", via: "Palam pintar WiFi", points: ["Elektrik hidup apabila sesi bermula, mati apabila tamat", "Untuk TV biasa, TV analog, atau lampu meja", "Juga laluan sandaran untuk mana-mana TV"] },
    ],
    note: "Setiap unit boleh ada laluan sandaran: jika satu cara gagal, NEXBILL bertukar ke cara seterusnya secara automatik, dan palam pintar hanya memutuskan elektrik apabila semua laluan TV gagal.",
  },
  core: {
    kicker: "Ciri teras",
    title: "Yang digunakan juruwang setiap hari",
    sub: "Asas bil rental yang sudah berjalan di outlet sebenar.",
    items: [
      { title: "Auto HDMI & pengawal sesi", desc: "Mulakan sesi terus ke PlayStation; Home semasa sesi aktif dikembalikan ke HDMI permainan." },
      { title: "Open, pakej, bayar di awal atau akhir", desc: "Main bebas atau pakej jam, bayar di muka (deposit) atau di akhir — ikut cara outlet melayan pelanggan." },
      { title: "Baki masa ahli", desc: "Baki minit pakej disimpan ke akaun ahli dan digunakan semula pada lawatan seterusnya." },
      { title: "Jeda & pindah unit", desc: "Jeda sesi, atau pindahkan ke unit lain — masa dan bil ikut berpindah." },
      { title: "F&B satu bil", desc: "Snek, minuman, dan aksesori digabungkan dengan bil permainan, dibayar tunai, QRIS, atau dibahagi." },
      { title: "Happy hour & kadar malam", desc: "Kadar automatik mengikut jadual yang anda tetapkan: waktu lengang, malam melepasi tengah malam, atau hujung minggu." },
      { title: "Syif, hasil & laporan pemilik", desc: "Tutup syif dengan kiraan wang ikut pecahan, perbezaan ikut sumber tunai, dan laporan masa nyata di telefon pemilik." },
      { title: "Ahli, mata & sejarah main", desc: "Kenali pelanggan setia, beri mata dan baucar, dan lihat sejarah lawatan mereka." },
    ],
  },
  customer: {
    kicker: "Untuk pelanggan",
    title: "Pelanggan layan diri, juruwang tidak ditanya sepanjang masa",
    sub: "Halaman pelanggan dari QR di setiap bilik dan papan lobi yang sentiasa terkini.",
    items: [
      { title: "Pesan makanan dari QR bilik", desc: "Pelanggan imbas QR di bilik untuk memesan makanan atau menambah masa. Pesanan muncul sebagai pemberitahuan di kaunter, kemudian masuk ke skrin dapur dan bil sesi." },
      { title: "Baki masa pada ID ahli", desc: "Baki minit sewa disimpan ke akaun ahli secara automatik — pelanggan hanya perlu datang semula dan menggunakannya." },
      { title: "Papan lobi masa nyata", desc: "Buka pautan papan lobi pada TV atau monitor lobi. Status setiap unit berubah apabila juruwang memulakan, menjeda, atau menghentikan sesi, lengkap dengan QR tempahan." },
    ],
  },
  compat: {
    kicker: "Semak keserasian peranti",
    title: "Mulakan dengan TV yang anda sudah ada",
    sub: "Pilih jenis peranti untuk melihat laluan pemasangan yang paling sesuai. Model disemak sebelum pengaktifan supaya anda tidak membeli peranti yang tidak diperlukan.",
    bullets: [
      "Android / Google TV memasang aplikasi NEXBILL TV terus",
      "Samsung, LG, VIDAA, dan Coolita dikawal NexbillAgent dari satu PC di kedai",
      "TV lain, TV analog, atau lampu meja ikut bil melalui palam pintar",
      "Pemasa sesi aktif terus berjalan apabila internet terputus; data disegerakkan apabila dalam talian",
    ],
    question: "TV apa yang anda gunakan?",
    options: {
      android: { label: "Android / Google TV", hint: "TV ada Play Store" },
      lan: { label: "Samsung, LG, VIDAA, Coolita", hint: "Smart TV bukan Android" },
      other: { label: "TV lain / analog", hint: "Atau monitor & lampu meja" },
      unknown: { label: "Belum pasti", hint: "Perlu bantuan semak" },
    },
    results: {
      android: { badge: "Boleh dipasang terus", title: "Aplikasi NEXBILL TV", desc: "Muat turun NEXBILL TV pada TV, masukkan kod 6 digit dari papan pemuka, kemudian pilih input HDMI tempat PlayStation disambung. Tanpa PC, tanpa ADB. Pasukan NEXBILL membantu menyemak model dan akses HDMI sebelum pengaktifan." },
      lan: { badge: "Tanpa aplikasi di TV", title: "NexbillAgent di satu PC kedai", desc: "Pasang NexbillAgent pada PC Windows juruwang yang sentiasa hidup dan sama WiFi dengan TV, kemudian pasangkan setiap TV sekali (Benarkan pada TV, atau PIN untuk VIDAA). TV bertukar HDMI apabila sesi bermula dan siap sedia apabila tamat, tanpa memutuskan elektrik." },
      other: { badge: "Melalui palam pintar", title: "Palam pintar WiFi", desc: "TV biasa, TV analog, atau lampu meja dihidupkan apabila sesi bermula dan dimatikan apabila tamat melalui palam pintar Tuya / Smart Life. Kaunter, tempahan, dan laporan tetap berfungsi penuh tanpa sebarang alat." },
      unknown: { badge: "Dibantu semak", title: "Hantar jenama & model TV anda", desc: "Hantar foto label di belakang TV, atau jenama dan modelnya, melalui WhatsApp. Pasukan NEXBILL memberitahu laluan yang sesuai sebelum anda membeli apa-apa." },
    },
    cta: "Hantar model TV untuk disemak",
    waMessage: "Halo Admin NEXBILL, saya ingin menyemak keserasian TV untuk rental PS. Jenama/model TV: ",
  },
};

const TH: Copy = {
  why: {
    kicker: "ทำไมต้อง NEXBILL",
    title: "ไม่ใช้ ADB ไม่ตัดไฟ ไม่ยุ่งยาก",
    sub: "ติดตั้ง NEXBILL TV เหมือนแอปทั่วไป แล้วเริ่มรอบเล่นจากแคชเชียร์ ทีวีสลับไปที่ PlayStation ทันที",
    items: [
      { title: "ไม่ใช้ ADB หรือโหมดนักพัฒนา", desc: "ติดตั้ง NEXBILL TV เหมือนแอปทั่วไป การสลับ HDMI ใช้อินพุตในตัวของทีวี ไม่ใช่พอร์ตดีบักที่ต้องจับคู่ใหม่" },
      { title: "จัดการได้จากทุกที่", desc: "ใช้มือถือ แท็บเล็ต หรือโน้ตบุ๊กเครื่องไหนก็ได้ ไม่ต้องอยู่ WiFi เดียวกับทีวี และรีสตาร์ทเราเตอร์ก็ไม่ทำให้การจับคู่หลุด เจ้าของดูรอบเล่น ยอดขาย และทีวีได้จากบ้านหรือต่างจังหวัด" },
      { title: "ไม่ตัดไฟทีวี", desc: "ทีวีและ PlayStation เปิดอยู่ตลอด หน้าจอแค่สลับระหว่าง HDMI เกมกับหน้าจอสแตนด์บายของ NEXBILL" },
      { title: "ไม่ต้องมีเซิร์ฟเวอร์ในร้าน", desc: "ระบบคิดเงินทำงานบนเบราว์เซอร์ของมือถือ แท็บเล็ต หรือโน้ตบุ๊กแคชเชียร์ ไม่มีเซิร์ฟเวอร์ในร้านให้ดูแล และเมื่ออินเทอร์เน็ตหลุด โหมดออฟไลน์ยังเดินรอบเล่นต่อ" },
      { title: "ปุ่ม Home โกงไม่ได้", desc: "ตัวป้องกันรอบเล่นนำหน้าจอกลับไปที่ HDMI ของ PlayStation ภายในประมาณ 1 วินาทีหากกด Home ระหว่างรอบเล่น" },
      { title: "เป็นมิตรกับกระแสเงินสด", desc: "สมัครรายเดือน ยกเลิกได้ทุกเมื่อ ไม่ต้องลงทุนก้อนใหญ่ แพ็กรายปี: จ่าย 10 เดือน ใช้ได้ 12 เดือน" },
    ],
  },
  tvApp: {
    kicker: "แอป NEXBILL TV",
    title: "แอปเดียวบนทีวี สำหรับ HDMI อัตโนมัติ หน้าจอสแตนด์บาย และการป้องกันรอบเล่น",
    sub: "ติดตั้งเหมือนแอปทั่วไปบน Android TV / Google TV และจับคู่ด้วยรหัส 6 หลัก ไม่ต้องใช้ PC ไม่ใช้ ADB ไม่ต้องเปิดโหมดนักพัฒนา",
    items: [
      { title: "HDMI อัตโนมัติ", desc: "เริ่มรอบที่แคชเชียร์ → ทีวีแสดง HDMI ของ PlayStation ทันที จบรอบ → กลับสู่หน้าจอสแตนด์บาย" },
      { title: "หน้าจอสแตนด์บายของร้าน", desc: "เมื่อเครื่องว่าง ทีวีแสดงชื่อร้าน ราคา QR จอง นาฬิกา และสถานะเครื่อง พนักงานปลดล็อกด้วย PIN" },
      { title: "เตือนเวลา", desc: "แสดงเวลาที่เหลือบนจอและเตือนก่อนหมดเวลา ลูกค้าจึงเพิ่มเวลาได้ก่อนจอถูกล็อก" },
      { title: "ตัวป้องกันรอบเล่น", desc: "กด Home ระหว่างรอบเล่นจะกลับสู่เกมภายในประมาณ 1 วินาที ตัวจับเวลายังเดินและจอล็อกตรงเวลาแม้อินเทอร์เน็ตหลุด" },
    ],
    cta: "ดูวิธีควบคุมทีวีทั้งหมด",
  },
  brands: {
    kicker: "ทีวีทุกประเภท",
    title: "ทีวียี่ห้อไหนก็ได้ ระบบคิดเงินยังอัตโนมัติ",
    sub: "Android / Google TV ใช้แอป NEXBILL TV ส่วน Samsung, LG, VIDAA และ Coolita ควบคุมด้วย NexbillAgent จาก PC เครื่องเดียวในร้าน ไม่ต้องมีอุปกรณ์เสริมที่ทีวีแต่ละเครื่อง อุปกรณ์อื่นเข้าระบบผ่านปลั๊กอัจฉริยะ",
    cards: [
      { tag: "ครบที่สุด", name: "Android TV / Google TV", models: "Xiaomi, TCL, Sony, Polytron และ Android TV อื่น", via: "แอป NEXBILL TV", points: ["สลับไป HDMI ของ PlayStation อัตโนมัติ", "ป้องกันปุ่ม Home ภายในประมาณ 1 วินาที", "หน้าจอสแตนด์บาย ตัวจับเวลา และ PIN พนักงาน"] },
      { tag: "ไม่ต้องลงแอปที่ทีวี", name: "Samsung (Tizen) และ LG (webOS)", models: "สมาร์ททีวี Samsung และ LG", via: "NexbillAgent บน PC ในร้าน", points: ["สลับ HDMI เมื่อเริ่มรอบ", "เข้าสแตนด์บายเมื่อจบ — ไม่ตัดไฟ", "อนุญาตครั้งเดียวบนหน้าจอทีวี"] },
      { tag: "ใหม่", name: "VIDAA และ Coolita OS", models: "Hisense / Toshiba (VIDAA), Coocaa (Coolita OS)", via: "NexbillAgent 1.8 บน PC ในร้าน", points: ["สลับไป HDMI ของ PlayStation เมื่อเริ่มรอบ", "VIDAA จับคู่ครั้งเดียวด้วย PIN บนทีวี", "สแตนด์บายเมื่อหมดเวลา"] },
      { tag: "ไม่ต้องใช้ PC", name: "ปลั๊กอัจฉริยะ", models: "Tuya / Smart Life, Tasmota", via: "ปลั๊กอัจฉริยะ WiFi", points: ["จ่ายไฟเมื่อเริ่มรอบ ตัดไฟเมื่อจบ", "สำหรับทีวีธรรมดา ทีวีอนาล็อก หรือไฟโต๊ะ", "ใช้เป็นเส้นทางสำรองของทีวีเครื่องใดก็ได้"] },
    ],
    note: "ทุกเครื่องมีเส้นทางสำรองได้: หากวิธีหนึ่งล้มเหลว NEXBILL จะเปลี่ยนไปวิธีถัดไปอัตโนมัติ และปลั๊กอัจฉริยะจะตัดไฟก็ต่อเมื่อทุกเส้นทางของทีวีล้มเหลว",
  },
  core: {
    kicker: "ฟีเจอร์หลัก",
    title: "สิ่งที่แคชเชียร์ใช้ทุกวัน",
    sub: "พื้นฐานระบบคิดเงินร้านเช่าที่ใช้งานจริงในร้าน",
    items: [
      { title: "HDMI อัตโนมัติและตัวป้องกันรอบเล่น", desc: "เริ่มรอบแล้วไปที่ PlayStation ทันที กด Home ระหว่างรอบจะกลับไป HDMI เกม" },
      { title: "เล่นอิสระ แพ็กเกจ จ่ายก่อนหรือหลัง", desc: "เล่นอิสระหรือแพ็กชั่วโมง จ่ายล่วงหน้า (มัดจำ) หรือจ่ายตอนจบ ตามวิธีบริการของร้าน" },
      { title: "เวลาคงเหลือของสมาชิก", desc: "นาทีที่เหลือจากแพ็กเกจเก็บในบัญชีสมาชิก และใช้ได้ในครั้งถัดไป" },
      { title: "หยุดชั่วคราวและย้ายเครื่อง", desc: "หยุดรอบชั่วคราว หรือย้ายไปเครื่องอื่น เวลาและบิลย้ายตามไปด้วย" },
      { title: "อาหารและเครื่องดื่มในบิลเดียว", desc: "ขนม เครื่องดื่ม และอุปกรณ์เสริมรวมกับบิลค่าเล่น จ่ายด้วยเงินสด QR หรือแบ่งจ่าย" },
      { title: "Happy hour และเรตกลางคืน", desc: "เรตเปลี่ยนอัตโนมัติตามตารางที่ตั้งไว้: ช่วงคนน้อย กลางคืนข้ามเที่ยงคืน หรือวันหยุดสุดสัปดาห์" },
      { title: "กะ ยอดขาย และรายงานเจ้าของ", desc: "ปิดกะด้วยการนับเงินตามชนิดธนบัตร เห็นส่วนต่างแยกตามแหล่งเงิน และดูรายงานแบบเรียลไทม์บนมือถือเจ้าของ" },
      { title: "สมาชิก แต้ม และประวัติการเล่น", desc: "รู้จักลูกค้าประจำ ให้แต้มและบัตรกำนัล และดูประวัติการมาของลูกค้า" },
    ],
  },
  customer: {
    kicker: "สำหรับลูกค้า",
    title: "ลูกค้าบริการตัวเอง แคชเชียร์ไม่ต้องตอบคำถามทั้งวัน",
    sub: "หน้าลูกค้าจาก QR ในแต่ละบูธ และบอร์ดล็อบบี้ที่อัปเดตตลอด",
    items: [
      { title: "สั่งอาหารจาก QR ในบูธ", desc: "ลูกค้าสแกน QR ในบูธเพื่อสั่งอาหารหรือเพิ่มเวลา คำสั่งแสดงเป็นการแจ้งเตือนที่แคชเชียร์ แล้วเข้าสู่จอครัวและบิลของรอบเล่น" },
      { title: "เวลาคงเหลือใน ID สมาชิก", desc: "นาทีเช่าที่เหลือเก็บในบัญชีสมาชิกอัตโนมัติ ลูกค้าแค่กลับมาใช้" },
      { title: "บอร์ดล็อบบี้เรียลไทม์", desc: "เปิดลิงก์บอร์ดล็อบบี้บนทีวีหรือจอในล็อบบี้ สถานะแต่ละเครื่องเปลี่ยนเมื่อแคชเชียร์เริ่ม หยุดชั่วคราว หรือจบรอบ พร้อม QR จอง" },
    ],
  },
  compat: {
    kicker: "ตรวจความเข้ากันได้ของอุปกรณ์",
    title: "เริ่มจากทีวีที่คุณมีอยู่แล้ว",
    sub: "เลือกประเภทอุปกรณ์เพื่อดูวิธีติดตั้งที่เหมาะที่สุด เราตรวจรุ่นก่อนเปิดใช้งาน คุณจะได้ไม่ต้องซื้ออุปกรณ์ที่ไม่จำเป็น",
    bullets: [
      "Android / Google TV ติดตั้งแอป NEXBILL TV ได้โดยตรง",
      "Samsung, LG, VIDAA และ Coolita ควบคุมด้วย NexbillAgent จาก PC เครื่องเดียวในร้าน",
      "ทีวีอื่น ทีวีอนาล็อก หรือไฟโต๊ะ เข้าระบบผ่านปลั๊กอัจฉริยะ",
      "ตัวจับเวลารอบที่กำลังเล่นยังเดินเมื่ออินเทอร์เน็ตหลุด ข้อมูลซิงก์เมื่อกลับมาออนไลน์",
    ],
    question: "คุณใช้ทีวีแบบไหน?",
    options: {
      android: { label: "Android / Google TV", hint: "ทีวีมี Play Store" },
      lan: { label: "Samsung, LG, VIDAA, Coolita", hint: "สมาร์ททีวีที่ไม่ใช่ Android" },
      other: { label: "ทีวีอื่น / อนาล็อก", hint: "หรือจอและไฟโต๊ะ" },
      unknown: { label: "ยังไม่แน่ใจ", hint: "ให้ช่วยตรวจ" },
    },
    results: {
      android: { badge: "ติดตั้งได้ทันที", title: "แอป NEXBILL TV", desc: "ดาวน์โหลด NEXBILL TV บนทีวี ใส่รหัส 6 หลักจากแดชบอร์ด แล้วเลือกอินพุต HDMI ที่เสียบ PlayStation ไม่ต้องใช้ PC ไม่ใช้ ADB ทีม NEXBILL ช่วยตรวจรุ่นและการเข้าถึง HDMI ก่อนเปิดใช้งาน" },
      lan: { badge: "ไม่ต้องลงแอปที่ทีวี", title: "NexbillAgent บน PC เครื่องเดียวในร้าน", desc: "ติดตั้ง NexbillAgent บน PC Windows ของแคชเชียร์ที่เปิดตลอดและอยู่ WiFi เดียวกับทีวี แล้วจับคู่ทีวีแต่ละเครื่องครั้งเดียว (อนุญาตบนทีวี หรือ PIN สำหรับ VIDAA) ทีวีสลับ HDMI เมื่อเริ่มรอบและสแตนด์บายเมื่อจบ โดยไม่ตัดไฟ" },
      other: { badge: "ผ่านปลั๊กอัจฉริยะ", title: "ปลั๊กอัจฉริยะ WiFi", desc: "ทีวีธรรมดา ทีวีอนาล็อก หรือไฟโต๊ะ เปิดเมื่อเริ่มรอบและปิดเมื่อจบผ่านปลั๊ก Tuya / Smart Life ระบบแคชเชียร์ การจอง และรายงานยังทำงานเต็มรูปแบบแม้ไม่มีอุปกรณ์ใดเลย" },
      unknown: { badge: "ให้เราช่วยตรวจ", title: "ส่งยี่ห้อและรุ่นทีวีของคุณ", desc: "ส่งรูปฉลากด้านหลังทีวี หรือยี่ห้อและรุ่น ทาง WhatsApp ทีม NEXBILL จะบอกวิธีที่เหมาะก่อนคุณซื้ออะไร" },
    },
    cta: "ส่งรุ่นทีวีให้ตรวจ",
    waMessage: "สวัสดีแอดมิน NEXBILL ต้องการตรวจความเข้ากันได้ของทีวีสำหรับร้านเช่า PS ยี่ห้อ/รุ่นทีวี: ",
  },
};

const VI: Copy = {
  why: {
    kicker: "Vì sao chọn NEXBILL",
    title: "Không ADB. Không ngắt điện. Không rắc rối.",
    sub: "Cài NEXBILL TV như một ứng dụng bình thường, rồi bắt đầu phiên từ quầy thu ngân. TV chuyển sang PlayStation ngay.",
    items: [
      { title: "Không ADB, không chế độ nhà phát triển", desc: "NEXBILL TV cài như ứng dụng thường. Chuyển HDMI dùng đầu vào có sẵn của TV, không phải cổng gỡ lỗi phải ghép nối lại." },
      { title: "Quản lý từ bất cứ đâu", desc: "Điện thoại, máy tính bảng hay laptop nào cũng được. Không cần chung WiFi với TV, và khởi động lại router không làm mất ghép nối. Chủ quán theo dõi phiên, doanh thu quầy và TV từ nhà hoặc khi đi xa." },
      { title: "Không ngắt điện TV", desc: "TV và PlayStation vẫn bật. Màn hình chỉ chuyển giữa HDMI game và màn hình chờ NEXBILL." },
      { title: "Không cần máy chủ tại quán", desc: "Tính tiền chạy trên trình duyệt của điện thoại, máy tính bảng hoặc laptop thu ngân. Không có máy chủ cục bộ phải bảo trì — và khi mất mạng, Chế độ ngoại tuyến vẫn duy trì phiên." },
      { title: "Nút Home không gian lận được", desc: "Bộ bảo vệ phiên đưa màn hình về HDMI PlayStation trong khoảng 1 giây nếu bấm Home khi đang chơi." },
      { title: "Thân thiện dòng tiền", desc: "Gói tháng, dừng bất cứ lúc nào, không cần bỏ vốn lớn trước. Gói năm: trả 10 tháng, dùng 12 tháng." },
    ],
  },
  tvApp: {
    kicker: "Ứng dụng NEXBILL TV",
    title: "Một ứng dụng trên TV cho HDMI tự động, màn hình chờ và bảo vệ phiên",
    sub: "Cài như ứng dụng thường trên Android TV / Google TV và ghép nối bằng mã 6 số — không PC, không ADB, không chế độ nhà phát triển.",
    items: [
      { title: "HDMI tự động", desc: "Bắt đầu phiên ở quầy → TV hiện HDMI PlayStation ngay. Kết thúc phiên → về màn hình chờ." },
      { title: "Màn hình chờ của quán", desc: "Khi máy trống, TV hiện tên quán, giá, QR đặt chỗ, đồng hồ và trạng thái máy. Nhân viên mở khóa bằng PIN." },
      { title: "Cảnh báo thời gian", desc: "Thời gian còn lại hiện trên màn hình và có cảnh báo gần hết giờ, để khách gia hạn trước khi màn hình khóa." },
      { title: "Bảo vệ phiên đang chạy", desc: "Bấm Home khi đang chơi sẽ quay lại game trong khoảng 1 giây. Đồng hồ vẫn chạy và màn hình khóa đúng giờ cả khi mất mạng." },
    ],
    cta: "Xem mọi cách điều khiển TV",
  },
  brands: {
    kicker: "Mọi loại TV",
    title: "TV hãng nào cũng được, tính tiền vẫn tự động",
    sub: "Android / Google TV dùng ứng dụng NEXBILL TV. Samsung, LG, VIDAA và Coolita được NexbillAgent điều khiển từ một PC tại quán, không cần thiết bị thêm cho từng TV. Thiết bị khác tham gia tính tiền qua ổ cắm thông minh.",
    cards: [
      { tag: "Đầy đủ nhất", name: "Android TV / Google TV", models: "Xiaomi, TCL, Sony, Polytron & TV Android khác", via: "Ứng dụng NEXBILL TV", points: ["Tự chuyển sang HDMI PlayStation", "Chặn nút Home trong khoảng 1 giây", "Màn hình chờ, đồng hồ và PIN nhân viên"] },
      { tag: "Không cài app trên TV", name: "Samsung (Tizen) & LG (webOS)", models: "Smart TV Samsung & LG", via: "NexbillAgent trên PC tại quán", points: ["Chuyển HDMI khi bắt đầu phiên", "Về chế độ chờ khi kết thúc — không ngắt điện", "Cho phép một lần trên màn hình TV"] },
      { tag: "Mới", name: "VIDAA & Coolita OS", models: "Hisense / Toshiba (VIDAA), Coocaa (Coolita OS)", via: "NexbillAgent 1.8 trên PC tại quán", points: ["Chuyển sang HDMI PlayStation khi bắt đầu phiên", "VIDAA ghép nối một lần bằng PIN trên TV", "Về chế độ chờ khi hết giờ"] },
      { tag: "Không cần PC", name: "Ổ cắm thông minh", models: "Tuya / Smart Life, Tasmota", via: "Ổ cắm thông minh WiFi", points: ["Cấp điện khi bắt đầu phiên, ngắt khi kết thúc", "Cho TV thường, TV analog hoặc đèn bàn", "Cũng là đường dự phòng cho mọi TV"] },
    ],
    note: "Mỗi máy có thể có đường dự phòng: nếu một cách lỗi, NEXBILL tự chuyển sang cách tiếp theo, và ổ cắm chỉ ngắt điện khi mọi đường điều khiển TV đều lỗi.",
  },
  core: {
    kicker: "Tính năng cốt lõi",
    title: "Những gì thu ngân dùng mỗi ngày",
    sub: "Nền tảng tính tiền cho thuê đã chạy tại quán thật.",
    items: [
      { title: "HDMI tự động & bảo vệ phiên", desc: "Bắt đầu phiên là vào thẳng PlayStation; bấm Home khi đang chơi sẽ quay lại HDMI game." },
      { title: "Chơi tự do, gói, trả trước hoặc sau", desc: "Chơi tự do hoặc gói giờ, trả trước (đặt cọc) hoặc trả khi kết thúc — theo cách quán phục vụ khách." },
      { title: "Số dư thời gian hội viên", desc: "Phút còn lại của gói được lưu vào tài khoản hội viên và dùng lại ở lần sau." },
      { title: "Tạm dừng & chuyển máy", desc: "Tạm dừng phiên, hoặc chuyển sang máy khác — thời gian và hóa đơn chuyển theo." },
      { title: "Đồ ăn uống chung một hóa đơn", desc: "Snack, đồ uống và phụ kiện gộp vào hóa đơn chơi, trả bằng tiền mặt, QR hoặc chia nhỏ." },
      { title: "Happy hour & giá đêm", desc: "Giá tự động theo lịch bạn đặt: giờ vắng, đêm qua nửa đêm hoặc cuối tuần." },
      { title: "Ca, doanh thu & báo cáo chủ quán", desc: "Chốt ca bằng đếm tiền theo mệnh giá, xem chênh lệch theo nguồn tiền và báo cáo thời gian thực trên điện thoại chủ quán." },
      { title: "Hội viên, điểm & lịch sử chơi", desc: "Nhận ra khách quen, tặng điểm và voucher, xem lịch sử ghé quán của họ." },
    ],
  },
  customer: {
    kicker: "Cho khách hàng",
    title: "Khách tự phục vụ, thu ngân không bị hỏi suốt ngày",
    sub: "Trang khách hàng từ QR tại mỗi phòng và bảng sảnh luôn cập nhật.",
    items: [
      { title: "Gọi món từ QR tại phòng", desc: "Khách quét QR trong phòng để gọi món hoặc thêm giờ. Đơn hiện thành thông báo ở quầy thu ngân, rồi vào màn hình bếp và hóa đơn của phiên." },
      { title: "Số dư thời gian trên ID hội viên", desc: "Phút thuê còn lại được lưu vào tài khoản hội viên tự động — khách chỉ cần quay lại và dùng tiếp." },
      { title: "Bảng sảnh thời gian thực", desc: "Mở link bảng sảnh trên TV hoặc màn hình ở sảnh. Trạng thái từng máy thay đổi khi thu ngân bắt đầu, tạm dừng hoặc kết thúc phiên, kèm QR đặt chỗ." },
    ],
  },
  compat: {
    kicker: "Kiểm tra tương thích thiết bị",
    title: "Bắt đầu với chiếc TV bạn đang có",
    sub: "Chọn loại thiết bị để xem cách lắp đặt phù hợp nhất. Chúng tôi kiểm tra mẫu TV trước khi kích hoạt để bạn không phải mua thiết bị không cần thiết.",
    bullets: [
      "Android / Google TV cài trực tiếp ứng dụng NEXBILL TV",
      "Samsung, LG, VIDAA và Coolita được NexbillAgent điều khiển từ một PC tại quán",
      "TV khác, TV analog hoặc đèn bàn tham gia tính tiền qua ổ cắm thông minh",
      "Đồng hồ phiên đang chạy vẫn hoạt động khi mất mạng; dữ liệu đồng bộ khi có mạng lại",
    ],
    question: "Bạn đang dùng TV nào?",
    options: {
      android: { label: "Android / Google TV", hint: "TV có Play Store" },
      lan: { label: "Samsung, LG, VIDAA, Coolita", hint: "Smart TV không phải Android" },
      other: { label: "TV khác / analog", hint: "Hoặc màn hình & đèn bàn" },
      unknown: { label: "Chưa rõ", hint: "Cần hỗ trợ kiểm tra" },
    },
    results: {
      android: { badge: "Cài trực tiếp", title: "Ứng dụng NEXBILL TV", desc: "Tải NEXBILL TV trên TV, nhập mã 6 số từ bảng điều khiển rồi chọn đầu vào HDMI đang cắm PlayStation. Không PC, không ADB. Đội NEXBILL giúp kiểm tra mẫu TV và quyền truy cập HDMI trước khi kích hoạt." },
      lan: { badge: "Không cài app trên TV", title: "NexbillAgent trên một PC tại quán", desc: "Cài NexbillAgent trên PC Windows thu ngân luôn bật và chung WiFi với TV, rồi ghép nối từng TV một lần (Cho phép trên TV, hoặc PIN với VIDAA). TV chuyển HDMI khi bắt đầu phiên và về chế độ chờ khi kết thúc, không ngắt điện." },
      other: { badge: "Qua ổ cắm thông minh", title: "Ổ cắm thông minh WiFi", desc: "TV thường, TV analog hoặc đèn bàn được bật khi bắt đầu phiên và tắt khi kết thúc qua ổ cắm Tuya / Smart Life. Thu ngân, đặt chỗ và báo cáo vẫn chạy đầy đủ mà không cần thiết bị nào." },
      unknown: { badge: "Hỗ trợ kiểm tra", title: "Gửi hãng & mẫu TV của bạn", desc: "Gửi ảnh nhãn phía sau TV, hoặc hãng và mẫu, qua WhatsApp. Đội NEXBILL cho bạn biết cách phù hợp trước khi bạn mua gì." },
    },
    cta: "Gửi mẫu TV để kiểm tra",
    waMessage: "Chào Admin NEXBILL, tôi muốn kiểm tra tương thích TV cho quán cho thuê PS. Hãng/mẫu TV: ",
  },
};

const FIL: Copy = {
  why: {
    kicker: "Bakit NEXBILL",
    title: "Walang ADB. Walang putol-kuryente. Walang abala.",
    sub: "I-install ang NEXBILL TV gaya ng karaniwang app, tapos simulan ang session mula sa cashier. Lilipat agad ang TV sa PlayStation.",
    items: [
      { title: "Walang ADB o developer mode", desc: "Ini-install ang NEXBILL TV gaya ng karaniwang app. Ginagamit sa paglipat ng HDMI ang built-in na input ng TV, hindi debug port na kailangang i-pair ulit." },
      { title: "Pamahalaan kahit saan", desc: "Kahit anong phone, tablet, o laptop. Hindi kailangang nasa iisang WiFi kasama ang TV, at hindi napuputol ang pairing kapag nag-restart ang router. Nakikita ng owner ang mga session, kita ng cashier, at TV mula sa bahay o malayo." },
      { title: "Walang putol sa kuryente ng TV", desc: "Nakabukas lang ang TV at PlayStation. Lumilipat lang ang screen sa pagitan ng HDMI ng laro at standby screen ng NEXBILL." },
      { title: "Walang server sa tindahan", desc: "Tumatakbo ang billing sa browser ng phone, tablet, o laptop ng cashier. Walang lokal na server na aalagaan — at kapag nawala ang internet, tuloy ang session sa Offline Mode." },
      { title: "Hindi makakadaya ang Home button", desc: "Ibinabalik ng active-session guard ang screen sa HDMI ng PlayStation sa loob ng mga 1 segundo kapag pinindot ang Home habang may session." },
      { title: "Magaan sa cashflow", desc: "Buwanang subscription, puwedeng ihinto anumang oras, walang malaking puhunan. Taunang plan: magbayad ng 10 buwan, aktibo nang 12 buwan." },
    ],
  },
  tvApp: {
    kicker: "NEXBILL TV app",
    title: "Isang TV app para sa auto HDMI, standby screen, at proteksyon ng session",
    sub: "Ini-install gaya ng karaniwang app sa Android TV / Google TV at kinokonekta gamit ang 6-digit na code — walang PC, walang ADB, walang developer mode.",
    items: [
      { title: "Auto HDMI", desc: "Nagsimula ang session sa cashier → ipapakita agad ng TV ang HDMI ng PlayStation. Natapos ang session → balik sa standby screen." },
      { title: "Standby screen ng outlet", desc: "Kapag bakante ang unit, ipinapakita ng TV ang pangalan ng outlet, presyo, booking QR, orasan, at status ng unit. Binubuksan ito ng staff gamit ang PIN." },
      { title: "Babala sa oras", desc: "Nakikita sa screen ang natitirang oras at may babala bago matapos, kaya makakapagdagdag ng oras ang customer bago ma-lock ang screen." },
      { title: "Active-session guard", desc: "Ang pagpindot ng Home habang may session ay babalik sa laro sa loob ng mga 1 segundo. Tuloy ang timer at nala-lock ang screen sa tamang oras kahit mawala ang internet." },
    ],
    cta: "Tingnan ang lahat ng paraan ng kontrol ng TV",
  },
  brands: {
    kicker: "Lahat ng TV",
    title: "Kahit anong brand ng TV, awtomatiko pa rin ang billing",
    sub: "Ang Android / Google TV ay gumagamit ng NEXBILL TV app. Ang Samsung, LG, VIDAA, at Coolita ay kinokontrol ng NexbillAgent mula sa isang PC sa tindahan, walang dagdag na device sa bawat TV. Ang ibang device ay kasali sa billing sa pamamagitan ng smart plug.",
    cards: [
      { tag: "Pinakakumpleto", name: "Android TV / Google TV", models: "Xiaomi, TCL, Sony, Polytron at iba pang Android TV", via: "NEXBILL TV app", points: ["Awtomatikong lilipat sa HDMI ng PlayStation", "Home-button guard sa loob ng mga 1 segundo", "Standby screen, timer, at PIN ng staff"] },
      { tag: "Walang app sa TV", name: "Samsung (Tizen) at LG (webOS)", models: "Samsung at LG smart TV", via: "NexbillAgent sa PC ng tindahan", points: ["Lilipat ng HDMI pagsimula ng session", "Mag-i-standby pagkatapos — hindi pinuputol ang kuryente", "I-allow minsan sa screen ng TV"] },
      { tag: "Bago", name: "VIDAA at Coolita OS", models: "Hisense / Toshiba (VIDAA), Coocaa (Coolita OS)", via: "NexbillAgent 1.8 sa PC ng tindahan", points: ["Lilipat sa HDMI ng PlayStation pagsimula ng session", "Minsan lang i-pair ang VIDAA gamit ang PIN sa TV", "Standby kapag ubos na ang oras"] },
      { tag: "Walang PC", name: "Smart plug", models: "Tuya / Smart Life, Tasmota", via: "WiFi smart plug", points: ["Bukas ang kuryente pagsimula ng session, patay pagkatapos", "Para sa karaniwang TV, analog TV, o ilaw ng mesa", "Puwede ring backup na daan para sa kahit anong TV"] },
    ],
    note: "Puwedeng may backup na daan ang bawat unit: kapag pumalya ang isang paraan, awtomatikong lilipat ang NEXBILL sa susunod, at puputulin lang ng smart plug ang kuryente kapag pumalya lahat ng daan ng TV.",
  },
  core: {
    kicker: "Pangunahing feature",
    title: "Ginagamit ng cashier araw-araw",
    sub: "Pundasyon ng rental billing na tumatakbo na sa totoong outlet.",
    items: [
      { title: "Auto HDMI at session guard", desc: "Ang pagsimula ng session ay diretso sa PlayStation; ang Home habang may session ay babalik sa HDMI ng laro." },
      { title: "Open, package, bayad sa simula o dulo", desc: "Open play o package na oras, bayad nang maaga (deposit) o sa dulo — ayon sa paraan ng outlet." },
      { title: "Natitirang oras ng member", desc: "Ang natitirang minuto ng package ay naiipon sa account ng member at nagagamit sa susunod na pagbisita." },
      { title: "I-pause at ilipat ng unit", desc: "I-pause ang session, o ilipat sa ibang unit — sumasama ang oras at bill." },
      { title: "F&B sa iisang bill", desc: "Pinagsasama ang snack, inumin, at accessories sa bill ng laro, bayad sa cash, QR, o hati." },
      { title: "Happy hour at night rate", desc: "Awtomatikong sumusunod ang rate sa iskedyul na itinakda mo: tahimik na oras, gabi lampas hatinggabi, o weekend." },
      { title: "Shift, kita at ulat ng owner", desc: "Isara ang shift sa pagbilang ng pera ayon sa denomination, makita ang diperensya ayon sa pinagmulan ng cash, at real-time na ulat sa phone ng owner." },
      { title: "Member, puntos at kasaysayan ng laro", desc: "Kilalanin ang suki, magbigay ng puntos at voucher, at tingnan ang kasaysayan ng pagbisita nila." },
    ],
  },
  customer: {
    kicker: "Para sa customer",
    title: "Self-service ang customer, hindi tinatanong nang tinatanong ang cashier",
    sub: "Customer page mula sa QR sa bawat booth at lobby board na laging updated.",
    items: [
      { title: "Mag-order ng pagkain mula sa QR ng booth", desc: "Ini-scan ng customer ang QR sa booth para mag-order ng pagkain o magdagdag ng oras. Lalabas ang order bilang notification sa cashier, tapos papasok sa kitchen screen at bill ng session." },
      { title: "Natitirang oras sa member ID", desc: "Awtomatikong naiipon sa member account ang natitirang minuto — babalik lang ang customer at gagamitin ito." },
      { title: "Real-time na lobby board", desc: "Buksan ang link ng lobby board sa TV o monitor sa lobby. Nagbabago ang status ng bawat unit kapag nagsimula, nag-pause, o nagtapos ng session ang cashier, kasama ang booking QR." },
    ],
  },
  compat: {
    kicker: "Suriin ang compatibility ng device",
    title: "Magsimula sa TV na mayroon ka na",
    sub: "Piliin ang uri ng device para makita ang pinakaangkop na paraan ng pag-install. Sinusuri ang modelo bago ang activation para hindi ka bumili ng device na hindi kailangan.",
    bullets: [
      "Ang Android / Google TV ay direktang nag-i-install ng NEXBILL TV app",
      "Ang Samsung, LG, VIDAA, at Coolita ay kinokontrol ng NexbillAgent mula sa isang PC sa tindahan",
      "Ang ibang TV, analog TV, o ilaw ng mesa ay kasali sa billing sa smart plug",
      "Tuloy ang timer ng aktibong session kapag nawala ang internet; nagsi-sync ang data pagbalik online",
    ],
    question: "Anong TV ang gamit mo?",
    options: {
      android: { label: "Android / Google TV", hint: "May Play Store ang TV" },
      lan: { label: "Samsung, LG, VIDAA, Coolita", hint: "Non-Android na smart TV" },
      other: { label: "Ibang TV / analog", hint: "O monitor at ilaw ng mesa" },
      unknown: { label: "Hindi sigurado", hint: "Patulong sa pagsuri" },
    },
    results: {
      android: { badge: "Direktang ma-install", title: "NEXBILL TV app", desc: "I-download ang NEXBILL TV sa TV, ilagay ang 6-digit na code mula sa dashboard, tapos piliin ang HDMI input kung saan nakasaksak ang PlayStation. Walang PC, walang ADB. Tutulong ang NEXBILL team na suriin ang modelo at HDMI access bago ang activation." },
      lan: { badge: "Walang app sa TV", title: "NexbillAgent sa isang PC ng tindahan", desc: "I-install ang NexbillAgent sa laging nakabukas na Windows PC ng cashier na nasa parehong WiFi ng mga TV, tapos i-pair ang bawat TV nang minsan (Allow sa TV, o PIN para sa VIDAA). Lilipat ng HDMI ang TV pagsimula ng session at mag-i-standby pagkatapos, nang hindi pinuputol ang kuryente." },
      other: { badge: "Sa smart plug", title: "WiFi smart plug", desc: "Ang karaniwang TV, analog TV, o ilaw ng mesa ay bubuksan pagsimula ng session at papatayin pagkatapos sa Tuya / Smart Life na smart plug. Buong gumagana pa rin ang cashier, booking, at ulat kahit walang anumang device." },
      unknown: { badge: "Tutulungan ka", title: "Ipadala ang brand at modelo ng TV", desc: "Magpadala ng litrato ng label sa likod ng TV, o ng brand at modelo, sa WhatsApp. Sasabihin ng NEXBILL team ang angkop na paraan bago ka bumili ng kahit ano." },
    },
    cta: "Ipadala ang modelo ng TV para masuri",
    waMessage: "Hi Admin NEXBILL, gusto kong suriin ang compatibility ng TV para sa PS rental ko. Brand/modelo ng TV: ",
  },
};

export const TV_CONTROL_COPY: Record<Lang, Copy> = { id: ID, en: EN, ms: MS, th: TH, vi: VI, fil: FIL };

const CARD_STYLE = { backdropFilter: "blur(10px)", backgroundColor: "rgba(13, 21, 38, 0.5)" } as const;
const ICON_STYLE = { boxShadow: "inset 0 4px 6px rgba(255,255,255,0.1), 0 10px 15px -3px rgba(34, 211, 238, 0.3)" } as const;

function Head({ kicker, title, sub }: { kicker: string; title: string; sub: string }) {
  return (
    <div className="section-head">
      <div className="kicker">{kicker}</div>
      <h2>{title}</h2>
      <p>{sub}</p>
    </div>
  );
}

function Grid({ items, start = 1 }: { items: Item[]; start?: number }) {
  return (
    <div className="feat-grid">
      {items.map((f, i) => (
        <div className="feat-card" key={f.title} style={CARD_STYLE}>
          <div className="feat-icon floating-3d-asset" style={ICON_STYLE}>
            {String(i + start).padStart(2, "0")}
          </div>
          <h3>{f.title}</h3>
          <p>{f.desc}</p>
        </div>
      ))}
    </div>
  );
}

/** Bagian-bagian kontrol TV & fitur operasional di landing (setelah #fitur). */
export function TvControlSections() {
  const { lang } = useLanguage();
  const c = TV_CONTROL_COPY[lang] ?? ID;
  const [pick, setPick] = useState<CompatKey>("android");
  const result = c.compat.results[pick];

  return (
    <>
      {/* Tanpa ADB · tanpa potong listrik · tanpa ribet */}
      <section id="tanpa-adb" style={{ backgroundColor: "transparent" }}>
        <div className="wrap">
          <Head kicker={c.why.kicker} title={c.why.title} sub={c.why.sub} />
          <Grid items={c.why.items} />
        </div>
      </section>

      {/* Aplikasi NEXBILL TV */}
      <section id="nexbill-tv" style={{ backgroundColor: "transparent" }}>
        <div className="wrap">
          <Head kicker={c.tvApp.kicker} title={c.tvApp.title} sub={c.tvApp.sub} />
          <div className="feat-grid nbtv-grid-4">
            {c.tvApp.items.map((f, i) => (
              <div className="feat-card" key={f.title} style={{ ...CARD_STYLE, boxShadow: "inset 0 0 0 1px rgba(34, 211, 238, 0.3)" }}>
                <div className="feat-icon floating-3d-asset" style={ICON_STYLE}>
                  {["▶", "▣", "⏱", "⛨"][i] ?? "✓"}
                </div>
                <h3>{f.title}</h3>
                <p>{f.desc}</p>
              </div>
            ))}
          </div>
          <div style={{ textAlign: "center", marginTop: 26 }}>
            <Link href="/kontrol-tv-otomatis" className="btn btn-primary">
              {c.tvApp.cta} →
            </Link>
          </div>
        </div>
      </section>

      {/* TV merek apa pun */}
      <section id="semua-tv" style={{ backgroundColor: "transparent" }}>
        <div className="wrap">
          <Head kicker={c.brands.kicker} title={c.brands.title} sub={c.brands.sub} />
          <div className="nbtv-brands">
            {c.brands.cards.map((b) => (
              <div className="feat-card" key={b.name} style={{ ...CARD_STYLE, display: "flex", flexDirection: "column", gap: 8 }}>
                <span className="nbtv-tag">{b.tag}</span>
                <h3 style={{ margin: 0 }}>{b.name}</h3>
                <p style={{ margin: 0, fontSize: 13 }}>{b.models}</p>
                <div className="nbtv-via">{b.via}</div>
                <ul className="nbtv-points">
                  {b.points.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p style={{ textAlign: "center", color: "var(--text-dim)", fontSize: 13.5, marginTop: 20, maxWidth: 760, marginLeft: "auto", marginRight: "auto" }}>{c.brands.note}</p>
        </div>
      </section>

      {/* Fitur inti */}
      <section id="fitur-inti" style={{ backgroundColor: "transparent" }}>
        <div className="wrap">
          <Head kicker={c.core.kicker} title={c.core.title} sub={c.core.sub} />
          <div className="feat-grid nbtv-grid-4">
            {c.core.items.map((f, i) => (
              <div className="feat-card" key={f.title} style={CARD_STYLE}>
                <div className="feat-icon floating-3d-asset" style={ICON_STYLE}>
                  {String(i + 1).padStart(2, "0")}
                </div>
                <h3>{f.title}</h3>
                <p>{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Untuk pelanggan: QR bilik, saldo waktu, papan lobi */}
      <section id="untuk-pelanggan" style={{ backgroundColor: "transparent" }}>
        <div className="wrap">
          <Head kicker={c.customer.kicker} title={c.customer.title} sub={c.customer.sub} />
          <Grid items={c.customer.items} />
        </div>
      </section>

      {/* Cek kompatibilitas perangkat */}
      <section id="cek-kompatibilitas" style={{ backgroundColor: "transparent" }}>
        <div className="wrap">
          <Head kicker={c.compat.kicker} title={c.compat.title} sub={c.compat.sub} />
          <div className="nbtv-compat">
            <ul className="nbtv-points nbtv-compat-list">
              {c.compat.bullets.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
            <div className="feat-card" style={{ ...CARD_STYLE, display: "grid", gap: 14 }}>
              <h3 style={{ margin: 0 }}>{c.compat.question}</h3>
              <div className="nbtv-options" role="radiogroup" aria-label={c.compat.question}>
                {(Object.keys(c.compat.options) as CompatKey[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={pick === k}
                    className={`nbtv-option${pick === k ? " is-on" : ""}`}
                    onClick={() => setPick(k)}
                  >
                    <strong>{c.compat.options[k].label}</strong>
                    <small>{c.compat.options[k].hint}</small>
                  </button>
                ))}
              </div>
              <div className="nbtv-result" aria-live="polite">
                <span className="nbtv-tag">{result.badge}</span>
                <h4>{result.title}</h4>
                <p>{result.desc}</p>
                <a className="btn btn-primary" href={salesWhatsappLink(c.compat.waMessage)} target="_blank" rel="noopener noreferrer">
                  {c.compat.cta}
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>
      <style>{NBTV_CSS}</style>
    </>
  );
}

const NBTV_CSS = `
.nb-landing .nbtv-grid-4 { grid-template-columns: repeat(4, 1fr); }
.nb-landing .nbtv-brands { display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; }
.nb-landing .nbtv-tag { align-self: flex-start; font-size: 11px; font-weight: 800; letter-spacing: .03em; border-radius: 999px; padding: 3px 10px; background: rgba(34,211,238,.15); color: #67e8f9; border: 1px solid rgba(34,211,238,.4); }
.nb-landing .nbtv-via { font-size: 12.5px; font-weight: 700; color: #a5b4fc; }
.nb-landing .nbtv-points { list-style: none; padding: 0; margin: 4px 0 0; display: grid; gap: 7px; }
.nb-landing .nbtv-points li { position: relative; padding-left: 22px; font-size: 13.5px; line-height: 1.45; color: var(--text); }
.nb-landing .nbtv-points li::before { content: "\\2713"; position: absolute; left: 0; top: 0; color: #34d399; font-weight: 800; }
.nb-landing .nbtv-compat { display: grid; grid-template-columns: 1fr 1.3fr; gap: 28px; align-items: start; max-width: 1040px; margin: 0 auto; }
.nb-landing .nbtv-compat-list li { font-size: 15px; }
.nb-landing .nbtv-options { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
.nb-landing .nbtv-option { text-align: left; border-radius: 12px; border: 1px solid rgba(148,163,184,.25); background: rgba(15,23,42,.6); color: var(--text); padding: 12px 14px; cursor: pointer; display: grid; gap: 3px; transition: border-color .2s, background .2s; }
.nb-landing .nbtv-option small { color: var(--text-dim); font-size: 12px; }
.nb-landing .nbtv-option.is-on { border-color: #22d3ee; background: rgba(34,211,238,.12); }
.nb-landing .nbtv-result { display: grid; gap: 8px; justify-items: start; border-top: 1px solid rgba(255,255,255,.08); padding-top: 14px; }
.nb-landing .nbtv-result h4 { margin: 0; font-size: 18px; }
.nb-landing .nbtv-result p { margin: 0; color: var(--text-dim); font-size: 14px; line-height: 1.6; }
@media (max-width: 1100px) {
  .nb-landing .nbtv-grid-4, .nb-landing .nbtv-brands { grid-template-columns: repeat(2, 1fr); }
  .nb-landing .nbtv-compat { grid-template-columns: 1fr; }
}
@media (max-width: 640px) {
  .nb-landing .nbtv-grid-4, .nb-landing .nbtv-brands, .nb-landing .nbtv-options { grid-template-columns: 1fr; }
}
`;
