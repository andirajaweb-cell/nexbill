// "superuser" and "owner" are BOTH full-authority roles with the identical permission set
// (see DEFAULT_ROLE_PERMISSIONS below) — the split exists purely to control who can ever be
// assigned which one, not to give one of them more power than the other:
//   - "owner" is the role a merchant/outlet manages for itself day to day (selectable in the
//     Staff page, business-facing — this is what "owner+superuser merged into one role" from the
//     project history now maps to for normal self-service use).
//   - "superuser" is reserved and can no longer be selected or assigned through the outlet-facing
//     Staff UI/API at all (see /api/staff, /api/staff/[id]) — it only exists for accounts seeded
//     outside the app (scripts/seed.ts) or set directly in the database. This keeps existing
//     seeded superuser accounts working unchanged while closing off "superuser" as something a
//     merchant could ever grant to themselves or anyone else from inside the product.
export type StaffRole = "superuser" | "owner" | "manager" | "cashier" | "accountant" | "kitchen" | "supervisor";

export type Permission =
  | "view_dashboard_owner"
  | "manage_staff"
  | "view_accounting"
  | "post_manual_journal"
  | "void_order_direct" // void (order or item) without needing approval
  | "refund_order" // refund a paid/partial bill without needing approval
  | "approve_requests"
  | "manage_pricing_promo"
  | "manage_inventory_purchasing"
  | "manage_supplier_purchase_history" // view/edit/void a purchase invoice's history (Belanja Supplier + PO-received invoices) — narrower than manage_inventory_purchasing so granting it doesn't also hand out product/recipe/PO CRUD
  | "permanently_delete_purchase_history" // hard-delete an ALREADY-cancelled purchase invoice (row + items + stock movements + its journal entries, including the void-reversal entry) from the database entirely — owner/superuser only, deliberately narrower than manage_supplier_purchase_history since this is irreversible and removes ledger rows, not just a status flip
  | "view_reports"
  | "view_transactions" // Pusat Transaksi (daftar + detail) HANYA LIHAT — edit/hapus/tandai lunas tetap Owner/Superuser
  | "manage_devices"
  | "view_cctv" // menonton CCTV outlet; menambah/mengubah kamera tetap butuh manage_devices
  | "kitchen_display"
  | "manage_admin_data" // generic CRUD panel across master tables
  | "manage_expenses" // create/edit/submit/pay-if-under-threshold expenses
  | "approve_expenses" // approve/reject expenses over the outlet's approval threshold
  | "void_expense" // reverse an already-posted/paid expense
  | "manage_assets" // fixed asset register, depreciation runs, disposal, maintenance logs
  | "manage_settings" // Business/Branch/Tax/Printer/WhatsApp/Notification settings
  | "manage_bookings" // create/confirm/cancel/reschedule/check-in/transfer bookings
  | "manage_ppob" // record/void PPOB transactions (top-up, token listrik, pulsa, transfer, tarik tunai)
  | "manage_coa" // create/edit/archive/delete Chart of Accounts + Account Mapping rows
  | "manage_other_income" // record/void Pendapatan Lain-lain (income outside core products: komisi, sewa aset, dst.)
  | "manage_home_rental" // operate Home Rental (Sewa Dibawa Pulang): booking, checkout, return, katalog produk/aset/paket
  | "manage_feature_flags" // toggle Home Rental (and future) feature flags in Settings > Feature Management — owner/superuser only, enforced additionally by a hard role check server-side
  | "manage_membership" // sell/renew paid membership tiers (collects cash/QRIS, posts to accounting) — Membership & CRM tier/reward/voucher CRUD itself stays owner/superuser-only (see membership/page.tsx), this only gates the front-desk "Jual Keanggotaan" money-collecting action
  | "manage_marketplace" // pasang/tutup barang di Marketplace Antar-Outlet, ajukan & setujui kesepakatan jual-beli antar-outlet
  | "manage_cash_deposit" // record a cash pickup/deposit (till -> kas besar/saldo deposit virtual/kas kecil/prive/dividen)
  | "void_cash_deposit" // reverse an already-posted cash deposit
  | "close_period" // lock an accounting period (month) so no new journal can post into it
  | "reopen_period"; // unlock a previously-closed period — kept separate from close_period, higher trust tier (owner/superuser only), same segregation-of-duty pattern as manage_expenses/void_expense

export const ALL_ROLES: StaffRole[] = ["superuser", "owner", "manager", "cashier", "accountant", "kitchen", "supervisor"];

