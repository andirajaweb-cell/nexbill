import { describe, expect, it } from "vitest";
import { pickRestorableMovements } from "./ledger-repair-rules";
import { movementsNetZeroPerProduct } from "./purchase-invoice-correction";

const mv = (id: string, productId: string, qty: number) => ({ id, productId, type: "adjustment", qty, createdAt: "2026-12-16T12:52:00Z" });

describe("perbaikan kartu stok invoice PO yang dihapus permanen", () => {
  it("memulihkan pembalik yang terhapus bila saldo kartu stok > stok sistem", () => {
    const snaps = [[mv("a", "pulpi", -5), mv("b", "siera", -5)], [mv("c", "pulpi", -5)]];
    const out = pickRestorableMovements(snaps, new Set(), new Map([["pulpi", -10], ["siera", -5]]));
    expect(out.map((m) => m.id).sort()).toEqual(["a", "b", "c"]);
  });
  it("tidak memulihkan baris yang masih ada, atau yang menjauhkan selisih", () => {
    expect(pickRestorableMovements([[mv("a", "p", -5)]], new Set(["a"]), new Map([["p", -5]]))).toEqual([]);
    expect(pickRestorableMovements([[mv("a", "p", -5)]], new Set(), new Map([["p", 5]]))).toEqual([]);
    expect(pickRestorableMovements([[mv("a", "p", -5)]], new Set(), new Map())).toEqual([]);
  });
  it("hapus permanen hanya menghapus baris bila per produk jumlahnya nol", () => {
    expect(movementsNetZeroPerProduct([{ productId: "p", qty: 12 }, { productId: "p", qty: -12 }])).toBe(true);
    expect(movementsNetZeroPerProduct([{ productId: "p", qty: -5 }])).toBe(false);
  });
});
