import { describe, expect, it } from "vitest";
import { DEFAULT_DOWNLOAD_SETTINGS, downloadNotices, normalizeDownloadSettings, visibleDownloads, type DownloadSettings } from "./settings";
import type { DownloadEntry } from "./catalog";

const now = new Date("2026-12-20T00:00:00Z");
const f = (path: string, tool: DownloadEntry["tool"], version: string | null, uploadedAt: string, sha = "a".repeat(64)): DownloadEntry => ({ path, tool, version, variant: null, size: 1, sha256: sha, uploadedAt });
const FILES: DownloadEntry[] = [
  f("/downloads/nexbill-tv/nexbill-tv-1.2.8.apk", "nexbill-tv", "1.2.8", "2026-12-12T07:00:00Z"),
  f("/downloads/nexbill-tv/nexbill-tv-1.2.9.apk", "nexbill-tv", "1.2.9", "2026-12-18T07:00:00Z"),
  f("/downloads/nexbill-agent/NexbillAgent-1.7.4.zip", "nexbill-agent", "1.7.4", "2026-10-01T00:00:00Z"),
  f("/downloads/nexbill-tv/panduan-nexbill-tv.html", "guides", null, "2026-12-15T00:00:00Z", "b".repeat(64)),
  f("/downloads/panduan-kontrol-perangkat.html", "guides", null, "2026-11-01T00:00:00Z"),
];
const settings = (patch: Partial<DownloadSettings> = {}): DownloadSettings => ({ ...DEFAULT_DOWNLOAD_SETTINGS, ...patch });

describe("notifikasi rilis Downloads", () => {
  it("hanya versi terbaru per alat + panduan yang baru diperbarui, dalam rentang hari", () => {
    const n = downloadNotices(FILES, settings(), now);
    expect(n.map((x) => x.key)).toEqual(["download:nexbill-tv:1.2.9", `download:guide:panduan-nexbill-tv:${"b".repeat(12)}`]);
  });
  it("versi yang disembunyikan tidak dihitung — versi sebelumnya menjadi terbaru", () => {
    const s = settings({ entries: { "/downloads/nexbill-tv/nexbill-tv-1.2.9.apk": { hidden: true } } });
    expect(downloadNotices(FILES, s, now)[0].key).toBe("download:nexbill-tv:1.2.8");
    expect(visibleDownloads(FILES, s).some((x) => x.version === "1.2.9")).toBe(false);
  });
  it("bisa dimatikan seluruhnya, per alat, atau per berkas; catatan rilis ikut", () => {
    expect(downloadNotices(FILES, settings({ notify: { ...DEFAULT_DOWNLOAD_SETTINGS.notify, enabled: false } }), now)).toEqual([]);
    const perTool = settings({ notify: { ...DEFAULT_DOWNLOAD_SETTINGS.notify, tools: { ...DEFAULT_DOWNLOAD_SETTINGS.notify.tools, guides: false } } });
    expect(downloadNotices(FILES, perTool, now).map((x) => x.tool)).toEqual(["nexbill-tv"]);
    const silent = settings({ entries: { "/downloads/nexbill-tv/nexbill-tv-1.2.9.apk": { silent: true, note: "x" } } });
    expect(downloadNotices(FILES, silent, now).map((x) => x.tool)).toEqual(["guides"]);
    const noted = settings({ entries: { "/downloads/nexbill-tv/nexbill-tv-1.2.9.apk": { note: "Perbaikan kunci layar" } } });
    expect(downloadNotices(FILES, noted, now)[0].note).toBe("Perbaikan kunci layar");
  });
  it("normalisasi masukan: batas hari, path asing dibuang, catatan dipotong", () => {
    const n = normalizeDownloadSettings(
      { notify: { enabled: "ya", days: 999, tools: { guides: false, bogus: true } }, entries: { "/downloads/a.apk": { hidden: true, note: "x".repeat(900) }, "/etc/passwd": { hidden: true }, "/downloads/b.apk": { hidden: false } } },
      new Set(["/downloads/a.apk", "/downloads/b.apk"])
    );
    expect(n.notify).toEqual({ enabled: true, days: 90, tools: { ...DEFAULT_DOWNLOAD_SETTINGS.notify.tools, guides: false } });
    expect(Object.keys(n.entries)).toEqual(["/downloads/a.apk"]);
    expect(n.entries["/downloads/a.apk"].note?.length).toBe(500);
    expect(normalizeDownloadSettings(null)).toEqual(DEFAULT_DOWNLOAD_SETTINGS);
  });
});
