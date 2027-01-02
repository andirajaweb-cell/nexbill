import { describe, expect, it } from "vitest";
import { depositReason } from "./deposit-trace";
import { revivedTails } from "./integrity";

describe("depositReason", () => {
  it("minus yang tertutup jurnal DP batal bisa dipulihkan", () => {
    expect(depositReason(-50000, 50000, "paid")).toContain("bisa dipulihkan");
  });
  it("minus tanpa jurnal DP batal yang cukup harus dicek manual", () => {
    expect(depositReason(-50000, 0, "paid")).toContain("cek manual");
    expect(depositReason(-50000, 20000, "paid")).toContain("cek manual");
    expect(depositReason(-50000, 0, null)).toContain("bukan dari order");
  });
  it("sisa DP dibedakan menurut status order", () => {
    expect(depositReason(5000, 0, "paid")).toContain("sisa DP");
    expect(depositReason(5000, 0, "open")).toContain("belum terpakai");
    expect(depositReason(5000, 0, "cancelled")).toContain("order batal");
  });
});

describe("revivedTails", () => {
  it("hanya rantai genap, dengan anggota terakhirnya", () => {
    const t = revivedTails([
      { root: "a", id: "a1", depth: 1 },
      { root: "b", id: "b2", depth: 2 },
      { root: "b", id: "b1", depth: 1 },
      { root: "c", id: "c1", depth: 1 },
      { root: "c", id: "c2", depth: 2 },
      { root: "c", id: "c3", depth: 3 },
    ]);
    expect([...t]).toEqual([["b", "b2"]]);
  });
});
