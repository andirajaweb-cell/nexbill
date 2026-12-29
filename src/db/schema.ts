import { pgTable, text, integer, real, doublePrecision, boolean, uniqueIndex, index, primaryKey } from "drizzle-orm/pg-core";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

const id = () => text("id").primaryKey().$defaultFn(() => crypto.randomUUID());
const nowIso = () => new Date().toISOString();

const timestamps = {
  createdAt: text("created_at").notNull().$defaultFn(nowIso),
  updatedAt: text("updated_at").notNull().$defaultFn(nowIso),
};

/** ---------------- OUTLET & STAFF ---------------- */

export const outlets = pgTable("outlets", {
  id: id(),
  name: text("name").notNull(),
  address: text("address"),
  phone: text("phone"),
  isActive: boolean("is_active").notNull().default(true),
  slug: text("slug").unique(),
  logoUrl: text("logo_url"),
  wifiSsid: text("wifi_ssid"),
  wifiPassword: text("wifi_password"),
  // Default 1 = bill the real elapsed minute (owner's call, 2026-09-19). It used to be 15, which
  // meant an open-ended session of 181 minutes was billed as 195 — a charge the customer never
  // incurred. Set it higher per-outlet in Pengaturan if that outlet genuinely wants to round up.
  // NOTE: changing this default only affects NEWLY created outlets; existing rows keep whatever
  // value they already hold and must be changed in Pengaturan (or by a one-off UPDATE).
  billingRoundingMinutes: integer("billing_rounding_minutes").notNull().default(1),
  // Settings > Pajak & Billing > "Pembulatan Total Tagihan" (2026-09-25) — rounds every bill total
  // to a real cash denomination so per-minute rental rates stop leaving Rp83-style leftovers as
  // Piutang. 0 = off (default, so existing outlets see no change). See lib/pos/rounding.ts.
  billTotalRoundingUnit: integer("bill_total_rounding_unit").notNull().default(0),
  billTotalRoundingMode: text("bill_total_rounding_mode", { enum: ["nearest", "down", "up"] }).notNull().default("nearest"),
  // Settings > Pajak & Billing > "Kebijakan Tarif Aksesoris" — added 2026-09-14. Governs how
  // sessionAccessories.ratePerHour is actually charged at billing time (see
  // lib/rental/accessories.ts's estimateAccessoryCharge/finalizeAccessoryCharges, and the matching
  // client-side estimate in dashboard/rental/page.tsx): "per_hour" (default, existing behavior)
  // multiplies the rate by hours held; "per_use" charges the stored rate as a flat one-time fee per
  // qty regardless of how long the accessory was out. The column on sessionAccessories itself is
  // deliberately NOT renamed — it's reused as "flat price per use" when this is "per_use", to avoid
  // a bigger migration for what's still conceptually "the price entered for this accessory".
  accessoryBillingMode: text("accessory_billing_mode", { enum: ["per_hour", "per_use"] }).notNull().default("per_hour"),
  serviceChargePercent: doublePrecision("service_charge_percent").notNull().default(0),
  taxPercent: doublePrecision("tax_percent").notNull().default(0),
  expenseApprovalThreshold: doublePrecision("expense_approval_threshold").notNull().default(500000),
  // Metode penilaian persediaan (migrasi 0022): "average" = rata-rata tertimbang, "fifo" = masuk
  // pertama keluar pertama (lapisan di inventoryCostLayers). LIFO tidak diizinkan SAK EMKM/PSAK 14.
  inventoryCostMethod: text("inventory_cost_method", { enum: ["average", "fifo"] }).notNull().default("average"),
  inventoryCostMethodSince: text("inventory_cost_method_since"),
  /** Satu akun hanya boleh login di satu perangkat/browser sekaligus (migrasi 0023). */
  singleDeviceLogin: boolean("single_device_login").notNull().default(true),
  printerName: text("printer_name"),
  printerPaperWidthMm: integer("printer_paper_width_mm").notNull().default(58),
  receiptFooterText: text("receipt_footer_text"),
  notifyLowStock: boolean("notify_low_stock").notNull().default(true),
  notifyPendingApproval: boolean("notify_pending_approval").notNull().default(true),
  notifyShiftVariance: boolean("notify_shift_variance").notNull().default(true),
  notifyBookingReminder: boolean("notify_booking_reminder").notNull().default(true),
  bookingBufferMinutes: integer("booking_buffer_minutes").notNull().default(0),
  bookingAutoReleaseMinutes: integer("booking_auto_release_minutes").notNull().default(15),
  bookingMinLeadMinutes: integer("booking_min_lead_minutes").notNull().default(0),
  acceptOnlineBooking: boolean("accept_online_booking").notNull().default(true),
  salesTargetMonthly: doublePrecision("sales_target_monthly"),
  onboardingProfile: text("onboarding_profile"),
  referredByCode: text("referred_by_code"),
  referredByPartnerId: text("referred_by_partner_id").references((): AnyPgColumn => referralPartners.id),
  bankCountry: text("bank_country"),
  bankName: text("bank_name"),
  bankSwiftCode: text("bank_swift_code"),
  bankAccountNumber: text("bank_account_number"),
  bankAccountHolderName: text("bank_account_holder_name"),
  outletCountry: text("outlet_country"),
  province: text("province"),
  city: text("city"),
  postalCode: text("postal_code"),
  preferredLang: text("preferred_lang").notNull().default("id"),
  // Billing/tax profile — "Profil Billing" tab on the Langganan page (mirrors Accurate.id's
  // Faktur Pajak fields). Purely informational metadata used on invoice/faktur pajak documents;
  // does not affect tax calculation (see taxPercent above, which drives actual POS tax charged).
  hasNpwp: boolean("has_npwp").notNull().default(true),
  npwpNumber: text("npwp_number"),
  nitku: text("nitku"),
  taxpayerName: text("taxpayer_name"),
  taxpayerAddress: text("taxpayer_address"),
  businessEntityType: text("business_entity_type"),
  businessType: text("business_type"),
  // Preferences tab (Settings > Preferensi) — accounting calendar, purely for how financial
  // reports group/label periods (src/lib/accounting/reports.ts and friends). Recurs every year
  // (month+day, not a specific year) — e.g. 1/1 for a calendar-year book, 4/1 for an
  // April-start fiscal year. Does NOT lock or restrict transaction entry in any way; that's a
  // separate, much bigger feature this does not attempt.
  accountingStartMonth: integer("accounting_start_month").notNull().default(1),
  accountingStartDay: integer("accounting_start_day").notNull().default(1),
  accountingPeriodType: text("accounting_period_type", { enum: ["monthly", "quarterly", "annual"] }).notNull().default("monthly"),
  // Display-only formatting preferences — see src/lib/format/{number,date}.ts. decimalStyle picks
  // the thousands/decimal separator convention (id = "1.234,56", us = "1,234.56"); decimalPlaces
  // is how many digits after the separator to show. Independent of currency (lib/currency/format.ts)
  // since an outlet's number-formatting taste and its transaction currency are different questions.
  decimalStyle: text("decimal_style", { enum: ["id", "us"] }).notNull().default("id"),
  decimalPlaces: integer("decimal_places").notNull().default(0),
  dateFormat: text("date_format", { enum: ["dmy", "mdy", "iso"] }).notNull().default("dmy"),
  // Anti-fraud shift-review thresholds (see lib/shift/fraud-detection.ts) — a shift whose cash or
  // non-cash variance exceeds fraudVarianceThreshold (in the outlet's own currency major unit), or
  // whose cashier racked up fraudVoidThreshold or more void/refund/discount-override actions during
  // that shift, gets auto-flagged for Owner/Manager sign-off (an approval_requests row of type
  // "shift_close_review") rather than blocking the cashier from closing out — see closeShift().
  fraudVarianceThreshold: doublePrecision("fraud_variance_threshold").notNull().default(50000),
  fraudVoidCountThreshold: integer("fraud_void_count_threshold").notNull().default(3),
  // Shift controls (migrasi 0018, lihat lib/shift/shift.ts):
  // - maxManualDiscountPercent: cap on a manual POS discount for roles WITHOUT approve_requests
  //   (kasir). Null = no cap. Above the cap the server refuses and asks for a supervisor.
  // - allowMultipleOpenShifts: false (default) = one open shift per outlet — one drawer, one
  //   accountable cashier; hand-over means close then open. True for outlets with several drawers.
  maxManualDiscountPercent: doublePrecision("max_manual_discount_percent"),
  allowMultipleOpenShifts: boolean("allow_multiple_open_shifts").notNull().default(false),
  // Predictive-maintenance default (see lib/rental/maintenance.ts) — a rental unit is flagged
  // "due for service" once its cumulative play-hours since last service pass this many hours.
  // Per-unit override lives on rentalUnits.maintenanceThresholdHours (null = use this default).
  defaultMaintenanceThresholdHours: integer("default_maintenance_threshold_hours").notNull().default(300),
  notifyMaintenanceDue: boolean("notify_maintenance_due").notNull().default(true),
  // Tuya Cloud API — per-outlet own account (added 2026-09-15, see lib/devices/adapters/tuya.ts).
  // Every NEW outlet using the "tuya" device protocol is now required to bring its own Tuya IoT
  // Platform Cloud Project (own Access ID/Secret) instead of sharing NEXBILL's platform-wide
  // account — this isolates subscription risk (Trial expiry, the 10-controllable-device cap) to
  // just that one outlet instead of pooling it across every outlet on the platform. Filled in via
  // Settings > Integrasi Tuya Cloud API by the outlet itself.
  tuyaAccessId: text("tuya_access_id"),
  tuyaAccessSecret: text("tuya_access_secret"),
  tuyaProjectCode: text("tuya_project_code"),
  tuyaRegion: text("tuya_region", { enum: ["cn", "us", "us_e", "eu", "eu_w", "in", "sg"] }).notNull().default("sg"),
  // RETIRED 2026-09-15 — used to flag an outlet as a legacy exception allowed to fall back to the
  // shared `platformTuyaAccount` instead of its own credentials above. The only outlet that ever
  // used this (Xtream Playstation) has since been migrated to its own Tuya Cloud API credentials
  // via Settings, so lib/devices/adapters/tuya.ts's getCreds() no longer reads this column at all.
  // Left in the schema (unused, always false from here on) rather than dropped via a migration —
  // safe to remove in a future cleanup pass if ever desired.
  tuyaUseSharedPlatformAccount: boolean("tuya_use_shared_platform_account").notNull().default(false),
  ...timestamps,
});

export const staffUsers = pgTable("staff_users", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash"),
  authProvider: text("auth_provider", { enum: ["password", "google"] }).notNull().default("password"),
  googleId: text("google_id").unique(),
  role: text("role", { enum: ["superuser", "owner", "manager", "cashier", "accountant", "kitchen", "supervisor"] })
    .notNull()
    .default("cashier"),
  isActive: boolean("is_active").notNull().default(true),
  // Satu perangkat aktif per akun (migrasi 0023, lib/auth/single-session.ts): id sesi yang berlaku,
  // kapan terakhir aktif, dan perangkat/IP-nya (ditampilkan di Staf & Hak Akses).
  activeSessionId: text("active_session_id"),
  activeSessionAt: text("active_session_at"),
  activeSessionDevice: text("active_session_device"),
  activeSessionIp: text("active_session_ip"),
  // Kategori notifikasi push yang dipilih pengguna (JSON array); null = bawaan peran. Lihat lib/push/rules.ts.
  pushCategoriesJson: text("push_categories_json"),
  // Email verification module — see lib/auth/email-verification.ts (token) and
  // /api/auth/verify-email + /api/auth/resend-verification (routes). Defaults to TRUE
  // deliberately, not false: this column's default is what every pre-existing account gets
  // backfilled to the moment this migration runs, and there's no reason to retroactively flag
  // outlets that were already using the product before this feature existed as "unverified" —
  // only /api/onboarding/register explicitly sets this false (for password-based signups only;
  // a Google signup's email is already proven by the OAuth handshake itself, so it stays true).
  emailVerified: boolean("email_verified").notNull().default(true),
  emailVerifiedAt: text("email_verified_at"),
  ...timestamps,
});

export const outletMemberships = pgTable(
  "outlet_memberships",
  {
    id: id(),
    staffUserId: text("staff_user_id").notNull().references(() => staffUsers.id),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    ...timestamps,
  },
  (table) => ({
    uniqueMembership: uniqueIndex("outlet_memberships_staff_outlet_idx").on(table.staffUserId, table.outletId),
  })
);

export const rolePermissions = pgTable(
  "role_permissions",
  {
    id: id(),
    role: text("role").notNull(),
    permission: text("permission").notNull(),
    granted: boolean("granted").notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex("role_permissions_role_permission_idx").on(t.role, t.permission)]
);

/** ---------------- DEVICES (smart plug / TV control) ---------------- */

export const devices = pgTable("devices", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  name: text("name").notNull(),
  protocol: text("protocol", { enum: ["tasmota_mqtt", "tuya", "sonoff_ewelink", "http_generic"] })
    .notNull()
    .default("tasmota_mqtt"),
  mqttTopic: text("mqtt_topic"),
  httpOnUrl: text("http_on_url"),
  httpOffUrl: text("http_off_url"),
  httpStatusUrl: text("http_status_url"),
  config: text("config"),
  lastKnownState: text("last_known_state", { enum: ["on", "off", "unknown"] }).notNull().default("unknown"),
  lastSeenAt: text("last_seen_at"),
  ...timestamps,
});

/**
 * Beberapa akun Tuya Cloud API per outlet (migrasi 0027, 2026-10-02). Akun Trial Tuya hanya bisa
 * mengontrol sedikit perangkat, jadi outlet dengan banyak smart plug mendaftarkan beberapa akun.
 * Perangkat Tuya menyimpan akun yang dipakainya di devices.config.accountId (lihat
 * lib/devices/adapters/tuya.ts). Kolom outlets.tuya* lama disalin jadi "Akun 1" oleh migrasi.
 */
export const outletTuyaAccounts = pgTable("outlet_tuya_accounts", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  label: text("label").notNull(),
  accessId: text("access_id").notNull(),
  accessSecret: text("access_secret").notNull(),
  projectCode: text("project_code"),
  region: text("region", { enum: ["cn", "us", "us_e", "eu", "eu_w", "in", "sg"] }).notNull().default("sg"),
  sortOrder: integer("sort_order").notNull().default(0),
  ...timestamps,
});

export const relayAgents = pgTable("relay_agents", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  name: text("name").notNull(),
  token: text("token").notNull().unique(),
  status: text("status", { enum: ["online", "offline"] }).notNull().default("offline"),
  lastSeenAt: text("last_seen_at"),
  /**
   * Versi + kemampuan yang dilaporkan agent saat terakhir terhubung (NexbillAgent v1.2+, lihat
   * AGENT-V1.2-DESIGN.md dan lib/relay/capabilities.ts). Diisi relay-hub.ts. NULL = belum pernah
   * terhubung sejak kolom ini ada, ATAU agent v1.1 yang tidak melaporkan apa pun — keduanya dibaca
   * sebagai v1.1 dengan kemampuan ["power"] oleh parseStoredCapabilities().
   *
   * PERINGATAN URUTAN DEPLOY: tiga kolom ini ditambahkan oleh migrasi 0010. Setiap
   * `db.select().from(relayAgents)` TANPA daftar kolom akan menyebut kolom-kolom ini secara
   * eksplisit di SQL-nya, dan GAGAL bila migrasi belum dijalankan. Jalur kontrol TV
   * (adapters/android-tv-relay.ts) dan autentikasi hub (scripts/relay-hub.ts) sengaja memilih
   * kolom secara eksplisit supaya tetap jalan dalam kondisi itu — pertahankan pola tersebut.
   */
  agentVersion: text("agent_version"),
  capabilities: text("capabilities"),
  updateChannel: text("update_channel", { enum: ["stable", "beta"] }).notNull().default("stable"),
  ...timestamps,
});

/**
 * Alamat LAN halaman Kontrol Lokal (NexbillAgent v1.4+, lib/relay/local-control.ts) yang dilaporkan
 * agent saat tersambung ke Relay Hub: JSON { addresses: string[], port }. Tabel terpisah (migrasi
 * 0033), BUKAN kolom baru di relay_agents, supaya setiap select()/returning() polos pada relay_agents
 * tetap jalan walau migrasi ini belum dijalankan. Semua pembaca/penulisnya menoleransi tabel yang
 * belum ada.
 */
export const relayAgentLocalInfo = pgTable("relay_agent_local_info", {
  relayAgentId: text("relay_agent_id")
    .primaryKey()
    .references(() => relayAgents.id, { onDelete: "cascade" }),
  localInfo: text("local_info").notNull(),
  updatedAt: text("updated_at").notNull().$defaultFn(nowIso),
});

/**
 * NEXBILL-branded smart plug program (private-label ESP8266/Tasmota hardware — added 2026-09-15,
 * see the "masuk ke bisnis hardware" decision) — each physical unit is pre-flashed BEFORE shipping
 * with a deterministic MQTT topic derived from its own serialNumber (see mqttTopicFor() in
 * lib/hardware/units.ts), so no outlet ever has to type/match an MQTT topic by hand and topic
 * collisions across outlets are impossible by construction (unlike a self-supplied Tasmota plug,
 * which still goes through the manual-topic + assertMqttTopicGloballyUnique path in
 * app/api/devices/route.ts).
 *
 * Row lifecycle: "unclaimed" (generated here, printed as a QR/serial label, physically flashed and
 * shipped) -> "claimed" (an outlet enters the serial in Kontrol Perangkat, see
 * app/api/devices/claim-hardware/route.ts, which creates the matching `devices` row and links it
 * back here via claimedDeviceId) -> "retired" (unit reported dead/returned; serial and topic are
 * never reused, so a retired unit can never be re-claimed onto a different outlet by mistake).
 */
export const nexbillHardwareUnits = pgTable("nexbill_hardware_units", {
  id: id(),
  serialNumber: text("serial_number").notNull().unique(),
  mqttTopic: text("mqtt_topic").notNull().unique(),
  batchLabel: text("batch_label"), // free-text QC/shipment batch tag, e.g. "2026-09-batch1"
  status: text("status", { enum: ["unclaimed", "claimed", "retired"] }).notNull().default("unclaimed"),
  claimedOutletId: text("claimed_outlet_id").references(() => outlets.id),
  claimedDeviceId: text("claimed_device_id").references(() => devices.id),
  claimedAt: text("claimed_at"),
  ...timestamps,
});

/** ---------------- RENTAL UNITS (PS2/PS3/PS4/PS5/PS6 + TV) ---------------- */

/** ---------------- TV SCREENSAVER / KIOSK DISPLAY ---------------- */

/**
 * Pengaturan screensaver TV milik satu outlet (tepat SATU baris per outlet — dijamin oleh
 * uniqueIndex di bawah, dibuat malas oleh getOrCreateTvSettings()).
 *
 * Kenapa tabel sendiri, bukan kolom-kolom baru di `outlets`: tabel outlets sudah memuat ~70 kolom
 * dari belasan fitur yang tidak berhubungan, dan setiap `SELECT * FROM outlets` (ada puluhan di
 * codebase ini) ikut menarik semuanya. Blok setelan yang hanya dibaca oleh satu modul lebih baik
 * berdiri sendiri — sama seperti yang sudah dilakukan subscriptions dan featureFlags.
 *
 * CATATAN SAKLAR: baris ini BUKAN saklar utama fitur. Saklar utamanya adalah feature flag
 * TV_SCREENSAVER_ENABLED (lihat TV_SCREENSAVER_FLAG_DEFS di lib/home-rental/feature-flags.ts),
 * supaya konsisten dengan Home Rental dan PPOB: modul dimatikan lewat Feature Management, bukan
 * lewat boolean yang tersebar di tabel masing-masing.
 */
export const tvScreensaverSettings = pgTable(
  "tv_screensaver_settings",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    /** Menit tanpa aktivitas sebelum screensaver muncul. Dibatasi 1-30 di service layer. */
    idleMinutes: integer("idle_minutes").notNull().default(3),
    /** Tiga baris teks bebas yang dikarang merchant sendiri — sengaja TIDAK diterjemahkan otomatis: ini nama dagang dan harga outlet, bukan teks produk. */
    headline: text("headline"),
    tagline: text("tagline"),
    priceText: text("price_text"),
    footerText: text("footer_text"),
    showClock: boolean("show_clock").notNull().default(true),
    showUnitStatus: boolean("show_unit_status").notNull().default(true),
    showBookingQr: boolean("show_booking_qr").notNull().default(true),
    showWifi: boolean("show_wifi").notNull().default(false),
    accentColor: text("accent_color").notNull().default("#22d3ee"),
    /**
     * PIN staf untuk keluar dari screensaver, disimpan sebagai hash bcrypt — TIDAK PERNAH sebagai
     * teks polos. Layar TV ini dipasang di ruang publik dan endpoint /api/tv/state bersifat publik
     * (hanya bermodal token layar), jadi PIN polos di kolom ini akan setara menempelkan kunci di
     * pintu. NULL = belum diset; saat NULL, screensaver bisa ditutup tanpa PIN (lihat unlockMode).
     */
    unlockPinHash: text("unlock_pin_hash"),
    unlockMode: text("unlock_mode", { enum: ["pin", "none"] }).notNull().default("none"),
    /**
     * Mode malam: setelah jam nightStartHour sampai sebelum nightEndHour (jam OUTLET/WIB, lihat
     * lib/time/outlet-time.ts — bukan jam server), layar diredupkan dengan overlay hitam
     * nightDimPercent persen. Rentangnya boleh melewati tengah malam (23 -> 6), dan itu justru
     * kasus yang normal; lihat isNightMode() di lib/tv/view.ts.
     */
    nightModeEnabled: boolean("night_mode_enabled").notNull().default(true),
    nightStartHour: integer("night_start_hour").notNull().default(23),
    nightEndHour: integer("night_end_hour").notNull().default(6),
    nightDimPercent: integer("night_dim_percent").notNull().default(60),
    // Peringatan sisa waktu di TV (migrasi 0028): beberapa menit sebelum sesi habis, TV bilik
    // menampilkan layar peringatan selama timeWarningSeconds detik lalu kembali ke HDMI PlayStation.
    // Mati secara bawaan karena memotong permainan sebentar — merchant yang memutuskan.
    timeWarningEnabled: boolean("time_warning_enabled").notNull().default(false),
    timeWarningMinutes: integer("time_warning_minutes").notNull().default(5),
    timeWarningSeconds: integer("time_warning_seconds").notNull().default(7),
    // Layar "WAKTU HABIS" di TV setelah sesi berakhir otomatis dan tagihannya belum dibayar.
    timeUpScreenEnabled: boolean("time_up_screen_enabled").notNull().default(true),
    // QR Pelanggan per bilik: boleh pesan F&B / minta tambah waktu dari HP (perlu persetujuan kasir).
    unitQrOrderEnabled: boolean("unit_qr_order_enabled").notNull().default(true),
    unitQrExtendEnabled: boolean("unit_qr_extend_enabled").notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex("tv_screensaver_settings_outlet_idx").on(t.outletId)]
);

