# Bán hàng đợt 1 — Báo giá và Đơn bán hàng

Hai loại mới: `quotation` (Báo giá, `BG-{YYYY}-{#####}`) và `salesOrder` (Đơn bán hàng, `DBH-{YYYY}-{#####}`). Cả hai **không ghi sổ**. Chạy sau đợt 0; không cần Kho. Cấu trúc theo [mua-hang-fields/dot-1-don-va-nhan.md](../mua-hang-fields/dot-1-don-va-nhan.md). Cột chung của chứng từ (`commonColumns`, `202612161400_stock_vouchers.ts`) và cột quy trình (`paramVersionId`, `lifecycleVersion`, `statusChangedAt`, `processDefinition`) có ở mọi bảng đầu phiếu.

Nguồn ERPNext (v15): `selling/doctype/quotation/quotation.py`, `selling/doctype/sales_order/sales_order.py`, `controllers/selling_controller.py`, `controllers/status_updater.py`.

## 1. Báo giá

### 1.1 Đầu phiếu `quotations`

| fieldname ERPNext | cột erp2 | nhãn | kiểu | bắt buộc | mặc định / nguồn | sửa sau duyệt |
| --- | --- | --- | --- | --- | --- | --- |
| party_name (quotation_to = Customer) | `customer` | Khách hàng | link `customer` | ✓ | | Không |
| customer_name | `customerName` | Tên khách | string 255 | | từ khách | Không |
| transaction_date | `transactionDate` | Ngày báo giá | date | ✓ | hôm nay | Không |
| valid_till | `validTill` | Có hiệu lực đến | date | ✓ | ngày báo giá + 30 | ✓ |
| order_type | `orderType` | Loại | `sales`/`maintenance`/`shoppingCart` → chỉ `sales`, ẩn | | `sales` | Không |
| company | `company` | Công ty | link | ✓ | | Không |
| currency, conversion_rate | `currency`, `conversionRate` | Loại tiền, Tỷ giá | | ✓ | khách → công ty; tỷ giá Vietcombank (ngoai-te.md §5) | Không |
| selling_price_list, price_list_currency, plc_conversion_rate | `sellingPriceList`, `priceListCurrency`, `plcConversionRate` | Bảng giá | | | khách → thiết lập | Không |
| tax_category, taxes_and_charges | `taxCategory`, `taxesAndCharges` | Nhóm thuế, Mẫu thuế | link | | khách | Không |
| apply_discount_on, additional_discount_percentage, discount_amount | cùng tên camelCase | Giảm giá | | | | Không |
| payment_terms_template | `paymentTermsTemplate` | Điều khoản thanh toán | link | | khách | Không |
| tc_name, terms | `tcName`, `terms` | Điều khoản | | | | ✓ |
| customer_address, shipping_address_name, contact_person | `customerAddress`, `shippingAddress`, `contactPerson` | Địa chỉ, Địa chỉ giao, Người liên hệ | | | khách | ✓ |
| total_qty, total, net_total, total_taxes_and_charges, grand_total, rounding_adjustment, rounded_total, in_words, base_* | cùng tên | Tổng | decimal(21,9) | | máy | |
| lost_reasons, order_lost_reason | bảng con `quotationLostReasons` + `lostNote` | Lý do mất | | khi đặt Mất | | |
| status | `status` (derive) | Trạng thái | | | máy | |
| remarks | `remarks` | Ghi chú | text | | | ✓ |

Bỏ: `quotation_to` (Lead/Prospect), `party_name` kiểu Lead, `opportunity`, `campaign`, `source`, `sales_partner`, `commission_rate`, `competitors`, `referral_sales_partner`, `utm_*`, `auto_repeat`, `supplier_quotation`, `is_rate_projected`, `alternative` và `has_alternative_item` (đã loại ở phạm vi).

### 1.2 Dòng `quotationItems`

