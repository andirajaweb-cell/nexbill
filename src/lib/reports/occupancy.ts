/**
 * Okupansi seat (laporan PC Gaming) — MURNI, diuji occupancy.test.ts.
 *
 * Okupansi = menit terpakai ÷ menit tersedia, dengan menit tersedia = panjang periode laporan × jumlah
 * seat. Ada dua dasar: 24 jam per hari, dan JAM BUKA = gabungan shift kasir di periode itu (lihat
 * openMinutesFromShifts di bawah — tanpa pengaturan & tanpa migrasi). Bagian periode yang masih di masa depan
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
  /** Okupansi terhadap jam buka (shift kasir), null bila outlet tidak memakai shift. */
  occupancyOpenPct: number | null;
  revenuePerSeat: number;
}

/** Ringkasan per zona (null = tanpa zona, ditaruh paling akhir). */
export function summarizeZones(rows: ZoneRowInput[], periodMin: number | null, openMin: number | null = null): ZoneSummary[] {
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
      occupancyOpenPct: occupancyPct(v.totalMinutes, openMin === null ? null : openMin * v.seats),
      revenuePerSeat: v.seats ? Math.round((v.revenue / v.seats) * 100) / 100 : 0,
    }))
    .sort((a, b) => (a.zone === null ? 1 : b.zone === null ? -1 : a.zone.localeCompare(b.zone, undefined, { numeric: true })));
}

/* ---------------------------------------------------------------------------------------------
 * Jam buka dari SHIFT KASIR & jam sibuk (laporan PC Gaming, 2026-12-22)
 *
 * NEXBILL tidak menyimpan "jam buka" sebagai pengaturan — yang tercatat adalah kapan kasir membuka &
 * menutup shift. Gabungan interval shift (shift paralel dua kasir tidak dihitung dobel) dipakai sebagai
 * "jam buka sebenarnya", sehingga okupansi jam buka tidak perlu diatur merchant dan ikut berubah bila
 * outlet buka lebih lama di akhir pekan. Shift yang lupa ditutup dibatasi 24 jam supaya tidak
 * menggelembungkan jam buka. Outlet tanpa shift → null (layar hanya menampilkan dasar 24 jam).
 * ------------------------------------------------------------------------------------------- */

export const MAX_SHIFT_MS = 24 * 60 * 60 * 1000;

export interface ShiftSpan {
  openedAt: string;
  closedAt: string | null;
}

/** Menit jam buka (gabungan interval shift) di dalam [from, min(to, now)], atau null bila tidak ada shift. */
export function openMinutesFromShifts(shifts: ShiftSpan[], from: string | undefined, to: string | undefined, nowMs: number): number | null {
  if (!from || !to) return null;
  const lo = Date.parse(from);
  const hi = Math.min(Date.parse(to), nowMs);
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return null;
  const spans: [number, number][] = [];
  for (const s of shifts) {
    const a = Date.parse(s.openedAt);
    if (!Number.isFinite(a)) continue;
    const closed = s.closedAt ? Date.parse(s.closedAt) : nowMs;
    const b = Math.min(Number.isFinite(closed) ? closed : nowMs, a + MAX_SHIFT_MS);
    const start = Math.max(a, lo);
    const end = Math.min(b, hi);
    if (end > start) spans.push([start, end]);
  }
  if (!spans.length) return null;
  spans.sort((x, y) => x[0] - y[0]);
  let total = 0;
  let [cs, ce] = spans[0];
  for (let i = 1; i < spans.length; i++) {
    const [s, e] = spans[i];
    if (s <= ce) ce = Math.max(ce, e);
    else {
      total += ce - cs;
      [cs, ce] = [s, e];
    }
  }
  total += ce - cs;
  return total / 60000;
}

/** Peta jam sibuk: [hari 0=Minggu..6][jam 0..23] → menit-seat (atau jumlah jam kalender untuk slot). */
export type WeekHourGrid = number[][];
export const emptyWeekHourGrid = (): WeekHourGrid => Array.from({ length: 7 }, () => new Array<number>(24).fill(0));

