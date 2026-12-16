import { describe, expect, it } from "vitest";
import { validatePoItems } from "./purchase-order-rules";

describe("validatePoItems", () => {
  it("menghitung total dan menerima item valid", () => {
    expect(validatePoItems([{ productId: "a", qtyOrdered: 3, unitCost: 2500 }, { productId: "b", qtyOrdered: 1, unitCost: 0 }])).toEqual({
      ok: true,
      items: [{ productId: "a", qtyOrdered: 3, unitCost: 2500 }, { productId: "b", qtyOrdered: 1, unitCost: 0 }],
      total: 7500,
    });
  });
  it("menolak kosong, qty pecahan/nol, harga negatif, tanpa produk", () => {
    expect(validatePoItems([]).ok).toBe(false);
    expect(validatePoItems([{ productId: "a", qtyOrdered: 1.5, unitCost: 1 }]).ok).toBe(false);
    expect(validatePoItems([{ productId: "a", qtyOrdered: 0, unitCost: 1 }]).ok).toBe(false);
    expect(validatePoItems([{ productId: "a", qtyOrdered: 1, unitCost: -1 }]).ok).toBe(false);
    expect(validatePoItems([{ productId: "", qtyOrdered: 1, unitCost: 1 }]).ok).toBe(false);
  });
});
