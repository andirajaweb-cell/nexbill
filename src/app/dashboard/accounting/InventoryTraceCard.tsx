"use client";
import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ProcessingOverlay } from "@/components/ui/ProcessingOverlay";
import { showAlert, showConfirm } from "@/lib/ui/dialog";
import { useDashboardLang } from "@/lib/i18n/dashboard-lang";
import { useCurrency } from "@/lib/currency/client";
import type { InventoryTraceReport } from "@/lib/accounting/audit/inventory-trace";
import type { TraceKind } from "@/lib/accounting/audit/inventory-trace-rules";
import "@/lib/i18n/dict-audit-inventory-trace";

type Section = "months" | "products" | "orders" | "purchases" | "physical";

/**
 * Audit › Lacak saldo Koreksi Persediaan (3400): dari mana saldo itu berasal (per order, produk,
 * faktur, opname) dan tombol penyelesaian yang memindahkan HPP yang kurang dicatat ke HPP per bulan.
 */
export function InventoryTraceCard({ onFixed }: { onFixed?: () => void }) {
  const { t } = useDashboardLang();
  const { formatMoney: rp } = useCurrency();
  const [data, setData] = useState<InventoryTraceReport | null>(null);
  const [busy, setBusy] = useState<"load" | "fix" | null>(null);
  const [open, setOpen] = useState<Section | null>("months");

  const load = async () => {
    setBusy("load");
    try {
      const res = await fetch("/api/accounting/audit/inventory-trace", { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) return showAlert(body.error ?? t("audit.trace.failed", "Gagal melacak saldo."));
      setData(body as InventoryTraceReport);
    } finally {
      setBusy(null);
    }
  };

  const fix = async () => {
    if (!data) return;
    const label = t("audit.trace.fix", "Pindahkan ke HPP per bulan");
    const msg = t(
      "audit.trace.fixConfirm",
      "Buat jurnal Dr HPP / Cr Koreksi Persediaan sebesar {amount} pada bulan penjualannya ({months} bulan). Laba bulan-bulan itu turun sebesar HPP yang dulu belum tercatat. Selisih fisik (opname/penyesuaian) tetap di Koreksi Persediaan. Jurnalnya bisa dibatalkan dari rincian akun."
    )
      .replace("{amount}", rp(data.fixable))
      .replace("{months}", String(data.months.filter((m) => m.delta !== 0).length));
    if (!(await showConfirm(msg, { title: label, confirmLabel: label }))) return;
    setBusy("fix");
    try {
      const res = await fetch("/api/accounting/audit/inventory-trace", { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) return showAlert(body.error ?? t("audit.trace.failed", "Gagal melacak saldo."));
      await showAlert(t("audit.trace.fixDone", "{count} jurnal koreksi HPP dibuat ({amount}).").replace("{count}", String(body.changed ?? 0)).replace("{amount}", rp(body.amount ?? 0)));
      onFixed?.();
      await load();
    } finally {
      setBusy(null);
    }
  };

  const kindLabel = (k: string) => {
    switch (k as TraceKind) {
      case "opname":
        return t("audit.trace.kind.opname", "Stock opname");
      case "adjustment":
        return t("audit.trace.kind.adjustment", "Penyesuaian stok manual");
      case "waste":
        return t("audit.trace.kind.waste", "Rusak / waste");
      case "opening":
        return t("audit.trace.kind.opening", "Stok awal");
      case "deleted_order":
        return t("audit.trace.kind.deletedOrder", "Transaksi dihapus (stoknya)");
      case "order_cancelled":
        return t("audit.trace.kind.orderCancelled", "Order batal yang stoknya tidak kembali");
      case "revaluation":
        return t("audit.trace.kind.revaluation", "Ubah harga modal manual");
      default:
        return k;
    }
  };

  const toggle = (s: Section) => setOpen(open === s ? null : s);
  const head = (s: Section, title: string, count: number) => (
    <button className="flex w-full items-center gap-1 py-1 text-left text-sm font-medium text-neutral-200" onClick={() => toggle(s)}>
      {open === s ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      {title} <span className="text-xs text-neutral-500">({count})</span>
    </button>
  );
  const money = (n: number, cls = "") => <span className={`${n < 0 ? "text-rose-400" : n > 0 ? "text-emerald-400" : "text-neutral-500"} ${cls}`}>{rp(n)}</span>;

  const c = data?.composition;
  return (
    <Card className="space-y-3">
      {busy && (
        <ProcessingOverlay
          message={busy === "fix" ? t("audit.trace.fixing", "Membuat jurnal koreksi HPP…") : t("audit.trace.loading", "Memutar ulang kartu stok semua produk…")}
          hint={t("audit.trace.loadingHint", "Setiap baris kartu stok dinilai ulang dan dicocokkan dengan jurnalnya. Jangan tutup halaman ini.")}
        />
      )}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-3">
          <Search size={20} className="mt-0.5 text-amber-300" />
          <div>
            <div className="font-medium">{t("audit.trace.title", "Lacak saldo Koreksi Persediaan (3400)")}</div>
            <p className="max-w-2xl text-xs text-neutral-500">
              {t(
                "audit.trace.subtitle",
                "Rumusnya: Belanja − HPP tercatat − stok akhir = saldo Koreksi Persediaan. Kartu stok tiap produk diputar ulang dengan harga modal rata-rata, lalu setiap order, faktur, dan opname dicocokkan dengan jurnalnya — sehingga terlihat order mana yang HPP-nya kurang dicatat dan mana yang memang selisih fisik."
              )}
            </p>
          </div>
        </div>
        <Button className="text-xs py-1" variant="secondary" onClick={load} disabled={!!busy}>
          {data ? t("audit.trace.reload", "Lacak ulang") : t("audit.trace.run", "Lacak rincian")}
        </Button>
      </div>

      {data && c && (
        <>
          <div className="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
            <div className="flex justify-between border-b border-neutral-800 py-1 font-semibold sm:col-span-2">
              <span>{t("audit.trace.balance", "Saldo Koreksi Persediaan (3400) sekarang")}</span>
              {money(data.correctionBalance)}
            </div>
            <div className="flex justify-between">
              <span>{t("audit.trace.c.shortfall", "HPP order lunas yang belum tercatat")}</span>
              {money(-c.hppShortfall)}
            </div>
            <div className="flex justify-between">
              <span>{t("audit.trace.c.corrected", "Sudah dipindah ke HPP")}</span>
              {money(c.hppCorrected)}
            </div>
            {Object.entries(c.physical)
              .filter(([, v]) => Math.abs(v) >= 1)
              .map(([k, v]) => (
                <div key={k} className="flex justify-between">
                  <span>
                    {t("audit.trace.c.physical", "Selisih fisik")} — {kindLabel(k)}
                  </span>
                  {money(v)}
                </div>
              ))}
            {Math.abs(c.unpaidOrders) >= 1 && (
              <div className="flex justify-between">
                <span>{t("audit.trace.c.unpaid", "Order belum lunas (HPP dicatat saat lunas)")}</span>
                {money(c.unpaidOrders)}
              </div>
            )}
            {Math.abs(c.purchaseDiff) >= 1 && (
              <div className="flex justify-between">
                <span>{t("audit.trace.c.purchase", "Faktur belanja ≠ nilai stok masuk")}</span>
                {money(-c.purchaseDiff)}
              </div>
            )}
            {Math.abs(c.valuationDiff) >= 1 && (
              <div className="flex justify-between">
                <span>{t("audit.trace.c.valuation", "Selisih harga modal rata-rata (pembulatan/stok minus)")}</span>
                {money(c.valuationDiff)}
              </div>
            )}
            {Math.abs(c.other) >= 1 && (
              <div className="flex justify-between">
                <span>{t("audit.trace.c.other", "Lain-lain (jurnal 3400 di luar persediaan)")}</span>
                {money(c.other)}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-2 text-xs">
            {Math.abs(data.fixable) >= 1 ? (
              <>
                <span className="text-amber-200">
                  {t("audit.trace.fixHint", "{amount} adalah HPP barang yang sudah terjual. Tombol ini memindahkannya dari Koreksi Persediaan ke HPP pada bulan penjualannya.").replace("{amount}", rp(data.fixable))}
                </span>
                <Button className="text-xs py-1" onClick={fix} disabled={!!busy}>
                  {t("audit.trace.fix", "Pindahkan ke HPP per bulan")}
                </Button>
              </>
            ) : (
              <span className="text-emerald-400">{t("audit.trace.noFix", "Tidak ada HPP order yang perlu dipindahkan. Sisa saldo berasal dari selisih fisik di atas.")}</span>
            )}
          </div>

          <div className="space-y-1">
            {head("months", t("audit.trace.s.months", "Per bulan"), data.months.length)}
            {open === "months" && (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-neutral-800 text-left text-neutral-500">
                    <th className="py-1 pr-2">{t("audit.trace.col.month", "Bulan")}</th>
                    <th className="pr-2 text-right">{t("audit.trace.col.orders", "Order")}</th>
                    <th className="pr-2 text-right">{t("audit.trace.col.target", "HPP kurang dicatat")}</th>
                    <th className="pr-2 text-right">{t("audit.trace.col.done", "Sudah dikoreksi")}</th>
                    <th className="pr-2 text-right">{t("audit.trace.col.delta", "Akan dicatat")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.months.map((m) => (
                    <tr key={m.period} className="border-b border-neutral-900">
                      <td className="py-1 pr-2">
                        {m.label}
                        {m.locked && <span className="ml-1 text-neutral-500">{t("audit.trace.locked", "(periode dikunci — dicatat hari ini)")}</span>}
                      </td>
                      <td className="pr-2 text-right">{m.orders}</td>
                      <td className="pr-2 text-right">{rp(m.target)}</td>
                      <td className="pr-2 text-right">{rp(m.already)}</td>
                      <td className="pr-2 text-right font-semibold">{rp(m.delta)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {head("products", t("audit.trace.s.products", "Per produk"), data.products.length)}
            {open === "products" && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-neutral-800 text-left text-neutral-500">
                      <th className="py-1 pr-2">{t("audit.trace.col.product", "Produk")}</th>
                      <th className="pr-2 text-right">{t("audit.trace.col.sold", "Terjual")}</th>
                      <th className="pr-2 text-right">{t("audit.trace.col.short", "Terjual saat stok minus")}</th>
                      <th className="pr-2 text-right">{t("audit.trace.col.noCost", "…sebelum ada harga modal")}</th>
                      <th className="pr-2 text-right">{t("audit.trace.col.expected", "HPP seharusnya")}</th>
                      <th className="pr-2 text-right">{t("audit.trace.col.shortfall", "Kurang dicatat")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.products.map((p) => (
                      <tr key={p.productId} className="border-b border-neutral-900">
                        <td className="py-1 pr-2">{p.name}</td>
                        <td className="pr-2 text-right">{p.unitsSold}</td>
                        <td className="pr-2 text-right">{p.unitsShort || ""}</td>
                        <td className="pr-2 text-right">{p.unitsNoCost || ""}</td>
                        <td className="pr-2 text-right">{rp(p.expected)}</td>
                        <td className="pr-2 text-right font-semibold">{rp(p.shortfall)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {head("orders", t("audit.trace.s.orders", "Per order (300 selisih terbesar)"), data.orders.length)}
            {open === "orders" && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-neutral-800 text-left text-neutral-500">
                      <th className="py-1 pr-2">{t("audit.trace.col.month", "Bulan")}</th>
                      <th className="pr-2">{t("audit.trace.col.order", "Order")}</th>
                      <th className="pr-2">{t("audit.trace.col.product", "Produk")}</th>
                      <th className="pr-2 text-right">{t("audit.trace.col.expected", "HPP seharusnya")}</th>
                      <th className="pr-2 text-right">{t("audit.trace.col.recorded", "HPP tercatat")}</th>
                      <th className="pr-2 text-right">{t("audit.trace.col.diff", "Selisih")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.orders.map((o) => (
                      <tr key={o.orderId} className="border-b border-neutral-900">
                        <td className="py-1 pr-2">{o.period}</td>
                        <td className="pr-2">
                          <Link href={`/dashboard/transactions?orderId=${o.orderId}`} className="text-sky-400 hover:underline">
                            {o.orderId.slice(0, 8)}
                          </Link>
                        </td>
                        <td className="max-w-xs truncate pr-2 text-neutral-400">{o.products.join(", ")}</td>
                        <td className="pr-2 text-right">{rp(o.expected)}</td>
                        <td className="pr-2 text-right">{rp(o.recorded)}</td>
                        <td className="pr-2 text-right font-semibold">{rp(o.diff)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {head("purchases", t("audit.trace.s.purchases", "Faktur belanja ≠ nilai stok masuk"), data.purchases.length)}
            {open === "purchases" && (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-neutral-800 text-left text-neutral-500">
                    <th className="py-1 pr-2">{t("audit.trace.col.invoice", "Faktur")}</th>
                    <th className="pr-2 text-right">{t("audit.trace.col.stockIn", "Nilai stok masuk")}</th>
                    <th className="pr-2 text-right">{t("audit.trace.col.journal", "Jurnal Persediaan")}</th>
                    <th className="pr-2 text-right">{t("audit.trace.col.diff", "Selisih")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.purchases.map((p) => (
                    <tr key={p.invoiceId} className="border-b border-neutral-900">
                      <td className="py-1 pr-2">{p.invoiceId.slice(0, 8)}</td>
                      <td className="pr-2 text-right">{rp(p.stockValue)}</td>
                      <td className="pr-2 text-right">{rp(p.journal)}</td>
                      <td className="pr-2 text-right font-semibold">{rp(p.diff)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {head("physical", t("audit.trace.s.physical", "Selisih fisik (tetap di Koreksi Persediaan)"), data.physicalRows.length)}
            {open === "physical" && (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-neutral-800 text-left text-neutral-500">
                    <th className="py-1 pr-2">{t("audit.trace.col.kind", "Jenis")}</th>
                    <th className="pr-2">{t("audit.trace.col.product", "Produk")}</th>
                    <th className="pr-2 text-right">{t("audit.trace.col.effect", "Efek ke 3400")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.physicalRows.map((r, i) => (
                    <tr key={`${r.bucket}-${i}`} className="border-b border-neutral-900">
                      <td className="py-1 pr-2">{kindLabel(r.kind)}</td>
                      <td className="pr-2">{r.product}</td>
                      <td className="pr-2 text-right">{money(r.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
