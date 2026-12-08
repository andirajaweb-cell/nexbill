import { describe, expect, it, vi } from "vitest";
vi.mock("@/db/client", () => ({ db: {} }));
import { effectiveStatus, trialStillRunning } from "./service";

describe("checkout di tengah masa percobaan", () => {
  const future = new Date(Date.now() + 5 * 86_400_000).toISOString();
  const past = new Date(Date.now() - 86_400_000).toISOString();

  it("pending_payment saat trial belum habis tetap diperlakukan sebagai trial", () => {
    expect(trialStillRunning({ status: "pending_payment", trialEndsAt: future })).toBe(true);
    expect(effectiveStatus({ status: "pending_payment", trialEndsAt: future })).toBe("trial");
  });

  it("trial yang sudah habis tetap terkunci sampai dibayar", () => {
    expect(trialStillRunning({ status: "pending_payment", trialEndsAt: past })).toBe(false);
    expect(effectiveStatus({ status: "pending_payment", trialEndsAt: past })).toBe("pending_payment");
  });

  it("status lain tidak berubah", () => {
    for (const status of ["trial", "active", "grace", "suspended", "trial_expired"] as const) {
      expect(effectiveStatus({ status, trialEndsAt: future })).toBe(status);
    }
  });
});
