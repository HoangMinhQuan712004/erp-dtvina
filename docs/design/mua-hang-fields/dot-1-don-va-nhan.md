# Mua hàng đợt 1 — Đơn mua hàng và Phiếu nhận hàng

Hai loại mới: `purchaseOrder` (Đơn mua hàng, số `DMH-{YYYY}-{#####}`) và `purchaseReceipt` (Phiếu nhận hàng, số `PNH-{YYYY}-{#####}`, in theo 01-VT). Đơn mua không ghi sổ. Phiếu nhận ghi sổ kho và ghi công nợ tạm tính vào TK 331. Đợt 1 chỉ phát hành cùng phần "hoá đơn gắn phiếu nhận" của đợt 2 (TK §6).

Nguồn: [mua-hang.md](../mua-hang.md) (TK §…); `luat-mua-hang.md` và `erpnext-chay-that.md` trong `storage/ui-workflow/mua-hang/` (Luật §…, CT §…); ERPNext trong `erpnext-dev-bench-1`. Quy đổi đơn vị theo [dot-0-nen.md](dot-0-nen.md) §1.

## 1. Đơn mua hàng

Cả hai bảng đầu phiếu có đủ cột chung của chứng từ (`commonColumns` trong migration `202612161400_stock_vouchers.ts`) và cột của quy trình. Cột "Sửa sau duyệt": ✓ sửa trực tiếp; "Sửa đơn" đi qua lệnh ở §3.3; trống là không.

### 1.1 Đầu phiếu `purchaseOrders`

| fieldname ERPNext                                                                                                                   | cột erp2                                         | nhãn                                                   | kiểu                                   | bắt buộc | mặc định / nguồn                                                        | sửa sau duyệt |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------ | -------------------------------------- | -------- | ----------------------------------------------------------------------- | ------------- |
| supplier                                                                                                                            | `supplier`                                       | Nhà cung cấp                                           | link `supplier`                        | ✓        | người dùng                                                              |               |
| supplier_name                                                                                                                       | `supplierName`                                   | Tên nhà cung cấp                                       | string 255                             |          | từ NCC                                                                  |               |
| transaction_date                                                                                                                    | `transactionDate`                                | Ngày đặt                                               | date                                   | ✓        | ngày công ty                                                            |               |
| schedule_date                                                                                                                       | `scheduleDate`                                   | Ngày cần hàng                                          | date                                   | ✓        | ngày sớm nhất của các dòng; ≥ ngày đặt                                  | ✓             |
| set_warehouse                                                                                                                       | `setWarehouse`                                   | Kho nhận                                               | link `warehouse`                       |          | đổ xuống dòng                                                           |               |
| order_confirmation_no                                                                                                               | `orderConfirmationNo`                            | Số xác nhận của người bán                              | string 140                             |          |                                                                         | ✓             |
| order_confirmation_date                                                                                                             | `orderConfirmationDate`                          | Ngày xác nhận                                          | date                                   |          |                                                                         | ✓             |
| contact_person, shipping_address                                                                                                    | `contactPerson`, `shippingAddress`               | Người liên hệ, Địa chỉ giao                            | string 140, text                       |          | từ NCC, Công ty                                                         | ✓             |
| currency                                                                                                                            | `currency`                                       | Loại tiền                                              | link `currency`                        | ✓        | NCC → công ty                                                           |               |
| conversion_rate                                                                                                                     | `conversionRate`                                 | Tỷ giá                                                 | decimal(21,9)                          | ✓        | tỷ giá ngày đặt; 1 nếu cùng tiền                                        |               |
| buying_price_list                                                                                                                   | `buyingPriceList`                                | Bảng giá mua                                           | link `priceList` (buying)              |          | NCC → nhóm → thiết lập mua hàng                                         |               |
| tax_category                                                                                                                        | `taxCategory`                                    | Nhóm thuế                                              | link `taxCategory`                     |          | từ NCC                                                                  |               |
| taxes_and_charges                                                                                                                   | `taxesAndCharges`                                | Mẫu thuế                                               | link `purchaseTaxesAndChargesTemplate` |          | mặc định                                                                | Sửa đơn       |
| apply_discount_on                                                                                                                   | `applyDiscountOn`                                | Giảm giá tính trên                                     | `grandTotal`, `netTotal`               |          | `grandTotal`                                                            | Sửa đơn       |
| additional_discount_percentage, discount_amount                                                                                     | `additionalDiscountPercentage`, `discountAmount` | Giảm giá (%), Tiền giảm                                | decimal                                |          | 0                                                                       | Sửa đơn       |
| payment_terms_template                                                                                                              | `paymentTermsTemplate`                           | Điều khoản thanh toán                                  | link                                   |          | NCC → nhóm                                                              |               |
| tc_name, terms                                                                                                                      | `tcName`, `terms`                                | Mẫu điều khoản, Điều khoản                             | link, text                             |          |                                                                         | ✓             |
| remarks                                                                                                                             | `remarks`                                        | Ghi chú                                                | text                                   |          |                                                                         | ✓             |
| cost_center, project                                                                                                                | `costCenter`, `project`                          | Trung tâm chi phí, Dự án                               | link                                   |          | ẩn khi Kế toán tắt                                                      |               |
| total_qty, total, net_total, total_taxes_and_charges, grand_total, rounding_adjustment, rounded_total, in_words và các cột `base_*` | cùng tên camelCase                               | Tổng số lượng, Tổng tiền hàng, Tiền thuế, Tổng cộng, … | decimal(21,9)                          |          | máy tính như hoá đơn (`server/accounting/taxes.ts`, `payment-terms.ts`) | theo Sửa đơn  |
| advance_paid                                                                                                                        | `advancePaid`                                    | Đã trả trước                                           | decimal                                |          | sổ trả trước `advancePaymentLedgerEntries` cập nhật                     | máy           |
| party_account_currency                                                                                                              | `partyAccountCurrency`                           | (ẩn)                                                   | string 8                               |          | tài khoản 331 của NCC                                                   |               |
| per_received                                                                                                                        | `progressReceived`                               | Đã nhận (%)                                            | decimal(7,2), index                    |          | §2                                                                      | máy           |
| per_billed                                                                                                                          | `progressInvoiced`                               | Đã có hoá đơn (%)                                      | decimal(7,2), index                    |          | §2                                                                      | máy           |

