/**
 * AI SEO Automation — aturan MURNI (tanpa DB/jaringan), diuji di rules.test.ts.
 * Dipakai service.ts (DB), ai.ts (Claude), route API, halaman /artikel, dan UI Platform Admin › AI SEO.
 */

export const SEO_INTENTS = ["informational", "commercial", "transactional", "navigational"] as const;
export type SeoIntent = (typeof SEO_INTENTS)[number];

export const KEYWORD_STATUSES = ["new", "planned", "content", "ignored"] as const;
export type KeywordStatus = (typeof KEYWORD_STATUSES)[number];

export const CONTENT_STATUSES = ["draft", "approved", "published", "archived"] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

export const DIST_CHANNELS = ["website", "instagram", "facebook", "tiktok", "youtube", "x"] as const;
export type DistChannel = (typeof DIST_CHANNELS)[number];
/** Kanal yang diposting n8n (website diterbitkan langsung oleh NEXBILL). */
export const SOCIAL_CHANNELS: DistChannel[] = ["instagram", "facebook", "tiktok", "youtube", "x"];

export const DIST_STATUSES = ["queued", "sent", "posted", "failed", "skipped"] as const;
export type DistStatus = (typeof DIST_STATUSES)[number];

export const OUTREACH_KINDS = ["guest_post", "directory", "community", "partner", "media", "youtube"] as const;
export type OutreachKind = (typeof OUTREACH_KINDS)[number];
export const OUTREACH_STATUSES = ["idea", "drafted", "sent", "replied", "won", "lost"] as const;
export type OutreachStatus = (typeof OUTREACH_STATUSES)[number];

export const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T =>
  typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : fallback;

/* ------------------------------------------------------------------ keyword ------------------ */

