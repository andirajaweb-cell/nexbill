/**
 * Hasil `run`, atau `fallback` bila gagal / lebih lama dari `ms`. Untuk isi pelengkap halaman publik:
 * database yang lambat saat build atau pembaruan cache tidak boleh menggagalkan halamannya.
 */
export async function within<T>(run: () => Promise<T>, fallback: T, ms = 8000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([run(), new Promise<T>((resolve) => (timer = setTimeout(() => resolve(fallback), ms)))]);
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}
