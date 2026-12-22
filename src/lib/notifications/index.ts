import { db } from "@/db/client";
import { and, eq, gte, inArray, or, isNull, sql } from "drizzle-orm";
import { products, approvalRequests, expenses, bookings, subscriptions, notificationReads, platformAnnouncements, outlets, auditLogs, staffUsers } from "@/db/schema";
import { hasPermission, type StaffRole } from "@/lib/auth/permissions";
import { listUnitsNeedingMaintenance } from "@/lib/rental/maintenance";
import { DATE_LOCALE, translate, type LangCode } from "@/lib/i18n/registry";
import { formatTanggalWib, inRenewalReminderWindow, renewalDates } from "@/lib/subscription/renewal-reminder";
import { RENEWAL_REMINDER_DAYS } from "@/lib/subscription/config";
// Side-effect imports — this module runs server-side (API routes), so it can't rely on some
// client page having already registered these dictionaries; each must be imported directly by
// whatever server module actually calls translate() with its keys. dict-staff's approvalType.*
// keys are reused here instead of duplicating another 6-language translation for the same labels.
import "@/lib/i18n/dict-notifications";
import "@/lib/i18n/dict-staff";
import "@/lib/i18n/dict-downloads";
import { downloadManifestFiles, loadDownloadSettings } from "@/lib/downloads/server";
import { downloadNotices } from "@/lib/downloads/settings";
import { downloadGuideName, downloadToolName, downloadToolNotice } from "@/lib/downloads/labels";

export type NotificationSeverity = "info" | "warning" | "critical";

export type NotificationType =
  | "low_stock"
  | "approval_pending"
  | "shift_variance"
  | "expense_pending"
  | "booking_pending"
  | "subscription_trial"
  | "announcement"
  | "maintenance_due"
  | "manual_cost"
  | "download_update";

export type NotificationItem = {
  key: string;
  type: NotificationType;
  severity: NotificationSeverity;
  title: string;
  message: string;
  link: string;
  createdAt: string;
  read: boolean;
};

/** Keyed to the same staff.approvalType.* strings the Staff page already uses (dict-staff.ts) — one 6-language translation, reused here instead of duplicated. */
const APPROVAL_TYPE_KEY: Record<string, string> = {
  void_order: "staff.approvalType.voidOrder",
  void_item: "staff.approvalType.voidItem",
  refund: "staff.approvalType.refund",
  discount_override: "staff.approvalType.discountOverride",
  cancel_session: "staff.approvalType.cancelSession",
  shift_close_review: "staff.approvalType.shiftCloseReview",
  cash_transfer: "staff.approvalType.cashTransfer",
};

function daysUntil(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / (24 * 60 * 60 * 1000));
}

/**
 * All 5 Settings > Notifikasi toggles in one query — added 2026-09-13 alongside actually wiring
 * up the 4 that were previously saved to the DB but never once read anywhere (notifyLowStock,
 * notifyPendingApproval, notifyBookingReminder, notifyShiftVariance — only notifyMaintenanceDue
 * was ever actually checked, each via its own separate query). Fetched once per getNotifications()
 * call instead of once per source function, same round-trip-saving spirit as the existing
 * Promise.all batching below.
 */
async function getNotificationToggles(outletId: string) {
  const [row] = await db
    .select({
      notifyLowStock: outlets.notifyLowStock,
      notifyPendingApproval: outlets.notifyPendingApproval,
      notifyShiftVariance: outlets.notifyShiftVariance,
      notifyBookingReminder: outlets.notifyBookingReminder,
      notifyMaintenanceDue: outlets.notifyMaintenanceDue,
    })
    .from(outlets)
    .where(eq(outlets.id, outletId))
    .limit(1);
  // Every toggle defaults to "on" if the outlet row is somehow missing (session edge case already
  // handled defensively elsewhere) — matches the outlets table's own notNull().default(true) for
  // each of these columns, so a missing row never silently goes quiet instead of just erroring.
  return {
    notifyLowStock: row?.notifyLowStock ?? true,
    notifyPendingApproval: row?.notifyPendingApproval ?? true,
    notifyShiftVariance: row?.notifyShiftVariance ?? true,
    notifyBookingReminder: row?.notifyBookingReminder ?? true,
    notifyMaintenanceDue: row?.notifyMaintenanceDue ?? true,
  };
}