/** Every permission, grouped for the "Role & Izin" checklist UI so 24 raw enum values don't dump onto the owner as one flat list. */
export const PERMISSION_GROUPS: { group: string; groupKey: string; permissions: Permission[] }[] = [
  { group: "Umum", groupKey: "staff.permGroup.general", permissions: ["view_dashboard_owner", "manage_staff", "manage_settings", "manage_admin_data"] },
  {
    group: "Kasir & Transaksi",
    groupKey: "staff.permGroup.cashier",
    permissions: ["view_transactions", "void_order_direct", "refund_order", "approve_requests", "manage_bookings", "manage_ppob", "manage_membership", "kitchen_display"],
  },
  { group: "Pendapatan Lain-lain", groupKey: "staff.permGroup.otherIncome", permissions: ["manage_other_income"] },
  { group: "Marketplace Antar-Outlet", groupKey: "staff.permGroup.marketplace", permissions: ["manage_marketplace"] },
  { group: "Setoran Kas", groupKey: "staff.permGroup.cashDeposit", permissions: ["manage_cash_deposit", "void_cash_deposit"] },
  { group: "Home Rental (Sewa Dibawa Pulang)", groupKey: "staff.permGroup.homeRental", permissions: ["manage_home_rental", "manage_feature_flags"] },
  { group: "Inventori & Harga", groupKey: "staff.permGroup.inventory", permissions: ["manage_pricing_promo", "manage_inventory_purchasing", "manage_supplier_purchase_history", "permanently_delete_purchase_history"] },
  {
    group: "Accounting & Keuangan",
    groupKey: "staff.permGroup.accounting",
    permissions: ["view_accounting", "post_manual_journal", "manage_coa", "manage_expenses", "approve_expenses", "void_expense", "manage_assets", "close_period", "reopen_period"],
  },
  { group: "Laporan & Perangkat", groupKey: "staff.permGroup.reports", permissions: ["view_reports", "manage_devices", "view_cctv"] },
];

export const ALL_PERMISSIONS: Permission[] = PERMISSION_GROUPS.flatMap((g) => g.permissions);

export const PERMISSION_LABEL: Record<Permission, string> = {
  view_dashboard_owner: "Lihat Dashboard Owner (ringkasan bisnis)",
  manage_staff: "Kelola Staf & Role",
  view_accounting: "Lihat Accounting (jurnal, laporan keuangan)",
  post_manual_journal: "Input Jurnal Manual",
  void_order_direct: "Void Order Langsung (tanpa approval)",
  refund_order: "Refund Order Langsung (tanpa approval)",
  approve_requests: "Setujui/Tolak Permintaan Approval",
  manage_pricing_promo: "Kelola Harga & Promo",
  manage_inventory_purchasing: "Kelola Inventori & Pembelian",
  manage_supplier_purchase_history: "Lihat/Edit/Hapus Riwayat Belanja Supplier",
  permanently_delete_purchase_history: "Hapus Permanen Riwayat Belanja Supplier (termasuk jurnal, tidak bisa dikembalikan)",
  view_reports: "Lihat Laporan",
  view_transactions: "Lihat Pusat Transaksi (tanpa edit/hapus)",
  manage_devices: "Kontrol Perangkat",
  view_cctv: "Lihat CCTV Outlet",
  kitchen_display: "Akses Kitchen Display",
  manage_admin_data: "Akses Panel Admin Data",
  manage_expenses: "Kelola Expense (buat/bayar di bawah ambang batas)",
  approve_expenses: "Setujui Expense di Atas Ambang Batas",
  void_expense: "Batalkan Expense yang Sudah Diposting",
  manage_assets: "Kelola Aset Tetap & Penyusutan",
  manage_settings: "Kelola Pengaturan Outlet",
  manage_bookings: "Kelola Booking",
  manage_ppob: "Kelola Transaksi PPOB",
  manage_coa: "Kelola Chart of Accounts & Account Mapping",
  manage_other_income: "Catat/Void Pendapatan Lain-lain",
  manage_home_rental: "Operasikan Home Rental (Booking, Checkout, Return, Katalog)",
  manage_feature_flags: "Kelola Feature Management (aktif/nonaktifkan modul)",
  manage_membership: "Jual/Perpanjang Keanggotaan (terima pembayaran)",
  manage_marketplace: "Jual/Beli di Marketplace Antar-Outlet",
  manage_cash_deposit: "Catat Setoran Kas (Kas Besar/Saldo Deposit/Kas Kecil/Prive/Dividen)",
  void_cash_deposit: "Batalkan Setoran Kas yang Sudah Diposting",
  close_period: "Tutup Periode Akuntansi (Kunci Bulan)",
  reopen_period: "Buka Kembali Periode Akuntansi yang Sudah Ditutup",
};