| cột erp2 | nhãn | kiểu | bắt buộc | ghi chú |
| --- | --- | --- | --- | --- |
| `itemCode`, `itemName`, `description` | Mặt hàng | | ✓ | mặt hàng bán được (`isSalesItem`, selling_controller.py `validate_items`:1057) |
| `qty`, `uom`, `conversionFactor`, `stockUom`, `stockQty` | Số lượng, ĐVT | | ✓ | quy đổi như Mua hàng đợt 0 §1.3; `uom` mặc định `salesUom`; **hai cột Số lượng và ĐVT tách riêng** (record-layout §22b) |
| `priceListRate`, `discountPercentage`, `discountAmount`, `rate`, `amount`, `netRate`, `netAmount`, `base*` | Giá, CK, Thành tiền | decimal(21,9) | ✓ rate | `priceOf` bảng giá bán; không có quy tắc giá (để sau) |
| `itemTaxTemplate`, `itemTaxRate` | Thuế của hàng | | | |
| `warehouse` | Kho | link | | gợi ý kho giao |
| `projectedQty`, `actualQty` | Tồn dự kiến, Tồn | decimal | | máy, chỉ đọc |
| `prevdocDoctype`, `prevdocDocname` | (ẩn) | | | không dùng (không có nguồn trước báo giá) |
| `orderedQty` | Đã đặt | decimal | | máy; = Σ số lượng của dòng đơn bán đã duyệt có `quotationItem` bằng dòng này, quy đổi `stockQty` (quotation.py `get_ordered_status`:193) |

Bảng thuế `quotationTaxes`, `paymentSchedule` như bảng thuế hoá đơn bán.

### 1.3 Trạng thái báo giá

`Nháp` (chưa duyệt) → `Mở` (đã duyệt, chưa có đơn) → `Đã đặt một phần` nếu có dòng `orderedQty < stockQty` nhưng đã có đơn → `Đã đặt hàng` khi mọi dòng đủ. `Mất` = lệnh "Đánh dấu mất" (cần ≥ 1 lý do, chỉ báo giá đã duyệt, không được khi đã có đơn; quotation.py `declare_enquiry_lost`:284). `Hết hạn` do job quét hằng ngày: đã duyệt, `validTill` < hôm nay, chưa có đơn (quotation.py `set_expired_status`:539). `Đã huỷ`.

## 2. Đơn bán hàng

### 2.1 Đầu phiếu `salesOrders`

| fieldname ERPNext | cột erp2 | nhãn | kiểu | bắt buộc | mặc định / nguồn | sửa sau duyệt |
| --- | --- | --- | --- | --- | --- | --- |
| customer | `customer` | Khách hàng | link | ✓ | | Không |
| customer_name | `customerName` | Tên khách | string 255 | | | Không |
| transaction_date | `transactionDate` | Ngày đặt | date | ✓ | hôm nay | Không |
| delivery_date | `deliveryDate` | Ngày giao | date | ✓ | | ✓ (qua Sửa đơn) |
| po_no, po_date | `poNo`, `poDate` | Số đơn của khách, Ngày | string 140, date | | | ✓ |
| company | `company` | | link | ✓ | | Không |
| order_type | (bỏ) | | | | luôn `sales` | |
| currency, conversion_rate, selling_price_list, price_list_currency, plc_conversion_rate | cùng tên camelCase | Loại tiền, Tỷ giá, Bảng giá | | ✓ | khuôn Mua hàng đợt 1 §5.4 | Không |
| tax_category, taxes_and_charges, apply_discount_on, additional_discount_percentage, discount_amount | | | | | | Không |
| payment_terms_template | | | | | khách | ✓ |
| set_warehouse | `setWarehouse` | Kho giao | link | | mặc định mặt hàng | ✓ |
| customer_address, shipping_address_name, contact_person, billing_address | | Địa chỉ… | | | khách | ✓ |
| skip_delivery_note | `skipDeliveryNote` | Không cần giao | boolean | | máy: mọi dòng là dịch vụ/không tồn kho và cờ `skipDeliveryNoteForServiceItems` bật (sales_order.py `reset_skip_delivery_note`) | máy |
| advance_paid | `advancePaid` | Đã thu trước | decimal | | máy, từ phiếu thu có tham chiếu đơn (đợt 5) | |
| bypass_credit_limit_check | `bypassCreditLimitCheck` | Bỏ kiểm hạn mức | boolean | | khách | ✓ cho vai trò `creditController` |
| status | | | | | derive | |
| per_delivered | `progressDelivered` | Đã giao (%) | decimal(7,2) | | máy | |
| per_billed | `progressInvoiced` | Đã lập hoá đơn (%) | decimal(7,2) | | máy | |
| total_*, grand_total, rounded_total, in_words, base_* | | | | | máy | |
| tc_name, terms, remarks | | | | | | ✓ |
| `taxIndustryGroup` hoặc địa điểm kinh doanh | không có ở đơn | | | | để đợt 6 gắn vào hoá đơn | |

