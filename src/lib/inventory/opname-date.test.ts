import { describe, expect, it } from "vitest";
import { opnameDateFromCountDate, previewCountAt } from "./opname-date";

const now = new Date("2026-12-01T05:00:00.000Z"); // 12.00 WIB, 1 Des 2026

describe("tanggal hitung stock opname", () => {
  it("kosong / hari ini = waktu sekarang", () => {
    expect(opnameDateFromCountDate(null, now)).toBe(now.toISOString());
    expect(opnameDateFromCountDate("2026-12-01", now)).toBe(now.toISOString());
  });
  it("tanggal lampau = pukul 12.00 WIB tanggal itu", () => {
    expect(opnameDateFromCountDate("2026-11-28", now)).toBe("2026-11-28T05:00:00.000Z");
  });
  it("menolak masa depan, format salah, dan lebih dari 1 tahun", () => {
    expect(() => opnameDateFromCountDate("2026-12-02", now)).toThrow();
    expect(() => opnameDateFromCountDate("28/11/2026", now)).toThrow();
    expect(() => opnameDateFromCountDate("2025-11-01", now)).toThrow();
  });
  it("jam hitung dipakai persis (WIB) dan tidak boleh di masa depan", () => {
    expect(opnameDateFromCountDate("2026-11-28", now, "21:30")).toBe("2026-11-28T14:30:00.000Z");
    expect(opnameDateFromCountDate("2026-12-01", now, "08:15")).toBe("2026-12-01T01:15:00.000Z");
    expect(() => opnameDateFromCountDate("2026-12-01", now, "13:00")).toThrow();
    expect(() => opnameDateFromCountDate("2026-11-28", now, "25:00")).toThrow();
  });
  it("pratinjau Stok Mode Hitung: jam persis, hari ini tanpa jam = live, tanggal lampau tanpa jam = akhir hari", () => {
    expect(previewCountAt("2026-11-28", "21:30", now)).toEqual({ at: "2026-11-28T14:30:00.000Z", live: false, endOfDay: false });
    expect(previewCountAt("2026-12-01", "", now)).toEqual({ at: now.toISOString(), live: true, endOfDay: false });
    expect(previewCountAt("2026-11-28", null, now)).toEqual({ at: "2026-11-28T16:59:00.000Z", live: false, endOfDay: true });
    expect(previewCountAt("2026-12-01", "09:00", now).at).toBe("2026-12-01T02:00:00.000Z");
    expect(() => previewCountAt("2026-12-01", "13:00", now)).toThrow();
  });
});
