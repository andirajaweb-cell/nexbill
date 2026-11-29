"use client";
import { useState } from "react";
import { MessageCircle, X } from "lucide-react";
import { useDashboardLang } from "@/lib/i18n/dashboard-lang";
import { useAuth } from "@/lib/auth/client";
import { SALES_WHATSAPP, salesWhatsappLink } from "@/lib/site-config";
import "@/lib/i18n/dict-community";

type View = "bubble" | "card" | "hidden";

/**
 * Tombol WhatsApp Support — gelembung hijau kanan bawah dashboard, di atas ajakan grup Telegram
 * (keduanya ditumpuk oleh SupportFabs). Klik → kartu kecil dengan tombol "Chat Support" ke nomor
 * resmi NEXBILL (SALES_WHATSAPP di lib/site-config.ts, pesan pembuka sudah terisi). X menutupnya di
 * halaman itu — sama seperti widget Telegram; muncul lagi saat pindah halaman.
 */
export function WhatsAppSupportFab() {
  const { t } = useDashboardLang();
  const { user } = useAuth();
  // Ditutup hanya untuk halaman itu: SupportFabs memasang ulang komponen ini (key = pathname)
  // setiap pindah halaman, jadi gelembung tampil lagi.
  const [view, setView] = useState<View>("bubble");

  if (view === "hidden") return null;

  const message = t("support.wa.message", "Halo Tim Support NEXBILL, saya {name} butuh bantuan: ").replace("{name}", user?.name ?? "-");
  const href = salesWhatsappLink(message);

  return (
    <div className="nbx-wa-fab print:hidden" aria-live="polite">
      <style>{`
        @keyframes nbxWaIn { 0% { opacity: 0; transform: translateY(16px) scale(.94); } 100% { opacity: 1; transform: none; } }
        @keyframes nbxWaPop { 0% { opacity: 0; transform: scale(.5); } 70% { transform: scale(1.1); } 100% { opacity: 1; transform: scale(1); } }
        .nbx-wa-card { animation: nbxWaIn .4s cubic-bezier(.2,.9,.3,1.2) both; }
        .nbx-wa-bubble { animation: nbxWaPop .45s cubic-bezier(.2,.9,.3,1.3) both; }
        @media (prefers-reduced-motion: reduce) { .nbx-wa-card, .nbx-wa-bubble { animation: none; } }
      `}</style>

      {view === "card" ? (
        <div className="nbx-wa-card relative w-[min(20rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-emerald-400/30 bg-neutral-950/95 shadow-2xl shadow-emerald-900/40 backdrop-blur">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-400 via-green-300 to-emerald-500" />
          <button
            type="button"
            onClick={() => setView("hidden")}
            aria-label={t("community.close", "Tutup")}
            className="absolute right-2 top-2 rounded-full p-1 text-neutral-500 transition hover:bg-white/10 hover:text-neutral-200"
          >
            <X size={14} />
          </button>
          <div className="flex gap-3 p-4 pr-8">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#25D366] shadow-lg shadow-emerald-500/30">
              <MessageCircle size={22} className="text-white" />
            </div>
            <div className="min-w-0">
              <span className="inline-block rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-emerald-300">
                {t("support.wa.badge", "Support")}
              </span>
              <div className="mt-1 text-sm font-semibold text-neutral-100">{t("support.wa.title", "Butuh bantuan? Chat Tim NEXBILL")}</div>
              <p className="mt-1 text-xs leading-relaxed text-neutral-400">
                {t("support.wa.body", "Tanya cara pakai, laporkan kendala, atau minta bantuan setup lewat WhatsApp.")}
              </p>
              <div className="mt-1 text-[11px] font-mono text-neutral-500">{SALES_WHATSAPP.display}</div>
              <div className="mt-3 flex items-center gap-3">
                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#25D366] px-3.5 py-1.5 text-xs font-semibold text-white shadow-md shadow-emerald-500/30 transition hover:brightness-110"
                >
                  <MessageCircle size={12} /> {t("support.wa.chat", "Chat WhatsApp")}
                </a>
                <button type="button" onClick={() => setView("bubble")} className="text-[11px] text-neutral-500 transition hover:text-neutral-300">
                  {t("support.wa.later", "Nanti saja")}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="nbx-wa-bubble relative">
          <button
            type="button"
            onClick={() => setView("card")}
            aria-label={t("support.wa.open", "WhatsApp Support NEXBILL")}
            title={t("support.wa.open", "WhatsApp Support NEXBILL")}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg shadow-emerald-500/40 transition hover:scale-105"
          >
            <MessageCircle size={22} />
          </button>
          <button
            type="button"
            onClick={() => setView("hidden")}
            aria-label={t("community.close", "Tutup")}
            className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full border border-white/10 bg-neutral-900 text-neutral-400 transition hover:text-white"
          >
            <X size={11} />
          </button>
        </div>
      )}
    </div>
  );
}
