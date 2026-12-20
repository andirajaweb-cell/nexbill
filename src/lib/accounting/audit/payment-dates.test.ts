import { describe, expect, it } from "vitest";
import { planPaymentRedating } from "./payment-dates";
import { allocateAuditOffsets } from "./stock-reversal";

describe("tanggal pelunasan hutang supplier", () => {
  it("baris aktif hasil edit dikembalikan ke tanggal pembayaran asli", () => {
    const plan = planPaymentRedating([
      { id: "asli", paidAt: "2026-09-12T05:00:00.000Z", active: false },
      { id: "edit1", paidAt: "2026-12-15T02:00:00.000Z", active: false },
      { id: "edit2", paidAt: "2026-12-20T06:56:00.000Z", active: true },
    ]);
    expect(plan).toEqual([{ id: "edit2", from: "2026-12-20T06:56:00.000Z", to: "2026-09-12T05:00:00.000Z" }]);
  });
  it("invoice tanpa edit atau sudah di tanggal asli tidak diubah", () => {
    expect(planPaymentRedating([{ id: "a", paidAt: "2026-10-01T00:00:00.000Z", active: true }])).toEqual([]);
    expect(planPaymentRedating([{ id: "h", paidAt: "2026-10-01T00:00:00.000Z", active: false }, { id: "a", paidAt: "2026-10-01T00:00:30.000Z", active: true }])).toEqual([]);
  });
});

describe("pembagian koreksi ke jurnal Audit Persediaan", () => {
  it("dibebankan ke audit sesudah tanggal koreksi, sisa ruang tiap audit dihormati", () => {
    const out = allocateAuditOffsets(7_124_996, "2026-11-11T03:11:00Z", [
      { id: "lama", entryDate: "2026-11-01T00:00:00Z", inventoryCredit: 500_000, alreadyOffset: 0 },
      { id: "a1", entryDate: "2026-12-15T12:46:00Z", inventoryCredit: 8_045_926, alreadyOffset: 0 },
      { id: "a2", entryDate: "2026-12-16T04:14:00Z", inventoryCredit: 110_001, alreadyOffset: 0 },
    ]);
    expect(out).toEqual([{ auditId: "a1", entryDate: "2026-12-15T12:46:00Z", amount: 7_124_996 }]);
    expect(allocateAuditOffsets(100, "2026-01-01", [{ id: "x", entryDate: "2026-02-01", inventoryCredit: 60, alreadyOffset: 20 }])).toEqual([{ auditId: "x", entryDate: "2026-02-01", amount: 40 }]);
  });
});
