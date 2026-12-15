/**
 * Panduan instalasi bertahap untuk calon pelanggan di chatbot WhatsApp marketing (2026-12-15) — MURNI,
 * diuji di wa-install-rules.test.ts. Dipakai wa-marketing.ts.
 *
 * Untuk pemilik rental yang awam teknologi:
 *  1. Bot menanyakan JENIS TV (Android TV / Samsung / LG / smart TV lain / TV biasa) — ada cara mengeceknya.
 *  2. Bot menanyakan PERANGKAT KASIR (PC/laptop Windows, HP/tablet Android, iPhone/iPad) — ada sarannya.
 *  3. Dari dua jawaban itu disusun rencana langkah. Bot mengirim SATU langkah per pesan, lalu MENUNGGU
 *     konfirmasi: 1 = sudah, 2 = ada kendala (tips perbaikan langkah itu), 3 = minta dibantu admin
 *     (admin diberi tahu, panduan tetap tersimpan), 0 = lanjut nanti. Langkah berikutnya baru dikirim
 *     setelah pelanggan menyatakan sudah.
 *  4. Progres disimpan sebagai catatan lead "#install{…}" (tanpa migrasi), sehingga tahan restart bot dan
 *     terlihat oleh admin di /platform-admin/leads.
 *
 * Fakta produk mengikuti support-bot/device-setup-answers.ts (menu dashboard, NEXBILL TV, NexbillAgent,
 * Samsung/LG lewat agent, smart plug aktif setelah berlangganan). Bahasa: Indonesia (id/ms) dan
 * Inggris (bahasa lain).
 */

export type InstallTv = "android" | "samsung" | "lg" | "smart_other" | "regular";
export type InstallKasir = "pc" | "android" | "ios";
export type InstallStage = "tv" | "kasir" | "step" | "paused" | "done";
export type InstallLang = "id" | "en";

export interface InstallState {
  v: 1;
  stage: InstallStage;
  tv?: InstallTv;
  kasir?: InstallKasir;
  /** Indeks langkah yang sedang dikerjakan (0-based) dalam installPlan(tv, kasir). */
  step: number;
  /** Tahap sebelum dijeda (untuk "lanjut"). */
  resume?: "tv" | "kasir" | "step";
  at: string;
}

export const INSTALL_MARKER = "#install";
/** Panduan yang tidak disentuh lebih dari ini dianggap selesai/basi (tidak lagi menangkap jawaban angka). */
export const INSTALL_ACTIVE_MS = 7 * 24 * 3600_000;

export function installLangOf(lang: string): InstallLang {
  return lang === "id" || lang === "ms" ? "id" : "en";
}

/* ------------------------------------------------------------------ deteksi ------------------------------------------------------------------ */

/** Prospek bertanya cara pasang / instalasi / setup. */
export function isInstallRequest(text: string): boolean {
  const s = text.toLowerCase();
  return /\b(cara\s+(pasang|masang|instal+|setting|setup|set up|pakai|pake|memasang|menghubungkan|konek)|instal+asi(nya)?|pemasangan(nya)?|panduan\s+(pasang|instal+|setup)|install(ation)?|instal+(nya)?|setup(nya)?|set\s?up|pasang(nya)?|how\s+to\s+(install|set\s?up|connect))\b/.test(s);
}

export type StepAnswer = "done" | "problem" | "admin" | "pause" | "repeat" | "restart";

/** Jawaban pelanggan atas satu langkah. Angka tunggal atau kata-kata umum. */
export function parseStepAnswer(text: string): StepAnswer | null {
  const s = text.trim().toLowerCase().replace(/[.!]+$/g, "");
  if (/^1$/.test(s) || /^(sudah|sdh|udah|udh|dah|done|beres|berhasil|bisa|sukses|selesai|lanjut|lanjutkan|next|ok sudah|oke sudah|ok udah|oke udah|sudah kak|udah kak|sudah min|yes done|finished|it works|works)\b/.test(s)) return "done";
  if (/^2$/.test(s) || /^(belum|blm|blom|kendala|gagal|error|eror|tidak bisa|gak bisa|ga bisa|nggak bisa|ngga bisa|gk bisa|susah|bingung|stuck|problem|masalah|not yet|failed|doesn'?t work|can'?t)\b/.test(s)) return "problem";
  if (/^3$/.test(s) || /^(bantu|bantuin|tolong|minta dibantu|dibantu|remote|help me)\b/.test(s)) return "admin";
  if (/^0$/.test(s) || /^(nanti|nanti dulu|nanti aja|jeda|pause|besok|later|tunda)\b/.test(s)) return "pause";
  if (/^(ulang|ulangi|kirim ulang|repeat|again)$/.test(s)) return "repeat";
  if (/^(mulai ulang|ulang dari awal|ganti tv|ganti kasir|restart|start over)$/.test(s)) return "restart";
  return null;
}

/** Jawaban jenis TV: angka 1–6 atau kata kunci. "unknown" = belum tahu (kirim cara mengecek). */
export function parseTvAnswer(text: string): InstallTv | "unknown" | null {
  const s = text.trim().toLowerCase();
  const n = s.match(/^([1-6])[.)]?$/);
  if (n) return (["android", "samsung", "lg", "smart_other", "regular", "unknown"] as const)[Number(n[1]) - 1];
  if (/\b(belum tahu|belum tau|gak tau|ga tau|nggak tahu|tidak tahu|gatau|bingung|don'?t know|not sure)\b/.test(s)) return "unknown";
  if (/\b(android|google ?tv|xiaomi|mi ?tv|tcl)\b/.test(s)) return "android";
  if (/\b(samsung|tizen)\b/.test(s)) return "samsung";
  if (/\b(lg|webos)\b/.test(s)) return "lg";
  if (/\b(tabung|crt|analog|tv biasa|bukan smart|non.?smart|tv digital|led biasa|regular tv)\b/.test(s)) return "regular";
  if (/\b(vidaa|smart ?tv lain|other smart|linux)\b/.test(s)) return "smart_other";
  return null;
}

/** Jawaban perangkat kasir: angka 1–4 atau kata kunci. "unknown" = minta saran. */
export function parseKasirAnswer(text: string): InstallKasir | "unknown" | null {
  const s = text.trim().toLowerCase();
  const n = s.match(/^([1-4])[.)]?$/);
  if (n) return (["pc", "android", "ios", "unknown"] as const)[Number(n[1]) - 1];
  if (/\b(belum tahu|belum tau|gak tau|ga tau|tidak tahu|saran|rekomendasi|bingung|not sure|recommend)\b/.test(s)) return "unknown";
  if (/\b(iphone|ipad|ios|apple)\b/.test(s)) return "ios";
  if (/\b(pc|komputer|laptop|windows|desktop)\b/.test(s)) return "pc";
  if (/\b(hp|handphone|android|tablet|tab|smartphone|phone)\b/.test(s)) return "android";
  return null;
}

