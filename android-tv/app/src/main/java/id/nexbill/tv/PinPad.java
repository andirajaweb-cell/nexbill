package id.nexbill.tv;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Layar PIN staf "di dalam aplikasi" (pilihan kedua selain pop-up): kotak ringkas di tengah layar dengan
 * 6 kotak PIN, papan angka 3×4 selebar kotak PIN (sejajar presisi) yang bisa dipilih tombol arah remote,
 * serta tombol Batal. 1.2.8: saat TV terhubung, PIN tidak diminta untuk sesi — sesi dari dashboard. Tombol angka di
 * remote langsung mengisi PIN; Back = batal. Dipasang di atas semua lapisan MainActivity.
 */
final class PinPad {
    interface Listener {
        void onSubmit(String pin);

        void onCancel();
    }

    private final FrameLayout overlay;
    private final LinearLayout card;
    private final TextView[] dots = new TextView[6];
    private final TextView error;
    private final TextView subtitle;
    private final Button firstKey;
    private Listener listener;
    private final StringBuilder pin = new StringBuilder();
    private boolean busy;

    /**
     * Ukuran dasar (dp). 1.2.8: kotak PIN & papan angka memakai LEBAR YANG SAMA (GRID_W) dan dibagi rata
     * dengan bobot, jadi 6 kotak PIN selalu sejajar tepat dengan 3 kolom tombol — dulu kotak PIN (6×62 dp)
     * lebih lebar dari papan angka (3×102 dp) sehingga di sebagian TV kotak PIN dan kolom kanan terpotong.
     * Ukurannya juga lebih ringkas; fitToScreen() lalu menskalakan seluruh kotak sesuai layar TV.
     */
    private static final int GRID_W = 264;
    private static final int KEY_H = 46;
    private static final int KEY_GAP = 8;
    private static final int DOT_H = 44;
    private static final int DOT_GAP = 6;

    PinPad(Context ctx, FrameLayout root) {
        overlay = new FrameLayout(ctx);
        overlay.setBackgroundColor(0xE6020617);
        overlay.setVisibility(View.GONE);
        overlay.setClickable(true);

        card = new LinearLayout(ctx);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setPadding(dp(ctx, 24), dp(ctx, 20), dp(ctx, 24), dp(ctx, 18));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xF00B1220);
        bg.setCornerRadius(dp(ctx, 24));
        bg.setStroke(dp(ctx, 1), 0x3322D3EE);
        card.setBackground(bg);

        // Semua isi memakai lebar yang sama → kotak PIN, tombol, dan tombol Batal sejajar presisi.
        LinearLayout body = new LinearLayout(ctx);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setGravity(Gravity.CENTER_HORIZONTAL);
        card.addView(body, new LinearLayout.LayoutParams(dp(ctx, GRID_W), LinearLayout.LayoutParams.WRAP_CONTENT));

        TextView brand = text(ctx, 11, 0xFF67E8F9, true);
        brand.setText("NEXBILL TV");
        brand.setLetterSpacing(0.35f);
        body.addView(brand, fullWidth());
        TextView title = text(ctx, 22, Color.WHITE, true);
        title.setText(R.string.pin_title);
        title.setPadding(0, dp(ctx, 4), 0, 0);
        body.addView(title, fullWidth());
        subtitle = text(ctx, 14, 0xFF94A3B8, false);
        subtitle.setPadding(0, dp(ctx, 2), 0, 0);
        body.addView(subtitle, fullWidth());

