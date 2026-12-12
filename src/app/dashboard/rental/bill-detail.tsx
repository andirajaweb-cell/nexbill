"use client";
import { useDashboardLang } from "@/lib/i18n/dashboard-lang";
import "@/lib/i18n/dict-rental";

/** Bentuk minimal BillBreakdown (lib/pos/bill.ts) yang dibutuhkan rincian ini. */
export interface BillDetailData {
  order: { discount: number; tax: number; serviceCharge?: number; total: number };
  items: { id: string; description: string; qty: number; lineTotal: number; itemType: string; kitchenStatus: string }[];
  rentalSession?: {
    startedAt: string;
    endedAt: string | null;
    playedMinutes: number;
    plannedMinutes: number | null;
    extendedMinutes: number;
    pausedMinutes: number;
    ratePerHour: number;
    customerName: string | null;
    packageName: string | null;
  } | null;
}

const LOCALE: Record<string, string> = { id: "id-ID", en: "en-US", ms: "ms-MY", th: "th-TH", fil: "fil-PH", vi: "vi-VN" };

/**
 * Rincian lengkap bill rental: jam main (mulai–selesai, lama main, rencana, tambahan waktu, jeda, paket,
 * tarif), lalu baris rental, sewa aksesoris, F&B per item, dan biaya lain — dipakai kartu "Sesi Selesai"
 * dan rincian Riwayat Transaksi di halaman Rental.
 */
export function BillDetail({ bill, formatMoney }: { bill: BillDetailData; formatMoney: (n: number) => string }) {
  const { t, lang } = useDashboardLang();
  const active = bill.items.filter((i) => i.kitchenStatus !== "cancelled");
  const byType = (type: string) => active.filter((i) => i.itemType === type);
  const duration = (min: number) => {
    const h = Math.floor(min / 60);
    const m = min % 60;
    if (h && m) return t("rental.duration.hoursMinutes", "{h} jam {m} menit").replace("{h}", String(h)).replace("{m}", String(m));
    if (h) return t("rental.duration.hours", "{h} jam").replace("{h}", String(h));
    return t("rental.duration.minutes", "{m} menit").replace("{m}", String(m));
  };
  const time = (iso: string) => new Date(iso).toLocaleTimeString(LOCALE[lang] ?? "id-ID", { hour: "2-digit", minute: "2-digit" });
  const s = bill.rentalSession;

  const section = (title: string, rows: { key: string; label: string; amount: number }[]) =>
    rows.length === 0 ? null : (
      <div className="space-y-0.5">
        <div className="text-[11px] uppercase tracking-wide text-neutral-500">{title}</div>
        {rows.map((r) => (
          <div key={r.key} className="flex justify-between gap-3">
            <span className="text-neutral-300">{r.label}</span>
            <span className="shrink-0">{formatMoney(r.amount)}</span>
          </div>
        ))}
      </div>
    );

  return (
    <div className="space-y-2 text-sm">
      {s && (
        <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 rounded-lg bg-white/[0.03] px-3 py-2 text-xs">
          <span className="text-neutral-500">{t("rental.detail.time", "Waktu main")}</span>
          <span className="text-right">{time(s.startedAt)} – {s.endedAt ? time(s.endedAt) : "…"}</span>
          <span className="text-neutral-500">{t("rental.detail.played", "Lama main")}</span>
          <span className="text-right font-medium">{duration(s.playedMinutes)}</span>
          {s.plannedMinutes ? (
            <>
              <span className="text-neutral-500">{t("rental.detail.planned", "Rencana")}</span>
              <span className="text-right">{duration(s.plannedMinutes)}</span>
            </>
          ) : null}
          {s.extendedMinutes > 0 && (
            <>
              <span className="text-neutral-500">{t("rental.detail.extended", "Tambahan waktu")}</span>
              <span className="text-right text-cyan-300">+{duration(s.extendedMinutes)}</span>
            </>
          )}
          {s.pausedMinutes > 0 && (
            <>
              <span className="text-neutral-500">{t("rental.detail.paused", "Dijeda (tidak ditagih)")}</span>
              <span className="text-right">{duration(s.pausedMinutes)}</span>
            </>
          )}
          {s.packageName ? (
            <>
              <span className="text-neutral-500">{t("rental.detail.package", "Paket")}</span>
              <span className="text-right">{s.packageName}</span>
            </>
          ) : (
            <>
              <span className="text-neutral-500">{t("rental.detail.rate", "Tarif")}</span>
              <span className="text-right">{formatMoney(s.ratePerHour)}{t("rental.perHourSuffix", "/jam")}</span>
            </>
          )}
          {s.customerName && (
            <>
              <span className="text-neutral-500">{t("rental.detail.customer", "Pelanggan")}</span>
              <span className="truncate text-right">{s.customerName}</span>
            </>
          )}
        </div>
      )}
      {section(t("rental.rentalLabel", "Rental"), byType("rental").map((i) => ({ key: i.id, label: i.description.replace(/^Rental:\s*/, ""), amount: i.lineTotal })))}
      {section(t("rental.accessoriesLabel", "Aksesoris"), byType("accessory").map((i) => ({ key: i.id, label: `${i.qty}× ${i.description}`, amount: i.lineTotal })))}
      {section(
        t("rental.fnbLabel", "F&B"),
        byType("product").map((i) => ({ key: i.id, label: `${i.qty}× ${i.description}`, amount: i.lineTotal }))
      )}
      {section(t("rental.detail.other", "Lain-lain"), byType("misc").map((i) => ({ key: i.id, label: `${i.qty}× ${i.description}`, amount: i.lineTotal })))}
      <div className="space-y-0.5 border-t border-white/10 pt-1">
        {bill.order.discount > 0 && (
          <div className="flex justify-between text-amber-400">
            <span>{t("rental.discountLabel", "Diskon")}</span>
            <span>-{formatMoney(bill.order.discount)}</span>
          </div>
        )}
        {bill.order.tax > 0 && (
          <div className="flex justify-between">
            <span className="text-neutral-500">{t("rental.taxLabel", "Pajak")}</span>
            <span>{formatMoney(bill.order.tax)}</span>
          </div>
        )}
        {(bill.order.serviceCharge ?? 0) > 0 && (
          <div className="flex justify-between">
            <span className="text-neutral-500">{t("rental.detail.serviceCharge", "Service charge")}</span>
            <span>{formatMoney(bill.order.serviceCharge ?? 0)}</span>
          </div>
        )}
        <div className="flex justify-between font-semibold">
          <span>{t("rental.grandTotal", "Grand Total")}</span>
          <span className="text-cyan-300">{formatMoney(bill.order.total)}</span>
        </div>
      </div>
    </div>
  );
}
