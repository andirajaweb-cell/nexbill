import { NextRequest, NextResponse } from "next/server";
import { bearerOf, parseKeywordImport, tokenMatches, type ImportedKeyword } from "@/lib/seo/rules";
import { recordMetrics, seoErrorMessage } from "@/lib/seo/service";

/**
 * n8n mengirim data monitoring (mis. dari node Google Search Console terjadwal).
 * Body: { date: "YYYY-MM-DD", source: "gsc" | "ads", rows: [{ query, clicks, impressions, position }] }
 * atau { csv: "…" } (format ekspor Search Console). Token: SEO_N8N_TOKEN.
 */
export async function POST(req: NextRequest) {
  if (!tokenMatches(bearerOf(req.headers.get("authorization")), process.env.SEO_N8N_TOKEN)) {
    return NextResponse.json({ error: "Token tidak valid." }, { status: 401 });
  }
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const date = typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : new Date().toISOString().slice(0, 10);
    const source = body.source === "ads" ? "ads" : "gsc";
    let rows: ImportedKeyword[] = [];
    if (typeof body.csv === "string") rows = parseKeywordImport(body.csv);
    else if (Array.isArray(body.rows)) {
      rows = body.rows
        .map((r) => r as Record<string, unknown>)
        .filter((r) => typeof (r.query ?? r.keyword) === "string")
        .map((r) => ({ keyword: String(r.query ?? r.keyword), clicks: Number(r.clicks) || 0, impressions: Number(r.impressions) || 0, position: Number(r.position) || null }));
    }
    if (!rows.length) return NextResponse.json({ error: "Tidak ada baris data." }, { status: 400 });
    return NextResponse.json({ ok: true, rows: await recordMetrics(rows.slice(0, 5000), date, source) });
  } catch (err) {
    return NextResponse.json({ error: seoErrorMessage(err) }, { status: 400 });
  }
}