/** Key kamus (dict-staff.ts) untuk PERMISSION_LABEL — label di atas tetap sumber Bahasa Indonesia (dipakai juga di server). */
export const PERMISSION_LABEL_KEY: Record<Permission, string> = {
  view_dashboard_owner: "staff.permission.viewDashboardOwner",
  manage_staff: "staff.permission.manageStaff",
  view_accounting: "staff.permission.viewAccounting",
  post_manual_journal: "staff.permission.postManualJournal",
  void_order_direct: "staff.permission.voidOrderDirect",
  refund_order: "staff.permission.refundOrder",
  approve_requests: "staff.permission.approveRequests",
  manage_pricing_promo: "staff.permission.managePricingPromo",
  manage_inventory_purchasing: "staff.permission.manageInventoryPurchasing",
  manage_supplier_purchase_history: "staff.permission.manageSupplierPurchaseHistory",
  permanently_delete_purchase_history: "staff.permission.permanentlyDeletePurchaseHistory",
  view_reports: "staff.permission.viewReports",
  view_transactions: "staff.permission.viewTransactions",
  manage_devices: "staff.permission.manageDevices",
  view_cctv: "staff.permission.viewCctv",
  kitchen_display: "staff.permission.kitchenDisplay",
  manage_admin_data: "staff.permission.manageAdminData",
  manage_expenses: "staff.permission.manageExpenses",
  approve_expenses: "staff.permission.approveExpenses",
  void_expense: "staff.permission.voidExpense",
  manage_assets: "staff.permission.manageAssets",
  manage_settings: "staff.permission.manageSettings",
  manage_bookings: "staff.permission.manageBookings",
  manage_ppob: "staff.permission.managePpob",
  manage_coa: "staff.permission.manageCoa",
  manage_other_income: "staff.permission.manageOtherIncome",
  manage_home_rental: "staff.permission.manageHomeRental",
  manage_feature_flags: "staff.permission.manageFeatureFlags",
  manage_membership: "staff.permission.manageMembership",
  manage_marketplace: "staff.permission.manageMarketplace",
  manage_cash_deposit: "staff.permission.manageCashDeposit",
  void_cash_deposit: "staff.permission.voidCashDeposit",
  close_period: "staff.permission.closePeriod",
  reopen_period: "staff.permission.reopenPeriod",
};

/**
 * Hardcoded default permission matrix — the safe fallback the app ships
 * with, and the seed source for the editable rolePermissions DB table (see
 * permissions-store.ts). This is deliberately kept as plain data, not the
 * live source of truth: hasPermission() below reads from an in-memory cache
 * that starts out as an exact copy of this, then gets overridden by
 * whatever's actually stored in the database once that's loaded — so if the
 * DB table is empty/missing/unreachable for any reason, behavior is
 * byte-for-byte identical to how this app worked before role permissions
 * became editable.
 */
