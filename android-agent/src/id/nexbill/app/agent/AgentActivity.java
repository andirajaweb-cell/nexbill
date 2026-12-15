package id.nexbill.app.agent;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import id.nexbill.app.R;

import java.util.List;

/**
 * Layar "Mode Penghubung TV" di aplikasi Android NEXBILL — dibuka dari tombol di dashboard
 * (nexbill://agent) atau notifikasi layanan. Isinya: token Relay Agent (tempel dari menu Chat),
 * nyala/matikan, cari TV Android di WiFi, hubungkan (TV menampilkan "Izinkan"), dan izin baterai.
 * Tampilan dibuat dari kode (tanpa XML) supaya tidak bentrok dengan berkas proyek Bubblewrap.
 */
public final class AgentActivity extends Activity implements AgentState.Listener {
    private static final int BG = 0xFF050810;
    private static final int CARD = 0xFF0E1424;
    private static final int TEXT = 0xFFE6EAF2;
    private static final int MUTED = 0xFF8A93A6;
    private static final int ACCENT = 0xFF22D3EE;
    private static final int OK = 0xFF34D399;
    private static final int WARN = 0xFFFBBF24;
    private static final int BAD = 0xFFF87171;

    private TextView statusView;
    private EditText tokenInput;
    private Button toggleButton;
    private LinearLayout tvList;
    private TextView tvMessage;
    private EditText ipInput;
    private Button scanButton;
    private volatile boolean busy;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(BG);
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(BG);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(16);
        root.setPadding(pad, pad, pad, dp(32));
        scroll.addView(root);

        root.addView(text(getString(R.string.agent_title), 22, TEXT, true));
        root.addView(spaced(text(getString(R.string.agent_intro), 14, MUTED, false), 6));

        // Status hub
        LinearLayout statusCard = card(root);
        statusCard.addView(text(getString(R.string.agent_status_label), 12, MUTED, false));
        statusView = text("", 15, TEXT, true);
        statusCard.addView(statusView);