Bảng con `paymentSchedule` và `itemWiseTaxDetails` cùng cấu trúc với hoá đơn mua.

### 1.2 Dòng hàng `purchaseOrderItems`

| cột erp2                                                 | nhãn                        | kiểu             | bắt buộc                           | mặc định / nguồn                                                                                          | sửa sau duyệt                         |
| -------------------------------------------------------- | --------------------------- | ---------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `itemCode`                                               | Mặt hàng                    | link `item`      | ✓                                  |                                                                                                           | Sửa đơn (dòng mới)                    |
| `itemName`, `description`                                | Tên hàng, Mô tả             | string 255, text |                                    | từ mặt hàng                                                                                               | Sửa đơn                               |
| `scheduleDate`                                           | Ngày cần                    | date             | ✓                                  | đầu phiếu                                                                                                 | Sửa đơn                               |
| `warehouse`                                              | Kho nhận                    | link             | ✓ khi Kho bật và hàng theo dõi tồn | đầu phiếu → mặc định mặt hàng                                                                             | Sửa đơn                               |
| `qty`, `uom`, `conversionFactor`, `stockUom`, `stockQty` | Số lượng …                  | đợt 0 §1.3       | ✓                                  | `uom` = `purchaseUom`                                                                                     | Sửa đơn (`qty`)                       |
| `priceListRate`, `discountPercentage`, `discountAmount`  | Giá niêm yết, CK %, Tiền CK | decimal(21,9)    |                                    | bảng giá (`priceOf`)                                                                                      | Sửa đơn                               |
| `rate`                                                   | Đơn giá                     | decimal(21,9)    | ✓ (≥ 0)                            | giá bảng; nếu bật "lấy giá mua gần nhất" và bảng giá không có thì giá của phiếu đã duyệt gần nhất × hệ số | Sửa đơn, chỉ khi dòng chưa có hoá đơn |
| `amount`, `netRate`, `netAmount`, `base*`                | Thành tiền …                | decimal(21,9)    |                                    | máy                                                                                                       | máy                                   |
| `lastPurchaseRate`                                       | Giá mua gần nhất            | decimal          |                                    | máy, chỉ đọc                                                                                              |                                       |
| `itemTaxTemplate`, `itemTaxRate`                         | Mẫu thuế của hàng           | link, text       |                                    | mặt hàng → nhóm                                                                                           | Sửa đơn                               |
| `expenseAccount`, `costCenter`, `project`                | (ẩn khi Kế toán tắt)        | link             |                                    | máy                                                                                                       |                                       |
| `receivedQty`, `invoicedQty`                             | Đã nhận, Đã có hoá đơn      | decimal(21,9)    |                                    | máy, theo `uom` của dòng                                                                                  | máy                                   |
| `itemGroup`                                              | Nhóm hàng                   | string           |                                    | mặt hàng                                                                                                  |                                       |

Bảng `purchaseOrderTaxes`: cùng cột với `taxes` của hoá đơn mua (`invoice-fields.ts`, `PURCHASE_TAX_FIELDS`).

Không làm trong đợt này: gia công ngoài, giao thẳng cho khách, nội bộ, liên kết yêu cầu vật tư và báo giá (đợt sau), quy tắc giá, phí vận chuyển theo quy tắc, hợp đồng khung, lặp tự động, trọng lượng.

Chỉ mục: ngoài chỉ mục chung: `(supplier, status)`, `(transactionDate, id)`, `scheduleDate`, `progressReceived`, `progressInvoiced`, `grandTotal`. Dòng: `documentId`, `(itemCode, documentId)`, `(warehouse, documentId)`.

## 2. Trạng thái và hai con số

### 2.1 Công thức

Gọi q là `qty` của dòng đơn, N(q) là tổng `qty` của các dòng **đã duyệt** trỏ vào dòng đó.

