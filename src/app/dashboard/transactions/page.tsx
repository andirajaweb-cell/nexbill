"use client";
import { PrintReceiptButton } from "@/components/printer/PrintReceiptButton";
import { Fragment, useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { fetchJsonArray, fetchJsonObject } from "@/lib/api/fetch-json";
import { useApi } from "@/lib/api/use-api";
import { useAuth } from "@/lib/auth/client";
import { hasPermission, type StaffRole } from "@/lib/auth/permissions";
import { showAlert, showConfirm, showPrompt } from "@/lib/ui/dialog";
import { isoToWibLocal } from "@/lib/transactions/order-date-rules";
import { DATE_LOCALE, useDashboardLang, type LangCode } from "@/lib/i18n/dashboard-lang";
import "@/lib/i18n/dict-transactions";

const rupiah = (n: number) => `Rp${Math.round(n ?? 0).toLocaleString("id-ID")}`;
const TYPE_LABEL: Record<string, string> = { rental: "Rental", fnb: "F&B", product: "Produk", ppob: "PPOB" };
const TYPE_LABEL_KEY: Record<string, string> = { rental: "transactions.type.rental", fnb: "transactions.type.fnb", product: "transactions.type.product", ppob: "transactions.type.ppob" };
const STATUS_LABEL: Record<string, string> = { open: "Open", awaiting_payment: "Menunggu Bayar", partial: "Sebagian", paid: "Lunas", cancelled: "Dibatalkan" };
const STATUS_LABEL_KEY: Record<string, string> = { open: "transactions.status.open", awaiting_payment: "transactions.status.awaitingPayment", partial: "transactions.status.partial", paid: "transactions.status.paid", cancelled: "transactions.status.cancelled" };
const STATUS_BADGE: Record<string, string> = { open: "pending", awaiting_payment: "pending", partial: "pending", paid: "success", cancelled: "failed" };
const PAYMENT_GROUPS = ["Cash", "Transfer Bank", "QRIS", "E-Wallet", "Card"];
const PAYMENT_GROUP_KEY: Record<string, string> = { "Cash": "transactions.paymentGroup.cash", "Transfer Bank": "transactions.paymentGroup.transferBank", "QRIS": "transactions.paymentGroup.qris", "E-Wallet": "transactions.paymentGroup.ewallet", "Card": "transactions.paymentGroup.card" };

/** Looks up a translated display label for a raw type/status/payment-group value, falling back
 * to the original Indonesian label map (and then the raw value itself) if no key/translation exists. */
function typeLabel(t: (key: string, fallback?: string) => string, type: string): string {
  return TYPE_LABEL_KEY[type] ? t(TYPE_LABEL_KEY[type], TYPE_LABEL[type] ?? type) : type;
}
function statusLabel(t: (key: string, fallback?: string) => string, status: string): string {
  return STATUS_LABEL_KEY[status] ? t(STATUS_LABEL_KEY[status], STATUS_LABEL[status] ?? status) : status;
}
function paymentGroupLabel(t: (key: string, fallback?: string) => string, group: string): string {
  return PAYMENT_GROUP_KEY[group] ? t(PAYMENT_GROUP_KEY[group], group) : group;
}

/** Satu kartu angka ringkasan — dipakai oleh grup "Pendapatan Diakui" dan "Uang Masuk (Kas)" supaya
 * kedua kelompok tampil identik, bedanya cuma judul & basis angkanya. */
function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <Card className="p-3">
      <div className="text-xs text-neutral-500">{label}</div>
      <div className="text-lg font-semibold mt-1">{value}</div>
    </Card>
  );
}

type PeriodPreset = "today" | "yesterday" | "this_week" | "last_week" | "this_month" | "last_month" | "this_year" | "last_year" | "custom";
const PRESETS: { key: PeriodPreset; label: string }[] = [
  { key: "today", label: "Hari Ini" },
  { key: "yesterday", label: "Kemarin" },
  { key: "this_week", label: "Minggu Ini" },
  { key: "last_week", label: "Minggu Lalu" },
  { key: "this_month", label: "Bulan Ini" },
  { key: "last_month", label: "Bulan Lalu" },
  { key: "this_year", label: "Tahun Ini" },
  { key: "last_year", label: "Tahun Lalu" },
  { key: "custom", label: "Custom" },
];
const PRESET_KEY: Record<PeriodPreset, string> = {
  today: "transactions.preset.today",
  yesterday: "transactions.preset.yesterday",
  this_week: "transactions.preset.thisWeek",
  last_week: "transactions.preset.lastWeek",
  this_month: "transactions.preset.thisMonth",
  last_month: "transactions.preset.lastMonth",
  this_year: "transactions.preset.thisYear",
  last_year: "transactions.preset.lastYear",
  custom: "transactions.preset.custom",
};

/**
 * Label lintas-batas pada baris transaksi disesuaikan dengan GRANULARITAS periode yang dipilih,
 * bukan selalu per hari:
 *  - "daily"  (Hari Ini / Kemarin): pecah per tanggal (tiap tengah malam) — batas periodenya memang
 *    harian, jadi menampilkan porsi tiap tanggal paling berguna di sini.
 *  - "period" (Minggu/Bulan/Tahun): badge HANYA muncul untuk sesi yang benar-benar melewati BATAS
 *    periode (mis. sesi akhir minggu lalu → minggu ini). Sesi yang melewati tengah malam tetapi
 *    kedua harinya masih di dalam periode yang sama tidak diberi badge (tidak relevan untuk total
 *    periode itu). Porsi ditampilkan sebagai "Sebelum periode" vs "Dalam periode" + unit periodenya.
 *  - "none"   (Custom): tidak menampilkan badge lintas-batas (permintaan: custom tidak perlu).
 * Perhitungan porsinya (amountInPeriod/minutesInPeriod) sudah dihitung per [from,to] di server, jadi
 * ini murni soal penyajian.
 */
type CrossMode = "daily" | "period" | "none";
const CROSS_MODE: Record<PeriodPreset, CrossMode> = {
  today: "daily",
  yesterday: "daily",
  this_week: "period",
  last_week: "period",
  this_month: "period",
  last_month: "period",
  this_year: "period",
  last_year: "period",
  custom: "none",
};
const CROSS_UNIT_KEY: Partial<Record<PeriodPreset, string>> = {
  this_week: "transactions.crossPeriod.week",
  last_week: "transactions.crossPeriod.week",
  this_month: "transactions.crossPeriod.month",
  last_month: "transactions.crossPeriod.month",
  this_year: "transactions.crossPeriod.year",
  last_year: "transactions.crossPeriod.year",
};

/** Same as row.businessDate/createdAt formatting elsewhere on this page, but including seconds —
 * a cashier double-entering the same sale typically does so within seconds of the first, so the
 * default minute-precision display can make two genuinely distinct transactions look identical. */
/** "2026-12-14" → "14 Des" (bahasa dashboard). */
function formatDay(ymd: string, lang: LangCode): string {
  return new Date(`${ymd}T12:00:00+07:00`).toLocaleDateString(DATE_LOCALE[lang] ?? "id-ID", { day: "numeric", month: "short" });
}

