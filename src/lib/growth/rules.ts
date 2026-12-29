import { CHANNEL_LABEL, CHANNELS, touchFrom, type Channel } from "@/lib/analytics/attribution";
import type { AdsVisitPayload } from "@/lib/analytics/google-ads";

/** Growth Center (G10, 2026-12-29) — perhitungan MURNI, diuji di rules.test.ts. */

export type GrowthChannel = Channel | "unknown";
export const GROWTH_CHANNELS: GrowthChannel[] = [...CHANNELS, "unknown"];
export const growthChannelLabel = (c: GrowthChannel) => (c === "unknown" ? "Belum diketahui" : CHANNEL_LABEL[c]);

/** Channel yang biayanya bisa diisi manual (Rp per bulan). */
export const SPEND_CHANNELS = ["google_ads", "chatgpt_ads", "paid_other"] as const;
export type SpendChannel = (typeof SPEND_CHANNELS)[number];
export type MonthSpend = Partial<Record<SpendChannel, number>>;

export const isMonth = (v: unknown): v is string => typeof v === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(v);

/** Batas bulan WIB dalam ISO UTC: [start, end). */
export function monthRange(month: string): { start: string; end: string } {
  const [y, m] = month.split("-").map(Number);
  const at = (yy: number, mm: number) => new Date(Date.UTC(yy, mm, 1) - 7 * 3600_000).toISOString();
  return { start: at(y, m - 1), end: at(y, m) };
}

export const currentMonthWib = (nowMs: number) => new Date(nowMs + 7 * 3600_000).toISOString().slice(0, 7);

/* ------------------------------------------------------------ konversi trial → bayar ------------------------------------------------------------ */

/** Satu usaha (outlet pusat; cabang digabung ke pusatnya). */
export interface TrialOutlet {
  id: string;
  createdAt: string;
  status: string;
  trialEndsAt: string | null;
  /** Pernah melunasi tagihan langganan (pusat atau salah satu cabangnya). */
  everPaid: boolean;
  /** Pernah memulai minimal satu sesi rental. */
  activated: boolean;
  channel: Channel | null;
}

export type TrialOutcome = "paid" | "lost" | "running" | "excluded";

export function trialOutcome(o: TrialOutlet, nowIso: string): TrialOutcome {
  if (o.everPaid) return "paid";
  if (o.status === "free_forever") return "excluded"; // diberi gratis — bukan keputusan membeli
  if (["trial_expired", "suspended", "cancelled"].includes(o.status)) return "lost";
  // "active"/"grace" tanpa tagihan lunas = diaktifkan manual oleh admin.
  if (o.status === "active" || o.status === "grace") return "excluded";
  return o.trialEndsAt && o.trialEndsAt <= nowIso ? "lost" : "running";
}

export interface TrialConversion {
  total: number;
  paid: number;
  lost: number;
  running: number;
  /** % bayar dari trial yang SUDAH ada keputusannya; null bila belum ada. Trial berjalan tidak dihitung. */
  rate: number | null;
}

export function trialConversion(outlets: readonly TrialOutlet[], nowIso: string): TrialConversion {
  const n = { paid: 0, lost: 0, running: 0, excluded: 0 };
  for (const o of outlets) n[trialOutcome(o, nowIso)]++;
  const decided = n.paid + n.lost;
  return { total: n.paid + n.lost + n.running, paid: n.paid, lost: n.lost, running: n.running, rate: decided ? Math.round((n.paid / decided) * 1000) / 10 : null };
}

/* ------------------------------------------------------------ per channel ------------------------------------------------------------ */

export function channelOfVisit(v: Partial<AdsVisitPayload>): GrowthChannel {
  const q = new URLSearchParams();
  if (v.fromAds) q.set("gclid", "1");
  if (v.utmSource) q.set("utm_source", v.utmSource);
  if (v.utmMedium) q.set("utm_medium", v.utmMedium);
  return touchFrom({ search: q.toString(), referrerHost: v.referrerHost ?? null, path: v.path ?? "/", now: "" })?.channel ?? "unknown";
}

export interface GrowthRow {
  channel: GrowthChannel;
  label: string;
  visitors: number;
  leads: number;
  trials: number;
  activated: number;
  paid: number;
  running: number;
  spend: number | null;
  costPerTrial: number | null;
  costPerPaid: number | null;
}

export interface GrowthInput {
  visits: GrowthChannel[];
  leads: { channel: GrowthChannel; signedUp: boolean }[];
  /** Usaha yang mendaftar di bulan ini. */
  outlets: TrialOutlet[];
  spend: MonthSpend;
  nowIso: string;
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const per = (cost: number | null, n: number) => (cost && n > 0 ? Math.round(cost / n) : null);

export function buildGrowth(i: GrowthInput) {
  const outlets = i.outlets.filter((o) => trialOutcome(o, i.nowIso) !== "excluded");
  const make = (visitors: number, leads: GrowthInput["leads"], os: TrialOutlet[], spend: number | null) => {
    const conv = trialConversion(os, i.nowIso);
    return { visitors, leads: leads.length, trials: conv.total, activated: os.filter((o) => o.activated).length, paid: conv.paid, running: conv.running, spend, costPerTrial: per(spend, conv.total), costPerPaid: per(spend, conv.paid) };
  };
  const rows: GrowthRow[] = GROWTH_CHANNELS.map((channel) => ({
    channel,
    label: growthChannelLabel(channel),
    ...make(
      i.visits.filter((c) => c === channel).length,
      i.leads.filter((l) => l.channel === channel),
      outlets.filter((o) => (o.channel ?? "unknown") === channel),
      i.spend[channel as SpendChannel] ?? null
    ),
  })).filter((r) => r.visitors || r.leads || r.trials || r.spend);
  rows.sort((a, b) => b.paid - a.paid || b.trials - a.trials || b.visitors - a.visitors);

  const totalSpend = SPEND_CHANNELS.reduce((s, c) => s + (i.spend[c] ?? 0), 0) || null;
  const total = make(i.visits.length, i.leads, outlets, totalSpend);
  const lost = outlets.filter((o) => trialOutcome(o, i.nowIso) === "lost");
  return {
    rows,
    total,
    rates: {
      visitorToLead: pct(total.leads, total.visitors),
      leadToTrial: pct(i.leads.filter((l) => l.signedUp).length, i.leads.length),
      trialToActive: pct(total.activated, total.trials),
      trialToPaid: trialConversion(outlets, i.nowIso).rate,
    },
    lost: { total: lost.length, neverStarted: lost.filter((o) => !o.activated).length, usedThenLeft: lost.filter((o) => o.activated).length },
  };
}

export function parseSpend(raw: unknown): MonthSpend | { error: string } {
  const out: MonthSpend = {};
  for (const c of SPEND_CHANNELS) {
    const v = (raw as Record<string, unknown> | null)?.[c];
    if (v === undefined || v === null || v === "") continue;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 1e10) return { error: "Biaya iklan harus angka rupiah yang valid." };
    if (n > 0) out[c] = Math.round(n);
  }
  return out;
}
