package id.nexbill.app.agent;

import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;

/**
 * Klien ADB lewat TCP (pengganti `adb` di PC/Termux) — MURNI Java, satu koneksi ke satu TV, diuji dengan
 * adbd palsu di android-agent/test. Mendukung "Network debugging" / ADB over network (port 5555, protokol
 * ADB biasa + otorisasi RSA). "Wireless debugging" (Android 11+, port acak + kode pairing, TLS) BELUM
 * didukung — TV yang meminta TLS (STLS) dilaporkan dengan pesan yang jelas.
 *
 * Alur: CNXN → AUTH TOKEN → kirim AUTH SIGNATURE (kunci yang sudah diizinkan TV) → kalau ditolak kirim
 * AUTH RSAPUBLICKEY → TV menampilkan "Allow debugging?" → setelah diizinkan TV membalas CNXN.
 * Perintah: OPEN "shell:..." → OKAY → WRTE (balas OKAY) … → CLSE.
 */
public final class AdbClient implements AutoCloseable {
    static final int A_SYNC = 0x434e5953;
    static final int A_CNXN = 0x4e584e43;
    static final int A_AUTH = 0x48545541;
    static final int A_OPEN = 0x4e45504f;
    static final int A_OKAY = 0x59414b4f;
    static final int A_CLSE = 0x45534c43;
    static final int A_WRTE = 0x45545257;
    static final int A_STLS = 0x534c5453;
    static final int A_VERSION = 0x01000000;
    static final int MAX_PAYLOAD = 4096;
    static final int AUTH_TOKEN = 1;
    static final int AUTH_SIGNATURE = 2;
    static final int AUTH_RSAPUBLICKEY = 3;

    /** Galat yang bisa ditampilkan ke kasir apa adanya. */
    public static final class AdbException extends IOException {
        public final String code;

        public AdbException(String code, String message) {
            super(message);
            this.code = code;
        }
    }

    /** Dipanggil saat TV menampilkan permintaan "Allow debugging?" (menunggu kasir menekan Izinkan). */
    public interface ApprovalListener {
        void onWaitingForApproval();
    }

    static final class Message {
        final int command;
        final int arg0;
        final int arg1;
        final byte[] payload;

        Message(int command, int arg0, int arg1, byte[] payload) {
            this.command = command;
            this.arg0 = arg0;
            this.arg1 = arg1;
            this.payload = payload == null ? new byte[0] : payload;
        }
    }

    private final String host;
    private final int port;
    private final AdbCrypto crypto;
    private final String keyName;
    private Socket socket;
    private DataInputStream in;
    private OutputStream out;
    private int nextLocalId = 1;
    private String banner = "";

    public AdbClient(String host, int port, AdbCrypto crypto, String keyName) {
        this.host = host;
        this.port = port;
        this.crypto = crypto;
        this.keyName = keyName;
    }

    public boolean isConnected() {
        return socket != null && socket.isConnected() && !socket.isClosed();
    }

    /** Identitas perangkat dari CNXN, mis. "device::ro.product.name=...;ro.product.model=...;". */
    public String banner() {
        return banner;
    }

    /**
     * Menyambung & otorisasi. connectTimeoutMs untuk TCP; approvalWaitMs = berapa lama menunggu kasir
     * menekan "Izinkan" di TV (0 = jangan kirim kunci publik, langsung gagal "unauthorized").
     */
    public void connect(int connectTimeoutMs, int approvalWaitMs, ApprovalListener listener) throws IOException {
        close();
        Socket s = new Socket();
        try {
            s.setTcpNoDelay(true);
            s.connect(new InetSocketAddress(host, port), connectTimeoutMs);
        } catch (IOException e) {
            closeQuietly(s);
            throw new AdbException("unreachable", "Tidak bisa terhubung ke TV " + host + ":" + port + ". Pastikan TV menyala, satu WiFi dengan HP ini, dan \"Network debugging\" aktif di Developer options TV.");
        }
        socket = s;
        in = new DataInputStream(s.getInputStream());
        out = s.getOutputStream();
        try {
            s.setSoTimeout(8000);
            send(new Message(A_CNXN, A_VERSION, MAX_PAYLOAD, "host::\0".getBytes(StandardCharsets.UTF_8)));
            boolean sentSignature = false;
            boolean sentPublicKey = false;
            while (true) {
                Message m = read();
                if (m.command == A_CNXN) {
                    banner = new String(m.payload, StandardCharsets.UTF_8).replace("\0", "");
                    s.setSoTimeout(10000);
                    return;
                }
                if (m.command == A_STLS) {
                    throw new AdbException("tls", "TV ini memakai \"Wireless debugging\" (TLS) yang belum didukung aplikasi HP. Di Developer options TV nyalakan \"Network debugging\" / \"ADB over network\" (port 5555).");
                }
                if (m.command != A_AUTH || m.arg0 != AUTH_TOKEN) continue;
                if (!sentSignature) {
                    sentSignature = true;
                    send(new Message(A_AUTH, AUTH_SIGNATURE, 0, crypto.sign(m.payload)));
                    continue;
                }
                if (sentPublicKey || approvalWaitMs <= 0) {
                    throw new AdbException("unauthorized", "TV " + host + " belum mengizinkan HP ini. Lihat layar TV — muncul \"Allow debugging?\", centang \"Always allow\" lalu Izinkan.");
                }
                sentPublicKey = true;
                send(new Message(A_AUTH, AUTH_RSAPUBLICKEY, 0, crypto.adbPublicKey(keyName)));
                if (listener != null) listener.onWaitingForApproval();
                s.setSoTimeout(approvalWaitMs);
            }
        } catch (SocketTimeoutException e) {
            close();
            throw new AdbException("unauthorized", "TV " + host + " belum mengizinkan HP ini (tidak ada jawaban). Lihat layar TV — tekan Izinkan dan centang \"Always allow\", lalu coba lagi.");
        } catch (GeneralSecurityException e) {
            close();
            throw new AdbException("crypto", "Kunci ADB di HP ini rusak: " + e.getMessage());
        } catch (IOException e) {
            close();
            throw e instanceof AdbException ? e : new AdbException("io", "Koneksi ke TV " + host + " terputus: " + e.getMessage());
        }
    }

