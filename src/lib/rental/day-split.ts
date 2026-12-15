/**
 * Sesi rental yang melewati tengah malam (2026-12-15) — MURNI, diuji di day-split.test.ts.
 *
 * Contoh: mulai 14 Des 23.30, selesai 15 Des 01.00 (90 menit, Rp9.000) → 30 menit (1/3, Rp3.000)
 * milik 14 Des dan 60 menit (2/3, Rp6.000) milik 15 Des. Pembagian memakai durasi jam dinding sesi
 * per tanggal WIB; jeda (pause) hanya tersimpan sebagai total, jadi dianggap tersebar merata — porsi
 * tagihan per tanggal sama dengan porsi waktunya.
 *
 * Dipakai oleh: jurnal penjualan (postSalesJournal → jurnal pemindahan pendapatan ke tanggal
 * sebelumnya), Transaction Center (penyesuaian lintas hari pada ringkasan), dan Laporan Rental.
 * Transaksi/struknya tetap SATU, tercatat di hari sesi selesai (Business Date); hanya pendapatan
 * rental (tagihan sewa + aksesori per jam) yang dibagi. F&B, diskon, pajak, service tetap di hari selesai.
 */

const WIB_MS = 7 * 3600_000;
const DAY_MS = 24 * 3600_000;

/** "YYYY-MM-DD" (WIB) dari epoch ms. */
export function wibDay(ms: number): string {
  return new Date(ms + WIB_MS).toISOString().slice(0, 10);
}

/** Awal hari WIB (epoch ms) yang memuat `ms`. */
function wibDayStart(ms: number): number {
  return Math.floor((ms + WIB_MS) / DAY_MS) * DAY_MS - WIB_MS;
}

/** Detik terakhir tanggal WIB "YYYY-MM-DD" sebagai ISO (untuk tanggal jurnal hari itu). */
export function wibDayEndIso(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) - WIB_MS + DAY_MS - 1).toISOString();
}

export interface DayPart {
  day: string;
  /** Durasi jam dinding sesi pada tanggal itu (ms). */
  ms: number;
}

/** Potong interval [start, end) per tanggal WIB. Interval kosong/terbalik → []. */
export function splitIntervalByDay(startIso: string, endIso: string): DayPart[] {
  const s = Date.parse(startIso);
  const e = Date.parse(endIso);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return [];
  const out: DayPart[] = [];
  let cur = s;
  while (cur < e) {
    const next = Math.min(e, wibDayStart(cur) + DAY_MS);
    out.push({ day: wibDay(cur), ms: next - cur });
    cur = next;
  }
  return out;
}

/** Bagi `amount` (rupiah) sesuai porsi waktu; dibulatkan ke rupiah, sisa pembulatan masuk tanggal terakhir. */
export function allocateByDay(amount: number, parts: DayPart[]): { day: string; amount: number }[] {
  const total = parts.reduce((s, p) => s + p.ms, 0);
  if (!parts.length || total <= 0) return [];
  let used = 0;
  return parts.map((p, i) => {
    const a = i === parts.length - 1 ? Math.round((amount - used) * 100) / 100 : Math.round((amount * p.ms) / total);
    used += a;
    return { day: p.day, amount: a };
  });
}

/** Porsi waktu interval [start, end) yang jatuh di dalam [from, to] (0..1). */
export function overlapShare(startIso: string, endIso: string, fromIso?: string, toIso?: string): number {
  const s = Date.parse(startIso);
  const e = Date.parse(endIso);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return 1;
  const f = fromIso ? Date.parse(fromIso) : -Infinity;
  const t = toIso ? Date.parse(toIso) + 1 : Infinity; // `to` inklusif sampai milidetik terakhirnya
  const ov = Math.max(0, Math.min(e, t) - Math.max(s, f));
  return ov / (e - s);
}

/** Menit tagihan (tanpa jeda) yang jatuh di dalam [from, to] — jeda dianggap tersebar merata. */
export function billedMinutesInRange(startIso: string, endIso: string, pauseMs: number, fromIso?: string, toIso?: string): number {
  const s = Date.parse(startIso);
  const e = Date.parse(endIso);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return 0;
  const billed = Math.max(0, e - s - Math.max(0, pauseMs || 0));
  return (billed * overlapShare(startIso, endIso, fromIso, toIso)) / 60000;
}

/** Sesi melewati pergantian tanggal WIB? */
export function crossesMidnight(startIso: string, endIso: string): boolean {
  return splitIntervalByDay(startIso, endIso).length > 1;
}
