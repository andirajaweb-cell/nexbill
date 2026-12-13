import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { BLOG_ARTICLES, BLOG_CLUSTERS, BLOG_UI } from "@/components/blog/blog-data";
import { STATIC_ARTICLES } from "@/lib/articles";

// Bing Webmaster Tools menandai "Title too long" untuk <title> di atas 70 karakter; Google memotong
// ±60. Layout menambahkan " | NEXBILL" (10 karakter) lewat title.template, jadi judul halaman
// sendiri maksimal 60 karakter.
const MAX = 60;
const SUFFIX = " | NEXBILL";

describe("panjang <title> ≤ 70 karakter (termasuk akhiran | NEXBILL)", () => {
  it("blog: artikel, klaster, dan indeks", () => {
    const bad: string[] = [];
    for (const lang of ["id", "en"] as const) {
      for (const a of BLOG_ARTICLES) {
        const t = (a.metaTitle ?? a.title)[lang];
        if (t.length > MAX) bad.push(`${a.key}/${lang} (${(t + SUFFIX).length}): ${t}`);
      }
      for (const c of BLOG_CLUSTERS) if (c.metaTitle[lang].length > MAX) bad.push(`cluster ${c.metaTitle[lang]}`);
      if (BLOG_UI[lang].indexMetaTitle.length > MAX) bad.push(`index/${lang}`);
    }
    expect(bad).toEqual([]);
  });

  it("artikel statis /artikel", () => {
    const bad = STATIC_ARTICLES.filter((a) => (a.metaTitle || a.title).length > MAX).map((a) => a.slug);
    expect(bad).toEqual([]);
  });

  it("judul statis `title: \"…\"` di page/layout src/app (di luar dashboard)", () => {
    const APP = path.resolve(__dirname, "../../app");
    const SKIP = new Set(["dashboard", "platform-admin", "api"]);
    const walk = (d: string): string[] =>
      fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? (SKIP.has(e.name) ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)],
      );
    const bad: string[] = [];
    for (const f of walk(APP).filter((x) => /(page|layout)\.tsx?$/.test(x))) {
      const src = fs.readFileSync(f, "utf8");
      const meta = src.match(/export (const metadata|async function generateMetadata|function generateMetadata)[\s\S]*?\n}/)?.[0] ?? "";
      // `default` di root layout tidak memakai template; `title`/`absolute` lain dibatasi MAX.
      for (const m of meta.matchAll(/^\s*(title|absolute|default):\s*"([^"]+)"/gm)) {
        const limit = m[1] === "title" ? MAX : MAX + SUFFIX.length;
        if (m[2].length > limit) bad.push(`${path.relative(APP, f)} (${m[2].length}): ${m[2]}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