function formatDateTimeWithSeconds(iso: string, lang: LangCode): string {
  return new Date(iso).toLocaleString(DATE_LOCALE[lang], {
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
}

/** Drives a purely cosmetic 0→90% readout via setInterval while a correction's real work (PATCH/
 * DELETE + the server-side void-and-repost of the order's journal — see the "Koreksi"/"Koreksi
 * Nominal" hint text below) is in flight. There is no real per-step progress signal from the API
 * for a single request, so this eases toward (never quite reaching) 90%, and the caller jumps it
 * to 100% itself right when the request actually resolves successfully — see savePaymentMethod/
 * saveRentalAmount. Returns a cleanup fn; always call it in a `finally` so the interval doesn't
 * keep ticking after the request settles (success, error, or the component unmounting mid-save). */
function startFakeProgress(setProgress: (pct: number) => void): () => void {
  let pct = 0;
  const interval = setInterval(() => {
    pct += (90 - pct) * 0.15;
    setProgress(Math.round(pct));
  }, 150);
  return () => clearInterval(interval);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Blocking "sedang memproses koreksi" overlay shown on top of the transaction detail modal while
 * a correction saves — requested so it's visually obvious a correction is actively being applied
 * (not just a disabled button) until the void-and-repost journal work is confirmed done. Renders
 * above everything (including the detail modal's own backdrop) and swallows clicks so the owner
 * can't dismiss the detail modal or fire a second save mid-flight. */
function SavingProgressOverlay({ progress, label }: { progress: number; label: string }) {
  const pct = Math.max(0, Math.min(100, progress));
  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[60] p-4" onClick={(e) => e.stopPropagation()}>
      <div className="bg-[#0b0f1e] border border-cyan-500/30 rounded-xl w-full max-w-xs p-5 text-center space-y-3 shadow-[0_0_40px_-10px_rgba(34,211,238,0.35)]">
        <p className="text-sm text-neutral-200">{label}</p>
        <div className="h-2 rounded-full bg-neutral-800 overflow-hidden">
          <div
            className="h-full transition-all duration-150 ease-out"
            style={{ width: `${pct}%`, background: "linear-gradient(90deg, #22d3ee, #0ea5e9)" }}
          />
        </div>
        <p className="text-xs font-mono text-cyan-400">{pct}%</p>
      </div>
    </div>
  );
}

/**
 * Pure, client-side "mirip transaksi lain" (possible-duplicate) heuristic — flags rows that share
 * the same cashier, the exact same total, and the exact same item breakdown (qty+description,
 * order-independent) as another row in the same loaded table, within a short time window. This is
 * deliberately a soft signal for the owner to go double-check (via "Detail"), never an automatic
 * void/block — a legitimate regular customer buying the identical order twice in a row (e.g. two
 * separate rental sessions rung up back to back) would also match, so this only ever adds a badge,
 * it never hides or alters a row.
 */
const DUPLICATE_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
function itemsSignature(items: { qty: number; description: string }[]): string {
  return items.map((i) => `${i.qty}x${i.description}`).sort().join("|");
}
function computeDuplicateFlags(rows: any[]): Set<string> {
  const flagged = new Set<string>();
  const byKey = new Map<string, any[]>();
  for (const row of rows) {
    if (row.status === "cancelled") continue; // already void/cancelled — not a "did this double-charge the customer" risk
    const key = `${row.staffUserId ?? "-"}|${row.total}|${itemsSignature(row.items ?? [])}`;
    const list = byKey.get(key) ?? [];
    list.push(row);
    byKey.set(key, list);
  }
  for (const list of byKey.values()) {
    if (list.length < 2) continue;
    const withTime = list.map((r) => ({ id: r.id, t: new Date(r.businessDate ?? r.createdAt).getTime() })).sort((a, b) => a.t - b.t);
    for (let i = 1; i < withTime.length; i++) {
      if (withTime[i].t - withTime[i - 1].t <= DUPLICATE_WINDOW_MS) {
        flagged.add(withTime[i].id);
        flagged.add(withTime[i - 1].id);
      }
    }
  }
  return flagged;
}

function toLocalIso(d: Date) {
  return d.toISOString();
}
function startOfDay(d: Date) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
function endOfDay(d: Date) { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; }
function startOfWeek(d: Date) { const x = startOfDay(d); const day = (x.getDay() + 6) % 7; x.setDate(x.getDate() - day); return x; } // Monday start
function endOfWeek(d: Date) { const x = startOfWeek(d); x.setDate(x.getDate() + 6); return endOfDay(x); }

/** Resolves a quick-select preset to a [from,to] ISO range in the browser's own local timezone
 * (matches how the rest of this app is UTC-naive server-side — computing the boundary client-side
 * in local time and sending it as an absolute ISO instant is the correct fix). */
function resolvePreset(preset: PeriodPreset, customFrom: string, customTo: string): { from: string; to: string } {
  const now = new Date();
  switch (preset) {
    case "today": return { from: toLocalIso(startOfDay(now)), to: toLocalIso(endOfDay(now)) };
    case "yesterday": { const y = new Date(now); y.setDate(y.getDate() - 1); return { from: toLocalIso(startOfDay(y)), to: toLocalIso(endOfDay(y)) }; }
    case "this_week": return { from: toLocalIso(startOfWeek(now)), to: toLocalIso(endOfWeek(now)) };
    case "last_week": { const w = new Date(now); w.setDate(w.getDate() - 7); return { from: toLocalIso(startOfWeek(w)), to: toLocalIso(endOfWeek(w)) }; }
    case "this_month": { const s = new Date(now.getFullYear(), now.getMonth(), 1); const e = new Date(now.getFullYear(), now.getMonth() + 1, 0); return { from: toLocalIso(startOfDay(s)), to: toLocalIso(endOfDay(e)) }; }
    case "last_month": { const s = new Date(now.getFullYear(), now.getMonth() - 1, 1); const e = new Date(now.getFullYear(), now.getMonth(), 0); return { from: toLocalIso(startOfDay(s)), to: toLocalIso(endOfDay(e)) }; }
    case "this_year": { const s = new Date(now.getFullYear(), 0, 1); const e = new Date(now.getFullYear(), 11, 31); return { from: toLocalIso(startOfDay(s)), to: toLocalIso(endOfDay(e)) }; }
    case "last_year": { const s = new Date(now.getFullYear() - 1, 0, 1); const e = new Date(now.getFullYear() - 1, 11, 31); return { from: toLocalIso(startOfDay(s)), to: toLocalIso(endOfDay(e)) }; }
    case "custom": return { from: customFrom ? toLocalIso(startOfDay(new Date(customFrom))) : "", to: customTo ? toLocalIso(endOfDay(new Date(customTo))) : "" };
  }
}

function PeriodBar({ preset, setPreset, customFrom, setCustomFrom, customTo, setCustomTo }: {
  preset: PeriodPreset; setPreset: (p: PeriodPreset) => void;
  customFrom: string; setCustomFrom: (v: string) => void;
  customTo: string; setCustomTo: (v: string) => void;
}) {
  const { t } = useDashboardLang();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {PRESETS.map((p) => (
        <button
          key={p.key}
          onClick={() => setPreset(p.key)}
          className={`rounded-full border px-3 py-1 text-xs transition ${preset === p.key ? "border-emerald-500 bg-emerald-500/15 text-emerald-400" : "border-neutral-700 text-neutral-400 hover:text-neutral-200"}`}
        >
          {t(PRESET_KEY[p.key], p.label)}
        </button>
      ))}
      {preset === "custom" && (
        <div className="flex items-center gap-1">
          <input type="date" className="rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1 text-xs" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
          <span className="text-neutral-500 text-xs">—</span>
          <input type="date" className="rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1 text-xs" value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
        </div>
      )}
    </div>
  );
}

export default function TransactionsPage() {
  const { t } = useDashboardLang();
  const [outletId, setOutletId] = useState<string | null>(null);
  const [tab, setTab] = useState<"list" | "cashier">("list");
  const { data: outlet } = useApi<{ id: string }>("/api/outlets/default");
  useEffect(() => { if (outlet) setOutletId(outlet.id); }, [outlet]);
  const { user: pageUser } = useAuth();
  // Kasir (atau peran tanpa "Lihat Laporan") hanya melihat daftar transaksi — tab laporan Performa
  // Kasir disembunyikan, dan semua aksi ubah/hapus di TransactionListTab dimatikan.
  const canSeeReports = hasPermission((pageUser?.role ?? "cashier") as StaffRole, "view_reports");

  const tabs = [
    { k: "list", l: t("transactions.tab.list", "Daftar Transaksi") },
    ...(canSeeReports ? [{ k: "cashier", l: t("transactions.tab.cashier", "Performa Kasir") }] : []),
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="gm-display text-2xl font-bold gm-gradient-title">{t("transactions.pageTitle", "Transaction Center")}</h1>
        <p className="text-sm text-neutral-500">{t("transactions.pageSubtitle", "Seluruh transaksi Rental, F&B, dan Produk yang diinput kasir. Transaksi PPOB (pulsa/token/tagihan) punya riwayat tersendiri di menu PPOB — kartu \"PPOB Revenue\" di atas hanya menampilkan total fee admin PPOB, bukan daftar transaksinya. Hapus permanen hanya bisa dilakukan akun Owner/Superuser.")}</p>
      </div>

      <div className="flex gap-1 border-b border-neutral-800">
        {tabs.map((tb) => (
          <button key={tb.k} onClick={() => setTab(tb.k as any)} className={`px-3 py-2 text-sm ${tab === tb.k ? "border-b-2 border-emerald-500 text-emerald-400" : "text-neutral-500 hover:text-neutral-300"}`}>
            {tb.l}
          </button>
        ))}
      </div>

      {!outletId ? null : tab === "list" || !canSeeReports ? <TransactionListTab outletId={outletId} /> : <CashierPerformanceTab outletId={outletId} />}
    </div>
  );
}

function TransactionListTab({ outletId }: { outletId: string }) {
  const { t, lang } = useDashboardLang();
  const { user } = useAuth();
  const role = (user?.role ?? "cashier") as any;
  // Mode lihat saja: peran Kasir tidak pernah melihat tombol ubah/batalkan/refund di sini, meski izin
  // void/refund-nya dibuka di Role & Izin (aksi itu tetap tersedia di layar Kasir/Rental).
  const viewOnly = role === "cashier" || !hasPermission(role, "view_reports");
  const canRefund = !viewOnly && hasPermission(role, "refund_order");
  const canVoid = !viewOnly && hasPermission(role, "void_order_direct");
  // Exact-role check, not hasPermission() — hard-delete (and "Tandai Lunas") are deliberately
  // restricted to just Owner/Superuser, never grantable to other roles via the per-outlet
  // permission table, unlike void/refund below which route through hasPermission(). Naming kept
  // as "isSuperuser" for historical reasons even though it also covers "owner" — see the matching
  // check in /api/orders/[id]/route.ts (DELETE) and /api/orders/[id]/settle/route.ts, which must
  // stay in sync with this.
  const isSuperuser = role === "superuser" || role === "owner";

  const [preset, setPreset] = useState<PeriodPreset>("today");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [staffId, setStaffId] = useState("");
  const [type, setType] = useState("");
  const [payMethod, setPayMethod] = useState("");
  const [status, setStatus] = useState("");
  const [customerQuery, setCustomerQuery] = useState("");
  const [minTotal, setMinTotal] = useState("");
  const [maxTotal, setMaxTotal] = useState("");

  const [staffList, setStaffList] = useState<any[]>([]);
  const [data, setData] = useState<{ transactions: any[]; summary: any } | null>(null);
  const [loading, setLoading] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);

  // Deep-link support: a link like /dashboard/transactions?orderId=xxx (e.g. from the Accounting
  // drill-down modal's "buka di transaksi" links, opened in a new tab) auto-opens that order's
  // detail modal on load. Read once from window.location rather than useSearchParams() so this
  // page doesn't need a Suspense boundary just for this.
  useEffect(() => {
    const orderId = new URLSearchParams(window.location.search).get("orderId");
    if (orderId) setDetailId(orderId);
  }, []);

  useEffect(() => { fetchJsonArray(`/api/staff?outletId=${outletId}`).then(setStaffList); }, [outletId]);

  const range = useMemo(() => resolvePreset(preset, customFrom, customTo), [preset, customFrom, customTo]);

  const load = async () => {
    if (!range.from || !range.to) return;
    setLoading(true);
    const params = new URLSearchParams({ outletId, from: range.from, to: range.to });
    if (staffId) params.set("staffUserId", staffId);
    if (type) params.set("type", type);
    if (payMethod) params.set("paymentMethodGroup", payMethod);
    if (status) params.set("status", status);
    if (minTotal) params.set("minTotal", minTotal);
    if (maxTotal) params.set("maxTotal", maxTotal);
    const res = await fetchJsonObject(`/api/transactions?${params}`);
    setData(res as any);
    setLoading(false);
  };
  useEffect(() => { load(); }, [outletId, range.from, range.to, staffId, type, payMethod, status]);

  const rows = (data?.transactions ?? []).filter((t) => !customerQuery.trim() || (t.customerName ?? "").toLowerCase().includes(customerQuery.trim().toLowerCase()));
  const s = data?.summary;
  const duplicateFlags = useMemo(() => computeDuplicateFlags(rows), [rows]);

  const doAction = async (id: string, kind: "refund" | "void") => {
    // Dulu: menekan "Cancel" di prompt bawaan browser TETAP mengirim permintaan refund/void (alasan kosong).
    const reason = await showPrompt(kind === "refund" ? t("transactions.prompt.refundReason", "Alasan refund?") : t("transactions.prompt.voidReason", "Alasan void?"), {
      tone: "danger",
      required: true,
      multiline: true,
      confirmLabel: kind === "refund" ? t("transactions.action.refund", "Refund") : t("transactions.action.void", "Batalkan"),
    });
    if (reason === null) return;
    const res = await fetch(`/api/orders/${id}/${kind === "refund" ? "refund-request" : "void-request"}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason }),
    });
    const out = await res.json();
    if (!res.ok) return showAlert(out.error);
    const actionLabel = kind === "refund" ? t("transactions.action.refund", "Refund") : t("transactions.action.void", "Batalkan");
    showAlert(out.pending ? t("transactions.alert.pendingApproval", "Diajukan untuk approval.") : t("transactions.alert.actionSuccess", "{action} berhasil diproses.").replace("{action}", actionLabel));
    load();
  };

  const deleteTransaction = async (id: string) => {
    if (!await showConfirm(t("transactions.confirm.deleteTransaction", "Hapus transaksi ini secara PERMANEN? Beda dengan Void — ini menghapus total dari sistem (order, item, pembayaran, jurnal akuntansi) dan tidak bisa dibatalkan. Stok akan dikembalikan otomatis kalau belum di-void sebelumnya."))) return;
    const res = await fetch(`/api/orders/${id}`, { method: "DELETE" });
    const out = await res.json();
    if (!res.ok) return showAlert(out.error);
    showAlert(t("transactions.alert.deleteSuccess", "Transaksi berhasil dihapus."));
    load();
  };

  // Superuser-only: manually mark a stuck "Menunggu Bayar"/"Sebagian" order as paid — e.g. a rental
  // bill dismissed via "Tutup (bayar nanti di POS)" that was never actually paid anywhere, or a
  // QRIS payment whose webhook never landed. Confirms any pending payment first, tops up the rest
  // in cash by default. Not exposed to staff/kasir — see isSuperuser gate on the button below.
  const settleTransaction = async (id: string) => {
    if (!await showConfirm(t("transactions.confirm.settleTransaction", "Tandai transaksi ini LUNAS? Sisa tagihan akan dicatat sebagai dibayar tunai (kecuali sudah ada pembayaran QRIS/lain yang menunggu konfirmasi, itu akan dikonfirmasi dulu)."))) return;
    const res = await fetch(`/api/orders/${id}/settle`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ method: "cash" }) });
    const out = await res.json();
    if (!res.ok) return showAlert(out.error);
    showAlert(t("transactions.alert.settleSuccess", "Transaksi ditandai lunas."));
    load();
  };

  return (
    <div className="space-y-4">
      {viewOnly && (
        <div className="rounded-lg border border-cyan-400/20 bg-cyan-400/5 px-3 py-2 text-xs text-cyan-200">
          {t("transactions.viewOnly", "Mode lihat saja — Anda bisa melihat transaksi dan mencetak struk, tetapi tidak bisa mengubah, membatalkan, atau menghapus transaksi.")}
        </div>
      )}
      <Card className="space-y-3">
        <PeriodBar preset={preset} setPreset={setPreset} customFrom={customFrom} setCustomFrom={setCustomFrom} customTo={customTo} setCustomTo={setCustomTo} />
        <div className="flex flex-wrap gap-2">
          <SearchableSelect
            className="text-xs"
            value={staffId}
            onChange={setStaffId}
            placeholder={t("transactions.filter.allCashiers", "Semua Kasir")}
            allowClear
            clearLabel={t("transactions.filter.allCashiers", "Semua Kasir")}
            options={staffList.map((st) => ({ value: st.id, label: st.name }))}
          />
          <select className="rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1.5 text-xs" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">{t("transactions.filter.allTypes", "Semua Jenis")}</option>
            <option value="rental">{typeLabel(t, "rental")}</option>
            <option value="fnb">{typeLabel(t, "fnb")}</option>
            <option value="product">{typeLabel(t, "product")}</option>
            <option value="ppob">{typeLabel(t, "ppob")}</option>
          </select>
          <select className="rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1.5 text-xs" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
            <option value="">{t("transactions.filter.allPayments", "Semua Payment")}</option>
            {PAYMENT_GROUPS.map((g) => <option key={g} value={g}>{paymentGroupLabel(t, g)}</option>)}
          </select>
          <select className="rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1.5 text-xs" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{t("transactions.filter.allStatuses", "Semua Status")}</option>
            {Object.keys(STATUS_LABEL).map((k) => <option key={k} value={k}>{statusLabel(t, k)}</option>)}
          </select>
          <input className="rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1.5 text-xs w-36" placeholder={t("transactions.filter.searchCustomer", "Cari customer...")} value={customerQuery} onChange={(e) => setCustomerQuery(e.target.value)} />
          <input className="rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1.5 text-xs w-24" placeholder={t("transactions.filter.minAmount", "Min Rp")} type="number" value={minTotal} onChange={(e) => setMinTotal(e.target.value)} onBlur={load} />
          <input className="rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1.5 text-xs w-24" placeholder={t("transactions.filter.maxAmount", "Max Rp")} type="number" value={maxTotal} onChange={(e) => setMaxTotal(e.target.value)} onBlur={load} />
        </div>
      </Card>

      {s && (
        // Catatan & kartu dalam satu blok berjarak tetap — dulu catatan memakai margin negatif
        // (-mb-1) sehingga baris terakhirnya tertimpa deretan kartu di bawahnya.
        <div className="space-y-4">
        <p className="max-w-5xl text-[11px] leading-relaxed text-neutral-500">{t("transactions.summaryScopeNote", "Kartu ringkasan di bawah dihitung dari dataset dan periode transaksi yang sama persis dengan tabel di bawahnya (berdasarkan tanggal transaksi dibuat) — bukan dari laporan Accounting/Laba Rugi yang cakupan tanggalnya berbeda (tanggal pengakuan pendapatan). Gross Sales = total seluruh transaksi valid pada tabel, Net Sales = Gross Sales dikurangi Refund. PPOB Revenue dihitung terpisah dari modul PPOB (belum tercatat sebagai baris di tabel ini) dan tidak termasuk dalam Gross/Net Sales. Laporan laba rugi di Accounting tetap terpisah dan tidak berubah.")}</p>

        {/* Hitungan (netral, bukan uang) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          <StatCard label={t("transactions.stat.totalTransactions", "Total Transaksi")} value={s.totalTransactions} />
          <StatCard label={statusLabel(t, "cancelled")} value={s.cancelledTransactions} />
        </div>

        {/* Grup 1 — PENDAPATAN DIAKUI (akrual / basis per menit, sama dengan Laba Rugi) */}
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-emerald-300/90">{t("transactions.group.recognized.title", "Pendapatan Diakui")}</h3>
          <p className="max-w-5xl text-[11px] leading-relaxed text-neutral-500 mt-0.5 mb-2">{t("transactions.group.recognized.subtitle", "Nilai jasa/barang yang dinikmati pada periode ini. Sewa yang melewati tengah malam dibagi per menit ke tiap tanggal — sama dengan Laba Rugi. Ini yang dipakai untuk melihat untung/pendapatan, bukan isi laci kasir.")}</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            <StatCard label={t("transactions.stat.grossSales", "Gross Sales")} value={rupiah(s.grossSales)} />
            <StatCard label={t("transactions.stat.netSales", "Net Sales")} value={rupiah(s.netSales)} />
            <StatCard label={t("transactions.stat.rentalRevenue", "Rental Revenue")} value={rupiah(s.rentalRevenue)} />
            <StatCard label={t("transactions.stat.fnbRevenue", "F&B Revenue")} value={rupiah(s.fnbRevenue)} />
            <StatCard label={t("transactions.stat.ppobRevenue", "PPOB Revenue")} value={rupiah(s.ppobRevenue)} />
            <StatCard label={t("transactions.stat.otherProducts", "Produk/Lainnya")} value={rupiah(s.productRevenue)} />
            <StatCard label={t("transactions.stat.discount", "Diskon")} value={rupiah(s.discount)} />
            <StatCard label={t("transactions.stat.tax", "Pajak")} value={rupiah(s.tax)} />
            <StatCard label={t("transactions.stat.refund", "Refund")} value={rupiah(s.refund)} />
          </div>
        </div>

        {/* Grup 2 — UANG MASUK / KAS (basis tanggal bayar, isi laci kasir) */}
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-cyan-300/90">{t("transactions.group.cashIn.title", "Uang Masuk (Kas)")}</h3>
          <p className="max-w-5xl text-[11px] leading-relaxed text-neutral-500 mt-0.5 mb-2">{t("transactions.group.cashIn.subtitle", "Uang yang benar-benar diterima pada periode ini, dikelompokkan per metode bayar (basis tanggal pembayaran). Untuk sesi lintas tengah malam, seluruh pembayaran tetap utuh di hari dibayar — tidak dibagi.")}</p>
          {s.byPaymentMethod && s.byPaymentMethod.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
              {s.byPaymentMethod.map((p: any) => (
                <StatCard key={p.method} label={p.method} value={rupiah(p.amount)} />
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-neutral-500">{t("transactions.group.cashIn.empty", "Belum ada pembayaran diterima pada periode ini.")}</p>
          )}
        </div>

        {/* Rekonsiliasi: kenapa Pendapatan Diakui (akrual) ≠ Uang Masuk (kas). Selisihnya dipecah
            jadi porsi sesi lintas periode (angka pasti dari crossDay.net) + sisanya (transaksi belum
            lunas/sebagian & beda waktu bayar). Dua komponen ini selalu menjumlah ke selisihnya. */}
        {(() => {
          const uangMasuk = (s.byPaymentMethod ?? []).reduce((a: number, p: { amount: number }) => a + p.amount, 0);
          const diff = Math.round(s.grossSales - uangMasuk);
          if (Math.abs(diff) < 1) return null;
          const crossNet = Math.round(s.crossDay?.net ?? 0);
          const other = diff - crossNet;
          return (
            <div className="max-w-5xl rounded-lg border border-white/10 bg-white/5 p-3 text-[11px] leading-relaxed text-neutral-400">
              {t(
                "transactions.reconcileNote",
                "Pendapatan Diakui {gross} vs Uang Masuk {cash} berbeda {diff} — ini normal, bukan selisih kas. Rinciannya: porsi sesi lintas periode {cross} + transaksi belum lunas/sebagian & beda waktu bayar {other}. Uang yang benar-benar diterima tetap utuh di Uang Masuk, dan Pendapatan Diakui cocok dengan Laba Rugi."
              )
                .replace("{gross}", rupiah(s.grossSales))
                .replace("{cash}", rupiah(uangMasuk))
                .replace("{diff}", rupiah(diff))
                .replace("{cross}", rupiah(crossNet))
                .replace("{other}", rupiah(other))}
            </div>
          );
        })()}

        {s.crossDay && (s.crossDay.movedOut !== 0 || s.crossDay.movedIn !== 0) && (
          <div className="max-w-5xl rounded-lg border border-sky-500/30 bg-sky-500/5 p-3 text-xs text-sky-200 space-y-1.5">
            <div className="font-medium">{t("transactions.crossDay.title", "Sesi lintas tengah malam — dibagi per menit")}</div>
            <div>
              {t("transactions.crossDay.summary", "Gross Sales = total baris tabel {table} − porsi menit di luar periode {out} + porsi sesi yang selesai sesudah periode {in} = {gross}. Rental Revenue ikut disesuaikan, sama dengan Laba Rugi.")
                .replace("{table}", rupiah(s.crossDay.tableGrossSales))
                .replace("{out}", rupiah(s.crossDay.movedOut))
                .replace("{in}", rupiah(s.crossDay.movedIn))
                .replace("{gross}", rupiah(s.grossSales))}
            </div>
            {s.crossDay.carriedIn?.length > 0 && (
              <div>
                <div className="text-sky-300/80">{t("transactions.crossDay.carriedInTitle", "Sesi yang berjalan di periode ini tetapi selesai sesudahnya (transaksinya tampil di tanggal selesai):")}</div>
                <ul className="mt-1 space-y-0.5">
                  {s.crossDay.carriedIn.map((c: { orderId: string; unitName: string | null; startedAt: string; endedAt: string; minutesInPeriod: number; amountInPeriod: number }) => (
                    <li key={c.orderId} className="font-mono text-[11px]">
                      #{c.orderId.slice(0, 8)} · {c.unitName ?? "-"} · {formatDateTimeWithSeconds(c.startedAt, lang)} → {formatDateTimeWithSeconds(c.endedAt, lang)} ·{" "}
                      {t("transactions.crossDay.inPeriod", "Dihitung di periode ini: {amount} ({n} mnt)").replace("{amount}", rupiah(c.amountInPeriod)).replace("{n}", String(c.minutesInPeriod))}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
        </div>
      )}

      <Card>
        {loading ? (
          <div className="text-sm text-neutral-500 py-4 text-center">{t("transactions.loading", "Memuat...")}</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-neutral-500 border-b border-neutral-800">
                <th className="py-2">{t("transactions.col.time", "Waktu")}</th><th>{t("transactions.col.cashier", "Kasir")}</th><th>{t("transactions.col.type", "Jenis")}</th><th>{t("transactions.col.customer", "Customer")}</th><th>{t("transactions.col.unit", "Unit")}</th><th>{t("transactions.col.item", "Item")}</th><th>{t("transactions.col.total", "Total")}</th><th>{t("transactions.col.payment", "Payment")}</th><th>{t("transactions.col.status", "Status")}</th><th>{t("transactions.col.action", "Aksi")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-neutral-900 align-top">
                  <td
                    className="py-2 whitespace-nowrap"
                    title={
                      row.businessDate && row.businessDate !== row.createdAt
                        ? `${t("transactions.col.timeCreatedTooltip", "Order dibuat")}: ${formatDateTimeWithSeconds(row.createdAt, lang)}`
                        : undefined
                    }
                  >
                    <div>{formatDateTimeWithSeconds(row.businessDate ?? row.createdAt, lang)}</div>
                    <div className="text-[10px] text-neutral-600 font-mono">#{row.id.slice(0, 8)}</div>
                  </td>
                  <td>{row.staffName}</td>
                  <td><Badge status="unknown">{typeLabel(t, row.type)}</Badge></td>
                  <td>{row.customerName ?? "-"}{row.memberTier ? ` (${row.memberTier})` : ""}</td>
                  <td>
                    {row.unitName ?? "-"}
                    {row.crossDay && CROSS_MODE[preset] === "daily" && (
                      // Hari Ini / Kemarin: porsi RUPIAH + menit per TANGGAL, lalu porsi yang dihitung
                      // di periode yang sedang dilihat. Struknya tetap satu (lihat rowHint).
                      <div
                        className="mt-1 inline-block rounded-md border border-sky-500/40 bg-sky-500/10 px-1.5 py-0.5 text-[10px] leading-snug text-sky-300"
                        title={t("transactions.crossDay.rowHint", "Sesi melewati tengah malam: pendapatan rentalnya dibagi per menit ke tiap tanggal (sama dengan Laba Rugi). Transaksinya tetap satu, di hari sesi selesai.")}
                      >
                        <div className="font-medium">{t("transactions.crossDay.rowBadgeTitle", "Lintas tengah malam")}</div>
                        <div>
                          {row.crossDay.days
                            .map((d: { day: string; minutes: number; amount: number }) =>
                              `${formatDay(d.day, lang)}: ${rupiah(d.amount)} (${t("transactions.crossDay.minutes", "{n} mnt").replace("{n}", String(d.minutes))})`
                            )
                            .join(" · ")}
                        </div>
                        <div className="text-sky-300/70">
                          {t("transactions.crossDay.inPeriod", "Dihitung di periode ini: {amount} ({n} mnt)")
                            .replace("{amount}", rupiah(row.crossDay.amountInPeriod))
                            .replace("{n}", String(row.crossDay.minutesInPeriod))}
                        </div>
                      </div>
                    )}
                    {(() => {
                      // Minggu/Bulan/Tahun: badge HANYA untuk sesi yang melewati BATAS periode (ada
                      // porsi sebelum `from`). Sesi yang kedua harinya masih dalam periode yang sama
                      // tidak diberi badge. Custom → tidak ada badge sama sekali.
                      const cd = row.crossDay as { days: { minutes: number }[]; minutesInPeriod: number; amountInPeriod: number; rentalAmount: number } | undefined;
                      if (!cd || CROSS_MODE[preset] !== "period") return null;
                      const totalMin = cd.days.reduce((s, d) => s + d.minutes, 0);
                      const beforeMin = Math.max(0, totalMin - cd.minutesInPeriod);
                      const beforeAmt = cd.rentalAmount - cd.amountInPeriod;
                      if (beforeAmt <= 0.5 && beforeMin <= 0) return null; // tidak melewati batas periode
                      const unit = t(CROSS_UNIT_KEY[preset]!, "periode");
                      const mnt = (n: number) => t("transactions.crossDay.minutes", "{n} mnt").replace("{n}", String(n));
                      return (
                        <div
                          className="mt-1 inline-block rounded-md border border-sky-500/40 bg-sky-500/10 px-1.5 py-0.5 text-[10px] leading-snug text-sky-300"
                          title={t("transactions.crossPeriod.hint", "Sesi ini melewati batas periode: sebagian pendapatannya jatuh di periode sebelumnya. Dibagi per menit (sama dengan Laba Rugi); transaksinya tetap satu.")}
                        >
                          <div className="font-medium">{t("transactions.crossPeriod.title", "Lintas {unit}").replace("{unit}", unit)}</div>
                          <div>
                            {t("transactions.crossPeriod.before", "Sebelum periode")}: {rupiah(beforeAmt)} ({mnt(beforeMin)})
                            {" · "}
                            {t("transactions.crossPeriod.in", "Dalam periode")}: {rupiah(cd.amountInPeriod)} ({mnt(cd.minutesInPeriod)})
                          </div>
                        </div>
                      );
                    })()}
                  </td>
                  <td className="max-w-[260px] text-xs text-neutral-400">
                    {row.items.length === 0 ? "-" : (
                      <ul className="space-y-0.5">
                        {row.items.map((i: any, idx: number) => (
                          <li key={idx} className="leading-snug">{i.qty}x {i.description}</li>
                        ))}
                      </ul>
                    )}
                    {duplicateFlags.has(row.id) && (
                      <span
                        className="inline-block mt-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-400"
                        title={t("transactions.duplicate.tooltip", "Kasir, item, dan total sama persis dengan transaksi lain dalam rentang waktu berdekatan — cek kemungkinan transaksi ini terinput dua kali sebelum dianggap valid.")}
                      >
                        ⚠ {t("transactions.duplicate.badge", "Mirip Ganda")}
                      </span>
                    )}
                  </td>
                  <td className="font-medium">{rupiah(row.total)}</td>
                  <td className="text-xs">{row.payments.map((p: any) => p.methodGroup).join(", ") || "-"}</td>
                  <td><Badge status={STATUS_BADGE[row.status] ?? "unknown"}>{statusLabel(t, row.status)}</Badge></td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      <Button variant="ghost" className="text-xs" onClick={() => setDetailId(row.id)}>{t("transactions.action.detail", "Detail")}</Button>
                      <PrintReceiptButton orderId={row.id} label={t("transactions.action.receipt", "Struk")} className="rounded-lg px-3 py-1.5 text-xs text-neutral-300 hover:bg-white/5 disabled:opacity-50" />
                      {canRefund && (row.status === "paid" || row.status === "partial") && (
                        <Button variant="ghost" className="text-xs text-amber-400" onClick={() => doAction(row.id, "refund")}>{t("transactions.action.refund", "Refund")}</Button>
                      )}
                      {canVoid && row.status !== "cancelled" && row.status !== "paid" && (
                        <Button variant="ghost" className="text-xs text-red-400" onClick={() => doAction(row.id, "void")}>{t("transactions.action.void", "Batalkan")}</Button>
                      )}
                      {isSuperuser && (row.status === "awaiting_payment" || row.status === "partial" || row.status === "open") && (
                        <Button variant="ghost" className="text-xs text-emerald-400" onClick={() => settleTransaction(row.id)}>{t("transactions.action.markPaid", "Tandai Lunas")}</Button>
                      )}
                      {isSuperuser && (
                        <Button variant="ghost" className="text-xs text-red-500" onClick={() => deleteTransaction(row.id)}>{t("transactions.action.delete", "Hapus")}</Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={10} className="text-center text-neutral-500 py-6">{t("transactions.emptyList", "Tidak ada transaksi pada periode/filter ini.")}</td></tr>
              )}
            </tbody>
          </table>
        )}
      </Card>

      {detailId && (
        <TransactionDetailModal
          id={detailId}
          outletId={outletId}
          canEditPayment={isSuperuser}
          onClose={() => setDetailId(null)}
          onChanged={load}
        />
      )}
    </div>
  );
}

function TransactionDetailModal({ id, outletId, canEditPayment, onClose, onChanged }: { id: string; outletId: string; canEditPayment: boolean; onClose: () => void; onChanged: () => void }) {
  const { t } = useDashboardLang();
  const [detail, setDetail] = useState<any>(null);
  const [methodOptions, setMethodOptions] = useState<{ key: string; label: string }[]>([]);
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [selectedMethod, setSelectedMethod] = useState("");
  const [paymentAmountInput, setPaymentAmountInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveProgress, setSaveProgress] = useState<number | null>(null);
  const [saveProgressLabel, setSaveProgressLabel] = useState("");
  // Tracks the SPECIFIC order item being edited/deleted (not just "is something being edited") —
  // an order can carry several itemType:"rental" lines at once, so a single shared boolean here
  // would always act on whichever line happened to be first, regardless of which row's "Koreksi
  // Nominal"/"Hapus" link was actually clicked.
  //
  // Multi-rental-line orders now only arise from data WARISAN: the "Gabung Order" feature that
  // produced them (mergeOrders) was removed on 2026-09-20 — see the long note where it used to live
  // in lib/pos/split-merge.ts. Those orders are still in the database and must keep editing
  // correctly, so this per-item tracking stays exactly as it is. Do not "simplify" it back to a
  // boolean on the assumption that one order means one rental line.
  const [editingRentalItemId, setEditingRentalItemId] = useState<string | null>(null);
  const [rentalAmountInput, setRentalAmountInput] = useState("");
  const [savingRentalAmount, setSavingRentalAmount] = useState(false);
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null);
  // Ganti Produk — per-item tracking (same reasoning as editingRentalItemId above).
  const [replacingItemId, setReplacingItemId] = useState<string | null>(null);
  const [replaceProductId, setReplaceProductId] = useState("");
  const [replaceQty, setReplaceQty] = useState("");
  const [productList, setProductList] = useState<{ id: string; name: string; price: number }[]>([]);
  const [savingReplace, setSavingReplace] = useState(false);
  // Tambah Pembayaran
  const [addingPayment, setAddingPayment] = useState(false);
  const [addPaymentMethod, setAddPaymentMethod] = useState("");
  const [addPaymentAmount, setAddPaymentAmount] = useState("");
  const [savingAddPayment, setSavingAddPayment] = useState(false);
  // Koreksi tanggal transaksi (Owner/Superuser) — input jam WIB "YYYY-MM-DDTHH:mm".
  const [editingDate, setEditingDate] = useState(false);
  const [dateInput, setDateInput] = useState("");
  const [dateReason, setDateReason] = useState("");
  const [savingDate, setSavingDate] = useState(false);

  const loadDetail = () => fetchJsonObject(`/api/transactions/${id}`).then(setDetail);
  useEffect(() => { loadDetail(); }, [id]);
  useEffect(() => {
    if (canEditPayment) {
      fetchJsonArray(`/api/payment-methods?outletId=${outletId}`).then((rows: any[]) => setMethodOptions(rows.map((m) => ({ key: m.key, label: m.label }))));
      fetchJsonArray(`/api/products`).then((rows: any[]) =>
        setProductList(
          rows
            .map((p: any) => ({ id: p.id, name: String(p.name ?? "").trim(), price: p.price }))
            .sort((a, b) => a.name.localeCompare(b.name, "id", { sensitivity: "base", numeric: true }))
        )
      );
    }
  }, [canEditPayment, outletId]);

  const startEditPayment = (p: any) => { setEditingPaymentId(p.id); setSelectedMethod(p.method); setPaymentAmountInput(String(p.amount)); };
  const cancelEditPayment = () => { setEditingPaymentId(null); setSelectedMethod(""); setPaymentAmountInput(""); };
  const savePaymentMethod = async (paymentId: string, originalMethod: string, originalAmount: number) => {
    const amount = Number(paymentAmountInput);
    if (!Number.isFinite(amount) || amount < 0) return showAlert(t("transactions.payment.invalidAmount", "Nominal pembayaran tidak valid."));
    const methodChanged = selectedMethod && selectedMethod !== originalMethod;
    const amountChanged = Math.round(amount) !== Math.round(originalAmount);
    if (!methodChanged && !amountChanged) return;
    setSaving(true);
    setSaveProgressLabel(t("transactions.payment.correctingProgress", "Menyimpan koreksi pembayaran & memposting ulang jurnal..."));
    setSaveProgress(0);
    const stopProgress = startFakeProgress(setSaveProgress);
    try {
      const body: Record<string, unknown> = {};
      if (methodChanged) body.method = selectedMethod;
      if (amountChanged) body.amount = amount;
      const res = await fetch(`/api/transactions/${id}/payments/${paymentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      // res.json() throws (not caught below without this) if the server responded with something
      // that isn't valid JSON — e.g. a 404/500 HTML error page from a stale/incomplete deploy —
      // which previously failed completely silently (no dialog, no console-visible feedback to the
      // cashier/owner) since there was no catch block at all below.
      const out = await res.json().catch(() => ({ error: t("transactions.error.nonJsonResponse", "Server merespons status {status} tanpa isi JSON (kemungkinan endpoint belum ter-deploy atau error server) — coba refresh halaman, dan jika masih gagal, hubungi tim teknis.").replace("{status}", String(res.status)) }));
      if (!res.ok) return showAlert(out.error ?? t("transactions.error.genericFailStatus", "Gagal (status {status}).").replace("{status}", String(res.status)));
      stopProgress();
      setSaveProgress(100);
      await sleep(300);
      cancelEditPayment();
      await loadDetail();
      onChanged();
      showAlert(t("transactions.payment.correctSuccess", "Pembayaran berhasil dikoreksi."));
    } catch (err: any) {
      showAlert(t("transactions.error.networkSavePayment", "Gagal menyimpan koreksi: {msg}. Cek koneksi internet lalu coba lagi.").replace("{msg}", err?.message ?? t("transactions.error.unknownError", "kesalahan tidak diketahui")));
    } finally {
      stopProgress();
      setSaving(false);
      setSaveProgress(null);
    }
  };

  const startEditRentalAmount = (item: { id: string; lineTotal: number }) => { setEditingRentalItemId(item.id); setRentalAmountInput(String(item.lineTotal)); };
  const cancelEditRentalAmount = () => { setEditingRentalItemId(null); setRentalAmountInput(""); };
  const saveRentalAmount = async () => {
    if (!editingRentalItemId) return;
    const amount = Number(rentalAmountInput);
    if (!Number.isFinite(amount) || amount < 0) return showAlert(t("transactions.rental.invalidAmount", "Nominal tidak valid."));
    setSavingRentalAmount(true);
    setSaveProgressLabel(t("transactions.rental.correctingProgress", "Menyimpan koreksi nominal & memposting ulang jurnal..."));
    setSaveProgress(0);
    const stopProgress = startFakeProgress(setSaveProgress);
    try {
      const res = await fetch(`/api/transactions/${id}/rental-charge`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount, orderItemId: editingRentalItemId }),
      });
      // Same defensive JSON-parse + catch as savePaymentMethod above — see its comment for why this
      // is needed (a non-JSON response, e.g. from a stale/incomplete deploy, used to fail silently).
      const out = await res.json().catch(() => ({ error: t("transactions.error.nonJsonResponse", "Server merespons status {status} tanpa isi JSON (kemungkinan endpoint belum ter-deploy atau error server) — coba refresh halaman, dan jika masih gagal, hubungi tim teknis.").replace("{status}", String(res.status)) }));
      if (!res.ok) return showAlert(out.error ?? t("transactions.error.genericFailStatus", "Gagal (status {status}).").replace("{status}", String(res.status)));
      stopProgress();
      setSaveProgress(100);
      await sleep(300);
      cancelEditRentalAmount();
      await loadDetail();
      onChanged();
      showAlert(t("transactions.rental.correctSuccess", "Nominal rental berhasil dikoreksi."));
    } catch (err: any) {
      showAlert(t("transactions.error.networkSavePayment", "Gagal menyimpan koreksi: {msg}. Cek koneksi internet lalu coba lagi.").replace("{msg}", err?.message ?? t("transactions.error.unknownError", "kesalahan tidak diketahui")));
    } finally {
      stopProgress();
      setSavingRentalAmount(false);
      setSaveProgress(null);
    }
  };

  const startEditDate = () => {
    if (!detail) return;
    setDateInput(isoToWibLocal(detail.order.businessDate ?? detail.order.createdAt));
    setDateReason("");
    setEditingDate(true);
  };
  const saveDate = async () => {
    if (!dateInput) return showAlert(t("transactions.date.required", "Isi tanggal & jam yang benar."));
    if (dateReason.trim().length < 3) return showAlert(t("transactions.date.reasonRequired", "Tulis alasan koreksi tanggal."));
    if (!(await showConfirm(t("transactions.date.confirm", "Pindahkan transaksi ini ke {date}? Pendapatan, HPP, jam sesi rental, dan kartu stok order ini ikut pindah tanggal; jurnalnya dibatalkan & diposting ulang. Waktu pembayaran dan shift kasir tidak berubah. Tercatat di log audit.").replace("{date}", dateInput.replace("T", " "))))) return;
    setSavingDate(true);
    setSaveProgressLabel(t("transactions.date.progress", "Memindahkan tanggal & memposting ulang jurnal..."));
    setSaveProgress(0);
    const stopProgress = startFakeProgress(setSaveProgress);
    try {
      const res = await fetch(`/api/transactions/${id}/date`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: dateInput, reason: dateReason }) });
      const out = await res.json().catch(() => ({ error: t("transactions.error.nonJsonResponse", "Server merespons status {status} tanpa isi JSON (kemungkinan endpoint belum ter-deploy atau error server) — coba refresh halaman, dan jika masih gagal, hubungi tim teknis.").replace("{status}", String(res.status)) }));
      if (!res.ok) return showAlert(out.error ?? t("transactions.error.genericFailStatus", "Gagal (status {status}).").replace("{status}", String(res.status)));
      stopProgress();
      setSaveProgress(100);
      await sleep(300);
      setEditingDate(false);
      await loadDetail();
      onChanged();
      showAlert(t("transactions.date.success", "Tanggal transaksi berhasil dikoreksi."));
    } catch (err: any) {
      showAlert(t("transactions.error.networkSavePayment", "Gagal menyimpan koreksi: {msg}. Cek koneksi internet lalu coba lagi.").replace("{msg}", err?.message ?? t("transactions.error.unknownError", "kesalahan tidak diketahui")));
    } finally {
      stopProgress();
      setSavingDate(false);
      setSaveProgress(null);
    }
  };

  const deleteItem = async (item: { id: string; description: string; lineTotal: number }) => {
    if (!await showConfirm(t("transactions.item.confirmDelete", "Hapus item \"{desc}\" ({amount}) dari transaksi ini? Sistem otomatis membatalkan & memposting ulang jurnal penjualan order ini tanpa item ini. Tidak bisa dibatalkan.").replace("{desc}", item.description).replace("{amount}", rupiah(item.lineTotal)))) return;
    setDeletingItemId(item.id);
    setSaveProgressLabel(t("transactions.item.deletingProgress", "Menghapus item & memposting ulang jurnal..."));
    setSaveProgress(0);
    const stopProgress = startFakeProgress(setSaveProgress);
    try {
      const res = await fetch(`/api/transactions/${id}/items/${item.id}`, { method: "DELETE" });
      const out = await res.json().catch(() => ({ error: t("transactions.error.nonJsonResponse", "Server merespons status {status} tanpa isi JSON (kemungkinan endpoint belum ter-deploy atau error server) — coba refresh halaman, dan jika masih gagal, hubungi tim teknis.").replace("{status}", String(res.status)) }));
      if (!res.ok) return showAlert(out.error ?? t("transactions.error.genericFailStatus", "Gagal (status {status}).").replace("{status}", String(res.status)));
      stopProgress();
      setSaveProgress(100);
      await sleep(300);
      if (editingRentalItemId === item.id) cancelEditRentalAmount();
      await loadDetail();
      onChanged();
      showAlert(t("transactions.item.deleteSuccess", "Item berhasil dihapus dari transaksi."));
    } catch (err: any) {
      showAlert(t("transactions.error.networkDeleteItem", "Gagal menghapus item: {msg}. Cek koneksi internet lalu coba lagi.").replace("{msg}", err?.message ?? t("transactions.error.unknownError", "kesalahan tidak diketahui")));
    } finally {
      stopProgress();
      setDeletingItemId(null);
      setSaveProgress(null);
    }
  };

  const startReplaceItem = (item: { id: string; qty: number }) => {
    setReplacingItemId(item.id);
    setReplaceProductId("");
    setReplaceQty(String(item.qty));
  };
  const cancelReplaceItem = () => { setReplacingItemId(null); setReplaceProductId(""); setReplaceQty(""); };
  const saveReplaceItem = async () => {
    if (!replacingItemId || !replaceProductId) return;
    const qty = Number(replaceQty);
    if (!Number.isFinite(qty) || qty <= 0) return showAlert(t("transactions.rental.invalidAmount", "Nominal tidak valid."));
    setSavingReplace(true);
    setSaveProgressLabel(t("transactions.item.replaceProgress", "Mengganti produk & memposting ulang jurnal..."));
    setSaveProgress(0);
    const stopProgress = startFakeProgress(setSaveProgress);
    try {
      const body: Record<string, unknown> = { productId: replaceProductId };
      if (qty) body.qty = qty;
      const res = await fetch(`/api/transactions/${id}/items/${replacingItemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const out = await res.json().catch(() => ({ error: t("transactions.error.nonJsonResponse", "Server merespons status {status} tanpa isi JSON (kemungkinan endpoint belum ter-deploy atau error server) — coba refresh halaman, dan jika masih gagal, hubungi tim teknis.").replace("{status}", String(res.status)) }));
      if (!res.ok) return showAlert(out.error ?? t("transactions.error.genericFailStatus", "Gagal (status {status}).").replace("{status}", String(res.status)));
      stopProgress();
      setSaveProgress(100);
      await sleep(300);
      cancelReplaceItem();
      await loadDetail();
      onChanged();
      showAlert(t("transactions.item.replaceSuccess", "Produk berhasil diganti."));
    } catch (err: any) {
      showAlert(t("transactions.error.networkSavePayment", "Gagal menyimpan koreksi: {msg}. Cek koneksi internet lalu coba lagi.").replace("{msg}", err?.message ?? t("transactions.error.unknownError", "kesalahan tidak diketahui")));
    } finally {
      stopProgress();
      setSavingReplace(false);
      setSaveProgress(null);
    }
  };

  const startAddPayment = () => { setAddingPayment(true); setAddPaymentMethod(methodOptions[0]?.key ?? ""); setAddPaymentAmount(""); };
  const cancelAddPayment = () => { setAddingPayment(false); setAddPaymentMethod(""); setAddPaymentAmount(""); };
  const saveAddPayment = async () => {
    const amount = Number(addPaymentAmount);
    if (!addPaymentMethod) return;
    if (!Number.isFinite(amount) || amount <= 0) return showAlert(t("transactions.payment.invalidAmount", "Nominal pembayaran tidak valid."));
    setSavingAddPayment(true);
    setSaveProgressLabel(t("transactions.payment.addProgress", "Menambah pembayaran & memposting ulang jurnal..."));
    setSaveProgress(0);
    const stopProgress = startFakeProgress(setSaveProgress);
    try {
      const res = await fetch(`/api/transactions/${id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method: addPaymentMethod, amount }),
      });
      const out = await res.json().catch(() => ({ error: t("transactions.error.nonJsonResponse", "Server merespons status {status} tanpa isi JSON (kemungkinan endpoint belum ter-deploy atau error server) — coba refresh halaman, dan jika masih gagal, hubungi tim teknis.").replace("{status}", String(res.status)) }));
      if (!res.ok) return showAlert(out.error ?? t("transactions.error.genericFailStatus", "Gagal (status {status}).").replace("{status}", String(res.status)));
      stopProgress();
      setSaveProgress(100);
      await sleep(300);
      cancelAddPayment();
      await loadDetail();
      onChanged();
      showAlert(t("transactions.payment.addSuccess", "Pembayaran berhasil ditambah."));
    } catch (err: any) {
      showAlert(t("transactions.error.networkSavePayment", "Gagal menyimpan koreksi: {msg}. Cek koneksi internet lalu coba lagi.").replace("{msg}", err?.message ?? t("transactions.error.unknownError", "kesalahan tidak diketahui")));
    } finally {
      stopProgress();
      setSavingAddPayment(false);
      setSaveProgress(null);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={onClose}>
      {saveProgress !== null && <SavingProgressOverlay progress={saveProgress} label={saveProgressLabel} />}
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-medium">{t("transactions.detail.title", "Detail Transaksi")}</h2>
          <button onClick={onClose} className="text-neutral-500 hover:text-neutral-200 text-sm">{t("transactions.detail.close", "Tutup")}</button>
        </div>
        {!detail ? (
          <p className="text-sm text-neutral-500">{t("transactions.loading", "Memuat...")}</p>
        ) : (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-2 text-xs text-neutral-400">
              <div>{t("transactions.detail.orderId", "Order ID:")} <span className="font-mono text-neutral-200">{detail.order.id}</span></div>
              <div>{t("transactions.detail.status", "Status:")} <span className="text-neutral-200">{statusLabel(t, detail.order.status)}</span></div>
              <div>{t("transactions.detail.cashier", "Kasir:")} <span className="text-neutral-200">{detail.staff?.name ?? "-"}</span></div>
              <div>{t("transactions.detail.customer", "Customer:")} <span className="text-neutral-200">{detail.customer?.name ?? detail.customer?.phone ?? "-"}</span></div>
              <div>
                {t("transactions.detail.txDate", "Tanggal transaksi:")} <span className="text-neutral-200">{new Date(detail.order.businessDate ?? detail.order.createdAt).toLocaleString("id-ID")}</span>
                {canEditPayment && !editingDate && (detail.order.status === "paid" || detail.order.status === "partial") && (
                  <button className="ml-2 text-cyan-400 hover:text-cyan-300 underline decoration-dotted" onClick={startEditDate}>
                    {t("transactions.date.edit", "Koreksi tanggal")}
                  </button>
                )}
              </div>
              <div>{t("transactions.detail.source", "Sumber:")} <span className="text-neutral-200">{detail.order.source}</span></div>
              {detail.order.businessDate && detail.order.businessDate !== detail.order.createdAt && (
                <div className="col-span-2">{t("transactions.detail.recordedAt", "Dicatat sistem:")} <span className="text-neutral-200">{new Date(detail.order.createdAt).toLocaleString("id-ID")}</span></div>
              )}
            </div>
            {editingDate && (
              <div className="rounded-lg bg-neutral-800/60 p-2 space-y-1.5 text-xs">
                <p className="text-[11px] text-neutral-500">{t("transactions.date.hint", "Untuk transaksi yang tercatat di tanggal salah (mis. jam HP kasir keliru atau diinput belakangan). Pendapatan, HPP, jam sesi rental, dan kartu stok order ini ikut pindah. Waktu pembayaran & shift kasir tidak berubah.")}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <input type="datetime-local" className="rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1" value={dateInput} onChange={(e) => setDateInput(e.target.value)} />
                  <input
                    className="rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1 flex-1 min-w-[10rem]"
                    placeholder={t("transactions.date.reasonPlaceholder", "Alasan (mis. jam HP kasir salah)")}
                    value={dateReason}
                    onChange={(e) => setDateReason(e.target.value)}
                  />
                  <Button className="text-xs" disabled={savingDate} onClick={saveDate}>
                    {t("transactions.payment.saveMethod", "Simpan")}
                  </Button>
                  <Button variant="ghost" className="text-xs" onClick={() => setEditingDate(false)}>
                    {t("transactions.payment.cancelEdit", "Batal")}
                  </Button>
                </div>
              </div>
            )}

            <div>
              <h3 className="text-xs uppercase text-neutral-500 mb-1">{t("transactions.col.item", "Item")}</h3>
              <table className="w-full text-xs">
                <tbody>
                  {detail.items.map((it: any) => {
                    const isRental = it.itemType === "rental";
                    const isCancelled = it.kitchenStatus === "cancelled";
                    const activeCount = detail.items.filter((x: any) => x.kitchenStatus !== "cancelled").length;
                    const isEditingThis = editingRentalItemId === it.id;
                    const isDeletingThis = deletingItemId === it.id;
                    const isReplacingThis = replacingItemId === it.id;
                    return (
                      <Fragment key={it.id}>
                        <tr className={`border-b border-neutral-800 ${isCancelled ? "opacity-40" : ""}`}>
                          <td className="py-1">
                            <span className={isCancelled ? "line-through" : ""}>{it.qty}x {it.description}</span>
                            {isCancelled && <span className="ml-2 text-[10px] text-red-400">{t("transactions.item.deletedTag", "(dihapus)")}</span>}
                            {isRental && (it.rentalStartedAt || it.rentalEndedAt) && (
                              <div className="text-[10px] text-neutral-500 mt-0.5">
                                {t("transactions.rental.startTime", "Mulai")}: {it.rentalStartedAt ? new Date(it.rentalStartedAt).toLocaleString("id-ID") : "-"}
                                {" · "}
                                {t("transactions.rental.stopTime", "Berhenti")}: {it.rentalEndedAt ? new Date(it.rentalEndedAt).toLocaleString("id-ID") : "-"}
                              </div>
                            )}
                            {!isCancelled && isRental && canEditPayment && !isEditingThis && (
                              <button className="ml-2 text-cyan-400 hover:text-cyan-300 underline decoration-dotted" onClick={() => startEditRentalAmount(it)}>
                                {t("transactions.rental.editAmount", "Koreksi Nominal")}
                              </button>
                            )}
                            {!isCancelled && !isRental && canEditPayment && !isReplacingThis && (
                              <button className="ml-2 text-cyan-400 hover:text-cyan-300 underline decoration-dotted" onClick={() => startReplaceItem(it)}>
                                {t("transactions.item.replace", "Ganti")}
                              </button>
                            )}
                            {!isCancelled && canEditPayment && activeCount > 1 && (
                              <button className="ml-2 text-red-400 hover:text-red-300 underline decoration-dotted disabled:opacity-50" disabled={isDeletingThis} onClick={() => deleteItem(it)}>
                                {t("transactions.item.delete", "Hapus")}
                              </button>
                            )}
                          </td>
                          <td className="text-right">{rupiah(it.lineTotal)}</td>
                        </tr>
                        {isEditingThis && (
                          <tr>
                            <td colSpan={2}>
                              <div className="mt-2 mb-2 bg-neutral-800/60 rounded-lg p-2 space-y-1.5">
                                <p className="text-[11px] text-neutral-500">{t("transactions.rental.editHint", "Untuk memperbaiki tagihan rental yang salah (mis. karena harga paket promo berubah saat sesi masih berjalan). Sistem otomatis membatalkan & memposting ulang jurnal penjualan order ini dengan nominal yang benar.")}</p>
                                <div className="flex items-center gap-2">
                                  <input
                                    type="number"
                                    min="0"
                                    className="rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1 text-xs flex-1"
                                    value={rentalAmountInput}
                                    onChange={(e) => setRentalAmountInput(e.target.value)}
                                  />
                                  <Button className="text-xs" disabled={savingRentalAmount} onClick={saveRentalAmount}>
                                    {t("transactions.payment.saveMethod", "Simpan")}
                                  </Button>
                                  <Button variant="ghost" className="text-xs" onClick={cancelEditRentalAmount}>
                                    {t("transactions.payment.cancelEdit", "Batal")}
                                  </Button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                        {isReplacingThis && (
                          <tr>
                            <td colSpan={2}>
                              <div className="mt-2 mb-2 bg-neutral-800/60 rounded-lg p-2 space-y-1.5">
                                <p className="text-[11px] text-neutral-500">{t("transactions.item.replaceHint", "Pilih produk pengganti — stok produk lama dikembalikan, stok produk baru dikurangi. Jurnal penjualan order ini otomatis dibatalkan & diposting ulang.")}</p>
                                <div className="flex flex-wrap items-center gap-2">
                                  <div className="flex-1 min-w-[12rem]">
                                    <SearchableSelect
                                      className="text-xs"
                                      value={replaceProductId}
                                      onChange={setReplaceProductId}
                                      options={productList.map((p) => ({ value: p.id, label: `${p.name} — ${rupiah(p.price)}` }))}
                                      placeholder={t("transactions.item.selectProduct", "Pilih produk...")}
                                    />
                                  </div>
                                  <input
                                    type="number"
                                    min="1"
                                    className="rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1 text-xs w-16"
                                    title={t("transactions.item.qty", "Jml")}
                                    value={replaceQty}
                                    onChange={(e) => setReplaceQty(e.target.value)}
                                  />
                                  <Button className="text-xs" disabled={savingReplace || !replaceProductId} onClick={saveReplaceItem}>
                                    {t("transactions.payment.saveMethod", "Simpan")}
                                  </Button>
                                  <Button variant="ghost" className="text-xs" onClick={cancelReplaceItem}>
                                    {t("transactions.payment.cancelEdit", "Batal")}
                                  </Button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
              <div className="flex justify-between mt-2 text-xs text-neutral-400"><span>{t("transactions.detail.subtotal", "Subtotal")}</span><span>{rupiah(detail.order.subtotal)}</span></div>
              <div className="flex justify-between text-xs text-neutral-400"><span>{t("transactions.stat.discount", "Diskon")}</span><span>-{rupiah(detail.order.discount)}</span></div>
              <div className="flex justify-between text-xs text-neutral-400"><span>{t("transactions.stat.tax", "Pajak")}</span><span>{rupiah(detail.order.tax)}</span></div>
              <div className="flex justify-between text-xs text-neutral-400"><span>{t("transactions.detail.serviceCharge", "Service Charge")}</span><span>{rupiah(detail.order.serviceCharge)}</span></div>
              <div className="flex justify-between font-medium mt-1"><span>{t("transactions.col.total", "Total")}</span><span>{rupiah(detail.order.total)}</span></div>
            </div>

            <div>
              <h3 className="text-xs uppercase text-neutral-500 mb-1">{t("transactions.detail.paymentHeading", "Pembayaran")}</h3>
              {canEditPayment && (
                <p className="text-[11px] text-neutral-600 mb-2">{t("transactions.payment.editHint", "Untuk memperbaiki kasir yang salah pilih metode (mis. tercatat QRIS padahal terima Cash) atau nominal yang sudah tidak cocok dengan total setelah koreksi lain. Sistem otomatis membatalkan & memposting ulang jurnal penjualan order ini dengan data yang benar.")}</p>
              )}
              {detail.payments.map((p: any) => {
                const canEditThis = canEditPayment && p.status === "success";
                const isEditing = editingPaymentId === p.id;
                const amountNum = Number(paymentAmountInput);
                const noChange = isEditing && selectedMethod === p.method && Number.isFinite(amountNum) && Math.round(amountNum) === Math.round(p.amount);
                return (
                  <div key={p.id} className="text-xs text-neutral-400 mb-1.5">
                    <div className="flex justify-between items-center">
                      <span>{p.method} · {p.status}{p.kind === "deposit" ? " · DP" : ""}</span>
                      <div className="flex items-center gap-2">
                        <span>{rupiah(p.amount)}</span>
                        {canEditThis && !isEditing && (
                          <button className="text-cyan-400 hover:text-cyan-300 underline decoration-dotted" onClick={() => startEditPayment(p)}>
                            {t("transactions.payment.editMethod", "Koreksi")}
                          </button>
                        )}
                      </div>
                    </div>
                    {isEditing && (
                      <div className="flex flex-wrap items-center gap-2 mt-1 bg-neutral-800/60 rounded-lg p-2">
                        <select
                          className="rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1 text-xs"
                          value={selectedMethod}
                          onChange={(e) => setSelectedMethod(e.target.value)}
                        >
                          {methodOptions.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                        </select>
                        <input
                          type="number"
                          min="0"
                          className="rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1 text-xs flex-1 min-w-[6rem]"
                          value={paymentAmountInput}
                          onChange={(e) => setPaymentAmountInput(e.target.value)}
                        />
                        <Button className="text-xs" disabled={saving || noChange} onClick={() => savePaymentMethod(p.id, p.method, p.amount)}>
                          {t("transactions.payment.saveMethod", "Simpan")}
                        </Button>
                        <Button variant="ghost" className="text-xs" onClick={cancelEditPayment}>
                          {t("transactions.payment.cancelEdit", "Batal")}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
              {detail.payments.length === 0 && <p className="text-xs text-neutral-500">{t("transactions.detail.noPayments", "Belum ada pembayaran.")}</p>}
              {canEditPayment && detail.order.status !== "cancelled" && !addingPayment && (
                <button className="mt-2 text-xs text-cyan-400 hover:text-cyan-300 underline decoration-dotted" onClick={startAddPayment}>
                  {t("transactions.payment.addButton", "+ Tambah Pembayaran")}
                </button>
              )}
              {addingPayment && (
                <div className="mt-2 bg-neutral-800/60 rounded-lg p-2 space-y-1.5">
                  <p className="text-[11px] text-neutral-500">{t("transactions.payment.addHint", "Untuk menambah split pembayaran yang belum tercatat — mis. sebagian dibayar cash, sebagian QRIS, tapi yang QRIS belum diinput.")}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      className="rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1 text-xs"
                      value={addPaymentMethod}
                      onChange={(e) => setAddPaymentMethod(e.target.value)}
                    >
                      {methodOptions.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                    </select>
                    <input
                      type="number"
                      min="1"
                      placeholder={t("transactions.payment.amount", "Nominal")}
                      className="rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1 text-xs flex-1 min-w-[6rem]"
                      value={addPaymentAmount}
                      onChange={(e) => setAddPaymentAmount(e.target.value)}
                    />
                    <Button className="text-xs" disabled={savingAddPayment || !addPaymentMethod || !addPaymentAmount} onClick={saveAddPayment}>
                      {t("transactions.payment.saveMethod", "Simpan")}
                    </Button>
                    <Button variant="ghost" className="text-xs" onClick={cancelAddPayment}>
                      {t("transactions.payment.cancelEdit", "Batal")}
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <div>
              <h3 className="text-xs uppercase text-neutral-500 mb-1">{t("transactions.detail.journalHeading", "Jurnal Akuntansi")}</h3>
              {detail.journal.length === 0 && <p className="text-xs text-neutral-500">{t("transactions.detail.noJournal", "Belum ada jurnal terkait.")}</p>}
              {detail.journal.map((j: any) => (
                <div key={j.id} className="border border-neutral-800 rounded-lg p-2 mb-2">
                  <div className="text-xs text-neutral-400 flex justify-between">
                    <span>{j.description}</span>
                    <Badge status={j.status === "posted" ? "success" : "failed"}>{j.status}</Badge>
                  </div>
                  <table className="w-full text-xs mt-1">
                    <tbody>
                      {j.lines.map((l: any) => (
                        <tr key={l.id}>
                          <td className="text-neutral-400">{l.accountCode} {l.accountName}</td>
                          <td className="text-right">{l.debit > 0 ? rupiah(l.debit) : ""}</td>
                          <td className="text-right text-neutral-500">{l.credit > 0 ? rupiah(l.credit) : ""}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function CashierPerformanceTab({ outletId }: { outletId: string }) {
  const { t } = useDashboardLang();
  const [preset, setPreset] = useState<PeriodPreset>("today");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [rows, setRows] = useState<any[]>([]);
  const range = useMemo(() => resolvePreset(preset, customFrom, customTo), [preset, customFrom, customTo]);

  useEffect(() => {
    if (!range.from || !range.to) return;
    fetchJsonArray(`/api/reports/cashier-performance?outletId=${outletId}&from=${range.from}&to=${range.to}`).then(setRows);
  }, [outletId, range.from, range.to]);

  return (
    <div className="space-y-4">
      <Card><PeriodBar preset={preset} setPreset={setPreset} customFrom={customFrom} setCustomFrom={setCustomFrom} customTo={customTo} setCustomTo={setCustomTo} /></Card>
      <Card>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-neutral-500 border-b border-neutral-800">
              <th className="py-2">{t("transactions.col.rank", "Rank")}</th><th>{t("transactions.col.cashier", "Kasir")}</th><th>{t("transactions.col.transactionCount", "Transaksi")}</th><th>{t("transactions.col.totalSales", "Total Penjualan")}</th><th>{t("transactions.col.average", "Rata-rata")}</th>
              <th>{typeLabel(t, "rental")}</th><th>{typeLabel(t, "fnb")}</th><th>{typeLabel(t, "product")}</th><th>{t("transactions.stat.discount", "Diskon")}</th><th>{t("transactions.action.void", "Batalkan")}</th><th>{t("transactions.col.shift", "Shift")}</th><th>{t("transactions.col.cashVariance", "Cash Variance")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.staffUserId} className="border-b border-neutral-900">
                <td className="py-2">#{r.rank}</td>
                <td className="font-medium">{r.staffName}</td>
                <td>{r.transactionCount}</td>
                <td>{rupiah(r.totalSales)}</td>
                <td>{rupiah(r.avgTransaction)}</td>
                <td>{rupiah(r.rentalTotal)}</td>
                <td>{rupiah(r.fnbTotal)}</td>
                <td>{rupiah(r.productTotal)}</td>
                <td>{rupiah(r.discountTotal)}</td>
                <td>{r.voidCount}</td>
                <td>{r.shiftsCount}</td>
                <td className={r.totalVariance < 0 ? "text-red-400" : r.totalVariance > 0 ? "text-emerald-400" : ""}>{rupiah(r.totalVariance)}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={12} className="text-center text-neutral-500 py-6">{t("transactions.emptyCashier", "Tidak ada transaksi kasir pada periode ini.")}</td></tr>}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