export function normalizeKeyword(s: string): string {
  return s
    .toLowerCase()
    .replace(/[“”"']/g, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

export function slugify(s: string): string {
  return normalizeKeyword(s)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80)
    .replace(/^-|-$/g, "");
}

const TRANSACTIONAL = /\b(harga|beli|daftar|gratis|apk|download|unduh|langganan|trial|coba|demo|price|pricing|buy|free)\b/;
const COMMERCIAL = /\b(aplikasi|software|sistem|billing|kasir|timer|terbaik|vs|review|perbandingan|pos|app|smart plug)\b/;

export function guessIntent(keyword: string): SeoIntent {
  const k = normalizeKeyword(keyword);
  if (/\bnexbill\b/.test(k)) return "navigational";
  if (TRANSACTIONAL.test(k)) return "transactional";
  if (COMMERCIAL.test(k)) return "commercial";
  return "informational";
}

const INTENT_WEIGHT: Record<SeoIntent, number> = { transactional: 40, commercial: 36, informational: 22, navigational: 8 };

/**
 * Prioritas 0–100: niat (seberapa dekat ke pendaftaran) + permintaan (tayangan, skala log) +
 * peluang posisi (halaman 1 bawah s/d halaman 2 paling mudah dinaikkan) + klik nyata.
 */
export function priorityScore(input: { intent: SeoIntent; impressions: number; clicks: number; position?: number | null }): number {
  const demand = Math.min(35, Math.log10(1 + Math.max(0, input.impressions)) * 15);
  const clicks = Math.min(10, Math.max(0, input.clicks) * 2);
  let opportunity = 5;
  const p = input.position ?? null;
  if (p != null && p > 0) opportunity = p >= 4 && p <= 20 ? 15 : p < 4 ? 6 : 8;
  return Math.round(Math.max(0, Math.min(100, INTENT_WEIGHT[input.intent] + demand + clicks + opportunity)));
}

export interface ImportedKeyword {
  keyword: string;
  impressions: number;
  clicks: number;
  position: number | null;
}

function splitCsvLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else q = !q;
    } else if (ch === delim && !q) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

const num = (v: string | undefined): number => {
  if (!v) return 0;
  const s = v.replace(/[%\s]/g, "");
  // 1.234 / 1,234 / 12,5
  const cleaned = /^\d{1,3}([.,]\d{3})+$/.test(s) ? s.replace(/[.,]/g, "") : s.replace(",", ".");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Impor keyword dari: laporan Search terms Google Ads (CSV), ekspor Kueri Search Console (CSV),
 * atau daftar biasa (satu keyword per baris). Baris duplikat dijumlahkan; posisi dirata-rata.
 */
export function parseKeywordImport(text: string): ImportedKeyword[] {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  const delim = [",", "\t", ";"].map((d) => [d, (lines.slice(0, 5).join("\n").match(new RegExp(d === "\t" ? "\t" : `\\${d}`, "g")) ?? []).length] as const).sort((a, b) => b[1] - a[1])[0];
  const agg = new Map<string, { keyword: string; impressions: number; clicks: number; posSum: number; posN: number }>();
  const add = (kw: string, impr: number, clicks: number, pos: number | null) => {
    const n = normalizeKeyword(kw);
    if (!n || n.length < 2 || /^(total|jumlah)\b/.test(n)) return;
    const cur = agg.get(n) ?? { keyword: n, impressions: 0, clicks: 0, posSum: 0, posN: 0 };
    cur.impressions += impr;
    cur.clicks += clicks;
    if (pos && pos > 0) {
      cur.posSum += pos;
      cur.posN += 1;
    }
    agg.set(n, cur);
  };

  if (delim[1] === 0) {
    for (const l of lines) add(l, 0, 0, null);
  } else {
    const d = delim[0];
    // Cari baris header (Ads menaruh judul laporan di 1–2 baris pertama).
    const headerRe = /search term|istilah penelusuran|quer(y|ies)|kueri|keyword|kata kunci/i;
    const headerIdx = lines.findIndex((l) => l.includes(d) && headerRe.test(l) && splitCsvLine(l, d).length >= 2);
    const header = headerIdx >= 0 ? splitCsvLine(lines[headerIdx], d).map((h) => h.toLowerCase()) : [];
    const col = (re: RegExp) => header.findIndex((h) => re.test(h));
    const kCol = headerIdx >= 0 ? Math.max(0, col(/search term|istilah penelusuran|quer|kueri|keyword|kata kunci/)) : 0;
    // Tanpa header: baris tanpa pemisah (judul laporan) dilewati.
    const iCol = col(/^impr|impression|tayangan/);
    const cCol = col(/^clicks?$|^klik$/);
    const pCol = col(/position|posisi/);
    for (const l of lines.slice(headerIdx + 1)) {
      if (!l.includes(d)) continue;
      const cells = splitCsvLine(l, d);
      const kw = cells[kCol];
      if (!kw) continue;
      add(kw, iCol >= 0 ? num(cells[iCol]) : 0, cCol >= 0 ? num(cells[cCol]) : 0, pCol >= 0 ? num(cells[pCol]) || null : null);
    }
  }
  return [...agg.values()]
    .map((a) => ({ keyword: a.keyword, impressions: Math.round(a.impressions), clicks: Math.round(a.clicks), position: a.posN ? Math.round((a.posSum / a.posN) * 10) / 10 : null }))
    .sort((a, b) => b.impressions - a.impressions);
}

/* ------------------------------------------------------------------ markdown aman ------------ */

export type Inline = { t: "text"; v: string } | { t: "b"; v: string } | { t: "i"; v: string } | { t: "a"; v: string; href: string };
export type Block =
  | { type: "h2" | "h3" | "p"; inline: Inline[] }
  | { type: "ul" | "ol"; items: Inline[][] }
  | { type: "table"; head: Inline[][]; rows: Inline[][][] }
  | { type: "media"; media: ArticleMedia };

/* ---- gambar & video di isi artikel ----
 * Satu baris sendiri: ![teks alt](url "keterangan opsional").
 *  - .mp4/.webm/.mov → video; youtube.com/watch?v=… / youtu.be/… → video YouTube (youtube-nocookie); selain itu gambar.
 *  - Sumber yang diizinkan HANYA: pustaka media artikel di Supabase Storage (bucket ARTICLE_MEDIA_BUCKET),
 *    berkas situs sendiri (/…), dan YouTube. URL lain diabaikan saat tampil (audit memberi peringatan).
 */
export const ARTICLE_MEDIA_BUCKET = "article-media";
export type ArticleMedia =
  | { kind: "image"; src: string; alt: string; caption: string | null }
  | { kind: "video"; src: string; alt: string; caption: string | null }
  | { kind: "youtube"; id: string; alt: string; caption: string | null };

const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v)(\?.*)?$/i;
const MEDIA_LINE_RE = /^!\[([^\]]*)\]\(\s*([^\s)]+)(?:\s+"([^"]*)")?\s*\)$/;