```text
receivedQty  = N(phiếu nhận, phần đạt) + N(hoá đơn mua có cập nhật kho)
invoicedQty  = N(mọi hoá đơn mua) − N(hoá đơn trả lại)
progressReceived = Σ min(receivedQty, q) ÷ Σ q × 100    (chỉ dòng hàng theo dõi tồn; không có dòng nào thì 100)
progressInvoiced = Σ min(invoicedQty, q) ÷ Σ q × 100
```

Theo số lượng, giống ERPNext `per_received`, `per_billed` và TK §3.5. Số của nháp và chứng từ đang duyệt không trừ, chỉ hiện ("đang nháp 5").

### 2.2 Trạng thái hiển thị

Không thêm giá trị `status` mới; suy ra từ trạng thái quy trình và hai con số.

| `status` quy trình                         | điều kiện      | hiển thị                             |
| ------------------------------------------ | -------------- | ------------------------------------ |
| `draft`, `review`, `returned`, `cancelled` |                | Nháp, Đang duyệt, Bị trả lại, Đã huỷ |
| `paused`                                   |                | Tạm giữ                              |
| `closed`                                   |                | Đã đóng                              |
| `approved`, `active`                       | nhận = 0       | Chờ nhận hàng                        |
| `approved`, `active`                       | 0 < nhận < 100 | Nhận một phần                        |
| `approved`, `active`                       | nhận = 100     | Chờ hoá đơn                          |
| `completed`                                | cả hai = 100   | Hoàn thành                           |

Ai cập nhật: `ProcessEngine.settle` trong cùng giao dịch của bước duyệt hoặc huỷ chứng từ phía sau.

`server/process/lifecycle.ts:285-292` chỉ cho `close` từ `active`/`paused`. Đơn mua cần đóng được cả khi `approved` (chưa nhận gì), và `pause` cũng vậy: thêm `approved` vào `from` của hai bước này cho loại có khai `closeFromApproved`.

### 2.3 Mở rộng bộ máy quy trình

Hiện tại (`server/process/engine.ts`): `room` trừ mọi chứng từ chưa huỷ, **kể cả nháp**, theo đúng một loại đích; `settleOne` chỉ cộng một loại cho mỗi phần việc. TK §3.5 cần hai thứ:

1. **Chỉ trừ chứng từ đã duyệt.** `ProcessSourceDefinition.lines.remaining?: 'live' | 'counted'` (mặc định `live`, không đổi loại cũ). Với `counted`: `room` lấy `done` thay `allocated` làm phần đã lấy, và trả thêm `draft = allocated − done` để màn hình hiện.
2. **Cộng hai loại đích.** `ProcessPartDefinition.also?: readonly { type: string; flag: string }[]`: phần `received` của đơn mua khai `{ type: 'purchaseReceipt', also: [{ type: 'purchaseInvoice', flag: 'updateStock' }] }`. `belowOf` thêm tuỳ chọn `flag`: nối `doc_registry.record_id` với bảng của loại đó và lọc cột cờ bằng true. `settleOne` và `room` cộng `done` của loại chính và các loại `also`.

Đơn mua khai hai phần: `received` (cột `progressReceived`) và `invoiced` (`progressInvoiced`, loại `purchaseInvoice`). Phiếu nhận khai `sources: ['purchaseOrder', 'purchaseInvoice']`; phiếu nhận lập từ hoá đơn mà hoá đơn lập từ đơn phải ghi liên kết tới **cả** dòng đơn và dòng hoá đơn. Hiện `DocumentProcess.prepareLines` (`server/process/documents.ts`) chỉ nhận **một** `source` cho mỗi dòng (nhiều nguồn trên một chứng từ thì được), nên phải mở rộng: `source` thành danh sách, mỗi nguồn sinh một liên kết và được kiểm `room` riêng.

Phần vượt: `% nhận vượt` và `% lập hoá đơn vượt` là hai cột mới của `buyingSettings` (TK §5), mặc định 0. Phần việc khai `limitPercent: (tx) => Promise<number>` thay cho tham số `overrun`.

### 2.4 Khoá và thứ tự khi duyệt phiếu nhận

Tất cả trong một giao dịch của bước duyệt:

1. `lockEntries` các đơn mua và hoá đơn nguồn (khoá dòng `doc_registry`, theo thứ tự khoá).
2. `room` (chỉ đã duyệt) và kiểm giới hạn lại; đơn còn hiệu lực, không tạm giữ, không đóng.
3. `StockLedgerService.post` (khoá cặp mặt hàng × kho).
4. `PostingService.post` (khoá số dư công nợ).
5. Ghi `receivedQty` lên dòng đơn.
6. `settle` các nguồn.

Huỷ đi ngược: kiểm chặn, `posting.reverse`, `stock.cancel`, ghi lại `receivedQty`, `settle`. Duyệt hoá đơn mua khoá cùng thứ tự.

## 3. Luật kiểm của đơn mua

Câu lỗi không nhắc tài khoản.

### 3.1 Khi lưu

