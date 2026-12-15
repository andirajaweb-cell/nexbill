package id.nexbill.app.agent;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import id.nexbill.app.R;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;

/**
 * Mode Penghubung TV — pengganti NexbillAgent (PC/Termux) di dalam aplikasi Android NEXBILL. Layanan
 * foreground (tipe connectedDevice) yang:
 *  1. tersambung ke hub NEXBILL (wss://relay.nexbill.id) dengan token Relay Agent — protokol sama dengan
 *     agent: auth → auth_ok, ping tiap 20 detik, dianggap putus bila 50 detik tanpa balasan, sambung ulang
 *     2→30 detik dengan jitter (dikembalikan ke 2 detik hanya setelah koneksi stabil 60 detik);
 *  2. menjalankan perintah TV Android (turnOn/turnOff/getState/openScreensaver/switchHdmi/getTvInfo) lewat
 *     ADB jaringan (TvController) dan membalas {type:"result"};
 *  3. melaporkan TV yang terhubung dari HP ini (tv_report) supaya bisa ditambahkan sekali klik di Kontrol
 *     Perangkat, dan mengecek TV yang dikenal tiap 60 detik (koneksi ADB tetap hangat).
 * TV Samsung/LG, smart plug CozyLife, dan Kontrol Lokal saat internet putus BELUM — perintahnya dibalas
 * galat yang menyarankan NexbillAgent di PC.
 */
public final class AgentService extends Service {
    public static final String ACTION_START = "id.nexbill.app.agent.START";
    public static final String ACTION_STOP = "id.nexbill.app.agent.STOP";
    private static final String CHANNEL_ID = "nexbill_agent";
    private static final int NOTIFICATION_ID = 7341;
    private static final long HEARTBEAT_MS = 20_000;
    private static final long PONG_TIMEOUT_MS = 50_000;
    private static final long AUTH_TIMEOUT_MS = 15_000;
    private static final long STABLE_MS = 60_000;
    private static final long MAX_RECONNECT_MS = 30_000;
    private static final long TV_KEEPALIVE_MS = 60_000;

    private static volatile TvController controller;
    private static volatile AgentService instance;

    private final ScheduledExecutorService timer = Executors.newSingleThreadScheduledExecutor();
    private final ExecutorService commands = Executors.newFixedThreadPool(4);
    private final Random random = new Random();
    private OkHttpClient http;
    private WebSocket socket;
    private ScheduledFuture<?> heartbeat;
    private ScheduledFuture<?> watchdog;
    private ScheduledFuture<?> authTimeout;
    private ScheduledFuture<?> keepalive;
    private volatile long lastPongAt;
    private volatile long authAt;
    private long reconnectMs = 2000;
    private volatile boolean stopped;
    private PowerManager.WakeLock wakeLock;

