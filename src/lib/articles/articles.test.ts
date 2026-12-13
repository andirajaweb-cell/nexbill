import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { ARTICLE_TOPICS, STATIC_ARTICLES, staticArticleBySlug, topicBySlug } from "./index";
import { allBlogPaths } from "@/components/blog/blog-data";

const APP = path.resolve(__dirname, "../../app");
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** Path internal yang benar-benar ada: halaman statis, artikel/topik terdaftar, atau blog. */
function internalPathExists(raw: string): boolean {
  const p = raw.split(/[?#]/)[0].replace(/\/$/, "") || "/";
  if (p === "/") return true;
  const art = /^\/artikel\/([a-z0-9-]+)$/.exec(p);
  if (art && art[1] !== "topik") return !!staticArticleBySlug(art[1]);
  const top = /^\/artikel\/topik\/([a-z0-9-]+)$/.exec(p);
  if (top) return !!topicBySlug(top[1]);
  if (allBlogPaths().includes(p)) return true;
  return fs.existsSync(path.join(APP, p.slice(1), "page.tsx"));
}

describe("artikel statis /artikel", () => {
  it("slug unik dan format URL rapi", () => {
    const slugs = STATIC_ARTICLES.map((a) => a.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const s of slugs) expect(s).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(slugs).not.toContain("topik");
  });

  it("setiap topik punya minimal 3 artikel statis", () => {
    for (const t of ARTICLE_TOPICS) expect(STATIC_ARTICLES.filter((a) => a.topic === t.key).length, t.key).toBeGreaterThanOrEqual(3);
  });

  it("isi cukup lengkap: ≥ 700 kata, ≥ 4 subjudul, FAQ ≥ 3, keyword ≥ 2", () => {
    for (const a of STATIC_ARTICLES) {
      expect(words(a.body), a.slug).toBeGreaterThanOrEqual(700);
      expect((a.body.match(/^## /gm) ?? []).length, a.slug).toBeGreaterThanOrEqual(4);
      expect(a.faq.length, a.slug).toBeGreaterThanOrEqual(3);
      expect(a.keywords.length, a.slug).toBeGreaterThanOrEqual(2);
    }
  });

  it("meta title ≤ 70 karakter, description 100–190 karakter (Google memotong ±160, sisanya tetap terbaca di kartu)", () => {
    for (const a of STATIC_ARTICLES) {
      expect((a.metaTitle || a.title).length, a.slug).toBeLessThanOrEqual(60); // + " | NEXBILL" ≤ 70 (Bing)
      expect(a.description.length, a.slug).toBeGreaterThanOrEqual(100);
      expect(a.description.length, a.slug).toBeLessThanOrEqual(190);
    }
  });

  it("artikel terkait ada, bukan diri sendiri", () => {
    for (const a of STATIC_ARTICLES) {
      expect(a.related.length, a.slug).toBeGreaterThanOrEqual(2);
      for (const r of a.related) {
        expect(r, a.slug).not.toBe(a.slug);
        expect(staticArticleBySlug(r), `${a.slug} → ${r}`).toBeDefined();
      }
    }
  });

  it("semua tautan internal menuju halaman yang ada", () => {
    for (const a of STATIC_ARTICLES) {
      for (const m of a.body.matchAll(/\]\((\/[^)\s]*)\)/g)) expect(internalPathExists(m[1]), `${a.slug} → ${m[1]}`).toBe(true);
    }
  });

  it("materi publik tidak menyebut merek pesaing (CLAUDE.md)", () => {
    const banned = /kubik|kubikbilling|billingps\.id|ggwp|gamexpert/i;
    for (const a of STATIC_ARTICLES) {
      const all = [a.title, a.description, a.body, ...a.faq.flatMap((f) => [f.q, f.a])].join("\n");
      expect(banned.test(all), a.slug).toBe(false);
    }
  });

  it("tanggal terbit format YYYY-MM-DD dan tidak di masa depan saat ditulis", () => {
    for (const a of STATIC_ARTICLES) {
      expect(a.publishedAt, a.slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(a.publishedAt <= "2026-12-31", a.slug).toBe(true);
    }
  });
});
