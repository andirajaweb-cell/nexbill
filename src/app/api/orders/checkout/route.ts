import { NextResponse } from "next/server";

/**
 * Dinonaktifkan 2026-12-13. Rute lama ini tidak dipakai layar mana pun, tidak memeriksa login, dan
 * bisa membuat order di outlet mana saja hanya dengan outletId. Kasir memakai POST /api/orders
 * (login + izin + potong stok + jurnal).
 */
export async function POST() {
  return NextResponse.json({ success: false, error: "Endpoint ini sudah tidak dipakai. Gunakan /api/orders." }, { status: 410 });
}