Bỏ: `sales_partner`, `commission_rate`, `sales_team`, `campaign`, `source`, `project` (giữ nếu Dự án bật), `is_internal_customer` và mọi trường liên công ty, `reserve_stock`, `from_date/to_date/auto_repeat`, `delivery_status`/`billing_status` (suy ra từ hai % và trạng thái), `has_unit_price_items`.

### 2.2 Dòng `salesOrderItems`

| cột erp2 | nhãn | kiểu | bắt buộc | mặc định / nguồn |
| --- | --- | --- | --- | --- |
| `itemCode`, `itemName`, `description` | | | ✓ | |
| `deliveryDate` | Ngày giao | date | ✓ | đầu phiếu; không trước `transactionDate` (sales_order.py `validate_delivery_date`:383) |
| `warehouse` | Kho giao | link | ✓ cho hàng tồn kho khi Kho bật | đầu phiếu → mặc định hàng (sales_order.py `validate_warehouse`:419) |
| `qty`, `uom`, `conversionFactor`, `stockUom`, `stockQty` | Số lượng, ĐVT | | ✓ | như Mua hàng đợt 0 §1.3 |
| `priceListRate`, `discountPercentage`, `discountAmount`, `rate`, `amount`, `netRate`, `netAmount`, `base*` | | | | |
| `itemTaxTemplate`, `itemTaxRate` | | | | |
| `quotationItem` | (ẩn) | link | | dòng báo giá (so khớp `prevdoc_docname`/`quotation_item` v15) |
| `deliveredQty` | Đã giao | decimal(21,9) | | máy, theo `uom` của dòng |
| `invoicedQty` | Đã lập hoá đơn | decimal(21,9) | | máy, theo `uom` (khác ERPNext `billed_amt`) |
| `returnedQty` | Đã trả | decimal(21,9) | | máy, từ phiếu trả |
| `plannedQty`… | bỏ | | | sản xuất, mua theo đơn: ngoài phạm vi |
| `deliveredBySupplier` | bỏ | | | ngoài phạm vi |
| `projectedQty`, `actualQty` | Tồn dự kiến, Tồn | | | máy |

### 2.3 Quy trình và tiến độ

Process của `salesOrder`: parts `delivery` và `invoice`; `process.from.quotation` = `{ fields, lines: { line: 'quotationItems', from: 'orderedQty', quantity: { from: 'stockQty', to: 'stockQty' }, takenFrom: 'quotationItem' } }`. Báo giá dòng "còn lại" = `stockQty − orderedQty` (quotation.py `_make_sales_order`:422). `draftsBelowDoNotCount: true`; `closeWithoutBelow` cho lệnh Đóng.

Công thức (theo số lượng, sau khi trừ hàng trả):

```
qtyNet     = min(qty, max(qty − returnedQty, deliveredQty))        (sales_order.py get_qty_net_of_returns:1242)
progressDelivered(dòng) = min(100, deliveredQty×factor / (qty×factor) × 100)
progressInvoiced(dòng)  = min(100, invoicedQty / qty × 100)
progressX(cả đơn)       = weightedPercent(dòng, trọng số = amount)
```

Dòng có `skipDeliveryNote` hoặc không phải hàng tồn kho (khi Kho bật) tính giao = lập hoá đơn (status_updater.py:47-68).

Trạng thái (suy ra, status_updater.py:47-68):

