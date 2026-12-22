import { createECDH, createHmac, hkdfSync, timingSafeEqual } from "node:crypto";

/**
 * Kriptografi protokol LAN PC Agent (lihat ./protocol.ts). Server-only (node:crypto) — dipakai unit
 * test sebagai rujukan, dan nilai uji di crypto.test.ts WAJIB sama persis dengan yang dipakai
 * nexbill-agent-dist/tools/selftest.js dan pengujian PC Agent Windows.
 *
 * Pairing (ECDH P-256, kunci publik = titik tak-terkompresi, base64 standar):
 *   1. NexbillAgent → PC  : { v:1, agentPub, proof = pairProof(code, agentPub) }
 *   2. PC memeriksa proof (kode yang tampil di layarnya), lalu → { pcId, pcPub, confirm = pairConfirm(code, pcPub, agentPub), name, version }
 *   3. NexbillAgent memeriksa confirm, lalu keduanya menghitung kunci = derivePcKey(ECDH(agentPriv, pcPub), pcId).
 * Kunci tidak pernah lewat jaringan. Penyadap pasif di LAN (mis. pelanggan warnet) tidak mendapat kunci;
 * yang tersisa hanya penyerang aktif yang mencegat TEPAT saat staf memasangkan PC — risiko yang diterima
 * dan dicatat di PC-AGENT-DESIGN.md §8.
 */

export const PAIR_LABEL_1 = "nexbill-pc-pair-1";
export const PAIR_LABEL_2 = "nexbill-pc-pair-2";
export const PC_KEY_INFO = "nexbill-pc-key-1";

const hmacHex = (key: string | Buffer, msg: string) => createHmac("sha256", key).update(msg, "utf8").digest("hex");

export function pairProof(code: string, agentPub: string): string {
  return hmacHex(code, `${PAIR_LABEL_1}|${agentPub}`);
}

export function pairConfirm(code: string, pcPub: string, agentPub: string): string {
  return hmacHex(code, `${PAIR_LABEL_2}|${pcPub}|${agentPub}`);
}

/** HKDF-SHA256(rahasia ECDH, salt = pcId, info = PC_KEY_INFO) → 32 byte, base64url tanpa padding. */
export function derivePcKey(sharedSecret: Buffer, pcId: string): string {
  return Buffer.from(hkdfSync("sha256", sharedSecret, Buffer.from(pcId, "utf8"), Buffer.from(PC_KEY_INFO, "utf8"), 32)).toString("base64url");
}

/** HMAC-SHA256(kunci perangkat, body mentah) hex — nilai header X-Nexbill-Sig. */
export function signPcBody(keyB64url: string, rawBody: string): string {
  return hmacHex(Buffer.from(keyB64url, "base64url"), rawBody);
}

export function verifyPcBody(keyB64url: string, rawBody: string, sigHex: string): boolean {
  if (!/^[0-9a-f]{64}$/.test(sigHex)) return false;
  const expected = Buffer.from(signPcBody(keyB64url, rawBody), "hex");
  return timingSafeEqual(expected, Buffer.from(sigHex, "hex"));
}

export function safeEqualHex(a: string, b: string): boolean {
  if (!/^[0-9a-f]+$/.test(a) || a.length !== b.length || !/^[0-9a-f]+$/.test(b)) return false;
  return timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

/** Satu sisi ECDH P-256. `privateKeyHex` hanya untuk uji dengan nilai tetap. */
export function newPairingKeyPair(privateKeyHex?: string): { publicKey: string; secretFor: (peerPub: string) => Buffer } {
  const ecdh = createECDH("prime256v1");
  if (privateKeyHex) ecdh.setPrivateKey(Buffer.from(privateKeyHex, "hex"));
  else ecdh.generateKeys();
  return { publicKey: ecdh.getPublicKey("base64", "uncompressed"), secretFor: (peerPub) => ecdh.computeSecret(Buffer.from(peerPub, "base64")) };
}

export const MAINT_LABEL = "nexbill-pc-maint-1";

/**
 * PIN perawatan harian PC (6 angka) = HMAC(kunci perangkat, "nexbill-pc-maint-1|YYYY-MM-DD") → 8 hex
 * pertama mod 1.000.000. NEXBILL PC Agent menghitung yang sama dan menerima PIN kemarin/hari ini/besok
 * (UTC). Staf memakainya di layar kunci PC untuk mode perawatan (buka 60 menit) atau "pasangkan ulang"
 * — tanpa perintah tambahan dan tanpa menyimpan PIN di mana pun.
 */
export function maintenancePin(keyB64url: string, dayUtc: string): string {
  const h = createHmac("sha256", Buffer.from(keyB64url, "base64url")).update(`${MAINT_LABEL}|${dayUtc}`, "utf8").digest("hex");
  return String(parseInt(h.slice(0, 8), 16) % 1_000_000).padStart(6, "0");
}

export function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}
