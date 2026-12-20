/**
 * Pembayaran tertunda yang boleh dipakai ulang (lib/payments/index.ts initiatePayment) — MURNI,
 * diuji di pending-rules.test.ts. Satu order tidak boleh menumpuk beberapa tagihan QRIS/transfer
 * yang sama hanya karena tombol Bayar ditekan berulang sebelum pembayaran dikonfirmasi.
 */
export function findReusablePendingPayment<T extends { status: string; method: string; amount: number; expiresAt?: string | null; createdAt?: string }>(
  payments: readonly T[],
  method: string,
  amount: number,
  nowMs: number
): T | null {
  const candidates = payments.filter((p) => {
    if (p.status !== "pending" || p.method !== method || Math.abs(p.amount - amount) > 0.5) return false;
    if (p.expiresAt) {
      const exp = Date.parse(p.expiresAt);
      if (Number.isFinite(exp) && exp <= nowMs) return false;
    }
    return true;
  });
  // Yang terbaru dipakai (QR/nomor referensinya paling segar).
  return candidates.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))[0] ?? null;
}
