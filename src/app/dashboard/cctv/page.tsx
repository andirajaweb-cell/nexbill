"use client";

import { CctvManager } from "@/components/cctv/CctvManager";
import { CctvWall, type CctvData } from "@/components/cctv/CctvWall";
import { Card } from "@/components/ui/Card";
import { useApi } from "@/lib/api/use-api";
import { useDashboardLang } from "@/lib/i18n/dashboard-lang";
import "@/lib/i18n/dict-cctv";

export default function CctvPage() {
  const { t } = useDashboardLang();
  const { data, isLoading, mutate } = useApi<CctvData>("/api/cctv");

  return (
    <div className="space-y-4">
      <div>
        <h1 className="gm-display text-2xl font-bold gm-gradient-title">{t("cctv.title", "CCTV")}</h1>
        <p className="mt-1 text-sm text-neutral-500">{t("cctv.subtitle", "Tonton kamera outlet langsung. Gambar dikirim dari PC outlet ke perangkat ini dan tidak direkam oleh NEXBILL.")}</p>
      </div>
      {data ? (
        <>
          {data.cameras.length > 0 && <CctvWall data={data} />}
          {data.canManage ? <CctvManager data={data} onChanged={() => mutate()} /> : data.cameras.length === 0 && <Card><p className="text-sm text-neutral-400">{t("cctv.empty", "Belum ada kamera. Minta Owner atau Manager menambahkannya.")}</p></Card>}
          {data.canManage && (
            <Card>
              <h2 className="gm-heading font-semibold">{t("cctv.guide.title", "Cara menyambungkan kamera")}</h2>
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-neutral-400">
                <li>{t("cctv.guide.1", "Nyalakan NexbillAgent 1.10+ di PC outlet yang satu jaringan (WiFi/LAN) dengan kamera atau DVR.")}</li>
                <li>{t("cctv.guide.2", "Aktifkan RTSP atau ONVIF di aplikasi kamera, lalu pilih format video H.264.")}</li>
                <li>{t("cctv.guide.3", "Tekan \"Cari kamera di jaringan\" atau \"Tambah kamera\", isi IP dan kata sandi kamera, lalu \"Tes kamera\".")}</li>
                <li>{t("cctv.guide.4", "Kamera analog disambungkan lewat DVR-nya: isi IP DVR dan jumlah channel, semua kamera masuk sekaligus.")}</li>
              </ol>
              <p className="mt-2 text-xs text-neutral-500">{t("cctv.guide.limit", "Kamera yang hanya bisa dibuka lewat aplikasi cloud pabriknya (tanpa RTSP/ONVIF) tidak bisa disambungkan.")}</p>
            </Card>
          )}
        </>
      ) : isLoading ? (
        <div className="aspect-video animate-pulse rounded-xl bg-white/5" />
      ) : (
        <Card><p className="text-sm text-neutral-400">{t("cctv.loadFailed", "Daftar kamera belum bisa dimuat. Coba muat ulang halaman.")}</p></Card>
      )}
    </div>
  );
}