/**
 * Satu layar TV fisik yang sudah dipasangkan ke sebuah rental unit.
 *
 * Alur pairing sengaja dibalik dari yang biasa: dashboard membuat baris ini lebih dulu dan
 * menampilkan `pairingCode` 6 DIGIT ANGKA, lalu TV-nya yang mengetik kode itu dan menukarnya
 * dengan `token` panjang. Alasannya remote TV: mengetik token acak 40 karakter dengan tombol arah
 * di papan ketik layar itu menyiksa, sedangkan 6 digit angka bisa ditekan langsung di tombol angka
 * remote. Kode habis masa berlaku (pairingCodeExpiresAt) dan hangus begitu ditukar, jadi kode yang
 * terlanjur terlihat orang lain tidak bisa dipakai ulang.
 *
 * `token` adalah rahasia jangka panjang yang disimpan di localStorage TV dan dikirim di setiap
 * polling /api/tv/state. Ia hanya memberi akses BACA ke status satu unit + teks branding outlet —
 * tidak ke transaksi, tidak ke pelanggan, tidak ke uang. Itu batas kewenangan yang disengaja:
 * perangkat di ruang publik yang tidak bisa diawasi tidak boleh memegang sesi staf.
 */
export const tvScreens = pgTable(
  "tv_screens",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    /** Unit yang diwakili layar ini. NULL disediakan untuk "mode lobi" (menampilkan semua unit) yang belum dibangun di tahap ini. */
    // AnyPgColumn: rentalUnits dideklarasikan SETELAH tabel ini, jadi anotasi eksplisit diperlukan
    // agar TypeScript tidak mencoba menyimpulkan tipe yang belum ada (pola yang sama sudah dipakai
    // outlets.referredByPartnerId di atas).
    rentalUnitId: text("rental_unit_id").references((): AnyPgColumn => rentalUnits.id),
    name: text("name").notNull(),
    token: text("token").notNull().unique(),
    pairingCode: text("pairing_code"),
    pairingCodeExpiresAt: text("pairing_code_expires_at"),
    pairedAt: text("paired_at"),
    isActive: boolean("is_active").notNull().default(true),
    lastSeenAt: text("last_seen_at"),
    /**
     * Otomatisasi "sesi selesai → buka screensaver, sesi mulai → pindah ke HDMI" (NexbillAgent
     * v1.2, migrasi 0010). DEFAULT MATI per layar, dan hanya boleh dinyalakan setelah tombol Tes
     * lulus di TV itu — kalau perpindahan ke HDMI gagal, pelanggan yang baru mulai main melihat
     * screensaver, bukan PlayStation. Belum dibaca kode mana pun di tahap 1.
     */
    autoSwitchEnabled: boolean("auto_switch_enabled").notNull().default(false),
    /** Port HDMI tempat PlayStation dicolokkan, 1-4. */
    hdmiPort: integer("hdmi_port"),
    /** Paket browser yang dipakai saat pairing — openScreensaver harus membuka browser yang SAMA supaya token pairing di penyimpanannya tetap terbaca. */
    browserPackage: text("browser_package"),
    /**
     * Kapan staf MENGONFIRMASI (migrasi 0011) bahwa di TV ini screensaver benar-benar terbuka dan
     * TV benar-benar pindah ke HDMI PlayStation. Ini konfirmasi MANUSIA, bukan hasil perintah:
     * `input keyevent 243` bisa dibalas "berhasil" oleh agent sementara TV merek tertentu diam-diam
     * mengabaikannya. Hanya mata di depan TV yang bisa memastikan. autoSwitchEnabled tidak bisa
     * dinyalakan selama kolom ini NULL, dan kolom ini di-NULL-kan lagi setiap kali unit, port HDMI,
     * atau browser diganti — pengaturan yang berubah harus dites ulang.
     */
    autoSwitchVerifiedAt: text("auto_switch_verified_at"),
    /** Hasil terakhir "Deteksi TV" (getTvInfo) sebagai JSON: merek, model, versi Android, daftar browser. */
    tvInfo: text("tv_info"),
    ...timestamps,
  },
  (t) => [index("tv_screens_outlet_idx").on(t.outletId), uniqueIndex("tv_screens_pairing_code_idx").on(t.pairingCode)]
);

export const rentalUnits = pgTable("rental_units", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  name: text("name").notNull(),
  consoleType: text("console_type", { enum: ["ps2", "ps3", "ps4", "ps4_pro", "ps5", "ps5_slim", "ps6", "wii", "xbox", "driving_simulator", "pc"] }).notNull(),
  tvType: text("tv_type", { enum: ["android_tv", "smart_tv", "analog_tv"] }).notNull(),
  // Modul PC Gaming/Warnet (migrasi 0043): "console" = unit PlayStation/konsol (bawaan, papan
  // /dashboard/rental); "pc" = seat PC gaming/warnet (papan /dashboard/rentalPC). Mesin sesi/billing sama.
  unitKind: text("unit_kind", { enum: ["console", "pc"] }).notNull().default("console"),
  // Spesifikasi PC (CPU/GPU/RAM, dll) yang ditampilkan ke pelanggan — hanya untuk unitKind "pc".
  pcSpec: text("pc_spec"),
  // Zona seat (migrasi 0043, mis. "Regular"/"VIP") — label untuk mengelompokkan & mengatur tarif sekaligus.
  zone: text("zone"),
  // Pembulatan billing per unit (menit). NULL = ikut outlets.billingRoundingMinutes. Lihat
  // effectiveRoundingMinutes di lib/rental/charge.ts — dipakai stopRentalSession dan semua perkiraan.
  billingRoundingMinutes: integer("billing_rounding_minutes"),
  deviceId: text("device_id"),
  hourlyRate: doublePrecision("hourly_rate").notNull().default(0),
  status: text("status", { enum: ["available", "occupied", "booked", "maintenance"] }).notNull().default("available"),
  note: text("note"),
  isActive: boolean("is_active").notNull().default(true),
  // Predictive maintenance (see lib/rental/maintenance.ts) — totalUsageMinutes accumulates real
  // elapsed play-time (raw, NOT billing-rounded) every time stopRentalSession() closes a session
  // on this unit; it never resets, so it stays useful for the unit-performance report too.
  // usageMinutesAtLastService is a snapshot of totalUsageMinutes taken the moment staff mark the
  // unit serviced — "hours since service" is always (totalUsageMinutes - usageMinutesAtLastService).
  // maintenanceThresholdHours is a per-unit override; null falls back to
  // outlets.defaultMaintenanceThresholdHours.
  totalUsageMinutes: doublePrecision("total_usage_minutes").notNull().default(0),
  usageMinutesAtLastService: doublePrecision("usage_minutes_at_last_service").notNull().default(0),
  lastServicedAt: text("last_serviced_at"),
  maintenanceThresholdHours: integer("maintenance_threshold_hours"),
  // QR Pelanggan (migrasi 0028): rahasia acak di stiker QR bilik → halaman /u/[token] tempat
  // pelanggan melihat sisa waktu, memesan F&B, minta tambah waktu, dan memanggil kasir. Dibuat saat
  // pertama dibutuhkan; bisa diganti (QR lama langsung mati) dari Rental PS › QR Pelanggan.
  customerQrToken: text("customer_qr_token").unique(),
  ...timestamps,
});

/** ---------------- CUSTOMERS ---------------- */

export const customers = pgTable(
  "customers",
  {
    id: id(),
    outletId: text("outlet_id").references(() => outlets.id),
    memberNumber: text("member_number").unique(),
    name: text("name"),
    phone: text("phone").unique(),
    email: text("email"),
    instagramHandle: text("instagram_handle"),
    waJid: text("wa_jid"),
    notes: text("notes"),
    membershipTierId: text("membership_tier_id"),
    /**
     * Kapan keanggotaan BERBAYAR ini habis masa berlakunya (ISO). NULL = tanpa batas waktu —
     * artinya tier yang didapat lewat total belanja (minSpending), atau tier berbayar yang
     * validityDays-nya 0. Diisi oleh sellMembership() dari validityDays tier-nya.
     *
     * Yang membaca kolom ini adalah computeEffectiveHourlyRate(): tier yang sudah lewat tanggal
     * ini tidak lagi memberi diskon. Baris membershipTierId-nya sengaja TIDAK dikosongkan,
     * supaya riwayat "dia pernah jadi member Gold" tetap terbaca di detail customer dan
     * perpanjangan tinggal satu klik.
     */
    membershipExpiresAt: text("membership_expires_at"),
    totalSpending: doublePrecision("total_spending").notNull().default(0),
    loyaltyPoints: doublePrecision("loyalty_points").notNull().default(0),
    lastVisitAt: text("last_visit_at"),
    ...timestamps,
  },
  (t) => [index("customers_outlet_idx").on(t.outletId)]
);

/** ---------------- PROMOS / PACKAGES ---------------- */

export const promos = pgTable("promos", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  name: text("name").notNull(),
  type: text("type", { enum: ["rental_package", "bundle_discount", "happy_hour", "voucher_code"] }).notNull(),
  description: text("description"),
  consoleType: text("console_type", { enum: ["ps2", "ps3", "ps4", "ps4_pro", "ps5", "ps5_slim", "ps6", "wii", "xbox", "driving_simulator", "pc", "any"] }),
  durationMinutes: integer("duration_minutes"),
  packagePrice: doublePrecision("package_price"),
  discountPercent: doublePrecision("discount_percent"),
  discountAmount: doublePrecision("discount_amount"),
  code: text("code").unique(),
  validFrom: text("valid_from"),
  validUntil: text("valid_until"),
  isActive: boolean("is_active").notNull().default(true),
  ...timestamps,
});

/**
 * Bundled F&B products included FREE (already paid for inside packagePrice) with a
 * "rental_package" promo — e.g. "Paket Hemat: 2 Jam PS4 + 1 Kentang Goreng + 1 Es Teh" for one
 * flat price. Each row is one product + quantity included; a promo with no rows here is just a
 * plain rental-duration package like before (this table stays empty for those, fully backward
 * compatible). Consumed in lib/rental/sessions.ts's startRentalSession — when a promo with bundle
 * items is selected, each item is appended to the session's bill (lib/pos/bill.ts's
 * addItemsToBill) at unitPrice 0, since the customer already paid for it as part of packagePrice;
 * this still deducts stock and still routes to the kitchen normally, it just adds no extra charge
 * to the bill.
 */
export const promoBundleItems = pgTable("promo_bundle_items", {
  id: id(),
  promoId: text("promo_id").notNull().references(() => promos.id),
  productId: text("product_id").notNull().references(() => products.id),
  qty: integer("qty").notNull().default(1),
});

export const banners = pgTable("banners", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  imageUrl: text("image_url").notNull(),
  linkUrl: text("link_url"),
  title: text("title"),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  ...timestamps,
});

/** ---------------- RENTAL SESSIONS ---------------- */

export const rentalSessions = pgTable("rental_sessions", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  rentalUnitId: text("rental_unit_id").notNull().references(() => rentalUnits.id),
  customerId: text("customer_id").references(() => customers.id),
  customerName: text("customer_name"),
  startedAt: text("started_at").notNull().$defaultFn(nowIso),
  endedAt: text("ended_at"),
  plannedMinutes: integer("planned_minutes"),
  ratePerHour: doublePrecision("rate_per_hour").notNull(),
  status: text("status", { enum: ["running", "paused", "finished", "cancelled"] }).notNull().default("running"),
  totalAmount: doublePrecision("total_amount").default(0),
  promoId: text("promo_id").references(() => promos.id),
  // Snapshot of promos.packagePrice at the MOMENT this session started (see startRentalSession in
  // lib/rental/sessions.ts) — mirrors how plannedMinutes already freezes promos.durationMinutes at
  // start. Without this, stopRentalSession had to re-read the promo row's CURRENT packagePrice at
  // session-END time, hours after the customer started: if the promo's price (or duration) was
  // edited in between — a routine Settings > Promo action, not a rare edge case — the customer's
  // bill silently used the NEW price/duration instead of what was actually agreed/quoted when they
  // started. Nullable because historical sessions created before this column existed never had a
  // frozen value — stopRentalSession falls back to the live promos row for those only.
  promoPackagePrice: doublePrecision("promo_package_price"),
  staffUserId: text("staff_user_id").references(() => staffUsers.id),
  pausedAt: text("paused_at"),
  accumulatedPauseMs: integer("accumulated_pause_ms").notNull().default(0),
  extendedMinutes: integer("extended_minutes").notNull().default(0),
  gameName: text("game_name"),
  discountAmount: doublePrecision("discount_amount").notNull().default(0),
  voucherId: text("voucher_id"),
  bookingId: text("booking_id"),
  shiftId: text("shift_id"),
  // Kapan peringatan "sisa waktu" terakhir dikirim ke TV bilik (migrasi 0028) — supaya tiap sesi
  // hanya diperingatkan sekali. Dikosongkan lagi saat waktu ditambah, jadi peringatan berlaku untuk
  // waktu selesai yang baru.
  tvWarningSentAt: text("tv_warning_sent_at"),
  // Notifikasi push "sisa waktu" ke HP staf sudah dikirim (dikosongkan lagi saat waktu ditambah).
  pushWarningSentAt: text("push_warning_sent_at"),
  ...timestamps,
},
  (t) => [index("rental_sessions_outlet_started_idx").on(t.outletId, t.startedAt)]
);

/**
 * Permintaan dari HP pelanggan lewat QR bilik (migrasi 0028): pesan F&B, minta tambah waktu, atau
 * panggil kasir. Tidak pernah langsung mengubah tagihan — kasir yang menerima/menolak di Rental PS.
 * payload (JSON): order_fnb → {items:[{productId,qty}]}; extend_time → {minutes}; call_staff → {reason,note}.
 */
export const unitCustomerRequests = pgTable(
  "unit_customer_requests",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    rentalUnitId: text("rental_unit_id").notNull().references(() => rentalUnits.id),
    rentalSessionId: text("rental_session_id").references(() => rentalSessions.id),
    type: text("type", { enum: ["order_fnb", "extend_time", "call_staff"] }).notNull(),
    payload: text("payload").notNull().default("{}"),
    status: text("status", { enum: ["pending", "accepted", "rejected", "done"] }).notNull().default("pending"),
    rejectReason: text("reject_reason"),
    handledAt: text("handled_at"),
    handledBy: text("handled_by").references(() => staffUsers.id),
    handledByName: text("handled_by_name"),
    ...timestamps,
  },
  (t) => [index("unit_customer_requests_outlet_status_idx").on(t.outletId, t.status, t.createdAt)]
);

export const sessionAccessories = pgTable("session_accessories", {
  id: id(),
  rentalSessionId: text("rental_session_id").notNull().references(() => rentalSessions.id),
  name: text("name").notNull(),
  qty: integer("qty").notNull().default(1),
  ratePerHour: doublePrecision("rate_per_hour").notNull(),
  addedAt: text("added_at").notNull().$defaultFn(nowIso),
  removedAt: text("removed_at"),
  staffUserId: text("staff_user_id").references(() => staffUsers.id),
  ...timestamps,
});

/** ---------------- PRODUCTS (F&B, device rental items) ---------------- */

export const productCategories = pgTable(
  "product_categories",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    code: text("code").notNull(),
    label: text("label").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (t) => [uniqueIndex("product_categories_outlet_code_idx").on(t.outletId, t.code)]
);

export const products = pgTable(
  "products",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    name: text("name").notNull(),
    // Used to be a fixed 10-value Postgres enum. Product categories are now an editable,
    // per-outlet list (see productCategories + src/lib/inventory/categories.ts) managed from
    // Pengaturan > Kategori Produk, so this just stores whatever category `code` the outlet has
    // defined — free text, no DB-level enum constraint, same pattern as products.unit (which
    // similarly stores a `units.code` by convention rather than a real FK).
    category: text("category").notNull(),
    sku: text("sku"),
    barcode: text("barcode"),
    warehouseId: text("warehouse_id"),
    price: doublePrecision("price").notNull(),
    costPrice: doublePrecision("cost_price").default(0),
    stockQty: integer("stock_qty").notNull().default(0),
    lowStockThreshold: integer("low_stock_threshold").notNull().default(5),
    // Push "stok menipis" sudah dikirim; dikosongkan otomatis begitu stok naik lagi di atas ambang.
    lowStockNotifiedAt: text("low_stock_notified_at"),
    preferredSupplierId: text("preferred_supplier_id").references(() => suppliers.id),
    unit: text("unit").notNull().default("pcs"),
    isActive: boolean("is_active").notNull().default(true),
    // Whether an order line for this product should land in Kitchen Display (/dashboard/kitchen)
    // or skip straight to "served". NULL (the default for every product — old or newly created)
    // means "not explicitly set, use the automatic fallback" — see
    // src/lib/kitchen/routing.ts's resolveKitchenStatus for the exact resolution order (explicit
    // value here wins; else an active Recipe/BOM implies it's actually prepared; else the legacy
    // food/drink/coffee/snack/dessert category guess). Nullable on purpose so this ships with zero
    // data migration: every existing product keeps behaving exactly as it did under the old
    // category-only logic until an outlet explicitly flips the "Kirim ke Kitchen Display" checkbox
    // on the Produk tab — e.g. to turn it OFF for a packaged/pre-made drink or snack that sits in
    // the "drink"/"snack" category but was never actually made by the kitchen.
    sendToKitchen: boolean("send_to_kitchen"),
    ...timestamps,
  },
  (t) => [index("products_outlet_idx").on(t.outletId)]
);

/** FIFO cost layers (migrasi 0022) — see lib/inventory/costing.ts. Only used when outlets.inventoryCostMethod = "fifo". */
export const inventoryCostLayers = pgTable(
  "inventory_cost_layers",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    productId: text("product_id").notNull().references(() => products.id),
    receivedAt: text("received_at").notNull().$defaultFn(nowIso),
    qtyInitial: doublePrecision("qty_initial").notNull(),
    qtyRemaining: doublePrecision("qty_remaining").notNull(),
    unitCost: doublePrecision("unit_cost").notNull(),
    source: text("source", { enum: ["purchase", "opening", "adjustment", "restock", "switch"] }).notNull(),
    refId: text("ref_id"),
    ...timestamps,
  },
  (t) => [index("inventory_cost_layers_product_idx").on(t.productId, t.receivedAt), index("inventory_cost_layers_ref_idx").on(t.refId)]
);

export const stockMovements = pgTable(
  "stock_movements",
  {
    id: id(),
    productId: text("product_id").notNull().references(() => products.id),
    type: text("type", { enum: ["purchase_in", "sale_out", "adjustment", "waste"] }).notNull(),
    qty: integer("qty").notNull(),
    // The landed unit cost this specific movement blended into (purchase_in) or was valued at
    // (a correcting/reversal adjustment) — nullable because historical rows predate this column
    // and never had a cost recorded per-movement, only as a transient input to the one rolling
    // products.costPrice weighted average (see receiveStockForItem in lib/inventory/stock.ts),
    // which the OLD blend inputs are lost the moment a later purchase overwrites it. Added so a
    // purchase invoice can be voided or edited later and products.costPrice recomputed correctly
    // via a full chronological replay of this product's movements (see replayCostPrice in
    // lib/inventory/cost-replay.ts) instead of guessing. A movement with unitCost NULL (legacy, or
    // any non-purchase movement type) is treated by that replay as "cost unknown" — for an inflow
    // that means blending in at whatever the running average already was at that point (a neutral,
    // non-corrupting assumption), never as if it cost 0.
    unitCost: doublePrecision("unit_cost"),
    note: text("note"),
    refOrderId: text("ref_order_id"),
    staffUserId: text("staff_user_id").references(() => staffUsers.id),
    ...timestamps,
  },
  (t) => [index("stock_movements_product_idx").on(t.productId)]
);

/** ---------------- ORDERS ---------------- */

export const orders = pgTable(
  "orders",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    customerId: text("customer_id").references(() => customers.id),
    rentalSessionId: text("rental_session_id").references(() => rentalSessions.id),
    status: text("status", { enum: ["open", "awaiting_payment", "partial", "paid", "cancelled"] }).notNull().default("open"),
    subtotal: doublePrecision("subtotal").notNull().default(0),
    discount: doublePrecision("discount").notNull().default(0),
    tax: doublePrecision("tax").notNull().default(0),
    total: doublePrecision("total").notNull().default(0),
    // total − (subtotal − discount + tax + serviceCharge): the Pembulatan Total Tagihan applied to
    // this bill (negative = rounded down). Journaled to Selisih Pembulatan by postSalesJournal.
    roundingAdjustment: doublePrecision("rounding_adjustment").notNull().default(0),
    serviceCharge: doublePrecision("service_charge").notNull().default(0),
    applyTax: boolean("apply_tax").notNull().default(false),
    applyServiceCharge: boolean("apply_service_charge").notNull().default(false),
    voucherId: text("voucher_id"),
    promoId: text("promo_id").references(() => promos.id),
    staffUserId: text("staff_user_id").references(() => staffUsers.id),
    shiftId: text("shift_id"),
    /*
     * KOLOM WARISAN — hanya dibaca, tidak pernah ditulis lagi sejak 2026-09-20.
     *
     * Keduanya milik fitur "Split Bill" (splitGroupId) dan "Gabung Order" (mergedFromOrderIds) di
     * halaman Kasir, yang DIHAPUS pada tanggal itu atas permintaan pemilik bersama seluruh isi
     * lib/pos/split-merge.ts. Jangan dibangun ulang tanpa membaca alasannya lebih dulu; ringkasnya:
     *
     *  1. Keduanya bekerja dengan membuat order BARU lalu men-set order asal jadi "cancelled", jadi
     *     satu pembayaran nyata meninggalkan N+1 baris di Transaction Center. Pendapatannya tidak
     *     ganda (validTransactions di lib/reports/transactions.ts menyaring "cancelled", dan jurnal
     *     hanya diposting saat pembayaran), tapi pemilik yang melihat tujuh baris untuk satu
     *     rombongan wajar menyimpulkan sebaliknya — dan sistem billing yang angkanya tidak bisa
     *     langsung dipercaya sudah gagal pada tugas utamanya.
     *  2. Order gabungan dari lebih dari satu sesi kehilangan orders.rentalSessionId (satu order
     *     hanya punya satu FK sesi), sehingga classifyOrder() melabelinya "F&B" walau isinya
     *     belasan baris rental, dan kolom Unit tampil "-".
     *  3. Tidak ada satu pun dari kedua fungsi itu yang dibungkus db.transaction, jadi kegagalan di
     *     tengah proses bisa meninggalkan order asal DAN order baru sama-sama berstatus "open" —
     *     satu-satunya kasus di mana uangnya benar-benar terhitung dua kali. Endpoint
     *     /api/diagnostics/duplicate-orders mencari sisa kasus seperti itu.
     *
     * Kolomnya TIDAK di-drop karena order yang sudah terbentuk sebelum tanggal itu masih ada dan
     * harus tetap bisa ditampilkan serta dikoreksi per-item.
     */
    splitGroupId: text("split_group_id"),
    mergedFromOrderIds: text("merged_from_order_ids"),
    source: text("source", { enum: ["pos", "whatsapp", "instagram", "ai_agent"] }).notNull().default("pos"),
    // Business Date: the single date this order's REVENUE belongs to, distinct from `createdAt`
    // (which for a rental order is session START time — often the wrong day for a session that
    // runs past midnight) and from a payment's own `paidAt` (which can be days later for an AR/
    // running-tab customer, and must never re-date revenue that was already recognized). Set
    // explicitly, once, at the moment the transaction is actually finalized:
    //   - Rental: when stopRentalSession finalizes the bill (session end), see lib/rental/sessions.ts
    //   - POS/F&B/Produk (no rental session): never explicitly set — createdAt IS the completion
    //     instant already (the order is created and paid in the same checkout action), so callers
    //     read COALESCE(businessDate, createdAt) instead of duplicating that value here.
    //   - PPOB: has no `orders` row at all — ppobTransactions.createdAt is already its business
    //     date (single atomic insert at success time), see lib/ppob/engine.ts.
    // Nullable and never overwritten once set — a later partial payment or receivable settlement
    // must not re-date revenue that was already recognized. NULL for historical rows created
    // before this column existed and for any order this logic doesn't explicitly cover; every
    // reader must use COALESCE(business_date, created_at), never business_date alone, so old data
    // behaves exactly as before (zero regression) instead of silently vanishing from every report.
    businessDate: text("business_date"),
    ...timestamps,
  },
  (t) => [
    index("orders_outlet_status_idx").on(t.outletId, t.status),
    index("orders_outlet_created_idx").on(t.outletId, t.createdAt),
    index("orders_outlet_business_date_idx").on(t.outletId, t.businessDate),
  ]
);