export const DEFAULT_ROLE_PERMISSIONS: Record<StaffRole, Permission[]> = {
  // Full access to everything, including kitchen_display. "owner" mirrors this exact list —
  // see the StaffRole comment above for why there are two identically-powerful roles.
  superuser: [
    "view_dashboard_owner", "manage_staff", "view_accounting", "post_manual_journal",
    "void_order_direct", "refund_order", "approve_requests", "manage_pricing_promo", "manage_inventory_purchasing", "manage_supplier_purchase_history", "permanently_delete_purchase_history",
    "view_reports", "view_transactions", "manage_devices", "view_cctv", "manage_admin_data", "kitchen_display",
    "manage_expenses", "approve_expenses", "void_expense", "manage_assets", "manage_settings", "manage_bookings", "manage_ppob", "manage_coa", "manage_other_income",
    "manage_home_rental", "manage_feature_flags", "manage_membership", "manage_marketplace", "manage_cash_deposit", "void_cash_deposit", "close_period", "reopen_period",
  ],
  // The self-service top role for an outlet/merchant to manage its own business — same
  // permission set as "superuser" (see StaffRole comment above for the rationale for keeping
  // them as two separate role names).
  owner: [
    "view_dashboard_owner", "manage_staff", "view_accounting", "post_manual_journal",
    "void_order_direct", "refund_order", "approve_requests", "manage_pricing_promo", "manage_inventory_purchasing", "manage_supplier_purchase_history", "permanently_delete_purchase_history",
    "view_reports", "view_transactions", "manage_devices", "view_cctv", "manage_admin_data", "kitchen_display",
    "manage_expenses", "approve_expenses", "void_expense", "manage_assets", "manage_settings", "manage_bookings", "manage_ppob", "manage_coa", "manage_other_income",
    "manage_home_rental", "manage_feature_flags", "manage_membership", "manage_marketplace", "manage_cash_deposit", "void_cash_deposit", "close_period", "reopen_period",
  ],
  manager: [
    "view_dashboard_owner", "view_accounting", "void_order_direct", "refund_order", "approve_requests",
    "manage_pricing_promo", "manage_inventory_purchasing", "manage_supplier_purchase_history", "view_reports", "view_transactions", "manage_devices", "view_cctv",
    "manage_expenses", "approve_expenses", "void_expense", "manage_assets", "manage_bookings", "manage_ppob", "manage_other_income",
    "manage_home_rental", "manage_membership", "manage_marketplace", "manage_cash_deposit", "void_cash_deposit",
  ],
  // Books the entries and can reverse mistakes, but nominal-based sign-off on
  // spending itself is a manager/owner call — no approve_expenses here.
  // manage_other_income is included since booking one-off, non-core income entries
  // correctly is squarely an accounting job, same rationale as post_manual_journal.
  // close_period included (routine month-end close is core accountant work) but NOT
  // reopen_period — undoing a close is a higher-trust action reserved for owner/superuser,
  // same segregation-of-duty pattern as manage_expenses (accountant) vs approve_expenses (not).
  accountant: ["view_accounting", "post_manual_journal", "view_reports", "view_transactions", "manage_expenses", "void_expense", "manage_assets", "manage_coa", "manage_other_income", "manage_cash_deposit", "void_cash_deposit", "close_period"],
  // approve_requests already covers reviewing void/refund/shift-close-review approvals; adding
  // manage_cash_deposit lets a supervisor record their own pickup on the spot, since they're one
  // of the four roles a cashier can name as the receiver — but not void_cash_deposit, same trust
  // tier as manage_expenses (which supervisor also lacks).
  supervisor: ["approve_requests", "manage_pricing_promo", "manage_supplier_purchase_history", "view_reports", "view_transactions", "manage_devices", "view_cctv", "manage_bookings", "manage_home_rental", "manage_membership", "manage_cash_deposit"],
  // Can create + pay expenses under the outlet's approval threshold directly, handle
  // the front-desk booking flow, and record PPOB sales (top-up/token/pulsa/tarik tunai)
  // at the counter — this is core cashier-facing work, not a manager-gated action.
  // manage_home_rental included for the same reason: Home Rental checkout/return is a
  // front-desk cashier task, not manager-gated (feature-flag toggling itself still is,
  // via manage_feature_flags which cashier never gets). manage_membership follows the
  // same logic: selling a paid membership at the counter is front-desk work too, even
  // though editing tiers/rewards/vouchers themselves stays owner/superuser-only.
  // manage_cash_deposit follows the same front-desk-work logic — logging a cash pickup handed to
  // an Owner/Manager/Supervisor/Accounting is exactly the cashier-facing task this feature was
  // built for (see lib/cash/deposits.ts) — but never void_cash_deposit, matching how cashier also
  // lacks void_expense.
  // view_transactions (2026-12): kasir boleh MELIHAT Pusat Transaksi untuk mengecek pembayaran/struk;
  // semua aksi ubah di halaman itu tetap Owner/Superuser (dicek ulang di server).
  cashier: ["view_transactions", "manage_expenses", "manage_bookings", "manage_ppob", "manage_home_rental", "manage_membership", "manage_cash_deposit"],
  kitchen: ["kitchen_display"],
};

function buildMatrixFromDefaults(): Record<StaffRole, Set<Permission>> {
  const matrix = {} as Record<StaffRole, Set<Permission>>;
  for (const role of ALL_ROLES) matrix[role] = new Set(DEFAULT_ROLE_PERMISSIONS[role] ?? []);
  return matrix;
}

