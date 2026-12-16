/**
 * Aturan murni koreksi tanggal transaksi (Transaction Center › Detail Transaksi › Koreksi tanggal) —
 * diuji di order-date-rules.test.ts. Input dari layar: "YYYY-MM-DDTHH:mm" jam outlet (WIB, +07:00).
 */

const WIB_OFFSET = "+07:00";

/** "2026-12-15T23:30" (jam WIB) → ISO UTC; null bila formatnya salah. */
export function wibLocalToIso(local: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const ms = Date.parse(`${local}:00${WIB_OFFSET}`);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/** ISO → "YYYY-MM-DDTHH:mm" jam WIB (untuk mengisi input datetime-local). */
export function isoToWibLocal(iso: string): string {
  return new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 16);
}

export type DateCorrectionCheck = { ok: true; deltaMs: number } | { ok: false; error: string };

/**
 * Pergeseran tanggal transaksi: tidak boleh ke masa depan, tidak sebelum 2020, dan harus benar-benar
 * berubah (≥ 1 menit). deltaMs dipakai untuk menggeser jam sesi rental & baris kartu stok order itu.
 */
export function checkDateCorrection(oldIso: string, newIso: string, nowMs: number): DateCorrectionCheck {
  const oldMs = Date.parse(oldIso);
  const newMs = Date.parse(newIso);
  if (!Number.isFinite(oldMs) || !Number.isFinite(newMs)) return { ok: false, error: "Tanggal tidak valid." };
  if (newMs > nowMs + 60_000) return { ok: false, error: "Tanggal transaksi tidak boleh di masa depan." };
  if (newMs < Date.parse("2020-01-01T00:00:00Z")) return { ok: false, error: "Tanggal transaksi terlalu lama." };
  const deltaMs = newMs - oldMs;
  if (Math.abs(deltaMs) < 60_000) return { ok: false, error: "Tanggal baru sama dengan tanggal sekarang." };
  return { ok: true, deltaMs };
}

/** Geser satu waktu ISO sebesar deltaMs (null tetap null). */
export function shiftIso(iso: string | null, deltaMs: number): string | null {
  if (!iso) return iso;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? new Date(ms + deltaMs).toISOString() : iso;
}
