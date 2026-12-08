import { and, asc, desc, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { seoContents, seoDistribution, seoKeywords, seoMetrics, seoOutreach } from "@/db/schema";
import { SITE_URL } from "@/lib/site-config";
import { generateContent, improveContent, outreachIdeas, researchKeywords } from "./ai";
import {
  auditContent,
  buildChannelPayload,
  DIST_CHANNELS,
  guessIntent,
  normalizeKeyword,
  oneOf,
  parseJson,
  priorityScore,
  slugify,
  SOCIAL_CHANNELS,
  type DistChannel,
  type ImportedKeyword,
  type SocialPack,
  type YoutubePack,
} from "./rules";

const now = () => new Date().toISOString();

/** Pesan ramah bila migrasi 0042 belum dijalankan. */
export function seoErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/relation "seo_[a-z_]+" does not exist/i.test(msg)) return "Tabel AI SEO belum ada. Jalankan supabase/migrations/0042_seo_automation.sql di Supabase SQL Editor.";
  return msg;
}

export const articlePath = (slug: string) => `/artikel/${slug}`;
export const articleUrl = (slug: string) => `${SITE_URL}${articlePath(slug)}`;

/* ------------------------------------------------------------------ keyword ------------------ */

export async function listKeywords() {
  return db.select().from(seoKeywords).orderBy(desc(seoKeywords.priority), desc(seoKeywords.impressions)).limit(1000);
}

/** Impor (Ads/GSC/manual): keyword baru dibuat; yang sudah ada diperbarui angkanya (diambil yang terbesar). */
export async function importKeywords(rows: ImportedKeyword[], source: "ads" | "gsc" | "manual") {
  if (!rows.length) return { created: 0, updated: 0 };
  const norms = rows.map((r) => normalizeKeyword(r.keyword));
  const existing = await db.select().from(seoKeywords).where(inArray(seoKeywords.normalized, norms));
  const byNorm = new Map(existing.map((e) => [e.normalized, e]));
  let created = 0;
  let updated = 0;
  for (const r of rows) {
    const n = normalizeKeyword(r.keyword);
    const cur = byNorm.get(n);
    if (cur) {
      const impressions = Math.max(cur.impressions, r.impressions);
      const clicks = Math.max(cur.clicks, r.clicks);
      await db
        .update(seoKeywords)
        .set({ impressions, clicks, priority: priorityScore({ intent: guessIntent(n), impressions, clicks, position: r.position }), updatedAt: now() })
        .where(eq(seoKeywords.id, cur.id));
      updated++;
    } else {
      const intent = guessIntent(n);
      await db
        .insert(seoKeywords)
        .values({ keyword: n, normalized: n, intent, source, impressions: r.impressions, clicks: r.clicks, priority: priorityScore({ intent, impressions: r.impressions, clicks: r.clicks, position: r.position }) })
        .onConflictDoNothing();
      created++;
    }
  }
  if (source !== "manual") await recordMetrics(rows, new Date().toISOString().slice(0, 10), source);
  return { created, updated };
}

/** Riset AI: kelompokkan keyword yang ada + usulan long-tail baru. */
export async function runKeywordResearch(extraSeeds: string[]) {
  const all = await listKeywords();
  const seeds = [...extraSeeds.map(normalizeKeyword).filter(Boolean), ...all.filter((k) => k.status !== "ignored").slice(0, 60).map((k) => `${k.keyword} (${k.impressions} tayangan)`)];
  if (!seeds.length) throw new Error("Belum ada keyword. Impor laporan Search terms / Search Console atau ketik beberapa keyword awal dulu.");
  const sugs = await researchKeywords(seeds, all.map((k) => k.keyword));
  const byNorm = new Map(all.map((k) => [k.normalized, k]));
  let created = 0;
  let updated = 0;
  for (const s of sugs) {
    const cur = byNorm.get(s.keyword);
    if (cur) {
      await db
        .update(seoKeywords)
        .set({ cluster: s.cluster, intent: s.intent, targetUrl: cur.targetUrl ?? s.targetUrl, notes: cur.notes ?? s.reason, priority: priorityScore({ intent: s.intent, impressions: cur.impressions, clicks: cur.clicks }), updatedAt: now() })
        .where(eq(seoKeywords.id, cur.id));
      updated++;
    } else {
      await db
        .insert(seoKeywords)
        .values({ keyword: s.keyword, normalized: s.keyword, cluster: s.cluster, intent: s.intent, source: "ai", targetUrl: s.targetUrl, notes: s.reason, priority: priorityScore({ intent: s.intent, impressions: 0, clicks: 0 }) })
        .onConflictDoNothing();
      created++;
    }
  }
  return { created, updated };
}

