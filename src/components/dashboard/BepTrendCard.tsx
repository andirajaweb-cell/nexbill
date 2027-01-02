"use client";

import { clsx } from "clsx";
import { ChevronLeft, ChevronRight, Target } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { Card } from "@/components/ui/Card";
import { useApi } from "@/lib/api/use-api";
import { useCurrency } from "@/lib/currency/client";
import type { BepTrend } from "@/lib/dashboard/bep-trend";
import { BEP_MAX_OFFSET, BEP_RANGES, type BepRange } from "@/lib/dashboard/bep-trend-rules";
import { DATE_LOCALE, useDashboardLang } from "@/lib/i18n/dashboard-lang";
import "@/lib/i18n/dict-bep-trend";

const BepTrendChart = dynamic(() => import("./BepTrendChart"), {
  ssr: false,
  loading: () => <div className="h-[240px] animate-pulse rounded-lg bg-white/5" />,
});

/** Tanggal kalender outlet ("YYYY-MM" / "YYYY-MM-DD") → teks; UTC supaya tidak bergeser oleh zona browser. */
const fmt = (ymd: string, locale: string, opts: Intl.DateTimeFormatOptions) => new Date(`${ymd.length === 7 ? `${ymd}-01` : ymd}T00:00:00Z`).toLocaleDateString(locale, { ...opts, timeZone: "UTC" });

