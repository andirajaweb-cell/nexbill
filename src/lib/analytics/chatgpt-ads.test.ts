import { describe, expect, it } from "vitest";
import { buildCapiEvent, conversionData, cookieValue, CONSENT_RE, DEFAULT_CHATGPT_ADS_SETTINGS, normalizeChatgptAdsSettings, paidEventId, signupEventId } from "./chatgpt-ads";

describe("ChatGPT Ads", () => {
  it("pengaturan: nilai salah diganti bawaan", () => {
    expect(normalizeChatgptAdsSettings(null)).toEqual(DEFAULT_CHATGPT_ADS_SETTINGS);
    const s = normalizeChatgptAdsSettings({ pixelEnabled: false, pixelId: "<script>", signupEvent: "trial_started", paidEvent: "x", debug: true });
    expect(s).toMatchObject({ pixelEnabled: false, pixelId: DEFAULT_CHATGPT_ADS_SETTINGS.pixelId, signupEvent: "trial_started", paidEvent: "off", debug: true });
  });
  it("bentuk data per event & nominal IDR dalam minor unit", () => {
    expect(conversionData("subscription_created", { amountIdr: 150000, planId: "pro" })).toEqual({ type: "plan_enrollment", amount: 15000000, currency: "IDR", plan_id: "pro" });
    expect(conversionData("registration_completed")).toEqual({ type: "customer_action" });
    expect(conversionData("order_created", { amountIdr: 99000 })).toEqual({ type: "contents", amount: 9900000, currency: "IDR" });
  });
  it("event CAPI memakai id yang sama dengan event_id pixel, pengenal opsional", () => {
    const e = buildCapiEvent({ id: signupEventId("o1"), type: "subscription_created", timestampMs: 1700000000000.4, sourceUrl: "https://dashboard.nexbill.id/daftar", data: { type: "plan_enrollment" } });
    expect(e).toEqual({ id: "signup_o1", type: "subscription_created", timestamp_ms: 1700000000000, source_url: "https://dashboard.nexbill.id/daftar", action_source: "web", data: { type: "plan_enrollment" } });
    const withUser = buildCapiEvent({ id: paidEventId("i1"), type: "subscription_created", timestampMs: 1, sourceUrl: "https://x.id", data: { type: "plan_enrollment" }, oppref: "op", user: { obref: "ob", externalIdSha256: "h" } });
    expect(withUser).toMatchObject({ id: "inv_i1", oppref: "op", user: { obref: "ob", external_ids_sha256: ["h"] } });
  });
  it("membaca cookie & persetujuan", () => {
    expect(cookieValue("a=1; __oppref=abc%3D; nb_cookie_consent=accepted", "__oppref")).toBe("abc=");
    expect(cookieValue("a=1", "__obref")).toBeNull();
    expect(CONSENT_RE.test("x=1; nb_cookie_consent=accepted")).toBe(true);
    expect(CONSENT_RE.test("nb_cookie_consent=rejected")).toBe(false);
  });
});
