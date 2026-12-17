import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/auth/platform-session";
import { describeError } from "@/lib/api/error";
import { capiKeyConfigured, loadChatgptAdsSettings, loadChatgptCapiStatus, saveChatgptAdsSettings, sendChatgptEvent } from "@/lib/analytics/chatgpt-ads-server";
import { buildCapiEvent, conversionData, type ChatgptEventType } from "@/lib/analytics/chatgpt-ads";

/**
 * Platform Admin › ChatGPT Ads. GET = pengaturan + status, PUT = simpan pengaturan,
 * POST { action: "test" } = kirim event uji (validate_only, tidak dihitung sebagai konversi).
 */
async function payload() {
  return { settings: await loadChatgptAdsSettings({ fresh: true }), capiKeyConfigured: capiKeyConfigured(), status: await loadChatgptCapiStatus() };
}

const unauth = (err: unknown) => err instanceof Error && err.message === "UNAUTHENTICATED";

export async function GET() {
  try {
    await requirePlatformAdmin();
    return NextResponse.json(await payload());
  } catch (err: unknown) {
    if (unauth(err)) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const admin = await requirePlatformAdmin();
    await saveChatgptAdsSettings(await req.json().catch(() => null), admin.email || admin.sub);
    return NextResponse.json(await payload());
  } catch (err: unknown) {
    if (unauth(err)) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await requirePlatformAdmin();
    const body = (await req.json().catch(() => ({}))) as { action?: unknown };
    if (body.action !== "test") return NextResponse.json({ error: "Aksi tidak dikenal." }, { status: 400 });
    const s = await loadChatgptAdsSettings({ fresh: true });
    const type = (s.signupEvent === "off" ? "subscription_created" : s.signupEvent) as ChatgptEventType;
    const result = await sendChatgptEvent(
      buildCapiEvent({ id: `test_${Date.now()}`, type, timestampMs: Date.now(), sourceUrl: "https://nexbill.id/", data: conversionData(type, { planId: "trial" }) }),
      { validateOnly: true }
    );
    return NextResponse.json({ result, ...(await payload()) });
  } catch (err: unknown) {
    if (unauth(err)) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}
