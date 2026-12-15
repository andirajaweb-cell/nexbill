package id.nexbill.app.agent;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

/**
 * Menjalankan perintah ke TV Android lewat AdbClient — MURNI Java (dipakai AgentService, diuji di
 * android-agent/test). Satu koneksi ADB dipertahankan per TV supaya perintah berikutnya tidak perlu salam
 * ulang; perintah ke TV yang sama berurutan, TV berbeda berjalan paralel. Koneksi yang putus disambung
 * ulang SEKALI secara otomatis (TV yang tidur/restart).
 */
public final class TvController {
    public static final int CONNECT_TIMEOUT_MS = 4000;
    public static final int COMMAND_TIMEOUT_MS = 10000;

    /** Hasil satu perintah hub, dikirim balik sebagai {type:"result", ...}. */
    public static final class Result {
        public boolean ok;
        public String error;
        public String state;
        public Map<String, String> info;
        public List<String> browsers;

        static Result fail(String error) {
            Result r = new Result();
            r.ok = false;
            r.error = error;
            return r;
        }
    }

    /** Status TV di layar "Hubungkan TV" & tv_report: ready / unauthorized / offline / found. */
    public static final class TvStatus {
        public final String ip;
        public final int port;
        public String state;
        public String brand;
        public String model;
        public String error;

        public TvStatus(String ip, int port, String state) {
            this.ip = ip;
            this.port = port;
            this.state = state;
        }
    }

    private final AdbCrypto crypto;
    private final String keyName;
    private final Map<String, AdbClient> clients = new HashMap<>();
    private final Map<String, Object> locks = new HashMap<>();

    public TvController(AdbCrypto crypto, String keyName) {
        this.crypto = crypto;
        this.keyName = keyName;
    }

    private synchronized Object lockFor(String key) {
        Object l = locks.get(key);
        if (l == null) {
            l = new Object();
            locks.put(key, l);
        }
        return l;
    }

    private synchronized AdbClient clientFor(String ip, int port) {
        String key = ip + ":" + port;
        AdbClient c = clients.get(key);
        if (c == null) {
            c = new AdbClient(ip, port, crypto, keyName);
            clients.put(key, c);
        }
        return c;
    }

    /** Shell dengan sambung ulang sekali bila koneksi lama sudah mati. */
    private String shell(String ip, int port, String cmd) throws IOException {
        AdbClient c = clientFor(ip, port);
        if (!c.isConnected()) c.connect(CONNECT_TIMEOUT_MS, 0, null);
        try {
            return c.shell(cmd, COMMAND_TIMEOUT_MS);
        } catch (AdbClient.AdbException e) {
            if (!"io".equals(e.code)) throw e;
            c.connect(CONNECT_TIMEOUT_MS, 0, null);
            return c.shell(cmd, COMMAND_TIMEOUT_MS);
        }
    }

    /** Perintah dari hub untuk TV Android di ip:port (validasi sama dengan handleCommand agent). */
    public Result run(String action, String ip, Integer port, Integer hdmiPort, String browserPackage) {
        if (!TvCommands.isSupportedAction(action)) return Result.fail("Perintah \"" + action + "\" tidak didukung aplikasi NEXBILL (Mode Penghubung TV).");
        if (!TvCommands.isPrivateLanIPv4(ip)) {
            return Result.fail("Alamat TV \"" + ip + "\" ditolak: HP penghubung hanya menghubungi TV di jaringan lokal (192.168.x.x, 10.x.x.x, atau 172.16-31.x.x). Periksa IP TV di Kontrol Perangkat.");
        }
        int p = TvCommands.validateAdbPort(port);
        if (p < 0) return Result.fail("Port ADB TV tidak valid.");
        TvCommands.Plan plan = TvCommands.buildPlan(action, hdmiPort, browserPackage);
        if (!plan.ok()) return Result.fail(plan.error);
        String host = ip.trim();
        synchronized (lockFor(host + ":" + p)) {
            List<String> outputs = new ArrayList<>();
            try {
                for (int i = 0; i < plan.steps.size(); i++) {
                    TvCommands.Step step = plan.steps.get(i);
                    if (step.shell == null) {
                        sleep(step.sleepMs);
                        continue;
                    }
                    if (i >= plan.optionalFrom) {
                        try {
                            outputs.add(shell(host, p, step.shell));
                        } catch (IOException e) {
                            outputs.add(null);
                        }
                    } else {
                        outputs.add(shell(host, p, step.shell));
                    }
                }
            } catch (IOException e) {
                return Result.fail(e.getMessage());
            }
            Result r = new Result();
            r.ok = true;
            if ("getState".equals(action)) r.state = TvCommands.parsePowerState(outputs.get(0));
            if ("openScreensaver".equals(action)) {
                String last = outputs.get(outputs.size() - 1);
                if (last != null && TvCommands.AM_START_ERROR.matcher(last).find()) {
                    String brief = last.trim();
                    if (brief.length() > 200) brief = brief.substring(0, 200);
                    return Result.fail("TV tidak bisa membuka halaman screensaver: " + brief + ". Pastikan ada browser terpasang di TV, dan nama paket browser di pengaturan layar benar.");
                }
            }
            if ("getTvInfo".equals(action)) {
                r.info = TvCommands.parseTvInfo(outputs.get(0));
                List<String> b = outputs.size() > 1 && outputs.get(1) != null ? TvCommands.parseBrowsers(outputs.get(1)) : Collections.<String>emptyList();
                if (!b.isEmpty()) r.browsers = b;
            }
            return r;
        }
    }

