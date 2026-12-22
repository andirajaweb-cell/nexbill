/**
 * Pusat Unduhan (menu Downloads di dashboard) — MURNI, diuji di catalog.test.ts.
 *
 * Semua berkas yang bisa diunduh ada di public/downloads/. Daftarnya disimpan di
 * public/downloads/manifest.json (versi, tanggal upload, ukuran, SHA-256) yang dibuat ulang oleh
 * `npm run downloads:manifest` (scripts/downloads-manifest.ts) — skrip itu juga dipanggil otomatis
 * oleh scripts/build-agent-exe.sh dan android-tv/build.ps1 -Step publish, sehingga rilis baru
 * langsung tampil di menu Downloads. Versi lama TIDAK dihapus: semua versi tetap bisa diunduh.
 * manifest.test.ts gagal bila ada berkas di public/downloads yang belum tercatat.
 *
 * File ini tidak boleh mengimpor alias "@/…": ikut dijalankan skrip tsx di luar Next.js.
 */

export type DownloadTool = "nexbill-tv" | "nexbill-agent" | "guides" | "ps3-driver";

/** Urutan tampil di halaman Downloads. */
export const DOWNLOAD_TOOLS: DownloadTool[] = ["nexbill-tv", "nexbill-agent", "guides", "ps3-driver"];

export interface DownloadEntry {
  /** URL publik, mis. "/downloads/nexbill-tv/nexbill-tv-1.2.8.apk". */
  path: string;
  tool: DownloadTool;
  /** null untuk panduan (tidak berversi — entri diperbarui di tempat saat isinya berubah). */
  version: string | null;
  /** Varian dalam satu versi, mis. bahasa paket NexbillRelay 1.0 ("id", "en", ...). */
  variant: string | null;
  size: number;
  sha256: string;
  /** ISO — kapan berkas (atau isi terbarunya) diunggah. */
  uploadedAt: string;
}

export interface DownloadManifest {
  files: DownloadEntry[];
}

export const MANIFEST_URL = "/downloads/manifest.json";

/**
 * Jalur relatif terhadap public/downloads ("nexbill-tv/nexbill-tv-1.2.8.apk") → klasifikasi, atau
 * null bila bukan berkas untuk diunduh pengguna (json manifest, alias "nexbill-tv.apk" yang selalu
 * sama dengan versi terbaru, berkas pemasangan Termux yang diambil lewat perintah, lisensi).
 */
export function classifyDownload(relPath: string): Pick<DownloadEntry, "tool" | "version" | "variant"> | null {
  const p = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (/\.json$/i.test(p) || /\.txt$/i.test(p)) return null;
  if (p.startsWith("nexbill-agent/android/")) return null;
  if (p === "nexbill-tv/nexbill-tv.apk") return null;

  let m = p.match(/^nexbill-tv\/nexbill-tv-(\d+(?:\.\d+)+)\.apk$/i);
  if (m) return { tool: "nexbill-tv", version: m[1], variant: null };

  m = p.match(/^nexbill-agent\/NexbillAgent-(\d+(?:\.\d+)+)\.(zip|exe)$/i);
  if (m) return { tool: "nexbill-agent", version: m[1], variant: null };

  m = p.match(/^nexbill-agent\/NexbillRelay-v(\d+(?:\.\d+)*)(?:-([a-z]{2,3}))?\.zip$/i);
  if (m) return { tool: "nexbill-agent", version: m[1], variant: m[2]?.toLowerCase() ?? null };

  m = p.match(/^ps3-driver\/.*?_v(\d+(?:\.\d+)+)\.msi$/i);
  if (m) return { tool: "ps3-driver", version: m[1], variant: null };

  if (/\.html?$/i.test(p)) return { tool: "guides", version: null, variant: null };
  return null;
}

/** Bandingkan versi angka ("1.10.0" > "1.9.2", "1.4" == "1.4.0"). Negatif bila a < b. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((x) => Number.parseInt(x, 10) || 0);
  const pb = b.split(".").map((x) => Number.parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export interface DownloadVersionGroup {
  version: string | null;
  uploadedAt: string;
  files: DownloadEntry[];
}

export interface DownloadToolGroup {
  tool: DownloadTool;
  /** Versi terbaru dulu. Untuk panduan: satu grup per berkas, terbaru diperbarui dulu. */
  versions: DownloadVersionGroup[];
}

/** Kelompokkan isi manifest per alat → per versi (terbaru di atas). */
export function groupDownloads(files: DownloadEntry[]): DownloadToolGroup[] {
  const out: DownloadToolGroup[] = [];
  for (const tool of DOWNLOAD_TOOLS) {
    let mine = files.filter((f) => f.tool === tool);
    // Sejak v1.8, satu versi NexbillAgent punya DUA berkas di public/downloads: paket lengkap
    // NexbillAgent-<versi>.zip (.exe + adb.exe + DLL, untuk pemasangan manual) DAN NexbillAgent-<versi>.exe
    // telanjang (hanya .exe, dipakai mesin update otomatis lewat URL). Yang telanjang TIDAK boleh tampil
    // sebagai tombol unduh — tanpa adb.exe ia tidak lengkap untuk pemasangan baru. Sembunyikan .exe bila
    // ada .zip untuk versi yang sama; versi lama yang hanya ber-.exe (mis. 1.5.0) tetap tampil.
    if (tool === "nexbill-agent") {
      const zipVersions = new Set(mine.filter((f) => /\/NexbillAgent-[\d.]+\.zip$/i.test(f.path)).map((f) => f.version));
      mine = mine.filter((f) => !(/\/NexbillAgent-[\d.]+\.exe$/i.test(f.path) && zipVersions.has(f.version)));
    }
    if (!mine.length) continue;
    let versions: DownloadVersionGroup[];
    if (tool === "guides") {
      versions = mine
        .map((f) => ({ version: null, uploadedAt: f.uploadedAt, files: [f] }))
        .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
    } else {
      const byVersion = new Map<string, DownloadEntry[]>();
      for (const f of mine) {
        const key = f.version ?? "";
        byVersion.set(key, [...(byVersion.get(key) ?? []), f]);
      }
      versions = [...byVersion.entries()]
        .map(([version, fs]) => ({
          version: version || null,
          uploadedAt: fs.map((f) => f.uploadedAt).sort().at(-1) ?? "",
          files: [...fs].sort((a, b) => (a.variant ?? "").localeCompare(b.variant ?? "")),
        }))
        .sort((a, b) => compareVersions(b.version ?? "0", a.version ?? "0") || b.uploadedAt.localeCompare(a.uploadedAt));
    }
    out.push({ tool, versions });
  }
  return out;
}

/** Nama berkas tanpa folder & ekstensi — kunci teks panduan ("panduan-nexbill-tv"). */
export function guideSlug(path: string): string {
  return (path.split("/").pop() ?? path).replace(/\.html?$/i, "");
}

/** "37195374" → "35,5 MB" (desimal koma untuk Indonesia; locale lain pakai titik). */
export function formatBytes(bytes: number, locale = "id-ID"): string {
  const units = ["B", "KB", "MB", "GB"];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  const digits = i === 0 ? 0 : v < 10 ? 1 : v < 100 ? 1 : 0;
  return `${v.toLocaleString(locale, { maximumFractionDigits: digits, minimumFractionDigits: i === 0 ? 0 : digits })} ${units[i]}`;
}
