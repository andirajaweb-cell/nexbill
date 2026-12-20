import { describe, it, expect } from "vitest";
import { filterLedgerLines, ledgerDescriptionOptions, ledgerSourceLink, ledgerVoidPolicy, likelyDuplicateIds, type LedgerLineLike } from "./ledger-actions";

const line = (p: Partial<LedgerLineLike> & { journalEntryId: string }): LedgerLineLike => ({
  entryDate: "2026-11-11T06:04:36.000Z",
  reference: null,
  description: "Penyesuaian stok — Indomie (+2)",
  sourceType: "inventory_adjustment",
  sourceId: null,
  status: "posted",
  amount: 10982,
  ...p,
});

describe("ledgerSourceLink", () => {
  it("membuka halaman asal yang benar per jenis sumber", () => {
    expect(ledgerSourceLink({ sourceType: "pos", sourceId: "o1", reference: null })).toBe("/dashboard/transactions?orderId=o1");
    expect(ledgerSourceLink({ sourceType: "inventory_adjustment", sourceId: "op-1", reference: "OPN-07911786" })).toBe("/dashboard/inventory?opname=op-1");
    expect(ledgerSourceLink({ sourceType: "inventory_adjustment", sourceId: "mv-1", reference: "ADJ-8805b058" })).toBe("/dashboard/inventory?tab=produk");
    expect(ledgerSourceLink({ sourceType: "purchase_invoice", sourceId: "x", reference: null })).toBe("/dashboard/inventory?tab=belanja");
    expect(ledgerSourceLink({ sourceType: "depreciation", sourceId: null, reference: null })).toBe("/dashboard/assets");
    expect(ledgerSourceLink({ sourceType: "manual", sourceId: null, reference: null })).toBe("/dashboard/accounting?tab=jurnal");
  });
  it("order tanpa id dan sumber tak dikenal tidak punya link", () => {
    expect(ledgerSourceLink({ sourceType: "rental", sourceId: null, reference: null })).toBeNull();
    expect(ledgerSourceLink({ sourceType: "aneh", sourceId: "x", reference: null })).toBeNull();
  });
});

describe("ledgerVoidPolicy", () => {
  it("koreksi persediaan & jurnal manual boleh dibatalkan langsung; lainnya lewat modul asal", () => {
    expect(ledgerVoidPolicy({ sourceType: "inventory_adjustment", status: "posted" })).toBe("source");
    expect(ledgerVoidPolicy({ sourceType: "inventory_adjustment", status: "posted" }, { isDuplicate: true })).toBe("journal");
    expect(ledgerVoidPolicy({ sourceType: "manual", status: "posted" })).toBe("journal");
    expect(ledgerVoidPolicy({ sourceType: "pos", status: "posted" })).toBe("source");
  });
  it("jurnal yang sudah batal atau jurnal pembalik tidak bisa dibatalkan lagi", () => {
    expect(ledgerVoidPolicy({ sourceType: "inventory_adjustment", status: "void" })).toBe("none");
    expect(ledgerVoidPolicy({ sourceType: "inventory_adjustment", status: "posted", isReversal: true })).toBe("none");
  });
});

