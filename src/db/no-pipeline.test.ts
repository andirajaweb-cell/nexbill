import net from "net";
import { drizzle } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import postgres from "postgres";
import { afterEach, describe, expect, it } from "vitest";
import { withoutPipelining } from "./no-pipeline";

/**
 * Server Postgres tiruan yang meniru pooler mode transaksi: query yang datang di koneksi yang belum
 * selesai (tumpangan) tidak pernah dijawab.
 */
const msg = (type: string, body: Buffer = Buffer.alloc(0)) => {
  const h = Buffer.alloc(5);
  h.write(type, 0);
  h.writeInt32BE(body.length + 4, 1);
  return Buffer.concat([h, body]);
};
const i16 = (n: number) => { const b = Buffer.alloc(2); b.writeInt16BE(n); return b; };
let server: net.Server | undefined;
let client: postgres.Sql | undefined;
afterEach(async () => {
  await client?.end({ timeout: 0 }).catch(() => {});
  server?.close();
});

async function pooler() {
  const seen = { piggyback: 0, statements: [] as string[] };
  server = net.createServer((s) => {
    let buf = Buffer.alloc(0), started = false, busy = false, inTx = false, text = "";
    s.on("error", () => {});
    const done = () => setTimeout(() => {
      if (/^begin/i.test(text)) inTx = true;
      if (/^(commit|rollback)/i.test(text)) inTx = false;
      busy = false;
      s.write(Buffer.concat([msg("C", Buffer.from("SELECT 0\0")), msg("Z", Buffer.from(inTx ? "T" : "I"))]));
      read();
    }, 5);
    const read = () => {
      for (;;) {
        if (!started) {
          if (buf.length < 4 || buf.length < buf.readInt32BE(0)) return;
          buf = buf.subarray(buf.readInt32BE(0));
          started = true;
          s.write(Buffer.concat([msg("R", Buffer.alloc(4)), msg("Z", Buffer.from("I"))]));
          continue;
        }
        if (buf.length < 5 || buf.length < buf.readInt32BE(1) + 1) return;
        const len = buf.readInt32BE(1) + 1, type = String.fromCharCode(buf[0]), body = buf.subarray(5, len);
        buf = buf.subarray(len);
        if (type === "Q" || type === "P") {
          if (busy && !inTx) { seen.piggyback++; continue; }
          // Di dalam transaksi backend-nya tetap sama: pesan berikutnya menunggu giliran, tidak hilang.
          if (busy) { buf = Buffer.concat([msg(type, body), buf]); return; }
          busy = true;
          text = type === "Q" ? body.toString("utf8", 0, body.length - 1) : body.toString("utf8", body.indexOf(0) + 1).split("\0")[0];
          seen.statements.push(text);
          if (type === "Q") done();
        } else if (type === "H") s.write(Buffer.concat([msg("1"), msg("t", Buffer.concat([i16(1), Buffer.from([0, 0, 0, 25])])), msg("n")]));
        else if (type === "B") s.write(msg("2"));
        else if (type === "S" && busy) done();
      }
    };
    s.on("data", (d) => {
      buf = Buffer.concat([buf, d]);
      read();
    });
  });
  await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
  const port = (server.address() as net.AddressInfo).port;
  const make = () => postgres(`postgres://u:p@127.0.0.1:${port}/d`, { max: 2, prepare: false, fetch_types: false });
  return { seen, make };
}
/** 12 query sekaligus di pool berisi 2 koneksi, campuran dengan & tanpa parameter — seperti Growth Center. */
const burst = (c: postgres.Sql) => {
  const db = drizzle(c);
  return Promise.all(Array.from({ length: 12 }, (_, i) => (i % 2 ? db.execute(sql`select ${"x" + i}`) : db.execute(sql`select 1`))));
};
const within = (p: Promise<unknown>, ms: number) => Promise.race([p.then(() => "selesai"), new Promise((r) => setTimeout(() => r("macet"), ms))]);

describe("query bersamaan lewat pooler mode transaksi", () => {
  it("bawaan postgres.js menumpangkan query dan macet (alasan pengaman ini ada)", async () => {
    const { seen, make } = await pooler();
    client = make();
    const p = burst(client);
    p.catch(() => {});
    expect(await within(p, 800)).toBe("macet");
    expect(seen.piggyback).toBeGreaterThan(0);
  });

  it("withoutPipelining: semuanya selesai, tanpa tumpangan, juga pada ronde berikutnya", async () => {
    const { seen, make } = await pooler();
    client = withoutPipelining(make());
    for (let i = 0; i < 3; i++) expect(await within(burst(client), 3000)).toBe("selesai");
    expect(seen.piggyback).toBe(0);
  });

  it("transaksi tetap utuh saat pool penuh: begin … commit di koneksinya sendiri", async () => {
    const { seen, make } = await pooler();
    client = withoutPipelining(make());
    const db = drizzle(client);
    const tx = Array.from({ length: 4 }, (_, i) => db.transaction(async (t) => {
      await t.execute(sql`select ${"t" + i}`);
      await Promise.all([t.execute(sql`select 1`), t.execute(sql`select ${"u" + i}`)]);
    }));
    const failed = db.transaction(async (t) => { await t.execute(sql`select 1`); throw new Error("batal"); });
    expect(await within(Promise.all([...tx, burst(client), expect(failed).rejects.toThrow("batal")]), 4000)).toBe("selesai");
    expect(seen.piggyback).toBe(0);
    const n = (re: RegExp) => seen.statements.filter((x) => re.test(x)).length;
    expect([n(/^begin/i), n(/^commit/i), n(/^rollback/i)]).toEqual([5, 4, 1]);
  });
});
