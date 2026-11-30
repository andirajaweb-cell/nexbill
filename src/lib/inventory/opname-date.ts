import { outletDateYmd } from "@/lib/time/outlet-time";

/**
 * Tanggal hitung fisik → ISO untuk stock_opnames.opname_date. Hari ini = waktu sekarang; tanggal
 * lampau = pukul 12.00 WIB tanggal itu. Tidak boleh di masa depan atau lebih dari 366 hari lalu.
 * MURNI (diuji). Stok tetap disesuaikan terhadap stok SAAT DITERAPKAN; tanggal ini dicatat di
 * riwayat dan catatan mutasi supaya jelas kapan barang benar-benar dihitung.
 */
export function opnameDateFromCountDate(countDate: string | null | undefined, now: Date = new Date()): string {
  const today = outletDateYmd(now);
  if (!countDate || countDate === today) return now.toISOString();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(countDate)) throw Object.assign(new Error("Tanggal hitung tidak valid."), { status: 400 });
  const iso = new Date(`${countDate}T12:00:00+07:00`);
  if (Number.isNaN(iso.getTime())) throw Object.assign(new Error("Tanggal hitung tidak valid."), { status: 400 });
  if (countDate > today) throw Object.assign(new Error("Tanggal hitung tidak boleh di masa depan."), { status: 400 });
  if (now.getTime() - iso.getTime() > 366 * 86_400_000) throw Object.assign(new Error("Tanggal hitung terlalu lama (maksimal 1 tahun ke belakang)."), { status: 400 });
  return iso.toISOString();
}