| mã                                | câu                                                   | nguồn                                      |
| --------------------------------- | ----------------------------------------------------- | ------------------------------------------ |
| `PURCHASING_PO_NO_ITEMS`          | "Đơn chưa có dòng hàng nào."                          | ERPNext `items` reqd                       |
| `PURCHASING_PO_QTY`               | "Số lượng phải lớn hơn 0."                            | ERPNext                                    |
| `PURCHASING_PO_ITEM_NOT_PURCHASE` | "{item} không đánh dấu là hàng mua."                  | `buying_controller.py`                     |
| `PURCHASING_PO_SCHEDULE_DATE`     | "Ngày cần hàng không được trước ngày đặt."            | `purchase_order.py:validate_schedule_date` |
| `PURCHASING_PO_WAREHOUSE`         | "Chọn kho nhận cho {item}."                           | ERPNext                                    |
| `PURCHASING_PO_DUPLICATE_ITEM`    | "{item} có ở hai dòng." (khi thiết lập không cho lặp) | TK §5                                      |
| `PURCHASING_PO_SUPPLIER_HOLD`     | "Nhà cung cấp đang bị tạm ngừng đặt hàng."            | ERPNext `on_hold`, `hold_type`             |
| `ITEM_UOM_*`                      | đợt 0                                                 |                                            |

### 3.2 Duyệt, tạm giữ, đóng, huỷ

| lệnh    | kiểm                                                      | mã, câu                                                                                                                                                                                                                          |
| ------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Duyệt   | lặp lại §3.1; tỷ giá > 0; NCC còn dùng                    |                                                                                                                                                                                                                                  |
| Tạm giữ | đơn đã duyệt, chưa hoàn thành                             | chặn phiếu nhận và hoá đơn mới, **vẫn cho trả trước** (CT §8)                                                                                                                                                                    |
| Đóng    | đơn đã duyệt; không có phiếu nhận đang duyệt              | `PURCHASING_PO_CLOSE_PENDING` "Còn phiếu đang chờ duyệt: {list}." Đóng rồi vẫn lập hoá đơn được từ phiếu đã nhận (ERPNext chỉ kiểm dòng hoá đơn không có `purchase_receipt`)                                                     |
| Mở lại  | đơn đã đóng                                               |                                                                                                                                                                                                                                  |
| Huỷ     | không có phiếu nhận, hoá đơn mua đang duyệt hoặc đã duyệt | `PURCHASING_PO_HAS_DOCUMENTS` "Không huỷ được: đơn đã có {list}. Huỷ các phiếu này trước." (TK §3.5). Nháp còn lại sẽ bị từ chối lúc duyệt. Khoản trả trước không chặn; huỷ đơn thì bỏ tham chiếu, tiền thành trả trước chưa gắn |

Duyệt phiếu phía sau khi đơn không hợp lệ: `PURCHASING_PO_ON_HOLD` "Đơn {number} đang tạm giữ.", `PURCHASING_PO_CLOSED` "Đơn {number} đã đóng.", `PURCHASING_PO_NOT_APPROVED` "Đơn {number} chưa duyệt hoặc đã huỷ."

### 3.3 Sửa đơn đã duyệt

Lệnh `POST /api/purchasing/orders/:id/updateItems` (ERPNext `update_child_qty_rate`, `child_item_update.py:468,651`), trong một giao dịch, khoá đơn trước:

| thay đổi             | điều kiện                                                                     | mã, câu                                                                                                       |
| -------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| tăng `qty`           | luôn được                                                                     |                                                                                                               |
| giảm `qty`           | ≥ `receivedQty` và ≥ `invoicedQty`                                            | `PURCHASING_PO_BELOW_RECEIVED` "{item}: đã nhận {n}, không giảm xuống dưới số này." và `…_BELOW_INVOICED`     |
| thêm dòng            | luật §3.1                                                                     |                                                                                                               |
| xoá dòng             | `receivedQty` = 0, `invoicedQty` = 0, không chứng từ nào (kể cả nháp) trỏ vào | `PURCHASING_PO_LINE_IN_USE` "{item} đã có phiếu nhận hoặc hoá đơn, không xoá được."                           |
| đổi giá              | dòng chưa có hoá đơn (đã duyệt)                                               | `PURCHASING_PO_PRICE_INVOICED` "{item} đã có hoá đơn, không đổi giá được." (TK §3.5; chặt hơn ERPNext, CT §8) |
| đổi mặt hàng, đơn vị | không                                                                         |                                                                                                               |

Sau lệnh: tính lại thuế, tổng, lịch trả (không nhỏ hơn `advancePaid`: `PURCHASING_PO_BELOW_ADVANCE` "Tổng đơn thấp hơn số đã trả trước {amount}."), `settle`, ghi Nhật ký giá trị cũ và mới. Phiếu nhận đã duyệt không đổi giá theo.

## 4. Phiếu nhận hàng

Chỉ có khi Kho bật. Không bắt buộc có đơn mua, trừ khi thiết lập "bắt buộc đơn mua trước" (`po_required`, `purchase_receipt.py:339`): `PURCHASING_PR_PO_REQUIRED` "{item}: phải lập đơn mua trước."

### 4.1 Đầu phiếu `purchaseReceipts`

Không trường nào sửa được sau duyệt trừ `remarks`.

