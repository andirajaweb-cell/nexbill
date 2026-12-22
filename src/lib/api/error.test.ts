import { describe, expect, it } from "vitest";
import { describeError } from "./error";

describe("describeError", () => {
  it("kunci Anthropic yang ditolak diganti pesan yang bisa ditindaklanjuti (bukan JSON mentah)", () => {
    const err = new Error('401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"},"request_id":"req_x"}');
    const msg = describeError(err);
    expect(msg).toContain("ANTHROPIC_API_KEY");
    expect(msg).not.toContain("request_id");
  });

  it("galat lain tetap apa adanya", () => {
    expect(describeError(new Error("Unit tidak ditemukan."))).toBe("Unit tidak ditemukan.");
  });
});
