"use client";

import { CctvWall, type CctvData } from "@/components/cctv/CctvWall";
import { useApi } from "@/lib/api/use-api";
import { useDashboardLang } from "@/lib/i18n/dashboard-lang";
import "@/lib/i18n/dict-cctv";

export default function CctvWindowPage() {
  const { t } = useDashboardLang();
  // Kamera yang ditambah/dihapus di dashboard muncul di jendela ini tanpa dimuat ulang.
  const { data, isLoading } = useApi<CctvData>("/api/cctv", { refreshInterval: 60_000 });
  if (data && data.cameras.length > 0) return <div className="fixed inset-0"><CctvWall data={data} standalone /></div>;
  return (
    <div className="fixed inset-0 flex items-center justify-center p-6 text-center text-sm text-neutral-400">
      {data ? t("cctv.emptyWindow", "Belum ada kamera. Tambahkan dulu di dashboard, menu CCTV.") : isLoading ? t("cctv.connecting", "Menyambungkan...") : t("cctv.loadFailed", "Daftar kamera belum bisa dimuat. Coba muat ulang halaman.")}
    </div>
  );
}
