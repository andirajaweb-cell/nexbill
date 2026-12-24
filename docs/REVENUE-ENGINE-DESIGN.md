# Rancangan Revenue Allocation Engine (NEXBILL)

Status: **RANCANGAN — belum dibangun.** Disusun 2026-12-24. Dokumen ini merancang satu mesin alokasi
pendapatan terpusat yang dipakai bersama oleh modul Rental, PC Gaming, POS/F&B, Home Rental, dan
Akuntansi, supaya angka di Pusat Transaksi, Laporan, Dashboard, dan Laba Rugi selalu konsisten dan
bisa direkonsiliasi.

---

## 1. Masalah yang diselesaikan

Aturan "kapan & berapa pendapatan diakui" saat ini **ditulis ulang di tiga tempat**:

| Tempat | File | Dipakai untuk |
|---|---|---|
| Jurnal Laba Rugi | `src/lib/accounting/postings.ts` (`postSalesJournal`, `postCrossDayRentalSplit`) | GL / Laba Rugi |
| Pusat Transaksi | `src/lib/reports/transactions.ts` (penyesuaian lintas hari `movedIn`/`movedOut`) | Kartu ringkasan & daftar transaksi |
| Laporan | `src/lib/reports/operational.ts` (`rentalRevenueByDay`, `computeSalesReport`, `computeRentalReport`, `dailyRecognizedRevenue`) | Laporan Penjualan/Rental/PC, tren, AI |

Ketiganya berbagi helper murni `src/lib/rental/day-split.ts`, tetapi logika pemakaiannya disalin
manual. Akibatnya mudah melenceng — persis bug 2026-12-24: tab **Penjualan** tidak membagi sesi
lintas tengah malam padahal Laba Rugi & Pusat Transaksi membaginya. Sudah ditambal, tetapi akar
masalahnya (tiga salinan) belum hilang.

**Tujuan:** satu sumber kebenaran. Satu fungsi mengubah transaksi menjadi **alokasi kanonik**, dan
semua konsumen membaca output yang sama. Menambah modul = mendaftarkan satu aturan, bukan menyalin
logika ke tiga tempat.

---

## 2. Konsep inti

Setiap transaksi (order/sesi/PPOB/home rental) diubah menjadi daftar **Allocation**. Dua basis selalu
dipisah, karena menjawab dua pertanyaan berbeda yang keduanya benar:

- **Akrual (pendapatan diakui)** — *kapan jasa dipakai*. Basis Laba Rugi, Laporan Pendapatan, Dashboard "pendapatan".
- **Kas (uang masuk)** — *kapan dibayar*. Basis kartu Cash/QRIS, Shift & Kas, "uang masuk".

Contoh sesi rental 23.00–01.00 dibayar tunai Rp22.000 saat selesai:

| Basis | 23 Des | 24 Des |
|---|---|---|
| Akrual (per menit) | Rp9.796 (80 mnt) | Rp12.204 (100 mnt) |
| Kas (tanggal bayar) | Rp0 | Rp22.000 |

Struk tetap SATU (di hari sesi selesai & dibayar). Yang dibagi hanya angkanya, bukan struknya.

---

## 3. Kontrak data (usulan)

```ts
// src/lib/revenue/types.ts (murni, tanpa DB)
export type RevenueBasis = "accrual" | "cash";
export type RevenueCategory =
  | "rental" | "rental_member" | "rental_pc" | "addon"
  | "fnb" | "product" | "ppob" | "home_rental"
  | "service_charge" | "tax" | "discount" | "other";

export interface Allocation {
  day: string;            // tanggal WIB "YYYY-MM-DD"
  basis: RevenueBasis;
  category: RevenueCategory;
  accountCode: string;    // kode COA (mis. 4190, 4210) — jembatan ke jurnal
  amount: number;         // rupiah (boleh negatif untuk diskon/retur)
}

// Satu aturan per modul: transaksi apa adanya → daftar alokasi.
export interface AllocationRule<T> {
  module: string;
  allocate(tx: T, ctx: AllocationContext): Allocation[];
}
```

`AllocationContext` membawa data pendukung yang sudah diambil (sesi, item, pembayaran, kalender tutup
buku) supaya aturannya tetap **murni & bisa diuji** tanpa menyentuh DB sendiri.

Lapisan:
1. **Aturan murni per modul** (`src/lib/revenue/rules/*.ts`) — diuji dengan fixture, nilai tetap.
2. **Engine sadar-DB** (`src/lib/revenue/engine.ts`) — ambil transaksi satu periode + konteksnya,
   jalankan aturannya, kembalikan `Allocation[]` atau agregat per hari/kategori/akun.

