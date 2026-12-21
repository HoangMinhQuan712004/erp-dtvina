# Bán hàng đợt 3, pha 1: phần máy chủ (chỉ file mới)

Đặc tả: [dot-3-hoa-don.md](dot-3-hoa-don.md). Pha 1 chỉ thêm file mới; chưa sửa file cũ nào. Pha 2 nối vào app theo các điểm ở mục 3.

## 1. Đã làm

| File | Việc |
| --- | --- |
| `database/main/migrations/202612260700_sales_invoice_chain.ts` | Cột đầu phiếu `updateStock`, `setWarehouse`, `salesOrder`, `deliveryNote`, `updateOrderInvoiced`, `costOfGoods`; cột dòng `salesOrder`, `soDetail`, `deliveryNote`, `dnDetail`, `warehouse`, `batchNo`, `serialNo`, `incomingRate`, `deliveredQty`, `expenseAccount`; quan hệ `…Record`; chỉ mục; trigram PG cho `batchNo`. Tên 202612260700 vì 202612240400 trong đặc tả đã nằm trước các migration đã chạy. |
| `server/sales/invoice-errors.ts` | Mã lỗi riêng của hoá đơn (`SALES_INVOICE_ERRORS`) và hai loại cảnh báo. |
| `server/sales/invoice-chain.ts` | `fillSalesChain` (lấy đơn, phiếu, khách, loại tiền, tỷ giá từ nguồn của dòng), `checkSalesChain` (luật mục 6), `creditLimitApplies`. |
| `server/sales/invoice-progress.ts` | `writeSalesInvoiced` (đã lập hoá đơn của dòng đơn, dòng phiếu, `progressInvoiced` của phiếu, quy trình của đơn), `writeDeliveredWithInvoices`, `billableLines` (dòng còn lại để "Tạo ▾"). |
| `server/sales/invoice-stock.ts` | Dòng sổ kho của hoá đơn kiêm xuất kho, giá vốn đọc ngược về dòng và đầu phiếu, bút toán giá vốn Nợ 632 / Có 155, 156 (`salesCostLines`), `salesInvoiceComposer`, móc `salesStockHooks`, chặn huỷ khi có hoá đơn trả. |

Bút toán doanh thu (Nợ 131 / Có 511 / Có 3331 hoặc 33311) và đường tắt Kế toán (máy điền 131, 511, 33311) đã có sẵn ở `buildInvoiceLines` và `invoice-rules.ts`; pha 1 không đổi, chỉ có test khẳng định số (§7 của đặc tả) cho TT99 và TT133. `taxMode = plain` không cần dòng doanh thu riêng: khi bị chặn dòng thuế GTGT thì tổng thuế bằng 0 và bộ dựng ghi Nợ 131 / Có 511 đúng tổng tiền.

## 2. Điều đã đọc từ nguồn và khác đặc tả

Số dòng ERPNext của đặc tả (`:1205`, `:1277`) không khớp bản ở `/root/jobs/erpnext/erpnext`. Đã đối chiếu lại và dẫn đúng trong chú thích: `so_dn_required` 965-987, `validate_delivery_note` 1033-1044, `validate_closed_delivery_notes` 904-916, `validate_delivery_note_rows_billed_by_invoice` 918-938, `check_credit_limit` 718-737.

1. **`SALES_DELIVERY_BILLED`** là "dòng phiếu giao được lập từ một hoá đơn khác" (`against_sales_invoice` đã có và khác hoá đơn này), không phải "đã có hoá đơn khác lập từ phiếu"; phần đó thuộc `SALES_OVER_INVOICED`.
2. **`dnRequired`**: ERPNext coi `update_stock` là thoả; dòng của đơn bỏ qua phiếu giao (`skipDeliveryNote`) không cần phiếu. Đã làm đúng như vậy.
3. **Hạn mức nợ**: ERPNext chỉ kiểm khi khách bỏ qua kiểm ở đơn hoặc có dòng không đơn, không phiếu. Móc hiện có ở `server/providers/accounting-controls.ts:127` kiểm mọi hoá đơn bán; `creditLimitApplies` là điều kiện đúng. Hạn mức quá hạn (`overdueCrossing`) vẫn kiểm hết như ERPNext.
4. **Cờ miễn của khách** ở `SALES_ORDER_REQUIRED` (ERPNext `Customer.so_required`): ứng dụng chưa có trường này nên chưa có miễn; chỉ miễn hoá đơn trả.
5. **Phiếu thu/đối trừ khi huỷ**: huỷ hoá đơn giữ cách hiện có (`unlinkPaymentOnCancellationOfInvoice`); chỉ chặn khi có hoá đơn trả chưa huỷ (`SALES_HAS_NEXT_DOC`). Đặc tả viết thêm "thu tiền" nhưng móc `payments.ts` đã xử lý theo thiết lập.
6. **Lập hoá đơn sau ngày giao**: dựa vào NĐ254/2026 Điều 9 khoản 1 và 3 (`nd254-2026.txt:182,185`, đã đọc lại nguyên văn). Chưa tìm thấy mức phạt trong `storage/legal-sources/`; để cảnh báo, không chặn.
7. **Doanh thu `plain`** (phương án B) dựa vào ngoại lệ "không tách ngay được số thuế" của TT99 TK 511 mục 1.5.1 (`59646-1-20251573-157499.txt:407-413`) và TT133 Điều 41 + Điều 57 mục 1.5.1 (`tt133full.txt:2897-2914`, `:4046-4056`). Ghi giảm doanh thu định kỳ là việc của đợt 6.