export const orderItems = pgTable(
  "order_items",
  {
    id: id(),
    orderId: text("order_id").notNull().references(() => orders.id),
    productId: text("product_id").references(() => products.id),
    // Links a "rental" item back to the exact rentalSessions row it was billed from, so the
    // Detail Transaksi modal can show billing start/stop time even when multiple rental items
    // from different sessions have been merged into one order (see mergeOrders()). orders.rentalSessionId
    // is a single order-level FK and becomes null/ambiguous in that merged case — this per-item
    // column is what makes per-item start/stop time reliable.
    rentalSessionId: text("rental_session_id").references(() => rentalSessions.id),
    description: text("description").notNull(),
    qty: integer("qty").notNull().default(1),
    unitPrice: doublePrecision("unit_price").notNull(),
    lineTotal: doublePrecision("line_total").notNull(),
    itemType: text("item_type", { enum: ["rental", "product", "misc", "accessory"] }).notNull().default("product"),
    kitchenStatus: text("kitchen_status", {
      enum: ["new", "confirmed", "preparing", "ready", "served", "cancelled"],
    }).notNull().default("served"),
    cancelReason: text("cancel_reason"),
    voidedBy: text("voided_by").references(() => staffUsers.id),
    voidedAt: text("voided_at"),
    ...timestamps,
  },
  (t) => [index("order_items_order_idx").on(t.orderId)]
);

/** ---------------- PAYMENTS ---------------- */

export const payments = pgTable(
  "payments",
  {
    id: id(),
    orderId: text("order_id").notNull().references(() => orders.id),
    method: text("method").notNull(),
    cashBankAccountId: text("cash_bank_account_id"),
    amount: doublePrecision("amount").notNull(),
    status: text("status", { enum: ["pending", "success", "failed", "expired", "refunded"] })
      .notNull()
      .default("pending"),
    providerRef: text("provider_ref"),
    qrString: text("qr_string"),
    qrImageUrl: text("qr_image_url"),
    feeAmount: doublePrecision("fee_amount").default(0),
    rawResponse: text("raw_response"),
    paidAt: text("paid_at"),
    expiresAt: text("expires_at"),
    // "sale" (default): a normal checkout payment, settled via settleOrderAfterPayment straight
    // into postSalesJournal/postReceivableSettlement's revenue recognition, as before.
    // "deposit": a "bayar di muka" prepayment collected against a rental session whose real total
    // isn't known yet (see recordDeposit()/confirmDeposit() in lib/payments/index.ts) — its cash
    // is journaled as a Customer Deposit LIABILITY the moment it's collected (postDepositJournal
    // in lib/accounting/postings.ts), not as revenue, per standard accrual accounting (you can't
    // recognize rental revenue for time the customer hasn't used yet). depositJournalEntryId below
    // tracks that liability posting so postSalesJournal knows, once the session actually finishes
    // and revenue IS recognized, to reclassify the held liability into revenue instead of booking
    // a second Kas line for cash that was already recorded — that would double-count it in the GL.
    kind: text("kind", { enum: ["sale", "deposit"] }).notNull().default("sale"),
    depositJournalEntryId: text("deposit_journal_entry_id"),
    // The shift of the cashier who TOOK this payment (migrasi 0018) — what closeShift counts, so
    // cash lands in the drawer/shift that actually received it (a rental bill opened in one shift
    // and paid in the next counts for the next). Null on rows from before 0018: closeShift falls
    // back to orders.shiftId for those.
    shiftId: text("shift_id"),
    // Manual confirmation of a non-cash payment ("Tandai Diterima"): who confirmed it and the
    // QRIS/transfer reference they checked — the audit trail against "paid cash, recorded as QRIS".
    confirmedBy: text("confirmed_by"),
    confirmationRef: text("confirmation_ref"),
    // The drawer shift that handed the money BACK on a refund. A cash refund made in a later shift
    // is cash out of THAT drawer (closeShift counts it), not of the shift that took the payment.
    refundedShiftId: text("refunded_shift_id"),
    ...timestamps,
  },
  (t) => [index("payments_order_idx").on(t.orderId), index("payments_shift_idx").on(t.shiftId)]
);

/** ---------------- CHAT ---------------- */

export const chatThreads = pgTable("chat_threads", {
  id: id(),
  channel: text("channel", { enum: ["whatsapp", "instagram"] }).notNull(),
  externalId: text("external_id").notNull(),
  customerId: text("customer_id").references(() => customers.id),
  aiEnabled: boolean("ai_enabled").notNull().default(true),
  lastMessageAt: text("last_message_at"),
  ...timestamps,
});

export const chatMessages = pgTable("chat_messages", {
  id: id(),
  threadId: text("thread_id").notNull().references(() => chatThreads.id),
  direction: text("direction", { enum: ["inbound", "outbound"] }).notNull(),
  sender: text("sender", { enum: ["customer", "ai_agent", "staff"] }).notNull(),
  body: text("body").notNull(),
  meta: text("meta"),
  ...timestamps,
});

export const supportThreads = pgTable("support_threads", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  subject: text("subject"),
  category: text("category", { enum: ["keluhan", "saran", "kendala_teknis", "lainnya"] }).notNull().default("lainnya"),
  status: text("status", { enum: ["open", "resolved"] }).notNull().default("open"),
  lastMessageAt: text("last_message_at"),
  // Bumped to now() whenever outlet staff view or reply to this thread (see GET/POST on
  // /api/support-chat/[id]/messages) — a thread is "unread" from the outlet's side whenever
  // lastMessageAt is newer than this, i.e. the platform-admin side replied since the outlet last
  // looked. Drives the unread badge on the Sidebar "Chat" nav item and the ticket list on
  // /dashboard/chat. Null means never viewed yet.
  outletLastReadAt: text("outlet_last_read_at"),
  ...timestamps,
});

export const supportMessages = pgTable("support_messages", {
  id: id(),
  threadId: text("thread_id").notNull().references(() => supportThreads.id),
  sender: text("sender", { enum: ["outlet", "platform_admin"] }).notNull(),
  senderName: text("sender_name"),
  body: text("body").notNull(),
  // Optional single image/video attachment — either side can send one with (or instead of) a
  // text body. attachmentType stores the file's MIME type so the UI knows whether to render an
  // <img>, a <video>, or just a generic download link; attachmentName is the original filename,
  // used for the download link's filename (the stored file itself is renamed to a random id).
  attachmentUrl: text("attachment_url"),
  attachmentType: text("attachment_type"),
  attachmentName: text("attachment_name"),
  ...timestamps,
});

/** ---------------- AI AGENT SETTINGS ---------------- */

export const agentSettings = pgTable("agent_settings", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  systemPrompt: text("system_prompt"),
  model: text("model").notNull().default("claude-sonnet-5"),
  isWhatsappEnabled: boolean("is_whatsapp_enabled").notNull().default(true),
  isInstagramEnabled: boolean("is_instagram_enabled").notNull().default(true),
  handoffKeywords: text("handoff_keywords"),
  ...timestamps,
});

// RETIRED 2026-09-15 — the platform-wide shared Tuya Cloud API account this table backed
// (/platform-admin/tuya, now a redirect stub) has no outlet depending on it anymore; the last one
// (Xtream Playstation) was migrated to its own Tuya Cloud API credentials via its own Settings
// page. lib/devices/adapters/tuya.ts's getCreds() no longer reads this table at all. Left in the
// schema (unused) rather than dropped via a migration — safe to remove in a future cleanup pass.
export const platformTuyaAccount = pgTable("platform_tuya_account", {
  id: id(),
  accessId: text("access_id"),
  accessSecret: text("access_secret"),
  projectCode: text("project_code"),
  region: text("region", { enum: ["cn", "us", "us_e", "eu", "eu_w", "in", "sg"] }).notNull().default("sg"),
  maxControllableDevices: integer("max_controllable_devices").notNull().default(10),
  ...timestamps,
});

/**
 * Ephemeral log for Platform Admin > iPaymu's "Ujicoba Transaksi Sandbox" panel (added
 * 2026-09-14) — lets a Superuser run a REAL checkout->pay->webhook round trip against
 * sandbox.ipaymu.com (using the completely separate IPAYMU_SANDBOX_* credentials, never
 * IPAYMU_VA/IPAYMU_API_KEY) without touching any real outlet's orders/payments or
 * subscriptionInvoices. One row per test transaction; rows are safe to purge anytime — they're
 * only read back by referenceId for the polling UI immediately after a test, nothing else in the
 * app ever queries this table.
 */
export const platformIpaymuSandboxTests = pgTable("platform_ipaymu_sandbox_tests", {
  id: id(),
  referenceId: text("reference_id").notNull().unique(),
  amount: doublePrecision("amount").notNull(),
  status: text("status", { enum: ["pending", "success", "failed"] }).notNull().default("pending"),
  rawCallback: text("raw_callback"),
  createdByPlatformAdminId: text("created_by_platform_admin_id"),
  ...timestamps,
});

/** ================= ACCOUNTING ================= */

export const accounts = pgTable("accounts", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  code: text("code").notNull(),
  name: text("name").notNull(),
  type: text("type", { enum: ["asset", "liability", "equity", "revenue", "expense"] }).notNull(),
  normalBalance: text("normal_balance", { enum: ["debit", "credit"] }).notNull(),
  isSystemAccount: boolean("is_system_account").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  parentId: text("parent_id"),
  isPostingAllowed: boolean("is_posting_allowed").notNull().default(true),
  costCenter: text("cost_center"),
  taxCode: text("tax_code"),
  ...timestamps,
}, (table) => ({
  outletCodeIdx: uniqueIndex("accounts_outlet_code_idx").on(table.outletId, table.code),
}));

export const accountMappings = pgTable("account_mappings", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  module: text("module", {
    enum: ["rental", "addon", "fnb", "fnb_cogs", "product_sale", "product_sale_cogs", "ppob", "expense", "asset", "asset_accum_depr", "depreciation", "payment", "product", "other", "other_income", "home_rental", "membership_fee", "deposit"],
  }).notNull(),
  transactionKey: text("transaction_key").notNull(),
  accountId: text("account_id").notNull().references(() => accounts.id),
  label: text("label"),
  isActive: boolean("is_active").notNull().default(true),
  ...timestamps,
}, (table) => ({
  outletModuleKeyIdx: uniqueIndex("account_mappings_outlet_module_key_idx").on(table.outletId, table.module, table.transactionKey),
}));

export const journalEntries = pgTable(
  "journal_entries",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    entryDate: text("entry_date").notNull().$defaultFn(nowIso),
    reference: text("reference"),
    description: text("description").notNull(),
    sourceType: text("source_type", {
      enum: [
        "rental", "pos", "purchase_invoice", "purchase_payment", "purchase_return",
        "expense", "refund", "asset_purchase", "asset_purchase_payment", "asset_disposal", "depreciation", "historical_import",
        "receivable_payment", "manual", "opening_balance", "ppob", "other_income",
        "home_rental", "membership_fee", "cash_deposit", "cash_transfer", "inventory_adjustment", "time_credit",
      ],
    }).notNull(),
    sourceId: text("source_id"),
    status: text("status", { enum: ["posted", "void"] }).notNull().default("posted"),
    staffUserId: text("staff_user_id").references(() => staffUsers.id),
    voidedAt: text("voided_at"),
    voidReason: text("void_reason"),
    // Set on the offsetting entry voidJournal posts: points at the entry it reverses. Lets reports
    // drop a voided entry AND its reversal as a pair when both fall in the period being viewed,
    // instead of summing two cancelled movements into the Debit/Kredit columns (migrasi 0015).
    reversalOfEntryId: text("reversal_of_entry_id"),
    ...timestamps,
  },
  (t) => [index("journal_entries_outlet_date_idx").on(t.outletId, t.entryDate), index("journal_entries_reversal_of_idx").on(t.reversalOfEntryId)]
);

export const journalLines = pgTable(
  "journal_lines",
  {
    id: id(),
    journalEntryId: text("journal_entry_id").notNull().references(() => journalEntries.id),
    accountId: text("account_id").notNull().references(() => accounts.id),
    debit: doublePrecision("debit").notNull().default(0),
    credit: doublePrecision("credit").notNull().default(0),
    description: text("description"),
    lineOrder: integer("line_order").notNull().default(0),
  },
  (t) => [index("journal_lines_entry_idx").on(t.journalEntryId), index("journal_lines_account_idx").on(t.accountId)]
);

/**
 * Task #62 (period locking): one row per outlet+period ("YYYY-MM") that has ever been touched —
 * a period with NO row is implicitly open (the default state; most periods never get a row at
 * all). Closing a period inserts/updates a row to status "closed"; reopening flips it back to
 * "open" rather than deleting the row, so the close/reopen history (who, when, why) survives for
 * audit purposes. postJournal (accounting/journal.ts) checks this via isPeriodLocked() before
 * writing any new entry — see lib/accounting/periods.ts.
 */
export const accountingPeriods = pgTable(
  "accounting_periods",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    period: text("period").notNull(), // "YYYY-MM"
    status: text("status", { enum: ["open", "closed"] }).notNull().default("closed"),
    closedBy: text("closed_by").references(() => staffUsers.id),
    closedAt: text("closed_at"),
    reopenedBy: text("reopened_by").references(() => staffUsers.id),
    reopenedAt: text("reopened_at"),
    note: text("note"),
    ...timestamps,
  },
  (t) => [uniqueIndex("accounting_periods_outlet_period_idx").on(t.outletId, t.period)]
);

export const cashBankAccounts = pgTable("cash_bank_accounts", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  name: text("name").notNull(),
  type: text("type", { enum: ["cash", "bank"] }).notNull().default("cash"),
  accountId: text("account_id").notNull().references(() => accounts.id),
  isDefault: boolean("is_default").notNull().default(false),
  // Whether this pool's live balance counts toward a shift's suggested "Modal Awal" (opening
  // float) quick-fill — checklist in Settings > Preferensi > "Komposisi Modal Awal Shift", summed
  // client-side in dashboard/shift/page.tsx. Different outlets track physical cash across a
  // different number of pools depending on their scale (a small rental might only have one till;
  // a larger one might split Kas Toko/Kas Besar/Kas Kecil/Saldo Deposit separately), so this is a
  // per-account opt-in rather than a fixed assumption. Defaults to false everywhere — if no
  // account has this set for an outlet, the quick-fill falls back to the single designated
  // default till (isDefault), so nothing changes until an outlet deliberately configures it.
  includeInShiftFloat: boolean("include_in_shift_float").notNull().default(false),
  ...timestamps,
});

/**
 * Cash pickup/deposit — Owner/Manager/Supervisor/Accounting physically taking cash out of a
 * till (almost always the store's main cash drawer) and moving it somewhere else: the main
 * safe, a virtual deposit pool, petty cash, or out of the business entirely as an owner draw
 * or dividend. See lib/cash/deposits.ts for the accounting behind each purposeType — an
 * internal transfer (kas_besar/saldo_deposit_virtual/kas_kecil) debits another cashBankAccounts
 * row and stays on the balance sheet; prive/dividen debits an equity account instead, since that
 * cash has genuinely left the recorded business cash system.
 *
 * receivedByStaffUserId is mandatory and is the actual point of accountability this feature
 * exists for — a cashier can't log an amount as "handed over" without naming a real staff
 * member (Owner/Manager/Supervisor/Accounting) who took it, making every pickup traceable to a
 * specific person rather than a vague "setoran ke atasan" with no name attached.
 */
export const cashDeposits = pgTable("cash_deposits", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  shiftId: text("shift_id").references(() => shifts.id),
  amount: doublePrecision("amount").notNull(),
  purposeType: text("purpose_type", { enum: ["kas_besar", "saldo_deposit_virtual", "kas_kecil", "prive", "dividen"] }).notNull(),
  sourceCashBankAccountId: text("source_cash_bank_account_id").notNull().references(() => cashBankAccounts.id),
  // Only set for the three internal-transfer purposeTypes — null for prive/dividen, which credit
  // an equity account (accounts.code 3130/3131) directly rather than another cash pool.
  destinationCashBankAccountId: text("destination_cash_bank_account_id").references(() => cashBankAccounts.id),
  receivedByStaffUserId: text("received_by_staff_user_id").notNull().references(() => staffUsers.id),
  recordedByStaffUserId: text("recorded_by_staff_user_id").references(() => staffUsers.id),
  notes: text("notes"),
  journalEntryId: text("journal_entry_id").references(() => journalEntries.id),
  status: text("status", { enum: ["posted", "void"] }).notNull().default("posted"),
  voidReason: text("void_reason"),
  voidedAt: text("voided_at"),
  ...timestamps,
});

/**
 * "Pindah Kas" — pure internal transfer between two of the outlet's own cash/bank pools (e.g. Kas
 * Kecil -> Kas Besar), with no owner/manager "receiver" concept like cashDeposits above (nobody is
 * physically handed cash out of the recorded business system — it just moves between two pools
 * that are both still on the books). Unlike cashDeposits, this always requires approval before the
 * journal posts (per the user's explicit choice) — see requestCashTransfer/executeCashTransfer in
 * lib/cash/transfers.ts and the "cash_transfer" branch in approveRequest/rejectRequest
 * (lib/pos/void.ts), reusing the same approvalRequests/assertCanReviewRequest machinery as
 * void/refund/shift-close-review. journalEntryId stays null until status flips to "posted".
 */
export const cashTransfers = pgTable("cash_transfers", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  shiftId: text("shift_id").references(() => shifts.id),
  amount: doublePrecision("amount").notNull(),
  sourceCashBankAccountId: text("source_cash_bank_account_id").notNull().references(() => cashBankAccounts.id),
  destinationCashBankAccountId: text("destination_cash_bank_account_id").notNull().references(() => cashBankAccounts.id),
  notes: text("notes"),
  requestedByStaffUserId: text("requested_by_staff_user_id").notNull().references(() => staffUsers.id),
  journalEntryId: text("journal_entry_id").references(() => journalEntries.id),
  status: text("status", { enum: ["pending_approval", "posted", "rejected", "void"] }).notNull().default("pending_approval"),
  rejectReason: text("reject_reason"),
  voidReason: text("void_reason"),
  voidedAt: text("voided_at"),
  ...timestamps,
});

export const ppobTransactions = pgTable("ppob_transactions", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  category: text("category", {
    enum: ["ewallet_topup", "token_listrik", "pulsa", "transfer", "tarik_tunai", "lainnya"],
  }).notNull(),
  product: text("product").notNull(),
  serviceRef: text("service_ref"),
  // External reference from the provider (Fastpay trx_id, etc.) — distinct from serviceRef, which
  // is the CUSTOMER's identifier (phone number/ID pelanggan), not the provider's transaction id.
  // Nullable: today's manual-entry flow has no live provider API call to return one; a future
  // webhook/H2H-driven flow fills this in, and idempotencyKey (below) is what actually protects
  // against double-processing regardless of whether this is present.
  providerRef: text("provider_ref"),
  customerId: text("customer_id").references(() => customers.id),
  customerName: text("customer_name"),
  nominal: doublePrecision("nominal").notNull().default(0),
  modal: doublePrecision("modal").notNull().default(0),
  providerFee: doublePrecision("provider_fee").notNull().default(0),
  // Pass-through/third-party accounting principle (see buildPpobCollectionLines in lib/ppob/
  // engine.ts): the customer's payment has two economically distinct components —
  //   principal (modal + providerFee) — money that belongs to the provider, NOT NexBill revenue.
  //     Held as a liability (PPOB Provider Payable, COA 2121) from collection until settlement.
  //   feeAdmin (this column, aka "Admin Fee" / margin) — the ONLY component that is NexBill's own
  //     revenue. This is the sole figure that reaches Profit & Loss for PPOB.
  // Stored explicitly (not just derived at read-time) so historical rows keep their exact booked
  // figures even if the modal/providerFee/principal relationship is refined later.
  feeAdmin: doublePrecision("fee_admin").notNull().default(0),
  // = modal + providerFee at the time of posting — the exact amount credited to PPOB Provider
  // Payable at collection and debited back out of it at settlement. Stored (not computed on the
  // fly) so a later change to how principal is derived can never retroactively shift what a
  // historical transaction's payable/settlement journals actually booked.
  principal: doublePrecision("principal").notNull().default(0),
  uangMasuk: doublePrecision("uang_masuk").notNull().default(0),
  // Settlement: whether/when the principal payable above has actually been paid out to the
  // provider. Today's flow auto-settles in the same operation as collection (see
  // postPpobTransaction) since this app has no deferred provider settlement cycle yet — but the
  // field exists so a future batched/webhook-driven settlement flow can post it separately, and so
  // reports can always show "how much is still owed to the provider" (settlementStatus=pending)
  // distinctly from "how much has already been paid" (settled).
  settlementStatus: text("settlement_status", { enum: ["pending", "settled"] }).notNull().default("pending"),
  settlementAmount: doublePrecision("settlement_amount").notNull().default(0),
  settledAt: text("settled_at"),
  settlementJournalEntryId: text("settlement_journal_entry_id"),
  // Snapshot of the receiving account's channel name at posting time (Cash/Bank/QRIS/Fastpay
  // Gateway/etc.) — see paymentMethodSnapshot() in lib/ppob/engine.ts. Snapshotted rather than
  // joined live so a PPOB report never shows a different payment method for an old transaction
  // just because someone renamed/repurposed a cashBankAccounts row afterward.
  paymentMethod: text("payment_method"),
  fundingCashBankAccountId: text("funding_cash_bank_account_id").notNull().references(() => cashBankAccounts.id),
  receivingCashBankAccountId: text("receiving_cash_bank_account_id").notNull().references(() => cashBankAccounts.id),
  staffUserId: text("staff_user_id").references(() => staffUsers.id),
  shiftId: text("shift_id"),
  status: text("status", { enum: ["success", "reversed"] }).notNull().default("success"),
  // The transaction's current COLLECTION journal (Dr Cash/Bank, Cr PPOB Payable + Cr Admin Fee
  // Revenue) — settlementJournalEntryId above is the separate Dr Payable/Cr Cash-Bank entry.
  journalEntryId: text("journal_entry_id"),
  // Dedupes retried inserts (double form-submit, or a future webhook redelivering the same event)
  // so neither a duplicate row nor a duplicate pair of journal entries can ever be created for the
  // same underlying transaction — see findOrCreateIdempotent() in lib/ppob/engine.ts. Nullable +
  // unique: legacy rows before this column existed simply have no key and never collide.
  idempotencyKey: text("idempotency_key"),
  notes: text("notes"),
  reversedReason: text("reversed_reason"),
  reversedAt: text("reversed_at"),
  ...timestamps,
},
  (t) => [
    index("ppob_transactions_outlet_created_idx").on(t.outletId, t.createdAt),
    uniqueIndex("ppob_transactions_idempotency_key_idx").on(t.idempotencyKey),
  ]
);

