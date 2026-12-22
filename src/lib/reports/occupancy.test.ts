import { describe, expect, it } from "vitest";
import { occupancyPct, periodMinutes, summarizeZones } from "./occupancy";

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
      { zone: "Regular", seats: 1, revenue: 20000, sessionsCount: 2, totalMinutes: 300, occupancyPct: 20.8, revenuePerSeat: 20000 },
      { zone: "VIP", seats: 2, revenue: 80000, sessionsCount: 4, totalMinutes: 720, occupancyPct: 25, revenuePerSeat: 40000 },
      { zone: null, seats: 1, revenue: 0, sessionsCount: 0, totalMinutes: 0, occupancyPct: 0, revenuePerSeat: 0 },
    ]);
  });
});