| cột erp2                                           | nhãn                          | kiểu                | bắt buộc                            | mặc định / nguồn                                |
| -------------------------------------------------- | ----------------------------- | ------------------- | ----------------------------------- | ----------------------------------------------- |
| `supplier`, `supplierName`                         | Nhà cung cấp                  | link, string        | ✓                                   | đơn mua                                         |
| `postingDate`, `postingTime`, `setPostingTime`     | Ngày nhận, Giờ, Sửa ngày giờ  | date, time, boolean | ✓                                   | bây giờ                                         |
| `supplierDeliveryNote`                             | Số phiếu giao của người bán   | string 140          |                                     |                                                 |
| `deliveredBy`                                      | Người giao                    | string 140          |                                     |                                                 |
| `transporterName`, `lrNo`                          | Đơn vị vận chuyển, Số vận đơn | string 140          |                                     |                                                 |
| `setWarehouse`                                     | Kho nhận                      | link                |                                     | đơn mua                                         |
| `rejectedWarehouse`                                | Kho hàng không đạt            | link                | ✓ khi có hàng không đạt hoặc giữ hộ | thiết lập mua hàng                              |
| `currency`, `conversionRate`                       | Loại tiền, Tỷ giá             |                     | ✓                                   | loại tiền theo đơn; tỷ giá **ngày nhận** (§5.4) |
| `buyingPriceList`, `taxesAndCharges`, các cột tổng |                               |                     |                                     | đơn mua; thuế chỉ để hiện, không ghi sổ         |
| `costCenter`, `project`, `remarks`                 |                               |                     |                                     |                                                 |
| `progressInvoiced`                                 | Đã có hoá đơn (%)             | decimal(7,2), index |                                     | máy                                             |
| `postingStatus`                                    |                               |                     |                                     | đường ghi sổ                                    |

### 4.2 Dòng `purchaseReceiptItems`

| cột erp2                                                                                 | nhãn                          | kiểu                                                       | bắt buộc                 | mặc định / nguồn                           |
| ---------------------------------------------------------------------------------------- | ----------------------------- | ---------------------------------------------------------- | ------------------------ | ------------------------------------------ |
| `itemCode`, `itemName`, `description`                                                    | Mặt hàng                      |                                                            | ✓                        |                                            |
| `documentQty`                                                                            | Số theo chứng từ              | decimal(21,9)                                              | ✓                        | số còn lại của dòng đơn                    |
| `qty`                                                                                    | Thực nhận đạt                 | decimal(21,9)                                              | ✓ (≥ 0)                  | = `documentQty`                            |
| `rejectedQty`                                                                            | Không đạt                     | decimal(21,9)                                              |                          | 0                                          |
| `rejectedReason`                                                                         | Lý do không đạt               | string 500                                                 | ✓ khi `rejectedQty` > 0  |                                            |
| `surplusQty`, `surplusHandling`                                                          | Số thừa, Xử lý thừa           | decimal; `buy` mua luôn, `hold` trả lại, `unknown` chưa rõ | ✓ cách xử lý khi có thừa | thừa = phần đạt vượt số còn lại của đơn    |
| `uom`, `conversionFactor`, `stockUom`, `stockQty`, `rejectedStockQty`, `surplusStockQty` |                               |                                                            | ✓                        | đợt 0; chép từ đơn                         |
| `warehouse`, `rejectedWarehouse`                                                         | Kho, Kho không đạt            | link                                                       | `warehouse` ✓            | đầu phiếu                                  |
| `batchNo`                                                                                | Lô                            | string                                                     | theo mặt hàng            | `nameNewBatch` như phiếu kho               |
| `rate`, `netRate`, `amount`, `netAmount`, `baseNetAmount`                                | Đơn giá tạm tính … (nhóm Giá) | decimal(21,9)                                              | ✓ (> 0)                  | đơn mua; không có đơn thì bảng giá hoặc gõ |
| `valuationRate`                                                                          | Giá vốn đơn vị tồn            | decimal(21,9)                                              |                          | máy                                        |
| `purchaseOrder`, `purchaseOrderItem`                                                     | Đơn mua, dòng đơn             | string 64                                                  |                          | lập từ đơn                                 |
| `purchaseInvoice`, `purchaseInvoiceItem`                                                 | Hoá đơn, dòng hoá đơn         | string 64                                                  |                          | hàng về sau hoá đơn                        |
| `invoicedQty`                                                                            | Đã có hoá đơn                 | decimal                                                    |                          | máy                                        |
| `expenseAccount`, `costCenter`, `project`                                                | ẩn khi Kế toán tắt            |                                                            |                          | máy                                        |

`amount` tính trên `qty` (không gồm thừa `hold`, `unknown` và không đạt).

Chỉ mục đầu phiếu: `(supplier, status)`, `(postingDate, id)`, `progressInvoiced`. Dòng: `documentId`, `(itemCode, documentId)`, `(warehouse, documentId)`, `purchaseOrderItem`, `purchaseInvoiceItem`, `(purchaseOrder, documentId)`.

Trường giá (`rate`, mọi `amount`, `valuationRate`, thuế, tổng) thuộc một nhóm thông tin riêng "Giá" (khai như ở `.agents/rules/documents.md`). Thủ kho không có quyền giá vẫn lập và duyệt được; server tự lấy giá từ đơn (TK §2). Không có đơn thì người không có quyền giá lưu nháp được, người có quyền giá điền giá rồi mới duyệt: `PURCHASING_PR_RATE_REQUIRED` "{item}: chưa có đơn giá."