## 3. Điểm nối của pha 2

- **`types.ts` (khai loại `salesInvoice`) / `invoice-fields.ts`**: thêm các cột của migration vào `SALES_HEADER_FIELDS`, `SALES_ITEM_FIELDS`; `process.from` của đơn và phiếu như đặc tả mục 2; `updateStock` chỉ hiện khi Kho bật (`server/features/manifest.ts`).
- **`server/accounting/invoice-build.ts`**:
  - `invoiceRules.lines`: gọi `fillSalesChain` rồi `checkSalesChain` (lấy `overrideRate` bằng `rightsOf`); `beforeCreate`/`beforeUpdate` xoá `SERVER_HEAD` như hoá đơn mua xoá `SERVER_HEADER`; cảnh báo trả về cho màn hình.
  - `InvoicePostingHooks`: thêm `extraLines?(context)` và `buildInvoiceLines` nối kết quả vào `out` (chỉ khi `spec.kind === 'sales'`), gọi `prepareLines` của `salesStockHooks` trước khi đọc dòng.
- **Provider**: `useStockGlComposer('salesInvoice', salesInvoiceComposer())`; `useInvoicePostingHooks` gọi `salesStockHooks(...).afterPost / afterCancel`; `afterDeliveryStep` (`delivery.ts`) và mọi nơi ghi `deliveredQty` của đơn đổi `writeDelivered` thành `writeDeliveredWithInvoices` (nếu không, một phiếu giao mới duyệt sẽ xoá phần hoá đơn kiêm xuất kho đã cộng vào đơn).
- **`accounting-controls.ts`**: điều kiện của móc hạn mức nợ dùng `creditLimitApplies`.
- **`documents/values.ts`, `routes/documents.ts`, `client/locales/sales/*`**: thêm `SalesInvoiceErrorReason` vào `DocumentErrorReason` (bỏ ép kiểu ở `refuseInvoice`), trộn `SALES_INVOICE_ERRORS` vào bảng mã ở `routes/documents.ts:109`, thêm chữ cho từng mã (ba ngôn ngữ) và cho hai cảnh báo.
- **`documents-indexes.test.ts`**: mỗi cột lọc khai ở pha 2 phải có trong migration này; nếu thiếu thì thêm một migration mới (đừng sửa file này sau khi đã gộp).
- **"Cần chú ý"** của trang chủ Bán hàng: "Phiếu giao chưa lập hoá đơn quá N ngày" đã có `unbilled-notice.tsx` cho phiếu; hoá đơn dùng cảnh báo `SALES_LATE_INVOICE`.

## 4. Giới hạn đã biết

- `ensureStockPosted` ghi sổ kho với tư cách hệ thống (`actorId = null`): ngữ cảnh dựng bút toán không có người bấm duyệt, nên việc kiểm ngày đóng băng và vai trò lùi ngày của sổ kho chưa áp cho người duyệt. Pha 2 nên chuyển lời gọi sang bước duyệt (nơi có `step.actorId`) nếu muốn kiểm như phiếu giao.
- Hoá đơn trả kiêm nhập kho (giá vốn bằng giá lúc xuất của hoá đơn gốc) thuộc đợt 4; `salesInvoiceVoucher` không ghi dòng kho cho hoá đơn trả.
- Mục 5 của đặc tả (cảnh báo hiện ở "Cần chú ý") cần truy vấn danh sách phiếu giao chưa lập hoá đơn; đã có ở trang chủ đợt 2.
