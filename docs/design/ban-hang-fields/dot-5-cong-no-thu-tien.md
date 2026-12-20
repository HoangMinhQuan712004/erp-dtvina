# Bán hàng đợt 5 — Công nợ khách và Thu tiền

Không có loại chứng từ mới: dùng phiếu thu của Kế toán qua `paymentSource` (vòng 0, màn `/sales/receipts`) và báo cáo công nợ của vòng 0 (`/api/sales/reports/aging|partyLedger|partySummary`). Đợt này dựng **màn Công nợ phải thu**, **Thu tiền gợi ý hoá đơn còn nợ**, **thu trước theo đơn bán**, **hoàn tiền khách trả hàng**, và ngoại tệ. Sau đợt 3; song song với đợt 4. Màn hình bắt đầu được ngay sau đợt 0. Khuôn: `server/purchasing/pay.ts`, `payables.ts`, `client/pages/purchasing/{pay,payables}/`.

Nguồn ERPNext (v15): `accounts/doctype/payment_entry/payment_entry.py` (`get_outstanding_reference_documents`, `get_payment_entry`), `selling/doctype/customer/customer.py` (`get_customer_outstanding`:714, `check_credit_limit`:625), báo cáo `Accounts Receivable`.

## 1. Công nợ phải thu (`GET /api/sales/receivables`)

Khuôn `payables`: mỗi dòng là một hoá đơn bán còn nợ (cả hoá đơn trả, hiển thị số âm), nhóm theo tuần tới hạn, quá hạn, chưa tới hạn.

| trường trả về | kiểu | nguồn |
| --- | --- | --- |
| `invoice`, `customer`, `postingDate`, `dueDate`, `currency` | | hoá đơn bán |
| `grandTotal`, `paid`, `outstanding` | decimal | sổ cái hoặc (Kế toán tắt) sổ công nợ vòng 0 |
| `outstandingBase` | decimal | tính theo tỷ giá ghi sổ đã đánh giá lại (ngoai-te.md §2) |
| `daysOverdue` | int | |
| `bucket` | `notDue`/`w1`/`w2`/`w3`/`overdue1_30`/`overdue31_60`/`overdue61_90`/`overdue90+` | |
| `deliveryNote`, `salesOrder` | link | để mở nhanh |
| `einvoiceNumber` | string | hiển thị trên dòng |

Lọc: khách, nhóm khách, khu vực, loại tiền, hạn thanh toán, quá hạn. Tổng đầu trang: tổng phải thu, quá hạn, phải thu trong tuần. Xuất Excel (`import-export.md`), chưa làm ở vòng 0, làm ở đây. Quyền: `sales.reports`. Phân trang bằng con trỏ.

Kế toán bật: công nợ = số dư 131 theo từng khách và từng hoá đơn (sổ cái là nguồn). Kế toán tắt: sổ công nợ vòng 0 làm nguồn; hai nguồn cho cùng số liệu khi đối chiếu.

## 2. Thu tiền

Nút "Thu tiền" ở dòng công nợ, ở hoá đơn bán, ở đơn bán (thu trước), mở màn phiếu thu `/sales/receipts` đã có nhưng có gợi ý:

- Chọn khách → danh sách hoá đơn còn nợ (và đơn bán đã duyệt chưa lập hoá đơn đủ nếu thu trước), mỗi dòng ô "Thu" mặc định bằng số còn nợ, tổng tự cộng; sửa được; có nút "Thu hết".
- Thứ tự gợi ý: quá hạn trước, cũ trước (payment_entry.py `get_outstanding_reference_documents`).
- Nguồn tiền (`paymentSource`): quỹ tiền mặt, tài khoản ngân hàng.
- Thu thừa so với tổng hoá đơn: phần dư ghi "thu trước" (số dư có của khách).
- Hoá đơn trả của khách chưa hoàn tiền xuất hiện ở danh sách như dòng âm, cấn trừ được vào khoản thu khác.
- Thu đa loại tiền: hoá đơn ngoại tệ thu bằng loại tiền của hoá đơn hoặc VND; chênh lệch tỷ giá tính khi thu theo `ngoai-te.md` (tỷ giá Vietcombank, lãi/lỗ tỷ giá TK 515/635).