### 4.3 Luật kiểm

| lúc   | mã                                      | câu                                                                                                                     |
| ----- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| lưu   | `PURCHASING_PR_EMPTY`                   | "Mỗi dòng phải có số thực nhận hoặc số không đạt."                                                                      |
| lưu   | `PURCHASING_PR_SUPPLIER_MISMATCH`       | "Đơn {number} là của nhà cung cấp khác."                                                                                |
| lưu   | `PURCHASING_PR_REJECT_WAREHOUSE`        | "Chọn kho hàng không đạt, khác kho nhận."                                                                               |
| lưu   | `PURCHASING_PR_REJECT_REASON`           | "Ghi lý do hàng không đạt."                                                                                             |
| lưu   | `PURCHASING_PR_CURRENCY`                | "Loại tiền phải giống đơn mua."                                                                                         |
| lưu   | `PURCHASING_PR_RATE_DIFFERS`            | "{item}: giá khác giá trên đơn." (cảnh báo hay chặn theo thiết lập `maintain_same_rate`, `purchase_receipt.py:314-331`) |
| duyệt | `PURCHASING_PR_OVER_ORDER`              | "{item}: nhận {qty}, đơn chỉ còn {remaining}." (vượt % cho phép; chỉ tính `qty` và thừa `buy`)                          |
| duyệt | đơn tạm giữ/đóng/chưa duyệt             | §3.2                                                                                                                    |
| duyệt | tồn kho: kỳ đóng, ngày khoá, lô, giá lô | mã `ACCOUNTING_STOCK_*` có sẵn (`ledger.ts`)                                                                            |
| huỷ   | `PURCHASING_PR_HAS_INVOICE`             | "Không huỷ được: đã có hoá đơn {list}." (TK §3.5, CT §8)                                                                |
| huỷ   | tồn âm sau khi rút                      | `ACCOUNTING_STOCK_*` có sẵn                                                                                             |

## 5. Ghi sổ của phiếu nhận

### 5.1 Dòng sổ kho

`load` trả `StockVoucher` (`server/stock/ledger.ts`); đăng ký bằng `registerStockVoucherType` (`server/stock/gl.ts`). Giá mỗi đơn vị tồn = `baseNetAmount ÷ stockQty`.

| phần của dòng   | kho                 | `actualQty` | `incomingRate`           |
| --------------- | ------------------- | ----------- | ------------------------ |
| đạt, thừa `buy` | `warehouse`         | +           | giá đơn × tỷ giá ÷ hệ số |
| thừa `unknown`  | `warehouse`         | +           | như trên                 |
| không đạt       | `rejectedWarehouse` | +           | 0                        |
| thừa `hold`     | `rejectedWarehouse` | +           | 0                        |

`allowZeroRate` là cờ của cả phiếu, nên khi phiếu có dòng giá 0, luật §4.3 phải tự kiểm giá dòng đạt > 0. Số lượng 0 thì không sinh dòng (`post` từ chối `actualQty = 0`).

Lô: lô mới lấy giá của dòng làm `batches.unitCost`. Hàng tính giá đích danh nhập thêm vào lô cũ với giá khác bị từ chối (`ACCOUNTING_STOCK_BATCH_RATE`); người dùng chọn lô mới.

### 5.2 Bút toán

`PostingService.post` với `build` của loại = `buildReceiptLines`: gọi `buildStockGl`, rồi gắn đối tượng cho dòng TK phải trả: `partyType='supplier'`, `party`, `againstVoucherType='purchaseReceipt'`, `againstVoucher`=id phiếu, không `dueDate`. Tài khoản đối ứng (composer `counterAccount`): tài khoản 331 của NCC → của nhóm → `defaultPayableAccount`; phần thừa `unknown`: 3381, không có đối tượng (Luật §4, TK 3381).

Hai chỗ phải sửa trong `gl.ts`:

- `isPurchaseReceipt` chỉ nhận `stockEntry` `materialReceipt`; thêm `purchaseReceipt` để công ty kiểm kê định kỳ cũng ghi.
- `rewriteStockGl` ghi lại dòng với `party_type`, `party` = null. Composer thêm `party(row)` và `rewriteStockGl` dùng nó, nếu không việc định giá lại làm mất đối tượng trên 331.

| chế độ, cách hạch toán               | phần đạt                             | thừa `unknown`      | không đạt, thừa `hold` |
| ------------------------------------ | ------------------------------------ | ------------------- | ---------------------- |
| TT99 hoặc TT133 kê khai thường xuyên | Nợ TK kho (152/153/155/156) / Có 331 | Nợ TK kho / Có 3381 | không bút toán         |
| TT133 kiểm kê định kỳ                | Nợ 611 (thành phẩm: 632) / Có 331    | Nợ 611 / Có 3381    | không                  |
| TT99 kiểm kê định kỳ                 | Nợ TK kho / Có 331                   | Nợ TK kho / Có 3381 | không                  |