const HOUR_MS = 3600000;
/** Hari (0=Minggu) & jam lokal untuk instan UTC dengan selisih zona tetap (WIB = +7 jam). 1970-01-01 = Kamis. */
function localDayHour(ms: number, offsetMs: number): [number, number] {
  const local = ms + offsetMs;
  const hour = Math.floor(local / HOUR_MS);
  const day = Math.floor(hour / 24);
  return [(((day + 4) % 7) + 7) % 7, ((hour % 24) + 24) % 24];
}

/**
 * Bagi menit sesi ke slot hari×jam lokal di dalam [lo, hi]. Waktu jeda tidak punya cap waktu sendiri,
 * jadi dikurangi merata (faktor menit main ÷ durasi kotor). `addHourly` (opsional) menerima jam saja.
 */
export function spreadSessionMinutes(
  grid: WeekHourGrid,
  startedAt: string,
  endedAt: string,
  pauseMs: number,
  lo: number,
  hi: number,
  offsetMs: number,
  hourly?: number[]
): void {
  const a = Date.parse(startedAt);
  const b = Date.parse(endedAt);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return;
  const factor = Math.max(0, Math.min(1, (b - a - Math.max(0, pauseMs || 0)) / (b - a)));
  if (factor <= 0) return;
  let t = Math.max(a, lo);
  const end = Math.min(b, hi);
  while (t < end) {
    const nextHour = Math.min(end, (Math.floor((t + offsetMs) / HOUR_MS) + 1) * HOUR_MS - offsetMs);
    const [d, h] = localDayHour(t, offsetMs);
    const min = ((nextHour - t) / 60000) * factor;
    grid[d][h] += min;
    if (hourly) hourly[h] += min;
    t = nextHour;
  }
}

/** Berapa jam kalender tiap slot hari×jam yang ada di periode [lo, hi] (jam yang terpotong dihitung pecahan). */
export function slotHoursInPeriod(lo: number, hi: number, offsetMs: number): WeekHourGrid {
  const grid = emptyWeekHourGrid();
  let t = lo;
  while (t < hi) {
    const nextHour = Math.min(hi, (Math.floor((t + offsetMs) / HOUR_MS) + 1) * HOUR_MS - offsetMs);
    const [d, h] = localDayHour(t, offsetMs);
    grid[d][h] += (nextHour - t) / HOUR_MS;
    t = nextHour;
  }
  return grid;
}

/** Okupansi % per slot = menit-seat ÷ (jam slot × 60 × seat aktif); null bila slot tidak ada di periode. */
export function weekHourOccupancy(minutes: WeekHourGrid, slotHours: WeekHourGrid, seats: number): (number | null)[][] {
  return minutes.map((row, d) => row.map((m, h) => occupancyPct(m, slotHours[d][h] > 0 && seats > 0 ? slotHours[d][h] * 60 * seats : null)));
}

/** Jam (0–23) dengan menit main terbanyak, atau null bila belum pernah dipakai. */
export function busiestHour(hourly: number[]): number | null {
  let best = -1;
  let bestVal = 0;
  hourly.forEach((v, h) => {
    if (v > bestVal + 1e-9) {
      bestVal = v;
      best = h;
    }
  });
  return best < 0 ? null : best;
}

/** N slot tersibuk (okupansi tertinggi), untuk ringkasan "jam ramai". */
export function topSlots(occ: (number | null)[][], n: number): { day: number; hour: number; pct: number }[] {
  const all: { day: number; hour: number; pct: number }[] = [];
  occ.forEach((row, day) => row.forEach((pct, hour) => {
    if (pct !== null && pct > 0) all.push({ day, hour, pct });
  }));
  return all.sort((x, y) => y.pct - x.pct || x.day - y.day || x.hour - y.hour).slice(0, n);
}
