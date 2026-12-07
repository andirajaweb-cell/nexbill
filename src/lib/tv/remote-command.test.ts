import { describe, expect, it } from "vitest";
import { commandForTv, commandOf, sanitizeTvCommandInput, TV_COMMAND_TTL_MS, withCommand, withoutAckedCommand, type TvCommand } from "./remote-command";

const NOW = Date.parse("2026-12-07T10:00:00Z");
const cmd = (over: Partial<TvCommand> = {}): TvCommand => ({ id: "c1", kind: "staffUnlock", minutes: 10, issuedAt: new Date(NOW - 1000).toISOString(), byName: "Rina", ...over });

describe("perintah dashboard → NEXBILL TV", () => {
  it("kiriman dashboard divalidasi", () => {
    expect(sanitizeTvCommandInput({ kind: "lock" })).toEqual({ kind: "lock", minutes: null });
    expect(sanitizeTvCommandInput({ kind: "staffUnlock", minutes: 15 })).toEqual({ kind: "staffUnlock", minutes: 15 });
    expect(sanitizeTvCommandInput({ kind: "staffUnlock", minutes: 999 })).toBeNull();
    expect(sanitizeTvCommandInput({ kind: "startSession" })).toBeNull();
    expect(sanitizeTvCommandInput(null)).toBeNull();
  });

  it("perintah disimpan tanpa menghapus kunci tv_info lain", () => {
    const raw = withCommand(JSON.stringify({ nexbillApp: "1.2.8", deviceId: "abc" }), cmd());
    const o = JSON.parse(raw);
    expect(o.nexbillApp).toBe("1.2.8");
    expect(o.deviceId).toBe("abc");
    expect(commandOf(raw, NOW)?.id).toBe("c1");
  });

  it("perintah kedaluwarsa tidak dikirim ke TV", () => {
    const raw = withCommand(null, cmd({ issuedAt: new Date(NOW - TV_COMMAND_TTL_MS - 1000).toISOString() }));
    expect(commandOf(raw, NOW)).toBeNull();
    expect(withoutAckedCommand(raw, null, NOW)).not.toBeNull();
  });

  it("dihapus hanya saat TV mengonfirmasi id yang sama", () => {
    const raw = withCommand(JSON.stringify({ nexbillApp: "1.2.8" }), cmd());
    expect(withoutAckedCommand(raw, "lain", NOW)).toBeNull();
    expect(withoutAckedCommand(raw, null, NOW)).toBeNull();
    const cleared = withoutAckedCommand(raw, "c1", NOW);
    expect(JSON.parse(cleared as string)).toEqual({ nexbillApp: "1.2.8" });
    expect(withoutAckedCommand(JSON.stringify({ a: 1 }), "c1", NOW)).toBeNull();
  });

  it("balasan ke TV tidak membawa nama staf", () => {
    expect(commandForTv(cmd())).toEqual({ id: "c1", kind: "staffUnlock", minutes: 10 });
    expect(commandForTv(null)).toBeNull();
  });
});
