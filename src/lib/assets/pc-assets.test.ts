import { describe, expect, it } from "vitest";
import { PC_DEFAULT_LIFE_MONTHS, paybackPct, pcAssetLines, pcAssetName, pcSeatsWithoutAsset } from "./pc-assets";
import { resolveAssetCategory } from "./asset-import-parse";

const units = [
  { id: "u10", name: "PC 10", unitKind: "pc", pcSpec: "i5-12400F · RTX 3060", isActive: true },
  { id: "u2", name: "PC 2", unitKind: "pc", pcSpec: null, isActive: true },
  { id: "u3", name: "PC 3", unitKind: "pc", pcSpec: "", isActive: false },
  { id: "ps1", name: "PS 1", unitKind: "console", pcSpec: null, isActive: true },
  { id: "u4", name: "PC 4", unitKind: "pc", pcSpec: null, isActive: true },
];

describe("PC sebagai aset tetap", () => {
  it("seat PC aktif tanpa aset aktif; aset dilepas tidak dihitung; urut nama alami", () => {
    const assets = [
      { rentalUnitId: "u4", status: "active" },
      { rentalUnitId: "u2", status: "disposed" },
      { rentalUnitId: null, status: "active" },
    ];
    expect(pcSeatsWithoutAsset(units, assets).map((u) => u.id)).toEqual(["u2", "u10"]);
  });

  it("baris Pembelian Aset per seat: kategori pc, qty 1, terhubung ke seat", () => {
    expect(pcAssetName(units[0])).toBe("PC 10 — i5-12400F · RTX 3060");
    expect(pcAssetName(units[1])).toBe("PC 2");
    const lines = pcAssetLines([units[1], units[0]], 8_500_000.4);
    expect(lines).toEqual([
      { name: "PC 2", category: "pc", qty: 1, unitCost: 8_500_000, usefulLifeMonths: PC_DEFAULT_LIFE_MONTHS, salvageValue: 0, rentalUnitId: "u2" },
      { name: "PC 10 — i5-12400F · RTX 3060", category: "pc", qty: 1, unitCost: 8_500_000, usefulLifeMonths: 36, salvageValue: 0, rentalUnitId: "u10" },
    ]);
  });

  it("balik modal", () => {
    expect(paybackPct(4_250_000, 8_500_000)).toBe(50);
    expect(paybackPct(10_000_000, 8_000_000)).toBe(125);
    expect(paybackPct(100, 0)).toBeNull();
  });

  it("impor aset mengenali kategori PC", () => {
    expect(resolveAssetCategory("PC Gaming / Komputer")).toBe("pc");
    expect(resolveAssetCategory("komputer")).toBe("pc");
    expect(resolveAssetCategory("PC")).toBe("pc");
  });
});
