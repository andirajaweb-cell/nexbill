import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { outlets, productCategories, products, staffUsers } from "@/db/schema";
import { getSession } from "@/lib/auth/session";
import { describeError } from "@/lib/api/error";
import { isStockTracked } from "@/lib/inventory/stock-tracking-rules";
import { outletDateYmd } from "@/lib/time/outlet-time";
import { translate, type LangCode } from "@/lib/i18n/registry";
import "@/lib/i18n/dict-inventory-export";

const LANGS: LangCode[] = ["id", "en", "ms", "th", "fil", "vi"];

/**
 * Lembar Stock Opname (Excel) — daftar produk ber-stok untuk dihitung fisik. Sengaja TERBUKA untuk
 * semua staf yang login (kasir, dapur, manajer, owner): hanya membaca daftar produk outlet sendiri,
 * tidak mengubah apa pun. Hasil hitung tetap dimasukkan lewat Mode Hitung Stok di tab Produk.
 *
 * ?blind=1 → kolom Stok Sistem dikosongkan (hitung buta: penghitung tidak terpengaruh angka sistem).
 * ?lang=id|en|ms|th|fil|vi → bahasa judul kolom.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Belum login." }, { status: 401 });
    const blind = req.nextUrl.searchParams.get("blind") === "1";
    const langParam = req.nextUrl.searchParams.get("lang") as LangCode | null;
    const lang: LangCode = langParam && LANGS.includes(langParam) ? langParam : "id";
    const tr = (key: string, fallback: string) => translate(lang, key, fallback);

    const [[outlet], [staff], rows, cats] = await Promise.all([
      db.select({ name: outlets.name }).from(outlets).where(eq(outlets.id, session.outletId)).limit(1),
      db.select({ name: staffUsers.name }).from(staffUsers).where(eq(staffUsers.id, session.sub)).limit(1),
      db.select().from(products).where(and(eq(products.outletId, session.outletId), eq(products.isActive, true))).limit(5000),
      db.select({ code: productCategories.code, label: productCategories.label }).from(productCategories).where(eq(productCategories.outletId, session.outletId)),
    ]);
    const catLabel = new Map(cats.map((c) => [c.code, c.label]));
    // Hanya produk yang stoknya dilacak — produk "tidak dilacak" (menu racikan/jasa) tidak ikut opname.
    const list = rows
      .filter((p) => isStockTracked(p))
      .map((p) => ({ ...p, cat: catLabel.get(p.category) ?? p.category.replace(/_/g, " ") }))
      .sort((a, b) => a.cat.localeCompare(b.cat) || a.name.localeCompare(b.name));

    const today = outletDateYmd(new Date());
    const header = [
      tr("invExport.col.no", "No"),
      tr("invExport.col.category", "Kategori"),
      tr("invExport.col.product", "Nama Produk"),
      tr("invExport.col.barcode", "Barcode"),
      tr("invExport.col.sku", "SKU"),
      tr("invExport.col.unit", "Satuan"),
      tr("invExport.col.system", "Stok Sistem"),
      tr("invExport.col.physical", "Stok Fisik"),
      tr("invExport.col.diff", "Selisih"),
      tr("invExport.col.note", "Catatan"),
    ];
    const HEADER_ROW = 6; // baris judul kolom (1-based) di bawah blok keterangan
    const aoa: (string | number | null)[][] = [
      [tr("invExport.title", "LEMBAR STOCK OPNAME")],
      [`${tr("invExport.outlet", "Outlet")}: ${outlet?.name ?? "-"}`],
      [`${tr("invExport.printedAt", "Tanggal cetak")}: ${today} · ${tr("invExport.printedBy", "Dicetak oleh")}: ${staff?.name ?? "-"}`],
      [
        blind
          ? tr("invExport.hintBlind", "Hitung buta: isi kolom Stok Fisik sesuai barang yang ada, lalu masukkan hasilnya lewat Mode Hitung Stok di NEXBILL.")
          : tr("invExport.hint", "Isi kolom Stok Fisik sesuai barang yang ada. Selisih terhitung otomatis (Fisik − Sistem). Masukkan hasilnya lewat Mode Hitung Stok di NEXBILL."),
      ],
      [],
      header,
      ...list.map((p, i) => [i + 1, p.cat, p.name, p.barcode ?? "", p.sku ?? "", p.unit, blind ? null : p.stockQty, null, null, ""]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    // Selisih = Fisik − Sistem, hanya bila Fisik sudah diisi (tidak tampil angka negatif di baris kosong).
    if (!blind) {
      list.forEach((_, i) => {
        const r = HEADER_ROW + 1 + i;
        // Nilai tersimpan kosong; Excel/Sheets menghitung rumusnya saat berkas dibuka.
        ws[`I${r}`] = { t: "s", v: "", f: `IF(H${r}="","",H${r}-G${r})` };
      });
    }
    const last = HEADER_ROW + list.length + 2;
    XLSX.utils.sheet_add_aoa(
      ws,
      [
        [`${tr("invExport.countedBy", "Dihitung oleh")}: ____________________`, "", "", "", `${tr("invExport.checkedBy", "Diperiksa oleh")}: ____________________`],
        [`${tr("invExport.total", "Jumlah produk")}: ${list.length}`],
      ],
      { origin: `A${last}` }
    );
    ws["!cols"] = [{ wch: 5 }, { wch: 16 }, { wch: 36 }, { wch: 16 }, { wch: 12 }, { wch: 8 }, { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 24 }];
    ws["!merges"] = [0, 1, 2, 3].map((r) => ({ s: { r, c: 0 }, e: { r, c: 9 } }));
    ws["!autofilter"] = { ref: `A${HEADER_ROW}:J${HEADER_ROW + Math.max(1, list.length)}` };

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, tr("invExport.sheet", "Stock Opname").slice(0, 31));
    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    const safeOutlet = (outlet?.name ?? "outlet").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "outlet";
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="stock-opname-${safeOutlet}-${today}${blind ? "-buta" : ""}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err: unknown) {
    return NextResponse.json({ error: describeError(err) }, { status: 500 });
  }
}
