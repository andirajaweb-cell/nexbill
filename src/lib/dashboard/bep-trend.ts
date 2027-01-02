import { eq, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { outlets } from "@/db/schema";
import { splitIntervalByDay } from "@/lib/rental/day-split";
import { outletDateYmd } from "@/lib/time/outlet-time";
import { bepWindow, buildBepSeries, type BepRange } from "./bep-trend-rules";

/**
 * Pendapatan vs target BEP dari waktu ke waktu. Dasar angkanya sama dengan Ringkasan hari ini:
 * Gross Sales Transaction Center (order tidak batal, Business Date, rental lintas tengah malam dibagi
 * per tanggal — lihat computeTransactionList) + margin PPOB + Home Rental. Dijumlahkan di database
 * supaya tampilan 1 tahun tidak menarik ribuan baris transaksi.
 */
export async function computeBepTrend(outletId: string, range: BepRange, offset: number, now: Date = new Date()) {
  const win = bepWindow(range, offset, now);
  const fromIso = new Date(`${win.from}T00:00:00.000+07:00`).toISOString();
  const toIso = new Date(`${win.to}T23:59:59.999+07:00`).toISOString();
  const fmt = win.unit === "hour" ? "HH24" : win.unit === "month" ? "YYYY-MM" : "YYYY-MM-DD";
  const bucket = (iso: ReturnType<typeof sql>) => sql`to_char((${iso})::timestamptz AT TIME ZONE 'Asia/Jakarta', ${sql.raw(`'${fmt}'`)})`;
  const businessDate = sql`COALESCE(o.business_date, o.created_at)`;

  const [[outlet], sales, crossDay, ppob, homeRental, [first]] = await Promise.all([
    db.select({ target: outlets.salesTargetMonthly }).from(outlets).where(eq(outlets.id, outletId)).limit(1),
    db.execute(sql`
      SELECT ${bucket(businessDate)} AS key, SUM(o.total)::float AS amount
      FROM orders o
      WHERE o.outlet_id = ${outletId} AND o.status <> 'cancelled' AND ${businessDate} >= ${fromIso} AND ${businessDate} <= ${toIso}
      GROUP BY 1
    `) as unknown as Promise<{ key: string; amount: number }[]>,
    // Baris rental dari sesi yang melewati tengah malam dan menyentuh jendela ini.
    db.execute(sql`
      SELECT oi.line_total::float AS amount, ${businessDate} AS business_date, s.started_at, s.ended_at
      FROM rental_sessions s
      JOIN orders o ON o.outlet_id = s.outlet_id AND o.status <> 'cancelled'
      JOIN order_items oi ON oi.order_id = o.id AND COALESCE(oi.rental_session_id, o.rental_session_id) = s.id
      WHERE s.outlet_id = ${outletId} AND s.status = 'finished' AND s.ended_at IS NOT NULL
        AND s.started_at <= ${toIso} AND ${businessDate} >= ${fromIso}
        AND (s.started_at::timestamptz AT TIME ZONE 'Asia/Jakarta')::date < (s.ended_at::timestamptz AT TIME ZONE 'Asia/Jakarta')::date
        AND oi.item_type IN ('rental', 'accessory') AND oi.kitchen_status <> 'cancelled'
    `) as unknown as Promise<{ amount: number; business_date: string; started_at: string; ended_at: string }[]>,
    db.execute(sql`
      SELECT ${bucket(sql`p.created_at`)} AS key, SUM(p.fee_admin)::float AS amount
      FROM ppob_transactions p
      WHERE p.outlet_id = ${outletId} AND p.status = 'success' AND p.created_at >= ${fromIso} AND p.created_at <= ${toIso}
      GROUP BY 1
    `) as unknown as Promise<{ key: string; amount: number }[]>,
    // Home Rental tidak membuat order; pendapatannya hanya ada di jurnal (akun 48xx). Jurnal batal dan
    // pembaliknya sama-sama dijumlahkan sehingga saling menutup.
    db.execute(sql`
      SELECT ${bucket(sql`je.entry_date`)} AS key, SUM(jl.credit - jl.debit)::float AS amount
      FROM journal_lines jl
      JOIN accounts a ON a.id = jl.account_id AND a.outlet_id = ${outletId} AND a.code LIKE '48%' AND a.type = 'revenue'
      JOIN journal_entries je ON je.id = jl.journal_entry_id
      WHERE je.outlet_id = ${outletId} AND je.entry_date >= ${fromIso} AND je.entry_date <= ${toIso}
      GROUP BY 1
    `) as unknown as Promise<{ key: string; amount: number }[]>,
    db.execute(sql`SELECT MIN(${businessDate}) AS d FROM orders o WHERE o.outlet_id = ${outletId} AND o.status <> 'cancelled'`) as unknown as Promise<{ d: string | null }[]>,
  ]);

  const amounts = new Map<string, number>();
  const add = (key: string, amount: number) => amounts.set(key, (amounts.get(key) ?? 0) + amount);
  for (const r of [...sales, ...ppob, ...homeRental]) add(r.key, Number(r.amount ?? 0));

  const inWindow = (ymd: string) => ymd >= win.from && ymd <= win.to;
  for (const r of crossDay) {
    const biz = new Date(r.business_date);
    const bizDay = outletDateYmd(biz);
    const hourOf = String((biz.getUTCHours() + 7) % 24).padStart(2, "0");
    const parts = splitIntervalByDay(r.started_at, r.ended_at);
    const total = parts.reduce((s, p) => s + p.ms, 0);
    const keyOf = (day: string, hour: string) => (win.unit === "hour" ? hour : win.unit === "month" ? day.slice(0, 7) : day);
    if (inWindow(bizDay)) add(keyOf(bizDay, hourOf), -Number(r.amount));
    // Porsi hari sebelumnya ditaruh di jam terakhir hari itu (sesinya berjalan sampai tengah malam).
    for (const p of parts) if (inWindow(p.day)) add(keyOf(p.day, p.day === bizDay ? hourOf : "23"), (Number(r.amount) * p.ms) / total);
  }

  const firstDate = first?.d ? outletDateYmd(new Date(first.d)) : null;
  const { points, summary } = buildBepSeries(win, amounts, outlet?.target ?? null, firstDate, now);
  return { range, offset, from: win.from, to: win.to, unit: win.unit, targetMonthly: outlet?.target ?? null, hasPrev: !!firstDate && firstDate < win.from, points, summary };
}

export type BepTrend = Awaited<ReturnType<typeof computeBepTrend>>;