/* ------------------------------------------------------------------ rencana ------------------------------------------------------------------ */

export type StepId =
  | "register"
  | "kasir_pc"
  | "kasir_android"
  | "kasir_ios"
  | "units"
  | "tv_app_install"
  | "tv_app_pair"
  | "samsung_lg_tv"
  | "agent_pc"
  | "agent_android"
  | "samsung_lg_pair"
  | "first_session"
  | "plug_prepare"
  | "tv_auto_on"
  | "plug_connect";

/** Urutan langkah sesuai jenis TV & perangkat kasir. */
export function installPlan(tv: InstallTv, kasir: InstallKasir): StepId[] {
  const base: StepId[] = ["register", kasir === "pc" ? "kasir_pc" : kasir === "ios" ? "kasir_ios" : "kasir_android", "units"];
  if (tv === "android") return [...base, "tv_app_install", "tv_app_pair", "first_session"];
  if (tv === "samsung" || tv === "lg") return [...base, "samsung_lg_tv", kasir === "android" ? "agent_android" : "agent_pc", "samsung_lg_pair", "first_session"];
  // TV tanpa sistem Android/Samsung/LG → smart plug. Smart plug aktif setelah berlangganan, jadi billing
  // dicoba dulu (TV dinyalakan manual), baru smart plug disiapkan.
  return [...base, "first_session", "plug_prepare", "tv_auto_on", "plug_connect"];
}

/* ------------------------------------------------------------------ teks ------------------------------------------------------------------ */

type L2 = Record<InstallLang, string>;

const TV_LABEL: Record<InstallTv, L2> = {
  android: { id: "Android TV / Google TV", en: "Android TV / Google TV" },
  samsung: { id: "Samsung Smart TV", en: "Samsung Smart TV" },
  lg: { id: "LG Smart TV", en: "LG Smart TV" },
  smart_other: { id: "Smart TV merek/sistem lain", en: "Other smart TV" },
  regular: { id: "TV biasa (bukan smart TV)", en: "Regular TV (not smart)" },
};
const KASIR_LABEL: Record<InstallKasir, L2> = {
  pc: { id: "PC/laptop Windows", en: "Windows PC/laptop" },
  android: { id: "HP/tablet Android", en: "Android phone/tablet" },
  ios: { id: "iPhone/iPad", en: "iPhone/iPad" },
};

const CONFIRM: L2 = {
  id: "Kalau sudah, balas *1*.\nAda kendala, balas *2*.\nMau dibantu admin, balas *3*.\nLanjut nanti, balas *0*.",
  en: "When done, reply *1*.\nHaving trouble, reply *2*.\nWant an admin to help, reply *3*.\nContinue later, reply *0*.",
};

interface StepText {
  title: L2;
  body: L2;
  /** Tips bila pelanggan membalas "2" (ada kendala). */
  fix: L2;
}