describe("likelyDuplicateIds", () => {
  it("stock opname yang terposting dua kali (referensi + nominal sama): yang lebih baru ditandai", () => {
    const d = likelyDuplicateIds([
      line({ journalEntryId: "b", entryDate: "2026-11-11T06:04:37.000Z", reference: "OPN-07911786", sourceId: "op", description: "Opname" }),
      line({ journalEntryId: "a", entryDate: "2026-11-11T06:04:36.000Z", reference: "OPN-07911786", sourceId: "op", description: "Opname" }),
    ]);
    expect([...d]).toEqual(["b"]);
  });

  it("penyesuaian stok terkirim dua kali dalam 2 menit (referensi berbeda) ikut ditandai", () => {
    const d = likelyDuplicateIds([
      line({ journalEntryId: "x1", entryDate: "2026-09-26T17:48:14.000Z", reference: "ADJ-8c107a31", amount: 15100 }),
      line({ journalEntryId: "x2", entryDate: "2026-09-26T17:48:17.000Z", reference: "ADJ-8805b058", amount: 15100 }),
    ]);
    expect([...d]).toEqual(["x2"]);
  });

  it("tidak menandai nominal berbeda, jeda > 2 menit, jurnal batal, atau pembalik", () => {
    const d = likelyDuplicateIds([
      line({ journalEntryId: "p1", entryDate: "2026-09-26T17:00:00.000Z", reference: "ADJ-1" }),
      line({ journalEntryId: "p2", entryDate: "2026-09-26T17:00:30.000Z", reference: "ADJ-2", amount: 999 }),
      line({ journalEntryId: "p3", entryDate: "2026-09-26T17:05:00.000Z", reference: "ADJ-3" }),
      line({ journalEntryId: "p4", entryDate: "2026-09-26T17:05:10.000Z", reference: "ADJ-4", status: "void" }),
      line({ journalEntryId: "p5", entryDate: "2026-09-26T17:05:20.000Z", reference: "ADJ-5", isReversal: true }),
    ]);
    expect([...d]).toEqual([]);
  });

  it("tiga kali terkirim: dua yang terakhir ditandai", () => {
    const d = likelyDuplicateIds([
      line({ journalEntryId: "t1", entryDate: "2026-10-05T07:05:40.000Z", reference: "ADJ-a" }),
      line({ journalEntryId: "t2", entryDate: "2026-10-05T07:05:44.000Z", reference: "ADJ-b" }),
      line({ journalEntryId: "t3", entryDate: "2026-10-05T07:05:50.000Z", reference: "ADJ-c" }),
    ]);
    expect([...d].sort()).toEqual(["t2", "t3"]);
  });
});

describe("filterLedgerLines / ledgerDescriptionOptions", () => {
  const base = { reference: null, sourceType: "inventory_adjustment", sourceId: null, status: "posted" as const, amount: 1 };
  const rows = [
    { ...base, journalEntryId: "a", entryDate: "2026-12-15T02:00:00.000Z", description: "Persediaan berkurang", reference: "OPN-BTL-1" },
    { ...base, journalEntryId: "b", entryDate: "2026-12-14T16:59:00.000Z", description: "Persediaan bertambah" }, // 14 Des 23.59 WIB
    { ...base, journalEntryId: "c", entryDate: "2026-11-30T10:00:00.000Z", description: "x", lineDescription: "Persediaan berkurang" },
    { ...base, journalEntryId: "d", entryDate: "2025-12-15T10:00:00.000Z", description: "Persediaan bertambah" },
  ];
  it("per tanggal / bulan / tahun memakai rentang WIB", () => {
    expect(filterLedgerLines(rows, { range: { start: "2026-12-14T17:00:00.000Z", end: "2026-12-15T17:00:00.000Z" } }).map((r) => r.journalEntryId)).toEqual(["a"]);
    expect(filterLedgerLines(rows, { range: { start: "2026-11-30T17:00:00.000Z", end: "2026-12-31T17:00:00.000Z" } }).map((r) => r.journalEntryId)).toEqual(["a", "b"]);
    expect(filterLedgerLines(rows, { range: null }).length).toBe(4);
  });
  it("keterangan persis (keterangan baris menang) dan pencarian bebas", () => {
    expect(filterLedgerLines(rows, { description: "Persediaan berkurang" }).map((r) => r.journalEntryId)).toEqual(["a", "c"]);
    expect(filterLedgerLines(rows, { query: "opn-btl" }).map((r) => r.journalEntryId)).toEqual(["a"]);
    expect(filterLedgerLines(rows, { description: "Persediaan bertambah", query: "zzz" })).toEqual([]);
  });
  it("opsi keterangan terurut dari yang terbanyak", () => {
    expect(ledgerDescriptionOptions(rows)).toEqual([
      { label: "Persediaan berkurang", count: 2 },
      { label: "Persediaan bertambah", count: 2 },
    ]);
  });
});

describe("jurnal koreksi KOREKSI-BTL tidak pernah ditandai ganda", () => {
  it("referensi & nominal sama tetap bukan ganda", () => {
    const a = line({ journalEntryId: "k1", reference: "KOREKSI-BTL-26307a35", sourceType: "inventory_adjustment", sourceId: "r2", amount: 203843 });
    const b = line({ journalEntryId: "k2", reference: "KOREKSI-BTL-26307a35", sourceType: "inventory_adjustment", sourceId: "r2", amount: 203843 });
    expect([...likelyDuplicateIds([a, b])]).toEqual([]);
  });
});

