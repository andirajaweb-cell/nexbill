import { describe, expect, it } from "vitest";
import { allocateByDay, billedMinutesInRange, crossesMidnight, overlapShare, splitIntervalByDay, wibDay, wibDayEndIso } from "./day-split";

// 14 Des 23.30 WIB = 14 Des 16.30 UTC; 15 Des 01.00 WIB = 14 Des 18.00 UTC.
const START = "2026-12-14T16:30:00.000Z";
const END = "2026-12-14T18:00:00.000Z";

describe("sesi lintas tengah malam", () => {
  it("dipotong per tanggal WIB: 30 menit tgl 14, 60 menit tgl 15", () => {
    expect(splitIntervalByDay(START, END)).toEqual([
      { day: "2026-12-14", ms: 30 * 60_000 },
      { day: "2026-12-15", ms: 60 * 60_000 },
    ]);
    expect(crossesMidnight(START, END)).toBe(true);
    expect(crossesMidnight("2026-12-14T10:00:00Z", "2026-12-14T12:00:00Z")).toBe(false);
  });
  it("tagihan dibagi sesuai menit, sisa pembulatan ke hari terakhir", () => {
    expect(allocateByDay(9000, splitIntervalByDay(START, END))).toEqual([
      { day: "2026-12-14", amount: 3000 },
      { day: "2026-12-15", amount: 6000 },
    ]);
    const a = allocateByDay(10000, splitIntervalByDay(START, END));
    expect(a.reduce((s, x) => s + x.amount, 0)).toBe(10000);
    expect(a[0].amount).toBe(3333);
  });
  it("porsi & menit dalam rentang tanggal laporan", () => {
    const day14 = { from: "2026-12-13T17:00:00.000Z", to: "2026-12-14T16:59:59.999Z" };
    const day15 = { from: "2026-12-14T17:00:00.000Z", to: "2026-12-15T16:59:59.999Z" };
    expect(overlapShare(START, END, day14.from, day14.to)).toBeCloseTo(1 / 3, 6);
    expect(overlapShare(START, END, day15.from, day15.to)).toBeCloseTo(2 / 3, 6);
    expect(billedMinutesInRange(START, END, 0, day14.from, day14.to)).toBeCloseTo(30, 6);
    // Jeda 15 menit tersebar merata: 75 menit tagihan → 25 / 50.
    expect(billedMinutesInRange(START, END, 15 * 60_000, day15.from, day15.to)).toBeCloseTo(50, 6);
  });
  it("tanggal WIB & akhir hari", () => {
    expect(wibDay(Date.parse(START))).toBe("2026-12-14");
    expect(wibDayEndIso("2026-12-14")).toBe("2026-12-14T16:59:59.999Z");
    expect(splitIntervalByDay(END, START)).toEqual([]);
  });
});
