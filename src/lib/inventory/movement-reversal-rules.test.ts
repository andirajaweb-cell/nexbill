import { describe, expect, it } from "vitest";
import { REVERSAL_NOTE_PREFIX, flagLikelyDuplicates, invoiceCorrectionHistory, reversalPolicy } from "./movement-reversal-rules";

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
    // Stok awal produk boleh dihapus dari kartu stok (jurnal Stok Awal dibalik) — sejak 2026-12-16.
    expect(reversalPolicy({ ...base, type: "adjustment", note: "Stok awal" })).toEqual({ allowed: true, kind: "opening" });
    expect(reversalPolicy({ ...base, type: "adjustment", note: "Stok awal", alreadyReversed: true })).toEqual({ allowed: false, block: "already_reversed" });
    expect(reversalPolicy({ ...base, type: "adjustment", note: "Retur pembelian: rusak" })).toEqual({ allowed: false, block: "system" });
    // Stok kembali dari transaksi yang dihapus permanen: ordernya sudah tidak ada → boleh dibatalkan di kartu stok.
    expect(reversalPolicy({ ...base, type: "adjustment", note: "Hapus transaksi (Owner) (order 54d2621d)", refId: "54d2621d-x", refIsDeletedOrder: true })).toEqual({ allowed: true, kind: "deleted_order" });
    expect(reversalPolicy({ ...base, type: "adjustment", note: "Hapus transaksi (Owner) (order 54d2621d)", refId: "54d2621d-x" })).toEqual({ allowed: false, block: "source_document" });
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

describe("invoiceCorrectionHistory", () => {
  const inv = new Set(["INV"]);
  const row = (id: string, qty: number, note: string, createdAt: string, refId = "INV") => ({ id, qty, note, refId, createdAt });
  it("invoice yang diedit 3x: riwayat disembunyikan, baris terakhir tetap, tidak ditandai dobel", () => {
    const rows = [
      row("a", 40, "Belanja supplier BLJ-1", "2026-12-14T12:52:00Z"),
      row("b", -40, "Pembatalan/koreksi invoice pembelian BLJ-1 — Diedit: x", "2026-12-15T02:26:00Z"),
      row("c", 40, "Belanja supplier BLJ-1 (dikoreksi)", "2026-12-15T02:26:01Z"),
      row("d", -40, "Pembatalan/koreksi invoice pembelian BLJ-1 — Diedit: x", "2026-12-16T02:21:00Z"),
      row("e", 40, "Belanja supplier BLJ-1 (dikoreksi)", "2026-12-16T02:21:01Z"),
      row("s", -3, "Penjualan", "2026-12-16T03:00:00Z", "order1"),
    ];
    const { superseded, corrected } = invoiceCorrectionHistory(rows, inv);
    expect([...superseded].sort()).toEqual(["a", "b", "c", "d"]);
    expect(corrected.has("e")).toBe(true);
    expect(corrected.has("s")).toBe(false);
  });
  it("invoice tanpa koreksi tidak diubah; riwayat yang tidak nol tidak disembunyikan", () => {
    expect(invoiceCorrectionHistory([row("a", 40, "Belanja supplier BLJ-1", "2026-12-14T00:00:00Z")], inv).superseded.size).toBe(0);
    const odd = [row("a", 40, "Belanja supplier", "2026-12-14T00:00:00Z"), row("b", -30, "Pembatalan/koreksi invoice pembelian X", "2026-12-15T00:00:00Z")];
    expect(invoiceCorrectionHistory(odd, inv).superseded.size).toBe(0);
  });
  it("pembatalan & catat ulang bercap waktu sama: pembatalan dianggap lebih dulu", () => {
    const rows = [
      row("z1", 40, "Belanja supplier BLJ-1", "2026-12-14T00:00:00Z"),
      row("a9", 40, "Belanja supplier BLJ-1 (dikoreksi)", "2026-12-16T02:21:00Z"),
      row("b1", -40, "Pembatalan/koreksi invoice pembelian BLJ-1 — Diedit: x", "2026-12-16T02:21:00Z"),
    ];
    expect([...invoiceCorrectionHistory(rows, inv).superseded].sort()).toEqual(["b1", "z1"]);
  });
});
