# Mua hàng đợt 0 — Quy đổi đơn vị và tách Mua hàng khỏi Kế toán

Đợt 0 thêm bảng quy đổi trên mặt hàng, chụp hệ số vào dòng chứng từ, và cho Mua hàng chạy khi Kế toán tắt. Sổ kho vẫn chỉ ghi theo đơn vị tồn.

Nguồn: [mua-hang.md](../mua-hang.md) §2 và §3.6 (gọi là "TK §…"); ERPNext trong `erpnext-dev-bench-1` (`apps/erpnext/erpnext`); mã hiện tại của erp2 (số dòng tính tại commit db9f90f7 kèm các thay đổi chưa commit ngày 16/12/2026).

## 1. Quy đổi đơn vị tính

### 1.1 So với ERPNext

| ERPNext | erp2 |
|---|---|
| `UOM Conversion Detail` (bảng con `Item.uoms`: `uom`, `conversion_factor`) | làm, bảng `itemUoms` |
| Tự thêm dòng đơn vị tồn hệ số 1 (`item.py:482-493`) | không lưu dòng này; đơn vị tồn ngầm định hệ số 1 |
| `UOM Conversion Factor` (bảng quy đổi chung: kg→g…), dùng khi mặt hàng không có dòng (`item.py:1738-1778`) | không làm (TK §3.6 chỉ quy định bảng trên mặt hàng) |
| Không tìm thấy hệ số thì lấy 1 (`stock/get_item_details.py:1756`) | từ chối, lỗi `ITEM_UOM_NOT_FOUND` |
| `Item.purchase_uom` | làm, `items.purchaseUom` |

### 1.2 Bảng mới `itemUoms` (dòng của mặt hàng, khoá `uoms`)

| fieldname ERPNext | cột erp2 | kiểu | bắt buộc | mặc định | ghi chú |
|---|---|---|---|---|---|
| — | `id` | string(64) | ✓ | | |
| parent | `documentId` | string(64) | ✓ | | id mặt hàng |
| idx | `sort` | integer | | | |
| uom | `uom` | link `uom` | ✓ | | khác đơn vị tồn; không trùng trong một mặt hàng |
| conversion_factor | `conversionFactor` | decimal(21,9) | ✓ | | 1 `uom` = hệ số × đơn vị tồn; phải > 0 |

Chỉ mục: unique `(document_id, uom)`; index `(uom, document_id)`.

Thêm vào `items`: `purchaseUom` string(64) null, link `uom`, nhãn "Đơn vị mua mặc định". Trống nghĩa là đơn vị tồn. Ẩn khi Mua hàng tắt (thêm vào `purchasing.hiddenFields.item.fields`, `server/features/manifest.ts:178`).

### 1.3 Cột trên dòng chứng từ (chụp lại lúc nhập dòng)

| cột | nhãn | kiểu | bắt buộc | tính / lưu |
|---|---|---|---|---|
| `qty` | Số lượng | decimal(21,9) | ✓ | gõ, theo `uom` |
| `uom` | Đơn vị | link `uom` | ✓ | mặc định: đơn mua lấy `purchaseUom`, chứng từ khác lấy đơn vị tồn |
| `conversionFactor` | Hệ số | decimal(21,9) | ✓ | máy lấy từ `itemUoms`; không sửa tay |
| `stockUom` | Đơn vị tồn | link `uom` | ✓ | từ `items.uom` |
| `stockQty` | Số lượng theo đơn vị tồn | decimal(21,9) | ✓ | `roundTo(qty × conversionFactor, 9)` |

Luật:

