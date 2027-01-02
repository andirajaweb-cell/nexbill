import { outletDateYmd, outletHour } from "@/lib/time/outlet-time";

/*
 * Grafik BEP di Ringkasan — bagian MURNI (jendela waktu, target per titik, ringkasan).
 *
 * Target BEP = Target Omzet Bulanan di Pengaturan. Target harian = target bulanan ÷ jumlah hari di
 * bulan tanggal itu (sama dengan kartu Breakdown Pendapatan); target bulanan dipakai utuh untuk
 * tampilan 1 tahun. Riwayat perubahan target tidak disimpan, jadi periode lama dibandingkan dengan
 * target yang berlaku sekarang.
 */

export const BEP_RANGES = ["day", "week", "month", "year"] as const;
export type BepRange = (typeof BEP_RANGES)[number];

/** Seberapa jauh ke belakang boleh dibuka (dalam langkah rentang itu sendiri, ± 5 tahun). */
export const BEP_MAX_OFFSET: Record<BepRange, number> = { day: 1825, week: 260, month: 60, year: 5 };

export interface BepWindow {
  /** Tanggal WIB inklusif "YYYY-MM-DD". */
  from: string;
  to: string;
  unit: "hour" | "day" | "month";
  /** Kunci tiap titik: "00".."23", "YYYY-MM-DD", atau "YYYY-MM". */
  keys: string[];
}

export interface BepPoint {
  key: string;
  /** null = belum terjadi (jam yang belum lewat hari ini). */
  revenue: number | null;
  target: number | null;
  /** Titik ini masih berjalan (hari/bulan ini) — belum bisa dinilai gagal. */
  current: boolean;
  /** Sebelum transaksi pertama outlet — tidak ikut dinilai. */
  beforeStart: boolean;
}

export interface BepSummary {
  revenue: number;
  target: number | null;
  /** Jumlah titik yang mencapai BEP, dari titik yang sudah bisa dinilai. */
  reached: number;
  counted: number;
  /** Tampilan 1 hari: jam saat akumulasi pendapatan melewati target. */
  reachedAt: string | null;
}

const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const daysInMonth = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();
const addMonths = (ym: string, n: number) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 7);

export function dailyTarget(monthly: number, ymd: string): number {
  return monthly / daysInMonth(ymd.slice(0, 7));
}

/** offset 0 = periode terbaru, 1 = satu periode sebelumnya, dst. */
export function bepWindow(range: BepRange, offset: number, now: Date): BepWindow {
  const today = outletDateYmd(now);
  if (range === "day") {
    const d = addDays(today, -offset);
    return { from: d, to: d, unit: "hour", keys: Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0")) };
  }
  if (range === "year") {
    const last = addMonths(today.slice(0, 7), -12 * offset);
    const keys = Array.from({ length: 12 }, (_, i) => addMonths(last, i - 11));
    return { from: `${keys[0]}-01`, to: `${last}-${String(daysInMonth(last)).padStart(2, "0")}`, unit: "month", keys };
  }
  const len = range === "week" ? 7 : 30;
  const to = addDays(today, -len * offset);
  const keys = Array.from({ length: len }, (_, i) => addDays(to, i - len + 1));
  return { from: keys[0], to, unit: "day", keys };
}

/**
 * `amounts` = pendapatan per kunci titik. Tampilan 1 hari diakumulasikan per jam supaya terlihat
 * jam berapa BEP hari itu tercapai.
 */
export function buildBepSeries(
  win: BepWindow,
  amounts: Map<string, number>,
  targetMonthly: number | null,
  firstDate: string | null,
  now: Date
): { points: BepPoint[]; summary: BepSummary } {
  const monthly = targetMonthly && targetMonthly > 0 ? targetMonthly : null;
  const today = outletDateYmd(now);
  const nowHour = outletHour(now);
  const r = Math.round;
  let running = 0;

  const points = win.keys.map((key): BepPoint => {
    const amount = amounts.get(key) ?? 0;
    if (win.unit === "hour") {
      const isToday = win.from === today;
      const future = isToday && Number(key) > nowHour;
      running += amount;
      return { key, revenue: future ? null : r(running), target: monthly && r(dailyTarget(monthly, win.from)), current: isToday, beforeStart: !firstDate || win.from < firstDate };
    }
    if (win.unit === "month") {
      return { key, revenue: r(amount), target: monthly && r(monthly), current: key === today.slice(0, 7), beforeStart: !firstDate || key < firstDate.slice(0, 7) };
    }
    return { key, revenue: r(amount), target: monthly && r(dailyTarget(monthly, key)), current: key === today, beforeStart: !firstDate || key < firstDate };
  });

  const hit = (p: BepPoint) => p.target !== null && p.revenue !== null && p.revenue >= p.target;
  if (win.unit === "hour") {
    const at = points.find(hit);
    return { points, summary: { revenue: r(running), target: points[0].target, reached: at ? 1 : 0, counted: 1, reachedAt: at?.key ?? null } };
  }
  const live = points.filter((p) => !p.beforeStart);
  // Hari/bulan berjalan baru dihitung bila sudah mencapai target.
  const judged = live.filter((p) => !p.current || hit(p));
  return {
    points,
    summary: {
      revenue: r(live.reduce((s, p) => s + (p.revenue ?? 0), 0)),
      target: monthly ? live.reduce((s, p) => s + (p.target ?? 0), 0) : null,
      reached: judged.filter(hit).length,
      counted: judged.length,
      reachedAt: null,
    },
  };
}
