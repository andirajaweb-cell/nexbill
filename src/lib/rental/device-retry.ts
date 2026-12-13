/**
 * Relay Reliability v2 — perlindungan scheduler (2026-12-13). MURNI, diuji di device-retry.test.ts.
 *
 * Masalah: auto-stop sesi mematikan TV lewat Relay Agent. Bila agent sedang menyambung ulang
 * (beberapa detik setelah internet outlet berkedip), perintah gagal dengan "Relay agent tidak
 * terhubung" dan TIDAK PERNAH dicoba lagi — TV tetap menyala walau sesi sudah habis.
 *
 * Aturan coba ulang (sengaja sempit):
 *  1. Hanya kegagalan yang PASTI belum sampai ke perangkat: agent offline / terputus sebelum
 *     perintah dikirim / Relay Hub tidak terjangkau. TIMEOUT TIDAK dicoba ulang — perintahnya bisa
 *     saja sudah dijalankan TV, dan di TV Samsung perintah cadangan KEY_POWER adalah tombol toggle:
 *     mengulangnya bisa MENYALAKAN TV yang sudah mati.
 *  2. Bukan bila jalur cadangan (smart plug, dll.) sudah berhasil ("dipindah otomatis ke").
 *  3. Saat dicoba ulang, status unit divalidasi lagi: hanya bila unit itu masih TANPA sesi aktif.
 *     Perintah lama tidak boleh mematikan TV yang sudah dipakai sesi baru.
 *  4. Jeda bertambah (20d, 40d, 80d, 160d, 300d, 300d), paling lama 15 menit sejak gagal pertama.
 */

const RETRYABLE_MARKERS = [
  "Relay agent tidak terhubung", // hub: AGENT_OFFLINE
  "Relay agent terputus", // hub v2: AGENT_DISCONNECTED
  "Tidak bisa menghubungi Relay Hub", // app: HUB_UNREACHABLE
];
const BACKUP_SUCCEEDED_MARKER = "dipindah otomatis ke";

export const DEVICE_RETRY_MAX_ATTEMPTS = 6;
export const DEVICE_RETRY_WINDOW_MS = 15 * 60_000;
const BASE_DELAY_MS = 20_000;
const MAX_DELAY_MS = 300_000;

export function isRetryableDeviceFailure(warning: string | null | undefined): boolean {
  if (!warning) return false;
  if (warning.includes(BACKUP_SUCCEEDED_MARKER)) return false;
  return RETRYABLE_MARKERS.some((m) => warning.includes(m));
}

/** Jeda sebelum percobaan ke-(attempt+1). attempt = berapa kali sudah dicoba ulang. */
export function retryDelayMs(attempt: number): number {
  return Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** Math.max(0, attempt));
}

export interface DeviceOffRetry {
  unitId: string;
  sessionId: string;
  firstFailedAt: number;
  attempts: number;
  nextAt: number;
}

/** Antrean di memori proses scheduler (satu entri per unit — gagal baru menggantikan yang lama). */
export class DeviceOffRetryQueue {
  private byUnit = new Map<string, DeviceOffRetry>();

  enqueue(unitId: string, sessionId: string, now: number) {
    const prev = this.byUnit.get(unitId);
    if (prev && prev.sessionId === sessionId) return;
    this.byUnit.set(unitId, { unitId, sessionId, firstFailedAt: now, attempts: 0, nextAt: now + retryDelayMs(0) });
  }

  /** Entri yang sudah waktunya dicoba; entri kedaluwarsa dibuang. */
  due(now: number): DeviceOffRetry[] {
    const out: DeviceOffRetry[] = [];
    for (const [unitId, e] of this.byUnit) {
      if (now - e.firstFailedAt > DEVICE_RETRY_WINDOW_MS || e.attempts >= DEVICE_RETRY_MAX_ATTEMPTS) {
        this.byUnit.delete(unitId);
        continue;
      }
      if (e.nextAt <= now) out.push(e);
    }
    return out;
  }

  /** Hasil percobaan: "done" (berhasil / tidak perlu lagi) atau "retry" (gagal lagi dengan alasan yang boleh diulang). */
  settle(unitId: string, outcome: "done" | "retry", now: number) {
    const e = this.byUnit.get(unitId);
    if (!e) return;
    if (outcome === "done") {
      this.byUnit.delete(unitId);
      return;
    }
    e.attempts += 1;
    e.nextAt = now + retryDelayMs(e.attempts);
  }

  size() {
    return this.byUnit.size;
  }
}
