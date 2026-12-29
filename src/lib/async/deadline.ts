export class SlowDatabaseError extends Error {}

/**
 * Batas waktu untuk route yang hanya MEMBACA. Tanpa ini, database yang penuh membuat permintaan
 * menggantung sampai 5 menit dan halaman terlihat "Memuat…" selamanya tanpa pesan apa pun.
 * Jangan dipakai untuk penyimpanan: pekerjaannya tetap berjalan di belakang setelah batas lewat.
 */
export async function deadline<T>(run: () => Promise<T>, ms = 20_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      run(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new SlowDatabaseError(`Database tidak menjawab dalam ${Math.round(ms / 1000)} detik. Coba lagi; bila terus terjadi, periksa Supabase (Reports › Database).`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
