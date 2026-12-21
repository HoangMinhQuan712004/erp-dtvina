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

## 10. Điều phối đã chốt (12-21) và cách đã làm

1. Hoàn tiền dùng chung quyền `create` của `paymentEntry` (không có quyền riêng). Route `POST /sales/collect/refund`.
2. Xuất Excel công nợ nằm trong đợt: `POST /sales/receivables/export`, hai sheet "Theo khách hàng" và "Theo hoá đơn" (hoá đơn trả âm), loại việc `@receivables` trong `server/excel/service.ts`, dựng file ở `server/sales/receivables-export.ts`, quyền `sales.reports` view kiểm lại lúc chạy.
3. Cấn trừ toàn phần không có tiền mặt: làm theo ERPNext, KHÔNG dùng phiếu thu 0 đồng. `POST /sales/collect/offset` gọi `ReconciliationService.reconcile` của Kế toán, tạo Journal Entry loại `creditNote` hai dòng trên TK phải thu (Có 131 tham chiếu hoá đơn, Nợ 131 tham chiếu hoá đơn trả, cùng số tiền), đóng cả hai trong `payment_ledger_entries`. Nguồn ERPNext (`erpnext/accounts/doctype/payment_reconciliation/payment_reconciliation.py`): `reconcile_allocations` dòng 588-613, `reconcile` dòng 615 (hàm `reconcile_dr_cr_note` ở dòng 877), `get_payment_details` dòng 641, `reconcile_dr_cr_note` dòng 877-975. Chênh lệch tỷ giá, nếu có, ghi vào TK lãi/lỗ tỷ giá như `reconcile_dr_cr_note`. Test: `sales-receipts.test.ts` (TT99), `sales-receipts-tt133.test.ts` (TT133), `sales-receipts-fx.test.ts` (USD).
4. "Chưa lập hoá đơn" = phần đơn bán đã giao hoặc đã đặt nhưng chưa có hoá đơn, tính vào hạn mức nợ (`receivable-view.unbilledByCustomer`); không cộng vào "Phải thu".
5. Huỷ hoá đơn thì tự gỡ liên kết phiếu thu, không chặn: ERPNext mặc định `Accounts Settings > Unlink Payment on Cancellation of Invoice` bật (`erpnext/accounts/doctype/accounts_settings/accounts_settings.json:155-159`, `unlink_payment_on_cancellation_of_invoice`, default "1"). Phiếu thu trở về "thu trước" chưa phân bổ.
6. Bắt buộc trước khi báo xong: test USD (thu, thu thừa, cấn trừ, có chênh lệch tỷ giá) và test migration `202612280300_sales_receivables` up/down. Cả hai đã có và xanh (`sales-receipts-fx.test.ts`, `sales-receivables-migration.test.ts`).

### Khác biệt so với bản kế hoạch ở mục 8

Migration thực tế là `202612280300_sales_receivables.ts`: tạo bảng `receivable_open_items` (sổ tổng hợp phải thu cạnh `payable_open_items`), chỉ mục và backfill, `ix_sales_invoices_customer_due`.

## 11. So mẫu với bản dựng (12-21)

Ảnh ghép mẫu (trái) | dựng (phải) ở `storage/ui-workflow/ban-hang/dot-5/cap/<trạng thái>-kt-<rộng>.png`, 9 trạng thái × 1440, 1024, 768, 390 (mẫu chỉ có 4 độ rộng); ảnh dựng riêng đủ 6 độ rộng (cả 1165 và 1140) ở `dot-5/<trạng thái>-kt-<rộng>.png`. Không có chỗ nào tràn ngang ở 6 độ rộng. Chỉ chụp bản Kế toán bật (`-kt`): dev đang bật Kế toán, bản không Kế toán chưa chụp vì cần tắt phân hệ trên dev dùng chung.

