"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { clsx } from "clsx";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { fetchJsonObject } from "@/lib/api/fetch-json";
import { MAX_SALES_ANSWER_CHARS, MAX_SALES_ANSWERS_IN_PROMPT } from "@/lib/leads/answer-bank-rules";
import { showAlert, showConfirm } from "@/lib/ui/dialog";

interface GapRow {
  id: string;
  leadName: string;
  city: string | null;
  question: string;
  createdAt: string;
}

interface GapGroup {
  key: string;
  question: string;
  ids: string[];
  latestAt: string;
  leads: { leadName: string; city: string | null }[];
}

interface Answer {
  id: string;
  question: string;
  answer: string;
  isActive: boolean;
  createdBy: string | null;
  updatedAt: string;
}

interface Draft {
  /** Diisi saat mengubah jawaban yang sudah ada. */
  answerId?: string;
  question: string;
  answer: string;
  gapKeys: string[];
}

const API = "/api/platform-admin/leads/knowledge-gaps";
const inputCls = "w-full rounded-lg bg-neutral-900 border border-neutral-700 px-3 py-2 text-sm text-neutral-100";
const fmt = (iso: string) => new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });

/** Gabung pertanyaan yang sama jadi satu baris; yang paling sering ditanya di atas. */
function groupGaps(rows: GapRow[]): GapGroup[] {
  const map = new Map<string, GapGroup>();
  for (const r of rows) {
    const key = r.question.trim().toLowerCase();
    const g = map.get(key) ?? { key, question: r.question, ids: [], latestAt: r.createdAt, leads: [] };
    g.ids.push(r.id);
    if (r.createdAt > g.latestAt) g.latestAt = r.createdAt;
    if (!g.leads.some((l) => l.leadName === r.leadName)) g.leads.push({ leadName: r.leadName, city: r.city });
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => b.ids.length - a.ids.length || (a.latestAt < b.latestAt ? 1 : -1));
}

async function send(url: string, method: string, body?: unknown): Promise<boolean> {
  try {
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    if (res.ok) return true;
    const d = await res.json().catch(() => ({}));
    await showAlert(d.error ?? `Gagal (${res.status}).`);
  } catch {
    await showAlert("Gagal terhubung ke server.");
  }
  return false;
}