// ---- Low stock (everyone) ----
async function lowStockItems(outletId: string, lang: LangCode, enabled: boolean): Promise<NotificationItem[]> {
  if (!enabled) return [];
  const rows = await db
    .select()
    .from(products)
    .where(sql`${products.outletId} = ${outletId} AND ${products.stockQty} <= ${products.lowStockThreshold} AND ${products.isActive} = true`);
  return rows.map((p) => ({
    key: `low_stock:${p.id}`,
    type: "low_stock" as const,
    severity: p.stockQty <= 0 ? ("critical" as const) : ("warning" as const),
    title: translate(lang, "notifications.lowStock.title", "Stok menipis"),
    message: translate(lang, "notifications.lowStock.message", "{name} tersisa {qty} {unit} (ambang batas {threshold})")
      .replace("{name}", p.name)
      .replace("{qty}", String(p.stockQty))
      .replace("{unit}", p.unit)
      .replace("{threshold}", String(p.lowStockThreshold)),
    link: "/dashboard/inventory",
    createdAt: p.updatedAt,
    read: false,
  }));
}

// ---- Pending void/refund/discount/cash-transfer approvals (only those who can decide them) ----
// shift_close_review is deliberately EXCLUDED here — it's its own notification type below
// (shiftVarianceItems), gated by the separate "Selisih Kas Shift" toggle, since lumping it into
// this generic bucket meant notifyShiftVariance had no way to hide just it.
async function approvalItems(outletId: string, lang: LangCode): Promise<NotificationItem[]> {
  const rows = await db
    .select()
    .from(approvalRequests)
    .where(and(eq(approvalRequests.outletId, outletId), eq(approvalRequests.status, "pending"), sql`${approvalRequests.type} != 'shift_close_review'`));
  return rows.map((a) => ({
    key: `approval:${a.id}`,
    type: "approval_pending" as const,
    severity: "warning" as const,
    title: `${translate(lang, "notifications.approvalPending.titlePrefix", "Persetujuan")} ${
      APPROVAL_TYPE_KEY[a.type] ? translate(lang, APPROVAL_TYPE_KEY[a.type], a.type) : a.type
    }`,
    message: a.reason ?? translate(lang, "notifications.approvalPending.messageFallback", "Menunggu persetujuan ({refType})").replace("{refType}", a.refType),
    link: "/dashboard/staff",
    createdAt: a.createdAt,
    read: false,
  }));
}

// ---- Shift close reviews flagged by the anti-fraud threshold (Settings > Preferensi > Ambang
// Batas Anti-Fraud Shift) — split out of the generic approvalItems() above so the "Selisih Kas
// Shift" toggle can hide just these, not every other approval type too (see that function's
// updated doc comment for why). Same underlying data (an approvalRequests row of type
// "shift_close_review" — see openShift/closeShift in lib/shift/shift.ts) and permission gate
// (approve_requests), just filtered/labeled separately and gated by notifyShiftVariance.
async function shiftVarianceItems(outletId: string, lang: LangCode, enabled: boolean): Promise<NotificationItem[]> {
  if (!enabled) return [];
  const rows = await db
    .select()
    .from(approvalRequests)
    .where(and(eq(approvalRequests.outletId, outletId), eq(approvalRequests.status, "pending"), eq(approvalRequests.type, "shift_close_review")));
  return rows.map((a) => ({
    key: `approval:${a.id}`,
    type: "shift_variance" as const,
    severity: "warning" as const,
    title: translate(lang, "staff.approvalType.shiftCloseReview", "Tinjauan tutup shift"),
    message: a.reason ?? translate(lang, "notifications.approvalPending.messageFallback", "Menunggu persetujuan ({refType})").replace("{refType}", a.refType),
    link: "/dashboard/staff",
    createdAt: a.createdAt,
    read: false,
  }));
}

