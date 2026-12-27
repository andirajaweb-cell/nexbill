import { AI_ASSISTANT_MODEL, aiConfigured, createMessage, textOf } from "@/lib/ai/models";
import { CONTENT_RULES, INTERNAL_LINKS, NEXBILL_FACTS } from "./facts";
import { guessIntent, normalizeKeyword, oneOf, OUTREACH_KINDS, SEO_INTENTS, slugify, type OutreachKind, type SeoIntent, type SocialPack, type YoutubePack } from "./rules";

/**
 * Panggilan Claude untuk AI SEO (riset keyword, tulis konten + paket sosial/YouTube, ide outreach).
 * Model: env AI_SEO_MODEL (bawaan sama dengan AI Assistant). Biaya token = COGS NEXBILL, jadi hanya
 * dipanggil dari tombol admin, bukan otomatis tanpa batas.
 */
export const AI_SEO_MODEL = process.env.AI_SEO_MODEL || AI_ASSISTANT_MODEL;

export class SeoAiNotConfigured extends Error {
  constructor() {
    super("AI belum dikonfigurasi di server (ANTHROPIC_API_KEY kosong).");
  }
}

/** Ambil objek JSON pertama dari balasan model (boleh dibungkus ```json).
 * Tahan banting: kalau JSON.parse gagal (artefak model seperti koma menggantung, atau balasan
 * terpotong karena kena batas token), jangan lempar pesan parser mentah yang membingungkan admin
 * ("Expected ',' or ']' after array element ...") — coba perbaikan aman dulu, lalu beri pesan yang
 * jelas dan bisa ditindaklanjuti. */
export function extractJson<T>(text: string): T {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const raw = fenced ? fenced[1] : text;
  const start = raw.search(/[[{]/);
  if (start < 0) throw new Error("Balasan AI tidak berisi JSON.");
  const open = raw[start];
  const close = open === "{" ? "}" : "]";
  const end = raw.lastIndexOf(close);
  const candidate = end > start ? raw.slice(start, end + 1) : raw.slice(start);
  // 1) coba apa adanya; 2) buang koma menggantung sebelum ] atau } (artefak umum model) lalu ulang.
  for (const attempt of [candidate, candidate.replace(/,\s*([}\]])/g, "$1")]) {
    try {
      return JSON.parse(attempt) as T;
    } catch {
      // lanjut ke upaya perbaikan berikutnya
    }
  }
  throw new Error("Balasan AI tidak lengkap atau formatnya rusak (kemungkinan jawaban terpotong). Coba jalankan lagi.");
}

/** Plafon token keluaran untuk AI SEO. Dinaikkan supaya artikel/paket konten panjang tidak terpotong
 * (penyebab error "balasan terpotong"). Bisa ditinggikan lagi lewat env AI_SEO_MAX_TOKENS bila memakai
 * model berkapasitas besar. Model kecil (mis. Haiku) yang plafon keluarannya lebih rendah ditangani
 * otomatis oleh retry di `ask` — jadi menaikkan angka ini tidak pernah bikin aksi gagal total. */
const SEO_MAX_TOKENS = Math.max(1000, Number(process.env.AI_SEO_MAX_TOKENS) || 16000);

/** Ambil plafon max_tokens model dari pesan error API (mis. "max_tokens: 16000 > 8192, which is the
 * maximum allowed ...") supaya bisa dicoba ulang dengan batas yang diizinkan model, bukan gagal. */
function maxTokensFromError(err: unknown): number | null {
  const msg = err instanceof Error ? err.message : String(err);
  if (!/max_tokens/i.test(msg)) return null;
  const m = /([0-9]{3,6})\s*,?\s*which is the maximum/i.exec(msg) ?? />\s*([0-9]{3,6})/.exec(msg);
  const n = m ? Number(m[1]) : 8192;
  return Number.isFinite(n) && n > 0 ? n : 8192;
}

async function ask(system: string, user: string, maxTokens: number): Promise<string> {
  if (!aiConfigured()) throw new SeoAiNotConfigured();
  const want = Math.min(maxTokens, SEO_MAX_TOKENS);
  try {
    const res = await createMessage({ model: AI_SEO_MODEL, max_tokens: want, system, messages: [{ role: "user", content: user }] });
    return textOf(res);
  } catch (err) {
    // Model menolak karena max_tokens melebihi plafonnya → ulang sekali dengan plafon yang diizinkan.
    const allowed = maxTokensFromError(err);
    if (allowed && allowed < want) {
      const res = await createMessage({ model: AI_SEO_MODEL, max_tokens: allowed, system, messages: [{ role: "user", content: user }] });
      return textOf(res);
    }
    throw err;
  }
}

