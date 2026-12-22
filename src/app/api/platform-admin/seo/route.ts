import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requirePlatformAdmin } from "@/lib/auth/platform-session";
import { SITE_URL } from "@/lib/site-config";
import { aiConfigured } from "@/lib/ai/models";
import { SeoAiNotConfigured } from "@/lib/seo/ai";
import { ArticleImportError, ARTICLE_UPLOAD_MAX_BYTES } from "@/lib/seo/article-import";
import { ArticleMediaError } from "@/lib/seo/media";
import { GeminiNotConfigured, geminiConfigured, IMAGE_ASPECTS, type ImageAspect } from "@/lib/ai/gemini-image";
import { AUDIT_DEFAULT_PATHS } from "@/lib/seo/facts";
import { auditHtml, parseKeywordImport, sitemapUrls, type PageAudit } from "@/lib/seo/rules";
import {
  createArticle,
  contentMediaUploadUrl,
  deleteContentMedia,
  generateContentImage,
  listContentMedia,
  replaceContentMedia,
  createStaticOverride,
  listStaticArticlesForAdmin,
  restoreStaticArticle,
  enrichArticleWithAi,
  uploadArticle,
  writeArticleWithAi,
  deleteContent,
  deleteKeyword,
  deleteOutreach,
  generateForKeyword,
  generateOutreach,
  getContent,
  importKeywords,
  improveWithAi,
  isDistChannel,
  listContents,
  listDistribution,
  listKeywords,
  listOutreach,
  metricsOverview,
  overviewStats,
  publishContent,
  recordMetrics,
  retryDistribution,
  runKeywordResearch,
  saveOutreach,
  seoErrorMessage,
  unpublishContent,
  updateContent,
  updateKeyword,
} from "@/lib/seo/service";

/**
 * Platform Admin › AI SEO. GET ?view=… untuk membaca, POST { action, … } untuk aksi.
 * Semua aksi AI dipicu admin (biaya token), dan konten baru selalu DRAF sampai admin menekan Terbitkan.
 */
export const maxDuration = 120;

function fail(err: unknown) {
  if (err instanceof Error && err.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Belum login." }, { status: 401 });
  if (err instanceof SeoAiNotConfigured) return NextResponse.json({ error: err.message, code: "ai_not_configured" }, { status: 503 });
  if (err instanceof ArticleImportError || err instanceof ArticleMediaError) return NextResponse.json({ error: err.message }, { status: 400 });
  if (err instanceof GeminiNotConfigured) return NextResponse.json({ error: err.message, code: "gemini_not_configured" }, { status: 503 });
  return NextResponse.json({ error: seoErrorMessage(err) }, { status: 400 });
}

export async function GET(req: NextRequest) {
  try {
    await requirePlatformAdmin();
    const view = req.nextUrl.searchParams.get("view") ?? "overview";
    switch (view) {
      case "overview":
        return NextResponse.json({
          stats: await overviewStats(),
          config: { aiConfigured: aiConfigured(), geminiConfigured: geminiConfigured(), n8nTokenSet: (process.env.SEO_N8N_TOKEN ?? "").length >= 16, siteUrl: SITE_URL },
        });
      case "keywords":
        return NextResponse.json({ keywords: await listKeywords() });
      case "contents":
        return NextResponse.json({ contents: await listContents() });
      case "staticArticles":
        return NextResponse.json({ articles: await listStaticArticlesForAdmin() });
      case "content": {
        const data = await getContent(req.nextUrl.searchParams.get("id") ?? "");
        if (!data) return NextResponse.json({ error: "Konten tidak ditemukan." }, { status: 404 });
        return NextResponse.json(data);
      }
      case "media":
        return NextResponse.json({ items: await listContentMedia(req.nextUrl.searchParams.get("id") ?? ""), geminiConfigured: geminiConfigured() });
      case "distribution":
        return NextResponse.json({ items: await listDistribution() });
      case "outreach":
        return NextResponse.json({ items: await listOutreach() });
      case "metrics":
        return NextResponse.json({ items: await metricsOverview() });
      default:
        return NextResponse.json({ error: "view tidak dikenal" }, { status: 400 });
    }
  } catch (err) {
    return fail(err);
  }
}

async function fetchText(url: string): Promise<{ status: number; text: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { "User-Agent": "NEXBILL-SEO-Audit/1.0" }, cache: "no-store", redirect: "follow" });
    return { status: res.status, text: await res.text() };
  } catch {
    return { status: 0, text: "" };
  } finally {
    clearTimeout(timer);
  }
}

