# Bán hàng đợt 0 — Nền

Chạy trước mọi đợt. Phụ thuộc vòng 0 "tách khỏi Kế toán" đã xong phần manifest, `/api/sales/*`, quyền `sales.reports` và `sales.settings`, `accounting.hiddenFields`. Nếu vòng 0 chưa xong, đợt này chỉ làm phần không đụng các file đó. Tổng quan: [ban-hang.md](../ban-hang.md). Khuôn: [mua-hang-fields/dot-0-nen.md](../mua-hang-fields/dot-0-nen.md).

## 1. Công tắc (`server/features/manifest.ts`)

| khoá | tên hiển thị | cha | loại chứng từ (`types`) | `needs` | mặc định |
| --- | --- | --- | --- | --- | --- |
| `salesQuotes` | Báo giá | `sales` | `quotation` | `[]` | bật khi `sales` bật |
| `salesOrdering` | Đặt hàng trước khi giao | `sales` | `salesOrder` | `[]` | bật |
| `sales` (có sẵn) | Bán hàng | | thêm `deliveryNote` (`typesNeeding: ['stock']`), hoá đơn bán, hoá đơn trả | | |

Không dùng khoá `quotations` (đã là hỏi giá của Mua hàng). Tắt `salesOrdering`: Đơn bán đóng qua `typesNeeding`, "Tạo ▾" từ báo giá nhảy thẳng sang phiếu giao hoặc hoá đơn, giao hàng vẫn chạy. Tắt `stock`: không có Phiếu giao; hoá đơn bán vẫn lập được, `updateStock` ẩn; hàng hoá vẫn bán nhưng không trừ tồn.

`apiPaths`: `/api/sales/quotations`, `/api/sales/orders`, `/api/sales/deliveries`, `/api/sales/invoices`, `/api/sales/returns`. `permissions`: `sales.quotations`, `sales.orders`, `sales.deliveries`, `sales.invoices`, `sales.returns`, cộng `sales.reports`, `sales.settings` có sẵn (mở rộng `server/sales/access.ts`). `hiddenFields` (ghi vào thì 400 `FIELD_NOT_ALLOWED` khi Kế toán tắt): `incomeAccount`, `expenseAccount`, `debitTo`, `costCenter`, `project`, `cogsAccount`, `taxAccount` trên các bảng mới.

Khi Kế toán tắt máy tự điền tài khoản: 131 phải thu, 511 (hoặc 5111/5112 theo loại hàng nếu có sẵn), 632, 156/155 theo mặt hàng, 3331 (tắt Kế toán dùng `33311` đã tự điền ở vòng 0). Thiếu tài khoản mặc định thì chặn duyệt bằng `SALES_SETUP_INCOMPLETE` (khuôn `PURCHASING_SETUP_INCOMPLETE`).

## 2. Thiết lập bán hàng (`server/settings/erp-settings.ts`, nhóm `selling`)

Nhóm `selling` hiện có `customerGroup`, `territory`, `sellingPriceList`. Thêm theo khuôn nhóm `buying` (bảng `sellingSettings`, mặc định theo ERPNext; nguồn `selling_settings.json` v15):

| cờ erp2 | fieldname ERPNext | kiểu | mặc định | dùng ở |
| --- | --- | --- | --- | --- |
| `soRequired` | so_required | choice No/Yes | Không | hoá đơn, phiếu giao: dòng cần đơn bán (delivery_note.py:292 `so_required`; sales_invoice.py:1205 `so_dn_required`) |
| `dnRequired` | dn_required | choice | Không | hoá đơn: dòng cần phiếu giao |
| `skipDeliveryNoteForServiceItems` | skip_delivery_note_for_service_items | boolean | Không | đơn bán: dòng dịch vụ không cần giao, `skip_delivery_note` (status_updater.py:47-68) |
| `maintainSameRate` | maintain_same_sales_rate | boolean | Không | giá phải giữ từ báo giá/đơn/phiếu (sales_order.py `validate_maintain_same_rate`:453) |
| `maintainSameRateAction` | maintain_same_rate_action | `stop`/`warn` | `stop` | |
| `overrideRateRole` | role_to_override_stop_action | link vai trò | rỗng | bỏ qua chặn |
| `allowMultipleItems` | allow_multiple_items | boolean | Không | cho dòng trùng mặt hàng (selling_controller.py `validate_for_duplicate_items`:977) |
| `allowAgainstMultiplePo` | allow_against_multiple_purchase_orders | boolean | Không | cùng số đơn của khách ở nhiều đơn bán (sales_order.py `validate_po`:306) |
| `validateSellingPrice` | validate_selling_price | boolean | Không | giá bán không thấp hơn giá mua gần nhất hay giá vốn (selling_controller.py:400) |
| `allowOrderFromExpiredQuotation` | allow_sales_order_creation_for_expired_quotation | boolean | Không | quotation.py `validate_quotation_expiry`:403 |
| `overDeliveryAllowance` | over_delivery_receipt_allowance (Stock Settings) | percent | 0 | giao vượt đơn |
| `overBillingAllowance` | over_billing_allowance (Accounts Settings) | percent | 0 | lập hoá đơn vượt đơn/phiếu |
| `overDeliveryRole` | role_allowed_to_over_deliver_receive | link vai trò | rỗng | vượt mức cho phép |
| `allowNegativeRates` | allow_negative_rates_for_items | boolean | Không | status_updater.py `validate_qty` |
| `fallbackToDefaultPriceList` | fallback_to_default_price_list | boolean | Không | bảng giá của khách không có mặt hàng thì dùng bảng giá mặc định |
| `dontReserveOnReturn` | dont_reserve_sales_order_qty_on_sales_return | boolean | Không | chỉ có nghĩa khi có giữ chỗ; bỏ nếu không làm giữ chỗ |
| `hideTaxId` | hide_tax_id | boolean | Không | in |
| `creditController` | credit_controller (Accounts Settings) | link vai trò | rỗng | vượt hạn mức vẫn được duyệt (customer.py `check_credit_limit`:625) |

