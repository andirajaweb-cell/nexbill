import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/auth/platform-session";
import { describeError } from "@/lib/api/error";
import { downloadManifestFiles, loadDownloadSettings, saveDownloadSettings } from "@/lib/downloads/server";
import { downloadNotices } from "@/lib/downloads/settings";

/**
 * Platform Admin › Downloads: semua berkas di manifest.json (termasuk yang disembunyikan), pengaturan
 * notifikasi & per berkas, dan notifikasi yang sedang aktif di dashboard outlet.
 */
export async function GET() {
  try {
    await requirePlatformAdmin();
    const files = downloadManifestFiles();
    const settings = await loadDownloadSettings({ fresh: true });
    return NextResponse.json({ files, settings, notices: downloadNotices(files, settings) });
  } catch (err: unknown) {
    if (err instanceof Error && err.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Belum login." }, { status: 401 });
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const admin = await requirePlatformAdmin();
    const body = await req.json().catch(() => null);
    const settings = await saveDownloadSettings(body, admin.email || admin.sub);
    const files = downloadManifestFiles();
    return NextResponse.json({ files, settings, notices: downloadNotices(files, settings) });
  } catch (err: unknown) {
    if (err instanceof Error && err.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Belum login." }, { status: 401 });
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}