export const ppobPriceRules = pgTable("ppob_price_rules", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  category: text("category", {
    enum: ["ewallet_topup", "token_listrik", "pulsa", "transfer", "tarik_tunai", "lainnya"],
  }).notNull(),
  product: text("product").notNull(),
  providerFee: doublePrecision("provider_fee").notNull().default(0),
  defaultMargin: doublePrecision("default_margin").notNull().default(0),
  notes: text("notes"),
  isActive: boolean("is_active").notNull().default(true),
  ...timestamps,
});

export const paymentMethods = pgTable("payment_methods", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  key: text("key").notNull(),
  label: text("label").notNull(),
  kind: text("kind", { enum: ["cash", "balance_tracked", "info_only"] }).notNull().default("info_only"),
  feePercent: doublePrecision("fee_percent").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  // Arahan untuk pelanggan (migrasi 0017): where the customer actually sends the money when the
  // cashier picks this method — the outlet's OWN static QRIS image and/or bank account. Shown at
  // checkout in Rental, Kasir, Home Rental and Membership (components/payments/PaymentInstructions).
  // All optional; a method with none of them simply shows no instructions.
  qrisImageUrl: text("qris_image_url"),
  bankName: text("bank_name"),
  bankAccountNumber: text("bank_account_number"),
  bankAccountHolder: text("bank_account_holder"),
  customerNote: text("customer_note"),
  ...timestamps,
});

export const depositBalanceChannels = pgTable(
  "deposit_balance_channels",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    channelKey: text("channel_key").notNull(),
    label: text("label").notNull(),
    accountId: text("account_id").notNull().references(() => accounts.id),
    cashBankAccountId: text("cash_bank_account_id").notNull().references(() => cashBankAccounts.id),
    isSystem: boolean("is_system").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (t) => [uniqueIndex("deposit_balance_channels_outlet_key_idx").on(t.outletId, t.channelKey)]
);

export const units = pgTable(
  "units",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    code: text("code").notNull(),
    label: text("label").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (t) => [uniqueIndex("units_outlet_code_idx").on(t.outletId, t.code)]
);

/**
 * Per-outlet fixed-duration presets for the "Durasi" dropdown when starting a rental session
 * (dashboard/rental) — added 2026-09-13, replacing a hardcoded 30/60/90/120/180/240-minute list
 * so each outlet can add/remove/relabel/deactivate its own set (e.g. add "45 menit", drop "1,5
 * jam"). `minutes` is copied directly onto rentalSessions.plannedMinutes when a session starts —
 * NOT stored as a foreign key on the session, so editing or deleting a preset here never affects
 * any session already running or already billed (see stopRentalSession's plannedMinutes branch in
 * lib/rental/sessions.ts, which bills a fixed-duration session exactly, no rounding). "Terbuka
 * (tanpa batas waktu)" is NOT a row in this table — it's a fixed, always-first, non-removable
 * choice hardcoded in the rental page (plannedMinutes stays null), since it drives genuinely
 * different billing behavior (elapsed-time rounding) rather than just being another preset value.
 */
export const rentalDurationPresets = pgTable(
  "rental_duration_presets",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    minutes: integer("minutes").notNull(),
    label: text("label").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (t) => [uniqueIndex("rental_duration_presets_outlet_minutes_idx").on(t.outletId, t.minutes)]
);

export const cashMovements = pgTable("cash_movements", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  cashBankAccountId: text("cash_bank_account_id").notNull().references(() => cashBankAccounts.id),
  shiftId: text("shift_id"),
  type: text("type", { enum: ["in", "out"] }).notNull(),
  category: text("category").notNull(),
  amount: doublePrecision("amount").notNull(),
  note: text("note"),
  journalEntryId: text("journal_entry_id"),
  staffUserId: text("staff_user_id").references(() => staffUsers.id),
  ...timestamps,
});

export const receivables = pgTable(
  "receivables",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    customerId: text("customer_id").references(() => customers.id),
    orderId: text("order_id"),
    amount: doublePrecision("amount").notNull(),
    paidAmount: doublePrecision("paid_amount").notNull().default(0),
    dueDate: text("due_date"),
    status: text("status", { enum: ["open", "partial", "paid", "written_off"] }).notNull().default("open"),
    journalEntryId: text("journal_entry_id"),
    ...timestamps,
  },
  (t) => [index("receivables_outlet_status_idx").on(t.outletId, t.status)]
);

export const costCenters = pgTable("cost_centers", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  name: text("name").notNull(),
  code: text("code"),
  isActive: boolean("is_active").notNull().default(true),
  ...timestamps,
});

export const expenses = pgTable(
  "expenses",
  {
    id: id(),
    expenseNumber: text("expense_number").notNull().unique(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    accountId: text("account_id").notNull().references(() => accounts.id),
    category: text("category").notNull(),
    description: text("description"),
    payeeName: text("payee_name"),
    supplierId: text("supplier_id").references(() => suppliers.id),
    qty: integer("qty").notNull().default(1),
    amount: doublePrecision("amount").notNull(),
    taxAmount: doublePrecision("tax_amount").notNull().default(0),
    attachmentUrl: text("attachment_url"),
    paymentMethod: text("payment_method", { enum: ["cash", "bank", "transfer", "qris"] }),
    recordAsPayable: boolean("record_as_payable").notNull().default(false),
    costCenterId: text("cost_center_id").references(() => costCenters.id),
    rentalUnitId: text("rental_unit_id").references(() => rentalUnits.id),
    dueDate: text("due_date"),
    status: text("status", {
      enum: ["draft", "pending_approval", "approved", "paid", "rejected", "cancelled"],
    }).notNull().default("draft"),
    cashBankAccountId: text("cash_bank_account_id").references(() => cashBankAccounts.id),
    shiftId: text("shift_id"),
    staffUserId: text("staff_user_id").references(() => staffUsers.id),
    submittedAt: text("submitted_at"),
    approvedBy: text("approved_by").references(() => staffUsers.id),
    approvedAt: text("approved_at"),
    rejectedBy: text("rejected_by").references(() => staffUsers.id),
    rejectedAt: text("rejected_at"),
    rejectReason: text("reject_reason"),
    paidBy: text("paid_by").references(() => staffUsers.id),
    paidAt: text("paid_at"),
    cancelReason: text("cancel_reason"),
    voidedBy: text("voided_by").references(() => staffUsers.id),
    voidedAt: text("voided_at"),
    voidReason: text("void_reason"),
    journalEntryId: text("journal_entry_id"),
    paymentJournalEntryId: text("payment_journal_entry_id"),
    isRecurringInstance: boolean("is_recurring_instance").notNull().default(false),
    recurringTemplateId: text("recurring_template_id"),
    expenseDate: text("expense_date").notNull().$defaultFn(nowIso),
    ...timestamps,
  },
  (t) => [index("expenses_outlet_status_idx").on(t.outletId, t.status)]
);

export const otherIncomes = pgTable("other_incomes", {
  id: id(),
  incomeNumber: text("income_number").notNull().unique(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  category: text("category", {
    enum: ["vendor_commission", "asset_rental", "asset_sale", "sponsorship", "penalty_compensation", "bank_interest_cashback", "other"],
  }).notNull(),
  description: text("description"),
  payerName: text("payer_name"),
  amount: doublePrecision("amount").notNull(),
  paymentMethod: text("payment_method").notNull(),
  feeAmount: doublePrecision("fee_amount").notNull().default(0),
  cashBankAccountId: text("cash_bank_account_id").references(() => cashBankAccounts.id),
  attachmentUrl: text("attachment_url"),
  costCenterId: text("cost_center_id").references(() => costCenters.id),
  status: text("status", { enum: ["posted", "void"] }).notNull().default("posted"),
  staffUserId: text("staff_user_id").references(() => staffUsers.id),
  shiftId: text("shift_id"),
  journalEntryId: text("journal_entry_id"),
  voidedBy: text("voided_by").references(() => staffUsers.id),
  voidedAt: text("voided_at"),
  voidReason: text("void_reason"),
  incomeDate: text("income_date").notNull().$defaultFn(nowIso),
  ...timestamps,
});

export const recurringExpenseTemplates = pgTable("recurring_expense_templates", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  name: text("name").notNull(),
  accountId: text("account_id").notNull().references(() => accounts.id),
  category: text("category").notNull(),
  costCenterId: text("cost_center_id").references(() => costCenters.id),
  rentalUnitId: text("rental_unit_id").references(() => rentalUnits.id),
  payeeName: text("payee_name"),
  supplierId: text("supplier_id").references(() => suppliers.id),
  amount: doublePrecision("amount").notNull(),
  taxAmount: doublePrecision("tax_amount").notNull().default(0),
  recordAsPayable: boolean("record_as_payable").notNull().default(false),
  frequency: text("frequency", { enum: ["weekly", "monthly", "yearly"] }).notNull().default("monthly"),
  dayOfMonth: integer("day_of_month"),
  nextDueDate: text("next_due_date").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  lastGeneratedAt: text("last_generated_at"),
  ...timestamps,
});

export const fixedAssets = pgTable("fixed_assets", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  name: text("name").notNull(),
  category: text("category", { enum: ["playstation", "tv", "controller", "furniture", "vehicle", "pc", "other"] }).notNull(),
  rentalUnitId: text("rental_unit_id").references(() => rentalUnits.id),
  acquisitionDate: text("acquisition_date").notNull().$defaultFn(nowIso),
  acquisitionCost: doublePrecision("acquisition_cost").notNull(),
  salvageValue: doublePrecision("salvage_value").notNull().default(0),
  usefulLifeMonths: integer("useful_life_months").notNull(),
  accumulatedDepreciation: doublePrecision("accumulated_depreciation").notNull().default(0),
  status: text("status", { enum: ["active", "under_maintenance", "disposed"] }).notNull().default("active"),
  supplierId: text("supplier_id").references(() => suppliers.id),
  notes: text("notes"),
  journalEntryId: text("journal_entry_id"),
  disposalDate: text("disposal_date"),
  disposalAmount: doublePrecision("disposal_amount"),
  disposalReason: text("disposal_reason"),
  disposalJournalEntryId: text("disposal_journal_entry_id"),
  staffUserId: text("staff_user_id").references(() => staffUsers.id),
  // Set when the asset came from a Pembelian Aset document (lib/accounting/asset-purchase.ts) —
  // null for assets registered one by one through the old single-asset form.
  purchaseId: text("purchase_id"),
  ...timestamps,
});

/**
 * Pembelian Aset — one purchase document for fixed assets (migration 0020). Each unit bought
 * becomes its own fixedAssets row (fixedAssets.purchaseId), so the Daftar Aset and Penyusutan tabs
 * pick it up with no extra wiring. See lib/accounting/asset-purchase.ts.
 */
export const assetPurchases = pgTable(
  "asset_purchases",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    purchaseNumber: text("purchase_number").notNull(),
    supplierId: text("supplier_id").references(() => suppliers.id),
    invoiceNumber: text("invoice_number"),
    purchaseDate: text("purchase_date").notNull().$defaultFn(nowIso),
    dueDate: text("due_date"),
    subtotal: doublePrecision("subtotal").notNull().default(0),
    /** Ongkos kirim/pemasangan — capitalised into each asset's acquisition cost, never expensed. */
    additionalCost: doublePrecision("additional_cost").notNull().default(0),
    total: doublePrecision("total").notNull().default(0),
    paidAmount: doublePrecision("paid_amount").notNull().default(0),
    status: text("status", { enum: ["unpaid", "partial", "paid", "cancelled"] }).notNull().default("unpaid"),
    paymentMethod: text("payment_method"),
    cashBankAccountId: text("cash_bank_account_id").references(() => cashBankAccounts.id),
    journalEntryId: text("journal_entry_id"),
    shiftId: text("shift_id"),
    notes: text("notes"),
    cancelReason: text("cancel_reason"),
    cancelledAt: text("cancelled_at"),
    staffUserId: text("staff_user_id").references(() => staffUsers.id),
    ...timestamps,
  },
  (t) => [index("asset_purchases_outlet_status_idx").on(t.outletId, t.status)]
);

export const assetPurchaseItems = pgTable(
  "asset_purchase_items",
  {
    id: id(),
    assetPurchaseId: text("asset_purchase_id").notNull().references(() => assetPurchases.id),
    name: text("name").notNull(),
    category: text("category", { enum: ["playstation", "tv", "controller", "furniture", "vehicle", "pc", "other"] }).notNull(),
    qty: integer("qty").notNull(),
    unitCost: doublePrecision("unit_cost").notNull(),
    /** unitCost + this line's prorated share of additionalCost — the acquisition cost of each asset. */
    landedUnitCost: doublePrecision("landed_unit_cost").notNull(),
    usefulLifeMonths: integer("useful_life_months").notNull(),
    salvageValue: doublePrecision("salvage_value").notNull().default(0),
    rentalUnitId: text("rental_unit_id").references(() => rentalUnits.id),
    ...timestamps,
  },
  (t) => [index("asset_purchase_items_purchase_idx").on(t.assetPurchaseId)]
);

export const assetPurchasePayments = pgTable(
  "asset_purchase_payments",
  {
    id: id(),
    assetPurchaseId: text("asset_purchase_id").notNull().references(() => assetPurchases.id),
    amount: doublePrecision("amount").notNull(),
    method: text("method").notNull(),
    cashBankAccountId: text("cash_bank_account_id").notNull().references(() => cashBankAccounts.id),
    paidAt: text("paid_at").notNull().$defaultFn(nowIso),
    journalEntryId: text("journal_entry_id"),
    shiftId: text("shift_id"),
    status: text("status", { enum: ["posted", "voided"] }).notNull().default("posted"),
    staffUserId: text("staff_user_id").references(() => staffUsers.id),
  },
  (t) => [index("asset_purchase_payments_purchase_idx").on(t.assetPurchaseId)]
);

export const assetDepreciationEntries = pgTable("asset_depreciation_entries", {
  id: id(),
  fixedAssetId: text("fixed_asset_id").notNull().references(() => fixedAssets.id),
  period: text("period").notNull(),
  amount: doublePrecision("amount").notNull(),
  journalEntryId: text("journal_entry_id"),
  ...timestamps,
});

export const assetMaintenanceLogs = pgTable("asset_maintenance_logs", {
  id: id(),
  fixedAssetId: text("fixed_asset_id").notNull().references(() => fixedAssets.id),
  maintenanceDate: text("maintenance_date").notNull().$defaultFn(nowIso),
  status: text("status", { enum: ["queued", "in_progress", "done"] }).notNull().default("queued"),
  startedAt: text("started_at"),
  completedAt: text("completed_at"),
  description: text("description").notNull(),
  cost: doublePrecision("cost").notNull().default(0),
  expenseId: text("expense_id").references(() => expenses.id),
  staffUserId: text("staff_user_id").references(() => staffUsers.id),
  // Damage classification — all optional/nullable so every ticket created before this shipped
  // keeps working with no data migration. damageLabel is a short free-text tag for quick scanning
  // in the ticket list (e.g. "Analog stick kanan drift"); damageType groups the underlying cause;
  // damageSeverity is the specific 3-way triage the business asked for.
  damageLabel: text("damage_label"),
  damageType: text("damage_type", { enum: ["fisik", "elektronik", "konektor_port", "software_firmware", "baterai_power", "lainnya"] }),
  damageSeverity: text("damage_severity", { enum: ["rusak_ringan", "rusak_berat", "tidak_bisa_diperbaiki"] }),
  ...timestamps,
});

/**
 * Spare parts/components consumed by a repair ticket — each row is one part pulled from stock for
 * one ticket. Deliberately reuses the SAME `products` table as F&B/merchandise inventory (via a
 * dedicated "sparepart" product category, see lib/inventory/categories.ts's
 * ensureSparePartCategory) rather than a brand-new parallel item catalog: that means spare parts
 * automatically get purchase orders, supplier linkage, low-stock thresholds, and stock valuation
 * completely for free from the existing Inventory Control + Purchasing modules — see
 * addMaintenancePart()/removeMaintenancePart() in lib/accounting/asset.ts for the stock
 * deduction/restock side of this.
 */
export const assetMaintenancePartsUsed = pgTable(
  "asset_maintenance_parts_used",
  {
    id: id(),
    maintenanceLogId: text("maintenance_log_id").notNull().references(() => assetMaintenanceLogs.id),
    productId: text("product_id").notNull().references(() => products.id),
    qty: integer("qty").notNull().default(1),
    /** Snapshot of products.costPrice at the moment the part was used, so the ticket's historical part cost doesn't drift if the product's cost later changes. */
    unitCost: doublePrecision("unit_cost").notNull().default(0),
    staffUserId: text("staff_user_id").references(() => staffUsers.id),
    ...timestamps,
  },
  (t) => [index("asset_maintenance_parts_used_log_idx").on(t.maintenanceLogId)]
);

/** ================= SUPPLIERS & PURCHASING ================= */

export const suppliers = pgTable("suppliers", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  name: text("name").notNull(),
  phone: text("phone"),
  address: text("address"),
  paymentTermsDays: integer("payment_terms_days").notNull().default(0),
  notes: text("notes"),
  /** Set = diarsipkan: hilang dari pilihan transaksi baru, riwayat tetap utuh (migrasi 0021). */
  archivedAt: text("archived_at"),
  ...timestamps,
});

export const purchaseOrders = pgTable("purchase_orders", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  supplierId: text("supplier_id").notNull().references(() => suppliers.id),
  poNumber: text("po_number"),
  status: text("status", { enum: ["draft", "ordered", "partially_received", "received", "cancelled"] })
    .notNull()
    .default("draft"),
  orderDate: text("order_date").notNull().$defaultFn(nowIso),
  expectedDate: text("expected_date"),
  notes: text("notes"),
  totalAmount: doublePrecision("total_amount").notNull().default(0),
  ...timestamps,
});

export const purchaseOrderItems = pgTable("purchase_order_items", {
  id: id(),
  purchaseOrderId: text("purchase_order_id").notNull().references(() => purchaseOrders.id),
  productId: text("product_id").notNull().references(() => products.id),
  qtyOrdered: integer("qty_ordered").notNull(),
  qtyReceived: integer("qty_received").notNull().default(0),
  unitCost: doublePrecision("unit_cost").notNull(),
});

export const purchaseInvoices = pgTable(
  "purchase_invoices",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    supplierId: text("supplier_id").notNull().references(() => suppliers.id),
    purchaseOrderId: text("purchase_order_id").references(() => purchaseOrders.id),
    invoiceNumber: text("invoice_number"),
    invoiceDate: text("invoice_date").notNull().$defaultFn(nowIso),
    dueDate: text("due_date"),
    amount: doublePrecision("amount").notNull(),
    paidAmount: doublePrecision("paid_amount").notNull().default(0),
    // "cancelled": added for the void/edit-history feature (see purchase-invoice-correction.ts) —
    // an invoice a manager+ role voided (or the automatic reverse-half of an in-place edit).
    // Never a real "un-posting"; its stock/payment/journal effects are all explicitly reversed
    // first (reversal stock movements, voided journals, purchaseOrderItems.qtyReceived rolled
    // back if PO-linked) and the row stays in history for audit purposes, distinguishable at a
    // glance from a normal unpaid/partial/paid invoice.
    status: text("status", { enum: ["unpaid", "partial", "paid", "cancelled"] }).notNull().default("unpaid"),
    journalEntryId: text("journal_entry_id"),
    // Who actually recorded this purchase (the outlet staffer who ran "Belanja Supplier" — see
    // recordSupplierPurchase in lib/inventory/purchasing.ts) — added 2026-09-13 for the same
    // audit-trail reason as expenses.staffUserId. Nullable: rows created before this column
    // existed have no creator on file and just show as "-" in the UI.
    staffUserId: text("staff_user_id").references(() => staffUsers.id),
    ...timestamps,
  },
  (t) => [index("purchase_invoices_outlet_status_idx").on(t.outletId, t.status)]
);

// Per-product line items for a purchase invoice — the canonical "what's actually in this
// invoice" record, added for the View/Edit/Delete feature (see
// lib/inventory/purchase-invoice-correction.ts). Before this, a Belanja Supplier invoice's
// composition could only be reverse-engineered indirectly from stockMovements rows sharing its
// id as refOrderId — workable for the stock/cost-replay math (which still uses that), but fragile
// and indirect for a UI that needs to show/edit "which products, what qty, what price" directly.
// A formal PO-received invoice (receivePurchaseOrder) populates this too, even though
// purchaseOrderItems already exists — that table is keyed to the PO (which can span several
// partial-delivery invoices), not to any one invoice, so it can't answer "what did THIS invoice
// cover" on its own.
// Nullable/absent for any invoice created before this table existed — View/Edit/Delete degrade
// gracefully for those (see the doc comment on reverseInvoiceEffects), never crash.
export const purchaseInvoiceItems = pgTable(
  "purchase_invoice_items",
  {
    id: id(),
    purchaseInvoiceId: text("purchase_invoice_id").notNull().references(() => purchaseInvoices.id),
    productId: text("product_id").notNull().references(() => products.id),
    qty: integer("qty").notNull(),
    /** Price paid to the supplier per unit, before landed-cost proration — matches SupplierPurchaseItemInput.unitCost / purchaseOrderItems.unitCost. */
    unitCost: doublePrecision("unit_cost").notNull(),
    /** unitCost + this line's prorated share of transport/parking/other incidental costs — what actually got blended into products.costPrice. Equals unitCost for a formal PO receipt (no incidental-cost proration there). */
    landedUnitCost: doublePrecision("landed_unit_cost").notNull(),
    ...timestamps,
  },
  (t) => [index("purchase_invoice_items_invoice_idx").on(t.purchaseInvoiceId)]
);

export const purchasePayments = pgTable("purchase_payments", {
  id: id(),
  purchaseInvoiceId: text("purchase_invoice_id").notNull().references(() => purchaseInvoices.id),
  amount: doublePrecision("amount").notNull(),
  method: text("method").notNull(),
  cashBankAccountId: text("cash_bank_account_id").notNull().references(() => cashBankAccounts.id),
  paidAt: text("paid_at").notNull().$defaultFn(nowIso),
  journalEntryId: text("journal_entry_id"),
  staffUserId: text("staff_user_id").references(() => staffUsers.id),
});

export const purchaseReturns = pgTable("purchase_returns", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  purchaseInvoiceId: text("purchase_invoice_id").references(() => purchaseInvoices.id),
  supplierId: text("supplier_id").notNull().references(() => suppliers.id),
  productId: text("product_id").notNull().references(() => products.id),
  qty: integer("qty").notNull(),
  unitCost: doublePrecision("unit_cost").notNull(),
  reason: text("reason"),
  journalEntryId: text("journal_entry_id"),
  returnDate: text("return_date").notNull().$defaultFn(nowIso),
});

export const warehouses = pgTable("warehouses", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  name: text("name").notNull(),
  isDefault: boolean("is_default").notNull().default(true),
  ...timestamps,
});

export const stockOpnames = pgTable("stock_opnames", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  warehouseId: text("warehouse_id").references(() => warehouses.id),
  opnameDate: text("opname_date").notNull().$defaultFn(nowIso),
  staffUserId: text("staff_user_id").references(() => staffUsers.id),
  status: text("status", { enum: ["draft", "completed"] }).notNull().default("draft"),
  notes: text("notes"),
});

