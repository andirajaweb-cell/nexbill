import { NextRequest, NextResponse } from "next/server";
import { logAudit } from "@/lib/audit/log";
import { isBotUserAgent, isMarketingPage, sanitizeAdsVisit } from "@/lib/analytics/google-ads";

/**
 * Catatan kunjungan situs pemasaran nexbill.id yang dikirim sebagai konversi Google Ads
 * (components/analytics/GoogleAdsTag.tsx). Publik, tanpa login, tanpa IP/identitas pribadi.
 * Disimpan di audit_logs (outlet_id kosong, entity_type "marketing", action "ads_visit") supaya
 * tidak perlu migrasi; dibaca Platform Admin › Google Ads (Konversi).
 */
export async function POST(req: NextRequest) {
  try {
    if (isBotUserAgent(req.headers.get("user-agent"))) return NextResponse.json({ ok: true, skipped: "bot" });
    const host = (req.headers.get("host") ?? "").split(":")[0];
    const text = await req.text();
    if (text.length > 2000) return NextResponse.json({ error: "Terlalu besar." }, { status: 413 });
    const visit = sanitizeAdsVisit(JSON.parse(text || "null"));
    if (!visit) return NextResponse.json({ error: "Data tidak valid." }, { status: 400 });
    // Hanya kunjungan dari host & halaman pemasaran yang dihitung (bukan halaman outlet/aplikasi).
    if (!isMarketingPage(host, visit.path)) return NextResponse.json({ ok: true, skipped: "not-marketing" });
    await logAudit({ action: "ads_visit", entityType: "marketing", after: visit });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Data tidak valid." }, { status: 400 });
  }
}
