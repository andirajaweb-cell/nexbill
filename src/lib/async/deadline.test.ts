import { expect, it } from "vitest";
import { deadline, SlowDatabaseError } from "./deadline";

it("meneruskan hasil & error asli, dan gagal jelas saat terlalu lama", async () => {
  expect(await deadline(async () => 7)).toBe(7);
  await expect(deadline(() => Promise.reject(new Error("asli")))).rejects.toThrow("asli");
  await expect(deadline(() => new Promise(() => {}), 10)).rejects.toBeInstanceOf(SlowDatabaseError);
});