export async function updateKeyword(id: string, patch: { status?: string; cluster?: string | null; targetUrl?: string | null; notes?: string | null }) {
  const set: Partial<typeof seoKeywords.$inferInsert> = { updatedAt: now() };
  if (patch.status !== undefined) set.status = oneOf(["new", "planned", "content", "ignored"] as const, patch.status, "new");
  if (patch.cluster !== undefined) set.cluster = patch.cluster?.slice(0, 60) || null;
  if (patch.targetUrl !== undefined) set.targetUrl = patch.targetUrl?.slice(0, 200) || null;
  if (patch.notes !== undefined) set.notes = patch.notes?.slice(0, 500) || null;
  const [row] = await db.update(seoKeywords).set(set).where(eq(seoKeywords.id, id)).returning();
  return row;
}

export async function deleteKeyword(id: string) {
  await db.delete(seoKeywords).where(eq(seoKeywords.id, id));
}

/* ------------------------------------------------------------------ konten ------------------- */

export type SeoContentRow = typeof seoContents.$inferSelect;

function auditRow(c: Pick<SeoContentRow, "title" | "metaTitle" | "metaDescription" | "slug" | "bodyMd" | "faqJson">, keyword: string) {
  return auditContent({ keyword, title: c.title, metaTitle: c.metaTitle, metaDescription: c.metaDescription, slug: c.slug, bodyMd: c.bodyMd, faqCount: parseJson<unknown[]>(c.faqJson, []).length });
}

async function uniqueSlug(base: string, excludeId?: string) {
  let slug = base || `artikel-${Date.now()}`;
  for (let i = 2; i < 50; i++) {
    const [hit] = await db.select({ id: seoContents.id }).from(seoContents).where(and(eq(seoContents.lang, "id"), eq(seoContents.slug, slug))).limit(1);
    if (!hit || hit.id === excludeId) return slug;
    slug = `${base}-${i}`;
  }
  return `${base}-${Date.now()}`;
}

export async function listContents() {
  return db
    .select({
      id: seoContents.id,
      title: seoContents.title,
      slug: seoContents.slug,
      status: seoContents.status,
      seoScore: seoContents.seoScore,
      keywordId: seoContents.keywordId,
      publishedAt: seoContents.publishedAt,
      updatedAt: seoContents.updatedAt,
    })
    .from(seoContents)
    .orderBy(desc(seoContents.updatedAt))
    .limit(500);
}

export async function getContent(id: string) {
  const [row] = await db.select().from(seoContents).where(eq(seoContents.id, id)).limit(1);
  if (!row) return null;
  const [kw] = row.keywordId ? await db.select().from(seoKeywords).where(eq(seoKeywords.id, row.keywordId)).limit(1) : [];
  const dist = await db.select().from(seoDistribution).where(eq(seoDistribution.contentId, id)).orderBy(asc(seoDistribution.createdAt));
  return { content: row, keyword: kw ?? null, distribution: dist };
}