const STEPS: Record<StepId, StepText> = {
  register: {
    title: { id: "Daftar akun NEXBILL (gratis {trial} hari)", en: "Create your NEXBILL account (free {trial}-day trial)" },
    body: {
      id: "1. Buka *Google Chrome* di HP atau laptop.\n2. Ketik alamat *nexbill.id/daftar* lalu tekan Enter.\n3. Isi nama outlet, nama Kakak, nomor WhatsApp, email, dan buat password. Paling cepat: tekan *Masuk dengan Google*.\n4. Tekan *Daftar*. Kalau diminta verifikasi, buka email dari NEXBILL lalu tekan tautannya.\n\nKalau berhasil, Kakak langsung masuk ke halaman dashboard NEXBILL. Tidak perlu kartu kredit.",
      en: "1. Open *Google Chrome* on your phone or laptop.\n2. Go to *nexbill.id/daftar*.\n3. Fill in your outlet name, your name, WhatsApp number, email and a password — or simply tap *Sign in with Google*.\n4. Tap *Register*. If asked to verify, open the email from NEXBILL and tap the link.\n\nOnce done you'll land on the NEXBILL dashboard. No credit card needed.",
    },
    fix: {
      id: "• Email verifikasi tidak masuk → cek folder *Spam* / *Promosi*, tunggu 2–3 menit.\n• Email/nomor sudah terdaftar → buka *dashboard.nexbill.id* lalu login; lupa password → tekan *Lupa password*.\n• Halaman tidak terbuka → pastikan internet HP menyala, coba lagi di Chrome.",
      en: "• No verification email → check *Spam* / *Promotions*, wait 2–3 minutes.\n• Email/number already registered → open *dashboard.nexbill.id* and log in; forgot password → tap *Forgot password*.\n• Page won't open → check your internet and try again in Chrome.",
    },
  },
  kasir_pc: {
    title: { id: "Siapkan PC/laptop kasir", en: "Set up the cashier PC/laptop" },
    body: {
      id: "1. Nyalakan PC/laptop Windows yang dipakai kasir dan sambungkan ke internet.\n2. Buka *Google Chrome*, ketik *dashboard.nexbill.id*, lalu login dengan akun tadi.\n3. Biar gampang dibuka: tekan ikon *⋮* (titik tiga, kanan atas) → *Simpan dan bagikan* → *Instal halaman sebagai aplikasi* (atau ikon instal di ujung kanan kolom alamat). Ikon NEXBILL muncul di Desktop.\n4. (Opsional) Printer struk thermal USB: colok printernya, lalu atur di menu *Pengaturan › Printer*.",
      en: "1. Turn on the cashier's Windows PC/laptop and connect it to the internet.\n2. Open *Google Chrome*, go to *dashboard.nexbill.id* and log in.\n3. For easy access: tap *⋮* (top right) → *Save and share* → *Install page as app* (or the install icon at the right of the address bar). A NEXBILL icon appears on the Desktop.\n4. (Optional) USB thermal receipt printer: plug it in, then set it up in *Settings › Printer*.",
    },
    fix: {
      id: "• Belum ada Chrome → unduh gratis di *google.com/chrome*.\n• Menu instal tidak ada → tidak apa-apa, cukup simpan *dashboard.nexbill.id* sebagai bookmark (ikon ☆).\n• Lupa password → tekan *Lupa password* di halaman login.",
      en: "• No Chrome yet → download it free at *google.com/chrome*.\n• No install option → that's fine, just bookmark *dashboard.nexbill.id* (☆ icon).\n• Forgot password → tap *Forgot password* on the login page.",
    },
  },
  kasir_android: {
    title: { id: "Siapkan HP/tablet Android kasir", en: "Set up the cashier Android phone/tablet" },
    body: {
      id: "1. Di HP kasir buka *Chrome*, ketik *dashboard.nexbill.id*, lalu login.\n2. Tekan *⋮* (titik tiga, kanan atas) → *Tambahkan ke layar utama* / *Instal aplikasi* → *Instal*. Ikon NEXBILL muncul di layar HP seperti aplikasi biasa.\n3. Izinkan notifikasi bila ditanya — supaya ada pemberitahuan sesi hampir habis & booking baru.\n4. (Opsional) Printer struk Bluetooth 58 mm: nyalakan Bluetooth, pasangkan printer di Pengaturan HP, lalu atur di NEXBILL *Pengaturan › Printer*.",
      en: "1. On the cashier phone open *Chrome*, go to *dashboard.nexbill.id* and log in.\n2. Tap *⋮* (top right) → *Add to Home screen* / *Install app* → *Install*. A NEXBILL icon appears like a normal app.\n3. Allow notifications when asked — for session-ending and new booking alerts.\n4. (Optional) 58 mm Bluetooth receipt printer: turn on Bluetooth, pair the printer in phone Settings, then set it up in NEXBILL *Settings › Printer*.",
    },
    fix: {
      id: "• Pilihan *Tambahkan ke layar utama* tidak ada → pastikan membuka lewat *Chrome* (bukan browser bawaan WhatsApp/Facebook).\n• Mau aplikasi dari Play Store? Aplikasi Android NEXBILL sedang uji tertutup — daftar di *nexbill.id/android-beta* pakai email Google yang sama.\n• Lupa password → *Lupa password* di halaman login.",
      en: "• No *Add to Home screen* option → make sure you opened it in *Chrome* (not the in-app browser of WhatsApp/Facebook).\n• Want the Play Store app? The NEXBILL Android app is in closed testing — join at *nexbill.id/android-beta* with the same Google email.\n• Forgot password → *Forgot password* on the login page.",
    },
  },
  kasir_ios: {
    title: { id: "Siapkan iPhone/iPad kasir", en: "Set up the cashier iPhone/iPad" },
    body: {
      id: "1. Buka *Safari*, ketik *dashboard.nexbill.id*, lalu login.\n2. Tekan tombol *Bagikan* (kotak dengan panah ke atas) → *Tambah ke Layar Utama* → *Tambah*. Ikon NEXBILL muncul di layar.\n3. Semua fitur kasir, billing, booking, dan laporan bisa dipakai dari iPhone/iPad.\n\nCatatan: untuk TV Samsung/LG nanti dibutuhkan satu PC Windows atau HP Android di outlet sebagai penghubung (iPhone tidak bisa).",
      en: "1. Open *Safari*, go to *dashboard.nexbill.id* and log in.\n2. Tap *Share* (square with an up arrow) → *Add to Home Screen* → *Add*. A NEXBILL icon appears.\n3. All cashier, billing, booking and report features work from iPhone/iPad.\n\nNote: Samsung/LG TVs need one Windows PC or Android phone in the outlet as the bridge (iPhone can't do it).",
    },
    fix: {
      id: "• Tombol *Bagikan* tidak terlihat → gulir halaman sedikit ke atas sampai bilah bawah Safari muncul.\n• Lupa password → *Lupa password* di halaman login.",
      en: "• Can't see *Share* → scroll up slightly until Safari's bottom bar appears.\n• Forgot password → *Forgot password* on the login page.",
    },
  },
  units: {
    title: { id: "Tambahkan unit PS & tarifnya", en: "Add your PS units & rates" },
    body: {
      id: "1. Di dashboard buka menu *Rental PS*.\n2. Tekan *Tambah Unit*.\n3. Isi nama unit (mis. *PS 1*) dan *tarif per jam* (mis. 5000) → *Simpan*.\n4. Ulangi untuk setiap unit/bilik.\n5. Untuk tiap unit, pilih *tipe TV*-nya sesuai TV di bilik itu.\n\nPaket (mis. 3 jam lebih murah) bisa diatur nanti di menu *Promo & Paket*.",
      en: "1. In the dashboard open *Rental PS*.\n2. Tap *Add Unit*.\n3. Enter the unit name (e.g. *PS 1*) and the *hourly rate* → *Save*.\n4. Repeat for every unit/booth.\n5. For each unit, choose its *TV type* to match the TV in that booth.\n\nPackages (e.g. a cheaper 3-hour deal) can be set later in *Promo & Packages*.",
    },
    fix: {
      id: "• Tombol *Tambah Unit* tidak ada → pastikan login sebagai Owner (akun yang mendaftar).\n• Tarif keliru → tekan *Edit* di kartu unit, ubah, lalu *Simpan*.",
      en: "• No *Add Unit* button → make sure you're logged in as the Owner (the account that registered).\n• Wrong rate → tap *Edit* on the unit card, change it, then *Save*.",
    },
  },
  tv_app_install: {
    title: { id: "Pasang aplikasi NEXBILL TV di Android TV", en: "Install the NEXBILL TV app on the Android TV" },
    body: {
      id: "Lakukan di setiap TV:\n1. Tekan tombol *Home* di remote → buka *Google Play*.\n2. Cari aplikasi *Downloader* (ikon oranye, by AFTVnews) → *Instal* → *Buka*.\n3. Di kolom alamat Downloader ketik *nexbill.id/tvapk* → *Go*.\n4. Setelah unduhan selesai tekan *Install*. Kalau muncul peringatan, pilih *Setelan* → izinkan *Downloader* memasang aplikasi → kembali → *Install*.\n5. Tekan *Open* — aplikasi NEXBILL TV terbuka dan meminta *kode 6 digit* (biarkan dulu layarnya).",
      en: "On every TV:\n1. Press *Home* on the remote → open *Google Play*.\n2. Search for *Downloader* (orange icon, by AFTVnews) → *Install* → *Open*.\n3. In Downloader's address box type *nexbill.id/tvapk* → *Go*.\n4. When the download finishes press *Install*. If warned, choose *Settings* → allow *Downloader* to install apps → go back → *Install*.\n5. Press *Open* — NEXBILL TV opens and asks for a *6-digit code* (leave it on that screen).",
    },
    fix: {
      id: "• *Downloader* tidak ketemu → ketik \"Downloader AFTVnews\" di pencarian Google Play.\n• Muncul \"Install diblokir\" → Pengaturan TV › Aplikasi › Akses khusus › *Instal aplikasi tidak dikenal* → nyalakan untuk Downloader.\n• Unduhan gagal → pastikan TV tersambung WiFi (coba buka YouTube), lalu ulangi.",
      en: "• Can't find *Downloader* → search \"Downloader AFTVnews\" in Google Play.\n• \"Install blocked\" → TV Settings › Apps › Special access › *Install unknown apps* → enable for Downloader.\n• Download fails → make sure the TV is on WiFi (try YouTube), then retry.",
    },
  },
  tv_app_pair: {
    title: { id: "Hubungkan TV ke unit (kode 6 digit)", en: "Link the TV to its unit (6-digit code)" },
    body: {
      id: "1. Di dashboard (HP/PC kasir) buka *Pengaturan › TV Screensaver* → tambah layar untuk unit itu (mis. PS 1) → muncul *kode 6 digit* (berlaku 30 menit).\n2. Di TV, ketik kode itu pakai tombol angka remote.\n3. Tekan tombol *Menu* di remote → masukkan PIN staf → *Pilih input HDMI* → pilih HDMI tempat PS dicolok.\n4. Masih di menu staf: *Izin tampil di atas aplikasi lain* → izinkan, lalu *Jadikan aplikasi utama TV*.\n\nUlangi langkah ini untuk setiap TV/unit.",
      en: "1. In the dashboard (cashier phone/PC) open *Settings › TV Screensaver* → add a screen for that unit (e.g. PS 1) → a *6-digit code* appears (valid 30 minutes).\n2. On the TV, type the code with the remote's number keys.\n3. Press *Menu* on the remote → enter the staff PIN → *Choose HDMI input* → pick the HDMI the PS is plugged into.\n4. Still in the staff menu: *Allow display over other apps* → allow, then *Make it the TV's main app*.\n\nRepeat for every TV/unit.",
    },
    fix: {
      id: "• Kode ditolak → kode berlaku 30 menit; buat kode baru dan pastikan tipe TV unit = *Android TV*.\n• Tidak ada tombol angka di remote → pakai tombol arah untuk memilih angka di layar.\n• Layar game tidak muncul → cek pilihan *HDMI* di menu staf (coba HDMI 1/2/3).",
      en: "• Code rejected → codes last 30 minutes; create a new one and make sure the unit's TV type is *Android TV*.\n• Remote has no number keys → use the arrow keys to pick digits on screen.\n• Game screen doesn't show → check the *HDMI* choice in the staff menu (try HDMI 1/2/3).",
    },
  },
  samsung_lg_tv: {
    title: { id: "Siapkan TV Samsung/LG", en: "Prepare the Samsung/LG TV" },
    body: {
      id: "Lakukan di setiap TV (TV harus tersambung ke WiFi outlet yang sama):\n• *Samsung*: Pengaturan › Umum › Jaringan › *Pengaturan Ahli* → nyalakan *Nyalakan dengan perangkat seluler* (IP Remote).\n• *LG*: Pengaturan › Umum › Perangkat › nyalakan *Nyalakan lewat Wi-Fi* (Mobile TV On).\n\nLalu buka menu *Jaringan › Status* dan catat *alamat IP* TV (contoh 192.168.1.50). Simpan catatannya, nanti dipakai.",
      en: "On every TV (it must be on the same outlet WiFi):\n• *Samsung*: Settings › General › Network › *Expert Settings* → turn on *Power On with Mobile* (IP Remote).\n• *LG*: Settings › General › Devices › turn on *Turn on via Wi-Fi* (Mobile TV On).\n\nThen open *Network › Status* and note the TV's *IP address* (e.g. 192.168.1.50). Keep it for later.",
    },
    fix: {
      id: "• Nama menu sedikit berbeda per tipe TV → cari kata *Jaringan*, *Ahli*, *Seluler*, atau *Wi-Fi* di Pengaturan.\n• TV belum tersambung WiFi → Pengaturan › Jaringan › pilih WiFi outlet.\n• Supaya IP TV tidak berubah-ubah, minta teknisi/penyedia internet mengunci IP-nya di router (DHCP reservation) — atau balas *3*, kami bantu.",
      en: "• Menu names vary by model → look for *Network*, *Expert*, *Mobile*, or *Wi-Fi* in Settings.\n• TV not on WiFi → Settings › Network › choose the outlet WiFi.\n• To keep the TV's IP fixed, ask your technician/ISP to reserve it in the router (DHCP reservation) — or reply *3* and we'll help.",
    },
  },
  agent_pc: {
    title: { id: "Pasang NexbillAgent di PC Windows outlet", en: "Install NexbillAgent on the outlet's Windows PC" },
    body: {
      id: "NexbillAgent adalah program kecil penghubung NEXBILL dengan TV. Pasang di PC/laptop Windows yang *selalu menyala* di outlet dan satu WiFi dengan TV.\n1. Di dashboard buka *Kontrol Perangkat › Panduan & Darurat* → tab *Pakai PC Windows* → tekan *Minta Token Relay Agent* (token dikirim ke menu Chat).\n2. Tekan tombol *Unduh NexbillAgent* di tempat yang sama → buka file zip-nya → *Extract All* ke folder mana saja.\n3. Klik dua kali *NexbillAgent.exe* → browser membuka layar *Hubungkan TV* → tempel token → *Simpan*.\n\nAgent menyala sendiri setiap PC dinyalakan.",
      en: "NexbillAgent is a small program that links NEXBILL to the TVs. Install it on a Windows PC/laptop that is *always on* in the outlet, on the same WiFi as the TVs.\n1. In the dashboard open *Device Control › Guide & Emergency* → tab *Use a Windows PC* → tap *Request Relay Agent Token* (the token arrives in the Chat menu).\n2. Tap *Download NexbillAgent* there → open the zip → *Extract All* to any folder.\n3. Double-click *NexbillAgent.exe* → the browser opens the *Connect TV* screen → paste the token → *Save*.\n\nThe agent starts automatically whenever the PC is on.",
    },
    fix: {
      id: "• Windows memblokir (\"Windows protected your PC\") → klik *More info* → *Run anyway*.\n• Antivirus menghapus file → tambahkan folder NexbillAgent ke pengecualian antivirus, ekstrak ulang.\n• Token belum masuk → buka menu *Chat* di dashboard; tekan lagi *Minta Token* bila perlu.",
      en: "• Windows blocks it (\"Windows protected your PC\") → click *More info* → *Run anyway*.\n• Antivirus deletes it → add the NexbillAgent folder to the antivirus exceptions and extract again.\n• No token yet → open the dashboard's *Chat* menu; tap *Request Token* again if needed.",
    },
  },
  agent_android: {
    title: { id: "Siapkan penghubung TV (NexbillAgent di HP Android)", en: "Set up the TV bridge (NexbillAgent on an Android phone)" },
    body: {
      id: "TV Samsung/LG dikendalikan lewat *NexbillAgent* — program penghubung yang harus jalan di perangkat yang *selalu menyala* di outlet, satu WiFi dengan TV.\n\nPilihan paling mudah: *PC/laptop Windows* bekas pun cukup. Kalau hanya ada HP Android, pakai HP cadangan (bukan HP kasir utama) yang selalu dicas:\n1. Di dashboard buka *Kontrol Perangkat › Panduan & Darurat* → tab *Pakai HP Android (tanpa PC)* → tekan *Minta Token*.\n2. Pasang *Termux* dan *Termux:Boot* dari *F-Droid* (bukan Play Store).\n3. Salin perintah pasang di halaman itu, tempel di Termux, pilih bahasa, lalu tempel token.\n\nLangkah ini agak teknis — kalau ragu, balas *3*, tim kami bantu lewat remote/video call gratis.",
      en: "Samsung/LG TVs are controlled through *NexbillAgent* — a bridge program that must run on a device that is *always on* in the outlet, on the same WiFi as the TVs.\n\nEasiest option: any old *Windows PC/laptop*. If you only have Android phones, use a spare phone (not the main cashier phone) that stays charged:\n1. In the dashboard open *Device Control › Guide & Emergency* → tab *Use an Android phone* → tap *Request Token*.\n2. Install *Termux* and *Termux:Boot* from *F-Droid* (not the Play Store).\n3. Copy the install command on that page, paste it into Termux, choose a language, then paste the token.\n\nThis step is a bit technical — if unsure, reply *3* and our team will help for free by remote/video call.",
    },
    fix: {
      id: "• Termux dari Play Store tidak bisa dipakai → hapus, pasang dari *f-droid.org*.\n• Perintah gagal → pastikan internet HP menyala, tempel ulang perintahnya persis.\n• Paling aman: balas *3*, kami pandu langsung.",
      en: "• Termux from the Play Store won't work → remove it, install from *f-droid.org*.\n• Command fails → check the phone's internet and paste the exact command again.\n• Safest: reply *3* and we'll guide you live.",
    },
  },
  samsung_lg_pair: {
    title: { id: "Pasangkan TV Samsung/LG ke unit", en: "Pair the Samsung/LG TV with its unit" },
    body: {
      id: "1. Buka layar *Hubungkan TV* NexbillAgent (di PC: pintasan di Desktop).\n2. Bagian *TV Samsung / LG*: isi *IP TV* yang dicatat tadi, pilih mereknya → *Pasangkan*.\n3. Di layar TV muncul permintaan izin → pilih *Izinkan* (Samsung) / *Terima* (LG) dalam 60 detik.\n4. Di dashboard buka *Kontrol Perangkat* → kartu *Hubungkan TV* → *Tambahkan*.\n5. Di *Hubungkan Perangkat ke Unit Rental*, pilih unitnya (mis. PS 1) → simpan.\n\nUlangi untuk setiap TV.",
      en: "1. Open NexbillAgent's *Connect TV* screen (on a PC: the Desktop shortcut).\n2. In *Samsung / LG TV*: enter the *TV IP* you noted, choose the brand → *Pair*.\n3. A permission prompt appears on the TV → choose *Allow* (Samsung) / *Accept* (LG) within 60 seconds.\n4. In the dashboard open *Device Control* → *Connect TV* card → *Add*.\n5. In *Link Device to Rental Unit*, choose the unit (e.g. PS 1) → save.\n\nRepeat for every TV.",
    },
    fix: {
      id: "• Permintaan izin tidak muncul → pastikan TV menyala dan satu WiFi dengan agent, cek ulang IP TV, tekan *Pasangkan* lagi.\n• Terlewat 60 detik → ulangi *Pasangkan*.\n• Status agent offline → pastikan PC/HP agent menyala dan tersambung internet.",
      en: "• No prompt on the TV → make sure the TV is on and on the same WiFi as the agent, recheck the TV IP, press *Pair* again.\n• Missed the 60 seconds → press *Pair* again.\n• Agent offline → make sure the agent PC/phone is on and online.",
    },
  },
  first_session: {
    title: { id: "Tes sesi pertama", en: "Run a first test session" },
    body: {
      id: "1. Di menu *Rental PS*, tekan unit *PS 1* → *Mulai* → pilih 1 jam (atau durasi bebas).\n2. Perhatikan timer berjalan dan tagihan dihitung otomatis.\n3. Tekan *Akhiri* → terima pembayaran (mis. Tunai) → struk tampil/tercetak.\n4. Kalau kontrol TV sudah terpasang: saat mulai TV menyala/terbuka, saat diakhiri TV terkunci/standby.\n\nKalau TV di unit itu belum disambungkan, TV memang belum ikut nyala/mati otomatis — nyalakan manual dulu.",
      en: "1. In *Rental PS*, tap unit *PS 1* → *Start* → choose 1 hour (or any duration).\n2. Watch the timer run and the bill calculate automatically.\n3. Tap *End* → take payment (e.g. Cash) → the receipt shows/prints.\n4. If TV control is set up: on start the TV turns on/unlocks, on end it locks/goes to standby.\n\nIf that unit's TV isn't connected yet, it won't switch automatically — turn it on manually for now.",
    },
    fix: {
      id: "• TV tidak ikut menyala → di *Kontrol Perangkat* cek perangkat berstatus *online* dan sudah dihubungkan ke unit yang benar.\n• Muncul peringatan kuning \"device gagal\" → kirim foto/teks peringatannya ke chat ini.\n• Tarif salah → *Rental PS* › *Edit* unit.",
      en: "• TV doesn't turn on → in *Device Control* check the device is *online* and linked to the right unit.\n• Yellow \"device failed\" warning → send a photo/text of it to this chat.\n• Wrong rate → *Rental PS* › *Edit* the unit.",
    },
  },
  plug_prepare: {
    title: { id: "Siapkan smart plug untuk TV", en: "Prepare a smart plug for the TV" },
    body: {
      id: "TV non-Android dinyalakan/dimatikan lewat *smart plug* (colokan pintar) di kabel listrik TV. Smart plug aktif di NEXBILL setelah berlangganan — selama masa coba, billing & timer sudah bisa dipakai penuh.\n1. Siapkan smart plug WiFi yang bisa dipakai di aplikasi *Smart Life / Tuya* (satu per TV).\n2. Pasang aplikasi *Smart Life* di HP → daftar pakai email → pilih negara *Indonesia*.\n3. Sambungkan HP ke WiFi *2.4 GHz* outlet, nyalakan Bluetooth & Lokasi.\n4. Colok plug → tahan tombolnya 5–6 detik sampai lampu *berkedip cepat*.\n5. Di aplikasi tekan *+* → *Tambah Perangkat* → isi nama & password WiFi → tunggu 100%.\n6. Beri nama sesuai unit (mis. *Plug PS 1*) dan tes nyala/mati dari aplikasi.",
      en: "Non-Android TVs are switched on/off with a *smart plug* on the TV's power cable. Smart plugs work in NEXBILL after subscribing — during the trial, billing & timers are fully usable.\n1. Get WiFi smart plugs that work with the *Smart Life / Tuya* app (one per TV).\n2. Install *Smart Life* on your phone → sign up with email → choose your country.\n3. Connect the phone to the outlet's *2.4 GHz* WiFi, turn on Bluetooth & Location.\n4. Plug it in → hold its button 5–6 seconds until the light *blinks fast*.\n5. In the app tap *+* → *Add Device* → enter the WiFi name & password → wait for 100%.\n6. Name it after the unit (e.g. *Plug PS 1*) and test on/off in the app.",
    },
    fix: {
      id: "• Gagal di 100% → hampir selalu karena WiFi 5 GHz: pilih WiFi 2.4 GHz, atau tahan tombol plug sampai lampu berkedip *lambat* lalu pilih *Mode AP/Kompatibel*.\n• Plug tidak terdeteksi → dekatkan HP ke plug, nyalakan Lokasi & Bluetooth.\n• Bingung pilih plug → balas *3*, admin kasih rekomendasi.",
      en: "• Stuck before 100% → almost always 5 GHz WiFi: use 2.4 GHz, or hold the plug button until the light blinks *slowly* and choose *AP/Compatible mode*.\n• Plug not found → bring the phone close, turn on Location & Bluetooth.\n• Not sure which plug to buy → reply *3* for a recommendation.",
    },
  },
  tv_auto_on: {
    title: { id: "Atur TV agar langsung menyala saat listrik masuk", en: "Make the TV turn on when power returns" },
    body: {
      id: "Banyak TV menunggu tombol remote setelah listrik masuk. Supaya TV hidup sendiri saat smart plug menyala:\n1. Buka *Pengaturan* TV › *Daya / Power* (kadang di *Sistem* atau *Umum*).\n2. Cari *Power On Mode* / *Mode menyala* / *Auto Power On* → pilih *Selalu nyala / On*.\n3. Tes: matikan plug dari aplikasi Smart Life, tunggu 10 detik, nyalakan lagi — TV harus hidup sendiri.",
      en: "Many TVs wait for the remote after power returns. So the TV turns on by itself when the smart plug switches on:\n1. Open the TV's *Settings* › *Power* (sometimes under *System* or *General*).\n2. Find *Power On Mode* / *Auto Power On* → choose *Always on / On*.\n3. Test: switch the plug off in Smart Life, wait 10 seconds, switch it on — the TV should start by itself.",
    },
    fix: {
      id: "• Opsi tidak ketemu → kirim *merek & tipe TV* (stiker di belakang TV) ke chat ini, kami carikan menunya.\n• TV tabung/lama biasanya langsung menyala sendiri — cukup tes saja.",
      en: "• Can't find the option → send the *TV brand & model* (sticker on the back) and we'll find the menu.\n• Old/CRT TVs usually turn on by themselves — just test it.",
    },
  },
  plug_connect: {
    title: { id: "Sambungkan smart plug ke NEXBILL", en: "Connect the smart plugs to NEXBILL" },
    body: {
      id: "Langkah ini dikerjakan setelah berlangganan (smart plug terkunci selama masa coba):\n1. Buat akun gratis di *iot.tuya.com* → buat *Cloud Project* (Data Center *Singapore*) → hubungkan akun Smart Life dengan scan QR.\n2. Di NEXBILL: *Pengaturan › Integrasi Tuya Cloud API* → tempel *Access ID* & *Secret* → *Tes Koneksi*.\n3. *Kontrol Perangkat › Tambah Perangkat* → *Tuya Smart Life* → tempel *Device ID* plug.\n4. Hubungkan plug ke unitnya, lalu tes sesi.\n\nLangkah 1 paling teknis — tim kami siap mengerjakannya bersama Kakak lewat remote, gratis. Balas *3* kalau mau dijadwalkan.",
      en: "Do this after subscribing (smart plugs are locked during the trial):\n1. Create a free account at *iot.tuya.com* → create a *Cloud Project* (Data Center *Singapore*) → link your Smart Life account by scanning the QR.\n2. In NEXBILL: *Settings › Tuya Cloud API Integration* → paste the *Access ID* & *Secret* → *Test Connection*.\n3. *Device Control › Add Device* → *Tuya Smart Life* → paste the plug's *Device ID*.\n4. Link the plug to its unit, then run a test session.\n\nStep 1 is the most technical — our team can do it with you by remote, for free. Reply *3* to schedule it.",
    },
    fix: {
      id: "• Tes Koneksi gagal → Data Center harus *Singapore* dan Access ID/Secret disalin utuh.\n• Plug tidak muncul di Tuya Cloud → ulangi scan QR dari aplikasi Smart Life (menu *Saya* › ikon scan).\n• Paling cepat: balas *3*, kami kerjakan bersama.",
      en: "• Test Connection fails → Data Center must be *Singapore* and the Access ID/Secret copied in full.\n• Plug missing in Tuya Cloud → scan the QR again from Smart Life (*Me* › scan icon).\n• Fastest: reply *3* and we'll do it together.",
    },
  },
};

