/**
 * Penyajian Neraca — MURNI, diuji di balance-sheet-presentation.test.ts.
 *
 * Keputusan pemilik (2026-12-15): selisih stok (opname/penyesuaian) tetap dikoreksi ke ekuitas 3400
 * (Ekuitas Saldo Awal / Koreksi Persediaan) dan tidak masuk Laba Rugi. Bila saldo 3400 MINUS, baris
 * itu tidak ditampilkan sendiri di Neraca: saldonya digabung ke Modal Pemilik (3110). Total ekuitas
 * tidak berubah sehingga Neraca tetap seimbang; jurnal tetap di 3400 (buku besar / Neraca Saldo tidak
 * diubah), dan rincian Modal Pemilik ikut menampilkan baris 3400 (mergedAccountIds).
 */

export const OPENING_EQUITY_CODE = "3400";
export const OWNER_CAPITAL_CODE = "3110";

export interface FoldableRow {
  accountId: string;
  code: string;
  isPostingAllowed: boolean;
  debit: number;
  credit: number;
  balance: number;
}

export function foldNegativeOpeningEquity<T extends FoldableRow>(rows: T[]): { rows: (T & { mergedAccountIds?: string[] })[]; folded: { accountId: string; amount: number } | null } {
  const opening = rows.find((r) => r.code === OPENING_EQUITY_CODE && r.isPostingAllowed);
  const capital = rows.find((r) => r.code === OWNER_CAPITAL_CODE && r.isPostingAllowed);
  if (!opening || !capital || !(opening.balance <= -0.005)) return { rows, folded: null };
  const out = rows
    .filter((r) => r.accountId !== opening.accountId)
    .map((r) =>
      r.accountId === capital.accountId
        ? { ...r, debit: r.debit + opening.debit, credit: r.credit + opening.credit, balance: r.balance + opening.balance, mergedAccountIds: [opening.accountId] }
        : r
    );
  return { rows: out, folded: { accountId: opening.accountId, amount: opening.balance } };
}