1. Hệ số được chụp khi lưu nháp và giữ nguyên qua duyệt. Sửa bảng quy đổi của mặt hàng không đổi chứng từ đã lưu. Nháp chỉ lấy lại hệ số khi người dùng đổi mặt hàng hoặc đơn vị trên dòng. Nguồn: TK §3.6.
2. Dòng lập từ chứng từ trước (nhận hàng từ đơn mua, hoá đơn từ phiếu nhận) chép `uom` và `conversionFactor` của dòng nguồn, khoá hai ô. Lý do: tiến độ cộng `qty` cùng đơn vị (`server/process/engine.ts`, `room`).
3. Đơn vị có `uoms.wholeNumber` thì `qty` phải nguyên; đơn vị tồn `wholeNumber` thì `stockQty` phải nguyên. Lỗi `ITEM_UOM_FRACTION`. Nguồn: ERPNext kiểm cả hai (`validate_uom_is_integer` cho `uom/qty` và `stock_uom/stock_qty`).
4. Đơn giá vốn theo đơn vị tồn = `baseNetAmount ÷ stockQty`, giữ nguyên độ chính xác khi đưa vào sổ kho (`incomingRate`), không làm tròn trước khi nhân. Nhờ vậy giá trị nhập bằng đúng thành tiền dòng.
5. `items.uom` không đổi được khi mặt hàng đã có dòng sổ kho, hoặc khi `itemUoms` chưa rỗng. Thêm vào `server/stock/item-rules.ts` (hiện chỉ khoá phương pháp giá, lô và cờ theo dõi tồn), mã `ACCOUNTING_STOCK_ITEM_LOCKED`.
6. Xoá một dòng quy đổi được phép kể cả khi chứng từ cũ đã dùng, vì dòng chứng từ đã chụp hệ số.

Hàm mới `server/catalogs/uom.ts`:

```text
factorOf(tx, itemId, uom) → { stockUom, factor }
  item = items[itemId]
  nếu uom = item.uom: factor = 1
  ngược lại: factor = itemUoms(documentId=itemId, uom).conversionFactor; thiếu → ITEM_UOM_NOT_FOUND
toStock(qty, factor, uoms) → stockQty   // làm tròn 9 số, kiểm wholeNumber
```

Ví dụ: tồn theo chai, 1 thùng = 24 chai. Dòng mua 10 thùng × 100.000: `stockQty` = 240, `baseNetAmount` = 1.000.000, giá vốn 4.166,666666667 đ/chai, giá trị sổ kho = 1.000.000.

Mã lỗi:

| mã | câu |
|---|---|
| `ITEM_UOM_NOT_FOUND` | "Mặt hàng {item} chưa khai hệ số quy đổi cho đơn vị {uom}." |
| `ITEM_UOM_STOCK` | "{uom} là đơn vị tồn của mặt hàng, không cần khai quy đổi." |
| `ITEM_UOM_DUPLICATE` | "Đơn vị {uom} đã có trong bảng quy đổi." |
| `ITEM_UOM_FACTOR` | "Hệ số quy đổi phải lớn hơn 0." |
| `ITEM_UOM_FRACTION` | "Đơn vị {uom} chỉ nhận số nguyên." |
| `ITEM_PURCHASE_UOM` | "Đơn vị mua phải là đơn vị tồn hoặc một đơn vị trong bảng quy đổi." |

### 1.4 Phiếu kho

`server/stock/entry.ts` (`deriveEntry`) hiện từ chối đơn vị khác đơn vị tồn (`ACCOUNTING_STOCK_ENTRY_UOM`) và đặt `conversionFactor = 1`, `transferQty = qty`. Đổi thành:

1. `uom` trống thì lấy `items.uom`. Gọi `factorOf`; đặt `conversionFactor`, `transferQty = stockQty`.
2. `basicRate` và `valuationRate` tính theo đơn vị tồn (ERPNext: `basic_amount = transfer_qty × basic_rate`); nhãn "Đơn giá (theo đơn vị tồn)". `basicAmount = transferQty × basicRate`. Mọi chỗ trong `deriveEntry` đang nhân với `qty` để ra tiền phải nhân với `transferQty`.
3. `entryVoucher` đã dùng `transferQty || qty` cho `actualQty`, không đổi.
4. Lỗi `ACCOUNTING_STOCK_ENTRY_UOM` đổi câu thành `ITEM_UOM_NOT_FOUND`.
5. Kiểm kê và tồn đầu kỳ: giữ nguyên, đếm theo đơn vị tồn.