---

## 4. Aturan alokasi per modul

Semua memakai kalender WIB (`lib/rental/day-split.ts`: `splitIntervalByDay`, `allocateByDay`). Tanggal
dasar = Business Date order (`COALESCE(business_date, created_at)`).

| Modul | Akrual | Kas | Akun (bawaan) |
|---|---|---|---|
| **Rental PS/konsol** | Per menit ke tiap tanggal (sesi lintas tengah malam dibagi) | Penuh di tanggal bayar | 41xx (member 4180) |
| **PC Gaming** | Per menit (sama, `consoleType` "pc") | Penuh di tanggal bayar | 4190 |
| **Aksesori per jam (add-on)** | Per menit, ikut sesinya | Penuh di tanggal bayar | 4350 |
| **F&B** | Penuh di tanggal transaksi (instan) | Penuh di tanggal bayar | 42xx |
| **Produk / merchandise** | Penuh di tanggal transaksi | Penuh di tanggal bayar | 43xx |
| **PPOB** | Fee admin saja, penuh di tanggal transaksi (principal = titipan, bukan pendapatan) | Fee admin di tanggal transaksi | 44xx |
| **Home Rental (sewa dibawa pulang)** | Diakui saat **checkout** (penuh di tanggal ambil/nota) — keputusan 2026-12-24 | Penuh di tanggal bayar/DP | 48xx |
| **Bayar di muka (DP)** | Ditangguhkan → diakui saat sesi/pesanan dipakai | Kas masuk saat DP dibayar | 2131 Customer Deposit |
| **Saldo waktu member** | Ditangguhkan (2134) → diakui saat menit dipakai | Kas saat paket dibeli | 2134 Unearned Revenue → 4180 |
| **Service charge / pajak / diskon** | Penuh di Business Date (tidak dibagi per menit) | Ikut pembayaran | 46xx / 2xxx pajak / 49xx |

Aturan sederhana yang mudah dijelaskan ke merchant: **hanya yang dihitung per waktu (rental, PC,
aksesori per jam) yang dibagi lintas hari. Yang sekali beli (F&B, produk, PPOB) selalu utuh di hari
transaksinya.** DP & saldo member = kas dulu, pendapatan menyusul saat dipakai.

Lintas tengah malam (akrual): untuk tiap baris pendapatan per-waktu, `allocateByDay(amount,
splitIntervalByDay(startedAt, min(endedAt, businessDate)))`; tanggal sebelum hari selesai menerima
porsi menitnya, hari selesai menerima sisanya. Identik dengan `postCrossDayRentalSplit` hari ini —
yang memakai akun antara **1142 Other Receivable** (`rental_cross_day`) untuk memindah pendapatan ke
tanggal sebelumnya di GL.

---

## 5. Konsumen tunggal

Setelah engine jadi, semua ini membaca output yang sama (tidak ada lagi logika alokasi sendiri):

- **Jurnal penjualan** (`postings.ts`) — satu alokasi akrual = satu baris jurnal pendapatan per tanggal.
- **Pusat Transaksi** (`transactions.ts`) — kartu ringkasan: Akrual untuk Gross/Net/Rental; Kas untuk Cash/QRIS.
- **Laporan** (`operational.ts`) — Penjualan, Rental, PC Gaming, tren, AI Insights.
- **Dashboard Owner** — kartu per-sumber & "pendapatan hari ini".
- **Ekspor** XLSX/PDF laporan.

Karena sumbernya identik, **GL = Laporan = Transaksi menurut definisi**, bukan kebetulan. Rekonsiliasi
akuntansi jadi trivial.

---

## 6. Status kode sekarang vs target

**Sekarang:** helper murni `day-split.ts` ada; tiga konsumen memakainya dengan logika tersalin.
`operational.ts` sudah dipusatkan sebagian (`rentalRevenueByDay`, 2026-12-24).

**Target:** `src/lib/revenue/` memegang semua aturan + engine; `postings.ts`, `transactions.ts`,
`operational.ts` hanya memanggilnya.

---

## 7. Keputusan terbuka (perlu keputusan pemilik)

1. **Home Rental** — **DIPUTUSKAN 2026-12-24: pendapatan diakui saat checkout** (sekali, pada tanggal
   ambil/nota), bukan disebar sepanjang masa sewa. Konsisten dengan nota dan lebih mudah dibaca
   merchant. (Aturan akrual Home Rental = penuh di tanggal checkout; tidak dibagi per hari.)