    /** Menjalankan satu perintah `shell:` dan mengembalikan keluarannya (stdout+stderr). */
    public synchronized String shell(String command, int timeoutMs) throws IOException {
        if (!isConnected()) throw new AdbException("io", "Belum tersambung ke TV " + host + ".");
        int localId = nextLocalId++;
        socket.setSoTimeout(timeoutMs);
        try {
            send(new Message(A_OPEN, localId, 0, ("shell:" + command + "\0").getBytes(StandardCharsets.UTF_8)));
            int remoteId = 0;
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            while (true) {
                Message m = read();
                if (m.arg1 != localId && m.command != A_CNXN) continue; // pesan aliran lain
                if (m.command == A_OKAY) {
                    remoteId = m.arg0;
                } else if (m.command == A_WRTE) {
                    remoteId = m.arg0;
                    if (buf.size() < 256 * 1024) buf.write(m.payload);
                    send(new Message(A_OKAY, localId, remoteId, null));
                } else if (m.command == A_CLSE) {
                    if (remoteId != 0) send(new Message(A_CLSE, localId, remoteId, null));
                    return new String(buf.toByteArray(), StandardCharsets.UTF_8);
                }
            }
        } catch (SocketTimeoutException e) {
            close();
            throw new AdbException("timeout", "TV " + host + " tidak menjawab perintah dalam " + (timeoutMs / 1000) + " detik.");
        } catch (IOException e) {
            close();
            throw e instanceof AdbException ? e : new AdbException("io", "Koneksi ke TV " + host + " terputus: " + e.getMessage());
        }
    }

    @Override
    public void close() {
        closeQuietly(socket);
        socket = null;
        in = null;
        out = null;
    }

    private static void closeQuietly(Socket s) {
        if (s == null) return;
        try {
            s.close();
        } catch (IOException ignored) {
            // sudah tertutup
        }
    }

    /* ------------------------------------------------------------------ bingkai ------------------------------------------------------------------ */

    static byte[] encode(Message m) {
        ByteBuffer b = ByteBuffer.allocate(24 + m.payload.length).order(ByteOrder.LITTLE_ENDIAN);
        int sum = 0;
        for (byte x : m.payload) sum += x & 0xff;
        b.putInt(m.command).putInt(m.arg0).putInt(m.arg1).putInt(m.payload.length).putInt(sum).putInt(~m.command);
        b.put(m.payload);
        return b.array();
    }

    private void send(Message m) throws IOException {
        out.write(encode(m));
        out.flush();
    }

    static Message decode(InputStream input) throws IOException {
        DataInputStream din = input instanceof DataInputStream ? (DataInputStream) input : new DataInputStream(input);
        byte[] header = new byte[24];
        din.readFully(header);
        ByteBuffer b = ByteBuffer.wrap(header).order(ByteOrder.LITTLE_ENDIAN);
        int command = b.getInt();
        int arg0 = b.getInt();
        int arg1 = b.getInt();
        int len = b.getInt();
        b.getInt(); // checksum (diabaikan; adbd baru tidak menghitungnya)
        int magic = b.getInt();
        if (magic != ~command) throw new IOException("Bingkai ADB rusak.");
        if (len < 0 || len > 1024 * 1024) throw new IOException("Bingkai ADB terlalu besar.");
        byte[] payload = new byte[len];
        din.readFully(payload);
        return new Message(command, arg0, arg1, payload);
    }

    private Message read() throws IOException {
        try {
            return decode(in);
        } catch (EOFException e) {
            throw new AdbException("io", "TV " + host + " menutup koneksi.");
        }
    }
}