`stock/documents.ts:192-194` đã có ba trường `uom`, `conversionFactor`, `stockUom`; mở `uom` cho sửa trên màn hình.

### 1.5 Bảng giá

`priceListLines` hiện có `item`, `price` (decimal 18,2), unique `(documentId, item)`, không có đơn vị. Thêm:

- cột `uom` string(64) not null; migration điền bằng `items.uom` của mặt hàng;
- đổi unique thành `(documentId, item, uom)`.

Tra giá, hàm mới `priceOf(tx, priceListId, itemId, uom)`:

1. có dòng đúng `uom` → lấy `price`;
2. không có → lấy dòng đơn vị tồn × `factorOf(...).factor`;
3. không có cả hai → null (người dùng gõ).

`addItemPrice` (`server/accounting/items.ts:129-175`) ghi thêm `uom = items.uom`.

## 2. Tách Mua hàng khỏi Kế toán

### 2.1 Khai báo phân hệ (`server/features/manifest.ts`)

| dòng | hiện tại | đổi thành |
|---|---|---|
| 170 | `purchasing.needs: ['accounting']` | `[]` |
| 171 | `types: ['supplier','supplierGroup','purchaseInvoice']` | thêm `purchaseOrder`, `purchaseReceipt` (đợt 1) |
| 172 | `apiPaths: []` | `['purchasing']` |
| 173 | `permissions: []` | `['purchasing.reports','purchasing.reconciliation','purchasing.settings']` |
| 174 | `settingsGroups: ['buying']` | giữ |
| 178 | `hiddenFields.item: isPurchaseItem` | thêm `purchaseUom` |
| 52-97 | `ACCOUNTING_TYPES` chứa các loại dùng chung | bỏ các loại ở 2.2 |
| 309-315 | `LENT_TO_ACCOUNTING` | giữ |
| 326-331 | `SHARED_TYPES` | thêm các loại ở 2.2 |

`purchaseReceipt` chỉ có khi Kho bật. Thêm vào định nghĩa một trường mới `typesNeeding: { purchaseReceipt: ['stock'] }` và cho `closedBy` (`server/features/closed.ts`) đóng loại đó khi Kho tắt.

`LENT_TO_ACCOUNTING`/`isLent` đang dựa vào `ACCOUNTING_TYPES.includes(asking)`. Sau khi `paymentEntry` rời danh sách, đổi điều kiện thành "asking thuộc `ACCOUNTING_TYPES` hoặc `SHARED_TYPES`".

Bán hàng vẫn `needs: ['accounting']`, không đổi trong đợt này.

### 2.2 Loại chứng từ, danh mục

Chuyển từ `ACCOUNTING_TYPES` sang `SHARED_TYPES` với giá trị `['accounting','purchasing']` (chỉ đóng khi cả hai tắt):

`paymentEntry`, `paymentRequest`, `paymentTerm`, `paymentTermsTemplate`, `modeOfPayment`, `bank`, `bankAccount`, `bankAccountType`, `bankAccountSubtype`, `purchaseTaxesAndChargesTemplate`, `itemTaxTemplate`, `taxCategory`, `currency`, `currencyExchange`.

Ở lại Kế toán: `account`, `costCenter`, `project`, `fiscalYear`, `accountingPeriod`, `journalEntry`, `bankTransaction`, `bankAccountBalance`, `bankTransactionRule`, `bankGuarantee`, `salesTaxesAndChargesTemplate`, `taxRule`, `unreconcilePayment`, `processPaymentReconciliation` và phần còn lại.

