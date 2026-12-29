"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useApi } from "@/lib/api/use-api";
import { useAuth } from "@/lib/auth/client";
import { NOTICE_DAYS, type LogoStatus } from "@/lib/customer-logos/rules";
import { DATE_LOCALE, useDashboardLang } from "@/lib/i18n/dashboard-lang";
import { showAlert } from "@/lib/ui/dialog";
import "@/lib/i18n/dict-customer-logo";

interface Data {
  status: LogoStatus;
  hidden: boolean;
  acknowledged?: boolean;
  liveAt?: string | null;
  name?: string;
  logoUrl?: string | null;
}
const post = (action: "seen" | "ack" | "hide" | "show") => fetch("/api/customer-logo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
const doneKey = (outletId: string) => `nexbill.customerLogo.ack.${outletId}`;

function useSave(mutate: () => unknown) {
  const { t } = useDashboardLang();
  const [busy, setBusy] = useState(false);
  const save = async (action: "ack" | "hide" | "show"): Promise<boolean> => {
    setBusy(true);
    try {
      const ok = (await post(action).catch(() => null))?.ok ?? false;
      if (!ok) await showAlert(t("custLogo.err", "Gagal menyimpan. Coba lagi."));
      await mutate();
      return ok;
    } finally {
      setBusy(false);
    }
  };
  return { busy, save };
}

/**
 * Pemberitahuan di Ringkasan bahwa logo akan tampil di nexbill.id. Hitungan 14 hari dimulai saat kartu
 * ini benar-benar tampil di layar pemilik; ia tetap ada sampai pemilik memilih.
 */
export function CustomerLogoNotice() {
  const { t, lang } = useDashboardLang();
  const { user } = useAuth();
  const outletId = user?.role === "owner" ? user.outletId : null;
  const [done, setDone] = useState(true);
  useEffect(() => {
    if (!outletId) return;
    try {
      setDone(localStorage.getItem(doneKey(outletId)) === "1");
    } catch {
      setDone(false);
    }
  }, [outletId]);
  const { data, mutate } = useApi<Data>(outletId && !done ? "/api/customer-logo" : null, { revalidateOnFocus: false });
  const { busy, save } = useSave(mutate);
  const show = !!data && !data.acknowledged && (data.status === "not_noticed" || data.status === "waiting" || data.status === "live");
  const unseen = show && data.status === "not_noticed";
  const [fallbackDate] = useState(() => new Date(Date.now() + NOTICE_DAYS * 86400_000).toISOString());
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!unseen || !el) return;
    const io = new IntersectionObserver((e) => {
      if (!e.some((x) => x.isIntersecting)) return;
      io.disconnect();
      post("seen").then(() => mutate(), () => {});
    });
    io.observe(el);
    return () => io.disconnect();
  }, [unseen, mutate]);

  if (!show || !outletId) return null;
  const date = new Date(data.liveAt ?? fallbackDate).toLocaleDateString(DATE_LOCALE[lang], { day: "numeric", month: "long", year: "numeric" });
  const choose = async (action: "ack" | "hide") => {
    if (!(await save(action))) return;
    setDone(true);
    try {
      localStorage.setItem(doneKey(outletId), "1");
    } catch {
      /* penyimpanan tidak tersedia — pilihannya tetap tersimpan di server */
    }
  };
  return (
    <div ref={box}>
      <Card className="flex flex-wrap items-center gap-4 p-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {data.logoUrl && <img src={data.logoUrl} alt="" className="h-14 w-14 rounded-xl bg-white object-contain p-1.5" />}
        <div className="min-w-0 flex-1 basis-64">
          <div className="text-sm font-semibold text-neutral-100">{t("custLogo.notice.title", "Logo outletmu akan tampil di nexbill.id")}</div>
          <p className="mt-0.5 text-sm text-neutral-400">
            {t("custLogo.notice.body", "Mulai {date}, logo dan nama \"{name}\" tampil di daftar outlet yang memakai NEXBILL. Tidak ada data lain yang ditampilkan. Kalau tidak mau, matikan sekarang atau kapan saja di Pengaturan.").replace("{date}", date).replace("{name}", () => data.name ?? "")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={busy} onClick={() => choose("ack")}>{t("custLogo.notice.ok", "Oke, tampilkan")}</Button>
          <Button variant="secondary" disabled={busy} onClick={() => choose("hide")}>{t("custLogo.notice.no", "Jangan tampilkan")}</Button>
        </div>
      </Card>
    </div>
  );
}

/** Tombol di Pengaturan › Profil Bisnis. Hanya terlihat oleh pemilik usaha yang berlangganan. */
export function CustomerLogoToggle({ logoUrl }: { logoUrl?: string | null }) {
  const { t, lang } = useDashboardLang();
  const { user } = useAuth();
  const { data, mutate } = useApi<Data>(user?.role === "owner" ? "/api/customer-logo" : null);
  const { busy, save } = useSave(mutate);
  useEffect(() => {
    void mutate();
  }, [logoUrl, mutate]);
  if (!data || (data.status === "not_paying" && !data.hidden)) return null;
  const date = data.liveAt ? new Date(data.liveAt).toLocaleDateString(DATE_LOCALE[lang], { day: "numeric", month: "long", year: "numeric" }) : null;
  const note = data.hidden
    ? t("custLogo.st.hidden", "Dimatikan. Logo dan nama outlet tidak tampil di nexbill.id.")
    : data.status === "admin_hidden"
      ? t("custLogo.st.admin", "Sedang tidak ditampilkan oleh tim NEXBILL. Hubungi Customer Service bila ingin tahu alasannya.")
      : data.status === "no_logo"
        ? t("custLogo.st.noLogo", "Belum tampil karena outlet belum punya logo.")
        : data.status === "waiting" && date
          ? t("custLogo.st.waiting", "Mulai tampil {date}.").replace("{date}", date)
          : data.status === "live"
            ? t("custLogo.st.live", "Aktif: masuk daftar outlet yang memakai NEXBILL.")
            : null;
  return (
    <label className="flex items-start gap-2.5 text-sm text-neutral-300">
      <input type="checkbox" className="mt-0.5 h-4 w-4" disabled={busy} checked={!data.hidden} onChange={(e) => save(e.target.checked ? "show" : "hide")} />
      <span>
        {t("custLogo.toggle", "Tampilkan logo & nama outlet di nexbill.id")}
        {note && <span className="block text-xs text-neutral-500">{note}</span>}
      </span>
    </label>
  );
}
