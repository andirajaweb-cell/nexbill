/** Validasi item Purchase Order (buat/edit) — MURNI, diuji di purchase-order-rules.test.ts. */

export interface PoItemInput {
  productId: string;
  qtyOrdered: number;
  unitCost: number;
}

export function validatePoItems(items: unknown): { ok: true; items: PoItemInput[]; total: number } | { ok: false; error: string } {
  if (!Array.isArray(items) || items.length === 0) return { ok: false, error: "PO minimal berisi 1 item." };
  if (items.length > 200) return { ok: false, error: "Maksimal 200 item per PO." };
  const out: PoItemInput[] = [];
  for (const raw of items) {
    const it = raw as Partial<PoItemInput>;
    if (typeof it?.productId !== "string" || !it.productId) return { ok: false, error: "Ada item tanpa produk." };
    const qty = Number(it.qtyOrdered);
    const cost = Number(it.unitCost);
    if (!Number.isInteger(qty) || qty < 1) return { ok: false, error: "Jumlah setiap item harus bilangan bulat 1 atau lebih." };
    if (!Number.isFinite(cost) || cost < 0) return { ok: false, error: "Harga beli setiap item tidak boleh negatif." };
    out.push({ productId: it.productId, qtyOrdered: qty, unitCost: cost });
  }
  const total = Math.round(out.reduce((s, i) => s + i.qtyOrdered * i.unitCost, 0) * 100) / 100;
  return { ok: true, items: out, total };
}
