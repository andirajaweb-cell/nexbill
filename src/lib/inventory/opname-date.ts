import { outletDateYmd } from "@/lib/time/outlet-time";
import { isValidCountTime } from "./opname-timing";

/**
 * Tanggal (+ jam, opsional) hitung fisik → ISO untuk stock_opnames.opname_date. MURNI (diuji).
 *  - Jam diisi ("HH:mm", WIB): tepat pada jam itu; tidak boleh di masa depan.
 *  - Hari ini tanpa jam: waktu sekarang.
 *  - Tanggal lampau tanpa jam: pukul 12.00 WIB tanggal itu (perilaku lama).
 * Tidak boleh di masa depan atau lebih dari 366 hari lalu. Sejak 2026-12-13 waktu ini DIPAKAI saat
 * menerapkan: mutasi yang tercatat sesudahnya ikut diperhitungkan (lihat opname-timing.ts).
 */
export function opnameDateFromCountDate(countDate: string | null | undefined, now: Date = new Date(), countTime?: string | null): string {
  const today = outletDateYmd(now);
  const day = countDate || today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw Object.assign(new Error("Tanggal hitung tidak valid."), { status: 400 });
  if (day > today) throw Object.assign(new Error("Tanggal hitung tidak boleh di masa depan."), { status: 400 });
  if (countTime) {
    if (!isValidCountTime(countTime)) throw Object.assign(new Error("Jam hitung tidak valid."), { status: 400 });
    const at = new Date(`${day}T${countTime}:00+07:00`);
    if (Number.isNaN(at.getTime())) throw Object.assign(new Error("Tanggal hitung tidak valid."), { status: 400 });
    if (at.getTime() > now.getTime()) throw Object.assign(new Error("Jam hitung tidak boleh di masa depan."), { status: 400 });
    if (now.getTime() - at.getTime() > 366 * 86_400_000) throw Object.assign(new Error("Tanggal hitung terlalu lama (maksimal 1 tahun ke belakang)."), { status: 400 });
    return at.toISOString();
  }
  if (day === today) return now.toISOString();
  const iso = new Date(`${day}T12:00:00+07:00`);
  if (Number.isNaN(iso.getTime())) throw Object.assign(new Error("Tanggal hitung tidak valid."), { status: 400 });
  if (now.getTime() - iso.getTime() > 366 * 86_400_000) throw Object.assign(new Error("Tanggal hitung terlalu lama (maksimal 1 tahun ke belakang)."), { status: 400 });
  return iso.toISOString();
}
