import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { describeError } from "@/lib/api/error";
import { downloadManifestFiles, loadDownloadSettings } from "@/lib/downloads/server";
import { visibleDownloads } from "@/lib/downloads/settings";

/** GET /api/downloads — isi menu Downloads: manifest.json dikurangi berkas yang disembunyikan Platform Admin, plus catatan rilis. */
export async function GET() {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    const files = visibleDownloads(downloadManifestFiles(), await loadDownloadSettings());
    return NextResponse.json({ files });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}
