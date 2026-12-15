package id.nexbill.app.agent;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Perintah TV Android dari hub NEXBILL → langkah `adb shell` — MURNI Java, salinan setia dari
 * buildCommandPlan/parsePowerState/parseTvInfo/parseBrowsers di nexbill-agent-dist/index.js (NexbillAgent
 * PC & Termux). Kalau salah satu berubah, yang lain WAJIB ikut. Setiap teks perintah berasal dari tabel
 * tetap atau nilai yang sudah lolos validator — tidak pernah teks bebas kiriman hub.
 */
public final class TvCommands {
    private TvCommands() {}

    /** Sama dengan SCREENSAVER_URL di agent: hub yang dibobol tidak boleh membuka halaman lain di TV. */
    public static final String SCREENSAVER_URL = "https://nexbill.id/tv";
    public static final String[] SUPPORTED_ACTIONS = { "turnOn", "turnOff", "getState", "openScreensaver", "switchHdmi", "getTvInfo" };
    /** Kemampuan yang dilaporkan ke hub (lib/relay/capabilities.ts). Samsung/LG & smart plug belum. */
    public static final String[] CAPABILITIES = { "power", "open_screensaver", "switch_hdmi", "tv_info", "tv_setup" };
    private static final int[] HDMI_KEYCODES = { 243, 244, 245, 246 }; // KEYCODE_TV_INPUT_HDMI_1..4
    /** Keluaran `am start` yang berarti gagal ("Warning: Activity not started …" = sudah terbuka, berhasil). */
    public static final Pattern AM_START_ERROR = Pattern.compile("Error:|Exception|unable to resolve|Unknown option", Pattern.CASE_INSENSITIVE);

    /** Satu langkah: perintah shell, atau jeda (sleepMs > 0). */
    public static final class Step {
        public final String shell;
        public final int sleepMs;

        private Step(String shell, int sleepMs) {
            this.shell = shell;
            this.sleepMs = sleepMs;
        }

        static Step shell(String cmd) {
            return new Step(cmd, 0);
        }

        static Step sleep(int ms) {
            return new Step(null, ms);
        }
    }

    public static final class Plan {
        public final String error;
        public final List<Step> steps;
        /** Langkah ke-n dan sesudahnya boleh gagal (getTvInfo: daftar browser di Android lama). */
        public final int optionalFrom;

        private Plan(String error, List<Step> steps, int optionalFrom) {
            this.error = error;
            this.steps = steps;
            this.optionalFrom = optionalFrom;
        }

        public boolean ok() {
            return error == null;
        }

        static Plan fail(String error) {
            return new Plan(error, Collections.<Step>emptyList(), Integer.MAX_VALUE);
        }

        static Plan of(int optionalFrom, Step... steps) {
            List<Step> list = new ArrayList<>();
            Collections.addAll(list, steps);
            return new Plan(null, list, optionalFrom);
        }
    }

    public static boolean isSupportedAction(String action) {
        for (String a : SUPPORTED_ACTIONS) if (a.equals(action)) return true;
        return false;
    }

    /** IPv4 jaringan lokal (RFC 1918) — TV bilik selalu di LAN outlet. */
    public static boolean isPrivateLanIPv4(String ip) {
        if (ip == null) return false;
        Matcher m = Pattern.compile("^(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})$").matcher(ip.trim());
        if (!m.matches()) return false;
        int[] p = new int[4];
        for (int i = 0; i < 4; i++) {
            p[i] = Integer.parseInt(m.group(i + 1));
            if (p[i] > 255) return false;
        }
        if (p[0] == 10) return true;
        if (p[0] == 172 && p[1] >= 16 && p[1] <= 31) return true;
        return p[0] == 192 && p[1] == 168;
    }

    /** Port ADB; null dari hub = 5555. -1 = tidak valid. */
    public static int validateAdbPort(Integer value) {
        if (value == null) return 5555;
        return value >= 1 && value <= 65535 ? value : -1;
    }

    /** Nama paket Android (masuk ke `am start -p`), selain huruf/angka/_/. ditolak. */
    public static String validateAndroidPackage(String value) {
        if (value == null) return null;
        String v = value.trim();
        if (v.length() > 150) return null;
        return v.matches("^[a-zA-Z][a-zA-Z0-9_]*(\\.[a-zA-Z][a-zA-Z0-9_]*)+$") ? v : null;
    }

