-- 0043_pc_rental_unit_kind.sql
--
-- APA: menambah dua kolom di rental_units untuk modul PC Gaming / Warnet (Fase 1).
--   unit_kind  : 'console' (bawaan, unit PlayStation/konsol seperti sekarang) atau 'pc' (seat PC gaming/warnet).
--   pc_spec    : spesifikasi PC yang ditampilkan ke pelanggan (CPU/GPU/RAM, dll) — hanya untuk unit PC, boleh kosong.
--
-- KENAPA: modul PC Gaming memakai mesin billing/sesi rental yang SAMA (rental_units + rental_sessions),
--   dibedakan hanya oleh unit_kind. Papan /dashboard/rental menampilkan unit console, papan baru
--   /dashboard/rentalPC menampilkan unit pc. Booking, F&B, member, laporan tetap ikut otomatis karena
--   semuanya berbasis rental_units/rental_sessions.
--
-- KAPAN: JALANKAN DI SUPABASE SEBELUM deploy kode yang memakainya ke Vercel.
-- AMAN DIJALANKAN ULANG (ADD COLUMN IF NOT EXISTS). Default 'console' menjaga semua unit lama tetap di
-- papan Rental PS tanpa perubahan.

BEGIN;

ALTER TABLE rental_units ADD COLUMN IF NOT EXISTS unit_kind text NOT NULL DEFAULT 'console';  -- 'console' | 'pc'
ALTER TABLE rental_units ADD COLUMN IF NOT EXISTS pc_spec text;  -- nullable: spesifikasi PC untuk unit_kind='pc'

-- Perbaikan audit 2026-12-21: seat PC memakai console_type 'pc' (bukan 'ps4'), supaya tarif/promo/booking
-- PS4 tidak ikut berlaku di PC dan pendapatan PC tidak tercatat sebagai Rental PS4. Hanya mengubah unit PC
-- yang mungkin sudah terlanjur dibuat dengan nilai lama; aman dijalankan ulang.
UPDATE rental_units SET console_type = 'pc' WHERE unit_kind = 'pc' AND console_type <> 'pc';

-- Tarif PC (2026-12-21): zona seat (mis. 'Regular', 'VIP') untuk mengelompokkan & mengatur tarif sekaligus,
-- dan pembulatan billing PER SEAT (menit). NULL = ikut pembulatan outlet (outlets.billing_rounding_minutes),
-- jadi semua unit lama tidak berubah. Dipakai seat PC, tapi berlaku untuk unit jenis apa pun.
ALTER TABLE rental_units ADD COLUMN IF NOT EXISTS zone text;
ALTER TABLE rental_units ADD COLUMN IF NOT EXISTS billing_rounding_minutes integer;

COMMIT;

-- Verifikasi (opsional):
-- SELECT unit_kind, count(*) FROM rental_units GROUP BY unit_kind;
-- SELECT name, zone, billing_rounding_minutes FROM rental_units WHERE unit_kind = 'pc';
