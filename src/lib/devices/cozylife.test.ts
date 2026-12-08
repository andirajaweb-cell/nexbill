import { describe, expect, it } from "vitest";
import {
  COZYLIFE_CMD_INFO,
  COZYLIFE_CMD_QUERY,
  COZYLIFE_CMD_SET,
  cozylifeFrame,
  cozylifePower,
  invalidCozylifeConfig,
  parseCozylifeConfig,
  splitCozylifeFrames,
} from "./cozylife";

describe("pesan CozyLife", () => {
  it("bingkai set/query/info sesuai protokol lokal (JSON + CRLF)", () => {
    expect(cozylifeFrame(COZYLIFE_CMD_SET, 1636463662455, true)).toBe('{"pv":0,"cmd":3,"sn":"1636463662455","msg":{"attr":[1],"data":{"1":255}}}\r\n');
    expect(cozylifeFrame(COZYLIFE_CMD_SET, 1, false)).toBe('{"pv":0,"cmd":3,"sn":"1","msg":{"attr":[1],"data":{"1":0}}}\r\n');
    expect(cozylifeFrame(COZYLIFE_CMD_QUERY, 2)).toBe('{"pv":0,"cmd":2,"sn":"2","msg":{"attr":[0]}}\r\n');
    expect(cozylifeFrame(COZYLIFE_CMD_INFO, 3)).toBe('{"pv":0,"cmd":0,"sn":"3","msg":{}}\r\n');
    expect(() => cozylifeFrame(9, 1)).toThrow();
  });

  it("memecah balasan, termasuk laporan otomatis (cmd 10) dan potongan yang belum lengkap", () => {
    const buf =
      '{"cmd":3,"pv":0,"sn":"1636463662455","msg":{"attr":[1],"data":{"1":0}},"res":0}\r\n' +
      '{"cmd":10,"pv":0,"sn":"1636463664000","msg":{"attr":[1,2],"data":{"1":0,"2":0}}}\r\n' +
      '{"cmd":0,"pv":0,"sn":"5","msg":{"did":"629168597cb94c4c1d8f","pid":"e2s64v","mac":"7cb94c4c1d8f"},"res":0}\r\n' +
      '{"cmd":2,"pv"';
    const { frames, rest } = splitCozylifeFrames(buf);
    expect(frames.map((f) => f.cmd)).toEqual([3, 10, 0]);
    expect(frames[0]).toMatchObject({ sn: "1636463662455", res: 0 });
    expect(cozylifePower(frames[0].data)).toBe("off");
    expect(frames[2].info).toEqual({ did: "629168597cb94c4c1d8f", pid: "e2s64v", mac: "7cb94c4c1d8f" });
    expect(rest).toBe('{"cmd":2,"pv"');
  });

  it("status daya dari DPID 1", () => {
    expect(cozylifePower({ "1": 255 })).toBe("on");
    expect(cozylifePower({ "1": 1 })).toBe("on");
    expect(cozylifePower({ "1": 0 })).toBe("off");
    expect(cozylifePower({ "2": 0 })).toBe("unknown");
    expect(cozylifePower(null)).toBe("unknown");
  });
});

describe("konfigurasi perangkat", () => {
  it("wajib agent + IP jaringan lokal", () => {
    expect(invalidCozylifeConfig(JSON.stringify({ relayAgentId: "a1", ip: "192.168.1.60" }))).toBeNull();
    expect(invalidCozylifeConfig(JSON.stringify({ ip: "192.168.1.60" }))).toMatch(/NexbillAgent/);
    expect(invalidCozylifeConfig(JSON.stringify({ relayAgentId: "a1" }))).toMatch(/IP/);
    expect(invalidCozylifeConfig(JSON.stringify({ relayAgentId: "a1", ip: "8.8.8.8" }))).toMatch(/lokal/);
    expect(invalidCozylifeConfig("rusak")).not.toBeNull();
    expect(parseCozylifeConfig(JSON.stringify({ relayAgentId: " a1 ", ip: " 10.0.0.5 " }))).toEqual({ relayAgentId: "a1", ip: "10.0.0.5" });
  });
});
