package id.nexbill.app.agent;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Menyalakan lagi Mode Penghubung TV setelah HP restart atau aplikasi diperbarui. */
public final class AgentBootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String a = intent == null ? null : intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(a) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(a) && !"android.intent.action.QUICKBOOT_POWERON".equals(a)) return;
        if (AgentState.enabled(context) && AgentState.isValidToken(AgentState.token(context))) {
            try {
                AgentService.start(context);
            } catch (Exception ignored) {
                // Android membatasi layanan latar — akan menyala saat aplikasi dibuka
            }
        }
    }
}
