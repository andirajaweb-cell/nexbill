import { DEFAULT_PRICING } from "@/lib/subscription/pricing";
import { REFEREE_SIGNUP_DISCOUNT_PERCENT, TIER_DEFAULT_PERCENT } from "@/lib/referral/terms";
import { SOLUTIONS, solutionPath } from "@/lib/solutions/data";
import { SALES_WHATSAPP, SITE_URL } from "@/lib/site-config";

/**
 * Lembar fakta NEXBILL untuk AI SEO — SATU-SATUNYA sumber fakta produk yang boleh dipakai AI saat
 * menulis konten. Diambil dari halaman publik yang sudah tayang (beranda, /harga, /fitur,
 * /kontrol-tv-otomatis) supaya konten tidak mengarang fitur, angka, atau testimoni.
 */
const P = DEFAULT_PRICING;
const rp = (n: number) => `Rp${n.toLocaleString("id-ID")}`;

export const NEXBILL_FACTS = `
NEXBILL adalah aplikasi billing & manajemen all-in-one untuk rental PlayStation (PS3/PS4/PS5) dan gaming center, dibuat di Indonesia.
- Timer sewa presisi sampai detik; tagihan otomatis untuk tarif per jam, paket hemat, dan harga member.
- Kontrol TV/konsol otomatis: aplikasi NEXBILL TV di Android TV/Google TV (kode 6 digit, tanpa PC); TV Samsung (Tizen) & LG (webOS) masuk standby lewat WiFi via NexbillAgent (Samsung Tizen sudah teruji di outlet; aplikasi NEXBILL TV untuk Tizen SEGERA HADIR, belum tersedia); TV VIDAA (Hisense/Toshiba, dipasangkan sekali dengan PIN di TV) & Coocaa (Coolita OS) pindah HDMI dan masuk standby lewat WiFi via NexbillAgent 1.8 (belum teruji di outlet; screensaver NEXBILL belum bisa dibuka di kedua jenis ini); smart plug WiFi (NEXBILL, Tuya/Smart Life, Tasmota) untuk TV lain; jalur cadangan otomatis bila satu cara gagal.
- Aplikasi NEXBILL TV (Android TV/Google TV): dipasang seperti aplikasi biasa tanpa ADB/mode developer; pindah HDMI lewat input bawaan TV; layar siaga outlet (nama, harga, QR booking, status unit, PIN staf); peringatan waktu; penjaga sesi aktif mengembalikan layar ke HDMI game ±1 detik bila tombol Home ditekan; tidak harus satu WiFi dengan HP/laptop kasir, pairing tidak putus saat router restart.
- Billing: open/paket, bayar di muka (DP) atau di akhir, jeda, pindah unit, tarif happy hour/jam malam/akhir pekan otomatis, saldo waktu member; papan lobi realtime (/lobi) di TV/monitor lobi.
- Kasir & POS multi pembayaran (tunai, QRIS, e-wallet, kartu) — sewa, makanan/minuman, aksesoris dalam satu tagihan. Bisa dari HP Android (struk Bluetooth, scan barcode) atau komputer.
- Booking online 24 jam, member & CRM (saldo/poin, skor kepercayaan pelanggan), QR pelanggan per bilik (pesan F&B, tambah waktu).
- Tutup shift dengan hitung uang per pecahan yang dicocokkan sistem; jejak audit per staf.
- Mode Offline: sesi tetap berjalan dan layar terkunci tepat waktu saat internet putus; tersinkron saat online.
- Paket Pro: pembukuan lengkap SAK EMKM (neraca, arus kas, tutup buku), aset & penyusutan, PPOB, anti-fraud shift, AI Business Assistant, Kalender Bisnis, multi-cabang.
- Harga: Starter ${rp(P.starterPerUnit)}/unit PS/bulan (minimal ${P.starterMinUnits} unit); Pro ${rp(P.proFlat)}/outlet/bulan unit tak terbatas; tahunan bayar ${P.annualMonthsCharged} bulan aktif 12 bulan; cabang ke-2 dst hemat ${P.multiOutletDiscountPct}%.
- Coba gratis 30 hari semua fitur Pro, tanpa kartu kredit; setup dibantu lewat remote; support 24 jam via WhatsApp/Telegram/Customer Service (balasan manusia di jam kerja).
- Program referral & mitra (/mitra): pengajak dapat komisi ${TIER_DEFAULT_PERCENT.customer}% dari setiap tagihan langganan yang dibayar outlet ajakannya; outlet baru dapat potongan ${REFEREE_SIGNUP_DISCOUNT_PERCENT}% di tagihan pertama.
- 6 bahasa: Indonesia, Inggris, Melayu, Thai, Filipino, Vietnam.
- Kontak: WhatsApp ${SALES_WHATSAPP.display}, ${SITE_URL}.
`.trim();

