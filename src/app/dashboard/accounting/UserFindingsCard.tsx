"use client";
import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { Users } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { DATE_LOCALE, useDashboardLang } from "@/lib/i18n/dashboard-lang";
import type { FindingCategory, FindingSeverity, StaffFindingSummary, UserFinding } from "@/lib/accounting/audit/user-findings-rules";
import "@/lib/i18n/dict-audit-users";

type Finding = UserFinding & { actorName: string | null; originatorName: string | null };
type StaffRow = StaffFindingSummary & { name: string; role: string | null };
interface Report {
  days: number;
  findings: Finding[];
  staff: StaffRow[];
}

/**
 * Internal Control › Kesalahan per user (api/accounting/audit/user-findings): siapa yang input-nya
 * dikoreksi (pembuat input) dan siapa yang mengoreksi (pelaku), per staf, dengan rincian temuan.
 */
export function UserFindingsCard({ reloadKey }: { reloadKey: unknown }) {
  const { t, lang } = useDashboardLang();
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/accounting/audit/user-findings?days=${days}`, { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!alive) return;
        if (r.ok) {
          setData(j as Report);
          setError(null);
        } else setError(j.error ?? r.statusText);
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [days, reloadKey]);

  const catLabel = (c: FindingCategory) => {
    switch (c) {
      case "transaction_deleted":
        return t("audit.users.cat.transactionDeleted", "Transaksi dihapus");
      case "transaction_void":
        return t("audit.users.cat.transactionVoid", "Transaksi di-void");
      case "item_void":
        return t("audit.users.cat.itemVoid", "Item dibatalkan");
      case "refund":
        return t("audit.users.cat.refund", "Refund");
      case "transaction_correction":
        return t("audit.users.cat.transactionCorrection", "Koreksi transaksi");
      case "stock_row_reversed":
        return t("audit.users.cat.stockRowReversed", "Baris kartu stok dibatalkan");
      case "purchase_invoice_correction":
        return t("audit.users.cat.invoiceCorrection", "Koreksi invoice belanja");
      case "purchase_invoice_deleted":
        return t("audit.users.cat.invoiceDeleted", "Invoice belanja dihapus");
      case "purchase_order_deleted":
        return t("audit.users.cat.poDeleted", "PO dibatalkan");
      case "opname_mass_zero":
        return t("audit.users.cat.opnameMassZero", "Opname mengenolkan massal");
      case "opname_changed":
        return t("audit.users.cat.opnameChanged", "Opname dikoreksi/dihapus");
      case "journal_deleted":
        return t("audit.users.cat.journalDeleted", "Jurnal dihapus");
      case "manual_discount":
        return t("audit.users.cat.manualDiscount", "Diskon manual");
      case "shift_changed":
        return t("audit.users.cat.shiftChanged", "Shift diubah/dihapus");
      case "ppob_changed":
        return t("audit.users.cat.ppobChanged", "PPOB diubah/dihapus");
      case "cash_changed":
        return t("audit.users.cat.cashChanged", "Kas diubah/dibatalkan");
      default:
        return c;
    }
  };
  const sevClass = (s: FindingSeverity) => (s === "high" ? "text-rose-400" : s === "medium" ? "text-amber-300" : "text-neutral-400");
  const sevLabel = (s: FindingSeverity) => (s === "high" ? t("audit.users.sev.high", "tinggi") : s === "medium" ? t("audit.users.sev.medium", "sedang") : t("audit.users.sev.low", "rendah"));
  const fmt = (iso: string) => new Date(iso).toLocaleString(DATE_LOCALE[lang], { dateStyle: "medium", timeStyle: "short" });

  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-3">
          <Users size={20} className="mt-0.5 text-cyan-400" />
          <div>
            <div className="font-medium">{t("audit.users.title", "Internal Control — Kesalahan per user")}</div>
            <p className="max-w-2xl text-xs text-neutral-500">
              {t(
                "audit.users.subtitle",
                "Setiap koreksi tercatat dengan dua peran: pembuat input (yang inputnya dikoreksi) dan pelaku koreksi. Sumber: log audit, baris kartu stok yang dibatalkan, dan stock opname yang mengenolkan banyak produk. Temuan bukan tuduhan — gunakan untuk melihat pola dan melatih staf."
              )}
            </p>
          </div>
        </div>
        <select className="rounded-lg border border-neutral-700 bg-neutral-800 px-2 py-1 text-xs" value={days} onChange={(e) => setDays(Number(e.target.value) as 7 | 30 | 90)}>
          <option value={7}>{t("audit.users.days7", "7 hari terakhir")}</option>
          <option value={30}>{t("audit.users.days30", "30 hari terakhir")}</option>
          <option value={90}>{t("audit.users.days90", "90 hari terakhir")}</option>
        </select>
      </div>

      {error && <p className="text-xs text-rose-400">{error}</p>}
      {!data && !error && <p className="text-xs text-neutral-500">{t("audit.users.loading", "Memuat...")}</p>}
      {data && data.staff.length === 0 && <p className="text-xs text-emerald-400">{t("audit.users.none", "Tidak ada koreksi atau aksi berisiko pada periode ini.")}</p>}

      {data && data.staff.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-neutral-800 text-left text-neutral-500">
                <th className="py-1.5 pr-2">{t("audit.users.col.staff", "Staf")}</th>
                <th className="pr-2 text-right">{t("audit.users.col.originator", "Input dikoreksi")}</th>
                <th className="pr-2 text-right">{t("audit.users.col.actor", "Koreksi dilakukan")}</th>
                <th className="pr-2 text-right">{t("audit.users.col.high", "Tinggi")}</th>
                <th className="pr-2 text-right">{t("audit.users.col.medium", "Sedang")}</th>
                <th className="pr-2 text-right">{t("audit.users.col.low", "Rendah")}</th>
                <th className="pr-2 text-right">{t("audit.users.col.score", "Skor risiko")}</th>
                <th>{t("audit.users.col.top", "Paling sering")}</th>
              </tr>
            </thead>
            <tbody>
              {data.staff.map((s) => {
                const top = Object.entries(s.categories).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0];
                const isOpen = open === s.staffId;
                const rows = data.findings.filter((f) => f.actorId === s.staffId || f.originatorId === s.staffId);
                return (
                  <Fragment key={s.staffId}>
                    <tr className="cursor-pointer border-b border-neutral-900 hover:bg-neutral-800/40" onClick={() => setOpen(isOpen ? null : s.staffId)}>
                      <td className="py-1.5 pr-2 font-medium text-neutral-200">{s.name}</td>
                      <td className="pr-2 text-right">{s.asOriginator}</td>
                      <td className="pr-2 text-right">{s.asActor}</td>
                      <td className="pr-2 text-right text-rose-400">{s.high || ""}</td>
                      <td className="pr-2 text-right text-amber-300">{s.medium || ""}</td>
                      <td className="pr-2 text-right text-neutral-400">{s.low || ""}</td>
                      <td className="pr-2 text-right font-semibold">{s.score}</td>
                      <td className="text-neutral-400">{top ? `${catLabel(top[0] as FindingCategory)} (${top[1]})` : "-"}</td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={8} className="bg-black/30 p-2">
                          <ul className="space-y-1.5">
                            {rows.slice(0, 100).map((f, i) => (
                              <li key={`${f.entityId}-${i}`} className="flex flex-wrap gap-x-2">
                                <span className="text-neutral-500">{fmt(f.at)}</span>
                                <span className={sevClass(f.severity)}>[{sevLabel(f.severity)}]</span>
                                <span className="text-neutral-300">{catLabel(f.category)}</span>
                                <span className="text-neutral-400">{f.detail}</span>
                                <span className="text-neutral-500">
                                  {t("audit.users.who", "input: {originator} · dikoreksi: {actor}")
                                    .replace("{originator}", f.originatorName ?? t("audit.users.unknown", "tidak tercatat"))
                                    .replace("{actor}", f.actorName ?? t("audit.users.unknown", "tidak tercatat"))}
                                </span>
                                {f.href && (
                                  <Link href={f.href} className="text-sky-400 hover:underline">
                                    {t("audit.users.open", "Buka")}
                                  </Link>
                                )}
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
