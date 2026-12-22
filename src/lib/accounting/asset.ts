import { db } from "@/db/client";
import { fixedAssets, assetDepreciationEntries, assetMaintenanceLogs, assetMaintenancePartsUsed, cashBankAccounts, rentalUnits, products, stockMovements } from "@/db/schema";
import { eq, and, ne, sql } from "drizzle-orm";
import { postJournal, JournalLineInput, lockEntity } from "./journal";
import { EXPENSE_PAYABLE_ACCOUNT_CODE } from "./coa";
import { getMappedAccountId } from "./account-mapping";
import { logAudit } from "@/lib/audit/log";
import { createExpense, submitExpense } from "./expense";
import { describeError } from "@/lib/api/error";
import { onStockIn, onStockOut } from "@/lib/inventory/costing";

/**
 * Fixed Asset register + straight-line depreciation engine. Mirrors the
 * expense engine's pay-now-vs-payable pattern for acquisition, posts a
 * balanced Dr Beban Penyusutan / Cr Akumulasi Penyusutan journal per
 * depreciation run (idempotent per period), and a balanced gain/loss journal
 * on disposal that fully removes the asset from the books. No approval
 * workflow here (unlike Expense) — asset purchases are infrequent enough that
 * owner/manager/accountant creating them directly is the practical default;
 * revisit if that stops being true.
 *
 * Every account here is resolved per fixedAssets.category through the Account
 * Mapping table (module "asset" / "asset_accum_depr" / "depreciation") instead
 * of one hardcoded code, so a PS4 rig, a TV and a delivery motorbike each land
 * on their own asset/accumulated-depreciation/depreciation-expense accounts —
 * see account-mapping.ts's DEFAULT_MAPPING_SEED for the fallback codes.
 */

const round = (n: number) => Math.round(n);

async function assetAccountId(outletId: string, category: string): Promise<string> {
  const fallback: Record<string, string> = { playstation: "1214", tv: "1221", controller: "1231", furniture: "1241", vehicle: "1245", pc: "1251", other: "1244" };
  return getMappedAccountId(outletId, "asset", category, fallback[category] ?? "1244");
}
async function accumDeprAccountId(outletId: string, category: string): Promise<string> {
  const fallback: Record<string, string> = { playstation: "1291", tv: "1292", controller: "1293", furniture: "1293", vehicle: "1293", pc: "1294", other: "1294" };
  return getMappedAccountId(outletId, "asset_accum_depr", category, fallback[category] ?? "1294");
}
async function deprExpenseAccountId(outletId: string, category: string): Promise<string> {
  const fallback: Record<string, string> = { playstation: "6810", tv: "6820", controller: "6830", furniture: "6830", vehicle: "6830", pc: "6840", other: "6840" };
  return getMappedAccountId(outletId, "depreciation", category, fallback[category] ?? "6840");
}

async function getCashBankGlAccountId(cashBankAccountId: string): Promise<string> {
  const [row] = await db.select().from(cashBankAccounts).where(eq(cashBankAccounts.id, cashBankAccountId)).limit(1);
  if (!row) throw new Error(`Akun kas/bank ${cashBankAccountId} tidak ditemukan.`);
  return row.accountId;
}

export interface CreateFixedAssetInput {
  outletId: string;
  name: string;
  category: "playstation" | "tv" | "controller" | "furniture" | "vehicle" | "pc" | "other";
  rentalUnitId?: string;
  acquisitionDate?: string;
  acquisitionCost: number;
  salvageValue?: number;
  usefulLifeMonths: number;
  supplierId?: string;
  notes?: string;
  staffUserId?: string;
  recordAsPayable?: boolean;
  paymentMethod?: "cash" | "bank" | "transfer" | "qris";
  cashBankAccountId?: string;
}

/**
 * Registers the asset and posts its acquisition journal — Dr 1500 Peralatan / Cr Kas-Bank (paid now) or Cr Hutang (recorded as payable).
 *
 * @deprecated No longer called by the app: every new asset goes through createAssetPurchase
 * (lib/accounting/asset-purchase.ts), which validates outlet ownership of the supplier/kas/unit and
 * gives a payable a document that Accounting → Utang can pay. Kept for scripts/history only.
 */
