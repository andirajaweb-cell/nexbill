/**
 * Google Ads — konversi KUNJUNGAN situs pemasaran nexbill.id (tag dibagikan akun Google Ads
 * nexbillingplaystation@gmail.com, 2026-11-30). MURNI (tanpa DOM/DB) supaya bisa diuji.
 *
 * Sengaja TERPISAH dari merchant/outlet: tag ini hanya dimuat di host nexbill.id / www.nexbill.id
 * dan bukan di halaman milik outlet (booking, lobi, struk, pembayaran, layar TV) maupun aplikasi
 * (dashboard, platform-admin, login/daftar — semuanya di dashboard.nexbill.id). Jadi kunjungan
 * pelanggan sebuah outlet tidak pernah tercatat sebagai konversi iklan NEXBILL.
 *
 * Bisa diganti lewat env tanpa ubah kode; NEXT_PUBLIC_GOOGLE_ADS_ID="off" mematikan tag.
 * (NEXT_PUBLIC_GOOGLE_ADS_CONVERSION lama TIDAK dipakai lagi — lihat ADS_PAGEVIEW_SEND_TO.)
 */
export const ADS_GOOGLE_TAG_ID = (process.env.NEXT_PUBLIC_GOOGLE_ADS_TAG_ID ?? "GTM-TTCLV5JL").trim();
export const ADS_ID = (process.env.NEXT_PUBLIC_GOOGLE_ADS_ID ?? "AW-18587424067").trim();
export const ADS_ENABLED = /^AW-\d+$/.test(ADS_ID);
/** "AW-123/label" yang sah; selain itu (kosong, "off", salah ketik) → null = konversi itu tidak dikirim. */
export function validSendTo(v: string | null | undefined): string | null {
  const s = (v ?? "").trim();
  return /^AW-\d+\/[\w-]+$/.test(s) ? s : null;
}

/**
 * Konversi lain di akun Google Ads (Goals › Conversions). Label tiap aksi diambil dari
 * Google Ads › Goals › Conversions › (aksi) › Tag setup › "Use Google Tag Manager" → Conversion label,
 * lalu diisi ke env (format "AW-18587424067/LABEL"). Kosong = aksi itu tidak dikirim lewat gtag
 * (event dataLayer tetap dikirim, jadi bisa juga dipasang lewat GTM).
 * - Purchase: label dari Tag Assistant (tyr8CJuFw7wdEMOqlp9F).
 * - Submit lead form: label dari Tag Assistant (3urzCJP-pcAdEMOqlp9F) — klik WhatsApp/demo/daftar.
 * - Sign-up (sasaran default akun, dipakai kampanye): isi lewat env.
 */
export const ADS_SIGNUP_SEND_TO = validSendTo(process.env.NEXT_PUBLIC_GOOGLE_ADS_SIGNUP_CONVERSION);
export const ADS_PURCHASE_SEND_TO = validSendTo(process.env.NEXT_PUBLIC_GOOGLE_ADS_PURCHASE_CONVERSION ?? "AW-18587424067/tyr8CJuFw7wdEMOqlp9F");
export const ADS_LEAD_SEND_TO = validSendTo(process.env.NEXT_PUBLIC_GOOGLE_ADS_LEAD_CONVERSION ?? "AW-18587424067/3urzCJP-pcAdEMOqlp9F");

/**
 * Konversi "Page view" (kunjungan halaman pemasaran, sekali per sesi). PERBAIKAN 2026-12-06: label
 * 3urzCJP-pcAdEMOqlp9F yang dulu dipakai di sini ternyata milik aksi "Submit lead form" (dicek di
 * Tag Assistant), sehingga SETIAP kunjungan tercatat sebagai lead dan mengacaukan smart bidding.
 * Kini kunjungan hanya dikirim bila label aksi Page view diisi di env, dan tidak pernah memakai
 * label yang sama dengan Lead/Sign-up/Purchase.
 */
const RAW_PAGEVIEW = validSendTo(process.env.NEXT_PUBLIC_GOOGLE_ADS_PAGEVIEW_CONVERSION);
export const ADS_PAGEVIEW_SEND_TO =
  RAW_PAGEVIEW && ![ADS_LEAD_SEND_TO, ADS_SIGNUP_SEND_TO, ADS_PURCHASE_SEND_TO].includes(RAW_PAGEVIEW) ? RAW_PAGEVIEW : null;
/** Lama: dipakai Platform Admin untuk menampilkan konfigurasi. */
export const ADS_CONVERSION_SEND_TO = ADS_PAGEVIEW_SEND_TO;

/**
 * Host tempat konversi Sign-up & Purchase boleh dikirim: situs pemasaran + dashboard.nexbill.id
 * (pendaftaran & pembayaran langganan terjadi di sana). Cookie klik iklan (_gcl_aw) disimpan di
 * domain induk nexbill.id, jadi terbaca juga di dashboard.nexbill.id.
 */