export const stockOpnameItems = pgTable("stock_opname_items", {
  id: id(),
  stockOpnameId: text("stock_opname_id").notNull().references(() => stockOpnames.id),
  productId: text("product_id").notNull().references(() => products.id),
  systemQty: integer("system_qty").notNull(),
  actualQty: integer("actual_qty").notNull(),
  differenceQty: integer("difference_qty").notNull(),
  note: text("note"),
});

/** ================= RECIPE / BOM ================= */

export const recipes = pgTable("recipes", {
  id: id(),
  productId: text("product_id").notNull().references(() => products.id),
  name: text("name").notNull(),
  yieldQty: integer("yield_qty").notNull().default(1),
  notes: text("notes"),
});

export const recipeIngredients = pgTable("recipe_ingredients", {
  id: id(),
  recipeId: text("recipe_id").notNull().references(() => recipes.id),
  ingredientProductId: text("ingredient_product_id").notNull().references(() => products.id),
  qtyPerYield: doublePrecision("qty_per_yield").notNull(),
  unit: text("unit").notNull().default("pcs"),
});

/** ================= MEMBERSHIP / LOYALTY / VOUCHERS ================= */

export const membershipTiers = pgTable("membership_tiers", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  name: text("name").notNull(),
  minSpending: doublePrecision("min_spending").notNull().default(0),
  feeAmount: doublePrecision("fee_amount").notNull().default(0),
  pointMultiplier: doublePrecision("point_multiplier").notNull().default(1),
  discountPercent: doublePrecision("discount_percent").notNull().default(0),
  /**
   * Nilai/keuntungan member yang DITULIS BEBAS oleh merchant, satu baris per keuntungan
   * ("Gratis 1 jam tiap ulang tahun", "Kopi gratis tiap main 3 jam"). Kolomnya sudah lama ada di
   * tabel tapi tidak pernah muncul di layar mana pun — sekarang ditampilkan di tab Membership
   * Tier, di panel penjualan keanggotaan, dan di detail customer.
   *
   * Sengaja teks bebas, bukan daftar pilihan: tiap outlet punya bentuk keuntungan sendiri, dan
   * memaksa mereka memilih dari daftar tetap akan membuang justru yang paling membedakan mereka.
   * Yang BERLAKU OTOMATIS di sistem hanya tiga kolom terstruktur di bawah + discountPercent;
   * sisanya di kolom ini adalah janji yang diberikan kasir secara manual, dan layarnya menyebut
   * perbedaan itu dengan jelas supaya tidak ada yang mengira sistem memotongnya sendiri.
   */
  benefits: text("benefits"),
  /**
   * Masa berlaku keanggotaan berbayar dalam hari; 0 = seumur hidup.
   *
   * Sebelumnya tidak ada sama sekali, sehingga keanggotaan berbayar otomatis abadi — sekali
   * bayar, diskonnya berlaku selamanya dan tidak ada alasan bagi member untuk memperpanjang.
   * Itu membuat "iuran keanggotaan" tidak bisa jadi pendapatan berulang.
   */
  validityDays: integer("validity_days").notNull().default(0),
  /** Bonus menit main gratis yang dijanjikan tier ini — diberikan kasir saat membuka sesi, bukan dipotong otomatis. */
  freePlayMinutes: integer("free_play_minutes").notNull().default(0),
  /** Nilai F&B gratis (Rp) yang dijanjikan tier ini — diberikan kasir sebagai diskon item, bukan dipotong otomatis. */
  freeFnbAmount: doublePrecision("free_fnb_amount").notNull().default(0),
  sortOrder: integer("sort_order").notNull().default(0),
  ...timestamps,
});

export const membershipPayments = pgTable("membership_payments", {
  id: id(),
  paymentNumber: text("payment_number").notNull().unique(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  customerId: text("customer_id").notNull().references(() => customers.id),
  membershipTierId: text("membership_tier_id").notNull().references(() => membershipTiers.id),
  amount: doublePrecision("amount").notNull(),
  paymentMethod: text("payment_method").notNull(),
  feeAmount: doublePrecision("fee_amount").notNull().default(0),
  cashBankAccountId: text("cash_bank_account_id").references(() => cashBankAccounts.id),
  status: text("status", { enum: ["posted", "void"] }).notNull().default("posted"),
  staffUserId: text("staff_user_id").references(() => staffUsers.id),
  shiftId: text("shift_id"),
  journalEntryId: text("journal_entry_id"),
  voidedBy: text("voided_by").references(() => staffUsers.id),
  voidedAt: text("voided_at"),
  voidReason: text("void_reason"),
  ...timestamps,
});

export const loyaltyTransactions = pgTable("loyalty_transactions", {
  id: id(),
  customerId: text("customer_id").notNull().references(() => customers.id),
  type: text("type", { enum: ["earn", "redeem", "adjust", "expire"] }).notNull(),
  points: doublePrecision("points").notNull(),
  note: text("note"),
  refOrderId: text("ref_order_id"),
  ...timestamps,
});

export const loyaltyPlayPointRates = pgTable(
  "loyalty_play_point_rates",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    consoleType: text("console_type", { enum: ["ps2", "ps3", "ps4", "ps4_pro", "ps5", "ps5_slim", "ps6", "wii", "xbox", "driving_simulator", "pc"] }).notNull(),
    pointsPerSession: doublePrecision("points_per_session").notNull().default(0),
    ...timestamps,
  },
  (t) => [uniqueIndex("loyalty_play_point_rates_outlet_console_idx").on(t.outletId, t.consoleType)]
);

export const vouchers = pgTable("vouchers", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  code: text("code").notNull().unique(),
  type: text("type", { enum: ["percent", "amount"] }).notNull(),
  value: doublePrecision("value").notNull(),
  minPurchase: doublePrecision("min_purchase").notNull().default(0),
  maxDiscount: doublePrecision("max_discount"),
  validFrom: text("valid_from"),
  validUntil: text("valid_until"),
  usageLimit: integer("usage_limit"),
  usedCount: integer("used_count").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  customerId: text("customer_id").references(() => customers.id),
  ...timestamps,
});

export const loyaltyRewards = pgTable("loyalty_rewards", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  name: text("name").notNull(),
  type: text("type", { enum: ["partner_brand", "play_discount"] }).notNull(),
  pointsCost: doublePrecision("points_cost").notNull(),
  partnerBrandName: text("partner_brand_name"),
  description: text("description"),
  discountType: text("discount_type", { enum: ["percent", "amount"] }),
  discountValue: doublePrecision("discount_value"),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  ...timestamps,
});

export const loyaltyRedemptions = pgTable("loyalty_redemptions", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  customerId: text("customer_id").notNull().references(() => customers.id),
  rewardId: text("reward_id").notNull().references(() => loyaltyRewards.id),
  pointsSpent: doublePrecision("points_spent").notNull(),
  code: text("code").notNull().unique(),
  voucherId: text("voucher_id").references(() => vouchers.id),
  status: text("status", { enum: ["issued", "used", "cancelled"] }).notNull().default("issued"),
  usedAt: text("used_at"),
  staffUserId: text("staff_user_id").references(() => staffUsers.id),
  ...timestamps,
});

/** ================= BOOKING / RESERVATION ================= */

export const bookings = pgTable("bookings", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  bookingCode: text("booking_code").unique(),
  rentalUnitId: text("rental_unit_id").references(() => rentalUnits.id),
  consoleType: text("console_type"),
  customerId: text("customer_id").references(() => customers.id),
  customerName: text("customer_name"),
  phone: text("phone"),
  scheduledStart: text("scheduled_start").notNull(),
  scheduledEnd: text("scheduled_end").notNull(),
  status: text("status", {
    enum: ["pending", "confirmed", "checked_in", "completed", "cancelled", "no_show", "expired", "waitlisted"],
  })
    .notNull()
    .default("pending"),
  source: text("source", { enum: ["kasir", "online", "whatsapp"] }).notNull().default("kasir"),
  dpAmount: doublePrecision("dp_amount").notNull().default(0),
  dpPaid: boolean("dp_paid").notNull().default(false),
  notes: text("notes"),
  cancelReason: text("cancel_reason"),
  waitlistPosition: integer("waitlist_position"),
  rentalSessionId: text("rental_session_id"),
  transferredFromUnitId: text("transferred_from_unit_id"),
  staffUserId: text("staff_user_id").references(() => staffUsers.id),
  confirmedAt: text("confirmed_at"),
  checkedInAt: text("checked_in_at"),
  cancelledAt: text("cancelled_at"),
  noShowAt: text("no_show_at"),
  expiredAt: text("expired_at"),
  ...timestamps,
},
  (t) => [index("bookings_outlet_status_idx").on(t.outletId, t.status)]
);

export const bookingNotifications = pgTable("booking_notifications", {
  id: id(),
  bookingId: text("booking_id").references(() => bookings.id),
  homeRentalRentalId: text("home_rental_rental_id").references(() => homeRentalRentals.id),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  type: text("type", {
    enum: [
      "reminder_h24", "reminder_h2", "reminder_15m", "confirmation", "reschedule", "cancellation", "waitlist_available", "no_show", "session_time_warning",
      "hr_reminder_h24", "hr_reminder_h2", "hr_return_h24", "hr_due_now", "hr_overdue", "hr_booking_confirmation",
    ],
  }).notNull(),
  channel: text("channel", { enum: ["whatsapp"] }).notNull().default("whatsapp"),
  phone: text("phone"),
  message: text("message").notNull(),
  status: text("status", { enum: ["pending", "sent", "failed"] }).notNull().default("pending"),
  scheduledFor: text("scheduled_for"),
  sentAt: text("sent_at"),
  error: text("error"),
  ...timestamps,
});

/** ================= DYNAMIC PRICING RULES ================= */

export const pricingRules = pgTable("pricing_rules", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  name: text("name").notNull(),
  consoleType: text("console_type").notNull().default("any"),
  daysOfWeek: text("days_of_week").notNull(),
  startTime: text("start_time").notNull(),
  endTime: text("end_time").notNull(),
  rateType: text("rate_type", { enum: ["multiplier", "fixed"] }).notNull(),
  rateValue: doublePrecision("rate_value").notNull(),
  priority: integer("priority").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  ...timestamps,
});

/** ================= SHIFT & CASHIER ================= */

export const shifts = pgTable("shifts", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  staffUserId: text("staff_user_id").notNull().references(() => staffUsers.id),
  openedAt: text("opened_at").notNull().$defaultFn(nowIso),
  closedAt: text("closed_at"),
  openingCash: doublePrecision("opening_cash").notNull().default(0),
  expectedCash: doublePrecision("expected_cash"),
  actualCash: doublePrecision("actual_cash"),
  variance: doublePrecision("variance"),
  nonCashVarianceTotal: doublePrecision("non_cash_variance_total"),
  status: text("status", { enum: ["open", "closed"] }).notNull().default("open"),
  notes: text("notes"),
  // JSON-encoded array of { code, label, severity } from computeShiftRiskFlags (see
  // lib/shift/fraud-detection.ts) — snapshotted once at close time so the shift's history view
  // never has to recompute (and can't silently change) why it was flagged. Null/empty = clean close.
  riskFlags: text("risk_flags"),
  // Hand-over controls (migrasi 0018):
  // closingFloat — cash deliberately LEFT in the drawer for the next shift (the rest goes to the
  //   owner/safe). The next shift's opening cash is checked against it.
  // expectedOpeningCash / openingNote — what the previous shift left, and the cashier's reason when
  //   their counted opening cash differs (flagged at close as opening_mismatch).
  // closedBy / closeNote — who actually closed the shift (a supervisor closing someone else's shift
  //   must give a reason; flagged as closed_by_other).
  closingFloat: doublePrecision("closing_float"),
  expectedOpeningCash: doublePrecision("expected_opening_cash"),
  openingNote: text("opening_note"),
  closedBy: text("closed_by"),
  closeNote: text("close_note"),
});

export const shiftCashCounts = pgTable("shift_cash_counts", {
  id: id(),
  shiftId: text("shift_id").notNull().references(() => shifts.id),
  denomination: integer("denomination").notNull(),
  qty: integer("qty").notNull().default(0),
  subtotal: doublePrecision("subtotal").notNull().default(0),
});

export const shiftBalanceChecks = pgTable("shift_balance_checks", {
  id: id(),
  shiftId: text("shift_id").notNull().references(() => shifts.id),
  channelKey: text("channel_key").notNull(),
  label: text("label").notNull(),
  cashBankAccountId: text("cash_bank_account_id").references(() => cashBankAccounts.id),
  expectedBalance: doublePrecision("expected_balance").notNull().default(0),
  actualBalance: doublePrecision("actual_balance").notNull().default(0),
  variance: doublePrecision("variance").notNull().default(0),
});

/** ================= APPROVALS & AUDIT ================= */

export const approvalRequests = pgTable("approval_requests", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  type: text("type", { enum: ["void_order", "void_item", "refund", "discount_override", "cancel_session", "shift_close_review", "cash_transfer"] }).notNull(),
  refType: text("ref_type").notNull(),
  refId: text("ref_id").notNull(),
  requestedBy: text("requested_by").references(() => staffUsers.id),
  reason: text("reason"),
  status: text("status", { enum: ["pending", "approved", "rejected"] }).notNull().default("pending"),
  reviewedBy: text("reviewed_by").references(() => staffUsers.id),
  reviewedAt: text("reviewed_at"),
  reviewNote: text("review_note"),
  ...timestamps,
},
  (t) => [index("approval_requests_outlet_status_idx").on(t.outletId, t.status)]
);

export const auditLogs = pgTable("audit_logs", {
  id: id(),
  outletId: text("outlet_id").references(() => outlets.id),
  staffUserId: text("staff_user_id").references(() => staffUsers.id),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id"),
  beforeData: text("before_data"),
  afterData: text("after_data"),
  ...timestamps,
});

/** ---------------- FEATURE FLAGS ---------------- */

export const featureFlags = pgTable(
  "feature_flags",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    key: text("key").notNull(),
    parentKey: text("parent_key"),
    label: text("label").notNull(),
    description: text("description"),
    enabled: boolean("enabled").notNull().default(false),
    enabledBy: text("enabled_by").references(() => staffUsers.id),
    enabledAt: text("enabled_at"),
    updatedBy: text("updated_by").references(() => staffUsers.id),
    ...timestamps,
  },
  (t) => [uniqueIndex("feature_flags_outlet_key_idx").on(t.outletId, t.key)]
);

/** ---------------- HELP CENTER CONTENT OVERRIDES ---------------- */
// Per-outlet edits to the built-in Help & Guide content (src/lib/help/content.ts holds the
// shipped default HELP_CATEGORIES — this table only stores what a Superuser has customized on
// top of that). One row per (outlet, category) actually edited; a category with no row here just
// renders the default as-is. contentJson is a JSON-serialized Partial<HelpCategory> covering only
// the fields a Superuser can edit (label, navHint, summary, roles, steps, notes, subsections) —
// `id`/`group` deliberately stay fixed by the static definition so the sidebar's grouping/order
// can never break from an edit. See src/lib/help/overrides.ts for the merge logic, and
// src/app/api/help-content/ for the read/write routes (write is Superuser-role-only).
export const helpContentOverrides = pgTable(
  "help_content_overrides",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    categoryId: text("category_id").notNull(),
    contentJson: text("content_json").notNull(),
    updatedBy: text("updated_by").references(() => staffUsers.id),
    ...timestamps,
  },
  (t) => [uniqueIndex("help_content_overrides_outlet_category_idx").on(t.outletId, t.categoryId)]
);

/** ---------------- HOME RENTAL (Sewa Dibawa Pulang) ---------------- */

export const homeRentalProducts = pgTable("home_rental_products", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  name: text("name").notNull(),
  type: text("type", { enum: ["ps3", "ps4", "ps5", "playbook", "tv32", "tv40", "tv43", "accessory"] }).notNull(),
  dailyRate: doublePrecision("daily_rate").notNull().default(0),
  weekendRate: doublePrecision("weekend_rate"),
  overnightRate: doublePrecision("overnight_rate"),
  weeklyRate: doublePrecision("weekly_rate"),
  extraDayRate: doublePrecision("extra_day_rate"),
  deliveryFee: doublePrecision("delivery_fee").notNull().default(0),
  pickupFee: doublePrecision("pickup_fee").notNull().default(0),
  defaultDepositAmount: doublePrecision("default_deposit_amount").notNull().default(0),
  description: text("description"),
  imageUrl: text("image_url"),
  isActive: boolean("is_active").notNull().default(true),
  ...timestamps,
});

export const homeRentalAssets = pgTable(
  "home_rental_assets",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    productId: text("product_id").notNull().references(() => homeRentalProducts.id),
    assetCode: text("asset_code").notNull(),
    serialNumber: text("serial_number"),
    model: text("model"),
    purchaseCost: doublePrecision("purchase_cost").notNull().default(0),
    currentValue: doublePrecision("current_value").notNull().default(0),
    condition: text("condition", { enum: ["excellent", "good", "fair", "poor"] }).notNull().default("good"),
    location: text("location"),
    status: text("status", {
      enum: [
        "available", "reserved", "preparing", "rented_out", "out_for_delivery",
        "returning", "inspection", "damaged", "missing", "repair", "retired",
      ],
    }).notNull().default("available"),
    note: text("note"),
    fixedAssetId: text("fixed_asset_id").references(() => fixedAssets.id),
    isActive: boolean("is_active").notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex("home_rental_assets_outlet_code_idx").on(t.outletId, t.assetCode)]
);

export const homeRentalPackages = pgTable("home_rental_packages", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  name: text("name").notNull(),
  dailyRate: doublePrecision("daily_rate").notNull().default(0),
  weekendRate: doublePrecision("weekend_rate"),
  overnightRate: doublePrecision("overnight_rate"),
  weeklyRate: doublePrecision("weekly_rate"),
  extraDayRate: doublePrecision("extra_day_rate"),
  deliveryFee: doublePrecision("delivery_fee").notNull().default(0),
  pickupFee: doublePrecision("pickup_fee").notNull().default(0),
  defaultDepositAmount: doublePrecision("default_deposit_amount").notNull().default(0),
  description: text("description"),
  isActive: boolean("is_active").notNull().default(true),
  ...timestamps,
});

export const homeRentalPackageItems = pgTable("home_rental_package_items", {
  id: id(),
  packageId: text("package_id").notNull().references(() => homeRentalPackages.id),
  productId: text("product_id").notNull().references(() => homeRentalProducts.id),
  quantity: integer("quantity").notNull().default(1),
});

export const homeRentalRentals = pgTable("home_rental_rentals", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  rentalCode: text("rental_code").notNull().unique(),
  customerId: text("customer_id").references(() => customers.id),
  customerName: text("customer_name"),
  phone: text("phone"),
  address: text("address"),
  packageId: text("package_id").references(() => homeRentalPackages.id),
  productId: text("product_id").references(() => homeRentalProducts.id),
  scheduledStart: text("scheduled_start").notNull(),
  scheduledEnd: text("scheduled_end").notNull(),
  pickedUpAt: text("picked_up_at"),
  returnedAt: text("returned_at"),
  status: text("status", {
    enum: ["booked", "active", "returned", "cancelled", "no_show"],
  }).notNull().default("booked"),
  rentalFee: doublePrecision("rental_fee").notNull().default(0),
  deliveryFee: doublePrecision("delivery_fee").notNull().default(0),
  pickupFee: doublePrecision("pickup_fee").notNull().default(0),
  lateFee: doublePrecision("late_fee").notNull().default(0),
  discountAmount: doublePrecision("discount_amount").notNull().default(0),
  totalAmount: doublePrecision("total_amount").notNull().default(0),
  paidAmount: doublePrecision("paid_amount").notNull().default(0),
  paymentMethod: text("payment_method"),
  depositAmount: doublePrecision("deposit_amount").notNull().default(0),
  depositStatus: text("deposit_status", { enum: ["none", "held", "released", "partially_deducted", "forfeited"] }).notNull().default("none"),
  depositPaymentMethod: text("deposit_payment_method"),
  depositJournalEntryId: text("deposit_journal_entry_id"),
  revenueJournalEntryId: text("revenue_journal_entry_id"),
  deliveryMethod: text("delivery_method", { enum: ["pickup_by_customer", "delivery"] }).notNull().default("pickup_by_customer"),
  deliveryAddress: text("delivery_address"),
  distanceKm: doublePrecision("distance_km"),
  damageFee: doublePrecision("damage_fee").notNull().default(0),
  damageNote: text("damage_note"),
  damageFeePaymentMethod: text("damage_fee_payment_method"),
  notes: text("notes"),
  staffUserId: text("staff_user_id").references(() => staffUsers.id),
  shiftId: text("shift_id"),
  returnShiftId: text("return_shift_id"),
  lateFeePaymentMethod: text("late_fee_payment_method"),
  cancelledAt: text("cancelled_at"),
  cancelReason: text("cancel_reason"),
  approvalStatus: text("approval_status", { enum: ["not_required", "pending", "approved", "rejected"] }).notNull().default("not_required"),
  approvedBy: text("approved_by").references(() => staffUsers.id),
  approvedAt: text("approved_at"),
  approvalNote: text("approval_note"),
  customerIdentityNumber: text("customer_identity_number"),
  customerIdentityImageUrl: text("customer_identity_image_url"),
  studentIdNumber: text("student_id_number"),
  studentIdImageUrl: text("student_id_image_url"),
  parentName: text("parent_name"),
  parentIdentityNumber: text("parent_identity_number"),
  parentIdentityImageUrl: text("parent_identity_image_url"),
  verifiedKtp: boolean("verified_ktp").notNull().default(false),
  verifiedStudentId: boolean("verified_student_id").notNull().default(false),
  verifiedParentId: boolean("verified_parent_id").notNull().default(false),
  verifiedGetContact: boolean("verified_get_contact").notNull().default(false),
  getContactResultName: text("get_contact_result_name"),
  verificationNote: text("verification_note"),
  verifiedBy: text("verified_by").references(() => staffUsers.id),
  verifiedAt: text("verified_at"),
  returnChecklistOk: boolean("return_checklist_ok").notNull().default(false),
  returnRating: integer("return_rating"),
  returnRatingNote: text("return_rating_note"),
  returnedBy: text("returned_by").references(() => staffUsers.id),
  ...timestamps,
});

export const homeRentalRentalItems = pgTable("home_rental_rental_items", {
  id: id(),
  rentalId: text("rental_id").notNull().references(() => homeRentalRentals.id),
  name: text("name").notNull(),
  quantity: integer("quantity").notNull().default(1),
  note: text("note"),
  conditionOk: boolean("condition_ok").notNull().default(true),
  conditionNote: text("condition_note"),
  photoUrl: text("photo_url"),
  ...timestamps,
});

export const homeRentalRentalAssets = pgTable("home_rental_rental_assets", {
  id: id(),
  rentalId: text("rental_id").notNull().references(() => homeRentalRentals.id),
  assetId: text("asset_id").notNull().references(() => homeRentalAssets.id),
  scannedOutAt: text("scanned_out_at"),
  scannedInAt: text("scanned_in_at"),
});