    /** Mulai (atau segarkan) layanan bila Mode Penghubung aktif & token ada. */
    public static void start(Context c) {
        Intent i = new Intent(c, AgentService.class).setAction(ACTION_START);
        if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i);
        else c.startService(i);
    }

    public static void stop(Context c) {
        c.stopService(new Intent(c, AgentService.class));
    }

    /** TvController bersama (layar "Hubungkan TV" memakai koneksi ADB yang sama dengan layanan). */
    public static synchronized TvController controller(Context c) throws Exception {
        if (controller == null) {
            AdbCrypto crypto = AdbCrypto.loadOrCreate(new File(c.getFilesDir(), "adb"));
            controller = new TvController(crypto, "nexbill@" + Build.MODEL.replaceAll("[^A-Za-z0-9._-]", "_"));
        }
        return controller;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        startInForeground();
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            AgentState.setEnabled(this, false);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!AgentState.enabled(this) || !AgentState.isValidToken(AgentState.token(this))) {
            AgentState.setHub(AgentState.Hub.OFF, "");
            stopSelf();
            return START_NOT_STICKY;
        }
        instance = this;
        if (http == null) {
            http = new OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(0, TimeUnit.MILLISECONDS).build();
            acquireWakeLock();
            connect();
            keepalive = timer.scheduleWithFixedDelay(this::tvKeepalive, 5_000, TV_KEEPALIVE_MS, TimeUnit.MILLISECONDS);
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if (instance == this) instance = null;
        stopped = true;
        clearTimers();
        if (keepalive != null) keepalive.cancel(false);
        if (socket != null) socket.cancel();
        timer.shutdownNow();
        commands.shutdownNow();
        if (controller != null) controller.closeAll();
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        AgentState.setHub(AgentState.Hub.OFF, "");
        super.onDestroy();
    }

    /* ------------------------------------------------------------------ notifikasi ------------------------------------------------------------------ */

    private void startInForeground() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL_ID) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, getString(R.string.agent_channel_name), NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        Intent open = new Intent(this, AgentActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        int piFlags = Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT : PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, piFlags);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL_ID) : new Notification.Builder(this);
        b.setSmallIcon(R.drawable.ic_notification_icon)
            .setContentTitle(getString(R.string.agent_notification_title))
            .setContentText(getString(R.string.agent_notification_text))
            .setOngoing(true)
            .setContentIntent(pi);
        Notification n = b.build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
        else startForeground(NOTIFICATION_ID, n);
    }

    private void acquireWakeLock() {
        // CPU tetap bangun sebentar-sebentar untuk ping & perintah walau layar HP mati.
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm == null) return;
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nexbill:agent");
        wakeLock.setReferenceCounted(false);
        wakeLock.acquire();
    }

    /* ------------------------------------------------------------------ hub ------------------------------------------------------------------ */

    private void clearTimers() {
        if (heartbeat != null) heartbeat.cancel(false);
        if (watchdog != null) watchdog.cancel(false);
        if (authTimeout != null) authTimeout.cancel(false);
        heartbeat = watchdog = authTimeout = null;
    }

    private void connect() {
        if (stopped) return;
        AgentState.setHub(AgentState.Hub.CONNECTING, "");
        Request req = new Request.Builder().url(AgentState.hubUrl(this)).build();
        socket = http.newWebSocket(req, new Listener());
    }

    private void scheduleReconnect() {
        if (stopped) return;
        long connectedFor = authAt > 0 ? System.currentTimeMillis() - authAt : 0;
        if (connectedFor >= STABLE_MS) reconnectMs = 2000;
        // jitter ±30% supaya banyak outlet tidak menyerbu hub bersamaan setelah hub restart
        long delay = (long) (reconnectMs * (0.7 + random.nextDouble() * 0.6));
        reconnectMs = Math.min((long) (reconnectMs * 1.5), MAX_RECONNECT_MS);
        authAt = 0;
        timer.schedule(this::connect, delay, TimeUnit.MILLISECONDS);
    }

    private void send(JSONObject msg) {
        WebSocket ws = socket;
        if (ws != null) ws.send(msg.toString());
    }

    private JSONObject authMessage() throws Exception {
        JSONObject m = new JSONObject();
        m.put("type", "auth");
        m.put("token", AgentState.token(this));
        m.put("agentVersion", AgentState.AGENT_VERSION);
        m.put("capabilities", new JSONArray(TvCommands.CAPABILITIES));
        m.put("os", "android-app-" + Build.VERSION.SDK_INT);
        return m;
    }

    private final class Listener extends WebSocketListener {
        @Override
        public void onOpen(WebSocket ws, Response response) {
            try {
                send(authMessage());
            } catch (Exception e) {
                ws.cancel();
                return;
            }
            authTimeout = timer.schedule(ws::cancel, AUTH_TIMEOUT_MS, TimeUnit.MILLISECONDS);
        }

        @Override
        public void onMessage(WebSocket ws, String text) {
            lastPongAt = System.currentTimeMillis();
            JSONObject msg;
            try {
                msg = new JSONObject(text);
            } catch (Exception e) {
                return;
            }
            String type = msg.optString("type");
            if ("auth_ok".equals(type)) {
                if (authTimeout != null) authTimeout.cancel(false);
                authAt = System.currentTimeMillis();
                lastPongAt = authAt;
                AgentState.setHub(AgentState.Hub.ONLINE, "");
                heartbeat = timer.scheduleWithFixedDelay(() -> {
                    try {
                        send(new JSONObject().put("type", "ping"));
                    } catch (Exception ignored) {
                        // tidak terjadi
                    }
                }, HEARTBEAT_MS, HEARTBEAT_MS, TimeUnit.MILLISECONDS);
                watchdog = timer.scheduleWithFixedDelay(() -> {
                    if (System.currentTimeMillis() - lastPongAt > PONG_TIMEOUT_MS) ws.cancel();
                }, 5_000, 5_000, TimeUnit.MILLISECONDS);
                send(AgentState.tvReport());
                return;
            }
            if ("auth_error".equals(type)) {
                // Token ditolak tidak akan diterima di percobaan ke-100 juga — berhenti, tunggu token baru.
                stopped = true;
                AgentState.setHub(AgentState.Hub.TOKEN_REJECTED, msg.optString("message", ""));
                ws.close(1000, "token rejected");
                return;
            }
            if ("command".equals(type)) commands.execute(() -> send(handleCommand(msg)));
            // pong, local_config: tidak ada yang perlu dilakukan (Kontrol Lokal belum didukung)
        }

        @Override
        public void onClosing(WebSocket ws, int code, String reason) {
            ws.close(1000, null);
        }

        @Override
        public void onClosed(WebSocket ws, int code, String reason) {
            onDisconnected(ws, reason);
        }

        @Override
        public void onFailure(WebSocket ws, Throwable t, Response response) {
            onDisconnected(ws, t == null ? "" : t.getMessage());
        }
    }

    private void onDisconnected(WebSocket ws, String reason) {
        if (ws != socket) return; // koneksi lama yang sudah diganti
        clearTimers();
        socket = null;
        if (AgentState.hub() != AgentState.Hub.TOKEN_REJECTED) AgentState.setHub(stopped ? AgentState.Hub.OFF : AgentState.Hub.ERROR, reason);
        scheduleReconnect();
    }

    /* ------------------------------------------------------------------ perintah ------------------------------------------------------------------ */

    private JSONObject handleCommand(JSONObject msg) {
        JSONObject res = new JSONObject();
        try {
            res.put("type", "result");
            res.put("id", msg.optString("id"));
            String plugType = msg.optString("plugType", "");
            String platform = msg.optString("tvPlatform", "");
            TvController.Result r;
            if (!plugType.isEmpty() && !"null".equals(plugType)) {
                r = TvController.Result.fail(getString(R.string.agent_unsupported_plug));
            } else if (!platform.isEmpty() && !"null".equals(platform) && !"android".equals(platform)) {
                r = TvController.Result.fail(getString(R.string.agent_unsupported_tv));
            } else {
                Integer port = msg.has("port") && !msg.isNull("port") ? msg.optInt("port", -1) : null;
                Integer hdmi = msg.has("hdmiPort") && !msg.isNull("hdmiPort") ? msg.optInt("hdmiPort", -1) : null;
                String browser = msg.isNull("browserPackage") ? null : msg.optString("browserPackage", null);
                r = controller(this).run(msg.optString("action"), msg.optString("ip"), port, hdmi, browser);
            }
            res.put("ok", r.ok);
            if (!r.ok) res.put("error", r.error);
            if (r.state != null) res.put("state", r.state);
            if (r.info != null) {
                JSONObject info = new JSONObject();
                for (Map.Entry<String, String> e : r.info.entrySet()) info.put(e.getKey(), e.getValue());
                if (r.browsers != null) info.put("browsers", new JSONArray(r.browsers));
                res.put("info", info);
            }
        } catch (Exception e) {
            try {
                res.put("ok", false);
                res.put("error", e.getMessage() == null ? "Perintah gagal dijalankan." : e.getMessage());
            } catch (Exception ignored) {
                // tidak terjadi
            }
        }
        return res;
    }

    /** TV yang dikenal dicek tiap 60 detik: koneksi ADB tetap hangat, status di layar & hub segar. */
    private void tvKeepalive() {
        try {
            TvController c = controller(this);
            boolean changed = false;
            for (String key : AgentState.knownTvs(this)) {
                int idx = key.lastIndexOf(':');
                String ip = key.substring(0, idx);
                int port = Integer.parseInt(key.substring(idx + 1));
                TvController.TvStatus st = c.probe(ip, port);
                TvController.TvStatus prev = null;
                for (TvController.TvStatus s : AgentState.tvList()) if (s.ip.equals(ip)) prev = s;
                if (prev == null || !prev.state.equals(st.state)) changed = true;
                if (st.brand == null && prev != null) st.brand = prev.brand;
                if (st.model == null && prev != null) st.model = prev.model;
                AgentState.putTv(st);
            }
            if (changed && AgentState.hub() == AgentState.Hub.ONLINE) send(AgentState.tvReport());
        } catch (Exception ignored) {
            // dicoba lagi di putaran berikutnya
        }
    }

    /** Dipanggil layar setup setelah menghubungkan/melupakan TV. */
    public static void reportNow(Context c) {
        AgentService s = instance;
        if (s != null && AgentState.hub() == AgentState.Hub.ONLINE) {
            try {
                s.timer.execute(() -> s.send(AgentState.tvReport()));
            } catch (Exception ignored) {
                // layanan sedang berhenti
            }
        }
    }

    /** IPv4 jaringan lokal HP ini (WiFi), untuk "Cari TV". */
    public static List<String> localIpv4() {
        List<String> out = new ArrayList<>();
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InetAddress a : Collections.list(ni.getInetAddresses())) {
                    if (a instanceof Inet4Address && TvCommands.isPrivateLanIPv4(a.getHostAddress())) out.add(a.getHostAddress());
                }
            }
        } catch (Exception ignored) {
            // tanpa jaringan
        }
        return out;
    }
}