    /**
     * Layar "Hubungkan TV": sambungkan & minta izin (TV menampilkan "Allow debugging?"), lalu baca
     * merek/model. approvalWaitMs = berapa lama menunggu kasir menekan Izinkan.
     */
    public TvStatus connectTv(String ip, int port, int approvalWaitMs, AdbClient.ApprovalListener listener) {
        TvStatus st = new TvStatus(ip, port, "offline");
        if (!TvCommands.isPrivateLanIPv4(ip)) {
            st.error = "IP TV harus alamat jaringan lokal.";
            return st;
        }
        synchronized (lockFor(ip + ":" + port)) {
            AdbClient c = clientFor(ip, port);
            try {
                c.connect(CONNECT_TIMEOUT_MS, approvalWaitMs, listener);
                st.state = "ready";
                Map<String, String> b = TvCommands.parseBanner(c.banner());
                try {
                    Map<String, String> info = TvCommands.parseTvInfo(c.shell("getprop ro.product.brand; getprop ro.product.model; getprop ro.build.version.release", COMMAND_TIMEOUT_MS));
                    st.brand = info.get("brand");
                    st.model = info.containsKey("model") ? info.get("model") : b.get("model");
                } catch (IOException e) {
                    st.model = b.get("model");
                }
            } catch (AdbClient.AdbException e) {
                st.state = "unauthorized".equals(e.code) ? "unauthorized" : "offline";
                st.error = e.getMessage();
            } catch (IOException e) {
                st.error = e.getMessage();
            }
        }
        return st;
    }

    /** Status cepat tanpa meminta izin (untuk penyegaran berkala daftar TV). */
    public TvStatus probe(String ip, int port) {
        TvStatus st = connectTv(ip, port, 0, null);
        if ("offline".equals(st.state) && portOpen(ip, port, 600)) st.state = "found";
        return st;
    }

    public synchronized void closeAll() {
        for (AdbClient c : clients.values()) c.close();
        clients.clear();
    }

    /* ------------------------------------------------------------------ cari TV ------------------------------------------------------------------ */

    public static boolean portOpen(String ip, int port, int timeoutMs) {
        try (Socket s = new Socket()) {
            s.connect(new InetSocketAddress(ip, port), timeoutMs);
            return true;
        } catch (IOException e) {
            return false;
        }
    }

    /**
     * Daftar IP yang dipindai: seluruh /24 dari setiap alamat lokal HP (paling banyak 3 jaringan),
     * tanpa alamat HP sendiri. Sama dengan scanTargetsFrom di agent.
     */
    public static List<String> scanTargets(List<String> localIps) {
        List<String> out = new ArrayList<>();
        List<String> prefixes = new ArrayList<>();
        for (String ip : localIps) {
            if (!TvCommands.isPrivateLanIPv4(ip)) continue;
            String prefix = ip.substring(0, ip.lastIndexOf('.') + 1);
            if (prefixes.contains(prefix) || prefixes.size() >= 3) continue;
            prefixes.add(prefix);
            for (int i = 1; i <= 254; i++) {
                String cand = prefix + i;
                if (!localIps.contains(cand)) out.add(cand);
            }
        }
        return out;
    }

    /** Memindai port ADB (5555) di seluruh target, 64 sekaligus. */
    public static List<String> scan(List<String> localIps, int port) {
        List<String> targets = scanTargets(localIps);
        ExecutorService pool = Executors.newFixedThreadPool(64);
        Map<String, Future<Boolean>> futures = new LinkedHashMap<>();
        for (final String ip : targets) futures.put(ip, pool.submit(() -> portOpen(ip, port, 450)));
        List<String> found = new ArrayList<>();
        for (Map.Entry<String, Future<Boolean>> e : futures.entrySet()) {
            try {
                if (Boolean.TRUE.equals(e.getValue().get(5, TimeUnit.SECONDS))) found.add(e.getKey());
            } catch (Exception ignored) {
                // anggap tertutup
            }
        }
        pool.shutdownNow();
        return found;
    }

    private static void sleep(int ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
