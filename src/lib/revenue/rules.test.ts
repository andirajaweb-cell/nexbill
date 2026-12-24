import { describe, expect, it } from "vitest";
import { accrualInRange, allocateCash, allocateDeferredIntake, allocateInstant, allocateTimeBased, sumAllocations } from "./rules";
import type { Allocation } from "./types";

// Golden test: mengunci angka aturan alokasi (docs/REVENUE-ENGINE-DESIGN.md). Kalau angka di sini
// berubah tanpa sengaja saat Fase 2, tes gagal — itu jaring pengaman supaya migrasi tidak menggeser
// pendapatan. WIB (+07:00) dipakai eksplisit di semua tanggal.

describe("rental per-waktu — sesi lintas tengah malam dibagi per menit", () => {
  it("23.00-01.00 (60/60) Rp12.000 → 6.000 ke 23 Des, 6.000 ke 24 Des", () => {
    const allocs = allocateTimeBased({
      startedAt: "2026-12-23T23:00:00+07:00",
      endedAt: "2026-12-24T01:00:00+07:00",
      businessDate: "2026-12-24T01:00:00+07:00",
      amount: 12000,
      category: "rental",
      accountCode: "4110",
    });
    expect(allocs).toEqual([
      { day: "2026-12-23", basis: "accrual", category: "rental", accountCode: "4110", amount: 6000 },
      { day: "2026-12-24", basis: "accrual", category: "rental", accountCode: "4110", amount: 6000 },
    ]);
    // Dilihat "Hari Ini" (24 Des) = 6.000; "Kemarin" (23 Des) = 6.000; totalnya tetap 12.000.
    expect(accrualInRange(allocs, "2026-12-24", "2026-12-24")).toBe(6000);
    expect(accrualInRange(allocs, "2026-12-23", "2026-12-23")).toBe(6000);
    expect(accrualInRange(allocs)).toBe(12000);
  });

  it("23.30-01.00 (30/60) Rp9.000 → 3.000 ke 23 Des, 6.000 ke 24 Des; sisa pembulatan ke hari terakhir", () => {
    const allocs = allocateTimeBased({
      startedAt: "2026-12-23T23:30:00+07:00",
      endedAt: "2026-12-24T01:00:00+07:00",
      businessDate: "2026-12-24T01:00:00+07:00",
      amount: 9000,
      category: "rental",
      accountCode: "4110",
    });
    expect(allocs.map((a) => [a.day, a.amount])).toEqual([
      ["2026-12-23", 3000],
      ["2026-12-24", 6000],
    ]);
    expect(allocs.reduce((s, a) => s + a.amount, 0)).toBe(9000); // total utuh
  });

  it("sesi satu hari (10.00-12.00) Rp8.000 → penuh di Business Date, tak dibagi", () => {
    const allocs = allocateTimeBased({
      startedAt: "2026-12-24T10:00:00+07:00",
      endedAt: "2026-12-24T12:00:00+07:00",
      businessDate: "2026-12-24T12:00:00+07:00",
      amount: 8000,
      category: "rental_pc",
      accountCode: "4190",
    });
    expect(allocs).toEqual([{ day: "2026-12-24", basis: "accrual", category: "rental_pc", accountCode: "4190", amount: 8000 }]);
  });
});

describe("instan — F&B/produk/PPOB penuh di satu tanggal", () => {
  it("F&B jam 23.30 → penuh di 23 Des (tidak ikut dibagi walau rentalnya lintas hari)", () => {
    expect(allocateInstant({ day: "2026-12-23T23:30:00+07:00", amount: 2000, category: "fnb", accountCode: "4210" })).toEqual([
      { day: "2026-12-23", basis: "accrual", category: "fnb", accountCode: "4210", amount: 2000 },
    ]);
  });
  it("nominal nol tidak menghasilkan alokasi", () => {
    expect(allocateInstant({ day: "2026-12-24T00:00:00+07:00", amount: 0, category: "product", accountCode: "4310" })).toEqual([]);
  });
});

describe("DP / saldo member — kas masuk, pendapatan ditangguhkan", () => {
  it("DP Rp50.000 → kas 50.000 di hari bayar, akrual 0 (deferred)", () => {
    const allocs = allocateDeferredIntake({ paidAt: "2026-12-24T09:00:00+07:00", amount: 50000 });
    expect(allocs).toEqual([
      { day: "2026-12-24", basis: "cash", category: "deferred", accountCode: null, amount: 50000 },
      { day: "2026-12-24", basis: "accrual", category: "deferred", accountCode: null, amount: 0 },
    ]);
    expect(accrualInRange(allocs)).toBe(0); // pendapatan belum diakui
  });
});

describe("kas vs akrual terpisah; ringkasan", () => {
  it("kas = uang masuk penuh di tanggal bayar", () => {
    expect(allocateCash([{ paidAt: "2026-12-24T01:00:00+07:00", amount: 22000 }])).toEqual([
      { day: "2026-12-24", basis: "cash", category: "other", accountCode: null, amount: 22000 },
    ]);
  });

  it("sumAllocations menjumlahkan per hari|basis|kategori", () => {
    const allocs: Allocation[] = [
      ...allocateTimeBased({ startedAt: "2026-12-23T23:00:00+07:00", endedAt: "2026-12-24T01:00:00+07:00", businessDate: "2026-12-24T01:00:00+07:00", amount: 12000, category: "rental", accountCode: "4110" }),
      ...allocateInstant({ day: "2026-12-23T23:30:00+07:00", amount: 2000, category: "fnb", accountCode: "4210" }),
      ...allocateCash([{ paidAt: "2026-12-24T01:00:00+07:00", amount: 14000 }]),
    ];
    const sum = sumAllocations(allocs);
    expect(sum.get("2026-12-23|accrual|rental")).toBe(6000);
    expect(sum.get("2026-12-24|accrual|rental")).toBe(6000);
    expect(sum.get("2026-12-23|accrual|fnb")).toBe(2000);
    expect(sum.get("2026-12-24|cash|other")).toBe(14000);
  });
});
