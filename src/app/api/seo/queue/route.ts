import { NextRequest, NextResponse } from "next/server";
import { bearerOf, tokenMatches } from "@/lib/seo/rules";
import { seoErrorMessage, takeQueue } from "@/lib/seo/service";

/**
 * Antrean posting AI SEO untuk n8n di VPS (pull — n8n tidak perlu dibuka ke internet).
 * GET dengan header `Authorization: Bearer <SEO_N8N_TOKEN>` → maks. 20 item yang sudah boleh
 * diposting (instagram, facebook, tiktok, youtube, x). Setiap item ditandai "sent"; n8n wajib
 * mengonfirmasi lewat POST /api/seo/queue/{id}. Contoh workflow: deploy/n8n/workflows/seo-social-publisher.json.
 */
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!tokenMatches(bearerOf(req.headers.get("authorization")), process.env.SEO_N8N_TOKEN)) {
    return NextResponse.json({ error: "Token tidak valid." }, { status: 401 });
  }
  try {
    const limit = Number(req.nextUrl.searchParams.get("limit") ?? 10) || 10;
    return NextResponse.json({ items: await takeQueue(limit) }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json({ error: seoErrorMessage(err) }, { status: 500 });
  }
}
