/**
 * ChatGPT Ads (OpenAI Ads Manager) — MURNI, diuji di chatgpt-ads.test.ts. Dua lapis pengukuran
 * (https://developers.openai.com/ads/measurement-pixel & /ads/conversions-api):
 *  - Pixel `oaiq` di browser: dimuat di halaman pemasaran nexbill.id, halaman Daftar, dan Tagihan
 *    — hanya setelah pengunjung menyetujui cookie (nb_cookie_consent=accepted).
 *  - Conversions API dari server: konversi yang sama dikirim dengan `id` = `event_id` pixel, jadi
 *    OpenAI mendedupnya (Pixel ID + nama event + id) dan tidak terhitung dua kali.
 *
 * Diatur dari Platform Admin › ChatGPT Ads (disimpan di activity_sync_state, tanpa migrasi).
 * Kunci Conversions API TIDAK pernah disimpan di database/kode — hanya env OPENAI_ADS_CAPI_KEY.
 */

export const CHATGPT_ADS_SETTINGS_KEY = "platform:chatgpt_ads_settings";
export const CHATGPT_ADS_STATUS_KEY = "platform:chatgpt_ads_status";
/** Pixel ID data source "Nexbill" di Ads Manager (2026-12-17). Bisa diganti di Platform Admin. */
export const DEFAULT_PIXEL_ID = "8ezn5BJw7SXKQAGZs6ra9D";
export const PIXEL_SDK_URL = "https://bzrcdn.openai.com/sdk/oaiq.min.js";
export const CAPI_ENDPOINT = "https://bzr.openai.com/v1/events";
export const INTEGRATION_SOURCE = "nexbill";

export const SIGNUP_EVENTS = ["subscription_created", "trial_started", "registration_completed", "off"] as const;
export const PAID_EVENTS = ["subscription_created", "order_created", "off"] as const;
export type SignupEvent = (typeof SIGNUP_EVENTS)[number];
export type PaidEvent = (typeof PAID_EVENTS)[number];
export type ChatgptEventType = Exclude<SignupEvent | PaidEvent, "off">;

export interface ChatgptAdsSettings {
  pixelEnabled: boolean;
  pixelId: string;
  /** Mode debug pixel (log di konsol browser) — matikan setelah pemasangan dicek. */
  debug: boolean;
  capiEnabled: boolean;
  /** Konversi saat outlet baru mendaftar (trial 30 hari). */
  signupEvent: SignupEvent;
  /** Konversi saat tagihan langganan dibayar. */
  paidEvent: PaidEvent;
  updatedAt?: string;
  updatedBy?: string;
}

export const DEFAULT_CHATGPT_ADS_SETTINGS: ChatgptAdsSettings = {
  pixelEnabled: true,
  pixelId: DEFAULT_PIXEL_ID,
  debug: false,
  capiEnabled: true,
  signupEvent: "subscription_created",
  paidEvent: "off",
};

export function isValidPixelId(v: unknown): v is string {
  return typeof v === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(v);
}

export function normalizeChatgptAdsSettings(raw: unknown): ChatgptAdsSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_CHATGPT_ADS_SETTINGS;
  const bool = (k: keyof ChatgptAdsSettings) => (typeof r[k] === "boolean" ? (r[k] as boolean) : (d[k] as boolean));
  const out: ChatgptAdsSettings = {
    pixelEnabled: bool("pixelEnabled"),
    pixelId: isValidPixelId(r.pixelId) ? r.pixelId : d.pixelId,
    debug: bool("debug"),
    capiEnabled: bool("capiEnabled"),
    signupEvent: (SIGNUP_EVENTS as readonly string[]).includes(r.signupEvent as string) ? (r.signupEvent as SignupEvent) : d.signupEvent,
    paidEvent: (PAID_EVENTS as readonly string[]).includes(r.paidEvent as string) ? (r.paidEvent as PaidEvent) : d.paidEvent,
  };
  if (typeof r.updatedAt === "string") out.updatedAt = r.updatedAt;
  if (typeof r.updatedBy === "string") out.updatedBy = r.updatedBy;
  return out;
}

/** Bentuk data (`data.type`) yang diwajibkan tiap event (Supported Events). */
export function dataTypeFor(event: ChatgptEventType): "plan_enrollment" | "customer_action" | "contents" {
  if (event === "subscription_created" || event === "trial_started") return "plan_enrollment";
  if (event === "registration_completed") return "customer_action";
  return "contents";
}

/** ID konversi yang sama dipakai pixel (event_id) dan Conversions API (id) → dedup. */
export const signupEventId = (outletId: string) => `signup_${outletId}`;
export const paidEventId = (invoiceId: string) => `inv_${invoiceId}`;

/** Rupiah → minor unit ISO 4217 (IDR berdesimal 2: Rp1 = 100). */
export const idrMinor = (rupiah: number) => Math.round(rupiah * 100);

export interface ConversionEventData {
  type: "plan_enrollment" | "customer_action" | "contents";
  amount?: number;
  currency?: string;
  plan_id?: string;
}

export function conversionData(event: ChatgptEventType, opts: { amountIdr?: number; planId?: string } = {}): ConversionEventData {
  const type = dataTypeFor(event);
  const data: ConversionEventData = { type };
  if (opts.amountIdr && opts.amountIdr > 0) {
    data.amount = idrMinor(opts.amountIdr);
    data.currency = "IDR";
  }
  if (opts.planId && type === "plan_enrollment") data.plan_id = opts.planId.slice(0, 100);
  return data;
}

export interface CapiUserInput {
  obref?: string | null;
  externalIdSha256?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/** Satu event Conversions API. Pengenal hanya diisi bila tersedia (dan sudah disetujui pengguna). */
export function buildCapiEvent(input: {
  id: string;
  type: ChatgptEventType;
  timestampMs: number;
  sourceUrl: string;
  data: ConversionEventData;
  oppref?: string | null;
  user?: CapiUserInput;
}) {
  const user: Record<string, unknown> = {};
  if (input.user?.obref) user.obref = input.user.obref;
  if (input.user?.externalIdSha256) user.external_ids_sha256 = [input.user.externalIdSha256];
  if (input.user?.ipAddress) user.ip_address = input.user.ipAddress;
  if (input.user?.userAgent) user.user_agent = input.user.userAgent.slice(0, 512);
  return {
    id: input.id,
    type: input.type,
    timestamp_ms: Math.round(input.timestampMs),
    ...(input.oppref ? { oppref: input.oppref } : {}),
    source_url: input.sourceUrl,
    action_source: "web" as const,
    ...(Object.keys(user).length ? { user } : {}),
    data: input.data,
  };
}

/** Nilai cookie dari header Cookie (mis. __oppref / __obref yang ditulis pixel). */
export function cookieValue(cookieHeader: string | null | undefined, name: string): string | null {
  for (const part of (cookieHeader ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) {
      const v = part.slice(i + 1).trim();
      try {
        return v ? decodeURIComponent(v) : null;
      } catch {
        return v || null;
      }
    }
  }
  return null;
}

export const CONSENT_RE = /(?:^|;\s*)nb_cookie_consent=accepted(?:;|$)/;
