import { describe, expect, it } from "vitest";
import { DEVICE_RETRY_MAX_ATTEMPTS, DeviceOffRetryQueue, isRetryableDeviceFailure, retryDelayMs } from "./device-retry";

describe("coba ulang mematikan TV setelah agent offline", () => {
  it("hanya kegagalan yang pasti belum sampai ke perangkat", () => {
    expect(isRetryableDeviceFailure("Gagal mematikan device untuk unit PS 4: Relay agent tidak terhubung. Pastikan program agent berjalan di outlet.")).toBe(true);
    expect(isRetryableDeviceFailure("… Relay agent terputus sebelum perintah selesai (terputus — close 1006 …).")).toBe(true);
    expect(isRetryableDeviceFailure("… Tidak bisa menghubungi Relay Hub di server ini (port 8082).")).toBe(true);
    // TIMEOUT: bisa saja sudah dijalankan TV → tidak diulang (KEY_POWER Samsung = toggle).
    expect(isRetryableDeviceFailure('NexbillAgent atau TV "TV 4" tidak menjawab dalam 14 detik.')).toBe(false);
    // Jalur cadangan sudah berhasil.
    expect(isRetryableDeviceFailure('Jalur utama unit PS 4 gagal, dipindah otomatis ke smart plug "Plug 4". Relay agent tidak terhubung.')).toBe(false);
    expect(isRetryableDeviceFailure(null)).toBe(false);
  });

  it("jeda bertambah dan dibatasi 5 menit", () => {
    expect([0, 1, 2, 3, 4, 5].map(retryDelayMs)).toEqual([20_000, 40_000, 80_000, 160_000, 300_000, 300_000]);
  });

  it("antrean: jatuh tempo, gagal lagi, selesai, kedaluwarsa", () => {
    const q = new DeviceOffRetryQueue();
    q.enqueue("u4", "s1", 0);
    expect(q.due(19_999)).toHaveLength(0);
    expect(q.due(20_000)).toHaveLength(1);
    q.settle("u4", "retry", 20_000);
    expect(q.due(59_999)).toHaveLength(0);
    expect(q.due(60_000)).toHaveLength(1);
    q.settle("u4", "done", 60_000);
    expect(q.size()).toBe(0);

    q.enqueue("u5", "s2", 0);
    for (let i = 0; i < DEVICE_RETRY_MAX_ATTEMPTS; i++) q.settle("u5", "retry", 0);
    expect(q.due(10 ** 6)).toHaveLength(0);
    expect(q.size()).toBe(0);

    q.enqueue("u6", "s3", 0);
    expect(q.due(15 * 60_000 + 1)).toHaveLength(0); // jendela 15 menit lewat
  });

  it("sesi yang sama tidak menggandakan entri", () => {
    const q = new DeviceOffRetryQueue();
    q.enqueue("u4", "s1", 0);
    q.settle("u4", "retry", 20_000);
    q.enqueue("u4", "s1", 25_000);
    expect(q.due(60_000)).toHaveLength(1);
  });
});
