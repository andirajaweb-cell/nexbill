/**
 * Aplikasi Android NEXBILL (id.nexbill.app) masih di jalur UJI TERTUTUP Google Play (2026-12-13).
 * Google Play hanya membuka halaman uji untuk akun Google yang terdaftar sebagai penguji. Cara
 * yang dipakai: daftar penguji di Play Console = sebuah Google Group; calon penguji bergabung ke
 * grup itu sendiri (dengan akun Google yang SAMA dengan Play Store di HP-nya), lalu membuka link
 * opt-in. Tanpa Google Group, admin menambahkan email penguji satu per satu di Play Console
 * (daftar emailnya bisa disalin dari Platform Admin › Penguji Android).
 *
 * Isi NEXT_PUBLIC_PLAY_TESTER_GROUP_URL di Vercel dengan alamat grup, mis.
 * https://groups.google.com/g/nexbill-penguji — kosong = langkah "kirim email ke admin".
 * Setelah rilis produksi, isi PLAY_STORE_URL di app/landing-showcase.tsx dan matikan BETA.
 */
export const ANDROID_PACKAGE = "id.nexbill.app";

/** Masih uji tertutup? Set false saat aplikasi sudah rilis produksi. */
export const ANDROID_CLOSED_TESTING = true;

/** Halaman "jadi penguji" Google Play (opt-in) — hanya terbuka untuk akun yang terdaftar. */
export const PLAY_OPT_IN_URL = `https://play.google.com/apps/testing/${ANDROID_PACKAGE}`;

/** Halaman aplikasi di Play Store (terbuka untuk penguji setelah opt-in). */
export const PLAY_LISTING_URL = `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`;

/** Google Group penguji (diisi lewat env). Hanya https://groups.google.com yang diterima. */
export function playTesterGroupUrl(): string | null {
  const raw = (process.env.NEXT_PUBLIC_PLAY_TESTER_GROUP_URL ?? "").trim();
  return /^https:\/\/groups\.google\.com\/[\w\-./]+$/.test(raw) ? raw : null;
}

/** Halaman panduan NEXBILL (publik) — dikirim ke pendaftar trial. */
export const ANDROID_BETA_PATH = "/android-beta";

/** Email yang dipakai Google Play harus akun Google: Gmail atau Google Workspace/akun Google lain. */
export function isLikelyGoogleAccount(email: string): boolean {
  return /@(gmail|googlemail)\.com$/i.test(email.trim());
}