Các cờ ERPNext không đưa vào (ngoài phạm vi hoặc không có tính năng tương ứng): `cust_master_name`, `sales_update_frequency`, `editable_price_list_rate`, `allow_zero_qty_*`, `enable_discount_accounting`, `set_zero_rate_for_expired_batch`.

Quyền sửa: `sales.settings`. Mỗi lần đổi ghi nhật ký như các nhóm khác.

## 3. Đánh số (`numbering.md`)

| loại | mẫu | reset | dateField |
| --- | --- | --- | --- |
| `quotation` | `BG-{YYYY}-{#####}` | năm | `transactionDate` |
| `salesOrder` | `DBH-{YYYY}-{#####}` | năm | `transactionDate` |
| `deliveryNote` | `PGH-{YYYY}-{#####}` | năm | `postingDate` |
| hoá đơn bán | giữ mẫu hiện có | | |
| trả hàng bán | dãy số của chứng từ gốc (như Mua hàng) | | |

## 4. Cột chung thêm vào hoá đơn bán

Hoá đơn bán đã có bảng và trường kế toán; đợt này chỉ thêm cột (migration §6):

| cột | nhãn | kiểu | ghi chú |
| --- | --- | --- | --- |
| `einvoiceStatus` | Trạng thái hoá đơn điện tử | enum `none`/`draft`/`issued`/`cancelled`/`adjusted`/`replaced` | mặc định `none`; chưa nối nhà cung cấp |
| `einvoiceKind` | Loại | enum `original`/`adjustment`/`replacement` | NĐ254 Điều 10, TT91 Điều 10 |
| `einvoiceTemplateCode` | Ký hiệu mẫu số | string 20 | nd254-2026.txt:214 |
| `einvoiceSeries` | Ký hiệu hoá đơn | string 20 | :214 |
| `einvoiceNumber` | Số hoá đơn | string 20 | :215; duy nhất trong (mẫu số, ký hiệu) |
| `einvoiceTaxCode` | Mã của cơ quan thuế | string 64 | :222 |
| `einvoiceIssuedAt` | Thời điểm lập | datetime | :220 |
| `einvoiceSignedAt` | Thời điểm ký số | datetime | |
| `einvoiceProvider` | Nhà cung cấp | string 64 null | để trống |
| `taxMode` | Cách ghi thuế | `vat`/`plain` | chụp lúc tạo từ `companies.vatMethod` (`direct` → `plain`); sửa sau duyệt: không; chi tiết đợt 3 |

Cột `taxMode` chỉ thêm ở đợt 0 để mọi đợt sau dùng; các cột nhóm ngành thuế và địa điểm kinh doanh thuộc đợt 6.

## 5. Hạn mức nợ cơ bản (`server/accounting/credit-limit.ts`)

Đợt này chỉ làm hàm tính, chưa gắn vào chứng từ (đợt 1-3 gắn): `customerOutstanding(customer, company, {exclude})` = số dư sổ cái 131 + Σ đơn bán đã duyệt không đóng `grandTotal × (100 − progressInvoiced) / 100` + Σ phiếu giao đã duyệt chưa lập hoá đơn đủ, không thuộc đơn bán, không phải phiếu trả (customer.py `get_customer_outstanding`:714). Đơn có `bypassCreditLimitCheck` thì chỉ tính phần đã giao chưa lập hoá đơn. Thêm cột `bypassCreditLimitCheck` (boolean, mặc định không) vào `customerCreditLimits` (hiện có `credit_limit`, `overdue_billing_threshold`).

