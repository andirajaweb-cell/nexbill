/**
 * Membuat ulang public/downloads/manifest.json — daftar menu Downloads di dashboard
 * (src/lib/downloads/catalog.ts). Jalankan setelah menaruh/memperbarui berkas di public/downloads:
 *
 *   npm run downloads:manifest
 *
 * Dipanggil otomatis oleh scripts/build-agent-exe.sh (NexbillAgent) dan
 * android-tv/build.ps1 -Step publish (NEXBILL TV).
 *
 * Tanggal upload: entri lama dipertahankan selama isi berkasnya sama (SHA-256). Berkas baru/berubah
 * memakai tanggal commit terakhir bila berkas itu sudah ter-commit dan tidak diubah, selain itu
 * waktu sekarang. Entri untuk berkas yang sudah tidak ada dibuang.
 */
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { execFileSync } from "child_process";
import { classifyDownload, type DownloadEntry, type DownloadManifest } from "../src/lib/downloads/catalog";

const ROOT = path.resolve(__dirname, "..");
const DIR = path.join(ROOT, "public", "downloads");
const OUT = path.join(DIR, "manifest.json");

function walk(d: string): string[] {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
}

function gitCommitDate(file: string): string | null {
  try {
    const dirty = execFileSync("git", ["status", "--porcelain", "--", file], { cwd: ROOT, encoding: "utf8" }).trim();
    if (dirty) return null;
    const date = execFileSync("git", ["log", "-1", "--format=%aI", "--", file], { cwd: ROOT, encoding: "utf8" }).trim();
    return date ? new Date(date).toISOString() : null;
  } catch {
    return null;
  }
}

const previous = new Map<string, DownloadEntry>();
if (fs.existsSync(OUT)) {
  const old = JSON.parse(fs.readFileSync(OUT, "utf8")) as DownloadManifest;
  for (const f of old.files ?? []) previous.set(f.path, f);
}

const files: DownloadEntry[] = [];
for (const abs of walk(DIR)) {
  const rel = path.relative(DIR, abs).split(path.sep).join("/");
  const kind = classifyDownload(rel);
  if (!kind) continue;
  const buf = fs.readFileSync(abs);
  const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
  const url = `/downloads/${rel}`;
  const prev = previous.get(url);
  const uploadedAt = prev && prev.sha256 === sha256 ? prev.uploadedAt : (gitCommitDate(abs) ?? new Date().toISOString());
  files.push({ path: url, ...kind, size: buf.length, sha256, uploadedAt });
}
files.sort((a, b) => a.path.localeCompare(b.path));

const manifest: DownloadManifest = { files };
fs.writeFileSync(OUT, JSON.stringify(manifest, null, 2) + "\n");
const added = files.filter((f) => previous.get(f.path)?.sha256 !== f.sha256);
console.log(`manifest.json: ${files.length} berkas${added.length ? `, baru/berubah: ${added.map((f) => f.path).join(", ")}` : ""}`);
