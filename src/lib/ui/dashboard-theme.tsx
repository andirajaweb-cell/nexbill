"use client";

/**
 * Dark/Light toggle for /dashboard ONLY. The rest of the app (marketing site, /platform-admin)
 * keeps the fixed "GameMaster" dark neon look — this provider/class is never mounted there.
 *
 * How it avoids a flash of the wrong theme on load: the class is applied to <html> (not a local
 * wrapper div) so it also reaches things that render as siblings of {children} in the ROOT layout
 * (DialogHost, PsCursorSystem — see src/app/layout.tsx) even though they're outside this
 * provider's own React subtree. DashboardLayout renders a tiny synchronous inline <script> (see
 * dashboard/layout.tsx) that reads localStorage and adds "theme-light" to <html> BEFORE this
 * component hydrates, so the correct look is already painted by the time React takes over — this
 * component's initial state just needs to read the same localStorage key so its own re-render
 * agrees with what the script already put on the page (no visible flash, no class fighting).
 *
 * Cleans the class off <html> on unmount (leaving /dashboard) so a later visit to the marketing
 * site or /platform-admin in the same tab never inherits a light theme meant only for the
 * dashboard shell.
 */

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type DashboardTheme = "dark" | "light";

/** Varian tema TERANG yang bisa dipilih pemilik (canvas + judul gradien + tint halus; warna status
 * hijau/merah/amber TIDAK berubah agar makna data tetap). "classic" = tampilan terang bawaan
 * (biru-putih netral). Hanya berpengaruh saat mode terang aktif; di mode gelap atribut ini diabaikan
 * CSS. Daftar warna tiap tema ada di src/app/dashboard/dashboard-theme.css. */
export type LightThemeName = "classic" | "violet" | "cobalt" | "orange" | "mint" | "royal";
export const LIGHT_THEMES: LightThemeName[] = ["classic", "violet", "cobalt", "orange", "mint", "royal"];

const STORAGE_KEY = "nexbill_dashboard_theme";
const VARIANT_KEY = "nexbill_dashboard_light_theme";
const HTML_CLASS = "theme-light";
const HTML_ATTR = "data-light-theme";

function readStoredTheme(): DashboardTheme {
  if (typeof window === "undefined") return "dark";
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

function readStoredLightTheme(): LightThemeName {
  if (typeof window === "undefined") return "classic";
  try {
    const v = window.localStorage.getItem(VARIANT_KEY) ?? "";
    return (LIGHT_THEMES as string[]).includes(v) ? (v as LightThemeName) : "classic";
  } catch {
    return "classic";
  }
}

const DashboardThemeContext = createContext<{
  theme: DashboardTheme;
  toggleTheme: () => void;
  lightTheme: LightThemeName;
  setLightTheme: (name: LightThemeName) => void;
} | null>(null);

export function DashboardThemeProvider({ children }: { children: ReactNode }) {
  // Lazy initializer runs during the component's first render — on the server that's
  // `typeof window === "undefined"` so it safely falls back to "dark"; on the client (including
  // during hydration) it reads the SAME localStorage key the anti-flash inline script already
  // used to set the class on <html>, so this state starts out already agreeing with the DOM
  // instead of briefly reverting to "dark" and then correcting a moment later (which is what a
  // separate "sync from storage" effect would cause — the class-applying effect below would run
  // once with the stale default first, flash to dark, then run again once state catches up).
  const [theme, setTheme] = useState<DashboardTheme>(() => readStoredTheme());
  const [lightTheme, setLightThemeState] = useState<LightThemeName>(() => readStoredLightTheme());

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "light") root.classList.add(HTML_CLASS);
    else root.classList.remove(HTML_CLASS);
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // localStorage unavailable (private mode, etc.) — theme just won't persist across reloads.
    }
    // Leaving /dashboard entirely (layout unmounts) — always restore the default dark look so the
    // marketing site / platform-admin never accidentally inherit "theme-light".
    return () => root.classList.remove(HTML_CLASS);
  }, [theme]);

  // Varian tema terang disetel sebagai atribut data-light-theme di <html> (bukan class) — CSS hanya
  // bereaksi di dalam `html.theme-light[data-light-theme="..."]`, jadi atribut ini aman walau mode
  // gelap aktif. Dibersihkan saat keluar dari /dashboard, seperti class theme-light di atas.
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute(HTML_ATTR, lightTheme);
    try {
      window.localStorage.setItem(VARIANT_KEY, lightTheme);
    } catch {
      // localStorage unavailable — varian tema tidak persist, tidak fatal.
    }
    return () => root.removeAttribute(HTML_ATTR);
  }, [lightTheme]);

  const toggleTheme = () => setTheme((t) => (t === "dark" ? "light" : "dark"));
  // Memilih varian warna juga memastikan mode terang aktif, supaya efeknya langsung terlihat saat
  // pemilik memilih sebuah tema dari dropdown.
  const setLightTheme = (name: LightThemeName) => {
    setLightThemeState(name);
    setTheme("light");
  };

  return (
    <DashboardThemeContext.Provider value={{ theme, toggleTheme, lightTheme, setLightTheme }}>
      {children}
    </DashboardThemeContext.Provider>
  );
}

export function useDashboardTheme() {
  const ctx = useContext(DashboardThemeContext);
  if (!ctx) throw new Error("useDashboardTheme must be used within DashboardThemeProvider");
  return ctx;
}

/** Inline, blocking, dependency-free — deliberately NOT a module import at runtime (see the
 * <script dangerouslySetInnerHTML> usage in dashboard/layout.tsx). Kept here as the single source
 * of truth for the snippet's source text so the storage key above can't drift out of sync with it. */
export const ANTI_FLASH_SCRIPT = `try{var d=document.documentElement;if(localStorage.getItem(${JSON.stringify(STORAGE_KEY)})==="light"){d.classList.add(${JSON.stringify(HTML_CLASS)});}var v=localStorage.getItem(${JSON.stringify(VARIANT_KEY)});if(v){d.setAttribute(${JSON.stringify(HTML_ATTR)},v);}}catch(e){}`;