const linksList = INTERNAL_LINKS.map((l) => `- ${l.path} — ${l.label}`).join("\n");

/* ------------------------------------------------------------------ riset keyword ------------ */

export interface KeywordSuggestion {
  keyword: string;
  cluster: string;
  intent: SeoIntent;
  targetUrl: string | null;
  reason: string;
}

export async function researchKeywords(seeds: string[], existing: string[]): Promise<KeywordSuggestion[]> {
  const system = `Anda spesialis SEO untuk pasar Indonesia. Produk: NEXBILL.\n\nLEMBAR FAKTA:\n${NEXBILL_FACTS}\n\nDAFTAR HALAMAN NEXBILL:\n${linksList}`;
  const user = `Keyword awal / data pencarian nyata:\n${seeds.slice(0, 80).map((s) => `- ${s}`).join("\n")}\n\nSudah ada di daftar (jangan ulangi):\n${existing.slice(0, 150).join(", ") || "-"}\n\nTugas:
1. Kelompokkan keyword di atas ke klaster topik.
2. Usulkan 15–25 keyword long-tail BARU berbahasa Indonesia yang benar-benar dicari pemilik/calon pemilik rental PS (variasi pertanyaan, "cara", "modal", "aplikasi", PS3/PS4/PS5, rumahan, desa, gaming center).
3. Untuk tiap keyword (awal + baru): tentukan klaster, intent (informational|commercial|transactional|navigational), dan targetUrl: path halaman NEXBILL yang paling cocok dari daftar, atau null bila butuh artikel baru.
4. Alasan singkat (≤12 kata).

Balas HANYA JSON array: [{"keyword":"...","cluster":"...","intent":"...","targetUrl":"/path atau null","reason":"..."}]`;
  const out = extractJson<unknown[]>(await ask(system, user, 8000));
  const allowed = new Set(INTERNAL_LINKS.map((l) => l.path));
  return (Array.isArray(out) ? out : [])
    .map((r) => r as Record<string, unknown>)
    .filter((r) => typeof r.keyword === "string" && normalizeKeyword(r.keyword as string).length > 2)
    .map((r) => {
      const kw = normalizeKeyword(r.keyword as string);
      const target = typeof r.targetUrl === "string" && allowed.has(r.targetUrl) ? r.targetUrl : null;
      return {
        keyword: kw,
        cluster: typeof r.cluster === "string" ? r.cluster.slice(0, 60) : "lainnya",
        intent: oneOf(SEO_INTENTS, r.intent, guessIntent(kw)),
        targetUrl: target,
        reason: typeof r.reason === "string" ? r.reason.slice(0, 140) : "",
      };
    })
    .slice(0, 60);
}

/* ------------------------------------------------------------------ konten ------------------- */

export interface GeneratedContent {
  title: string;
  slug: string;
  metaTitle: string;
  metaDescription: string;
  bodyMd: string;
  faq: { q: string; a: string }[];
  social: SocialPack;
  youtube: YoutubePack;
}

