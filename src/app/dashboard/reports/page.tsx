"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Card } from "@/components/ui/Card";
import { fetchJsonObject } from "@/lib/api/fetch-json";
import { useApi } from "@/lib/api/use-api";
import "@/lib/i18n/dict-reports";
import "@/lib/i18n/dict-reports-pc";
import { DATE_LOCALE, useDashboardLang } from "@/lib/i18n/dashboard-lang";
import { useCurrency } from "@/lib/currency/client";
import { PeriodBar, resolvePeriodPreset, describePeriod, type PeriodPreset } from "@/components/reports/PeriodPicker";
import { PageGuide } from "@/components/dashboard/PageGuide";

// recharts moved to its own lazy-loaded chunks (one per tab's chart) — see BusyHoursChart.tsx's
// doc comment for the rationale. Only whichever report tab the user actually opens pays for it.
const SalesTrendChart = dynamic(() => import("@/components/dashboard/SalesTrendChart"), {
  ssr: false,
  loading: () => <div className="h-full animate-pulse rounded-lg bg-white/5" />,
});
const ExpenseTrendChart = dynamic(() => import("@/components/dashboard/ExpenseTrendChart"), {
  ssr: false,
  loading: () => <div className="h-full animate-pulse rounded-lg bg-white/5" />,
});

const TABS = ["Penjualan", "Rental", "PC Gaming", "Home Rental", "Inventori & HPP", "Pelanggan", "Beban", "Kesehatan Keuangan"] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL_KEYS: Record<Tab, { key: string; fallback: string }> = {
  "Penjualan": { key: "reports.tab.sales", fallback: "Penjualan" },
  "Rental": { key: "reports.tab.rental", fallback: "Rental" },
  "PC Gaming": { key: "reports.tab.pcGaming", fallback: "PC Gaming" },
  "Home Rental": { key: "reports.tab.homeRental", fallback: "Home Rental" },
  "Inventori & HPP": { key: "reports.tab.inventory", fallback: "Inventori & HPP" },
  "Pelanggan": { key: "reports.tab.customers", fallback: "Pelanggan" },
  "Beban": { key: "reports.tab.expenses", fallback: "Beban" },
  "Kesehatan Keuangan": { key: "reports.tab.financialHealth", fallback: "Kesehatan Keuangan" },
};

/**
 * Periode laporan — pemilih yang sama dengan tab Accounting (PeriodBar), default "Bulan ini", dan
 * laporan langsung dimuat ulang saat periode berubah. Dulu setiap tab mulai "sepanjang waktu",
 * harus menekan Terapkan, dan mengirim tanggal mentah yang membuat hari terakhir hilang.
 */
function useReportPeriod(defaultPreset: PeriodPreset = "this_month") {
  const [preset, setPreset] = useState<PeriodPreset>(defaultPreset);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const { from, to } = resolvePeriodPreset(preset, customFrom, customTo);
  const bar = (
    <Card className="space-y-1">
      <PeriodBar preset={preset} setPreset={setPreset} customFrom={customFrom} setCustomFrom={setCustomFrom} customTo={customTo} setCustomTo={setCustomTo} />
      <div className="text-[11px] text-neutral-500">{describePeriod(preset, from, to)}</div>
    </Card>
  );
  const query = (outletId: string) => {
    const params = new URLSearchParams({ outletId });
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    return params.toString();
  };
  return { from, to, bar, query };
}

export default function ReportsPage() {
  const { t } = useDashboardLang();
  const [outletId, setOutletId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("Penjualan");

  const { data: outlet } = useApi<{ id: string }>("/api/outlets/default");
  useEffect(() => {
    if (outlet) setOutletId(outlet.id);
  }, [outlet]);
  // Tab "PC Gaming" hanya untuk outlet yang mengaktifkan modul PC Gaming.
  const { data: flagData } = useApi<{ flags: { key: string; effectiveEnabled: boolean }[] }>("/api/feature-flags");
  const pcEnabled = !!flagData?.flags.find((f) => f.key === "PC_RENTAL_ENABLED")?.effectiveEnabled;
  const visibleTabs = TABS.filter((tabId) => tabId !== "PC Gaming" || pcEnabled);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="gm-display text-2xl font-bold gm-gradient-title">{t("reports.title", "Laporan & Analitik")}</h1>
        <p className="text-sm text-neutral-500">{t("reports.subtitle", "Laporan operasional per periode — penjualan, rental, inventori/HPP, dan pelanggan.")}</p>
      </div>

      <PageGuide page="reports" title={t("reports.title", "Laporan & Analitik")} />

      <div className="flex gap-1 border-b border-neutral-800 overflow-x-auto">
        {visibleTabs.map((tabId) => (
          <button key={tabId} onClick={() => setTab(tabId)}
            className={`px-3 py-2 text-sm whitespace-nowrap ${tab === tabId ? "border-b-2 border-emerald-500 text-emerald-400" : "text-neutral-500 hover:text-neutral-300"}`}>
            {t(TAB_LABEL_KEYS[tabId].key, TAB_LABEL_KEYS[tabId].fallback)}
          </button>
        ))}
      </div>

      {!outletId ? null : tab === "Penjualan" ? (
        <SalesTab outletId={outletId} />
      ) : tab === "Rental" ? (
        <RentalTab outletId={outletId} />
      ) : tab === "PC Gaming" ? (
        <PcGamingTab outletId={outletId} />
      ) : tab === "Home Rental" ? (
        <HomeRentalTab outletId={outletId} />
      ) : tab === "Inventori & HPP" ? (
        <InventoryTab outletId={outletId} />
      ) : tab === "Pelanggan" ? (
        <CustomerTab outletId={outletId} />
      ) : tab === "Beban" ? (
        <ExpenseReportTab outletId={outletId} />
      ) : (
        <FinancialHealthTab outletId={outletId} />
      )}
    </div>
  );
}