export async function createFixedAsset(input: CreateFixedAssetInput) {
  if (input.acquisitionCost <= 0) throw new Error("Harga perolehan harus lebih dari 0.");
  if (input.usefulLifeMonths <= 0) throw new Error("Umur ekonomis (bulan) harus lebih dari 0.");
  if (!input.recordAsPayable && !input.cashBankAccountId) {
    throw new Error("Pilih akun kas/bank untuk pembayaran, atau centang 'Catat sebagai hutang'.");
  }

  const [asset] = await db
    .insert(fixedAssets)
    .values({
      outletId: input.outletId,
      name: input.name,
      category: input.category,
      rentalUnitId: input.rentalUnitId,
      acquisitionDate: input.acquisitionDate ?? new Date().toISOString(),
      acquisitionCost: input.acquisitionCost,
      salvageValue: input.salvageValue ?? 0,
      usefulLifeMonths: input.usefulLifeMonths,
      supplierId: input.supplierId,
      notes: input.notes,
      staffUserId: input.staffUserId,
    })
    .returning();

  const assetGlAccountId = await assetAccountId(input.outletId, input.category);

  let journalId: string;
  if (input.recordAsPayable) {
    journalId = await postJournal({
      outletId: input.outletId,
      reference: `ASSET-${asset.id.slice(0, 8)}`,
      description: `Perolehan aset — ${input.name} (hutang)`,
      sourceType: "asset_purchase",
      sourceId: asset.id,
      staffUserId: input.staffUserId,
      lines: [
        { accountId: assetGlAccountId, debit: round(input.acquisitionCost), credit: 0, description: input.name },
        { accountCode: EXPENSE_PAYABLE_ACCOUNT_CODE, debit: 0, credit: round(input.acquisitionCost), description: "Hutang pembelian aset" },
      ],
    });
  } else {
    const cashBankGlAccountId = await getCashBankGlAccountId(input.cashBankAccountId!);
    journalId = await postJournal({
      outletId: input.outletId,
      reference: `ASSET-${asset.id.slice(0, 8)}`,
      description: `Perolehan aset — ${input.name}`,
      sourceType: "asset_purchase",
      sourceId: asset.id,
      staffUserId: input.staffUserId,
      lines: [
        { accountId: assetGlAccountId, debit: round(input.acquisitionCost), credit: 0, description: input.name },
        { accountId: cashBankGlAccountId, debit: 0, credit: round(input.acquisitionCost), description: `Pembayaran (${input.paymentMethod ?? "cash"})` },
      ],
    });
  }

  const [updated] = await db.update(fixedAssets).set({ journalEntryId: journalId }).where(eq(fixedAssets.id, asset.id)).returning();
  await logAudit({ outletId: input.outletId, staffUserId: input.staffUserId, action: "create_fixed_asset", entityType: "fixed_asset", entityId: asset.id, after: { name: input.name, acquisitionCost: input.acquisitionCost } });
  return updated;
}

