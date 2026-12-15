import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { products, stockMovements } from "@/db/schema";
import { checkInventoryValuation, type InventoryValuation } from "@/lib/accounting/audit/prudence";
import { getCostMethod, listOutletLayers } from "./costing";
import { valuationRows, type ValuationRow } from "@/lib/accounting/inventory-valuation-rules";

export interface InventoryValuationDetail extends InventoryValuation {
  method: "average" | "fifo";
  rows: ValuationRow[];
}

/**
 * Rekonsiliasi kartu stok ↔ Persediaan di Neraca, per produk: stok sistem, saldo kartu stok, harga
 * modal (atau lapisan FIFO), nilai, dan penanda penyebab selisih. Buku besar tidak menyimpan saldo per
 * produk, jadi sisi Neraca hanya totalnya (bookValue) — selisihnya = bookValue − Σ nilai baris.
 */
export async function getInventoryValuationDetail(outletId: string): Promise<InventoryValuationDetail> {
  const valuation = await checkInventoryValuation(outletId);
  const rows = await db
    .select({ id: products.id, name: products.name, stockQty: products.stockQty, costPrice: products.costPrice, category: products.category, lowStockThreshold: products.lowStockThreshold })
    .from(products)
    .where(eq(products.outletId, outletId));
  const card = new Map<string, number>();
  const ids = rows.map((r) => r.id);
  for (let i = 0; i < ids.length; i += 500) {
    const agg = await db
      .select({ productId: stockMovements.productId, total: sql<number>`coalesce(sum(${stockMovements.qty}), 0)::float8` })
      .from(stockMovements)
      .where(inArray(stockMovements.productId, ids.slice(i, i + 500)))
      .groupBy(stockMovements.productId);
    for (const a of agg) card.set(a.productId, Number(a.total));
  }
  const method = (await getCostMethod(outletId)) === "fifo" ? "fifo" : "average";
  let fifo: Map<string, { qty: number; value: number }> | undefined;
  if (method === "fifo") {
    fifo = new Map();
    for (const l of await listOutletLayers(outletId)) {
      const cur = fifo.get(l.productId) ?? { qty: 0, value: 0 };
      fifo.set(l.productId, { qty: cur.qty + l.qtyRemaining, value: cur.value + l.qtyRemaining * l.unitCost });
    }
  }
  return { ...valuation, method, rows: valuationRows(rows, card, fifo) };
}
