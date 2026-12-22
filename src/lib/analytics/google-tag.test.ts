import { describe, expect, it } from "vitest";
import { GTM_ID, googleTagBootstrapScript } from "./google-tag";

describe("Google Tag Manager (snippet utama)", () => {
  const js = googleTagBootstrapScript();

  it("container bawaan nexbill.id", () => {
    expect(GTM_ID).toMatch(/^GTM-[A-Z0-9]+$/);
  });

  it("mendorong event gtm.js + gtm.start seperti snippet resmi", () => {
    expect(js).toContain("dataLayer.push({'gtm.start':new Date().getTime(),event:'gtm.js'})");
  });

  it("consent default (ditolak sampai pengunjung menerima cookie) dikirim SEBELUM event gtm.js", () => {
    expect(js.indexOf("gtag('consent','default'")).toBeGreaterThan(-1);
    expect(js.indexOf("gtag('consent','default'")).toBeLessThan(js.indexOf("event:'gtm.js'"));
  });

  it("skripnya JavaScript yang valid", () => {
    expect(() => new Function("document", "window", js)).not.toThrow();
  });
});
