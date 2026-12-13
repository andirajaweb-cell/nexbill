import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

// sitemap.ts mengimpor layout.tsx (font) sehingga tidak bisa dijalankan di test — cukup baca teksnya.
// URL yang di host landing dialihkan ke dashboard (middleware.ts, APP_PATH_PREFIXES) tidak boleh
// dicantumkan: Search Console melaporkannya sebagai "Halaman dengan pengalihan".
const APP = path.resolve(__dirname, "../../app");

describe("sitemap tanpa URL redirect", () => {
  it("tidak mencantumkan path yang dialihkan ke dashboard host", () => {
    const sitemap = fs.readFileSync(path.join(APP, "sitemap.ts"), "utf8");
    const mw = fs.readFileSync(path.resolve(APP, "../middleware.ts"), "utf8");
    const m = /APP_PATH_PREFIXES = \[([^\]]*)\]/.exec(mw);
    expect(m).not.toBeNull();
    const prefixes = [...(m as RegExpExecArray)[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    expect(prefixes).toEqual(expect.arrayContaining(["/login", "/daftar"]));
    const paths = [...sitemap.matchAll(/path: "([^"]+)"/g)].map((x) => x[1]);
    for (const p of paths) {
      expect(prefixes.some((pre) => p === pre || p.startsWith(`${pre}/`)), p).toBe(false);
    }
  });
});
