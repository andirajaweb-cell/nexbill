import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { activitySyncState } from "@/db/schema";
import {
  buildCapiEvent,
  CAPI_ENDPOINT,
  CHATGPT_ADS_SETTINGS_KEY,
  CHATGPT_ADS_STATUS_KEY,
  conversionData,
  CONSENT_RE,
  cookieValue,
  DEFAULT_CHATGPT_ADS_SETTINGS,
  INTEGRATION_SOURCE,
  normalizeChatgptAdsSettings,
  paidEventId,
  signupEventId,
  type ChatgptAdsSettings,
  type ChatgptEventType,
} from "./chatgpt-ads";

/** Sisi server ChatGPT Ads: pengaturan Platform Admin + pengiriman Conversions API. */

const CACHE_MS = 60_000;
let cached: { at: number; value: ChatgptAdsSettings } | null = null;

export async function loadChatgptAdsSettings(opts: { fresh?: boolean } = {}): Promise<ChatgptAdsSettings> {
  if (!opts.fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  try {
    const [row] = await db.select({ payload: activitySyncState.payload }).from(activitySyncState).where(eq(activitySyncState.key, CHATGPT_ADS_SETTINGS_KEY)).limit(1);
    const value = row?.payload ? normalizeChatgptAdsSettings(JSON.parse(row.payload)) : DEFAULT_CHATGPT_ADS_SETTINGS;
    cached = { at: Date.now(), value };
    return value;
  } catch {
    return DEFAULT_CHATGPT_ADS_SETTINGS;
  }
}

async function writeState(key: string, value: unknown) {
  const now = new Date().toISOString();
  const payload = JSON.stringify(value);
  await db
    .insert(activitySyncState)
    .values({ key, payload, lastSuccessAt: now, lastAttemptAt: now, updatedAt: now })
    .onConflictDoUpdate({ target: activitySyncState.key, set: { payload, lastSuccessAt: now, lastAttemptAt: now, updatedAt: now } });
}

export async function saveChatgptAdsSettings(input: unknown, updatedBy: string): Promise<ChatgptAdsSettings> {
  const value = { ...normalizeChatgptAdsSettings(input), updatedAt: new Date().toISOString(), updatedBy };
  await writeState(CHATGPT_ADS_SETTINGS_KEY, value);
  cached = { at: Date.now(), value };
  return value;
}

/** Kunci Conversions API hanya dari env (Vercel) — tidak pernah dari database atau kode. */
export function capiKeyConfigured(): boolean {
  return !!process.env.OPENAI_ADS_CAPI_KEY?.trim();
}

export interface CapiStatus {
  lastAt?: string;
  lastOk?: boolean;
  lastStatus?: number;
  lastError?: string;
  lastEventId?: string;
  lastEventType?: string;
  sent: number;
  failed: number;
}

async function loadStatus(): Promise<CapiStatus> {
  try {
    const [row] = await db.select({ payload: activitySyncState.payload }).from(activitySyncState).where(eq(activitySyncState.key, CHATGPT_ADS_STATUS_KEY)).limit(1);
    const s = row?.payload ? (JSON.parse(row.payload) as Partial<CapiStatus>) : {};
    return { sent: Number(s.sent) || 0, failed: Number(s.failed) || 0, ...s } as CapiStatus;
  } catch {
    return { sent: 0, failed: 0 };
  }
}
export const loadChatgptCapiStatus = loadStatus;

/**
 * Kirim satu event ke Conversions API. Tidak pernah melempar error (pendaftaran/pembayaran tidak
 * boleh gagal karena iklan) — hasilnya dicatat untuk Platform Admin.
 */
export async function sendChatgptEvent(
  event: ReturnType<typeof buildCapiEvent>,
  opts: { validateOnly?: boolean; pixelId?: string } = {}
): Promise<{ ok: boolean; status?: number; error?: string }> {
  const key = process.env.OPENAI_ADS_CAPI_KEY?.trim();
  if (!key) return { ok: false, error: "OPENAI_ADS_CAPI_KEY belum diisi di env." };
  const settings = await loadChatgptAdsSettings();
  const pixelId = opts.pixelId ?? settings.pixelId;
  let result: { ok: boolean; status?: number; error?: string };
  try {
    const res = await fetch(`${CAPI_ENDPOINT}?pid=${encodeURIComponent(pixelId)}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ validate_only: !!opts.validateOnly, integration_source: INTEGRATION_SOURCE, events: [event] }),
      signal: AbortSignal.timeout(6000),
    });
    const text = res.ok ? "" : (await res.text().catch(() => "")).slice(0, 300);
    result = res.ok ? { ok: true, status: res.status } : { ok: false, status: res.status, error: text || res.statusText };
  } catch (err) {
    result = { ok: false, error: err instanceof Error ? err.message.slice(0, 300) : "gagal terhubung" };
  }
  try {
    const s = await loadStatus();
    await writeState(CHATGPT_ADS_STATUS_KEY, {
      ...s,
      lastAt: new Date().toISOString(),
      lastOk: result.ok,
      lastStatus: result.status,
      lastError: result.ok ? undefined : result.error,
      lastEventId: event.id,
      lastEventType: `${event.type}${opts.validateOnly ? " (uji)" : ""}`,
      sent: s.sent + (result.ok && !opts.validateOnly ? 1 : 0),
      failed: s.failed + (result.ok ? 0 : 1),
    });
  } catch {
    // status hanya informasi
  }
  return result;
}

const sha256 = (v: string) => createHash("sha256").update(v.trim(), "utf8").digest("hex");

/**
 * Konversi pendaftaran outlet baru (api/onboarding/register). Pengenal browser (oppref, obref,
 * IP, user agent) hanya diteruskan bila pengunjung menyetujui cookie.
 */
export async function reportSignupConversion(input: { outletId: string; cookieHeader: string | null; ip: string | null; userAgent: string | null; sourceUrl: string }) {
  const s = await loadChatgptAdsSettings();
  if (!s.capiEnabled || s.signupEvent === "off" || !capiKeyConfigured()) return;
  const consent = CONSENT_RE.test(input.cookieHeader ?? "");
  const type = s.signupEvent as ChatgptEventType;
  await sendChatgptEvent(
    buildCapiEvent({
      id: signupEventId(input.outletId),
      type,
      timestampMs: Date.now(),
      sourceUrl: input.sourceUrl,
      data: conversionData(type, { planId: "trial" }),
      oppref: consent ? cookieValue(input.cookieHeader, "__oppref") : null,
      user: {
        externalIdSha256: sha256(input.outletId),
        ...(consent ? { obref: cookieValue(input.cookieHeader, "__obref"), ipAddress: input.ip, userAgent: input.userAgent } : {}),
      },
    })
  );
}

/** Konversi tagihan langganan yang lunas (confirmInvoicePayment). */
export async function reportPaidConversion(input: { invoiceId: string; outletId: string; amount: number; planId?: string | null }) {
  const s = await loadChatgptAdsSettings();
  if (!s.capiEnabled || s.paidEvent === "off" || !capiKeyConfigured()) return;
  const type = s.paidEvent as ChatgptEventType;
  await sendChatgptEvent(
    buildCapiEvent({
      id: paidEventId(input.invoiceId),
      type,
      timestampMs: Date.now(),
      sourceUrl: "https://dashboard.nexbill.id/dashboard/billing",
      data: conversionData(type, { amountIdr: input.amount, planId: input.planId ?? undefined }),
      user: { externalIdSha256: sha256(input.outletId) },
    })
  );
}
