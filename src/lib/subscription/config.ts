import { DeviceProtocol } from "@/lib/devices/types";

/** Trial window length — see subscriptions.trialStartedAt/trialEndsAt in schema.ts. */
export const TRIAL_DAYS = 30;

/**
 * Protocols that imply physical smart-plug hardware (Tuya-family cloud plugs,
 * Tasmota/Sonoff MQTT/HTTP plugs) — entirely blocked during trial, since the
 * business rule is "beli smart plug dulu baru bisa pakai jalur ini", not just
 * a quantity limit like Android TV gets. See assertDeviceAllowed() below.
 */
export const SMART_PLUG_PROTOCOLS: DeviceProtocol[] = ["tuya", "tasmota_mqtt", "sonoff_ewelink", "http_generic", "cozylife_relay"];

/** Android-TV-family protocols (direct ADB or via Relay Agent) — allowed during trial, tanpa batas jumlah (sejak 2026-12-08). */
export const ANDROID_TV_PROTOCOLS: DeviceProtocol[] = ["android_tv_adb", "android_tv_relay"];

/** Reminder checkpoints the daily scheduler fires before trialEndsAt, in days-remaining. */
export const TRIAL_REMINDER_DAYS = [5, 2, 0] as const;

/**
 * Days after currentPeriodEnd a renewal invoice may go unpaid before status flips from "grace" to
 * "suspended" (full lockout except /dashboard/billing). Explicit business decision (2026-09-13):
 * 7 days, not 5 — was 5 before that date; see GracePaymentReminderPopup.tsx for the daily in-app
 * reminder shown throughout this window.
 */
export const RENEWAL_GRACE_DAYS = 7;

/** How many days before currentPeriodEnd the scheduler generates + sends the next renewal invoice. */
export const RENEWAL_INVOICE_LEAD_DAYS = 7;

/**
 * Pengingat perpanjangan ke merchant/outlet: mulai H-5 sebelum currentPeriodEnd (email sekali per
 * periode + pop-up harian + notifikasi lonceng), berisi tanggal habis dan batas akhir masa tenggang.
 */
export const RENEWAL_REMINDER_DAYS = 5;
