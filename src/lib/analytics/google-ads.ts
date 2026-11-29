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
 */
export const ADS_GOOGLE_TAG_ID = (process.env.NEXT_PUBLIC_GOOGLE_ADS_TAG_ID ?? "GTM-TTCLV5JL").trim();
export const ADS_ID = (process.env.NEXT_PUBLIC_GOOGLE_ADS_ID ?? "AW-18587424067").trim();
export const ADS_CONVERSION_SEND_TO = (process.env.NEXT_PUBLIC_GOOGLE_ADS_CONVERSION ?? "AW-18587424067/3urzCJP-pcAdEMOqlp9F").trim();
export const ADS_ENABLED = /^AW-\d+$/.test(ADS_ID) && /^AW-\d+\/[\w-]+$/.test(ADS_CONVERSION_SEND_TO);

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
