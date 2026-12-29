/**
 * Asal pendaftar (2026-12-29, G1): dari mana pengunjung datang sebelum mendaftar trial — iklan,
 * pencarian, media sosial, artikel, atau referral. MURNI (tanpa DOM/DB), diuji di attribution.test.ts.
 *
 * Alur: situs nexbill.id (components/analytics/AttributionCapture.tsx) mencatat sentuhan pertama &
 * terakhir → dibawa ke dashboard.nexbill.id/daftar lewat cookie `nb_attr` (HANYA bila pengunjung
 * menyetujui cookie) atau parameter `nb_src` di tautan daftar (tanpa menyimpan apa pun di perangkat)
 * → /api/onboarding/register menyimpannya di outlets.onboardingProfile.attribution.
 *
 * Tidak pernah menyimpan ID klik (gclid dkk.), IP, atau pengenal pribadi — hanya channel & kampanye.
 */
export const ATTR_COOKIE = "nb_attr";
export const ATTR_PARAM = "nb_src";
export const ATTR_COOKIE_DAYS = 90;

export const CHANNELS = ["google_ads", "chatgpt_ads", "paid_other", "referral", "organic_search", "ai_assistant", "social", "campaign", "other_site", "direct"] as const;
export type Channel = (typeof CHANNELS)[number];

export const CHANNEL_LABEL: Record<Channel, string> = {
  google_ads: "Google Ads",
  chatgpt_ads: "ChatGPT Ads",
  paid_other: "Iklan lain",
  referral: "Referral",
  organic_search: "Pencarian (SEO)",
  ai_assistant: "Asisten AI",
  social: "Media sosial",
  campaign: "Tautan kampanye",
  other_site: "Situs lain",
  direct: "Langsung",
};

export interface Touch {
  channel: Channel;
  source: string | null;
  campaign: string | null;
  /** Halaman pertama yang dibuka, tanpa query (mis. /artikel/billing-ps). */
  landing: string;
  at: string;
}

export interface Attribution {
  first: Touch;
  last: Touch;
}

const clip = (v: unknown, n: number): string | null => {
  if (typeof v !== "string") return null;
  const s = v.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);
  return s || null;
};

const hostIs = (host: string, ...domains: string[]) => domains.some((d) => host === d || host.endsWith(`.${d}`));
const OWN = ["nexbill.id"];
// Hanya host mesin pencari — bukan mail.google.com, accounts.google.com, dst.
const SEARCH_RE = /^(www\.|m\.|([a-z]{2}\.)?search\.)?(google|bing|yahoo|duckduckgo|yandex|ecosia|baidu)\.[a-z.]+$|googlequicksearchbox$/;

/**
 * Sentuhan dari satu pembukaan halaman. null = bukan kedatangan baru (pindah halaman di dalam situs
 * sendiri), supaya sumber asli tidak tertimpa "Langsung".
 */
