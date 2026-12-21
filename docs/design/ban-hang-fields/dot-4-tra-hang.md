# Bán hàng đợt 4 — Trả hàng bán

Hai chứng từ trả, không có bảng mới ngoài cột: **phiếu giao trả** (`deliveryNote` với `isReturn = true`, nhập kho lại) và **hoá đơn trả** (hoá đơn bán với `isReturn = true`, giảm doanh thu, hoàn công nợ). Chạy sau đợt 3; song song được với đợt 5. Khuôn: [mua-hang-fields/dot-4-tra-hang-va-chi-phi.md](../mua-hang-fields/dot-4-tra-hang-va-chi-phi.md), `client/pages/purchasing/return/`.

Nguồn ERPNext (v15): `controllers/sales_and_purchase_return.py` (`validate_return`:40, `validate_returned_items`:221), `delivery_note.py` (`make_sales_return`:1542), `sales_invoice.py`, `controllers/status_updater.py`.

## 1. Cách tạo

- Từ Phiếu giao: nút "Trả hàng" → phiếu giao trả, các dòng lấy từ phiếu gốc, **ô số lượng trả mặc định 0, người dùng gõ số dương** (như Mua hàng; hệ thống lưu âm). Dùng dãy số của phiếu gốc (hậu tố `-TH{n}`).
- Từ Hoá đơn bán: nút "Trả hàng / Giảm giá" → hoá đơn trả. Không có dòng hàng khi chỉ giảm giá (dòng "giảm giá" tiền, `qty = 1`, giá âm; theo TT99 TK 521 :1249-1264).
- Từ Đơn bán hàng không có nút trả; trả đi qua phiếu hoặc hoá đơn.
- Tab Liên kết ở phiếu gốc liệt kê mọi phiếu/hoá đơn trả.

## 2. Trường thêm

### 2.1 Phiếu giao trả (`deliveryNotes`)

Các cột `isReturn`, `returnAgainst` đã khai ở đợt 2. Thêm:

| cột | nhãn | kiểu | ghi chú |
| --- | --- | --- | --- |
| `returnReason` | Lý do trả | string 255 | nên chọn từ danh mục nhỏ (hàng lỗi, sai quy cách, khách đổi ý) |
| dòng `dnDetail` | Dòng phiếu gốc | link | bắt buộc khi có `returnAgainst` |
| dòng `returnedQty` (ở phiếu gốc) | Đã trả | decimal | máy |
| `incomingRate` | Giá vốn nhập lại | decimal | = giá vốn dòng gốc (selling_controller.py `set_incoming_rate`:639: phiếu trả độc lập thì lấy giá vốn mới nhất) |

### 2.2 Hoá đơn trả (`salesInvoices`)

| cột | nhãn | ghi chú |
| --- | --- | --- |
| `isReturn`, `returnAgainst` | Hoá đơn trả, Trả theo | |
| `einvoiceKind = 'adjustment'` | Loại hoá đơn điện tử | mặc định `adjustment` khi trả theo hoá đơn gốc (TT91/2026 Điều 10 c.1, mua-hang/tt91-2026.txt:177); đổi được sang `original` khi hai bên thoả thuận người mua lập |
| `einvoiceRefNumber`, `einvoiceRefSeries`, `einvoiceRefDate` | Hoá đơn gốc bị điều chỉnh | string/date | để chừa chỗ |
| `updateStock` | Nhập kho lại | boolean | bật được khi hoá đơn gốc kiêm xuất kho; tắt nếu phiếu giao trả riêng |
| `updateOrderInvoiced` | Trừ vào đơn bán | boolean | mặc định bật |

## 3. Luật kiểm

| Mã | HTTP | Khi nào | Nguồn |
| --- | --- | --- | --- |
| `SALES_RETURN_QTY_EXCEEDS` | 400 | số trả > đã giao trừ đã trả (khoá `(itemCode, dnDetail)`) | sales_and_purchase_return.py:221 |
| `SALES_RETURN_RATE_EXCEEDS` | 400 | rate trả > rate gốc (trừ Moving Average cho phiếu giao) | :221 |
| `SALES_RETURN_NEEDS_WAREHOUSE` | 400 | có cập nhật kho mà thiếu kho | :221 |
| `SALES_RETURN_AGAINST_CANCELLED` | 409 | chứng từ gốc đã huỷ | :40 |
| `SALES_RETURN_NEGATIVE_ONLY` | 400 | qty phải âm (hệ thống ghi) và tiền ≤ 0 | :40 |
| `SALES_TAX_NOT_ALLOWED` | 400 | `plain` thì không có dòng thuế | NĐ254 Điều 8 kh.2 |

Phiếu trả đã giảm `deliveredQty` của đơn; hạn mức nợ không kiểm (delivery_note.py `check_credit_limit`:711: không kiểm phiếu trả).