/** Runs one depreciation period for one asset — straight-line, capped so accumulated depreciation never exceeds (cost - salvage). Idempotent: throws if this period was already run. */
export async function runDepreciation(fixedAssetId: string, period: string, staffUserId?: string) {
  // One transaction holding a lock on this asset, with the "already run for this period?" check made
  // AFTER the lock: two clicks on Jalankan Penyusutan (or the bulk run overlapping a single run)
  // used to both pass the check and post the same period's depreciation twice.
  const result = await db.transaction(async (tx) => {
  await lockEntity(tx, `fixed_asset:${fixedAssetId}`);
  const [asset] = await tx.select().from(fixedAssets).where(eq(fixedAssets.id, fixedAssetId)).limit(1);
  if (!asset) throw new Error("Aset tidak ditemukan.");
  if (asset.status === "disposed") throw new Error("Aset sudah dilepas (disposed) — tidak bisa didepresiasi lagi.");

  const [existing] = await tx
    .select()
    .from(assetDepreciationEntries)
    .where(and(eq(assetDepreciationEntries.fixedAssetId, fixedAssetId), eq(assetDepreciationEntries.period, period)))
    .limit(1);
  if (existing) throw new Error(`Depresiasi periode ${period} untuk aset ini sudah pernah dijalankan.`);

  const depreciableBase = asset.acquisitionCost - asset.salvageValue;
  const monthlyAmount = depreciableBase / asset.usefulLifeMonths;
  const remaining = depreciableBase - asset.accumulatedDepreciation;
  if (remaining <= 0) throw new Error("Aset sudah terdepresiasi penuh (fully depreciated).");
  const amount = round(Math.min(monthlyAmount, remaining));
  if (amount <= 0) throw new Error("Nilai depresiasi periode ini nol — tidak ada jurnal yang diposting.");

  const journalId = await postJournal({
    outletId: asset.outletId,
    reference: `DEP-${asset.id.slice(0, 8)}-${period}`,
    description: `Penyusutan ${asset.name} — periode ${period}`,
    sourceType: "depreciation",
    sourceId: asset.id,
    staffUserId,
    lines: [
      { accountId: await deprExpenseAccountId(asset.outletId, asset.category), debit: amount, credit: 0, description: asset.name },
      { accountId: await accumDeprAccountId(asset.outletId, asset.category), debit: 0, credit: amount, description: "Akumulasi penyusutan" },
    ],
  }, tx);

  await tx.insert(assetDepreciationEntries).values({ fixedAssetId, period, amount, journalEntryId: journalId });
  await tx.update(fixedAssets).set({ accumulatedDepreciation: asset.accumulatedDepreciation + amount }).where(eq(fixedAssets.id, fixedAssetId));
  return { journalId, amount, outletId: asset.outletId };
  });
  await logAudit({ outletId: result.outletId, staffUserId, action: "run_depreciation", entityType: "fixed_asset", entityId: fixedAssetId, after: { period, amount: result.amount } });
  return { journalId: result.journalId, amount: result.amount };
}

/** Runs depreciation for every active asset in the outlet for one period — skips (records the error, doesn't abort) assets already run or fully depreciated. */
export async function runDepreciationForAllAssets(outletId: string, period: string, staffUserId?: string) {
  const assets = await db.select().from(fixedAssets).where(and(eq(fixedAssets.outletId, outletId), eq(fixedAssets.status, "active")));
  const results: { fixedAssetId: string; name: string; amount: number | null; error?: string }[] = [];
  for (const asset of assets) {
    try {
      const r = await runDepreciation(asset.id, period, staffUserId);
      results.push({ fixedAssetId: asset.id, name: asset.name, amount: r.amount });
    } catch (err: unknown) {
      results.push({ fixedAssetId: asset.id, name: asset.name, amount: null, error: describeError(err) });
    }
  }
  return results;
}

/**
 * Disposes an asset — posts a balanced journal that removes the full
 * acquisition cost and accumulated depreciation from the books, records any
 * cash received, and plugs the difference as a gain (credit 4200) or loss
 * (debit 8300 Loss on Asset Disposal) so debits always equal credits
 * regardless of sale price vs book value.
 */
