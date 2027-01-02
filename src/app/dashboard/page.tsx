"use client";
import dynamic from "next/dynamic";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { useApi } from "@/lib/api/use-api";
import type { BusyHourRow } from "@/lib/dashboard/busy-hours";
import { useDashboardLang } from "@/lib/i18n/dashboard-lang";
import { useCurrency } from "@/lib/currency/client";
import { LiveClock } from "@/components/dashboard/LiveClock";
import { SetupChecklist } from "@/components/dashboard/SetupChecklist";
import { GrowthAsk } from "@/components/dashboard/GrowthAsk";
import { BepTrendCard } from "@/components/dashboard/BepTrendCard";
import { CustomerLogoNotice } from "@/components/dashboard/CustomerLogo";

// recharts is a sizeable chunk of client JS that only this section of the page actually uses —
// loaded on demand (ssr:false, since it reads from the browser canvas/DOM APIs) instead of
// bundled into every visit of the owner dashboard, most of which never scroll down to the chart.
const BusyHoursChart = dynamic(() => import("@/components/dashboard/BusyHoursChart"), {
  ssr: false,
  loading: () => <div className="h-[200px] animate-pulse rounded-lg bg-white/5" />,
});
import {
  Wallet, TrendingUp, TrendingDown, Coins, Receipt, Users, UserPlus, CalendarClock,
  Gamepad2, CheckCircle2, Wrench, Gauge, Landmark, PiggyBank, ArrowDownToLine, ArrowUpFromLine,
  ShoppingBag, Trophy, PackageX, Sparkles,
} from "lucide-react";

interface OwnerDashboard {
  date: string;
  omzet: number;
  revenueRental: number;
  revenueFnb: number;
  revenueProduk: number;
  revenueBySource: { rentalReguler: number; rentalMember: number; addon: number; homeRental: number; fnb: number; produk: number; ppob: number; lainLain: number };
  revenueBySourceTotal: number;
  reconciliation: { transactionDateRevenue: number; postingDateRevenue: number; delta: number; isReconciled: boolean };
  totalTransactionsValid: number;
  enabledModules: { ppob: boolean; homeRental: boolean };
  salesTargetMonthly: number | null;
  salesTargetDaily: number | null;
  pengeluaranHariIni: number;
  grossProfit: number;
  netProfit: number;
  transactionsCount: number;
  customersServedTodayCount: number;
  newMembersTodayCount: number;
  cashIn: number;
  kasKeluar: number;
  saldoKas: number;
  saldoRekening: number;
  units: { total: number; available: number; occupied: number; booked: number; maintenance: number };
  bookingsTodayCount: number;
  utilizationRatePercent: number;
  revenuePerUnit: { unitId: string; unitName: string; revenue: number }[];
  mostProductiveUnit: { unitId: string; unitName: string; revenue: number } | null;
  topGame: { name: string; count: number } | null;
  topGames: { name: string; count: number }[];
  topProducts: { name: string; qty: number; revenue: number }[];
  busyHours: BusyHourRow[];
  busiestHour: BusyHourRow | null;
  quietestHour: BusyHourRow | null;
  /** Jumlah hari (dari 30 hari terakhir) yang ada transaksi — pembagi rata-rata per hari. */
  busyHoursActiveDays?: number;
  activeCustomersCount: number;
  lowStockProducts: { id: string; name: string; stockQty: number; lowStockThreshold: number }[];
  receivablesOutstanding: number;
  payablesOutstanding: number;
}

/** "13:00 · 2,3/hari" — rata-rata per hari, bukan total 30 hari (lihat lib/dashboard/busy-hours.ts). */
const jamLabel = (h: BusyHourRow | null, perDay: string) =>
  h ? `${String(h.hour).padStart(2, "0")}:00 · ${(h.avgPerDay ?? h.count).toLocaleString("id-ID", { maximumFractionDigits: 1 })}${perDay}` : "—";

