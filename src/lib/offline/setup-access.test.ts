import { describe, expect, it } from "vitest";
import { canRunOfflineSetup, toCachedLocalControl } from "./setup-access";

describe("Langkah Mode Offline", () => {
  it("hanya Owner/superuser, Manager, dan Kasir", () => {
    for (const r of ["owner", "superuser", "manager", "cashier"]) expect(canRunOfflineSetup(r), r).toBe(true);
    for (const r of ["accountant", "kitchen", "supervisor", "", null, undefined]) expect(canRunOfflineSetup(r), String(r)).toBe(false);
  });
  it("menyimpan hanya agent Kontrol Lokal yang punya alamat valid", () => {
    const now = new Date("2026-12-14T03:00:00Z");
    const v = toCachedLocalControl(
      "o1",
      [
        { name: "PC Kasir", supportsLocal: true, urls: ["http://192.168.1.10:8787", "javascript:alert(1)"], pin: "123456", covered: [{}, {}] },
        { name: "Agent lama", supportsLocal: false, urls: ["http://192.168.1.11:8787"], pin: "1", covered: [] },
        { name: "Belum lapor", supportsLocal: true, urls: [], pin: null, covered: [] },
      ],
      now
    );
    expect(v).toEqual({ outletId: "o1", savedAt: now.toISOString(), agents: [{ name: "PC Kasir", urls: ["http://192.168.1.10:8787"], pin: "123456", units: 2 }] });
  });
});
