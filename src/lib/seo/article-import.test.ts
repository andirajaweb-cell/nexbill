import { describe, expect, it } from "vitest";
import { deflateRawSync } from "node:zlib";
import { ArticleImportError, htmlToArticle, importArticleFile, readZipEntry, sanitizeArticleMarkdown, splitTitle } from "./article-import";

/** Zip minimal (deflate) untuk menguji pembaca .docx tanpa berkas biner di repo. */
function crc32(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}
function makeZip(files: Record<string, string>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const raw = Buffer.from(content, "utf8");
    const comp = deflateRawSync(raw);
    const nameBuf = Buffer.from(name, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(raw), 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc32(raw), 16);
    central.writeUInt32LE(comp.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, comp);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(files).length, 8);
  eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

const LONG = "Usaha rental PS butuh pencatatan yang rapi supaya setiap menit main tertagih dan uang kas cocok.";

describe("sanitizeArticleMarkdown", () => {
  it("membuang gambar, HTML, pagar kode; H4+ jadi H3; bullet seragam", () => {
    const md = "## A\n\n![x](https://contoh.com/a.png)\n<div>teks</div>\n```js\n#### Detail\n* satu\n+ dua\n3) tiga\n__tebal__\n\n\n\nakhir";
    expect(sanitizeArticleMarkdown(md)).toBe("## A\n\nteks\n\n### Detail\n- satu\n- dua\n3. tiga\n**tebal**\n\nakhir");
  });
});

describe("splitTitle", () => {
  it("mengambil '# Judul' sebagai judul dan membuangnya dari isi", () => {
    expect(splitTitle("# Cara Buka Rental PS\n\n## Modal\nIsi", "x")).toEqual({ title: "Cara Buka Rental PS", bodyMd: "## Modal\nIsi" });
  });
  it("tanpa '# ', baris pertama pendek tanpa titik jadi judul", () => {
    expect(splitTitle("Tips Rental PS\n\nParagraf satu.", "x").title).toBe("Tips Rental PS");
    expect(splitTitle("Ini kalimat pembuka yang biasa.\n\nLanjutan.", "Cadangan").title).toBe("Cadangan");
  });
});

describe("htmlToArticle", () => {
  it("H1 → judul, H2/H3, paragraf, daftar, tebal, tautan aman; skrip & gambar dibuang", () => {
    const html = `<html><head><title>Judul Tag</title><style>p{}</style></head><body>
      <h1>Panduan &amp; Tips</h1><p>Paragraf <strong>penting</strong> dengan <a href="/harga">harga</a> dan <a href="javascript:alert(1)">jahat</a>.</p>
      <img src="x.png"><script>alert(1)</script>
      <h2>Modal</h2><ul><li>PS5</li><li>TV</li></ul><h3>Rinci</h3><ol><li>Satu</li><li>Dua</li></ol></body></html>`;
    const a = htmlToArticle(html, "x");
    expect(a.title).toBe("Panduan & Tips");
    expect(a.bodyMd).toBe("Paragraf **penting** dengan [harga](/harga) dan jahat.\n\n## Modal\n\n- PS5\n- TV\n\n### Rinci\n\n1. Satu\n2. Dua");
    expect(a.bodyMd).not.toContain("alert");
  });
});

describe("docx", () => {
  const docXml = `<?xml version="1.0"?><w:document xmlns:w="w" xmlns:r="r"><w:body>
    <w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>Cara Mengelola Rental PS</w:t></w:r></w:p>
    <w:p><w:r><w:t xml:space="preserve">${LONG} Baca juga </w:t></w:r><w:hyperlink r:id="rId5"><w:r><w:t>daftar harga</w:t></w:r></w:hyperlink></w:p>
    <w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Siapkan Unit</w:t></w:r></w:p>
    <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/></w:numPr></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>PS5</w:t></w:r><w:r><w:t xml:space="preserve"> dan TV</w:t></w:r></w:p>
  </w:body></w:document>`;
  const rels = `<Relationships><Relationship Id="rId5" Type="hyperlink" Target="https://www.nexbill.id/harga" TargetMode="External"/></Relationships>`;
  const docx = makeZip({ "[Content_Types].xml": "<Types/>", "word/document.xml": docXml, "word/_rels/document.xml.rels": rels });

  it("readZipEntry membaca berkas terkompresi dari zip", () => {
    expect(readZipEntry(docx, "word/document.xml")?.toString("utf8")).toBe(docXml);
    expect(readZipEntry(docx, "tidak/ada.xml")).toBeNull();
  });

  it("Word → judul, subjudul, daftar bertebal, hyperlink", () => {
    const a = importArticleFile("artikel.docx", docx);
    expect(a.title).toBe("Cara Mengelola Rental PS");
    expect(a.bodyMd).toBe(`${LONG} Baca juga [daftar harga](https://www.nexbill.id/harga)\n\n## Siapkan Unit\n\n- **PS5** dan TV`);
  });

  it("zip rusak → pesan jelas", () => {
    expect(() => importArticleFile("rusak.docx", Buffer.from("bukan zip".repeat(20)))).toThrow(ArticleImportError);
  });
});

describe("importArticleFile", () => {
  it("markdown dengan BOM & judul '# '", () => {
    const a = importArticleFile("tips.md", Buffer.from(`\uFEFF# Tips Rental\n\n${LONG}`));
    expect(a).toEqual({ title: "Tips Rental", bodyMd: LONG });
  });

  it("judul dari nama berkas bila isi tidak punya judul", () => {
    expect(importArticleFile("panduan-kasir_ps.txt", Buffer.from(`${LONG}\n\n${LONG}`)).title).toBe("Panduan kasir ps");
  });

  it("menolak format lain, berkas kosong/terlalu besar, dan isi terlalu pendek", () => {
    expect(() => importArticleFile("a.pdf", Buffer.from("x"))).toThrow(/Format tidak didukung/);
    expect(() => importArticleFile("a.md", Buffer.alloc(0))).toThrow(/kosong/);
    expect(() => importArticleFile("a.md", Buffer.alloc(3 * 1024 * 1024, 97))).toThrow(/terlalu besar/);
    expect(() => importArticleFile("a.md", Buffer.from("# Judul\n\npendek"))).toThrow(/terlalu pendek/);
  });
});