// ---- Harga modal diubah manual (7 hari terakhir) — pimpinan outlet/merchant diingatkan dampaknya ----
function formatRp(n: number): string {
  return `Rp${Math.round(n).toLocaleString("id-ID")}`;
}
async function manualCostItems(outletId: string, lang: LangCode): Promise<NotificationItem[]> {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const rows = await db
    .select()
    .from(auditLogs)
    .where(and(eq(auditLogs.outletId, outletId), eq(auditLogs.action, "manual_cost_change"), gte(auditLogs.createdAt, since)));
  if (rows.length === 0) return [];
  const staffIds = [...new Set(rows.map((r) => r.staffUserId).filter((x): x is string => !!x))];
  const names = new Map(
    staffIds.length ? (await db.select({ id: staffUsers.id, name: staffUsers.name }).from(staffUsers).where(inArray(staffUsers.id, staffIds))).map((s) => [s.id, s.name]) : []
  );
  const parse = (raw: string | null): Record<string, unknown> => {
    try {
      return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  };
  return rows.map((r) => {
    const before = parse(r.beforeData);
    const after = parse(r.afterData);
    const reval = Number(after.revalue ?? 0);
    return {
      key: `cost-manual:${r.id}`,
      type: "manual_cost" as const,
      severity: "warning" as const,
      title: translate(lang, "notifications.manualCost.title", "Harga modal diubah manual: {product}").replace("{product}", String(before.name ?? "-")),
      message: translate(
        lang,
        "notifications.manualCost.message",
        "{from} → {to} oleh {staff}. HPP & laba penjualan berikutnya memakai angka ini sampai Belanja Supplier berikutnya; nilai Persediaan dinilai ulang {reval} (Koreksi Persediaan)."
      )
        .replace("{from}", formatRp(Number(before.costPrice ?? 0)))
        .replace("{to}", formatRp(Number(after.costPrice ?? 0)))
        .replace("{staff}", (r.staffUserId && names.get(r.staffUserId)) || "-")
        .replace("{reval}", `${reval < 0 ? "-" : reval > 0 ? "+" : ""}${formatRp(Math.abs(reval))}`),
      link: "/dashboard/inventory",
      createdAt: r.createdAt,
      read: false,
    };
  });
}

// ---- Pending expense approvals (only those who can approve expenses) ----
async function expenseItems(outletId: string, lang: LangCode, enabled: boolean): Promise<NotificationItem[]> {
  if (!enabled) return [];
  const rows = await db
    .select()
    .from(expenses)
    .where(and(eq(expenses.outletId, outletId), eq(expenses.status, "pending_approval")));
  return rows.map((e) => ({
    key: `expense:${e.id}`,
    type: "expense_pending" as const,
    severity: "warning" as const,
    title: translate(lang, "notifications.expensePending.title", "Expense butuh persetujuan"),
    message: `${e.expenseNumber} — ${e.description ?? e.category} (Rp${e.amount.toLocaleString("id-ID")})`,
    link: "/dashboard/expenses",
    createdAt: e.createdAt,
    read: false,
  }));
}

// ---- Pending bookings needing confirmation (only those who manage bookings) ----
async function bookingItems(outletId: string, lang: LangCode, enabled: boolean): Promise<NotificationItem[]> {
  if (!enabled) return [];
  const rows = await db
    .select()
    .from(bookings)
    .where(and(eq(bookings.outletId, outletId), eq(bookings.status, "pending")));
  return rows.map((b) => ({
    key: `booking:${b.id}`,
    type: "booking_pending" as const,
    severity: "info" as const,
    title: translate(lang, "notifications.bookingPending.title", "Booking baru menunggu konfirmasi"),
    message: `${b.customerName ?? translate(lang, "notifications.bookingPending.customerFallback", "Pelanggan")} — ${new Date(b.scheduledStart).toLocaleString("id-ID")}`,
    link: "/dashboard/booking",
    createdAt: b.createdAt,
    read: false,
  }));
}

// ---- Subscription/billing state (only those who manage settings/billing) ----
async function subscriptionItems(outletId: string, lang: LangCode): Promise<NotificationItem[]> {
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.outletId, outletId)).limit(1);
  if (!sub) return [];
  if (sub.status === "trial") {
    const left = daysUntil(sub.trialEndsAt);
    if (left > 5) return [];
    return [
      {
        key: `subscription:${sub.id}:trial`,
        type: "subscription_trial",
        severity: left <= 1 ? "critical" : "warning",
        title: translate(lang, "notifications.subscriptionTrial.endingTitle", "Masa trial akan berakhir"),
        message:
          left <= 0
            ? translate(lang, "notifications.subscriptionTrial.endsToday", "Masa trial berakhir hari ini.")
            : translate(lang, "notifications.subscriptionTrial.daysLeft", "Sisa {n} hari lagi.").replace("{n}", String(left)),
        link: "/dashboard/billing",
        createdAt: sub.trialEndsAt,
        read: false,
      },
    ];
  }
  if (sub.status === "trial_expired") {
    return [
      {
        key: `subscription:${sub.id}:expired`,
        type: "subscription_trial",
        severity: "critical",
        title: translate(lang, "notifications.subscriptionTrial.expiredTitle", "Masa trial sudah berakhir"),
        message: translate(lang, "notifications.subscriptionTrial.expiredMessage", "Berlangganan sekarang supaya sistem tidak terkunci."),
        link: "/dashboard/billing",
        createdAt: sub.updatedAt,
        read: false,
      },
    ];
  }
  // Pengingat perpanjangan H-5: tanggal habis + batas akhir kesempatan membayar (masa tenggang).
  if (sub.status === "active" && inRenewalReminderWindow(sub.status, sub.currentPeriodEnd)) {
    const d = renewalDates(sub.currentPeriodEnd, null);
    if (!d) return [];
    const locale = DATE_LOCALE[lang] ?? "id-ID";
    return [
      {
        key: `subscription:${sub.id}:renewal:${d.periodEnd.slice(0, 10)}`,
        type: "subscription_trial",
        severity: d.daysLeft <= 1 ? "critical" : "warning",
        title:
          d.daysLeft <= 0
            ? translate(lang, "notifications.subscriptionRenewal.titleToday", "Langganan berakhir hari ini")
            : translate(lang, "notifications.subscriptionRenewal.title", "Langganan berakhir dalam {n} hari").replace("{n}", String(d.daysLeft)),
        message: translate(lang, "notifications.subscriptionRenewal.message", "Masa aktif berakhir {end}. Batas akhir kesempatan membayar {grace}; setelah itu akses dikunci.")
          .replace("{end}", formatTanggalWib(d.periodEnd, locale))
          .replace("{grace}", formatTanggalWib(d.graceUntil, locale)),
        link: "/dashboard/billing",
        createdAt: new Date(Date.parse(d.periodEnd) - RENEWAL_REMINDER_DAYS * 86_400_000).toISOString(),
        read: false,
      },
    ];
  }
  if (sub.status === "grace" || sub.status === "suspended") {
    const graceMsg =
      sub.status === "grace" && sub.graceUntil
        ? ` ${translate(lang, "notifications.subscriptionGrace.deadline", "Batas akhir kesempatan membayar {grace}.").replace("{grace}", formatTanggalWib(sub.graceUntil, DATE_LOCALE[lang] ?? "id-ID"))}`
        : "";
    return [
      {
        key: `subscription:${sub.id}:${sub.status}`,
        type: "subscription_trial",
        severity: "critical",
        title: translate(
          lang,
          sub.status === "grace" ? "notifications.subscriptionTrial.graceTitle" : "notifications.subscriptionTrial.suspendedTitle",
          sub.status === "grace" ? "Pembayaran langganan gagal" : "Langganan disuspend"
        ),
        message: translate(lang, "notifications.subscriptionTrial.resolveMessage", "Segera selesaikan pembayaran di halaman Langganan.") + graceMsg,
        link: "/dashboard/billing",
        createdAt: sub.updatedAt,
        read: false,
      },
    ];
  }
  return [];
}

