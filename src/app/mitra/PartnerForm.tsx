"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { PARTNER_ROLES } from "@/lib/partners/rules";

const inputCls = "mt-1.5 min-h-12 w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-3 text-base text-white placeholder:text-neutral-500 focus:border-cyan-400 focus:outline-none";

export function PartnerForm() {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    setState("busy");
    setError(null);
    try {
      const res = await fetch("/api/public/partner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...Object.fromEntries(d), consent: d.get("consent") === "on" }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error);
      setState("done");
    } catch (err) {
      setError((err instanceof Error && err.message) || "Gagal mengirim. Coba lagi.");
      setState("idle");
    }
  };

  if (state === "done") {
    return (
      <div role="status" className="max-w-2xl rounded-2xl border border-emerald-400/30 bg-emerald-400/5 p-6">
        <div className="text-lg font-semibold text-white">Pendaftaran terkirim</div>
        <p className="mt-2 text-[15px] leading-relaxed text-neutral-300">Tim NEXBILL akan menghubungi Anda lewat WhatsApp. Sambil menunggu, Anda bisa membuat akun supaya kode referralnya langsung tersedia di menu Referral.</p>
        <Link href="/daftar" className="mt-4 inline-flex min-h-12 items-center rounded-full bg-blue-500 px-6 text-[15px] font-semibold text-white hover:bg-blue-400">Buat akun NEXBILL</Link>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="grid max-w-2xl gap-4 sm:grid-cols-2">
      <label className="text-sm text-neutral-300">
        Nama
        <input name="name" required maxLength={80} autoComplete="name" className={inputCls} />
      </label>
      <label className="text-sm text-neutral-300">
        Nomor WhatsApp
        <input name="phone" required maxLength={30} type="tel" autoComplete="tel" placeholder="08…" className={inputCls} />
      </label>
      <label className="text-sm text-neutral-300">
        Peran Anda
        <select name="role" required defaultValue="" className={`${inputCls} [&>option]:text-black`}>
          <option value="" disabled>Pilih salah satu</option>
          {Object.entries(PARTNER_ROLES).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
      </label>
      <label className="text-sm text-neutral-300">
        Kota (opsional)
        <input name="city" maxLength={60} autoComplete="address-level2" className={inputCls} />
      </label>
      <label className="text-sm text-neutral-300 sm:col-span-2">
        Ceritakan singkat rencana Anda (opsional)
        <textarea name="note" maxLength={300} rows={3} className={inputCls} />
      </label>
      {/* Jebakan bot: tidak terlihat dan tidak terbaca pembaca layar. */}
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" />
      <label className="flex items-start gap-3 text-sm leading-relaxed text-neutral-300 sm:col-span-2">
        <input name="consent" type="checkbox" required className="mt-1 h-5 w-5 flex-none" />
        <span>
          Saya setuju dihubungi tim NEXBILL lewat WhatsApp soal program mitra. Data dipakai sesuai <Link href="/kebijakan-privasi" className="text-cyan-300 underline">Kebijakan Privasi</Link>.
        </span>
      </label>
      {error && <p role="alert" className="text-sm text-rose-400 sm:col-span-2">{error}</p>}
      <button type="submit" disabled={state === "busy"} className="min-h-12 rounded-full bg-blue-500 px-6 text-[15px] font-semibold text-white hover:bg-blue-400 disabled:opacity-50 sm:col-span-2 sm:w-fit">
        {state === "busy" ? "Mengirim…" : "Daftar jadi mitra"}
      </button>
    </form>
  );
}