/** AI menulis paket konten untuk satu keyword → disimpan sebagai DRAF (belum tayang). */
export async function generateForKeyword(keywordId: string) {
  const [kw] = await db.select().from(seoKeywords).where(eq(seoKeywords.id, keywordId)).limit(1);
  if (!kw) throw new Error("Keyword tidak ditemukan.");
  const titles = await db.select({ title: seoContents.title }).from(seoContents).limit(200);
  const g = await generateContent(kw.keyword, { cluster: kw.cluster, intent: kw.intent, notes: kw.notes, existingTitles: titles.map((t) => t.title) });
  const slug = await uniqueSlug(g.slug);
  const draft = { title: g.title, metaTitle: g.metaTitle, metaDescription: g.metaDescription, slug, bodyMd: g.bodyMd, faqJson: JSON.stringify(g.faq) };
  const audit = auditRow(draft, kw.keyword);
  const [row] = await db
    .insert(seoContents)
    .values({
      keywordId: kw.id,
      ...draft,
      socialJson: JSON.stringify(g.social),
      youtubeJson: JSON.stringify(g.youtube),
      seoScore: audit.score,
      seoIssuesJson: JSON.stringify(audit.issues),
      status: "draft",
    })
    .returning();
  await db.update(seoKeywords).set({ status: "planned", updatedAt: now() }).where(eq(seoKeywords.id, kw.id));
  return row;
}

export interface ContentPatch {
  title?: string;
  slug?: string;
  metaTitle?: string;
  metaDescription?: string;
  bodyMd?: string;
  faq?: { q: string; a: string }[];
  social?: SocialPack;
  youtube?: YoutubePack;
}

export async function updateContent(id: string, patch: ContentPatch) {
  const data = await getContent(id);
  if (!data) throw new Error("Konten tidak ditemukan.");
  const c = data.content;
  const next = {
    title: patch.title?.trim().slice(0, 160) || c.title,
    slug: patch.slug !== undefined ? await uniqueSlug(slugify(patch.slug) || c.slug, id) : c.slug,
    metaTitle: patch.metaTitle !== undefined ? patch.metaTitle.slice(0, 80) : c.metaTitle,
    metaDescription: patch.metaDescription !== undefined ? patch.metaDescription.slice(0, 200) : c.metaDescription,
    bodyMd: patch.bodyMd !== undefined ? patch.bodyMd.slice(0, 40000) : c.bodyMd,
    faqJson: patch.faq !== undefined ? JSON.stringify(patch.faq.filter((f) => f.q?.trim() && f.a?.trim()).slice(0, 10)) : c.faqJson,
    socialJson: patch.social !== undefined ? JSON.stringify(patch.social) : c.socialJson,
    youtubeJson: patch.youtube !== undefined ? JSON.stringify(patch.youtube) : c.youtubeJson,
  };
  const audit = auditRow(next, data.keyword?.keyword ?? next.title);
  const [row] = await db
    .update(seoContents)
    .set({ ...next, seoScore: audit.score, seoIssuesJson: JSON.stringify(audit.issues), updatedAt: now() })
    .where(eq(seoContents.id, id))
    .returning();
  return row;
}

/** AI memperbaiki artikel berdasarkan masalah audit (hasilnya tetap draf untuk dicek). */
export async function improveWithAi(id: string) {
  const data = await getContent(id);
  if (!data) throw new Error("Konten tidak ditemukan.");
  const issues = parseJson<{ level: string; message: string }[]>(data.content.seoIssuesJson, []).filter((i) => i.level !== "ok").map((i) => i.message);
  if (!issues.length) return data.content;
  const body = await improveContent(data.keyword?.keyword ?? data.content.title, data.content.bodyMd, issues);
  return updateContent(id, { bodyMd: body });
}

/**
 * Terbitkan (WAJIB oleh admin): artikel tayang di /artikel/[slug] dan masuk sitemap; kanal sosial
 * yang dipilih masuk antrean n8n (boleh dijadwalkan). Konten yang sudah terbit tidak diantrekan ganda.
 */
