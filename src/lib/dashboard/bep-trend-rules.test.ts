import { describe, expect, it } from "vitest";
import { bepWindow, buildBepSeries, dailyTarget } from "./bep-trend-rules";

const NOW = new Date("2027-01-02T08:30:00.000Z"); // 2 Jan 15.30 WIB

describe("bepWindow", () => {
  it("7 dan 30 hari terakhir melewati pergantian tahun, mundur tanpa celah", () => {
    const w = bepWindow("week", 0, NOW);
    expect([w.from, w.to, w.keys.length]).toEqual(["2026-12-27", "2027-01-02", 7]);
    expect(bepWindow("week", 1, NOW).to).toBe("2026-12-26");
    const m = bepWindow("month", 0, NOW);
    expect([m.from, m.to, m.keys.length]).toEqual(["2026-12-04", "2027-01-02", 30]);
  });
  it("12 bulan terakhir termasuk bulan berjalan", () => {
    const y = bepWindow("year", 0, NOW);
    expect([y.from, y.to, y.keys[0], y.keys[11]]).toEqual(["2026-02-01", "2027-01-31", "2026-02", "2027-01"]);
    expect(bepWindow("year", 1, NOW).keys[11]).toBe("2026-01");
  });
  it("hari memakai kalender WIB", () => {
    expect(bepWindow("day", 0, new Date("2027-01-01T18:00:00.000Z")).from).toBe("2027-01-02");
  });
});

describe("buildBepSeries", () => {
  it("target harian mengikuti jumlah hari bulannya", () => {
    expect(dailyTarget(2_800_000, "2027-02-10")).toBe(100_000);
    expect(dailyTarget(3_100_000, "2027-01-10")).toBe(100_000);
  });
  it("1 hari: akumulasi per jam, jam tercapai, jam depan kosong", () => {
    const { points, summary } = buildBepSeries(bepWindow("day", 0, NOW), new Map([["10", 60_000], ["14", 50_000]]), 3_100_000, "2026-01-01", NOW);
    expect(points[10].revenue).toBe(60_000);
    expect(points[14].revenue).toBe(110_000);
    expect(points[16].revenue).toBeNull();
    expect(summary).toMatchObject({ revenue: 110_000, target: 100_000, reachedAt: "14" });
  });
  it("hari berjalan & hari sebelum outlet mulai tidak dihitung gagal", () => {
    const { summary } = buildBepSeries(bepWindow("week", 0, NOW), new Map([["2026-12-31", 200_000], ["2027-01-01", 10_000], ["2027-01-02", 20_000]]), 3_100_000, "2026-12-31", NOW);
    expect(summary).toMatchObject({ reached: 1, counted: 2, revenue: 230_000 });
  });
  it("tanpa target: pendapatan tetap tampil", () => {
    const { points, summary } = buildBepSeries(bepWindow("year", 0, NOW), new Map([["2026-12", 5]]), null, "2026-01-01", NOW);
    expect(points[10]).toMatchObject({ revenue: 5, target: null });
    expect(summary.target).toBeNull();
  });
});
