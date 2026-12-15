package id.nexbill.app.agent;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Pengaturan & status Mode Penghubung TV. Pengaturan (aktif, token, daftar TV) di SharedPreferences
 * privat aplikasi; status langsung (hub online/galat, status tiap TV) di memori proses, dibagikan
 * AgentService ↔ AgentActivity lewat listener.
 */
public final class AgentState {
    private static final String PREFS = "nexbill_agent";
    private static final String K_ENABLED = "enabled";
    private static final String K_TOKEN = "token";
    private static final String K_HUB = "hub_url";
    private static final String K_TVS = "known_tvs";
    public static final String DEFAULT_HUB_URL = "wss://relay.nexbill.id";
    /** Versi protokol agent yang dilaporkan ke hub (pola x.y.z, lib/relay/capabilities.ts). */
    public static final String AGENT_VERSION = "1.8.0";

    public enum Hub { OFF, CONNECTING, ONLINE, TOKEN_REJECTED, ERROR }

    public interface Listener {
        void onAgentStateChanged();
    }

    private static volatile Hub hub = Hub.OFF;
    private static volatile String hubError = "";
    private static final Map<String, TvController.TvStatus> tvs = new LinkedHashMap<>();
    private static final List<Listener> listeners = new CopyOnWriteArrayList<>();

    private AgentState() {}

    static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static boolean enabled(Context c) {
        return prefs(c).getBoolean(K_ENABLED, false);
    }

    public static void setEnabled(Context c, boolean on) {
        prefs(c).edit().putBoolean(K_ENABLED, on).apply();
    }

    public static String token(Context c) {
        return prefs(c).getString(K_TOKEN, "");
    }

    /** Token Relay Agent — aturan sama dengan validateAgentToken di NexbillAgent. */
    public static boolean isValidToken(String t) {
        return t != null && t.trim().matches("^[A-Za-z0-9._-]{16,200}$");
    }

    public static void setToken(Context c, String token) {
        prefs(c).edit().putString(K_TOKEN, token == null ? "" : token.trim()).apply();
    }

    public static String hubUrl(Context c) {
        String u = prefs(c).getString(K_HUB, DEFAULT_HUB_URL);
        return u != null && u.startsWith("wss://") ? u : DEFAULT_HUB_URL;
    }

    /** TV yang pernah dihubungkan dari HP ini ("ip:port"), dicek & dilaporkan berkala. */
    public static List<String> knownTvs(Context c) {
        List<String> out = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(prefs(c).getString(K_TVS, "[]"));
            for (int i = 0; i < a.length(); i++) out.add(a.getString(i));
        } catch (Exception ignored) {
            // daftar rusak → kosong
        }
        return out;
    }

    public static void rememberTv(Context c, String ip, int port) {
        List<String> list = knownTvs(c);
        List<String> next = new ArrayList<>();
        for (String s : list) if (!s.startsWith(ip + ":")) next.add(s);
        next.add(ip + ":" + port);
        while (next.size() > 50) next.remove(0);
        prefs(c).edit().putString(K_TVS, new JSONArray(next).toString()).apply();
    }

    public static void forgetTv(Context c, String ip) {
        List<String> next = new ArrayList<>();
        for (String s : knownTvs(c)) if (!s.startsWith(ip + ":")) next.add(s);
        prefs(c).edit().putString(K_TVS, new JSONArray(next).toString()).apply();
        synchronized (tvs) {
            for (String k : new ArrayList<>(tvs.keySet())) if (k.startsWith(ip + ":")) tvs.remove(k);
        }
        notifyListeners();
    }

    /* ------------------------------------------------------------------ status langsung ------------------------------------------------------------------ */

    public static Hub hub() {
        return hub;
    }

    public static String hubError() {
        return hubError;
    }

    public static void setHub(Hub state, String error) {
        hub = state;
        hubError = error == null ? "" : error;
        notifyListeners();
    }

    public static void putTv(TvController.TvStatus st) {
        synchronized (tvs) {
            for (String k : new ArrayList<>(tvs.keySet())) if (k.startsWith(st.ip + ":") && !k.equals(st.ip + ":" + st.port)) tvs.remove(k);
            tvs.put(st.ip + ":" + st.port, st);
        }
        notifyListeners();
    }

    public static List<TvController.TvStatus> tvList() {
        synchronized (tvs) {
            return new ArrayList<>(tvs.values());
        }
    }

    /** Pesan tv_report untuk hub (bentuk sama dengan sanitizeTvList di agent). */
    public static JSONObject tvReport() {
        JSONObject msg = new JSONObject();
        JSONArray arr = new JSONArray();
        try {
            for (TvController.TvStatus st : tvList()) {
                JSONObject o = new JSONObject();
                o.put("ip", st.ip);
                o.put("port", st.port);
                o.put("state", st.state);
                if (st.brand != null && !st.brand.isEmpty()) o.put("brand", st.brand.length() > 40 ? st.brand.substring(0, 40) : st.brand);
                if (st.model != null && !st.model.isEmpty()) o.put("model", st.model.length() > 60 ? st.model.substring(0, 60) : st.model);
                arr.put(o);
                if (arr.length() >= 50) break;
            }
            msg.put("type", "tv_report");
            msg.put("tvs", arr);
        } catch (Exception ignored) {
            // tidak terjadi untuk nilai sederhana
        }
        return msg;
    }

    public static void addListener(Listener l) {
        listeners.add(l);
    }

    public static void removeListener(Listener l) {
        listeners.remove(l);
    }

    static void notifyListeners() {
        for (Listener l : listeners) l.onAgentStateChanged();
    }
}
