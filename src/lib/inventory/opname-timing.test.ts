import { describe, expect, it } from "vitest";
import { effectiveMovementTime, isValidCountTime, itemCountedAt, movementsAfterCount, opnameDifference } from "./opname-timing";

const now = Date.parse("2026-12-13T10:00:00.000Z");

describe("waktu hitung per produk", () => {
  it("countedAgoMs dihitung terhadap jam server", () => {
    expect(itemCountedAt("2026-12-13T09:59:00.000Z", 30 * 60_000, now)).toBe("2026-12-13T09:30:00.000Z");
  });
  it("tanpa / tidak wajar → waktu opname", () => {
    const op = "2026-12-12T14:00:00.000Z";
    expect(itemCountedAt(op, undefined, now)).toBe(op);
    expect(itemCountedAt(op, -5, now)).toBe(op);
    expect(itemCountedAt(op, "100", now)).toBe(op);
    expect(itemCountedAt(op, 3 * 86_400_000, now)).toBe(op);
  });
});

describe("mutasi sesudah hitung", () => {
  const counted = new Map([
    ["kopi", "2026-12-13T02:00:00.000Z"],
    ["air", "2026-12-13T03:00:00.000Z"],
  ]);
  it("hanya mutasi sesudah waktu hitung produk itu yang dijumlah", () => {
    const after = movementsAfterCount(
      [
        { productId: "kopi", qty: -2, effectiveAt: "2026-12-13T01:00:00.000Z" }, // sebelum hitung
        { productId: "kopi", qty: -3, effectiveAt: "2026-12-13T04:00:00.000Z" },
        { productId: "kopi", qty: 24, effectiveAt: "2026-12-13T05:00:00.000Z" },
        { productId: "air", qty: -1, effectiveAt: "2026-12-13T03:00:00.000Z" }, // tepat saat hitung = sudah terhitung
        { productId: "teh", qty: -9, effectiveAt: "2026-12-13T09:00:00.000Z" }, // tidak dihitung
      ],
      counted
    );
    expect(after.get("kopi")).toBe(21);
    expect(after.get("air")).toBeUndefined();
    expect(after.get("teh")).toBeUndefined();
  });
  it("belanja memakai tanggal belanjanya bila lebih awal dari waktu input", () => {
    expect(effectiveMovementTime("2026-12-13T09:00:00.000Z", "2026-12-12T05:00:00.000Z")).toBe("2026-12-12T05:00:00.000Z");
    expect(effectiveMovementTime("2026-12-13T09:00:00.000Z", null)).toBe("2026-12-13T09:00:00.000Z");
    expect(effectiveMovementTime("2026-12-13T09:00:00.000Z", "2026-12-13T09:00:05.000Z")).toBe("2026-12-13T09:00:00.000Z");
  });
});

describe("selisih opname", () => {
  it("hitung pagi 10, siang terjual 3 → stok akhir 7, bukan 10", () => {
    // stok sistem pagi 12, terjual 3 sesudah dihitung → sekarang 9
    const r = opnameDifference(10, 9, -3);
    expect(r.systemQty).toBe(12);
    expect(r.differenceQty).toBe(-2);
    expect(9 + r.differenceQty).toBe(7);
  });
  it("tanpa mutasi sesudah hitung = perilaku lama", () => {
    expect(opnameDifference(10, 12, 0)).toEqual({ systemQty: 12, differenceQty: -2 });
  });
  it("belanja sesudah hitung tidak terhapus", () => {
    const r = opnameDifference(5, 29, 24);
    expect(5 + 24).toBe(29 + r.differenceQty);
  });
  it("validasi jam", () => {
    expect(isValidCountTime("07:05")).toBe(true);
    expect(isValidCountTime("24:00")).toBe(false);
    expect(isValidCountTime("7:05")).toBe(false);
  });
});
