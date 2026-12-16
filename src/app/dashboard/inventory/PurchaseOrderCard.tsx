"use client";
import { useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { showAlert, showConfirm, showPrompt } from "@/lib/ui/dialog";
import { DATE_LOCALE, useDashboardLang } from "@/lib/i18n/dashboard-lang";
import { useCurrency } from "@/lib/currency/client";
import "@/lib/i18n/dict-inventory-po";

interface PoItem {
  id: string;
  productId: string;
  qtyOrdered: number;
  qtyReceived: number;
  unitCost: number;
}
export interface PurchaseOrderView {
  id: string;
  supplierId: string;
  status: string;
  orderDate: string;
  expectedDate: string | null;
  notes: string | null;
  totalAmount: number;
  items: PoItem[];
}
interface ProductLite {
  id: string;
  name: string;
  unit: string;
  barcode?: string | null;
  sku?: string | null;
}
interface SupplierLite {
  id: string;
  name: string;
  archivedAt?: string | null;
}

/**
 * Satu kartu PO di tab Purchase Order: rincian item, Terima Barang, Edit, dan Hapus
 * (api/purchase-orders/[id] — lib/inventory/purchase-order-edit.ts). Sebelum barang diterima semua
 * isi PO bisa diubah; setelah diterima hanya catatan, jumlah/harga lewat invoice di Belanja Supplier.
 */
export function PurchaseOrderCard({
  po,
  products,
  suppliers,
  onReceive,
  onChanged,
}: {
  po: PurchaseOrderView;
  products: ProductLite[];
  suppliers: SupplierLite[];
  onReceive: (poId: string) => void;
  onChanged: () => void;
}) {
  const { t, lang } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [supplierId, setSupplierId] = useState(po.supplierId);
  const [notes, setNotes] = useState(po.notes ?? "");
  const [rows, setRows] = useState<{ productId: string; qtyOrdered: number; unitCost: number }[]>([]);
  const [newRow, setNewRow] = useState({ productId: "", qtyOrdered: 1, unitCost: 0 });

  const received = po.status === "received" || po.status === "partially_received" || po.items.some((i) => i.qtyReceived > 0);
  const cancelled = po.status === "cancelled";
  const productName = (id: string) => products.find((p) => p.id === id)?.name ?? id.slice(0, 8);
  const productUnit = (id: string) => products.find((p) => p.id === id)?.unit ?? "";
  const supplierName = suppliers.find((s) => s.id === po.supplierId)?.name ?? "-";

  const startEdit = () => {
    setSupplierId(po.supplierId);
    setNotes(po.notes ?? "");
    setRows(po.items.map((i) => ({ productId: i.productId, qtyOrdered: i.qtyOrdered, unitCost: i.unitCost })));
    setNewRow({ productId: "", qtyOrdered: 1, unitCost: 0 });
    setOpen(true);
    setEditing(true);
  };

  const addRow = () => {
    if (!newRow.productId || !(newRow.qtyOrdered >= 1)) return;
    setRows((r) => [...r, newRow]);
    setNewRow({ productId: "", qtyOrdered: 1, unitCost: 0 });
  };

  const save = async () => {
    const body: Record<string, unknown> = { notes };
    if (!received) {
      const items = newRow.productId && newRow.qtyOrdered >= 1 ? [...rows, newRow] : rows;
      if (items.length === 0) return showAlert(t("inventory.po.edit.needItem", "PO minimal berisi 1 item."));
      if (items.some((i) => !Number.isInteger(i.qtyOrdered) || i.qtyOrdered < 1)) return showAlert(t("inventory.po.edit.qtyInvalid", "Jumlah setiap item harus bilangan bulat 1 atau lebih."));
      if (items.some((i) => !(i.unitCost >= 0))) return showAlert(t("inventory.po.edit.costInvalid", "Harga beli tidak boleh negatif."));
      body.items = items;
      body.supplierId = supplierId;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/purchase-orders/${po.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) return showAlert(j.error ?? res.statusText);
      setEditing(false);
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const msg = received
      ? t(
          "inventory.po.delete.confirmReceived",
          "Hapus PO ini? Barangnya sudah diterima, jadi semua efeknya dibatalkan: stok dikurangi lagi, invoice & hutang ke supplier dibatalkan (pembayarannya ikut dibalik di jurnal), lalu PO ditandai dibatalkan. Tercatat di log audit."
        )
      : t("inventory.po.delete.confirm", "Hapus PO ini? Belum ada barang yang diterima, jadi PO dihapus tanpa mengubah stok atau jurnal.");
    if (!(await showConfirm(msg, { tone: "danger" }))) return;
    let reason = "";
    if (received) {
      const r = await showPrompt(t("inventory.po.delete.reasonPrompt", "Alasan menghapus PO (tercatat di log audit):"), { required: true, tone: "danger", defaultValue: t("inventory.po.delete.reasonDefault", "PO salah input") });
      if (r === null) return;
      reason = r;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/purchase-orders/${po.id}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) return showAlert(j.error ?? res.statusText);
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const inputCls = "rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1 text-xs";

  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <button type="button" className="text-left" onClick={() => setOpen((v) => !v)}>
          <div className={`text-sm font-medium ${cancelled ? "line-through text-neutral-500" : ""}`}>
            PO #{po.id.slice(0, 8)} — {rupiah(po.totalAmount)}
            {po.notes?.includes("Auto-generated") && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 align-middle">{t("inventory.po.autoBadge", "Auto: Stok Minimum")}</span>}
          </div>
          <div className="text-xs text-neutral-500">
            {supplierName} · {po.items.length} {t("inventory.po.itemUnit", "item")} · {new Date(po.orderDate).toLocaleDateString(DATE_LOCALE[lang])} · {open ? t("inventory.po.hideDetail", "sembunyikan rincian") : t("inventory.po.showDetail", "lihat rincian")}
          </div>
        </button>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Badge status={po.status === "received" ? "available" : "pending"}>{po.status.replace("_", " ")}</Badge>
          {!cancelled && po.status !== "received" && !editing && (
            <Button className="text-xs" disabled={busy} onClick={() => onReceive(po.id)}>
              {t("inventory.po.receiveButton", "Terima Barang")}
            </Button>
          )}
          {!cancelled && !editing && (
            <Button variant="secondary" className="text-xs" disabled={busy} onClick={startEdit}>
              {t("inventory.po.edit.button", "Edit")}
            </Button>
          )}
          {!cancelled && !editing && (
            <Button variant="ghost" className="text-xs text-red-300" disabled={busy} onClick={remove}>
              {t("inventory.po.delete.button", "Hapus")}
            </Button>
          )}
        </div>
      </div>

      {open && !editing && (
        <div className="mt-2 space-y-1 border-t border-neutral-800 pt-2 text-xs">
          {po.items.map((i) => (
            <div key={i.id} className="flex justify-between gap-2">
              <span>
                {productName(i.productId)} x{i.qtyOrdered} {productUnit(i.productId)} @ {rupiah(i.unitCost)}
                {i.qtyReceived > 0 && <span className="ml-1.5 text-emerald-400">{t("inventory.po.receivedQty", "diterima {n}").replace("{n}", String(i.qtyReceived))}</span>}
              </span>
              <span className="text-neutral-400">{rupiah(i.qtyOrdered * i.unitCost)}</span>
            </div>
          ))}
          {po.notes && <p className="text-neutral-500">{po.notes}</p>}
        </div>
      )}

      {editing && (
        <div className="mt-3 space-y-2 border-t border-neutral-800 pt-3 text-xs">
          {received ? (
            <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-amber-200">
              {t("inventory.po.edit.receivedNote", "Barang PO ini sudah diterima. Jumlah/harga barang yang sudah masuk dikoreksi lewat invoice-nya di tab Belanja Supplier (Edit) supaya stok, HPP, hutang, dan jurnal ikut benar. Di sini hanya catatan yang bisa diubah.")}
            </p>
          ) : (
            <>
              <select className={`${inputCls} w-full`} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                {suppliers
                  .filter((s) => !s.archivedAt || s.id === po.supplierId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
              {rows.map((r, idx) => (
                <div key={idx} className="flex flex-wrap items-center gap-2">
                  <span className="min-w-[8rem] flex-1">{productName(r.productId)}</span>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    className={`${inputCls} w-20`}
                    value={r.qtyOrdered}
                    onChange={(e) => setRows((list) => list.map((x, i) => (i === idx ? { ...x, qtyOrdered: Number(e.target.value) } : x)))}
                    aria-label={t("inventory.placeholder.qty", "Qty")}
                  />
                  <input
                    type="number"
                    min={0}
                    className={`${inputCls} w-28`}
                    value={r.unitCost}
                    onChange={(e) => setRows((list) => list.map((x, i) => (i === idx ? { ...x, unitCost: Number(e.target.value) } : x)))}
                    aria-label={t("inventory.placeholder.unitCost", "Harga beli/unit")}
                  />
                  <button type="button" className="text-red-300 hover:underline" onClick={() => setRows((list) => list.filter((_, i) => i !== idx))}>
                    {t("inventory.po.edit.removeItem", "Hapus item")}
                  </button>
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-2">
                <SearchableSelect
                  className="min-w-[10rem] flex-1"
                  value={newRow.productId}
                  onChange={(v) => setNewRow((x) => ({ ...x, productId: v }))}
                  placeholder={t("inventory.option.chooseProduct", "Pilih produk")}
                  options={products.map((p) => ({ value: p.id, label: p.name, searchText: [p.barcode, p.sku].filter(Boolean).join(" ") }))}
                />
                <input type="number" min={1} step={1} className={`${inputCls} w-20`} value={newRow.qtyOrdered} onChange={(e) => setNewRow((x) => ({ ...x, qtyOrdered: Number(e.target.value) }))} aria-label={t("inventory.placeholder.qty", "Qty")} />
                <input type="number" min={0} className={`${inputCls} w-28`} value={newRow.unitCost || ""} placeholder={t("inventory.placeholder.unitCost", "Harga beli/unit")} onChange={(e) => setNewRow((x) => ({ ...x, unitCost: Number(e.target.value) }))} />
                <Button variant="secondary" className="text-xs" onClick={addRow}>
                  {t("inventory.action.addItem", "+ Tambah Item")}
                </Button>
              </div>
              <div className="text-right text-neutral-300">
                {t("inventory.po.edit.total", "Total PO: {amount}").replace("{amount}", rupiah([...rows, ...(newRow.productId ? [newRow] : [])].reduce((s, r) => s + r.qtyOrdered * r.unitCost, 0)))}
              </div>
            </>
          )}
          <input className={`${inputCls} w-full`} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("inventory.po.edit.notes", "Catatan PO")} />
          <div className="flex gap-2">
            <Button className="text-xs" disabled={busy} onClick={save}>
              {busy ? t("inventory.po.edit.saving", "Menyimpan...") : t("inventory.po.edit.save", "Simpan PO")}
            </Button>
            <Button variant="ghost" className="text-xs" onClick={() => setEditing(false)}>
              {t("inventory.po.edit.cancel", "Batal")}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