/**
 * The live, in-memory permission matrix hasPermission() actually reads —
 * starts as an exact copy of the hardcoded defaults (so this module is
 * immediately safe to use the instant it's imported, on both client and
 * server, before any DB round-trip has happened), then gets overwritten by
 * setFullEffectiveMatrix()/setEffectivePermissions() once real data loads.
 *
 * Deliberately plain, synchronous, mutable module state — NOT a database
 * query — so hasPermission() keeps its simple synchronous signature and
 * every one of its ~30 existing call sites (React components checking
 * permissions inline during render, API routes checking them inline in a
 * request handler) needs zero code changes to become DB-backed and editable.
 * Server-side, this cache is warmed/refreshed via permissions-store.ts
 * (hooked into getSession()). Client-side, it's warmed via the `permissions`
 * field on the /api/auth/me response (see auth/client.tsx).
 */
let effectiveMatrix: Record<StaffRole, Set<Permission>> = buildMatrixFromDefaults();

/* ------------------------------------------------------------------------------------------
 * IZIN KHUSUS OUTLET (Okt 2026) — checklist yang dibuat Owner untuk karyawannya sendiri.
 *
 * Matriks di atas adalah BAWAAN NEXBILL (sama untuk semua outlet, hanya Superuser yang bisa
 * mengubahnya). Di atasnya, setiap outlet boleh punya pengecualian per role: "di outlet saya,
 * Kasir boleh refund", "Supervisor tidak boleh ubah harga". Disimpan di tabel role_permissions
 * yang sama (tanpa migrasi) dengan kolom role berisi kunci `outlet:<outletId>:<role>` — kunci
 * itu tidak pernah cocok dengan role biasa, jadi baris outlet tidak bisa tercampur ke matriks
 * bawaan maupun ke outlet lain.
 *
 * ISOLASI: hasPermission() hanya menerapkan pengecualian outlet yang sedang AKTIF di request ini
 * (dipasang getSession() lewat permission-scope.ts dari session.outletId). Di luar request
 * (skrip, cron) tidak ada outlet aktif → bawaan NEXBILL. Di browser, cache diisi /api/auth/me
 * dengan izin efektif pengguna itu sendiri.
 *
 * Owner & Superuser tidak pernah terkena pengecualian (tidak bisa mengunci diri sendiri), dan
 * izin di OUTLET_LOCKED_PERMISSIONS tetap mengikuti bawaan.
 * ---------------------------------------------------------------------------------------- */

/** Role yang izinnya boleh diatur Owner untuk outletnya sendiri. */
export const OUTLET_EDITABLE_ROLES: StaffRole[] = ["manager", "supervisor", "accountant", "cashier", "kitchen"];

/** Izin yang tidak bisa diberikan Owner ke karyawan (dijaga juga oleh cek role keras di server). */
export const OUTLET_LOCKED_PERMISSIONS: Permission[] = ["manage_feature_flags"];

/** Izin berisiko tinggi — UI meminta konfirmasi sebelum Owner memberikannya ke karyawan. */
export const SENSITIVE_PERMISSIONS: Permission[] = [
  "manage_staff",
  "void_order_direct",
  "refund_order",
  "permanently_delete_purchase_history",
  "post_manual_journal",
  "void_expense",
  "void_cash_deposit",
  "reopen_period",
  "manage_coa",
];

const OUTLET_ROLE_PREFIX = "outlet:";

/** Kunci kolom role untuk baris izin khusus outlet. */
export function outletRoleKey(outletId: string, role: StaffRole): string {
  return `${OUTLET_ROLE_PREFIX}${outletId}:${role}`;
}

/** Kebalikan outletRoleKey — null bila bukan baris outlet / role tidak bisa diatur outlet. */
export function parseOutletRoleKey(key: string): { outletId: string; role: StaffRole } | null {
  if (!key.startsWith(OUTLET_ROLE_PREFIX)) return null;
  const rest = key.slice(OUTLET_ROLE_PREFIX.length);
  const i = rest.lastIndexOf(":");
  if (i <= 0) return null;
  const outletId = rest.slice(0, i);
  const role = rest.slice(i + 1) as StaffRole;
  if (!OUTLET_EDITABLE_ROLES.includes(role)) return null;
  return { outletId, role };
}

export function isOutletOverridable(role: StaffRole, permission: Permission): boolean {
  return OUTLET_EDITABLE_ROLES.includes(role) && !OUTLET_LOCKED_PERMISSIONS.includes(permission);
}

