import { describe, expect, it } from "vitest";
import {
  auditContent,
  auditHtml,
  bearerOf,
  buildChannelPayload,
  guessIntent,
  normalizeKeyword,
  parseKeywordImport,
  parseMarkdown,
  priorityScore,
  safeHref,
  sitemapUrls,
  slugify,
  tokenMatches,
} from "./rules";

describe("keyword", () => {
  it("normalisasi & slug", () => {
    expect(normalizeKeyword("  Billing  Rental PS!! ")).toBe("billing rental ps");
    expect(slugify("Modal Buka Usaha Rental PS: PS4 & PS5")).toBe("modal-buka-usaha-rental-ps-ps4-ps5");
  });

  it("niat pencarian", () => {
    expect(guessIntent("aplikasi billing rental ps")).toBe("commercial");
    expect(guessIntent("billing rental ps gratis")).toBe("transactional");
    expect(guessIntent("usaha rental ps di desa")).toBe("informational");
    expect(guessIntent("nexbill login")).toBe("navigational");
  });

  it("prioritas: niat beli & permintaan tinggi di atas", () => {
    const a = priorityScore({ intent: "commercial", impressions: 300, clicks: 6, position: 8 });
    const b = priorityScore({ intent: "informational", impressions: 3, clicks: 0, position: null });
    expect(a).toBeGreaterThan(b);
    expect(a).toBeLessThanOrEqual(100);
  });

  it("impor laporan Search terms Google Ads (CSV dengan judul laporan)", () => {
    const csv = [
      "Search terms report",
      "December 1, 2026 - December 7, 2026",
      "Search term,Match type,Added/Excluded,Campaign,Ad group,Clicks,Impr.,CTR",
      'usaha rental ps,Phrase match,None,NexBill,Ad group 1,0,40,0.00%',
      'usaha rental ps,Broad match,None,NexBill,Ad group 1,0,34,0.00%',
      '"aplikasi billing rental ps",Exact match,Added,NexBill,Ad group 1,6,18,33.33%',
      "Total: search terms,,,,,6,92,",
    ].join("\n");
    const out = parseKeywordImport(csv);
    expect(out[0]).toEqual({ keyword: "usaha rental ps", impressions: 74, clicks: 0, position: null });
    expect(out.find((k) => k.keyword === "aplikasi billing rental ps")?.clicks).toBe(6);
    expect(out.some((k) => k.keyword.startsWith("total"))).toBe(false);
  });

  it("impor ekspor Search Console & daftar biasa", () => {
    const gsc = "Top queries,Clicks,Impressions,CTR,Position\nbilling rental ps,3,120,2.5%,7.4\nbilling ps,1,1.234,0.1%,15";
    const out = parseKeywordImport(gsc);
    expect(out[0]).toEqual({ keyword: "billing ps", impressions: 1234, clicks: 1, position: 15 });
    expect(out[1].position).toBe(7.4);
    expect(parseKeywordImport("timer rental ps\nmodal buka rental ps\n").map((k) => k.keyword)).toEqual(["timer rental ps", "modal buka rental ps"]);
  });
});

describe("markdown aman", () => {
  it("blok & inline", () => {
    const b = parseMarkdown("## Judul\n\nParagraf **tebal** dan [harga](/harga).\n\n- satu\n- dua\n\n1. a\n2. b");
    expect(b.map((x) => x.type)).toEqual(["h2", "p", "ul", "ol"]);
    const p = b[1] as { inline: { t: string; href?: string }[] };
    expect(p.inline.some((i) => i.t === "b")).toBe(true);
    expect(p.inline.find((i) => i.t === "a")?.href).toBe("/harga");
  });

  it("tautan berbahaya dijadikan teks", () => {
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("http://contoh.com")).toBeNull();
    expect(safeHref("https://www.nexbill.id/harga")).toBe("https://www.nexbill.id/harga");
    const b = parseMarkdown("[klik](javascript:alert(1)) <script>x</script>");
    expect(JSON.stringify(b)).not.toContain("javascript");
  });
});

describe("audit konten", () => {
  it("artikel lengkap mendapat skor tinggi, artikel tipis rendah", () => {
    const para = "Usaha rental PS bisa dimulai dengan modal kecil. Hitung biaya tiap unit dengan teliti. ".repeat(60);
    const good = auditContent({
      keyword: "usaha rental ps",
      title: "Panduan Usaha Rental PS untuk Pemula",
      metaTitle: "Panduan Usaha Rental PS untuk Pemula 2026",
      metaDescription: "Panduan usaha rental PS untuk pemula: modal, persiapan, tarif, dan cara mencatat kas supaya tidak bocor sejak hari pertama.",
      slug: "panduan-usaha-rental-ps",
      bodyMd: `${para}\n\n## Modal\n\n${para}\n\n## Persiapan\n\nLihat [harga](/harga) dan [fitur](/fitur).\n\n## Tarif\n\n${para}`,
      faqCount: 4,
    });
    expect(good.score).toBeGreaterThanOrEqual(80);
    const thin = auditContent({ keyword: "usaha rental ps", title: "Halo", slug: "halo", bodyMd: "pendek", faqCount: 0 });
    expect(thin.score).toBeLessThan(30);
    expect(thin.issues.some((i) => i.level === "error")).toBe(true);
  });
});

