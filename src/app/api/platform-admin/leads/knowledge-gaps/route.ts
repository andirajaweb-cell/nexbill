import { NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/auth/platform-session";
import { describeError } from "@/lib/api/error";
import { listKnowledgeGaps } from "@/lib/leads/service";

/** Daftar terkumpul semua pertanyaan prospek yang tak terjawab bot marketing (tag #knowledge-gap),
 * lintas lead — untuk ditinjau & dilengkapi tim ke prompt/fakta bot. */
export async function GET() {
  try {
    await requirePlatformAdmin();
    return NextResponse.json({ items: await listKnowledgeGaps() });
  } catch (err: unknown) {
    if (err instanceof Error && err.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Belum login." }, { status: 401 });
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}
