import { describe, expect, it } from "vitest";
import { auditContent, blockedMediaLines, firstArticleImage, parseMarkdown, parseMediaLine, plainText, removeFirstArticleImage, safeMediaSrc, youtubeId } from "./rules";
import { sanitizeArticleMarkdown } from "./article-import";

const SB = "https://abcdefgh.supabase.co/storage/v1/object/public/article-media/c1/foto.webp";
const SB_VIDEO = "https://abcdefgh.supabase.co/storage/v1/object/public/article-media/c1/demo.mp4";

describe("media artikel", () => {
  it("sumber hanya pustaka media, berkas situs, atau YouTube", () => {
    expect(safeMediaSrc(SB)).toBe(SB);
    expect(safeMediaSrc("/brand/nexbill-logo-square.png")).toBe("/brand/nexbill-logo-square.png");
    expect(safeMediaSrc("https://contoh.com/a.png")).toBeNull();
    expect(safeMediaSrc("https://abcdefgh.supabase.co/storage/v1/object/public/support-chat/a.png")).toBeNull();
    expect(safeMediaSrc("javascript:alert(1)")).toBeNull();
    expect(safeMediaSrc("/../etc/passwd")).toBeNull();
    expect(youtubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youtubeId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youtubeId("https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
  });

  it("baris media → gambar / video / youtube, dengan keterangan opsional", () => {
    expect(parseMediaLine(`![Ruang PS](${SB} "Ruang tunggu outlet")`)).toEqual({ kind: "image", src: SB, alt: "Ruang PS", caption: "Ruang tunggu outlet" });
    expect(parseMediaLine(`![Demo](${SB_VIDEO})`)).toEqual({ kind: "video", src: SB_VIDEO, alt: "Demo", caption: null });
    expect(parseMediaLine("![Tutorial](https://youtu.be/dQw4w9WgXcQ)")).toMatchObject({ kind: "youtube", id: "dQw4w9WgXcQ" });
    expect(parseMediaLine("![x](https://contoh.com/a.png)")).toBeNull();
  });

  it("parseMarkdown: blok media di antara paragraf; sumber asing dibuang tanpa teks mentah", () => {
    const blocks = parseMarkdown(`Paragraf satu.\n![Foto](${SB})\nParagraf dua.\n\n![x](https://contoh.com/a.png)`);
    expect(blocks.map((b) => b.type)).toEqual(["p", "media", "p"]);
  });

  it("gambar pertama = cover; plainText tidak menghitung URL gambar", () => {
    expect(firstArticleImage(`## A\n![Video](${SB_VIDEO})\n![Cover](${SB})`)).toEqual({ src: SB, alt: "Cover" });
    expect(firstArticleImage("tanpa gambar")).toBeNull();
    expect(plainText(`Halo ![Cover](${SB}) dunia`)).toBe("Halo dunia");
  });
  it("removeFirstArticleImage membuang gambar pertama (sampul), video/teks tetap", () => {
    expect(removeFirstArticleImage(`![Cover](${SB})\n\nParagraf.`)).toBe("Paragraf.");
    expect(removeFirstArticleImage(`Intro.\n\n![Cover](${SB})\n\nLanjut.`)).toBe("Intro.\n\nLanjut.");
    expect(removeFirstArticleImage(`![Video](${SB_VIDEO})\n![Cover](${SB})`)).toBe(`![Video](${SB_VIDEO})`);
    expect(removeFirstArticleImage("tanpa gambar")).toBe("tanpa gambar");
  });

  it("audit memperingatkan gambar dari luar; impor mempertahankan media pustaka", () => {
    expect(blockedMediaLines(`![a](https://contoh.com/a.png)\n![b](${SB})`)).toHaveLength(1);
    const a = auditContent({ keyword: "billing ps", title: "Billing PS", metaTitle: "", metaDescription: "", slug: "billing-ps", bodyMd: "![a](https://contoh.com/a.png)", faqCount: 0 });
    expect(a.issues.some((i) => i.message.includes("dari luar pustaka media"))).toBe(true);
    const md = sanitizeArticleMarkdown(`Teks\n![Cover](${SB})\n![x](https://contoh.com/a.png)\n`);
    expect(md).toContain(`![Cover](${SB})`);
    expect(md).not.toContain("contoh.com");
  });
});
