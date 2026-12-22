import { describe, expect, it } from "vitest";
import {
  busiestHour,
  emptyWeekHourGrid,
  occupancyPct,
  openMinutesFromShifts,
  periodMinutes,
  slotHoursInPeriod,
  spreadSessionMinutes,
  summarizeZones,
  topSlots,
  weekHourOccupancy,
} from "./occupancy";

describe("okupansi seat", () => {
  const now = Date.parse("2026-12-21T12:00:00Z");

  it("periode dipotong di saat ini (bagian masa depan tidak dihitung)", () => {
    expect(periodMinutes("2026-12-21T00:00:00Z", "2026-12-21T23:59:59Z", now)).toBe(720);
    expect(periodMinutes("2026-12-20T00:00:00Z", "2026-12-21T00:00:00Z", now)).toBe(1440);
    expect(periodMinutes(undefined, "2026-12-21T00:00:00Z", now)).toBeNull();
    expect(periodMinutes("2026-12-22T00:00:00Z", "2026-12-23T00:00:00Z", now)).toBeNull();
  });

  it("persen satu desimal, dibatasi 100, null bila periode tak diketahui", () => {
    expect(occupancyPct(360, 1440)).toBe(25);
    expect(occupancyPct(1, 3)).toBe(33.3);
    expect(occupancyPct(2000, 1440)).toBe(100);
    expect(occupancyPct(10, null)).toBeNull();
  });

  it("ringkasan per zona: jumlah seat, okupansi per kapasitas zona, tanpa zona di akhir", () => {
    const rows = [
      { zone: "VIP", revenue: 50000, totalMinutes: 600, sessionsCount: 3 },
      { zone: "Regular", revenue: 20000, totalMinutes: 300, sessionsCount: 2 },
      { zone: "VIP", revenue: 30000, totalMinutes: 120, sessionsCount: 1 },
      { zone: null, revenue: 0, totalMinutes: 0, sessionsCount: 0 },
    ];
    expect(summarizeZones(rows, 1440)).toEqual([
      { zone: "Regular", seats: 1, revenue: 20000, sessionsCount: 2, totalMinutes: 300, occupancyPct: 20.8, occupancyOpenPct: null, revenuePerSeat: 20000 },
      { zone: "VIP", seats: 2, revenue: 80000, sessionsCount: 4, totalMinutes: 720, occupancyPct: 25, occupancyOpenPct: null, revenuePerSeat: 40000 },
      { zone: null, seats: 1, revenue: 0, sessionsCount: 0, totalMinutes: 0, occupancyPct: 0, occupancyOpenPct: null, revenuePerSeat: 0 },
    ]);
    // Jam buka 12 jam (shift kasir) → okupansi jam buka dua kali lipat dasar 24 jam.
    expect(summarizeZones(rows, 1440, 720).map((z) => z.occupancyOpenPct)).toEqual([41.7, 50, 0]);
  });
});

const WIB = 7 * 3600000;

describe("jam buka dari shift kasir", () => {
  const from = "2026-12-01T00:00:00.000Z";
  const to = "2026-12-02T00:00:00.000Z";
  const now = Date.parse("2026-12-10T00:00:00Z");

  it("shift paralel tidak dihitung dobel; dipotong ke periode", () => {
    const m = openMinutesFromShifts(
      [
        { openedAt: "2026-12-01T02:00:00Z", closedAt: "2026-12-01T10:00:00Z" },
        { openedAt: "2026-12-01T08:00:00Z", closedAt: "2026-12-01T14:00:00Z" }, // tumpang tindih 2 jam
        { openedAt: "2026-11-30T20:00:00Z", closedAt: "2026-12-01T01:00:00Z" }, // 1 jam di dalam periode
      ],
      from,
      to,
      now
    );
    expect(m).toBe((12 + 1) * 60);
  });

  it("shift lupa ditutup dibatasi 24 jam; tanpa shift → null", () => {
    expect(openMinutesFromShifts([{ openedAt: "2026-11-30T12:00:00Z", closedAt: null }], from, to, now)).toBe(12 * 60);
    expect(openMinutesFromShifts([], from, to, now)).toBeNull();
    expect(openMinutesFromShifts([{ openedAt: "2026-11-01T00:00:00Z", closedAt: "2026-11-01T05:00:00Z" }], from, to, now)).toBeNull();
  });
});

describe("jam sibuk", () => {
  it("sesi dibagi per jam lokal WIB, jeda dikurangi merata", () => {
    const grid = emptyWeekHourGrid();
    const hourly = new Array(24).fill(0);
    // Selasa 1 Des 2026, 19:30–21:00 WIB (12:30–14:00 UTC), jeda 30 menit dari 90 → faktor 2/3
    spreadSessionMinutes(grid, "2026-12-01T12:30:00Z", "2026-12-01T14:00:00Z", 30 * 60000, 0, Number.MAX_SAFE_INTEGER, WIB, hourly);
    expect(grid[2][19]).toBeCloseTo(20);
    expect(grid[2][20]).toBeCloseTo(40);
    expect(hourly[20]).toBeCloseTo(40);
    expect(busiestHour(hourly)).toBe(20);
    expect(busiestHour(new Array(24).fill(0))).toBeNull();
  });

  it("sesi lewat tengah malam pindah hari; dipotong periode", () => {
    const grid = emptyWeekHourGrid();
    // Sabtu 23:00 → Minggu 01:00 WIB
    spreadSessionMinutes(grid, "2026-12-05T16:00:00Z", "2026-12-05T18:00:00Z", 0, 0, Date.parse("2026-12-05T17:30:00Z"), WIB);
    expect(grid[6][23]).toBeCloseTo(60);
    expect(grid[0][0]).toBeCloseTo(30);
  });

  it("okupansi slot & slot tersibuk", () => {
    const lo = Date.parse("2026-11-30T17:00:00Z"); // Selasa 00:00 WIB
    const hi = lo + 2 * 7 * 24 * 3600000; // dua minggu penuh
    const slots = slotHoursInPeriod(lo, hi, WIB);
    expect(slots[2][20]).toBe(2);
    const grid = emptyWeekHourGrid();
    grid[2][20] = 2 * 60 * 4 * 0.5; // 4 seat, setengah terpakai di dua Selasa 20:00
    const occ = weekHourOccupancy(grid, slots, 4);
    expect(occ[2][20]).toBe(50);
    expect(occ[3][3]).toBe(0);
    expect(weekHourOccupancy(grid, slotHoursInPeriod(lo, lo + 3600000, WIB), 4)[5][5]).toBeNull();
    expect(topSlots(occ, 3)).toEqual([{ day: 2, hour: 20, pct: 50 }]);
  });
});
