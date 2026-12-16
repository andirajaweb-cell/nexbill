import { describe, expect, it } from "vitest";
import { checkDateCorrection, isoToWibLocal, shiftIso, wibLocalToIso } from "./order-date-rules";

describe("koreksi tanggal transaksi", () => {
  it("konversi jam WIB ↔ ISO", () => {
    expect(wibLocalToIso("2026-12-15T23:30")).toBe("2026-12-15T16:30:00.000Z");
    expect(isoToWibLocal("2026-12-15T16:30:00.000Z")).toBe("2026-12-15T23:30");
    expect(wibLocalToIso("15/12/2026")).toBeNull();
  });
  it("menolak masa depan, terlalu lama, dan tanpa perubahan", () => {
    const now = Date.parse("2026-12-16T05:00:00Z");
    expect(checkDateCorrection("2026-12-16T03:00:00Z", "2026-12-17T03:00:00Z", now).ok).toBe(false);
    expect(checkDateCorrection("2026-12-16T03:00:00Z", "2019-12-31T03:00:00Z", now).ok).toBe(false);
    expect(checkDateCorrection("2026-12-16T03:00:00Z", "2026-12-16T03:00:30Z", now).ok).toBe(false);
    expect(checkDateCorrection("2026-12-16T03:00:00Z", "2026-12-15T03:00:00Z", now)).toEqual({ ok: true, deltaMs: -86_400_000 });
  });
  it("menggeser waktu sesi/kartu stok dengan selisih yang sama", () => {
    expect(shiftIso("2026-12-16T03:00:00.000Z", -86_400_000)).toBe("2026-12-15T03:00:00.000Z");
    expect(shiftIso(null, 1000)).toBeNull();
  });
});