type Glow = "cyan" | "emerald" | "purple" | "amber" | "rose" | "blue";
const GLOW_STYLES: Record<Glow, { icon: string; ring: string; value: string }> = {
  cyan: { icon: "bg-cyan-500/10 text-cyan-300 border-cyan-400/30 shadow-[0_0_10px_rgba(34,211,238,0.35)]", ring: "hover:border-cyan-400/30 hover:shadow-[0_0_18px_rgba(34,211,238,0.12)]", value: "text-cyan-300" },
  emerald: { icon: "bg-emerald-500/10 text-emerald-300 border-emerald-400/30 shadow-[0_0_10px_rgba(52,211,153,0.35)]", ring: "hover:border-emerald-400/30 hover:shadow-[0_0_18px_rgba(52,211,153,0.12)]", value: "text-emerald-300" },
  purple: { icon: "bg-purple-500/10 text-purple-300 border-purple-400/30 shadow-[0_0_10px_rgba(168,85,247,0.35)]", ring: "hover:border-purple-400/30 hover:shadow-[0_0_18px_rgba(168,85,247,0.12)]", value: "text-purple-300" },
  amber: { icon: "bg-amber-500/10 text-amber-300 border-amber-400/30 shadow-[0_0_10px_rgba(251,191,36,0.3)]", ring: "hover:border-amber-400/30 hover:shadow-[0_0_18px_rgba(251,191,36,0.12)]", value: "text-amber-300" },
  rose: { icon: "bg-rose-500/10 text-rose-300 border-rose-400/30 shadow-[0_0_10px_rgba(244,63,94,0.35)]", ring: "hover:border-rose-400/30 hover:shadow-[0_0_18px_rgba(244,63,94,0.12)]", value: "text-rose-300" },
  blue: { icon: "bg-blue-500/10 text-blue-300 border-blue-400/30 shadow-[0_0_10px_rgba(59,130,246,0.35)]", ring: "hover:border-blue-400/30 hover:shadow-[0_0_18px_rgba(59,130,246,0.12)]", value: "text-blue-300" },
};

function StatCard({ label, value, glow = "cyan", sub, icon: Icon }: { label: string; value: string; glow?: Glow; sub?: string; icon: React.ComponentType<{ size?: number }> }) {
  const s = GLOW_STYLES[glow];
  return (
    <Card className={`transition ${s.ring}`}>
      <div className="flex items-start justify-between">
        <div className="min-w-0">
          <div className="text-[11px] uppercase tracking-wide text-neutral-500">{label}</div>
          <div className={`gm-display text-xl sm:text-2xl font-bold mt-1 truncate ${s.value}`}>{value}</div>
          {sub && <div className="text-[11px] text-neutral-500 mt-1">{sub}</div>}
        </div>
        <div className={`shrink-0 rounded-lg border p-2 ${s.icon}`}>
          <Icon size={16} />
        </div>
      </div>
    </Card>
  );
}

/** `moduleKey`, when set, gates this row on `enabledModules` — an outlet that never turned that
 * optional module on (Settings > Feature Management) doesn't need a permanent "Rp0" line for it
 * cluttering the dashboard. Rows without a `moduleKey` are core to every outlet and always show. */
const REVENUE_SOURCE_ROWS: { key: keyof OwnerDashboard["revenueBySource"]; labelKey: string; barClass: string; subKey?: string; moduleKey?: keyof OwnerDashboard["enabledModules"] }[] = [
  { key: "rentalReguler", labelKey: "card.rowRentalReguler", barClass: "bg-cyan-400" },
  { key: "rentalMember", labelKey: "card.rowRentalMember", barClass: "bg-emerald-400" },
  { key: "addon", labelKey: "card.rowAddon", barClass: "bg-blue-400" },
  { key: "homeRental", labelKey: "card.rowHomeRental", barClass: "bg-orange-400", moduleKey: "homeRental" },
  { key: "fnb", labelKey: "card.rowFnb", barClass: "bg-purple-400" },
  { key: "produk", labelKey: "card.rowProduk", barClass: "bg-amber-400" },
  { key: "ppob", labelKey: "card.rowPpob", barClass: "bg-pink-400", subKey: "card.rowPpobSub", moduleKey: "ppob" },
  { key: "lainLain", labelKey: "card.rowLainLain", barClass: "bg-neutral-400" },
];

/**
 * Explains, instead of hiding, the legitimate gap between this dashboard's "Pendapatan Hari Ini"
 * (transaction-date, orders.createdAt — same dataset as the Transactions page) and Laba Rugi's
 * Total Pendapatan (posting/revenue-recognition-date, entryDate). Renders nothing when the two
 * already agree for this period (reconciliation.isReconciled) — most outlets, most days, won't
 * ever see this card since the gap only appears when a session/order spans midnight or a bill is
 * amended after its creation day.
 */
