import { describe, expect, it } from "vitest";
import { buildEnrichmentPatch, metaDescriptionNeedsWork, metaTitleNeedsWork, validateNewArticle } from "./article-rules";

const BODY = "Usaha rental PS butuh pencatatan yang rapi supaya setiap menit main tertagih.";

describe("validateNewArticle", () => {
  it("judul & isi wajib; spasi dirapikan; keyword/meta opsional", () => {
    expect(validateNewArticle({ title: "  ", bodyMd: BODY }).ok).toBe(false);
    expect(validateNewArticle({ title: "Judul", bodyMd: "pendek" }).ok).toBe(false);
    expect(validateNewArticle({ title: "  Tips   Rental  ", bodyMd: `${BODY}\r\n`, keyword: " rental ps " })).toEqual({
      ok: true,
      value: { title: "Tips Rental", bodyMd: BODY, keyword: "rental ps", metaTitle: null, metaDescription: null },
    });
  });
});

describe("panjang meta", () => {
  it("title 30–60, description 70–160", () => {
    expect(metaTitleNeedsWork(null)).toBe(true);
    expect(metaTitleNeedsWork("x".repeat(45))).toBe(false);
    expect(metaTitleNeedsWork("x".repeat(70))).toBe(true);
    expect(metaDescriptionNeedsWork("x".repeat(120))).toBe(false);
    expect(metaDescriptionNeedsWork("x".repeat(50))).toBe(true);
  });
});

describe("buildEnrichmentPatch", () => {
  const enr = {
    metaTitle: "Cara Mengelola Rental PS Supaya Untung | NEXBILL",
    metaDescription: "x".repeat(120),
    faq: [{ q: "Apa?", a: "Itu." }],
    social: { instagram: "IG", hashtags: ["#rentalps"] },
    youtube: { title: "Video", shortScript: "Naskah" },
  };

  it("hanya mengisi bagian yang kosong / belum memenuhi syarat", () => {
    const r = buildEnrichmentPatch({ metaTitle: "Judul meta yang sudah pas panjangnya ok", metaDescription: null, faqCount: 2, social: null, youtube: { title: "Sudah ada" } }, enr);
    expect(r.filled).toEqual(["metaDescription", "social"]);
    expect(r.patch).toEqual({ metaDescription: enr.metaDescription, social: enr.social });
  });

  it("force = isi ulang semuanya", () => {
    expect(buildEnrichmentPatch({ metaTitle: "Judul meta yang sudah pas panjangnya ok", metaDescription: "y".repeat(100), faqCount: 3, social: { x: "a" }, youtube: { title: "b" } }, enr, true).filled).toEqual([
      "metaTitle",
      "metaDescription",
      "faq",
      "social",
      "youtube",
    ]);
  });

  it("hasil AI yang kosong tidak menimpa apa pun", () => {
    const r = buildEnrichmentPatch({ metaTitle: null, metaDescription: null, faqCount: 0, social: null, youtube: null }, { metaTitle: "", metaDescription: "", faq: [], social: {}, youtube: {} });
    expect(r.filled).toEqual([]);
  });
});