        LinearLayout row = new LinearLayout(ctx);
        row.setOrientation(LinearLayout.HORIZONTAL);
        for (int i = 0; i < dots.length; i++) {
            TextView d = text(ctx, 24, Color.WHITE, true);
            d.setGravity(Gravity.CENTER);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(ctx, DOT_H), 1f);
            if (i > 0) lp.leftMargin = dp(ctx, DOT_GAP);
            row.addView(d, lp);
            dots[i] = d;
        }
        LinearLayout.LayoutParams rowLp = fullWidth();
        rowLp.topMargin = dp(ctx, 14);
        body.addView(row, rowLp);

        error = text(ctx, 13, 0xFFFDA4AF, false);
        error.setMinHeight(dp(ctx, 22));
        error.setPadding(0, dp(ctx, 4), 0, dp(ctx, 2));
        body.addView(error, fullWidth());

        String[] keys = { "1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "OK" };
        Button first = null;
        for (int r = 0; r < 4; r++) {
            LinearLayout keyRow = new LinearLayout(ctx);
            keyRow.setOrientation(LinearLayout.HORIZONTAL);
            for (int c = 0; c < 3; c++) {
                final String k = keys[r * 3 + c];
                Button b = key(ctx, k);
                if (k.equals("⌫") || k.equals("OK")) b.setTextSize(18);
                b.setOnClickListener(v -> press(k));
                LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(ctx, KEY_H), 1f);
                if (c > 0) lp.leftMargin = dp(ctx, KEY_GAP);
                keyRow.addView(b, lp);
                if (first == null) first = b;
            }
            LinearLayout.LayoutParams krLp = fullWidth();
            if (r > 0) krLp.topMargin = dp(ctx, KEY_GAP);
            body.addView(keyRow, krLp);
        }
        firstKey = first;

        Button cancel = key(ctx, ctx.getString(R.string.pin_cancel_back));
        cancel.setTextSize(14);
        cancel.setPadding(dp(ctx, 12), 0, dp(ctx, 12), 0);
        cancel.setOnClickListener(v -> {
            if (listener != null) listener.onCancel();
        });
        LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(ctx, KEY_H));
        clp.topMargin = dp(ctx, 12);
        body.addView(cancel, clp);

        overlay.addView(card, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        root.addView(overlay, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        // Ukuran layar berubah (mis. resolusi TV diganti) → sesuaikan ulang.
        overlay.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> {
            if (r - l != or - ol || b - t != ob - ot) v.post(this::fitToScreen);
        });
        render();
    }

    private static LinearLayout.LayoutParams fullWidth() {
        return new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
    }

    /**
     * TV di pasaran punya resolusi & kepadatan layar berbeda (720p/1080p/4K, 32"–75"): ukuran layar
     * dalam dp bisa jauh lebih kecil dari kotak PIN (±450×600 dp). Dulu kotak dibiarkan membungkus
     * isinya, sehingga di TV tertentu kotak PIN, angka, dan tombol OK terpotong. Sekarang kotak diukur
     * dalam ukuran aslinya lalu diperkecil seragam (skala) agar selalu muat ±90% layar, tetap di tengah.
     */
    private void fitToScreen() {
        int w0 = overlay.getWidth();
        int h0 = overlay.getHeight();
        if (w0 <= 0 || h0 <= 0) {
            android.util.DisplayMetrics m = overlay.getResources().getDisplayMetrics();
            w0 = m.widthPixels;
            h0 = m.heightPixels;
        }
        int spec = View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED);
        card.measure(spec, spec);
        int w = card.getMeasuredWidth();
        int h = card.getMeasuredHeight();
        if (w <= 0 || h <= 0) return;
        // Diperkecil agar muat (maks. 88% tinggi layar), atau sedikit diperbesar di TV ber-dp besar supaya tetap terbaca.
        float s = Math.min(1.2f, Math.min(w0 * 0.9f / w, h0 * 0.88f / h));
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(w, h, Gravity.CENTER);
        card.setLayoutParams(lp);
        card.setPivotX(w / 2f);
        card.setPivotY(h / 2f);
        card.setScaleX(s);
        card.setScaleY(s);
    }

    boolean isShowing() {
        return overlay.getVisibility() == View.VISIBLE;
    }

    void show(String sub, Listener l) {
        listener = l;
        pin.setLength(0);
        busy = false;
        error.setText("");
        subtitle.setText(sub == null ? "" : sub);
        subtitle.setVisibility(sub == null || sub.isEmpty() ? View.GONE : View.VISIBLE);
        render();
        overlay.setVisibility(View.VISIBLE);
        overlay.bringToFront();
        fitToScreen();
        overlay.post(this::fitToScreen); // ukur ulang setelah teks subjudul/galat terpasang
        firstKey.requestFocus();
    }

    void hide() {
        overlay.setVisibility(View.GONE);
        listener = null;
        busy = false;
    }

    /** PIN ditolak: kosongkan dan tampilkan pesan, layar tetap terbuka. */
    void fail(String message) {
        busy = false;
        pin.setLength(0);
        error.setText(message);
        render();
        overlay.post(this::fitToScreen); // pesan galat panjang bisa menambah tinggi kotak
    }

    void setBusy(boolean b) {
        busy = b;
    }

    /** Tombol remote saat layar PIN terbuka. true = sudah ditangani. */
    boolean handleKey(KeyEvent e) {
        int k = e.getKeyCode();
        if (k >= KeyEvent.KEYCODE_0 && k <= KeyEvent.KEYCODE_9) {
            if (e.getAction() == KeyEvent.ACTION_UP) press(String.valueOf(k - KeyEvent.KEYCODE_0));
            return true;
        }
        if (k >= KeyEvent.KEYCODE_NUMPAD_0 && k <= KeyEvent.KEYCODE_NUMPAD_9) {
            if (e.getAction() == KeyEvent.ACTION_UP) press(String.valueOf(k - KeyEvent.KEYCODE_NUMPAD_0));
            return true;
        }
        if (k == KeyEvent.KEYCODE_DEL) {
            if (e.getAction() == KeyEvent.ACTION_UP) press("⌫");
            return true;
        }
        if (k == KeyEvent.KEYCODE_BACK || k == KeyEvent.KEYCODE_ESCAPE) {
            if (e.getAction() == KeyEvent.ACTION_UP && listener != null) listener.onCancel();
            return true;
        }
        return false; // tombol arah & OK → navigasi/klik tombol di layar
    }

    private void press(String k) {
        if (busy) return;
        if ("⌫".equals(k)) {
            if (pin.length() > 0) pin.setLength(pin.length() - 1);
        } else if ("OK".equals(k)) {
            submit();
            return;
        } else if (pin.length() < 6) {
            pin.append(k);
            error.setText("");
        }
        render();
        if (pin.length() == 6) submit();
    }

    private void submit() {
        if (pin.length() < 4) {
            error.setText(R.string.pin_too_short);
            return;
        }
        busy = true;
        if (listener != null) listener.onSubmit(pin.toString());
    }

    private void render() {
        for (int i = 0; i < dots.length; i++) {
            dots[i].setText(i < pin.length() ? "•" : "");
            GradientDrawable d = new GradientDrawable();
            d.setCornerRadius(dp(dots[i].getContext(), 10));
            d.setColor(0x66000000);
            d.setStroke(dp(dots[i].getContext(), i == pin.length() ? 2 : 1), i == pin.length() ? 0xFF22D3EE : 0x33FFFFFF);
            dots[i].setBackground(d);
        }
    }

    private static TextView text(Context ctx, float sp, int color, boolean bold) {
        TextView t = new TextView(ctx);
        t.setTextSize(sp);
        t.setTextColor(color);
        t.setGravity(Gravity.CENTER);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    private static Button key(Context ctx, String label) {
        Button b = new Button(ctx);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextSize(20);
        b.setPadding(0, 0, 0, 0);
        b.setMinHeight(0);
        b.setMinimumHeight(0);
        b.setMinWidth(0);
        b.setMinimumWidth(0);
        b.setTextColor(Color.WHITE);
        b.setFocusable(true);
        GradientDrawable normal = new GradientDrawable();
        normal.setCornerRadius(dp(ctx, 12));
        normal.setColor(0x14FFFFFF);
        normal.setStroke(dp(ctx, 1), 0x22FFFFFF);
        GradientDrawable focused = new GradientDrawable();
        focused.setCornerRadius(dp(ctx, 12));
        focused.setColor(0x4022D3EE);
        focused.setStroke(dp(ctx, 2), 0xFF22D3EE);
        StateListDrawable sl = new StateListDrawable();
        sl.addState(new int[] { android.R.attr.state_focused }, focused);
        sl.addState(new int[] { android.R.attr.state_pressed }, focused);
        sl.addState(new int[] {}, normal);
        b.setBackground(sl);
        return b;
    }

    private static int dp(Context ctx, int v) {
        return Math.round(v * ctx.getResources().getDisplayMetrics().density);
    }
}