function supabaseMediaPrefixes(): string[] {
  const out: string[] = [];
  const base = (typeof process !== "undefined" ? process.env.NEXT_PUBLIC_SUPABASE_URL : "") ?? "";
  if (/^https:\/\//.test(base)) out.push(`${base.replace(/\/+$/, "")}/storage/v1/object/public/${ARTICLE_MEDIA_BUCKET}/`);
  return out;
}

/** YouTube → id 11 karakter, selain itu null. */
export function youtubeId(url: string): string | null {
  const m =
    /^https:\/\/(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/)([A-Za-z0-9_-]{11})/.exec(url) ??
    /^https:\/\/youtu\.be\/([A-Za-z0-9_-]{11})/.exec(url);
  return m ? m[1] : null;
}

/** Sumber gambar/video yang boleh tampil di artikel (lihat komentar di atas). */
export function safeMediaSrc(src: string): string | null {
  const u = src.trim();
  if (/^\/[a-z0-9/_.-]+$/i.test(u) && !u.includes("..")) return u;
  if (!/^https:\/\/[^\s"'<>]+$/i.test(u)) return null;
  if (new RegExp(`^https://[a-z0-9-]+\\.supabase\\.co/storage/v1/object/public/${ARTICLE_MEDIA_BUCKET}/`, "i").test(u)) return u;
  if (supabaseMediaPrefixes().some((p) => u.startsWith(p))) return u;
  return null;
}

/** Satu baris markdown → media (atau null bila bukan baris media / sumbernya tidak diizinkan). */
export function parseMediaLine(line: string): ArticleMedia | null {
  const m = MEDIA_LINE_RE.exec(line.trim());
  if (!m) return null;
  const alt = m[1].trim();
  const caption = m[3]?.trim() || null;
  const yt = youtubeId(m[2]);
  if (yt) return { kind: "youtube", id: yt, alt, caption };
  const src = safeMediaSrc(m[2]);
  if (!src) return null;
  return VIDEO_EXT_RE.test(src) ? { kind: "video", src, alt, caption } : { kind: "image", src, alt, caption };
}

/** Gambar pertama artikel — dipakai sebagai og:image & gambar Article JSON-LD. */
export function firstArticleImage(md: string): { src: string; alt: string } | null {
  for (const line of md.replace(/\r/g, "").split("\n")) {
    const m = parseMediaLine(line);
    if (m?.kind === "image") return { src: m.src, alt: m.alt };
  }
  return null;
}

/**
 * Buang baris gambar pertama dari isi artikel — dipakai halaman artikel supaya gambar sampul (hero)
 * tidak tampil dua kali. Hanya membuang gambar; baris video/YouTube dibiarkan.
 */
export function removeFirstArticleImage(md: string): string {
  const lines = md.replace(/\r/g, "").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const m = parseMediaLine(lines[i].trim());
    if (m?.kind === "image") {
      lines.splice(i, 1);
      while (i < lines.length && lines[i].trim() === "") lines.splice(i, 1); // baris kosong sisa
      return lines.join("\n").replace(/^\n+/, "");
    }
  }
  return md;
}

/** Baris "![..](..)" yang sumbernya TIDAK diizinkan (tidak akan tampil). */
export function blockedMediaLines(md: string): string[] {
  return md
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => MEDIA_LINE_RE.test(l) && !parseMediaLine(l));
}

/** "| a | b |" → ["a", "b"]. */
function tableCells(line: string): string[] {
  return line.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}
const isTableSeparator = (line: string) => /^\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/.test(line) || /^\|(\s*:?-{3,}:?\s*\|)+$/.test(line);

/** Hanya tautan internal (/...) atau https:// — selain itu dijadikan teks biasa. */
export function safeHref(href: string): string | null {
  const h = href.trim();
  if (/^\/[a-z0-9/_#?=&.-]*$/i.test(h)) return h;
  if (/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[^\s]*)?$/i.test(h)) return h;
  return null;
}

export function parseInline(s: string): Inline[] {
  const out: Inline[] = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ t: "text", v: s.slice(last, m.index) });
    if (m[1] !== undefined) {
      const href = safeHref(m[2]);
      out.push(href ? { t: "a", v: m[1], href } : { t: "text", v: m[1] });
    } else if (m[3] !== undefined) out.push({ t: "b", v: m[3] });
    else if (m[4] !== undefined) out.push({ t: "i", v: m[4] });
    last = re.lastIndex;
  }
  if (last < s.length) out.push({ t: "text", v: s.slice(last) });
  return out;
}