/** Knowledge Gap → Answer Bank: admin menjawab sekali, bot marketing WhatsApp langsung memakainya. */
export default function KnowledgeGapsPage() {
  const [data, setData] = useState<{ items: GapRow[]; answers: Answer[] } | null>(null);
  const [tab, setTab] = useState<"gaps" | "answers">("gaps");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const d = await fetchJsonObject<{ items?: GapRow[]; answers?: Answer[] }>(API);
    setData({ items: d?.items ?? [], answers: d?.answers ?? [] });
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const groups = useMemo(() => groupGaps(data?.items ?? []), [data]);
  const answers = data?.answers ?? [];
  const activeCount = answers.filter((a) => a.isActive).length;
  const idsOf = (keys: string[]) => groups.filter((g) => keys.includes(g.key)).flatMap((g) => g.ids);

  const run = async (fn: () => Promise<boolean>, after?: () => void) => {
    setBusy(true);
    try {
      if (await fn()) {
        after?.();
        await load();
      }
    } finally {
      setBusy(false);
    }
  };

  const toggle = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const answerGap = (g: GapGroup) => setDraft({ question: g.question, answer: "", gapKeys: [...new Set([g.key, ...selected])] });

  const save = () => {
    if (!draft) return;
    const { answerId, question, answer, gapKeys } = draft;
    void run(
      () => (answerId ? send(`${API}/answers/${answerId}`, "PATCH", { question, answer }) : send(API, "POST", { question, answer, activityIds: idsOf(gapKeys) })),
      () => {
        setDraft(null);
        setSelected(new Set());
      }
    );
  };

  const ignore = async (g: GapGroup) => {
    if (await showConfirm(`Abaikan pertanyaan ini?\n\n"${g.question}"\n\nBila ditanya lagi dan bot belum bisa menjawab, pertanyaannya akan muncul kembali.`)) void run(() => send(API, "PATCH", { activityIds: g.ids }));
  };
  const remove = async (a: Answer) => {
    if (await showConfirm(`Hapus jawaban ini? Bot tidak akan memakainya lagi.\n\n"${a.question}"`)) void run(() => send(`${API}/answers/${a.id}`, "DELETE"));
  };

  const editor = draft && (
    <Card className="space-y-3 border-cyan-400/30">
      <div className="text-sm font-medium text-neutral-100">{draft.answerId ? "Ubah jawaban" : draft.gapKeys.length ? `Jawab ${draft.gapKeys.length} pertanyaan` : "Tambah jawaban"}</div>
      {draft.gapKeys.length > 1 && (
        <ul className="list-disc pl-5 text-xs text-neutral-400">
          {groups.filter((g) => draft.gapKeys.includes(g.key)).map((g) => <li key={g.key}>{g.question}</li>)}
        </ul>
      )}
      <label className="block space-y-1">
        <span className="text-xs text-neutral-400">Pertanyaan (tulis umum, tanpa nama prospek)</span>
        <input className={inputCls} value={draft.question} maxLength={300} onChange={(e) => setDraft({ ...draft, question: e.target.value })} />
      </label>
      <label className="block space-y-1">
        <span className="text-xs text-neutral-400">Jawaban resmi. Tulis hanya yang benar-benar tersedia — bot akan menyampaikannya sebagai fakta.</span>
        <textarea className={clsx(inputCls, "min-h-[110px]")} value={draft.answer} maxLength={MAX_SALES_ANSWER_CHARS} onChange={(e) => setDraft({ ...draft, answer: e.target.value })} />
        <span className="text-[11px] text-neutral-500">{draft.answer.length}/{MAX_SALES_ANSWER_CHARS}</span>
      </label>
      <div className="flex gap-2">
        <Button onClick={save} disabled={busy || draft.question.trim().length < 5 || draft.answer.trim().length < 5}>{busy ? "Menyimpan…" : "Simpan & pakai di bot"}</Button>
        <Button variant="ghost" onClick={() => setDraft(null)} disabled={busy}>Batal</Button>
      </div>
    </Card>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="gm-display text-2xl font-bold gm-gradient-title">Knowledge Gap (Bot)</h1>
          <p className="text-sm text-neutral-400 max-w-3xl mt-1">
            Pertanyaan prospek yang belum bisa dijawab bot marketing. Jawab sekali di sini, dan bot WhatsApp memakainya dalam ±2 menit tanpa deploy. Harga dan fitur tetap mengikuti data paket.
          </p>
        </div>
        <Button variant="ghost" className="text-xs" onClick={() => void load()}>Muat ulang</Button>
      </div>

      <div className="flex gap-1 border-b border-neutral-800">
        {([["gaps", `Belum terjawab (${data ? groups.length : "…"})`], ["answers", `Answer Bank (${data ? activeCount : "…"} aktif)`]] as const).map(([k, label]) => (
          <button key={k} type="button" onClick={() => { setTab(k); setDraft(null); }} className={clsx("px-3 py-2 text-sm", tab === k ? "border-b-2 border-cyan-400 text-cyan-200" : "text-neutral-400 hover:text-neutral-200")}>{label}</button>
        ))}
        {tab === "answers" && <Button variant="secondary" className="ml-auto mb-1 text-xs" onClick={() => setDraft({ question: "", answer: "", gapKeys: [] })}>Tambah jawaban</Button>}
      </div>

      {editor}
      {activeCount > MAX_SALES_ANSWERS_IN_PROMPT && <p className="text-xs text-amber-300">Bot hanya memakai {MAX_SALES_ANSWERS_IN_PROMPT} jawaban aktif yang terakhir diubah. Gabungkan atau matikan jawaban yang jarang dipakai.</p>}

      <Card>
        {!data ? (
          <div className="text-sm text-neutral-500 py-6 text-center">Memuat…</div>
        ) : tab === "gaps" ? (
          groups.length === 0 ? (
            <div className="text-sm text-neutral-500 py-6 text-center">Tidak ada pertanyaan yang belum terjawab.</div>
          ) : (
            <ul className="divide-y divide-neutral-900">
              {selected.size > 1 && <li className="pb-2 text-xs text-cyan-300">{selected.size} pertanyaan dipilih. Tekan Jawab di salah satunya untuk menjawab semuanya sekaligus.</li>}
              {groups.map((g) => (
                <li key={g.key} className="flex flex-wrap items-start gap-3 py-3">
                  <input type="checkbox" className="mt-1" checked={selected.has(g.key)} onChange={() => toggle(g.key)} aria-label={`Pilih: ${g.question}`} />
                  <div className="min-w-0 flex-1 basis-64">
                    <div className="text-sm text-neutral-100">{g.question}</div>
                    <div className="mt-1 text-[11px] text-neutral-500">{g.ids.length}× ditanya · terakhir {fmt(g.latestAt)}</div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {g.leads.slice(0, 6).map((l) => (
                        <Link key={l.leadName} href={`/platform-admin/leads?q=${encodeURIComponent(l.leadName)}`} className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-neutral-300 hover:text-cyan-300">
                          {l.leadName}{l.city ? ` · ${l.city}` : ""}
                        </Link>
                      ))}
                      {g.leads.length > 6 && <span className="self-center text-[11px] text-neutral-500">+{g.leads.length - 6} lead lain</span>}
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <Button variant="secondary" className="text-xs" disabled={busy} onClick={() => answerGap(g)}>Jawab</Button>
                    <Button variant="ghost" className="text-xs" disabled={busy} onClick={() => void ignore(g)}>Abaikan</Button>
                  </div>
                </li>
              ))}
            </ul>
          )
        ) : answers.length === 0 ? (
          <div className="text-sm text-neutral-500 py-6 text-center">Belum ada jawaban. Jawab pertanyaan di tab Belum terjawab, atau tekan Tambah jawaban.</div>
        ) : (
          <ul className="divide-y divide-neutral-900">
            {answers.map((a) => (
              <li key={a.id} className={clsx("flex flex-wrap items-start gap-3 py-3", !a.isActive && "opacity-50")}>
                <div className="min-w-0 flex-1 basis-64">
                  <div className="text-sm font-medium text-neutral-100">{a.question}</div>
                  <div className="mt-1 whitespace-pre-wrap text-sm text-neutral-300">{a.answer}</div>
                  <div className="mt-1 text-[11px] text-neutral-500">{a.isActive ? "Dipakai bot" : "Dimatikan"} · {a.createdBy ?? "—"} · {fmt(a.updatedAt)}</div>
                </div>
                <div className="flex gap-1">
                  <Button variant="ghost" className="text-xs" disabled={busy} onClick={() => setDraft({ answerId: a.id, question: a.question, answer: a.answer, gapKeys: [] })}>Ubah</Button>
                  <Button variant="ghost" className="text-xs" disabled={busy} onClick={() => void run(() => send(`${API}/answers/${a.id}`, "PATCH", { isActive: !a.isActive }))}>{a.isActive ? "Matikan" : "Aktifkan"}</Button>
                  <Button variant="ghost" className="text-xs text-rose-400" disabled={busy} onClick={() => void remove(a)}>Hapus</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
