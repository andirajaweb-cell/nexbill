import { createClient } from "@supabase/supabase-js";
import { ARTICLE_MEDIA_BUCKET } from "@/lib/seo/rules";

/**
 * Pustaka media artikel (Platform Admin › AI SEO › Artikel › panel Media). Server-only.
 *
 * Berkas disimpan di Supabase Storage, bucket publik "article-media", folder per artikel:
 *   article-media/<contentId>/<waktu>-<nama>.<ext>
 * Tanpa tabel/migrasi baru: daftar media = isi folder; teks alt & keterangan hidup di baris markdown
 * ![alt](url "keterangan") di isi artikel (lib/seo/rules.ts parseMediaLine).
 *
 * Unggah langsung dari browser ke Supabase lewat signed upload URL — video bisa puluhan MB, jauh di atas
 * batas body request Vercel (±4,5 MB). Server hanya menerbitkan URL bertanda tangan setelah memeriksa
 * jenis & ukuran berkas; bucket juga dibatasi jenis MIME & ukurannya sendiri.
 */

export const ARTICLE_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"] as const;
export const ARTICLE_VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"] as const;
export const ARTICLE_IMAGE_MAX_BYTES = 8 * 1024 * 1024;
/** Batas per berkas Supabase paket Free = 50 MB (bisa dinaikkan di Supabase › Storage › Settings pada paket berbayar). */
export const ARTICLE_VIDEO_MAX_BYTES = 50 * 1024 * 1024;

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

export class ArticleMediaError extends Error {}

export interface ArticleMediaItem {
  name: string;
  path: string;
  url: string;
  kind: "image" | "video";
  size: number | null;
  contentType: string | null;
  createdAt: string | null;
}

