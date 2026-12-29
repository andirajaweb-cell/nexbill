import { describe, expect, it } from "vitest";
import { isCustomerPayment, pickLeadForOutlet, statusAfterSignup, type LeadCandidate } from "./signup-rules";

const lead = (id: string, p: Partial<LeadCandidate> = {}): LeadCandidate => ({ id, source: "manual", status: "baru", convertedOutletId: null, updatedAt: "2026-12-01", ...p });

describe("pendaftaran → CRM", () => {
  it("memilih lead yang tepat", () => {
    expect(pickLeadForOutlet([], "o1")).toBeNull();
    expect(pickLeadForOutlet([lead("a", { updatedAt: "2026-12-20" }), lead("b", { source: "whatsapp" })], "o1")?.id).toBe("b");
    expect(pickLeadForOutlet([lead("a"), lead("b", { updatedAt: "2026-12-20" })], "o1")?.id).toBe("b");
    expect(pickLeadForOutlet([lead("a", { convertedOutletId: "lain" })], "o1")).toBeNull();
    expect(pickLeadForOutlet([lead("a"), lead("b", { convertedOutletId: "o1" })], "o1")?.id).toBe("b");
  });
  it("status tidak turun", () => {
    expect(statusAfterSignup("baru")).toBe("trial");
    expect(statusAfterSignup("tidak_tertarik")).toBe("trial");
    expect(statusAfterSignup("closing")).toBe("closing");
  });
  it("hanya pembayaran langganan yang berarti jadi pelanggan", () => {
    expect(isCustomerPayment({ type: "cart_order", amount: 30000 })).toBe(true);
    expect(isCustomerPayment({ type: "subscription_fee", amount: 0 })).toBe(false);
    for (const type of ["deposit_topup", "product_order", "ai_addon", "marketplace_fee"]) expect(isCustomerPayment({ type, amount: 1 })).toBe(false);
  });
});
