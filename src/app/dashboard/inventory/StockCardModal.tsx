"use client";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { DATE_LOCALE, useDashboardLang } from "@/lib/i18n/dashboard-lang";
import { showAlert, showConfirm, showPrompt } from "@/lib/ui/dialog";
import "@/lib/i18n/dict-inventory-opname";
import "@/lib/i18n/dict-inventory-valuation";
import { useCurrency } from "@/lib/currency/client";
import { stockCardBreakdown, stockCardForPeriod, stockCardPeriodRange, withoutHiddenRows, type StockCardPeriodKind, type StockCardRow } from "@/lib/inventory/opname-timing";
import { outletDateYmd } from "@/lib/time/outlet-time";

type CardRow = StockCardRow & { reversible: boolean; blocked: string | null; reversed: boolean; isReversal: boolean; likelyDuplicate: boolean; superseded?: boolean; cancelledPair?: boolean; reversalKind?: string | null; staffName?: string | null; staffRole?: string | null; staffFromDocument?: boolean };

interface StockCardResponse {
  product: { id: string; name: string; unit: string; stockQty: number };
  rows: CardRow[];
  totalIn: number;
  totalOut: number;
  ledgerBalance: number;
  gap: number;
}

/**
 * Kartu stok satu produk (GET /api/inventory/stock-card?productId=…): setiap mutasi urut tanggal
 * transaksi dengan saldo berjalan, Q_akhir = Q_awal + Σ masuk − Σ keluar, lalu dicocokkan dengan stok
 * sistem. Baris yang bertanda tanggal hitung menunjukkan dari mana angka Mode Hitung berasal.
 */
