import { db, type DbOrTx } from "@/db/client";
import { accountMappings, accounts, cashBankAccounts } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getAccountIdByCode } from "./coa";
import { PAYMENT_METHOD_LABEL as SHARED_PAYMENT_METHOD_LABEL } from "@/lib/payments/labels";

/**
 * "⚙️ ACCOUNT MAPPING" — Module → Transaction → Default Account routing, so
 * cashiers/other modules never pick a COA code manually. Every posting
 * function that used to hardcode an account code (rental by console type,
 * F&B by product category, PPOB by category, expense by category, asset/
 * depreciation by asset category) now calls getMappedAccountId() instead.
 *
 * Resolution order: an active accountMappings row for
 * (outletId, module, transactionKey) wins; if none exists, falls back to
 * fallbackCode (one of the DEFAULT_COA codes) so an outlet with zero mapping
 * rows still posts correctly — mappings only need to be touched when an
 * owner wants to override where something lands.
 */
export type MappingModule =
  | "rental"
  | "addon"
  | "fnb"
  | "fnb_cogs"
  | "product_sale"
  | "product_sale_cogs"
  | "ppob"
  | "expense"
  | "asset"
  | "asset_accum_depr"
  | "depreciation"
  | "payment"
  | "product"
  | "other"
  | "other_income"
  | "home_rental"
  | "membership_fee"
  | "deposit";

const mappingCache = new Map<string, Map<string, string>>(); // outletId -> `${module}:${key}` -> accountId

export function invalidateMappingCache(outletId: string) {
  mappingCache.delete(outletId);
}

/** `dbc` (Task #61): pass a caller's open `tx` through so this read joins that transaction instead of a separate implicit one; defaults to the plain top-level `db`. */
export async function getMappedAccountId(
  outletId: string,
  module: MappingModule,
  transactionKey: string,
  fallbackCode: string,
  dbc: DbOrTx = db
): Promise<string> {
  const cacheKey = `${module}:${transactionKey.toLowerCase()}`;
  let outletCache = mappingCache.get(outletId);
  if (!outletCache) {
    outletCache = new Map();
    mappingCache.set(outletId, outletCache);
  }
  if (outletCache.has(cacheKey)) return outletCache.get(cacheKey)!;

  const [row] = await dbc
    .select()
    .from(accountMappings)
    .where(
      and(
        eq(accountMappings.outletId, outletId),
        eq(accountMappings.module, module),
        eq(accountMappings.transactionKey, transactionKey.toLowerCase()),
        eq(accountMappings.isActive, true)
      )
    )
    .limit(1);

  const accountId = row ? row.accountId : await getAccountIdByCode(outletId, fallbackCode, dbc);
  outletCache.set(cacheKey, accountId);
  return accountId;
}

export interface DefaultMappingSeed {
  module: MappingModule;
  transactionKey: string;
  accountCode: string;
  label: string;
}

