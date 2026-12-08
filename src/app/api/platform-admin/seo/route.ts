import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/auth/platform-session";
import { SITE_URL } from "@/lib/site-config";
import { aiConfigured } from "@/lib/ai/models";
import { SeoAiNotConfigured } from "@/lib/seo/ai";
import { AUDIT_DEFAULT_PATHS } from "@/lib/seo/facts";
import { auditHtml, parseKeywordImport, sitemapUrls, type PageAudit } from "@/lib/seo/rules";
import {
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
          config: { aiConfigured: aiConfigured(), n8nTokenSet: (process.env.SEO_N8N_TOKEN ?? "").length >= 16, siteUrl: SITE_URL },
        });
      case "keywords":
        return NextResponse.json({ keywords: await listKeywords() });
      case "contents":
        return NextResponse.json({ contents: await listContents() });
      case "content": {
        const data = await getContent(req.nextUrl.searchParams.get("id") ?? "");
        if (!data) return NextResponse.json({ error: "Konten tidak ditemukan." }, { status: 404 });
        return NextResponse.json(data);
      }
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

export async function POST(req: NextRequest) {
  try {
    const admin = await requirePlatformAdmin();
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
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
