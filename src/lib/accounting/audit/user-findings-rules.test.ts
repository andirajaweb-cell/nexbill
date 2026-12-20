import { describe, expect, it } from "vitest";
import { ACTION_RULES, normalizeFindingDays, originatorFromSnapshot, summarizeFindingsByStaff, type UserFinding } from "./user-findings-rules";

const f = (p: Partial<UserFinding>): UserFinding => ({ category: "transaction_void", severity: "medium", at: "2026-12-20T00:00:00Z", actorId: null, originatorId: null, entityType: "order", entityId: "o1", detail: "", ...p });

describe("kesalahan per user", () => {
  it("aksi berisiko dipetakan ke kategori & tingkat", () => {
    expect(ACTION_RULES.delete_order).toEqual({ category: "transaction_deleted", severity: "high" });
    expect(ACTION_RULES.ledger_journal_void.severity).toBe("high");
    expect(ACTION_RULES.edit_purchase_invoice.category).toBe("purchase_invoice_correction");
  });

  it("ringkasan per staf: pembuat input vs pelaku koreksi, skor berbobot", () => {
    const rows = summarizeFindingsByStaff([
      f({ originatorId: "kasir", actorId: "owner", severity: "high", category: "transaction_deleted" }),
      f({ originatorId: "kasir", actorId: "owner" }),
      f({ originatorId: "owner", actorId: "owner", severity: "low", category: "stock_row_reversed" }),
      f({ originatorId: null, actorId: null }),
    ]);
    expect(rows.map((r) => [r.staffId, r.asOriginator, r.asActor, r.score])).toEqual([
      ["owner", 1, 3, 6],
      ["kasir", 2, 0, 5],
    ]);
    expect(rows[1].categories).toEqual({ transaction_deleted: 1, transaction_void: 1 });
  });

  it("pembuat input dari snapshot log audit", () => {
    expect(originatorFromSnapshot("delete_order", { order: { staffUserId: "k1" } })).toBe("k1");
    expect(originatorFromSnapshot("permanently_delete_purchase_invoice", { invoice: { staffUserId: "m1" } })).toBe("m1");
    expect(originatorFromSnapshot("edit_purchase_invoice", null)).toBeNull();
  });

  it("periode hanya 7/30/90 hari", () => {
    expect(normalizeFindingDays("7")).toBe(7);
    expect(normalizeFindingDays("90")).toBe(90);
    expect(normalizeFindingDays("365")).toBe(30);
  });
});
