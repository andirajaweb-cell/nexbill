"use client";
import { useCallback, useEffect, useState } from "react";

/** Ambil data Platform Admin dengan pesan error yang terlihat (bukan "Memuat…" selamanya) dan bisa dicoba lagi. */
export function useAdminData<T>(url: string) {
  const [state, setState] = useState<{ url: string; data: T | null; error: string | null }>({ url, data: null, error: null });
  const reload = useCallback(async () => {
    setState((s) => ({ url, data: s.url === url ? s.data : null, error: null }));
    try {
      const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
      const body = await res.json().catch(() => null);
      if (!res.ok || body == null) throw new Error(body?.error ?? `Gagal memuat (${res.status}).`);
      // Jawaban untuk alamat lama (mis. bulan sudah diganti) diabaikan.
      setState((s) => (s.url === url ? { url, data: body as T, error: null } : s));
    } catch (e) {
      const slow = e instanceof DOMException && e.name === "TimeoutError";
      setState((s) => (s.url === url ? { ...s, error: slow ? "Server tidak menjawab dalam 30 detik." : e instanceof Error ? e.message : String(e) } : s));
    }
  }, [url]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data: state.data, error: state.error, reload };
}