/** Audit situs: sitemap + halaman utama + maks. 25 URL dari sitemap. Hanya domain NEXBILL sendiri. */
async function runSiteAudit() {
  const sm = await fetchText(`${SITE_URL}/sitemap.xml`);
  const fromSitemap = sm.status === 200 ? sitemapUrls(sm.text) : [];
  const urls = [...new Set([...AUDIT_DEFAULT_PATHS.map((p) => `${SITE_URL}${p === "/" ? "" : p}`), ...fromSitemap])]
    .filter((u) => u.startsWith(SITE_URL))
    .slice(0, 25);
  const pages: PageAudit[] = [];
  for (let i = 0; i < urls.length; i += 5) {
    const batch = await Promise.all(urls.slice(i, i + 5).map(async (u) => {
      const r = await fetchText(u);
      return auditHtml(u, r.status, r.text);
    }));
    pages.push(...batch);
  }
  const robots = await fetchText(`${SITE_URL}/robots.txt`);
  const llms = await fetchText(`${SITE_URL}/llms.txt`);
  return {
    checkedAt: new Date().toISOString(),
    sitemap: { status: sm.status, urlCount: fromSitemap.length },
    robots: { status: robots.status, hasSitemap: /sitemap:/i.test(robots.text) },
    llms: { status: llms.status },
    pages,
  };
}

/** Aksi yang bisa mengubah tampilan nexbill.id/artikel → cache halaman artikel dibuang supaya langsung tampil. */
const ARTICLE_MUTATIONS = new Set([
  "updateContent",
  "improve",
  "enrichArticle",
  "publish",
  "unpublish",
  "deleteContent",
  "createStaticOverride",
  "restoreStaticArticle",
  "deleteMedia",
  "replaceMedia",
]);

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const res = await handlePost(body);
  if (res.status < 400) {
    try {
      if (ARTICLE_MUTATIONS.has(String(body.action ?? ""))) {
        revalidatePath("/artikel", "layout"); // hub, topik, dan semua /artikel/<slug>
        revalidatePath("/sitemap.xml");
      }
    } catch {
      // revalidasi gagal → halaman tetap diperbarui oleh ISR (±5 menit)
    }
  }
  return res;
}

