-- Indeks audit_logs (2026-12-29). Tabel ini hanya punya primary key, sehingga Growth Center, Google Ads
-- (Konversi), notifikasi, dan jejak audit outlet memindai SELURUH isinya setiap kali dibuka.
-- Aman dijalankan ulang; tidak mengubah data. Jalankan di Supabase › SQL Editor (saat outlet sepi:
-- penulisan audit log menunggu beberapa detik selama indeks dibuat).
CREATE INDEX IF NOT EXISTS audit_logs_marketing_idx ON audit_logs (action, created_at) WHERE entity_type = 'marketing';
CREATE INDEX IF NOT EXISTS audit_logs_outlet_created_idx ON audit_logs (outlet_id, created_at);