describe("audit halaman & sitemap", () => {
  it("membaca title, description, h1, canonical, noindex", () => {
    const html = `<html><head><title>Billing Rental PS — NEXBILL</title><meta name="description" content="${"x".repeat(100)}"><link rel="canonical" href="https://www.nexbill.id/x"></head><body><h1>Judul</h1><img src="a.png"><p>${"kata ".repeat(400)}</p></body></html>`;
    const a = auditHtml("https://www.nexbill.id/x", 200, html);
    expect(a.title).toBe("Billing Rental PS — NEXBILL");
    expect(a.h1Count).toBe(1);
    expect(a.imagesWithoutAlt).toBe(1);
    expect(a.noindex).toBe(false);
    expect(auditHtml("u", 200, '<meta name="robots" content="noindex">').noindex).toBe(true);
  });

  it("daftar URL sitemap", () => {
    expect(sitemapUrls("<urlset><url><loc>https://www.nexbill.id</loc></url><url><loc> https://www.nexbill.id/harga </loc></url></urlset>")).toEqual(["https://www.nexbill.id", "https://www.nexbill.id/harga"]);
  });
});

describe("distribusi & token", () => {
  it("payload per kanal memuat link artikel", () => {
    const base = { title: "Cara Pasang Billing", url: "https://www.nexbill.id/artikel/cara-pasang", metaDescription: "desc", social: { instagram: "IG", hashtags: ["rentalps"] }, youtube: { title: "YT", tags: ["ps"] } };
    const ig = buildChannelPayload("instagram", base) as { caption: string };
    expect(ig.caption).toContain("#rentalps");
    expect(ig.caption).toContain(base.url);
    const yt = buildChannelPayload("youtube", base) as { title: string; description: string };
    expect(yt.title).toBe("YT");
    expect(yt.description).toContain(base.url);
    const x = buildChannelPayload("x", { ...base, social: { x: "a".repeat(400) } }) as { text: string };
    expect(x.text.length).toBeLessThanOrEqual(280);
  });

  it("token n8n", () => {
    const secret = "s".repeat(32);
    expect(tokenMatches(secret, secret)).toBe(true);
    expect(tokenMatches("salah", secret)).toBe(false);
    expect(tokenMatches(secret, "pendek")).toBe(false);
    expect(bearerOf("Bearer abc")).toBe("abc");
    expect(bearerOf(null)).toBeNull();
  });
});

import { extractJson } from "./ai";

describe("balasan AI", () => {
  it("JSON di dalam blok kode atau teks", () => {
    expect(extractJson<{ a: number }>('Berikut:\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson<number[]>("hasil: [1,2,3] selesai")).toEqual([1, 2, 3]);
    expect(() => extractJson("tanpa json")).toThrow();
  });
  it("memperbaiki koma menggantung, dan memberi pesan jelas saat balasan terpotong", () => {
    // artefak umum model: koma sebelum ] / } — diperbaiki, bukan dilempar error mentah.
    expect(extractJson<number[]>('```json\n[1,2,3,]\n```')).toEqual([1, 2, 3]);
    expect(extractJson<{ a: number[] }>('{"a":[1,2,],}')).toEqual({ a: [1, 2] });
    // balasan terpotong (kena batas token) → pesan ramah, bukan "Expected ',' or ']' ...".
    expect(() => extractJson('[{"k":"a"},{"k":')).toThrow(/terpotong|tidak lengkap/i);
  });
});

describe("parseMarkdown — tabel", () => {
  it("baris | a | b | + pemisah menjadi tabel; tanpa pemisah tetap paragraf", () => {
    const blocks = parseMarkdown("Intro\n\n| Peran | Boleh |\n|---|---|\n| Kasir | **mulai** sesi |\n| Pemilik | semua |\n\nPenutup");
    expect(blocks.map((b) => b.type)).toEqual(["p", "table", "p"]);
    const t = blocks[1];
    if (t.type !== "table") throw new Error("bukan tabel");
    expect(t.head.length).toBe(2);
    expect(t.rows.length).toBe(2);
    expect(t.rows[0][1].some((i) => i.t === "b")).toBe(true);
    expect(parseMarkdown("| bukan tabel |").map((b) => b.type)).toEqual(["p"]);
  });
});