Bút toán (qua màn phiếu thu Kế toán có sẵn; không thêm mới): Nợ 111/112 / Có 131. Tắt Kế toán: máy tự điền (131, 111/112 theo `paymentSource`).

## 3. Thu trước theo đơn bán

Phiếu thu có tham chiếu `salesOrder` (không có hoá đơn): ghi Nợ 111/112 / Có 131 của khách (không có 511; TT99 TK 511 §1.5.2: 59646-1-20251573-157499.txt:417-422, TT133 §1.5.2: tt133full.txt:4057-4065). `salesOrders.advancePaid` cộng số này. Khi lập hoá đơn từ đơn có thu trước, hoá đơn tự cấn trừ khoản đã thu (Nợ 131 thu trước / Có 131 hoá đơn; không đụng sổ kho), và `advancePaid` giảm. ERPNext: `payment_entry.py` `get_payment_entry` với tham chiếu Sales Order, `advance_paid` ở đơn.

## 4. Hoàn tiền khách

Hoá đơn trả (đợt 4) còn số dư có của khách → nút "Hoàn tiền": phiếu chi 111/112 / 131, Nợ 131 / Có 111/112; hiện ở công nợ dòng âm. Quyền `sales.receipts.refund` hoặc dùng quyền thu tiền (chưa có dòng quyền riêng ở vòng 0 — dùng `sales.invoices`; cần chủ quyết nếu muốn tách).

## 5. Trạng thái hoá đơn từ thu tiền

Hoá đơn bán: `Đã thu một phần`, `Đã thu`, `Quá hạn` suy từ số còn nợ và hạn (đã có). Thu xong, `einvoiceStatus` không đổi (hoá đơn điện tử độc lập với thu tiền).

## 6. Luật kiểm

| Mã | HTTP | Khi nào |
| --- | --- | --- |
| `SALES_RECEIPT_EXCEEDS_OUTSTANDING` | 400 | tham chiếu hoá đơn thu quá số còn nợ (chỉ thu thừa khi chọn "thu trước") |
| `SALES_RECEIPT_CUSTOMER_MISMATCH` | 400 | hoá đơn không của khách của phiếu |
| `SALES_RECEIPT_ORDER_CLOSED` | 409 | thu trước cho đơn đóng/huỷ |
| `SALES_RECEIPT_CURRENCY_MISMATCH` | 400 | khác loại tiền mà không có tỷ giá |
| `SALES_HAS_NEXT_DOC` | 409 | huỷ hoá đơn đã có thu tiền |

## 7. Ví dụ số

Khách A có hoá đơn H1 (hạn 10/12, 5.000.000), H2 (hạn 20/12, 3.000.000), hôm nay 19/12. Công nợ: H1 quá hạn 9 ngày (nhóm 1-30), H2 sắp tới hạn. Thu 6.000.000 → gợi ý H1 5.000.000 + H2 1.000.000. Thu 9.000.000 → H1, H2 đủ và 1.000.000 thu trước. Hoá đơn trả R1 −800.000 hiện ở dòng riêng; chọn cấn vào H2 → H2 còn 2.200.000 − thu.

## 8. Migration

`202612240600_sales_receivables.ts` (up/down): cột `salesOrders.advancePaid` đã có từ đợt 1; chỉ mục cho báo cáo (`salesInvoices (customer, dueDate)` nếu thiếu); bảng phiếu thu thêm cột tham chiếu `salesOrder` ở dòng tham chiếu nếu chưa có. Không có bảng mới.

## 9. Test

- Công nợ: nhóm quá hạn, loại tiền, hoá đơn trả âm, trang bằng con trỏ, quyền 403.
- Thu theo gợi ý, thu thừa → thu trước; thu trước theo đơn rồi lập hoá đơn cấn trừ.
- Hai nguồn số liệu khớp khi Kế toán bật và tắt.
- Hoàn tiền sau hoá đơn trả.
- Ngoại tệ: chênh lệch tỷ giá khi thu.

## 10. Cần điều phối quyết

1. Quyền hoàn tiền riêng hay gộp vào `sales.invoices`.
2. Xuất Excel công nợ (đã nằm trong đợt này vì vòng 0 chưa làm).