## 4. Tiến độ

Phiếu giao trả duyệt: `returnedQty` của dòng gốc tăng; `progressReturned` gốc = Σ returned / Σ qty; = 100 thì gốc "Đã trả hàng". Đơn bán: `returnedQty` dòng đơn tăng; `qtyNet` giảm (dot-1 §2.3) nên số còn lại để lập hoá đơn giảm đi; `progressDelivered` đơn giảm theo `deliveredQty` (phiếu trả trừ lại), nên đơn có thể về "Chờ giao" (sales_order.py:1242). Hoá đơn trả duyệt: `invoicedQty` của dòng đơn và dòng phiếu giảm khi `updateOrderInvoiced` bật.

## 5. Ghi sổ

### 5.1 Phiếu giao trả — sổ kho

Nhập `stockQty` trả vào kho dòng theo giá vốn gốc (`incomingRate` của dòng gốc). Bút toán (kê khai thường xuyên): **Nợ 154/155/156 / Có 632** = giá vốn hàng trả (TT99 TK 521 b: 59646-1-20251573-157499.txt:1265-1270; TK 632 Bên Có "Trị giá vốn của hàng bán bị trả lại" :1841-1875; TT133 Điều 62 Bên Có :4450). Kiểm kê định kỳ: không bút toán trong kỳ.

### 5.2 Hoá đơn trả — doanh thu

| Chế độ | Nợ | Có | Nguồn |
| --- | --- | --- | --- |
| TT99, khấu trừ | 521 (tiền hàng); 3331 (thuế) | 131 (tổng) | 59646-1-20251573-157499.txt:1265-1270; 131 bên Có :2406-2440 |
| TT99, `plain` | 521 | 131 | :1260-1264 (GTGT trực tiếp không 3331) |
| TT133, khấu trừ | 511 (tiền hàng); 3331 | 131 | tt133full.txt:4028-4041, :4170-4175 (không có 521), :6141-6142 |
| TT133, `plain` | 511 | 131 | cùng |

Tài khoản giảm trừ do chế độ kế toán của công ty (`companies`) quyết; tắt Kế toán thì lấy theo chế độ đã chọn ở đợt thiết lập công ty, mặc định TT133 (`511`) vì công ty nhỏ.

Hoá đơn trả hoàn tiền: nếu hoá đơn gốc đã thu, hoá đơn trả tạo số dư có của khách (công nợ âm), có thể "Hoàn tiền" qua phiếu chi (đợt 5), hoặc trừ vào hoá đơn sau.

## 6. Ví dụ số

Phiếu giao 10 cái hàng A (giá vốn 120.000, giá bán 200.000), lập hoá đơn đủ 10 cái, VAT 8%. Khách trả 3 cái. Phiếu giao trả: nhập kho +3, Nợ 156 / Có 632 = 360.000; `returnedQty` = 3; `progressReturned` = 30%. Hoá đơn trả TT99 khấu trừ: Nợ 521 600.000, Nợ 3331 48.000 / Có 131 648.000. TT133: Nợ 511 600.000, Nợ 3331 48.000 / Có 131 648.000. Đơn bán: phiếu giao trả giảm `deliveredQty` từ 10 xuống 7 và tăng `returnedQty` lên 3; hoá đơn trả giảm `invoicedQty` từ 10 xuống 7. `qtyNet = min(10, max(10−3, 7)) = 7`: còn lập hoá đơn 7 − 7 = 0; còn giao 10 − 7 = 3 (giao lại nếu khách muốn đổi). `progressDelivered` đơn = 70%, nên đơn quay về "Chờ giao"; người dùng đóng đơn nếu không giao lại (ERPNext cũng vậy).

## 7. Migration

`202612240500_sales_returns.ts` (up/down): cột `returnReason`, `returnAgainst` đã có từ đợt 2/3 nên chỉ thêm `einvoiceRefNumber/Series/Date`, `returnReason` (nếu chưa có), dòng `dnDetail`; chỉ mục `returnAgainst`; duy nhất (`returnAgainst`, `dnDetail`, dòng) không cần (nhiều lần trả). Danh mục `returnReasons` (hạt giống).

## 8. Test

- Ví dụ §6; trả hơn đã giao; rate trả vượt; trả khi gốc huỷ.
- Nhập kho lại đúng giá vốn gốc; kiểm kê định kỳ không bút toán.
- 521 theo TT99, 511 theo TT133; `plain` không 3331.
- Hạn mức nợ không kiểm khi trả.
- Hoá đơn điều chỉnh `einvoiceKind = adjustment` mặc định.

## 9. Cần điều phối quyết

1. Hoàn tiền cho khách trả hàng: để đợt 5 (phiếu chi hoàn tiền); đã giả định.
2. Ghi TK giảm trừ theo chế độ kế toán của công ty (TT99: 521; TT133: 511); khi Kế toán tắt, mặc định TT133. Chủ xác nhận.