// ---- Platform announcements (everyone — broadcast from NEXBILL/Digitrajasa) ----
async function announcementItems(outletId: string): Promise<NotificationItem[]> {
  const rows = await db
    .select()
    .from(platformAnnouncements)
    .where(and(eq(platformAnnouncements.isActive, true), or(isNull(platformAnnouncements.outletId), eq(platformAnnouncements.outletId, outletId))));
  return rows.map((a) => ({
    key: `announcement:${a.id}`,
    type: "announcement" as const,
    severity: a.severity,
    title: a.title,
    message: a.message,
    link: "/dashboard/notifikasi",
    createdAt: a.createdAt,
    read: false,
  }));
}

// ---- Rilis baru di menu Downloads (NEXBILL TV, NexbillAgent, panduan) — otomatis dari manifest.json ----
// Setiap deploy yang membawa versi/panduan baru langsung muncul di sini; diatur di Platform Admin ›
// Downloads (lib/downloads/settings.ts): bisa dimatikan, per alat, per berkas, dan berapa hari tampil.
async function downloadItems(lang: LangCode): Promise<NotificationItem[]> {
  const notices = downloadNotices(downloadManifestFiles(), await loadDownloadSettings());
  const tr = (key: string, fallback: string) => translate(lang, key, fallback);
  return notices.map((n) => ({
    key: n.key,
    type: "download_update" as const,
    severity: "info" as const,
    title:
      n.tool === "guides"
        ? translate(lang, "notifications.download.guideTitle", "{name} diperbarui").replace("{name}", downloadGuideName(n.path, tr))
        : translate(lang, "notifications.download.versionTitle", "{name} versi {version} tersedia").replace("{name}", downloadToolName(n.tool, tr)).replace("{version}", n.version ?? ""),
    message: n.note ?? `${downloadToolNotice(n.tool, tr)} ${translate(lang, "notifications.download.message", "Unduh atau buka di menu Downloads. Versi sebelumnya tetap tersedia di sana.")}`,
    link: "/dashboard/downloads",
    createdAt: n.uploadedAt,
    read: false,
  }));
}

