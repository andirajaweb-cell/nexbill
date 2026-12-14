"use client";
import { useEffect, useMemo, useState } from "react";
import { Download, ExternalLink, ChevronDown, ChevronUp } from "lucide-react";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { DATE_LOCALE, useDashboardLang } from "@/lib/i18n/dashboard-lang";
import "@/lib/i18n/dict-downloads";
import {
  MANIFEST_URL,
  formatBytes,
  groupDownloads,
  guideSlug,
  type DownloadEntry,
  type DownloadManifest,
  type DownloadTool,
  type DownloadVersionGroup,
} from "@/lib/downloads/catalog";

type T = (key: string, fallback: string) => string;

function toolText(tool: DownloadTool, t: T): { name: string; desc: string } {
  switch (tool) {
    case "nexbill-tv":
      return {
        name: t("downloads.tool.nexbill-tv.name", "NEXBILL TV (Android TV)"),
        desc: t("downloads.tool.nexbill-tv.desc", "Aplikasi di Android TV: timer, kunci layar saat waktu habis, dan panel kasir dengan PIN staf. Di TV, cukup pasang lewat aplikasi Downloader dengan alamat nexbill.id/tvapk."),
      };
    case "nexbill-agent":
      return {
        name: t("downloads.tool.nexbill-agent.name", "NexbillAgent (Windows)"),
        desc: t("downloads.tool.nexbill-agent.desc", "Program di PC kasir untuk menyalakan/mematikan TV otomatis, termasuk Kontrol Lokal saat internet putus. Versi 1.0–1.4 masih bernama NexbillRelay."),
      };
    case "guides":
      return {
        name: t("downloads.tool.guides.name", "Panduan"),
        desc: t("downloads.tool.guides.desc", "Panduan langkah demi langkah — buka di browser, cetak, atau simpan sebagai PDF."),
      };
    default:
      return {
        name: t("downloads.tool.ps3-driver.name", "Driver Stik PS3 (Windows)"),
        desc: t("downloads.tool.ps3-driver.desc", "DsHidMini dari Nefarius — agar stik PS3 terbaca di PC Windows."),
      };
  }
}

/** Nama panduan; panduan baru tanpa terjemahan memakai nama berkasnya. */
function guideName(path: string, t: T): string {
  const slug = guideSlug(path);
  switch (slug) {
    case "panduan-nexbillagent":
      return t("downloads.guide.panduan-nexbillagent", "Panduan NexbillAgent (Windows)");
    case "panduan-android":
      return t("downloads.guide.panduan-android", "Panduan Agent di HP Android (Termux)");
    case "panduan-nexbill-tv":
      return t("downloads.guide.panduan-nexbill-tv", "Panduan NEXBILL TV");
    case "panduan-kontrol-perangkat":
      return t("downloads.guide.panduan-kontrol-perangkat", "Panduan Kontrol Perangkat");
    case "katalog-fitur-nexbill":
      return t("downloads.guide.katalog-fitur-nexbill", "Katalog Fitur NEXBILL");
    default: {
      const words = slug.replace(/[-_]+/g, " ").trim();
      return words.charAt(0).toUpperCase() + words.slice(1);
    }
  }
}

const isHtml = (f: DownloadEntry) => /\.html?$/i.test(f.path);
const fileName = (f: DownloadEntry) => f.path.split("/").pop() ?? f.path;