export async function publishContent(id: string, opts: { channels: DistChannel[]; scheduledAt?: string | null; adminName: string }) {
  const data = await getContent(id);
  if (!data) throw new Error("Konten tidak ditemukan.");
  const c = data.content;
  if (!c.bodyMd.trim() || !c.title.trim()) throw new Error("Judul dan isi artikel wajib diisi sebelum terbit.");
  const ts = now();
  const [row] = await db
    .update(seoContents)
    .set({ status: "published", approvedBy: opts.adminName, publishedAt: c.publishedAt ?? ts, updatedAt: ts })
    .where(eq(seoContents.id, id))
    .returning();
  if (c.keywordId) await db.update(seoKeywords).set({ status: "content", targetUrl: articlePath(c.slug), updatedAt: ts }).where(eq(seoKeywords.id, c.keywordId));

  const already = new Set(data.distribution.filter((d) => d.status !== "failed" && d.status !== "skipped").map((d) => d.channel));
  const url = articleUrl(c.slug);
  const social = parseJson<SocialPack>(c.socialJson, {});
  const youtube = parseJson<YoutubePack>(c.youtubeJson, {});
  const scheduledAt = opts.scheduledAt && !Number.isNaN(Date.parse(opts.scheduledAt)) ? new Date(opts.scheduledAt).toISOString() : null;
  const channels = ["website" as DistChannel, ...opts.channels.filter((ch) => SOCIAL_CHANNELS.includes(ch))];
  for (const ch of channels) {
    if (already.has(ch)) continue;
    const payload = buildChannelPayload(ch, { title: c.title, url, metaDescription: c.metaDescription, social, youtube });
    await db.insert(seoDistribution).values({
      contentId: id,
      channel: ch,
      status: ch === "website" ? "posted" : "queued",
      scheduledAt: ch === "website" ? null : scheduledAt,
      payloadJson: JSON.stringify(payload),
      externalUrl: ch === "website" ? url : null,
    });
  }
  return row;
}

export async function unpublishContent(id: string) {
  const [row] = await db.update(seoContents).set({ status: "archived", updatedAt: now() }).where(eq(seoContents.id, id)).returning();
  await db.update(seoDistribution).set({ status: "skipped", updatedAt: now() }).where(and(eq(seoDistribution.contentId, id), eq(seoDistribution.status, "queued")));
  return row;
}

export async function deleteContent(id: string) {
  const [row] = await db.select({ status: seoContents.status }).from(seoContents).where(eq(seoContents.id, id)).limit(1);
  if (row?.status === "published") throw new Error("Konten yang sedang tayang tidak bisa dihapus — arsipkan dulu.");
  await db.delete(seoContents).where(eq(seoContents.id, id));
}

/* ------------------------------------------------------------------ publik ------------------- */

export async function getPublishedArticle(slug: string) {
  const [row] = await db
    .select()
    .from(seoContents)
    .where(and(eq(seoContents.lang, "id"), eq(seoContents.slug, slug), eq(seoContents.status, "published")))
    .limit(1);
  return row ?? null;
}

export async function listPublishedArticles() {
  return db
    .select({ slug: seoContents.slug, title: seoContents.title, metaDescription: seoContents.metaDescription, publishedAt: seoContents.publishedAt, updatedAt: seoContents.updatedAt })
    .from(seoContents)
    .where(and(eq(seoContents.lang, "id"), eq(seoContents.status, "published")))
    .orderBy(desc(seoContents.publishedAt))
    .limit(500);
}

/* ------------------------------------------------------------------ distribusi (n8n) ---------- */

export async function listDistribution() {
  return db
    .select({
      id: seoDistribution.id,
      contentId: seoDistribution.contentId,
      title: seoContents.title,
      channel: seoDistribution.channel,
      status: seoDistribution.status,
      scheduledAt: seoDistribution.scheduledAt,
      externalUrl: seoDistribution.externalUrl,
      error: seoDistribution.error,
      attempts: seoDistribution.attempts,
      updatedAt: seoDistribution.updatedAt,
    })
    .from(seoDistribution)
    .innerJoin(seoContents, eq(seoContents.id, seoDistribution.contentId))
    .orderBy(desc(seoDistribution.updatedAt))
    .limit(300);
}

