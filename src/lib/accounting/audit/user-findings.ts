import { and, eq, gte, inArray, like } from "drizzle-orm";
import { db } from "@/db/client";
import { auditLogs, orderItems, orders, products, purchaseInvoices, staffUsers, stockMovements, stockOpnameItems, stockOpnames } from "@/db/schema";
import { REVERSAL_NOTE_PREFIX } from "@/lib/inventory/movement-reversal-rules";
import {
  ACTION_RULES,
  AUDITED_ACTIONS,
  MASS_ZERO_MIN_ITEMS,
  originatorFromSnapshot,
  summarizeFindingsByStaff,
  type StaffFindingSummary,
  type UserFinding,
} from "./user-findings-rules";

/**
 * Internal Control › Kesalahan per user (tab Audit) — lihat user-findings-rules.ts. Hanya membaca:
 * log audit, baris kartu stok yang dibatalkan, dan stock opname yang mengenolkan banyak produk.
 */

const ACTION_TEXT: Record<string, string> = {
  delete_order: "Transaksi dihapus permanen",
  void_order: "Transaksi di-void",
  void_item: "Item transaksi di-void",
  delete_order_item: "Item dihapus dari transaksi lunas",
  cancel_kitchen_item: "Pesanan dapur dibatalkan",
  refund_order: "Transaksi di-refund",
  correct_payment: "Pembayaran dikoreksi",
  correct_rental_charge: "Nominal rental dikoreksi",
  correct_order_date: "Tanggal transaksi dikoreksi",
  edit_purchase_invoice: "Invoice belanja diedit",
  cancel_purchase_invoice: "Invoice belanja dibatalkan",
  permanently_delete_purchase_invoice: "Invoice belanja dihapus permanen",
  cancel_purchase_order: "PO yang sudah diterima dibatalkan",
  edit_stock_opname: "Hasil stock opname dikoreksi",
  delete_stock_opname: "Stock opname dihapus",
  ledger_journal_void: "Jurnal dihapus dari rincian akun",
  manual_discount: "Diskon manual",
  edit_shift: "Data shift diubah",
  delete_shift: "Shift dihapus",
  edit_ppob_transaction: "Transaksi PPOB diubah",
  void_ppob_transaction: "Transaksi PPOB di-void",
  delete_ppob_transaction: "Transaksi PPOB dihapus",
  void_cash_deposit: "Setoran kas dibatalkan",
  edit_cash_deposit: "Setoran kas diubah",
  void_cash_transfer: "Pindah kas dibatalkan",
  edit_cash_transfer: "Pindah kas diubah",
};

const parse = (raw: string | null): unknown => {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const reasonOf = (after: unknown): string => {
  const r = (after && typeof after === "object" ? (after as Record<string, unknown>).reason : null) as unknown;
  return typeof r === "string" && r.trim() ? ` — ${r.trim().slice(0, 120)}` : "";
};

function hrefFor(entityType: string, entityId: string | null): string | undefined {
  if (!entityId) return undefined;
  if (entityType === "order") return `/dashboard/transactions?orderId=${encodeURIComponent(entityId)}`;
  if (entityType === "purchase_invoice" || entityType === "purchase_order") return "/dashboard/inventory?tab=belanja";
  if (entityType === "stock_opname") return `/dashboard/inventory?opname=${encodeURIComponent(entityId)}`;
  if (entityType === "journal_entry") return "/dashboard/accounting?tab=jurnal";
  if (entityType === "shift") return "/dashboard/shift";
  return undefined;
}

async function staffOfDocuments(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const uniq = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < uniq.length; i += 500) {
    const chunk = uniq.slice(i, i + 500);
    for (const r of await db.select({ id: orders.id, s: orders.staffUserId }).from(orders).where(inArray(orders.id, chunk))) if (r.s) out.set(r.id, r.s);
    for (const r of await db.select({ id: purchaseInvoices.id, s: purchaseInvoices.staffUserId }).from(purchaseInvoices).where(inArray(purchaseInvoices.id, chunk))) if (r.s) out.set(r.id, r.s);
    for (const r of await db.select({ id: stockOpnames.id, s: stockOpnames.staffUserId }).from(stockOpnames).where(inArray(stockOpnames.id, chunk))) if (r.s) out.set(r.id, r.s);
  }
  return out;
}

export interface UserFindingsReport {
  days: number;
  since: string;
  findings: (UserFinding & { actorName: string | null; originatorName: string | null })[];
  staff: (StaffFindingSummary & { name: string; role: string | null })[];
}