    public static Plan buildPlan(String action, Integer hdmiPort, String browserPackage) {
        if (action == null) return Plan.fail("Perintah kosong.");
        switch (action) {
            case "turnOn":
                return Plan.of(Integer.MAX_VALUE, Step.shell("input keyevent 224")); // KEYCODE_WAKEUP
            case "turnOff":
                return Plan.of(Integer.MAX_VALUE, Step.shell("input keyevent 223")); // KEYCODE_SLEEP
            case "getState":
                return Plan.of(Integer.MAX_VALUE, Step.shell("dumpsys power"));
            case "openScreensaver": {
                String pkgArg = "";
                if (browserPackage != null && !browserPackage.isEmpty()) {
                    String pkg = validateAndroidPackage(browserPackage);
                    if (pkg == null) return Plan.fail("Nama paket browser tidak valid.");
                    pkgArg = " -p " + pkg;
                }
                return Plan.of(Integer.MAX_VALUE, Step.shell("input keyevent 224"), Step.sleep(800), Step.shell("am start -a android.intent.action.VIEW -d " + SCREENSAVER_URL + pkgArg));
            }
            case "switchHdmi": {
                if (hdmiPort == null || hdmiPort < 1 || hdmiPort > 4) return Plan.fail("Port HDMI harus angka 1 sampai 4.");
                return Plan.of(Integer.MAX_VALUE, Step.shell("input keyevent 224"), Step.sleep(1200), Step.shell("input keyevent " + HDMI_KEYCODES[hdmiPort - 1]));
            }
            case "getTvInfo":
                return Plan.of(
                    1,
                    Step.shell("getprop ro.product.brand; getprop ro.product.model; getprop ro.build.version.release"),
                    Step.shell("cmd package query-activities --brief -a android.intent.action.VIEW -d " + SCREENSAVER_URL + " -c android.intent.category.BROWSABLE")
                );
            default:
                return Plan.fail("Perintah \"" + action + "\" tidak didukung aplikasi NEXBILL (Mode Penghubung TV).");
        }
    }

    /** "on" / "off" / "unknown" dari `dumpsys power`. */
    public static String parsePowerState(String out) {
        String text = out == null ? "" : out;
        Matcher m = Pattern.compile("mWakefulness=(\\w+)", Pattern.CASE_INSENSITIVE).matcher(text);
        if (m.find()) {
            String w = m.group(1).toLowerCase();
            if (w.equals("awake")) return "on";
            if (w.equals("asleep") || w.equals("dozing")) return "off";
        }
        if (Pattern.compile("Display Power:\\s*state=ON", Pattern.CASE_INSENSITIVE).matcher(text).find()) return "on";
        if (Pattern.compile("Display Power:\\s*state=OFF", Pattern.CASE_INSENSITIVE).matcher(text).find()) return "off";
        return "unknown";
    }

    /** brand/model/android dari tiga baris getprop. */
    public static Map<String, String> parseTvInfo(String out) {
        Map<String, String> info = new LinkedHashMap<>();
        String[] lines = (out == null ? "" : out).split("\\r?\\n");
        String[] keys = { "brand", "model", "android" };
        for (int i = 0; i < keys.length && i < lines.length; i++) {
            String v = lines[i].trim();
            if (v.length() > 60) v = v.substring(0, 60);
            if (!v.isEmpty()) info.put(keys[i], v);
        }
        return info;
    }

    /** Nama paket browser dari `cmd package query-activities --brief` (baris "paket/aktivitas"), maks 10. */
    public static List<String> parseBrowsers(String out) {
        List<String> found = new ArrayList<>();
        Matcher m = Pattern.compile("([a-zA-Z][\\w]*(?:\\.[a-zA-Z][\\w]*)+)/[\\w.$]+").matcher(out == null ? "" : out);
        while (m.find() && found.size() < 10) {
            String pkg = validateAndroidPackage(m.group(1));
            if (pkg != null && !found.contains(pkg)) found.add(pkg);
        }
        return found;
    }

    /** brand/model dari banner CNXN ("device::ro.product.name=x;ro.product.model=y;ro.product.device=z;"). */
    public static Map<String, String> parseBanner(String banner) {
        Map<String, String> out = new LinkedHashMap<>();
        if (banner == null) return out;
        Matcher m = Pattern.compile("ro\\.product\\.(model|name|device)=([^;]*)").matcher(banner);
        while (m.find()) out.put(m.group(1), m.group(2).trim());
        return out;
    }
}