Tắt Kế toán: sổ cái không có, dùng sổ công nợ của vòng 0 (`/api/sales/reports/aging`) làm nguồn số dư.

`checkCreditLimit(customer, company, addAmount, {role})` ném `SALES_CREDIT_LIMIT_EXCEEDED` (409) khi vượt và người duyệt không có vai trò `creditController` (customer.py:625).

## 6. Migration

`202612240100_sales_core_settings.ts` (up/down): cột mới của `sellingSettings`; `customerCreditLimits.bypassCreditLimitCheck`; cột §4 của hoá đơn bán; khoá `numbering` và hạt giống công tắc nếu có bảng. `down` bỏ đúng các cột đó. Số migration lớn hơn `202612230500_stock_settings_lots_serials.ts`; nếu vòng 0 thêm migration giữa chừng, đặt số sau nó.

## 7. Test (`tests/server/`)

- `sales-core-settings.test.ts`: mỗi cờ đọc/ghi qua `/api/sales/settings` theo quyền `sales.settings`; 403 người không có quyền.
- `sales-features.test.ts`: tắt `salesOrdering` thì `/api/sales/orders` trả 404 theo khuôn khác; tắt Kế toán thì trường `incomeAccount` ghi vào bị 400 `FIELD_NOT_ALLOWED`.
- `credit-limit-outstanding.test.ts`: ví dụ §8.
- Migration up rồi down trên cơ sở dữ liệu thật.

## 8. Ví dụ số

Khách A, hạn mức 100 triệu. Sổ cái 131 = 40 triệu. Đơn bán A: 30 triệu, đã lập hoá đơn 0%. Đơn bán B: 20 triệu, đã lập hoá đơn 50%. Phiếu giao C không thuộc đơn: 10 triệu, chưa lập hoá đơn. Outstanding = 40 + 30 + 20 × 50% + 10 = 90 triệu. Duyệt đơn mới 15 triệu: 105 > 100 → `SALES_CREDIT_LIMIT_EXCEEDED`. Người có vai trò `creditController` thì qua. Đơn A đặt `bypassCreditLimitCheck`: tính phần đã giao chưa lập hoá đơn, không tính 30 triệu.

## 9. Cần điều phối quyết

1. Tên khoá công tắc `salesQuotes`, `salesOrdering` (tôi giả định như bảng §1).
2. Đợt 0 có thể đụng vòng 0 chưa commit: cần biết vòng 0 xong phần nào trước khi giao đợt này.

## 10. Đã dựng (19/12/2026), điều phối duyệt

Phần máy chủ và màn Thiết lập đã duyệt. Khác với bản đặc tả trên, đã chấp nhận:

- `quotation`, `salesOrder`, `deliveryNote` mới là khung (đầu chứng từ + bảng), để trang Đánh số liệt kê được BG, DBH, PGH. Đợt 1 và 2 thêm trường và dòng.
- Hai công tắc `needs: ['sales']` (đặc tả ghi `[]`).
- Chưa tách các quyền `sales.quotations/orders/deliveries/invoices/returns`; quyền theo loại `doc.<type>` đã đủ.
- `maintainSameRateAction` nhận `block` hoặc `warn` (đặc tả ghi `stop`), khớp Mua hàng.
- Đường thiết lập là `/api/settings/selling`, bảo vệ bằng `sales.settings` (không có `/api/sales/settings`). Đọc thì ai đã đăng nhập cũng được.
- `allowAgainstMultiplePO` đổi thành `allowAgainstMultiplePo` (tên cột vật lý).
- Mô tả của `soRequired` bỏ câu "khách có cờ bỏ qua": cờ đó trên hồ sơ khách chưa dựng.
- Dòng "Điều khoản bán hàng mặc định" giữ (ERPNext có `Company.default_selling_terms`).
- Hạn mức nợ tính phần đơn và phiếu giao theo hai phần trăm ở đầu chứng từ; ERPNext cắt theo từng dòng, cần bảng dòng của đợt 1.
- Mã cơ quan thuế: **cần xác minh**. NĐ254/2026 chỉ nói đó là số giao dịch cộng chuỗi mã hoá (`nd254-2026.txt:46`); "34 ký tự" không có trong nguồn. Cột là chuỗi 64 ký tự, không kiểm dạng. Năm trong ký hiệu có khớp ngày hoá đơn không: chưa kiểm.
- Trùng (mẫu số, ký hiệu, số) trả 409 `ALREADY_EXISTS` (`EINVOICE_NUMBER_TAKEN`).

Test: `sales-core-settings.test.ts`, `sales-core-routes.test.ts`, `sales-core-migrations.test.ts`, `credit-limit-outstanding.test.ts`.

