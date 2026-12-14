"use client";
import { useState } from "react";
import Link from "next/link";
import { WifiOff, X, Eye, EyeOff, Copy, ExternalLink, Gamepad2, Tv, Router, BookOpen } from "lucide-react";
import { DATE_LOCALE, useDashboardLang } from "@/lib/i18n/dashboard-lang";
import "@/lib/i18n/dict-offline";
import { OFFLINE_GUIDE_PAGES, type CachedLocalControl } from "@/lib/offline/setup-access";

/**
 * Popup "Langkah Mode Offline" (lib/offline/setup-access.ts): muncul otomatis saat internet outlet
 * putus untuk Owner, Manager, dan Kasir, dan bisa dibuka lagi dari banner offline. Semua isi
 * diambil dari perangkat (alamat & PIN Kontrol Lokal tersimpan saat online), tautan panduan
 * disimpan service worker agar tetap terbuka tanpa internet.
 */
export function OfflineSetupModal({ cache, onClose }: { cache: CachedLocalControl | null; onClose: () => void }) {
  const { t, lang } = useDashboardLang();
  const [showPin, setShowPin] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const copy = (value: string) => {
    void navigator.clipboard?.writeText(value).then(() => {
      setCopied(value);
      window.setTimeout(() => setCopied((c) => (c === value ? null : c)), 1500);
    });
  };

  const step = (n: number, icon: React.ReactNode, title: string, body: React.ReactNode) => (
    <li className="flex gap-3 rounded-xl border border-neutral-800 bg-neutral-900/60 p-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-xs font-bold text-amber-300">{n}</span>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-center gap-1.5 text-sm font-semibold text-neutral-100">
          {icon}
          {title}
        </div>
        <div className="space-y-2 text-xs text-neutral-300">{body}</div>
      </div>
    </li>
  );

  const guide = (href: string, label: string, external: boolean) =>
    external ? (
      <a key={href} href={`${href}?lang=${lang}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 px-2.5 py-1.5 text-xs text-cyan-300 hover:bg-white/5">
        <ExternalLink size={12} />
        {label}
      </a>
    ) : (
      <Link key={href} href={href} onClick={onClose} className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 px-2.5 py-1.5 text-xs text-cyan-300 hover:bg-white/5">
        <BookOpen size={12} />
        {label}
      </Link>
    );

  const agents = cache?.agents ?? [];

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-6" role="dialog" aria-modal="true" aria-labelledby="offline-setup-title">
      <div className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-amber-500/30 bg-[#0b0f1a] shadow-2xl">
        <div className="flex items-start gap-3 border-b border-neutral-800 p-4">
          <WifiOff className="mt-0.5 shrink-0 text-amber-300" size={20} />
          <div className="flex-1">
            <h2 id="offline-setup-title" className="text-base font-bold text-neutral-50">
              {t("offline.setup.title", "Internet putus — langkah Mode Offline")}
            </h2>
            <p className="mt-0.5 text-xs text-neutral-400">
              {t("offline.setup.intro", "Outlet tetap bisa beroperasi. Ikuti langkah ini sampai internet kembali — transaksi dikirim otomatis begitu online.")}
            </p>
          </div>
          <button onClick={onClose} className="text-neutral-500 hover:text-neutral-200" aria-label={t("offline.dismiss", "Tutup")}>
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          <ol className="space-y-2.5">
            {step(
              1,
              <Gamepad2 size={14} className="text-amber-300" />,
              t("offline.setup.s1Title", "Lanjutkan kasir di Mode Offline"),
              <>
                <p>{t("offline.setup.s1Body", "Mulai, tambah waktu, jeda, dan akhiri sesi dari Kasir Rental seperti biasa. Semua tersimpan di perangkat ini. Pembayaran yang bisa dicatat hanya tunai.")}</p>
                <Link href="/dashboard/rental" onClick={onClose} className="inline-flex rounded-lg bg-amber-500/20 px-3 py-1.5 font-medium text-amber-200 hover:bg-amber-500/30">
                  {t("offline.banner.openRental", "Buka Kasir Rental (Offline)")}
                </Link>
              </>
            )}
            {step(
              2,
              <Router size={14} className="text-amber-300" />,
              t("offline.setup.s2Title", "Kontrol TV lewat Kontrol Lokal (NexbillAgent)"),
              agents.length > 0 ? (
                <>
                  <p>{t("offline.setup.s2Body", "Sambungkan HP/PC ini ke WiFi outlet yang sama dengan PC/HP agent, buka alamat di bawah, lalu masukkan PIN. TV bisa dinyalakan/dimatikan dari halaman itu tanpa internet.")}</p>
                  {agents.map((a) => (
                    <div key={a.name + a.urls[0]} className="space-y-1.5 rounded-lg border border-neutral-800 bg-black/30 p-2.5">
                      <div className="font-medium text-neutral-100">
                        {a.name}
                        <span className="ml-2 font-normal text-neutral-500">{t("offline.setup.units", "{n} unit").replace("{n}", String(a.units))}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {a.urls.map((u) => (
                          <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md bg-cyan-500/10 px-2 py-1 font-mono text-[11px] text-cyan-300 hover:bg-cyan-500/20">
                            <ExternalLink size={11} />
                            {u.replace(/^http:\/\//, "")}
                          </a>
                        ))}
                      </div>
                      {a.pin && (
                        <div className="flex items-center gap-2">
                          <span className="text-neutral-400">{t("offline.setup.pin", "PIN")}</span>
                          <span className="font-mono text-sm tracking-widest text-neutral-100">{showPin ? a.pin : "••••••"}</span>
                          <button onClick={() => setShowPin((v) => !v)} className="text-neutral-500 hover:text-neutral-200" aria-label={showPin ? t("offline.setup.hidePin", "Sembunyikan PIN") : t("offline.setup.showPin", "Tampilkan PIN")}>
                            {showPin ? <EyeOff size={14} /> : <Eye size={14} />}
                          </button>
                          <button onClick={() => copy(a.pin ?? "")} className="inline-flex items-center gap-1 text-neutral-500 hover:text-neutral-200">
                            <Copy size={13} />
                            {copied === a.pin ? t("offline.setup.copied", "Tersalin") : t("offline.setup.copy", "Salin")}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                  {cache && <p className="text-[11px] text-neutral-500">{t("offline.setup.savedAt", "Data tersimpan di perangkat ini: {time}").replace("{time}", new Date(cache.savedAt).toLocaleString(DATE_LOCALE[lang] ?? "id-ID"))}</p>}
                </>
              ) : (
                <p className="text-amber-200/90">
                  {t("offline.setup.s2Empty", "Belum ada alamat Kontrol Lokal di perangkat ini. Nyalakan TV/konsol manual dengan remote dulu. Setelah internet kembali, Owner bisa mengaktifkan Kontrol Lokal (NexbillAgent versi 1.4 ke atas) di Kontrol Perangkat — alamat & PIN-nya otomatis tersimpan di perangkat kasir untuk kejadian berikutnya.")}
                </p>
              )
            )}
            {step(
              3,
              <Tv size={14} className="text-amber-300" />,
              t("offline.setup.s3Title", "Unit dengan aplikasi NEXBILL TV"),
              <p>{t("offline.setup.s3Body", "TV tetap menghitung sisa waktu dan mengunci layar saat habis. Tambah waktu atau akhiri sesi langsung dari TV: tekan OK di remote lalu masukkan PIN staf — jangan dari dashboard, supaya tidak tercatat dua kali.")}</p>
            )}
            {step(
              4,
              <WifiOff size={14} className="text-amber-300" />,
              t("offline.setup.s4Title", "Pulihkan internet"),
              <p>{t("offline.setup.s4Body", "Matikan-nyalakan router/modem (tunggu 1–2 menit), cek kuota atau tagihan internet, atau sambungkan sementara perangkat kasir ke hotspot HP. Jangan hapus data browser/aplikasi sebelum transaksi offline terkirim.")}</p>
            )}
          </ol>

          <div className="space-y-2 rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-3">
            <div className="text-sm font-semibold text-neutral-100">{t("offline.setup.guidesTitle", "Petunjuk & panduan")}</div>
            <p className="text-[11px] text-neutral-400">{t("offline.setup.guidesNote", "Tersimpan di perangkat ini sehingga tetap bisa dibuka tanpa internet (setelah perangkat pernah online dengan akun ini).")}</p>
            <div className="flex flex-wrap gap-2">
              {guide(OFFLINE_GUIDE_PAGES.helpOffline, t("offline.setup.guideHelp", "Bantuan: saat internet / WiFi mati"), false)}
              {guide(OFFLINE_GUIDE_PAGES.agentGuide, t("offline.setup.guideAgent", "Panduan NexbillAgent & Kontrol Lokal"), true)}
              {guide(OFFLINE_GUIDE_PAGES.tvGuide, t("offline.setup.guideTv", "Panduan NEXBILL TV"), true)}
              {guide(OFFLINE_GUIDE_PAGES.deviceGuide, t("offline.setup.guideDevices", "Panduan Kontrol Perangkat"), true)}
              {guide(OFFLINE_GUIDE_PAGES.downloads, t("offline.setup.guideDownloads", "Downloads (semua panduan & aplikasi)"), false)}
            </div>
          </div>
        </div>

        <div className="border-t border-neutral-800 p-3">
          <button onClick={onClose} className="w-full rounded-xl bg-amber-500 py-2.5 text-sm font-semibold text-neutral-950 hover:bg-amber-400">
            {t("offline.setup.ok", "Mengerti")}
          </button>
        </div>
      </div>
    </div>
  );
}
