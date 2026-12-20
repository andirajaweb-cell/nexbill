import { LAN_TV_BRAND, isLanTvPlatform, type LanTvPlatform } from "@/lib/relay/capabilities";
/**
 * Unit mana yang boleh — dan yang benar-benar BISA — memakai TV Screensaver. MURNI: tanpa db,
 * supaya aturannya bisa diuji dan dipakai ulang di service maupun di mana pun nanti.
 *
 * ATURAN DARI PEMILIK (2026-09-23): fitur ini untuk setup TV Android, BUKAN untuk TV analog dan
 * BUKAN untuk Smart TV (yang di outlet dikontrol smart plug Tuya / Tasmota MQTT).
 *
 * Alasan teknis di balik tiap keputusan, supaya tidak dilonggarkan tanpa sengaja:
 *
 *   - TV analog: tidak punya sistem operasi. Tidak ada yang bisa membuka halaman /tv.
 *
 *   - Smart TV non-Android (Tizen, webOS, dll.): secara teori punya browser, tapi dua hal membuatnya
 *     tidak bisa berjalan sendiri. (1) NEXBILL tidak punya jalur kontrol apa pun ke OS itu, jadi
 *     tidak ada yang bisa memindahkan layar dari input HDMI PlayStation ke halaman screensaver —
 *     TV akan diam di input HDMI menampilkan "No Signal". (2) Unit smart TV di outlet dikontrol
 *     smart plug yang MEMUTUS DAYA saat sesi berhenti (lihat stopRentalSession), jadi layarnya mati
 *     tepat pada saat screensaver seharusnya muncul.
 *
 *   - TV Android + ADB (android_tv_adb / android_tv_relay): jalur yang paling cocok. TV tidak
 *     pernah kehilangan daya, dan NEXBILL sudah punya saluran perintah ke dalam TV-nya. Satu
 *     catatan jujur: saat ini perintah "sesi selesai" adalah KEYCODE_SLEEP (lihat adbSleep di
 *     lib/devices/adb-shell.ts), jadi layar ditidurkan dan screensaver baru tampil setelah TV
 *     dibangunkan lagi.
 *
 *   - TV Android + smart plug: DIIZINKAN tapi diberi peringatan, bukan diblokir. NEXBILL tidak
 *     bisa tahu apa yang dicolokkan ke plug itu. Kalau plug-nya memutus daya TV, screensaver tidak
 *     akan pernah tampil; tapi kalau plug hanya mengontrol konsol, TV tetap menyala dan fitur ini
 *     berjalan normal. Memblokirnya akan menghukum setup kedua yang sah.
 *
 *   - TV Android tanpa perangkat kontrol: diizinkan. TV tetap menyala, hanya saja tidak ada yang
 *     otomatis memindahkan input kembali ke screensaver setelah sesi — staf yang melakukannya.
 *
 *   - TV Android dengan aplikasi NEXBILL TV (2026-10, lib/tv/app-marker.ts): jalur utama, TANPA ADB.
 *     Aplikasi di TV mengambil status sesi dari dashboard setiap ±5 detik dan sendiri yang membuka
 *     HDMI game (mulai/lanjutkan) atau menguncinya (selesai/jeda/waktu habis). Relay/ADB tidak
 *     diperlukan; smart plug tetap diberi peringatan karena bisa memutus daya TV.
 */

export type TvEligibilityLevel = "ready" | "warning" | "unsupported";

export interface TvEligibility {
  level: TvEligibilityLevel;
  /** Label singkat untuk lencana di dashboard. */
  label: string;
  /** Satu-dua kalimat untuk merchant: apa artinya, dan kalau perlu, apa yang harus dilakukan. */
  reason: string;
  /** Jenis kontrol yang terdeteksi — dipakai dashboard untuk mengelompokkan unit. */
  control: "app" | "adb" | "smart_plug" | "none" | "n/a";
}

/** Disalin dari SMART_PLUG_PROTOCOLS / ANDROID_TV_PROTOCOLS di lib/subscription/config.ts — dan diuji tetap sinkron (lihat eligibility.test.ts). */
const SMART_PLUG = new Set(["tuya", "tasmota_mqtt", "sonoff_ewelink", "http_generic", "cozylife_relay"]);
const ADB = new Set(["android_tv_adb", "android_tv_relay"]);

/** v1.6: jenis TV di balik perangkat android_tv_relay — "samsung"/"lg" dikontrol lewat jaringan lokal TV-nya. */
export function relayPlatformOf(deviceProtocol: string | null | undefined, deviceConfig: string | null | undefined): LanTvPlatform | null {
  if (deviceProtocol !== "android_tv_relay" || !deviceConfig) return null;
  try {
    const p = (JSON.parse(deviceConfig) as { platform?: unknown }).platform;
    return isLanTvPlatform(p) ? p : null;
  } catch {
    return null;
  }
}

