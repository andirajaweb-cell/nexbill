import { describe, expect, it } from "vitest";
import { stockCardForPeriod, stockCardPeriodRange, buildStockCard, withoutHiddenRows, stockCardBreakdown, stockCardCategory, effectiveMovementTime, isoDateKeys, isValidIdempotencyKey, isValidCountTime, itemCountedAt, legacyOpnameNoteDate, movementsAfterCount, movementsAfterCountSplit, opnameDifference, stockAtCountTime } from "./opname-timing";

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

describe("rumus stok pada waktu hitung & kartu stok (teori perpetual inventory)", () => {
  it("Q(t) = Q_sekarang − masuk sesudah t + keluar sesudah t", () => {
    // Contoh kartu stok Aqua: awal 100, beli 50, jual 10, jual 5, retur 2, adjustment −1 → 136.
    const t = "2026-12-10T05:00:00.000Z"; // sesudah pembelian, sebelum penjualan
    const moves = [
      { productId: "aqua", qty: 100, effectiveAt: "2026-12-01T00:00:00.000Z" },
      { productId: "aqua", qty: 50, effectiveAt: "2026-12-09T00:00:00.000Z" },
      { productId: "aqua", qty: -10, effectiveAt: "2026-12-10T06:00:00.000Z" },
      { productId: "aqua", qty: -5, effectiveAt: "2026-12-11T06:00:00.000Z" },
      { productId: "aqua", qty: 2, effectiveAt: "2026-12-12T06:00:00.000Z" },
      { productId: "aqua", qty: -1, effectiveAt: "2026-12-13T06:00:00.000Z" },
    ];
    const split = movementsAfterCountSplit(moves, new Map([["aqua", t]]));
    expect(split.get("aqua")).toEqual({ in: 2, out: 16 });
    expect(stockAtCountTime(136, split.get("aqua"))).toBe(150); // = 100 + 50, saldo kartu stok pada t
    expect(stockAtCountTime(136, undefined)).toBe(136);
  });

  it("kartu stok: saldo berjalan, total masuk/keluar, dan selisih terhadap stok sistem", () => {
    const m = (id: string, qty: number, at: string) => ({ id, type: qty > 0 ? "purchase_in" : "sale_out", qty, note: null, effectiveAt: at, createdAt: at });
    const card = buildStockCard([m("b", 50, "2026-12-09T00:00:00Z"), m("a", 100, "2026-12-01T00:00:00Z"), m("c", -10, "2026-12-10T00:00:00Z")], 140);
    expect(card.rows.map((r) => r.balance)).toEqual([100, 150, 140]);
    expect([card.totalIn, card.totalOut, card.ledgerBalance, card.gap]).toEqual([150, 10, 140, 0]);
    // Produk lama tanpa baris "Stok awal": stok sistem 140 tapi kartu hanya mencatat +50 −10.
    expect(buildStockCard([m("b", 50, "2026-12-09T00:00:00Z"), m("c", -10, "2026-12-10T00:00:00Z")], 140).gap).toBe(100);
  });

  it("koreksi opname berlaku pada jam hitungnya; catatan opname lama dikenali", () => {
    expect(effectiveMovementTime("2026-12-10T03:00:00.000Z", "2026-12-09T14:00:00.000Z")).toBe("2026-12-09T14:00:00.000Z");
    expect(legacyOpnameNoteDate("Stock opname 9/12/2026")).toBe("2026-12-09");
    expect(legacyOpnameNoteDate("Koreksi stock opname 9/12/2026")).toBe("2026-12-09");
    expect(legacyOpnameNoteDate("Pembatalan stock opname 19/12/2026")).toBe("2026-12-19");
    expect(legacyOpnameNoteDate("Retur pembelian")).toBeNull();
    expect(isoDateKeys("2026-12-09T20:00:00.000Z")).toEqual(["2026-12-09", "2026-12-10"]);
  });
});

describe("kunci idempoten Mode Hitung", () => {
  it("UUID diterima, isian aneh ditolak", () => {
    expect(isValidIdempotencyKey("3f2b8c1e-9a4d-4c7e-8b21-0d5e6f7a8b9c")).toBe(true);
    expect(isValidIdempotencyKey("short")).toBe(false);
    expect(isValidIdempotencyKey("idem'; drop table--")).toBe(false);
    expect(isValidIdempotencyKey(123)).toBe(false);
  });
});