async function handlePost(body: Record<string, unknown>) {
  try {
    const admin = await requirePlatformAdmin();
    const s = (v: unknown) => (typeof v === "string" ? v : "");
    switch (body.action) {
      case "importKeywords": {
        const rows = parseKeywordImport(s(body.text));
        if (!rows.length) return NextResponse.json({ error: "Tidak ada keyword yang terbaca dari teks/CSV." }, { status: 400 });
        const source = body.source === "gsc" ? "gsc" : body.source === "ads" ? "ads" : "manual";
        return NextResponse.json({ ok: true, rows: rows.length, ...(await importKeywords(rows.slice(0, 2000), source)) });
      }
      case "research": {
        const seeds = s(body.seeds).split(/\r?\n|,/).map((x) => x.trim()).filter(Boolean).slice(0, 40);
        return NextResponse.json({ ok: true, ...(await runKeywordResearch(seeds)) });
      }
      case "updateKeyword":
        return NextResponse.json({ ok: true, keyword: await updateKeyword(s(body.id), body as never) });
      case "deleteKeyword":
        await deleteKeyword(s(body.id));
        return NextResponse.json({ ok: true });
      case "generate":
        return NextResponse.json({ ok: true, content: await generateForKeyword(s(body.keywordId)) });
      case "updateContent":
        return NextResponse.json({ ok: true, content: await updateContent(s(body.id), (body.patch ?? {}) as never) });
      case "improve":
        return NextResponse.json({ ok: true, content: await improveWithAi(s(body.id)) });
      // ---- Modul Artikel: tulis manual, unggah berkas, tulis dengan AI, lengkapi dengan AI ----
      case "createArticle":
        return NextResponse.json({ ok: true, content: await createArticle({ title: body.title, bodyMd: body.bodyMd, keyword: body.keyword, metaTitle: body.metaTitle, metaDescription: body.metaDescription }) });
      case "uploadArticle": {
        // Berkas dikirim sebagai base64 (maks. 2 MB setelah didekode) — tanpa multipart supaya sejalan dengan aksi lain.
        const b64 = s(body.dataBase64);
        if (!b64 || b64.length > Math.ceil((ARTICLE_UPLOAD_MAX_BYTES * 4) / 3) + 8) return NextResponse.json({ error: "Berkas kosong atau terlalu besar (maks. 2 MB)." }, { status: 400 });
        const data = Buffer.from(b64, "base64");
        return NextResponse.json({ ok: true, content: await uploadArticle({ filename: s(body.filename).slice(0, 200), data, keyword: s(body.keyword) || null }) });
      }
      case "writeArticleAi":
        return NextResponse.json({ ok: true, content: await writeArticleWithAi(s(body.topic), s(body.keyword) || null) });
      case "enrichArticle": {
        const r = await enrichArticleWithAi(s(body.id), body.force === true);
        return NextResponse.json({ ok: true, content: r.content, filled: r.filled });
      }
      // ---- Artikel bawaan (kode) di nexbill.id/artikel: edit = salinan draf, sembunyikan = salinan diarsipkan ----
      case "createStaticOverride":
        return NextResponse.json({ ok: true, content: await createStaticOverride(s(body.slug), body.mode === "hide" ? "hide" : "edit") });
      case "restoreStaticArticle":
        await restoreStaticArticle(s(body.id));
        return NextResponse.json({ ok: true });
      // ---- Media artikel: unggah langsung ke Supabase (URL bertanda tangan), ganti, hapus, gambar AI (Gemini) ----
      case "mediaUploadUrl":
        return NextResponse.json({ ok: true, ...(await contentMediaUploadUrl(s(body.id), { filename: s(body.filename).slice(0, 200), contentType: s(body.contentType), size: Number(body.size) || 0 })) });
      case "deleteMedia":
        await deleteContentMedia(s(body.id), s(body.url));
        return NextResponse.json({ ok: true });
      case "replaceMedia":
        await replaceContentMedia(s(body.id), s(body.oldUrl), s(body.newUrl));
        return NextResponse.json({ ok: true });
      case "generateImage": {
        const aspect = (IMAGE_ASPECTS as readonly string[]).includes(s(body.aspect)) ? (s(body.aspect) as ImageAspect) : "16:9";
        return NextResponse.json({ ok: true, media: await generateContentImage(s(body.id), s(body.prompt), aspect) });
      }
      case "publish": {
        const channels = (Array.isArray(body.channels) ? body.channels : []).filter(isDistChannel);
        return NextResponse.json({ ok: true, content: await publishContent(s(body.id), { channels, scheduledAt: s(body.scheduledAt) || null, adminName: admin.name || admin.email }) });
      }
      case "unpublish":
        return NextResponse.json({ ok: true, content: await unpublishContent(s(body.id)) });
      case "deleteContent":
        await deleteContent(s(body.id));
        return NextResponse.json({ ok: true });
      case "retryDistribution":
        return NextResponse.json({ ok: true, item: await retryDistribution(s(body.id)) });
      case "outreachIdeas":
        return NextResponse.json({ ok: true, created: await generateOutreach(s(body.topic) || "panduan usaha rental PS", s(body.contentId) || null) });
      case "saveOutreach":
        return NextResponse.json({ ok: true, item: await saveOutreach((body.item ?? {}) as Record<string, unknown>) });
      case "deleteOutreach":
        await deleteOutreach(s(body.id));
        return NextResponse.json({ ok: true });
      case "importMetrics": {
        const rows = parseKeywordImport(s(body.text));
        if (!rows.length) return NextResponse.json({ error: "Tidak ada data yang terbaca." }, { status: 400 });
        const date = /^\d{4}-\d{2}-\d{2}$/.test(s(body.date)) ? s(body.date) : new Date().toISOString().slice(0, 10);
        const source = body.source === "ads" ? "ads" : "gsc";
        return NextResponse.json({ ok: true, rows: await recordMetrics(rows.slice(0, 3000), date, source) });
      }
      case "audit":
        return NextResponse.json({ ok: true, audit: await runSiteAudit() });
      default:
        return NextResponse.json({ error: "Aksi tidak dikenal." }, { status: 400 });
    }
  } catch (err) {
    return fail(err);
  }
}