export async function generateContent(keyword: string, opts: { cluster?: string | null; intent?: string | null; notes?: string | null; existingTitles?: string[] }): Promise<GeneratedContent> {
  const system = `Anda penulis konten SEO senior untuk NEXBILL, menulis Bahasa Indonesia.\n\nLEMBAR FAKTA (satu-satunya sumber fakta produk):\n${NEXBILL_FACTS}\n\nDAFTAR TAUTAN INTERNAL:\n${linksList}\n\n${CONTENT_RULES}`;
  const user = `Keyword utama: "${keyword}"\nKlaster: ${opts.cluster ?? "-"} · Intent: ${opts.intent ?? guessIntent(keyword)}\nCatatan admin: ${opts.notes ?? "-"}\nJudul yang sudah ada di situs (hindari duplikasi topik): ${(opts.existingTitles ?? []).slice(0, 40).join(" | ") || "-"}

Buat paket konten lengkap:
- Artikel 1.000–1.500 kata dalam markdown terbatas: paragraf pembuka yang langsung menjawab, minimal 4 subjudul "## ", boleh "### ", daftar "- " atau "1. ", **tebal**, dan 3–5 tautan internal [teks](/path) dari daftar. Tanpa H1 (judul terpisah), tanpa HTML, tanpa gambar.
- 4 FAQ singkat (jawaban ≤ 50 kata).
- Paket media sosial: caption instagram (≤ 1.200 karakter, ajakan baca), facebook, tiktok (≤ 150 karakter), x (≤ 230 karakter), 5–8 hashtag tanpa spasi.
- Paket YouTube: judul ≤ 90 karakter, deskripsi 2–3 paragraf, 8–12 tag, naskah Shorts 45–60 detik (hook 3 detik pertama), outline video panjang 5–8 poin, teks thumbnail ≤ 5 kata.

Balas HANYA JSON:
{"title":"...","metaTitle":"≤60 karakter","metaDescription":"70–155 karakter","bodyMd":"...","faq":[{"q":"...","a":"..."}],"social":{"instagram":"...","facebook":"...","tiktok":"...","x":"...","hashtags":["..."]},"youtube":{"title":"...","description":"...","tags":["..."],"shortScript":"...","longOutline":["..."],"thumbnailText":"..."}}`;
  const o = extractJson<Record<string, unknown>>(await ask(system, user, 16000));
  const str = (v: unknown, max: number, fb = "") => (typeof v === "string" ? v.trim().slice(0, max) : fb);
  const arr = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map((x) => x.trim()).filter(Boolean).slice(0, max) : []);
  const title = str(o.title, 140, keyword);
  const social = (o.social ?? {}) as Record<string, unknown>;
  const yt = (o.youtube ?? {}) as Record<string, unknown>;
  return {
    title,
    slug: slugify(keyword) || slugify(title),
    metaTitle: str(o.metaTitle, 70, title),
    metaDescription: str(o.metaDescription, 170),
    bodyMd: str(o.bodyMd, 30000),
    faq: (Array.isArray(o.faq) ? o.faq : [])
      .map((f) => f as Record<string, unknown>)
      .filter((f) => typeof f.q === "string" && typeof f.a === "string")
      .map((f) => ({ q: (f.q as string).slice(0, 200), a: (f.a as string).slice(0, 600) }))
      .slice(0, 8),
    social: {
      instagram: str(social.instagram, 2000),
      facebook: str(social.facebook, 2000),
      tiktok: str(social.tiktok, 300),
      x: str(social.x, 260),
      hashtags: arr(social.hashtags, 12).map((h) => h.replace(/\s+/g, "")),
    },
    youtube: {
      title: str(yt.title, 100),
      description: str(yt.description, 4000),
      tags: arr(yt.tags, 15),
      shortScript: str(yt.shortScript, 3000),
      longOutline: arr(yt.longOutline, 12),
      thumbnailText: str(yt.thumbnailText, 60),
    },
  };
}

/** Perbaiki artikel berdasarkan daftar masalah audit (tetap patuh lembar fakta). */
export async function improveContent(keyword: string, bodyMd: string, issues: string[]): Promise<string> {
  const system = `Anda editor SEO NEXBILL. LEMBAR FAKTA:\n${NEXBILL_FACTS}\n\nDAFTAR TAUTAN INTERNAL:\n${linksList}\n\n${CONTENT_RULES}`;
  const user = `Keyword utama: "${keyword}". Perbaiki artikel markdown berikut sesuai masalah ini:\n${issues.map((i) => `- ${i}`).join("\n")}\n\nPertahankan isi yang sudah baik, format markdown terbatas yang sama (##, ###, -, 1., **, [teks](/path)). Balas HANYA artikel markdown hasil perbaikan, tanpa penjelasan.\n\n---\n${bodyMd.slice(0, 20000)}`;
  const out = await ask(system, user, 16000);
  return out.replace(/^```(?:markdown|md)?\s*/i, "").replace(/```\s*$/, "").trim();
}

/* ------------------------------------------------------------------ lengkapi artikel --------- */

export interface ArticleEnrichment {
  metaTitle: string;
  metaDescription: string;
  faq: { q: string; a: string }[];
  social: SocialPack;
  youtube: YoutubePack;
}

/**
 * Artikel yang ditulis/diunggah admin (bukan dari "Buat konten (AI)") dilengkapi AI: meta title &
 * description, FAQ, paket media sosial, dan paket YouTube — DIAMBIL DARI ISI ARTIKEL itu, bukan
 * mengarang fakta baru. Isi artikelnya sendiri tidak diubah (untuk itu ada "Perbaiki dengan AI").
 */