| Trạng thái | Giống mẫu | Khác mẫu (còn lại) |
| --- | --- | --- |
| cong-no-list | KPI đầu trang, bảng theo tuần, cột hoá đơn trả âm, nút "Thu tiền" từng dòng, thẻ trên điện thoại | Có ô tìm khách riêng; mẫu không có |
| cong-no-hoa-don | Công tắc hai chế độ, cột Chứng từ, Số hoá đơn, Hạn thu, Còn phải thu, nút "Thu tiền" | Đã chia nhóm Quá hạn / Đến hết tuần này / Tuần sau / Sau ngày / Hoá đơn trả, có dòng Cộng, thêm cột Tổng tiền. Ô "Lọc" của mẫu là ba nút "Tất cả / Quá hạn / Đến hết tuần này" (lọc hạn thu của server), có thêm ô chọn "Nhóm khách" và tìm theo số chứng từ, số hoá đơn, khách |
| thu-tien-list | Chip trạng thái, nút "Hoàn tiền", Xuất Excel | Cột đổi tên "Nguồn tiền"; tab "Nháp N" đã có (đếm theo server), trên dev đang có 3 phiếu nháp. Chưa có dòng chân bảng "9 trên 423 phiếu, phiếu nháp đứng trước" |
| thu-tien-goi-y | Bảng hoá đơn gợi ý, cột Hạn thu quá hạn đỏ, khối Công nợ bên phải | Mẫu là phiếu đã lưu nên có tab, bút toán, người lập; phiếu mới thì chưa có. Ô chọn "Quá hạn / Đến hết tuần này / Tất cả" chỉ hiện khi khách có từ 2 hoá đơn. Đã có câu "Chia ... theo hạn" và "Thu xong thì khách hết quá hạn"; vế "đơn ... đang chờ vì vượt hạn mức" lấy từ `frees` của server (xem trước); nút "Thu hết" đã có |
| thu-tien-thu-truoc | Bảng đơn bán, Thu lần này, Còn lại của đơn | Ô "Thu trước 30% theo điều khoản / Cả đơn" chỉ hiện khi đơn có điều khoản thu trước |
| thu-tien-can-tru | Khối hoá đơn trả của khách, tick trừ, Còn phải thu sau khi thu | Câu "Trừ vào lần thu này thì khách chỉ còn trả ..." và nút "Trừ vào lần thu" hiện khi còn hoá đơn trả chưa tick; khi đã tick sẵn (gợi ý mặc định) thì không hiện |
| thu-tien-thu-thua | Số tiền lớn hơn nợ, phần dư ghi thu trước | Ghi chú "còn dư X ghi thu trước" chưa đủ nổi như mẫu |
| thu-tien-hoan-tien | Tiêu đề "Hoàn tiền cho khách", danh sách hoá đơn trả, cột "Hoàn lần này" | Mẫu là phiếu đã lưu (có tab, bút toán) |
| thu-tien-khong-no | Khách không nợ, không đơn: báo trống, Còn phải thu 0 | Mẫu là khách USD đã lưu thu trước, có nút "Thu trước theo đơn" và thành tiền quy đổi; đã có nút "Thu trước theo đơn" khi khách không nợ nhưng có đơn; khách không đơn thì chỉ báo trống |

Máy chấm giao diện (`scripts/ui-audit/run.mjs --base http://127.0.0.1:13100/main --paths cong-no=/sales/receivables,thu-tien=/sales/receipts,thu-tien-moi=/sales/receipts/new --widths 1440,390`): 0 lỗi chắc chắn sau khi đổi chữ 18px thành `text-20`, thêm `nativeButton={false}` cho nút "Hoàn tiền", cho tên khách ở thẻ điện thoại xuống dòng.

Bản không Kế toán: **chưa xem bằng trình duyệt khi Kế toán tắt** (không tắt Kế toán trên dev vì phải mở kỳ đã khoá; việc này đã bị huỷ). Thay vào đó có test màn hình `tests/client/sales-receipts-no-accounting.test.tsx` (page harness, `FeaturesContext` tắt `accounting`): Công nợ phải thu, danh sách Thu tiền và phiếu thu mới đều mở được, không có chữ hay link nào trỏ sang Kế toán, các nút "Thu tiền", "Hoàn tiền", "Thu hết" vẫn dùng được. Các script `kt-toggle.mjs` và `cap-off.sh` trong `dot-5/` không được chạy.

### Chỉnh sau khi điều phối đối chiếu ảnh (12-21)

1. Công nợ theo hoá đơn: tìm, nút "Lọc" (menu Tất cả / Quá hạn / Đến hết tuần này) và ô "Nhóm khách: Tất cả" nằm trên một hàng, xuống dòng khi hẹp; dòng chú "Số liệu là số dư TK 131 theo từng hoá đơn." chỉ hiện khi Kế toán bật.
2. Bảng gợi ý thu: cột theo thứ tự Chứng từ, Số hoá đơn, Ngày hoá đơn, Hạn thu, Còn phải thu, Thu lần này.
3. Cột phải của phiếu thu mới: khối "Bút toán khi xác nhận" lấy từ `entries` của `POST /sales/collect/preview`. Server không tự chọn tài khoản lần thứ hai: hàm `entriesOf` (`server/routes/sales-collect.ts`) ghi phiếu nháp bằng chính dịch vụ chứng từ của đường thu tiền, đọc bằng `postingService.preview` rồi huỷ cả giao dịch (không để lại dòng, số phiếu hay nhật ký nào). Vì vậy tài khoản tiền hoặc ngân hàng, tài khoản phải thu riêng của khách, tài khoản tạm ứng khi công ty bật "ghi tạm ứng riêng" đều do `payment-rules.ts` và đường bút toán thật quyết. Ngân hàng chưa có số giao dịch thì dùng giá trị tạm trong lần ghi rồi huỷ. Ẩn khi Kế toán tắt hoặc khác tiền tệ công ty. Test `sales-receipts-cases.ts` (`shown` so với `written`) so từng dòng bản xem trước với bút toán thật cho: tiền mặt, thu thừa, thu trước theo đơn, ngân hàng, tài khoản phải thu riêng của khách, tài khoản tạm ứng riêng; chạy trên tt99, tt133, SQLite và PG. Khối "Người": Người lập là người đang đăng nhập, Được giao sau khi lưu nháp.
4. Danh sách thu tiền ở điện thoại: "Hoàn tiền" nằm trong menu "⋯" cạnh ô Lọc; từ 768 trở lên vẫn là nút ở đầu trang.
5. Test server đợt 5 chạy trên PostgreSQL từng file: sales-receivables, sales-receipts, sales-receipts-fx đều xanh.