function SalesTab({ outletId }: { outletId: string }) {
  const { t } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const [data, setData] = useState<any>(null);
  const period = useReportPeriod();

  useEffect(() => {
    fetchJsonObject(`/api/reports/sales?${period.query(outletId)}`).then(setData);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outletId, period.from, period.to]);
  if (!data) return null;

  return (
    <div className="space-y-4">
      {period.bar}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card><div className="text-xs text-neutral-500">{t("reports.sales.totalRevenue", "Total Pendapatan")}</div><div className="text-xl font-bold text-emerald-400">{rupiah(data.totalRevenue)}</div></Card>
        <Card><div className="text-xs text-neutral-500">{t("reports.sales.rentalRevenue", "Pendapatan Rental")}</div><div className="text-xl font-bold">{rupiah(data.revenueRental)}</div></Card>
        <Card><div className="text-xs text-neutral-500">{t("reports.sales.posRevenue", "Pendapatan POS / F&B")}</div><div className="text-xl font-bold">{rupiah(data.revenuePos)}</div></Card>
        <Card>
          <div className="text-xs text-neutral-500">{t("reports.sales.recognizedOrders", "Jumlah Order (lunas + sebagian)")}</div>
          <div className="text-xl font-bold">{data.ordersCount}</div>
          {data.partialCount > 0 && (
            <div className="text-[11px] text-amber-400">
              {t("reports.sales.partialNote", "{n} belum lunas · piutang {amount}").replace("{n}", String(data.partialCount)).replace("{amount}", rupiah(data.receivableFromPartial))}
            </div>
          )}
        </Card>
      </div>

      {data.accounting && (
        <Card className="space-y-2 border-sky-500/25">
          <h2 className="font-medium text-sm">{t("reports.sales.reconTitle", "Cocokkan dengan Accounting (Laba Rugi periode sama)")}</h2>
          <div className="grid gap-1 text-sm sm:grid-cols-2">
            <div className="flex justify-between"><span className="text-neutral-400">{t("reports.sales.reconOrders", "Penjualan kasir & rental (laporan ini)")}</span><span>{rupiah(data.totalRevenue)}</span></div>
            <div className="flex justify-between"><span className="text-neutral-400">{t("reports.sales.reconGl", "Pendapatan usaha di Laba Rugi")}</span><span className="font-medium">{rupiah(data.accounting.operatingRevenue)}</span></div>
          </div>
          <div className="text-xs space-y-0.5">
            {data.accounting.groups.map((g: { group: string; label: string; amount: number }) => (
              <div key={g.group} className="flex justify-between text-neutral-400"><span><span className="font-mono text-[10px] text-neutral-600 mr-1">{g.group}</span>{g.label}</span><span>{rupiah(g.amount)}</span></div>
            ))}
            {data.accounting.otherIncome !== 0 && (
              <div className="flex justify-between text-neutral-500"><span>{t("reports.sales.reconOther", "Pendapatan lain-lain (47xx/7xxx, di luar pendapatan usaha)")}</span><span>{rupiah(data.accounting.otherIncome)}</span></div>
            )}
          </div>
          <p className="text-[11px] text-neutral-500">
            {t(
              "reports.sales.reconNote",
              "Selisih wajar karena laporan ini hanya berisi order kasir & rental (termasuk pajak & service charge), sedangkan Laba Rugi juga memuat fee PPOB, iuran membership, dan Home Rental. Selisih di luar itu → cek Accounting → Rekonsiliasi."
            )}
          </p>
        </Card>
      )}

      <Card style={{ height: 280 }}>
        <h2 className="font-medium mb-2 text-sm text-neutral-400">{t("reports.sales.dailyTrend", "Tren Pendapatan Harian")}</h2>
        {data.byDay.length > 0 ? (
          <SalesTrendChart data={data.byDay} />
        ) : <p className="text-sm text-neutral-500">{t("reports.noDataPeriod", "Tidak ada data pada periode ini.")}</p>}
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <h2 className="font-medium mb-2">{t("reports.sales.byPaymentMethod", "Pendapatan per Metode Pembayaran")}</h2>
          {data.byPaymentMethod.map((m: any) => (
            <div key={m.method} className="flex justify-between text-sm py-1 capitalize"><span>{m.method.replace(/_/g, " ")}</span><span>{rupiah(m.amount)}</span></div>
          ))}
          {data.byPaymentMethod.length === 0 && <p className="text-sm text-neutral-500">{t("reports.noData", "Tidak ada data.")}</p>}
        </Card>
        <Card>
          <h2 className="font-medium mb-2">{t("reports.sales.discountTaxService", "Diskon, Pajak & Service Charge")}</h2>
          <div className="flex justify-between text-sm py-1"><span className="text-neutral-400">{t("reports.sales.totalDiscount", "Total Diskon")}</span><span>{rupiah(data.totalDiscount)}</span></div>
          <div className="flex justify-between text-sm py-1"><span className="text-neutral-400">{t("reports.sales.totalTax", "Total Pajak")}</span><span>{rupiah(data.totalTax)}</span></div>
          <div className="flex justify-between text-sm py-1"><span className="text-neutral-400">{t("reports.sales.totalServiceCharge", "Total Service Charge")}</span><span>{rupiah(data.totalServiceCharge)}</span></div>
        </Card>
      </div>
    </div>
  );
}