export async function disposeAsset(fixedAssetId: string, disposalAmount: number, reason: string, staffUserId: string, cashBankAccountId?: string) {
  // Same lock-then-recheck as runDepreciation: a double-clicked Lepas Aset used to post the disposal twice.
  const { asset, updated, gainLoss } = await db.transaction(async (tx) => {
  await lockEntity(tx, `fixed_asset:${fixedAssetId}`);
  const [asset] = await tx.select().from(fixedAssets).where(eq(fixedAssets.id, fixedAssetId)).limit(1);
  if (!asset) throw new Error("Aset tidak ditemukan.");
  if (asset.status === "disposed") throw new Error("Aset sudah dilepas sebelumnya.");
  if (disposalAmount > 0 && !cashBankAccountId) throw new Error("Pilih akun kas/bank untuk menerima hasil pelepasan aset.");

  const bookValue = asset.acquisitionCost - asset.accumulatedDepreciation;
  const gainLoss = disposalAmount - bookValue; // positive = gain (credit 7200), negative = loss (debit 8300)

  const lines: JournalLineInput[] = [
    { accountId: await accumDeprAccountId(asset.outletId, asset.category), debit: round(asset.accumulatedDepreciation), credit: 0, description: "Hapus akumulasi penyusutan" },
  ];
  if (disposalAmount > 0) {
    const cashBankGlAccountId = await getCashBankGlAccountId(cashBankAccountId!);
    lines.push({ accountId: cashBankGlAccountId, debit: round(disposalAmount), credit: 0, description: "Hasil pelepasan aset" });
  }
  if (gainLoss < 0) {
    lines.push({ accountCode: "8300", debit: round(-gainLoss), credit: 0, description: "Rugi pelepasan aset" });
  } else if (gainLoss > 0) {
    lines.push({ accountCode: "7200", debit: 0, credit: round(gainLoss), description: "Untung pelepasan aset" });
  }
  lines.push({ accountId: await assetAccountId(asset.outletId, asset.category), debit: 0, credit: round(asset.acquisitionCost), description: "Hapus nilai perolehan aset" });

  const journalId = await postJournal({
    outletId: asset.outletId,
    reference: `DISPOSE-${asset.id.slice(0, 8)}`,
    description: `Pelepasan aset — ${asset.name} (${reason})`,
    sourceType: "asset_disposal",
    sourceId: asset.id,
    staffUserId,
    lines,
  }, tx);

  const [updated] = await tx
    .update(fixedAssets)
    .set({ status: "disposed", disposalDate: new Date().toISOString(), disposalAmount, disposalReason: reason, disposalJournalEntryId: journalId })
    .where(eq(fixedAssets.id, fixedAssetId))
    .returning();
  return { asset, updated, gainLoss };
  });

  await logAudit({ outletId: asset.outletId, staffUserId, action: "dispose_asset", entityType: "fixed_asset", entityId: fixedAssetId, after: { disposalAmount, reason, gainLoss } });
  return updated;
}

export interface LogMaintenanceInput {
  fixedAssetId: string;
  description: string;
  cost?: number;
  staffUserId?: string;
  /** When true and cost > 0, also creates + submits a real Expense (ties Asset > Maintenance into the Expense Management module). */
  createExpenseFor?: boolean;
  accountId?: string;
  cashBankAccountId?: string;
  paymentMethod?: "cash" | "bank" | "transfer" | "qris";
  /** Short free-text tag for the ticket list (e.g. "Analog stick kanan drift"). */
  damageLabel?: string;
  damageType?: "fisik" | "elektronik" | "konektor_port" | "software_firmware" | "baterai_power" | "lainnya";
  damageSeverity?: "rusak_ringan" | "rusak_berat" | "tidak_bisa_diperbaiki";
}

export async function logMaintenance(input: LogMaintenanceInput) {
  const [asset] = await db.select().from(fixedAssets).where(eq(fixedAssets.id, input.fixedAssetId)).limit(1);
  if (!asset) throw new Error("Aset tidak ditemukan.");

  let expenseId: string | undefined;
  if (input.createExpenseFor && (input.cost ?? 0) > 0) {
    if (!input.accountId) throw new Error("Pilih akun beban untuk membuat expense maintenance.");
    const expense = await createExpense({
      outletId: asset.outletId,
      accountId: input.accountId,
      category: "Maintenance",
      description: `Maintenance ${asset.name} — ${input.description}`,
      amount: input.cost!,
      paymentMethod: input.paymentMethod,
      cashBankAccountId: input.cashBankAccountId,
      recordAsPayable: !input.cashBankAccountId,
      rentalUnitId: asset.rentalUnitId ?? undefined,
      staffUserId: input.staffUserId,
    });
    await submitExpense(expense.id, input.staffUserId);
    expenseId = expense.id;
  }

  const [log] = await db
    .insert(assetMaintenanceLogs)
    .values({
      fixedAssetId: input.fixedAssetId,
      status: "queued",
      description: input.description,
      cost: input.cost ?? 0,
      expenseId,
      staffUserId: input.staffUserId,
      damageLabel: input.damageLabel || null,
      damageType: input.damageType || null,
      damageSeverity: input.damageSeverity || null,
    })
    .returning();

  await syncAssetMaintenanceStatus(input.fixedAssetId);
  await logAudit({ outletId: asset.outletId, staffUserId: input.staffUserId, action: "log_asset_maintenance", entityType: "fixed_asset", entityId: input.fixedAssetId, after: { description: input.description, cost: input.cost } });
  return log;
}

