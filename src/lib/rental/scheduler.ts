import { db } from "@/db/client";
import { bookings, outlets, rentalSessions, promos, rentalUnits, devices, tvScreensaverSettings } from "@/db/schema";
import { eq, and, inArray, isNotNull, isNull } from "drizzle-orm";
import { flashTimeWarning } from "@/lib/tv/automation";
import { shouldSendTvWarning } from "@/lib/unit-qr/rules";
import type { DeviceRecord } from "@/lib/devices/types";
import { logAudit } from "@/lib/audit/log";
import { hasConflict } from "./bookings";
import { queueBookingNotification, bookingMessages, outletName, BookingNotificationType } from "./notifications";
import { runHomeRentalScheduler } from "@/lib/home-rental/scheduler";
import { stopRentalSession, syncUnitDeviceToSessions } from "./sessions";
import { DeviceOffRetryQueue, isRetryableDeviceFailure } from "./device-retry";
import { notifySessionsAutoStopped, runSessionEndingPush, runLowStockPush } from "@/lib/push/triggers";

/**
 * Background sweep for the Reservation Engine — auto-release, waitlist
 * promotion, and time-based reminders. This codebase has no server-side cron
 * of any kind (single Next.js process via `next start`), so these functions
 * are meant to be called periodically by something external: either the
 * standalone scripts/booking-scheduler.ts poller (npm run scheduler, mirrors
 * the existing scripts/whatsapp-bot.ts pattern) or any external cron hitting
 * POST /api/bookings/scheduler/run. Pure DB logic — works whether or not the
 * WhatsApp bot is connected; only the actual message delivery depends on
 * that separate process (see notifications.ts).
 */

const MINUTE = 60000;

async function listOutlets(outletId?: string) {
  return outletId ? db.select().from(outlets).where(eq(outlets.id, outletId)) : db.select().from(outlets);
}

async function tryPromote(outletId: string, candidate: typeof bookings.$inferSelect) {
  const conflict = await hasConflict(outletId, candidate, candidate.scheduledStart, candidate.scheduledEnd, 0, candidate.id);
  if (conflict) return null;

  const autoConfirmed = !(candidate.dpAmount && candidate.dpAmount > 0);
  const now = new Date().toISOString();
  const [promoted] = await db
    .update(bookings)
    .set({ status: autoConfirmed ? "confirmed" : "pending", confirmedAt: autoConfirmed ? now : null, waitlistPosition: null })
    .where(eq(bookings.id, candidate.id))
    .returning();

  await logAudit({
    outletId,
    action: "promote_booking_from_waitlist",
    entityType: "booking",
    entityId: candidate.id,
    before: { status: "waitlisted" },
    after: { status: promoted.status },
  });

  if (promoted.bookingCode) {
    const name = await outletName(outletId);
    await queueBookingNotification({
      bookingId: promoted.id,
      outletId,
      type: "waitlist_available",
      phone: promoted.phone,
      message: bookingMessages.waitlistAvailable(promoted.bookingCode, name, promoted.scheduledStart),
    });
  }
  return promoted;
}

/**
 * Marks bookings that blew past their check-in grace window: never-confirmed
 * ("pending") bookings become "expired", confirmed-but-not-checked-in
 * bookings become "no_show" — each outlet's own bookingAutoReleaseMinutes
 * setting controls the grace period. Immediately tries to promote a matching
 * waitlisted booking into the freed slot for snappier turnaround than
 * waiting for the next full waitlist sweep.
 */
