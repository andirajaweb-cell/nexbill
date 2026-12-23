import { describe, expect, it } from "vitest";
import { applyOverridesToCards, hiddenStaticSlugs, resolveArticleSource, type ArticleOverride } from "./overrides";
import type { ArticleCard } from "./index";

const card = (slug: string, title = slug): ArticleCard => ({ href: `/artikel/${slug}`, title, description: `desc ${slug}`, keywords: ["k"], date: "2026-12-01", topic: "billing" });
const ov = (slug: string, status: string, extra: Partial<ArticleOverride> = {}): ArticleOverride => ({ slug, status, title: `DB ${slug}`, metaDescription: `DB desc ${slug}`, publishedAt: "2026-12-20T00:00:00Z", updatedAt: "2026-12-21T00:00:00Z", ...extra });

describe("resolveArticleSource", () => {
  it("statis tanpa override / draf → statis; published → DB; archived → disembunyikan", () => {
    expect(resolveArticleSource(true, null)).toBe("static");
    expect(resolveArticleSource(true, "draft")).toBe("static");
    expect(resolveArticleSource(true, "published")).toBe("db");
    expect(resolveArticleSource(true, "archived")).toBe("hidden");
  });
  it("bukan statis: hanya published yang tampil", () => {
    expect(resolveArticleSource(false, "published")).toBe("db");
    expect(resolveArticleSource(false, "draft")).toBe("none");
    expect(resolveArticleSource(false, null)).toBe("none");
  });
});

describe("applyOverridesToCards", () => {
  it("published memakai judul/ringkasan/tanggal DB, archived dibuang, draf tidak mengubah apa pun", () => {
    const out = applyOverridesToCards([card("a"), card("b"), card("c"), card("d")], [ov("a", "published"), ov("b", "archived"), ov("c", "draft")]);
    expect(out.map((c) => c.href)).toEqual(["/artikel/a", "/artikel/c", "/artikel/d"]);
    expect(out[0]).toMatchObject({ title: "DB a", description: "DB desc a", date: "2026-12-20T00:00:00Z", topic: "billing", keywords: ["k"] });
    expect(out[1].title).toBe("c");
  });
  it("ringkasan DB kosong → ringkasan versi kode", () => {
    expect(applyOverridesToCards([card("a")], [ov("a", "published", { metaDescription: null })])[0].description).toBe("desc a");
  });
  it("sampul DB dipakai di kartu; tanpa sampul DB → sampul versi kode tetap", () => {
    const withImg = { ...card("a"), image: "/code.webp", imageAlt: "kode" };
    expect(applyOverridesToCards([withImg], [ov("a", "published", { image: "/db.webp", imageAlt: "db" })])[0]).toMatchObject({ image: "/db.webp", imageAlt: "db" });
    expect(applyOverridesToCards([withImg], [ov("a", "published")])[0]).toMatchObject({ image: "/code.webp" });
  });
});

describe("hiddenStaticSlugs", () => {
  it("hanya slug statis yang diarsipkan", () => {
    expect([...hiddenStaticSlugs([ov("a", "archived"), ov("x", "archived"), ov("b", "published")], new Set(["a", "b"]))]).toEqual(["a"]);
  });
});
