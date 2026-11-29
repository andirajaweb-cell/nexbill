import { NextRequest, NextResponse } from "next/server";
import { and, eq, gte } from "drizzle-orm";
import { db } from "@/db/client";
import { auditLogs } from "@/db/schema";
import { requirePlatformAdmin } from "@/lib/auth/platform-session";
import { describeError } from "@/lib/api/error";
import { ADS_CONVERSION_SEND_TO, ADS_ENABLED, ADS_GOOGLE_TAG_ID, ADS_ID, type AdsVisitPayload } from "@/lib/analytics/google-ads";

/** Ringkasan konversi kunjungan nexbill.id (Google Ads) untuk Platform Admin. ?days=7|30|90 */
export async function GET(req: NextRequest) {
  try {
    await requirePlatformAdmin();
    const daysParam = Number(req.nextUrl.searchParams.get("days") ?? 30);
    const days = [7, 30, 90].includes(daysParam) ? daysParam : 30;
    const since = new Date(Date.now() - days * 86_400_000).toISOString();
    const rows = await db
      .select({ createdAt: auditLogs.createdAt, afterData: auditLogs.afterData })
      .from(auditLogs)
      .where(and(eq(auditLogs.action, "ads_visit"), eq(auditLogs.entityType, "marketing"), gte(auditLogs.createdAt, since)));

    const byDay = new Map<string, { total: number; fromAds: number }>();
    const pages = new Map<string, number>();
    const sources = new Map<string, number>();
    const campaigns = new Map<string, number>();
    let fromAds = 0;
    let consent = 0;
    let mobile = 0;
    for (const r of rows) {
      let v: Partial<AdsVisitPayload> = {};
      try {
        v = JSON.parse(r.afterData ?? "{}") as Partial<AdsVisitPayload>;
      } catch {
        v = {};
      }
      // Tanggal WIB (UTC+7) supaya pergantian hari sama dengan jam outlet/pengiklan.
      const day = new Date(Date.parse(r.createdAt) + 7 * 3_600_000).toISOString().slice(0, 10);
      const d = byDay.get(day) ?? { total: 0, fromAds: 0 };
      d.total += 1;
      if (v.fromAds) {
        d.fromAds += 1;
        fromAds += 1;
      }
      byDay.set(day, d);
      if (v.consent) consent += 1;
      if (v.device === "mobile") mobile += 1;
      if (v.path) pages.set(v.path, (pages.get(v.path) ?? 0) + 1);
      const src = v.fromAds ? "Google Ads (klik iklan)" : v.utmSource ? `utm: ${v.utmSource}` : v.referrerHost ? v.referrerHost : "Langsung / tanpa referer";
      sources.set(src, (sources.get(src) ?? 0) + 1);
      if (v.utmCampaign) campaigns.set(v.utmCampaign, (campaigns.get(v.utmCampaign) ?? 0) + 1);
    }
    const top = (m: Map<string, number>, n = 10) =>
      [...m.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, n)
        .map(([key, count]) => ({ key, count }));

    return NextResponse.json({
      config: { enabled: ADS_ENABLED, googleTagId: ADS_GOOGLE_TAG_ID, adsId: ADS_ID, conversion: ADS_CONVERSION_SEND_TO },
      days,
      total: rows.length,
      fromAds,
      consent,
      mobile,
      daily: [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, v]) => ({ day, ...v })),
      pages: top(pages),
      sources: top(sources),
      campaigns: top(campaigns),
    });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 400 });
  }
}