export async function runAutoRelease(outletId?: string) {
  const released: { bookingId: string; bookingCode: string | null; newStatus: string }[] = [];
  const outletRows = await listOutlets(outletId);

  for (const outlet of outletRows) {
    const cutoff = new Date(Date.now() - outlet.bookingAutoReleaseMinutes * MINUTE).toISOString();
    const stale = await db.select().from(bookings).where(and(eq(bookings.outletId, outlet.id), inArray(bookings.status, ["pending", "confirmed"] as any)));

    for (const b of stale) {
      if (b.scheduledStart > cutoff) continue; // grace period hasn't elapsed yet
      const newStatus = b.status === "pending" ? "expired" : "no_show";
      const now = new Date().toISOString();
      await db
        .update(bookings)
        .set(newStatus === "expired" ? { status: "expired", expiredAt: now } : { status: "no_show", noShowAt: now })
        .where(eq(bookings.id, b.id));
      await logAudit({
        outletId: outlet.id,
        action: newStatus === "expired" ? "auto_expire_booking" : "auto_no_show_booking",
        entityType: "booking",
        entityId: b.id,
        before: { status: b.status },
        after: { status: newStatus, reason: `Tidak check-in dalam ${outlet.bookingAutoReleaseMinutes} menit setelah jadwal mulai` },
      });
      released.push({ bookingId: b.id, bookingCode: b.bookingCode, newStatus });

      // Look for the earliest waitlisted booking that could use this unit/type now that it's free.
      const candidates = await db.select().from(bookings).where(and(eq(bookings.outletId, outlet.id), eq(bookings.status, "waitlisted")));
      const relevant = candidates
        .filter((c) => (b.rentalUnitId ? c.rentalUnitId === b.rentalUnitId || (!c.rentalUnitId && c.consoleType === b.consoleType) : c.consoleType === b.consoleType))
        .sort((a, c) => (a.waitlistPosition ?? 0) - (c.waitlistPosition ?? 0));
      for (const candidate of relevant) {
        if (await tryPromote(outlet.id, candidate)) break;
      }
    }
  }

  return released;
}

/** Periodic catch-all — re-checks every waitlisted booking regardless of what triggered the opening (a new unit added, an unrelated reschedule, etc), independent of runAutoRelease's immediate per-slot attempt. */
export async function runWaitlistSweep(outletId?: string) {
  const promotedIds: string[] = [];
  const outletRows = await listOutlets(outletId);
  for (const outlet of outletRows) {
    const waitlisted = await db
      .select()
      .from(bookings)
      .where(and(eq(bookings.outletId, outlet.id), eq(bookings.status, "waitlisted")))
      .orderBy(bookings.waitlistPosition);
    for (const candidate of waitlisted) {
      const promoted = await tryPromote(outlet.id, candidate);
      if (promoted) promotedIds.push(promoted.id);
    }
  }
  return promotedIds;
}

const REMINDER_WINDOWS: { type: BookingNotificationType; minutesBefore: number; toleranceMinutes: number; render: (code: string, name: string, start: string) => string }[] = [
  { type: "reminder_h24", minutesBefore: 1440, toleranceMinutes: 15, render: bookingMessages.reminderH24 },
  { type: "reminder_h2", minutesBefore: 120, toleranceMinutes: 10, render: bookingMessages.reminderH2 },
  { type: "reminder_15m", minutesBefore: 15, toleranceMinutes: 5, render: bookingMessages.reminderM15 },
];

/** Queues H-24/H-2/15-minute reminders for upcoming pending/confirmed bookings — each window only fires once per booking (dedup lives in queueBookingNotification) within a tolerance wide enough that a ~15s poll interval never misses it. */
export async function runReminders(outletId?: string) {
  const queued: string[] = [];
  const outletRows = await listOutlets(outletId);
  for (const outlet of outletRows) {
    const upcoming = await db.select().from(bookings).where(and(eq(bookings.outletId, outlet.id), inArray(bookings.status, ["pending", "confirmed"] as any)));
    if (upcoming.length === 0) continue;
    const name = await outletName(outlet.id);

    for (const b of upcoming) {
      if (!b.phone || !b.bookingCode) continue;
      const minutesUntil = (new Date(b.scheduledStart).getTime() - Date.now()) / MINUTE;
      for (const w of REMINDER_WINDOWS) {
        if (minutesUntil <= w.minutesBefore && minutesUntil > w.minutesBefore - w.toleranceMinutes) {
          const row = await queueBookingNotification({ bookingId: b.id, outletId: outlet.id, type: w.type, phone: b.phone, message: w.render(b.bookingCode, name, b.scheduledStart) });
          if (row) queued.push(row.id);
        }
      }
    }
  }
  return queued;
}