/** Markdown terbatas: ## / ###, paragraf, - daftar, 1. daftar, tabel | a | b |, **tebal**, *miring*, [tautan](url). Tanpa HTML. */
export function parseMarkdown(md: string): Block[] {
  const blocks: Block[] = [];
  const lines = md.replace(/\r/g, "").split("\n");
  let table: { head: Inline[][]; rows: Inline[][][] } | null = null;
  const flushTable = () => {
    if (table) blocks.push({ type: "table", ...table });
    table = null;
  };
  let para: string[] = [];
  let list: { type: "ul" | "ol"; items: Inline[][] } | null = null;
  const flushPara = () => {
    if (para.length) blocks.push({ type: "p", inline: parseInline(para.join(" ")) });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push(list);
    list = null;
  };
  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx].trim();
    if (!line) {
      flushPara();
      flushList();
      flushTable();
      continue;
    }
    // Tabel: baris "| ... |" diikuti baris pemisah "|---|---|" memulai tabel; baris "|" berikutnya = isi.
    if (line.startsWith("|")) {
      if (table) {
        if (!isTableSeparator(line)) table.rows.push(tableCells(line).map(parseInline));
        continue;
      }
      const next = (lines[idx + 1] ?? "").trim();
      if (isTableSeparator(next)) {
        flushPara();
        flushList();
        table = { head: tableCells(line).map(parseInline), rows: [] };
        idx++;
        continue;
      }
    }
    flushTable();
    if (line.startsWith("![")) {
      flushPara();
      flushList();
      const media = parseMediaLine(line);
      if (media) blocks.push({ type: "media", media });
      continue; // baris gambar dengan sumber tak diizinkan dibuang (tidak tampil sebagai teks mentah)
    }
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) {
      flushPara();
      flushList();
      blocks.push({ type: h[1].length <= 2 ? "h2" : "h3", inline: parseInline(h[2]) });
      continue;
    }
    const ul = /^[-*]\s+(.*)$/.exec(line);
    const ol = /^\d+[.)]\s+(.*)$/.exec(line);
    if (ul || ol) {
      flushPara();
      const type = ul ? "ul" : "ol";
      if (!list || list.type !== type) {
        flushList();
        list = { type, items: [] };
      }
      list.items.push(parseInline((ul ?? ol)![1]));
      continue;
    }
    flushList();
    para.push(line);
  }
  flushPara();
  flushList();
  flushTable();
  return blocks;
}

