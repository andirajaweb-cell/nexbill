import { describe, expect, it } from "vitest";
import { closeCodeLabel, describeClose, formatDuration, heartbeatExpired } from "./connection-diagnostics";

describe("diagnosa koneksi agent", () => {
  it("label kode close", () => {
    expect(closeCodeLabel(1000)).toBe("ditutup normal");
    expect(closeCodeLabel(1006)).toContain("tidak normal");
    expect(closeCodeLabel(4001)).toBe("kode aplikasi");
    expect(closeCodeLabel(undefined)).toBe("tidak diketahui");
  });
  it("durasi ringkas", () => {
    expect(formatDuration(5_400)).toBe("5d");
    expect(formatDuration(125_000)).toBe("2m 5d");
    expect(formatDuration(3_723_000)).toBe("1j 2m 3d");
    expect(formatDuration(-1)).toBe("?");
  });
  it("kalimat log lengkap", () => {
    const s = describeClose({ code: 1006, reason: "", connectedAt: 0, lastPingAt: 140_000, now: 181_000 });
    expect(s).toBe('close 1006 (putus tidak normal (jaringan/TCP terputus tanpa salam penutup)), alasan "-", tersambung 3m 1d, ping terakhir 41d lalu');
  });
  it("batas heartbeat tetap 45 detik (lebih dari, bukan sama dengan)", () => {
    expect(heartbeatExpired(0, 45_000, 45_000)).toBe(false);
    expect(heartbeatExpired(0, 45_001, 45_000)).toBe(true);
  });
});
