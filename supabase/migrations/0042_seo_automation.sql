-- Modul AI SEO Automation di Platform Admin (2026-12-08).
--  - seo_keywords     : keyword hasil riset (impor Google Ads/Search Console, manual, saran AI) + klaster, niat, prioritas.
--  - seo_contents     : draf & konten terbit (artikel website + paket media sosial + paket YouTube) — WAJIB disetujui admin.
--  - seo_distribution : antrean posting per kanal (website, instagram, facebook, tiktok, youtube, x) — diambil n8n di VPS.
--  - seo_outreach     : pipeline backlink outreach (ide → draf pitch → terkirim → dapat backlink). Tidak pernah dikirim otomatis.
--  - seo_metrics      : riwayat posisi/klik/tayangan per keyword (impor CSV Search Console/Ads atau dikirim n8n).
--
-- Hanya tabel BARU. Tipe kolom mengikuti konvensi proyek: id text, waktu text (ISO 8601), JSON disimpan sebagai text.
-- JALANKAN MANUAL di Supabase SQL Editor. AMAN DIJALANKAN ULANG (IF NOT EXISTS).

BEGIN;

CREATE TABLE IF NOT EXISTS seo_keywords (
  id            text PRIMARY KEY,
  keyword       text NOT NULL,
  normalized    text NOT NULL,                      -- huruf kecil, spasi dirapikan (kunci unik)
  cluster       text,                               -- mis. "usaha rental ps", "billing"
  intent        text NOT NULL DEFAULT 'informational', -- informational | commercial | transactional | navigational
  source        text NOT NULL DEFAULT 'manual',     -- ads | gsc | manual | ai
  impressions   integer NOT NULL DEFAULT 0,
  clicks        integer NOT NULL DEFAULT 0,
  priority      integer NOT NULL DEFAULT 0,          -- 0–100, dihitung lib/seo/rules.ts
  status        text NOT NULL DEFAULT 'new',         -- new | planned | content | ignored
  target_url    text,                                -- halaman yang ditargetkan (lama atau artikel baru)
  notes         text,
  created_at    text NOT NULL,
  updated_at    text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS seo_keywords_normalized_idx ON seo_keywords (normalized);
CREATE INDEX IF NOT EXISTS seo_keywords_status_idx ON seo_keywords (status, priority);

CREATE TABLE IF NOT EXISTS seo_contents (
  id               text PRIMARY KEY,
  keyword_id       text REFERENCES seo_keywords(id) ON DELETE SET NULL,
  lang             text NOT NULL DEFAULT 'id',
  title            text NOT NULL,
  slug             text NOT NULL,
  meta_title       text,
  meta_description text,
  body_md          text NOT NULL DEFAULT '',        -- isi artikel (markdown terbatas, dirender aman di /artikel/[slug])
  faq_json         text,                            -- [{ q, a }]
  social_json      text,                            -- { instagram, facebook, tiktok, x, hashtags[] }
  youtube_json     text,                            -- { title, description, tags[], shortScript, longOutline[], thumbnailText }
  seo_score        integer NOT NULL DEFAULT 0,
  seo_issues_json  text,                            -- [{ level, message }]
  status           text NOT NULL DEFAULT 'draft',   -- draft | approved | published | archived
  approved_by      text,
  published_at     text,
  created_at       text NOT NULL,
  updated_at       text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS seo_contents_slug_idx ON seo_contents (lang, slug);
CREATE INDEX IF NOT EXISTS seo_contents_status_idx ON seo_contents (status, updated_at);

CREATE TABLE IF NOT EXISTS seo_distribution (
  id            text PRIMARY KEY,
  content_id    text NOT NULL REFERENCES seo_contents(id) ON DELETE CASCADE,
  channel       text NOT NULL,                      -- website | instagram | facebook | tiktok | youtube | x
  status        text NOT NULL DEFAULT 'queued',     -- queued | sent | posted | failed | skipped
  scheduled_at  text,                               -- kapan boleh diposting (null = segera)
  payload_json  text,
  external_url  text,
  error         text,
  attempts      integer NOT NULL DEFAULT 0,
  created_at    text NOT NULL,
  updated_at    text NOT NULL
);
CREATE INDEX IF NOT EXISTS seo_distribution_queue_idx ON seo_distribution (status, scheduled_at);
CREATE INDEX IF NOT EXISTS seo_distribution_content_idx ON seo_distribution (content_id);

CREATE TABLE IF NOT EXISTS seo_outreach (
  id            text PRIMARY KEY,
  target_name   text NOT NULL,                      -- nama situs/komunitas/channel
  target_url    text,
  contact       text,
  kind          text NOT NULL DEFAULT 'community',  -- guest_post | directory | community | partner | media | youtube
  status        text NOT NULL DEFAULT 'idea',       -- idea | drafted | sent | replied | won | lost
  pitch_subject text,
  pitch_body    text,
  content_id    text REFERENCES seo_contents(id) ON DELETE SET NULL,
  backlink_url  text,
  notes         text,
  created_at    text NOT NULL,
  updated_at    text NOT NULL
);
CREATE INDEX IF NOT EXISTS seo_outreach_status_idx ON seo_outreach (status, updated_at);

CREATE TABLE IF NOT EXISTS seo_metrics (
  id            text PRIMARY KEY,
  keyword_id    text REFERENCES seo_keywords(id) ON DELETE CASCADE,
  query         text NOT NULL,
  date          text NOT NULL,                      -- YYYY-MM-DD (akhir periode laporan)
  source        text NOT NULL DEFAULT 'gsc',        -- gsc | ads | manual
  position      real,
  impressions   integer NOT NULL DEFAULT 0,
  clicks        integer NOT NULL DEFAULT 0,
  page          text,
  created_at    text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS seo_metrics_unique_idx ON seo_metrics (query, date, source);
CREATE INDEX IF NOT EXISTS seo_metrics_keyword_idx ON seo_metrics (keyword_id, date);

-- Data internal NEXBILL: RLS aktif TANPA policy (sama seperti platform_leads & ai_conversations).
ALTER TABLE public.seo_keywords ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seo_keywords FORCE ROW LEVEL SECURITY;
ALTER TABLE public.seo_contents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seo_contents FORCE ROW LEVEL SECURITY;
ALTER TABLE public.seo_distribution ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seo_distribution FORCE ROW LEVEL SECURITY;
ALTER TABLE public.seo_outreach ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seo_outreach FORCE ROW LEVEL SECURITY;
ALTER TABLE public.seo_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seo_metrics FORCE ROW LEVEL SECURITY;

COMMIT;
