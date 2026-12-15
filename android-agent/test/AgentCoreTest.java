import id.nexbill.app.agent.AdbClient;
import id.nexbill.app.agent.AdbCrypto;
import id.nexbill.app.agent.TvCommands;
import id.nexbill.app.agent.TvController;

import java.io.File;
import java.nio.file.Files;
import java.util.Arrays;

/**
 * Uji inti Mode Penghubung TV tanpa Android & tanpa TV: jalankan dulu fake-adbd.js (lihat run-tests.sh).
 * Argumen: port adbd "approve", port adbd "deny", port adbd "tls".
 */
public class AgentCoreTest {
    static int fails = 0;

    static void check(boolean cond, String what) {
        System.out.println((cond ? "  ok   " : "  FAIL ") + what);
        if (!cond) fails++;
    }

    public static void main(String[] args) throws Exception {
        int approvePort = Integer.parseInt(args[0]);
        int denyPort = Integer.parseInt(args[1]);
        int tlsPort = Integer.parseInt(args[2]);
        File dir = Files.createTempDirectory("adbkey").toFile();
        AdbCrypto crypto = AdbCrypto.loadOrCreate(dir);
        check(new File(dir, "adbkey").isFile(), "kunci ADB dibuat & disimpan");
        AdbCrypto again = AdbCrypto.loadOrCreate(dir);
        check(Arrays.equals(crypto.adbPublicKey("x"), again.adbPublicKey("x")), "kunci yang sama dimuat ulang");

        System.out.println("TvCommands");
        check(TvCommands.buildPlan("turnOn", null, null).steps.get(0).shell.equals("input keyevent 224"), "turnOn = KEYCODE_WAKEUP");
        check(!TvCommands.buildPlan("switchHdmi", 5, null).ok(), "HDMI 5 ditolak");
        check(TvCommands.buildPlan("switchHdmi", 2, null).steps.get(2).shell.equals("input keyevent 244"), "HDMI 2 = 244");
        check(!TvCommands.buildPlan("openScreensaver", null, "evil; rm -rf /").ok(), "paket browser berbahaya ditolak");
        check(TvCommands.buildPlan("openScreensaver", null, "com.android.chrome").steps.get(2).shell.endsWith("-p com.android.chrome"), "paket browser valid dipakai");
        check(!TvCommands.buildPlan("rebootTv", null, null).ok(), "perintah asing ditolak");
        check(TvCommands.isPrivateLanIPv4("192.168.1.50") && !TvCommands.isPrivateLanIPv4("8.8.8.8") && !TvCommands.isPrivateLanIPv4("127.0.0.1"), "hanya IP LAN");
        check(TvCommands.parsePowerState("mWakefulness=Awake").equals("on") && TvCommands.parsePowerState("mWakefulness=Dozing").equals("off"), "status daya");
        check(TvCommands.parseTvInfo("Xiaomi\nMi TV Stick\n11\n").get("model").equals("Mi TV Stick"), "info TV");
        check(TvCommands.parseBrowsers("com.android.chrome/x.Y\nnot a pkg\norg.mozilla.tv.firefox/.Main").size() == 2, "daftar browser");
        check(TvController.scanTargets(Arrays.asList("192.168.1.7")).size() == 253, "target pindai /24 tanpa IP sendiri");

        System.out.println("ADB — TV belum pernah mengizinkan (approve)");
        AdbClient c = new AdbClient("127.0.0.1", approvePort, crypto, "nexbill@test");
        final boolean[] asked = { false };
        c.connect(2000, 5000, () -> asked[0] = true);
        check(asked[0], "TV menampilkan \"Allow debugging?\" (kunci publik terkirim & formatnya diterima)");
        check(c.banner().contains("FakeTV"), "tersambung, banner terbaca");
        String power = c.shell("dumpsys power", 3000);
        check(TvCommands.parsePowerState(power).equals("off"), "shell dumpsys power → off");
        check(c.shell("input keyevent 224", 3000).isEmpty(), "shell kedua di koneksi yang sama");
        c.close();

        System.out.println("ADB — sambung ulang memakai kunci yang sudah diizinkan (tanpa prompt)");
        AdbClient c2 = new AdbClient("127.0.0.1", approvePort, crypto, "nexbill@test");
        final boolean[] asked2 = { false };
        c2.connect(2000, 0, () -> asked2[0] = true);
        check(!asked2[0], "tanda tangan diterima tanpa prompt");
        check(TvCommands.parseTvInfo(c2.shell("getprop ro.product.brand; getprop ro.product.model; getprop ro.build.version.release", 3000)).get("brand").equals("Xiaomi"), "getprop");
        c2.close();

        System.out.println("ADB — kasir tidak menekan Izinkan");
        try {
            new AdbClient("127.0.0.1", denyPort, crypto, "nexbill@test").connect(2000, 1500, null);
            check(false, "harus gagal");
        } catch (AdbClient.AdbException e) {
            check("unauthorized".equals(e.code), "galat unauthorized: " + e.getMessage());
        }
        System.out.println("ADB — TV Wireless debugging (TLS)");
        try {
            new AdbClient("127.0.0.1", tlsPort, crypto, "nexbill@test").connect(2000, 1500, null);
            check(false, "harus gagal");
        } catch (AdbClient.AdbException e) {
            check("tls".equals(e.code), "galat tls jelas");
        }
        System.out.println("ADB — TV mati / port tertutup");
        try {
            new AdbClient("127.0.0.1", 1, crypto, "x").connect(800, 0, null);
            check(false, "harus gagal");
        } catch (AdbClient.AdbException e) {
            check("unreachable".equals(e.code), "galat unreachable");
        }
        System.out.println(fails == 0 ? "SEMUA LULUS" : fails + " GAGAL");
        System.exit(fails == 0 ? 0 : 1);
    }
}
