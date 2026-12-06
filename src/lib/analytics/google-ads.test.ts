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

import { invoicesToReport, isAdsConversionHost, leadKindOfHref, validSendTo } from "./google-ads";

describe("Google Ads — konversi Sign-up, Purchase & lead", () => {
  it("label konversi divalidasi", () => {
    expect(validSendTo("AW-18587424067/tyr8CJuFw7wdEMOqlp9F")).toBe("AW-18587424067/tyr8CJuFw7wdEMOqlp9F");
    expect(validSendTo("")).toBeNull();
    expect(validSendTo("off")).toBeNull();
    expect(validSendTo("GTM-TTCLV5JL")).toBeNull();
  });

  it("host konversi: nexbill.id + dashboard, bukan host lain", () => {
    expect(isAdsConversionHost("dashboard.nexbill.id")).toBe(true);
    expect(isAdsConversionHost("www.nexbill.id")).toBe(true);
    expect(isAdsConversionHost("localhost")).toBe(false);
  });

  it("jenis lead dari tautan", () => {
    expect(leadKindOfHref("https://wa.me/6285603322222?text=Halo")).toBe("whatsapp");
    expect(leadKindOfHref("/demo")).toBe("demo");
    expect(leadKindOfHref("https://dashboard.nexbill.id/login?demo=1")).toBe("demo");
    expect(leadKindOfHref("/daftar")).toBe("signup_start");
    expect(leadKindOfHref("/daftar?ref=ads")).toBe("signup_start");
    expect(leadKindOfHref("/harga")).toBeNull();
    expect(leadKindOfHref("https://contoh.com/daftar")).toBeNull();
    expect(leadKindOfHref(null)).toBeNull();
  });

  it("Purchase: hanya tagihan lunas ≤72 jam yang belum dilaporkan", () => {
    const now = Date.parse("2026-12-06T10:00:00Z");
    const inv = [
      { id: "a", status: "paid", amount: 199000, paidAt: "2026-12-06T09:00:00Z" },
      { id: "b", status: "paid", amount: 199000, paidAt: "2026-11-30T09:00:00Z" },
      { id: "c", status: "unpaid", amount: 199000, paidAt: null },
      { id: "d", status: "paid", amount: 0, paidAt: "2026-12-06T09:00:00Z" },
      { id: "e", status: "paid", amount: 30000, paidAt: "2026-12-05T09:00:00Z" },
    ];
    expect(invoicesToReport(inv, new Set(["e"]), now).map((x) => x.id)).toEqual(["a"]);
  });
});

import { ADS_LEAD_SEND_TO, ADS_PAGEVIEW_SEND_TO } from "./google-ads";

describe("Google Ads — label kunjungan tidak memakai label Submit lead form", () => {
  it("klik lead memakai label Submit lead form; kunjungan tidak", () => {
    expect(ADS_LEAD_SEND_TO).toBe("AW-18587424067/3urzCJP-pcAdEMOqlp9F");
    expect(ADS_PAGEVIEW_SEND_TO).not.toBe(ADS_LEAD_SEND_TO);
  });
});