export const homeRentalCustomerRisk = pgTable(
  "home_rental_customer_risk",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    phone: text("phone").notNull(),
    customerId: text("customer_id").references(() => customers.id),
    customerName: text("customer_name"),
    identityType: text("identity_type", { enum: ["ktp", "sim", "passport", "other"] }),
    identityNumber: text("identity_number"),
    address: text("address"),
    idPhotoUrl: text("id_photo_url"),
    selfieWithIdUrl: text("selfie_with_id_url"),
    waVerified: boolean("wa_verified").notNull().default(false),
    addressVerified: boolean("address_verified").notNull().default(false),
    depositRefused: boolean("deposit_refused").notNull().default(false),
    manualAdjustment: doublePrecision("manual_adjustment").notNull().default(0),
    manualAdjustmentNote: text("manual_adjustment_note"),
    emergencyContactName: text("emergency_contact_name"),
    emergencyContactPhone: text("emergency_contact_phone"),
    verificationStatus: text("verification_status", { enum: ["unverified", "verified", "flagged", "fraudulent"] }).notNull().default("unverified"),
    identityRefused: boolean("identity_refused").notNull().default(false),
    riskScore: integer("risk_score").notNull().default(0),
    riskCategory: text("risk_category", { enum: ["aman", "perhatian", "risiko", "tolak"] }).notNull().default("risiko"),
    riskLevel: text("risk_level", { enum: ["low", "medium", "high"] }).notNull().default("low"),
    totalRentals: integer("total_rentals").notNull().default(0),
    lateReturnCount: integer("late_return_count").notNull().default(0),
    noShowCount: integer("no_show_count").notNull().default(0),
    cancellationCount: integer("cancellation_count").notNull().default(0),
    damagedAssetCount: integer("damaged_asset_count").notNull().default(0),
    missingAssetCount: integer("missing_asset_count").notNull().default(0),
    outstandingAmount: doublePrecision("outstanding_amount").notNull().default(0),
    isBlacklisted: boolean("is_blacklisted").notNull().default(false),
    blacklistReason: text("blacklist_reason"),
    blacklistedBy: text("blacklisted_by").references(() => staffUsers.id),
    blacklistedAt: text("blacklisted_at"),
    notes: text("notes"),
    lastAssessmentRating: integer("last_assessment_rating"),
    lastAssessmentChecklistOk: boolean("last_assessment_checklist_ok"),
    lastAssessmentNote: text("last_assessment_note"),
    lastAssessmentAt: text("last_assessment_at"),
    lastAssessmentRentalId: text("last_assessment_rental_id").references(() => homeRentalRentals.id),
    lastComputedAt: text("last_computed_at"),
    updatedBy: text("updated_by").references(() => staffUsers.id),
    ...timestamps,
  },
  (t) => [uniqueIndex("home_rental_customer_risk_outlet_phone_idx").on(t.outletId, t.phone)]
);

export const homeRentalPolicyRules = pgTable(
  "home_rental_policy_rules",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    category: text("category", {
      enum: ["risk_weight", "deposit_loyalty_tier", "late_fee_tier", "delivery_distance_tier", "damage_rule", "checklist_item", "printed_rule"],
    }).notNull(),
    key: text("key"),
    productType: text("product_type", { enum: ["ps3", "ps4", "ps5", "playbook", "tv32", "tv40", "tv43", "accessory", "any"] }),
    label: text("label").notNull(),
    numericValue: doublePrecision("numeric_value").notNull().default(0),
    threshold: doublePrecision("threshold"),
    chargeFullDay: boolean("charge_full_day").notNull().default(false),
    note: text("note"),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    ...timestamps,
  },
  (t) => [index("home_rental_policy_rules_outlet_cat_idx").on(t.outletId, t.category)]
);

/** ================= NEXBILL PLATFORM BILLING ================= */

export const platformAdmins = pgTable("platform_admins", {
  id: id(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  ...timestamps,
});

export const subscriptionPlans = pgTable("subscription_plans", {
  id: id(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  priceOriginal: doublePrecision("price_original").notNull(),
  priceCurrent: doublePrecision("price_current").notNull(),
  includedConsoles: integer("included_consoles").notNull().default(10),
  extraConsolePrice: doublePrecision("extra_console_price").notNull().default(20000),
  smartPlugPrice: doublePrecision("smart_plug_price").notNull().default(275000),
  setupServicePrice: doublePrecision("setup_service_price").notNull().default(125000),
  aiAddonPriceMonthly: doublePrecision("ai_addon_price_monthly").notNull().default(149000),
  unlimitedEntitlement: boolean("unlimited_entitlement").notNull().default(false),
  // Struktur harga 2026-10 (lihat lib/subscription/pricing.ts): "starter" = per unit (priceCurrent
  // per unit/bulan, minimal minUnits unit), fitur operasional saja; "pro" = flat per outlet
  // (priceCurrent per outlet/bulan), semua fitur. annualMonthsCharged = bulan yang ditagih untuk
  // siklus tahunan (12 bulan aktif). multiOutletDiscountPct = diskon outlet Pro ke-2 dst di grup.
  tier: text("tier", { enum: ["starter", "pro"] }).notNull().default("pro"),
  pricingModel: text("pricing_model", { enum: ["per_unit", "flat"] }).notNull().default("flat"),
  minUnits: integer("min_units").notNull().default(1),
  annualMonthsCharged: integer("annual_months_charged").notNull().default(10),
  multiOutletDiscountPct: integer("multi_outlet_discount_pct").notNull().default(20),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  ...timestamps,
});

export const marketRiskCurrencies = pgTable("market_risk_currencies", {
  id: id(),
  code: text("code").notNull().unique(),
  label: text("label").notNull(),
  langCode: text("lang_code"),
  apiRateIdrPerUnit: doublePrecision("api_rate_idr_per_unit"),
  manualRateIdrPerUnit: doublePrecision("manual_rate_idr_per_unit"),
  markupPercent: doublePrecision("markup_percent").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  lastFetchedAt: text("last_fetched_at"),
  updatedBy: text("updated_by").references(() => platformAdmins.id),
  ...timestamps,
});

export const platformProducts = pgTable("platform_products", {
  id: id(),
  // "other_product" added 2026-09-13 for the standalone "Toko" tab (see checkoutProductOrder in
  // lib/subscription/service.ts) — generic physical merchandise NEXBILL sells to outlets beyond
  // just Smart Plug hardware, e.g. printer paper rolls, RFID cards, branded merchandise. Mirrors
  // the naming already used on platformPurchases.category (the internal COGS/purchase-cost
  // tracking table), which already anticipated this category before the sellable catalog did.
  category: text("category", { enum: ["smart_plug", "installation_service", "extra_console", "other_product"] }).notNull(),
  name: text("name").notNull(),
  description: text("description"),
  price: doublePrecision("price").notNull(),
  imageUrl: text("image_url"),
  weightGrams: integer("weight_grams").notNull().default(200),
  lengthCm: doublePrecision("length_cm"),
  widthCm: doublePrecision("width_cm"),
  heightCm: doublePrecision("height_cm"),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  ...timestamps,
});

export const affiliateProducts = pgTable("affiliate_products", {
  id: id(),
  title: text("title").notNull(),
  description: text("description"),
  imageUrl: text("image_url"),
  shopeeUrl: text("shopee_url").notNull(),
  priceLabel: text("price_label"),
  category: text("category"),
  /*
   * Terjemahan judul/deskripsi/kategori ke lima bahasa lain, dibuat otomatis saat produk disimpan
   * (lihat lib/affiliate/translate-product.ts). Bentuknya:
   *   { "en": { title, description, category }, "ms": {...}, "th": {...}, "fil": {...}, "vi": {...} }
   *
   * Bahasa Indonesia TIDAK disimpan di sini — kolom title/description/category di atas adalah
   * sumber aslinya, dan itu juga yang dipakai sebagai cadangan kalau terjemahan belum ada atau
   * gagal dibuat. Dengan begitu produk yang baru ditambahkan tetap tampil utuh meski penerjemahan
   * sedang bermasalah; yang hilang hanya kenyamanan, bukan datanya.
   *
   * Disimpan sebagai teks JSON, bukan tabel terpisah: isinya selalu dibaca bersamaan dengan
   * produknya, tidak pernah dicari atau difilter per bahasa, dan jumlah produknya puluhan — tabel
   * relasi di sini hanya menambah join tanpa memberi apa pun.
   */
  translationsJson: text("translations_json"),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  updatedBy: text("updated_by").references(() => platformAdmins.id),
  ...timestamps,
});

export const billingGroups = pgTable("billing_groups", {
  id: id(),
  ownerStaffUserId: text("owner_staff_user_id").notNull().references(() => staffUsers.id),
  name: text("name").notNull(),
  // Shared prepaid balance for the whole group — see subscriptions.depositBalance's doc comment
  // for why a grouped outlet's deposit lives here instead of on its own subscription row.
  depositBalance: doublePrecision("deposit_balance").notNull().default(0),
  ...timestamps,
});

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    status: text("status", {
      // "free_forever": platform-admin-granted lifetime free access for an outlet/merchant — see
      // grantFreeForever()/revokeFreeForever() in lib/subscription/service.ts. Deliberately its own
      // status rather than repurposing "active" with a fake plan/far-future date: every sweep in
      // that file that could touch billing (sweepGenerateRenewalInvoices, sweepGraceAndSuspend,
      // ensureRenewalInvoiceExists) keys off status === "active" specifically, so a distinct status
      // guarantees this subscription is structurally unreachable by any of them, not just
      // incidentally skipped because planId/currentPeriodEnd happen to be null right now.
      enum: ["trial", "trial_expired", "pending_payment", "active", "grace", "suspended", "cancelled", "free_forever"],
    })
      .notNull()
      .default("trial"),
    planId: text("plan_id").references(() => subscriptionPlans.id),
    billingGroupId: text("billing_group_id").references(() => billingGroups.id),
    trialStartedAt: text("trial_started_at").notNull().$defaultFn(nowIso),
    trialEndsAt: text("trial_ends_at").notNull(),
    trialAllowedUnitId: text("trial_allowed_unit_id").references(() => rentalUnits.id),
    aiAddonActive: boolean("ai_addon_active").notNull().default(false),
    aiAddonPeriodEnd: text("ai_addon_period_end"),
    androidTvUnitCount: integer("android_tv_unit_count").notNull().default(0),
    nonAndroidTvUnitCount: integer("non_android_tv_unit_count").notNull().default(0),
    smartPlugRequiredQty: integer("smart_plug_required_qty").notNull().default(0),
    smartPlugOwnedQty: integer("smart_plug_owned_qty").notNull().default(0),
    currentPeriodStart: text("current_period_start"),
    currentPeriodEnd: text("current_period_end"),
    graceUntil: text("grace_until"),
    hasUnlimitedEntitlement: boolean("has_unlimited_entitlement").notNull().default(false),
    entitlementGrantedAt: text("entitlement_granted_at"),
    cancelledAt: text("cancelled_at"),
    cancelReason: text("cancel_reason"),
    // "Saldo Deposit" — a prepaid balance an outlet can top up (see subscriptionDepositMutations
    // below) and that's auto-applied against the NEXT renewal/group_renewal invoice as soon as it's
    // generated (see applyDepositToInvoice in lib/subscription/service.ts), same idea as Accurate.id's
    // billing deposit. Lives here for a standalone outlet; a grouped outlet (billingGroupId set)
    // uses billingGroups.depositBalance instead, since a group is billed — and should therefore be
    // topped up/spent — as one combined entity, not per member outlet.
    depositBalance: doublePrecision("deposit_balance").notNull().default(0),
    // Struktur harga 2026-10: siklus tagihan + kuota unit yang dibayar (paket Starter per unit).
    // next* = pilihan untuk perpanjangan berikutnya (turun paket/kurangi kuota/ganti siklus berlaku
    // di periode berikutnya; naik paket langsung lewat tagihan prorata).
    billingCycle: text("billing_cycle", { enum: ["monthly", "annual"] }).notNull().default("monthly"),
    planUnits: integer("plan_units").notNull().default(0),
    nextPlanId: text("next_plan_id").references(() => subscriptionPlans.id),
    nextBillingCycle: text("next_billing_cycle", { enum: ["monthly", "annual"] }),
    nextPlanUnits: integer("next_plan_units"),
    ...timestamps,
  },
  (t) => [uniqueIndex("subscriptions_outlet_idx").on(t.outletId)]
);

export const subscriptionInvoices = pgTable("subscription_invoices", {
  id: id(),
  invoiceNumber: text("invoice_number").notNull().unique(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  subscriptionId: text("subscription_id").notNull().references(() => subscriptions.id),
  billingGroupId: text("billing_group_id").references(() => billingGroups.id),
  // "product_order" added 2026-09-13 — the standalone "Toko" tab's checkout (checkoutProductOrder
  // in lib/subscription/service.ts). Deliberately a SEPARATE type from "cart_order": cart_order
  // always bundles a mandatory subscription-fee line (the first-checkout flow) and its unpaid
  // count gates subscription activation in confirmInvoicePayment; product_order never includes a
  // subscription line, is purchasable regardless of subscription status (even while locked — the
  // owner's explicit choice: buying hardware has nothing to do with software access), and is
  // EXCLUDED from the pending_payment activation unpaid-invoice count for exactly that reason — see
  // that count's inArray(...) filter in confirmInvoicePayment.
  type: text("type", {
    // "marketplace_fee" (2026-09-23) — ujrah (upah jasa) Marketplace Antar-Outlet, ditagihkan ke
    // outlet PENJUAL. Sengaja tipe tersendiri dan DILUAR daftar yang menggantung aktivasi
    // langganan di confirmInvoicePayment (daftarnya allowlist, jadi tipe ini otomatis terkecuali):
    // fee marketplace sebesar beberapa ribu rupiah tidak boleh bisa mengunci akses aplikasi outlet.
    enum: ["subscription_fee", "smart_plug_purchase", "setup_service", "extra_console", "cart_order", "group_renewal", "ai_addon", "deposit_topup", "product_order", "marketplace_fee"],
  }).notNull(),
  period: text("period"),
  description: text("description").notNull(),
  qty: integer("qty").notNull().default(1),
  unitPrice: doublePrecision("unit_price").notNull(),
  amount: doublePrecision("amount").notNull(),
  lineItemsJson: text("line_items_json"),
  // "expired" is distinct from "cancelled" — an outlet/staff-initiated void still uses "cancelled";
  // "expired" is set only by the automatic 2x24-hour sweep (see sweepExpireStaleUnpaidInvoices in
  // lib/subscription/service.ts) so the two can be told apart in Riwayat Tagihan/reporting.
  status: text("status", { enum: ["unpaid", "paid", "cancelled", "expired"] }).notNull().default("unpaid"),
  // Why the invoice was cancelled/expired — e.g. "auto_expired_48h" for the sweep, or a
  // staff-entered reason for a manual void. Nullable; only ever set alongside a cancelled/expired status.
  cancelReason: text("cancel_reason"),
  dueDate: text("due_date"),
  method: text("method"),
  providerRef: text("provider_ref"),
  qrString: text("qr_string"),
  qrImageUrl: text("qr_image_url"),
  vaNumber: text("va_number"),
  vaBankCode: text("va_bank_code"),
  // Payment-gateway-specific window (VA/QRIS/iPaymu session expiry, typically much shorter than
  // 24h) — persisted from PaymentResult.expiresAt by initiateInvoicePayment. Distinct from the
  // 48-hour invoice-level auto-expire sweep above: this is "this specific VA number/QR code stops
  // being payable at X", not "this invoice record itself expires at X".
  expiresAt: text("expires_at"),
  paidAt: text("paid_at"),
  emailSentAt: text("email_sent_at"),
  // Struktur harga 2026-10: berapa bulan masa aktif yang ditambahkan saat invoice langganan ini
  // lunas (null = data lama → 1 bulan; 0 = upgrade/tambah kuota prorata tanpa perpanjangan), dan
  // paket/siklus/kuota yang diterapkan ke langganan saat lunas.
  periodMonths: integer("period_months"),
  targetPlanId: text("target_plan_id").references(() => subscriptionPlans.id),
  targetBillingCycle: text("target_billing_cycle", { enum: ["monthly", "annual"] }),
  targetPlanUnits: integer("target_plan_units"),
  ...timestamps,
});

/**
 * Append-only ledger backing "Saldo Deposit" / "Daftar Mutasi" (see subscriptions.depositBalance /
 * billingGroups.depositBalance's doc comments) — every top-up, auto-apply-to-invoice usage, or
 * manual adjustment gets one row here, mirroring the audit-trail pattern already used for
 * subscriptionEvents. Exactly one of subscriptionId/billingGroupId is set per row, matching
 * whichever balance actually moved (see getDepositOwner in lib/subscription/service.ts).
 */
export const subscriptionDepositMutations = pgTable("subscription_deposit_mutations", {
  id: id(),
  subscriptionId: text("subscription_id").references(() => subscriptions.id),
  billingGroupId: text("billing_group_id").references(() => billingGroups.id),
  type: text("type", { enum: ["topup", "usage", "refund", "adjustment"] }).notNull(),
  // Signed — positive for topup/refund (credit), negative for usage (debit against an invoice).
  amount: doublePrecision("amount").notNull(),
  balanceAfter: doublePrecision("balance_after").notNull(),
  relatedInvoiceId: text("related_invoice_id").references(() => subscriptionInvoices.id),
  note: text("note"),
  ...timestamps,
});

export const referralPartners = pgTable(
  "referral_partners",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    code: text("code").notNull().unique(),
    tier: text("tier", { enum: ["customer", "affiliate", "master_partner"] }).notNull().default("customer"),
    commissionPercent: doublePrecision("commission_percent").notNull().default(20),
    isActive: boolean("is_active").notNull().default(true),
    totalReferrals: integer("total_referrals").notNull().default(0),
    totalCommissionEarned: doublePrecision("total_commission_earned").notNull().default(0),
    balanceAvailable: doublePrecision("balance_available").notNull().default(0),
    notes: text("notes"),
    ...timestamps,
  },
  (t) => [uniqueIndex("referral_partners_outlet_idx").on(t.outletId)]
);

export const referralConversions = pgTable(
  "referral_conversions",
  {
    id: id(),
    referralPartnerId: text("referral_partner_id").notNull().references(() => referralPartners.id),
    refereeOutletId: text("referee_outlet_id").notNull().references(() => outlets.id),
    codeUsed: text("code_used").notNull(),
    refereeDiscountApplied: boolean("referee_discount_applied").notNull().default(false),
    refereeDiscountPercent: doublePrecision("referee_discount_percent"),
    status: text("status", { enum: ["trial", "active", "churned"] }).notNull().default("trial"),
    createdAt: text("created_at").notNull().$defaultFn(nowIso),
  },
  (t) => [uniqueIndex("referral_conversions_referee_idx").on(t.refereeOutletId)]
);

export const referralCommissions = pgTable(
  "referral_commissions",
  {
    id: id(),
    referralPartnerId: text("referral_partner_id").notNull().references(() => referralPartners.id),
    referralConversionId: text("referral_conversion_id").notNull().references(() => referralConversions.id),
    /*
     * sourceInvoiceId DULU bertanda .unique() — satu faktur hanya boleh melahirkan satu baris
     * komisi. Batasan itu benar selama setiap faktur langganan hanya mewakili satu outlet, dan
     * memang itulah yang terjadi pada merchant satu cabang.
     *
     * Tapi merchant multi-outlet ditagih lewat SATU faktur gabungan (type "group_renewal", lihat
     * ensureGroupRenewalInvoiceExists di lib/subscription/service.ts) yang mencakup semua cabang
     * sekaligus. Faktur seperti itu bisa memuat tiga outlet yang diajak tiga partner berbeda, dan
     * masing-masing berhak atas komisinya sendiri — mustahil dicatat kalau satu faktur hanya boleh
     * punya satu baris.
     *
     * Diganti jadi unik GABUNGAN (sourceInvoiceId, referralConversionId): satu faktur boleh
     * melahirkan banyak baris komisi, tapi tetap tidak lebih dari satu baris per outlet yang
     * diajak. Sifat idempoten yang dijaga batasan lama tetap utuh — pembayaran yang terulang atau
     * webhook ganda tetap tidak bisa menggandakan komisi siapa pun.
     */
    sourceInvoiceId: text("source_invoice_id").notNull().references(() => subscriptionInvoices.id),
    sourceInvoiceAmount: doublePrecision("source_invoice_amount").notNull(),
    commissionPercent: doublePrecision("commission_percent").notNull(),
    amount: doublePrecision("amount").notNull(),
    createdAt: text("created_at").notNull().$defaultFn(nowIso),
  },
  (t) => [uniqueIndex("referral_commissions_invoice_conversion_idx").on(t.sourceInvoiceId, t.referralConversionId)]
);

export const referralPayouts = pgTable("referral_payouts", {
  id: id(),
  referralPartnerId: text("referral_partner_id").notNull().references(() => referralPartners.id),
  amount: doublePrecision("amount").notNull(),
  method: text("method"),
  note: text("note"),
  paidByPlatformAdminId: text("paid_by_platform_admin_id").references(() => platformAdmins.id),
  createdAt: text("created_at").notNull().$defaultFn(nowIso),
});

export const smartPlugOrders = pgTable("smart_plug_orders", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  subscriptionInvoiceId: text("subscription_invoice_id").notNull().references(() => subscriptionInvoices.id),
  qty: integer("qty").notNull().default(1),
  installRequested: boolean("install_requested").notNull().default(false),
  installStatus: text("install_status", {
    enum: ["not_requested", "requested", "scheduled", "completed"],
  })
    .notNull()
    .default("not_requested"),
  scheduledDate: text("scheduled_date"),
  contactName: text("contact_name"),
  contactPhone: text("contact_phone"),
  shippingAddress: text("shipping_address"),
  shippingAreaId: text("shipping_area_id"),
  shippingAreaLabel: text("shipping_area_label"),
  shippingCourierCode: text("shipping_courier_code"),
  shippingCourierServiceName: text("shipping_courier_service_name"),
  shippingCost: doublePrecision("shipping_cost").notNull().default(0),
  courierTrackingNumber: text("courier_tracking_number"),
  serialNumbers: text("serial_numbers"),
  manualDownloadedAt: text("manual_downloaded_at"),
  notes: text("notes"),
  ...timestamps,
});

export const subscriptionEvents = pgTable("subscription_events", {
  id: id(),
  outletId: text("outlet_id").notNull().references(() => outlets.id),
  subscriptionId: text("subscription_id").notNull().references(() => subscriptions.id),
  type: text("type", {
    enum: [
      "trial_started", "trial_reminder_h5", "trial_reminder_h2", "trial_reminder_h0",
      "trial_expired", "checkout_started", "invoice_created", "invoice_paid", "invoice_expired",
      "subscription_activated", "renewal_reminder", "renewal_invoice_created",
      "grace_started", "suspended", "reactivated", "cancelled", "plan_changed",
      "ai_addon_activated", "ai_addon_renewed", "ai_addon_expired",
      "unlimited_entitlement_granted", "deposit_topup", "deposit_used",
      "free_forever_granted", "free_forever_revoked",
    ],
  }).notNull(),
  note: text("note"),
  ...timestamps,
});

export const notificationReads = pgTable(
  "notification_reads",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    staffUserId: text("staff_user_id").notNull().references(() => staffUsers.id),
    notificationKey: text("notification_key").notNull(),
    readAt: text("read_at").notNull().$defaultFn(nowIso),
  },
  (t) => ({
    uniqueReader: uniqueIndex("notification_reads_staff_key_unique").on(t.staffUserId, t.notificationKey),
  })
);