// ---- Predictive maintenance (only those who control devices/units) ----
async function maintenanceItems(outletId: string, lang: LangCode, enabled: boolean): Promise<NotificationItem[]> {
  if (!enabled) return [];

  const due = await listUnitsNeedingMaintenance(outletId);
  return due.map(({ unit, status }) => ({
    key: `maintenance:${unit.id}`,
    type: "maintenance_due" as const,
    severity: status.overdueHours > 0 ? ("critical" as const) : ("warning" as const),
    title: translate(lang, "notifications.maintenanceDue.title", "Unit butuh servis"),
    message: translate(lang, "notifications.maintenanceDue.message", "{name} sudah dipakai {hours} jam sejak servis terakhir (ambang batas {threshold} jam){overdue}")
      .replace("{name}", unit.name)
      .replace("{hours}", String(status.hoursSinceService))
      .replace("{threshold}", String(status.thresholdHours))
      .replace(
        "{overdue}",
        status.overdueHours > 0
          ? translate(lang, "notifications.maintenanceDue.overdueSuffix", " — lewat {overdue} jam").replace("{overdue}", String(status.overdueHours))
          : ""
      ),
    link: "/dashboard/rental",
    createdAt: unit.updatedAt,
    read: false,
  }));
}

async function readKeysFor(staffUserId: string): Promise<Set<string>> {
  const reads = await db
    .select({ notificationKey: notificationReads.notificationKey })
    .from(notificationReads)
    .where(eq(notificationReads.staffUserId, staffUserId));
  return new Set(reads.map((r) => r.notificationKey));
}

