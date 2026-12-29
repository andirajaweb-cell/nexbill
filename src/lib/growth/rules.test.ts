import { describe, expect, it } from "vitest";
import { buildGrowth, channelOfVisit, currentMonthWib, isMonth, monthRange, parseSpend, trialConversion, trialOutcome, type TrialOutlet } from "./rules";

const NOW = "2026-12-29T00:00:00.000Z";
const o = (p: Partial<TrialOutlet> = {}): TrialOutlet => ({ id: "x", createdAt: "2026-12-01", status: "trial", trialEndsAt: "2026-12-31T00:00:00.000Z", everPaid: false, activated: false, channel: null, ...p });

describe("konversi trial", () => {
  it("trial berjalan tidak ikut menjadi pembagi", () => {
    const list = [o({ everPaid: true, status: "active" }), o({ status: "trial_expired" }), o(), o(), o({ status: "pending_payment" })];
    expect(trialConversion(list, NOW)).toEqual({ total: 5, paid: 1, lost: 1, running: 3, rate: 50 });
    expect(trialConversion([o()], NOW).rate).toBeNull();
  });
  it("hasil tiap outlet", () => {
    expect(trialOutcome(o({ trialEndsAt: "2026-12-01T00:00:00.000Z" }), NOW)).toBe("lost"); // scheduler belum jalan
    expect(trialOutcome(o({ status: "suspended", everPaid: true }), NOW)).toBe("paid"); // pernah jadi pelanggan
    expect(trialOutcome(o({ status: "free_forever" }), NOW)).toBe("excluded");
    expect(trialOutcome(o({ status: "active" }), NOW)).toBe("excluded");
  });
});

describe("Growth Center", () => {
  it("corong & biaya per sumber", () => {
    const g = buildGrowth({
      visits: ["google_ads", "google_ads", "google_ads", "google_ads", "organic_search"],
      leads: [{ channel: "google_ads", signedUp: true }, { channel: "unknown", signedUp: false }],
      outlets: [o({ channel: "google_ads", everPaid: true, activated: true }), o({ channel: "google_ads", status: "trial_expired" }), o({ status: "free_forever" })],
      spend: { google_ads: 500_000 },
      nowIso: NOW,
    });
    expect(g.rows[0]).toMatchObject({ channel: "google_ads", visitors: 4, leads: 1, trials: 2, activated: 1, paid: 1, costPerTrial: 250_000, costPerPaid: 500_000 });
    expect(g.rows.map((r) => r.channel)).toEqual(["google_ads", "organic_search", "unknown"]);
    expect(g.rates).toEqual({ visitorToLead: 40, leadToTrial: 50, trialToActive: 50, trialToPaid: 50 });
    expect(g.lost).toEqual({ total: 1, neverStarted: 1, usedThenLeft: 0 });
  });
  it("bulan kosong tidak menghasilkan angka palsu", () => {
    const g = buildGrowth({ visits: [], leads: [], outlets: [], spend: {}, nowIso: NOW });
    expect(g.rows).toEqual([]);
    expect(Object.values(g.rates)).toEqual([null, null, null, null]);
    expect(g.total.costPerPaid).toBeNull();
  });
  it("sumber kunjungan, bulan WIB, dan biaya", () => {
    expect(channelOfVisit({ fromAds: true })).toBe("google_ads");
    expect(channelOfVisit({ utmSource: "meta", utmMedium: "cpc" })).toBe("paid_other");
    expect(channelOfVisit({ referrerHost: "www.nexbill.id" })).toBe("unknown");
    expect(channelOfVisit({ referrerHost: null })).toBe("direct");
    expect(monthRange("2026-12")).toEqual({ start: "2026-11-30T17:00:00.000Z", end: "2026-12-31T17:00:00.000Z" });
    expect(currentMonthWib(Date.parse("2026-12-31T18:00:00Z"))).toBe("2027-01");
    expect([isMonth("2026-12"), isMonth("2026-13"), isMonth(null)]).toEqual([true, false, false]);
    expect(parseSpend({ google_ads: "150000", chatgpt_ads: "", lain: 5 })).toEqual({ google_ads: 150000 });
    expect(parseSpend({ google_ads: -1 })).toHaveProperty("error");
  });
});
