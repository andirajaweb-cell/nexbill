import { describe, expect, it } from "vitest";
import { classifyDownload, compareVersions, formatBytes, groupDownloads, guideSlug, type DownloadEntry } from "./catalog";

describe("klasifikasi berkas unduhan", () => {
  it("mengenali alat, versi, dan varian", () => {
    expect(classifyDownload("nexbill-tv/nexbill-tv-1.2.8.apk")).toEqual({ tool: "nexbill-tv", version: "1.2.8", variant: null });
    expect(classifyDownload("nexbill-agent/NexbillAgent-1.7.4.zip")).toEqual({ tool: "nexbill-agent", version: "1.7.4", variant: null });
    expect(classifyDownload("nexbill-agent/NexbillAgent-1.5.0.exe")).toEqual({ tool: "nexbill-agent", version: "1.5.0", variant: null });
    expect(classifyDownload("nexbill-agent/NexbillRelay-v1.0-id.zip")).toEqual({ tool: "nexbill-agent", version: "1.0", variant: "id" });
    expect(classifyDownload("nexbill-agent/NexbillRelay-v1.4.zip")).toEqual({ tool: "nexbill-agent", version: "1.4", variant: null });
    expect(classifyDownload("ps3-driver/Nefarius_DsHidMini_Drivers_x64_arm64_v3.5.1.msi")).toEqual({ tool: "ps3-driver", version: "3.5.1", variant: null });
    expect(classifyDownload("nexbill-tv/panduan-nexbill-tv.html")).toEqual({ tool: "guides", version: null, variant: null });
  });
  it("melewati manifest/json, alias APK terbaru, berkas Termux, dan lisensi", () => {
    for (const p of ["manifest.json", "nexbill-tv/latest.json", "nexbill-tv/nexbill-tv.apk", "nexbill-agent/android/index.js", "nexbill-agent/android/install.sh", "ps3-driver/LICENSE-DsHidMini.txt"]) {
      expect(classifyDownload(p), p).toBeNull();
    }
  });
});

describe("pengelompokan", () => {
  const e = (path: string, tool: DownloadEntry["tool"], version: string | null, uploadedAt: string, variant: string | null = null): DownloadEntry => ({ path, tool, version, variant, size: 1, sha256: "x", uploadedAt });
  it("versi terbaru di atas, varian satu versi digabung, urutan alat tetap", () => {
    const g = groupDownloads([
      e("/a/NexbillRelay-v1.0-id.zip", "nexbill-agent", "1.0", "2026-09-01", "id"),
      e("/a/NexbillRelay-v1.0-en.zip", "nexbill-agent", "1.0", "2026-09-01", "en"),
      e("/a/NexbillAgent-1.10.0.zip", "nexbill-agent", "1.10.0", "2026-12-20"),
      e("/a/NexbillAgent-1.7.4.zip", "nexbill-agent", "1.7.4", "2026-12-13"),
      e("/t/nexbill-tv-1.2.8.apk", "nexbill-tv", "1.2.8", "2026-12-12"),
      e("/g/panduan-a.html", "guides", null, "2026-10-01"),
      e("/g/panduan-b.html", "guides", null, "2026-12-01"),
    ]);
    expect(g.map((x) => x.tool)).toEqual(["nexbill-tv", "nexbill-agent", "guides"]);
    expect(g[1].versions.map((v) => v.version)).toEqual(["1.10.0", "1.7.4", "1.0"]);
    expect(g[1].versions[2].files.map((f) => f.variant)).toEqual(["en", "id"]);
    expect(g[2].versions.map((v) => v.files[0].path)).toEqual(["/g/panduan-b.html", "/g/panduan-a.html"]);
  });
  it("NexbillAgent .exe telanjang disembunyikan bila ada .zip versi sama; versi hanya-.exe tetap tampil", () => {
    const g = groupDownloads([
      e("/a/NexbillAgent-1.8.0.zip", "nexbill-agent", "1.8.0", "2026-12-20"),
      e("/a/NexbillAgent-1.8.0.exe", "nexbill-agent", "1.8.0", "2026-12-21"),
      e("/a/NexbillAgent-1.5.0.exe", "nexbill-agent", "1.5.0", "2026-11-24"),
    ]);
    const agent = g.find((x) => x.tool === "nexbill-agent")!;
    const v180 = agent.versions.find((v) => v.version === "1.8.0")!;
    expect(v180.files.map((f) => f.path)).toEqual(["/a/NexbillAgent-1.8.0.zip"]);
    const v150 = agent.versions.find((v) => v.version === "1.5.0")!;
    expect(v150.files.map((f) => f.path)).toEqual(["/a/NexbillAgent-1.5.0.exe"]);
  });
  it("compareVersions, guideSlug, formatBytes", () => {
    expect(compareVersions("1.10.0", "1.9.9")).toBeGreaterThan(0);
    expect(compareVersions("1.4", "1.4.0")).toBe(0);
    expect(guideSlug("/downloads/nexbill-tv/panduan-nexbill-tv.html")).toBe("panduan-nexbill-tv");
    expect(formatBytes(37195374)).toBe("35,5 MB");
    expect(formatBytes(190672, "en-US")).toBe("186 KB");
    expect(formatBytes(512)).toBe("512 B");
  });
});