/**
 * Re-derives fixedAssets.status from its maintenance tickets: "under_maintenance" while any
 * ticket is still queued/in_progress, back to "active" the moment none are. Called after every
 * ticket create/status-change/delete so the asset row always reflects reality without the caller
 * having to remember to flip it manually. Never touches a "disposed" asset either direction —
 * disposal is a terminal state that maintenance activity shouldn't be able to resurrect from.
 */
async function syncAssetMaintenanceStatus(fixedAssetId: string): Promise<void> {
  const [asset] = await db.select().from(fixedAssets).where(eq(fixedAssets.id, fixedAssetId)).limit(1);
  if (!asset || asset.status === "disposed") return;
  const openTickets = await db
    .select({ id: assetMaintenanceLogs.id })
    .from(assetMaintenanceLogs)
    .where(and(eq(assetMaintenanceLogs.fixedAssetId, fixedAssetId), ne(assetMaintenanceLogs.status, "done")));
  const shouldBeUnderMaintenance = openTickets.length > 0;
  const nextStatus = shouldBeUnderMaintenance ? "under_maintenance" : "active";
  if (asset.status !== nextStatus) {
    await db.update(fixedAssets).set({ status: nextStatus }).where(eq(fixedAssets.id, fixedAssetId));
  }

  // Mirror onto the linked rental unit (if this asset is tied to one via fixedAssets.rentalUnitId)
  // so the Rental dashboard's maintenance badge stays in sync with the ticket workflow automatically
  // — creating a ticket here is what puts the unit into "maintenance" (see
  // src/app/dashboard/rental/page.tsx's toggleMaintenance(), which now deep-links into this module
  // instead of just flipping the flag locally), and marking the last open ticket "done" is what
  // brings it back to "available", with no separate manual step required on the Rental page.
  // Deliberately never touches a unit that's currently "occupied" (a live session shouldn't be
  // silently reclassified out from under the cashier) — an edge case that shouldn't arise in
  // practice since the Rental page already blocks starting a maintenance ticket on an occupied
  // unit, but this keeps the sync safe even if a ticket is created some other way (e.g. directly
  // from the Assets page's own "+ Maintenance" shortcut).
  if (asset.rentalUnitId) {
    const [unit] = await db.select({ status: rentalUnits.status }).from(rentalUnits).where(eq(rentalUnits.id, asset.rentalUnitId)).limit(1);
    if (unit && unit.status !== "occupied") {
      if (shouldBeUnderMaintenance && unit.status !== "maintenance") {
        await db.update(rentalUnits).set({ status: "maintenance" }).where(eq(rentalUnits.id, asset.rentalUnitId));
      } else if (!shouldBeUnderMaintenance && unit.status === "maintenance") {
        await db.update(rentalUnits).set({ status: "available" }).where(eq(rentalUnits.id, asset.rentalUnitId));
      }
    }
  }
}

/**
 * Moves a maintenance ticket through the repair workflow: queued ("Masuk Maintenance") ->
 * in_progress ("Proses") -> done ("Selesai"). Stamps startedAt/completedAt on the way past each
 * stage (idempotent — re-entering a stage doesn't overwrite an already-set timestamp), then
 * re-syncs the parent asset's status. Allows queued -> done directly too (some repairs are
 * finished in one visit with no separate "in progress" window worth recording).
 */
export async function updateMaintenanceStatus(logId: string, nextStatus: "queued" | "in_progress" | "done", staffUserId?: string) {
  const [log] = await db.select().from(assetMaintenanceLogs).where(eq(assetMaintenanceLogs.id, logId)).limit(1);
  if (!log) throw new Error("Tiket maintenance tidak ditemukan.");
  const patch: Record<string, unknown> = { status: nextStatus };
  const nowIsoStr = new Date().toISOString();
  if (nextStatus === "in_progress" && !log.startedAt) patch.startedAt = nowIsoStr;
  if (nextStatus === "done" && !log.completedAt) patch.completedAt = nowIsoStr;
  await db.update(assetMaintenanceLogs).set(patch).where(eq(assetMaintenanceLogs.id, logId));
  await syncAssetMaintenanceStatus(log.fixedAssetId);
  const [asset] = await db.select({ outletId: fixedAssets.outletId }).from(fixedAssets).where(eq(fixedAssets.id, log.fixedAssetId)).limit(1);
  if (asset) {
    await logAudit({ outletId: asset.outletId, staffUserId, action: "update_maintenance_status", entityType: "asset_maintenance_log", entityId: logId, before: { status: log.status }, after: { status: nextStatus } });
  }
  const [updated] = await db.select().from(assetMaintenanceLogs).where(eq(assetMaintenanceLogs.id, logId)).limit(1);
  return updated;
}