/** Mirrors the example table from the COA spec (Rental/PS5→4120, F&B/Food→4210, PPOB/Pulsa→4410, dst) so the Account Mapping screen shows real, editable rows out of the box instead of an empty table backed only by code-level fallbacks. */
export const DEFAULT_MAPPING_SEED: DefaultMappingSeed[] = [
  { module: "rental", transactionKey: "ps3", accountCode: "4105", label: "Rental PS3" },
  { module: "rental", transactionKey: "ps4", accountCode: "4110", label: "Rental PS4" },
  { module: "rental", transactionKey: "ps5", accountCode: "4120", label: "Rental PS5" },
  { module: "rental", transactionKey: "ps6", accountCode: "4125", label: "Rental PS6" },
  { module: "rental", transactionKey: "other", accountCode: "4170", label: "Rental Konsol Lain (PS2/lainnya)" },
  // Seat PC gaming/warnet (consoleType "pc") — akun sendiri, bukan "Rental Lainnya".
  { module: "rental", transactionKey: "pc", accountCode: "4190", label: "Rental PC Gaming" },
  // Session-scoped: any rental session whose linked customer has an active membership
  // tier posts here instead of the console-based row above, regardless of console type
  // — see isMemberCustomer() in postings.ts. Simple two-way split (member/non-member),
  // no further breakdown by tier/console/weekend/overnight.
  { module: "rental", transactionKey: "member", accountCode: "4180", label: "Rental PS — Member" },
  { module: "fnb", transactionKey: "food", accountCode: "4210", label: "F&B — Food" },
  { module: "fnb", transactionKey: "drink", accountCode: "4220", label: "F&B — Beverage" },
  { module: "fnb", transactionKey: "coffee", accountCode: "4230", label: "F&B — Coffee" },
  { module: "fnb", transactionKey: "snack", accountCode: "4240", label: "F&B — Snack" },
  { module: "fnb", transactionKey: "dessert", accountCode: "4250", label: "F&B — Dessert" },
  // Same "member/non-member two-way split" pattern as rental/member (4180) above — a member
  // customer's F&B purchase (any category) lands here instead of its usual food/drink/coffee/
  // snack/dessert account. See isMemberCustomer() + revenueAccountIdForItem() in postings.ts.
  { module: "fnb", transactionKey: "member", accountCode: "4510", label: "F&B — Member" },
  { module: "fnb_cogs", transactionKey: "food", accountCode: "5110", label: "HPP Food" },
  { module: "fnb_cogs", transactionKey: "drink", accountCode: "5120", label: "HPP Beverage" },
  { module: "fnb_cogs", transactionKey: "coffee", accountCode: "5130", label: "HPP Coffee" },
  { module: "fnb_cogs", transactionKey: "snack", accountCode: "5140", label: "HPP Snack" },
  { module: "fnb_cogs", transactionKey: "dessert", accountCode: "5160", label: "HPP Dessert" },
  // Retail sale of physical goods (products.category = merchandise/accessory, itemType
  // "product") — distinct from "addon" below, which is a per-hour RENTAL of similar-sounding
  // items (controller/headset/VR) tied to an active PS session, not an outright sale.
  { module: "product_sale", transactionKey: "merchandise", accountCode: "4310", label: "Produk — Merchandise" },
  { module: "product_sale", transactionKey: "accessory", accountCode: "4320", label: "Produk — Gaming Accessories" },
  { module: "product_sale", transactionKey: "member", accountCode: "4520", label: "Produk — Member" },
  { module: "product_sale_cogs", transactionKey: "merchandise", accountCode: "5210", label: "HPP Merchandise" },
  { module: "product_sale_cogs", transactionKey: "accessory", accountCode: "5220", label: "HPP Gaming Accessories" },
  // Every accessory rented alongside an active session (sessionAccessories) now posts to this
  // one default account — see addonMappingKey() in postings.ts. The controller/headset/vr rows
  // below are kept only so an outlet can still add its own override pointing specific items at
  // 4351-4353 if it wants a breakdown; nothing posts there by default anymore.
  { module: "addon", transactionKey: "other", accountCode: "4354", label: "Add-on — Sewa Aksesoris (Default)" },
  { module: "addon", transactionKey: "controller", accountCode: "4351", label: "Add-on — Extra Controller (opsional, tidak dipakai default)" },
  { module: "addon", transactionKey: "headset", accountCode: "4352", label: "Add-on — Headset (opsional, tidak dipakai default)" },
  { module: "addon", transactionKey: "vr", accountCode: "4353", label: "Add-on — VR (opsional, tidak dipakai default)" },
  { module: "addon", transactionKey: "member", accountCode: "4530", label: "Add-on — Member" },
  { module: "product", transactionKey: "inventory", accountCode: "1161", label: "Inventory F&B" },
  // Pembulatan Total Tagihan — selisih antara total tagihan yang dibulatkan dan total aslinya.
  { module: "other", transactionKey: "bill_rounding", accountCode: "4650", label: "Selisih Pembulatan Tagihan" },
  // HPP for any product category outside food/drink/coffee/snack/dessert/merchandise/accessory
  // (raw_material, sparepart, other, and every outlet-created custom category) — see
  // cogsAccountIdForCategory in postings.ts. Before this, such sales reduced stock but posted no
  // COGS at all, so Persediaan kept every purchase forever and gross profit was overstated.
  { module: "product_sale_cogs", transactionKey: "other", accountCode: "5400", label: "HPP Produk Lainnya (kategori non-standar)" },
  // Stock count / manual adjustment differences, valued at harga modal — see
  // lib/accounting/inventory-postings.ts.
  // Sejak 2026-11-11 stock opname dikoreksi ke ekuitas (tidak masuk Laba Rugi). Baris 5310 tetap
  // ada untuk jurnal lama sebelum dipindahkan lewat tombol di Riwayat Stock Opname (tab Produk).
  { module: "product", transactionKey: "opname_correction", accountCode: "3400", label: "Koreksi Persediaan — Stock Opname (ekuitas, tidak masuk Laba Rugi)" },
  { module: "product", transactionKey: "opname_difference", accountCode: "5310", label: "Selisih Stock Opname (lama — tidak dipakai opname baru)" },
  { module: "product", transactionKey: "damaged", accountCode: "5320", label: "Barang Rusak / Waste" },
  { module: "product", transactionKey: "adjustment", accountCode: "5340", label: "Penyesuaian Stok Manual (lama — sekarang ke Koreksi Persediaan)" },
  { module: "product", transactionKey: "opening_stock", accountCode: "3400", label: "Stok Awal Produk (Opening Balance Equity)" },
  // Revenue accounts below now receive ONLY the admin fee/margin (feeAdmin) — see
  // buildPpobCollectionLines in lib/ppob/engine.ts. The provider's own cut (providerFee) is no
  // longer grossed into these as revenue-then-expensed; it's part of "principal", routed through
  // the payable account below instead, and never touches P&L at all (pure pass-through).
  { module: "ppob", transactionKey: "pulsa", accountCode: "4410", label: "PPOB Pulsa (Admin Fee/Margin)" },
  { module: "ppob", transactionKey: "token_listrik", accountCode: "4430", label: "PPOB Token Listrik (PLN) (Admin Fee/Margin)" },
  { module: "ppob", transactionKey: "ewallet_topup", accountCode: "4460", label: "PPOB Top-up E-Wallet (Admin Fee/Margin)" },
  { module: "ppob", transactionKey: "transfer", accountCode: "4480", label: "PPOB Transfer (Admin Fee/Margin)" },
  { module: "ppob", transactionKey: "tarik_tunai", accountCode: "4480", label: "PPOB Tarik Tunai (Admin Fee/Margin)" },
  { module: "ppob", transactionKey: "lainnya", accountCode: "4480", label: "PPOB Lainnya (Admin Fee/Margin)" },
  // Retained only so historical rows posted before this change (which DID book providerFee as a
  // gross-up expense) still resolve a mapping if ever re-queried/audited — no code posts to this
  // key going forward.
  { module: "ppob", transactionKey: "provider_fee", accountCode: "6570", label: "Beban Biaya Provider PPOB (Legacy — tidak dipakai lagi)" },
  // The pass-through liability: principal (modal + providerFee) is credited here at collection —
  // NOT revenue — and debited back out at settlement when NexBill actually pays the provider.
  { module: "ppob", transactionKey: "payable", accountCode: "2121", label: "PPOB Provider Payable (Clearing)" },
  { module: "expense", transactionKey: "listrik", accountCode: "6220", label: "Expense — Listrik" },
  { module: "expense", transactionKey: "internet", accountCode: "6240", label: "Expense — Internet" },
  { module: "expense", transactionKey: "gaji", accountCode: "6110", label: "Expense — Gaji" },
  { module: "expense", transactionKey: "staf", accountCode: "6110", label: "Expense — Staf" },
  { module: "expense", transactionKey: "sewa", accountCode: "6210", label: "Expense — Sewa" },
  { module: "expense", transactionKey: "payment_gateway", accountCode: "6540", label: "Expense — Payment Gateway" },
  { module: "expense", transactionKey: "penyusutan", accountCode: "6850", label: "Expense — Penyusutan (Umum)" },
  { module: "expense", transactionKey: "operasional", accountCode: "6900", label: "Expense — Operasional (Umum)" },
  { module: "asset", transactionKey: "playstation", accountCode: "1214", label: "Asset — PlayStation" },
  { module: "asset", transactionKey: "tv", accountCode: "1221", label: "Asset — TV" },
  { module: "asset", transactionKey: "controller", accountCode: "1231", label: "Asset — Controller" },
  { module: "asset", transactionKey: "furniture", accountCode: "1241", label: "Asset — Furniture" },
  { module: "asset", transactionKey: "vehicle", accountCode: "1245", label: "Asset — Vehicle" },
  { module: "asset", transactionKey: "pc", accountCode: "1251", label: "Asset — PC Gaming / Komputer" },
  { module: "asset", transactionKey: "other", accountCode: "1244", label: "Asset — Lainnya" },
  // Utang dari Pembelian Aset yang belum/baru sebagian dibayar (lib/accounting/asset-purchase.ts).
  // Bisa dipindah ke 2220 Equipment Financing bila pembeliannya lewat leasing/cicilan panjang.
  { module: "other", transactionKey: "asset_purchase_payable", accountCode: "2163", label: "Utang Pembelian Aset" },
  { module: "asset_accum_depr", transactionKey: "playstation", accountCode: "1291", label: "Akumulasi Penyusutan — PS" },
  { module: "asset_accum_depr", transactionKey: "tv", accountCode: "1292", label: "Akumulasi Penyusutan — TV" },
  { module: "asset_accum_depr", transactionKey: "controller", accountCode: "1293", label: "Akumulasi Penyusutan — Equipment (Controller)" },
  { module: "asset_accum_depr", transactionKey: "furniture", accountCode: "1293", label: "Akumulasi Penyusutan — Equipment (Furniture)" },
  { module: "asset_accum_depr", transactionKey: "vehicle", accountCode: "1293", label: "Akumulasi Penyusutan — Equipment (Vehicle)" },
  { module: "asset_accum_depr", transactionKey: "pc", accountCode: "1294", label: "Akumulasi Penyusutan — IT (PC Gaming)" },
  { module: "asset_accum_depr", transactionKey: "other", accountCode: "1294", label: "Akumulasi Penyusutan — IT/Lainnya" },
  { module: "depreciation", transactionKey: "playstation", accountCode: "6810", label: "Beban Penyusutan — PS" },
  { module: "depreciation", transactionKey: "tv", accountCode: "6820", label: "Beban Penyusutan — TV" },
  { module: "depreciation", transactionKey: "controller", accountCode: "6830", label: "Beban Penyusutan — Equipment (Controller)" },
  { module: "depreciation", transactionKey: "furniture", accountCode: "6830", label: "Beban Penyusutan — Equipment (Furniture)" },
  { module: "depreciation", transactionKey: "vehicle", accountCode: "6830", label: "Beban Penyusutan — Equipment (Vehicle)" },
  { module: "depreciation", transactionKey: "pc", accountCode: "6840", label: "Beban Penyusutan — IT (PC Gaming)" },
  { module: "depreciation", transactionKey: "other", accountCode: "6840", label: "Beban Penyusutan — IT/Lainnya" },
  // Every value in payments.method has its own row here — this is what makes each digital
  // channel (GoPay/DANA/BukuPay/Fastpay/QRIS/Card/Transfer) land in its own GL account
  // instead of everything non-cash getting lumped into one generic "Bank" bucket, which is
  // what makes real per-channel shift-closing reconciliation possible (see shift/shift.ts).
  { module: "payment", transactionKey: "cash", accountCode: "1112", label: "Payment — Cash" },
  { module: "payment", transactionKey: "qris", accountCode: "1131", label: "Payment — QRIS" },
  { module: "payment", transactionKey: "gopay", accountCode: "1132", label: "Payment — GoPay" },
  { module: "payment", transactionKey: "dana", accountCode: "1134", label: "Payment — DANA" },
  { module: "payment", transactionKey: "bukupay", accountCode: "1136", label: "Payment — BukuPay" },
  { module: "payment", transactionKey: "card", accountCode: "1125", label: "Payment — Kartu (EDC)" },
  { module: "payment", transactionKey: "transfer", accountCode: "1121", label: "Payment — Bank Transfer" },
  // "fastpay_h2h" (account 1137) was removed from this seed on 2026-09-16 with the Fastpay
  // gateway. Outlets seeded earlier keep both the mapping row and the GL account — deliberately
  // left in place, since an account that already carries journal entries must not disappear.
  { module: "other", transactionKey: "service_charge_tax", accountCode: "4650", label: "Service Charge & Pajak" },
  { module: "other_income", transactionKey: "vendor_commission", accountCode: "4710", label: "Pendapatan Lain — Komisi Vendor" },
  { module: "other_income", transactionKey: "asset_rental", accountCode: "4720", label: "Pendapatan Lain — Sewa Tempat/Aset" },
  { module: "other_income", transactionKey: "asset_sale", accountCode: "4730", label: "Pendapatan Lain — Penjualan Aset Bekas" },
  { module: "other_income", transactionKey: "sponsorship", accountCode: "4740", label: "Pendapatan Lain — Sponsorship" },
  { module: "other_income", transactionKey: "penalty_compensation", accountCode: "4750", label: "Pendapatan Lain — Denda/Ganti Rugi" },
  { module: "other_income", transactionKey: "bank_interest_cashback", accountCode: "4760", label: "Pendapatan Lain — Bunga/Cashback" },
  { module: "other_income", transactionKey: "other", accountCode: "4770", label: "Pendapatan Lain — Umum" },
  { module: "membership_fee", transactionKey: "signup", accountCode: "4645", label: "Iuran Keanggotaan" },
  { module: "home_rental", transactionKey: "ps3", accountCode: "4810", label: "Home Rental — PS3" },
  { module: "home_rental", transactionKey: "ps4", accountCode: "4820", label: "Home Rental — PS4" },
  { module: "home_rental", transactionKey: "ps5", accountCode: "4830", label: "Home Rental — PS5" },
  { module: "home_rental", transactionKey: "playbook", accountCode: "4840", label: "Home Rental — PlayBook" },
  { module: "home_rental", transactionKey: "tv32", accountCode: "4850", label: "Home Rental — TV 32\"" },
  { module: "home_rental", transactionKey: "tv40", accountCode: "4850", label: "Home Rental — TV 40\"" },
  { module: "home_rental", transactionKey: "tv43", accountCode: "4850", label: "Home Rental — TV 43\"" },
  { module: "home_rental", transactionKey: "accessory", accountCode: "4860", label: "Home Rental — Accessory" },
  { module: "home_rental", transactionKey: "package", accountCode: "4870", label: "Home Rental — Package" },
  { module: "home_rental", transactionKey: "delivery_fee", accountCode: "4880", label: "Home Rental — Delivery/Pickup Fee" },
  { module: "home_rental", transactionKey: "late_fee", accountCode: "4890", label: "Home Rental — Late Fee" },
  { module: "home_rental", transactionKey: "damage_fee", accountCode: "4895", label: "Home Rental — Penggantian Kerusakan" },
  { module: "home_rental", transactionKey: "deposit", accountCode: "2135", label: "Home Rental — Security Deposit" },
  // In-house rental prepay ("DP"/"bayar di muka") collected via recordDeposit()/confirmDeposit()
  // in lib/payments/index.ts, before the session's real total is known. Posted as a LIABILITY
  // at collection time (postDepositJournal in postings.ts) — not revenue — then consumed/
  // reclassified into rental revenue once postSalesJournal recognizes the session. Distinct from
  // "home_rental:deposit" (2135) above, which is a separate delivery-service security deposit.
  { module: "deposit", transactionKey: "customer_deposit", accountCode: "2131", label: "Uang Muka Pelanggan (Customer Deposit)" },
];