export function touchFrom(input: { search: string; referrerHost: string | null; path: string; now: string }): Touch | null {
  const q = new URLSearchParams(input.search);
  const utmSource = clip(q.get("utm_source"), 60);
  const medium = (q.get("utm_medium") ?? "").toLowerCase();
  const host = (input.referrerHost ?? "").toLowerCase();
  const src = (utmSource ?? "").toLowerCase();
  const paid = /^(cpc|ppc|paid|paidsearch|paid[_-]?social|ads?|display|sem)$/.test(medium);
  const base = { campaign: clip(q.get("utm_campaign"), 100), landing: clip(input.path.split(/[?#]/)[0], 160) ?? "/", at: input.now };
  const touch = (channel: Channel, source: string | null): Touch => ({ channel, source, ...base });

  if (q.has("gclid") || q.has("gbraid") || q.has("wbraid") || (paid && src === "google")) return touch("google_ads", utmSource ?? "google");
  if (q.has("oppref") || (paid && /chatgpt|openai/.test(src))) return touch("chatgpt_ads", utmSource ?? "chatgpt");
  if (paid) return touch("paid_other", utmSource);
  if (/chatgpt|openai|perplexity|gemini|claude|copilot/.test(src)) return touch("ai_assistant", utmSource);
  if (/^(instagram|ig|facebook|fb|tiktok|youtube|yt|threads|x|twitter|whatsapp|wa|telegram)$/.test(src)) return touch("social", utmSource);
  if (utmSource) return touch("campaign", utmSource);
  if (!host) return touch("direct", null);
  if (hostIs(host, ...OWN)) return null;
  if (hostIs(host, "chatgpt.com", "openai.com", "perplexity.ai", "gemini.google.com", "claude.ai", "copilot.microsoft.com")) return touch("ai_assistant", host);
  if (hostIs(host, "instagram.com", "facebook.com", "fb.com", "tiktok.com", "youtube.com", "youtu.be", "threads.net", "threads.com", "x.com", "twitter.com", "t.co", "whatsapp.com", "wa.me", "t.me", "telegram.org")) return touch("social", host);
  if (SEARCH_RE.test(host)) return touch("organic_search", host.replace(/^www\./, ""));
  return touch("other_site", clip(host, 60));
}

/** Gabung sentuhan baru: yang pertama tetap; "Langsung" tidak menimpa sumber yang sudah diketahui. */
export function mergeTouch(prev: Attribution | null, next: Touch | null): Attribution | null {
  if (!next) return prev;
  if (!prev) return { first: next, last: next };
  if (next.channel === "direct") return prev;
  return { first: prev.first, last: next };
}

export function encodeAttribution(a: Attribution): string {
  const t = (x: Touch) => [x.channel, x.source ?? "", x.campaign ?? "", x.landing, x.at];
  return JSON.stringify(a.first === a.last ? [t(a.first)] : [t(a.first), t(a.last)]);
}

function cleanTouch(raw: unknown): Touch | null {
  if (!Array.isArray(raw)) return null;
  const channel = CHANNELS.find((c) => c === raw[0]);
  const landing = clip(raw[3], 160);
  const at = typeof raw[4] === "string" ? Date.parse(raw[4]) : NaN;
  if (!channel || !landing?.startsWith("/") || !Number.isFinite(at)) return null;
  return { channel, source: clip(raw[1], 60), campaign: clip(raw[2], 100), landing, at: new Date(at).toISOString() };
}

/** Masukan publik (cookie/URL/body) → tervalidasi, atau null. */
export function decodeAttribution(raw: unknown): Attribution | null {
  if (typeof raw !== "string" || !raw || raw.length > 1500) return null;
  try {
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return null;
    const first = cleanTouch(arr[0]);
    if (!first) return null;
    return { first, last: cleanTouch(arr[1]) ?? first };
  } catch {
    return null;
  }
}

/** Nilai yang disimpan di outlets.onboardingProfile.attribution. */
export type SignupAttribution = Partial<Attribution> & { referralCode?: string };

/** Channel yang dihitung untuk pendaftar: referral yang sah menang, lalu sentuhan terakhir. null = tidak diketahui. */
export function signupChannel(a: SignupAttribution | null | undefined): Channel | null {
  if (a?.referralCode) return "referral";
  return a?.last?.channel ?? null;
}

/** Ringkasan satu baris untuk Platform Admin & CRM. */
export function describeSignupSource(a: SignupAttribution | null | undefined): string {
  const channel = signupChannel(a);
  if (!channel) return "Tidak diketahui";
  const parts = [CHANNEL_LABEL[channel]];
  if (channel === "referral") parts.push(`kode ${a!.referralCode}`);
  if (a?.last?.campaign) parts.push(`kampanye ${a.last.campaign}`);
  else if (a?.last?.source && channel !== "referral" && channel !== "google_ads" && channel !== "chatgpt_ads") parts.push(a.last.source);
  if (a?.first) parts.push(`masuk lewat ${a.first.landing}`);
  if (a?.first && a.last && channel !== "referral" && a.first.channel !== a.last.channel) parts.push(`pertama dari ${CHANNEL_LABEL[a.first.channel]}`);
  return parts.join(" · ");
}

/** Baca attribution dari outlets.onboardingProfile (JSON teks; outlet lama tidak punya). */
export function attributionOfProfile(profile: string | null | undefined): SignupAttribution | null {
  if (!profile) return null;
  try {
    const a = (JSON.parse(profile) as { attribution?: SignupAttribution }).attribution;
    return a && typeof a === "object" ? a : null;
  } catch {
    return null;
  }
}
