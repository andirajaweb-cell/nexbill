/**
 * PC gaming sebagai aset tetap (2026-12-22) — MURNI, diuji pc-assets.test.ts.
 *
 * Seat PC (rental_units.unitKind "pc") didaftarkan lewat Pembelian Aset yang sudah ada
 * (lib/accounting/asset-purchase.ts) dengan kategori "pc": satu baris per seat, qty 1, terhubung ke
 * seat-nya (rentalUnitId) — jurnal perolehan (1251 Computer), penyusutan bulanan (1294 / 6840), dan
 * Daftar Aset langsung ikut tanpa tabel baru. Untuk PC yang sudah dimiliki sebelum memakai NEXBILL,
 * pilih pendanaan "Saldo awal".
 */

export const PC_ASSET_CATEGORY = "pc";
/**
 * Umur ekonomis bawaan PC gaming: 3 tahun (PC warnet dipakai hampir sepanjang hari). Untuk pajak Indonesia,
 * komputer masuk harta kelompok 1 (4 tahun) — merchant bisa mengubah umur per baris di form.
 */
export const PC_DEFAULT_LIFE_MONTHS = 36;

export interface UnitForAsset {
  id: string;
  name: string;
  unitKind?: string | null;
  pcSpec?: string | null;
  isActive?: boolean | null;
}

export interface AssetLinkLike {
  rentalUnitId?: string | null;
  status?: string | null;
}

/** Seat PC aktif yang belum punya aset tetap aktif (aset yang sudah dilepas tidak dihitung). */
export function pcSeatsWithoutAsset<T extends UnitForAsset>(units: T[], assets: AssetLinkLike[]): T[] {
  const linked = new Set(assets.filter((a) => a.rentalUnitId && a.status !== "disposed").map((a) => a.rentalUnitId as string));
  return units.filter((u) => u.unitKind === "pc" && u.isActive !== false && !linked.has(u.id)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** Nama aset: "PC 01 — Ryzen 5 · RTX 3060" (maks. 120 karakter). */
export function pcAssetName(unit: UnitForAsset): string {
  const spec = (unit.pcSpec ?? "").trim();
  return (spec ? `${unit.name.trim()} — ${spec}` : unit.name.trim()).slice(0, 120);
}

export interface PcAssetLine {
  name: string;
  category: typeof PC_ASSET_CATEGORY;
  qty: 1;
  unitCost: number;
  usefulLifeMonths: number;
  salvageValue: number;
  rentalUnitId: string;
}

/** Satu baris Pembelian Aset per seat (harga per PC sama untuk semua; bisa diubah per baris sesudahnya). */
export function pcAssetLines(units: UnitForAsset[], unitCost: number, usefulLifeMonths = PC_DEFAULT_LIFE_MONTHS): PcAssetLine[] {
  const cost = Math.max(0, Math.round(unitCost));
  return units.map((u) => ({ name: pcAssetName(u), category: PC_ASSET_CATEGORY, qty: 1, unitCost: cost, usefulLifeMonths, salvageValue: 0, rentalUnitId: u.id }));
}

/** Balik modal: pendapatan seumur seat ÷ harga perolehan, persen 1 desimal (null bila belum ada aset). */
export function paybackPct(lifetimeRevenue: number, acquisitionCost: number): number | null {
  if (!(acquisitionCost > 0)) return null;
  return Math.round((Math.max(0, lifetimeRevenue) / acquisitionCost) * 1000) / 10;
}