Nguồn: Luật §2 (TT133 Điều 40 khoản 1.d: giá tạm tính; TT99 im lặng, theo TK §3.1), §6; TK 151 không dùng ở phiếu nhận thường. Phiếu nhận của hoá đơn đã ghi 151 ghi Có 151 (đợt 2). Không ghi thuế 133 ở phiếu nhận (chưa có hoá đơn, Luật §5a).

Công nợ: dòng sổ công nợ (`paymentLedgerEntries`) sinh từ dòng 331, thêm cột `is_provisional = true` (đợt 2 §3).

### 5.3 Hàng theo lô và hàng không theo dõi tồn

Lô chỉ đổi dòng sổ kho, bút toán như trên. Dòng dịch vụ không đưa vào phiếu nhận (ghi thẳng ở hoá đơn).

### 5.4 Ngoại tệ

Giá trị = số tiền ngoại tệ × tỷ giá giao dịch thực tế ngày nhận (Luật §5, VAS10 đoạn 08). Nếu đơn đã trả trước, phần giá trị tương ứng số trả trước dùng tỷ giá lúc trả trước (TT99 TK 413 khoản 1.4.2; TT133 Điều 22 khoản 9). Hàm mới `provisionalValue(tx, orderId, amount)`: lấy lần lượt các khoản trả trước đã duyệt của đơn (cũ trước), trừ phần các phiếu nhận trước đã dùng; phần còn lại theo tỷ giá ngày nhận. Cả giá vốn và Có 331 dùng cùng số này. TK 331 bằng ngoại tệ thì dòng ghi thêm số nguyên tệ.

Ví dụ: đơn 1.000 USD, trả trước 300 USD tỷ giá 24.000, nhận đủ ở tỷ giá 25.000. Giá trị = 300 × 24.000 + 700 × 25.000 = 24.700.000. Nợ 156 24.700.000 / Có 331 24.700.000. TK 331: Nợ 7.200.000 (trả trước), Có 24.700.000, dư Có 17.500.000 = 700 USD × 25.000. Nợ = Có.

## 6. Ví dụ số

Giá chưa thuế, thuế 10%, TT99 kê khai thường xuyên, hàng vào TK 156. Cột 331 là dư Có.

### 6.1 Mua hàng đầy đủ (CT §1)

Đơn DMH: XIMANG 100 × 100.000 và THEP 50 × 200.000 của Minh Phát. Tiền hàng 20.000.000, thuế 2.000.000, tổng 22.000.000. Duyệt: không bút toán; Chờ nhận hàng, 0% / 0%.

| bước                                                   | sổ kho                                               | bút toán                              | 156        | 331        | đơn                             |
| ------------------------------------------------------ | ---------------------------------------------------- | ------------------------------------- | ---------- | ---------- | ------------------------------- |
| PNH1: 60 XIMANG                                        | +60 × 100.000                                        | Nợ 156 6.000.000 / Có 331 6.000.000   | 6.000.000  | 6.000.000  | 60/150 = 40%, Nhận một phần     |
| PNH2: XIMANG chứng từ 40, đạt 35, không đạt 5; THEP 50 | +35 × 100.000; +5 × 0 (kho không đạt); +50 × 200.000 | Nợ 156 13.500.000 / Có 331 13.500.000 | 19.500.000 | 19.500.000 | 145/150 = 96,67%, Nhận một phần |

Số còn chờ XIMANG: 100 − 95 = 5. Nợ = Có ở cả hai bút toán; 156 = 331 = 19.500.000. ERPNext ở bước này treo vào tài khoản trung gian; erp2 không dùng tài khoản đó (Luật §2). Hoá đơn và trả tiền: đợt 2 §6.

TT133 kiểm kê định kỳ: hai bút toán ghi Nợ 611 thay 156; 156 không đổi đến cuối kỳ.

### 6.2 Các trường hợp chặn (CT §8)

Đơn: GACH 10 × 1.000.

| thao tác                       | erp2                                                         | số                                                 |
| ------------------------------ | ------------------------------------------------------------ | -------------------------------------------------- |
| nhận 11 (vượt 0%)              | chặn lúc duyệt `PURCHASING_PR_OVER_ORDER`                    | không ghi                                          |
| nhận 11, chọn thừa 1 = `hold`  | cho                                                          | +10 × 1.000; +1 × 0; Nợ 156 10.000 / Có 331 10.000 |
| vượt cho phép 10%, thừa `buy`  | cho                                                          | +11; Nợ 156 11.000 / Có 331 11.000                 |
| nhận 4 rồi huỷ đơn             | chặn `PURCHASING_PO_HAS_DOCUMENTS`                           | 331 giữ 4.000                                      |
| nhận 4 rồi đóng đơn            | cho; số còn lại 6 không nhận được nữa; 4.000 vẫn chờ hoá đơn | Đã đóng, 40% / 0%                                  |
| tạm giữ đơn                    | chặn phiếu nhận; trả trước vẫn được                          |                                                    |
| sửa 10 → 12                    | cho                                                          | còn lại 8, 33,33%                                  |
| sửa 10 → 3 khi đã nhận 4       | chặn `…_BELOW_RECEIVED`                                      |                                                    |
| đổi giá khi dòng đã có hoá đơn | chặn `…_PRICE_INVOICED`                                      |                                                    |
| xoá dòng đã nhận               | chặn `…_LINE_IN_USE`                                         |                                                    |
| huỷ phiếu nhận đã có hoá đơn   | chặn `PURCHASING_PR_HAS_INVOICE`                             |                                                    |
| huỷ phiếu nhận chưa có hoá đơn | cho                                                          | đảo: Nợ 331 4.000 / Có 156 4.000; đơn về 0%        |