/** outletId → role → permission → granted (hanya sel yang memang dibedakan oleh Owner). */
let outletOverrides = new Map<string, Map<StaffRole, Map<Permission, boolean>>>();

/** Mengembalikan outlet yang aktif di request ini (dipasang di server oleh permission-scope.ts). */
let permissionScopeResolver: (() => string | null) | null = null;

export function setPermissionScopeResolver(fn: (() => string | null) | null): void {
  permissionScopeResolver = fn;
}

function defaultGranted(role: StaffRole, permission: Permission): boolean {
  return effectiveMatrix[role]?.has(permission) ?? false;
}

/** Izin bawaan NEXBILL untuk role (tanpa pengecualian outlet). */
export function hasDefaultPermission(role: StaffRole, permission: Permission): boolean {
  return defaultGranted(role, permission);
}

/** Izin efektif sebuah role di outlet tertentu — eksplisit, tidak bergantung outlet aktif request. */
export function hasPermissionInOutlet(outletId: string | null | undefined, role: StaffRole, permission: Permission): boolean {
  if (outletId && isOutletOverridable(role, permission)) {
    const o = outletOverrides.get(outletId)?.get(role)?.get(permission);
    if (o !== undefined) return o;
  }
  return defaultGranted(role, permission);
}

/** Pengecualian outlet yang tersimpan untuk satu sel (undefined = ikut bawaan). */
export function outletOverrideOf(outletId: string, role: StaffRole, permission: Permission): boolean | undefined {
  return outletOverrides.get(outletId)?.get(role)?.get(permission);
}

export function hasPermission(role: StaffRole, permission: Permission): boolean {
  const outletId = permissionScopeResolver ? permissionScopeResolver() : null;
  return hasPermissionInOutlet(outletId, role, permission);
}

/** True kalau peran punya SALAH SATU izin di daftar. Aman dipakai di server maupun komponen klien. */
export function hasAnyPermission(role: string, permissions: Permission[]): boolean {
  return permissions.some((p) => hasPermission(role as StaffRole, p));
}

/** Replaces the whole cache — used server-side after loading every row from the rolePermissions table. */
export function setFullEffectiveMatrix(rows: { role: string; permission: string; granted: boolean }[]): void {
  const matrix = buildMatrixFromDefaults();
  const overrides = new Map<string, Map<StaffRole, Map<Permission, boolean>>>();
  for (const row of rows) {
    const scoped = parseOutletRoleKey(row.role);
    if (scoped) {
      const permission = row.permission as Permission;
      if (!ALL_PERMISSIONS.includes(permission) || !isOutletOverridable(scoped.role, permission)) continue;
      let byRole = overrides.get(scoped.outletId);
      if (!byRole) overrides.set(scoped.outletId, (byRole = new Map()));
      let byPerm = byRole.get(scoped.role);
      if (!byPerm) byRole.set(scoped.role, (byPerm = new Map()));
      byPerm.set(permission, !!row.granted);
      continue;
    }
    const role = row.role as StaffRole;
    const permission = row.permission as Permission;
    if (!matrix[role]) continue; // unknown role in the row — ignore rather than throw, data may lag a code deploy
    if (row.granted) matrix[role].add(permission);
    else matrix[role].delete(permission);
  }
  effectiveMatrix = matrix;
  outletOverrides = overrides;
}

/** Replaces just one role's permission set — used client-side to warm the cache for the current user's own role without needing the full 7-role matrix. */
export function setEffectivePermissions(role: StaffRole, permissions: string[]): void {
  if (!effectiveMatrix[role]) return;
  effectiveMatrix = { ...effectiveMatrix, [role]: new Set(permissions as Permission[]) };
}

const ROLE_LABEL_KEY: Record<StaffRole, string> = {
  manager: "staff.role.manager",
  cashier: "staff.role.cashier",
  accountant: "staff.role.accountant",
  kitchen: "staff.role.kitchen",
  supervisor: "staff.role.supervisor",
  superuser: "staff.role.superuser",
  owner: "staff.role.owner",
};

/** Nama role. Di dashboard kirim `t` dari useDashboardLang agar ikut bahasa tampilan; di server tetap Bahasa Indonesia. */
export function roleLabel(role: StaffRole, t?: (key: string, fallback: string) => string): string {
  const labels: Record<StaffRole, string> = {
    manager: "Manager", cashier: "Kasir",
    accountant: "Akuntan", kitchen: "Dapur", supervisor: "Supervisor", superuser: "Superuser", owner: "Owner",
  };
  const label = labels[role] ?? role;
  return t && ROLE_LABEL_KEY[role] ? t(ROLE_LABEL_KEY[role], label) : label;
}