// Warning band for "your play time is almost up" — mirrors REMINDER_WINDOWS' tolerance-band
// trick: only fires once because a ~15s poll interval only catches remainingMinutes passing
// through this narrow band once per session, not because of any "already sent" bookkeeping.
const SESSION_WARNING_MINUTES_BEFORE = 15;
const SESSION_WARNING_TOLERANCE_MINUTES = 3;

/**
 * Tells the CUSTOMER (not just staff watching the dashboard) their play time is almost up —
 * only possible for sessions that came from a booking (checkInBooking sets session.bookingId),
 * since that's the only place a phone number + consent to message them exists. A walk-in
 * session started straight from the kasir with no booking has no phone on file, so it can
 * only ever be tracked from the dashboard countdown, not via WhatsApp — this is a deliberate
 * scope limit, not an oversight.
 */
export async function runSessionTimeWarning(outletId?: string) {
  const queued: string[] = [];
  const outletRows = await listOutlets(outletId);

  for (const outlet of outletRows) {
    const active = await db
      .select()
      .from(rentalSessions)
      .where(and(eq(rentalSessions.outletId, outlet.id), inArray(rentalSessions.status, ["running", "paused"] as any), isNotNull(rentalSessions.bookingId)));
    if (active.length === 0) continue;

    const promoIds = [...new Set(active.map((s) => s.promoId).filter((id): id is string => !!id))];
    const promoRows = promoIds.length ? await db.select().from(promos).where(inArray(promos.id, promoIds)) : [];
    const promoById = new Map(promoRows.map((p) => [p.id, p]));
    const name = await outletName(outlet.id);

    for (const session of active) {
      const promo = session.promoId ? promoById.get(session.promoId) : null;
      const allowedMinutes = promo?.durationMinutes ?? session.plannedMinutes;
      if (allowedMinutes === null || allowedMinutes === undefined) continue; // open-ended session — no "remaining" to warn about

      let effectivePauseMs = session.accumulatedPauseMs;
      if (session.status === "paused" && session.pausedAt) effectivePauseMs += Date.now() - new Date(session.pausedAt).getTime();
      const elapsedMinutes = Math.max(0, (Date.now() - new Date(session.startedAt).getTime() - effectivePauseMs) / MINUTE);
      const remainingMinutes = allowedMinutes + session.extendedMinutes - elapsedMinutes;

      if (remainingMinutes > SESSION_WARNING_MINUTES_BEFORE || remainingMinutes <= SESSION_WARNING_MINUTES_BEFORE - SESSION_WARNING_TOLERANCE_MINUTES) continue;

      const [booking] = await db.select().from(bookings).where(eq(bookings.id, session.bookingId!)).limit(1);
      if (!booking?.phone || !booking.bookingCode) continue;

      const row = await queueBookingNotification({
        bookingId: booking.id,
        outletId: outlet.id,
        type: "session_time_warning",
        phone: booking.phone,
        message: bookingMessages.sessionTimeWarning(booking.bookingCode, name, remainingMinutes),
      });
      if (row) queued.push(row.id);
    }
  }
  return queued;
}

