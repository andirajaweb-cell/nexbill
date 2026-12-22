import { afterEach, describe, expect, it, vi } from "vitest";
import { ArticleMediaError, checkMediaFile, mediaBaseName, mediaMarkdown, mediaPathFromUrl, removeMediaFromBody, replaceMediaInBody } from "./media";
import { buildArticleImagePrompt, extractGeminiImage, generateImageWithGemini, GeminiNotConfigured } from "@/lib/ai/gemini-image";
import { parseMediaLine } from "./rules";

const ID = "3f2a8c1e-1111-4222-8333-944455556666";
const URL1 = `https://abcdefgh.supabase.co/storage/v1/object/public/article-media/${ID}/20261222-ab12-foto.webp`;
const URL2 = `https://abcdefgh.supabase.co/storage/v1/object/public/article-media/${ID}/20261222-cd34-foto-baru.webp`;

describe("pustaka media artikel", () => {
  it("jenis & ukuran berkas", () => {
    expect(checkMediaFile("image/webp", 1000)).toBe("image");
    expect(checkMediaFile("video/mp4", 40 * 1024 * 1024)).toBe("video");
    expect(() => checkMediaFile("image/png", 9 * 1024 * 1024)).toThrow(ArticleMediaError);
    expect(() => checkMediaFile("video/mp4", 51 * 1024 * 1024)).toThrow(/50 MB/);
    expect(() => checkMediaFile("image/svg+xml", 10)).toThrow(/tidak didukung/);
    expect(() => checkMediaFile("text/html", 10)).toThrow(ArticleMediaError);
  });

  it("nama berkas aman & path hanya milik artikel ini", () => {
    expect(mediaBaseName("Foto Ruang PS (1).JPG")).toBe("foto-ruang-ps-1");
    expect(mediaBaseName("???.png")).toBe("media");
    expect(mediaPathFromUrl(ID, URL1)).toBe(`${ID}/20261222-ab12-foto.webp`);
    expect(mediaPathFromUrl("aaaaaaaa-1111-4222-8333-944455556666", URL1)).toBeNull();
    expect(mediaPathFromUrl(ID, URL1.replace("article-media", "support-chat"))).toBeNull();
    expect(() => mediaPathFromUrl("../x", URL1)).toThrow(ArticleMediaError);
  });

  it("isi artikel: sisipkan, ganti, hapus baris media", () => {
    const line = mediaMarkdown(URL1, "Ruang [PS]", 'Keterangan "A"');
    expect(parseMediaLine(line)).toMatchObject({ kind: "image", alt: "Ruang  PS", caption: "Keterangan  A" });
    const body = `## Judul\n\nParagraf.\n\n${line}\n\nPenutup.`;
    expect(replaceMediaInBody(body, URL1, URL2)).toContain(URL2);
    expect(replaceMediaInBody(body, URL1, URL2)).not.toContain(URL1);
    const removed = removeMediaFromBody(body, URL1);
    expect(removed).toBe("## Judul\n\nParagraf.\n\nPenutup.");
  });
});

describe("gambar AI (Gemini)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("prompt menambah arahan tanpa logo/teks", () => {
    const p = buildArticleImagePrompt("ruang rental PS", "Cara buka rental PS");
    expect(p).toContain("ruang rental PS");
    expect(p).toContain("Cara buka rental PS");
    expect(p).toMatch(/logo/);
  });

  it("ambil gambar dari respons generateContent", () => {
    const data = Buffer.from("png-bytes").toString("base64");
    const img = extractGeminiImage({ candidates: [{ content: { parts: [{ text: "ok" }, { inlineData: { mimeType: "image/png", data } }] } }] });
    expect(img?.mimeType).toBe("image/png");
    expect(img?.data.toString()).toBe("png-bytes");
    expect(extractGeminiImage({ candidates: [{ content: { parts: [{ text: "ditolak" }] } }] })).toBeNull();
  });

  it("tanpa GEMINI_API_KEY → GeminiNotConfigured; dengan kunci → panggil REST dengan rasio", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    await expect(generateImageWithGemini("x")).rejects.toBeInstanceOf(GeminiNotConfigured);
    vi.stubEnv("GEMINI_API_KEY", " AIzaTESTKEY1234567890 ");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: "AAAA" } }] } }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const img = await generateImageWithGemini("ruang PS", "4:3");
    expect(img.mimeType).toBe("image/png");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("gemini-2.5-flash-image:generateContent");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("AIzaTESTKEY1234567890");
    expect(JSON.parse(String(init.body)).generationConfig.imageConfig.aspectRatio).toBe("4:3");
  });

  it("kuota habis → pesan yang bisa ditindaklanjuti", async () => {
    vi.stubEnv("GEMINI_API_KEY", "AIzaTESTKEY1234567890");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { message: "Resource exhausted" } }), { status: 429 })));
    await expect(generateImageWithGemini("x")).rejects.toThrow(/Kuota Gemini/);
  });
});