function RentalTab({ outletId }: { outletId: string }) {
  const { t } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const [data, setData] = useState<any>(null);
  const period = useReportPeriod();

  useEffect(() => {
    // Unit PS/konsol saja — seat PC punya tab "PC Gaming" sendiri.
    fetchJsonObject(`/api/reports/rental?${period.query(outletId)}&kind=console`).then(setData);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outletId, period.from, period.to]);
  if (!data) return null;

  const minutesLabel = t("reports.minutesSuffix", "menit");

  return (
    <div className="space-y-4">
      {period.bar}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card><div className="text-xs text-neutral-500">{t("reports.rental.totalRevenue", "Total Pendapatan Rental")}</div><div className="text-xl font-bold text-emerald-400">{rupiah(data.totalRevenue)}</div></Card>
        <Card>
          <div className="text-xs text-neutral-500">{t("reports.rental.totalSessions", "Total Sesi Selesai")}</div>
          <div className="text-xl font-bold">{data.totalSessions}</div>
          {data.excludedCancelled > 0 && <div className="text-[11px] text-neutral-500">{t("reports.rental.excludedCancelled", "{n} sesi dengan tagihan dibatalkan tidak dihitung").replace("{n}", String(data.excludedCancelled))}</div>}
        </Card>
        <Card><div className="text-xs text-neutral-500">{t("reports.rental.avgDuration", "Rata-rata Durasi")}</div><div className="text-xl font-bold">{data.avgDurationMinutes} {minutesLabel}</div></Card>
        <Card><div className="text-xs text-neutral-500">{t("reports.rental.unitCount", "Jumlah Unit PS")}</div><div className="text-xl font-bold">{data.unitCount}</div></Card>
      </div>

      <Card>
        <h2 className="font-medium mb-3">{t("reports.rental.revenuePerUnit", "Pendapatan per Unit PS")}</h2>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-neutral-500 border-b border-neutral-800"><th className="py-2">{t("reports.table.unit", "Unit")}</th><th>{t("reports.table.type", "Tipe")}</th><th className="text-right">{t("reports.table.sessions", "Sesi")}</th><th className="text-right">{t("reports.rental.avgDuration", "Rata-rata Durasi")}</th><th className="text-right">{t("reports.table.revenue", "Pendapatan")}</th></tr></thead>
          <tbody>
            {data.perUnit.map((u: any) => (
              <tr key={u.unitId} className="border-b border-neutral-900">
                <td className="py-2">{u.unitName}</td>
                <td className="uppercase text-neutral-400">{u.consoleType}</td>
                <td className="text-right">{u.sessionsCount}</td>
                <td className="text-right">{u.avgDurationMinutes} {minutesLabel}</td>
                <td className="text-right font-medium">{rupiah(u.revenue)}</td>
              </tr>
            ))}
            {data.perUnit.length === 0 && <tr><td colSpan={5} className="py-4 text-center text-neutral-500">{t("reports.rental.noSessions", "Belum ada sesi selesai pada periode ini.")}</td></tr>}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

/** Laporan PC Gaming (tugas #12): pendapatan, jam main, dan okupansi per seat & per zona — termasuk seat yang belum dipakai. */
/** Senin dulu (lebih lazim untuk jadwal outlet); indeks data 0 = Minggu. */
const PC_HEAT_DAYS = [1, 2, 3, 4, 5, 6, 0];
/** Warna sel jam sibuk menurut okupansi %. */
function heatCellClass(v: number | null): string {
  if (v === null) return "bg-transparent";
  if (v <= 0) return "bg-white/[0.03]";
  if (v < 20) return "bg-cyan-500/15";
  if (v < 40) return "bg-cyan-500/30";
  if (v < 60) return "bg-cyan-500/50";
  if (v < 80) return "bg-amber-500/60";
  return "bg-rose-500/70";
}

function PcGamingTab({ outletId }: { outletId: string }) {
  const { t, lang } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const [data, setData] = useState<any>(null);
  const period = useReportPeriod();

  useEffect(() => {
    fetchJsonObject(`/api/reports/rental?${period.query(outletId)}&kind=pc`).then(setData);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outletId, period.from, period.to]);
  if (!data) return null;

  const hours = (m: number) => `${(m / 60).toLocaleString(undefined, { maximumFractionDigits: 1 })} ${t("reports.pc.hoursSuffix", "jam")}`;
  const pct = (v: number | null) => (v === null || v === undefined ? "—" : `${v}%`);
  const noZone = t("reports.pc.noZone", "Tanpa zona");
  // Okupansi utama: terhadap jam buka (shift kasir) bila ada, selain itu terhadap 24 jam.
  const hasOpen = data.occupancyOpenPct !== null && data.occupancyOpenPct !== undefined;
  const occ = (row: { occupancyPct: number | null; occupancyOpenPct?: number | null }) => pct(hasOpen ? (row.occupancyOpenPct ?? null) : row.occupancyPct);
  const dayName = (d: number) => new Date(Date.UTC(2026, 0, 4 + d)).toLocaleDateString(DATE_LOCALE[lang], { weekday: "short", timeZone: "UTC" });
  const hourRange = (h: number) => `${String(h).padStart(2, "0")}.00–${String((h + 1) % 24).padStart(2, "0")}.00`;

  return (
    <div className="space-y-4">
      {period.bar}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card><div className="text-xs text-neutral-500">{t("reports.pc.totalRevenue", "Pendapatan PC")}</div><div className="text-xl font-bold text-emerald-400">{rupiah(data.totalRevenue)}</div></Card>
        <Card><div className="text-xs text-neutral-500">{t("reports.pc.totalSessions", "Sesi selesai")}</div><div className="text-xl font-bold">{data.totalSessions}</div></Card>
        <Card><div className="text-xs text-neutral-500">{t("reports.pc.playTime", "Total jam main")}</div><div className="text-xl font-bold">{hours(data.totalMinutes)}</div></Card>
        <Card>
          <div className="text-xs text-neutral-500">{t("reports.pc.occupancy", "Okupansi rata-rata")}</div>
          {hasOpen ? (
            <>
              <div className="text-xl font-bold">{pct(data.occupancyOpenPct)}</div>
              <div className="text-[11px] text-neutral-500">
                {t("reports.pc.occupancyOpenBasis", "Dari jam buka (shift kasir): {h}").replace("{h}", hours(data.openMinutes ?? 0))}
              </div>
              <div className="text-[11px] text-neutral-500">{t("reports.pc.occupancy24", "Dasar 24 jam: {p}").replace("{p}", pct(data.occupancyPct))}</div>
            </>
          ) : (
            <>
              <div className="text-xl font-bold">{pct(data.occupancyPct)}</div>
              <div className="text-[11px] text-neutral-500">{t("reports.pc.occupancyBasis", "Dari 24 jam per hari × seat aktif")}</div>
              <div className="text-[11px] text-neutral-500">{t("reports.pc.occupancyNoShift", "Buka & tutup shift kasir untuk melihat okupansi terhadap jam buka.")}</div>
            </>
          )}
        </Card>
      </div>

      {data.perZone.length > 0 && (
        <Card>
          <h2 className="font-medium mb-3">{t("reports.pc.perZone", "Per zona")}</h2>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-neutral-500 border-b border-neutral-800"><th className="py-2">{t("reports.pc.zone", "Zona")}</th><th className="text-right">{t("reports.pc.seats", "Seat")}</th><th className="text-right">{t("reports.table.sessions", "Sesi")}</th><th className="text-right">{t("reports.pc.playTime", "Total jam main")}</th><th className="text-right">{t("reports.pc.occupancyShort", "Okupansi")}</th><th className="text-right">{t("reports.pc.revenuePerSeat", "Pendapatan/seat")}</th><th className="text-right">{t("reports.table.revenue", "Pendapatan")}</th></tr></thead>
            <tbody>
              {data.perZone.map((z: any) => (
                <tr key={z.zone ?? "-"} className="border-b border-neutral-900">
                  <td className="py-2">{z.zone ?? noZone}</td>
                  <td className="text-right">{z.seats}</td>
                  <td className="text-right">{z.sessionsCount}</td>
                  <td className="text-right">{hours(z.totalMinutes)}</td>
                  <td className="text-right">{occ(z)}</td>
                  <td className="text-right">{rupiah(z.revenuePerSeat)}</td>
                  <td className="text-right font-medium">{rupiah(z.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Card>
        <h2 className="font-medium mb-3">{t("reports.pc.perSeat", "Per seat PC")}</h2>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-neutral-500 border-b border-neutral-800"><th className="py-2">{t("reports.pc.seat", "Seat")}</th><th>{t("reports.pc.zone", "Zona")}</th><th className="text-right">{t("reports.table.sessions", "Sesi")}</th><th className="text-right">{t("reports.pc.playTime", "Total jam main")}</th><th className="text-right">{t("reports.rental.avgDuration", "Rata-rata Durasi")}</th><th className="text-right">{t("reports.pc.busiestHour", "Jam tersibuk")}</th><th className="text-right">{t("reports.pc.occupancyShort", "Okupansi")}</th><th className="text-right">{t("reports.table.revenue", "Pendapatan")}</th><th className="text-right" title={t("reports.pc.paybackHint", "Pendapatan seumur seat ÷ harga perolehan aset PC-nya (menu Fixed Asset).")}>{t("reports.pc.payback", "Balik modal")}</th></tr></thead>
          <tbody>
            {data.perUnit.map((u: any) => (
              <tr key={u.unitId} className="border-b border-neutral-900">
                <td className="py-2">{u.unitName}</td>
                <td className="text-neutral-400">{u.zone ?? noZone}</td>
                <td className="text-right">{u.sessionsCount}</td>
                <td className="text-right">{hours(u.totalMinutes)}</td>
                <td className="text-right">{u.avgDurationMinutes} {t("reports.minutesSuffix", "menit")}</td>
                <td className="text-right text-neutral-400">{u.busiestHour === null || u.busiestHour === undefined ? "—" : hourRange(u.busiestHour)}</td>
                <td className="text-right">{occ(u)}</td>
                <td className="text-right font-medium">{rupiah(u.revenue)}</td>
                <td className={`text-right ${u.paybackPct !== null && u.paybackPct >= 100 ? "text-emerald-400" : "text-neutral-300"}`} title={u.assetCost ? `${rupiah(u.lifetimeRevenue ?? 0)} / ${rupiah(u.assetCost)}` : undefined}>
                  {pct(u.paybackPct)}
                </td>
              </tr>
            ))}
            {data.perUnit.length === 0 && <tr><td colSpan={9} className="py-4 text-center text-neutral-500">{t("reports.pc.noSeats", "Belum ada seat PC. Tambahkan di menu PC Gaming.")}</td></tr>}
          </tbody>
        </table>
        {data.perUnit.length > 0 && data.perUnit.every((u: { assetCost: number | null }) => !u.assetCost) && (
          <p className="mt-3 text-xs text-neutral-500">
            {t("reports.pc.paybackEmpty", "Balik modal muncul setelah PC didaftarkan sebagai aset: Fixed Asset › Pembelian Aset › \"Isi dari seat PC Gaming\".")}
          </p>
        )}
      </Card>

      {data.peakHours && (
        <Card>
          <h2 className="font-medium mb-1">{t("reports.pc.peakHours", "Jam sibuk")}</h2>
          <p className="mb-3 text-xs text-neutral-500">{t("reports.pc.peakHoursHint", "Rata-rata seat PC yang terpakai per hari & jam (waktu outlet) selama periode ini. Pakai untuk menentukan jam happy hour, tarif malam, dan jadwal staf.")}</p>
          {data.peakHours.top.length > 0 ? (
            <div className="mb-3 flex flex-wrap gap-2 text-xs">
              <span className="text-neutral-500">{t("reports.pc.peakTop", "Teramai:")}</span>
              {data.peakHours.top.map((x: { day: number; hour: number; pct: number }) => (
                <span key={`${x.day}-${x.hour}`} className="rounded-full bg-white/5 px-2 py-0.5">
                  {dayName(x.day)} {hourRange(x.hour)} · {x.pct}%
                </span>
              ))}
            </div>
          ) : (
            <p className="mb-3 text-xs text-neutral-500">{t("reports.pc.peakEmpty", "Belum ada sesi PC di periode ini.")}</p>
          )}
          <div className="overflow-x-auto">
            <table className="border-separate border-spacing-[2px] text-[10px]">
              <thead>
                <tr>
                  <th />
                  {Array.from({ length: 24 }, (_, h) => (
                    <th key={h} className="w-6 text-center font-normal text-neutral-500">{String(h).padStart(2, "0")}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PC_HEAT_DAYS.map((d) => (
                  <tr key={d}>
                    <td className="pr-2 text-neutral-400">{dayName(d)}</td>
                    {data.peakHours.occupancy[d].map((v: number | null, h: number) => (
                      <td key={h} title={`${dayName(d)} ${hourRange(h)}: ${pct(v)}`} className={`h-5 w-6 rounded-sm ${heatCellClass(v)}`} />
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-neutral-500">
            <span>0%</span>
            {[10, 30, 50, 70, 90].map((v) => <span key={v} className={`inline-block h-3 w-5 rounded-sm ${heatCellClass(v)}`} />)}
            <span>100%</span>
          </div>
        </Card>
      )}
    </div>
  );
}

/** Home Rental ("sewa dibawa pulang") revenue report — separate from RentalTab above, which is the in-house PS booth-session business. Covers every revenue category the owner sells by: sewa 12/24 jam/mingguan, TV, accessory, delivery/pickup jarak, denda keterlambatan, penggantian kerusakan, dan diskon — same getHomeRentalReports bundle the Home Rental module's own Laporan tab uses. */
function HomeRentalTab({ outletId }: { outletId: string }) {
  const { t } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const [data, setData] = useState<any>(null);
  const period = useReportPeriod();

  useEffect(() => {
    fetchJsonObject(`/api/reports/home-rental?${period.query(outletId)}`).then(setData);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outletId, period.from, period.to]);
  if (!data) return null;

  return (
    <div className="space-y-4">
      {period.bar}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card><div className="text-xs text-neutral-500">{t("reports.homeRental.totalRevenue", "Total Pendapatan Home Rental")}</div><div className="text-xl font-bold text-emerald-400">{rupiah(data.revenue.totalAmount)}</div></Card>
        <Card><div className="text-xs text-neutral-500">{t("reports.homeRental.transactions", "Transaksi")}</div><div className="text-xl font-bold">{data.revenue.transactionCount}</div></Card>
        <Card><div className="text-xs text-neutral-500">{t("reports.homeRental.lateFee", "Denda Keterlambatan")}</div><div className="text-xl font-bold text-amber-400">{rupiah(data.lateFeeReport.total)}</div></Card>
        <Card><div className="text-xs text-neutral-500">{t("reports.homeRental.damageFee", "Penggantian Kerusakan")}</div><div className="text-xl font-bold text-red-400">{rupiah(data.damageReport.total)}</div></Card>
      </div>

      <Card>
        <h2 className="font-medium mb-2">{t("reports.homeRental.revenueByCategory", "Rincian Pendapatan per Kategori")}</h2>
        <div className="flex justify-between text-sm py-1"><span className="text-neutral-400">{t("reports.homeRental.rentalFeeLabel", "Sewa (12 jam / 24 jam / mingguan / tambahan hari)")}</span><span>{rupiah(data.revenue.rentalFee)}</span></div>
        <div className="flex justify-between text-sm py-1"><span className="text-neutral-400">{t("reports.homeRental.deliveryFee", "Biaya Antar (Delivery)")}</span><span>{rupiah(data.revenue.deliveryFee)}</span></div>
        <div className="flex justify-between text-sm py-1"><span className="text-neutral-400">{t("reports.homeRental.pickupFee", "Biaya Jemput (Pickup)")}</span><span>{rupiah(data.revenue.pickupFee)}</span></div>
        <div className="flex justify-between text-sm py-1"><span className="text-neutral-400">{t("reports.homeRental.lateFee", "Denda Keterlambatan")}</span><span>{rupiah(data.lateFeeReport.total)} <span className="text-neutral-500">({data.lateFeeReport.count}x)</span></span></div>
        <div className="flex justify-between text-sm py-1"><span className="text-neutral-400">{t("reports.homeRental.damageFee", "Penggantian Kerusakan")}</span><span>{rupiah(data.damageReport.total)} <span className="text-neutral-500">({data.damageReport.count}x)</span></span></div>
        <div className="flex justify-between text-sm py-1"><span className="text-neutral-400">{t("reports.homeRental.discount", "Diskon")}</span><span className="text-red-400">-{rupiah(data.revenue.discountAmount)}</span></div>
      </Card>

      <Card>
        <h2 className="font-medium mb-3">{t("reports.homeRental.revenueByType", "Pendapatan per Tipe Produk (PS3/PS4/PS5/Playbox/TV/Accessory/Package)")}</h2>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-neutral-500 border-b border-neutral-800"><th className="py-2">{t("reports.table.type", "Tipe")}</th><th className="text-right">{t("reports.table.transactionCount", "Jumlah Transaksi")}</th><th className="text-right">{t("reports.table.revenue", "Pendapatan")}</th></tr></thead>
          <tbody>
            {data.byProductType.map((pt: any) => (
              <tr key={pt.type} className="border-b border-neutral-900">
                <td className="py-2 capitalize">{pt.type}</td>
                <td className="text-right">{pt.count}</td>
                <td className="text-right font-medium">{rupiah(pt.revenue)}</td>
              </tr>
            ))}
            {data.byProductType.length === 0 && <tr><td colSpan={3} className="py-4 text-center text-neutral-500">{t("reports.homeRental.noTransactions", "Belum ada transaksi Home Rental pada periode ini.")}</td></tr>}
          </tbody>
        </table>
      </Card>

      <Card>
        <h2 className="font-medium mb-2">{t("reports.homeRental.deposit", "Deposit")}</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <div><div className="text-xs text-neutral-500">{t("reports.homeRental.depositHeld", "Ditahan")}</div><div className="font-medium">{rupiah(data.depositReport.held)}</div></div>
          <div><div className="text-xs text-neutral-500">{t("reports.homeRental.depositReleased", "Dilepas")}</div><div className="font-medium">{rupiah(data.depositReport.released)}</div></div>
          <div><div className="text-xs text-neutral-500">{t("reports.homeRental.depositPartial", "Dipotong Sebagian")}</div><div className="font-medium">{rupiah(data.depositReport.partiallyDeducted)}</div></div>
          <div><div className="text-xs text-neutral-500">{t("reports.homeRental.depositForfeited", "Hangus")}</div><div className="font-medium">{rupiah(data.depositReport.forfeited)}</div></div>
        </div>
      </Card>
    </div>
  );
}

function InventoryTab({ outletId }: { outletId: string }) {
  const { t } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const [data, setData] = useState<any>(null);
  const period = useReportPeriod();

  useEffect(() => {
    fetchJsonObject(`/api/reports/inventory?${period.query(outletId)}`).then(setData);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outletId, period.from, period.to]);
  if (!data) return null;

  return (
    <div className="space-y-4">
      {period.bar}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card><div className="text-xs text-neutral-500">{t("reports.inventory.productRevenue", "Pendapatan Produk")}</div><div className="text-xl font-bold text-emerald-400">{rupiah(data.totalRevenue)}</div></Card>
        <Card>
          <div className="text-xs text-neutral-500">{t("reports.inventory.totalCogs", "Total HPP")}</div>
          <div className="text-xl font-bold">{rupiah(data.totalCogs)}</div>
          <div className="text-[11px] text-neutral-500">{t("reports.inventory.glCogs", "HPP di Laba Rugi: {amount}").replace("{amount}", rupiah(data.glCogs ?? 0))}</div>
        </Card>
        <Card><div className="text-xs text-neutral-500">{t("reports.inventory.grossMargin", "Margin Kotor")}</div><div className={`text-xl font-bold ${data.totalMargin >= 0 ? "text-emerald-400" : "text-red-400"}`}>{rupiah(data.totalMargin)}</div></Card>
      </div>

      <Card>
        <h2 className="font-medium mb-1">{t("reports.inventory.marginPerProduct", "Margin per Produk")}</h2>
        {data.anyEstimated && (
          <p className="text-[11px] text-neutral-500 mb-2">
            {t("reports.inventory.estimatedNote", "* HPP bertanda bintang dihitung dengan harga modal SAAT INI (tidak ada catatan harga pokok per order — metode rata-rata, produk resep, atau order lama). HPP resmi ada di Laba Rugi; selisih kecil terhadapnya wajar.")}
          </p>
        )}
        <table className="w-full text-sm">
          <thead><tr className="text-left text-neutral-500 border-b border-neutral-800"><th className="py-2">{t("reports.table.product", "Produk")}</th><th className="text-right">{t("reports.table.qtySold", "Qty Terjual")}</th><th className="text-right">{t("reports.table.revenue", "Pendapatan")}</th><th className="text-right">{t("reports.table.cogs", "HPP")}</th><th className="text-right">{t("reports.table.margin", "Margin")}</th><th className="text-right">{t("reports.table.marginPercent", "Margin %")}</th></tr></thead>
          <tbody>
            {data.perProduct.map((p: any) => (
              <tr key={p.productId} className="border-b border-neutral-900">
                <td className="py-2">{p.name}</td>
                <td className="text-right">{p.qty}</td>
                <td className="text-right">{rupiah(p.revenue)}</td>
                <td className="text-right">{rupiah(p.cogs)}{p.estimated ? " *" : ""}</td>
                <td className={`text-right font-medium ${p.margin >= 0 ? "" : "text-red-400"}`}>{rupiah(p.margin)}</td>
                <td className="text-right">{p.marginPercent}%</td>
              </tr>
            ))}
            {data.perProduct.length === 0 && <tr><td colSpan={6} className="py-4 text-center text-neutral-500">{t("reports.inventory.noProductSales", "Belum ada penjualan produk pada periode ini.")}</td></tr>}
          </tbody>
        </table>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <h2 className="font-medium mb-2">{t("reports.inventory.waste", "Waste / Kerusakan Stok")}</h2>
          {data.waste.length > 0 ? data.waste.map((w: any) => (
            <div key={w.productId} className="flex justify-between text-sm py-1"><span>{w.name}</span><span className="text-red-400">{w.qty}</span></div>
          )) : <p className="text-sm text-neutral-500">{t("reports.inventory.noWaste", "Tidak ada catatan waste pada periode ini.")}</p>}
        </Card>
        <Card>
          <h2 className="font-medium mb-2">{t("reports.inventory.lowStockNow", "Stok Menipis (Saat Ini)")}</h2>
          {data.lowStock.length > 0 ? data.lowStock.map((p: any) => (
            <div key={p.id} className="flex justify-between text-sm py-1"><span>{p.name}</span><span className="text-amber-400">{p.stockQty} / {t("reports.inventory.minShort", "min")} {p.lowStockThreshold}</span></div>
          )) : <p className="text-sm text-neutral-500">{t("reports.inventory.allStockSafe", "Semua stok aman.")}</p>}
        </Card>
      </div>
    </div>
  );
}

function CustomerTab({ outletId }: { outletId: string }) {
  const { t } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const [data, setData] = useState<any>(null);
  const period = useReportPeriod();

  useEffect(() => {
    fetchJsonObject(`/api/reports/customers?${period.query(outletId)}`).then(setData);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outletId, period.from, period.to]);
  if (!data) return null;

  return (
    <div className="space-y-4">
      {period.bar}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card>
          <div className="text-xs text-neutral-500">{t("reports.customer.totalRegistered", "Total Pelanggan Terdaftar")}</div>
          <div className="text-xl font-bold">{data.totalCustomers}</div>
          <div className="text-[11px] text-neutral-500">{t("reports.customer.activePeriod", "{n} bertransaksi pada periode ini · {amount}").replace("{n}", String(data.activeInPeriod ?? 0)).replace("{amount}", rupiah(data.spendingInPeriod ?? 0))}</div>
        </Card>
        <Card>
          <div className="text-xs text-neutral-500 mb-1">{t("reports.customer.tierDistribution", "Distribusi Membership Tier")}</div>
          <div className="flex flex-wrap gap-2">
            {data.tierDistribution.map((tier: any) => (
              <span key={tier.tierName} className="text-xs rounded-full border border-neutral-700 px-2 py-1">{tier.tierName}: {tier.count}</span>
            ))}
          </div>
        </Card>
      </div>

      <Card>
        <h2 className="font-medium mb-3">{t("reports.customer.topCustomers", "Top Pelanggan (Total Belanja Sepanjang Waktu)")}</h2>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-neutral-500 border-b border-neutral-800"><th className="py-2">{t("reports.table.name", "Nama")}</th><th>{t("reports.table.tier", "Tier")}</th><th className="text-right">{t("reports.table.totalSpending", "Total Belanja")}</th><th className="text-right">{t("reports.table.loyaltyPoints", "Poin Loyalti")}</th><th className="text-right">{t("reports.table.visitsPeriod", "Kunjungan (Periode)")}</th></tr></thead>
          <tbody>
            {data.topCustomers.map((c: any) => (
              <tr key={c.customerId} className="border-b border-neutral-900">
                <td className="py-2">{c.name}</td>
                <td className="text-neutral-400">{c.tierName}</td>
                <td className="text-right font-medium">{rupiah(c.totalSpendingAllTime)}</td>
                <td className="text-right">{c.loyaltyPoints}</td>
                <td className="text-right">{c.visitsInPeriod}</td>
              </tr>
            ))}
            {data.topCustomers.length === 0 && <tr><td colSpan={5} className="py-4 text-center text-neutral-500">{t("reports.customer.noCustomers", "Belum ada pelanggan.")}</td></tr>}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

/** All 9 requested Expense report views (Detail, by Category/Account/Supplier/Payment Method/Branch/Cost Center, Expense vs Revenue, Trend) from one /api/reports/expenses call. */
function ExpenseReportTab({ outletId }: { outletId: string }) {
  const { t, lang } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const [data, setData] = useState<any>(null);
  const period = useReportPeriod();

  useEffect(() => {
    fetchJsonObject(`/api/reports/expenses?${period.query(outletId)}`).then(setData);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outletId, period.from, period.to]);
  if (!data) return null;

  const Breakdown = ({ title, rows }: { title: string; rows: any[] }) => (
    <Card>
      <h2 className="font-medium mb-2">{title}</h2>
      {rows.length > 0 ? rows.map((r: any) => (
        <div key={r.label} className="flex justify-between text-sm py-1"><span>{r.label} <span className="text-neutral-500">({r.count})</span></span><span>{rupiah(r.amount)}</span></div>
      )) : <p className="text-sm text-neutral-500">{t("reports.noData", "Tidak ada data.")}</p>}
    </Card>
  );

  return (
    <div className="space-y-4">
      {period.bar}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <div className="text-xs text-neutral-500">{t("reports.expense.total", "Total Expense")}</div>
          <div className="text-xl font-bold text-red-400">{rupiah(data.totalExpense)}</div>
          <div className="text-[11px] text-neutral-500" title={t("reports.expense.glHint", "Beban operasional (6xxx) di Laba Rugi juga memuat penyusutan, selisih stok/kas, dan jurnal manual yang tidak lewat Expense Management.")}>
            {t("reports.expense.glOperating", "Beban operasional di Laba Rugi: {amount}").replace("{amount}", rupiah(data.glOperatingExpense ?? 0))}
          </div>
        </Card>
        <Card><div className="text-xs text-neutral-500">{t("reports.expense.totalRevenueSamePeriod", "Total Revenue (periode sama)")}</div><div className="text-xl font-bold text-emerald-400">{rupiah(data.totalRevenue)}</div></Card>
        <Card><div className="text-xs text-neutral-500">{t("reports.expense.vsRevenue", "Expense vs Revenue")}</div><div className="text-xl font-bold">{data.expenseToRevenueRatioPercent != null ? `${data.expenseToRevenueRatioPercent}%` : "-"}</div></Card>
        <Card><div className="text-xs text-neutral-500">{t("reports.expense.netProfitSamePeriod", "Laba Bersih (periode sama)")}</div><div className={`text-xl font-bold ${data.netProfit >= 0 ? "text-emerald-400" : "text-red-400"}`}>{rupiah(data.netProfit)}</div></Card>
      </div>

      <Card style={{ height: 260 }}>
        <h2 className="font-medium mb-2 text-sm text-neutral-400">{t("reports.expense.trend", "Expense Trend")}</h2>
        {data.trend.length > 0 ? (
          <ExpenseTrendChart data={data.trend} />
        ) : <p className="text-sm text-neutral-500">{t("reports.noDataPeriod", "Tidak ada data pada periode ini.")}</p>}
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Breakdown title={t("reports.expense.byCategory", "Expense by Category")} rows={data.byCategory} />
        <Breakdown title={t("reports.expense.byAccount", "Expense by Account (COA)")} rows={data.byAccount} />
        <Breakdown title={t("reports.expense.bySupplier", "Expense by Supplier / Payee")} rows={data.bySupplier} />
        <Breakdown title={t("reports.expense.byPaymentMethod", "Expense by Payment Method")} rows={data.byPaymentMethod} />
        <Breakdown title={t("reports.expense.byBranch", "Expense by Branch")} rows={data.byBranch} />
        <Breakdown title={t("reports.expense.byCostCenter", "Expense by Cost Center / Unit PS")} rows={data.byCostCenter} />
      </div>

      <Card>
        <h2 className="font-medium mb-3">{t("reports.expense.detail", "Expense Detail")}</h2>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-neutral-500 border-b border-neutral-800"><th className="py-2">{t("reports.table.no", "No.")}</th><th>{t("reports.table.date", "Tanggal")}</th><th>{t("reports.table.account", "Akun")}</th><th>{t("reports.table.description", "Deskripsi")}</th><th>{t("reports.table.supplierPayee", "Supplier/Payee")}</th><th className="text-right">{t("reports.table.nominal", "Nominal")}</th><th>{t("reports.table.status", "Status")}</th></tr></thead>
          <tbody>
            {data.detail.slice(0, 100).map((e: any) => (
              <tr key={e.id} className="border-b border-neutral-900">
                <td className="py-2 font-mono text-xs">{e.expenseNumber}</td>
                <td className="text-xs">{new Date(e.expenseDate).toLocaleDateString(DATE_LOCALE[lang])}</td>
                <td className="text-xs">{e.accountLabel}</td>
                <td className="text-xs max-w-[220px] truncate" title={e.description}>{e.description || e.category}</td>
                <td className="text-xs">{e.supplierLabel || "-"}</td>
                <td className="text-right">{rupiah(e.amount + (e.taxAmount ?? 0))}</td>
                <td className="text-xs capitalize">{e.status.replace("_", " ")}</td>
              </tr>
            ))}
            {data.detail.length === 0 && <tr><td colSpan={7} className="py-4 text-center text-neutral-500">{t("reports.expense.noExpenses", "Belum ada expense pada periode ini.")}</td></tr>}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

function RatioCard({ label, value, hint, tone = "default" }: { label: string; value: string; hint?: string; tone?: "default" | "good" | "warn" }) {
  const toneClass = tone === "good" ? "text-emerald-400" : tone === "warn" ? "text-amber-400" : "text-neutral-100";
  return (
    <Card>
      <div className="text-xs text-neutral-500">{label}</div>
      <div className={`text-xl font-bold ${toneClass}`}>{value}</div>
      {hint && <div className="text-[11px] text-neutral-600 mt-0.5">{hint}</div>}
    </Card>
  );
}

/**
 * Ratio kesehatan keuangan — profitabilitas, likuiditas, dan efisiensi operasional, dihitung dari
 * data yang sudah ada (Balance Sheet, P&L, laporan Rental, target BEP di Settings) lewat
 * computeFinancialHealth() di lib/reports/financial-health.ts, bukan model akuntansi baru.
 * Defaultnya bulan berjalan (bukan "sepanjang waktu" seperti tab lain) karena rasio di sini —
 * terutama utilisasi unit — hanya bermakna untuk periode yang jelas batasnya.
 */
function FinancialHealthTab({ outletId }: { outletId: string }) {
  const { t } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const [data, setData] = useState<any>(null);
  const period = useReportPeriod();

  useEffect(() => {
    fetchJsonObject(`/api/reports/financial-health?${period.query(outletId)}`).then(setData);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outletId, period.from, period.to]);
  if (!data) return null;

  const pct = (v: number | null) => (v == null ? "-" : `${v.toFixed(1)}%`);
  const ratio = (v: number | null) => (v == null ? "-" : `${v.toFixed(2)}x`);

  return (
    <div className="space-y-6">
      {period.bar}

      <div>
        <h2 className="text-sm font-semibold text-neutral-300 mb-2">{t("reports.health.profitability", "Profitabilitas")}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <RatioCard
            label={t("reports.health.grossMargin", "Margin Kotor (Gross Margin)")}
            value={pct(data.profitability.grossMarginPercent)}
            hint={t("reports.health.grossMarginHint", "Laba kotor ÷ pendapatan bersih")}
            tone={data.profitability.grossMarginPercent != null && data.profitability.grossMarginPercent >= 0 ? "good" : "warn"}
          />
          <RatioCard
            label={t("reports.health.netMargin", "Margin Bersih (Net Margin)")}
            value={pct(data.profitability.netMarginPercent)}
            hint={t("reports.health.netMarginHint", "Laba bersih ÷ pendapatan bersih")}
            tone={data.profitability.netMarginPercent != null && data.profitability.netMarginPercent >= 0 ? "good" : "warn"}
          />
          <RatioCard
            label={t("reports.health.bepAchievement", "Pencapaian Target BEP")}
            value={data.profitability.salesTargetMonthly ? pct(data.profitability.bepAchievementPercent) : "-"}
            hint={
              data.profitability.salesTargetMonthly
                ? `${t("reports.health.bepHintPrefix", "Target bulanan")}: ${rupiah(data.profitability.salesTargetMonthly)} → ${t("reports.health.bepPeriod", "target periode ini ({days} hari)").replace("{days}", String(data.profitability.days ?? ""))}: ${rupiah(data.profitability.salesTargetForPeriod ?? 0)}, ${t("reports.health.bepBasis", "dibandingkan dengan pendapatan usaha")}`
                : t("reports.health.bepNotSet", "Target Omzet Bulanan belum diatur di Pengaturan")
            }
            tone={data.profitability.bepAchievementPercent != null && data.profitability.bepAchievementPercent >= 100 ? "good" : "warn"}
          />
        </div>
      </div>

      <div>
        <h2 className="text-sm font-semibold text-neutral-300 mb-2">{t("reports.health.liquidity", "Likuiditas")}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <RatioCard
            label={t("reports.health.currentRatio", "Current Ratio")}
            value={ratio(data.liquidity.currentRatio)}
            hint={t("reports.health.currentRatioHint", "Aset lancar ÷ kewajiban lancar — kemampuan bayar kewajiban jangka pendek")}
            tone={data.liquidity.currentRatio != null && data.liquidity.currentRatio >= 1 ? "good" : "warn"}
          />
          <RatioCard
            label={t("reports.health.cashRatio", "Cash Ratio")}
            value={ratio(data.liquidity.cashRatio)}
            hint={t("reports.health.cashRatioHint", "Kas & bank ÷ kewajiban lancar — kemampuan bayar pakai kas langsung")}
            tone={data.liquidity.cashRatio != null && data.liquidity.cashRatio >= 0.5 ? "good" : "warn"}
          />
          <RatioCard label={t("reports.health.currentLiabilities", "Total Kewajiban Lancar")} value={rupiah(data.liquidity.currentLiabilities)} />
        </div>
      </div>

      <div>
        <h2 className="text-sm font-semibold text-neutral-300 mb-2">{t("reports.health.efficiency", "Efisiensi Operasional")}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <RatioCard
            label={t("reports.health.cogsRatio", "Rasio HPP (COGS) / Pendapatan")}
            value={pct(data.efficiency.cogsRatioPercent)}
            hint={t("reports.health.cogsRatioHint", "Makin rendah makin efisien pembelian/produksi")}
          />
          <RatioCard
            label={t("reports.health.opexRatio", "Rasio Beban Operasional / Pendapatan")}
            value={pct(data.efficiency.opexRatioPercent)}
            hint={t("reports.health.opexRatioHint2", "Beban operasional 6xxx (gaji, sewa, listrik, penyusutan, dll.) ÷ pendapatan usaha")}
          />
          <RatioCard
            label={t("reports.health.unitUtilization", "Utilisasi Unit PS")}
            value={pct(data.efficiency.unitUtilizationPercent)}
            hint={t("reports.health.unitUtilizationHint", "Estimasi jam pakai vs jam tersedia (asumsi buka 24 jam) — {n} unit.").replace("{n}", String(data.efficiency.unitCount))}
          />
        </div>
      </div>
    </div>
  );
}
