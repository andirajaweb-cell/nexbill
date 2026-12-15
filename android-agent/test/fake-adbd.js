'use strict';
/**
 * adbd palsu untuk menguji AdbClient/AdbCrypto (android-agent) tanpa TV sungguhan:
 *   node fake-adbd.js <port> [approve|deny|tls]
 * - CNXN → AUTH TOKEN; AUTH SIGNATURE diverifikasi dengan kunci yang sudah "diizinkan" (RSA PKCS#1 v1.5,
 *   DigestInfo SHA-1 + token — sama dengan adbd); AUTH RSAPUBLICKEY diurai dari format RSAPublicKey Android
 *   lalu (mode approve) diizinkan seperti kasir menekan "Izinkan".
 * - OPEN "shell:..." → keluaran tiruan untuk perintah agent (dumpsys power, getprop, input keyevent, am start).
 */
const net = require('net');
const crypto = require('crypto');

const port = Number(process.argv[2] || 15555);
const mode = process.argv[3] || 'approve';
const A = { CNXN: 0x4e584e43, AUTH: 0x48545541, OPEN: 0x4e45504f, OKAY: 0x59414b4f, CLSE: 0x45534c43, WRTE: 0x45545257, STLS: 0x534c5453 };
const authorized = []; // KeyObject publik
const log = (...a) => console.log('[adbd]', ...a);

function frame(cmd, a0, a1, payload = Buffer.alloc(0)) {
  const h = Buffer.alloc(24);
  let sum = 0;
  for (const b of payload) sum += b;
  h.writeUInt32LE(cmd >>> 0, 0); h.writeUInt32LE(a0 >>> 0, 4); h.writeUInt32LE(a1 >>> 0, 8);
  h.writeUInt32LE(payload.length, 12); h.writeUInt32LE(sum >>> 0, 16); h.writeUInt32LE((~cmd) >>> 0, 20);
  return Buffer.concat([h, payload]);
}

/** RSAPublicKey Android (base64 + " nama\0") → KeyObject. Memeriksa n0inv & rr supaya format salah ketahuan. */
function parseAndroidPubkey(payload) {
  const text = payload.toString('utf8').replace(/\0+$/, '');
  const [b64, ...name] = text.split(' ');
  const raw = Buffer.from(b64, 'base64');
  if (raw.length !== 524) throw new Error('panjang RSAPublicKey salah: ' + raw.length);
  const words = raw.readUInt32LE(0);
  if (words !== 64) throw new Error('len kata salah');
  const n0inv = BigInt(raw.readUInt32LE(4));
  const le = (off) => { let v = 0n; for (let i = 63; i >= 0; i--) v = (v << 32n) | BigInt(raw.readUInt32LE(off + i * 4)); return v; };
  const n = le(8);
  const rr = le(8 + 256);
  const e = raw.readUInt32LE(8 + 512);
  const r32 = 1n << 32n;
  if (((n % r32) * n0inv + 1n) % r32 !== 0n) throw new Error('n0inv salah');
  const R = 1n << 2048n;
  if ((R * R) % n !== rr) throw new Error('rr salah');
  const hex = (x) => { let h = x.toString(16); if (h.length % 2) h = '0' + h; return Buffer.from(h, 'hex'); };
  const key = crypto.createPublicKey({ key: { kty: 'RSA', n: hex(n).toString('base64url'), e: hex(BigInt(e)).toString('base64url') }, format: 'jwk' });
  return { key, name: name.join(' ') };
}

function verify(key, token, sig) {
  try {
    const dec = crypto.publicDecrypt({ key, padding: crypto.constants.RSA_PKCS1_PADDING }, sig);
    const prefix = Buffer.from('3021300906052b0e03021a05000414', 'hex');
    return dec.equals(Buffer.concat([prefix, token]));
  } catch (e) { return false; }
}

function output(cmd) {
  if (cmd === 'dumpsys power') return 'Power Manager State:\n  mWakefulness=Asleep\n  Display Power: state=OFF\n';
  if (cmd.startsWith('getprop ro.product.brand')) return 'Xiaomi\nMi TV Stick\n11\n';
  if (cmd.startsWith('cmd package query-activities')) return 'com.android.chrome/com.google.android.apps.chrome.IntentDispatcher\norg.mozilla.tv.firefox/.MainActivity\n';
  if (cmd.startsWith('am start')) return 'Starting: Intent { act=android.intent.action.VIEW dat=https://nexbill.id/... }\n';
  if (cmd.startsWith('input keyevent')) return '';
  return 'unknown command\n';
}

net.createServer((sock) => {
  let buf = Buffer.alloc(0);
  let token = crypto.randomBytes(20);
  sock.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 24) {
      const len = buf.readUInt32LE(12);
      if (buf.length < 24 + len) break;
      const cmd = buf.readUInt32LE(0), a0 = buf.readUInt32LE(4), a1 = buf.readUInt32LE(8);
      if (buf.readUInt32LE(20) !== ((~cmd) >>> 0)) { log('magic salah'); sock.destroy(); return; }
      const payload = buf.subarray(24, 24 + len);
      buf = buf.subarray(24 + len);
      if (cmd === A.CNXN) {
        if (mode === 'tls') { sock.write(frame(A.STLS, 0x01000000, 0)); continue; }
        token = crypto.randomBytes(20);
        sock.write(frame(A.AUTH, 1, 0, token));
      } else if (cmd === A.AUTH && a0 === 2) {
        if (authorized.some((k) => verify(k, token, payload))) { log('signature OK'); sock.write(frame(A.CNXN, 0x01000000, 4096, Buffer.from('device::ro.product.name=fake;ro.product.model=FakeTV;ro.product.device=fake;\0'))); }
        else { log('signature ditolak → token baru'); token = crypto.randomBytes(20); sock.write(frame(A.AUTH, 1, 0, token)); }
      } else if (cmd === A.AUTH && a0 === 3) {
        const { key, name } = parseAndroidPubkey(payload);
        log('pubkey diterima dari', JSON.stringify(name), '— mode', mode);
        if (mode === 'approve') { authorized.push(key); setTimeout(() => sock.write(frame(A.CNXN, 0x01000000, 4096, Buffer.from('device::ro.product.model=FakeTV;\0'))), 300); }
      } else if (cmd === A.OPEN) {
        const c = payload.toString('utf8').replace(/\0$/, '');
        const remote = 100 + a0;
        log('OPEN', c);
        sock.write(frame(A.OKAY, remote, a0));
        const out = Buffer.from(output(c.replace(/^shell:/, '')));
        if (out.length) sock.write(frame(A.WRTE, remote, a0, out));
        sock.write(frame(A.CLSE, remote, a0));
      }
    }
  });
  sock.on('error', () => {});
}).listen(port, '127.0.0.1', () => log('listening', port, mode));