export function assessTvEligibility(
  tvType: string | null | undefined,
  deviceProtocol: string | null | undefined,
  hasTvApp = false,
  relayPlatform: LanTvPlatform | null = null
): TvEligibility {
  if (tvType === "analog_tv") {
    return {
      level: "unsupported",
      label: "Tidak didukung",
      reason: "TV analog tidak punya sistem operasi, jadi tidak bisa membuka halaman screensaver NEXBILL.",
      control: "n/a",
    };
  }

  // v1.6: Smart TV Samsung (Tizen) / LG (webOS) yang dikontrol NexbillAgent lewat jaringan lokal:
  // TV masuk standby (tidak diputus listriknya) dan agent bisa membuka halaman screensaver di browser
  // TV. Diizinkan dengan peringatan — browser bawaan sebagian model Samsung menolak dibuka dari jaringan.
  if (tvType === "smart_tv" && relayPlatform) {
    const brand = LAN_TV_BRAND[relayPlatform];
    // v1.8: VIDAA & Coocaa hanya bisa pindah HDMI + standby lewat jaringan — screensaver tidak bisa dibuka.
    if (relayPlatform === "vidaa" || relayPlatform === "coocaa") {
      return {
        level: "warning",
        label: `Perlu dicek — TV ${brand}`,
        reason: `TV ${brand} ini dikontrol NexbillAgent lewat jaringan lokal: pindah ke HDMI konsol saat sesi mulai dan masuk standby saat selesai, tanpa memutus listrik. Halaman screensaver NEXBILL belum bisa dibuka di TV ini, jadi TV cukup ditidurkan.`,
        control: "adb",
      };
    }
    return {
      level: "warning",
      label: `Perlu dicek — TV ${brand}`,
      reason: `TV ${brand} ini dikontrol NexbillAgent lewat jaringan lokal: saat sesi selesai TV masuk standby atau membuka screensaver, tanpa memutus listrik. Uji "Buka screensaver" di Pengaturan Layar — bila model TV ini menolaknya, TV cukup ditidurkan.`,
      control: "adb",
    };
  }

  if (tvType === "smart_tv") {
    return {
      level: "unsupported",
      label: "Tidak didukung",
      reason:
        "Smart TV non-Android tidak didukung: NEXBILL tidak bisa memindahkan layarnya dari input PlayStation ke screensaver, dan smart plug memutus dayanya saat sesi selesai. Kalau TV ini sebenarnya TV Android / Google TV, ubah Tipe TV unit ini di menu Rental PS.",
      control: "n/a",
    };
  }

  if (tvType !== "android_tv") {
    return {
      level: "unsupported",
      label: "Tidak didukung",
      reason: "Tipe TV unit ini belum diisi. Atur Tipe TV-nya menjadi Android TV di menu Rental PS.",
      control: "n/a",
    };
  }

  if (hasTvApp && !(deviceProtocol && SMART_PLUG.has(deviceProtocol))) {
    return {
      level: "ready",
      label: "Siap — aplikasi NEXBILL TV",
      reason:
        "Dikontrol aplikasi NEXBILL TV di TV ini: mulai, jeda, perpanjang, pindah, dan selesai dari dashboard membuka atau mengunci layar game dalam ±5 detik — tanpa ADB atau relay.",
      control: "app",
    };
  }

  if (deviceProtocol && ADB.has(deviceProtocol)) {
    return {
      level: "ready",
      label: "Siap — kontrol ADB",
      reason:
        "Setup paling cocok: TV tidak pernah kehilangan daya dan NEXBILL sudah terhubung ke TV-nya. Catatan: saat sesi selesai, TV saat ini masih ditidurkan (sleep), jadi screensaver tampil setelah TV dibangunkan.",
      control: "adb",
    };
  }

  if (deviceProtocol && SMART_PLUG.has(deviceProtocol)) {
    return {
      level: "warning",
      label: "Perlu dicek — smart plug",
      reason:
        "TV Android ini dikontrol smart plug. Kalau plug itu memutus daya TV, screensaver tidak akan pernah tampil setelah sesi selesai. Saran: kontrol TV-nya lewat Android TV (Relay Agent) di Kontrol Perangkat, dan pakai smart plug hanya untuk konsol.",
      control: "smart_plug",
    };
  }

  return {
    level: "ready",
    label: "Siap — tanpa kontrol",
    reason:
      "TV tetap menyala karena tidak dikontrol perangkat apa pun. Pasang aplikasi NEXBILL TV di TV ini (tanpa ADB) supaya layar game terbuka dan terkunci otomatis mengikuti sesi dari dashboard.",
    control: "none",
  };
}

/** Boleh dipasangkan layar? Hanya "unsupported" yang ditolak. */
export function canPairScreen(e: TvEligibility): boolean {
  return e.level !== "unsupported";
}