export async function getUserFindings(outletId: string, days: number): Promise<UserFindingsReport> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const findings: UserFinding[] = [];

  // 1) Log audit: koreksi & aksi berisiko.
  const logs = await db
    .select()
    .from(auditLogs)
    .where(and(eq(auditLogs.outletId, outletId), gte(auditLogs.createdAt, since), inArray(auditLogs.action, AUDITED_ACTIONS)));
  const orderItemIds = logs.filter((l) => l.entityType === "order_item" && l.entityId).map((l) => l.entityId as string);
  const itemOrder = new Map<string, string>();
  for (let i = 0; i < orderItemIds.length; i += 500) {
    for (const r of await db.select({ id: orderItems.id, orderId: orderItems.orderId }).from(orderItems).where(inArray(orderItems.id, orderItemIds.slice(i, i + 500)))) itemOrder.set(r.id, r.orderId);
  }
  const docStaff = await staffOfDocuments([...logs.map((l) => l.entityId ?? ""), ...itemOrder.values()]);
  for (const l of logs) {
    const rule = ACTION_RULES[l.action];
    if (!rule) continue;
    const before = parse(l.beforeData);
    const after = parse(l.afterData);
    const docId = l.entityType === "order_item" && l.entityId ? itemOrder.get(l.entityId) ?? null : l.entityId;
    const originatorId = originatorFromSnapshot(l.action, before) ?? (docId ? docStaff.get(docId) ?? null : null);
    findings.push({
      category: rule.category,
      severity: rule.severity,
      at: l.createdAt,
      actorId: l.staffUserId,
      originatorId,
      entityType: l.entityType === "order_item" ? "order" : l.entityType,
      entityId: docId,
      detail: `${ACTION_TEXT[l.action] ?? l.action}${docId ? ` (${docId.slice(0, 8)})` : ""}${reasonOf(after)}`,
      href: hrefFor(l.entityType === "order_item" ? "order" : l.entityType, docId),
    });
  }

  // 2) Baris kartu stok yang dibatalkan: pembuat baris aslinya = sumber kesalahan.
  const reversals = await db
    .select({ id: stockMovements.id, refId: stockMovements.refOrderId, note: stockMovements.note, staff: stockMovements.staffUserId, at: stockMovements.updatedAt, product: products.name })
    .from(stockMovements)
    .innerJoin(products, eq(products.id, stockMovements.productId))
    .where(and(eq(products.outletId, outletId), like(stockMovements.note, `${REVERSAL_NOTE_PREFIX}%`), gte(stockMovements.updatedAt, since)));
  const originalIds = reversals.map((r) => r.refId).filter((x): x is string => !!x);
  const originals = new Map<string, { staff: string | null; ref: string | null; qty: number; note: string | null; type: string }>();
  for (let i = 0; i < originalIds.length; i += 500) {
    for (const r of await db
      .select({ id: stockMovements.id, staff: stockMovements.staffUserId, ref: stockMovements.refOrderId, qty: stockMovements.qty, note: stockMovements.note, type: stockMovements.type })
      .from(stockMovements)
      .where(inArray(stockMovements.id, originalIds.slice(i, i + 500))))
      originals.set(r.id, { staff: r.staff, ref: r.ref, qty: r.qty, note: r.note, type: r.type });
  }
  const origDocStaff = await staffOfDocuments([...originals.values()].map((o) => o.ref ?? ""));
  for (const r of reversals) {
    const o = r.refId ? originals.get(r.refId) : undefined;
    const reason = (r.note ?? "").split(" — ").slice(1).join(" — ");
    findings.push({
      category: "stock_row_reversed",
      severity: "low",
      at: r.at,
      actorId: r.staff,
      originatorId: o?.staff ?? (o?.ref ? origDocStaff.get(o.ref) ?? null : null),
      entityType: "stock_movement",
      entityId: r.refId,
      detail: `Baris kartu stok dibatalkan — ${r.product}: ${o ? `${o.note || o.type} (${o.qty > 0 ? "+" : ""}${o.qty})` : "baris asli"}${reason ? ` — ${reason.slice(0, 120)}` : ""}`,
    });
  }

  // 3) Stock opname yang mengenolkan banyak produk ber-stok sekaligus.
  const opnames = await db
    .select({ id: stockOpnames.id, at: stockOpnames.opnameDate, staff: stockOpnames.staffUserId })
    .from(stockOpnames)
    .where(and(eq(stockOpnames.outletId, outletId), eq(stockOpnames.status, "completed"), gte(stockOpnames.opnameDate, since)));
  if (opnames.length) {
    const items = await db
      .select({ opnameId: stockOpnameItems.stockOpnameId, systemQty: stockOpnameItems.systemQty, actualQty: stockOpnameItems.actualQty })
      .from(stockOpnameItems)
      .where(inArray(stockOpnameItems.stockOpnameId, opnames.map((o) => o.id)));
    for (const o of opnames) {
      const own = items.filter((i) => i.opnameId === o.id);
      const zeroed = own.filter((i) => i.actualQty === 0 && i.systemQty > 0);
      if (zeroed.length >= MASS_ZERO_MIN_ITEMS) {
        findings.push({
          category: "opname_mass_zero",
          severity: "medium",
          at: o.at,
          actorId: o.staff,
          originatorId: o.staff,
          entityType: "stock_opname",
          entityId: o.id,
          detail: `${zeroed.length} dari ${own.length} produk dihitung 0 padahal stok sistem masih ada (total ${zeroed.reduce((s, i) => s + i.systemQty, 0)} unit) — cek apakah kolom yang belum dihitung terisi 0`,
          href: hrefFor("stock_opname", o.id),
        });
      }
    }
  }

  findings.sort((a, b) => b.at.localeCompare(a.at));
  const ids = [...new Set(findings.flatMap((f) => [f.actorId, f.originatorId]).filter((x): x is string => !!x))];
  const names = new Map<string, { name: string; role: string }>();
  for (let i = 0; i < ids.length; i += 500) {
    for (const r of await db.select({ id: staffUsers.id, name: staffUsers.name, role: staffUsers.role }).from(staffUsers).where(inArray(staffUsers.id, ids.slice(i, i + 500)))) names.set(r.id, { name: r.name, role: r.role });
  }
  return {
    days,
    since,
    findings: findings.slice(0, 500).map((f) => ({ ...f, actorName: f.actorId ? names.get(f.actorId)?.name ?? null : null, originatorName: f.originatorId ? names.get(f.originatorId)?.name ?? null : null })),
    staff: summarizeFindingsByStaff(findings).map((s) => ({ ...s, name: names.get(s.staffId)?.name ?? s.staffId.slice(0, 8), role: names.get(s.staffId)?.role ?? null })),
  };
}