/**
 * Diambil n8n (token): antrean yang sudah boleh diposting. Ditandai "sent" supaya tidak diambil dua
 * kali; item "sent" yang tidak dikonfirmasi dalam 30 menit dikembalikan ke antrean (maks. 3 kali).
 */
export async function takeQueue(limit: number) {
  const ts = now();
  const stale = new Date(Date.now() - 30 * 60_000).toISOString();
  await db
    .update(seoDistribution)
    .set({ status: "queued", updatedAt: ts })
    .where(and(eq(seoDistribution.status, "sent"), lte(seoDistribution.updatedAt, stale), sql`${seoDistribution.attempts} < 3`));
  const rows = await db
    .select()
    .from(seoDistribution)
    .where(and(eq(seoDistribution.status, "queued"), or(isNull(seoDistribution.scheduledAt), lte(seoDistribution.scheduledAt, ts))))
    .orderBy(asc(seoDistribution.createdAt))
    .limit(Math.max(1, Math.min(20, limit)));
  const out = [];
  for (const r of rows) {
    if (r.channel === "website") continue;
    await db.update(seoDistribution).set({ status: "sent", attempts: r.attempts + 1, updatedAt: ts }).where(eq(seoDistribution.id, r.id));
    out.push({ id: r.id, channel: r.channel, payload: parseJson<Record<string, unknown>>(r.payloadJson, {}) });
  }
  return out;
}

export async function ackDistribution(id: string, input: { status: unknown; externalUrl?: unknown; error?: unknown }) {
  const status = oneOf(["posted", "failed", "skipped"] as const, input.status, "failed");
  const [row] = await db
    .update(seoDistribution)
    .set({
      status,
      externalUrl: typeof input.externalUrl === "string" ? input.externalUrl.slice(0, 500) : null,
      error: typeof input.error === "string" ? input.error.slice(0, 1000) : null,
      updatedAt: now(),
    })
    .where(eq(seoDistribution.id, id))
    .returning();
  if (!row) throw new Error("Item distribusi tidak ditemukan.");
  return row;
}

export async function retryDistribution(id: string) {
  const [row] = await db.update(seoDistribution).set({ status: "queued", error: null, updatedAt: now() }).where(eq(seoDistribution.id, id)).returning();
  return row;
}

export const isDistChannel = (v: unknown): v is DistChannel => typeof v === "string" && (DIST_CHANNELS as readonly string[]).includes(v);

/* ------------------------------------------------------------------ outreach ----------------- */

export async function listOutreach() {
  return db.select().from(seoOutreach).orderBy(desc(seoOutreach.updatedAt)).limit(500);
}

export async function generateOutreach(topic: string, contentId: string | null) {
  let url: string | null = null;
  if (contentId) {
    const [c] = await db.select({ slug: seoContents.slug, status: seoContents.status }).from(seoContents).where(eq(seoContents.id, contentId)).limit(1);
    if (c?.status === "published") url = articleUrl(c.slug);
  }
  const ideas = await outreachIdeas(topic, url);
  for (const i of ideas) {
    await db.insert(seoOutreach).values({ targetName: i.targetName, kind: i.kind, status: "drafted", pitchSubject: i.pitchSubject, pitchBody: i.pitchBody, notes: i.notes, contentId });
  }
  return ideas.length;
}

export async function saveOutreach(input: Record<string, unknown>) {
  const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) || null : null);
  const values = {
    targetName: str(input.targetName, 160) ?? "Target",
    targetUrl: str(input.targetUrl, 300),
    contact: str(input.contact, 200),
    kind: oneOf(["guest_post", "directory", "community", "partner", "media", "youtube"] as const, input.kind, "community"),
    status: oneOf(["idea", "drafted", "sent", "replied", "won", "lost"] as const, input.status, "idea"),
    pitchSubject: str(input.pitchSubject, 200),
    pitchBody: str(input.pitchBody, 3000),
    backlinkUrl: str(input.backlinkUrl, 300),
    notes: str(input.notes, 1000),
  };
  if (typeof input.id === "string" && input.id) {
    const [row] = await db.update(seoOutreach).set({ ...values, updatedAt: now() }).where(eq(seoOutreach.id, input.id)).returning();
    return row;
  }
  const [row] = await db.insert(seoOutreach).values(values).returning();
  return row;
}

