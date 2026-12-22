import type { DownloadTool } from "./catalog";
import { guideSlug } from "./catalog";

/**
 * Nama & deskripsi alat/panduan di menu Downloads dan notifikasi (kamus dict-downloads.ts). Kunci
 * ditulis literal (bukan `downloads.tool.${x}`) agar hardcoded-text.test.ts bisa memeriksanya.
 */
type T = (key: string, fallback: string) => string;

export function downloadToolName(tool: DownloadTool, t: T): string {
  switch (tool) {
    case "nexbill-tv":
      return t("downloads.tool.nexbill-tv.name", "NEXBILL TV (Android TV)");
    case "nexbill-agent":
      return t("downloads.tool.nexbill-agent.name", "NexbillAgent (Windows)");
    case "guides":
      return t("downloads.tool.guides.name", "Panduan");
    default:
      return t("downloads.tool.ps3-driver.name", "Driver Stik PS3 (Windows)");
  }
}

export function downloadToolDesc(tool: DownloadTool, t: T): string {
  switch (tool) {
    case "nexbill-tv":
      return t("downloads.tool.nexbill-tv.desc", "Aplikasi di Android TV: timer, kunci layar saat waktu habis, dan panel kasir dengan PIN staf. Di TV, cukup pasang lewat aplikasi Downloader dengan alamat nexbill.id/tvapk.");
    case "nexbill-agent":
      return t("downloads.tool.nexbill-agent.desc", "Program di PC kasir untuk menyalakan/mematikan TV otomatis, termasuk Kontrol Lokal saat internet putus. Versi 1.0–1.4 masih bernama NexbillRelay.");
    case "guides":
      return t("downloads.tool.guides.desc", "Panduan langkah demi langkah — buka di browser, cetak, atau simpan sebagai PDF.");
    default:
      return t("downloads.tool.ps3-driver.desc", "DsHidMini dari Nefarius — agar stik PS3 terbaca di PC Windows.");
  }
}

/** Satu baris di notifikasi rilis: untuk apa & di mana dipasang (siapa yang perlu mengunduh). */
export function downloadToolNotice(tool: DownloadTool, t: T): string {
  switch (tool) {
    case "nexbill-tv":
      return t("downloads.tool.nexbill-tv.notice", "Dipasang di TV Android bilik (bukan di PC), untuk outlet yang pakai Android/Google TV. Di TV, pasang lewat aplikasi Downloader: nexbill.id/tvapk.");
    case "nexbill-agent":
      return t("downloads.tool.nexbill-agent.notice", "Dipasang di PC Windows kasir. Perbarui bila agent lama belum bisa mengontrol TV Samsung, LG, VIDAA, atau Coocaa — begitu terpasang, versi berikutnya datang sendiri.");
    case "guides":
      return t("downloads.tool.guides.notice", "Panduan untuk pemilik, kasir, dan teknisi — buka di browser atau simpan sebagai PDF.");
    default:
      return t("downloads.tool.ps3-driver.notice", "Dipasang di PC Windows bila stik PS3 tidak terbaca di warnet/PC. Tidak perlu untuk konsol PlayStation biasa.");
  }
}

/** Nama panduan; panduan baru tanpa terjemahan memakai nama berkasnya. */
export function downloadGuideName(path: string, t: T): string {
  const slug = guideSlug(path);
  switch (slug) {
    case "panduan-nexbillagent":
      return t("downloads.guide.panduan-nexbillagent", "Panduan NexbillAgent (Windows)");
    case "panduan-android":
      return t("downloads.guide.panduan-android", "Panduan Agent di HP Android (Termux)");
    case "panduan-nexbill-tv":
      return t("downloads.guide.panduan-nexbill-tv", "Panduan NEXBILL TV");
    case "panduan-kontrol-perangkat":
      return t("downloads.guide.panduan-kontrol-perangkat", "Panduan Kontrol Perangkat");
    case "katalog-fitur-nexbill":
      return t("downloads.guide.katalog-fitur-nexbill", "Katalog Fitur NEXBILL");
    default: {
      const words = slug.replace(/[-_]+/g, " ").trim();
      return words.charAt(0).toUpperCase() + words.slice(1);
    }
  }
}
