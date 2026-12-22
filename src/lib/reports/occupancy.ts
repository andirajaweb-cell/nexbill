/**
 * Okupansi seat (laporan PC Gaming) — MURNI, diuji occupancy.test.ts.
 *
 * Okupansi = menit terpakai ÷ menit tersedia, dengan menit tersedia = panjang periode laporan × jumlah
 * seat. Dasarnya 24 jam per hari (NEXBILL belum menyimpan jam buka outlet), jadi angka ini lebih rendah
 * daripada "okupansi jam buka" — label di layar menyebutnya. Bagian periode yang masih di masa depan
 * (mis. "bulan ini" saat baru tanggal 10) tidak dihitung, supaya okupansi tidak tampak anjlok.
 */

export function periodMinutes(from: string | undefined, to: string | undefined, nowMs: number): number | null {
  if (!from || !to) return null;
  const start = Date.parse(from);
  const end = Math.min(Date.parse(to), nowMs);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  return (end - start) / 60000;
}

/** Persen 0–100 dengan satu desimal, atau null bila periode tidak diketahui. */
export function occupancyPct(usedMinutes: number, availableMinutes: number | null): number | null {
  if (!availableMinutes || availableMinutes <= 0) return null;
  return Math.min(100, Math.round((Math.max(0, usedMinutes) / availableMinutes) * 1000) / 10);
}

export interface ZoneRowInput {
  zone: string | null;
  revenue: number;
  totalMinutes: number;
  sessionsCount: number;
}

export interface ZoneSummary {
  zone: string | null;
  seats: number;
  revenue: number;
  sessionsCount: number;
  totalMinutes: number;
  occupancyPct: number | null;
  revenuePerSeat: number;
}

/** Ringkasan per zona (null = tanpa zona, ditaruh paling akhir). */
export function summarizeZones(rows: ZoneRowInput[], periodMin: number | null): ZoneSummary[] {
  const map = new Map<string | null, { seats: number; revenue: number; sessionsCount: number; totalMinutes: number }>();
  for (const r of rows) {
    const k = r.zone && r.zone.trim() ? r.zone.trim() : null;
    const cur = map.get(k) ?? { seats: 0, revenue: 0, sessionsCount: 0, totalMinutes: 0 };
    cur.seats += 1;
    cur.revenue += r.revenue;
    cur.sessionsCount += r.sessionsCount;
    cur.totalMinutes += r.totalMinutes;
    map.set(k, cur);
  }
  return [...map.entries()]
    .map(([zone, v]) => ({
      zone,
      seats: v.seats,
      revenue: Math.round(v.revenue * 100) / 100,
      sessionsCount: v.sessionsCount,
      totalMinutes: Math.round(v.totalMinutes),
      occupancyPct: occupancyPct(v.totalMinutes, periodMin === null ? null : periodMin * v.seats),
      revenuePerSeat: v.seats ? Math.round((v.revenue / v.seats) * 100) / 100 : 0,
    }))
    .sort((a, b) => (a.zone === null ? 1 : b.zone === null ? -1 : a.zone.localeCompare(b.zone, undefined, { numeric: true })));
}