/**
 * Edits a ticket's description/cost. Cost is locked once an Expense has already been posted for
 * it (expenseId set) — changing the number here would silently desync from the real accounting
 * entry, so that case just returns an error pointing at the Expense page instead of half-fixing
 * one side of a two-sided record.
 */
export async function updateMaintenanceLog(
  logId: string,
  patch: {
    description?: string;
    cost?: number;
    damageLabel?: string | null;
    damageType?: string | null;
    damageSeverity?: string | null;
  }
) {
  const [log] = await db.select().from(assetMaintenanceLogs).where(eq(assetMaintenanceLogs.id, logId)).limit(1);
  if (!log) throw new Error("Tiket maintenance tidak ditemukan.");
  const next: Record<string, unknown> = {};
  if (patch.description !== undefined) {
    if (!patch.description.trim()) throw new Error("Deskripsi tidak boleh kosong.");
    next.description = patch.description;
  }
  if (patch.cost !== undefined && patch.cost !== log.cost) {
    if (log.expenseId) throw new Error("Biaya tiket ini sudah tercatat sebagai Expense — ubah nominalnya lewat halaman Expense, bukan dari sini.");
    next.cost = patch.cost;
  }
  if (patch.damageLabel !== undefined) next.damageLabel = patch.damageLabel || null;
  if (patch.damageType !== undefined) next.damageType = patch.damageType || null;
  if (patch.damageSeverity !== undefined) next.damageSeverity = patch.damageSeverity || null;
  if (Object.keys(next).length === 0) return log;
  const [updated] = await db.update(assetMaintenanceLogs).set(next).where(eq(assetMaintenanceLogs.id, logId)).returning();
  return updated;
}

/**
 * Deletes a maintenance ticket outright — blocked if an Expense was already posted for it, to
 * protect the accounting trail (that Expense would be left pointing at a deleted log with no
 * clean way to reconcile it). Re-syncs the parent asset's status afterward, since deleting the
 * last open ticket for an asset should bring it back to "active".
 */
export async function deleteMaintenanceLog(logId: string): Promise<{ fixedAssetId: string }> {
  const [log] = await db.select().from(assetMaintenanceLogs).where(eq(assetMaintenanceLogs.id, logId)).limit(1);
  if (!log) throw new Error("Tiket maintenance tidak ditemukan.");
  if (log.expenseId) throw new Error("Tidak bisa dihapus: tiket ini sudah tercatat sebagai Expense. Batalkan/void Expense-nya dulu di halaman Expense.");

  // Restock every spare part still attached to this ticket first — assetMaintenancePartsUsed has
  // a foreign key to this row (no cascade), so leaving them in place would fail the delete below
  // with a raw DB constraint error instead of this clean, translated one; restocking also means
  // deleting a ticket by mistake doesn't quietly leave parts marked as consumed forever.
  const attachedParts = await db.select().from(assetMaintenancePartsUsed).where(eq(assetMaintenancePartsUsed.maintenanceLogId, logId));
  for (const part of attachedParts) {
    await removeMaintenancePart(part.id);
  }

  await db.delete(assetMaintenanceLogs).where(eq(assetMaintenanceLogs.id, logId));
  await syncAssetMaintenanceStatus(log.fixedAssetId);
  return { fixedAssetId: log.fixedAssetId };
}