const T: Record<string, L2> = {
  intro: {
    id: "Siap Kak, aku pandu pemasangan NEXBILL *pelan-pelan, satu langkah per pesan* 🙌 Tidak perlu jago teknologi — cukup ikuti, lalu kabari kalau sudah.\n\nPertama, *TV apa yang dipakai di outlet?* Balas angka:\n1 Android TV / Google TV (ada *Google Play* di menu TV)\n2 Samsung Smart TV\n3 LG Smart TV\n4 Smart TV merek lain (bisa YouTube tapi tidak ada Google Play)\n5 TV biasa / tabung (tidak bisa internet)\n6 Belum tahu — tunjukkan cara mengecek",
    en: "Sure! I'll guide you through installing NEXBILL *slowly, one step per message* 🙌 No tech skills needed — just follow along and tell me when each step is done.\n\nFirst, *which TVs does your outlet use?* Reply with a number:\n1 Android TV / Google TV (has *Google Play* in the TV menu)\n2 Samsung Smart TV\n3 LG Smart TV\n4 Other smart TV (has YouTube but no Google Play)\n5 Regular / CRT TV (no internet)\n6 Not sure — show me how to check",
  },
  tvHowTo: {
    id: "Cara cek jenis TV (1 menit) 🔍\n• Tekan tombol *Home* di remote. Ada ikon *Google Play / Play Store*? → *Android TV* (balas *1*).\n• Lihat logo saat TV dinyalakan atau tulisan di remote: *Samsung* (balas *2*), *LG* (balas *3*).\n• Bisa buka YouTube/Netflix tapi tidak ada Google Play → *Smart TV lain* (balas *4*).\n• Tidak bisa internet sama sekali → *TV biasa* (balas *5*).\n\nKalau TV-nya campur, pilih jenis yang paling banyak dulu — sisanya kita atur setelahnya. Atau kirim saja *merek & tipe* TV-nya (stiker di belakang TV).",
    en: "How to check the TV type (1 minute) 🔍\n• Press *Home* on the remote. See a *Google Play / Play Store* icon? → *Android TV* (reply *1*).\n• Check the logo at start-up or on the remote: *Samsung* (reply *2*), *LG* (reply *3*).\n• Has YouTube/Netflix but no Google Play → *Other smart TV* (reply *4*).\n• No internet at all → *Regular TV* (reply *5*).\n\nIf you have a mix, pick the most common type first — we'll handle the rest afterwards. Or just send the TV *brand & model* (sticker on the back).",
  },
  tvAgain: {
    id: "Maaf Kak, aku belum menangkap jenis TV-nya 🙏 Balas angka *1–6* ya (6 = belum tahu, aku tunjukkan cara mengecek).",
    en: "Sorry, I didn't catch the TV type 🙏 Please reply with a number *1–6* (6 = not sure, I'll show you how to check).",
  },
  kasir: {
    id: "Oke, TV: *{tv}* 👍\n\nKedua, *kasir akan memakai perangkat apa* untuk billing? Balas angka:\n1 PC / laptop Windows\n2 HP / tablet Android\n3 iPhone / iPad\n4 Belum tahu — minta saran",
    en: "Got it, TV: *{tv}* 👍\n\nSecond, *which device will the cashier use* for billing? Reply with a number:\n1 Windows PC / laptop\n2 Android phone / tablet\n3 iPhone / iPad\n4 Not sure — recommend one",
  },
  kasirAdvice: {
    id: "Saran singkat 💡\n• *HP/tablet Android* → paling hemat & praktis, cukup HP yang sudah ada. Cocok untuk kebanyakan rental.\n• *PC/laptop Windows* → layar lebih lega, enak untuk printer struk USB, dan bisa sekaligus jadi penghubung TV Samsung/LG.\n• *iPhone/iPad* → bisa untuk kasir, tapi TV Samsung/LG tetap butuh satu PC Windows/HP Android di outlet.\n\nMau pakai yang mana? Balas *1* PC, *2* HP Android, atau *3* iPhone/iPad.",
    en: "Quick advice 💡\n• *Android phone/tablet* → cheapest & handiest, any phone you already have. Fits most rentals.\n• *Windows PC/laptop* → bigger screen, great for a USB receipt printer, and can also be the bridge for Samsung/LG TVs.\n• *iPhone/iPad* → fine for the cashier, but Samsung/LG TVs still need one Windows PC/Android phone in the outlet.\n\nWhich one? Reply *1* PC, *2* Android, or *3* iPhone/iPad.",
  },
  kasirAgain: {
    id: "Maaf Kak, perangkat kasirnya belum kebaca 🙏 Balas *1* PC/laptop, *2* HP/tablet Android, *3* iPhone/iPad, atau *4* minta saran.",
    en: "Sorry, I didn't catch the cashier device 🙏 Reply *1* PC/laptop, *2* Android phone/tablet, *3* iPhone/iPad, or *4* for advice.",
  },
  plan: {
    id: "Siap! Rencana pemasangan untuk *{tv}* + kasir *{kasir}* ada *{n} langkah*:\n{list}\n\nKita kerjakan satu per satu ya 👇",
    en: "All set! The installation plan for *{tv}* + cashier *{kasir}* has *{n} steps*:\n{list}\n\nLet's do them one at a time 👇",
  },
  step: { id: "*Langkah {i} dari {n} — {title}*\n\n{body}\n\n{confirm}", en: "*Step {i} of {n} — {title}*\n\n{body}\n\n{confirm}" },
  stepDone: { id: "Mantap Kak, langkah {i} beres ✅", en: "Great, step {i} done ✅" },
  fix: {
    id: "Tenang Kak, kita beresin bareng 🙏 Untuk *langkah {i} — {title}*, coba cek ini:\n{fix}\n\nSudah dicoba? Balas *1* kalau berhasil, *3* kalau mau dibantu admin (gratis, bisa lewat remote/video call). Boleh juga ceritakan atau kirim foto layarnya.",
    en: "No worries, let's sort it out 🙏 For *step {i} — {title}*, try this:\n{fix}\n\nTried it? Reply *1* if it worked, *3* if you'd like an admin to help (free, by remote/video call). You can also describe it or send a photo of the screen.",
  },
  admin: {
    id: "Siap, admin NEXBILL sudah aku kabari untuk membantu *langkah {i} — {title}* 🙌 Biasanya dihubungi di jam kerja lewat chat ini.\n\nPanduan tetap tersimpan. Kalau sudah beres, balas *1* untuk lanjut ke langkah berikutnya.",
    en: "Done — I've asked a NEXBILL admin to help with *step {i} — {title}* 🙌 They usually reply during working hours in this chat.\n\nYour progress is saved. Once it's sorted, reply *1* to continue to the next step.",
  },
  paused: {
    id: "Oke Kak, panduan aku simpan di *langkah {i} dari {n}* 👌 Kapan saja siap, ketik *lanjut* — aku kirim ulang langkahnya.",
    en: "Okay, I've saved your place at *step {i} of {n}* 👌 Whenever you're ready, type *continue* and I'll resend that step.",
  },
  finished: {
    id: "🎉 Selamat Kak, semua {n} langkah pemasangan *selesai*!\n\nRingkasnya: TV *{tv}*, kasir *{kasir}*. Mulai sekarang sesi, tagihan, dan laporan berjalan otomatis dari NEXBILL.\n\nMau setup awal dicek ulang oleh tim kami (gratis, lewat remote)? Balas *admin*. Pertanyaan lain? Tanya saja di sini 🙌",
    en: "🎉 Congratulations, all {n} installation steps are *done*!\n\nSummary: TV *{tv}*, cashier *{kasir}*. From now on sessions, bills and reports run automatically in NEXBILL.\n\nWant our team to double-check the setup (free, by remote)? Reply *admin*. Other questions? Just ask here 🙌",
  },
  reminder: {
    id: "(Panduan pemasangan masih di *langkah {i} dari {n}* — balas *1* kalau sudah, *2* ada kendala, *3* minta dibantu admin.)",
    en: "(Your installation guide is at *step {i} of {n}* — reply *1* when done, *2* if stuck, *3* for admin help.)",
  },
};