| Điều kiện | Hiển thị |
| --- | --- |
| nháp | Nháp |
| huỷ | Đã huỷ |
| đã đóng | Đã đóng |
| tạm giữ | Tạm giữ |
| `progressDelivered` < 100 và `progressInvoiced` < 100 | Chờ giao và lập hoá đơn |
| `progressDelivered` ≥ 100 (hoặc bỏ giao) và `progressInvoiced` < 100 | Chờ lập hoá đơn |
| `progressDelivered` < 100 và `progressInvoiced` ≥ 100 | Chờ giao |
| cả hai ≥ 100 | Hoàn thành |

### 2.4 Lệnh

- **Duyệt**: kiểm §3, khoá báo giá nguồn, ghi `orderedQty`, kiểm hạn mức (`checkCreditLimit`, trừ khi `bypassCreditLimitCheck` và người dùng được phép; sales_order.py `check_credit_limit`:548).
- **Tạm giữ / Đóng / Mở lại** (`update_status`:574): Đóng khi còn dở thì dòng chưa giao không tính "còn lại"; mở lại một đơn Đóng hoặc Tạm giữ thì kiểm lại hạn mức. Đóng/tạm giữ chặn "Tạo ▾" sang phiếu giao và hoá đơn (`check_sales_order_on_hold_or_close`, selling_controller.py:609).
- **Sửa đơn đã duyệt** (`updateItems`, accounts_controller.py `update_child_qty_rate`:4668): đổi `qty`, `rate`, `deliveryDate`, thêm dòng; không được giảm số lượng dưới số đã giao (:4784 "Cannot set quantity less than delivered quantity") hoặc đã lập hoá đơn; không xoá dòng đã giao hoặc đã lập hoá đơn (`validate_child_on_delete`:4471-4505); đổi ĐVT bị chặn khi đã có chứng từ sau.
- **Huỷ**: chặn khi đơn Đóng (sales_order.py:502) hoặc còn phiếu giao/hoá đơn (kể cả nháp; `check_nextdoc_docstatus`:552) → `SALES_HAS_NEXT_DOC`.
- **Tạo ▾** (hiển thị theo trạng thái và công tắc): Phiếu giao hàng (dòng còn `qty − deliveredQty − đang lập`, `make_delivery_note`:1081, bỏ hàng `skipDeliveryNote`), Hoá đơn bán (`qtyNet − invoicedQty`, `make_sales_invoice`:1251), Thu tiền (đợt 5). Báo giá: Đơn bán hàng.
- **Lấy dòng từ**: ở đơn bán lấy từ Báo giá; ở phiếu giao và hoá đơn lấy từ Đơn bán (đợt 2, 3).
- **Tab Liên kết**: dùng `docLinks` + `client/pages/purchasing/links-tab.tsx` dạng chung.

## 3. Luật kiểm và mã lỗi

| Mã | HTTP | Khi nào | Nguồn |
| --- | --- | --- | --- |
| `SALES_ITEM_NOT_SALEABLE` | 400 | hàng không bán được | selling_controller.py:1057 |
| `SALES_DELIVERY_DATE_BEFORE_ORDER` | 400 | ngày giao trước ngày đặt | sales_order.py:383 |
| `SALES_WAREHOUSE_REQUIRED` | 400 | hàng tồn kho thiếu kho | sales_order.py:419 |
| `SALES_DUPLICATE_ITEM` | 400 | trùng mặt hàng, tắt `allowMultipleItems` (khoá item+mô tả+kho+nguồn+lô) | selling_controller.py:977 |
| `SALES_PO_DUPLICATE` | 409 | số đơn của khách trùng, tắt `allowAgainstMultiplePo` | sales_order.py:306 |
| `SALES_RATE_CHANGED` | 400/warn | giá khác báo giá, bật `maintainSameRate` | sales_order.py:453 |
| `SALES_PRICE_BELOW_COST` | 400 | giá bán thấp hơn giá vốn hoặc giá mua gần nhất, bật `validateSellingPrice` (trừ phiếu trả) | selling_controller.py:400 |
| `SALES_QUOTATION_EXPIRED` | 409 | đặt đơn từ báo giá hết hạn, tắt `allowOrderFromExpiredQuotation` | quotation.py:403 |
| `SALES_QUOTATION_MISMATCH` | 400 | đơn không khớp báo giá (công ty, hàng, ĐVT, hệ số) | sales_order.py `validate_with_previous_doc`:438 |
| `SALES_QUOTATION_LOST_NEEDS_REASON` | 400 | mất mà không có lý do | quotation.py:284 |
| `SALES_CREDIT_LIMIT_EXCEEDED` | 409 | đợt 0 §5 | customer.py:625 |
| `SALES_QTY_BELOW_DELIVERED` | 400 | sửa đơn dưới số đã giao | accounts_controller.py:4784 |
| `SALES_HAS_NEXT_DOC` | 409 | huỷ khi còn chứng từ sau | sales_order.py:552 |
| `SALES_ORDER_CLOSED` | 409 | tạo chứng từ sau từ đơn đóng/tạm giữ | selling_controller.py:609 |
| `ALREADY_EXISTS` | 409 | trùng khoá nghiệp vụ (`isUniqueConstraintViolation`) | AGENTS.md |