        // Token & saklar
        LinearLayout tokenCard = card(root);
        tokenCard.addView(text(getString(R.string.agent_token_label), 14, TEXT, true));
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        tokenInput = input(getString(R.string.agent_token_hint));
        tokenInput.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD);
        tokenInput.setText(AgentState.token(this));
        row.addView(tokenInput, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        Button paste = button(getString(R.string.agent_paste), false);
        paste.setOnClickListener(v -> pasteToken());
        row.addView(paste);
        tokenCard.addView(spaced(row, 6));
        tokenCard.addView(spaced(text(getString(R.string.agent_token_help), 12, MUTED, false), 6));
        toggleButton = button("", true);
        toggleButton.setOnClickListener(v -> toggle());
        tokenCard.addView(spaced(toggleButton, 10));

        // TV
        LinearLayout tvCard = card(root);
        tvCard.addView(text(getString(R.string.agent_tv_section), 14, TEXT, true));
        tvCard.addView(spaced(text(getString(R.string.agent_tv_help), 12, MUTED, false), 6));
        scanButton = button(getString(R.string.agent_scan), true);
        scanButton.setOnClickListener(v -> scan());
        tvCard.addView(spaced(scanButton, 10));
        LinearLayout manual = new LinearLayout(this);
        manual.setOrientation(LinearLayout.HORIZONTAL);
        ipInput = input(getString(R.string.agent_ip_hint));
        ipInput.setInputType(InputType.TYPE_CLASS_PHONE);
        manual.addView(ipInput, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        Button connectManual = button(getString(R.string.agent_connect), false);
        connectManual.setOnClickListener(v -> connect(ipInput.getText().toString().trim(), 5555));
        manual.addView(connectManual);
        tvCard.addView(spaced(manual, 8));
        tvMessage = text("", 13, WARN, false);
        tvCard.addView(spaced(tvMessage, 8));
        tvList = new LinearLayout(this);
        tvList.setOrientation(LinearLayout.VERTICAL);
        tvCard.addView(tvList);
        tvCard.addView(spaced(text(getString(R.string.agent_next_step), 12, MUTED, false), 10));
        Button openDash = button(getString(R.string.agent_open_dashboard), false);
        openDash.setOnClickListener(v -> startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://dashboard.nexbill.id/dashboard/devices"))));
        tvCard.addView(spaced(openDash, 8));

        // Baterai
        LinearLayout batCard = card(root);
        batCard.addView(text(getString(R.string.agent_battery_help), 12, MUTED, false));
        Button bat = button(getString(R.string.agent_battery), false);
        bat.setOnClickListener(v -> openBatterySettings());
        batCard.addView(spaced(bat, 8));

        setContentView(scroll);
    }

    @Override
    protected void onResume() {
        super.onResume();
        AgentState.addListener(this);
        if (AgentState.enabled(this) && AgentState.isValidToken(AgentState.token(this))) AgentService.start(this);
        render();
    }

    @Override
    protected void onPause() {
        AgentState.removeListener(this);
        super.onPause();
    }

    @Override
    public void onAgentStateChanged() {
        runOnUiThread(this::render);
    }

    /* ------------------------------------------------------------------ aksi ------------------------------------------------------------------ */

    private void pasteToken() {
        ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        ClipData clip = cm == null ? null : cm.getPrimaryClip();
        if (clip != null && clip.getItemCount() > 0 && clip.getItemAt(0).getText() != null) {
            // Ambil kata pertama yang berbentuk token (pesan Chat berisi kalimat lain juga).
            String found = "";
            for (String w : clip.getItemAt(0).getText().toString().split("\\s+")) {
                if (AgentState.isValidToken(w)) {
                    found = w;
                    break;
                }
            }
            tokenInput.setText(found.isEmpty() ? clip.getItemAt(0).getText().toString().trim() : found);
        }
    }

    private void toggle() {
        if (AgentState.enabled(this)) {
            AgentState.setEnabled(this, false);
            AgentService.stop(this);
            render();
            return;
        }
        String token = tokenInput.getText().toString().trim();
        if (!AgentState.isValidToken(token)) {
            Toast.makeText(this, R.string.agent_token_invalid, Toast.LENGTH_LONG).show();
            return;
        }
        boolean tokenChanged = !token.equals(AgentState.token(this));
        AgentState.setToken(this, token);
        AgentState.setEnabled(this, true);
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 1);
        }
        if (tokenChanged) AgentService.stop(this);
        AgentService.start(this);
        render();
    }

    private void scan() {
        if (busy) return;
        final List<String> ips = AgentService.localIpv4();
        if (ips.isEmpty()) {
            tvMessage.setText(R.string.agent_no_wifi);
            return;
        }
        busy = true;
        scanButton.setText(R.string.agent_scanning);
        tvMessage.setText("");
        new Thread(() -> {
            List<String> found = TvController.scan(ips, 5555);
            try {
                TvController c = AgentService.controller(this);
                for (String ip : found) {
                    TvController.TvStatus st = c.probe(ip, 5555);
                    AgentState.putTv(st);
                    if ("ready".equals(st.state)) AgentState.rememberTv(this, ip, 5555);
                }
            } catch (Exception e) {
                runOnUiThread(() -> tvMessage.setText(e.getMessage()));
            }
            AgentService.reportNow(this);
            runOnUiThread(() -> {
                busy = false;
                scanButton.setText(R.string.agent_scan);
                if (found.isEmpty()) tvMessage.setText(R.string.agent_scan_none);
                render();
            });
        }).start();
    }

    private void connect(String ip, int port) {
        if (busy) return;
        if (!TvCommands.isPrivateLanIPv4(ip)) {
            tvMessage.setText(R.string.agent_ip_invalid);
            return;
        }
        busy = true;
        tvMessage.setText("");
        new Thread(() -> {
            try {
                TvController c = AgentService.controller(this);
                TvController.TvStatus st = c.connectTv(ip, port, 60_000, () -> runOnUiThread(() -> tvMessage.setText(R.string.agent_waiting_allow)));
                AgentState.putTv(st);
                if ("ready".equals(st.state)) AgentState.rememberTv(this, ip, port);
                AgentService.reportNow(this);
                runOnUiThread(() -> tvMessage.setText(st.error == null ? "" : st.error));
            } catch (Exception e) {
                runOnUiThread(() -> tvMessage.setText(e.getMessage()));
            } finally {
                busy = false;
                runOnUiThread(this::render);
            }
        }).start();
    }

    private void forget(String ip) {
        AgentState.forgetTv(this, ip);
        AgentService.reportNow(this);
        render();
    }

    private void openBatterySettings() {
        try {
            startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
        } catch (Exception e) {
            startActivity(new Intent(Settings.ACTION_SETTINGS));
        }
    }

    /* ------------------------------------------------------------------ tampilan ------------------------------------------------------------------ */

    private void render() {
        boolean on = AgentState.enabled(this);
        toggleButton.setText(on ? R.string.agent_disable : R.string.agent_enable);
        AgentState.Hub hub = on ? AgentState.hub() : AgentState.Hub.OFF;
        int color;
        String label;
        switch (hub) {
            case ONLINE:
                color = OK;
                label = getString(R.string.agent_hub_online);
                break;
            case CONNECTING:
                color = ACCENT;
                label = getString(R.string.agent_hub_connecting);
                break;
            case TOKEN_REJECTED:
                color = BAD;
                label = getString(R.string.agent_hub_rejected);
                break;
            case ERROR:
                color = WARN;
                label = getString(R.string.agent_hub_error);
                break;
            default:
                color = MUTED;
                label = getString(R.string.agent_hub_off);
        }
        String err = AgentState.hubError();
        statusView.setText(err.isEmpty() || hub == AgentState.Hub.ONLINE ? label : label + "\n" + err);
        statusView.setTextColor(color);

        tvList.removeAllViews();
        for (final TvController.TvStatus st : AgentState.tvList()) {
            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(Gravity.CENTER_VERTICAL);
            String name = (st.brand != null ? st.brand + " " : "") + (st.model != null ? st.model : "");
            TextView t = text(st.ip + (name.trim().isEmpty() ? "" : " — " + name.trim()) + "\n" + stateLabel(st.state), 13, stateColor(st.state), false);
            row.addView(t, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
            if (!"ready".equals(st.state)) {
                Button b = button(getString(R.string.agent_connect), false);
                b.setOnClickListener(v -> connect(st.ip, st.port));
                row.addView(b);
            }
            Button f = button(getString(R.string.agent_forget), false);
            f.setOnClickListener(v -> forget(st.ip));
            row.addView(f);
            tvList.addView(spaced(row, 8));
        }
    }

    private String stateLabel(String state) {
        if ("ready".equals(state)) return getString(R.string.agent_state_ready);
        if ("unauthorized".equals(state)) return getString(R.string.agent_state_unauthorized);
        if ("found".equals(state)) return getString(R.string.agent_state_found);
        return getString(R.string.agent_state_offline);
    }

    private int stateColor(String state) {
        if ("ready".equals(state)) return OK;
        if ("unauthorized".equals(state) || "found".equals(state)) return WARN;
        return BAD;
    }

    private int dp(int v) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }

    private TextView text(String s, int sp, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(color);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    private EditText input(String hint) {
        EditText e = new EditText(this);
        e.setHint(hint);
        e.setHintTextColor(MUTED);
        e.setTextColor(TEXT);
        e.setSingleLine(true);
        e.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        return e;
    }

    private Button button(String label, boolean primary) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextColor(primary ? BG : TEXT);
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(10));
        bg.setColor(primary ? ACCENT : 0xFF1C2438);
        b.setBackground(bg);
        b.setPadding(dp(14), dp(8), dp(14), dp(8));
        return b;
    }

    private LinearLayout card(LinearLayout parent) {
        LinearLayout c = new LinearLayout(this);
        c.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(14));
        bg.setColor(CARD);
        bg.setStroke(dp(1), 0xFF1F2A44);
        c.setBackground(bg);
        c.setPadding(dp(14), dp(12), dp(14), dp(14));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(14);
        parent.addView(c, lp);
        return c;
    }

    private View spaced(View v, int topDp) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(topDp);
        v.setLayoutParams(lp);
        return v;
    }

}
