# Bán hàng đợt 3 — Hoá đơn bán nối chuỗi

Không có loại mới: mở rộng hoá đơn bán hiện có (`InvoiceSpec` trong `server/accounting/invoice-types.ts`, luật `checkInvoice` ở `invoice-rules.ts`, trường ở `invoice-fields.ts` — `SALES_HEADER_FIELDS`, `SALES_ITEM_FIELDS`, `SALES_TAX_FIELDS`) để lấy dòng từ Đơn bán và Phiếu giao, kiêm xuất kho, và ghi sổ doanh thu/giá vốn. Chạy sau đợt 1 và 2. Khuôn: [mua-hang-fields/dot-2-hoa-don-va-tra-tien.md](../mua-hang-fields/dot-2-hoa-don-va-tra-tien.md), `server/purchasing/invoice-chain.ts` và `invoice-goods.ts`.

Nguồn ERPNext (v15): `accounts/doctype/sales_invoice/sales_invoice.py` (`validate`:296, `so_dn_required`/`so_dn_required`:1205, `validate_delivery_note`:1277, `validate_closed_delivery_notes`:1140, `validate_delivery_note_rows_billed_by_invoice`:1154, `on_submit`, `status_updater`:258-276, `check_credit_limit`:771), `controllers/selling_controller.py`.

## 1. Cột thêm vào `salesInvoices` và `salesInvoiceItems`

Hiện hoá đơn bán chưa có liên kết đến đơn/phiếu và chưa có luồng kho (hoá đơn mua có `updateStock`, `setWarehouse` ở `invoice-fields.ts:421-423`).

### 1.1 Đầu phiếu

| fieldname ERPNext | cột erp2 | nhãn | kiểu | bắt buộc | mặc định / nguồn | sửa sau duyệt |
| --- | --- | --- | --- | --- | --- | --- |
| update_stock | `updateStock` | Kiêm xuất kho | boolean | | không; chỉ hiện khi Kho bật; bắt buộc bật nếu không có phiếu giao và có hàng tồn kho? **không** (xem §4.3) | Không |
| set_warehouse | `setWarehouse` | Kho xuất | link | ✓ khi `updateStock` | | ✓ trước duyệt |
| (không có tương đương) | `salesOrder`, `deliveryNote` | Theo đơn bán, Theo phiếu giao | link | | khi lập từ "Tạo ▾" (đầu phiếu chỉ để hiển thị; ràng buộc nằm ở dòng) | Không |
| is_return, return_against | `isReturn`, `returnAgainst` | Hoá đơn trả | | | đợt 4 | Không |
| `update_billed_amount_in_sales_order` | `updateOrderInvoiced` | Trừ vào đơn bán | boolean | | máy (hoá đơn trả mặc định có) | |
| `taxMode` | `taxMode` | Cách ghi thuế | `vat`/`plain` | ✓ | đợt 0 §4; chụp lúc tạo | Không |
| `einvoice*` | | | | | đợt 0 §4 | ✓ chỉ cột HĐĐT (chưa có nhà cung cấp) |
| `bypassCreditLimit` | bỏ | | | | dùng của khách | |

### 1.2 Dòng

| cột erp2 | nhãn | kiểu | ghi chú |
| --- | --- | --- | --- |
| `salesOrder`, `soDetail` | Theo đơn bán | link | `so_detail` → dòng đơn |
| `deliveryNote`, `dnDetail` | Theo phiếu giao | link | `dn_detail` → dòng phiếu |
| `warehouse` | Kho xuất | link | khi `updateStock` |
| `batchNo`, serial | Lô, sê-ri | | khi `updateStock` |
| `incomingRate` | Giá vốn | decimal | máy khi `updateStock` |
| `deliveredQty` | Đã giao (theo hoá đơn) | decimal | máy: khi `updateStock` thì = `qty`; khi lập từ phiếu giao thì lấy từ phiếu (status_updater cho DN→SI `no_allowance`) |

## 2. Quy trình và tiến độ

- `process.from.salesOrder`: `{ lines: { line: 'salesOrderItems', from: 'invoicedQty', quantity: { from: 'qty', to: 'qty' }, takenFrom: 'soDetail', into: 'salesInvoiceItems' } }`; **theo số lượng** (khác ERPNext). Dòng còn lại từ đơn = `qtyNet − invoicedQty − đang lập` với `qtyNet = min(qty, max(qty − returnedQty, deliveredQty))` (sales_order.py:1242, :1251).
- `process.from.deliveryNote`: dòng còn lại = `qty − invoicedQty − returnedQty` (delivery_note.py `make_sales_invoice`:1193). Nếu dòng phiếu có `soDetail` thì hoá đơn cũng mang `soDetail` để `invoicedQty` của đơn cũng tăng (mỗi hoá đơn ghi một lần vào dòng phiếu và một lần vào dòng đơn; không tính kép: dòng đơn chỉ tính hoá đơn trực tiếp hoặc qua phiếu, một lần).
- Khi hoá đơn duyệt: `deliveryNoteItems.invoicedQty` += số lượng; `progressInvoiced` của phiếu và đơn cập nhật (delivery_note.py `update_billing_status`:812, sales_invoice.py `status_updater`:258-276). Hoá đơn trả trừ lại.
- Cho vượt: lập hoá đơn vượt đơn/phiếu theo `overBillingAllowance` (status_updater.py `validate_qty`).