export const ADS_CONVERSION_HOSTS = new Set(["nexbill.id", "www.nexbill.id", "dashboard.nexbill.id"]);

export function isAdsConversionHost(host: string): boolean {
  return ADS_CONVERSION_HOSTS.has(host.toLowerCase());
}

export type LeadKind = "whatsapp" | "demo" | "signup_start";

/** Jenis "lead" dari tautan yang diklik di halaman pemasaran; null = bukan lead. */
export function leadKindOfHref(href: string | null | undefined): LeadKind | null {
  if (!href) return null;
  const h = href.trim().toLowerCase();
  if (/^https?:\/\/(api\.)?(wa\.me|whatsapp\.com|api\.whatsapp\.com)\//.test(h) || h.startsWith("whatsapp:")) return "whatsapp";
  let path = h;
  try {
    const u = new URL(h, "https://www.nexbill.id");
    if (!isAdsConversionHost(u.hostname)) return null;
    path = u.pathname + u.search;
  } catch {
    return null;
  }
  if (path === "/demo" || path.startsWith("/demo?") || path.startsWith("/login?demo=")) return "demo";
  if (path === "/daftar" || path.startsWith("/daftar?") || path.startsWith("/daftar/")) return "signup_start";
  return null;
}

/** Tagihan (langganan / toko) yang baru lunas dan belum pernah dilaporkan sebagai Purchase. */
export interface PaidInvoiceLike {
  id: string;
  status: string;
  amount: number;
  paidAt?: string | null;
}

export const PURCHASE_REPORT_WINDOW_MS = 72 * 60 * 60 * 1000;

export function invoicesToReport<T extends PaidInvoiceLike>(invoices: readonly T[], seen: ReadonlySet<string>, nowMs: number): T[] {
  return invoices.filter((inv) => {
    if (inv.status !== "paid" || seen.has(inv.id) || !(inv.amount > 0) || !inv.paidAt) return false;
    const t = Date.parse(inv.paidAt);
    return Number.isFinite(t) && nowMs - t >= 0 && nowMs - t <= PURCHASE_REPORT_WINDOW_MS;
  });
}

/** Host situs pemasaran. Host lain (dashboard, localhost, preview Vercel) tidak memuat tag iklan. */
export const MARKETING_HOSTS = new Set(["nexbill.id", "www.nexbill.id"]);

/** Halaman di nexbill.id yang milik outlet/merchant atau aplikasi — tidak dihitung sebagai kunjungan iklan. */
const NON_MARKETING_PREFIXES = [
  "/dashboard",
  "/platform-admin",
  "/login",
  "/daftar",
  "/reset-password",
  "/lupa-password",
  "/verify-email",
  "/berhenti-email",
  "/book", // halaman booking publik milik outlet
  "/u", // profil publik outlet
  "/lobi",
  "/tv",
  "/tvapk",
  "/receipt",
  "/payment",
  "/api",
];

export function isMarketingPage(host: string, pathname: string): boolean {
  if (!MARKETING_HOSTS.has(host.toLowerCase())) return false;
  const p = pathname || "/";
  return !NON_MARKETING_PREFIXES.some((x) => p === x || p.startsWith(`${x}/`));
}

/** Kunjungan yang dikirim ke /api/marketing/visit (tanpa IP/identitas pribadi). */
export interface AdsVisitPayload {
  path: string;
  referrerHost: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  /** Datang dari klik iklan Google (ada parameter gclid/gbraid/wbraid). */
  fromAds: boolean;
  /** Pengunjung menerima cookie (Consent Mode granted) saat konversi dikirim. */
  consent: boolean;
  device: "mobile" | "desktop";
}

const clip = (v: unknown, n: number): string | null => {
  if (typeof v !== "string") return null;
  const s = v.trim().slice(0, n);
  return s ? s : null;
};

/** Validasi & potong isi kiriman publik; null = tolak. */
export function sanitizeAdsVisit(raw: unknown): AdsVisitPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const path = clip(r.path, 200);
  if (!path || !path.startsWith("/")) return null;
  return {
    path: path.split("?")[0].split("#")[0],
    referrerHost: clip(r.referrerHost, 120),
    utmSource: clip(r.utmSource, 80),
    utmMedium: clip(r.utmMedium, 80),
    utmCampaign: clip(r.utmCampaign, 120),
    fromAds: r.fromAds === true,
    consent: r.consent === true,
    device: r.device === "mobile" ? "mobile" : "desktop",
  };
}

/** Crawler/alat uji tidak dihitung. */
export function isBotUserAgent(ua: string | null | undefined): boolean {
  return !ua || /bot|crawl|spider|slurp|lighthouse|headless|preview|facebookexternalhit|whatsapp/i.test(ua);
}