/**
 * Notification center — computes an in-app notification feed on the fly from
 * live data (there is no persisted "notifications" table for events; only
 * `notificationReads` remembers what's been dismissed). Each source above is
 * permission-gated to whoever can actually act on it, EXCEPT low stock,
 * which stays visible to everyone logged in — that matches the original
 * bell-icon behavior before this was built out, and low stock is relevant
 * front-of-house context even for staff who can't restock it themselves.
 *
 * All sources + the read-state lookup run concurrently via Promise.all — this function is
 * called on EVERY dashboard page load (TopBar polls it every 60s), so the ~6 independent,
 * per-outlet-scoped queries running one after another instead of in parallel was a real
 * cross-page latency tax. Each was previously a sequential `await` in a straight-line function;
 * they're now separate helpers above so Promise.all can fire whichever ones the caller's role is
 * actually permitted to see, all at once, instead of paying for round-trip time N times over.
 *
 * Adding a new source later: add a helper following the same shape above, push its promise into
 * `sourcePromises` below, and it's automatically picked up by both the TopBar dropdown and the
 * /dashboard/notifikasi page — neither needs to change.
 */
export async function getNotifications(
  outletId: string,
  staffUserId: string,
  role: StaffRole,
  lang: LangCode = "id"
): Promise<{ items: NotificationItem[]; unreadCount: number }> {
  // Fetched once up front (one indexed-by-PK query) so every toggle-gated source below can be an
  // in-memory check instead of its own DB round trip — see getNotificationToggles's doc comment.
  const toggles = await getNotificationToggles(outletId);

  const sourcePromises: Promise<NotificationItem[]>[] = [lowStockItems(outletId, lang, toggles.notifyLowStock), announcementItems(outletId)];
  // Semua staf yang melihat menu Downloads (dapur tidak).
  if (role !== "kitchen") sourcePromises.push(downloadItems(lang).catch(() => []));
  if (hasPermission(role, "approve_requests")) {
    sourcePromises.push(approvalItems(outletId, lang));
    sourcePromises.push(shiftVarianceItems(outletId, lang, toggles.notifyShiftVariance));
    sourcePromises.push(manualCostItems(outletId, lang));
  }
  if (hasPermission(role, "approve_expenses")) sourcePromises.push(expenseItems(outletId, lang, toggles.notifyPendingApproval));
  if (hasPermission(role, "manage_bookings")) sourcePromises.push(bookingItems(outletId, lang, toggles.notifyBookingReminder));
  if (hasPermission(role, "manage_devices")) sourcePromises.push(maintenanceItems(outletId, lang, toggles.notifyMaintenanceDue));
  // Only Superuser (NEXBILL's own internal/testing account) is exempt from the subscription/
  // trial feature — Owner is the role every real paying merchant uses day to day, so it must
  // still get these warnings; suppressing them for Owner would mean the business never sees a
  // heads-up before SubscriptionGate locks its own dashboard.
  if (role !== "superuser" && hasPermission(role, "manage_settings")) sourcePromises.push(subscriptionItems(outletId, lang));

  const [sources, readKeys] = await Promise.all([Promise.all(sourcePromises), readKeysFor(staffUserId)]);
  const items = sources.flat();
  for (const item of items) item.read = readKeys.has(item.key);

  items.sort((a, b) => {
    if (a.read !== b.read) return a.read ? 1 : -1; // unread first
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(); // newest first
  });

  return { items, unreadCount: items.filter((i) => !i.read).length };
}

export async function markNotificationRead(outletId: string, staffUserId: string, key: string) {
  await db.insert(notificationReads).values({ outletId, staffUserId, notificationKey: key }).onConflictDoNothing();
}

export async function markAllNotificationsRead(outletId: string, staffUserId: string, keys: string[]) {
  if (keys.length === 0) return;
  await db
    .insert(notificationReads)
    .values(keys.map((key) => ({ outletId, staffUserId, notificationKey: key })))
    .onConflictDoNothing();
}