/**
 * Server-side guarantee that a running/paused rental session actually stops (and its device
 * powers off) once its time is up — independent of any browser tab. Previously this ONLY
 * happened client-side (a useEffect on the Rental PS page itself, polling every 5s) which meant
 * a session with nobody's browser open to that one page — e.g. staff only watching the Live
 * Billing Board, or the PC monitor turned off overnight — never auto-stopped at all. This sweep
 * is the backstop: it runs via whichever of the two existing pollers the outlet already has
 * wired up (scripts/booking-scheduler.ts every 15s, or an external cron hitting
 * POST /api/bookings/scheduler/run), so it works regardless of any page being open.
 *
 * Deliberately NOT restricted to bookingId-linked sessions (unlike runSessionTimeWarning, which
 * only ever WARNS a customer by WhatsApp and therefore needs a phone number on file) — a walk-in
 * session with plannedMinutes set must auto-stop too, since that's exactly the scenario the
 * client-side-only mechanism could silently miss.
 *
 * Each session is stopped independently inside its own try/catch so one bad session (e.g. a
 * device that's offline — stopRentalSession already tolerates that internally, but just in
 * case) never aborts the sweep for every other session. "Sesi sudah selesai" errors are expected
 * races (the client-side check or a cashier's manual click already beat this sweep to it) and are
 * swallowed silently; anything else is logged.
 */
/**
 * Relay Reliability v2: TV yang gagal dimatikan karena Relay Agent sedang offline/menyambung ulang
 * dicoba lagi (lib/rental/device-retry.ts). Antrean hidup di memori proses scheduler
 * (scripts/booking-scheduler.ts) — tanpa tabel baru; bila proses restart, antrean hilang dan
 * perilakunya kembali seperti sebelum v2 (tidak lebih buruk).
 */
const deviceOffRetries = new DeviceOffRetryQueue();
let deviceRetryRunning = false;

export async function runDeviceOffRetries(): Promise<{ retried: number; succeeded: number }> {
  if (deviceRetryRunning) return { retried: 0, succeeded: 0 };
  deviceRetryRunning = true;
  let retried = 0;
  let succeeded = 0;
  try {
    for (const entry of deviceOffRetries.due(Date.now())) {
      retried++;
      try {
        // Validasi ulang: unit yang sudah dipakai sesi BARU tidak boleh dimatikan oleh perintah lama.
        const [active] = await db
          .select({ id: rentalSessions.id })
          .from(rentalSessions)
          .where(and(eq(rentalSessions.rentalUnitId, entry.unitId), inArray(rentalSessions.status, ["running", "paused"] as const)))
          .limit(1);
        if (active) {
          deviceOffRetries.settle(entry.unitId, "done", Date.now());
          console.log(`[device-retry] Unit ${entry.unitId}: sudah ada sesi baru, perintah matikan untuk sesi ${entry.sessionId} dibatalkan.`);
          continue;
        }
        const warning = await syncUnitDeviceToSessions(entry.unitId);
        if (!warning) {
          succeeded++;
          deviceOffRetries.settle(entry.unitId, "done", Date.now());
          console.log(`[device-retry] Unit ${entry.unitId}: TV berhasil dimatikan pada percobaan ulang ke-${entry.attempts + 1} (sesi ${entry.sessionId}).`);
        } else if (isRetryableDeviceFailure(warning)) {
          deviceOffRetries.settle(entry.unitId, "retry", Date.now());
        } else {
          // Gagal karena hal lain (atau jalur cadangan berhasil) — tidak diulang, cukup dicatat.
          deviceOffRetries.settle(entry.unitId, "done", Date.now());
          console.warn(`[device-retry] Unit ${entry.unitId}: berhenti mencoba — ${warning}`);
        }
      } catch (err) {
        deviceOffRetries.settle(entry.unitId, "retry", Date.now());
        console.error(`[device-retry] Unit ${entry.unitId}: percobaan ulang galat:`, err);
      }
    }
  } finally {
    deviceRetryRunning = false;
  }
  return { retried, succeeded };
}

