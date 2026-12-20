import { describe, expect, it } from "vitest";
import { classifyMovement, hppFixEntryDate, planMonthlyHpp, replayProductValue, type OrderHppRow, type TraceMovement } from "./inventory-trace-rules";

const mv = (id: string, at: string, qty: number, bucket: string, unitCost: number | null = null, type = qty > 0 ? "purchase_in" : "sale_out"): TraceMovement => ({
  id,
  type,
  qty,
  unitCost,
  effectiveAt: at,
  createdAt: at,
  bucket,
});

describe("replayProductValue", () => {
  it("menilai penjualan dengan harga rata-rata berjalan", () => {
    const r = replayProductValue(
      [mv("a", "2026-09-01T00:00:00Z", 10, "purchase:x", 1000), mv("b", "2026-09-02T00:00:00Z", 10, "purchase:y", 2000), mv("c", "2026-09-03T00:00:00Z", -4, "order:o1")],
      0
    );
    expect(r.buckets.get("order:o1")?.out).toBe(6000);
    expect(r.value).toBe(24000);
  });

  it("barang terjual saat stok minus dinilai dengan harga barang masuk berikutnya", () => {
    const r = replayProductValue([mv("s1", "2026-09-01T00:00:00Z", -3, "order:o1"), mv("p1", "2026-09-05T00:00:00Z", 10, "purchase:x", 2000)], 0);
    const o = r.buckets.get("order:o1")!;
    expect(o.out).toBe(6000);
    expect(o.unitsShort).toBe(3);
    expect(o.unitsNoCost).toBe(3);
    expect(r.qty).toBe(7);
    expect(r.value).toBe(14000);
    // Identitas: masuk − keluar = nilai akhir.
    expect(r.buckets.get("purchase:x")!.in - o.out).toBe(r.value);
  });

  it("urut menurut tanggal transaksi, bukan tanggal input", () => {
    const late = { ...mv("p", "2026-09-01T00:00:00Z", 5, "purchase:x", 1000), createdAt: "2026-12-20T00:00:00Z" };
    const r = replayProductValue([mv("s", "2026-09-10T00:00:00Z", -2, "order:o1"), late], 0);
    expect(r.buckets.get("order:o1")!.unitsShort).toBe(0);
    expect(r.buckets.get("order:o1")!.out).toBe(2000);
  });

  it("barang kembali (refund) mengurangi nilai keluar order yang sama", () => {
    const r = replayProductValue(
      [mv("p", "2026-09-01T00:00:00Z", 5, "purchase:x", 1000), mv("s", "2026-09-02T00:00:00Z", -2, "order:o1"), mv("r", "2026-09-03T00:00:00Z", 2, "order:o1", null, "adjustment")],
      0
    );
    const o = r.buckets.get("order:o1")!;
    expect(o.out - o.in).toBe(0);
    expect(r.value).toBe(5000);
  });
});

describe("planMonthlyHpp", () => {
  const rows: OrderHppRow[] = [
    { orderId: "a", period: "2026-09", expected: 3000, recorded: 0, diff: 3000, byCategory: { snack: 2000, drink: 1000 } },
    { orderId: "b", period: "2026-09", expected: 1000, recorded: 1000, diff: 0, byCategory: { snack: 1000 } },
    { orderId: "c", period: "2026-10", expected: 500, recorded: 700, diff: -200, byCategory: { drink: 500 } },
  ];
  it("mengelompokkan per bulan dan membagi per kategori", () => {
    const plan = planMonthlyHpp(rows, new Map());
    expect(plan.map((m) => [m.period, m.target, m.delta, m.orders])).toEqual([
      ["2026-09", 3000, 3000, 1],
      ["2026-10", -200, -200, 1],
    ]);
    expect(plan[0].byCategory).toEqual({ snack: 2000, drink: 1000 });
  });
  it("idempoten: koreksi yang sudah ada dikurangkan", () => {
    const plan = planMonthlyHpp(rows, new Map([["2026-09", 3000]]));
    expect(plan[0].delta).toBe(0);
    expect(plan[1].delta).toBe(-200);
  });
  it("bulan yang sudah dikoreksi tetapi selisihnya hilang dibalik", () => {
    const plan = planMonthlyHpp([], new Map([["2026-08", 500]]));
    expect(plan[0].delta).toBe(-500);
  });
});

describe("classifyMovement", () => {
  const docs = { orderStatus: new Map([["o1", "paid"], ["o2", "cancelled"], ["o3", "open"]]), invoiceIds: new Set(["inv"]), opnameIds: new Set(["op"]), movementIds: new Set(["m1"]) };
  it.each([
    [{ id: "x", type: "sale_out", qty: -1, note: null, refId: "o1" }, "order"],
    [{ id: "x", type: "sale_out", qty: -1, note: null, refId: "o2" }, "order_cancelled"],
    [{ id: "x", type: "sale_out", qty: -1, note: null, refId: "o3" }, "order_unpaid"],
    [{ id: "x", type: "purchase_in", qty: 5, note: null, refId: "inv" }, "purchase"],
    [{ id: "x", type: "adjustment", qty: -2, note: "Stock opname 9/12/2026", refId: null }, "opname"],
    [{ id: "x", type: "adjustment", qty: 4, note: "Stok awal", refId: null }, "opening"],
    [{ id: "x", type: "sale_out", qty: -1, note: null, refId: "gone" }, "deleted_order"],
    [{ id: "x", type: "adjustment", qty: -1, note: "rusak", refId: null }, "adjustment"],
  ])("%o → %s", (m, kind) => {
    expect(classifyMovement(m, docs).kind).toBe(kind);
  });
});

describe("hppFixEntryDate", () => {
  it("akhir bulan untuk bulan lalu, sekarang untuk bulan berjalan", () => {
    expect(hppFixEntryDate("2026-09", "2026-12-20T10:00:00.000Z")).toBe("2026-09-30T12:00:00.000Z");
    expect(hppFixEntryDate("2026-12", "2026-12-20T10:00:00.000Z")).toBe("2026-12-20T10:00:00.000Z");
  });
});
