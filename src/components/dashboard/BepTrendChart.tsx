"use client";

// Dipisah supaya recharts dimuat belakangan lewat next/dynamic (lihat BusyHoursChart.tsx).
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export interface BepDatum {
  label: string;
  /** Label lengkap untuk tooltip. */
  title: string;
  revenue: number | null;
  target: number | null;
}

interface Labels {
  revenue: string;
  target: string;
  over: string;
  short: string;
}

const COLOR_REVENUE = "#22d3ee";
const COLOR_TARGET = "#fbbf24";
const COLOR_REACHED = "#34d399";

function TooltipBox({ active, payload, labels, money }: { active?: boolean; payload?: readonly { payload?: BepDatum }[]; labels: Labels; money: (n: number) => string }) {
  const d = payload?.[0]?.payload;
  if (!active || !d || d.revenue === null) return null;
  const diff = d.target === null ? null : d.revenue - d.target;
  return (
    <div style={{ background: "#0d1326", border: "1px solid rgba(34,211,238,0.3)", borderRadius: 8, fontSize: 12, padding: "6px 10px", color: "#e2e8f0" }}>
      <div style={{ fontWeight: 600 }}>{d.title}</div>
      <div>
        <span style={{ color: COLOR_REVENUE }}>{labels.revenue}</span>: <b>{money(d.revenue)}</b>
      </div>
      {d.target !== null && (
        <div>
          <span style={{ color: COLOR_TARGET }}>{labels.target}</span>: {money(d.target)}
        </div>
      )}
      {diff !== null && (
        <div style={{ color: diff >= 0 ? COLOR_REACHED : COLOR_TARGET }}>
          {diff >= 0 ? labels.over : labels.short} {money(Math.abs(diff))}
        </div>
      )}
    </div>
  );
}

export default function BepTrendChart({ data, labels, money, locale }: { data: BepDatum[]; labels: Labels; money: (n: number) => string; locale: string }) {
  const compact = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
  return (
    <ResponsiveContainer width="100%" height={240}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#64748b" }} tickLine={false} axisLine={false} minTickGap={14} />
        <YAxis tick={{ fontSize: 10, fill: "#64748b" }} tickLine={false} axisLine={false} width={46} domain={[0, "auto"]} tickFormatter={(v) => compact.format(Number(v))} />
        <Tooltip content={<TooltipBox labels={labels} money={money} />} />
        <Line type="linear" dataKey="target" stroke={COLOR_TARGET} strokeWidth={2} strokeDasharray="6 4" dot={false} activeDot={false} isAnimationActive={false} />
        <Line
          type="linear"
          dataKey="revenue"
          stroke={COLOR_REVENUE}
          strokeWidth={2.5}
          isAnimationActive={false}
          dot={(p: { cx?: number; cy?: number; index?: number; payload?: BepDatum }) => {
            const d = p.payload;
            if (p.cx == null || p.cy == null || !d || d.revenue === null) return <g key={p.index} />;
            const reached = d.target !== null && d.revenue >= d.target;
            return <circle key={p.index} cx={p.cx} cy={p.cy} r={3} fill={reached ? COLOR_REACHED : COLOR_REVENUE} />;
          }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