export default function DownloadsPage() {
  const { t, lang } = useDashboardLang();
  const locale = DATE_LOCALE[lang] ?? "id-ID";
  const [files, setFiles] = useState<DownloadEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [openOlder, setOpenOlder] = useState<Partial<Record<DownloadTool, boolean>>>({});

  useEffect(() => {
    let alive = true;
    fetch(MANIFEST_URL, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<DownloadManifest>) : Promise.reject(new Error(String(r.status)))))
      .then((m) => alive && setFiles(Array.isArray(m.files) ? m.files : []))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  const groups = useMemo(() => groupDownloads(files ?? []), [files]);
  const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
  const href = (f: DownloadEntry) => (isHtml(f) ? `${f.path}?lang=${lang}` : f.path);

  const fileButton = (f: DownloadEntry, primary: boolean) => (
    <a
      key={f.path}
      href={href(f)}
      {...(isHtml(f) ? { target: "_blank", rel: "noopener noreferrer" } : { download: fileName(f) })}
      title={t("downloads.shaTitle", "SHA-256 untuk memastikan berkas utuh: {sha}").replace("{sha}", f.sha256)}
      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
        primary ? "bg-cyan-500/90 text-neutral-950 hover:bg-cyan-400" : "border border-neutral-700 text-neutral-200 hover:bg-white/5"
      }`}
    >
      {isHtml(f) ? <ExternalLink size={13} /> : <Download size={13} />}
      {isHtml(f) ? t("downloads.open", "Buka") : t("downloads.download", "Unduh")}
      {f.variant ? ` · ${f.variant.toUpperCase()}` : ""}
    </a>
  );

  const versionRow = (tool: DownloadTool, v: DownloadVersionGroup, latest: boolean) => {
    const size = v.files.length === 1 ? formatBytes(v.files[0].size, locale) : `${formatBytes(Math.max(...v.files.map((f) => f.size)), locale)} / ${v.files.length}×`;
    return (
      <div key={`${tool}:${v.version ?? v.files[0].path}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-neutral-800/80 py-2.5 first:border-t-0">
        <div className="min-w-[180px] flex-1">
          <div className="flex items-center gap-2 text-sm font-medium text-neutral-100">
            {tool === "guides" ? guideName(v.files[0].path, t) : t("downloads.version", "Versi {v}").replace("{v}", v.version ?? "-")}
            {latest && tool !== "guides" && <Badge status="success">{t("downloads.latest", "Terbaru")}</Badge>}
          </div>
          <div className="mt-0.5 text-[11px] text-neutral-500">
            {(tool === "guides" ? t("downloads.updated", "Diperbarui {date}") : t("downloads.uploaded", "Diunggah {date}")).replace("{date}", fmtDate(v.uploadedAt))}
            {" · "}
            {size}
            {" · "}
            <span className="font-mono">{v.files.length === 1 ? fileName(v.files[0]) : fileName(v.files[0]).replace(/-[a-z]{2,3}(\.\w+)$/i, "-*$1")}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">{v.files.map((f) => fileButton(f, latest))}</div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <PageHeader title={t("downloads.title", "Downloads")} subtitle={t("downloads.subtitle", "Panduan, aplikasi NEXBILL TV, dan NexbillAgent — semua versi sejak rilis pertama. Versi terbaru selalu di paling atas dan otomatis muncul di sini begitu dirilis.")} />
      {failed && <Card className="text-sm text-red-300">{t("downloads.error", "Daftar unduhan belum bisa dimuat. Periksa internet lalu muat ulang halaman.")}</Card>}
      {!failed && files === null && <p className="text-sm text-neutral-500">{t("downloads.loading", "Memuat daftar unduhan...")}</p>}
      {groups.map((g) => {
        const text = toolText(g.tool, t);
        const [latest, ...older] = g.versions;
        const showOlder = g.tool === "guides" || openOlder[g.tool];
        return (
          <Card key={g.tool} className="space-y-2">
            <div>
              <h2 className="text-base font-semibold text-neutral-100">{text.name}</h2>
              <p className="text-xs text-neutral-400">{text.desc}</p>
            </div>
            <div>
              {versionRow(g.tool, latest, true)}
              {showOlder && older.map((v) => versionRow(g.tool, v, g.tool === "guides"))}
            </div>
            {g.tool !== "guides" && older.length > 0 && (
              <div className="flex flex-wrap items-center gap-3 border-t border-neutral-800/80 pt-2">
                <button
                  className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:underline"
                  onClick={() => setOpenOlder((o) => ({ ...o, [g.tool]: !o[g.tool] }))}
                >
                  {showOlder ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  {showOlder ? t("downloads.hideOlder", "Sembunyikan versi sebelumnya") : t("downloads.showOlder", "Versi sebelumnya ({n})").replace("{n}", String(older.length))}
                </button>
                {showOlder && <span className="text-[11px] text-neutral-500">{t("downloads.oldNote", "Pakai versi terbaru kecuali diminta tim NEXBILL memasang versi tertentu.")}</span>}
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
