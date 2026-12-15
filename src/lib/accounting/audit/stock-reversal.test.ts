import { describe, expect, it } from "vitest";
import { misplacedReversalCorrection } from "./stock-reversal";

describe("misplacedReversalCorrection", () => {
  it("memindah kredit 5340 yang hidup lagi ke Koreksi Persediaan", () => {
    const { lines, amount } = misplacedReversalCorrection([{ accountId: "5340", debit: 0, credit: 1_229_551 }], "3400");
    expect(amount).toBe(1_229_551);
    expect(lines).toEqual([
      { accountId: "5340", debit: 1_229_551, credit: 0, description: "Koreksi pembatalan kartu stok (salah jurnal)" },
      { accountId: "3400", debit: 0, credit: 1_229_551, description: "Koreksi persediaan" },
    ]);
  });
  it("baris yang sudah di Koreksi Persediaan tidak diubah", () => {
    expect(misplacedReversalCorrection([{ accountId: "3400", debit: 0, credit: 500 }], "3400")).toEqual({ lines: [], amount: 0 });
  });
  it("arah sebaliknya (debit) juga seimbang", () => {
    const { lines, amount } = misplacedReversalCorrection([{ accountId: "5340", debit: 300, credit: 0 }], "3400");
    expect(amount).toBe(-300);
    expect(lines.reduce((s, l) => s + l.debit - l.credit, 0)).toBe(0);
  });
});