export function StockCardModal({ productId, countAt, canFix, onClose, onChanged }: { productId: string; countAt: string | null; canFix: boolean; onClose: () => void; onChanged?: () => void }) {
  const { t, lang } = useDashboardLang();
  const locale = DATE_LOCALE[lang] ?? "id-ID";
  const [data, setData] = useState<StockCardResponse | null>(null);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Filter periode (WIB): semua / per tanggal / per bulan / per tahun.
  const today = outletDateYmd(new Date());
  const [periodKind, setPeriodKind] = useState<StockCardPeriodKind>("all");
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [year, setYear] = useState(today.slice(0, 4));
  // Baris yang saling menutup — pasangan dibatalkan + pembatalannya, dan riwayat edit invoice Belanja
  // Supplier (batal + catat ulang) — disembunyikan secara bawaan; datanya tetap ada untuk audit.
  const [showInvoiceHistory, setShowInvoiceHistory] = useState(false);

  // Batalkan baris dobel: baris pembalik merujuk baris asli (riwayat tetap utuh, append-only).
  const reverse = async (r: CardRow) => {
    const opening = r.reversalKind === "opening";
    const reason = await showPrompt(
      opening
        ? t("inventory.card.deleteOpeningPrompt", "Hapus stok awal {qty}? Stok sistem dikurangi {qty} dan nilai Persediaan di Neraca ikut turun (jurnal Stok Awal dibalik ke Ekuitas Saldo Awal). Baris ini lalu disembunyikan dari kartu stok. Tulis alasannya:").replaceAll("{qty}", String(r.qty))
        : r.reversalKind === "deleted_order"
          ? t("inventory.card.deletedOrderPrompt", "Batalkan pengembalian stok dari transaksi yang dihapus ({desc})? Stok sistem dikurangi lagi {qty} dan Persediaan di Neraca ikut turun (Koreksi Persediaan, ekuitas). Transaksinya sendiri tidak bisa dipulihkan karena sudah dihapus permanen — bila penjualannya memang terjadi, catat ulang lewat Kasir tanpa memotong stok lagi. Tulis alasannya:")
              .replace("{desc}", r.note || r.type)
              .replace("{qty}", String(r.qty))
          : t("inventory.card.reversePrompt", "Batalkan baris ini ({desc}, {qty})? Stok sistem dikembalikan {back} dan baris pembalik dicatat — baris aslinya tetap terlihat sebagai \"dibatalkan\". Tulis alasannya:")
        .replace("{desc}", r.note || r.type)
        .replace("{qty}", r.qty > 0 ? `+${r.qty}` : String(r.qty))
        .replace("{back}", -r.qty > 0 ? `+${-r.qty}` : String(-r.qty)),
      {
        required: true,
        defaultValue: opening
          ? t("inventory.card.deleteOpeningDefault", "Stok awal salah input")
          : r.reversalKind === "deleted_order"
            ? t("inventory.card.deletedOrderDefault", "Transaksi terhapus tidak sengaja — barang memang sudah keluar")
            : /stock opname/i.test(r.note ?? "")
            ? t("inventory.card.reverseDefaultOpname", "Opname salah hitung")
            : t("inventory.card.reverseDefault", "Input dobel"),
        confirmLabel: opening ? t("inventory.card.deleteOpening", "Hapus stok awal") : t("inventory.card.reverse", "Batalkan baris"),
        tone: "danger",
      }
    );
    if (reason === null) return;
    setBusyId(r.id);
    try {
      const res = await fetch("/api/inventory/stock-card", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "reverse", movementId: r.id, reason }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) return showAlert(j.error ?? res.statusText);
      setTick((x) => x + 1);
      onChanged?.();
    } finally {
      setBusyId(null);
    }
  };

  useEffect(() => {
    let alive = true;
    fetch(`/api/inventory/stock-card?productId=${encodeURIComponent(productId)}`, { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!alive) return;
        if (!r.ok) setError(j.error ?? r.statusText);
        else setData(j as StockCardResponse);
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [productId, tick]);

  const blockedText = (b: string) =>
    b === "purchase"
      ? t("inventory.card.blockedPurchase", "Batalkan lewat tab Belanja Supplier (Edit/Hapus invoice) supaya hutang/kas dan jurnalnya ikut dikoreksi.")
      : t("inventory.card.blockedOther", "Berasal dari dokumen lain — batalkan lewat dokumen sumbernya.");
  const roleText = (role: string) => {
    switch (role) {
      case "owner":
        return t("staff.role.owner", "Owner");
      case "superuser":
        return t("staff.role.superuser", "Superuser");
      case "manager":
        return t("staff.role.manager", "Manager");
      case "cashier":
        return t("staff.role.cashier", "Kasir");
      case "accountant":
        return t("staff.role.accountant", "Akuntan");
      case "kitchen":
        return t("staff.role.kitchen", "Dapur");
      case "supervisor":
        return t("staff.role.supervisor", "Supervisor");
      default:
        return role;
    }
  };
  const fmt = (iso: string) => new Date(iso).toLocaleString(locale, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const countMs = countAt ? Date.parse(countAt) : null;
  const range = stockCardPeriodRange(periodKind, periodKind === "day" ? day : periodKind === "month" ? month : year);
  const isHidden = (r: CardRow) => !!(r.superseded || r.cancelledPair);
  // Saldo berjalan dihitung ulang tanpa baris tersembunyi (jumlahnya nol → saldo akhir tetap sama).
  const clean = data ? (showInvoiceHistory ? { rows: data.rows, totalIn: data.totalIn, totalOut: data.totalOut } : withoutHiddenRows(data.rows, isHidden)) : null;
  const period = clean ? stockCardForPeriod(clean.rows, range) : null;
  const hiddenHistory = data ? (range ? stockCardForPeriod(data.rows, range).rows : data.rows).filter(isHidden).length : 0;
  const visibleRows = period?.rows ?? [];
  // Rumus per jenis mutasi pada periode terpilih: saldo awal + belanja − penjualan ± opname ± penyesuaian.
  const breakdown = stockCardBreakdown(visibleRows);
  const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
  const yearOptions = Array.from({ length: 6 }, (_, i) => String(Number(today.slice(0, 4)) - i));
  const atCount = data && countMs !== null ? [...data.rows].reverse().find((r) => Date.parse(r.effectiveAt) <= countMs)?.balance ?? 0 : null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-6" role="dialog" aria-modal="true">
      <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-neutral-700 bg-[#0b0f1a]">
        <div className="flex items-start gap-3 border-b border-neutral-800 p-4">
          <div className="flex-1">
            <h2 className="text-base font-bold text-neutral-50">
              {t("inventory.card.title", "Kartu Stok")}
              {data ? ` — ${data.product.name}` : ""}
            </h2>
            <p className="mt-0.5 text-xs text-neutral-400">{t("inventory.card.formula", "Rumus: saldo akhir = saldo awal + Σ masuk − Σ keluar. Urut tanggal transaksi (belanja = tanggal belanja, stock opname = jam hitung).")}</p>
          </div>
          <button onClick={onClose} className="text-neutral-500 hover:text-neutral-200" aria-label={t("inventory.card.close", "Tutup")}>
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-auto p-4 text-xs">
          {error && <p className="text-red-400">{error}</p>}
          {!error && !data && <p className="text-neutral-500">{t("inventory.card.loading", "Memuat kartu stok...")}</p>}
          {data && (
            <>
              <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat label={t("inventory.card.totalIn", "Σ Masuk")} value={`+${clean?.totalIn ?? data.totalIn}`} tone="text-emerald-300" />
                <Stat label={t("inventory.card.totalOut", "Σ Keluar")} value={`−${clean?.totalOut ?? data.totalOut}`} tone="text-red-300" />
                <Stat label={t("inventory.card.ledger", "Saldo kartu stok")} value={`${data.ledgerBalance} ${data.product.unit}`} />
                <Stat label={t("inventory.card.system", "Stok sistem")} value={`${data.product.stockQty} ${data.product.unit}`} tone={data.gap ? "text-amber-300" : undefined} />
              </div>
              {period && (
                <div className="mb-3 rounded-lg border border-neutral-800 bg-black/30 p-2 text-neutral-300">
                  <div className="mb-1 text-[11px] uppercase tracking-wide text-neutral-500">{t("inventory.card.formulaTitle", "Rumus stok")}</div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>{t("inventory.card.f.openingPeriod", "Saldo awal")} {period.opening}</span>
                    {breakdown.opening !== 0 && <span>{t("inventory.card.f.opening", "Stok awal")} {signed(breakdown.opening)}</span>}
                    <span className="text-emerald-300">{t("inventory.card.f.purchase", "Belanja supplier")} {signed(breakdown.purchase)}</span>
                    <span className="text-red-300">{t("inventory.card.f.sale", "Penjualan")} {signed(breakdown.sale)}</span>
                    {breakdown.opname !== 0 && <span className="text-sky-300">{t("inventory.card.f.opname", "Stock opname")} {signed(breakdown.opname)}</span>}
                    {breakdown.adjustment !== 0 && <span className="text-amber-200">{t("inventory.card.f.adjustment", "Penyesuaian")} {signed(breakdown.adjustment)}</span>}
                    <span className="font-semibold text-neutral-100">= {period.closing} {data.product.unit}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-neutral-500">
                    {t("inventory.card.formulaHint", "Belanja supplier sudah termasuk edit/pembatalan invoice & retur; penjualan sudah termasuk void/refund. Selisih antara (belanja − penjualan) dan stok selalu dari stock opname atau penyesuaian.")}
                  </p>
                </div>
              )}
              {data.gap !== 0 && (
                <p className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-amber-200">
                  {t("inventory.card.gap", "Stok sistem berbeda {gap} dari saldo kartu stok — biasanya produk lama yang belum punya baris Stok awal. Angka Mode Hitung tetap benar (dihitung dari stok sekarang mundur ke jam hitung); lengkapi lewat tombol \"Lengkapi kartu stok\".").replace("{gap}", data.gap > 0 ? `+${data.gap}` : String(data.gap))}
                </p>
              )}
              {atCount !== null && (
                <p className="mb-3 text-sky-300">
                  {t("inventory.card.atCount", "Saldo kartu stok pada jam hitung ({time}): {qty} {unit}").replace("{time}", fmt(countAt!)).replace("{qty}", String(atCount + data.gap)).replace("{unit}", data.product.unit)}
                </p>
              )}
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="text-neutral-400">{t("inventory.card.period", "Periode")}</span>
                <select value={periodKind} onChange={(e) => setPeriodKind(e.target.value as StockCardPeriodKind)} className="rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-1">
                  <option value="all">{t("inventory.card.periodAll", "Semua")}</option>
                  <option value="day">{t("inventory.card.periodDay", "Per tanggal")}</option>
                  <option value="month">{t("inventory.card.periodMonth", "Per bulan")}</option>
                  <option value="year">{t("inventory.card.periodYear", "Per tahun")}</option>
                </select>
                {periodKind === "day" && <input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} className="rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-1" />}
                {periodKind === "month" && <input type="month" value={month} max={today.slice(0, 7)} onChange={(e) => setMonth(e.target.value)} className="rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-1" />}
                {periodKind === "year" && (
                  <select value={year} onChange={(e) => setYear(e.target.value)} className="rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-1">
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                )}
                {hiddenHistory > 0 || showInvoiceHistory ? (
                  <label className="ml-auto flex cursor-pointer select-none items-center gap-1.5 text-neutral-400" title={t("inventory.card.hiddenHint", "Baris yang dibatalkan beserta baris pembatalannya, dan riwayat edit invoice Belanja Supplier, saling menutup (jumlahnya nol) sehingga disembunyikan. Stok per tanggal/jam tidak berubah; datanya tetap tersimpan untuk audit.")}>
                    <input type="checkbox" checked={showInvoiceHistory} onChange={(e) => setShowInvoiceHistory(e.target.checked)} />
                    {t("inventory.card.showHidden", "Tampilkan baris dibatalkan & riwayat edit ({n} baris)").replace("{n}", String(hiddenHistory))}
                  </label>
                ) : null}
              </div>
              {range && period && (
                <p className="mb-2 rounded-lg border border-neutral-800 bg-black/30 p-2 text-neutral-300">
                  {t("inventory.card.periodLine", "Saldo awal periode {open} + masuk {in} − keluar {out} = saldo akhir periode {close} {unit}")
                    .replace("{open}", String(period.opening))
                    .replace("{in}", String(period.totalIn))
                    .replace("{out}", String(period.totalOut))
                    .replace("{close}", String(period.closing))
                    .replace("{unit}", data.product.unit)}
                </p>
              )}
              <table className="w-full">
                <thead>
                  <tr className="border-b border-neutral-800 text-left text-neutral-500">
                    <th className="py-1.5 pr-2">{t("inventory.card.date", "Tanggal transaksi")}</th>
                    <th className="pr-2">{t("inventory.card.desc", "Keterangan")}</th>
                    <th className="pr-2 text-right">{t("inventory.card.in", "Masuk")}</th>
                    <th className="pr-2 text-right">{t("inventory.card.out", "Keluar")}</th>
                    <th className="text-right">{t("inventory.card.balance", "Saldo")}</th>
                    {canFix && <th />}
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.length === 0 && (
                    <tr>
                      <td colSpan={canFix ? 6 : 5} className="py-3 text-neutral-500">
                        {range ? t("inventory.card.emptyPeriod", "Tidak ada mutasi pada periode ini.") : t("inventory.card.empty", "Belum ada mutasi tercatat.")}
                      </td>
                    </tr>
                  )}
                  {visibleRows.map((r) => {
                    const afterCount = countMs !== null && Date.parse(r.effectiveAt) > countMs;
                    return (
                      <tr key={r.id} className={`border-b border-neutral-900 align-top ${afterCount ? "bg-sky-500/5" : ""} ${r.reversed ? "opacity-50 line-through decoration-neutral-500" : ""}`}>
                        <td className="py-1.5 pr-2 whitespace-nowrap text-neutral-300">
                          {fmt(r.effectiveAt)}
                          {r.effectiveAt !== r.createdAt && Math.abs(Date.parse(r.createdAt) - Date.parse(r.effectiveAt)) > 60_000 && (
                            <div className="text-[10px] text-neutral-600">{t("inventory.card.recordedAt", "dicatat {time}").replace("{time}", fmt(r.createdAt))}</div>
                          )}
                        </td>
                        <td className="pr-2 text-neutral-400">
                          {r.note || r.type}
                          {r.reversed && <span className="ml-1.5 rounded bg-neutral-700/60 px-1 text-[10px] text-neutral-300 no-underline">{t("inventory.card.reversed", "dibatalkan")}</span>}
                          {r.isReversal && <span className="ml-1.5 rounded bg-sky-500/15 px-1 text-[10px] text-sky-300">{t("inventory.card.reversalTag", "pembatalan")}</span>}
                          {r.superseded && <span className="ml-1.5 rounded bg-neutral-700/60 px-1 text-[10px] text-neutral-300">{t("inventory.card.supersededTag", "riwayat edit")}</span>}
                          {r.likelyDuplicate && !r.reversed && (
                            <span className="ml-1.5 rounded bg-amber-500/15 px-1 text-[10px] text-amber-300" title={t("inventory.card.duplicateHint", "Jenis, jumlah, dan dokumen sumbernya sama dengan baris sebelumnya dalam 10 menit. Cek dulu di Transaksi/Belanja sebelum membatalkan.")}>
                              {t("inventory.card.duplicate", "kemungkinan dobel")}
                            </span>
                          )}
                          <div className="text-[10px] text-neutral-500 no-underline">
                            {r.staffName
                              ? t("inventory.card.inputBy", "Diinput oleh {name}").replace("{name}", `${r.staffName}${r.staffRole ? ` (${roleText(r.staffRole)})` : ""}`) +
                                (r.staffFromDocument ? ` · ${t("inventory.card.inputByDoc", "dari dokumen sumber")}` : "")
                              : t("inventory.card.inputBySystem", "Diinput oleh sistem")}
                          </div>
                        </td>
                        <td className="pr-2 text-right text-emerald-300">{r.in ? `+${r.in}` : ""}</td>
                        <td className="pr-2 text-right text-red-300">{r.out ? `−${r.out}` : ""}</td>
                        <td className="text-right font-medium text-neutral-100">{r.balance}</td>
                        {canFix && (
                          <td className="pl-2 text-right whitespace-nowrap">
                            {r.reversible ? (
                              <button className="text-[11px] text-red-300 hover:underline disabled:opacity-50" disabled={busyId !== null} onClick={() => reverse(r)}>
                                {r.reversalKind === "opening" ? t("inventory.card.deleteOpening", "Hapus stok awal") : t("inventory.card.reverse", "Batalkan baris")}
                              </button>
                            ) : (
                              !r.reversed && !r.isReversal && r.blocked && (
                                <span className="text-[10px] text-neutral-600" title={blockedText(r.blocked)}>
                                  {r.blocked === "purchase" ? t("inventory.card.viaPurchase", "via Belanja") : t("inventory.card.viaSource", "via dokumen")}
                                </span>
                              )
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {countMs !== null && <p className="mt-2 text-[11px] text-sky-300/80">{t("inventory.card.afterHint", "Baris berlatar biru terjadi sesudah jam hitung — itulah yang dikurangkan/ditambahkan dari stok sekarang di Mode Hitung.")}</p>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-lg border border-neutral-800 bg-black/30 p-2">
      <div className="text-[10px] text-neutral-500">{label}</div>
      <div className={`text-sm font-semibold ${tone ?? "text-neutral-100"}`}>{value}</div>
    </div>
  );
}

/**
 * Cek rumus kartu stok seluruh produk (GET /api/inventory/stock-card): stok sistem harus sama dengan
 * Σ masuk − Σ keluar. Bila ada yang beda, Owner bisa melengkapi kartu stok (baris saldo awal).
 */
export function LedgerCheck({ canFix, reloadKey }: { canFix: boolean; reloadKey: unknown }) {
  const { t } = useDashboardLang();
  const [gaps, setGaps] = useState<{ productId: string; name: string; gap: number }[] | null>(null);
  const [valuation, setValuation] = useState<ValuationDetail | null>(null);
  const { formatMoney } = useCurrency();
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    fetch("/api/inventory/stock-card", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!alive) return;
        setGaps(Array.isArray(j?.gaps) ? j.gaps : []);
        setValuation(j?.valuation ?? null);
      })
      .catch(() => alive && setGaps([]));
    return () => {
      alive = false;
    };
  }, [reloadKey, tick]);

  if (!gaps) return null;
  const valuationLine = valuation && (
    <>
      <p className={Math.abs(valuation.difference) >= 1 ? "text-amber-200" : "text-emerald-300/90"}>
        {t("inventory.card.valuation", "Rekonsiliasi nilai: Σ stok × modal {stock} vs akun Persediaan di buku besar {book} → selisih {diff}.")
          .replace("{stock}", formatMoney(valuation.stockValue))
          .replace("{book}", formatMoney(valuation.bookValue))
          .replace("{diff}", formatMoney(valuation.difference))}
      </p>
      {Math.abs(valuation.difference) >= 1 && <ValuationDetailPanel valuation={valuation} canFix={canFix} onFixed={() => setTick((x) => x + 1)} />}
    </>
  );
  if (gaps.length === 0)
    return (
      <>
        <p className="text-emerald-300/90">{t("inventory.card.allMatch", "Cek kartu stok: semua stok sistem = Σ masuk − Σ keluar.")}</p>
        {valuationLine}
      </>
    );

  const fix = async () => {
    const ok = await showConfirm(
      t("inventory.card.fixConfirm", "Lengkapi kartu stok {n} produk? Ditambahkan satu baris \"Saldo awal kartu stok\" sebelum mutasi pertamanya sebesar selisihnya. Stok sistem, nilai persediaan, dan jurnal TIDAK berubah.").replace("{n}", String(gaps.length))
    );
    if (!ok) return;
    setBusy(true);
    try {
      const r = await fetch("/api/inventory/stock-card", { method: "POST" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return showAlert(j.error ?? r.statusText);
      setTick((x) => x + 1);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
    {valuationLine}
    <div className="flex flex-wrap items-center gap-2 text-amber-200">
      <span>
        {t("inventory.card.gapSummary", "Cek kartu stok: {n} produk stok sistemnya ≠ Σ masuk − Σ keluar (riwayat lama belum punya Stok awal): {names}")
          .replace("{n}", String(gaps.length))
          .replace("{names}", gaps.slice(0, 5).map((g) => `${g.name} (${g.gap > 0 ? "+" : ""}${g.gap})`).join(", ") + (gaps.length > 5 ? ", …" : ""))}
      </span>
      {canFix && (
        <Button variant="secondary" className="text-xs" disabled={busy} onClick={fix}>
          {t("inventory.card.fix", "Lengkapi kartu stok")}
        </Button>
      )}
    </div>
    </>
  );
}

interface ValuationRowView {
  productId: string;
  name: string;
  stockQty: number;
  cardQty: number;
  costPrice: number;
  layerQty: number | null;
  value: number;
  flags: ("negative" | "no_cost" | "card_gap" | "layer_gap")[];
}
interface ValuationDetail {
  bookValue: number;
  stockValue: number;
  difference: number;
  negativeValue?: number;
  method?: "average" | "fifo";
  rows?: ValuationRowView[];
}

/**
 * Rincian Persediaan Neraca ↔ kartu stok per produk (GET /api/inventory/stock-card → valuation.rows)
 * dan tombol menyamakan saldo Persediaan di Neraca dengan nilai kartu stok (audit "inventory_valuation":
 * satu jurnal ke Koreksi Persediaan di ekuitas, Laba Rugi tidak berubah).
 */
function ValuationDetailPanel({ valuation, canFix, onFixed }: { valuation: ValuationDetail; canFix: boolean; onFixed: () => void }) {
  const { t } = useDashboardLang();
  const { formatMoney } = useCurrency();
  const [open, setOpen] = useState(false);
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [busy, setBusy] = useState(false);
  const rows = valuation.rows ?? [];
  const flagged = rows.filter((r) => r.flags.length > 0);
  const shown = onlyFlagged ? flagged : rows;
  const flagLabel = (f: ValuationRowView["flags"][number]) =>
    f === "negative"
      ? t("inventory.valuation.flagNegative", "stok minus")
      : f === "no_cost"
        ? t("inventory.valuation.flagNoCost", "harga modal 0")
        : f === "card_gap"
          ? t("inventory.valuation.flagCardGap", "stok sistem ≠ kartu stok")
          : t("inventory.valuation.flagLayerGap", "lapisan FIFO ≠ stok");

  const sync = async () => {
    const ok = await showConfirm(
      t(
        "inventory.valuation.syncConfirm",
        "Samakan Persediaan di Neraca ({book}) dengan nilai kartu stok ({stock})? NEXBILL memposting satu jurnal sebesar {diff} ke Koreksi Persediaan (ekuitas) — Laba Rugi tidak berubah. Pastikan dulu stok di sistem sudah sesuai hitungan fisik dan harga modal terisi; produk bertanda di rincian dinilai apa adanya."
      )
        .replace("{book}", formatMoney(valuation.bookValue))
        .replace("{stock}", formatMoney(valuation.stockValue))
        .replace("{diff}", formatMoney(Math.abs(valuation.difference))),
      { tone: "danger" }
    );
    if (!ok) return;
    setBusy(true);
    try {
      const r = await fetch("/api/accounting/audit/fix", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: "inventory_valuation" }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return showAlert(j.error ?? r.statusText);
      await showAlert(t("inventory.valuation.synced", "Persediaan di Neraca sudah disamakan dengan nilai kartu stok."));
      onFixed();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <p className="text-neutral-400">
        {t(
          "inventory.valuation.explain",
          "Neraca mencatat Rupiah, kartu stok mencatat jumlah barang. Keduanya sama hanya bila Σ (stok × harga modal) = saldo Persediaan. Selisih biasanya dari: jurnal persediaan yang dihapus tanpa stok ikut kembali, harga modal yang berubah, stok minus, harga modal 0, atau stok awal yang dulu tidak dijurnal."
        )}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" className="text-xs" onClick={() => setOpen((v) => !v)}>
          {open ? t("inventory.valuation.hide", "Sembunyikan rincian") : t("inventory.valuation.show", "Rincian per produk ({n} bertanda)").replace("{n}", String(flagged.length))}
        </Button>
        {canFix && (
          <Button variant="secondary" className="text-xs" disabled={busy} onClick={sync}>
            {busy ? t("inventory.valuation.syncing", "Menyamakan…") : t("inventory.valuation.sync", "Samakan Neraca dengan kartu stok")}
          </Button>
        )}
      </div>
      {open && (
        <div className="rounded-lg border border-neutral-800 bg-black/30 p-2">
          <label className="mb-2 flex cursor-pointer select-none items-center gap-2 text-neutral-400">
            <input type="checkbox" checked={onlyFlagged} onChange={(e) => setOnlyFlagged(e.target.checked)} />
            {t("inventory.valuation.onlyFlagged", "Hanya produk bertanda")}
          </label>
          <div className="max-h-80 overflow-y-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-neutral-800 text-left text-neutral-500">
                  <th className="py-1">{t("inventory.valuation.colProduct", "Produk")}</th>
                  <th className="py-1 text-right">{t("inventory.valuation.colStock", "Stok sistem")}</th>
                  <th className="py-1 text-right">{t("inventory.valuation.colCard", "Saldo kartu stok")}</th>
                  <th className="py-1 text-right">{valuation.method === "fifo" ? t("inventory.valuation.colLayer", "Qty lapisan FIFO") : t("inventory.valuation.colCost", "Harga modal")}</th>
                  <th className="py-1 text-right">{t("inventory.valuation.colValue", "Nilai")}</th>
                  <th className="py-1 pl-2">{t("inventory.valuation.colNote", "Catatan")}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.productId} className="border-b border-neutral-900">
                    <td className="py-1">{r.name}</td>
                    <td className={`py-1 text-right ${r.stockQty < 0 ? "text-red-300" : ""}`}>{r.stockQty}</td>
                    <td className={`py-1 text-right ${r.flags.includes("card_gap") ? "text-amber-200" : ""}`}>{r.cardQty}</td>
                    <td className="py-1 text-right">{valuation.method === "fifo" ? r.layerQty ?? 0 : formatMoney(r.costPrice)}</td>
                    <td className="py-1 text-right">{formatMoney(r.value)}</td>
                    <td className="py-1 pl-2 text-amber-200">{r.flags.map(flagLabel).join(", ")}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-semibold">
                  <td colSpan={4} className="py-1">{t("inventory.valuation.totalStock", "Σ nilai kartu stok")}</td>
                  <td className="py-1 text-right">{formatMoney(valuation.stockValue)}</td>
                  <td />
                </tr>
                <tr className="font-semibold">
                  <td colSpan={4} className="py-1">{t("inventory.valuation.totalBook", "Persediaan di Neraca")}</td>
                  <td className="py-1 text-right">{formatMoney(valuation.bookValue)}</td>
                  <td />
                </tr>
                <tr className="font-semibold text-amber-200">
                  <td colSpan={4} className="py-1">{t("inventory.valuation.totalDiff", "Selisih (Neraca − kartu stok)")}</td>
                  <td className="py-1 text-right">{formatMoney(valuation.difference)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
