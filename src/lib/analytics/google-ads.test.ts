import { describe, expect, it } from "vitest";
import { isBotUserAgent, isMarketingPage, sanitizeAdsVisit } from "./google-ads";

describe("Google Ads — hanya situs pemasaran nexbill.id", () => {
  it("halaman pemasaran di nexbill.id / www.nexbill.id dihitung", () => {
    expect(isMarketingPage("nexbill.id", "/")).toBe(true);
    expect(isMarketingPage("www.nexbill.id", "/blog/tips-rental-ps")).toBe(true);
    expect(isMarketingPage("nexbill.id", "/kalkulator-kebocoran")).toBe(true);
  });

  it("halaman outlet/merchant & aplikasi tidak dihitung", () => {
    for (const p of ["/dashboard", "/dashboard/pos", "/book/xtream", "/u/xtream", "/lobi/abc", "/tv", "/tvapk", "/receipt/1", "/payment/x", "/platform-admin", "/login"]) {
      expect(isMarketingPage("nexbill.id", p)).toBe(false);
    }
  });

  it("host selain nexbill.id (dashboard, localhost, preview) tidak memuat tag", () => {
    expect(isMarketingPage("dashboard.nexbill.id", "/")).toBe(false);
    expect(isMarketingPage("localhost", "/")).toBe(false);
    expect(isMarketingPage("pos-rental-ps.vercel.app", "/")).toBe(false);
  });

  it("awalan mirip tidak salah cocok", () => {
    expect(isMarketingPage("nexbill.id", "/tvapk-info")).toBe(true);
    expect(isMarketingPage("nexbill.id", "/blog")).toBe(true);
  });

  it("kiriman publik divalidasi & dipotong", () => {
    expect(sanitizeAdsVisit(null)).toBeNull();
    expect(sanitizeAdsVisit({ path: "tanpa-garis" })).toBeNull();
    const v = sanitizeAdsVisit({ path: "/blog?x=1#y", fromAds: true, consent: "ya", device: "mobile", utmCampaign: "a".repeat(500) });
    expect(v?.path).toBe("/blog");
    expect(v?.fromAds).toBe(true);
    expect(v?.consent).toBe(false);
    expect(v?.utmCampaign?.length).toBe(120);
  });

  it("crawler tidak dihitung", () => {
    expect(isBotUserAgent("Googlebot/2.1")).toBe(true);
    expect(isBotUserAgent(null)).toBe(true);
    expect(isBotUserAgent("Mozilla/5.0 (Windows NT 10.0) Chrome/130")).toBe(false);
  });
});