function fill(s: string, vars: Record<string, string | number>): string {
  return Object.entries(vars).reduce((x, [k, v]) => x.split(`{${k}}`).join(String(v)), s);
}

/* ------------------------------------------------------------------ state ------------------------------------------------------------------ */

export function serializeInstallState(state: InstallState, lang: InstallLang): string {
  const n = state.tv && state.kasir ? installPlan(state.tv, state.kasir).length : 0;
  const human =
    state.stage === "tv"
      ? "menanyakan jenis TV"
      : state.stage === "kasir"
        ? `TV ${TV_LABEL[state.tv!].id}; menanyakan perangkat kasir`
        : state.stage === "done"
          ? `SELESAI ${n} langkah (TV ${TV_LABEL[state.tv!].id} · kasir ${KASIR_LABEL[state.kasir!].id})`
          : `${state.stage === "paused" ? "dijeda di " : ""}langkah ${state.step + 1}/${n} (TV ${state.tv ? TV_LABEL[state.tv].id : "?"} · kasir ${state.kasir ? KASIR_LABEL[state.kasir].id : "?"})`;
  void lang;
  return `🛠️ Panduan instalasi: ${human} ${INSTALL_MARKER}${JSON.stringify(state)}`;
}

/** Catatan "#install{…}" terbaru dari riwayat lead (urutan bebas). */
export function latestInstallState(activities: { type: string; content: string; createdAt: string }[]): InstallState | null {
  const notes = activities
    .filter((a) => a.type === "catatan" && a.content.includes(INSTALL_MARKER + "{"))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (let i = notes.length - 1; i >= 0; i--) {
    const raw = notes[i].content.slice(notes[i].content.indexOf(INSTALL_MARKER + "{") + INSTALL_MARKER.length);
    try {
      const s = JSON.parse(raw) as InstallState;
      if (s && s.v === 1 && typeof s.stage === "string") return s;
    } catch {
      // catatan rusak — coba yang lebih lama
    }
  }
  return null;
}