/**
 * Attaches one spare part/component to a repair ticket, decrementing stock immediately (parts are
 * treated as "used" the moment a technician pulls them for this repair, not deferred to ticket
 * completion) and recording a stockMovements row so it shows up in the normal stock ledger. Reuses
 * the "adjustment" movement type rather than adding a new enum value — same semantics (a manual
 * stock decrease that isn't a sale), distinguishable via the note text and refOrderId pointing at
 * the maintenance ticket. Throws (rather than allowing negative stock) if not enough is on hand.
 *
 * Deliberately does NOT roll this cost into assetMaintenanceLogs.cost automatically — that field
 * is a manually-entered number (typically labor/service cost) that gets locked once an Expense is
 * posted for it (see updateMaintenanceLog), and silently adding to it here could double-count if a
 * ticket already has its cost set. Parts cost is surfaced separately in the UI instead.
 */
export async function addMaintenancePart(input: { maintenanceLogId: string; productId: string; qty: number; staffUserId?: string }) {
  if (!Number.isFinite(input.qty) || input.qty <= 0) throw new Error("Jumlah sparepart harus lebih dari 0.");

  const [log] = await db.select().from(assetMaintenanceLogs).where(eq(assetMaintenanceLogs.id, input.maintenanceLogId)).limit(1);
  if (!log) throw new Error("Tiket maintenance tidak ditemukan.");

  const [product] = await db.select().from(products).where(eq(products.id, input.productId)).limit(1);
  if (!product) throw new Error("Sparepart/komponen tidak ditemukan.");
  if (product.stockQty < input.qty) throw new Error(`Stok "${product.name}" tidak cukup (sisa ${product.stockQty}).`);

  const [asset] = await db.select({ outletId: fixedAssets.outletId, name: fixedAssets.name }).from(fixedAssets).where(eq(fixedAssets.id, log.fixedAssetId)).limit(1);

  // FIFO outlets: the part is valued at the oldest layer(s) it consumes; rata-rata: harga modal.
  const fifo = await onStockOut(db, { productId: input.productId, qty: input.qty });
  const [partUsed] = await db
    .insert(assetMaintenancePartsUsed)
    .values({ maintenanceLogId: input.maintenanceLogId, productId: input.productId, qty: input.qty, unitCost: fifo ? fifo.unitCost : product.costPrice ?? 0, staffUserId: input.staffUserId })
    .returning();

  await db.insert(stockMovements).values({
    productId: input.productId,
    type: "adjustment",
    qty: -Math.abs(input.qty),
    note: `Dipakai untuk perbaikan${asset ? ` — ${asset.name}` : ""} (tiket ${input.maintenanceLogId.slice(0, 8)})`,
    refOrderId: input.maintenanceLogId,
    staffUserId: input.staffUserId,
  });
  await db.update(products).set({ stockQty: sql`${products.stockQty} - ${input.qty}` }).where(eq(products.id, input.productId));

  if (asset) {
    await logAudit({
      outletId: asset.outletId,
      staffUserId: input.staffUserId,
      action: "add_maintenance_part",
      entityType: "asset_maintenance_log",
      entityId: input.maintenanceLogId,
      after: { productId: input.productId, productName: product.name, qty: input.qty },
    });
  }
  return partUsed;
}

/** Un-attaches a spare part usage and restores its qty to stock — e.g. the wrong part was logged. */
export async function removeMaintenancePart(partUsedId: string, staffUserId?: string) {
  const [partUsed] = await db.select().from(assetMaintenancePartsUsed).where(eq(assetMaintenancePartsUsed.id, partUsedId)).limit(1);
  if (!partUsed) throw new Error("Data pemakaian sparepart tidak ditemukan.");

  await db.delete(assetMaintenancePartsUsed).where(eq(assetMaintenancePartsUsed.id, partUsedId));
  await onStockIn(db, { productId: partUsed.productId, qty: partUsed.qty, unitCost: partUsed.unitCost, source: "restock", refId: partUsed.maintenanceLogId });
  await db.insert(stockMovements).values({
    productId: partUsed.productId,
    type: "adjustment",
    qty: partUsed.qty,
    note: `Batal pakai sparepart untuk perbaikan (tiket ${partUsed.maintenanceLogId.slice(0, 8)})`,
    refOrderId: partUsed.maintenanceLogId,
    staffUserId,
  });
  await db.update(products).set({ stockQty: sql`${products.stockQty} + ${partUsed.qty}` }).where(eq(products.id, partUsed.productId));
  return { maintenanceLogId: partUsed.maintenanceLogId, productId: partUsed.productId };
}
