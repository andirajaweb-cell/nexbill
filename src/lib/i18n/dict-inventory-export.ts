import { registerDict } from "./registry";

/** Ekspor Lembar Stock Opname (api/products/export-opname + tombol di tab Produk Inventory). */
registerDict({
  "invExport.title": { id: "LEMBAR STOCK OPNAME", en: "STOCK COUNT SHEET", ms: "HELAIAN KIRAAN STOK", th: "แบบฟอร์มตรวจนับสต็อก", fil: "STOCK COUNT SHEET", vi: "PHIẾU KIỂM KÊ KHO" },
  "invExport.outlet": { id: "Outlet", en: "Outlet", ms: "Outlet", th: "สาขา", fil: "Outlet", vi: "Cơ sở" },
  "invExport.printedAt": { id: "Tanggal cetak", en: "Printed on", ms: "Tarikh cetak", th: "วันที่พิมพ์", fil: "Petsa ng pag-print", vi: "Ngày in" },
  "invExport.printedBy": { id: "Dicetak oleh", en: "Printed by", ms: "Dicetak oleh", th: "พิมพ์โดย", fil: "In-print ni", vi: "Người in" },
  "invExport.hint": { id: "Isi kolom Stok Fisik sesuai barang yang ada. Selisih terhitung otomatis (Fisik − Sistem). Masukkan hasilnya lewat Mode Hitung Stok di NEXBILL.", en: "Fill in the Counted column with what is physically there. The difference is calculated automatically (Counted − System). Enter the results via Stock Count Mode in NEXBILL.", ms: "Isi lajur Stok Fizikal mengikut barang yang ada. Beza dikira automatik (Fizikal − Sistem). Masukkan hasilnya melalui Mod Kiraan Stok di NEXBILL.", th: "กรอกช่องสต็อกจริงตามของที่มีอยู่ ส่วนต่างคำนวณอัตโนมัติ (จริง − ระบบ) แล้วบันทึกผลผ่านโหมดนับสต็อกใน NEXBILL", fil: "Punan ang column na Aktwal na Stock ayon sa nasa lugar. Awtomatikong makukuwenta ang diperensya (Aktwal − Sistema). Ilagay ang resulta sa Stock Count Mode ng NEXBILL.", vi: "Điền cột Tồn thực tế theo hàng hiện có. Chênh lệch tự tính (Thực tế − Hệ thống). Nhập kết quả qua Chế độ kiểm kê trong NEXBILL." },
  "invExport.hintBlind": { id: "Hitung buta: isi kolom Stok Fisik sesuai barang yang ada, lalu masukkan hasilnya lewat Mode Hitung Stok di NEXBILL.", en: "Blind count: fill in the Counted column with what is physically there, then enter the results via Stock Count Mode in NEXBILL.", ms: "Kiraan buta: isi lajur Stok Fizikal mengikut barang yang ada, kemudian masukkan hasilnya melalui Mod Kiraan Stok di NEXBILL.", th: "นับแบบไม่เห็นยอดระบบ: กรอกช่องสต็อกจริงตามของที่มีอยู่ แล้วบันทึกผลผ่านโหมดนับสต็อกใน NEXBILL", fil: "Blind count: punan ang column na Aktwal na Stock ayon sa nasa lugar, saka ilagay ang resulta sa Stock Count Mode ng NEXBILL.", vi: "Kiểm kê mù: điền cột Tồn thực tế theo hàng hiện có, rồi nhập kết quả qua Chế độ kiểm kê trong NEXBILL." },
  "invExport.col.no": { id: "No", en: "No", ms: "No", th: "ลำดับ", fil: "Blg", vi: "STT" },
  "invExport.col.category": { id: "Kategori", en: "Category", ms: "Kategori", th: "หมวดหมู่", fil: "Kategorya", vi: "Danh mục" },
  "invExport.col.product": { id: "Nama Produk", en: "Product Name", ms: "Nama Produk", th: "ชื่อสินค้า", fil: "Pangalan ng Produkto", vi: "Tên sản phẩm" },
  "invExport.col.barcode": { id: "Barcode", en: "Barcode", ms: "Kod Bar", th: "บาร์โค้ด", fil: "Barcode", vi: "Mã vạch" },
  "invExport.col.sku": { id: "SKU", en: "SKU", ms: "SKU", th: "SKU", fil: "SKU", vi: "SKU" },
  "invExport.col.unit": { id: "Satuan", en: "Unit", ms: "Unit", th: "หน่วย", fil: "Yunit", vi: "Đơn vị" },
  "invExport.col.system": { id: "Stok Sistem", en: "System Stock", ms: "Stok Sistem", th: "สต็อกในระบบ", fil: "Stock sa Sistema", vi: "Tồn hệ thống" },
  "invExport.col.physical": { id: "Stok Fisik", en: "Counted", ms: "Stok Fizikal", th: "สต็อกจริง", fil: "Aktwal na Stock", vi: "Tồn thực tế" },
  "invExport.col.diff": { id: "Selisih", en: "Difference", ms: "Beza", th: "ส่วนต่าง", fil: "Diperensya", vi: "Chênh lệch" },
  "invExport.col.note": { id: "Catatan", en: "Notes", ms: "Catatan", th: "หมายเหตุ", fil: "Tala", vi: "Ghi chú" },
  "invExport.countedBy": { id: "Dihitung oleh", en: "Counted by", ms: "Dikira oleh", th: "นับโดย", fil: "Binilang ni", vi: "Người đếm" },
  "invExport.checkedBy": { id: "Diperiksa oleh", en: "Checked by", ms: "Disemak oleh", th: "ตรวจสอบโดย", fil: "Sinuri ni", vi: "Người kiểm tra" },
  "invExport.total": { id: "Jumlah produk", en: "Total products", ms: "Jumlah produk", th: "จำนวนสินค้า", fil: "Kabuuang produkto", vi: "Tổng số sản phẩm" },
  "invExport.sheet": { id: "Stock Opname", en: "Stock Count", ms: "Kiraan Stok", th: "ตรวจนับสต็อก", fil: "Stock Count", vi: "Kiểm kê" },
  "invExport.button": { id: "Download Lembar Stock Opname", en: "Download Stock Count Sheet", ms: "Muat Turun Helaian Kiraan Stok", th: "ดาวน์โหลดแบบฟอร์มตรวจนับสต็อก", fil: "I-download ang Stock Count Sheet", vi: "Tải phiếu kiểm kê" },
  "invExport.withSystem": { id: "Excel — dengan stok sistem", en: "Excel — with system stock", ms: "Excel — dengan stok sistem", th: "Excel — แสดงสต็อกในระบบ", fil: "Excel — may stock sa sistema", vi: "Excel — có tồn hệ thống" },
  "invExport.blind": { id: "Excel — hitung buta (tanpa stok sistem)", en: "Excel — blind count (no system stock)", ms: "Excel — kiraan buta (tanpa stok sistem)", th: "Excel — นับแบบไม่เห็นยอดระบบ", fil: "Excel — blind count (walang stock sa sistema)", vi: "Excel — kiểm kê mù (ẩn tồn hệ thống)" },
  "invExport.help": { id: "Daftar semua produk yang stoknya dilacak untuk dihitung fisik. Bisa diunduh semua pengguna.", en: "List of all stock-tracked products for a physical count. Available to every user.", ms: "Senarai semua produk yang stoknya dijejak untuk dikira fizikal. Boleh dimuat turun semua pengguna.", th: "รายการสินค้าที่ติดตามสต็อกทั้งหมดสำหรับนับจริง ผู้ใช้ทุกคนดาวน์โหลดได้", fil: "Listahan ng lahat ng produktong sinusubaybayan ang stock para sa aktwal na bilang. Puwedeng i-download ng lahat ng user.", vi: "Danh sách mọi sản phẩm theo dõi tồn kho để kiểm đếm thực tế. Mọi người dùng đều tải được." },
});