export function plainText(md: string): string {
  return md
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[#*>`_]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export const countWords = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

/* ------------------------------------------------------------------ audit konten -------------- */

export interface SeoIssue {
  level: "error" | "warn" | "ok";
  message: string;
}

export interface ContentForAudit {
  keyword: string;
  title: string;
  metaTitle?: string | null;
  metaDescription?: string | null;
  slug: string;
  bodyMd: string;
  faqCount?: number;
}

/** Skor on-page 0–100 + daftar perbaikan, dalam bahasa yang mudah dipahami admin. */
/**
 * Merek pesaing yang tidak boleh muncul di materi publik (CLAUDE.md: tidak menyebut/menyerang pesaing).
 * Sama dengan cek di src/lib/articles/articles.test.ts untuk artikel statis; untuk artikel dari Platform
 * Admin dicek di audit dan DIBLOK saat Terbit (publishContent).
 */
export const BANNED_COMPETITOR_RE = /kubik|kubikbilling|billingps\.id|ggwp|gamexpert/i;

export function mentionsCompetitor(parts: (string | null | undefined)[]): boolean {
  return BANNED_COMPETITOR_RE.test(parts.filter(Boolean).join("\n"));
}

export function auditContent(c: ContentForAudit): { score: number; issues: SeoIssue[] } {
  const issues: SeoIssue[] = [];
  let score = 0;
  const kw = normalizeKeyword(c.keyword);
  const has = (s: string | null | undefined) => !!kw && normalizeKeyword(s ?? "").includes(kw);
  const check = (ok: boolean, pts: number, good: string, bad: string, level: "error" | "warn" = "warn") => {
    if (ok) {
      score += pts;
      issues.push({ level: "ok", message: good });
    } else issues.push({ level, message: bad });
  };
  const text = plainText(c.bodyMd);
  const words = countWords(text);
  const firstWords = text.split(/\s+/).slice(0, 100).join(" ");
  const h2 = (c.bodyMd.match(/^##\s+/gm) ?? []).length;
  const internal = (c.bodyMd.match(/\]\(\/[^)]*\)/g) ?? []).length;
  const kwHits = kw ? (normalizeKeyword(text).match(new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g")) ?? []).length : 0;
  const density = words ? (kwHits * countWords(kw)) / words : 0;
  const sentences = text.split(/[.!?]+\s/).filter((x) => x.trim());
  const avgSentence = sentences.length ? words / sentences.length : 0;
  const mt = c.metaTitle || c.title;
  const md = c.metaDescription ?? "";

  check(has(c.title), 12, "Keyword utama ada di judul.", "Masukkan keyword utama ke judul (H1).", "error");
  check(mt.length >= 30 && mt.length <= 60, 8, `Meta title ${mt.length} karakter (ideal 30–60).`, `Meta title ${mt.length} karakter — buat 30–60 karakter supaya tidak terpotong di Google.`);
  check(md.length >= 70 && md.length <= 160, 8, `Meta description ${md.length} karakter.`, `Meta description ${md.length} karakter — buat 70–160 karakter.`, md ? "warn" : "error");
  check(has(md), 6, "Keyword ada di meta description.", "Masukkan keyword ke meta description.");
  check(kw.split(" ").filter((w) => w.length > 2).every((w) => c.slug.includes(slugify(w))), 6, "Slug memuat keyword.", "Buat slug URL yang memuat keyword utama.");
  check(words >= 800, 14, `Panjang artikel ${words} kata.`, `Artikel baru ${words} kata — targetkan minimal 800 kata yang benar-benar menjawab pencarian.`, words < 400 ? "error" : "warn");
  check(h2 >= 3, 8, `${h2} subjudul H2.`, "Tambahkan minimal 3 subjudul (##) supaya mudah dipindai.");
  check(has(firstWords), 8, "Keyword muncul di 100 kata pertama.", "Sebut keyword utama di paragraf pembuka.");
  check(density >= 0.004 && density <= 0.03, 8, `Kepadatan keyword ${(density * 100).toFixed(1)}%.`, density > 0.03 ? `Keyword terlalu sering (${(density * 100).toFixed(1)}%) — kurangi supaya tidak dianggap spam.` : "Keyword terlalu jarang — sebut beberapa kali secara alami.");
  check(internal >= 2, 10, `${internal} tautan internal.`, "Tambahkan minimal 2 tautan ke halaman NEXBILL lain (harga, fitur, panduan).");
  check(avgSentence > 0 && avgSentence <= 25, 6, `Rata-rata kalimat ${Math.round(avgSentence)} kata.`, "Kalimat terlalu panjang — pecah supaya mudah dibaca di HP.");
  check((c.faqCount ?? 0) >= 3, 6, `${c.faqCount} pertanyaan FAQ.`, "Tambahkan 3–5 FAQ singkat (membantu tampil di hasil pencarian & AI).");
  if (mentionsCompetitor([c.title, c.metaTitle, c.metaDescription, c.bodyMd])) {
    issues.unshift({ level: "error", message: "Artikel menyebut merek pesaing — hapus dulu (materi publik NEXBILL tidak menyebut pesaing). Artikel tidak bisa diterbitkan sebelum ini beres." });
  }
  const images = [...c.bodyMd.matchAll(/!\[([^\]]*)\]\([^)]+\)/g)];
  if (images.some((m) => !m[1].trim())) issues.push({ level: "warn", message: "Ada gambar tanpa teks alternatif (alt) — isi deskripsi singkat untuk SEO & aksesibilitas." });
  const blocked = blockedMediaLines(c.bodyMd);
  if (blocked.length) issues.push({ level: "warn", message: `${blocked.length} gambar/video dari luar pustaka media tidak akan tampil — unggah lewat panel Media lalu sisipkan.` });
  return { score: Math.min(100, score), issues };
}

/* ------------------------------------------------------------------ audit halaman live -------- */

export interface PageAudit {
  url: string;
  status: number;
  title: string | null;
  description: string | null;
  h1Count: number;
  canonical: string | null;
  noindex: boolean;
  words: number;
  imagesWithoutAlt: number;
  issues: SeoIssue[];
}

const pick = (html: string, re: RegExp) => {
  const m = re.exec(html);
  return m ? m[1].replace(/\s+/g, " ").trim() : null;
};

export function auditHtml(url: string, status: number, html: string): PageAudit {
  const title = pick(html, /<title[^>]*>([\s\S]*?)<\/title>/i);
  const description = pick(html, /<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i) ?? pick(html, /<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["']/i);
  const canonical = pick(html, /<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']*)["']/i);
  const noindex = /<meta[^>]+name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(html);
  const h1Count = (html.match(/<h1[\s>]/gi) ?? []).length;
  const imagesWithoutAlt = (html.match(/<img(?![^>]*\balt=)[^>]*>/gi) ?? []).length;
  const body = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ");
  const words = countWords(body.replace(/&[a-z#0-9]+;/gi, " "));
  const issues: SeoIssue[] = [];
  if (status !== 200) issues.push({ level: "error", message: `Status HTTP ${status}.` });
  if (!title) issues.push({ level: "error", message: "Tidak ada <title>." });
  else if (title.length > 65) issues.push({ level: "warn", message: `Title ${title.length} karakter (terpotong di Google).` });
  if (!description) issues.push({ level: "error", message: "Tidak ada meta description." });
  else if (description.length > 165 || description.length < 70) issues.push({ level: "warn", message: `Meta description ${description.length} karakter (ideal 70–160).` });
  if (h1Count !== 1) issues.push({ level: "warn", message: `${h1Count} H1 di halaman (idealnya tepat 1).` });
  if (!canonical) issues.push({ level: "warn", message: "Tidak ada canonical." });
  if (noindex) issues.push({ level: "error", message: "Halaman ber-noindex — tidak akan muncul di Google." });
  if (imagesWithoutAlt > 0) issues.push({ level: "warn", message: `${imagesWithoutAlt} gambar tanpa alt.` });
  if (words < 300) issues.push({ level: "warn", message: `Teks hanya ±${words} kata.` });
  if (!issues.length) issues.push({ level: "ok", message: "Tidak ada masalah dasar." });
  return { url, status, title, description, h1Count, canonical, noindex, words, imagesWithoutAlt, issues };
}

export function sitemapUrls(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]);
}

/* ------------------------------------------------------------------ distribusi --------------- */

export interface SocialPack {
  instagram?: string;
  facebook?: string;
  tiktok?: string;
  x?: string;
  hashtags?: string[];
}
export interface YoutubePack {
  title?: string;
  description?: string;
  tags?: string[];
  shortScript?: string;
  longOutline?: string[];
  thumbnailText?: string;
}

export function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    const v = JSON.parse(raw);
    return (v ?? fallback) as T;
  } catch {
    return fallback;
  }
}

/** Payload yang dikirim ke n8n per kanal — n8n tinggal memposting isinya. */
export function buildChannelPayload(channel: DistChannel, c: { title: string; url: string; metaDescription: string | null; social: SocialPack; youtube: YoutubePack }) {
  const tags = (c.social.hashtags ?? []).map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ");
  const withLink = (t: string | undefined) => `${(t ?? c.metaDescription ?? c.title).trim()}\n\n${c.url}${tags ? `\n\n${tags}` : ""}`;
  switch (channel) {
    case "instagram":
      return { channel, caption: `${(c.social.instagram ?? c.metaDescription ?? c.title).trim()}\n\nBaca selengkapnya: link di bio / ${c.url}${tags ? `\n\n${tags}` : ""}`, link: c.url, title: c.title };
    case "facebook":
      return { channel, message: withLink(c.social.facebook), link: c.url, title: c.title };
    case "tiktok":
      return { channel, caption: `${(c.social.tiktok ?? c.title).trim()}${tags ? ` ${tags}` : ""}`, script: c.youtube.shortScript ?? null, link: c.url, title: c.title };
    case "x":
      return { channel, text: `${(c.social.x ?? c.title).trim().slice(0, 230)} ${c.url}`, link: c.url };
    case "youtube":
      return {
        channel,
        title: (c.youtube.title ?? c.title).slice(0, 100),
        description: `${(c.youtube.description ?? c.metaDescription ?? "").trim()}\n\nPanduan lengkap: ${c.url}`,
        tags: c.youtube.tags ?? [],
        shortScript: c.youtube.shortScript ?? null,
        longOutline: c.youtube.longOutline ?? [],
        thumbnailText: c.youtube.thumbnailText ?? null,
        link: c.url,
      };
    default:
      return { channel, link: c.url, title: c.title };
  }
}

/** Token n8n dibandingkan tanpa kebocoran waktu. */
export function tokenMatches(given: string | null | undefined, expected: string | null | undefined): boolean {
  if (!given || !expected || expected.length < 16) return false;
  const a = given.trim();
  if (a.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

export function bearerOf(header: string | null): string | null {
  if (!header) return null;
  return header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : null;
}