function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new ArticleMediaError("Penyimpanan media belum dikonfigurasi (NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

let bucketReady = false;
async function ensureBucket() {
  if (bucketReady) return;
  const sb = admin();
  const opts = { public: true, fileSizeLimit: ARTICLE_VIDEO_MAX_BYTES, allowedMimeTypes: [...ARTICLE_IMAGE_TYPES, ...ARTICLE_VIDEO_TYPES] };
  const { data } = await sb.storage.getBucket(ARTICLE_MEDIA_BUCKET);
  if (!data) {
    const { error } = await sb.storage.createBucket(ARTICLE_MEDIA_BUCKET, opts);
    if (error && !/already exists/i.test(error.message)) throw new ArticleMediaError(`Gagal menyiapkan bucket media: ${error.message}`);
  }
  bucketReady = true;
}

const ID_RE = /^[A-Za-z0-9_-]{6,64}$/;
function folder(contentId: string) {
  if (!ID_RE.test(contentId)) throw new ArticleMediaError("ID artikel tidak valid.");
  return contentId;
}

/** "Foto Ruang PS (1).JPG" → "foto-ruang-ps-1" — nama berkas aman untuk URL. */
export function mediaBaseName(filename: string): string {
  const base = filename.replace(/\.[^.]+$/, "");
  const slug = base
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
  return slug || "media";
}

/** Periksa jenis & ukuran; kembalikan jenis media. */
export function checkMediaFile(contentType: string, size: number): "image" | "video" {
  const t = contentType.toLowerCase();
  if ((ARTICLE_IMAGE_TYPES as readonly string[]).includes(t)) {
    if (size > ARTICLE_IMAGE_MAX_BYTES) throw new ArticleMediaError("Gambar terlalu besar — maksimal 8 MB. Kecilkan/kompres dulu (mis. ke WebP).");
    return "image";
  }
  if ((ARTICLE_VIDEO_TYPES as readonly string[]).includes(t)) {
    if (size > ARTICLE_VIDEO_MAX_BYTES) throw new ArticleMediaError("Video terlalu besar — maksimal 50 MB. Untuk video panjang, unggah ke YouTube lalu sisipkan tautannya.");
    return "video";
  }
  throw new ArticleMediaError("Jenis berkas tidak didukung. Gambar: JPG, PNG, WebP, GIF, AVIF. Video: MP4, WebM, MOV.");
}

function newPath(contentId: string, filename: string, contentType: string) {
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${folder(contentId)}/${stamp}-${rand}-${mediaBaseName(filename)}.${EXT[contentType.toLowerCase()] ?? "bin"}`;
}

function publicUrl(path: string) {
  return admin().storage.from(ARTICLE_MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;
}

export async function listArticleMedia(contentId: string): Promise<ArticleMediaItem[]> {
  await ensureBucket();
  const dir = folder(contentId);
  const { data, error } = await admin().storage.from(ARTICLE_MEDIA_BUCKET).list(dir, { limit: 200, sortBy: { column: "created_at", order: "desc" } });
  if (error) throw new ArticleMediaError(`Gagal membaca pustaka media: ${error.message}`);
  return (data ?? [])
    .filter((f) => f.id && f.name !== ".emptyFolderPlaceholder")
    .map((f) => {
      const meta = (f.metadata ?? {}) as { size?: number; mimetype?: string };
      const path = `${dir}/${f.name}`;
      const contentType = meta.mimetype ?? null;
      return {
        name: f.name,
        path,
        url: publicUrl(path),
        kind: contentType?.startsWith("video/") || /\.(mp4|webm|mov)$/i.test(f.name) ? "video" : "image",
        size: typeof meta.size === "number" ? meta.size : null,
        contentType,
        createdAt: f.created_at ?? null,
      };
    });
}

/** URL unggah bertanda tangan (berlaku ±2 jam) — browser PUT berkasnya langsung ke Supabase. */
export async function createArticleMediaUpload(contentId: string, filename: string, contentType: string, size: number) {
  const kind = checkMediaFile(contentType, size);
  await ensureBucket();
  const path = newPath(contentId, filename, contentType);
  const { data, error } = await admin().storage.from(ARTICLE_MEDIA_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new ArticleMediaError(`Gagal menyiapkan unggahan: ${error?.message ?? "tanpa respons"}`);
  return { kind, path, uploadUrl: data.signedUrl, url: publicUrl(path) };
}

/** Simpan berkas dari server (dipakai gambar AI). */
export async function saveArticleMedia(contentId: string, filename: string, contentType: string, data: Buffer) {
  checkMediaFile(contentType, data.length);
  await ensureBucket();
  const path = newPath(contentId, filename, contentType);
  const { error } = await admin().storage.from(ARTICLE_MEDIA_BUCKET).upload(path, data, { contentType, upsert: false });
  if (error) throw new ArticleMediaError(`Gagal menyimpan media: ${error.message}`);
  return { path, url: publicUrl(path) };
}

/** Path di bucket dari URL publik — hanya untuk folder artikel ini (tidak bisa menghapus milik artikel lain). */
export function mediaPathFromUrl(contentId: string, url: string): string | null {
  const m = /\/storage\/v1\/object\/public\/([^/]+)\/([^?#]+)/.exec(url);
  if (!m || m[1] !== ARTICLE_MEDIA_BUCKET) return null;
  const path = decodeURIComponent(m[2]);
  return path.startsWith(`${folder(contentId)}/`) && !path.includes("..") ? path : null;
}

export async function removeArticleMedia(contentId: string, paths: string[]) {
  const dir = `${folder(contentId)}/`;
  const ok = paths.filter((p) => p.startsWith(dir) && !p.includes(".."));
  if (!ok.length) return;
  const { error } = await admin().storage.from(ARTICLE_MEDIA_BUCKET).remove(ok);
  if (error) throw new ArticleMediaError(`Gagal menghapus media: ${error.message}`);
}

/** Bersihkan seluruh folder media artikel (artikel dihapus / dikembalikan ke versi bawaan). Tidak melempar galat. */
export async function purgeArticleMedia(contentId: string) {
  try {
    const items = await listArticleMedia(contentId);
    if (items.length) await removeArticleMedia(contentId, items.map((i) => i.path));
  } catch {
    // penyimpanan belum dikonfigurasi / sesaat gagal — sisa berkas tidak mengganggu situs
  }
}

/* ------------------------------------------------------------------ isi artikel -------------- */

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Buang baris ![..](url ..) yang memakai URL ini dari isi artikel. */
export function removeMediaFromBody(bodyMd: string, url: string): string {
  const re = new RegExp(`^[ \\t]*!\\[[^\\]]*\\]\\(\\s*${escRe(url)}(?:\\s+"[^"]*")?\\s*\\)[ \\t]*\\r?\\n?`, "gm");
  return bodyMd.replace(re, "").replace(/\n{3,}/g, "\n\n");
}

/** Ganti URL media lama dengan yang baru di isi artikel (alt & keterangan tetap). */
export function replaceMediaInBody(bodyMd: string, oldUrl: string, newUrl: string): string {
  return bodyMd.split(oldUrl).join(newUrl);
}

/** Baris markdown untuk disisipkan. */
export function mediaMarkdown(url: string, alt: string, caption?: string | null): string {
  const a = alt.replace(/[[\]\n]/g, " ").trim();
  const c = (caption ?? "").replace(/["\n]/g, " ").trim();
  return `![${a}](${url}${c ? ` "${c}"` : ""})`;
}
