package id.nexbill.app.agent;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.Signature;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.X509EncodedKeySpec;

/**
 * Kunci RSA "komputer" ADB milik HP ini (MURNI Java — tidak bergantung Android, diuji dengan adbd palsu di
 * android-agent/test). Sama dengan ~/.android/adbkey milik `adb` di PC: TV menampilkan "Allow debugging?"
 * sekali, lalu (dengan "Always allow") mengingat kunci publik ini.
 *
 * Format kunci publik mengikuti RSAPublicKey milik Android (libcrypto_utils/android_pubkey.c): 2048 bit,
 * modulus & R^2 mod N dalam 64 kata 32-bit little-endian, n0inv = -1/n[0] mod 2^32, eksponen — base64,
 * diikuti " nama" dan byte 0. Tanda tangan AUTH = RSA PKCS#1 v1.5 atas token 20 byte yang DIANGGAP sebagai
 * digest SHA-1 (adbd memverifikasi dengan RSA_verify(NID_sha1, token, ...)), jadi awalan DigestInfo SHA-1
 * ditempelkan manual lalu ditandatangani "NONEwithRSA" (PKCS#1 v1.5 tanpa hash — tersedia di Android & JRE).
 * Base64 ditulis sendiri karena java.util.Base64 baru ada di Android 8 (minSdk aplikasi 24).
 */
public final class AdbCrypto {
    static final int KEY_BITS = 2048;
    static final int KEY_WORDS = KEY_BITS / 32;
    /** DigestInfo ASN.1 untuk SHA-1 (RFC 8017 §9.2). */
    private static final byte[] SHA1_DIGEST_INFO = {
        0x30, 0x21, 0x30, 0x09, 0x06, 0x05, 0x2b, 0x0e, 0x03, 0x02, 0x1a, 0x05, 0x00, 0x04, 0x14
    };

    private final PrivateKey privateKey;
    private final RSAPublicKey publicKey;

    private AdbCrypto(PrivateKey priv, RSAPublicKey pub) {
        this.privateKey = priv;
        this.publicKey = pub;
    }

    /** Muat kunci dari folder (adbkey = PKCS#8, adbkey.pub = X.509); buat baru bila belum ada. */
    public static AdbCrypto loadOrCreate(File dir) throws IOException, GeneralSecurityException {
        File privFile = new File(dir, "adbkey");
        File pubFile = new File(dir, "adbkey.x509");
        KeyFactory kf = KeyFactory.getInstance("RSA");
        if (privFile.isFile() && pubFile.isFile()) {
            try {
                PrivateKey priv = kf.generatePrivate(new PKCS8EncodedKeySpec(readAll(privFile)));
                RSAPublicKey pub = (RSAPublicKey) kf.generatePublic(new X509EncodedKeySpec(readAll(pubFile)));
                return new AdbCrypto(priv, pub);
            } catch (GeneralSecurityException e) {
                // berkas rusak → buat kunci baru (TV akan meminta izin sekali lagi)
            }
        }
        KeyPairGenerator gen = KeyPairGenerator.getInstance("RSA");
        gen.initialize(KEY_BITS);
        KeyPair kp = gen.generateKeyPair();
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("Tidak bisa membuat folder kunci ADB.");
        writeAll(privFile, kp.getPrivate().getEncoded());
        writeAll(pubFile, kp.getPublic().getEncoded());
        return new AdbCrypto(kp.getPrivate(), (RSAPublicKey) kp.getPublic());
    }

    /** Tanda tangan AUTH(SIGNATURE) atas token dari TV. */
    public byte[] sign(byte[] token) throws GeneralSecurityException {
        Signature s = Signature.getInstance("NONEwithRSA");
        s.initSign(privateKey);
        s.update(SHA1_DIGEST_INFO);
        s.update(token);
        return s.sign();
    }

    /** Muatan AUTH(RSAPUBLICKEY): "base64(RSAPublicKey) nama\0". */
    public byte[] adbPublicKey(String name) {
        byte[] raw = androidPubkey(publicKey);
        String s = base64(raw) + " " + name;
        byte[] text = s.getBytes(StandardCharsets.UTF_8);
        byte[] out = new byte[text.length + 1];
        System.arraycopy(text, 0, out, 0, text.length);
        return out;
    }

    /** Struktur RSAPublicKey Android (524 byte). */
    static byte[] androidPubkey(RSAPublicKey key) {
        BigInteger r32 = BigInteger.ONE.shiftLeft(32);
        BigInteger n = key.getModulus();
        BigInteger r = BigInteger.ONE.shiftLeft(KEY_WORDS * 32);
        BigInteger rr = r.modPow(BigInteger.valueOf(2), n);
        BigInteger n0inv = n.mod(r32).modInverse(r32);
        ByteBuffer buf = ByteBuffer.allocate(4 + 4 + KEY_WORDS * 4 * 2 + 4).order(ByteOrder.LITTLE_ENDIAN);
        buf.putInt(KEY_WORDS);
        buf.putInt(n0inv.negate().mod(r32).intValue());
        BigInteger nn = n;
        for (int i = 0; i < KEY_WORDS; i++) {
            buf.putInt(nn.mod(r32).intValue());
            nn = nn.shiftRight(32);
        }
        BigInteger rrr = rr;
        for (int i = 0; i < KEY_WORDS; i++) {
            buf.putInt(rrr.mod(r32).intValue());
            rrr = rrr.shiftRight(32);
        }
        buf.putInt(key.getPublicExponent().intValue());
        return buf.array();
    }

    private static final char[] B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".toCharArray();

    static String base64(byte[] in) {
        StringBuilder sb = new StringBuilder((in.length + 2) / 3 * 4);
        for (int i = 0; i < in.length; i += 3) {
            int b0 = in[i] & 0xff;
            int b1 = i + 1 < in.length ? in[i + 1] & 0xff : 0;
            int b2 = i + 2 < in.length ? in[i + 2] & 0xff : 0;
            sb.append(B64[b0 >> 2]).append(B64[((b0 & 3) << 4) | (b1 >> 4)]);
            sb.append(i + 1 < in.length ? B64[((b1 & 15) << 2) | (b2 >> 6)] : '=');
            sb.append(i + 2 < in.length ? B64[b2 & 63] : '=');
        }
        return sb.toString();
    }

    private static byte[] readAll(File f) throws IOException {
        try (InputStream in = new FileInputStream(f)) {
            byte[] buf = new byte[(int) f.length()];
            int off = 0;
            while (off < buf.length) {
                int n = in.read(buf, off, buf.length - off);
                if (n < 0) break;
                off += n;
            }
            return buf;
        }
    }

    private static void writeAll(File f, byte[] data) throws IOException {
        try (FileOutputStream out = new FileOutputStream(f)) {
            out.write(data);
        }
    }
}
