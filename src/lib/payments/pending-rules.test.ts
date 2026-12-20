import { describe, expect, it } from "vitest";
import { findReusablePendingPayment } from "./pending-rules";

const p = (id: string, status: string, method: string, amount: number, extra: { expiresAt?: string | null; createdAt?: string } = {}) => ({ id, status, method, amount, ...extra });

describe("findReusablePendingPayment", () => {
  const now = Date.parse("2026-12-20T05:00:00Z");
  it("memakai ulang QRIS tertunda dengan nominal sama (yang terbaru)", () => {
    const list = [p("a", "pending", "qris", 34000, { createdAt: "2026-12-20T04:00:00Z" }), p("b", "pending", "qris", 34000, { createdAt: "2026-12-20T04:30:00Z" })];
    expect(findReusablePendingPayment(list, "qris", 34000, now)?.id).toBe("b");
  });
  it("tidak memakai ulang bila metode/nominal beda, sudah lunas/batal, atau kedaluwarsa", () => {
    expect(findReusablePendingPayment([p("a", "pending", "qris", 34000)], "transfer", 34000, now)).toBeNull();
    expect(findReusablePendingPayment([p("a", "pending", "qris", 20000)], "qris", 34000, now)).toBeNull();
    expect(findReusablePendingPayment([p("a", "success", "qris", 34000), p("b", "cancelled", "qris", 34000)], "qris", 34000, now)).toBeNull();
    expect(findReusablePendingPayment([p("a", "pending", "qris", 34000, { expiresAt: "2026-12-20T04:59:00Z" })], "qris", 34000, now)).toBeNull();
  });
});