Lệch phiên bản (`lifecycleVersion`) trả 409 qua `lifecycleErrorFields()`, trạng thái cấm trả 400.

## 4. Ghi sổ

Không ghi sổ kho, không bút toán. Đơn bán có thể làm "đã thu trước" khi phiếu thu tham chiếu đơn (đợt 5); phần đó ghi nợ 131 / có 131 ở phiếu thu, không ở đơn.

Tồn có thể bán: con số tính `actualQty − Σ(qty − deliveredQty chưa giao)` của đơn đã duyệt không đóng, hiển thị ở dòng đơn. Không giữ chỗ cứng. Nếu `server/purchasing/projected.ts` dùng chung, thêm phần "đã đặt bán" ở đó (chạm chéo: ghi nhận).

## 5. Ví dụ số

Báo giá 10 cái × 100.000 = 1.000.000. Đơn A từ báo giá 6 cái → báo giá "Đã đặt một phần" (còn 4). Đơn A (6 cái): giao 3 → `progressDelivered` = 50%, lập hoá đơn 0% → "Chờ giao và lập hoá đơn". Lập hoá đơn 3 cái → `progressInvoiced` = 50%. Khách trả 1 cái: phiếu trả giảm `deliveredQty` còn 2, `returnedQty` = 1; `qtyNet = min(6, max(6−1, 2)) = 5`, nên số còn lập hoá đơn = 5 − 3 = 2 và số còn giao = 6 − 2 = 4.

## 6. Migration

`202612240200_sales_quotations_orders.ts` (up/down): bảng `quotations`, `quotationItems`, `quotationTaxes`, `quotationLostReasons`, `salesOrders`, `salesOrderItems`, `salesOrderTaxes`; mỗi bảng đủ cột chung; duy nhất `(company, name)`; chỉ mục `customer`, `status`, `deliveryDate`. Hạt giống: danh mục `lostReasons` (lý do mất) nếu chưa có. Job `quotation-expiry` (khuôn job nền hiện có, theo `.agents/rules/process.md`).

## 7. Test

- Tiến độ và trạng thái: ví dụ §5; dòng `skipDeliveryNote`; huỷ khi còn phiếu giao.
- Sửa đơn: giảm dưới số đã giao 400; xoá dòng đã giao 400.
- Báo giá: hết hạn do job; Mất cần lý do; đặt đơn từ báo giá hết hạn.
- Hạn mức nợ khi duyệt và khi mở lại đơn.
- Quyền: 401/403, ẩn nút theo vai trò; tắt `salesOrdering`.
- Migration up/down.

## 8. Cần điều phối quyết

1. Báo giá luôn đi sau khi khách có hồ sơ; "Tạo khách ngay trong báo giá" là hộp nhỏ, không phải danh mục liên hệ (ngoài phạm vi). Đã giả định.
2. Đơn không giữ chỗ cứng; chỉ có tồn có thể bán tính. Đã giả định vì `reserve_stock` cần Kho nâng cấp lớn.

