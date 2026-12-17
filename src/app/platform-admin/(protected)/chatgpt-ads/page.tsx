"use client";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { PAID_EVENTS, SIGNUP_EVENTS, type ChatgptAdsSettings, type PaidEvent, type SignupEvent } from "@/lib/analytics/chatgpt-ads";

interface Status {
  lastAt?: string;
  lastOk?: boolean;
  lastStatus?: number;
  lastError?: string;
  lastEventId?: string;
  lastEventType?: string;
  sent: number;
  failed: number;
}
interface Payload {
  settings: ChatgptAdsSettings;
  capiKeyConfigured: boolean;
  status: Status;
}

const EVENT_LABEL: Record<string, string> = {
  subscription_created: "Subscription Created (plan_enrollment)",
  trial_started: "Trial Started (plan_enrollment)",
  registration_completed: "Registration Completed (customer_action)",
  order_created: "Order Created (contents, dengan nominal)",
  off: "Tidak dikirim",
};

const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "-");

/**
 * Platform Admin › ChatGPT Ads (lib/analytics/chatgpt-ads.ts): pixel oaiq di nexbill.id dan
 * Conversions API dari server. Kunci API hanya lewat env OPENAI_ADS_CAPI_KEY (Vercel).
 */
export default function PlatformChatgptAdsPage() {
  const [data, setData] = useState<Payload | null>(null);
  const [draft, setDraft] = useState<ChatgptAdsSettings | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const apply = (p: Payload) => {
    setData(p);
    setDraft(p.settings);
  };
  useEffect(() => {
    fetch("/api/platform-admin/chatgpt-ads")
      .then(async (r) => (r.ok ? apply(await r.json()) : setMsg((await r.json().catch(() => ({}))).error ?? r.statusText)))
      .catch((e) => setMsg(String(e)));
  }, []);

  const call = async (method: "PUT" | "POST", body: unknown, done: (j: Payload & { result?: { ok: boolean; status?: number; error?: string } }) => string) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch("/api/platform-admin/chatgpt-ads", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return setMsg(j.error ?? r.statusText);
      apply(j);
      setMsg(done(j));
    } finally {
      setBusy(false);
    }
  };

  if (!data || !draft) return <p className="text-sm text-neutral-500">{msg ?? "Memuat..."}</p>;
  const set = (patch: Partial<ChatgptAdsSettings>) => setDraft({ ...draft, ...patch });
  const st = data.status;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">ChatGPT Ads</h1>
        <p className="text-sm text-neutral-400">
          Pixel OpenAI Ads Manager di nexbill.id (halaman pemasaran, Daftar, Tagihan — hanya setelah pengunjung menyetujui cookie) dan konversi dari server lewat Conversions API. Konversi dari browser dan server memakai ID yang sama, jadi tidak terhitung dua kali.
        </p>
      </div>

      <Card className="space-y-3 text-sm">
        <h2 className="font-medium">Pixel (browser)</h2>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={draft.pixelEnabled} onChange={(e) => set({ pixelEnabled: e.target.checked })} />
          Pasang pixel di nexbill.id
        </label>
        <label className="block">
          <span className="text-xs text-neutral-400">Pixel ID (Ads Manager › Conversions › Data Source)</span>
          <input className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 font-mono text-xs" value={draft.pixelId} onChange={(e) => set({ pixelId: e.target.value.trim() })} />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={draft.debug} onChange={(e) => set({ debug: e.target.checked })} />
          Mode debug (log di konsol browser — matikan setelah dicek di &quot;View event stream&quot;)
        </label>
      </Card>

      <Card className="space-y-3 text-sm">
        <h2 className="font-medium">Konversi</h2>
        <label className="block">
          <span className="text-xs text-neutral-400">Saat outlet baru mendaftar (trial 30 hari)</span>
          <select className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2" value={draft.signupEvent} onChange={(e) => set({ signupEvent: e.target.value as SignupEvent })}>
            {SIGNUP_EVENTS.map((v) => (
              <option key={v} value={v}>
                {EVENT_LABEL[v]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-xs text-neutral-400">Saat tagihan langganan lunas</span>
          <select className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2" value={draft.paidEvent} onChange={(e) => set({ paidEvent: e.target.value as PaidEvent })}>
            {PAID_EVENTS.map((v) => (
              <option key={v} value={v}>
                {EVENT_LABEL[v]}
              </option>
            ))}
          </select>
        </label>
        <p className="text-xs text-neutral-500">Nama event harus sama dengan conversion event yang dibuat di Ads Manager (saat ini: Subscription Created). Event lain perlu dibuat dulu di Ads Manager.</p>
      </Card>

      <Card className="space-y-3 text-sm">
        <h2 className="font-medium">Conversions API (server)</h2>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={draft.capiEnabled} onChange={(e) => set({ capiEnabled: e.target.checked })} />
          Kirim konversi dari server
        </label>
        <p className={data.capiKeyConfigured ? "text-emerald-300" : "text-amber-300"}>
          Kunci API: {data.capiKeyConfigured ? "terpasang (env OPENAI_ADS_CAPI_KEY)" : "belum terpasang — isi env OPENAI_ADS_CAPI_KEY di Vercel lalu redeploy. Kunci tidak pernah disimpan di halaman ini."}
        </p>
        <div className="rounded-lg border border-neutral-800 bg-black/30 p-2 text-xs text-neutral-300">
          <div>Terkirim: {st.sent} · Gagal: {st.failed}</div>
          <div>
            Terakhir: {fmt(st.lastAt)} {st.lastEventType ? `· ${st.lastEventType}` : ""} {st.lastOk === undefined ? "" : st.lastOk ? "· berhasil" : `· GAGAL${st.lastStatus ? ` (${st.lastStatus})` : ""}`}
          </div>
          {st.lastError && <div className="text-red-300">{st.lastError}</div>}
        </div>
        <Button
          variant="secondary"
          className="text-xs"
          disabled={busy || !data.capiKeyConfigured}
          onClick={() => call("POST", { action: "test" }, (j) => (j.result?.ok ? "Event uji diterima OpenAI (validate_only — tidak dihitung sebagai konversi)." : `Event uji ditolak: ${j.result?.error ?? j.result?.status ?? "?"}`))}
        >
          Kirim event uji
        </Button>
      </Card>

      <div className="flex items-center gap-3">
        <Button disabled={busy} onClick={() => call("PUT", draft, () => "Tersimpan. Situs memakai pengaturan baru dalam ±5 menit.")}>
          Simpan
        </Button>
        {draft.updatedAt && <span className="text-xs text-neutral-500">Terakhir diubah {fmt(draft.updatedAt)} oleh {draft.updatedBy}</span>}
      </div>
      {msg && <p className="text-sm text-neutral-300">{msg}</p>}
    </div>
  );
}