export async function runSessionAutoStop(outletId?: string) {
  const stopped: { sessionId: string; rentalUnitId: string }[] = [];
  const outletRows = await listOutlets(outletId);

  for (const outlet of outletRows) {
    const active = await db
      .select()
      .from(rentalSessions)
      .where(and(eq(rentalSessions.outletId, outlet.id), inArray(rentalSessions.status, ["running", "paused"] as any)));
    if (active.length === 0) continue;

    const promoIds = [...new Set(active.map((s) => s.promoId).filter((id): id is string => !!id))];
    const promoRows = promoIds.length ? await db.select().from(promos).where(inArray(promos.id, promoIds)) : [];
    const promoById = new Map(promoRows.map((p) => [p.id, p]));

    for (const session of active) {
      const promo = session.promoId ? promoById.get(session.promoId) : null;
      const allowedMinutes = promo?.durationMinutes ?? session.plannedMinutes;
      if (allowedMinutes === null || allowedMinutes === undefined) continue; // open-ended session — never auto-stops

      let effectivePauseMs = session.accumulatedPauseMs;
      if (session.status === "paused" && session.pausedAt) effectivePauseMs += Date.now() - new Date(session.pausedAt).getTime();
      const elapsedMinutes = Math.max(0, (Date.now() - new Date(session.startedAt).getTime() - effectivePauseMs) / MINUTE);
      const remainingMinutes = allowedMinutes + session.extendedMinutes - elapsedMinutes;

      if (remainingMinutes > 0) continue;

      try {
        const result = await stopRentalSession(session.id);
        if (result.deviceWarning) {
          // Nobody's watching this run in real time, so at least get it into the server logs —
          // same message a cashier stopping manually would see as a toast.
          console.warn(`[runSessionAutoStop] Sesi ${session.id} berhenti otomatis, tapi: ${result.deviceWarning}`);
          // Agent offline / sedang menyambung ulang → coba matikan lagi nanti (lib/rental/device-retry.ts).
          if (isRetryableDeviceFailure(result.deviceWarning)) deviceOffRetries.enqueue(session.rentalUnitId, session.id, Date.now());
        }
        stopped.push({ sessionId: session.id, rentalUnitId: session.rentalUnitId });
      } catch (err: any) {
        if (err?.message !== "Sesi sudah selesai.") {
          console.error(`[runSessionAutoStop] Gagal menghentikan sesi ${session.id} otomatis:`, err);
        }
      }
    }
  }

  return stopped;
}

/**
 * Peringatan sisa waktu di TV bilik (migrasi 0028) — hanya untuk outlet yang menyalakannya di
 * Pengaturan › TV Screensaver. Sekali per sesi (rental_sessions.tv_warning_sent_at, dikosongkan
 * lagi saat waktu ditambah). Sesi "diklaim" lebih dulu dengan UPDATE ... WHERE tv_warning_sent_at
 * IS NULL supaya dua poller yang berjalan bersamaan tidak mengirim peringatan ganda.
 *
 * Perintah ke TV dikirim BERSAMAAN (Promise.allSettled) dan masing-masing menunggu beberapa detik
 * sebelum kembali ke HDMI, jadi sweep ini paling lama bertambah ±20 detik, tidak berlipat per unit.
 */
