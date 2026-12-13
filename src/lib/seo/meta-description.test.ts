import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

// Bing Webmaster Tools menandai "Meta Description too long or too short" sebagai Error untuk
// deskripsi di luar 25–160 karakter (Google juga memotong ±160). Dicek dari teks sumber karena
// halaman-halaman ini mengimpor layout/font yang tidak bisa dijalankan di test.
const APP = path.resolve(__dirname, "../../app");
const SKIP_DIRS = new Set(["dashboard", "platform-admin", "api"]);
const walk = (d: string): string[] =>
  fs
    .readdirSync(d, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? (SKIP_DIRS.has(e.name) ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]));

describe("meta description 25–160 karakter", () => {
  it("setiap `description: \"…\"` statis di src/app", () => {
    const bad: string[] = [];
    for (const f of walk(APP).filter((x) => /\.(tsx?|mts)$/.test(x))) {
      const src = fs.readFileSync(f, "utf8");
      for (const m of src.matchAll(/^\s*description:\s*"([^"]+)"/gm)) {
        const len = m[1].length;
        if (len < 25 || len > 160) bad.push(`${path.relative(APP, f)} (${len}): ${m[1].slice(0, 60)}…`);
      }
    }
    expect(bad).toEqual([]);
  });
});
