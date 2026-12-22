/**
 * Generate gambar dengan Google Gemini (Platform Admin › AI SEO › Artikel › Media › Buat gambar dengan AI).
 * Server-only. Env:
 *   GEMINI_API_KEY       — kunci dari Google AI Studio (aistudio.google.com › Get API key)
 *   GEMINI_IMAGE_MODEL   — opsional, bawaan "gemini-2.5-flash-image" (bisa diganti model gambar Gemini lain)
 * REST generateContent langsung (tanpa SDK tambahan); hasil = byte gambar (PNG/JPEG/WebP) dari inlineData.
 */

export const GEMINI_DEFAULT_IMAGE_MODEL = "gemini-2.5-flash-image";
export const IMAGE_ASPECTS = ["16:9", "4:3", "1:1", "3:4", "9:16"] as const;
export type ImageAspect = (typeof IMAGE_ASPECTS)[number];

export class GeminiNotConfigured extends Error {
  constructor() {
    super("Generate gambar AI belum aktif: isi GEMINI_API_KEY (Google AI Studio) di Vercel › Settings › Environment Variables, lalu redeploy.");
  }
}

export function geminiConfigured(): boolean {
  return (process.env.GEMINI_API_KEY ?? "").trim().length > 10;
}

/** Arahan gaya supaya gambar artikel konsisten & aman dipakai publik (tanpa logo/merek pihak lain, tanpa teks). */
export function buildArticleImagePrompt(prompt: string, articleTitle?: string | null): string {
  const p = prompt.trim().slice(0, 1500);
  return [
    p,
    articleTitle ? `Gambar ini untuk artikel blog berjudul "${articleTitle.slice(0, 160)}".` : "",
    "Gaya: foto/ilustrasi realistis yang bersih dan modern, pencahayaan rapi, cocok sebagai gambar artikel situs bisnis Indonesia (rental PlayStation, PC gaming, kafe, kasir).",
    "Jangan menampilkan logo, merek dagang, watermark, atau teks/tulisan di dalam gambar. Jangan menampilkan wajah orang terkenal.",
  ]
    .filter(Boolean)
    .join("\n");
}

interface GeminiPart {
  text?: string;
  inlineData?: { mimeType?: string; data?: string };
  inline_data?: { mime_type?: string; data?: string };
}

/** Ambil gambar pertama dari respons generateContent. */
export function extractGeminiImage(json: unknown): { mimeType: string; data: Buffer } | null {
  const cands = (json as { candidates?: { content?: { parts?: GeminiPart[] } }[] })?.candidates ?? [];
  for (const c of cands) {
    for (const part of c.content?.parts ?? []) {
      const d = part.inlineData ?? (part.inline_data ? { mimeType: part.inline_data.mime_type, data: part.inline_data.data } : undefined);
      if (d?.data && (d.mimeType ?? "").startsWith("image/")) return { mimeType: d.mimeType!, data: Buffer.from(d.data, "base64") };
    }
  }
  return null;
}

function geminiError(status: number, body: string): Error {
  let msg = body.slice(0, 300);
  try {
    msg = (JSON.parse(body) as { error?: { message?: string } }).error?.message ?? msg;
  } catch {
    /* teks mentah */
  }
  if (status === 400 && /api key/i.test(msg)) return new Error("GEMINI_API_KEY ditolak Google — periksa kuncinya di Google AI Studio, perbarui di Vercel, lalu redeploy.");
  if (status === 401 || status === 403) return new Error("GEMINI_API_KEY ditolak/ tidak punya akses ke model gambar. Periksa kunci & proyek di Google AI Studio.");
  if (status === 429) return new Error("Kuota Gemini habis atau terlalu banyak permintaan — coba lagi beberapa saat, atau aktifkan penagihan di Google AI Studio.");
  return new Error(`Gemini gagal membuat gambar (${status}): ${msg}`);
}

export async function generateImageWithGemini(prompt: string, aspect: ImageAspect = "16:9"): Promise<{ mimeType: string; data: Buffer }> {
  const key = (process.env.GEMINI_API_KEY ?? "").trim();
  if (key.length <= 10) throw new GeminiNotConfigured();
  const model = (process.env.GEMINI_IMAGE_MODEL ?? "").trim() || GEMINI_DEFAULT_IMAGE_MODEL;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const call = async (withAspect: boolean) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseModalities: ["TEXT", "IMAGE"], ...(withAspect ? { imageConfig: { aspectRatio: aspect } } : {}) },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(90_000),
    });
    return { status: res.status, text: await res.text() };
  };
  let r = await call(true);
  // Model lama yang tidak mengenal imageConfig → ulangi tanpa rasio.
  if (r.status === 400 && /image_?config|aspect/i.test(r.text)) r = await call(false);
  if (r.status !== 200) throw geminiError(r.status, r.text);
  const img = extractGeminiImage(JSON.parse(r.text));
  if (!img) throw new Error("Gemini tidak mengembalikan gambar (mungkin prompt ditolak filter keamanan). Ubah deskripsinya lalu coba lagi.");
  return img;
}
