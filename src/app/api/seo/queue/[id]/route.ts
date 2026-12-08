import { NextRequest, NextResponse } from "next/server";
import { bearerOf, tokenMatches } from "@/lib/seo/rules";
import { ackDistribution, seoErrorMessage } from "@/lib/seo/service";

/** n8n mengonfirmasi hasil posting: { status: "posted" | "failed" | "skipped", externalUrl?, error? }. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!tokenMatches(bearerOf(req.headers.get("authorization")), process.env.SEO_N8N_TOKEN)) {
    return NextResponse.json({ error: "Token tidak valid." }, { status: 401 });
  }
  try {
    const { id } = await params;
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const row = await ackDistribution(id, { status: body.status, externalUrl: body.externalUrl, error: body.error });
    return NextResponse.json({ ok: true, id: row.id, status: row.status });
  } catch (err) {
    return NextResponse.json({ error: seoErrorMessage(err) }, { status: 400 });
  }
}