/** Panduan sedang berjalan (menunggu jawaban TV/kasir/langkah) dan belum basi. */
export function installActive(state: InstallState | null, now: Date): boolean {
  if (!state || state.stage === "done") return false;
  return now.getTime() - Date.parse(state.at) <= INSTALL_ACTIVE_MS;
}

/* ------------------------------------------------------------------ mesin ------------------------------------------------------------------ */

export interface InstallMove {
  /** Pesan yang dikirim berurutan. */
  messages: string[];
  /** State baru (disimpan sebagai catatan lead); null = tidak berubah. */
  state: InstallState | null;
  /** Admin perlu dikabari (alasan). */
  handoff?: string;
  finished?: boolean;
}

function stepMessage(state: InstallState, lang: InstallLang, trialDays: number): string {
  const plan = installPlan(state.tv!, state.kasir!);
  const id = plan[state.step];
  const st = STEPS[id];
  return fill(T.step[lang], {
    i: state.step + 1,
    n: plan.length,
    title: fill(st.title[lang], { trial: trialDays }),
    body: fill(st.body[lang], { trial: trialDays }),
    confirm: CONFIRM[lang],
  });
}

export function installTitle(state: InstallState, lang: InstallLang, trialDays: number): string {
  const plan = installPlan(state.tv!, state.kasir!);
  return fill(STEPS[plan[Math.min(state.step, plan.length - 1)]].title[lang], { trial: trialDays });
}

