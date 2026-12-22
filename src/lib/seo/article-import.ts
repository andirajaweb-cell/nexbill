import { inflateRawSync } from "node:zlib";
import { parseMediaLine } from "@/lib/seo/rules";

/**
 * Upload artikel ke AI SEO (Platform Admin › AI SEO › Artikel) — mengubah berkas .md / .txt / .html /
 * .docx menjadi markdown TERBATAS yang dipakai halaman /artikel/[slug] (## / ### subjudul, paragraf,
 * daftar "- " / "1. ", **tebal**, *miring*, [teks](url), baris ![alt](url) dari pustaka media artikel).
 * Gambar dari luar, tabel kompleks, skrip, dan HTML lain dibuang — HTML mentah dari luar tidak boleh tayang.
 *
 * Server-only (node:zlib untuk membuka .docx — berkas zip — tanpa pustaka tambahan). Diuji di
 * article-import.test.ts.
 */

export const ARTICLE_UPLOAD_MAX_BYTES = 2 * 1024 * 1024;
export const ARTICLE_UPLOAD_EXTENSIONS = [".md", ".markdown", ".txt", ".html", ".htm", ".docx"] as const;

export interface ImportedArticle {
  title: string;
  bodyMd: string;
}

export class ArticleImportError extends Error {}

// ---------------------------------------------------------------------------------------------
// Markdown: dirapikan ke format terbatas
// ---------------------------------------------------------------------------------------------