describe("filter periode kartu stok", () => {
  it("rentang WIB untuk tanggal, bulan, tahun", () => {
    expect(stockCardPeriodRange("day", "2026-10-20")).toEqual({ start: "2026-10-19T17:00:00.000Z", end: "2026-10-20T17:00:00.000Z" });
    expect(stockCardPeriodRange("month", "2026-12")).toEqual({ start: "2026-11-30T17:00:00.000Z", end: "2026-12-31T17:00:00.000Z" });
    expect(stockCardPeriodRange("year", "2026")).toEqual({ start: "2025-12-31T17:00:00.000Z", end: "2026-12-31T17:00:00.000Z" });
    expect(stockCardPeriodRange("month", "2026-1")).toBeNull();
    expect(stockCardPeriodRange("all", "")).toBeNull();
  });
  it("saldo awal periode + Σ masuk − Σ keluar = saldo akhir periode", () => {
    const m = (id: string, qty: number, at: string) => ({ id, type: "x", qty, note: null, effectiveAt: at, createdAt: at });
    const card = buildStockCard([m("a", 12, "2026-09-24T05:00:00Z"), m("b", -1, "2026-10-18T04:00:00Z"), m("c", 12, "2026-10-20T05:00:00Z"), m("d", -2, "2026-11-02T05:00:00Z")], 21);
    const oct = stockCardForPeriod(card.rows, stockCardPeriodRange("month", "2026-10"));
    expect(oct.opening).toBe(12);
    expect([oct.totalIn, oct.totalOut, oct.closing]).toEqual([12, 1, 23]);
    expect(oct.rows.map((r) => r.id)).toEqual(["b", "c"]);
    expect(stockCardForPeriod(card.rows, null).closing).toBe(21);
  });
});

describe("withoutHiddenRows (kartu stok bersih)", () => {
  it("pasangan dibatalkan + pembatalannya disembunyikan, saldo dihitung ulang, saldo akhir sama", () => {
    const at = "2026-11-11T00:06:00.000Z";
    const card = buildStockCard(
      [
        { id: "a", type: "adjustment", qty: -10, note: "Stock opname 10/11/2026", createdAt: at, effectiveAt: at },
        { id: "b", type: "adjustment", qty: 7, note: "Stock opname 10/11/2026", createdAt: at, effectiveAt: at },
        { id: "c", type: "adjustment", qty: -7, note: "Pembatalan baris dobel: Stock opname", createdAt: at, effectiveAt: at },
        { id: "d", type: "purchase_in", qty: 12, note: "Belanja", createdAt: "2026-11-13T05:00:00.000Z", effectiveAt: "2026-11-13T05:00:00.000Z" },
      ],
      -1
    );
    const clean = withoutHiddenRows(card.rows, (r) => r.id === "b" || r.id === "c");
    expect(clean.rows.map((r) => [r.id, r.balance])).toEqual([["a", -10], ["d", 2]]);
    expect(clean.rows.at(-1)!.balance).toBe(card.ledgerBalance);
    expect(clean.totalIn).toBe(12);
    expect(clean.totalOut).toBe(10);
  });
});

describe("rumus kartu stok per jenis mutasi", () => {
  it("mengelompokkan belanja, penjualan, opname, penyesuaian, stok awal", () => {
    expect(stockCardCategory({ type: "purchase_in", note: "Penerimaan PO a3ca17a0" })).toBe("purchase");
    expect(stockCardCategory({ type: "adjustment", note: "Pembatalan/koreksi invoice pembelian BLJ-1 — Diedit" })).toBe("purchase");
    expect(stockCardCategory({ type: "sale_out", note: null })).toBe("sale");
    expect(stockCardCategory({ type: "adjustment", note: "Void order (order 54d2621d)" })).toBe("sale");
    expect(stockCardCategory({ type: "adjustment", note: "Hapus transaksi (Owner) (order 54d2621d)" })).toBe("sale");
    expect(stockCardCategory({ type: "adjustment", note: "Stock opname 16/12/2026" })).toBe("opname");
    expect(stockCardCategory({ type: "adjustment", note: "Stok awal" })).toBe("opening");
    expect(stockCardCategory({ type: "adjustment", note: "Pembatalan baris dobel: sale_out — Input dobel" })).toBe("sale");
    expect(stockCardCategory({ type: "adjustment", note: "Pembatalan baris dobel: Stock opname 9/12/2026 — x" })).toBe("opname");
    expect(stockCardCategory({ type: "adjustment", note: "" })).toBe("adjustment");
  });
  it("Σ per jenis = saldo (stok = awal + belanja − penjualan ± opname ± penyesuaian)", () => {
    const rows = [
      { type: "purchase_in", note: "Belanja supplier", qty: 312 },
      { type: "sale_out", note: null, qty: -229 },
      { type: "adjustment", note: "Stock opname 16/12/2026", qty: -83 },
    ];
    const b = stockCardBreakdown(rows);
    expect(b).toEqual({ opening: 0, purchase: 312, sale: -229, opname: -83, adjustment: 0 });
    expect(Object.values(b).reduce((s, v) => s + v, 0)).toBe(0);
  });
});
