import { registerDict } from "./registry";

/**
 * Translations for /dashboard/transactions — the transaction history / order list page
 * (transaction list + filters, summary cards, detail modal, and cashier performance tab).
 * Registered as a side effect on import; import this file once from the page module before
 * any component on the page calls useDashboardLang().t().
 */
registerDict({
  // --- Page header ---
  "transactions.pageTitle": { id: "Pusat Transaksi", en: "Transaction Center", ms: "Pusat Transaksi", th: "ศูนย์ธุรกรรม", fil: "Sentro ng Transaksyon", vi: "Trung tâm giao dịch" },
  // Updated 2026-09-13 — the old copy said "PPOB akan muncul di sini setelah modulnya dibangun",
  // which is now stale/misleading: the PPOB module has long since shipped (see dashboard/ppob).
  // It was never going to grow rows in THIS table though — PPOB posts to its own ppobTransactions
  // table (lib/reports/transactions.ts), never to `orders`, so it has its own history page by
  // design, not a missing feature. The "PPOB Revenue" summary card here only ever shows the
  // aggregate admin-fee total from that table, not a per-transaction listing.
  "transactions.pageSubtitle": { id: "Seluruh transaksi Rental, F&B, dan Produk yang diinput kasir. Transaksi PPOB (pulsa/token/tagihan) punya riwayat tersendiri di menu PPOB — kartu \"PPOB Revenue\" di atas hanya menampilkan total fee admin PPOB, bukan daftar transaksinya. Hapus permanen hanya bisa dilakukan akun Owner/Superuser.", en: "All Rental, F&B, and Product transactions entered by cashiers. PPOB transactions (mobile credit/tokens/bills) have their own history under the PPOB menu — the \"PPOB Revenue\" card above only shows the total PPOB admin fee, not its transaction list. Permanent deletion is only available to Owner/Superuser accounts.", ms: "Semua transaksi Sewa, F&B, dan Produk yang dimasukkan oleh juruwang. Transaksi PPOB (kredit mudah alih/token/bil) mempunyai sejarah tersendiri di menu PPOB — kad \"PPOB Revenue\" di atas hanya memaparkan jumlah fi admin PPOB, bukan senarai transaksinya. Padam kekal hanya boleh dilakukan oleh akaun Owner/Superuser.", th: "ธุรกรรมเช่า, F&B และสินค้าทั้งหมดที่แคชเชียร์บันทึกไว้ ธุรกรรม PPOB (เติมเงิน/โทเค็น/บิล) มีประวัติของตัวเองอยู่ในเมนู PPOB — การ์ด \"PPOB Revenue\" ด้านบนแสดงเฉพาะยอดรวมค่าธรรมเนียมแอดมิน PPOB ไม่ใช่รายการธุรกรรม การลบถาวรทำได้เฉพาะบัญชี Owner/Superuser เท่านั้น", fil: "Lahat ng transaksyon sa Rental, F&B, at Produkto na inilagay ng cashier. May sariling history ang mga transaksyon sa PPOB (load/token/bayarin) sa menu ng PPOB — ang card na \"PPOB Revenue\" sa itaas ay nagpapakita lang ng kabuuang admin fee ng PPOB, hindi ang listahan ng transaksyon nito. Ang permanenteng pagbura ay para lang sa Owner/Superuser account.", vi: "Toàn bộ giao dịch Thuê, F&B và Sản phẩm do thu ngân nhập. Giao dịch PPOB (nạp tiền/thẻ/hóa đơn) có lịch sử riêng ở menu PPOB — thẻ \"PPOB Revenue\" ở trên chỉ hiển thị tổng phí quản trị PPOB, không phải danh sách giao dịch. Chỉ tài khoản Owner/Superuser mới có thể xóa vĩnh viễn." },

  "transactions.tab.list": { id: "Daftar Transaksi", en: "Transaction List", ms: "Senarai Transaksi", th: "รายการธุรกรรม", fil: "Listahan ng Transaksyon", vi: "Danh sách giao dịch" },
  "transactions.tab.cashier": { id: "Performa Kasir", en: "Cashier Performance", ms: "Prestasi Juruwang", th: "ผลงานแคชเชียร์", fil: "Performance ng Cashier", vi: "Hiệu suất thu ngân" },

  // --- Period presets ---
  "transactions.preset.today": { id: "Hari Ini", en: "Today", ms: "Hari Ini", th: "วันนี้", fil: "Ngayon", vi: "Hôm nay" },
  "transactions.preset.yesterday": { id: "Kemarin", en: "Yesterday", ms: "Semalam", th: "เมื่อวาน", fil: "Kahapon", vi: "Hôm qua" },
  "transactions.preset.thisWeek": { id: "Minggu Ini", en: "This Week", ms: "Minggu Ini", th: "สัปดาห์นี้", fil: "Ngayong Linggo", vi: "Tuần này" },
  "transactions.preset.lastWeek": { id: "Minggu Lalu", en: "Last Week", ms: "Minggu Lepas", th: "สัปดาห์ที่แล้ว", fil: "Nakaraang Linggo", vi: "Tuần trước" },
  "transactions.preset.thisMonth": { id: "Bulan Ini", en: "This Month", ms: "Bulan Ini", th: "เดือนนี้", fil: "Ngayong Buwan", vi: "Tháng này" },
  "transactions.preset.lastMonth": { id: "Bulan Lalu", en: "Last Month", ms: "Bulan Lepas", th: "เดือนที่แล้ว", fil: "Nakaraang Buwan", vi: "Tháng trước" },
  "transactions.preset.thisYear": { id: "Tahun Ini", en: "This Year", ms: "Tahun Ini", th: "ปีนี้", fil: "Ngayong Taon", vi: "Năm nay" },
  "transactions.preset.lastYear": { id: "Tahun Lalu", en: "Last Year", ms: "Tahun Lepas", th: "ปีที่แล้ว", fil: "Nakaraang Taon", vi: "Năm trước" },
  "transactions.preset.custom": { id: "Custom", en: "Custom", ms: "Custom", th: "กำหนดเอง", fil: "Pasadya", vi: "Tùy chỉnh" },

  // --- Filters ---
  "transactions.filter.allCashiers": { id: "Semua Kasir", en: "All Cashiers", ms: "Semua Juruwang", th: "แคชเชียร์ทั้งหมด", fil: "Lahat ng Cashier", vi: "Tất cả thu ngân" },
  "transactions.filter.allTypes": { id: "Semua Jenis", en: "All Types", ms: "Semua Jenis", th: "ทุกประเภท", fil: "Lahat ng Uri", vi: "Tất cả loại" },
  "transactions.filter.allPayments": { id: "Semua Payment", en: "All Payments", ms: "Semua Pembayaran", th: "การชำระเงินทั้งหมด", fil: "Lahat ng Bayad", vi: "Tất cả thanh toán" },
  "transactions.filter.allStatuses": { id: "Semua Status", en: "All Statuses", ms: "Semua Status", th: "สถานะทั้งหมด", fil: "Lahat ng Status", vi: "Tất cả trạng thái" },
  "transactions.filter.searchCustomer": { id: "Cari customer...", en: "Search customer...", ms: "Cari pelanggan...", th: "ค้นหาลูกค้า...", fil: "Maghanap ng customer...", vi: "Tìm khách hàng..." },
  "transactions.filter.minAmount": { id: "Min Rp", en: "Min Rp", ms: "Min Rp", th: "ขั้นต่ำ Rp", fil: "Min Rp", vi: "Tối thiểu Rp" },
  "transactions.filter.maxAmount": { id: "Max Rp", en: "Max Rp", ms: "Maks Rp", th: "สูงสุด Rp", fil: "Max Rp", vi: "Tối đa Rp" },

  // --- Transaction type labels ---
  "transactions.type.rental": { id: "Rental", en: "Rental", ms: "Sewa", th: "เช่า", fil: "Rental", vi: "Thuê" },
  "transactions.type.fnb": { id: "F&B", en: "F&B", ms: "F&B", th: "F&B", fil: "F&B", vi: "F&B" },
  "transactions.type.product": { id: "Produk", en: "Product", ms: "Produk", th: "สินค้า", fil: "Produkto", vi: "Sản phẩm" },
  "transactions.type.ppob": { id: "PPOB", en: "PPOB", ms: "PPOB", th: "PPOB", fil: "PPOB", vi: "PPOB" },

  // --- Status labels ---
  "transactions.status.open": { id: "Open", en: "Open", ms: "Terbuka", th: "เปิด", fil: "Open", vi: "Đang mở" },
  "transactions.status.awaitingPayment": { id: "Menunggu Bayar", en: "Awaiting Payment", ms: "Menunggu Bayaran", th: "รอชำระเงิน", fil: "Naghihintay ng Bayad", vi: "Chờ thanh toán" },
  "transactions.status.partial": { id: "Sebagian", en: "Partial", ms: "Sebahagian", th: "ชำระบางส่วน", fil: "Bahagya", vi: "Thanh toán một phần" },
  "transactions.status.paid": { id: "Lunas", en: "Paid", ms: "Selesai Bayar", th: "ชำระแล้ว", fil: "Bayad na", vi: "Đã thanh toán" },
  "transactions.status.cancelled": { id: "Dibatalkan", en: "Cancelled", ms: "Dibatalkan", th: "ยกเลิกแล้ว", fil: "Kinansela", vi: "Đã hủy" },

  // --- Payment group labels ---
  "transactions.paymentGroup.cash": { id: "Cash", en: "Cash", ms: "Tunai", th: "เงินสด", fil: "Cash", vi: "Tiền mặt" },
  "transactions.paymentGroup.transferBank": { id: "Transfer Bank", en: "Bank Transfer", ms: "Pindahan Bank", th: "โอนเงินผ่านธนาคาร", fil: "Bank Transfer", vi: "Chuyển khoản ngân hàng" },
  "transactions.paymentGroup.qris": { id: "QRIS", en: "QRIS", ms: "QRIS", th: "QRIS", fil: "QRIS", vi: "QRIS" },
  "transactions.paymentGroup.ewallet": { id: "E-Wallet", en: "E-Wallet", ms: "E-Wallet", th: "อีวอลเล็ต", fil: "E-Wallet", vi: "Ví điện tử" },
  "transactions.paymentGroup.card": { id: "Card", en: "Card", ms: "Kad", th: "บัตร", fil: "Card", vi: "Thẻ" },

  // --- Summary stat cards ---
  "transactions.stat.totalTransactions": { id: "Total Transaksi", en: "Total Transactions", ms: "Jumlah Transaksi", th: "จำนวนธุรกรรมทั้งหมด", fil: "Kabuuang Transaksyon", vi: "Tổng giao dịch" },
  "transactions.stat.netSales": { id: "Net Sales", en: "Net Sales", ms: "Jualan Bersih", th: "ยอดขายสุทธิ", fil: "Net Sales", vi: "Doanh số ròng" },
  "transactions.stat.grossSales": { id: "Gross Sales", en: "Gross Sales", ms: "Jualan Kasar", th: "ยอดขายรวม", fil: "Gross Sales", vi: "Doanh số gộp" },
  "transactions.summaryScopeNote": {
    id: "Kartu ringkasan di bawah dihitung dari dataset dan periode transaksi yang sama persis dengan tabel di bawahnya (berdasarkan tanggal transaksi dibuat) — bukan dari laporan Accounting/Laba Rugi yang cakupan tanggalnya berbeda (tanggal pengakuan pendapatan). Gross Sales = total seluruh transaksi valid pada tabel, Net Sales = Gross Sales dikurangi Refund. PPOB Revenue dihitung terpisah dari modul PPOB (belum tercatat sebagai baris di tabel ini) dan tidak termasuk dalam Gross/Net Sales. Laporan laba rugi di Accounting tetap terpisah dan tidak berubah.",
    en: "The summary cards below are computed from the exact same transaction dataset and period as the table beneath them (based on transaction creation date) — not from the Accounting/Laba Rugi report, whose date scope differs (revenue-recognition date). Gross Sales = sum of every valid transaction shown in the table, Net Sales = Gross Sales minus Refund. PPOB Revenue is computed separately from the PPOB module (its transactions don't appear as rows in this table) and is excluded from Gross/Net Sales. The Accounting profit & loss report remains separate and unchanged.",
    ms: "Kad ringkasan di bawah dikira daripada dataset dan tempoh transaksi yang sama persis dengan jadual di bawahnya (berdasarkan tarikh transaksi dibuat) — bukan daripada laporan Accounting/Laba Rugi yang skop tarikhnya berbeza (tarikh pengiktirafan hasil). Gross Sales = jumlah semua transaksi sah dalam jadual, Net Sales = Gross Sales tolak Refund. PPOB Revenue dikira berasingan daripada modul PPOB (transaksinya tidak muncul sebagai baris dalam jadual ini) dan tidak termasuk dalam Gross/Net Sales. Laporan untung rugi dalam Accounting kekal berasingan dan tidak berubah.",
    th: "การ์ดสรุปด้านล่างคำนวณจากชุดข้อมูลและช่วงเวลาธุรกรรมเดียวกันทุกประการกับตารางด้านล่าง (อิงตามวันที่สร้างธุรกรรม) — ไม่ใช่จากรายงานบัญชี/กำไรขาดทุนซึ่งขอบเขตวันที่ต่างกัน (วันที่รับรู้รายได้) Gross Sales = ผลรวมธุรกรรมที่ถูกต้องทั้งหมดในตาราง, Net Sales = Gross Sales ลบ Refund รายได้ PPOB คำนวณแยกจากโมดูล PPOB (ธุรกรรมไม่ปรากฏเป็นแถวในตารางนี้) และไม่รวมอยู่ใน Gross/Net Sales รายงานกำไรขาดทุนในบัญชียังคงแยกต่างหากและไม่เปลี่ยนแปลง",
    fil: "Ang mga summary card sa ibaba ay kinakalkula mula sa parehong eksaktong dataset at panahon ng transaksyon gaya ng talahanayan sa ibaba nito (batay sa petsa ng paggawa ng transaksyon) — hindi mula sa Accounting/Laba Rugi report na iba ang saklaw ng petsa (petsa ng pagkilala ng kita). Gross Sales = kabuuan ng lahat ng valid na transaksyon na nakalista sa talahanayan, Net Sales = Gross Sales bawas Refund. Ang PPOB Revenue ay kinakalkula nang hiwalay mula sa PPOB module (hindi lumalabas ang mga transaksyon nito bilang row sa talahanayang ito) at hindi kasama sa Gross/Net Sales. Ang Accounting profit & loss report ay nananatiling hiwalay at hindi nagbabago.",
    vi: "Các thẻ tổng hợp bên dưới được tính từ đúng cùng một tập dữ liệu và kỳ giao dịch với bảng bên dưới (dựa trên ngày tạo giao dịch) — không phải từ báo cáo Kế toán/Lãi Lỗ có phạm vi ngày khác (ngày ghi nhận doanh thu). Gross Sales = tổng tất cả giao dịch hợp lệ hiển thị trong bảng, Net Sales = Gross Sales trừ Refund. Doanh thu PPOB được tính riêng từ mô-đun PPOB (giao dịch của nó không xuất hiện dưới dạng hàng trong bảng này) và không tính vào Gross/Net Sales. Báo cáo lãi lỗ trong Kế toán vẫn tách biệt và không thay đổi.",
  },
  "transactions.stat.rentalRevenue": { id: "Rental Revenue", en: "Rental Revenue", ms: "Hasil Sewa", th: "รายได้จากการเช่า", fil: "Kita sa Rental", vi: "Doanh thu cho thuê" },
  "transactions.stat.fnbRevenue": { id: "F&B Revenue", en: "F&B Revenue", ms: "Hasil F&B", th: "รายได้ F&B", fil: "Kita sa F&B", vi: "Doanh thu F&B" },
  "transactions.stat.ppobRevenue": { id: "PPOB Revenue", en: "PPOB Revenue", ms: "Hasil PPOB", th: "รายได้ PPOB", fil: "Kita sa PPOB", vi: "Doanh thu PPOB" },
  "transactions.stat.otherProducts": { id: "Produk/Lainnya", en: "Product/Other", ms: "Produk/Lain-lain", th: "สินค้า/อื่นๆ", fil: "Produkto/Iba pa", vi: "Sản phẩm/Khác" },
  "transactions.stat.discount": { id: "Diskon", en: "Discount", ms: "Diskaun", th: "ส่วนลด", fil: "Diskwento", vi: "Giảm giá" },
  "transactions.stat.tax": { id: "Pajak", en: "Tax", ms: "Cukai", th: "ภาษี", fil: "Buwis", vi: "Thuế" },
  "transactions.stat.refund": { id: "Refund", en: "Refund", ms: "Bayaran Balik", th: "การคืนเงิน", fil: "Refund", vi: "Hoàn tiền" },

  // --- Table columns (Transaction List + Cashier Performance) ---
  "transactions.col.time": { id: "Waktu", en: "Time", ms: "Masa", th: "เวลา", fil: "Oras", vi: "Thời gian" },
  "transactions.col.timeCreatedTooltip": { id: "Order dibuat", en: "Order created", ms: "Order dibuat", th: "สร้างออเดอร์เมื่อ", fil: "Ginawa ang order", vi: "Đơn tạo lúc" },
  "transactions.col.cashier": { id: "Kasir", en: "Cashier", ms: "Juruwang", th: "แคชเชียร์", fil: "Cashier", vi: "Thu ngân" },
  "transactions.col.type": { id: "Jenis", en: "Type", ms: "Jenis", th: "ประเภท", fil: "Uri", vi: "Loại" },
  "transactions.col.customer": { id: "Customer", en: "Customer", ms: "Pelanggan", th: "ลูกค้า", fil: "Customer", vi: "Khách hàng" },
  "transactions.col.unit": { id: "Unit", en: "Unit", ms: "Unit", th: "เครื่อง", fil: "Unit", vi: "Máy" },
  "transactions.col.item": { id: "Item", en: "Item", ms: "Item", th: "รายการ", fil: "Item", vi: "Mặt hàng" },
  "transactions.col.total": { id: "Total", en: "Total", ms: "Jumlah", th: "รวม", fil: "Total", vi: "Tổng" },
  "transactions.col.payment": { id: "Payment", en: "Payment", ms: "Pembayaran", th: "การชำระเงิน", fil: "Bayad", vi: "Thanh toán" },
  "transactions.col.status": { id: "Status", en: "Status", ms: "Status", th: "สถานะ", fil: "Status", vi: "Trạng thái" },
  "transactions.col.action": { id: "Aksi", en: "Action", ms: "Tindakan", th: "การดำเนินการ", fil: "Aksyon", vi: "Hành động" },
  "transactions.col.rank": { id: "Rank", en: "Rank", ms: "Kedudukan", th: "อันดับ", fil: "Rank", vi: "Hạng" },
  "transactions.col.transactionCount": { id: "Transaksi", en: "Transactions", ms: "Transaksi", th: "ธุรกรรม", fil: "Transaksyon", vi: "Giao dịch" },
  "transactions.col.totalSales": { id: "Total Penjualan", en: "Total Sales", ms: "Jumlah Jualan", th: "ยอดขายรวม", fil: "Kabuuang Benta", vi: "Tổng doanh số" },
  "transactions.col.average": { id: "Rata-rata", en: "Average", ms: "Purata", th: "เฉลี่ย", fil: "Average", vi: "Trung bình" },
  "transactions.col.shift": { id: "Shift", en: "Shift", ms: "Syif", th: "กะ", fil: "Shift", vi: "Ca làm" },
  "transactions.col.cashVariance": { id: "Cash Variance", en: "Cash Variance", ms: "Varians Tunai", th: "ส่วนต่างเงินสด", fil: "Cash Variance", vi: "Chênh lệch tiền mặt" },

  // --- Loading / empty states ---
  "transactions.loading": { id: "Memuat...", en: "Loading...", ms: "Memuatkan...", th: "กำลังโหลด...", fil: "Nilo-load...", vi: "Đang tải..." },
  "transactions.emptyList": { id: "Tidak ada transaksi pada periode/filter ini.", en: "No transactions found for this period/filter.", ms: "Tiada transaksi untuk tempoh/penapis ini.", th: "ไม่พบธุรกรรมในช่วงเวลา/ตัวกรองนี้", fil: "Walang nahanap na transaksyon sa panahon/filter na ito.", vi: "Không có giao dịch nào trong khoảng thời gian/bộ lọc này." },
  "transactions.emptyCashier": { id: "Tidak ada transaksi kasir pada periode ini.", en: "No cashier transactions for this period.", ms: "Tiada transaksi juruwang untuk tempoh ini.", th: "ไม่มีธุรกรรมของแคชเชียร์ในช่วงเวลานี้", fil: "Walang transaksyon ng cashier sa panahong ito.", vi: "Không có giao dịch của thu ngân trong khoảng thời gian này." },

  // --- Row actions ---
  "transactions.action.detail": { id: "Detail", en: "Details", ms: "Butiran", th: "รายละเอียด", fil: "Detalye", vi: "Chi tiết" },
  "transactions.action.receipt": { id: "Struk", en: "Receipt", ms: "Resit", th: "ใบเสร็จ", fil: "Resibo", vi: "Hóa đơn" },
  "transactions.action.refund": { id: "Refund", en: "Refund", ms: "Bayaran Balik", th: "คืนเงิน", fil: "Refund", vi: "Hoàn tiền" },
  "transactions.action.void": { id: "Batalkan", en: "Void", ms: "Batal", th: "ยกเลิกรายการ", fil: "Void", vi: "Hủy giao dịch" },
  "transactions.action.markPaid": { id: "Tandai Lunas", en: "Mark as Paid", ms: "Tanda Selesai Bayar", th: "ทำเครื่องหมายว่าชำระแล้ว", fil: "Markahan na Bayad", vi: "Đánh dấu đã thanh toán" },
  "transactions.action.delete": { id: "Hapus", en: "Delete", ms: "Padam", th: "ลบ", fil: "Burahin", vi: "Xóa" },

  // --- Prompts / confirmations / alerts ---
  "transactions.prompt.refundReason": { id: "Alasan refund?", en: "Reason for refund?", ms: "Sebab bayaran balik?", th: "เหตุผลในการคืนเงิน?", fil: "Dahilan ng refund?", vi: "Lý do hoàn tiền?" },
  "transactions.prompt.voidReason": { id: "Alasan void?", en: "Reason for void?", ms: "Sebab pembatalan?", th: "เหตุผลในการยกเลิกรายการ?", fil: "Dahilan ng void?", vi: "Lý do hủy giao dịch?" },
  "transactions.alert.pendingApproval": { id: "Diajukan untuk approval.", en: "Submitted for approval.", ms: "Dihantar untuk kelulusan.", th: "ส่งเพื่อขออนุมัติแล้ว", fil: "Isinumite para sa approval.", vi: "Đã gửi để chờ phê duyệt." },
  "transactions.alert.actionSuccess": { id: "{action} berhasil diproses.", en: "{action} processed successfully.", ms: "{action} berjaya diproses.", th: "ดำเนินการ {action} สำเร็จแล้ว", fil: "Matagumpay na naproseso ang {action}.", vi: "{action} đã được xử lý thành công." },
  "transactions.confirm.deleteTransaction": { id: "Hapus transaksi ini secara PERMANEN? Beda dengan Void — ini menghapus total dari sistem (order, item, pembayaran, jurnal akuntansi) dan tidak bisa dibatalkan. Stok akan dikembalikan otomatis kalau belum di-void sebelumnya.", en: "Permanently delete this transaction? Unlike Void, this completely removes it from the system (order, items, payments, accounting journal) and cannot be undone. Stock will be automatically restored if it wasn't voided already.", ms: "Padam transaksi ini secara KEKAL? Berbeza dengan Void — ini akan memadam sepenuhnya daripada sistem (pesanan, item, pembayaran, jurnal perakaunan) dan tidak boleh dibatalkan. Stok akan dipulihkan secara automatik jika belum di-void sebelum ini.", th: "ต้องการลบธุรกรรมนี้อย่างถาวรหรือไม่? ต่างจาก Void ตรงที่การลบนี้จะลบออกจากระบบทั้งหมด (คำสั่งซื้อ รายการสินค้า การชำระเงิน สมุดบัญชี) และไม่สามารถย้อนกลับได้ สต็อกจะถูกคืนอัตโนมัติหากยังไม่เคยถูกยกเลิกรายการมาก่อน", fil: "Permanenteng burahin ang transaksyong ito? Iba ito sa Void — tuluyang tatanggalin ito sa sistema (order, item, bayad, accounting journal) at hindi na ito maibabalik. Awtomatikong maibabalik ang stock kung hindi pa ito na-void dati.", vi: "Xóa vĩnh viễn giao dịch này? Khác với Hủy giao dịch (Void) — thao tác này sẽ xóa hoàn toàn khỏi hệ thống (đơn hàng, mặt hàng, thanh toán, sổ kế toán) và không thể hoàn tác. Tồn kho sẽ được khôi phục tự động nếu trước đó chưa bị hủy." },
  "transactions.alert.deleteSuccess": { id: "Transaksi berhasil dihapus.", en: "Transaction deleted successfully.", ms: "Transaksi berjaya dipadam.", th: "ลบธุรกรรมสำเร็จแล้ว", fil: "Matagumpay na nabura ang transaksyon.", vi: "Đã xóa giao dịch thành công." },
  "transactions.confirm.settleTransaction": { id: "Tandai transaksi ini LUNAS? Sisa tagihan akan dicatat sebagai dibayar tunai (kecuali sudah ada pembayaran QRIS/lain yang menunggu konfirmasi, itu akan dikonfirmasi dulu).", en: "Mark this transaction as PAID? The remaining balance will be recorded as paid in cash (unless there's already a pending QRIS/other payment, which will be confirmed first).", ms: "Tandakan transaksi ini sebagai SELESAI BAYAR? Baki bil akan direkodkan sebagai dibayar secara tunai (kecuali sudah ada pembayaran QRIS/lain yang menunggu pengesahan, itu akan disahkan dahulu).", th: "ต้องการทำเครื่องหมายว่าธุรกรรมนี้ชำระแล้วหรือไม่? ยอดคงเหลือจะถูกบันทึกว่าชำระด้วยเงินสด (เว้นแต่มีการชำระเงินผ่าน QRIS/อื่นๆ ที่รอการยืนยันอยู่แล้ว ระบบจะยืนยันรายการนั้นก่อน)", fil: "Markahan ang transaksyong ito bilang BAYAD NA? Ang natitirang balanse ay itatala bilang binayaran nang cash (maliban kung may nakabinbing bayad sa QRIS/iba pa, na kukumpirmahin muna).", vi: "Đánh dấu giao dịch này là ĐÃ THANH TOÁN? Số dư còn lại sẽ được ghi nhận là thanh toán bằng tiền mặt (trừ khi đã có thanh toán QRIS/khác đang chờ xác nhận, khoản đó sẽ được xác nhận trước)." },
  "transactions.alert.settleSuccess": { id: "Transaksi ditandai lunas.", en: "Transaction marked as paid.", ms: "Transaksi ditanda selesai bayar.", th: "ทำเครื่องหมายธุรกรรมว่าชำระแล้ว", fil: "Namarkahan ang transaksyon bilang bayad na.", vi: "Đã đánh dấu giao dịch là đã thanh toán." },

  // --- Transaction detail modal ---
  "transactions.detail.title": { id: "Detail Transaksi", en: "Transaction Details", ms: "Butiran Transaksi", th: "รายละเอียดธุรกรรม", fil: "Detalye ng Transaksyon", vi: "Chi tiết giao dịch" },
  "transactions.detail.close": { id: "Tutup", en: "Close", ms: "Tutup", th: "ปิด", fil: "Isara", vi: "Đóng" },
  "transactions.detail.orderId": { id: "Order ID:", en: "Order ID:", ms: "ID Pesanan:", th: "รหัสคำสั่งซื้อ:", fil: "Order ID:", vi: "Mã đơn hàng:" },
  "transactions.detail.status": { id: "Status:", en: "Status:", ms: "Status:", th: "สถานะ:", fil: "Status:", vi: "Trạng thái:" },
  "transactions.detail.cashier": { id: "Kasir:", en: "Cashier:", ms: "Juruwang:", th: "แคชเชียร์:", fil: "Cashier:", vi: "Thu ngân:" },
  "transactions.detail.customer": { id: "Customer:", en: "Customer:", ms: "Pelanggan:", th: "ลูกค้า:", fil: "Customer:", vi: "Khách hàng:" },
  "transactions.detail.time": { id: "Waktu:", en: "Time:", ms: "Masa:", th: "เวลา:", fil: "Oras:", vi: "Thời gian:" },
  "transactions.detail.source": { id: "Sumber:", en: "Source:", ms: "Sumber:", th: "แหล่งที่มา:", fil: "Source:", vi: "Nguồn:" },
  "transactions.detail.subtotal": { id: "Subtotal", en: "Subtotal", ms: "Subtotal", th: "ยอดรวมย่อย", fil: "Subtotal", vi: "Tạm tính" },
  "transactions.detail.serviceCharge": { id: "Service Charge", en: "Service Charge", ms: "Caj Perkhidmatan", th: "ค่าบริการ", fil: "Service Charge", vi: "Phí dịch vụ" },
  "transactions.detail.paymentHeading": { id: "Pembayaran", en: "Payments", ms: "Pembayaran", th: "การชำระเงิน", fil: "Bayad", vi: "Thanh toán" },
  "transactions.detail.noPayments": { id: "Belum ada pembayaran.", en: "No payments yet.", ms: "Belum ada pembayaran.", th: "ยังไม่มีการชำระเงิน", fil: "Wala pang bayad.", vi: "Chưa có khoản thanh toán nào." },
  "transactions.detail.journalHeading": { id: "Jurnal Akuntansi", en: "Accounting Journal", ms: "Jurnal Perakaunan", th: "สมุดบัญชี", fil: "Accounting Journal", vi: "Sổ kế toán" },
  "transactions.detail.noJournal": { id: "Belum ada jurnal terkait.", en: "No related journal entries yet.", ms: "Belum ada jurnal berkaitan.", th: "ยังไม่มีรายการบัญชีที่เกี่ยวข้อง", fil: "Wala pang kaugnay na journal entry.", vi: "Chưa có bút toán sổ kế toán liên quan." },

  // --- Duplicate-transaction flag (Daftar Transaksi table) ---
  "transactions.duplicate.badge": { id: "Mirip Ganda", en: "Possible Duplicate", ms: "Mungkin Pendua", th: "อาจซ้ำ", fil: "Posibleng Duplicate", vi: "Có thể trùng lặp" },
  "transactions.duplicate.tooltip": {
    id: "Kasir, item, dan total sama persis dengan transaksi lain dalam rentang waktu berdekatan — cek kemungkinan transaksi ini terinput dua kali sebelum dianggap valid.",
    en: "Same cashier, items, and total as another transaction close in time — check whether this was accidentally entered twice before treating it as valid.",
    ms: "Juruwang, item, dan jumlah sama persis dengan transaksi lain dalam jarak masa yang dekat — semak kemungkinan transaksi ini dimasukkan dua kali sebelum dianggap sah.",
    th: "แคชเชียร์ รายการ และยอดรวมเหมือนกับธุรกรรมอื่นในช่วงเวลาใกล้เคียงกัน — ตรวจสอบว่าธุรกรรมนี้ถูกบันทึกซ้ำสองครั้งหรือไม่ก่อนถือว่าถูกต้อง",
    fil: "Parehong cashier, item, at total sa ibang transaksyon na malapit ang oras — tingnan kung baka aksidenteng na-input nang dalawang beses ito bago ituring na valid.",
    vi: "Cùng thu ngân, mặt hàng và tổng tiền với một giao dịch khác gần thời điểm — kiểm tra xem giao dịch này có bị nhập trùng hai lần không trước khi xem là hợp lệ.",
  },

  // --- Payment method + amount correction (Owner/Superuser only) ---
  "transactions.payment.editMethod": { id: "Koreksi", en: "Correct", ms: "Betulkan", th: "แก้ไข", fil: "Itama", vi: "Sửa" },
  "transactions.payment.saveMethod": { id: "Simpan", en: "Save", ms: "Simpan", th: "บันทึก", fil: "I-save", vi: "Lưu" },
  "transactions.payment.cancelEdit": { id: "Batal", en: "Cancel", ms: "Batal", th: "ยกเลิก", fil: "Kanselahin", vi: "Hủy" },
  "transactions.payment.editHint": {
    id: "Untuk memperbaiki kasir yang salah pilih metode (mis. tercatat QRIS padahal terima Cash) atau nominal yang sudah tidak cocok dengan total setelah koreksi lain. Sistem otomatis membatalkan & memposting ulang jurnal penjualan order ini dengan data yang benar.",
    en: "For fixing a cashier who picked the wrong method (e.g. recorded as QRIS but cash was actually received) or an amount that no longer matches the total after another correction. The system automatically voids and reposts this order's sales journal with the corrected data.",
    ms: "Untuk membetulkan juruwang yang tersilap pilih kaedah (cth. direkodkan QRIS sedangkan tunai yang diterima) atau jumlah yang sudah tidak sepadan dengan jumlah keseluruhan selepas pembetulan lain. Sistem secara automatik membatalkan & memposkan semula jurnal jualan order ini dengan data yang betul.",
    th: "สำหรับแก้ไขกรณีแคชเชียร์เลือกวิธีการชำระผิด (เช่น บันทึกเป็น QRIS แต่จริงๆ รับเป็นเงินสด) หรือจำนวนเงินที่ไม่ตรงกับยอดรวมอีกต่อไปหลังการแก้ไขอื่น ระบบจะยกเลิกและโพสต์สมุดบัญชีการขายของออเดอร์นี้ใหม่โดยอัตโนมัติด้วยข้อมูลที่ถูกต้อง",
    fil: "Para itama ang cashier na napiling maling paraan (hal. naitala bilang QRIS pero cash pala ang natanggap) o halagang hindi na tugma sa total pagkatapos ng ibang pagwawasto. Awtomatikong ibi-void at ire-repost ng sistema ang sales journal ng order na ito gamit ang tamang datos.",
    vi: "Dùng để sửa lỗi thu ngân chọn sai phương thức (vd. ghi là QRIS nhưng thực tế nhận tiền mặt) hoặc số tiền không còn khớp với tổng sau một lần sửa khác. Hệ thống sẽ tự động hủy và đăng lại sổ nhật ký bán hàng của đơn này với dữ liệu đúng.",
  },
  "transactions.payment.correctSuccess": { id: "Pembayaran berhasil dikoreksi.", en: "Payment corrected successfully.", ms: "Pembayaran berjaya dibetulkan.", th: "แก้ไขการชำระเงินสำเร็จแล้ว", fil: "Matagumpay na naitama ang bayad.", vi: "Đã sửa thanh toán thành công." },
  "transactions.payment.correctingProgress": {
    id: "Menyimpan koreksi pembayaran & memposting ulang jurnal...",
    en: "Saving payment correction & reposting journal...",
    ms: "Menyimpan pembetulan pembayaran & memposkan semula jurnal...",
    th: "กำลังบันทึกการแก้ไขการชำระเงินและโพสต์สมุดบัญชีใหม่...",
    fil: "Sine-save ang pagwawasto sa bayad & ire-repost ang journal...",
    vi: "Đang lưu bản sửa thanh toán & đăng lại sổ nhật ký...",
  },
  "transactions.payment.invalidAmount": { id: "Nominal pembayaran tidak valid.", en: "Invalid payment amount.", ms: "Jumlah pembayaran tidak sah.", th: "จำนวนเงินชำระไม่ถูกต้อง", fil: "Hindi valid na halaga ng bayad.", vi: "Số tiền thanh toán không hợp lệ." },

  // --- Rental charge correction (Owner/Superuser only) ---
  "transactions.rental.editAmount": { id: "Koreksi Nominal", en: "Correct Amount", ms: "Betulkan Jumlah", th: "แก้ไขจำนวนเงิน", fil: "Itama ang Halaga", vi: "Sửa số tiền" },
  "transactions.rental.editHint": {
    id: "Untuk memperbaiki tagihan rental yang salah (mis. karena harga paket promo berubah saat sesi masih berjalan). Sistem otomatis membatalkan & memposting ulang jurnal penjualan order ini dengan nominal yang benar.",
    en: "For fixing a wrong rental charge (e.g. the package/promo price changed while the session was still running). The system automatically voids and reposts this order's sales journal with the corrected amount.",
    ms: "Untuk membetulkan caj sewa yang salah (cth. harga pakej promo berubah semasa sesi masih berjalan). Sistem secara automatik membatalkan & memposkan semula jurnal jualan order ini dengan jumlah yang betul.",
    th: "สำหรับแก้ไขค่าเช่าที่ผิดพลาด (เช่น ราคาแพ็กเกจ/โปรโมชันเปลี่ยนขณะเซสชันยังทำงานอยู่) ระบบจะยกเลิกและโพสต์สมุดบัญชีการขายของออเดอร์นี้ใหม่โดยอัตโนมัติด้วยจำนวนที่ถูกต้อง",
    fil: "Para itama ang maling singil sa rental (hal. nagbago ang presyo ng package/promo habang tumatakbo pa ang session). Awtomatikong ibi-void at ire-repost ng sistema ang sales journal ng order na ito gamit ang tamang halaga.",
    vi: "Dùng để sửa lỗi phí thuê sai (vd. giá gói/khuyến mãi thay đổi trong khi phiên vẫn đang chạy). Hệ thống sẽ tự động hủy và đăng lại sổ nhật ký bán hàng của đơn này với số tiền đúng.",
  },
  "transactions.rental.invalidAmount": { id: "Nominal tidak valid.", en: "Invalid amount.", ms: "Jumlah tidak sah.", th: "จำนวนเงินไม่ถูกต้อง", fil: "Hindi valid na halaga.", vi: "Số tiền không hợp lệ." },
  "transactions.rental.correctSuccess": { id: "Nominal rental berhasil dikoreksi.", en: "Rental amount corrected successfully.", ms: "Jumlah sewa berjaya dibetulkan.", th: "แก้ไขจำนวนค่าเช่าสำเร็จแล้ว", fil: "Matagumpay na naitama ang halaga ng rental.", vi: "Đã sửa số tiền thuê thành công." },
  "transactions.rental.correctingProgress": {
    id: "Menyimpan koreksi nominal & memposting ulang jurnal...",
    en: "Saving amount correction & reposting journal...",
    ms: "Menyimpan pembetulan jumlah & memposkan semula jurnal...",
    th: "กำลังบันทึกการแก้ไขจำนวนเงินและโพสต์สมุดบัญชีใหม่...",
    fil: "Sine-save ang pagwawasto ng halaga & ire-repost ang journal...",
    vi: "Đang lưu bản sửa số tiền & đăng lại sổ nhật ký...",
  },
  "transactions.rental.startTime": { id: "Mulai", en: "Start", ms: "Mula", th: "เริ่ม", fil: "Simula", vi: "Bắt đầu" },
  "transactions.rental.stopTime": { id: "Berhenti", en: "Stop", ms: "Henti", th: "สิ้นสุด", fil: "Hinto", vi: "Kết thúc" },

  // --- Per-item delete on an already-paid order (Owner/Superuser only) — e.g. removing a
  // genuinely duplicate rental line left over from merging several TVs'/sessions' bills into one
  // order. ---
  "transactions.item.delete": { id: "Hapus", en: "Delete", ms: "Padam", th: "ลบ", fil: "Tanggalin", vi: "Xóa" },
  "transactions.item.deletedTag": { id: "(dihapus)", en: "(deleted)", ms: "(dipadam)", th: "(ลบแล้ว)", fil: "(tinanggal)", vi: "(đã xóa)" },
  "transactions.item.confirmDelete": {
    id: 'Hapus item "{desc}" ({amount}) dari transaksi ini? Sistem otomatis membatalkan & memposting ulang jurnal penjualan order ini tanpa item ini. Tidak bisa dibatalkan.',
    en: 'Delete item "{desc}" ({amount}) from this transaction? The system automatically voids and reposts this order\'s sales journal without this item. Cannot be undone.',
    ms: 'Padam item "{desc}" ({amount}) daripada transaksi ini? Sistem secara automatik membatalkan & memposkan semula jurnal jualan order ini tanpa item ini. Tidak boleh dibatalkan.',
    th: 'ลบรายการ "{desc}" ({amount}) ออกจากรายการนี้หรือไม่? ระบบจะยกเลิกและโพสต์สมุดบัญชีการขายของออเดอร์นี้ใหม่โดยไม่มีรายการนี้โดยอัตโนมัติ ไม่สามารถย้อนกลับได้',
    fil: 'Tanggalin ang item na "{desc}" ({amount}) mula sa transaksyong ito? Awtomatikong ibi-void at ire-repost ng sistema ang sales journal ng order na ito nang wala ang item na ito. Hindi na maaaring bawiin.',
    vi: 'Xóa mục "{desc}" ({amount}) khỏi giao dịch này? Hệ thống sẽ tự động hủy và đăng lại sổ nhật ký bán hàng của đơn này mà không có mục này. Không thể hoàn tác.',
  },
  "transactions.item.deleteSuccess": { id: "Item berhasil dihapus dari transaksi.", en: "Item deleted from the transaction successfully.", ms: "Item berjaya dipadam daripada transaksi.", th: "ลบรายการออกจากรายการสำเร็จแล้ว", fil: "Matagumpay na natanggal ang item mula sa transaksyon.", vi: "Đã xóa mục khỏi giao dịch thành công." },
  "transactions.item.deletingProgress": {
    id: "Menghapus item & memposting ulang jurnal...",
    en: "Deleting item & reposting journal...",
    ms: "Memadam item & memposkan semula jurnal...",
    th: "กำลังลบรายการและโพสต์สมุดบัญชีใหม่...",
    fil: "Tinatanggal ang item & ire-repost ang journal...",
    vi: "Đang xóa mục & đăng lại sổ nhật ký...",
  },

  // ---- Shared network/error-catch strings for the correction modals (savePaymentMethod,
  // saveRentalAmount, deleteItem) — these were previously plain Indonesian template literals.
  "transactions.error.unknownError": { id: "kesalahan tidak diketahui", en: "unknown error", ms: "ralat tidak diketahui", th: "ข้อผิดพลาดที่ไม่ทราบสาเหตุ", fil: "hindi kilalang error", vi: "lỗi không xác định" },
  "transactions.error.networkSavePayment": {
    id: "Gagal menyimpan koreksi: {msg}. Cek koneksi internet lalu coba lagi.",
    en: "Failed to save correction: {msg}. Check your internet connection and try again.",
    ms: "Gagal menyimpan pembetulan: {msg}. Semak sambungan internet dan cuba lagi.",
    th: "บันทึกการแก้ไขไม่สำเร็จ: {msg} ตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองอีกครั้ง",
    fil: "Nabigong i-save ang pagwawasto: {msg}. Suriin ang internet connection at subukan ulit.",
    vi: "Lưu bản sửa thất bại: {msg}. Kiểm tra kết nối internet rồi thử lại.",
  },
  "transactions.error.networkDeleteItem": {
    id: "Gagal menghapus item: {msg}. Cek koneksi internet lalu coba lagi.",
    en: "Failed to delete item: {msg}. Check your internet connection and try again.",
    ms: "Gagal memadam item: {msg}. Semak sambungan internet dan cuba lagi.",
    th: "ลบรายการไม่สำเร็จ: {msg} ตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองอีกครั้ง",
    fil: "Nabigong tanggalin ang item: {msg}. Suriin ang internet connection at subukan ulit.",
    vi: "Xóa mục thất bại: {msg}. Kiểm tra kết nối internet rồi thử lại.",
  },
  "transactions.error.nonJsonResponse": {
    id: "Server merespons status {status} tanpa isi JSON (kemungkinan endpoint belum ter-deploy atau error server) — coba refresh halaman, dan jika masih gagal, hubungi tim teknis.",
    en: "Server responded with status {status} with no JSON body (the endpoint may not be deployed yet, or the server errored) — try refreshing the page, and contact technical support if it still fails.",
    ms: "Pelayan membalas status {status} tanpa kandungan JSON (kemungkinan endpoint belum digunakan atau ralat pelayan) — cuba muat semula halaman, dan jika masih gagal, hubungi pasukan teknikal.",
    th: "เซิร์ฟเวอร์ตอบกลับสถานะ {status} โดยไม่มีเนื้อหา JSON (endpoint อาจยังไม่ได้ deploy หรือเซิร์ฟเวอร์ผิดพลาด) — ลองรีเฟรชหน้า แล้วติดต่อทีมเทคนิคหากยังไม่สำเร็จ",
    fil: "Sumagot ang server ng status {status} nang walang JSON body (posibleng hindi pa na-deploy ang endpoint o may error ang server) — subukang i-refresh ang page, at kontakin ang technical team kung patuloy pa ring nabibigo.",
    vi: "Máy chủ phản hồi trạng thái {status} không có nội dung JSON (endpoint có thể chưa được triển khai hoặc máy chủ lỗi) — thử tải lại trang, và liên hệ đội kỹ thuật nếu vẫn thất bại.",
  },
  "transactions.error.genericFailStatus": {
    id: "Gagal (status {status}).",
    en: "Failed (status {status}).",
    ms: "Gagal (status {status}).",
    th: "ล้มเหลว (สถานะ {status})",
    fil: "Nabigo (status {status}).",
    vi: "Thất bại (trạng thái {status}).",
  },
  "transactions.viewOnly": {
    id: "Mode lihat saja — Anda bisa melihat transaksi dan mencetak struk, tetapi tidak bisa mengubah, membatalkan, atau menghapus transaksi.",
    en: "View-only mode — you can see transactions and print receipts, but you can't edit, cancel, or delete transactions.",
    ms: "Mod lihat sahaja — anda boleh melihat transaksi dan mencetak resit, tetapi tidak boleh mengubah, membatalkan atau memadam transaksi.",
    th: "โหมดดูอย่างเดียว — ดูธุรกรรมและพิมพ์ใบเสร็จได้ แต่แก้ไข ยกเลิก หรือลบธุรกรรมไม่ได้",
    fil: "View-only mode — makikita mo ang mga transaksyon at makakapag-print ng resibo, pero hindi ka makakapag-edit, makakapagkansela, o makakapagbura ng transaksyon.",
    vi: "Chế độ chỉ xem — bạn xem được giao dịch và in hóa đơn, nhưng không thể sửa, hủy hoặc xóa giao dịch.",
  },
  "transactions.crossDay.rowHint": { id: "Sesi melewati tengah malam: pendapatan rentalnya dibagi per menit ke tiap tanggal (sama dengan Laba Rugi). Transaksinya tetap satu, di hari sesi selesai.", en: "The session ran past midnight: its rental revenue is split by minute across the dates (same as Profit & Loss). It stays one transaction, on the day the session ended.", ms: "Sesi melepasi tengah malam: hasil sewanya dibahagi ikut minit ke setiap tarikh (sama dengan Untung Rugi). Transaksinya tetap satu, pada hari sesi tamat.", th: "เซสชันข้ามเที่ยงคืน: รายได้ค่าเช่าแบ่งตามนาทีไปแต่ละวัน (ตรงกับงบกำไรขาดทุน) ยังเป็นรายการเดียวในวันที่เซสชันจบ", fil: "Lumampas ng hatinggabi ang session: hinahati kada minuto ang kita sa renta sa bawat petsa (pareho sa Profit & Loss). Iisang transaksyon pa rin, sa araw na natapos ang session.", vi: "Phiên chơi qua nửa đêm: doanh thu thuê được chia theo phút cho từng ngày (khớp Lãi lỗ). Vẫn là một giao dịch, vào ngày phiên kết thúc." },
  "transactions.crossDay.minutes": { id: "{n} mnt", en: "{n} min", ms: "{n} min", th: "{n} นาที", fil: "{n} min", vi: "{n} phút" },
  "transactions.crossDay.rowBadgeTitle": { id: "Lintas tengah malam", en: "Past midnight", ms: "Melepasi tengah malam", th: "ข้ามเที่ยงคืน", fil: "Lampas hatinggabi", vi: "Qua nửa đêm" },

  // --- Label lintas-BATAS PERIODE (minggu/bulan/tahun) — bukan per hari. Hanya tampil untuk sesi
  // yang melewati batas periode yang dipilih. ---
  "transactions.crossPeriod.week": { id: "minggu", en: "week", ms: "minggu", th: "สัปดาห์", fil: "linggo", vi: "tuần" },
  "transactions.crossPeriod.month": { id: "bulan", en: "month", ms: "bulan", th: "เดือน", fil: "buwan", vi: "tháng" },
  "transactions.crossPeriod.year": { id: "tahun", en: "year", ms: "tahun", th: "ปี", fil: "taon", vi: "năm" },
  "transactions.crossPeriod.title": { id: "Lintas {unit}", en: "Across {unit} boundary", ms: "Melepasi {unit}", th: "ข้าม{unit}", fil: "Lampas sa {unit}", vi: "Qua ranh giới {unit}" },
  "transactions.crossPeriod.before": { id: "Sebelum periode", en: "Before period", ms: "Sebelum tempoh", th: "ก่อนช่วงนี้", fil: "Bago ang panahon", vi: "Trước kỳ" },
  "transactions.crossPeriod.in": { id: "Dalam periode", en: "In period", ms: "Dalam tempoh", th: "ในช่วงนี้", fil: "Sa loob ng panahon", vi: "Trong kỳ" },
  "transactions.crossPeriod.hint": {
    id: "Sesi ini melewati batas periode: sebagian pendapatannya jatuh di periode sebelumnya. Dibagi per menit (sama dengan Laba Rugi); transaksinya tetap satu.",
    en: "This session crosses the period boundary: part of its revenue falls in the previous period. Split by the minute (same as Profit & Loss); it stays one transaction.",
    ms: "Sesi ini melepasi sempadan tempoh: sebahagian hasilnya jatuh dalam tempoh sebelumnya. Dibahagi ikut minit (sama dengan Untung Rugi); transaksinya tetap satu.",
    th: "เซสชันนี้ข้ามขอบเขตของช่วงเวลา: รายได้บางส่วนตกอยู่ในช่วงก่อนหน้า แบ่งตามนาที (ตรงกับงบกำไรขาดทุน) ยังเป็นรายการเดียว",
    fil: "Lumalampas ang session na ito sa hangganan ng panahon: may bahagi ng kita na nasa nakaraang panahon. Hinati kada minuto (pareho sa Profit & Loss); iisang transaksyon pa rin.",
    vi: "Phiên này vượt qua ranh giới kỳ: một phần doanh thu rơi vào kỳ trước. Chia theo phút (khớp Lãi lỗ); vẫn là một giao dịch.",
  },

  // --- Pengelompokan kartu ringkasan: Pendapatan Diakui (akrual) vs Uang Masuk (kas) ---
  "transactions.group.recognized.title": { id: "Pendapatan Diakui", en: "Recognized Revenue", ms: "Hasil Diiktiraf", th: "รายได้ที่รับรู้", fil: "Kinikilalang Kita", vi: "Doanh thu ghi nhận" },
  "transactions.group.recognized.subtitle": {
    id: "Nilai jasa/barang yang dinikmati pada periode ini. Sewa yang melewati tengah malam dibagi per menit ke tiap tanggal — sama dengan Laba Rugi. Ini yang dipakai untuk melihat untung/pendapatan, bukan isi laci kasir.",
    en: "The value of services/goods consumed in this period. Rentals that run past midnight are split by the minute across each date — matching Profit & Loss. Use this to read revenue/profit, not the cash drawer.",
    ms: "Nilai perkhidmatan/barang yang dinikmati dalam tempoh ini. Sewa yang melepasi tengah malam dibahagi ikut minit ke setiap tarikh — sama dengan Untung Rugi. Guna ini untuk melihat hasil/untung, bukan isi laci tunai.",
    th: "มูลค่าบริการ/สินค้าที่ใช้ในช่วงนี้ การเช่าที่ข้ามเที่ยงคืนจะถูกแบ่งตามนาทีไปแต่ละวัน — ตรงกับงบกำไรขาดทุน ใช้ดูรายได้/กำไร ไม่ใช่เงินในลิ้นชัก",
    fil: "Ang halaga ng serbisyo/produktong nagamit sa panahong ito. Ang mga rentang lumampas ng hatinggabi ay hinahati kada minuto sa bawat petsa — pareho sa Profit & Loss. Ito ang gamitin para sa kita/tubo, hindi ang laman ng cash drawer.",
    vi: "Giá trị dịch vụ/hàng hóa đã dùng trong kỳ này. Khoản thuê chạy qua nửa đêm được chia theo phút cho từng ngày — khớp Lãi lỗ. Dùng mục này để xem doanh thu/lợi nhuận, không phải tiền trong ngăn kéo.",
  },
  "transactions.group.cashIn.title": { id: "Uang Masuk (Kas)", en: "Cash In", ms: "Wang Masuk (Tunai)", th: "เงินเข้า (เงินสด)", fil: "Pumasok na Pera (Cash)", vi: "Tiền vào (Tiền mặt)" },
  "transactions.group.cashIn.subtitle": {
    id: "Uang yang benar-benar diterima pada periode ini, dikelompokkan per metode bayar (basis tanggal pembayaran). Untuk sesi lintas tengah malam, seluruh pembayaran tetap utuh di hari dibayar — tidak dibagi.",
    en: "The money actually received in this period, grouped by payment method (based on the payment date). For sessions past midnight, the whole payment stays on the day it was paid — it is not split.",
    ms: "Wang yang benar-benar diterima dalam tempoh ini, dikumpulkan mengikut kaedah bayaran (berdasarkan tarikh bayaran). Untuk sesi melepasi tengah malam, keseluruhan bayaran kekal pada hari ia dibayar — tidak dibahagi.",
    th: "เงินที่ได้รับจริงในช่วงนี้ จัดกลุ่มตามวิธีชำระเงิน (อิงวันที่ชำระ) สำหรับเซสชันข้ามเที่ยงคืน ยอดชำระทั้งหมดอยู่ในวันที่จ่าย — ไม่ถูกแบ่ง",
    fil: "Ang perang talagang natanggap sa panahong ito, nakagrupo kada paraan ng bayad (batay sa petsa ng bayad). Para sa mga session lampas hatinggabi, buo ang bayad sa araw na binayaran — hindi hinahati.",
    vi: "Số tiền thực sự nhận được trong kỳ này, nhóm theo phương thức thanh toán (theo ngày thanh toán). Với phiên qua nửa đêm, toàn bộ khoản thanh toán giữ nguyên ở ngày đã trả — không bị chia.",
  },
  "transactions.group.cashIn.empty": { id: "Belum ada pembayaran diterima pada periode ini.", en: "No payments received in this period yet.", ms: "Belum ada bayaran diterima dalam tempoh ini.", th: "ยังไม่มีการรับชำระเงินในช่วงนี้", fil: "Wala pang bayad na natanggap sa panahong ito.", vi: "Chưa nhận khoản thanh toán nào trong kỳ này." },
  "transactions.reconcileNote": {
    id: "Pendapatan Diakui {gross} vs Uang Masuk {cash} berbeda {diff} — ini normal, bukan selisih kas. Rinciannya: porsi sesi lintas periode {cross} + transaksi belum lunas/sebagian & beda waktu bayar {other}. Uang yang benar-benar diterima tetap utuh di Uang Masuk, dan Pendapatan Diakui cocok dengan Laba Rugi.",
    en: "Recognized Revenue {gross} vs Cash In {cash} differ by {diff} — this is normal, not a cash shortfall. Breakdown: cross-period session portion {cross} + unpaid/partial transactions & payment-timing differences {other}. The money actually received stays intact under Cash In, and Recognized Revenue matches Profit & Loss.",
    ms: "Hasil Diiktiraf {gross} vs Wang Masuk {cash} berbeza {diff} — ini normal, bukan kekurangan tunai. Perincian: bahagian sesi lintas tempoh {cross} + transaksi belum lunas/sebahagian & beza masa bayaran {other}. Wang yang benar-benar diterima kekal utuh dalam Wang Masuk, dan Hasil Diiktiraf sepadan dengan Untung Rugi.",
    th: "รายได้ที่รับรู้ {gross} กับ เงินเข้า {cash} ต่างกัน {diff} — เป็นเรื่องปกติ ไม่ใช่เงินขาด รายละเอียด: ส่วนของเซสชันข้ามช่วงเวลา {cross} + รายการที่ยังไม่ชำระ/ชำระบางส่วน และเวลาชำระต่างกัน {other} เงินที่ได้รับจริงยังอยู่ครบใน เงินเข้า และรายได้ที่รับรู้ตรงกับงบกำไรขาดทุน",
    fil: "Magkaiba ang Kinikilalang Kita {gross} at Pumasok na Pera {cash} ng {diff} — normal ito, hindi kakulangan sa cash. Breakdown: bahagi ng session na lampas-panahon {cross} + mga transaksyong hindi pa/bahagyang bayad at pagkakaiba sa oras ng bayad {other}. Buo pa rin ang perang talagang natanggap sa Pumasok na Pera, at tumutugma ang Kinikilalang Kita sa Profit & Loss.",
    vi: "Doanh thu ghi nhận {gross} và Tiền vào {cash} chênh nhau {diff} — điều này bình thường, không phải thiếu hụt tiền mặt. Chi tiết: phần phiên vượt kỳ {cross} + giao dịch chưa/thanh toán một phần & chênh lệch thời điểm thanh toán {other}. Số tiền thực nhận vẫn nguyên trong Tiền vào, và Doanh thu ghi nhận khớp Lãi lỗ.",
  },
  "transactions.crossDay.inPeriod": { id: "Dihitung di periode ini: {amount} ({n} mnt)", en: "Counted in this period: {amount} ({n} min)", ms: "Dikira dalam tempoh ini: {amount} ({n} min)", th: "นับในช่วงนี้: {amount} ({n} นาที)", fil: "Binilang sa panahong ito: {amount} ({n} min)", vi: "Tính trong kỳ này: {amount} ({n} phút)" },
  "transactions.crossDay.title": { id: "Sesi lintas tengah malam — dibagi per menit", en: "Sessions past midnight — split by minute", ms: "Sesi melepasi tengah malam — dibahagi ikut minit", th: "เซสชันข้ามเที่ยงคืน — แบ่งตามนาที", fil: "Mga session lampas hatinggabi — hinati kada minuto", vi: "Phiên qua nửa đêm — chia theo phút" },
  "transactions.crossDay.summary": { id: "Gross Sales = total baris tabel {table} − porsi menit di luar periode {out} + porsi sesi yang selesai sesudah periode {in} = {gross}. Rental Revenue ikut disesuaikan, sama dengan Laba Rugi.", en: "Gross Sales = table rows total {table} − minutes outside this period {out} + share of sessions ending after this period {in} = {gross}. Rental Revenue is adjusted the same way, matching Profit & Loss.", ms: "Jualan Kasar = jumlah baris jadual {table} − bahagian minit di luar tempoh {out} + bahagian sesi yang tamat selepas tempoh {in} = {gross}. Hasil Sewa turut diselaraskan, sama dengan Untung Rugi.", th: "ยอดขายรวม = ยอดแถวในตาราง {table} − ส่วนนาทีนอกช่วง {out} + ส่วนของเซสชันที่จบหลังช่วงนี้ {in} = {gross} รายได้ค่าเช่าปรับแบบเดียวกัน ตรงกับงบกำไรขาดทุน", fil: "Gross Sales = kabuuan ng mga hilera {table} − bahaging minuto sa labas ng panahon {out} + bahagi ng session na natapos pagkatapos {in} = {gross}. Inayos din ang Rental Revenue, pareho sa Profit & Loss.", vi: "Doanh thu gộp = tổng các dòng bảng {table} − phần phút ngoài kỳ {out} + phần phiên kết thúc sau kỳ {in} = {gross}. Doanh thu thuê được điều chỉnh tương tự, khớp Lãi lỗ." },
  "transactions.crossDay.carriedInTitle": { id: "Sesi yang berjalan di periode ini tetapi selesai sesudahnya (transaksinya tampil di tanggal selesai):", en: "Sessions that ran in this period but ended after it (their transaction shows on the end date):", ms: "Sesi yang berjalan dalam tempoh ini tetapi tamat selepasnya (transaksinya dipaparkan pada tarikh tamat):", th: "เซสชันที่เล่นในช่วงนี้แต่จบหลังจากนั้น (รายการแสดงในวันที่จบ):", fil: "Mga session na tumakbo sa panahong ito pero natapos pagkatapos (lumalabas ang transaksyon sa petsa ng pagtatapos):", vi: "Các phiên chạy trong kỳ này nhưng kết thúc sau đó (giao dịch hiển thị ở ngày kết thúc):" },
  "transactions.detail.txDate": { id: "Tanggal transaksi:", en: "Transaction date:", ms: "Tarikh transaksi:", th: "วันที่ทำรายการ:", fil: "Petsa ng transaksyon:", vi: "Ngày giao dịch:" },
  "transactions.detail.recordedAt": { id: "Dicatat sistem:", en: "Recorded by system:", ms: "Direkod sistem:", th: "บันทึกโดยระบบ:", fil: "Naitala ng sistema:", vi: "Hệ thống ghi lúc:" },
  "transactions.date.edit": { id: "Koreksi tanggal", en: "Correct date", ms: "Betulkan tarikh", th: "แก้ไขวันที่", fil: "Itama ang petsa", vi: "Sửa ngày" },
  "transactions.date.hint": { id: "Untuk transaksi yang tercatat di tanggal salah (mis. jam HP kasir keliru atau diinput belakangan). Pendapatan, HPP, jam sesi rental, dan kartu stok order ini ikut pindah. Waktu pembayaran & shift kasir tidak berubah.", en: "For a transaction recorded on the wrong date (e.g. the cashier phone clock was wrong or it was entered later). Revenue, COGS, rental session times and this order's stock card rows move with it. Payment time and cashier shift do not change.", ms: "Untuk transaksi yang direkod pada tarikh salah (cth. jam telefon juruwang salah atau dimasukkan kemudian). Pendapatan, HPP, masa sesi sewa, dan kad stok pesanan ini turut berpindah. Masa bayaran & syif juruwang tidak berubah.", th: "สำหรับรายการที่บันทึกผิดวัน (เช่น นาฬิกามือถือแคชเชียร์ผิดหรือบันทึกย้อนหลัง) รายได้ ต้นทุนขาย เวลาเซสชันเช่า และบัตรสต็อกของออร์เดอร์นี้จะย้ายตาม เวลาชำระเงินและกะแคชเชียร์ไม่เปลี่ยน", fil: "Para sa transaksyong naitala sa maling petsa (hal. mali ang oras ng phone ng cashier o inilagay nang huli). Kasamang lilipat ang kita, COGS, oras ng rental session at stock card ng order na ito. Hindi nagbabago ang oras ng bayad at shift ng cashier.", vi: "Dành cho giao dịch ghi sai ngày (vd. giờ điện thoại thu ngân sai hoặc nhập muộn). Doanh thu, giá vốn, giờ phiên thuê và thẻ kho của đơn này cùng chuyển. Thời gian thanh toán & ca thu ngân không đổi." },
  "transactions.date.reasonPlaceholder": { id: "Alasan (mis. jam HP kasir salah)", en: "Reason (e.g. cashier phone clock was wrong)", ms: "Alasan (cth. jam telefon juruwang salah)", th: "เหตุผล (เช่น นาฬิกามือถือแคชเชียร์ผิด)", fil: "Dahilan (hal. mali ang oras ng phone ng cashier)", vi: "Lý do (vd. giờ điện thoại thu ngân sai)" },
  "transactions.date.required": { id: "Isi tanggal & jam yang benar.", en: "Enter the correct date & time.", ms: "Isi tarikh & masa yang betul.", th: "กรอกวันที่และเวลาที่ถูกต้อง", fil: "Ilagay ang tamang petsa at oras.", vi: "Nhập ngày & giờ đúng." },
  "transactions.date.reasonRequired": { id: "Tulis alasan koreksi tanggal.", en: "Write a reason for the date correction.", ms: "Tulis alasan pembetulan tarikh.", th: "กรอกเหตุผลในการแก้ไขวันที่", fil: "Isulat ang dahilan ng pagtatama ng petsa.", vi: "Ghi lý do sửa ngày." },
  "transactions.date.confirm": { id: "Pindahkan transaksi ini ke {date}? Pendapatan, HPP, jam sesi rental, dan kartu stok order ini ikut pindah tanggal; jurnalnya dibatalkan & diposting ulang. Waktu pembayaran dan shift kasir tidak berubah. Tercatat di log audit.", en: "Move this transaction to {date}? Revenue, COGS, rental session times and this order's stock card rows move too; its journal is reversed & reposted. Payment time and cashier shift do not change. Recorded in the audit log.", ms: "Pindahkan transaksi ini ke {date}? Pendapatan, HPP, masa sesi sewa, dan kad stok pesanan ini turut berpindah; jurnalnya dibatalkan & diposkan semula. Masa bayaran dan syif juruwang tidak berubah. Direkod dalam log audit.", th: "ย้ายรายการนี้ไปวันที่ {date} หรือไม่? รายได้ ต้นทุนขาย เวลาเซสชันเช่า และบัตรสต็อกของออร์เดอร์นี้จะย้ายตาม รายการบัญชีจะถูกกลับรายการและลงใหม่ เวลาชำระเงินและกะแคชเชียร์ไม่เปลี่ยน บันทึกในบันทึกการตรวจสอบ", fil: "Ilipat ang transaksyong ito sa {date}? Kasamang lilipat ang kita, COGS, oras ng rental session at stock card ng order; ire-reverse at ipo-post muli ang journal. Hindi nagbabago ang oras ng bayad at shift ng cashier. Naitatala sa audit log.", vi: "Chuyển giao dịch này sang {date}? Doanh thu, giá vốn, giờ phiên thuê và thẻ kho của đơn cùng chuyển; bút toán được đảo & ghi lại. Thời gian thanh toán và ca thu ngân không đổi. Được ghi vào nhật ký kiểm toán." },
  "transactions.date.progress": { id: "Memindahkan tanggal & memposting ulang jurnal...", en: "Moving the date & reposting the journal...", ms: "Memindahkan tarikh & memposkan semula jurnal...", th: "กำลังย้ายวันที่และลงบัญชีใหม่...", fil: "Inililipat ang petsa at ipino-post muli ang journal...", vi: "Đang chuyển ngày & ghi lại bút toán..." },
  "transactions.date.success": { id: "Tanggal transaksi berhasil dikoreksi.", en: "Transaction date corrected.", ms: "Tarikh transaksi berjaya dibetulkan.", th: "แก้ไขวันที่รายการเรียบร้อย", fil: "Naitama ang petsa ng transaksyon.", vi: "Đã sửa ngày giao dịch." },

  // --- Ganti Produk (replace item) ---
  "transactions.item.replace": { id: "Ganti", en: "Replace", ms: "Ganti", th: "เปลี่ยน", fil: "Palitan", vi: "Đổi" },
  "transactions.item.replaceHint": {
    id: "Pilih produk pengganti — stok produk lama dikembalikan, stok produk baru dikurangi. Jurnal penjualan order ini otomatis dibatalkan & diposting ulang.",
    en: "Select a replacement product — old product stock is returned, new product stock is deducted. This order's sales journal is automatically reversed & reposted.",
    ms: "Pilih produk ganti — stok produk lama dikembalikan, stok produk baru ditolak. Jurnal jualan pesanan ini dibatalkan & diposkan semula secara automatik.",
    th: "เลือกสินค้าทดแทน — สต็อกสินค้าเดิมจะถูกคืน สต็อกสินค้าใหม่จะถูกหัก รายการบัญชีของออร์เดอร์นี้จะถูกกลับรายการและลงใหม่อัตโนมัติ",
    fil: "Pumili ng kapalit na produkto — ibabalik ang stock ng lumang produkto, ibabawas ang stock ng bagong produkto. Awtomatikong ire-reverse at ipo-post muli ang sales journal ng order na ito.",
    vi: "Chọn sản phẩm thay thế — tồn kho sản phẩm cũ được trả lại, tồn kho sản phẩm mới bị trừ. Bút toán bán hàng của đơn này tự động đảo & ghi lại.",
  },
  "transactions.item.selectProduct": { id: "Pilih produk...", en: "Select product...", ms: "Pilih produk...", th: "เลือกสินค้า...", fil: "Pumili ng produkto...", vi: "Chọn sản phẩm..." },
  "transactions.item.replaceProgress": {
    id: "Mengganti produk & memposting ulang jurnal...",
    en: "Replacing product & reposting journal...",
    ms: "Menukar produk & memposkan semula jurnal...",
    th: "กำลังเปลี่ยนสินค้าและลงบัญชีใหม่...",
    fil: "Pinapalitan ang produkto at ipino-post muli ang journal...",
    vi: "Đang đổi sản phẩm & ghi lại bút toán...",
  },
  "transactions.item.replaceSuccess": { id: "Produk berhasil diganti.", en: "Product replaced successfully.", ms: "Produk berjaya ditukar.", th: "เปลี่ยนสินค้าเรียบร้อย", fil: "Matagumpay na napalitan ang produkto.", vi: "Đã đổi sản phẩm thành công." },
  "transactions.item.qty": { id: "Jml", en: "Qty", ms: "Jml", th: "จำนวน", fil: "Qty", vi: "SL" },

  // --- Tambah Pembayaran (add payment split) ---
  "transactions.payment.addButton": { id: "+ Tambah Pembayaran", en: "+ Add Payment", ms: "+ Tambah Bayaran", th: "+ เพิ่มการชำระ", fil: "+ Dagdag Bayad", vi: "+ Thêm thanh toán" },
  "transactions.payment.addHint": {
    id: "Untuk menambah split pembayaran yang belum tercatat — mis. sebagian dibayar cash, sebagian QRIS, tapi yang QRIS belum diinput.",
    en: "To add a payment split that was not recorded — e.g. part was paid by cash, part by QRIS, but the QRIS part was not entered.",
    ms: "Untuk menambah pecahan bayaran yang belum direkod — cth. sebahagian dibayar tunai, sebahagian QRIS, tetapi QRIS belum dimasukkan.",
    th: "เพื่อเพิ่มส่วนชำระที่ยังไม่ได้บันทึก — เช่น จ่ายบางส่วนด้วยเงินสด บางส่วน QRIS แต่ QRIS ยังไม่ได้ลง",
    fil: "Para magdagdag ng payment split na hindi pa naitala — hal. bahagi ay binayaran ng cash, bahagi ng QRIS, pero ang QRIS ay hindi pa naipasok.",
    vi: "Để thêm phần thanh toán chưa được ghi — vd. một phần trả tiền mặt, một phần QRIS, nhưng phần QRIS chưa nhập.",
  },
  "transactions.payment.addProgress": {
    id: "Menambah pembayaran & memposting ulang jurnal...",
    en: "Adding payment & reposting journal...",
    ms: "Menambah bayaran & memposkan semula jurnal...",
    th: "กำลังเพิ่มการชำระและลงบัญชีใหม่...",
    fil: "Idinaragdag ang bayad at ipino-post muli ang journal...",
    vi: "Đang thêm thanh toán & ghi lại bút toán...",
  },
  "transactions.payment.addSuccess": { id: "Pembayaran berhasil ditambah.", en: "Payment added successfully.", ms: "Bayaran berjaya ditambah.", th: "เพิ่มการชำระเรียบร้อย", fil: "Matagumpay na naidagdag ang bayad.", vi: "Đã thêm thanh toán thành công." },
  "transactions.payment.amount": { id: "Nominal", en: "Amount", ms: "Jumlah", th: "จำนวนเงิน", fil: "Halaga", vi: "Số tiền" },
  "transactions.payment.depositWarning": {
    id: "Pembayaran DP (uang muka) tidak bisa dikoreksi otomatis — sudah tercatat terpisah sebagai liability dan mungkin sudah dipakai di jurnal sesi rental.",
    en: "Deposit (DP) payments cannot be automatically corrected — they are separately recorded as a liability and may have already been used in the rental session journal.",
    ms: "Bayaran DP (pendahuluan) tidak boleh dibetulkan secara automatik — sudah direkod secara berasingan sebagai liabiliti dan mungkin sudah digunakan dalam jurnal sesi sewa.",
    th: "การชำระเงินมัดจำ (DP) ไม่สามารถแก้ไขอัตโนมัติได้ — บันทึกแยกเป็นหนี้สินแล้วและอาจใช้ในรายการบัญชีของเซสชันเช่าแล้ว",
    fil: "Ang bayad na DP (deposito) ay hindi maaaring awtomatikong itama — hiwalay na naitala bilang liability at maaaring nagamit na sa journal ng rental session.",
    vi: "Thanh toán đặt cọc (DP) không thể tự động sửa — đã được ghi riêng là nợ phải trả và có thể đã dùng trong bút toán phiên thuê.",
  },
});