/** Halaman yang boleh ditautkan dari konten (tautan internal). */
export const INTERNAL_LINKS: { path: string; label: string }[] = [
  { path: "/harga", label: "Harga & paket NEXBILL" },
  { path: "/fitur", label: "Fitur lengkap" },
  { path: "/demo", label: "Coba demo tanpa daftar" },
  { path: "/cara-mulai", label: "Cara mulai pakai NEXBILL" },
  { path: "/kontrol-tv-otomatis", label: "TV mati-nyala otomatis" },
  { path: "/billing-rental-ps", label: "Billing rental PS" },
  { path: "/aplikasi-rental-ps", label: "Aplikasi rental PS" },
  { path: "/software-rental-ps", label: "Software rental PS" },
  { path: "/sistem-rental-ps", label: "Sistem rental PS multi-cabang" },
  ...SOLUTIONS.map((s) => ({ path: solutionPath(s.slug), label: s.name })),
  { path: "/mitra", label: "Program mitra & referral" },
  { path: "/kalkulator-kebocoran", label: "Kalkulator kebocoran kas" },
  { path: "/blog/usaha-rental-ps/modal-buka-usaha-rental-ps", label: "Modal buka usaha rental PS" },
  { path: "/blog/usaha-rental-ps/cara-memulai-usaha-rental-ps", label: "Cara memulai usaha rental PS" },
  { path: "/blog/usaha-rental-ps/usaha-rental-ps-di-rumah-dan-desa", label: "Usaha rental PS di rumah/desa" },
  { path: "/blog/usaha-rental-ps/cara-pasang-billing-rental-ps", label: "Cara pasang billing rental PS" },
  { path: "/blog/billing-dan-operasional/cara-hitung-tarif-sewa-ps", label: "Cara hitung tarif sewa PS" },
  { path: "/blog/billing-dan-operasional/bep-rental-ps", label: "BEP rental PS" },
  { path: "/blog/billing-dan-operasional/kesalahan-kasir-rental-ps", label: "Kesalahan kasir rental PS" },
  { path: "/blog/billing-dan-operasional/cara-tutup-shift-kasir-rental-ps", label: "Cara tutup shift kasir" },
  { path: "/blog/billing-dan-operasional/harga-sewa-ps4-vs-ps5", label: "Harga sewa PS4 vs PS5" },
  { path: "/artikel", label: "Semua artikel & panduan rental PS" },
  { path: "/artikel/billing-ps", label: "Billing PS: cara kerja & jenisnya" },
  { path: "/artikel/tv-mati-otomatis-rental-ps", label: "TV mati otomatis saat waktu habis" },
  { path: "/artikel/aplikasi-rental-ps", label: "Memilih aplikasi rental PS" },
  { path: "/artikel/kecurangan-karyawan-rental-ps", label: "Mencegah kecurangan karyawan" },
  { path: "/artikel/laporan-keuangan-rental-ps", label: "Laporan keuangan rental PS" },
  { path: "/artikel/stok-snack-rental-ps", label: "Stok snack tanpa selisih" },
  { path: "/artikel/promosi-rental-ps", label: "Ide promosi rental PS" },
];

/** Halaman yang diaudit tombol "Audit situs" (selain URL dari sitemap). */
export const AUDIT_DEFAULT_PATHS = ["/", "/harga", "/fitur", "/kontrol-tv-otomatis", "/billing-rental-ps", "/aplikasi-rental-ps", "/blog"];

/** Aturan konten yang dipegang setiap prompt — sejalan dengan CLAUDE.md (materi publik). */
export const CONTENT_RULES = `
ATURAN WAJIB:
- Hanya pakai fakta produk dari LEMBAR FAKTA. Jangan mengarang fitur, angka statistik, testimoni, nama pelanggan, atau penghargaan.
- Jangan menyebut, membandingkan, atau menjelekkan merek/aplikasi pesaing.
- Angka contoh (modal, tarif, biaya) wajib ditandai jelas sebagai contoh/ilustrasi, bukan data pasti.
- Tulis untuk pemilik rental PS di Indonesia: bahasa sehari-hari yang rapi, kalimat pendek, tanpa jargon teknis berlebihan.
- Jawab pencarian pembaca lebih dulu; promosi NEXBILL secukupnya di akhir atau bila relevan.
- Tanpa keyword stuffing; sebut keyword utama secara alami.
- Tautan internal hanya dari DAFTAR TAUTAN, format markdown [teks](/path).
`.trim();
