# NEXBILL — catatan kerja untuk Claude

## Setiap kali ada fitur baru atau fitur pindah paket

1. **Aturan paket** — fitur yang dikunci per paket: tambah/ubah `PlanFeature` dan `STARTER_FEATURES` di `src/lib/subscription/pricing.ts` (+ `featureForApiRequest` / `featureForDashboardPath`).
2. **Tabel "Bandingkan paket" di nexbill.id (#harga)** — tambah barisnya di `src/lib/subscription/plan-matrix.ts` (6 bahasa: id, en, ms, th, vi, fil). Fitur di semua paket → `all: true`; fitur berpaket → `feature`. `plan-matrix.test.ts` gagal kalau ada `PlanFeature` tanpa baris. Hanya fitur yang benar-benar sudah ada.
3. **Katalog fitur** — `public/downloads/katalog-fitur-nexbill.html` bila fiturnya layak dipasarkan.
4. **Dokumen "Analisa SWOT & Strategi Kompetitif NEXBILL"** (Claude Docs, https://claude.ai/artifact/7DL96WK85QSFZG4JFtgZsX) — perbarui baris NEXBILL di Matriks fitur, perbandingan KULA POS, dan SWOT bila fitur itu mengubah posisi terhadap pesaing.

## Artikel SEO (menu Artikel nexbill.id)

- Artikel statis Indonesia: `src/lib/articles/content/*.ts` (markdown terbatas, termasuk tabel), topik di `topics.ts`; hub `/artikel`, topik `/artikel/topik/<slug>`, artikel `/artikel/<slug>` (statis menang atas artikel AI SEO dengan slug sama). `articles.test.ts` mengecek panjang, tautan internal, dan larangan menyebut pesaing. Klaim produk hanya dari `lib/seo/facts.ts`.

## Aturan tetap

- Pemilik repo yang `git push`; commit tanpa file yang hanya berubah CRLF: `scripts/audit-duplicate-journals.ts`, `src/lib/accounting/{coa-data,coa,expense,journal}.ts`, `src/lib/ppob/engine.ts`.
- Migrasi SQL di `supabase/migrations/` dijalankan manual di Supabase — hindari migrasi baru bila bisa.
- Materi publik tidak menyerang/menyebut pesaing; klaim harus bisa dibuktikan.
- UI dashboard: semua teks lewat `t()` + kamus 6 bahasa (`src/lib/i18n/dict-*.ts`); dicek `hardcoded-text.test.ts`.
- NexbillAgent berubah (`../nexbill-agent-dist/index.js`, juga salinan Termux `public/downloads/nexbill-agent/android/index.js`): naikkan `AGENT_VERSION` + `package.json`, jalankan `npm run selftest`, lalu `AGENT_SRC=../nexbill-agent-dist/index.js bash scripts/build-agent-exe.sh` — menghasilkan `public/downloads/nexbill-agent/NexbillAgent-<versi>.zip` + `latest-download.json` sehingga tombol unduh di tab Panduan langsung menunjuk versi terbaru. Zip versi lama TIDAK dihapus (menu Downloads menampilkan semua versi). Sejak v1.8 (TV VIDAA/Coocaa): sertifikat klien VIDAA (`client.pem` + `client.key`) ditaruh pemilik di `../nexbill-agent-dist/vidaa/` sebelum build — skrip menanamnya ke .exe; tanpa itu hanya firmware VIDAA lama yang tersambung. Perubahan `src/lib/relay/capabilities.ts` (jenis TV/kemampuan baru) baru berlaku setelah relay hub di-deploy ulang oleh pemilik.
- Berkas apa pun di `public/downloads/` (panduan, APK NEXBILL TV, agent, driver) tampil di menu **Downloads** dashboard lewat `public/downloads/manifest.json`. Setelah menambah/mengganti berkas: `npm run downloads:manifest` (otomatis dari `build-agent-exe.sh` dan `android-tv/build.ps1 -Step publish`). `src/lib/downloads/manifest.test.ts` gagal bila ada berkas yang belum tercatat.
- Mode Penghubung TV (HP Android tanpa Termux) ada di `android-agent/` (Java, versi agent di `AgentState.AGENT_VERSION`). `bubblewrap update` menimpa `android/`, jadi kode native TIDAK ditaruh di `android/app/` — `android/build.ps1` menjalankan `android-agent/apply.ps1` sebelum build. Tes inti: `bash android-agent/test/run-tests.sh`. Logika perintah TV harus tetap sejalan dengan `nexbill-agent-dist/index.js` (buildCommandPlan dkk.).
- Selisih stok (stock opname & Penyesuaian Barang): kurang MAUPUN lebih tetap ke Koreksi Persediaan ekuitas (`opname_correction`, bawaan 3400) — keputusan pemilik 2026-12-15: JANGAN dijadikan beban Laba Rugi. Di Neraca, saldo 3400 yang MINUS disajikan di dalam Modal Pemilik 3110 (`lib/accounting/balance-sheet-presentation.ts`; buku besar/Neraca Saldo tetap 3400). Jurnal persediaan tidak boleh dihapus dari rincian Neraca kecuali ganda (stok harus ikut lewat Kartu Stok). Yang BUKAN selisih fisik — HPP order lunas yang kurang dicatat (terjual saat stok minus/sebelum ada harga modal, harga faktur dikoreksi sesudah terjual) — dipindah ke HPP pada bulan penjualannya lewat Audit › "Lacak saldo Koreksi Persediaan" (`lib/accounting/audit/inventory-trace.ts`, jurnal manual `KOREKSI-HPP-YYYY-MM`) — keputusan pemilik 2026-12-20.
