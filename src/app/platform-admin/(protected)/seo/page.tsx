"use client";
import { useState } from "react";
import { OverviewTab } from "@/components/platform-admin/seo/OverviewTab";
import { KeywordsTab } from "@/components/platform-admin/seo/KeywordsTab";
import { ContentsTab } from "@/components/platform-admin/seo/ContentsTab";
import { DistributionTab, MonitoringTab, OutreachTab, SettingsTab } from "@/components/platform-admin/seo/OtherTabs";

/**
 * Platform Admin › AI SEO Automation: riset keyword → konten AI (artikel + sosial + YouTube) →
 * review & terbit → distribusi lewat n8n → outreach backlink → monitoring posisi & audit situs.
 * Data: tabel seo_* (migrasi 0042). Logika: src/lib/seo/*.
 */
const TABS = [
  ["overview", "Ringkasan"],
  ["keywords", "Keyword"],
  ["contents", "Konten"],
  ["distribution", "Distribusi"],
  ["outreach", "Backlink Outreach"],
  ["monitoring", "Monitoring"],
  ["settings", "Pengaturan"],
] as const;

export default function PlatformSeoPage() {
  const [tab, setTab] = useState<string>("overview");
  const [openContent, setOpenContent] = useState<string | null>(null);
  return (
    <div className="space-y-5">
      <div>
        <h1 className="gm-heading text-2xl font-bold">AI SEO Automation</h1>
        <p className="text-sm text-neutral-500">Riset keyword, konten AI (website, media sosial, YouTube), optimasi, backlink outreach, dan monitoring — semua konten wajib disetujui sebelum tayang.</p>
      </div>
      <div className="flex flex-wrap gap-1 border-b border-white/10">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={`px-3 py-2 text-sm ${tab === k ? "border-b-2 border-cyan-400 text-cyan-200" : "text-neutral-400 hover:text-neutral-200"}`}>
            {label}
          </button>
        ))}
      </div>
      {tab === "overview" && <OverviewTab onGo={setTab} />}
      {tab === "keywords" && (
        <KeywordsTab
          onOpenContent={(id) => {
            setOpenContent(id);
            setTab("contents");
          }}
        />
      )}
      {tab === "contents" && <ContentsTab openId={openContent} setOpenId={setOpenContent} />}
      {tab === "distribution" && <DistributionTab />}
      {tab === "outreach" && <OutreachTab />}
      {tab === "monitoring" && <MonitoringTab />}
      {tab === "settings" && <SettingsTab />}
    </div>
  );
}