function ReconciliationNote({ data }: { data: OwnerDashboard | null }) {
  const { t } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  if (!data || data.reconciliation.isReconciled) return null;
  const { transactionDateRevenue, postingDateRevenue, delta } = data.reconciliation;
  return (
    <Card className="border-amber-400/20">
      <h2 className="gm-heading font-semibold mb-2 flex items-center gap-2 text-amber-300">
        <Sparkles size={14} /> {t("card.reconciliationTitle")}
      </h2>
      <p className="text-xs text-neutral-400 leading-relaxed">{t("card.reconciliationNote")}</p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3 text-xs">
        <div>
          <div className="text-neutral-500">{t("card.reconciliationTxDate")}</div>
          <div className="font-medium text-neutral-100 mt-0.5">{rupiah(transactionDateRevenue)}</div>
        </div>
        <div>
          <div className="text-neutral-500">{t("card.reconciliationPostingDate")}</div>
          <div className="font-medium text-neutral-100 mt-0.5">{rupiah(postingDateRevenue)}</div>
        </div>
        <div>
          <div className="text-neutral-500">{t("card.reconciliationDelta")}</div>
          <div className={`font-medium mt-0.5 ${delta >= 0 ? "text-emerald-300" : "text-rose-300"}`}>{delta >= 0 ? "+" : ""}{rupiah(delta)}</div>
        </div>
      </div>
    </Card>
  );
}

/** Horizontal-bar revenue-by-source breakdown — mirrors what the accounting engine (postings.ts)
 * actually routes each order item to today (rental split member/reguler, F&B, retail product,
 * add-on rentals, Home Rental, PPOB margin only — not the pass-through nominal, service
 * charge/tax). PPOB and Home Rental are optional per-outlet modules (Settings > Feature
 * Management) — their rows only render for outlets that actually turned that module on, see
 * REVENUE_SOURCE_ROWS' moduleKey filter below. */