/**
 * Approval-hierarchy level per role, per the explicit 6-tier structure NEXBILL uses: 1 =
 * superuser (pemilik aplikasi NEXBILL), 2 = owner (outlet/merchant), 3 = manager, 4 =
 * supervisor, 5 = akuntan, 6 = dapur & kasir. Lower number = more senior.
 *
 * This sits ON TOP of the existing approve_requests/approve_expenses/manage_staff permission
 * checks — a role must ALSO be strictly more senior than whoever they're approving/managing,
 * checked via canApproveForRole() below. E.g. a supervisor with approve_requests can approve a
 * cashier's void request, but never a manager's or another supervisor's — even though both
 * currently hold approve_requests. "kitchen" and "cashier" intentionally share level 6, since
 * neither role ever approves anything.
 */
export const ROLE_LEVEL: Record<StaffRole, number> = {
  superuser: 1,
  owner: 2,
  manager: 3,
  supervisor: 4,
  accountant: 5,
  cashier: 6,
  kitchen: 6,
};

/** True only if `reviewerRole` is strictly more senior (lower level number) than `requesterRole` — equal or junior levels can never approve/reject each other's requests, regardless of what approve_requests/approve_expenses says. */
export function canApproveForRole(reviewerRole: StaffRole, requesterRole: StaffRole): boolean {
  return ROLE_LEVEL[reviewerRole] < ROLE_LEVEL[requesterRole];
}

/**
 * Roles that answer to nobody inside the outlet: "owner" (pemilik outlet/merchant) and
 * "superuser" (pemilik aplikasi NEXBILL).
 */
export const FULL_AUTHORITY_ROLES: StaffRole[] = ["superuser", "owner"];

export function isFullAuthorityRole(role: StaffRole): boolean {
  return FULL_AUTHORITY_ROLES.includes(role);
}

/**
 * Siapa yang boleh menyetujui/menolak permintaan (expense, void, refund) milik siapa.
 *
 * KENAPA INI BUKAN canApproveForRole SAJA (diperbaiki 2026-09-23). Aturan "harus lebih senior"
 * benar untuk role di tengah hierarki — supervisor memang tidak boleh menyetujui permintaan
 * supervisor lain, karena selalu ADA atasan yang bisa. Tapi di puncak hierarki aturan itu
 * berbalik jadi jebakan: expense yang diajukan seorang Owner tidak punya siapa pun di atasnya di
 * dalam outlet, sehingga permintaannya menggantung di "pending_approval" SELAMANYA — tidak bisa
 * disetujui, tidak bisa ditolak, dan (karena Cancel hanya menyentuh draft/pending) satu-satunya
 * jalan keluar adalah mengubah database langsung. Itulah pesan "Role kamu (Owner) tidak bisa
 * menyetujui/menolak expense dari role yang levelnya setara atau lebih tinggi (Owner)" yang
 * dilaporkan pemilik.
 *
 * Satu-satunya level di atas Owner adalah Superuser — staf NEXBILL, bukan orang outlet. Menuntut
 * Superuser menyetujui belanja harian merchant berarti NEXBILL ikut campur dalam uang merchant,
 * yang tidak masuk akal secara bisnis maupun secara akuntansi: uangnya milik Owner.
 *
 * Maka Owner dan Superuser boleh menyetujui permintaan siapa pun, termasuk sesama Owner dan
 * termasuk permintaannya sendiri. Segregation of duty tidak hilang, hanya pindah tempat: setiap
 * approval tetap dicatat di audit log lengkap dengan SIAPA yang menyetujui, jadi Owner yang
 * menyetujui pengajuannya sendiri terlihat jelas di jejak audit — berbeda dengan sebelumnya, saat
 * jalan satu-satunya adalah mengedit database tanpa jejak sama sekali.
 *
 * Untuk role selain keduanya, aturan lamanya tidak berubah sedikit pun.
 */
export function canReviewRequestOf(reviewerRole: StaffRole, requesterRole: StaffRole): boolean {
  if (isFullAuthorityRole(reviewerRole)) return true;
  return canApproveForRole(reviewerRole, requesterRole);
}