## 10. Máy chủ đã làm (21/12/2026)

Migration `202612280100_sales_returns`. Phiếu giao trả: `returnReason` (chữ tự do, gợi ý ở máy khách, không dựng danh mục), số `<số phiếu gốc>-TH<n>`, kho nhận lại ở giá vốn dòng gốc, `progressInvoiced = 100`. Hoá đơn trả: `returnKind` (`goods` | `discount`), `einvoiceRef*` lấy từ hoá đơn gốc, `progressReturned`, `returnedQty` trên dòng. Dòng giảm giá không hàng dùng `qty = -1`, `rate = +số tiền` (quy ước trả của ERPNext) thay vì "qty 1, giá âm". Bút toán: TT99 `131 C / 33311 D / 521 D`; TT133 ghi thẳng TK doanh thu của dòng (5111) vì không có 521; trả kèm nhập kho thêm `156 D / 632 C`. Hoàn tiền còn nợ khách = `max(-outstandingAmount, 0)` của hoá đơn trả. Đường đọc cho màn hình: `GET /api/sales/returns/source`, `GET /api/sales/returns`, `GET /api/sales/returns/:type/:id`. Test: `sales-return-{note,invoice,invoice-tt133,routes,migrations}.test.ts`.

## 11. Màn hình: mock với bản dựng (21/12/2026)

Ảnh ghép mock | build ở `/tmp/claude-0/-root-jobs-erp2/97c3db74-e0cf-4220-8f4b-926baf2be250/scratchpad/ghep/` (3 màn x 6 độ rộng x bật/tắt Kế toán; mock `-kt` là bản có Kế toán). Mock chỉ có 4 độ rộng: 1165 so với 1440, 1140 so với 1024.

| Trạng thái | Mock | Bản dựng | Lý do lệch |
| --- | --- | --- | --- |
| Phiếu trả, đầu | Khách, Trả theo phiếu, Kho, Giao lúc | Giống: Kho (kho các dòng đưa hàng về, lưu ở đầu phiếu khi mọi dòng cùng kho) | |
| Phiếu trả, banner | "Khách trả hàng của X. Phiếu gốc đã lập hoá đơn Y nên kèm hoá đơn trả Z." | Giống; phiếu gốc chưa lập hoá đơn thì nói không cần hoá đơn trả | Đọc từ `GET /sales/returns/summary` |
| Phiếu trả, dòng | "Không cần", số âm | Giống | |
| Phiếu trả, cột phải | Tiền hàng trả lại, Người | "Tiền hàng trả lại", Bút toán, Khác, Người; Vận chuyển, Giao đến, In chỉ hiện khi có giá trị | |
| Phiếu gốc đã trả | Chip "Đã trả hàng", banner "Khách trả … ở phiếu trả X ngày …, lý do …. Hàng đã về kho, hoá đơn trả Y trừ … vào nợ của khách", cột hoá đơn "Đã trả n" | Giống; trả một phần thì dòng hiện cả "n đã lập" và "Đã trả n" | |
| Hoá đơn trả, chip | Hoá đơn trả | Hoá đơn trả | |
| Hoá đơn trả, đầu | Khách, Ngày, Trả cho hoá đơn (liên kết xanh), Phiếu trả hàng | Giống; không có phiếu trả thì không hiện Phiếu giao | |
| Hoá đơn trả, cột phải | Tiền hàng, Thuế, "Trừ vào nợ"; nhóm "Hoàn hay trừ" kèm gợi ý | Giống: "Trừ vào nợ" hoặc "Hoàn lại", nhóm "Hoàn hay trừ" (Trừ vào lần thu tới / Đã hoàn / Đã trừ vào nợ hoá đơn gốc); không còn "Còn phải thu" âm | |
| Hoá đơn trả, banner | "Hoá đơn trả cho X: khách trả … theo phiếu Y. Chưa hoàn tiền nên trừ vào lần thu tới. A còn nợ hoá đơn B …, trừ xong còn …" | Giống; câu nợ chỉ hiện khi khách còn hoá đơn khác chưa thu | Đọc từ `GET /sales/returns/summary` |
| Hoá đơn trả, bút toán | Nợ trước, Có sau; TT133: Nợ 5111, 33311, Có 131 | Giống (TT99: Nợ 521); sắp Nợ trước Có cho mọi hoá đơn bán | |
| Màn lập phiếu | Theo màn trả hàng mua | Chọn cách trả (hàng / giảm giá), nhóm "Hoàn tiền hay trừ công nợ", số lượng mặc định 0 | |
| Điện thoại 390 | Thẻ dòng | Thẻ dòng ("Hoá đơn đủ" còn hiện trên thẻ phiếu trả) | Chưa sửa |