export async function enrichArticle(keyword: string, title: string, bodyMd: string): Promise<ArticleEnrichment> {
  const system = `Anda editor SEO & media sosial NEXBILL, menulis Bahasa Indonesia.\n\nLEMBAR FAKTA (satu-satunya sumber fakta produk):\n${NEXBILL_FACTS}\n\n${CONTENT_RULES}`;
  const user = `Keyword utama: "${keyword}"\nJudul artikel: "${title}"\n\nDari ARTIKEL di bawah (jangan menambah klaim yang tidak ada di artikel atau lembar fakta), buat:
- metaTitle ≤ 60 karakter memuat keyword, metaDescription 70–155 karakter yang mengajak klik.
- 4 FAQ singkat yang dijawab oleh isi artikel (jawaban ≤ 50 kata).
- Paket media sosial: caption instagram (≤ 1.200 karakter, ajakan baca), facebook, tiktok (≤ 150 karakter), x (≤ 230 karakter), 5–8 hashtag tanpa spasi.
- Paket YouTube: judul ≤ 90 karakter, deskripsi 2–3 paragraf, 8–12 tag, naskah Shorts 45–60 detik (hook 3 detik pertama), outline video panjang 5–8 poin, teks thumbnail ≤ 5 kata.

Balas HANYA JSON:
{"metaTitle":"...","metaDescription":"...","faq":[{"q":"...","a":"..."}],"social":{"instagram":"...","facebook":"...","tiktok":"...","x":"...","hashtags":["..."]},"youtube":{"title":"...","description":"...","tags":["..."],"shortScript":"...","longOutline":["..."],"thumbnailText":"..."}}

---
${bodyMd.slice(0, 20000)}`;
  const o = extractJson<Record<string, unknown>>(await ask(system, user, 12000));
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const arr = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map((x) => x.trim()).filter(Boolean).slice(0, max) : []);
  const social = (o.social ?? {}) as Record<string, unknown>;
  const yt = (o.youtube ?? {}) as Record<string, unknown>;
  return {
    metaTitle: str(o.metaTitle, 70),
    metaDescription: str(o.metaDescription, 170),
    faq: (Array.isArray(o.faq) ? o.faq : [])
      .map((f) => f as Record<string, unknown>)
      .filter((f) => typeof f.q === "string" && typeof f.a === "string")
      .map((f) => ({ q: (f.q as string).slice(0, 200), a: (f.a as string).slice(0, 600) }))
      .slice(0, 8),
    social: {
      instagram: str(social.instagram, 2000),
      facebook: str(social.facebook, 2000),
      tiktok: str(social.tiktok, 300),
      x: str(social.x, 260),
      hashtags: arr(social.hashtags, 12).map((h) => h.replace(/\s+/g, "")),
    },
    youtube: {
      title: str(yt.title, 100),
      description: str(yt.description, 4000),
      tags: arr(yt.tags, 15),
      shortScript: str(yt.shortScript, 3000),
      longOutline: arr(yt.longOutline, 12),
      thumbnailText: str(yt.thumbnailText, 60),
    },
  };
}

/* ------------------------------------------------------------------ outreach ----------------- */

export interface OutreachIdea {
  targetName: string;
  kind: OutreachKind;
  pitchSubject: string;
  pitchBody: string;
  notes: string;
}

export async function outreachIdeas(topic: string, articleUrl: string | null): Promise<OutreachIdea[]> {
  const system = `Anda spesialis link building white-hat untuk NEXBILL (aplikasi billing rental PS Indonesia).\n\nLEMBAR FAKTA:\n${NEXBILL_FACTS}\n\nPrinsip: tidak membeli link, tidak spam komentar, tidak PBN. Fokus manfaat bagi pembaca target.`;
  const user = `Topik/artikel: "${topic}"${articleUrl ? `\nURL artikel: ${articleUrl}` : ""}

Usulkan 8 JENIS target outreach yang realistis di Indonesia (mis. blog peluang usaha, media UMKM, komunitas/grup pemilik rental PS, kanal YouTube gaming/usaha, direktori software bisnis, toko/servis konsol, asosiasi gaming center). Jangan mengarang nama situs/orang spesifik yang belum tentu ada — tulis deskripsi target yang jelas dan cara mencarinya.
Untuk tiap target: kind (guest_post|directory|community|partner|media|youtube), judul email/pesan, isi pitch singkat (≤ 120 kata, sopan, menawarkan konten/manfaat, sertakan URL artikel bila ada), dan catatan cara menemukan target.

Balas HANYA JSON array: [{"targetName":"...","kind":"...","pitchSubject":"...","pitchBody":"...","notes":"..."}]`;
  const out = extractJson<unknown[]>(await ask(system, user, 8000));
  return (Array.isArray(out) ? out : [])
    .map((r) => r as Record<string, unknown>)
    .filter((r) => typeof r.targetName === "string")
    .map((r) => ({
      targetName: (r.targetName as string).slice(0, 160),
      kind: oneOf(OUTREACH_KINDS, r.kind, "community"),
      pitchSubject: typeof r.pitchSubject === "string" ? r.pitchSubject.slice(0, 200) : "",
      pitchBody: typeof r.pitchBody === "string" ? r.pitchBody.slice(0, 3000) : "",
      notes: typeof r.notes === "string" ? r.notes.slice(0, 500) : "",
    }))
    .slice(0, 12);
}
