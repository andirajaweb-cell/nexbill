import { describe, expect, it } from "vitest";
import { derivePcKey, maintenancePin, newPairingKeyPair, pairConfirm, pairProof, safeEqualHex, signPcBody, utcDay, verifyPcBody } from "./crypto";
import { buildCommandBody, validatePcKey } from "./protocol";

/**
 * Nilai uji TETAP. Angka-angka yang sama dipakai nexbill-agent-dist/tools/selftest.js dan pengujian
 * NEXBILL PC Agent Windows — kalau salah satu sisi mengubah cara menghitung, uji ini gagal duluan.
 */
const V = {
  agentPriv: "1f".repeat(32),
  pcPriv: "2e".repeat(32),
  code: "482913",
  pcId: "pc7f3a9c21d0e4b8aa",
  agentPub: "BGv4XV/oRZixDKYZnsCczX013NcZX90dx3N6DGcAbvJRuVLyXuwd7tH8oZGDiZBGY1fTFK37fpdguNmvyPOala0=",
  pcPub: "BAObhS22IkCKvlihjA8FZjGmykss/uwZiq4lAXytCdTo4gi2FuDcV3Wl2EB3XTja/UZ22jQQAhXovoV77SukrDA=",
  proof: "88ebd0ea4dfa1e9f452f1fcee351b3ae63bbfe868c08818cbcebd2c7f1f205cf",
  confirm: "f82fb80de7ba8070fb6e0426bab48e8d62d8e7de230e7443b37cd1f41d2d0303",
  key: "ir-aqaYBXAoeGM95ZjttH5RD2YiztlDPeLS2JBxbKz0",
  nonce: "0123456789abcdef0123456789abcdef",
  sig: "c810f7bc99e215f4ec0194e24e9e1a526ccac0354664aa162bda58b7b2251381",
};

describe("pairing ECDH", () => {
  const agent = newPairingKeyPair(V.agentPriv);
  const pc = newPairingKeyPair(V.pcPriv);

  it("kunci publik tak-terkompresi base64 sesuai nilai uji", () => {
    expect(agent.publicKey).toBe(V.agentPub);
    expect(pc.publicKey).toBe(V.pcPub);
  });

  it("proof dan confirm diikat ke kode di layar", () => {
    expect(pairProof(V.code, V.agentPub)).toBe(V.proof);
    expect(pairConfirm(V.code, V.pcPub, V.agentPub)).toBe(V.confirm);
    expect(pairProof("482914", V.agentPub)).not.toBe(V.proof);
  });

  it("kedua sisi menurunkan kunci yang sama, dan kunci itu tidak pernah dikirim", () => {
    const k1 = derivePcKey(agent.secretFor(V.pcPub), V.pcId);
    const k2 = derivePcKey(pc.secretFor(V.agentPub), V.pcId);
    expect(k1).toBe(V.key);
    expect(k2).toBe(V.key);
    expect(validatePcKey(k1)).toBe(k1);
  });

  it("kunci bergantung pada pcId (salt)", () => {
    expect(derivePcKey(agent.secretFor(V.pcPub), "pcaaaaaaaaaaaaaaaa")).not.toBe(V.key);
  });
});

describe("tanda tangan perintah", () => {
  const body = buildCommandBody({ pcId: V.pcId, cmd: "unlock", nonce: V.nonce, args: { remainingMs: 3_600_000 } });

  it("body berurutan tetap dan HMAC sesuai nilai uji", () => {
    expect(body).toBe('{"v":1,"pcId":"pc7f3a9c21d0e4b8aa","cmd":"unlock","nonce":"0123456789abcdef0123456789abcdef","args":{"remainingMs":3600000}}');
    expect(signPcBody(V.key, body)).toBe(V.sig);
  });

  it("verifikasi menolak body yang diubah satu karakter, kunci lain, atau tanda tangan rusak", () => {
    expect(verifyPcBody(V.key, body, V.sig)).toBe(true);
    expect(verifyPcBody(V.key, body.replace("3600000", "9600000"), V.sig)).toBe(false);
    expect(verifyPcBody("A".repeat(43), body, V.sig)).toBe(false);
    expect(verifyPcBody(V.key, body, "zz")).toBe(false);
  });

  it("safeEqualHex", () => {
    expect(safeEqualHex(V.proof, V.proof)).toBe(true);
    expect(safeEqualHex(V.proof, V.confirm)).toBe(false);
    expect(safeEqualHex(V.proof, "abc")).toBe(false);
  });
});

describe("PIN perawatan harian", () => {
  it("sama dengan NEXBILL PC Agent (nexbill-pc-agent/tools/selftest.js)", () => {
    expect(maintenancePin(V.key, "2026-12-21")).toBe("269160");
    expect(maintenancePin(V.key, "2026-12-22")).toBe("712875");
    expect(utcDay(Date.parse("2026-12-21T23:30:00Z"))).toBe("2026-12-21");
  });
});