## 9. Đã dựng (19/12/2026)

Máy chủ: `server/sales/*`, `server/routes/sales-selling.ts`, migration `202612240200_sales_quotations_orders` và `202612240120_sales_shell_figures`. Màn hình: `client/pages/sales/selling/*`, `client/pages/sales/home.tsx`. Chữ: `client/locales/sales/selling-*.ts`. Ghi chú cho người sau: `.agents/rules/sales.md`. Khác với đặc tả:

- Đơn lập từ báo giá nối `qty` với `qty` (cùng ĐVT và hệ số với dòng báo giá), `orderedQty` tính theo đơn vị của dòng, không theo ĐVT kho. Không chặn đặt quá số báo giá: ERPNext cũng không chặn.
- Lý do mất là danh sách cố định năm lý do (giá cao hơn, giao chậm, hết hàng, khách dừng dự án, khác), chưa là danh mục.
- Kiểm trùng đơn mua của khách chỉ đếm đơn đã xác nhận.
- Người kiểm soát hạn mức nợ qua được khi xác nhận, tiếp tục và tạm dừng-tiếp tục; `server/documents/service.ts` gọi `preparePosting` thêm cho `resume`.
- Đơn đã đóng: bản thân engine từ chối huỷ bằng `NOT_CANCELLABLE`; nhánh `SALES_ORDER_CLOSED` ở bước huỷ chỉ để phòng thủ.
- Tiêu đề trạng thái của đơn (Cần giao, Cần lập hoá đơn, ...) suy ra ở máy khách từ `progressDelivered`, `progressInvoiced`, `skipDeliveryNote`.
- Chưa có nút "Tạo" sang Phiếu giao và Hoá đơn (đợt 2, 3): không để nút chết.

Test: `tests/server/sales-orders-core.test.ts` (11 ca, thêm `validateSellingPrice`: tạo và xác nhận, 401/403, đơn từ báo giá, hạn mức nợ, trùng đơn mua, Sửa đơn, mất và hết hạn, giữ nguyên đơn giá, bốn khối số liệu thiết lập và trang chủ, không bút toán khi Kế toán tắt và bật), cùng `features.test.ts`, `sales-core-routes.test.ts`, `sales-core-migrations.test.ts`.

### 9.1 Sửa lần hai (19/12/2026, theo góp ý của điều phối)

- Bảng dòng: cột Số lượng và ô nhập chỉ rộng bằng con số (`field-sizing: content` cho ô số lượng và tỉ lệ trong `client/styles.css`, dùng chung với Mua hàng); cột Mặt hàng nhận phần dư.
- Bản ghi một cột (390): Tiến độ và Tiền nằm SAU tab Hàng hoá (quy tắc 34). Trên trang bản ghi, khối tổng tiền đi vào ô thuộc tính (`useRecordSlots()` ở `fields.tsx`), không dựng trên thân.
- Trang chủ theo `mau/trang-chu-ok*`: bốn thẻ số (Đơn chờ giao, Chờ lập hoá đơn, Phải thu quá hạn, Doanh thu tháng), khối "Mới cập nhật", sơ đồ Báo giá, Đơn bán hàng, Hoá đơn bán hàng, Thu tiền / Công nợ phải thu, giữ khối "Từ thuê bao đến thu tiền". Thẻ không có dữ liệu thì ẩn.
- Menu: Tổng quan, Báo giá, Đơn bán hàng, Hoá đơn bán hàng, Trả lại hàng bán, Thu tiền, Khách hàng, Phiếu nhắc nợ, rồi nhóm Mặt hàng, Thuê bao, Báo cáo, Thiết lập. Tên "Đơn bán hàng", "Hoá đơn bán hàng" ở tiêu đề và breadcrumb; mã route và quyền không đổi.
- Cột số chỉ chứa số: chưa đặt/giao/lập hoá đơn ghi 0 (danh sách ghi 0%), không ghi chữ; cột Số lượng của bảng dòng báo giá giữ tên "Số lượng"; dòng "Cộng sau chiết khấu" chỉ hiện khi khác Tổng cộng (luật 17); số to của thẻ trang chủ dùng cỡ `text-28`.
- Test thêm: `validateSellingPrice` (giá dưới giá vốn lấy từ sổ kho: mua và nhận 100.000, bật kiểm thì 80.000 bị `SALES_PRICE_BELOW_COST`, 120.000 qua, tắt kiểm thì 80.000 qua). Tổng 11 ca.
- Ảnh Kế toán tắt chụp bằng cách chặn `/api/features` rồi thêm `accounting` vào `disabled` (dev có kỳ đã khoá nên không tắt thật được). Lỗi gặp khi chụp: Vite dev phục vụ bản `manifest.ts` cũ (Bán hàng còn `needs: ['accounting']`) nên Bán hàng biến mất; khởi động lại dev là hết, không phải lỗi mã. Quét chữ `bút toán|tài khoản|TK số|Nợ|Ghi sổ` trên mọi ảnh: không có.

