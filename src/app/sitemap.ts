import type { MetadataRoute } from "next";
import { SITE_URL } from "./layout";
import { allBlogPaths } from "@/components/blog/blog-data";
import { listArticleOverrides, listPublishedArticles } from "@/lib/seo/service";
import { SOLUTIONS, solutionPath } from "@/lib/solutions/data";
import { ARTICLE_TOPICS, STATIC_ARTICLES, staticArticlePath, topicPath } from "@/lib/articles";

// Artikel AI SEO yang sudah diterbitkan admin ikut masuk sitemap (dibaca ulang tiap jam).
export const revalidate = 3600;

// Auto-generated /sitemap.xml (Next.js App Router convention). Only public marketing pages are
// listed here — /dashboard, /platform-admin, /api, /receipt, /payment, /book/[slug] etc. are
// private/dynamic/per-outlet routes that should never be indexed (see robots.ts, which blocks
// them outright). Keeping this list in sync with real routes under src/app is what lets Google
// discover every public page without relying on internal link-crawling alone.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  const routes: { path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] }[] = [
    { path: "", priority: 1, changeFrequency: "weekly" },
    { path: "/about", priority: 0.8, changeFrequency: "monthly" },
    { path: "/kalkulator-kebocoran", priority: 0.7, changeFrequency: "monthly" },
    // Halaman tujuan iklan & sitelink Google Ads (components/landing/AdsLanding.tsx, 2026-12-06).
    { path: "/harga", priority: 0.9, changeFrequency: "monthly" },
    { path: "/fitur", priority: 0.8, changeFrequency: "monthly" },
    { path: "/kontrol-tv-otomatis", priority: 0.8, changeFrequency: "monthly" },
    { path: "/demo", priority: 0.7, changeFrequency: "monthly" },
    { path: "/cara-mulai", priority: 0.7, changeFrequency: "monthly" },
    // Program mitra + halaman solusi per kebutuhan (lib/solutions/data.ts).
    { path: "/mitra", priority: 0.6, changeFrequency: "monthly" },
    { path: "/solusi", priority: 0.8, changeFrequency: "monthly" },
    ...SOLUTIONS.map((s) => ({ path: solutionPath(s.slug), priority: 0.8, changeFrequency: "monthly" as const })),
    // SEO pillar pages (docs/SEO-ARCHITECTURE.md §2-3, Phase 1) — 4 Indonesian + 4 English
    // counterparts, each targeting one distinct primary keyword. Priority just below the
    // homepage since these are the site's main organic-acquisition surfaces alongside it.
    { path: "/billing-rental-ps", priority: 0.9, changeFrequency: "monthly" },
    { path: "/aplikasi-rental-ps", priority: 0.9, changeFrequency: "monthly" },
    { path: "/software-rental-ps", priority: 0.9, changeFrequency: "monthly" },
    { path: "/sistem-rental-ps", priority: 0.9, changeFrequency: "monthly" },
    { path: "/en/playstation-rental-billing-software", priority: 0.9, changeFrequency: "monthly" },
    { path: "/en/playstation-rental-app", priority: 0.9, changeFrequency: "monthly" },
    { path: "/en/playstation-rental-management-software", priority: 0.9, changeFrequency: "monthly" },
    { path: "/en/ps-rental-system", priority: 0.9, changeFrequency: "monthly" },
    // Blog engine (docs/SEO-ARCHITECTURE.md §6, Phase 4) — Indonesian (/blog) + English (/en/blog),
    // every index/cluster/article listed from blog-data.ts so the sitemap can't drift from the routes,
    // plus the author profile page in both languages (E-E-A-T).
    ...allBlogPaths().map((path) => {
      const isArticle = path.split("/").filter(Boolean).length === (path.startsWith("/en/") ? 4 : 3);
      return { path, priority: isArticle ? 0.7 : 0.8, changeFrequency: isArticle ? ("monthly" as const) : ("weekly" as const) };
    }),
    { path: "/authors/andika-rajasa", priority: 0.5, changeFrequency: "monthly" },
    { path: "/en/authors/andika-rajasa", priority: 0.5, changeFrequency: "monthly" },
    // NOTE: bare /book is intentionally excluded — it's a dead-end "link tidak lengkap" message,
    // not real content (see book/layout.tsx, which sets noindex on it). Real per-outlet booking
    // pages live at /book/[slug] and are merchant-specific, not NEXBILL marketing content, so
    // they don't belong in this sitemap either.
    // /daftar dan /login TIDAK dicantumkan: di host landing keduanya dialihkan 308 ke
    // dashboard.nexbill.id (middleware.ts, APP_PATH_PREFIXES) — URL yang redirect di sitemap
    // dilaporkan Search Console sebagai "Halaman dengan pengalihan" dan membuang anggaran crawl.
    { path: "/syarat-ketentuan", priority: 0.3, changeFrequency: "yearly" },
    { path: "/kebijakan-cookie", priority: 0.3, changeFrequency: "yearly" },
    { path: "/kebijakan-refund", priority: 0.3, changeFrequency: "yearly" },
    { path: "/kebijakan-privasi", priority: 0.3, changeFrequency: "yearly" },
    { path: "/hapus-akun", priority: 0.2, changeFrequency: "yearly" },
  ];

  const base: MetadataRoute.Sitemap = routes.map((route) => ({
    url: `${SITE_URL}${route.path}`,
    lastModified: now,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));

  // Platform Admin › AI SEO: hanya artikel berstatus "published". Tabel belum dimigrasi → dilewati.
  let articles: Awaited<ReturnType<typeof listPublishedArticles>> = [];
  try {
    articles = await listPublishedArticles();
  } catch {
    articles = [];
  }
  // Menu utama Artikel (2026-12-13): hub, halaman topik, dan artikel statis selalu ada.
  base.push({ url: `${SITE_URL}/artikel`, lastModified: now, changeFrequency: "weekly", priority: 0.8 });
  for (const t of ARTICLE_TOPICS) base.push({ url: `${SITE_URL}${topicPath(t.slug)}`, lastModified: now, changeFrequency: "weekly", priority: 0.7 });
  // Artikel bawaan yang disembunyikan di Platform Admin tidak masuk sitemap; yang diedit & diterbitkan memakai tanggal DB.
  let overrides: Awaited<ReturnType<typeof listArticleOverrides>> = [];
  try {
    overrides = await listArticleOverrides();
  } catch {
    overrides = [];
  }
  const overrideBySlug = new Map(overrides.map((o) => [o.slug, o]));
  for (const a of STATIC_ARTICLES) {
    const o = overrideBySlug.get(a.slug);
    if (o?.status === "archived") continue;
    const lastModified = o?.status === "published" ? new Date(o.updatedAt) : new Date(a.updatedAt ?? a.publishedAt);
    base.push({ url: `${SITE_URL}${staticArticlePath(a.slug)}`, lastModified, changeFrequency: "monthly", priority: 0.7 });
  }
  const staticSlugs = new Set(STATIC_ARTICLES.map((a) => a.slug));
  for (const a of articles) {
    if (staticSlugs.has(a.slug)) continue; // salinan artikel bawaan sudah tercatat di atas
    base.push({ url: `${SITE_URL}/artikel/${a.slug}`, lastModified: new Date(a.updatedAt), changeFrequency: "monthly", priority: 0.7 });
  }
  return base;
}
