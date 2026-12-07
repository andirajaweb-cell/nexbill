/**
 * Perintah dari dashboard ke aplikasi NEXBILL TV (2026-12-07) — supaya kasir tidak perlu
 * mengarahkan remote ke TV saat online. Disimpan TANPA migrasi di kolom JSON tv_screens.tv_info
 * dengan kunci `nexbillCommand` (kunci lain — nexbillApp, deviceId, info Relay Agent — dipertahankan).
 *
 * Alur: dashboard menulis perintah → /api/tv/state menyertakannya selama ≤10 menit → aplikasi
 * menjalankannya SEKALI (ingat id terakhir) lalu mengirim ?ack=<id> di polling berikutnya → server
 * menghapusnya. Sesi rental (mulai/tambah/jeda/akhiri) TIDAK lewat sini: itu sudah otomatis karena
 * TV mengikuti status sesi di server. Murni, diuji di remote-command.test.ts.
 */

export const TV_COMMAND_KINDS = ["staffUnlock", "lock", "refresh"] as const;
export type TvCommandKind = (typeof TV_COMMAND_KINDS)[number];

export interface TvCommand {
  id: string;
  kind: TvCommandKind;
  /** Hanya staffUnlock: lama layar game dibuka untuk staf (menit). */
  minutes: number | null;
  issuedAt: string;
  byName: string | null;
}

/** Perintah yang tidak diambil TV dalam waktu ini dianggap kedaluwarsa (TV mati/offline). */
export const TV_COMMAND_TTL_MS = 10 * 60_000;
export const STAFF_UNLOCK_MINUTES = [5, 10, 15, 30] as const;

function parse(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function isTvCommandKind(v: unknown): v is TvCommandKind {
  return typeof v === "string" && (TV_COMMAND_KINDS as readonly string[]).includes(v);
}

/** Validasi kiriman dashboard; null = tolak. */
export function sanitizeTvCommandInput(raw: unknown): { kind: TvCommandKind; minutes: number | null } | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!isTvCommandKind(r.kind)) return null;
  if (r.kind !== "staffUnlock") return { kind: r.kind, minutes: null };
  const m = Number(r.minutes);
  if (!(STAFF_UNLOCK_MINUTES as readonly number[]).includes(m)) return null;
  return { kind: "staffUnlock", minutes: m };
}

export function commandOf(rawTvInfo: string | null | undefined, nowMs: number): TvCommand | null {
  const c = parse(rawTvInfo).nexbillCommand;
  if (!c || typeof c !== "object") return null;
  const o = c as Record<string, unknown>;
  if (typeof o.id !== "string" || !o.id || !isTvCommandKind(o.kind) || typeof o.issuedAt !== "string") return null;
  const t = Date.parse(o.issuedAt);
  if (!Number.isFinite(t) || nowMs - t > TV_COMMAND_TTL_MS || t - nowMs > 60_000) return null;
  return {
    id: o.id,
    kind: o.kind,
    minutes: o.kind === "staffUnlock" && typeof o.minutes === "number" ? o.minutes : null,
    issuedAt: o.issuedAt,
    byName: typeof o.byName === "string" ? o.byName : null,
  };
}

/** tv_info dengan perintah baru (menggantikan perintah lama yang belum diambil). */
export function withCommand(rawTvInfo: string | null | undefined, cmd: TvCommand): string {
  return JSON.stringify({ ...parse(rawTvInfo), nexbillCommand: cmd });
}

/** tv_info tanpa perintah bila TV mengonfirmasi id-nya (atau perintahnya sudah kedaluwarsa); null = tidak berubah. */
export function withoutAckedCommand(rawTvInfo: string | null | undefined, ackId: string | null | undefined, nowMs: number): string | null {
  const obj = parse(rawTvInfo);
  if (!("nexbillCommand" in obj)) return null;
  const live = commandOf(rawTvInfo, nowMs);
  if (live && (!ackId || live.id !== ackId)) return null;
  delete obj.nexbillCommand;
  return JSON.stringify(obj);
}

/** Bagian perintah di balasan /api/tv/state (tanpa nama staf). */
export function commandForTv(cmd: TvCommand | null): { id: string; kind: TvCommandKind; minutes: number | null } | null {
  return cmd ? { id: cmd.id, kind: cmd.kind, minutes: cmd.minutes } : null;
}