export const platformCosts = pgTable("platform_costs", {
  id: id(),
  periodMonth: text("period_month").notNull(),
  category: text("category", {
    enum: ["hosting", "database", "vercel", "supabase", "tuya_cloud", "whatsapp_ai", "openai", "claude", "payment_gateway", "domain", "lainnya"],
  }).notNull(),
  description: text("description").notNull(),
  amount: doublePrecision("amount").notNull(),
  ...timestamps,
});

export const platformPurchases = pgTable("platform_purchases", {
  id: id(),
  purchaseDate: text("purchase_date").notNull(),
  category: text("category", { enum: ["smart_plug", "other_product"] }).notNull(),
  productId: text("product_id").references(() => platformProducts.id),
  itemName: text("item_name").notNull(),
  supplierName: text("supplier_name"),
  qty: integer("qty").notNull().default(1),
  unitCost: doublePrecision("unit_cost").notNull().default(0),
  totalCost: doublePrecision("total_cost").notNull().default(0),
  note: text("note"),
  createdBy: text("created_by").references(() => platformAdmins.id),
  ...timestamps,
});

/** ---------------- MARKETPLACE ANTAR-OUTLET ---------------- */

/*
 * Marketplace Antar-Outlet — outlet yang punya stok berlebih (stik, konsol bekas, kabel, TV)
 * menjualnya ke outlet lain di jaringan NEXBILL.
 *
 * AKAD DAN ALUR UANG (ditetapkan pemilik, 2026-09-23):
 *
 *  1. NEXBILL TIDAK MEMEGANG UANG SIAPA PUN. Pembeli membayar langsung ke penjual (transfer/COD);
 *     NEXBILL hanya mempertemukan dan mencatat. Ini keputusan sadar, bukan penyederhanaan: menahan
 *     dana pihak lain (escrow) di Indonesia menuntut lisensi penyelenggara jasa pembayaran, dan itu
 *     urusan regulasi, bukan urusan kode. Karena itu TIDAK ADA kolom saldo tertahan di sini, dan
 *     tidak boleh ditambahkan tanpa lisensinya lebih dulu.
 *
 *  2. FEE NEXBILL ADALAH UJRAH — upah jasa dengan nominal TETAP per transaksi sukses, bukan
 *     persentase dari nilai barang. Secara fikih ini akad ijarah/ju'alah: yang dibayar adalah jasa
 *     memfasilitasi yang besarannya sudah diketahui pasti di muka, sehingga tidak ada unsur gharar
 *     pada nominal yang belum pasti. Nominalnya DISALIN ke tiap kesepakatan saat dibuat
 *     (platformFeeAmount di bawah), bukan dibaca ulang dari konfigurasi saat penagihan — kesepakatan
 *     yang sudah disetujui tidak boleh berubah biayanya karena tarif diubah belakangan.
 *
 *  3. UJRAH DITAGIH KE PENJUAL, menyusul lewat faktur "marketplace_fee" yang menumpuk sampai
 *     dibayar (lihat lib/marketplace/billing.ts) — membuat satu faktur Rp5.000 per transaksi akan
 *     membanjiri Riwayat Tagihan tanpa gunanya.
 */
export const marketplaceListings = pgTable(
  "marketplace_listings",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    title: text("title").notNull(),
    description: text("description"),
    category: text("category", { enum: ["controller", "console", "cable", "tv", "furniture", "accessory", "other"] }).notNull().default("other"),
    condition: text("condition", { enum: ["new", "like_new", "used", "needs_repair"] }).notNull().default("used"),
    qty: integer("qty").notNull().default(1),
    price: doublePrecision("price").notNull(),
    /** Boleh nego atau harga pas — hanya informasi bagi pembeli, tidak memengaruhi perhitungan apa pun. */
    negotiable: boolean("negotiable").notNull().default(true),
    city: text("city"),
    contactPhone: text("contact_phone"),
    /** Foto utama (sampul) — selalu sama dengan elemen pertama imageUrls. */
    imageUrl: text("image_url"),
    /**
     * Semua foto barang (maks. 5) sebagai JSON array string URL, urut: pertama = sampul. Hanya URL
     * dari bucket Storage "marketplace" milik NEXBILL yang diterima — lihat lib/marketplace/photos.ts.
     *
     * PERINGATAN URUTAN DEPLOY: ditambahkan migrasi 0012. listMyListings/listPublicListings memakai
     * select() tanpa daftar kolom, jadi migrasinya WAJIB dijalankan sebelum deploy.
     */
    imageUrls: text("image_urls"),
    status: text("status", { enum: ["active", "reserved", "sold", "closed"] }).notNull().default("active"),
    /**
     * Alasan penjual menarik barang (status "closed"), wajib sejak migrasi 0012 — lihat
     * ALASAN_TARIK di lib/marketplace/anti-bypass.ts. Barang yang ditarik setelah ada penawaran
     * adalah sinyal utama transaksi yang diselesaikan di luar aplikasi.
     */
    closedReason: text("closed_reason"),
    closedNote: text("closed_note"),
    ...timestamps,
  },
  (t) => [index("marketplace_listings_status_idx").on(t.status), index("marketplace_listings_outlet_idx").on(t.outletId)]
);

export const marketplaceDeals = pgTable(
  "marketplace_deals",
  {
    id: id(),
    dealNumber: text("deal_number").notNull().unique(),
    listingId: text("listing_id").notNull().references(() => marketplaceListings.id),
    sellerOutletId: text("seller_outlet_id").notNull().references(() => outlets.id),
    buyerOutletId: text("buyer_outlet_id").notNull().references(() => outlets.id),
    qty: integer("qty").notNull().default(1),
    /** Harga yang BENAR-BENAR disepakati, bukan harga pasang — listing boleh nego, jadi keduanya bisa berbeda. */
    agreedPrice: doublePrecision("agreed_price").notNull(),
    /**
     * Ujrah NEXBILL, disalin dari konfigurasi saat kesepakatan dibuat. Lihat catatan akad di atas
     * untuk alasan kenapa disalin alih-alih dihitung ulang saat menagih.
     */
    platformFeeAmount: doublePrecision("platform_fee_amount").notNull().default(0),
    platformFeeStatus: text("platform_fee_status", { enum: ["pending", "invoiced", "waived"] }).notNull().default("pending"),
    platformFeeInvoiceId: text("platform_fee_invoice_id"),
    status: text("status", { enum: ["requested", "accepted", "completed", "rejected", "cancelled"] }).notNull().default("requested"),
    buyerNote: text("buyer_note"),
    /**
     * No. HP pembeli (migrasi 0012). Seperti contact_phone penjual, baru ditampilkan ke pihak lain
     * setelah penawaran DITERIMA — sebelum itu, nomor HP adalah jalan pintas termudah untuk
     * menyelesaikan transaksi di luar aplikasi. Lihat kontakBolehDibuka() di anti-bypass.ts.
     */
    buyerContactPhone: text("buyer_contact_phone"),
    sellerNote: text("seller_note"),
    /** Cara pembeli membayar penjual — dicatat apa adanya, karena uangnya tidak lewat NEXBILL. */
    settlementMethod: text("settlement_method", { enum: ["cash", "transfer", "qris", "other"] }),
    /** Jurnal Pendapatan Lain-lain (kategori asset_sale) yang dibuat di sisi PENJUAL saat kesepakatan selesai. Sisi pembeli sengaja tidak diposting otomatis — lihat lib/marketplace/service.ts. */
    sellerOtherIncomeId: text("seller_other_income_id"),
    completedAt: text("completed_at"),
    closedReason: text("closed_reason"),
    /**
     * Keamanan transaksi (migrasi 0013). payoutSnapshot = salinan rekening penjual (JSON) SAAT
     * penawaran diterima — pembeli membayar ke rekening ini, bukan ke rekening "terbaru", sehingga
     * penggantian rekening di tengah transaksi (modus penipuan umum) langsung terlihat.
     * Bukti bayar diunggah pembeli, bukti serah-terima/kirim diunggah penjual.
     */
    payoutSnapshot: text("payout_snapshot"),
    buyerPaymentProofUrl: text("buyer_payment_proof_url"),
    buyerPaymentProofAt: text("buyer_payment_proof_at"),
    sellerHandoverProofUrl: text("seller_handover_proof_url"),
    sellerHandoverProofAt: text("seller_handover_proof_at"),
    ...timestamps,
  },
  (t) => [index("marketplace_deals_seller_idx").on(t.sellerOutletId), index("marketplace_deals_buyer_idx").on(t.buyerOutletId)]
);

/**
 * Keamanan Marketplace per outlet (migrasi 0013): rekening penerima + penangguhan oleh
 * platform-admin. Satu baris per outlet, dibuat saat pertama kali dibutuhkan.
 */
export const marketplaceOutletTrust = pgTable("marketplace_outlet_trust", {
  outletId: text("outlet_id").primaryKey().references(() => outlets.id),
  bankName: text("bank_name"),
  bankAccountNumber: text("bank_account_number"),
  bankAccountHolder: text("bank_account_holder"),
  bankUpdatedAt: text("bank_updated_at"),
  suspended: boolean("suspended").notNull().default(false),
  suspendedReason: text("suspended_reason"),
  suspendedAt: text("suspended_at"),
  suspendedBy: text("suspended_by"),
  warningCount: integer("warning_count").notNull().default(0),
  ...timestamps,
});

/** Rating & ulasan setelah kesepakatan selesai — satu per pihak per kesepakatan (migrasi 0013). */
export const marketplaceReviews = pgTable(
  "marketplace_reviews",
  {
    id: id(),
    dealId: text("deal_id").notNull().references(() => marketplaceDeals.id),
    reviewerOutletId: text("reviewer_outlet_id").notNull().references(() => outlets.id),
    revieweeOutletId: text("reviewee_outlet_id").notNull().references(() => outlets.id),
    rating: integer("rating").notNull(),
    comment: text("comment"),
    ...timestamps,
  },
  (t) => [uniqueIndex("marketplace_reviews_deal_reviewer_idx").on(t.dealId, t.reviewerOutletId), index("marketplace_reviews_reviewee_idx").on(t.revieweeOutletId)]
);

/**
 * Aduan & sengketa antar-outlet (migrasi 0013). Diputuskan MANUAL oleh platform-admin setelah
 * membaca bukti kedua pihak — lihat lib/marketplace/trust-service.ts.
 */
export const marketplaceDisputes = pgTable(
  "marketplace_disputes",
  {
    id: id(),
    dealId: text("deal_id").notNull().references(() => marketplaceDeals.id),
    reporterOutletId: text("reporter_outlet_id").notNull().references(() => outlets.id),
    reportedOutletId: text("reported_outlet_id").notNull().references(() => outlets.id),
    category: text("category").notNull(),
    description: text("description").notNull(),
    evidenceUrls: text("evidence_urls"),
    respondentStatement: text("respondent_statement"),
    respondentEvidenceUrls: text("respondent_evidence_urls"),
    respondentAt: text("respondent_at"),
    status: text("status", { enum: ["open", "resolved"] }).notNull().default("open"),
    resolution: text("resolution", { enum: ["dismissed", "warning", "suspended"] }),
    adminNote: text("admin_note"),
    resolvedBy: text("resolved_by"),
    resolvedAt: text("resolved_at"),
    ...timestamps,
  },
  (t) => [
    index("marketplace_disputes_status_idx").on(t.status),
    index("marketplace_disputes_reported_idx").on(t.reportedOutletId),
    index("marketplace_disputes_deal_idx").on(t.dealId),
  ]
);

export const platformAnnouncements = pgTable("platform_announcements", {
  id: id(),
  title: text("title").notNull(),
  message: text("message").notNull(),
  imageUrl: text("image_url"),
  severity: text("severity", { enum: ["info", "warning", "critical"] }).notNull().default("info"),
  outletId: text("outlet_id").references(() => outlets.id),
  showAsPopup: boolean("show_as_popup").notNull().default(true),
  isActive: boolean("is_active").notNull().default(true),
  createdBy: text("created_by").references(() => platformAdmins.id),
  ...timestamps,
});
/** ---------------- LEADS & CRM (PLATFORM-ADMIN) ---------------- */

/*
 * Prospek calon pelanggan NEXBILL (pemilik rental PS, warnet, dll) — dicari lewat Google Places API
 * di /platform-admin/leads atau ditambah manual, lalu ditindaklanjuti lewat pipeline CRM. Data
 * internal NEXBILL, bukan milik outlet mana pun: RLS dikunci tanpa policy (lihat migrasi 0014).
 *
 * placeId unik supaya pencarian ulang di area yang sama tidak menduplikasi prospek; lead manual
 * placeId-nya null (Postgres mengizinkan banyak NULL di unique index).
 */
export const platformLeads = pgTable(
  "platform_leads",
  {
    id: id(),
    placeId: text("place_id"),
    // "whatsapp" = prospek yang chat duluan ke WhatsApp NEXBILL (bot marketing, 2026-11-22) — kolom teks, tanpa migrasi.
    // "website" = outlet yang mendaftar trial sendiri (lib/leads/signup-link.ts, 2026-12-29).
    source: text("source", { enum: ["google_maps", "manual", "whatsapp", "website"] }).notNull().default("manual"),
    searchQuery: text("search_query"),
    name: text("name").notNull(),
    category: text("category"),
    address: text("address"),
    city: text("city"),
    phone: text("phone"),
    waNumber: text("wa_number"),
    website: text("website"),
    mapsUrl: text("maps_url"),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    rating: doublePrecision("rating"),
    reviewCount: integer("review_count"),
    businessStatus: text("business_status"),
    contactName: text("contact_name"),
    // Kualifikasi (migrasi 0024). NULL = belum diketahui/belum dinilai.
    // priority: sinyal publik (ulasan, multi-cabang, PS5, kafe/24 jam) → urutan kunjungan.
    priority: text("priority", { enum: ["A", "B", "C"] }),
    // temperature: niat merchant — hot hanya setelah merchant menunjukkan minat langsung.
    temperature: text("temperature", { enum: ["hot", "warm", "cold"] }),
    area: text("area"),
    currentBilling: text("current_billing"),
    unitCount: integer("unit_count"),
    painPoints: text("pain_points"),
    acquisitionAngle: text("acquisition_angle"),
    nextAction: text("next_action"),
    // "tutup" (usaha tutup / tidak ditemukan) ditambah 2026-11-12 — kolom teks biasa, tanpa migrasi.
    status: text("status", { enum: ["baru", "dihubungi", "follow_up", "demo", "trial", "closing", "tidak_tertarik", "tutup"] })
      .notNull()
      .default("baru"),
    // Tanggal (YYYY-MM-DD) tindak lanjut berikutnya — dipakai filter "Jatuh Tempo".
    nextFollowUpDate: text("next_follow_up_date"),
    lastContactedAt: text("last_contacted_at"),
    notes: text("notes"),
    // Diisi saat prospek sudah jadi pelanggan — menautkan ke outlet NEXBILL-nya.
    convertedOutletId: text("converted_outlet_id").references(() => outlets.id),
    // Balasan WhatsApp masuk dari lead ke nomor bot CRM (migrasi 0026).
    lastInboundAt: text("last_inbound_at"),
    inboundUnread: boolean("inbound_unread").notNull().default(false),
    createdBy: text("created_by").references(() => platformAdmins.id),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("platform_leads_place_id_idx").on(t.placeId),
    index("platform_leads_status_idx").on(t.status),
    index("platform_leads_follow_up_idx").on(t.nextFollowUpDate),
    index("platform_leads_priority_idx").on(t.priority),
    index("platform_leads_area_idx").on(t.area),
  ]
);

export const platformLeadActivities = pgTable(
  "platform_lead_activities",
  {
    id: id(),
    leadId: text("lead_id")
      .notNull()
      .references(() => platformLeads.id, { onDelete: "cascade" }),
    type: text("type", { enum: ["catatan", "whatsapp", "telepon", "kunjungan", "demo", "email", "status"] }).notNull(),
    content: text("content").notNull(),
    createdBy: text("created_by").references(() => platformAdmins.id),
    createdByName: text("created_by_name"),
    createdAt: text("created_at").notNull().$defaultFn(nowIso),
  },
  (t) => [index("platform_lead_activities_lead_idx").on(t.leadId)]
);

/*
 * Template pesan WhatsApp per tahap pipeline CRM (migrasi 0025). stage = status lead atau "umum";
 * element = unsur pesan (lihat WA_TEMPLATE_ELEMENTS di lib/leads/wa-template.ts). Teks boleh berisi
 * placeholder {nama_usaha}, {nama_kontak}, dst. yang diisi dari data lead saat dikirim.
 */
export const platformWaTemplates = pgTable(
  "platform_wa_templates",
  {
    id: id(),
    stage: text("stage").notNull(),
    element: text("element").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    usageCount: integer("usage_count").notNull().default(0),
    lastUsedAt: text("last_used_at"),
    createdBy: text("created_by").references(() => platformAdmins.id),
    ...timestamps,
  },
  (t) => [index("platform_wa_templates_stage_idx").on(t.stage, t.sortOrder)]
);

/*
 * Bot WhatsApp NEXBILL khusus CRM platform-admin (migrasi 0026). Satu baris status (id "main")
 * ditulis oleh scripts/whatsapp-bot.mts; outbox berisi pesan ke lead yang menunggu dikirim bot.
 */
export const platformWaBotStatus = pgTable("platform_wa_bot_status", {
  id: text("id").primaryKey(),
  connected: boolean("connected").notNull().default(false),
  number: text("number"),
  qrDataUrl: text("qr_data_url"),
  lastHeartbeatAt: text("last_heartbeat_at"),
  lastError: text("last_error"),
  updatedAt: text("updated_at").notNull().$defaultFn(nowIso),
});

export const platformWaOutbox = pgTable(
  "platform_wa_outbox",
  {
    id: id(),
    leadId: text("lead_id")
      .notNull()
      .references(() => platformLeads.id, { onDelete: "cascade" }),
    phone: text("phone").notNull(),
    body: text("body").notNull(),
    templateId: text("template_id").references(() => platformWaTemplates.id, { onDelete: "set null" }),
    templateTitle: text("template_title"),
    status: text("status", { enum: ["pending", "sending", "sent", "failed"] }).notNull().default("pending"),
    error: text("error"),
    attempts: integer("attempts").notNull().default(0),
    createdBy: text("created_by").references(() => platformAdmins.id),
    createdByName: text("created_by_name"),
    createdAt: text("created_at").notNull().$defaultFn(nowIso),
    sentAt: text("sent_at"),
  },
  (t) => [index("platform_wa_outbox_status_idx").on(t.status, t.createdAt), index("platform_wa_outbox_lead_idx").on(t.leadId)]
);

/** Riwayat percakapan AI (chatbot n8n + Claude) — migrasi 0041_ai_conversations.sql. */
export const aiConversations = pgTable(
  "ai_conversations",
  {
    id: id(),
    channel: text("channel").notNull().default("whatsapp"),
    visitorId: text("visitor_id"),
    phone: text("phone"),
    leadId: text("lead_id").references(() => platformLeads.id, { onDelete: "set null" }),
    status: text("status").notNull().default("active"),
    assignedAgent: text("assigned_agent"),
    createdAt: text("created_at").notNull().$defaultFn(nowIso),
    updatedAt: text("updated_at").notNull().$defaultFn(nowIso),
  },
  (t) => [
    index("ai_conversations_phone_idx").on(t.phone, t.createdAt),
    index("ai_conversations_lead_idx").on(t.leadId),
    index("ai_conversations_status_idx").on(t.status, t.updatedAt),
  ]
);