`unreconcilePayment` là loại chứng từ "Gỡ đối trừ": API của Mua hàng tạo nó bên trong, người dùng không cần mở trang.

### 2.3 Đường API

`isPathClosed` (`closed.ts:102-127`) đóng mọi `/api/accounting/*` trừ các đường khớp đúng chuỗi trong `ACCOUNTING_OPEN_PATHS` (`manifest.ts:346-353`), không hỗ trợ mẫu. Vì vậy Mua hàng có đường riêng dưới `/api/purchasing/`; đường cũ giữ nguyên cho Kế toán; hai đường gọi chung một hàm dịch vụ.

| đang dùng (đóng khi Kế toán tắt) | đường mới | quyền | tệp hiện tại |
|---|---|---|---|
| `GET accounting/invoices/:type/:id/advances` | `GET purchasing/invoices/:id/advances` | view `purchaseInvoice` | `routes/payments.ts:91` |
| `POST accounting/invoices/purchaseInvoice/:id/hold` | `POST purchasing/invoices/:id/hold` | update `purchaseInvoice` | `routes/payments.ts:158` |
| `GET accounting/settings` (đọc ở form) | `GET purchasing/formSettings` (chỉ các khoá form cần) | đã đăng nhập | `client/pages/accounting/invoices/engine.ts:76` |
| `GET accounting/taxTemplate` | `GET purchasing/taxTemplate` | view `purchaseInvoice` hoặc `purchaseOrder` | `routes/accounting-tax.ts:62` |
| `GET accounting/exchangeRate` | `GET purchasing/exchangeRate` | đã đăng nhập | `routes/accounting-fx.ts:127` |
| `GET accounting/reports/aging` (payable) | `GET purchasing/reports/aging` (ép `partyType=supplier`) | `purchasing.reports` view | `routes/accounting-reports.ts:68` |
| `GET accounting/reports/partyLedger` | `GET purchasing/reports/supplierLedger` (ép supplier) | `purchasing.reports` view | `routes/accounting-reports.ts:23` |
| `accounting/reconciliation/*`, `accounting/unreconcile*` | `purchasing/reconciliation/*`, `purchasing/unreconcile*` (ép supplier) | `purchasing.reconciliation` | `routes/reconciliation.ts:222-370` |
| `accounting/paymentRequests/*` | `purchasing/paymentRequests/*` | quyền theo loại `paymentRequest` | `routes/accounting-requests.ts:229-382` |

`accounting/company` và `accounting/controls` đã mở sẵn. `accounting/ledger/*`, `accounting/dimensions/*`, `accounting/options/*` và `accounting/openingInvoices*` ở lại Kế toán; client Mua hàng không được gọi khi Kế toán tắt. Các đường theo loại (`documents/:type`, `print/…`, `excel/…`) tự mở theo loại.

Công nợ đầu kỳ nhà cung cấp cho người chỉ dùng Mua hàng chưa có đường (thiết kế không nói); xem mục 4.

### 2.4 Quyền và migration

Ba mục quyền kiểu `settings`, khai như `REPORT_ACCESS` (`server/accounting/reports/shared.ts:14`):

| mục mới | hành động | cấp cho ai đang giữ |
|---|---|---|
| `purchasing.reports` | view | `accounting.reports` view |
| `purchasing.reconciliation` | reconcile, unreconcile | `accounting.reconciliation` cùng hành động |
| `purchasing.settings` | read, update | `accounting.settings` cùng hành động |

`routes/erp-settings.ts:36-39` (`OWN_ITEM`) thêm `buying: 'purchasing.settings'`.

Migration `202612170200_purchasing_own_settings`: theo mẫu `202612162400_own_settings_grants.ts` (đọc `authorizationPermissionSets.grants`, lọc `resource.type = 'settings'`, thêm mục thiếu, giữ nguyên dạng chuỗi JSON nếu cột là chuỗi; `down` không làm gì).

