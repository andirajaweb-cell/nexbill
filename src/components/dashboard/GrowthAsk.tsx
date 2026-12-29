"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { useApi } from "@/lib/api/use-api";
import { useAuth } from "@/lib/auth/client";
import { useDashboardLang } from "@/lib/i18n/dashboard-lang";
import { dashboardAsk, type DashboardAsk } from "@/lib/testimonials/rules";
import "@/lib/i18n/dict-testimonial";

type Ask = Parameters<typeof dashboardAsk>[0];
const key = (outletId: string) => `nexbill.growthAsk.dismissed.${outletId}`;

/** Satu ajakan di Ringkasan untuk pemilik yang sudah rutin memakai NEXBILL. Ditutup sekali = tidak muncul lagi. */
export function GrowthAsk() {
  const { t } = useDashboardLang();
  const { user } = useAuth();
  const outletId = user?.role === "owner" ? user.outletId : null;
  const [dismissed, setDismissed] = useState<string[] | null>(null);
  useEffect(() => {
    if (!outletId) return;
    try {
      const v = JSON.parse(localStorage.getItem(key(outletId)) ?? "[]");
      setDismissed(Array.isArray(v) ? v : []);
    } catch {
      setDismissed([]);
    }
  }, [outletId]);
  // Kedua ajakan sudah ditutup → tidak meminta apa pun ke server.
  const { data } = useApi<{ ask?: Ask }>(outletId && dismissed && dismissed.length < 2 ? "/api/testimonial" : null, { revalidateOnFocus: false });

  const ask: DashboardAsk = data?.ask && dismissed ? dashboardAsk(data.ask, dismissed) : null;
  if (!ask || !outletId) return null;
  const close = () => {
    const next = [...(dismissed ?? []), ask];
    setDismissed(next);
    try {
      localStorage.setItem(key(outletId), JSON.stringify(next));
    } catch {
      /* penyimpanan tidak tersedia — cukup untuk sesi ini */
    }
  };
  const testi = ask === "testimonial";
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="min-w-0 flex-1 basis-64">
        <div className="text-sm font-semibold text-neutral-100">{testi ? t("growthAsk.testi.title", "Bagaimana NEXBILL di outletmu?") : t("growthAsk.ref.title", "Kenal pemilik rental PS lain?")}</div>
        <p className="mt-0.5 text-sm text-neutral-400">
          {testi
            ? t("growthAsk.testi.body", "Ceritamu membantu pemilik rental lain memutuskan. Kamu yang menentukan nama apa yang tampil.")
            : t("growthAsk.ref.body", "Bagikan kode referralmu: mereka dapat diskon tagihan pertama, kamu dapat komisi tiap mereka membayar langganan.")}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Link href={testi ? "/dashboard/referral#testimoni" : "/dashboard/referral"} className="rounded-lg border border-cyan-400/40 px-3 py-2 text-sm font-medium text-cyan-300 hover:bg-cyan-500/10">
          {testi ? t("growthAsk.testi.cta", "Tulis cerita") : t("growthAsk.ref.cta", "Lihat kode saya")}
        </Link>
        <button type="button" onClick={close} aria-label={t("growthAsk.dismiss", "Jangan tampilkan lagi")} title={t("growthAsk.dismiss", "Jangan tampilkan lagi")} className="rounded-lg p-2 text-neutral-500 hover:bg-white/5 hover:text-neutral-200">
          <X className="h-4 w-4" />
        </button>
      </div>
    </Card>
  );
}
