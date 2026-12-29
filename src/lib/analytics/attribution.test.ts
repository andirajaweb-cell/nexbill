import { describe, expect, it } from "vitest";
import { attributionOfProfile, decodeAttribution, describeSignupSource, encodeAttribution, mergeTouch, signupChannel, touchFrom } from "./attribution";

const T = "2026-12-29T01:00:00.000Z";
const touch = (search: string, referrerHost: string | null = null, path = "/") => touchFrom({ search, referrerHost, path, now: T });

describe("asal pengunjung", () => {
  it("mengenali channel", () => {
    expect(touch("?gclid=abc123")?.channel).toBe("google_ads");
    expect(touch("?utm_source=google&utm_medium=cpc")?.channel).toBe("google_ads");
    expect(touch("?oppref=x")?.channel).toBe("chatgpt_ads");
    expect(touch("?utm_source=meta&utm_medium=paid_social")?.channel).toBe("paid_other");
    expect(touch("?utm_source=chatgpt.com")?.channel).toBe("ai_assistant");
    expect(touch("?utm_source=instagram")?.channel).toBe("social");
    expect(touch("", "www.google.co.id")?.channel).toBe("organic_search");
    expect(touch("", "com.google.android.googlequicksearchbox")?.channel).toBe("organic_search");
    expect(touch("", "mail.google.com")?.channel).toBe("other_site");
    expect(touch("", "l.instagram.com")?.channel).toBe("social");
    expect(touch("", "chatgpt.com")?.channel).toBe("ai_assistant");
    expect(touch("")?.channel).toBe("direct");
  });
  it("pindah halaman di situs sendiri bukan kedatangan baru; ID klik tidak disimpan", () => {
    expect(touch("", "www.nexbill.id")).toBeNull();
    expect(JSON.stringify(touch("?gclid=RAHASIA&utm_campaign=billing", null, "/harga?x=1"))).not.toContain("RAHASIA");
    expect(touch("?gclid=a", null, "/harga?x=1")?.landing).toBe("/harga");
  });
  it("sentuhan pertama dipertahankan, 'langsung' tidak menimpa", () => {
    const seo = mergeTouch(null, touch("", "www.google.com", "/artikel/billing-ps"));
    expect(mergeTouch(seo, touch(""))).toEqual(seo);
    expect(mergeTouch(seo, null)).toEqual(seo);
    const both = mergeTouch(seo, touch("?gclid=a"))!;
    expect([both.first.channel, both.last.channel]).toEqual(["organic_search", "google_ads"]);
    expect(decodeAttribution(encodeAttribution(both))).toEqual(both);
    expect(decodeAttribution(encodeAttribution(seo!))).toEqual(seo);
  });
  it("masukan publik yang rusak ditolak/dibersihkan", () => {
    for (const bad of [null, 5, "", "{", "[]", '[["hack","","","/","2026"]]', '[["direct","","","//","x"]]', "x".repeat(2000)]) expect(decodeAttribution(bad)).toBeNull();
    expect(decodeAttribution(JSON.stringify([["campaign", "<b>x</b>", "", "/", T]]))?.first.source).toBe("bx/b");
  });
  it("ringkasan & referral", () => {
    const a = mergeTouch(null, touch("?gclid=a&utm_campaign=billing", null, "/harga"))!;
    expect(describeSignupSource(a)).toBe("Google Ads · kampanye billing · masuk lewat /harga");
    expect(signupChannel({ ...a, referralCode: "ANDI1234" })).toBe("referral");
    expect(describeSignupSource({ referralCode: "ANDI1234" })).toBe("Referral · kode ANDI1234");
    expect(describeSignupSource(null)).toBe("Tidak diketahui");
    expect(attributionOfProfile('{"businessName":"x"}')).toBeNull();
    expect(attributionOfProfile("rusak")).toBeNull();
    expect(attributionOfProfile(JSON.stringify({ attribution: a }))).toEqual(a);
  });
});
