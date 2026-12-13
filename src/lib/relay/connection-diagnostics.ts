/**
 * Relay Reliability v2 (2026-12-13) — diagnosa koneksi agent di Relay Hub. MURNI (diuji di
 * connection-diagnostics.test.ts), tanpa DB/jaringan.
 *
 * Dulu event `close` hanya mencatat "terputus", sehingga koneksi yang ditutup normal, jaringan
 * putus, dan pemutusan karena heartbeat tidak bisa dibedakan. Sekarang setiap putus mencatat kode +
 * alasan WebSocket, lama koneksi, dan berapa lama sejak ping terakhir.
 */

/** Arti kode close WebSocket (RFC 6455 + kode umum proxy/Cloudflare). */
export function closeCodeLabel(code: number | null | undefined): string {
  switch (code) {
    case 1000:
      return "ditutup normal";
    case 1001:
      return "pihak lain pergi (agent ditutup / server restart)";
    case 1005:
      return "tanpa kode";
    case 1006:
      return "putus tidak normal (jaringan/TCP terputus tanpa salam penutup)";
    case 1008:
      return "pelanggaran kebijakan";
    case 1009:
      return "pesan terlalu besar";
    case 1011:
      return "galat di server";
    case 1012:
      return "server restart";
    case 1013:
      return "coba lagi nanti";
    case 1015:
      return "TLS gagal";
    default:
      return code == null ? "tidak diketahui" : code >= 4000 ? "kode aplikasi" : "kode lain";
  }
}

/** "1j 2m 3d" — ringkas untuk log. */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "?";
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h) return `${h}j ${m}m ${s}d`;
  if (m) return `${m}m ${s}d`;
  return `${s}d`;
}

export interface CloseInfo {
  code?: number | null;
  reason?: string | null;
  connectedAt: number;
  lastPingAt: number;
  now: number;
}

/** Satu kalimat log: "close 1006 (putus tidak normal …), alasan "-", tersambung 3m 2d, ping terakhir 41d lalu". */
export function describeClose(info: CloseInfo): string {
  const reason = (info.reason ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  const code = info.code ?? null;
  return [
    `close ${code ?? "-"} (${closeCodeLabel(code)})`,
    `alasan "${reason || "-"}"`,
    `tersambung ${formatDuration(info.now - info.connectedAt)}`,
    `ping terakhir ${formatDuration(info.now - info.lastPingAt)} lalu`,
  ].join(", ");
}

/** Agent tidak mengirim ping melewati batas → diputus. */
export function heartbeatExpired(lastPingAt: number, now: number, timeoutMs: number): boolean {
  return now - lastPingAt > timeoutMs;
}
