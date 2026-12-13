import { describe, expect, it } from "vitest";
import { CLARITY_ENABLED, CLARITY_ID, clarityConsent } from "./clarity";
import { isMarketingPage } from "./google-ads";

describe("Microsoft Clarity", () => {
  it("ID proyek dari Bing Webmaster aktif", () => {
    expect(CLARITY_ID).toBe("zsc932bvg1");
    expect(CLARITY_ENABLED).toBe(true);
  });
  it("tanpa Terima cookie → denied; Terima → granted", () => {
    expect(clarityConsent(null)).toEqual({ ad_Storage: "denied", analytics_Storage: "denied" });
    expect(clarityConsent("declined")).toEqual({ ad_Storage: "denied", analytics_Storage: "denied" });
    expect(clarityConsent("accepted")).toEqual({ ad_Storage: "granted", analytics_Storage: "granted" });
  });
  it("hanya halaman pemasaran — dashboard tidak direkam", () => {
    expect(isMarketingPage("www.nexbill.id", "/")).toBe(true);
    expect(isMarketingPage("www.nexbill.id", "/artikel/billing-ps")).toBe(true);
    expect(isMarketingPage("dashboard.nexbill.id", "/dashboard/rental")).toBe(false);
  });
});