function RevenueBreakdownCard({ data }: { data: OwnerDashboard | null }) {
  const { t } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  const rows = data
    ? REVENUE_SOURCE_ROWS.filter((r) => !r.moduleKey || data.enabledModules[r.moduleKey]).map((r) => ({ ...r, amount: data.revenueBySource[r.key] }))
    : [];
  const maxAmount = Math.max(1, ...rows.map((r) => r.amount));
  const hasTarget = data && data.salesTargetDaily != null;
  const bepPercent = hasTarget && data!.salesTargetDaily! > 0 ? Math.round((data!.revenueBySourceTotal / data!.salesTargetDaily!) * 1000) / 10 : 0;
  const bepGap = hasTarget ? Math.max(0, data!.salesTargetDaily! - data!.revenueBySourceTotal) : 0;
  const bepReached = hasTarget && data!.revenueBySourceTotal >= data!.salesTargetDaily!;
  return (
    <Card>
      <h2 className="gm-heading font-semibold mb-3 flex items-center gap-2"><Coins size={14} className="text-emerald-300" /> {t("card.revenueBreakdown")}</h2>
      {data ? (
        <div className="space-y-2.5">
          {rows.map((r) => (
            <div key={r.key}>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-neutral-300">{t(r.labelKey)}</span>
                <span className="font-medium text-neutral-100">{rupiah(r.amount)}</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
                <div className={`h-full rounded-full ${r.barClass}`} style={{ width: `${Math.max(2, (r.amount / maxAmount) * 100)}%` }} />
              </div>
              {r.subKey && r.amount > 0 && <div className="text-[10px] text-neutral-600 mt-0.5">{t(r.subKey)}</div>}
            </div>
          ))}
          <div className="flex items-center justify-between pt-2 mt-1 border-t border-white/10 text-sm">
            <span className="gm-heading font-semibold text-neutral-200">{t("card.totalRevenue")}</span>
            <span className="gm-display font-bold text-cyan-300">{rupiah(data.revenueBySourceTotal)}</span>
          </div>

          {hasTarget && (
            <div className="pt-2.5 mt-1 border-t border-dashed border-white/10">
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="gm-heading font-semibold text-neutral-300">{t("card.bepTarget")}</span>
                <span className="font-medium text-neutral-100">{rupiah(data.salesTargetDaily!)}</span>
              </div>
              <div className="h-2 rounded-full bg-white/5 overflow-hidden">
                <div
                  className={`h-full rounded-full ${bepReached ? "bg-emerald-400" : "bg-amber-400"}`}
                  style={{ width: `${Math.min(100, Math.max(bepPercent > 0 ? 2 : 0, bepPercent))}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] mt-1">
                <span className={bepReached ? "text-emerald-300 font-medium" : "text-amber-300 font-medium"}>
                  {bepPercent}% {bepReached ? t("card.bepReachedSuffix") : t("card.bepPercentSuffix")}
                </span>
                {!bepReached && <span className="text-neutral-500">{t("card.bepShort")} {rupiah(bepGap)}</span>}
              </div>
              <div className="text-[10px] text-neutral-600 mt-1">
                {t("card.monthlyTargetNote").replace("{x}", rupiah(data.salesTargetMonthly!))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <p className="text-sm text-neutral-500">{t("card.loading")}</p>
      )}
    </Card>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="gm-heading flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-neutral-400 mt-2">
      <span className="h-3 w-0.5 rounded-full bg-gradient-to-b from-cyan-400 to-purple-400" />
      {children}
    </h2>
  );
}

export default function OwnerDashboardPage() {
  const { t, lang } = useDashboardLang();
  const { formatMoney: rupiah } = useCurrency();
  // Was two hand-rolled useEffects (fetch default outlet, then a setInterval(load, 30000) fetch
  // of the owner-dashboard payload) — now useApi/SWR: the outlet id rarely changes so it uses the
  // hook's default (no polling), while the dashboard payload itself keeps its 30s refresh but
  // SWR pauses that polling when the tab isn't visible, and instantly re-shows cached data if the
  // user navigates away and back instead of a blank reload every time.
  //
  // PERF: the owner-dashboard fetch below used to be gated on `outletId ? ... : null` — i.e. it
  // wouldn't even START until /api/outlets/default had fully round-tripped, even though
  // /api/dashboard/owner/route.ts derives the outlet from the session server-side and has ignored
  // any client-supplied outletId for a while now (see that route's own comment: "never trust a
  // client-supplied outletId"). So this was a pure, unnecessary serial wait — the single biggest
  // component of "loading Ringkasan lambat," since the owner-dashboard query is itself the
  // heaviest thing on this page (18-way + follow-up Promise.all waves of DB queries). Firing it
  // unconditionally, in parallel with /api/outlets/default instead of after it, removes that whole
  // extra round-trip from the critical path. /api/outlets/default is still called here (its
  // seeding side effect — chart of accounts/account mappings/deposit channels — matters even
  // though this page no longer needs its response value), just no longer blocks the query that
  // actually renders the page.
  useApi<{ id: string }>("/api/outlets/default");
  const { data } = useApi<OwnerDashboard>("/api/dashboard/owner", { refreshInterval: 30000 });

  const busyHoursChartData =
    data?.busyHours.map((b) => ({
      jam: `${b.hour}:00`,
      rata: b.avgPerDay ?? b.count,
      transaksi: b.count,
      operasional: b.operating ?? b.count > 0,
      sorot: b.hour === data.busiestHour?.hour ? ("ramai" as const) : b.hour === data.quietestHour?.hour ? ("sepi" as const) : null,
    })) ?? [];

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="gm-display text-2xl sm:text-3xl font-bold">
            <span className="gm-gradient-title">CONTROL CENTER</span>
          </h1>
          <p className="text-sm text-neutral-500 mt-1">{t("dash.subtitle")}</p>
        </div>
        <div className="flex items-center gap-3 sm:gap-4">
          <LiveClock lang={lang} />
          {data && <Badge status="available">{t("dash.live")}</Badge>}
        </div>
      </div>

      <SetupChecklist />
      <CustomerLogoNotice />
      <GrowthAsk />

      <SectionTitle>{t("section.revenueProfit")}</SectionTitle>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard label={t("stat.todayRevenue")} value={data ? rupiah(data.omzet) : "—"} glow="emerald" icon={Wallet} sub={data ? t("stat.paidTransactions", "{n} transaksi lunas").replace("{n}", String(data.transactionsCount)) : undefined} />
        <StatCard label={t("stat.rentalRevenue")} value={data ? rupiah(data.revenueRental) : "—"} glow="cyan" icon={Gamepad2} />
        <StatCard label={t("stat.fnbRevenue")} value={data ? rupiah(data.revenueFnb) : "—"} glow="purple" icon={ShoppingBag} />
        <StatCard label={t("stat.otherProductRevenue")} value={data ? rupiah(data.revenueProduk) : "—"} glow="blue" icon={Coins} sub={t("stat.otherProductSub")} />
        <StatCard label={t("stat.todayExpense")} value={data ? rupiah(data.pengeluaranHariIni) : "—"} glow="rose" icon={Receipt} />
        <StatCard label={t("stat.grossProfit")} value={data ? rupiah(data.grossProfit) : "—"} glow="amber" icon={TrendingUp} />
        <StatCard label={t("stat.netProfitEst")} value={data ? rupiah(data.netProfit) : "—"} glow={data && data.netProfit < 0 ? "rose" : "emerald"} icon={data && data.netProfit < 0 ? TrendingDown : TrendingUp} />
      </div>

      <ReconciliationNote data={data ?? null} />

      <RevenueBreakdownCard data={data ?? null} />

      <BepTrendCard />

      <SectionTitle>{t("section.transactionsCustomers")}</SectionTitle>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          label={t("stat.transactionCount")}
          value={data ? String(data.transactionsCount) : "—"}
          glow="cyan"
          icon={Receipt}
          sub={data ? `${t("stat.totalTransactionsValidSub")}: ${data.totalTransactionsValid}` : undefined}
        />
        <StatCard label={t("stat.customersToday")} value={data ? String(data.customersServedTodayCount) : "—"} glow="blue" icon={Users} />
        <StatCard label={t("stat.newMembersToday")} value={data ? String(data.newMembersTodayCount) : "—"} glow="emerald" icon={UserPlus} />
        <StatCard label={t("stat.bookingsToday")} value={data ? String(data.bookingsTodayCount) : "—"} glow="purple" icon={CalendarClock} />
      </div>

      <SectionTitle>{t("section.psUnitStatus")}</SectionTitle>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <StatCard label={t("stat.psPlaying")} value={data ? String(data.units.occupied) : "—"} glow="amber" icon={Gamepad2} />
        <StatCard label={t("stat.psAvailable")} value={data ? String(data.units.available) : "—"} glow="emerald" icon={CheckCircle2} />
        <StatCard label={t("stat.psBooked")} value={data ? String(data.units.booked) : "—"} glow="purple" icon={CalendarClock} />
        <StatCard label={t("stat.psMaintenance")} value={data ? String(data.units.maintenance) : "—"} glow={data && data.units.maintenance > 0 ? "rose" : "cyan"} icon={Wrench} />
        <StatCard label={t("stat.utilizationRate")} value={data ? `${data.utilizationRatePercent}%` : "—"} glow="cyan" icon={Gauge} sub={data ? `${data.units.occupied}/${data.units.total} unit terpakai` : undefined} />
      </div>

      <SectionTitle>{t("section.cashFinance")}</SectionTitle>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        <StatCard label={t("stat.cashIn")} value={data ? rupiah(data.cashIn) : "—"} glow="emerald" icon={ArrowDownToLine} />
        <StatCard label={t("stat.cashOut")} value={data ? rupiah(data.kasKeluar) : "—"} glow="rose" icon={ArrowUpFromLine} />
        <StatCard label={t("stat.cashBalance")} value={data ? rupiah(data.saldoKas) : "—"} glow="cyan" icon={PiggyBank} />
        <StatCard label={t("stat.bankBalance")} value={data ? rupiah(data.saldoRekening) : "—"} glow="blue" icon={Landmark} />
        <StatCard label={t("stat.receivables")} value={data ? rupiah(data.receivablesOutstanding) : "—"} glow="amber" icon={Receipt} />
        <StatCard label={t("stat.payables")} value={data ? rupiah(data.payablesOutstanding) : "—"} glow="purple" icon={Receipt} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <h2 className="gm-heading font-semibold mb-3 flex items-center gap-2"><Sparkles size={14} className="text-cyan-300" /> {t("card.busyQuiet")}</h2>
          {busyHoursChartData.some((b) => b.transaksi > 0) ? (
            <>
              <div className="flex flex-wrap gap-x-6 gap-y-1 mb-1 text-sm">
                <div><span className="text-neutral-500">{t("card.busyHour")} </span><span className="font-medium text-emerald-300">{jamLabel(data?.busiestHour ?? null, t("card.perDay"))}</span></div>
                <div><span className="text-neutral-500">{t("card.quietHour")} </span><span className="font-medium text-amber-300">{jamLabel(data?.quietestHour ?? null, t("card.perDay"))}</span></div>
              </div>
              <p className="text-[11px] text-neutral-500 mb-3">
                {t("card.busyQuietNote").replace("{days}", String(data?.busyHoursActiveDays ?? 0))}
              </p>
              <BusyHoursChart
                data={busyHoursChartData}
                labels={{ avg: t("card.avgPerDayShort"), total: t("card.total30Days"), outside: t("card.outsideHours"), busy: t("card.busyHour"), quiet: t("card.quietHour") }}
              />
            </>
          ) : (
            <p className="text-sm text-neutral-500">{t("card.notEnoughData")}</p>
          )}
        </Card>

        <Card>
          <h2 className="gm-heading font-semibold mb-3 flex items-center gap-2"><Trophy size={14} className="text-amber-300" /> {t("card.revenuePerUnit")}</h2>
          {data && data.mostProductiveUnit && (
            <div className="text-xs text-neutral-500 mb-2">
              {t("card.mostProductiveUnit")} <span className="text-emerald-300 font-medium">{data.mostProductiveUnit.unitName}</span> ({rupiah(data.mostProductiveUnit.revenue)})
            </div>
          )}
          {data && data.revenuePerUnit.length > 0 ? (
            <ul className="space-y-2">
              {data.revenuePerUnit.map((u) => (
                <li key={u.unitId} className="flex justify-between text-sm border-b border-white/5 pb-1.5 last:border-0 last:pb-0">
                  <span className="text-neutral-300">{u.unitName}</span>
                  <span className="font-medium text-cyan-300">{rupiah(u.revenue)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-neutral-500">{t("card.noCompletedSession")}</p>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card>
          <h2 className="gm-heading font-semibold mb-3 flex items-center gap-2"><ShoppingBag size={14} className="text-purple-300" /> {t("card.topProducts")}</h2>
          {data && data.topProducts.length > 0 ? (
            <ul className="space-y-2">
              {data.topProducts.map((p, i) => (
                <li key={i} className="flex justify-between text-sm border-b border-white/5 pb-1.5 last:border-0 last:pb-0">
                  <span className="text-neutral-300">{p.name}</span>
                  <span className="text-neutral-400">{p.qty}x · {rupiah(p.revenue)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-neutral-500">{t("card.noProductSales")}</p>
          )}
        </Card>

        <Card>
          <h2 className="gm-heading font-semibold mb-3 flex items-center gap-2"><Gamepad2 size={14} className="text-cyan-300" /> {t("card.topGames")}</h2>
          {data && data.topGames.length > 0 ? (
            <ul className="space-y-2">
              {data.topGames.slice(0, 5).map((g, i) => (
                <li key={i} className="flex justify-between text-sm border-b border-white/5 pb-1.5 last:border-0 last:pb-0">
                  <span className="text-neutral-300">{g.name}</span>
                  <span className="text-neutral-400">{g.count} {t("card.sessionsCount")}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-neutral-500">{t("card.noGameData")}</p>
          )}
        </Card>

        <Card>
          <h2 className="gm-heading font-semibold mb-3 flex items-center gap-2"><PackageX size={14} className="text-amber-300" /> {t("card.lowStock")}</h2>
          {data && data.lowStockProducts.length > 0 ? (
            <ul className="space-y-2">
              {data.lowStockProducts.map((p) => (
                <li key={p.id} className="flex justify-between text-sm border-b border-white/5 pb-1.5 last:border-0 last:pb-0">
                  <span className="text-neutral-300">{p.name}</span>
                  <span className="text-amber-300 font-medium">{p.stockQty} / {t("card.minLabel")} {p.lowStockThreshold}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-neutral-500">{t("card.allStockSafe")}</p>
          )}
        </Card>
      </div>
    </div>
  );
}
