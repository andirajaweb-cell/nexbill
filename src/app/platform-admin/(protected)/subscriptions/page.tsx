"use client";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { fetchJsonObject } from "@/lib/api/fetch-json";
import { showAlert, showConfirm, showPrompt } from "@/lib/ui/dialog";

const rupiah = (n: number) => `Rp${Math.round(n ?? 0).toLocaleString("id-ID")}`;

const TYPE_LABEL: Record<string, string> = {
  subscription_fee: "Biaya Langganan",
  smart_plug_purchase: "Pembelian Smart Plug",
  setup_service: "Jasa Setup",
  extra_console: "Konsol Tambahan",
  cart_order: "Belanja Langganan (Checkout Pertama)",
  group_renewal: "Tagihan Gabungan Multi-Outlet",
  ai_addon: "AI Add-on",
  deposit_topup: "Top Up Saldo Deposit",
  // Standalone "Toko" tab purchase, added 2026-09-13 — deliberately never bundled with a
  // subscription-fee line, see checkoutProductOrder in lib/subscription/service.ts.
  product_order: "Belanja Toko",
};
const STATUS_BADGE: Record<string, string> = { paid: "success", unpaid: "pending", cancelled: "failed", expired: "failed" };

interface SubscriptionInvoice {
  id: string;
  outletName: string;
  type: string;
  invoiceNumber: string;
  description: string;
  amount: number;
  status: "paid" | "unpaid" | "cancelled" | "expired";
  createdAt: string;
  paidAt: string | null;
  dueDate: string | null;
}

interface SubscriptionStatusRow {
  id: string;
  outletName: string;
  status: string;
  planName: string | null;
  billingCycle: "monthly" | "annual";
  lastPaidAt: string | null;
  lastPaidAmount: number | null;
  lastPaidInvoice: string | null;
  periodEnd: string | null;
  graceUntil: string | null;
  daysLeft: number | null;
  reminderSentAt: string | null;
}

const SUB_STATUS_LABEL: Record<string, string> = {
  trial: "Trial",
  trial_expired: "Trial Habis",
  pending_payment: "Menunggu Bayar",
  active: "Aktif",
  grace: "Masa Tenggang",
  suspended: "Terkunci",
  cancelled: "Batal",
  free_forever: "Gratis Selamanya",
};
const SUB_STATUS_BADGE: Record<string, string> = { active: "success", free_forever: "success", trial: "pending", pending_payment: "pending", grace: "pending", trial_expired: "failed", suspended: "failed", cancelled: "failed" };
/** Tanggal (WIB) untuk tabel; "—" bila kosong. */
const tgl = (iso: string | null | undefined, withTime = false) =>
  iso
    ? new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}), timeZone: "Asia/Jakarta" })
    : "—";

interface Data {
  invoices: SubscriptionInvoice[];
  totalPaid: number;
  totalUnpaid: number;
  revenueByMonth: { month: string; amount: number }[];
  subscriptions: SubscriptionStatusRow[];
}

