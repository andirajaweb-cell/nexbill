import { describe, expect, it } from "vitest";
import { foldNegativeOpeningEquity } from "./balance-sheet-presentation";

const row = (accountId: string, code: string, debit: number, credit: number) => ({ accountId, code, isPostingAllowed: true, debit, credit, balance: credit - debit });

describe("foldNegativeOpeningEquity", () => {
  it("3400 minus digabung ke Modal Pemilik 3110 — total ekuitas tetap", () => {
    const rows = [row("cap", "3110", 0, 10_000_000), row("obe", "3400", 1_500_000, 300_000), row("ret", "3200", 0, 200_000)];
    const { rows: out, folded } = foldNegativeOpeningEquity(rows);
    expect(out.map((r) => r.code)).toEqual(["3110", "3200"]);
    expect(out[0]).toMatchObject({ balance: 8_800_000, mergedAccountIds: ["obe"] });
    expect(folded).toEqual({ accountId: "obe", amount: -1_200_000 });
    expect(out.reduce((s, r) => s + r.balance, 0)).toBe(rows.reduce((s, r) => s + r.balance, 0));
  });
  it("3400 plus atau nol tetap tampil sendiri", () => {
    const rows = [row("cap", "3110", 0, 1000), row("obe", "3400", 0, 500)];
    expect(foldNegativeOpeningEquity(rows)).toEqual({ rows, folded: null });
    const zero = [row("cap", "3110", 0, 1000), row("obe", "3400", 200, 200)];
    expect(foldNegativeOpeningEquity(zero).folded).toBeNull();
  });
  it("tanpa akun Modal Pemilik tidak diubah", () => {
    const rows = [row("obe", "3400", 900, 0)];
    expect(foldNegativeOpeningEquity(rows).rows).toBe(rows);
  });
});