Quyền theo loại (`doc.paymentEntry`, `doc.paymentRequest`, danh mục) giữ nguyên id, không cần migrate. "Trả tiền" = tạo và duyệt `paymentEntry`. Không seed quyền cho vai trò nào.

Khi Kế toán tắt, server chỉ cho `paymentEntry` với `partyType = supplier` và `paymentType` là `pay` hoặc `receive` (nhận hoàn tiền); `internalTransfer` bị từ chối, lỗi `PURCHASING_PAYMENT_KIND`.

### 2.5 Trường ẩn khi Kế toán tắt (`accounting.hiddenFields`, `manifest.ts:133-162`)

| loại | trường đầu phiếu | dòng |
|---|---|---|
| `purchaseInvoice` | `creditTo`, `partyAccountCurrency`, `cashBankAccount`, `writeOffAccount`, `writeOffCostCenter`, `costCenter`, `project`, `isOpening`, `againstExpenseAccount` | `items`: `expenseAccount`, `costCenter`, `project`, `financeBook`, `enableDeferredExpense`, `deferredExpenseAccount` (cùng các trường hoãn đi kèm), `isFixedAsset`, `assetLocation`, `assetCategory`, `wipCompositeAsset`; `taxes`: `accountHead`, `costCenter`, `accountCurrency` |
| `paymentEntry` | `paidFrom`, `paidTo`, `costCenter`, `project`, các trường số dư tài khoản | `deductions`: `*`; `taxes`: `*` |
| `purchaseTaxesAndChargesTemplate` | `costCenter` nếu có | `taxes`: `accountHead`, `costCenter` |
| `itemTaxTemplate` | | `taxes`: tài khoản thuế |
| `supplier`, `supplierGroup` | | `accounts`: `*` |
| `bankAccount` | `companyAccount` | |
| `modeOfPayment` | | `accounts`: `*` |
| `purchaseOrder`, `purchaseReceipt` (đợt 1) | `costCenter`, `project` | `items`: `expenseAccount`, `costCenter`, `project`; `taxes`: `accountHead`, `costCenter` |

Ngoài `isFixedAsset`/asset vốn đã theo `fixedAssets` (cần Kế toán). Tên trường dòng phải đối lại với `server/accounting/invoice-fields.ts:363-500` khi làm; kiểm thử bắt buộc: mỗi tên trong `hiddenFields` tồn tại trong registry.

### 2.6 Máy tự điền tài khoản

Người dùng không thấy ô tài khoản, và không lỗi nào gửi cho họ được nhắc tài khoản (TK §2).

| chỗ | nguồn, theo thứ tự |
|---|---|
| `creditTo` | dòng tài khoản của NCC → của nhóm → `company.defaultPayableAccount` (331). Đã có |
| dòng hoá đơn `expenseAccount` | hàng theo dõi tồn: tài khoản kho (`InventoryAccounts.of`); còn lại: mặc định mặt hàng/nhóm → `company.defaultExpenseAccount` (632). `invoice-rules.ts` đã rơi về `defaultExpenseAccount` |
| dòng thuế `accountHead` | tài khoản của mẫu thuế → `company.importVatDeductibleAccount` (1331) |
| `paidFrom` / `paidTo` | tiền mặt: `company.defaultCashAccount` (111 / 1111); ngân hàng: `bankAccounts.companyAccount` |
| chênh lệch tỷ giá | `exchangeGainAccount` (515), `exchangeLossAccount` (635) |
| chiết khấu thanh toán | 515, xem đợt 2 |

Vì mẫu thuế có thể do người dùng Mua hàng tạo mà không có `accountHead`, `checkInvoice` điền mặc định **trước** khi kiểm `TAX_ACCOUNT_INVALID`.