2. **Denda/kerusakan Home Rental** (4890/4895) — diakui saat dikenakan (tanggal kejadian). Usulan: ya.
3. **Pembulatan** — sisa pembulatan per hari masuk tanggal terakhir (sudah jadi perilaku `allocateByDay`).
4. **Tampilan** — setelah engine jadi, lanjut ke perbaikan UI yang dibahas: label biru dua-porsi,
   kartu "Uang Masuk" vs "Pendapatan Diakui", porsi carry-in saat melihat "Kemarin".

---

## 8. Rencana migrasi bertahap (kode keuangan — wajib tidak mengubah angka)

| Fase | Isi | Hasil |
|---|---|---|
| **1 — Ekstrak + golden test** | Pindahkan aturan ke `src/lib/revenue/` (murni) + tes fixture yang mengunci angka (termasuk kasus 23.00–01.00, DP, F&B, PC). Belum mengubah konsumen. | Satu sumber aturan + jaring pengaman |
| **2 — Alihkan konsumen** | Arahkan `operational.ts` → `transactions.ts` → `postings.ts` ke engine, satu per satu, tiap langkah diverifikasi angkanya SAMA PERSIS dengan sekarang. | Tidak ada lagi logika tersalin |

**Status Fase 2 (2026-12-24):**
- ✅ **`operational.ts`** (Laporan Penjualan/Rental/tren/AI) — `rentalRevenueByDay` memakai `allocateTimeBased` dari engine. tsc + lint bersih, tes laporan & golden test lulus, angka tidak berubah.
- ✅ **`postings.ts`** (jurnal Laba Rugi) — `postCrossDayRentalSplit` memakai `allocateTimeBased`. Swap EKUIVALEN PERSIS (sama-sama `allocateByDay` di bawahnya), hari selesai tetap di jurnal utama, hanya tanggal sebelumnya yang dipindah. 201 tes (termasuk akuntansi) lulus, angka tidak berubah. Jadi **Laba Rugi = Laporan** memakai satu rumus engine.
- ⏳ **`transactions.ts`** (Pusat Transaksi) — SENGAJA belum diubah. Ringkasan lintas-harinya memakai **overlapShare (menit-eksak per periode)**, bukan `allocateByDay` (per-hari, sisa pembulatan ke hari terakhir) seperti GL & Laporan. Keduanya membagi dengan porsi menit yang sama; bedanya hanya **cara pembulatan** → bisa selisih **≤ Rp1** pada pembagian yang tidak bulat. Ini perbedaan lama (bukan dari migrasi ini) dan tidak material. Menyeragamkannya ke `allocateByDay` **mengubah angka Pusat Transaksi** (walau ≤ Rp1), jadi wajib diverifikasi di staging dulu sebelum dikerjakan.
| **3 — Modul lanjutan** | Tambah aturan Home Rental, DP/deposit, saldo member ke engine. | Semua modul lewat satu mesin |
| **4 — Perbaikan tampilan** | Label biru dua-porsi, kartu Uang Masuk vs Pendapatan Diakui, carry-in di "Kemarin", opsi toggle basis. | Merchant mudah membaca |

**Prinsip tetap selama migrasi:**
- Tidak ada angka yang boleh bergeser saat Fase 1–2 (hanya refactor). Golden test adalah syarat, bukan opsi.
- Struk/transaksi tetap SATU; hanya angka pendapatan yang dibagi.
- Kas (uang masuk) dan Akrual (pendapatan) tidak pernah dicampur dalam satu kartu tanpa label.
- Tanpa migrasi SQL baru (engine membaca tabel yang ada).

---

## 9. Berkas terkait (rujukan)

- `src/lib/rental/day-split.ts` — helper murni pembagian per menit (dasar engine).
- `src/lib/accounting/postings.ts` — `postSalesJournal`, `postCrossDayRentalSplit` (aturan akrual GL hari ini).
- `src/lib/reports/transactions.ts` — Pusat Transaksi (akrual + kas hari ini).
- `src/lib/reports/operational.ts` — Laporan (`rentalRevenueByDay`, `computeSalesReport`, `dailyRecognizedRevenue`).
- `src/lib/rental/time-credit.ts` — saldo waktu member (2134).
- `src/lib/home-rental/rentals.ts` — Home Rental (48xx).
- `src/lib/accounting/account-mapping.ts` — pemetaan kategori → akun COA.
