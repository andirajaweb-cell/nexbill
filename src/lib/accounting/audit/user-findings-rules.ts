/**
 * Internal Control › Kesalahan per user (tab Audit) — MURNI, diuji di user-findings-rules.test.ts.
 *
 * Setiap koreksi/aksi berisiko yang tercatat (log audit, baris kartu stok yang dibatalkan, opname
 * yang mengenolkan banyak produk) menjadi satu temuan dengan dua peran:
 *  - originator ("pembuat input"): staf yang input aslinya dikoreksi — sumber kesalahannya;
 *  - actor ("pelaku koreksi"): staf yang membatalkan/menghapus/mengubah.
 * Keduanya bisa orang yang sama. Temuan bukan tuduhan: koreksi yang wajar tetap tercatat supaya
 * pola (mis. satu kasir yang terus di-void) terlihat.
 */

export type FindingSeverity = "high" | "medium" | "low";

export type FindingCategory =
  | "transaction_deleted"
  | "transaction_void"
  | "item_void"
  | "refund"
  | "transaction_correction"
  | "stock_row_reversed"
  | "purchase_invoice_correction"
  | "purchase_invoice_deleted"
  | "purchase_order_deleted"
  | "opname_mass_zero"
  | "opname_changed"
  | "journal_deleted"
  | "manual_discount"
  | "shift_changed"
  | "ppob_changed"
  | "cash_changed";

export const FINDING_CATEGORIES: FindingCategory[] = [
  "transaction_deleted",
  "transaction_void",
  "item_void",
  "refund",
  "transaction_correction",
  "stock_row_reversed",
  "purchase_invoice_correction",
  "purchase_invoice_deleted",
  "purchase_order_deleted",
  "opname_mass_zero",
  "opname_changed",
  "journal_deleted",
  "manual_discount",
  "shift_changed",
  "ppob_changed",
  "cash_changed",
];

/** Aksi log audit → kategori temuan & tingkat risikonya. */
export const ACTION_RULES: Record<string, { category: FindingCategory; severity: FindingSeverity }> = {
  delete_order: { category: "transaction_deleted", severity: "high" },
  void_order: { category: "transaction_void", severity: "medium" },
  void_item: { category: "item_void", severity: "low" },
  delete_order_item: { category: "item_void", severity: "medium" },
  cancel_kitchen_item: { category: "item_void", severity: "low" },
  refund_order: { category: "refund", severity: "medium" },
  correct_payment: { category: "transaction_correction", severity: "medium" },
  correct_rental_charge: { category: "transaction_correction", severity: "medium" },
  correct_order_date: { category: "transaction_correction", severity: "medium" },
  edit_purchase_invoice: { category: "purchase_invoice_correction", severity: "low" },
  cancel_purchase_invoice: { category: "purchase_invoice_correction", severity: "medium" },
  permanently_delete_purchase_invoice: { category: "purchase_invoice_deleted", severity: "high" },
  cancel_purchase_order: { category: "purchase_order_deleted", severity: "medium" },
  edit_stock_opname: { category: "opname_changed", severity: "low" },
  delete_stock_opname: { category: "opname_changed", severity: "medium" },
  ledger_journal_void: { category: "journal_deleted", severity: "high" },
  manual_discount: { category: "manual_discount", severity: "low" },
  edit_shift: { category: "shift_changed", severity: "medium" },
  delete_shift: { category: "shift_changed", severity: "high" },
  edit_ppob_transaction: { category: "ppob_changed", severity: "medium" },
  void_ppob_transaction: { category: "ppob_changed", severity: "medium" },
  delete_ppob_transaction: { category: "ppob_changed", severity: "high" },
  void_cash_deposit: { category: "cash_changed", severity: "medium" },
  edit_cash_deposit: { category: "cash_changed", severity: "medium" },
  void_cash_transfer: { category: "cash_changed", severity: "medium" },
  edit_cash_transfer: { category: "cash_changed", severity: "medium" },
};

export const AUDITED_ACTIONS = Object.keys(ACTION_RULES);

/** Opname dianggap "mengenolkan massal" bila ≥ ambang ini produk ber-stok dihitung 0. */
export const MASS_ZERO_MIN_ITEMS = 10;

export interface UserFinding {
  category: FindingCategory;
  severity: FindingSeverity;
  at: string;
  /** Staf yang melakukan koreksi/aksi (null = sistem/tidak tercatat). */
  actorId: string | null;
  /** Staf pembuat input yang dikoreksi (null = tidak diketahui). */
  originatorId: string | null;
  entityType: string;
  entityId: string | null;
  detail: string;
  href?: string;
}

const WEIGHT: Record<FindingSeverity, number> = { high: 3, medium: 2, low: 1 };

export interface StaffFindingSummary {
  staffId: string;
  /** Temuan atas input staf ini (dia pembuat input yang dikoreksi). */
  asOriginator: number;
  /** Koreksi/aksi berisiko yang dilakukan staf ini. */
  asActor: number;
  high: number;
  medium: number;
  low: number;
  /** Skor risiko = Σ bobot (tinggi 3, sedang 2, rendah 1) atas semua temuan yang melibatkannya. */
  score: number;
  categories: Partial<Record<FindingCategory, number>>;
}

/**
 * Ringkasan per staf. Satu temuan dihitung sekali per staf walau ia pembuat input sekaligus pelaku
 * koreksinya. Urut skor tertinggi dulu.
 */
export function summarizeFindingsByStaff(findings: UserFinding[]): StaffFindingSummary[] {
  const map = new Map<string, StaffFindingSummary>();
  const get = (id: string) => {
    let s = map.get(id);
    if (!s) {
      s = { staffId: id, asOriginator: 0, asActor: 0, high: 0, medium: 0, low: 0, score: 0, categories: {} };
      map.set(id, s);
    }
    return s;
  };
  for (const f of findings) {
    const involved = new Set([f.originatorId, f.actorId].filter((x): x is string => !!x));
    for (const id of involved) {
      const s = get(id);
      if (f.originatorId === id) s.asOriginator++;
      if (f.actorId === id) s.asActor++;
      s[f.severity]++;
      s.score += WEIGHT[f.severity];
      s.categories[f.category] = (s.categories[f.category] ?? 0) + 1;
    }
  }
  return [...map.values()].sort((a, b) => b.score - a.score || b.asOriginator - a.asOriginator);
}

/** Periode yang boleh dipilih (hari). */
export function normalizeFindingDays(v: unknown): 7 | 30 | 90 {
  const n = Number(v);
  return n === 7 || n === 90 ? n : 30;
}

/** Ambil staffUserId pembuat dokumen dari snapshot log audit (before_data). */
export function originatorFromSnapshot(action: string, before: unknown): string | null {
  const b = (before && typeof before === "object" ? before : {}) as Record<string, unknown>;
  const pick = (o: unknown) => {
    const v = (o && typeof o === "object" ? (o as Record<string, unknown>).staffUserId : null) as unknown;
    return typeof v === "string" && v ? v : null;
  };
  if (action === "delete_order") return pick(b.order);
  if (action === "permanently_delete_purchase_invoice") return pick(b.invoice);
  if (action === "cancel_purchase_order") return null;
  return pick(b);
}
