import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { classifyDownload, type DownloadManifest } from "./catalog";

// Menu Downloads hanya menampilkan berkas yang tercatat di manifest.json. Berkas baru di
// public/downloads yang lupa dicatat → jalankan `npm run downloads:manifest`.
const DIR = path.resolve(__dirname, "../../../public/downloads");
const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

describe("public/downloads/manifest.json", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(DIR, "manifest.json"), "utf8")) as DownloadManifest;
  const byPath = new Map(manifest.files.map((f) => [f.path, f]));

  it("mencatat setiap berkas unduhan dengan ukuran yang benar (jalankan npm run downloads:manifest)", () => {
    const problems: string[] = [];
    for (const abs of walk(DIR)) {
      const rel = path.relative(DIR, abs).split(path.sep).join("/");
      if (!classifyDownload(rel)) continue;
      const entry = byPath.get(`/downloads/${rel}`);
      if (!entry) problems.push(`belum tercatat: ${rel}`);
      else if (entry.size !== fs.statSync(abs).size) problems.push(`ukuran berubah: ${rel}`);
    }
    expect(problems).toEqual([]);
  });

  it("tidak menunjuk berkas yang sudah tidak ada, dan tanggalnya valid", () => {
    for (const f of manifest.files) {
      expect(fs.existsSync(path.join(DIR, f.path.replace(/^\/downloads\//, ""))), f.path).toBe(true);
      expect(Number.isNaN(Date.parse(f.uploadedAt)), f.path).toBe(false);
      expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("latest.json NEXBILL TV sama dengan APK berversi terbarunya", () => {
    const latest = JSON.parse(fs.readFileSync(path.join(DIR, "nexbill-tv/latest.json"), "utf8")) as { versionName: string; size: number; sha256: string };
    const entry = byPath.get(`/downloads/nexbill-tv/nexbill-tv-${latest.versionName}.apk`);
    expect(entry, `nexbill-tv-${latest.versionName}.apk`).toBeTruthy();
    expect(entry?.sha256).toBe(latest.sha256);
    expect(fs.statSync(path.join(DIR, "nexbill-tv/nexbill-tv.apk")).size).toBe(latest.size);
  });
});