export async function runTvTimeWarning(outletId?: string) {
  const sent: string[] = [];
  const settingsRows = outletId
    ? await db.select().from(tvScreensaverSettings).where(and(eq(tvScreensaverSettings.outletId, outletId), eq(tvScreensaverSettings.timeWarningEnabled, true)))
    : await db.select().from(tvScreensaverSettings).where(eq(tvScreensaverSettings.timeWarningEnabled, true));
  const tasks: Promise<void>[] = [];

  for (const settings of settingsRows) {
    const active = await db
      .select()
      .from(rentalSessions)
      .where(and(eq(rentalSessions.outletId, settings.outletId), eq(rentalSessions.status, "running"), isNull(rentalSessions.tvWarningSentAt)));
    if (active.length === 0) continue;

    const promoIds = [...new Set(active.map((s) => s.promoId).filter((id): id is string => !!id))];
    const promoRows = promoIds.length ? await db.select().from(promos).where(inArray(promos.id, promoIds)) : [];
    const promoById = new Map(promoRows.map((p) => [p.id, p]));

    for (const session of active) {
      const promo = session.promoId ? promoById.get(session.promoId) : null;
      const allowedMinutes = promo?.durationMinutes ?? session.plannedMinutes;
      if (allowedMinutes === null || allowedMinutes === undefined || allowedMinutes <= 0) continue;
      const elapsedMs = Math.max(0, Date.now() - new Date(session.startedAt).getTime() - session.accumulatedPauseMs);
      const remainingSeconds = (allowedMinutes + session.extendedMinutes) * 60 - elapsedMs / 1000;
      if (!shouldSendTvWarning(remainingSeconds, settings.timeWarningMinutes, false)) continue;

      const claimed = await db
        .update(rentalSessions)
        .set({ tvWarningSentAt: new Date().toISOString() })
        .where(and(eq(rentalSessions.id, session.id), isNull(rentalSessions.tvWarningSentAt)))
        .returning({ id: rentalSessions.id });
      if (claimed.length === 0) continue;

      const [unit] = await db.select().from(rentalUnits).where(eq(rentalUnits.id, session.rentalUnitId)).limit(1);
      if (!unit?.deviceId) continue;
      const [device] = await db.select().from(devices).where(eq(devices.id, unit.deviceId)).limit(1);
      if (!device || (device.protocol as string) !== "android_tv_relay") continue;

      tasks.push(
        flashTimeWarning({ id: unit.id, outletId: unit.outletId, name: unit.name }, device as unknown as DeviceRecord, settings.timeWarningSeconds).then((ok) => {
          if (ok) sent.push(session.id);
        }),
      );
    }
  }

  await Promise.allSettled(tasks);
  return sent;
}

/**
 * Runs the full sweep in order — release-then-promote-then-remind — once per poll tick. Also
 * chains the Home Rental reminder sweep (pickup H-24/H-2, due-today, repeating overdue) here
 * rather than standing up a second external poller process — both scripts/booking-scheduler.ts
 * and POST /api/bookings/scheduler/run automatically cover Home Rental for free this way.
 */
export async function runBookingScheduler(outletId?: string) {
  const released = await runAutoRelease(outletId);
  const promoted = await runWaitlistSweep(outletId);
  const remindersQueued = await runReminders(outletId);
  const sessionWarningsQueued = await runSessionTimeWarning(outletId);
  const sessionsAutoStopped = await runSessionAutoStop(outletId);
  // v2: TV yang tadi gagal dimatikan karena Relay Agent offline dicoba lagi (validasi ulang per unit).
  const deviceRetries = await runDeviceOffRetries().catch((err) => {
    console.error("[device-retry] gagal:", err);
    return { retried: 0, succeeded: 0 };
  });
  // Notifikasi push ke HP staf (lib/push/triggers.ts) — tidak pernah melempar.
  await notifySessionsAutoStopped(sessionsAutoStopped);
  const pushSessionWarnings = await runSessionEndingPush(outletId);
  const pushLowStock = await runLowStockPush(outletId);
  // Setelah auto-stop: sesi yang baru saja habis tidak lagi "running", jadi tidak ikut diperingatkan.
  let tvTimeWarnings: string[] = [];
  try {
    tvTimeWarnings = await runTvTimeWarning(outletId);
  } catch (err) {
    // Mis. migrasi 0028 belum dijalankan — jangan sampai menggagalkan sweep booking lainnya.
    console.error("[runTvTimeWarning] gagal:", err);
  }
  const homeRental = await runHomeRentalScheduler(outletId);
  return {
    released,
    promoted,
    remindersQueued,
    sessionWarningsQueued,
    sessionsAutoStopped,
    deviceRetries,
    tvTimeWarnings,
    pushSessionWarnings,
    pushLowStock,
    homeRentalPickupRemindersQueued: homeRental.pickupRemindersQueued,
    homeRentalReturnRemindersQueued: homeRental.returnRemindersQueued,
    ranAt: new Date().toISOString(),
  };
}