Lỗi cấu hình (thiếu tài khoản mặc định) khi Kế toán tắt trả mã `PURCHASING_SETUP_INCOMPLETE`: "Chưa thiết lập xong cho Mua hàng. Nhờ quản trị viên kiểm tra phần Công ty." Chi tiết tài khoản chỉ ghi vào log server. Điều kiện này cần công ty đã nạp biểu tài khoản và năm tài chính ngầm, giống cách Kho đang chạy khi Kế toán tắt (`.agents/rules/features.md`).

### 2.7 Màn hình, thông báo, trang chủ

- Trang mới dưới `/purchasing/…`: hoá đơn mua, trả tiền, công nợ phải trả, đối trừ, thiết lập. Trang `/accounting/…` giữ cho Kế toán. `client/routing/feature-routes.ts` lọc theo phân hệ, không cần thêm `MOVED`.
- `client/lib/module-map.ts:317-345`: mục `accountingAgingPayable` và `supplierLedger` trỏ sang trang Mua hàng; thêm đơn mua, phiếu nhận, trả tiền. Dòng 223 (`also('purchaseInvoices')` trong Kế toán) giữ.
- `client/lib/module-process.ts:89`: thêm đơn mua và phiếu nhận vào sơ đồ Mua hàng.
- `server/routes/accounting-home.ts:494-519` đã đếm hoá đơn mua theo quyền xem; đường này mở sẵn (`accounting/homeSummary`). `server/accounting/home-queue.ts:22-66` đã xếp `purchaseInvoice` vào `purchasing`; thêm việc của đơn mua và phiếu nhận.
- `server/features/inbox.ts:47-77` (`aboutOf`): thêm `first === 'purchasing'` → `{ of: 'subsystem', key: 'purchasing' }` (nhánh `about` mới) và tiền tố `erp2.purchasing.`, để Mua hàng tắt thì thông báo của nó biến mất.

## 3. Migration của đợt 0

| tên | làm gì | down |
|---|---|---|
| `202612170100_item_uoms` | tạo `itemUoms`; thêm `items.purchaseUom`; thêm `priceListLines.uom`, điền, đổi unique | bỏ ngược lại (xoá dòng giá không phải đơn vị tồn trước khi dựng lại unique cũ) |
| `202612170200_purchasing_own_settings` | cấp quyền mục 2.4 | không làm gì |

## 4. Cần điều phối quyết

1. **Bảng quy đổi chung (`UOM Conversion Factor`).** Không có trong TK §3.6. Đề xuất không làm; mỗi mặt hàng tự khai.
2. **Công nợ đầu kỳ nhà cung cấp khi Kế toán tắt.** `openingInvoices` thuộc Kế toán, thiết kế không nhắc. Người chuyển từ sổ tay sang sẽ không nhập được nợ cũ. Đề xuất: thêm `purchasing/openingInvoices` ở đợt 2.
3. **Đổi `priceListLines` để giá theo đơn vị.** TK §3.6 không nói về bảng giá; ERPNext `Item Price` có `uom`. Đề xuất làm như mục 1.5.

## Quyết định của điều phối (2026-12-16)

Thắng mọi chỗ khác trong file này.

1. **Làm bảng quy đổi chung** `uomConversions` (`fromUom`, `toUom`, `factor`, unique theo cặp), như `UOM Conversion Factor` của ERPNext. `factorOf`
   tìm theo thứ tự: đơn vị tồn, dòng của mặt hàng, bảng chung (xuôi rồi ngược), không có thì `ITEM_UOM_NOT_FOUND`. Nạp sẵn các cặp đo lường
   của những đơn vị đã cài; số lấy từ `uom_data` của ERPNext, đối chiếu từng cặp với đơn vị đo lường pháp định. Không nạp cặp đóng gói (thùng, bao).
2. **Nợ đầu kỳ nhà cung cấp** làm ở đợt 2, đường `purchasing/openingInvoices`, ép nhà cung cấp, không trả cột tài khoản.
3. **Giá theo đơn vị** làm như mục 1.5.
