import { describe, expect, it } from "vitest";
import { isPrivateLanIPv4 } from "@/lib/relay/capabilities";
import {
  PC_AGENT_PORT,
  desiredPcState,
  sanitizePcAgentInfo,
  sanitizePcMessage,
  sanitizePcStatus,
  validatePairCode,
  validatePcDispatch,
  validatePcId,
  validatePcKey,
  validateRemainingMs,
} from "./protocol";

const KEY = "ir-aqaYBXAoeGM95ZjttH5RD2YiztlDPeLS2JBxbKz0";
const ID = "pc7f3a9c21d0e4b8aa";

describe("validasi dasar", () => {
  it("pcId, kode, kunci", () => {
    expect(validatePcId(ID)).toBe(ID);
    expect(validatePcId("PC-01")).toBeNull();
    expect(validatePcId("short")).toBeNull();
    expect(validatePairCode(" 482 913 ")).toBe("482913");
    expect(validatePairCode(482913)).toBe("482913");
    expect(validatePairCode("48291")).toBeNull();
    expect(validatePairCode("48291a")).toBeNull();
    expect(validatePcKey(KEY)).toBe(KEY);
    expect(validatePcKey(KEY + "=")).toBeNull();
  });

  it("sisa waktu", () => {
    expect(validateRemainingMs(undefined)).toBeUndefined();
    expect(validateRemainingMs(null)).toBeNull();
    expect(validateRemainingMs(1500.4)).toBe(1500);
    expect(validateRemainingMs(0)).toBe("invalid");
    expect(validateRemainingMs(-5)).toBe("invalid");
    expect(validateRemainingMs(25 * 3600_000)).toBe("invalid");
    expect(validateRemainingMs("60000")).toBe("invalid");
  });

  it("pesan dibersihkan dan dibatasi", () => {
    expect(sanitizePcMessage("  Waktu\n\ttinggal 5 menit  ")).toBe("Waktu tinggal 5 menit");
    expect(sanitizePcMessage("   ")).toBeNull();
    expect(sanitizePcMessage("x".repeat(500))!.length).toBe(200);
  });

  it("info & status dari PC dibersihkan", () => {
    expect(sanitizePcAgentInfo({ pcId: ID, name: " PC-07 ", version: "1.0.0", port: 8739, paired: true })).toEqual({ pcId: ID, name: "PC-07", version: "1.0.0", port: 8739, paired: true });
    expect(sanitizePcAgentInfo({ pcId: "bad id" })).toBeNull();
    expect(sanitizePcAgentInfo({ pcId: ID, port: 80 })).toBeNull();
    expect(sanitizePcStatus({ pcId: ID, locked: true, reason: "paused", remainingMs: 999, version: "1.0" })).toEqual({ pcId: ID, locked: true, remainingMs: null, reason: "paused", version: "1.0" });
    expect(sanitizePcStatus({ pcId: ID, locked: false, remainingMs: 60_000, reason: "paused", version: "1.0" })).toEqual({ pcId: ID, locked: false, remainingMs: 60_000, reason: null, version: "1.0" });
    expect(sanitizePcStatus({ pcId: ID })).toBeNull();
  });
});

describe("desiredPcState", () => {
  const now = Date.parse("2026-12-21T10:00:00Z");
  const base = { status: "running", startedAt: "2026-12-21T09:30:00Z", accumulatedPauseMs: 0, plannedMinutes: 60, extendedMinutes: 0 };

  it("tanpa sesi / selesai → kunci idle", () => {
    expect(desiredPcState(null, now)).toEqual({ cmd: "lock", reason: "idle" });
    expect(desiredPcState({ ...base, status: "finished" }, now)).toEqual({ cmd: "lock", reason: "idle" });
  });

  it("dijeda → kunci paused (PC ditinggal tidak boleh dipakai orang lain)", () => {
    expect(desiredPcState({ ...base, status: "paused" }, now)).toEqual({ cmd: "lock", reason: "paused" });
  });

  it("berjalan → buka dengan sisa waktu termasuk jeda & perpanjangan", () => {
    expect(desiredPcState(base, now)).toEqual({ cmd: "unlock", remainingMs: 30 * 60_000 });
    expect(desiredPcState({ ...base, accumulatedPauseMs: 5 * 60_000, extendedMinutes: 15 }, now)).toEqual({ cmd: "unlock", remainingMs: 50 * 60_000 });
  });

  it("main bebas → buka tanpa batas; waktu habis → kunci time_up", () => {
    expect(desiredPcState({ ...base, plannedMinutes: null }, now)).toEqual({ cmd: "unlock", remainingMs: null });
    expect(desiredPcState({ ...base, plannedMinutes: 30 }, now)).toEqual({ cmd: "lock", reason: "time_up" });
  });
});

