import { expect, it } from "vitest";
import { within } from "./within";

it("mengembalikan hasil, atau cadangan saat gagal / terlalu lama", async () => {
  expect(await within(async () => 1, 0)).toBe(1);
  expect(await within(async () => Promise.reject(new Error("db")), 0)).toBe(0);
  expect(await within(() => new Promise<number>(() => {}), 0, 10)).toBe(0);
});