### 9.2 So mock với bản dựng (viết lại 19/12/2026 sau vòng duyệt ảnh; ảnh ở `storage/ui-workflow/ban-hang/dot-1/`, hậu tố `-bat-` Kế toán bật, `-tat-` Kế toán tắt, `-kho-` Kho tắt, bốn cỡ 1440/1024/768/390)

Bốn cặp mock | bản dựng đặt cạnh nhau ở `dot-1/doi-chieu/`: `vuot-han-muc-1440`, `cho-giao-390`, `trang-chu-trong-1440`, `trang-chu-1440`.
Bản trước ghi "Khớp" ở những chỗ bản dựng khác mock; bảng này chỉ ghi điều nhìn thấy trong ảnh.

Đã làm cho khớp mock (vòng này): cột "Tồn có thể bán" trước Số lượng (tồn kho trừ phần các đơn đang mở của khách khác chưa giao; Kho tắt thì không có cột);
hộp vượt hạn mức ở đầu thân, rộng cả thân, trên bảng dòng (bảng cộng dồn, câu hoá đơn quá hạn, tên người giữ vai trò Kiểm soát hạn mức nợ, nút "Thu tiền <khách>" mở phiếu thu
đã chọn sẵn khách); đầu đơn Khách hàng, Ngày đặt, Ngày giao, Kho giao, Số đơn của khách; cột phải Tiền, Thanh toán, Hạn mức nợ của khách (Đang dùng và thanh, Hạn mức,
Còn được nợ), Giao hàng (Địa chỉ giao, Người liên hệ, Email người liên hệ), các trường còn lại gom nhóm "Khác"; nút "Lấy dòng từ báo giá" cạnh "Thêm dòng";
thẻ dòng 390 ba hàng (tên và thành tiền; số lượng, đơn vị, giá một đơn vị; "Đã giao, hẹn, trễ" và "Hoá đơn"); thanh tiến độ dùng màu `--primary`;
trang chủ trống có panel "Bắt đầu" bốn bước, câu "Mới cập nhật" rỗng; dòng phụ trên thẻ số ("trễ" đỏ, chưa lập hoá đơn).

Còn khác mock (biết rõ, không giấu):