describe("validatePcDispatch", () => {
  const v = (action: Parameters<typeof validatePcDispatch>[0], ip: unknown, pc: unknown, port: unknown = undefined) => validatePcDispatch(action, ip, port, pc, isPrivateLanIPv4);

  it("pcScan tidak butuh tujuan", () => {
    expect(v("pcScan", undefined, {})).toEqual({ ok: true, ip: "", port: PC_AGENT_PORT, pc: {} });
  });

  it("IP harus LAN, port bawaan 8739", () => {
    expect(v("pcState", "8.8.8.8", { id: ID, key: KEY }).ok).toBe(false);
    expect(v("pcState", "192.168.1.20", { id: ID, key: KEY })).toEqual({ ok: true, ip: "192.168.1.20", port: 8739, pc: { id: ID, key: KEY } });
    expect(v("pcState", "192.168.1.20", { id: ID, key: KEY }, 22).ok).toBe(false);
  });

  it("pcPair hanya meneruskan kode", () => {
    expect(v("pcPair", "10.0.0.5", { code: "482913", key: KEY, text: "x" })).toEqual({ ok: true, ip: "10.0.0.5", port: 8739, pc: { code: "482913" } });
    expect(v("pcPair", "10.0.0.5", { code: "12" }).ok).toBe(false);
  });

  it("perintah lain butuh id + kunci yang sah", () => {
    expect(v("pcLock", "10.0.0.5", { id: ID }).ok).toBe(false);
    expect(v("pcLock", "10.0.0.5", { id: ID, key: KEY })).toEqual({ ok: true, ip: "10.0.0.5", port: 8739, pc: { id: ID, key: KEY, reason: "staff" } });
    expect(v("pcLock", "10.0.0.5", { id: ID, key: KEY, reason: "paused" })).toMatchObject({ pc: { reason: "paused" } });
  });

  it("pcUnlock wajib menyebut sisa waktu (null = bebas)", () => {
    expect(v("pcUnlock", "10.0.0.5", { id: ID, key: KEY }).ok).toBe(false);
    expect(v("pcUnlock", "10.0.0.5", { id: ID, key: KEY, remainingMs: null })).toMatchObject({ ok: true, pc: { remainingMs: null } });
    expect(v("pcUnlock", "10.0.0.5", { id: ID, key: KEY, remainingMs: 60_000, text: "buang" })).toEqual({ ok: true, ip: "10.0.0.5", port: 8739, pc: { id: ID, key: KEY, remainingMs: 60_000 } });
  });

  it("pesan & daya divalidasi", () => {
    expect(v("pcMessage", "10.0.0.5", { id: ID, key: KEY, text: "  " }).ok).toBe(false);
    expect(v("pcMessage", "10.0.0.5", { id: ID, key: KEY, text: "Ke kasir ya" })).toMatchObject({ pc: { text: "Ke kasir ya" } });
    expect(v("pcPower", "10.0.0.5", { id: ID, key: KEY, power: "format" }).ok).toBe(false);
    expect(v("pcPower", "10.0.0.5", { id: ID, key: KEY, power: "restart" })).toMatchObject({ pc: { power: "restart" } });
  });

  it("bahasa PC ikut perintah bertanda tangan; kode tak dikenal dibuang; pcPair tanpa bahasa", () => {
    expect(v("pcLock", "10.0.0.5", { id: ID, key: KEY, lang: "th" })).toEqual({ ok: true, ip: "10.0.0.5", port: 8739, pc: { id: ID, key: KEY, lang: "th", reason: "staff" } });
    expect(v("pcUnlock", "10.0.0.5", { id: ID, key: KEY, remainingMs: null, lang: "fil" })).toMatchObject({ pc: { lang: "fil" } });
    expect(v("pcState", "10.0.0.5", { id: ID, key: KEY, lang: "xx" })).toEqual({ ok: true, ip: "10.0.0.5", port: 8739, pc: { id: ID, key: KEY } });
    expect(v("pcPair", "10.0.0.5", { code: "482913", lang: "en" })).toMatchObject({ pc: { code: "482913" } });
    expect(v("pcPair", "10.0.0.5", { code: "482913", lang: "en" })).not.toMatchObject({ pc: { lang: "en" } });
  });
});