export default function PlatformSubscriptionsPage() {
  const [data, setData] = useState<Data | null>(null);
  const [filter, setFilter] = useState<"all" | "paid" | "unpaid">("all");

  const [busyId, setBusyId] = useState<string | null>(null);
  const reload = () => fetchJsonObject<Data>("/api/platform-admin/subscriptions").then(setData);

  useEffect(() => {
    fetchJsonObject<Data>("/api/platform-admin/subscriptions").then(setData);
  }, []);

  /** Merchant sudah bayar tapi status langganan tidak berubah: cek ulang ke iPaymu, atau tandai lunas manual. */
  const invoiceAction = async (inv: SubscriptionInvoice, action: "sync" | "confirm") => {
    let note = "";
    if (action === "confirm") {
      const ok = await showConfirm(`Tandai ${inv.invoiceNumber} (${inv.outletName}, ${rupiah(inv.amount)}) LUNAS? Lakukan hanya setelah dana terverifikasi di dashboard iPaymu / mutasi rekening. Langganan outlet langsung diperpanjang.`, { tone: "danger" });
      if (!ok) return;
      note = (await showPrompt("Catatan verifikasi (ID transaksi iPaymu / tanggal mutasi):")) ?? "";
      if (!note.trim()) return;
    }
    setBusyId(inv.id);
    try {
      const res = await fetch(`/api/platform-admin/subscriptions/invoices/${inv.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, note }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) await showAlert(out.error ?? "Gagal.");
      else if (action === "sync") await showAlert(out.status === "paid" ? "Pembayaran ditemukan di iPaymu — invoice lunas dan langganan diperpanjang." : "iPaymu belum mencatat pembayaran untuk invoice ini (atau invoice belum pernah dibayar lewat gateway).");
      await reload();
    } finally {
      setBusyId(null);
    }
  };

  const visible = data ? (filter === "all" ? data.invoices : data.invoices.filter((i) => i.status === filter)) : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="gm-display text-2xl font-bold text-amber-300">Penjualan Langganan</h1>
        <p className="text-sm text-neutral-500 mt-1">Seluruh tagihan langganan dari semua outlet — biaya langganan bulanan, smart plug, setup, konsol tambahan.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <Card>
          <div className="text-[11px] uppercase tracking-wide text-neutral-500">Total Lunas</div>
          <div className="gm-display text-xl font-bold text-emerald-300 mt-1">{data ? rupiah(data.totalPaid) : "—"}</div>
        </Card>
        <Card>
          <div className="text-[11px] uppercase tracking-wide text-neutral-500">Total Belum Lunas</div>
          <div className="gm-display text-xl font-bold text-amber-300 mt-1">{data ? rupiah(data.totalUnpaid) : "—"}</div>
        </Card>
        <Card>
          <div className="text-[11px] uppercase tracking-wide text-neutral-500">Jumlah Tagihan</div>
          <div className="gm-display text-xl font-bold text-cyan-300 mt-1">{data ? data.invoices.length : "—"}</div>
        </Card>
      </div>

      {data && data.revenueByMonth.length > 0 && (
        <Card>
          <h2 className="gm-heading font-semibold mb-3">Revenue per Bulan (Lunas)</h2>
          <div className="space-y-2">
            {data.revenueByMonth.map((r) => {
              const max = Math.max(...data.revenueByMonth.map((x) => x.amount), 1);
              return (
                <div key={r.month}>
                  <div className="flex justify-between text-xs mb-1"><span className="text-neutral-400">{r.month}</span><span className="text-neutral-200 font-medium">{rupiah(r.amount)}</span></div>
                  <div className="h-1.5 rounded-full bg-white/5 overflow-hidden"><div className="h-full rounded-full bg-emerald-400" style={{ width: `${Math.max(2, (r.amount / max) * 100)}%` }} /></div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <Card>
        <h2 className="gm-heading font-semibold">Status Langganan per Outlet</h2>
        <p className="text-xs text-neutral-500 mt-1 mb-3">
          Diurutkan dari yang paling dekat habis. Merchant otomatis diingatkan mulai H-5 (email sekali per periode, pop-up harian & notifikasi di dashboard). Bila belum dibayar saat habis, masa tenggang 7 hari sampai batas akhir; setelah itu akses dikunci.
        </p>
        {!data ? (
          <p className="text-sm text-neutral-500">Memuat...</p>
        ) : (data.subscriptions ?? []).length === 0 ? (
          <p className="text-sm text-neutral-500">Belum ada langganan.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[860px]">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-neutral-500 border-b border-white/10">
                  <th className="py-2 pr-3">Outlet</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Terakhir Bayar</th>
                  <th className="py-2 pr-3">Masa Aktif Habis</th>
                  <th className="py-2 pr-3">Batas Akhir Bayar (Tenggang)</th>
                  <th className="py-2">Pengingat H-5</th>
                </tr>
              </thead>
              <tbody>
                {data.subscriptions.map((s) => {
                  const soon = s.daysLeft !== null && s.daysLeft <= 5;
                  return (
                    <tr key={s.id} className="border-b border-white/5 align-top">
                      <td className="py-2 pr-3">
                        <div className="text-neutral-200">{s.outletName}</div>
                        <div className="text-[11px] text-neutral-500">
                          {s.planName ?? "—"}
                          {s.planName ? ` · ${s.billingCycle === "annual" ? "Tahunan" : "Bulanan"}` : ""}
                        </div>
                      </td>
                      <td className="py-2 pr-3">
                        <Badge status={SUB_STATUS_BADGE[s.status] ?? "unknown"}>{SUB_STATUS_LABEL[s.status] ?? s.status}</Badge>
                      </td>
                      <td className="py-2 pr-3">
                        <div className="text-neutral-200">{tgl(s.lastPaidAt, true)}</div>
                        {s.lastPaidAt && (
                          <div className="text-[11px] text-neutral-500">
                            {s.lastPaidInvoice} · {rupiah(s.lastPaidAmount ?? 0)}
                          </div>
                        )}
                      </td>
                      <td className="py-2 pr-3">
                        <div className={soon ? "text-amber-300 font-medium" : "text-neutral-200"}>{s.status === "free_forever" ? "Tidak ada" : tgl(s.periodEnd)}</div>
                        {s.daysLeft !== null && (
                          <div className={`text-[11px] ${s.daysLeft < 0 ? "text-rose-400" : soon ? "text-amber-400" : "text-neutral-500"}`}>
                            {s.daysLeft < 0 ? `lewat ${Math.abs(s.daysLeft)} hari` : s.daysLeft === 0 ? "habis hari ini" : `${s.daysLeft} hari lagi`}
                            {s.status === "trial" ? " (trial)" : ""}
                          </div>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-neutral-200">{tgl(s.graceUntil)}</td>
                      <td className="py-2 text-[12px]">
                        {s.reminderSentAt ? (
                          <span className="text-emerald-300">Terkirim {tgl(s.reminderSentAt, true)}</span>
                        ) : soon && s.status === "active" ? (
                          <span className="text-amber-300">Menunggu dikirim</span>
                        ) : (
                          <span className="text-neutral-600">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <div className="flex items-center justify-between mb-3">
          <h2 className="gm-heading font-semibold">Daftar Tagihan</h2>
          <div className="flex gap-1">
            {(["all", "paid", "unpaid"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-2.5 py-1 rounded-lg text-xs ${filter === f ? "bg-amber-500/20 text-amber-300" : "text-neutral-500 hover:text-neutral-200"}`}
              >
                {f === "all" ? "Semua" : f === "paid" ? "Lunas" : "Belum Lunas"}
              </button>
            ))}
          </div>
        </div>
        {!data ? (
          <p className="text-sm text-neutral-500">Memuat...</p>
        ) : visible.length === 0 ? (
          <p className="text-sm text-neutral-500">Tidak ada data.</p>
        ) : (
          <div className="space-y-1.5">
            {visible.map((inv) => (
              <div key={inv.id} className="flex items-center justify-between text-sm border-b border-white/5 pb-2 last:border-0">
                <div>
                  <div className="text-neutral-200">{inv.outletName} — {TYPE_LABEL[inv.type] ?? inv.type}</div>
                  <div className="text-[11px] text-neutral-500">{inv.invoiceNumber} · {inv.description}</div>
                  <div className="text-[11px] text-neutral-500">
                    Dibuat {tgl(inv.createdAt)}
                    {inv.status === "paid" ? ` · Dibayar ${tgl(inv.paidAt, true)}` : inv.dueDate ? ` · Jatuh tempo ${tgl(inv.dueDate)}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-medium text-neutral-100">{rupiah(inv.amount)}</span>
                  <Badge status={STATUS_BADGE[inv.status] ?? "unknown"}>{inv.status === "paid" ? "Lunas" : inv.status === "unpaid" ? "Belum Lunas" : inv.status === "expired" ? "Kedaluwarsa" : "Batal"}</Badge>
                  {(inv.status === "unpaid" || inv.status === "expired") && (
                    <>
                      <button type="button" disabled={busyId === inv.id} onClick={() => void invoiceAction(inv, "sync")} className="rounded-md border border-white/10 px-2 py-1 text-[11px] text-cyan-300 hover:bg-white/5 disabled:opacity-50">
                        Cek iPaymu
                      </button>
                      <button type="button" disabled={busyId === inv.id} onClick={() => void invoiceAction(inv, "confirm")} className="rounded-md border border-amber-400/30 px-2 py-1 text-[11px] text-amber-300 hover:bg-amber-500/10 disabled:opacity-50">
                        Tandai Lunas
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