| Chỗ | Mock | Bản dựng | Lý do |
| --- | --- | --- | --- |
| Đường dẫn trên cùng trang chủ | "Bán hàng › Tổng quan" | khớp (dùng cùng cách của Mua hàng ở `components/breadcrumbs.tsx`) | Đã làm ở vòng duyệt thứ ba |
| Trang chủ: làn "Khách trả hàng" | có | không có | Hoãn tới khi có phiếu trả (đợt sau) |
| Trang chủ: hàng Phiếu giao hàng, nút Tạo sang Phiếu giao / Hoá đơn, dòng "Phiếu giao chưa lập hoá đơn" trong hộp hạn mức | có | không có (hộp hạn mức vẫn cộng phiếu giao không theo đơn vào "Hoá đơn còn nợ" ở số liệu, chưa tách dòng) | Đợt 2 và đợt 3 |
| Thẻ số thứ hai trang chủ | "Đã giao … chưa lập" | "… chưa lập hoá đơn" | Chưa có phiếu giao để đếm "đã giao" |
| Menu "Công nợ phải thu" | có | không (báo cáo ở nhóm Báo cáo) | Không dựng thêm dòng menu |
| Nhóm "Người" | Người lập, Được giao | Người tạo, Người sửa cuối, Người phụ trách, Được giao, đặt cuối cột | Luật 25 của trang bản ghi dùng chung; nhóm "Khác" nằm trước nó, không sau |
| Kho giao có dấu * | bắt buộc | dấu * hiện ở đơn; máy chủ chỉ bắt kho khi có dòng hàng tồn kho (không có kho thì lấy kho mặc định của mặt hàng) | Giữ luật cũ của lõi, không siết thêm |
| Tồn có thể bán | theo kho giao | tính theo kho ở đầu đơn, chưa theo kho riêng của từng dòng; chỉ hiện ở đơn nháp | Đơn đã chạy thì cột này không còn ý nghĩa |
| Đã thu trước | số tiền | luôn "0 đ" (chưa có tính năng thu trước theo đơn) | Hoãn |
| Hàng "Tiền hàng" | luôn có | ẩn khi bằng Tổng cộng (không thuế, không chiết khấu) | Luật 17 |
| Thanh tiến độ | đỏ/cam | màu chính của giao diện | Yêu cầu: `--primary` |
| Bản chụp nháp | số liệu mẫu giàu | số liệu thử của kịch bản chụp, ít dòng | Mock vẽ tay, bản chụp từ dữ liệu thử |
| Mẫu in Yêu cầu báo giá | không nói | lề bảng chưa chỉnh như mẫu Báo giá | Mẫu Báo giá đã chỉnh; mẫu RFQ để vòng sau |

Chạy chụp: Kế toán bật, Kế toán tắt, Kho tắt, mỗi chế độ bốn cỡ; không lỗi console, không yêu cầu lỗi, không cuộn ngang; chế độ tắt Kế toán không có chữ kế toán;
chế độ tắt Kho không có cột Tồn có thể bán.

## 10. Gửi báo giá cho khách (19/12/2026, chủ dự án đặt)

Mẫu in "Báo giá" chuẩn (`scripts/print/build-quotation-template.ts`; mục "In" của ngăn báo giá in ra mẫu này) và nút "Gửi khách" trên báo giá đã xác nhận, chưa mất,
chưa hết hạn. Hộp thoại: email của khách (kèm tên người liên hệ), ô "Email khác", Tiêu đề và Nội dung điền sẵn và sửa được, dòng đính kèm và Reply-To.
Máy chủ kiểm mọi địa chỉ, in PDF từ mẫu mặc định, gửi qua hộp thư chung, ghi Nhật ký. Cùng khoá thao tác thì không gửi lại; hộp thư chưa cấu hình hay đã tắt thì
báo rõ và vẫn tải được PDF. Quyền: xem và `submit` trên báo giá, giống Yêu cầu báo giá. Ghi chú đầy đủ ở `.agents/rules/sales.md` và `.agents/rules/print.md`.
Email người liên hệ (`contactEmail`, cột trên báo giá và đơn, migration `202612250500_sales_contact_email`): tự lấy từ email khách khi chọn khách, sửa được, kiểm đúng một địa chỉ,
sao từ báo giá sang đơn; hộp thoại "Gửi khách" hiện nó thành một dòng đã tick sẵn cạnh email công ty của khách (trùng thì chỉ một dòng), "Email khác" giữ nguyên.
Nhật ký ghi một hành động riêng `record.emailSent`: "đã gửi báo giá cho a@x, b@y" (cùng cách cho Yêu cầu báo giá). Mẫu in có đầu trang logo, tên, MST, địa chỉ, điện thoại, email;
bảng hàng thẳng lề với chữ.
Migration `202612250510_sales_index_gaps` thêm index, quan hệ danh mục và quan hệ dòng cho Báo giá, Đơn bán, Phiếu giao, Hoá đơn bán (test `documents-indexes`).