Hai phiếu nháp cùng 10: lưu được cả hai; duyệt phiếu thứ hai bị chặn vì số còn lại 0.

### 6.3 Nhận rồi chưa có hoá đơn (CT §9)

Đơn GACH 10 × 1.000, nhận đủ: Nợ 156 10.000 / Có 331 10.000. Đơn: Chờ hoá đơn, 100% / 0%. Công nợ phải trả hiện 10.000 ở cột "Hàng nhận chưa có hoá đơn", không có hạn, không trả trực tiếp được (TK §3.1). Cuối tháng không làm gì thêm.

## 7. Migration của đợt 1

| tên                                       | làm gì                                                                                                                                                                                                                        |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `202612170500_purchase_orders`            | ba bảng đơn mua, `paymentSchedule`, `itemWiseTaxDetails`, chỉ mục, dãy số `DMH`                                                                                                                                               |
| `202612170600_purchase_receipts`          | bảng phiếu nhận, thuế, dãy số `PNH`; `paymentLedgerEntries.is_provisional` boolean not null default false                                                                                                                     |
| `202612170700_buying_settings_purchasing` | `buyingSettings`: `poRequired`, `prRequired`, `maintainSameRate`, `maintainSameRateAction`, `overrideRateRole`, `overReceiptAllowance`, `overBillingAllowance`, `allowMultipleItems`, `autoFillLastRate`, `overReceiptRole` |
| `202612170800_purchase_receipt_advance` | `purchaseReceipts.advanceAmount`: phần tiền hàng đã trả trước |

Mỗi migration có `down` ngược lại. Mặc định theo mã ERPNext (`buying_settings.py`), phần trăm 0.

## 8. Cần điều phối quyết

1. **Hàng không đạt và hàng giữ hộ có vào sổ kho không.** TK §3.4 đưa vào kho không đạt với giá 0. Luật §4 (TT99 TK 152 khoản 1.d, TT133 Điều 22 khoản 3): hàng không thuộc sở hữu không được phản ánh là hàng tồn kho. Dòng giá 0 còn gây hai việc: bình quân cuối kỳ tính trên mọi kho sẽ loãng giá (`StockPeriodService.planItem`); hàng đích danh cùng lô giá khác bị `ACCOUNTING_STOCK_BATCH_RATE` từ chối. Đề xuất giữ TK §3.4 (sổ kho có số lượng, không bút toán), đánh dấu kho là "giữ hộ" và loại kho đó khỏi báo cáo tồn, bình quân kỳ và kiểm lô. Phương án khác: không ghi sổ kho, chỉ lưu trên phiếu.
2. **Sửa đơn đã duyệt khi có luồng duyệt.** TK §3.5 cho sửa nhưng không nói có phải duyệt lại. Tăng số lượng có thể vượt hạn mức đã duyệt. Đề xuất: lệnh sửa đơn đòi quyền duyệt đơn mua.
3. **Dòng dịch vụ trong con số "Đã nhận".** Đề xuất loại khỏi mẫu số (§2.1); ERPNext tính cả.
4. **`close` và `pause` từ `approved`** phải sửa vòng đời dùng chung (§2.2).

## Quyết định của điều phối (2026-12-16)

Thắng mọi chỗ khác trong file này.

1. **Hàng không đạt và hàng thừa trả lại không vào sổ kho.** Bỏ `rejectedWarehouse` ở đầu phiếu, ở dòng và ở thiết lập; bỏ hai dòng giá 0 ở §5.1;
   bỏ `PURCHASING_PR_REJECT_WAREHOUSE`. Dòng phiếu nhận giữ `rejectedQty`, `rejectedReason`, thêm `returnedToSupplierQty` (máy cộng từ lần trả) và
   phiếu có lệnh "Đã trả người bán" ghi số lượng, ngày, số phiếu trả. Danh sách lọc được phiếu còn hàng chờ trả. Người bán đổi ý để lại hàng thì
   lập phiếu nhận mới.
2. **Sửa đơn đã duyệt** đòi quyền `submit` của `purchaseOrder`.
3. **Dòng dịch vụ** không tính vào "Đã nhận". Đơn chỉ có dịch vụ thì coi là đã nhận đủ.
4. **`close`, `pause` từ `approved`**: sửa vòng đời dùng chung theo cách khai `closeFromApproved`, loại khác giữ nguyên.
5. **Thừa "chưa rõ nguyên nhân"** chỉ có khi bật Kế toán.
6. **Phần trăm đã nhận, đã lập hoá đơn** của cả đơn cân theo tiền hàng, công thức ở `mua-hang.md` mục 3.5, thay cho công thức ở §2.1.
7. **Nhận quá mức cho phép**: trong mức thì nhận luôn; vượt mức thì hỏi, "Mua luôn" cần vai trò được nhận quá số (`mua-hang.md` mục 3.4).
