"use client";

import { useEffect, useRef, useState } from "react";
import { Palette, Check } from "lucide-react";
import { useDashboardTheme, LIGHT_THEMES, type LightThemeName } from "@/lib/ui/dashboard-theme";
import { useDashboardLang } from "@/lib/i18n/dashboard-lang";

/**
 * Pemilih varian tema TERANG (canvas + judul gradien) di topbar, di sebelah tombol terang/gelap.
 * Memilih sebuah tema otomatis mengaktifkan mode terang (lihat setLightTheme di dashboard-theme.tsx),
 * jadi efeknya langsung terlihat. Warna swatch di bawah hanya untuk pratinjau (canvas + dua ujung
 * gradien); warna sebenarnya tiap tema diatur di dashboard-theme.css.
 */
const SWATCHES: Record<LightThemeName, { canvas: string; from: string; to: string }> = {
  classic: { canvas: "#f5f8fc", from: "#0e7490", to: "#be185d" },
  violet: { canvas: "#faf5ff", from: "#6d28d9", to: "#db2777" },
  cobalt: { canvas: "#f8fafc", from: "#1e40af", to: "#d97706" },
  orange: { canvas: "#fff7ed", from: "#ea580c", to: "#facc15" },
  mint: { canvas: "#f0fdf4", from: "#065f46", to: "#34d399" },
  royal: { canvas: "#f1f5f9", from: "#1d4ed8", to: "#ef4444" },
};

const NAME_KEY: Record<LightThemeName, string> = {
  classic: "theme.name.classic",
  violet: "theme.name.violet",
  cobalt: "theme.name.cobalt",
  orange: "theme.name.orange",
  mint: "theme.name.mint",
  royal: "theme.name.royal",
};
const NAME_FALLBACK: Record<LightThemeName, string> = {
  classic: "Classic",
  violet: "Violet & Lavender",
  cobalt: "Cobalt & Amber",
  orange: "Orange & Cream",
  mint: "Mint & Slate",
  royal: "Royal & Crimson",
};

export function ThemePicker() {
  const { theme, lightTheme, setLightTheme } = useDashboardTheme();
  const { t } = useDashboardLang();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const title = t("topbar.themePicker", "Tema warna");

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        title={title}
        aria-label={title}
        className="relative rounded-lg p-2 sm:p-1.5 text-neutral-400 hover:text-cyan-300 hover:bg-white/5 transition"
      >
        <Palette size={16} />
      </button>
      {open && (
        <div className="fixed left-3 right-3 top-14 sm:absolute sm:left-auto sm:right-0 sm:top-[calc(100%+8px)] sm:w-64 rounded-xl border border-white/10 bg-[#0a0f1e] shadow-[0_8px_30px_rgba(0,0,0,0.5)] z-50 overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-white/10">
            <span className="text-sm font-medium text-neutral-100">{t("topbar.themePickerHeading", "Tema Terang")}</span>
          </div>
          <ul className="py-1">
            {LIGHT_THEMES.map((name) => {
              const sw = SWATCHES[name];
              const active = theme === "light" && lightTheme === name;
              return (
                <li key={name}>
                  <button
                    onClick={() => { setLightTheme(name); setOpen(false); }}
                    className="flex w-full items-center gap-3 px-3.5 py-2 text-left text-sm text-neutral-200 hover:bg-white/5 transition"
                  >
                    <span
                      className="relative h-6 w-6 shrink-0 rounded-md border border-white/15 overflow-hidden"
                      style={{ background: sw.canvas }}
                    >
                      <span
                        className="absolute inset-x-1 bottom-1 h-1.5 rounded-full"
                        style={{ background: `linear-gradient(90deg, ${sw.from}, ${sw.to})` }}
                      />
                    </span>
                    <span className="flex-1 truncate">{t(NAME_KEY[name], NAME_FALLBACK[name])}</span>
                    {active && <Check size={14} className="text-cyan-300 shrink-0" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
