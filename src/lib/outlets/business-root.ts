/**
 * Cabang → outlet pusat (outlet asal akun pemiliknya). MURNI. Dipakai saat satu USAHA harus dihitung
 * atau ditampilkan sekali walau punya beberapa cabang (Growth Center, logo pelanggan).
 */
export function businessRoot(owners: readonly { id: string; home: string }[], members: readonly { staffUserId: string; outletId: string }[]): (outletId: string) => string {
  const home = new Map(owners.map((o) => [o.id, o.home]));
  const rootOf = new Map<string, string>();
  for (const m of members) {
    const h = home.get(m.staffUserId);
    if (h && h !== m.outletId && !rootOf.has(m.outletId)) rootOf.set(m.outletId, h);
  }
  // Pemilik yang outlet asalnya sendiri tercatat sebagai cabang orang lain: ikuti satu tingkat saja, tanpa berputar.
  return (id) => {
    const r = rootOf.get(id);
    return r && rootOf.get(r) !== id ? r : id;
  };
}