/** Mulai panduan dari awal (pertanyaan jenis TV). */
export function startInstall(lang: InstallLang, now: Date): InstallMove {
  return { messages: [T.intro[lang]], state: { v: 1, stage: "tv", step: 0, at: now.toISOString() } };
}

/** Pengingat singkat ketika pelanggan bertanya hal lain di tengah panduan. */
export function installReminder(state: InstallState, lang: InstallLang): string | null {
  if (state.stage !== "step" || !state.tv || !state.kasir) return null;
  return fill(T.reminder[lang], { i: state.step + 1, n: installPlan(state.tv, state.kasir).length });
}

/**
 * Satu langkah mesin panduan. null = pesan ini bukan jawaban panduan (biarkan bot menjawab biasa).
 * Dipanggil hanya bila panduan aktif (installActive) atau dijeda.
 */
export function advanceInstall(state: InstallState, text: string, lang: InstallLang, now: Date, trialDays: number): InstallMove | null {
  const at = now.toISOString();
  const s = text.trim().toLowerCase();

  if (state.stage === "paused") {
    if (!/^(lanjut|lanjutkan|continue|resume|mulai lagi|ayo|1)\b/.test(s)) return null;
    const back: InstallState = { ...state, stage: state.resume ?? "step", at };
    if (back.stage === "tv") return { messages: [T.intro[lang]], state: back };
    if (back.stage === "kasir") return { messages: [fill(T.kasir[lang], { tv: TV_LABEL[back.tv!][lang] })], state: back };
    return { messages: [stepMessage(back, lang, trialDays)], state: back };
  }

  if (parseStepAnswer(text) === "restart") return startInstall(lang, now);

  if (state.stage === "tv") {
    const tv = parseTvAnswer(text);
    if (tv === "unknown") return { messages: [T.tvHowTo[lang]], state: { ...state, at } };
    if (!tv) {
      if (parseStepAnswer(text) === "pause") return { messages: [fill(T.paused[lang], { i: 1, n: "?" })], state: { ...state, stage: "paused", resume: "tv", at } };
      return /^\d+$/.test(s) ? { messages: [T.tvAgain[lang]], state: null } : null;
    }
    return { messages: [fill(T.kasir[lang], { tv: TV_LABEL[tv][lang] })], state: { ...state, stage: "kasir", tv, at } };
  }

  if (state.stage === "kasir") {
    const kasir = parseKasirAnswer(text);
    if (kasir === "unknown") return { messages: [T.kasirAdvice[lang]], state: { ...state, at } };
    if (!kasir) {
      if (parseStepAnswer(text) === "pause") return { messages: [fill(T.paused[lang], { i: 1, n: "?" })], state: { ...state, stage: "paused", resume: "kasir", at } };
      return /^\d+$/.test(s) ? { messages: [T.kasirAgain[lang]], state: null } : null;
    }
    const next: InstallState = { ...state, stage: "step", kasir, step: 0, at };
    const plan = installPlan(next.tv!, kasir);
    const list = plan.map((id, i) => `${i + 1}. ${fill(STEPS[id].title[lang], { trial: trialDays })}`).join("\n");
    return {
      messages: [fill(T.plan[lang], { tv: TV_LABEL[next.tv!][lang], kasir: KASIR_LABEL[kasir][lang], n: plan.length, list }), stepMessage(next, lang, trialDays)],
      state: next,
    };
  }

  if (state.stage !== "step" || !state.tv || !state.kasir) return null;
  const plan = installPlan(state.tv, state.kasir);
  const ans = parseStepAnswer(text);
  const i = state.step + 1;
  const title = installTitle(state, lang, trialDays);
  switch (ans) {
    case "done": {
      if (state.step + 1 >= plan.length) {
        return {
          messages: [fill(T.finished[lang], { n: plan.length, tv: TV_LABEL[state.tv][lang], kasir: KASIR_LABEL[state.kasir][lang] })],
          state: { ...state, stage: "done", step: plan.length - 1, at },
          finished: true,
        };
      }
      const next: InstallState = { ...state, step: state.step + 1, at };
      return { messages: [fill(T.stepDone[lang], { i }), stepMessage(next, lang, trialDays)], state: next };
    }
    case "problem":
      return { messages: [fill(T.fix[lang], { i, title, fix: STEPS[plan[state.step]].fix[lang] })], state: { ...state, at } };
    case "admin":
      return { messages: [fill(T.admin[lang], { i, title })], state: { ...state, at }, handoff: `minta dibantu panduan instalasi langkah ${i}/${plan.length} (${STEPS[plan[state.step]].title.id.replace("{trial}", String(trialDays))})` };
    case "pause":
      return { messages: [fill(T.paused[lang], { i, n: plan.length })], state: { ...state, stage: "paused", resume: "step", at } };
    case "repeat":
      return { messages: [stepMessage(state, lang, trialDays)], state: { ...state, at } };
    default:
      return null;
  }
}
