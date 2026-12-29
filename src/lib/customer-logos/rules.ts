/**
 * Logo & nama outlet pelanggan aktif di nexbill.id (2026-12-29) — aturan MURNI, diuji di rules.test.ts.
 *
 * Keputusan pemilik NEXBILL: tampil OTOMATIS, bisa dimatikan pemilik outlet. Pengamannya:
 *  - hanya usaha yang membayar langganan (bukan trial, gratis selamanya, atau demo);
 *  - baru tampil NOTICE_DAYS hari setelah pemilik outlet MELIHAT pemberitahuannya di dashboard.
 *    Pemilik yang belum membuka dashboard tidak akan ditampilkan;
 *  - dimatikan pemilik = hilang saat itu juga; langganan berhenti = hilang paling lama 1 jam.
 */
export const NOTICE_DAYS = 14;
/** Di bawah ini bagian logo tidak ditampilkan: satu-dua logo justru terlihat sepi. */
export const MIN_PUBLIC_LOGOS = 3;
export const MAX_PUBLIC_LOGOS = 48;
const DAY = 86400_000;

export interface LogoState {
  /** Pertama kali pemberitahuan tampil di layar pemilik. */
  noticedAt?: string;
  /** Pemilik menutup pemberitahuan (sudah paham). */
  ackAt?: string;
  ownerHidden?: boolean;
  adminHidden?: boolean;
}

/** Satu usaha: outlet pusat beserta cabangnya. */
export interface LogoBusiness {
  id: string;
  name: string;
  logoUrl: string | null;
  paying: boolean;
  state: LogoState;
}

export type LogoStatus = "not_paying" | "owner_hidden" | "admin_hidden" | "no_logo" | "not_noticed" | "waiting" | "live";

export const liveAt = (noticedAt: string) => new Date(Date.parse(noticedAt) + NOTICE_DAYS * DAY).toISOString();

export function safeLogoUrl(url: string | null | undefined): string | null {
  return url && /^https:\/\/[^\s"'<>]+$/.test(url) ? url : null;
}

export function logoStatus(b: Pick<LogoBusiness, "logoUrl" | "paying" | "state">, nowMs: number): LogoStatus {
  if (!b.paying) return "not_paying";
  if (b.state.ownerHidden) return "owner_hidden";
  if (b.state.adminHidden) return "admin_hidden";
  if (!safeLogoUrl(b.logoUrl)) return "no_logo";
  const seen = Date.parse(b.state.noticedAt ?? "");
  if (!Number.isFinite(seen)) return "not_noticed";
  return nowMs >= seen + NOTICE_DAYS * DAY ? "live" : "waiting";
}

export interface PublicLogo {
  name: string;
  logoUrl: string;
}

export function publicLogos(list: readonly LogoBusiness[], nowMs: number): PublicLogo[] {
  const live = list.filter((b) => logoStatus(b, nowMs) === "live").map((b) => ({ name: b.name, logoUrl: safeLogoUrl(b.logoUrl)! }));
  return live.length < MIN_PUBLIC_LOGOS ? [] : live.slice(0, MAX_PUBLIC_LOGOS);
}

export function parseLogoState(payload: string | null | undefined): LogoState {
  try {
    const v = JSON.parse(payload ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}
