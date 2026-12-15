import { describe, expect, it } from "vitest";
import { costRevaluationDelta, valuationRows, valueStock, type ValuationProduct } from "./inventory-valuation-rules";

const p = (over: Partial<ValuationProduct>): ValuationProduct => ({ id: "x", name: "Teh", stockQty: 0, costPrice: 3000, category: "fnb", lowStockThreshold: 5, ...over });

describe("valueStock", () => {
  it("stok positif × harga modal; stok minus dipisah; sewa & tidak dilacak dikecualikan", () => {
    const v = valueStock([
      p({ id: "a", name: "Teh", stockQty: 10, costPrice: 3000 }),
      p({ id: "b", name: "Kopi", stockQty: -4, costPrice: 5000 }),
      p({ id: "c", name: "PS5", stockQty: 2, costPrice: 7_000_000, category: "device_rental" }),
      p({ id: "d", name: "Es batu", stockQty: 50, costPrice: 500, lowStockThreshold: -1 }),
      p({ id: "e", name: "Kacang", stockQty: 3, costPrice: null }),
    ]);
    expect(v.stockValue).toBe(30000);
    expect(v.negativeValue).toBe(-20000);
    expect(v.negativeStock).toEqual([{ name: "Kopi", stockQty: -4 }]);
  });

  it("outlet FIFO memakai nilai lapisan tersisa, bukan stok × harga rata-rata", () => {
    const v = valueStock([p({ id: "a", stockQty: 10, costPrice: 3000 })], new Map([["a", 32500]]));
    expect(v.stockValue).toBe(32500);
  });
});

describe("costRevaluationDelta", () => {
  it("stok × selisih harga; stok 0/minus tidak dinilai ulang", () => {
    expect(costRevaluationDelta(12, 3000, 3500)).toBe(6000);
    expect(costRevaluationDelta(12, 3500, 3000)).toBe(-6000);
    expect(costRevaluationDelta(0, 3000, 3500)).toBe(0);
    expect(costRevaluationDelta(-5, 3000, 3500)).toBe(0);
    expect(costRevaluationDelta(4, null, 2500)).toBe(10000);
  });
});

describe("valuationRows", () => {
  const p = (id: string, stockQty: number, costPrice: number | null, extra: Partial<ValuationProduct> = {}): ValuationProduct => ({ id, name: id, stockQty, costPrice, category: "fnb", lowStockThreshold: 5, ...extra });
  const products = [p("kopi", 10, 2000), p("teh", 4, 0), p("susu", -2, 3000), p("gula", 0, 1000), p("sewa", 3, 9000, { category: "device_rental" }), p("es", 5, 500, { lowStockThreshold: -1 })];
  const card = new Map([["kopi", 10], ["teh", 6], ["susu", -2]]);

  it("menandai stok minus, modal 0, dan kartu stok ≠ stok sistem; jumlah nilai = stockValue", () => {
    const rows = valuationRows(products, card);
    expect(rows.map((r) => [r.productId, r.value, r.flags])).toEqual([
      ["susu", 0, ["negative"]],
      ["teh", 0, ["no_cost", "card_gap"]],
      ["kopi", 20000, []],
    ]);
    expect(rows.reduce((s, r) => s + r.value, 0)).toBe(valueStock(products).stockValue);
  });

  it("FIFO: nilai dari lapisan, qty lapisan ≠ stok ditandai", () => {
    const fifo = new Map([["kopi", { qty: 8, value: 15000 }]]);
    const rows = valuationRows([p("kopi", 10, 2000)], new Map([["kopi", 10]]), fifo);
    expect(rows[0]).toMatchObject({ value: 15000, layerQty: 8, flags: ["layer_gap"] });
  });
});