/** Garis pendapatan vs garis target BEP, dengan riwayat per hari/minggu/bulan/tahun. */
export function BepTrendCard() {
  const { t, lang } = useDashboardLang();
  const { formatMoney, currency } = useCurrency();
  const locale = DATE_LOCALE[lang];
  const [range, setRange] = useState<BepRange>("week");
  const [offset, setOffset] = useState(0);
  const { data, isLoading } = useApi<BepTrend>(`/api/dashboard/bep?range=${range}&offset=${offset}`, {
    refreshInterval: offset === 0 ? (range === "day" ? 60_000 : 300_000) : 0,
    keepPreviousData: true,
  });
  const stale = !data || data.range !== range || data.offset !== offset;

  const rangeLabel: Record<BepRange, string> = {
    day: t("bep.range.day", "1 Hari"),
    week: t("bep.range.week", "1 Minggu"),
    month: t("bep.range.month", "1 Bulan"),
    year: t("bep.range.year", "1 Tahun"),
  };

  const period = !data
    ? ""
    : data.unit === "hour"
      ? fmt(data.from, locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" })
      : data.unit === "month"
        ? `${fmt(data.from, locale, { month: "short", year: "numeric" })} – ${fmt(data.to, locale, { month: "short", year: "numeric" })}`
        : `${fmt(data.from, locale, { day: "numeric", month: "short", year: "numeric" })} – ${fmt(data.to, locale, { day: "numeric", month: "short", year: "numeric" })}`;

  const chart = (data?.points ?? []).map((p) => ({
    label: data!.unit === "hour" ? `${p.key}:00` : data!.unit === "month" ? fmt(p.key, locale, { month: "short" }) : fmt(p.key, locale, { day: "numeric", month: "short" }),
    title:
      data!.unit === "hour"
        ? t("bep.untilHour", "s.d. pukul {h}").replace("{h}", `${p.key}:59`)
        : data!.unit === "month"
          ? fmt(p.key, locale, { month: "long", year: "numeric" })
          : fmt(p.key, locale, { weekday: "short", day: "numeric", month: "short", year: "numeric" }),
    revenue: p.revenue,
    target: p.target,
  }));

  const s = data?.summary;
  const diff = s && s.target !== null ? s.revenue - s.target : null;
  const verdict =
    !data || !s || s.target === null
      ? null
      : data.unit === "hour"
        ? s.reachedAt
          ? t("bep.reachedAt", "BEP tercapai sekitar pukul {h}").replace("{h}", `${s.reachedAt}:00`)
          : t("bep.notReached", "BEP belum tercapai")
        : (data.unit === "month" ? t("bep.reachedMonths", "BEP tercapai {a} dari {b} bulan") : t("bep.reachedDays", "BEP tercapai {a} dari {b} hari")).replace("{a}", String(s.reached)).replace("{b}", String(s.counted));

  const navBtn = "rounded-lg border border-white/10 p-1.5 text-neutral-300 transition hover:bg-white/5 disabled:opacity-30 disabled:cursor-not-allowed";

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h2 className="gm-heading font-semibold flex items-center gap-2"><Target size={14} className="text-amber-300" /> {t("bep.title", "Grafik BEP")}</h2>
        <div className="flex gap-1 overflow-x-auto rounded-full border border-white/10 bg-white/[0.02] p-1 max-w-full">
          {BEP_RANGES.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => { setRange(r); setOffset(0); }}
              className={clsx("whitespace-nowrap rounded-full px-3 py-1.5 text-xs transition", range === r ? "bg-cyan-400/15 text-cyan-200 shadow-[0_0_0_1px_rgba(34,211,238,0.35)]" : "text-neutral-400 hover:text-neutral-100")}
            >
              {rangeLabel[r]}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 mb-3">
        <button type="button" className={navBtn} aria-label={t("bep.prev", "Periode sebelumnya")} disabled={stale || !data.hasPrev || offset >= BEP_MAX_OFFSET[range]} onClick={() => setOffset((o) => o + 1)}>
          <ChevronLeft size={16} />
        </button>
        <span className="text-sm text-neutral-300 text-center">{period}</span>
        <button type="button" className={navBtn} aria-label={t("bep.next", "Periode berikutnya")} disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - 1))}>
          <ChevronRight size={16} />
        </button>
      </div>

      {data && s ? (
        <div className={clsx("transition-opacity", stale && "opacity-50")}>
          <div className="flex flex-wrap gap-x-6 gap-y-1 mb-3 text-sm">
            <div><span className="text-neutral-500">{t("bep.revenue", "Pendapatan")}: </span><span className="font-medium text-cyan-300">{formatMoney(s.revenue)}</span></div>
            {s.target !== null && <div><span className="text-neutral-500">{t("bep.target", "Target BEP")}: </span><span className="font-medium text-amber-300">{formatMoney(s.target)}</span></div>}
            {diff !== null && <div className={clsx("font-medium", diff >= 0 ? "text-emerald-300" : "text-amber-300")}>{diff >= 0 ? t("bep.over", "Lebih") : t("bep.short", "Kurang")} {formatMoney(Math.abs(diff))}</div>}
            {verdict && <div className="text-neutral-300">{verdict}</div>}
          </div>
          <BepTrendChart
            data={chart}
            labels={{ revenue: t("bep.revenue", "Pendapatan"), target: t("bep.target", "Target BEP"), over: t("bep.over", "Lebih"), short: t("bep.short", "Kurang") }}
            money={formatMoney}
            locale={currency.locale}
          />
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-neutral-500">
            <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-cyan-400" />{data.unit === "hour" ? t("bep.revenueCumulative", "Pendapatan (akumulasi)") : t("bep.revenue", "Pendapatan")}</span>
            {data.targetMonthly !== null && <span className="inline-flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-amber-400" />{t("bep.target", "Target BEP")}</span>}
            {data.targetMonthly !== null && <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-400" />{t("bep.reached", "BEP tercapai")}</span>}
          </div>
          <p className="mt-2 text-[11px] text-neutral-500">
            {data.targetMonthly !== null ? (
              t("bep.note", "Target dari Pengaturan ({x}/bulan). Periode lama dibandingkan dengan target yang berlaku sekarang.").replace("{x}", formatMoney(data.targetMonthly))
            ) : (
              <>
                {t("bep.noTarget", "Garis BEP belum tampil karena target omzet bulanan belum diisi.")}{" "}
                <Link href="/dashboard/settings" className="text-cyan-400 underline">{t("bep.setTarget", "Isi di Pengaturan")}</Link>
              </>
            )}
          </p>
        </div>
      ) : isLoading ? (
        <div className="h-[240px] animate-pulse rounded-lg bg-white/5" />
      ) : (
        <p className="text-sm text-neutral-500">{t("bep.failed", "Grafik belum bisa dimuat. Coba muat ulang halaman.")}</p>
      )}
    </Card>
  );
}