## 3. Hoá đơn bán hàng không tách thuế (`taxMode = 'plain'`)

NĐ254/2026 Điều 8 khoản 2 (nd254-2026.txt:160-161): người nộp GTGT trực tiếp dùng hoá đơn bán hàng, không có dòng thuế GTGT; Điều 10 (:214-223) vẫn đòi nội dung khác như hoá đơn GTGT. `taxMode` chụp từ `companies.vatMethod` (`server/accounting/company.ts:112`) lúc tạo hoá đơn:

- `vat`: như hiện nay, có bảng thuế, tách 3331.
- `plain`: ẩn bảng thuế GTGT, mọi dòng thuế GTGT bị chặn (`SALES_TAX_NOT_ALLOWED`, 400); thành tiền là giá đã gồm thuế. Chiết khấu thương mại thể hiện rõ (nd254-2026.txt:606).

Ghi sổ `plain` (phương án B, cần điều phối chốt): Nợ 131 / Có 511 theo tổng tiền ghi trên hoá đơn (gồm thuế). Thuế GTGT trực tiếp tính theo tỷ lệ trên doanh thu của nhóm ngành (loai-cong-ty-plan §3.7, đợt 6) và ghi giảm doanh thu theo kỳ ở bước tờ khai/sổ doanh thu, không thuộc đợt này. Luật cho cả hai cách: TT133 Điều 41 (tt133full.txt:2897-2914: chọn tách ngay hoặc ghi giảm doanh thu định kỳ); TT133 Điều 57 §1.5.1 (:4046-4056: cho ghi doanh thu gồm thuế rồi định kỳ ghi giảm); TT99 TK 157 §3.3 (59637-1-20251567-156899.txt:1376-1388) và TK 511 §1.5.1 (59646-1-20251573-157499.txt:407). Đề xuất B vì khớp thể thức hoá đơn và giữ hoá đơn đơn giản; phương án A (tách 3331 ngay trong sổ nhưng hoá đơn in không dòng thuế) giữ trong thiết kế là cờ kỹ thuật `plainSplitTax` mặc định tắt, chưa làm.

Doanh thu để tính thuế khoán/trực tiếp = tổng tiền hoá đơn (luat-ho-sieu-nho.md:371).

## 4. Bút toán và sổ kho

### 4.1 Doanh thu

Với `taxMode = 'vat'` (TT99 TK 511 :657-667, TT133 Điều 57):

| Nợ | Có | Số tiền |
| --- | --- | --- |
| 131 (hoặc 111/112 nếu thu ngay) | 511 | tiền hàng sau chiết khấu |
| 131 | 3331 | thuế GTGT |

Với `plain`: Nợ 131 / Có 511 = tổng tiền. Tắt Kế toán: máy tự điền (131, 511, 3331→`33311`).

Chiết khấu thương mại ghi trên hoá đơn giảm trực tiếp thành tiền; không tạo bút toán riêng (TT99 TK 521 :1249-1264 cho phép Nợ 521 — ở đợt này chọn giảm trực tiếp, vì hoá đơn thể hiện rõ; xem §9).

Đã thu trước theo đơn: khi hoá đơn tham chiếu đơn có phiếu thu trước (đợt 5), cấn trừ Nợ 131 trước thu / Có 131 (không đụng 511; TT99 :417-422 đảm bảo 511 chỉ ghi lúc giao).

### 4.2 Giá vốn khi hoá đơn kiêm xuất kho (`updateStock`)

Giống phiếu giao (đợt 2 §5): sổ kho xuất, Nợ 632 / Có 155/156. Hoá đơn có `updateStock` cấm dòng có `deliveryNote` (sales_invoice.py `validate_delivery_note`:1277: lỗi `SALES_UPDATE_STOCK_WITH_DN`, 400) và cấm khi hoá đơn tự trừ kho nhưng dòng đã có phiếu giao.

### 4.3 Hai đường vào kho

| Đường | `updateStock` | phiếu giao | ghi kho | ghi 632 |
| --- | --- | --- | --- | --- |
| Giao rồi lập hoá đơn | không | có | phiếu giao | phiếu giao |
| Lập hoá đơn kiêm giao | có | không | hoá đơn | hoá đơn |
| Lập hoá đơn không giao (dịch vụ, hàng không tồn kho) | không | không | không | không |

Hàng tồn kho trên hoá đơn không có phiếu giao và `updateStock` tắt: ERPNext cho qua (không trừ kho); ta **cảnh báo** `SALES_STOCK_NOT_MOVED` (không chặn) vì kho sẽ không giảm. Chưa tìm được điều luật cấm; giữ cảnh báo.