/**
 * Seeds the default mapping rows above for an outlet — only inserts rows that don't already exist
 * (by module+transactionKey), so re-running after an owner has edited/deleted rows never resurrects
 * what they removed. Call after seedChartOfAccounts (needs the accounts to exist first).
 *
 * Fetches every account + every existing mapping ONCE up front (2 queries) and bulk-inserts
 * whatever's missing in a single statement, instead of the old one-SELECT-plus-one-INSERT-per-seed-
 * row loop (~85 seed rows -> up to ~170 sequential round-trips) — that loop, combined with
 * seedChartOfAccounts' own equivalent per-row pattern, was the actual cause of new-outlet signup
 * timing out client-side while still slowly finishing (and showing up in the database) in the
 * background. See the "pendaftaran timeout" fix note on seedChartOfAccounts in coa.ts.
 */
export async function ensureDefaultAccountMappings(outletId: string) {
  const [existingMappings, allAccounts] = await Promise.all([
    db.select().from(accountMappings).where(eq(accountMappings.outletId, outletId)),
    db.select().from(accounts).where(eq(accounts.outletId, outletId)),
  ]);
  const existingKeys = new Set(existingMappings.map((m) => `${m.module}:${m.transactionKey}`));
  const accountIdByCode = new Map(allAccounts.map((a) => [a.code, a.id]));

  const rowsToInsert = DEFAULT_MAPPING_SEED.filter((seed) => !existingKeys.has(`${seed.module}:${seed.transactionKey}`))
    .map((seed) => {
      const accountId = accountIdByCode.get(seed.accountCode);
      if (!accountId) return null; // shouldn't happen once seedChartOfAccounts has run, but don't blow up if it does
      return { outletId, module: seed.module, transactionKey: seed.transactionKey, accountId, label: seed.label, isActive: true };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);

  if (rowsToInsert.length > 0) {
    await db
      .insert(accountMappings)
      .values(rowsToInsert)
      .onConflictDoNothing({ target: [accountMappings.outletId, accountMappings.module, accountMappings.transactionKey] });
  }
}

/** Sane fallback if a payment.method somehow has no "payment" mapping row and no seed entry matches (e.g. a free-text method string coming from a non-order flow like supplier purchase payments, which only really uses "cash" or "bank"-ish strings). */
const PAYMENT_METHOD_FALLBACK_CODE: Record<string, string> = {
  cash: "1112",
  qris: "1131",
  gopay: "1132",
  dana: "1134",
  bukupay: "1136",
  card: "1125",
  transfer: "1121",
  bank: "1121", // legacy/free-text alias still used by some non-order payment flows
  /*
   * DULU "1137". Diubah ke 1131 (QRIS) pada 2026-09-21 — 1137 sudah tidak ada di DEFAULT_COA sejak
   * Fastpay dicabut (16/9), sementara baris ini tertinggal dan tidak ikut dibersihkan.
   *
   * Kenapa itu berbahaya meski channel-nya sudah mati: getAccountIdByCode MELEMPAR ERROR kalau
   * kodenya tidak ada. Jadi pada outlet yang di-seed setelah 16/9, satu pembayaran bermetode
   * fastpay_h2h akan menggagalkan seluruh posting jurnalnya, dan ordernya berakhir sebagai
   * "Belum Terposting" di Rekonsiliasi tanpa petunjuk apa pun bahwa penyebabnya sebuah kode akun
   * yatim.
   *
   * Dialihkan ke 1131 karena channel ini memang berbasis QRIS, dan Transaction Center pun sudah
   * mengelompokkannya di bawah "QRIS" (PAYMENT_METHOD_GROUP di lib/reports/transactions.ts).
   * Outlet lama yang punya baris Account Mapping eksplisit untuk fastpay_h2h TIDAK terpengaruh —
   * mapping selalu menang atas fallback ini; yang berubah hanya outlet yang mengandalkan fallback,
   * dan bagi mereka pilihannya adalah masuk ke QRIS atau gagal total.
   */
  fastpay_h2h: "1131",
  // iPaymu channels — QRIS/DANA/ShopeePay settle into the SAME "what's our QRIS/DANA/ShopeePay
  // balance" bucket regardless of which gateway processed the scan (a customer's QRIS payment
  // looks identical to the merchant whether Fastpay or iPaymu settled it), reusing the existing
  // codes above/1135 rather than fragmenting reconciliation by gateway. Mandiri/BRI VA reuse their
  // existing dedicated bank codes (1122/1123); BCA/BNI/Permata VA and Alfamart/Indomaret/hosted/
  // crossborder have no dedicated DEFAULT_COA code yet, so they fall through to the generic "1121"
  // default below — same as how Fastpay's own va_bca/va_bni/etc. already behave unmapped.
  ipaymu_qris: "1131",
  ipaymu_dana: "1134",
  ipaymu_shopeepay: "1135",
  ipaymu_va_mandiri: "1122",
  ipaymu_va_bri: "1123",
};

// Reuses the same canonical app-name labels the billing checkout picker and shift-closing
// balance-check UI use (src/lib/payments/labels.ts), so a cashBankAccounts row auto-created
// here (e.g. "GoPay") is named identically to what shows up everywhere else in the app —
// plus the "bank" legacy free-text alias some non-order payment flows still pass in.
const PAYMENT_METHOD_LABEL: Record<string, string> = { ...SHARED_PAYMENT_METHOD_LABEL, bank: "Transfer Bank" };

/**
 * Resolves the cashBankAccounts row a payment of a given method should settle
 * into, routing through the "payment" mapping module so every channel
 * (cash/qris/gopay/dana/bukupay/card/transfer/fastpay_h2h) lands in its own
 * dedicated GL account instead of every non-cash method being lumped into one
 * generic "Bank" bucket. This is what makes true per-channel shift-closing
 * reconciliation possible — without it, GoPay/DANA/BukuPay/Fastpay income all
 * commingle and can't be individually verified against the app balance.
 *
 * Lazily finds-or-creates the wrapping cashBankAccounts row for whatever GL
 * account the mapping resolves to (mirrors how the Fastpay PPOB saldo account
 * used to be looked-up/created ad hoc, just generalized to every channel) —
 * so this works correctly on day one for a brand-new outlet with zero
 * cashBankAccounts rows, and self-heals for an existing outlet that predates
 * this per-channel routing (its historical payments already posted to the
 * old lumped Bank account and are not retroactively migrated; only new
 * payments from now on route to the correct channel).
 */
/**
 * Versi HANYA-BACA dari getCashBankAccountIdForPaymentMethod di bawah — untuk memberi tahu pemakai
 * ke akun mana uangnya akan masuk, SEBELUM pembayarannya benar-benar dibuat.
 *
 * Kenapa perlu fungsi terpisah: getCashBankAccountIdForPaymentMethod MEMBUAT baris cashBankAccounts
 * kalau belum ada. Perilaku itu benar saat memproses pembayaran sungguhan, tapi menjadi efek
 * samping yang tidak diinginkan kalau dipanggil hanya untuk menampilkan label di layar — sekadar
 * membuka halaman Piutang tidak boleh menambah akun kas baru ke buku besar outlet.
 *
 * Dibuat untuk tab Piutang (AR), yang sebelumnya sama sekali tidak menyebutkan ke kas mana
 * pelunasan akan masuk. Pemilik outlet menanyakannya secara langsung, dan memang tidak ada satu pun
 * petunjuk di layar itu — padahal jawabannya menentukan laci kas mana yang saldonya bertambah.
 */
export async function previewPaymentDestinationAccount(
  outletId: string,
  method: string,
  dbc: DbOrTx = db
): Promise<{ code: string; name: string } | null> {
  const key = method.toLowerCase();
  const fallbackCode = PAYMENT_METHOD_FALLBACK_CODE[key] ?? "1121";
  const accountId = await getMappedAccountId(outletId, "payment", key, fallbackCode, dbc);
  const [account] = await dbc.select({ code: accounts.code, name: accounts.name }).from(accounts).where(eq(accounts.id, accountId)).limit(1);
  if (!account) return null;

  // Nama baris cashBankAccounts (kalau sudah ada) lebih dikenal pemakai daripada nama akun COA-nya,
  // karena itulah nama yang muncul di tutup shift dan di form pengeluaran.
  const [wrapper] = await dbc
    .select({ name: cashBankAccounts.name })
    .from(cashBankAccounts)
    .where(and(eq(cashBankAccounts.outletId, outletId), eq(cashBankAccounts.accountId, accountId)))
    .limit(1);

  return { code: account.code, name: wrapper?.name ?? PAYMENT_METHOD_LABEL[key] ?? account.name };
}

export async function getCashBankAccountIdForPaymentMethod(outletId: string, method: string, dbc: DbOrTx = db): Promise<string> {
  const key = method.toLowerCase();
  const fallbackCode = PAYMENT_METHOD_FALLBACK_CODE[key] ?? "1121";
  const accountId = await getMappedAccountId(outletId, "payment", key, fallbackCode, dbc);

  const [existing] = await dbc
    .select()
    .from(cashBankAccounts)
    .where(and(eq(cashBankAccounts.outletId, outletId), eq(cashBankAccounts.accountId, accountId)))
    .limit(1);
  if (existing) return existing.id;

  const [account] = await dbc.select().from(accounts).where(eq(accounts.id, accountId)).limit(1);
  const [inserted] = await dbc
    .insert(cashBankAccounts)
    .values({
      outletId,
      name: PAYMENT_METHOD_LABEL[key] ?? account?.name ?? "Channel Pembayaran",
      type: key === "cash" ? "cash" : "bank",
      accountId,
    })
    .returning();
  return inserted.id;
}