/** Rapikan markdown dari luar ke format yang didukung renderer artikel. */
export function sanitizeArticleMarkdown(md: string): string {
  const lines = md
    .replace(/\r\n?/g, "\n")
    .replace(/<!--[\s\S]*?-->/g, "")
    .split("\n")
    .map((line) => {
      let l = line.replace(/\s+$/g, "");
      if (/^\s*```/.test(l)) return ""; // pagar kode tidak didukung
      // Gambar dari luar dibuang; baris gambar/video dari pustaka media artikel (atau YouTube) dipertahankan.
      if (parseMediaLine(l)) return l.trim();
      l = l.replace(/!\[[^\]]*\]\([^)]*\)/g, "");
      l = l.replace(/<\/?[a-z][^>]*>/gi, ""); // tag HTML dibuang
      l = l.replace(/^#{4,6}\s+/, "### "); // H4–H6 → H3
      l = l.replace(/^\s*[*+]\s+/, "- "); // "* " / "+ " → "- "
      l = l.replace(/^\s*(\d+)[.)]\s+/, "$1. ");
      l = l.replace(/__([^_]+)__/g, "**$1**");
      return l;
    });
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Judul dari "# Judul" pertama (dibuang dari isi karena judul halaman = H1 tersendiri). Tanpa "# ",
 * baris pertama yang pendek (≤ 140 karakter, bukan subjudul/daftar) dipakai sebagai judul.
 */
export function splitTitle(md: string, fallback: string): ImportedArticle {
  const lines = md.split("\n");
  const h1 = lines.findIndex((l) => /^#\s+\S/.test(l));
  if (h1 >= 0) {
    const title = lines[h1].replace(/^#\s+/, "").replace(/[*_`]/g, "").trim();
    lines.splice(h1, 1);
    return { title: title.slice(0, 160), bodyMd: sanitizeArticleMarkdown(lines.join("\n")) };
  }
  const first = lines.findIndex((l) => l.trim());
  if (first >= 0) {
    const cand = lines[first].trim();
    if (cand.length <= 140 && !/^(#|-|\d+\.)/.test(cand) && !/[.!?]$/.test(cand)) {
      lines.splice(first, 1);
      return { title: cand.replace(/[*_`]/g, "").slice(0, 160), bodyMd: sanitizeArticleMarkdown(lines.join("\n")) };
    }
  }
  return { title: fallback.slice(0, 160), bodyMd: sanitizeArticleMarkdown(md) };
}

// ---------------------------------------------------------------------------------------------
// HTML → markdown terbatas
// ---------------------------------------------------------------------------------------------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Hanya tautan http(s) atau jalur internal "/…" yang dipertahankan; lainnya (javascript:, data:) jadi teks biasa. */
function safeHref(href: string): string | null {
  const h = decodeEntities(href.trim());
  return /^https?:\/\//i.test(h) || (h.startsWith("/") && !h.startsWith("//")) ? h : null;
}

function inlineHtml(s: string): string {
  return decodeEntities(
    s
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _t, inner: string) => {
        const t = inlineHtml(inner).trim();
        return t ? `**${t}**` : "";
      })
      .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _t, inner: string) => {
        const t = inlineHtml(inner).trim();
        return t ? `*${t}*` : "";
      })
      .replace(/<a\b[^>]*href\s*=\s*["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, inner: string) => {
        const text = inlineHtml(inner).trim();
        const url = safeHref(href);
        return url && text ? `[${text}](${url})` : text;
      })
      .replace(/<[^>]+>/g, "")
  )
    .replace(/[ \t\u00a0]+/g, " ")
    .trim();
}

/** HTML (mis. hasil "Simpan sebagai halaman web" atau ekspor CMS) → { judul, markdown terbatas }. */
export function htmlToArticle(html: string, fallbackTitle: string): ImportedArticle {
  let h = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|noscript|iframe|svg|head|nav|footer|form)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<img\b[^>]*>/gi, "");
  const titleTag = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const bodyMatch = /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(h);
  if (bodyMatch) h = bodyMatch[1];

  const out: string[] = [];
  let title = "";
  // Blok yang dikenali, dalam urutan kemunculan.
  const blockRe = /<(h[1-6]|p|li|blockquote|pre)\b[^>]*>([\s\S]*?)<\/\1>|<(ul|ol)\b[^>]*>|<\/(ul|ol)>/gi;
  const listStack: ("ul" | "ol")[] = [];
  const counters: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(h))) {
    if (m[3]) {
      listStack.push(m[3].toLowerCase() as "ul" | "ol");
      counters.push(0);
      continue;
    }
    if (m[4]) {
      listStack.pop();
      counters.pop();
      out.push("");
      continue;
    }
    const tag = m[1].toLowerCase();
    const text = inlineHtml(m[2]);
    if (!text) continue;
    if (tag === "h1") {
      if (!title) title = text.replace(/\*+/g, "");
      else out.push("", `## ${text.replace(/\*+/g, "")}`, "");
    } else if (tag === "h2") out.push("", `## ${text.replace(/\*+/g, "")}`, "");
    else if (/^h[3-6]$/.test(tag)) out.push("", `### ${text.replace(/\*+/g, "")}`, "");
    else if (tag === "li") {
      const kind = listStack[listStack.length - 1] ?? "ul";
      if (kind === "ol") {
        counters[counters.length - 1] = (counters[counters.length - 1] ?? 0) + 1;
        out.push(`${counters[counters.length - 1]}. ${text}`);
      } else out.push(`- ${text}`);
    } else out.push("", text, "");
  }
  if (!out.some((l) => l.trim())) {
    // Tanpa blok yang dikenali (teks polos dalam <div>): ambil teksnya per baris.
    const plain = decodeEntities(h.replace(/<(br|\/div|\/p)\b[^>]*>/gi, "\n").replace(/<[^>]+>/g, ""));
    out.push(...plain.split("\n").map((l) => l.trim()));
  }
  const fromTag = titleTag ? inlineHtml(titleTag[1]) : "";
  return { title: (title || fromTag || fallbackTitle).slice(0, 160), bodyMd: sanitizeArticleMarkdown(out.join("\n")) };
}

// ---------------------------------------------------------------------------------------------
// DOCX (Word) → markdown terbatas, tanpa pustaka: buka zip, baca word/document.xml
// ---------------------------------------------------------------------------------------------

/** Ambil satu berkas dari arsip zip (metode simpan / deflate) lewat central directory. */
export function readZipEntry(buf: Buffer, name: string): Buffer | null {
  const minEocd = Math.max(0, buf.length - 65557);
  let eocd = -1;
  for (let i = buf.length - 22; i >= minEocd; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count && p + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) return null;
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOff = buf.readUInt32LE(p + 42);
    const entryName = buf.toString("utf8", p + 46, p + 46 + nameLen);
    if (entryName === name) {
      if (buf.readUInt32LE(localOff) !== 0x04034b50) return null;
      const lNameLen = buf.readUInt16LE(localOff + 26);
      const lExtraLen = buf.readUInt16LE(localOff + 28);
      const start = localOff + 30 + lNameLen + lExtraLen;
      const data = buf.subarray(start, start + compSize);
      if (method === 0) return Buffer.from(data);
      if (method === 8) return inflateRawSync(data, { maxOutputLength: 20 * 1024 * 1024 });
      return null;
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

function xmlText(run: string): string {
  let out = "";
  for (const m of run.matchAll(/<w:(t|tab|br)\b[^>]*?(?:\/>|>([\s\S]*?)<\/w:t>)/g)) out += m[1] === "t" ? (m[2] ?? "") : " ";
  return decodeEntities(out);
}

/** document.xml Word → { judul, markdown }. Gaya "Title"/"Heading 1" = judul/H2, "Heading 2" = H2, "Heading 3+" = H3. */
export function docxXmlToArticle(xml: string, rels: string, fallbackTitle: string): ImportedArticle {
  const relTarget = new Map<string, string>();
  for (const r of rels.matchAll(/<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"[^>]*\/?>/g)) relTarget.set(r[1], decodeEntities(r[2]));
  const body = /<w:body>([\s\S]*)<\/w:body>/.exec(xml)?.[1] ?? xml;
  const out: string[] = [];
  let title = "";
  for (const p of body.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)) {
    const inner = p[1];
    const style = /<w:pStyle\b[^>]*w:val="([^"]+)"/.exec(inner)?.[1]?.toLowerCase() ?? "";
    const isList = /<w:numPr>/.test(inner) || /list/.test(style);
    // Teks per run, dengan tebal/miring dan hyperlink.
    let text = "";
    const pieces = inner.replace(/<w:pPr>[\s\S]*?<\/w:pPr>/, "").matchAll(/<w:hyperlink\b([^>]*)>([\s\S]*?)<\/w:hyperlink>|<w:r\b[^>]*>([\s\S]*?)<\/w:r>/g);
    for (const piece of pieces) {
      if (piece[2] !== undefined) {
        const id = /r:id="([^"]+)"/.exec(piece[1])?.[1];
        const label = xmlText(piece[2]).trim();
        const url = id ? safeHref(relTarget.get(id) ?? "") : null;
        text += url && label ? `[${label}](${url})` : label;
      } else {
        const run = piece[3] ?? "";
        const t = xmlText(run);
        if (!t) continue;
        const bold = /<w:b(?:\s+w:val="(?:true|1|on)")?\s*\/>/.test(run);
        const italic = /<w:i(?:\s+w:val="(?:true|1|on)")?\s*\/>/.test(run);
        text += bold && t.trim() ? `**${t.trim()}** ` : italic && t.trim() ? `*${t.trim()}* ` : t;
      }
    }
    text = text.replace(/\s+/g, " ").replace(/\*\* \*\*/g, " ").trim();
    if (!text) {
      out.push("");
      continue;
    }
    const plain = text.replace(/\*+/g, "");
    if (style === "title" || ((style === "heading1" || style === "heading 1") && !title)) {
      if (!title) title = plain;
      else out.push("", `## ${plain}`, "");
    } else if (/^heading\s?[12]$/.test(style)) out.push("", `## ${plain}`, "");
    else if (/^heading\s?[3-9]$/.test(style)) out.push("", `### ${plain}`, "");
    else if (isList) out.push(`- ${text}`);
    else out.push("", text, "");
  }
  const md = out.join("\n");
  return title ? { title: title.slice(0, 160), bodyMd: sanitizeArticleMarkdown(md) } : splitTitle(sanitizeArticleMarkdown(md), fallbackTitle);
}

// ---------------------------------------------------------------------------------------------
// Pintu masuk
// ---------------------------------------------------------------------------------------------

function extOf(filename: string): string {
  const m = /\.[a-z0-9]+$/i.exec(filename.trim());
  return m ? m[0].toLowerCase() : "";
}

function titleFromFilename(filename: string): string {
  const base = filename.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ").trim();
  return base ? base.charAt(0).toUpperCase() + base.slice(1) : "Artikel tanpa judul";
}

/** Berkas yang diunggah admin → judul + markdown terbatas. Melempar ArticleImportError berpesan jelas. */
export function importArticleFile(filename: string, data: Buffer): ImportedArticle {
  const ext = extOf(filename);
  if (!(ARTICLE_UPLOAD_EXTENSIONS as readonly string[]).includes(ext)) {
    throw new ArticleImportError("Format tidak didukung. Gunakan .docx (Word), .md, .txt, atau .html.");
  }
  if (data.length === 0) throw new ArticleImportError("Berkas kosong.");
  if (data.length > ARTICLE_UPLOAD_MAX_BYTES) throw new ArticleImportError("Berkas terlalu besar (maks. 2 MB).");
  const fallback = titleFromFilename(filename);
  let result: ImportedArticle;
  if (ext === ".docx") {
    const xml = readZipEntry(data, "word/document.xml");
    if (!xml) throw new ArticleImportError("Berkas .docx tidak bisa dibaca. Simpan ulang dari Word/Google Docs sebagai .docx.");
    const rels = readZipEntry(data, "word/_rels/document.xml.rels");
    result = docxXmlToArticle(xml.toString("utf8"), rels ? rels.toString("utf8") : "", fallback);
  } else {
    const text = data.toString("utf8").replace(/^\uFEFF/, "");
    if (ext === ".html" || ext === ".htm") result = htmlToArticle(text, fallback);
    else result = splitTitle(sanitizeArticleMarkdown(text), fallback);
  }
  if (result.bodyMd.replace(/\s+/g, "").length < 50) throw new ArticleImportError("Isi artikel tidak terbaca atau terlalu pendek.");
  return { title: result.title || fallback, bodyMd: result.bodyMd.slice(0, 40000) };
}
