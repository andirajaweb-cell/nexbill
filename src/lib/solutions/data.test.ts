import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { allBlogPaths } from "@/components/blog/blog-data";
import { STATIC_ARTICLES, staticArticlePath } from "@/lib/articles";
import { mentionsCompetitor } from "@/lib/seo/rules";
import { DEFAULT_PRICING } from "@/lib/subscription/pricing";
import { PRO_CHEAPER_FROM, SOLUTIONS } from "./data";

const texts = (s: (typeof SOLUTIONS)[number]) => JSON.stringify(s);
const sentences = (s: (typeof SOLUTIONS)[number]) =>
  [s.lede, ...s.situation.items.map((i) => i.desc), ...s.flow.steps.map((i) => i.desc), ...s.limits, ...s.faq.flatMap((f) => [f.q, f.a])];
const words = (s: (typeof SOLUTIONS)[number]) => {
  const w = sentences(s).join(" ").toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return new Set(w.slice(0, -3).map((_, i) => w.slice(i, i + 4).join(" ")));
};

describe("halaman solusi", () => {
  it("judul ≤ 60, deskripsi 25–160, slug unik", () => {
    for (const s of SOLUTIONS) {
      expect(s.metaTitle.length, s.slug).toBeLessThanOrEqual(60);
      expect(s.description.length, s.slug).toBeGreaterThanOrEqual(25);
      expect(s.description.length, s.slug).toBeLessThanOrEqual(160);
    }
    expect(new Set(SOLUTIONS.map((s) => s.slug)).size).toBe(SOLUTIONS.length);
  });
  it("isinya benar-benar berbeda: tumpang tindih frasa 4 kata antar halaman < 5%", () => {
    for (const a of SOLUTIONS) for (const b of SOLUTIONS) {
      if (a.slug >= b.slug) continue;
      const wa = words(a), wb = words(b);
      const shared = [...wa].filter((x) => wb.has(x)).length;
      expect(shared / Math.min(wa.size, wb.size), `${a.slug} ~ ${b.slug}`).toBeLessThan(0.05);
    }
  });
  it("tidak menyebut pesaing dan tidak menjual modul PC yang belum rilis", () => {
    for (const s of SOLUTIONS) {
      expect(mentionsCompetitor([texts(s)]), s.slug).toBe(false);
      expect(texts(s), s.slug).not.toMatch(/warnet|PC gaming/i);
    }
  });
  it("tautan terkait menuju halaman yang ada", () => {
    const APP = path.resolve(__dirname, "../../app");
    const known = new Set([...allBlogPaths(), ...STATIC_ARTICLES.map((a) => staticArticlePath(a.slug))]);
    for (const s of SOLUTIONS) for (const r of s.related) expect(known.has(r.href) || fs.existsSync(path.join(APP, r.href, "page.tsx")), r.href).toBe(true);
  });
  it("titik impas Pro dihitung dari harga", () => {
    expect(PRO_CHEAPER_FROM * DEFAULT_PRICING.starterPerUnit).toBeGreaterThan(DEFAULT_PRICING.proFlat);
    expect((PRO_CHEAPER_FROM - 1) * DEFAULT_PRICING.starterPerUnit).toBeLessThanOrEqual(DEFAULT_PRICING.proFlat);
  });
});