Kiểm kê định kỳ: không bút toán giá vốn trong kỳ (cuối kỳ kết chuyển).

## 5. Lập hoá đơn sau ngày giao

NĐ254/2026 Điều 9 khoản 1 (nd254-2026.txt:182): bán hàng lập hoá đơn lúc chuyển giao quyền sở hữu, không phân biệt đã thu tiền; khoản 3 (:185): giao nhiều lần thì mỗi lần giao lập hoá đơn. ERPNext cho lập sau. Ở đây: lập hoá đơn có `postingDate` sau `postingDate` của phiếu giao nguồn → **cảnh báo**, ghi vào "Cần chú ý" ở trang chủ Bán hàng ("Phiếu giao chưa lập hoá đơn quá N ngày"), không chặn. Nguyên văn mức phạt chưa tìm trong `storage/legal-sources/` — ghi cần xác minh nếu chủ muốn chặn cứng.

## 6. Luật kiểm

| Mã | HTTP | Khi nào | Nguồn |
| --- | --- | --- | --- |
| `SALES_ORDER_REQUIRED` | 400 | `soRequired` bật, dòng không có đơn, trừ hoá đơn trả/khách có cờ bỏ qua | sales_invoice.py:1205 |
| `SALES_DELIVERY_REQUIRED` | 400 | `dnRequired` bật, dòng không có phiếu giao (trừ hàng dịch vụ) | :1205 |
| `SALES_UPDATE_STOCK_WITH_DN` | 400 | `updateStock` và dòng có phiếu giao | :1277 |
| `SALES_ORDER_ON_HOLD` | 409 | đơn nguồn đóng/tạm giữ | selling_controller.py:609 |
| `SALES_DELIVERY_CLOSED` | 409 | phiếu giao nguồn đóng | :1140 |
| `SALES_DELIVERY_BILLED` | 409 | dòng phiếu đã lập hoá đơn bởi hoá đơn khác | :1154 |
| `SALES_OVER_INVOICED` | 400 | lập vượt `overBillingAllowance` | status_updater.py:236-335 |
| `SALES_RATE_CHANGED` | 400/warn | giá khác đơn, bật `maintainSameRate` | sales_order.py:453 |
| `SALES_TAX_NOT_ALLOWED` | 400 | dòng thuế GTGT khi `plain` | NĐ254 Điều 8 kh.2 |
| `SALES_CREDIT_LIMIT_EXCEEDED` | 409 | chỉ khi hoá đơn có dòng không thuộc đơn/phiếu hoặc khách bỏ qua | sales_invoice.py:771 |
| `SALES_STOCK_NOT_MOVED` | cảnh báo | hàng tồn kho không phiếu giao, không `updateStock` | |
| `SALES_LATE_INVOICE` | cảnh báo | §5 | NĐ254 Điều 9 |
| `SALES_HAS_NEXT_DOC` | 409 | huỷ hoá đơn khi đã có hoá đơn trả/thu tiền | |

## 7. Ví dụ số

Đơn 10 cái × 200.000, đã giao 10 (giá vốn 120.000), lập hoá đơn lần 1 4 cái: tiền hàng 800.000, thuế 8% = 64.000. `vat`: Nợ 131 864.000 / Có 511 800.000 / Có 3331 64.000. Hộ nộp trực tiếp (`plain`): Nợ 131 800.000 (gồm thuế) / Có 511 800.000, không dòng thuế. `progressInvoiced` đơn = 40%; còn lại 6 cái. Lập hoá đơn kiêm xuất kho 2 cái, không đơn: sổ kho −2, Nợ 632 / Có 156 = 240.000.

## 8. Migration

`202612240400_sales_invoice_chain.ts` (up/down): cột §1 của `salesInvoices`, `salesInvoiceItems`; chỉ mục `salesOrder`, `deliveryNote`, `soDetail`, `dnDetail`; ràng buộc `einvoiceNumber` duy nhất trong (`company`, `einvoiceTemplateCode`, `einvoiceSeries`) khi không null.

## 9. Test

- Ví dụ §7; `soRequired`/`dnRequired`; hoá đơn kiêm xuất kho; chặn `updateStock` với phiếu giao.
- `plain`: chặn dòng thuế; bút toán không có 3331.
- Cảnh báo lập sau ngày giao; huỷ hoá đơn trả lại số còn lại.
- Hạn mức nợ chỉ khi hoá đơn tự do.
- Tắt Kế toán: máy tự điền 131/511/632; test `sales-without-accounting`.

## 10. Cần điều phối quyết

1. Hoá đơn lập sau ngày giao: cảnh báo hay chặn (đề xuất cảnh báo).
2. Thuế trực tiếp: phương án B (đề xuất) hay A.
3. Chiết khấu thương mại ghi giảm trực tiếp trên hoá đơn (đề xuất) hay qua TK 521 (TT99).
