"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { NexbillLogo } from "@/components/brand/NexbillLogo";

function StopEmailInner() {
  const token = useSearchParams().get("token") ?? "";
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const stop = async () => {
    setState("busy");
    const res = await fetch("/api/public/email-preferences", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) }).catch(() => null);
    setState(res?.ok ? "done" : "error");
  };
  return (
    <main className="min-h-screen flex items-center justify-center bg-[#05070f] px-4 text-neutral-100">
      <div className="w-full max-w-sm space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center">
        <NexbillLogo height={20} />
        {state === "done" ? (
          <>
            <h1 className="text-lg font-semibold">Email panduan dihentikan</h1>
            <p className="text-sm text-neutral-400">Pemberitahuan penting soal akun dan tagihan tetap dikirim.</p>
            <p className="text-xs text-neutral-500">Setup tips are turned off. Important account and billing notices will still be sent.</p>
          </>
        ) : (
          <>
            <h1 className="text-lg font-semibold">Berhenti menerima email panduan?</h1>
            <p className="text-sm text-neutral-400">Anda tidak akan menerima panduan setup lagi. Pemberitahuan akun dan tagihan tetap dikirim.</p>
            <p className="text-xs text-neutral-500">Stop receiving setup tips? Account and billing notices will still be sent.</p>
            <button type="button" onClick={stop} disabled={!token || state === "busy"} className="w-full rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-neutral-950 disabled:opacity-50">
              {state === "busy" ? "…" : "Berhenti / Stop"}
            </button>
            {(!token || state === "error") && <p className="text-xs text-rose-300">Tautan tidak valid atau server tidak bisa dihubungi. Buka lagi dari email, atau hubungi kami lewat WhatsApp.</p>}
          </>
        )}
      </div>
    </main>
  );
}

export default function StopEmailPage() {
  return (
    <Suspense fallback={null}>
      <StopEmailInner />
    </Suspense>
  );
}
