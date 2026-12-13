import { afterEach, describe, expect, it } from "vitest";
import { ANDROID_PACKAGE, PLAY_OPT_IN_URL, isLikelyGoogleAccount, playTesterGroupUrl } from "./android-beta";
import { BETA_COPY, BETA_LANGS } from "@/app/android-beta/copy";
import { DAFTAR_COPY } from "@/app/daftar/copy";

const prev = process.env.NEXT_PUBLIC_PLAY_TESTER_GROUP_URL;
afterEach(() => {
  process.env.NEXT_PUBLIC_PLAY_TESTER_GROUP_URL = prev;
});

describe("uji tertutup Android", () => {
  it("link opt-in memakai paket aplikasi TWA", () => {
    expect(ANDROID_PACKAGE).toBe("id.nexbill.app");
    expect(PLAY_OPT_IN_URL).toBe("https://play.google.com/apps/testing/id.nexbill.app");
  });
  it("hanya menerima alamat Google Groups", () => {
    process.env.NEXT_PUBLIC_PLAY_TESTER_GROUP_URL = "https://groups.google.com/g/nexbill-penguji";
    expect(playTesterGroupUrl()).toBe("https://groups.google.com/g/nexbill-penguji");
    process.env.NEXT_PUBLIC_PLAY_TESTER_GROUP_URL = "https://evil.example.com/x";
    expect(playTesterGroupUrl()).toBeNull();
    process.env.NEXT_PUBLIC_PLAY_TESTER_GROUP_URL = "";
    expect(playTesterGroupUrl()).toBeNull();
  });
  it("mengenali Gmail", () => {
    expect(isLikelyGoogleAccount("Budi@Gmail.com ")).toBe(true);
    expect(isLikelyGoogleAccount("budi@yahoo.com")).toBe(false);
  });
  it("teks panduan & layar daftar lengkap di 6 bahasa", () => {
    for (const l of BETA_LANGS) {
      const t = BETA_COPY[l];
      expect(Object.values(t).every((v) => (Array.isArray(v) ? v.length > 0 : !!v)), l).toBe(true);
      expect(t.step1AdminMessage, l).toContain("{email}");
      const d = DAFTAR_COPY[l];
      expect(d.androidTitle && d.androidBody && d.androidButton && d.androidNotGmail, l).toBeTruthy();
      expect(d.androidEmail, l).toContain("{email}");
    }
  });
});