export async function deleteOutreach(id: string) {
  await db.delete(seoOutreach).where(eq(seoOutreach.id, id));
}

/* ------------------------------------------------------------------ monitoring --------------- */

export async function recordMetrics(rows: ImportedKeyword[], date: string, source: "ads" | "gsc" | "manual") {
  if (!rows.length) return 0;
  const kws = await db.select({ id: seoKeywords.id, normalized: seoKeywords.normalized }).from(seoKeywords).where(inArray(seoKeywords.normalized, rows.map((r) => normalizeKeyword(r.keyword))));
  const byNorm = new Map(kws.map((k) => [k.normalized, k.id]));
  let n = 0;
  for (const r of rows) {
    const q = normalizeKeyword(r.keyword);
    await db
      .insert(seoMetrics)
      .values({ keywordId: byNorm.get(q) ?? null, query: q, date, source, position: r.position, impressions: r.impressions, clicks: r.clicks })
      .onConflictDoUpdate({ target: [seoMetrics.query, seoMetrics.date, seoMetrics.source], set: { position: r.position, impressions: r.impressions, clicks: r.clicks } });
    n++;
  }
  return n;
}

/** Ringkasan monitoring: per keyword ambil 2 data terakhir (posisi sekarang vs sebelumnya). */
export async function metricsOverview() {
  const rows = await db.select().from(seoMetrics).orderBy(desc(seoMetrics.date)).limit(5000);
  const byQuery = new Map<string, typeof rows>();
  for (const r of rows) {
    const list = byQuery.get(r.query) ?? [];
    if (list.length < 8) list.push(r);
    byQuery.set(r.query, list);
  }
  const items = [...byQuery.entries()].map(([query, list]) => {
    const latest = list[0];
    const prevWithPos = list.slice(1).find((x) => x.position != null);
    return {
      query,
      date: latest.date,
      source: latest.source,
      position: latest.position,
      previousPosition: prevWithPos?.position ?? null,
      impressions: latest.impressions,
      clicks: latest.clicks,
      history: list.map((x) => ({ date: x.date, position: x.position, impressions: x.impressions })).reverse(),
    };
  });
  items.sort((a, b) => b.impressions - a.impressions);
  return items.slice(0, 300);
}

export async function overviewStats() {
  const [k] = await db.select({ n: sql<number>`count(*)::int`, planned: sql<number>`count(*) filter (where status = 'planned')::int`, content: sql<number>`count(*) filter (where status = 'content')::int` }).from(seoKeywords);
  const [c] = await db
    .select({
      drafts: sql<number>`count(*) filter (where status = 'draft')::int`,
      published: sql<number>`count(*) filter (where status = 'published')::int`,
      avgScore: sql<number>`coalesce(round(avg(seo_score) filter (where status = 'published')), 0)::int`,
    })
    .from(seoContents);
  const [d] = await db
    .select({
      queued: sql<number>`count(*) filter (where status in ('queued','sent'))::int`,
      posted: sql<number>`count(*) filter (where status = 'posted' and channel <> 'website')::int`,
      failed: sql<number>`count(*) filter (where status = 'failed')::int`,
    })
    .from(seoDistribution);
  const [o] = await db.select({ active: sql<number>`count(*) filter (where status in ('drafted','sent','replied'))::int`, won: sql<number>`count(*) filter (where status = 'won')::int` }).from(seoOutreach);
  return { keywords: k, contents: c, distribution: d, outreach: o };
}