export const aiMessages = pgTable(
  "ai_messages",
  {
    id: id(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => aiConversations.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    content: text("content").notNull(),
    agentName: text("agent_name"),
    intent: text("intent"),
    createdAt: text("created_at").notNull().$defaultFn(nowIso),
  },
  (t) => [index("ai_messages_conversation_idx").on(t.conversationId, t.createdAt)]
);

/**
 * Permintaan hapus akun & data outlet (Kebijakan Privasi bagian 9, syarat Google Play). Alur:
 * pending_verification (kode 6 digit dikirim ke email Owner) → confirmed (akun & outlet langsung
 * dinonaktifkan, dijadwalkan purge 30 hari) → purged (data pribadi dihapus/dianonimkan; catatan
 * transaksi & invoice tetap disimpan tanpa identitas karena kewajiban hukum). cancelled = dibatalkan
 * sebelum purge (oleh Owner sebelum konfirmasi, atau oleh platform-admin yang mengaktifkan ulang).
 * Lihat src/lib/account-deletion/service.ts.
 */
export const accountDeletionRequests = pgTable("account_deletion_requests", {
  id: id(),
  requestedByStaffUserId: text("requested_by_staff_user_id").notNull().references(() => staffUsers.id),
  email: text("email").notNull(),
  outletIdsJson: text("outlet_ids_json").notNull().default("[]"),
  outletNames: text("outlet_names"),
  // Akun staf yang dinonaktifkan saat konfirmasi — supaya pembatalan oleh platform-admin hanya
  // mengaktifkan ulang yang kami nonaktifkan, bukan staf yang memang sudah dinonaktifkan Owner.
  deactivatedStaffIdsJson: text("deactivated_staff_ids_json").notNull().default("[]"),
  reason: text("reason"),
  status: text("status", { enum: ["pending_verification", "confirmed", "purged", "cancelled"] }).notNull().default("pending_verification"),
  codeHash: text("code_hash"),
  codeExpiresAt: text("code_expires_at"),
  attempts: integer("attempts").notNull().default(0),
  confirmedAt: text("confirmed_at"),
  scheduledPurgeAt: text("scheduled_purge_at"),
  purgedAt: text("purged_at"),
  cancelledAt: text("cancelled_at"),
  handledBy: text("handled_by"),
  ...timestamps,
});

/**
 * Langganan Web Push per perangkat (HP / aplikasi Android / browser) milik akun staf. Satu akun
 * bisa punya beberapa perangkat. endpoint unik (diberikan browser). Lihat lib/push/service.ts.
 */
export const pushSubscriptions = pgTable("push_subscriptions", {
  id: id(),
  staffUserId: text("staff_user_id").notNull().references(() => staffUsers.id),
  outletId: text("outlet_id").references(() => outlets.id),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  userAgent: text("user_agent"),
  isAndroidApp: boolean("is_android_app").notNull().default(false),
  failureCount: integer("failure_count").notNull().default(0),
  lastSuccessAt: text("last_success_at"),
  ...timestamps,
});

/**
 * Mode Offline kasir rental (migrasi 0032, lib/offline/server-sync.ts). Satu baris per aksi yang
 * direkam perangkat kasir saat internet putus lalu dikirim lewat POST /api/offline/sync. `id` =
 * UUID buatan perangkat → kunci idempotensi: aksi yang sudah "done" tidak pernah diproses ulang,
 * jadi mengirim ulang antrean tidak menggandakan sesi atau pembayaran. Sekaligus jejak audit:
 * kapan aksi terjadi menurut perangkat (occurred_at), kapan sampai di server (created_at), siapa
 * yang menyinkronkan, dan apakah jam perangkat terdeteksi berubah selama offline (clock_flagged).
 * Sengaja tabel terpisah (bukan kolom baru di rental_sessions) supaya fitur lain tidak ikut rusak
 * bila kode ter-deploy sebelum migrasi dijalankan.
 */
export const offlineSyncActions = pgTable(
  "offline_sync_actions",
  {
    id: text("id").primaryKey(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    staffUserId: text("staff_user_id").references(() => staffUsers.id),
    kind: text("kind").notNull(),
    rentalSessionId: text("rental_session_id"),
    occurredAt: text("occurred_at").notNull(),
    payloadJson: text("payload_json").notNull(),
    // reviewed = gagal, sudah ditinjau owner di kartu Pengawasan NEXBILL TV (tidak ada CHECK di DB — tanpa migrasi).
    status: text("status", { enum: ["processing", "done", "failed", "reviewed"] }).notNull().default("processing"),
    resultJson: text("result_json"),
    error: text("error"),
    clockFlagged: boolean("clock_flagged").notNull().default(false),
    deviceLabel: text("device_label"),
    attempts: integer("attempts").notNull().default(1),
    ...timestamps,
  },
  (t) => [index("offline_sync_actions_outlet_idx").on(t.outletId, t.createdAt), index("offline_sync_actions_session_idx").on(t.rentalSessionId)]
);

/** ---------------- REKOMENDASI VENDOR (PLATFORM-ADMIN) — migrasi 0034 ---------------- */

/*
 * Kartu "solusi tambahan" yang NEXBILL tampilkan di halaman tertentu dashboard outlet — mis. Fastpay
 * di halaman PPOB untuk menambah sumber pendapatan. Isinya diatur tim NEXBILL di
 * /platform-admin/vendor-recommendations (bukan data milik outlet). Lihat src/lib/vendor-recommendations.
 * benefitsJson = array teks JSON. countries = daftar kode negara outlet (koma), mis. "ID".
 */
export const platformVendorRecommendations = pgTable("platform_vendor_recommendations", {
  id: id(),
  placement: text("placement").notNull().default("ppob"),
  vendorName: text("vendor_name").notNull(),
  badge: text("badge"),
  headline: text("headline").notNull(),
  body: text("body"),
  benefitsJson: text("benefits_json"),
  promoText: text("promo_text"),
  primaryLabel: text("primary_label").notNull(),
  primaryUrl: text("primary_url").notNull(),
  secondaryLabel: text("secondary_label"),
  secondaryUrl: text("secondary_url"),
  infoLabel: text("info_label"),
  infoUrl: text("info_url"),
  logoUrl: text("logo_url"),
  footnote: text("footnote"),
  disclosure: text("disclosure"),
  countries: text("countries").notNull().default("ID"),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  startsAt: text("starts_at"),
  endsAt: text("ends_at"),
  /** Diisi manual oleh tim NEXBILL dari dasbor vendor (mis. tab "Mitra Anda" Fastpay) — dasar angka konversi. */
  confirmedSignups: integer("confirmed_signups").notNull().default(0),
  updatedBy: text("updated_by").references(() => platformAdmins.id),
  ...timestamps,
});

/** Indikator performa kartu rekomendasi: impression (dilihat, maks. 1×/outlet/12 jam), click (per tombol), dismiss. */
export const platformVendorRecommendationEvents = pgTable(
  "platform_vendor_recommendation_events",
  {
    id: id(),
    recommendationId: text("recommendation_id")
      .notNull()
      .references(() => platformVendorRecommendations.id, { onDelete: "cascade" }),
    outletId: text("outlet_id").references(() => outlets.id),
    staffUserId: text("staff_user_id"),
    event: text("event", { enum: ["impression", "click", "dismiss"] }).notNull(),
    target: text("target"),
    createdAt: text("created_at").notNull().$defaultFn(nowIso),
  },
  (t) => [index("pvr_events_rec_time_idx").on(t.recommendationId, t.createdAt), index("pvr_events_outlet_rec_idx").on(t.outletId, t.recommendationId, t.event)]
);

/** ---------------- PAPAN LOBI & SALDO WAKTU MEMBER — migrasi 0035 ---------------- */

/** Papan lobi publik /lobi/[slug]: status unit untuk pelanggan di layar lobi. Baris tidak ada = bawaan (aktif, tanpa pengumuman). */
export const outletLobbySettings = pgTable("outlet_lobby_settings", {
  outletId: text("outlet_id").primaryKey().references(() => outlets.id),
  enabled: boolean("enabled").notNull().default(true),
  announcement: text("announcement"),
  updatedBy: text("updated_by"),
  ...timestamps,
});

/**
 * Saldo waktu member (lib/rental/time-credit.ts): sisa menit sesi paket/durasi tetap yang sudah
 * dibayar, dipakai lagi di kunjungan berikutnya. `value` = nilai rupiahnya, dicatat sebagai
 * Pendapatan Diterima di Muka (2134) sampai menitnya dipakai.
 */
export const customerTimeCredits = pgTable(
  "customer_time_credits",
  {
    customerId: text("customer_id").primaryKey().references(() => customers.id),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    minutes: integer("minutes").notNull().default(0),
    value: doublePrecision("value").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("customer_time_credits_outlet_idx").on(t.outletId)]
);

/** save = sisa sesi disimpan · use = dipakai saat mulai sesi · refund = menit tak terpakai kembali · reverse = simpanan dibatalkan (tagihan di-void) · adjust = koreksi. */
export const timeCreditTransactions = pgTable(
  "time_credit_transactions",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    customerId: text("customer_id").notNull().references(() => customers.id),
    rentalSessionId: text("rental_session_id").references(() => rentalSessions.id),
    type: text("type", { enum: ["save", "use", "refund", "reverse", "adjust"] }).notNull(),
    minutes: integer("minutes").notNull(),
    value: doublePrecision("value").notNull().default(0),
    journalEntryId: text("journal_entry_id"),
    staffUserId: text("staff_user_id"),
    note: text("note"),
    createdAt: text("created_at").notNull().$defaultFn(nowIso),
  },
  (t) => [index("time_credit_tx_customer_idx").on(t.customerId, t.createdAt), index("time_credit_tx_session_idx").on(t.rentalSessionId)]
);

/** ================= BLACKLIST NO-SHOW BOOKING & PROFIL PUBLIK BOOKING (migrasi 0036) ================= */

/** Aturan blokir otomatis: nomor dengan >= threshold no-show dalam windowDays hari tidak bisa booking online. */
export const bookingNoShowPolicies = pgTable("booking_no_show_policies", {
  outletId: text("outlet_id").primaryKey().references(() => outlets.id),
  enabled: boolean("enabled").notNull().default(true),
  threshold: integer("threshold").notNull().default(3),
  windowDays: integer("window_days").notNull().default(90),
  updatedBy: text("updated_by"),
  ...timestamps,
});

/** block = diblokir manual (aktif selama liftedAt kosong) · forgive = blokir dilepas; no-show sebelum createdAt tidak dihitung lagi. */
export const bookingBlacklist = pgTable(
  "booking_blacklist",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    /** Nomor WhatsApp yang sudah dinormalkan (lib/booking/no-show-core.ts normalizePhone). */
    phone: text("phone").notNull(),
    kind: text("kind", { enum: ["block", "forgive"] }).notNull(),
    reason: text("reason"),
    createdBy: text("created_by"),
    createdAt: text("created_at").notNull().$defaultFn(nowIso),
    liftedAt: text("lifted_at"),
    liftedBy: text("lifted_by"),
  },
  (t) => [index("booking_blacklist_outlet_phone_idx").on(t.outletId, t.phone)]
);

export const outletPublicProfiles = pgTable("outlet_public_profiles", {
  outletId: text("outlet_id").primaryKey().references(() => outlets.id),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  mapsUrl: text("maps_url"),
  showBranches: boolean("show_branches").notNull().default(true),
  updatedBy: text("updated_by"),
  ...timestamps,
});

export const outletPublicPhotos = pgTable(
  "outlet_public_photos",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    url: text("url").notNull(),
    caption: text("caption"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: text("created_at").notNull().$defaultFn(nowIso),
  },
  (t) => [index("outlet_public_photos_outlet_idx").on(t.outletId, t.sortOrder)]
);

export const outletWhatsappContacts = pgTable(
  "outlet_whatsapp_contacts",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    label: text("label").notNull(),
    phone: text("phone").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    ...timestamps,
  },
  (t) => [index("outlet_whatsapp_contacts_outlet_idx").on(t.outletId, t.sortOrder)]
);

/** ---------------- BOT TELEGRAM SUPPORT 24 JAM — migrasi 0037 ---------------- */

/*
 * Satu bot Telegram NEXBILL (env TELEGRAM_BOT_TOKEN) untuk support merchant. Staf menautkan akun
 * Telegram-nya dari Chat Bantuan (kode sekali pakai → t.me/<bot>?start=<kode>); setelah itu chatId
 * menentukan outlet & staf untuk setiap pesan. Lihat src/lib/telegram.
 */
export const telegramSupportLinks = pgTable(
  "telegram_support_links",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    staffUserId: text("staff_user_id").notNull().references(() => staffUsers.id),
    staffName: text("staff_name"),
    chatId: text("chat_id"),
    telegramUsername: text("telegram_username"),
    linkCode: text("link_code"),
    linkCodeExpiresAt: text("link_code_expires_at"),
    linkedAt: text("linked_at"),
    lastMessageAt: text("last_message_at"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("telegram_support_links_staff_outlet_idx").on(t.staffUserId, t.outletId),
    uniqueIndex("telegram_support_links_chat_idx").on(t.chatId),
    uniqueIndex("telegram_support_links_code_idx").on(t.linkCode),
  ]
);

/** Log percakapan bot: konteks AI, metrik "selesai di bot", dan tiket Chat Bantuan yang berasal dari Telegram. */
export const telegramSupportMessages = pgTable(
  "telegram_support_messages",
  {
    id: id(),
    chatId: text("chat_id").notNull(),
    outletId: text("outlet_id").references(() => outlets.id),
    /** user = merchant, bot = jawaban AI/sistem, team = balasan tim NEXBILL yang diteruskan. */
    role: text("role", { enum: ["user", "bot", "team"] }).notNull(),
    body: text("body").notNull(),
    priority: text("priority", { enum: ["P1", "P2", "P3", "P4"] }),
    /**
     * Pesan bot: faq = dijawab tingkat 1 (tanpa AI), answered = dijawab AI (tingkat 2), ticket = diteruskan ke
     * staf (tingkat 3), urgent = tiket P1. Pesan user dari tombol penilaian: fb_ok / fb_no / fb_team
     * (update_id = "fb:<id pesan bot>" → satu penilaian per jawaban). Kolom teks biasa: tanpa migrasi.
     */
    resolution: text("resolution", { enum: ["answered", "ticket", "urgent", "faq", "fb_ok", "fb_no", "fb_team"] }),
    supportThreadId: text("support_thread_id").references(() => supportThreads.id),
    /** update_id Telegram (pesan user) — mencegah pesan diproses dua kali saat Telegram mengirim ulang. */
    updateId: text("update_id"),
    /** message_id di Telegram (pesan tim yang diteruskan) — balasan merchant ke pesan itu masuk ke tiketnya. */
    tgMessageId: text("tg_message_id"),
    createdAt: text("created_at").notNull().$defaultFn(nowIso),
  },
  (t) => [
    index("telegram_support_messages_chat_idx").on(t.chatId, t.createdAt),
    index("telegram_support_messages_thread_idx").on(t.supportThreadId),
    uniqueIndex("telegram_support_messages_update_idx").on(t.updateId),
  ]
);

/**
 * Jawaban tim yang disimpan dari tiket selesai (Platform Admin › Jawaban Bot) — dipakai bot support
 * (Customer Service & Telegram) untuk masalah berulang. Ditulis umum, tanpa data outlet tertentu. Migrasi 0037.
 */
export const supportKbAnswers = pgTable("support_kb_answers", {
  id: id(),
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  tags: text("tags"),
  sourceThreadId: text("source_thread_id").references(() => supportThreads.id),
  isActive: boolean("is_active").notNull().default(true),
  createdBy: text("created_by"),
  ...timestamps,
});

/** PIN per staf untuk sesi dari NEXBILL TV (migrasi 0038) — lihat lib/tv/staff-pins.ts. */
export const tvStaffPins = pgTable(
  "tv_staff_pins",
  {
    id: id(),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    staffUserId: text("staff_user_id").notNull().references(() => staffUsers.id),
    pinHash: text("pin_hash").notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex("tv_staff_pins_outlet_staff_idx").on(t.outletId, t.staffUserId)]
);

/** ---------------- KALENDER BISNIS (cuaca BMKG + jadwal sepak bola) — migrasi 0039 ---------------- */

/**
 * Pengaturan Kalender Bisnis per outlet (lib/activity-calendar). Baris tidak ada = belum diatur (lokasi
 * kosong, semua liga yang tersedia di paket API, cuaca & pertandingan tampil).
 */
export const outletActivitySettings = pgTable("outlet_activity_settings", {
  outletId: text("outlet_id").primaryKey().references(() => outlets.id),
  /** Kode wilayah tingkat IV (desa/kelurahan) BMKG, mis. "31.71.03.1001". */
  adm4Code: text("adm4_code"),
  /** "Kemayoran, Kemayoran, Kota Adm. Jakarta Pusat, DKI Jakarta" — dari BMKG/wilayah. */
  locationLabel: text("location_label"),
  /** Zona waktu IANA lokasi outlet (dari BMKG): Asia/Jakarta, Asia/Makassar, Asia/Jayapura. */
  timezone: text("timezone").notNull().default("Asia/Jakarta"),
  /** league_id Footballdata.io dipisah koma; null = semua liga yang tersedia. */
  leagueIds: text("league_ids"),
  showWeather: boolean("show_weather").notNull().default(true),
  showMatches: boolean("show_matches").notNull().default(true),
  updatedBy: text("updated_by"),
  ...timestamps,
});

/** Prakiraan BMKG terakhir per desa (dipakai bersama semua outlet di desa yang sama). */
export const activityWeatherCache = pgTable("activity_weather_cache", {
  adm4Code: text("adm4_code").primaryKey(),
  /** JSON hasil normalisasi (lib/activity-calendar/bmkg-rules.ts → WeatherSnapshot). */
  payload: text("payload"),
  analysisDate: text("analysis_date"),
  fetchedAt: text("fetched_at"),
  lastAttemptAt: text("last_attempt_at"),
  lastError: text("last_error"),
  lastErrorAt: text("last_error_at"),
  ...timestamps,
});

/**
 * Arsip ringkasan prakiraan harian per desa — BMKG hanya memberi 3 hari ke depan tanpa riwayat, jadi
 * arsip ini (prakiraan terakhir sebelum hari itu lewat) yang dipakai untuk analisis historis. BUKAN
 * observasi cuaca aktual.
 */
export const activityWeatherDaily = pgTable(
  "activity_weather_daily",
  {
    adm4Code: text("adm4_code").notNull(),
    localDate: text("local_date").notNull(),
    slots: integer("slots").notNull().default(0),
    rainSlots: integer("rain_slots").notNull().default(0),
    precipTotal: doublePrecision("precip_total"),
    precipMax: doublePrecision("precip_max"),
    tempMin: doublePrecision("temp_min"),
    tempMax: doublePrecision("temp_max"),
    mainCode: integer("main_code"),
    rainHours: text("rain_hours"),
    analysisDate: text("analysis_date"),
    updatedAt: text("updated_at").notNull().$defaultFn(nowIso),
  },
  (t) => [primaryKey({ columns: [t.adm4Code, t.localDate] })]
);

/** Jadwal & hasil pertandingan dari Footballdata.io (satu sinkron untuk semua outlet). */
export const activityFootballMatches = pgTable(
  "activity_football_matches",
  {
    matchId: text("match_id").primaryKey(),
    leagueId: text("league_id"),
    leagueName: text("league_name"),
    country: text("country"),
    seasonId: text("season_id"),
    kickoffUtc: text("kickoff_utc").notNull(),
    status: text("status"),
    homeTeam: text("home_team").notNull(),
    awayTeam: text("away_team").notNull(),
    homeLogo: text("home_logo"),
    awayLogo: text("away_logo"),
    scoreHome: integer("score_home"),
    scoreAway: integer("score_away"),
    updatedAt: text("updated_at").notNull().$defaultFn(nowIso),
  },
  (t) => [index("activity_football_matches_kickoff_idx").on(t.kickoffUtc)]
);

/** ---------------- KALENDER BISNIS: libur nasional & kalender akademik — migrasi 0040 ---------------- */

/**
 * Libur nasional / cuti bersama / peringatan per negara ASEAN dari Google Calendar (lib/activity-calendar/
 * holidays.ts). Satu sinkron untuk semua outlet; id = "<negara>:<uid event Google>".
 */
export const activityHolidays = pgTable(
  "activity_holidays",
  {
    id: text("id").primaryKey(),
    /** ISO 3166 alpha-2: ID, MY, SG, TH, PH, VN, BN, KH, LA, MM, TL. */
    country: text("country").notNull(),
    /** Tanggal lokal YYYY-MM-DD (mulai) dan akhir INKLUSIF. */
    date: text("date").notNull(),
    endDate: text("end_date").notNull(),
    /** Nama dalam bahasa negara bila tersedia, selain itu Inggris. */
    name: text("name").notNull(),
    nameEn: text("name_en"),
    /** public | joint_leave | observance | other (lib/activity-calendar/holiday-rules.ts). */
    kind: text("kind").notNull().default("public"),
    updatedAt: text("updated_at").notNull().$defaultFn(nowIso),
  },
  (t) => [index("activity_holidays_country_date_idx").on(t.country, t.date)]
);

/**
 * Kalender akademik per outlet (sementara diisi outlet sesuai kalender pendidikan provinsinya): libur
 * sekolah/kuliah, UTS (tengah semester), UAS (akhir semester).
 */
export const activityAcademicEvents = pgTable(
  "activity_academic_events",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    outletId: text("outlet_id").notNull().references(() => outlets.id),
    /** all | sd | smp | sma | kuliah */
    level: text("level").notNull(),
    /** school_holiday | midterm | final_exam | other */
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    startDate: text("start_date").notNull(),
    endDate: text("end_date").notNull(),
    province: text("province"),
    note: text("note"),
    createdBy: text("created_by"),
    ...timestamps,
  },
  (t) => [index("activity_academic_events_outlet_idx").on(t.outletId, t.startDate)]
);

/** Preferensi libur & kalender akademik per outlet (terpisah dari outlet_activity_settings). */
export const outletCalendarPrefs = pgTable("outlet_calendar_prefs", {
  outletId: text("outlet_id").primaryKey().references(() => outlets.id),
  /** null = negara outlet (Pengaturan › Profil Outlet), lalu ID. */
  holidayCountry: text("holiday_country"),
  showHolidays: boolean("show_holidays").notNull().default(true),
  showAcademic: boolean("show_academic").notNull().default(true),
  updatedBy: text("updated_by"),
  ...timestamps,
});

/** Status sinkron per sumber ("football", "football_leagues") — kuota, error terakhir, daftar liga. */
export const activitySyncState = pgTable("activity_sync_state", {
  key: text("key").primaryKey(),
  payload: text("payload"),
  lastSuccessAt: text("last_success_at"),
  lastAttemptAt: text("last_attempt_at"),
  lastError: text("last_error"),
  lastErrorAt: text("last_error_at"),
  updatedAt: text("updated_at").notNull().$defaultFn(nowIso),
});

// ---------------------------------------------------------------------------------------------
// AI SEO Automation (Platform Admin › AI SEO) — migrasi supabase/migrations/0042_seo_automation.sql.
// Konten buatan AI WAJIB disetujui admin sebelum tayang di /artikel/[slug]; posting media sosial &
// YouTube diambil n8n di VPS lewat /api/seo/queue (lib/seo/*).
// ---------------------------------------------------------------------------------------------
export const seoKeywords = pgTable(
  "seo_keywords",
  {
    id: id(),
    keyword: text("keyword").notNull(),
    normalized: text("normalized").notNull(),
    cluster: text("cluster"),
    intent: text("intent").notNull().default("informational"),
    source: text("source").notNull().default("manual"),
    impressions: integer("impressions").notNull().default(0),
    clicks: integer("clicks").notNull().default(0),
    priority: integer("priority").notNull().default(0),
    status: text("status").notNull().default("new"),
    targetUrl: text("target_url"),
    notes: text("notes"),
    createdAt: text("created_at").notNull().$defaultFn(nowIso),
    updatedAt: text("updated_at").notNull().$defaultFn(nowIso),
  },
  (t) => [uniqueIndex("seo_keywords_normalized_idx").on(t.normalized), index("seo_keywords_status_idx").on(t.status, t.priority)]
);

export const seoContents = pgTable(
  "seo_contents",
  {
    id: id(),
    keywordId: text("keyword_id").references(() => seoKeywords.id, { onDelete: "set null" }),
    lang: text("lang").notNull().default("id"),
    title: text("title").notNull(),
    slug: text("slug").notNull(),
    metaTitle: text("meta_title"),
    metaDescription: text("meta_description"),
    bodyMd: text("body_md").notNull().default(""),
    faqJson: text("faq_json"),
    socialJson: text("social_json"),
    youtubeJson: text("youtube_json"),
    seoScore: integer("seo_score").notNull().default(0),
    seoIssuesJson: text("seo_issues_json"),
    status: text("status").notNull().default("draft"),
    approvedBy: text("approved_by"),
    publishedAt: text("published_at"),
    createdAt: text("created_at").notNull().$defaultFn(nowIso),
    updatedAt: text("updated_at").notNull().$defaultFn(nowIso),
  },
  (t) => [uniqueIndex("seo_contents_slug_idx").on(t.lang, t.slug), index("seo_contents_status_idx").on(t.status, t.updatedAt)]
);

export const seoDistribution = pgTable(
  "seo_distribution",
  {
    id: id(),
    contentId: text("content_id")
      .notNull()
      .references(() => seoContents.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(),
    status: text("status").notNull().default("queued"),
    scheduledAt: text("scheduled_at"),
    payloadJson: text("payload_json"),
    externalUrl: text("external_url"),
    error: text("error"),
    attempts: integer("attempts").notNull().default(0),
    createdAt: text("created_at").notNull().$defaultFn(nowIso),
    updatedAt: text("updated_at").notNull().$defaultFn(nowIso),
  },
  (t) => [index("seo_distribution_queue_idx").on(t.status, t.scheduledAt), index("seo_distribution_content_idx").on(t.contentId)]
);

export const seoOutreach = pgTable(
  "seo_outreach",
  {
    id: id(),
    targetName: text("target_name").notNull(),
    targetUrl: text("target_url"),
    contact: text("contact"),
    kind: text("kind").notNull().default("community"),
    status: text("status").notNull().default("idea"),
    pitchSubject: text("pitch_subject"),
    pitchBody: text("pitch_body"),
    contentId: text("content_id").references(() => seoContents.id, { onDelete: "set null" }),
    backlinkUrl: text("backlink_url"),
    notes: text("notes"),
    createdAt: text("created_at").notNull().$defaultFn(nowIso),
    updatedAt: text("updated_at").notNull().$defaultFn(nowIso),
  },
  (t) => [index("seo_outreach_status_idx").on(t.status, t.updatedAt)]
);

export const seoMetrics = pgTable(
  "seo_metrics",
  {
    id: id(),
    keywordId: text("keyword_id").references(() => seoKeywords.id, { onDelete: "cascade" }),
    query: text("query").notNull(),
    date: text("date").notNull(),
    source: text("source").notNull().default("gsc"),
    position: real("position"),
    impressions: integer("impressions").notNull().default(0),
    clicks: integer("clicks").notNull().default(0),
    page: text("page"),
    createdAt: text("created_at").notNull().$defaultFn(nowIso),
  },
  (t) => [uniqueIndex("seo_metrics_unique_idx").on(t.query, t.date, t.source), index("seo_metrics_keyword_idx").on(t.keywordId, t.date)]
);
