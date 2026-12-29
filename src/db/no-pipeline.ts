import type { Sql } from "postgres";

/**
 * Satu koneksi = satu query pada satu waktu (perbaikan 2026-12-29: seluruh Platform Admin "Memuat…" selamanya).
 *
 * Saat semua koneksi di pool sedang bekerja, postgres.js MENUMPANGKAN query berikutnya ke koneksi yang
 * belum selesai (pipelining). Pooler Supabase mode transaksi (port 6543) melepas backend begitu query
 * pertama selesai, sehingga query tumpangan bisa kehilangan jawabannya: ia menggantung tanpa error, dan
 * koneksinya ikut mati. Cukup satu Promise.all berisi lebih dari 5 query untuk memicunya, lalu semua
 * request di instance Vercel yang sama ikut macet walau databasenya sehat.
 *
 * Mengembalikan false dari `onexecute` (kait internal postgres.js, dipakai juga oleh begin()) menandai
 * koneksi "penuh" sampai query-nya selesai; sisanya mengantre biasa. Opsi `max_pipeline` tidak dipakai
 * karena nilai kecil merusak begin(). Query di dalam db.transaction() tidak terpengaruh. Dijaga oleh
 * no-pipeline.test.ts — jalankan tes itu setiap kali versi `postgres` dinaikkan.
 */
export function withoutPipelining<T extends Sql>(client: T): T {
  const unsafe = client.unsafe.bind(client) as (q: string, args?: unknown[], options?: object) => unknown;
  client.unsafe = ((query: string, args: unknown[] = [], options: object = {}) => unsafe(query, args, { onexecute: () => false, ...options })) as unknown as T["unsafe"];
  return client;
}
