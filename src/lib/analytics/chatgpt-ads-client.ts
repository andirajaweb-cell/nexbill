"use client";
import { CONSENT_RE, conversionData, paidEventId, PIXEL_SDK_URL, signupEventId, type ChatgptEventType, type PaidEvent, type SignupEvent } from "./chatgpt-ads";

/**
 * Pixel ChatGPT Ads di browser (lib/analytics/chatgpt-ads.ts). Konfigurasi diambil dari
 * /api/marketing/chatgpt-ads (diatur di Platform Admin). Tidak memuat apa pun tanpa persetujuan
 * cookie. Konversi memakai event_id yang sama dengan Conversions API di server → tidak dobel.
 */

export interface ChatgptAdsPublicConfig {
  pixelEnabled: boolean;
  pixelId: string;
  debug: boolean;
  signupEvent: SignupEvent;
  paidEvent: PaidEvent;
}

type OaiqWindow = Window & { oaiq?: ((...args: unknown[]) => void) & { q?: unknown[] } };

let configPromise: Promise<ChatgptAdsPublicConfig | null> | null = null;

export function loadChatgptAdsConfig(): Promise<ChatgptAdsPublicConfig | null> {
  if (!configPromise) {
    configPromise = fetch("/api/marketing/chatgpt-ads")
      .then((r) => (r.ok ? (r.json() as Promise<ChatgptAdsPublicConfig>) : null))
      .catch(() => null);
  }
  return configPromise;
}

export function hasConsent(): boolean {
  return typeof document !== "undefined" && CONSENT_RE.test(document.cookie);
}

/** Setara skrip "Setup code" dari Ads Manager (oaiq + init), dibuat lewat DOM. */
export function ensureChatgptPixel(cfg: ChatgptAdsPublicConfig): OaiqWindow | null {
  if (typeof window === "undefined" || !cfg.pixelEnabled || !cfg.pixelId || !hasConsent()) return null;
  const w = window as OaiqWindow;
  if (!w.oaiq) {
    const q = function (...args: unknown[]) {
      q.q.push(args);
    } as ((...args: unknown[]) => void) & { q: unknown[] };
    q.q = [];
    w.oaiq = q;
    const s = document.createElement("script");
    s.async = true;
    s.src = PIXEL_SDK_URL;
    document.head.appendChild(s);
    w.oaiq("init", { pixelId: cfg.pixelId, debug: cfg.debug });
  }
  return w;
}

async function measure(event: ChatgptEventType, data: ReturnType<typeof conversionData>, eventId: string) {
  const cfg = await loadChatgptAdsConfig();
  if (!cfg) return;
  const w = ensureChatgptPixel(cfg);
  w?.oaiq?.("measure", event, data, { event_id: eventId });
}

/** Setelah pendaftaran berhasil (halaman Daftar). */
export async function trackChatgptSignup(outletId: string | null | undefined) {
  if (!outletId) return;
  const cfg = await loadChatgptAdsConfig();
  if (!cfg || cfg.signupEvent === "off") return;
  await measure(cfg.signupEvent, conversionData(cfg.signupEvent, { planId: "trial" }), signupEventId(outletId));
}

/** Tagihan langganan yang baru lunas (halaman Tagihan). */
export async function trackChatgptPaid(invoiceId: string, amount: number) {
  const cfg = await loadChatgptAdsConfig();
  if (!cfg || cfg.paidEvent === "off") return;
  await measure(cfg.paidEvent, conversionData(cfg.paidEvent, { amountIdr: amount }), paidEventId(invoiceId));
}
