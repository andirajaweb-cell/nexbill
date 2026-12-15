import { describe, expect, it } from "vitest";
import { REVERSAL_NOTE_PREFIX, flagLikelyDuplicates, reversalPolicy } from "./movement-reversal-rules";

const base = { note: null, refId: null, refIsPurchaseInvoice: false, refIsOpname: false, alreadyReversed: false };

describe("pembatalan baris kartu stok", () => {
  it("penjualan dobel & penyesuaian manual boleh dibatalkan langsung", () => {
    expect(reversalPolicy({ ...base, type: "sale_out", refId: "order-1" })).toEqual({ allowed: true, kind: "sale" });
    expect(reversalPolicy({ ...base, type: "adjustment", note: "Tambah unit" })).toEqual({ allowed: true, kind: "adjustment" });
    expect(reversalPolicy({ ...base, type: "waste" })).toEqual({ allowed: true, kind: "adjustment" });
    expect(reversalPolicy({ ...base, type: "adjustment", note: "Saldo awal kartu stok (rekonsiliasi)" })).toEqual({ allowed: true, kind: "ledger_only" });
  });
  it("baris berdokumen (belanja, void, retur) dibatalkan lewat dokumennya", () => {
    expect(reversalPolicy({ ...base, type: "purchase_in", refId: "inv", refIsPurchaseInvoice: true })).toEqual({ allowed: false, block: "purchase" });
    expect(reversalPolicy({ ...base, type: "adjustment", note: "Pembatalan/koreksi invoice pembelian X", refId: "inv", refIsPurchaseInvoice: true })).toEqual({ allowed: false, block: "purchase" });
    // Stock opname = penyesuaian, bukan kejadian — boleh dibatalkan per baris dari kartu stok.
    expect(reversalPolicy({ ...base, type: "adjustment", note: "Stock opname 9/12/2026" })).toEqual({ allowed: true, kind: "opname" });
    expect(reversalPolicy({ ...base, type: "adjustment", note: "Koreksi stock opname 9/12/2026" })).toEqual({ allowed: true, kind: "opname" });
    expect(reversalPolicy({ ...base, type: "adjustment", refId: "opn", refIsOpname: true })).toEqual({ allowed: true, kind: "opname" });
    expect(reversalPolicy({ ...base, type: "adjustment", note: "Void/refund item (order 1234)", refId: "order-1" })).toEqual({ allowed: false, block: "source_document" });
    expect(reversalPolicy({ ...base, type: "adjustment", note: "Stok awal" })).toEqual({ allowed: false, block: "system" });
    expect(reversalPolicy({ ...base, type: "adjustment", note: "Retur pembelian: rusak" })).toEqual({ allowed: false, block: "system" });
  });
  it("tidak bisa dibatalkan dua kali, pembalik tidak bisa dibalik", () => {
    expect(reversalPolicy({ ...base, type: "sale_out", alreadyReversed: true })).toEqual({ allowed: false, block: "already_reversed" });
    expect(reversalPolicy({ ...base, type: "adjustment", note: `${REVERSAL_NOTE_PREFIX}: sale_out — input dobel`, refId: "m1" })).toEqual({ allowed: false, block: "is_reversal" });
  });
  it("menandai baris kemungkinan dobel", () => {
    const r = (id: string, at: string, qty = -1, ref: string | null = "o1") => ({ id, type: "sale_out", qty, refId: ref, note: null, createdAt: at });
    const f = flagLikelyDuplicates([r("a", "2026-10-20T06:00:00Z"), r("b", "2026-10-20T06:00:30Z"), r("c", "2026-10-20T09:00:00Z"), r("d", "2026-10-20T09:01:00Z", -2)]);
    expect([...f]).toEqual(["b"]);
  });
});
