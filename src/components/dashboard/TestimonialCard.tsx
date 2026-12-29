"use client";
import { useEffect, useRef, useState } from "react";
import { MessageSquareQuote } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useApi } from "@/lib/api/use-api";
import { useAuth } from "@/lib/auth/client";
import { useDashboardLang } from "@/lib/i18n/dashboard-lang";
import { MIN_SESSIONS, TEXT_MAX, TEXT_MIN, type TestimonialStatus } from "@/lib/testimonials/rules";
import { showConfirm } from "@/lib/ui/dialog";
import "@/lib/i18n/dict-testimonial";

interface Mine {
  text: string;
  authorName: string;
  city: string | null;
  showOutlet: boolean;
  status: TestimonialStatus;
  adminNote: string | null;
}
interface Data {
  eligible: boolean;
  outletName: string;
  mine: Mine | null;
}
const BADGE: Record<TestimonialStatus, string> = { pending: "pending", published: "success", rejected: "failed" };
const inputCls = "w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500";

/** Testimoni pemilik outlet: tulis, beri izin, ubah, atau cabut (aturan: lib/testimonials/rules.ts). */
export function TestimonialCard() {
  const { t } = useDashboardLang();
  const { user } = useAuth();
  const isOwner = user?.role === "owner";
  const { data, mutate } = useApi<Data>(isOwner ? "/api/testimonial" : null);
  const [form, setForm] = useState<{ text: string; authorName: string; city: string; showOutlet: boolean } | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const ready = !!data;
  // Isi halaman dimuat setelah navigasi, jadi #testimoni digulir di sini.
  useEffect(() => {
    if (ready && window.location.hash === "#testimoni") ref.current?.scrollIntoView({ block: "center" });
  }, [ready]);

  if (!isOwner || !data) return null;
  const mine = data.mine;
  const f = form ?? (mine ? null : { text: "", authorName: user?.name ?? "", city: "", showOutlet: true });

  const ERRORS: Record<string, string> = {
    consent: t("testi.err.consent", "Centang izin publikasi dulu."),
    short: t("testi.err.short", "Ceritanya terlalu pendek (minimal {n} huruf).").replace("{n}", String(TEXT_MIN)),
    name: t("testi.err.name", "Isi nama yang ditampilkan."),
    contact: t("testi.err.contact", "Hapus tautan atau nomor HP dari ceritanya."),
  };
  const call = async (init: RequestInit) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/testimonial", init);
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(ERRORS[d.code] ?? t("testi.err.save", "Gagal menyimpan. Coba lagi."));
        return;
      }
      setForm(null);
      setConsent(false);
      await mutate();
    } catch {
      setError(t("testi.err.save", "Gagal menyimpan. Coba lagi."));
    } finally {
      setBusy(false);
    }
  };
  const send = () => f && call({ method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, consent }) });
  const withdraw = async () => {
    if (await showConfirm(t("testi.withdrawConfirm", "Cabut izin dan hapus cerita ini? Cerita langsung hilang dari nexbill.id."), { tone: "danger" })) await call({ method: "DELETE" });
  };
  const STATUS: Record<TestimonialStatus, string> = {
    pending: t("testi.status.pending", "Menunggu diperiksa tim NEXBILL"),
    published: t("testi.status.published", "Tampil di nexbill.id"),
    rejected: t("testi.status.rejected", "Tidak ditampilkan"),
  };

  return (
    <div id="testimoni" ref={ref}>
      <Card className="space-y-3 p-4">
        <h2 className="gm-heading flex items-center gap-2 font-semibold">
          <MessageSquareQuote className="h-4 w-4 text-cyan-300" /> {t("testi.title", "Ceritakan pengalamanmu memakai NEXBILL")}
        </h2>

        {mine && !f && (
          <>
            <Badge status={BADGE[mine.status]}>{STATUS[mine.status]}</Badge>
            <p className="text-sm leading-relaxed text-neutral-200">&ldquo;{mine.text}&rdquo;</p>
            <p className="text-xs text-neutral-500">{[mine.authorName, mine.showOutlet ? data.outletName : null, mine.city].filter(Boolean).join(" · ")}</p>
            {mine.adminNote && <p className="text-sm text-amber-300">{mine.adminNote}</p>}
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" disabled={busy} onClick={() => setForm({ text: mine.text, authorName: mine.authorName, city: mine.city ?? "", showOutlet: mine.showOutlet })}>
                {t("testi.edit", "Ubah")}
              </Button>
              <Button variant="danger" disabled={busy} onClick={withdraw}>
                {t("testi.withdraw", "Cabut izin & hapus")}
              </Button>
            </div>
          </>
        )}

        {f && !data.eligible && <p className="text-sm text-neutral-400">{t("testi.notEligible", "Formulir ini terbuka setelah outlet mencatat minimal {n} sesi rental.").replace("{n}", String(MIN_SESSIONS))}</p>}

        {f && data.eligible && (
          <>
            <p className="text-sm text-neutral-400">{mine ? t("testi.editNote", "Setelah diubah, cerita diperiksa lagi sebelum tampil.") : t("testi.intro", "Tulis apa adanya, dengan kata-katamu sendiri. Tidak wajib dan tidak ada imbalan. Tim NEXBILL membacanya dulu sebelum tampil di nexbill.id, dan tidak mengubah isinya.")}</p>
            <label className="block text-xs text-neutral-400">
              {t("testi.text", "Ceritamu")}
              <textarea className={`${inputCls} mt-1 min-h-28`} maxLength={TEXT_MAX} value={f.text} placeholder={t("testi.placeholder", "Misalnya: apa yang berubah di outlet sejak memakai NEXBILL?")} onChange={(e) => setForm({ ...f, text: e.target.value })} />
              <span className="mt-0.5 block text-right">{f.text.length}/{TEXT_MAX}</span>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs text-neutral-400">
                {t("testi.name", "Nama yang ditampilkan")}
                <input className={`${inputCls} mt-1`} maxLength={60} value={f.authorName} onChange={(e) => setForm({ ...f, authorName: e.target.value })} />
              </label>
              <label className="block text-xs text-neutral-400">
                {t("testi.city", "Kota (opsional)")}
                <input className={`${inputCls} mt-1`} maxLength={60} value={f.city} onChange={(e) => setForm({ ...f, city: e.target.value })} />
              </label>
            </div>
            <label className="flex items-start gap-2 text-sm text-neutral-300">
              <input type="checkbox" className="mt-1" checked={f.showOutlet} onChange={(e) => setForm({ ...f, showOutlet: e.target.checked })} />
              {t("testi.showOutlet", "Tampilkan juga nama outlet: {name}").replace("{name}", data.outletName)}
            </label>
            <label className="flex items-start gap-2 text-sm text-neutral-300">
              <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              {t("testi.consent", "Saya mengizinkan NEXBILL menampilkan cerita ini di nexbill.id beserta nama, kota, dan nama outlet yang saya pilih di atas, serta bulan mulai memakai NEXBILL. Izin ini bisa saya cabut kapan saja di halaman ini.")}
            </label>
            <Button disabled={busy || !consent} onClick={send}>
              {mine ? t("testi.resend", "Simpan perubahan") : t("testi.send", "Kirim cerita")}
            </Button>
          </>
        )}
        {error && <p className="text-sm text-rose-400">{error}</p>}
      </Card>
    </div>
  );
}
