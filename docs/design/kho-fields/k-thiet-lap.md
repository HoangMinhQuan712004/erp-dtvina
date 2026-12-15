# K-thiết lập — Thiết lập kho: Stock Settings và các trường kho trên Mặt hàng, Kho, Công ty

Rút từ JSON doctype của ERPNext (container `erpnext-dev-bench-1`). Mỗi trường được gán một đợt (K1, K2, ...), hoặc `đã có` (app có sẵn cột), hoặc `—` (không làm) kèm lý do. Đợt theo `docs/design/kho-plan.md`; mô tả đợt: K1 lõi, K2 phiếu kho và kiểm kê, K3 báo cáo, K4 nhận/giao hàng và chi phí mua, K5 đơn vị tính/mã vạch/mức đặt hàng lại/yêu cầu vật tư, K6 lô và sê-ri, K7 giữ hàng/lấy hàng/kiểm tra chất lượng/biến thể/chiều kho.

Trạng thái hiện tại của app: `stockSettings` chỉ có `item_naming_by`, `item_group`, `stock_uom`. Bảng `items`, `warehouses`, `companies`, `itemDefaultRows`, `itemGroupDefaultRows` đã có các cột ghi "đã có" bên dưới.

Quy ước quản lý: Stock Settings là một bản ghi duy nhất (`issingle`). Thêm cột mới bằng migration; giá trị mặc định ghi ở cột "mặc định" của bảng.

## 1. Stock Settings

### Stock Settings (Thiết lập kho)

Bảng erp2 đề xuất: `stockSettings`. Nguồn: `stock/doctype/stock_settings/stock_settings.json`.

| fieldname | cột erp2 | kiểu | bắt buộc | mặc định | điều kiện hiện | lưu/tính | đợt | ghi chú |
|---|---|---|---|---|---|---|---|---|
| `item_naming_by` | `itemNamingBy` | Select(Item Code
Naming Series) |  | Item Code |  | lưu | đã có | app đã có (`code`) |
| `item_group` | `itemGroup` | Link(Item Group) |  |  |  | lưu | đã có | app đã có |
| `stock_uom` | `stockUom` | Link(UOM) |  |  |  | lưu | đã có | app đã có |
| `valuation_method` | `valuationMethod` | Select(FIFO
Moving Average
LIFO
Standard Cost) |  |  |  | lưu | K1 | FIFO, Moving Average, LIFO; "Standard Cost" chờ phiên KL (xem D4) |
| `over_delivery_receipt_allowance` | `overDeliveryReceiptAllowance` | Float |  |  |  | lưu | K4 | dung sai giao nhận vượt so với đơn |
| `action_if_quality_inspection_is_not_submitted` | `actionIfQualityInspectionIsNotSubmitted` | Select(Stop
Warn) |  | Stop |  | lưu | K7 |  |
| `show_barcode_field` | `showBarcodeField` | Check |  | 1 |  | lưu | K5 |  |
| `clean_description_html` | — | Check |  | 1 |  | — | — | mô tả mặt hàng của app là văn bản thuần, không có HTML để làm sạch |
| `auto_insert_price_list_rate_if_missing` | `autoInsertPriceListRateIfMissing` | Check |  | 0 |  | lưu | K4 | cần hoá đơn mua/bán cập nhật bảng giá (`priceListLines` đã có) |
| `allow_negative_stock` | `allowNegativeStock` | Check |  | 0 |  | lưu | K1 |  |
| `auto_indent` | `autoIndent` | Check |  | 0 |  | lưu | K5 |  |
| `reorder_email_notify` | `reorderEmailNotify` | Check |  | 0 |  | lưu | K5 |  |
| `stock_frozen_upto` | `stockFrozenUpto` | Date |  |  |  | lưu | K1 |  |
| `stock_frozen_upto_days` | `stockFrozenUptoDays` | Int |  |  |  | lưu | K1 |  |
| `stock_auth_role` | `stockAuthRole` | Link(Role) |  |  | eval:(doc.stock_frozen_upto // doc.stock_frozen_upto_days) | lưu | K1 |  |
| `use_naming_series` | `useNamingSeries` | Check |  | 0 |  | lưu | K6 | tên lô theo dãy |
| `naming_series_prefix` | `namingSeriesPrefix` | Data |  | BATCH- | eval:doc.use_naming_series==1 | lưu | K6 |  |
| `role_allowed_to_create_edit_back_dated_transactions` | `roleAllowedToCreateEditBackDatedTransactions` | Link(Role) |  |  |  | lưu | K1 |  |
| `disable_serial_no_and_batch_selector` | `disableSerialNoAndBatchSelector` | Check |  | 0 |  | lưu | K6 |  |
| `role_allowed_to_over_deliver_receive` | `roleAllowedToOverDeliverReceive` | Link(Role) |  |  |  | lưu | K4 |  |
| `action_if_quality_inspection_is_rejected` | `actionIfQualityInspectionIsRejected` | Select(Stop
Warn) |  | Stop |  | lưu | K7 |  |
| `mr_qty_allowance` | `mrQtyAllowance` | Float |  |  |  | lưu | K5 |  |
| `update_existing_price_list_rate` | `updateExistingPriceListRate` | Check |  | 0 | auto_insert_price_list_rate_if_missing | lưu | K4 |  |
| `enable_stock_reservation` | `enableStockReservation` | Check |  | 0 |  | lưu | K7 | không bật được cùng allow_negative_stock (stock_settings.py 233-252) |
| `allow_partial_reservation` | `allowPartialReservation` | Check |  | 1 | eval: doc.enable_stock_reservation | lưu | K7 |  |
| `pick_serial_and_batch_based_on` | `pickSerialAndBatchBasedOn` | Select(FIFO
LIFO
Expiry) | có nếu eval: doc.enable_serial_and_batch_no_for_item && doc.auto_cr | FIFO | eval: doc.enable_serial_and_batch_no_for_item && doc.auto_create_seria | lưu | K6 |  |
| `auto_create_serial_and_batch_bundle_for_outward` | `autoCreateSerialAndBatchBundleForOutward` | Check |  | 1 | enable_serial_and_batch_no_for_item | lưu | K6 |  |
| `auto_reserve_serial_and_batch` | `autoReserveSerialAndBatch` | Check |  | 1 | eval: doc.enable_stock_reservation | lưu | K7 |  |
| `allow_to_edit_stock_uom_qty_for_sales` | `allowToEditStockUomQtyForSales` | Check |  | 0 |  | lưu | K5 |  |
| `allow_to_edit_stock_uom_qty_for_purchase` | `allowToEditStockUomQtyForPurchase` | Check |  | 0 |  | lưu | K5 |  |
| `allow_to_edit_stock_uom_qty_for_stock_entry` | `allowToEditStockUomQtyForStockEntry` | Check |  | 0 |  | lưu | K5 |  |
| `auto_reserve_stock_for_sales_order_on_purchase` | `autoReserveStockForSalesOrderOnPurchase` | Check |  | 0 | eval: doc.enable_stock_reservation | lưu | K7 |  |
| `use_serial_batch_fields` | `useSerialBatchFields` | Check |  | 1 |  | lưu | K6 |  |
| `do_not_update_serial_batch_on_creation_of_auto_bundle` | `doNotUpdateSerialBatchOnCreationOfAutoBundle` | Check |  | 1 | enable_serial_and_batch_no_for_item | lưu | K6 |  |
| `allow_internal_transfer_at_arms_length_price` | — | Check |  | 0 |  | — | — | chuyển nội bộ giữa hai công ty; app có một công ty |
| `do_not_use_batchwise_valuation` | `doNotUseBatchwiseValuation` | Check |  | 0 |  | lưu | K6 |  |
| `over_picking_allowance` | `overPickingAllowance` | Percent |  |  |  | lưu | K7 |  |
| `allow_existing_serial_no` | `allowExistingSerialNo` | Check |  | 1 |  | lưu | K6 |  |
| `auto_reserve_stock` | `autoReserveStock` | Check |  | 0 |  | lưu | K7 |  |
| `set_serial_and_batch_bundle_naming_based_on_naming_series` | `setSerialAndBatchBundleNamingBasedOnNamingSeries` | Check |  | 0 | enable_serial_and_batch_no_for_item | lưu | K6 |  |
| `allow_uom_with_conversion_rate_defined_in_item` | `allowUomWithConversionRateDefinedInItem` | Check |  | 0 |  | lưu | K5 |  |
| `allow_to_make_quality_inspection_after_purchase_or_delivery` | `allowToMakeQualityInspectionAfterPurchaseOrDelivery` | Check |  | 0 |  | lưu | K7 |  |
| `update_price_list_based_on` | `updatePriceListBasedOn` | Select(Rate
Price List Rate) | có nếu eval: doc.auto_insert_price_list_rate_if_missing | Rate | eval: doc.auto_insert_price_list_rate_if_missing | lưu | K4 |  |
| `validate_material_transfer_warehouses` | `validateMaterialTransferWarehouses` | Check |  | 0 |  | lưu | K2 | chặn kho xuất trùng kho nhận trên phiếu chuyển |
| `allow_negative_stock_for_batch` | `allowNegativeStockForBatch` | Check |  | 0 |  | lưu | K6 |  |
| `enable_serial_and_batch_no_for_item` | `enableSerialAndBatchNoForItem` | Check |  | 0 |  | lưu | K6 | công tắc bật sê-ri và lô cho cả hệ thống |
| `naming_series_details` | — | Small Text |  |  |  | — | — | ô ẩn chỉ để xem trước |
| `naming_series_preview` | — | Small Text |  |  |  | — | — | ô ẩn chỉ để xem trước |
| `use_inline_serial_batch_editor` | `useInlineSerialBatchEditor` | Check |  | 1 | eval:!doc.use_serial_batch_fields | lưu | K6 |  |
| `auto_map_raw_materials_to_finished_goods` | — | Check |  | 0 | enable_serial_and_batch_no_for_item | — | — | sản xuất, gia công |


Quy tắc kiểm tra khi lưu Stock Settings (`stock_settings.py`): `validate` 75-101; đổi phương pháp giá vốn khi đã có dòng sổ bị chặn (`cant_change_valuation_method` 175); bật giữ hàng không được đồng thời với tồn âm (`validate_stock_reservation` 222-252, K7).

### Stock Reposting Settings (Thiết lập tính lại giá vốn, đơn lẻ)

### Stock Reposting Settings (Thiết lập tính lại giá vốn)

Bảng erp2 đề xuất: `stockRepostingSettings`. Nguồn: `stock/doctype/stock_reposting_settings/stock_reposting_settings.json`.

| fieldname | cột erp2 | kiểu | bắt buộc | mặc định | điều kiện hiện | lưu/tính | đợt | ghi chú |
|---|---|---|---|---|---|---|---|---|
| `start_time` | `startTime` | Time | có nếu limit_reposting_timeslot |  | limit_reposting_timeslot | lưu | K1 |  |
| `end_time` | `endTime` | Time | có nếu limit_reposting_timeslot |  | limit_reposting_timeslot | lưu | K1 | khung giờ phải dài ít nhất 12 giờ (stock_reposting_settings.py 55) |
| `limits_dont_apply_on` | `limitsDontApplyOn` | Select(
Monday
Tuesday
Wednesday
Thursday
Friday
Saturday
Sunday) |  |  | limit_reposting_timeslot | lưu | K1 |  |
| `limit_reposting_timeslot` | `limitRepostingTimeslot` | Check |  | 0 |  | lưu | K1 |  |
| `item_based_reposting` | — | Check |  | 1 |  | — | — | app luôn tính lại theo từng cặp mặt hàng - kho; không có chế độ tính lại cả chứng từ |
| `notify_reposting_error_to_role` | `notifyRepostingErrorToRole` | Link(Role) |  |  |  | lưu | K1 | thông báo qua hộp thư (outbox), không gửi email trực tiếp |
| `enable_parallel_reposting` | — | Check |  | 0 | eval: doc.item_based_reposting | — | — | độ song song do cấu hình hàng đợi việc nền quyết định, không phải ô của người dùng |
| `no_of_parallel_reposting` | — | Int |  | 4 | eval: doc.item_based_reposting === 1 && doc.enable_parallel_reposting  | — | — | như trên |
| `enable_separate_reposting_for_gl` | — | Check |  | 0 | item_based_reposting | — | — | app luôn tách việc ghi lại bút toán thành bước riêng sau việc sổ kho |
| `do_not_fetch_incoming_rate_from_serial_no` | `doNotFetchIncomingRateFromSerialNo` | Check |  | 0 |  | lưu | K6 |  |
| `repost_incorrect_valuation_entries` | `repostIncorrectValuationEntries` | Check |  | 0 |  | lưu | K3 | việc hằng tuần dựa trên hai báo cáo K3 |


Việc hằng tuần `repost_incorrect_valuation_entries` (cờ tắt mặc định) chạy dựa trên hai báo cáo K3 (Stock Ledger Variance và so khớp Stock với Account); chỉ làm khi hai báo cáo đó có.

## 2. Trường kho trên Mặt hàng, Kho, Công ty

Chỉ liệt kê trường liên quan kho; các trường khác của Item/Company thuộc danh mục và kế toán.

### Item (ô kho trên mặt hàng)

Bảng erp2 đề xuất: `items`. Nguồn: `stock/doctype/item/item.json`.

| fieldname | cột erp2 | kiểu | bắt buộc | mặc định | điều kiện hiện | lưu/tính | đợt | ghi chú |
|---|---|---|---|---|---|---|---|---|
| `variant_of` | `variantOf` | Link(Item) |  |  | variant_of | lưu | K7 |  |
| `stock_uom` | `uom` | Link(UOM) | có |  |  | lưu | đã có | app đã có `uom` |
| `disabled` | `active` | Check |  | 0 |  | lưu | đã có | app đã có `active` |
| `allow_alternative_item` | `allowAlternativeItem` | Check |  | 0 |  | lưu | K7 |  |
| `is_stock_item` | `isStockItem` | Check |  | 1 |  | lưu | K1 | CỘT MỚI; mặc định bằng "hàng hoá" (itemType = goods); xem D3 |
| `include_item_in_manufacturing` | — | Check |  | 1 | eval:!doc.is_fixed_asset | — | — | sản xuất |
| `opening_stock` | — | Float |  |  |  | — | — | ẩn; nhập tồn đầu kỳ làm bằng Stock Reconciliation |
| `valuation_rate` | `valuationRate` | Currency |  |  | is_stock_item | lưu | K1 | đơn giá dự phòng khi chưa có dòng sổ nào (stock_ledger.py 2722) |
| `standard_rate` | `standardPrice` | Currency |  |  | eval:doc.__islocal && doc.is_sales_item | lưu | đã có | app đã có `standardPrice`; cũng là dự phòng cuối của giá vốn |
| `is_fixed_asset` | `isFixedAsset` | Check |  | 0 |  | lưu | đã có |  |
| `brand` | — | Link(Brand) |  |  |  | — | — | app chưa có Thương hiệu; bước tra tài khoản theo thương hiệu bỏ |
| `barcodes` | `barcodes` | Table(Item Barcode) |  |  |  | lưu | K5 |  |
| `shelf_life_in_days` | `shelfLifeInDays` | Int | có nếu eval:doc.has_batch_no && doc.has_expiry_date |  | has_expiry_date | lưu | K6 |  |
| `end_of_life` | `endOfLife` | Date |  | 2099-12-31 | is_stock_item | lưu | K1 | mặc định 2099-12-31; mặt hàng quá hạn không được ghi sổ (stock_reconciliation.py 917-921) |
| `default_material_request_type` | `defaultMaterialRequestType` | Select(Purchase
Material Transfer
Material Issue
Manufacture
Customer Provided) |  | Purchase |  | lưu | K5 |  |
| `valuation_method` | `valuationMethod` | Select(
FIFO
Moving Average
LIFO
Standard Cost) |  |  | is_stock_item | lưu | K1 | trống = lấy của công ty; có thể sửa chừng nào chưa có dòng sổ nào |
| `warranty_period` | `warrantyPeriod` | Data |  |  | eval:doc.is_stock_item | lưu | K6 |  |
| `weight_per_unit` | `weightPerUnit` | Float |  |  | is_stock_item | lưu | K7 |  |
| `weight_uom` | `weightUom` | Link(UOM) |  |  | eval:doc.is_stock_item | lưu | K7 |  |
| `reorder_levels` | `reorderLevels` | Table(Item Reorder) |  |  |  | lưu | K5 |  |
| `uoms` | `uoms` | Table(UOM Conversion Detail) |  |  |  | lưu | K5 | bảng quy đổi đơn vị |
| `has_batch_no` | `hasBatchNo` | Check |  | 0 | eval:doc.is_stock_item | lưu | K6 | không đổi được sau khi có giao dịch kho |
| `create_new_batch` | `createNewBatch` | Check |  | 0 | has_batch_no | lưu | K6 |  |
| `batch_number_series` | `batchNumberSeries` | Data |  |  | eval:doc.has_batch_no==1 && doc.create_new_batch==1 | lưu | K6 |  |
| `has_expiry_date` | `hasExpiryDate` | Check |  | 0 | has_batch_no | lưu | K6 |  |
| `retain_sample` | `retainSample` | Check |  | 0 | has_batch_no | lưu | K6 |  |
| `sample_quantity` | `sampleQuantity` | Int |  |  | eval: (doc.retain_sample && doc.has_batch_no) | lưu | K6 |  |
| `has_serial_no` | `hasSerialNo` | Check |  | 0 | eval:doc.is_stock_item | lưu | K6 | không đổi được sau khi có giao dịch kho |
| `serial_no_series` | `serialNoSeries` | Data |  |  | has_serial_no | lưu | K6 |  |
| `use_serial_no_wise_valuation` | `useSerialNoWiseValuation` | Check |  | 1 | eval:doc.is_stock_item && doc.has_serial_no | lưu | K6 |  |
| `has_variants` | `hasVariants` | Check |  | 0 | eval:!doc.variant_of | lưu | K7 |  |
| `variant_based_on` | `variantBasedOn` | Select(Item Attribute
Manufacturer) |  | Item Attribute | has_variants | lưu | K7 |  |
| `purchase_uom` | `purchaseUom` | Link(UOM) |  |  | eval: doc.is_purchase_item | lưu | K5 |  |
| `min_order_qty` | `minOrderQty` | Float |  | 0.00 | is_stock_item | lưu | K5 |  |
| `safety_stock` | `safetyStock` | Float |  |  |  | lưu | K5 |  |
| `lead_time_days` | `leadTimeDays` | Int |  |  |  | lưu | K5 |  |
| `last_purchase_rate` | `lastPurchaseRate` | Float |  |  |  | lưu | K4 | cập nhật khi hoá đơn mua ghi sổ |
| `delivered_by_supplier` | — | Check |  | 0 |  | — | — | giao thẳng từ nhà cung cấp (drop ship): ngoài phạm vi kho |
| `country_of_origin` | `countryOfOrigin` | Link(Country) |  |  |  | lưu | K7 |  |
| `sales_uom` | `salesUom` | Link(UOM) |  |  | eval: doc.is_sales_item | lưu | K5 |  |
| `customer_items` | — | Table(Item Customer Detail) |  |  |  | — | — | mã hàng của khách: thuộc bán hàng |
| `taxes` | `taxes` | Table(Item Tax) |  |  |  | lưu | đã có | app đã có `itemTaxRows` |
| `inspection_required_before_purchase` | `inspectionRequiredBeforePurchase` | Check |  | 0 |  | lưu | K7 |  |
| `inspection_required_before_delivery` | `inspectionRequiredBeforeDelivery` | Check |  | 0 |  | lưu | K7 |  |
| `quality_inspection_template` | `qualityInspectionTemplate` | Link(Quality Inspection Template) |  |  |  | lưu | K7 |  |
| `is_sub_contracted_item` | — | Check |  | 0 |  | — | — | gia công |
| `over_delivery_receipt_allowance` | `overDeliveryReceiptAllowance` | Float |  |  | eval:!doc.__islocal && !doc.is_fixed_asset | lưu | K4 |  |
| `over_billing_allowance` | `overBillingAllowance` | Float |  |  | eval:!doc.__islocal && !doc.is_fixed_asset | lưu | đã có | thuộc kế toán, đã ghi ở khai-bao.md |
| `auto_create_assets` | `autoCreateAssets` | Check |  | 0 | is_fixed_asset | lưu | đã có |  |
| `default_item_manufacturer` | `defaultItemManufacturer` | Link(Manufacturer) |  |  |  | lưu | K7 |  |
| `default_manufacturer_part_no` | `defaultManufacturerPartNo` | Data |  |  |  | lưu | K7 |  |
| `allow_negative_stock` | `allowNegativeStock` | Check |  | 0 |  | lưu | K1 |  |

### Item Default (ô kho trên dòng mặc định của mặt hàng và nhóm hàng)

Bảng erp2 đề xuất: `itemDefaultRows`. Nguồn: `stock/doctype/item_default/item_default.json`.

| fieldname | cột erp2 | kiểu | bắt buộc | mặc định | điều kiện hiện | lưu/tính | đợt | ghi chú |
|---|---|---|---|---|---|---|---|---|
| `company` | — | Link(Company) | có |  |  | — | — | một công ty |
| `default_warehouse` | `defaultWarehouse` | Link(Warehouse) |  |  |  | lưu | đã có | app đã có `items.default_warehouse` (một kho, không theo công ty) |
| `default_price_list` | `defaultPriceList` | Link(Price List) |  |  |  | lưu | đã có |  |
| `default_discount_account` | `defaultDiscountAccount` | Link(Account) |  |  |  | lưu | đã có |  |
| `default_inventory_account` | `defaultInventoryAccount` | Link(Account) |  |  |  | lưu | K1 | CỘT MỚI ở `itemDefaultRows` và `itemGroupDefaultRows`; dùng khi công ty bật enable_item_wise_inventory_account |
| `inventory_account_currency` | — | Link(Currency) |  |  |  | — | — | một tiền tệ |
| `buying_cost_center` | `buyingCostCenter` | Link(Cost Center) |  |  |  | lưu | đã có |  |
| `default_supplier` | `defaultSupplier` | Link(Supplier) |  |  |  | lưu | đã có |  |
| `expense_account` | `expenseAccount` | Link(Account) |  |  |  | lưu | đã có |  |
| `default_provisional_account` | `defaultProvisionalAccount` | Link(Account) |  |  |  | lưu | K4 |  |
| `purchase_expense_account` | — | Link(Account) |  |  |  | — | — | chỉ dùng khi bật "book_stock_expense_gl_entries"; không làm |
| `purchase_expense_contra_account` | — | Link(Account) |  |  |  | — | — | như trên |
| `expenses_added_to_stock_account` | — | Link(Account) |  |  |  | — | — | như trên |
| `expenses_added_to_stock_contra_account` | — | Link(Account) |  |  |  | — | — | như trên |
| `purchase_price_variance_account` | — | Link(Account) |  |  |  | — | — | chỉ cho giá vốn "Standard Cost" (D4) |
| `manufacturing_variance_account` | — | Link(Account) |  |  |  | — | — | sản xuất |
| `selling_cost_center` | `sellingCostCenter` | Link(Cost Center) |  |  |  | lưu | đã có |  |
| `income_account` | `incomeAccount` | Link(Account) |  |  |  | lưu | đã có |  |
| `default_cogs_account` | `defaultCogsAccount` | Link(Account) |  |  |  | lưu | K4 | tài khoản giá vốn hàng bán khi giao hàng |
| `deferred_expense_account` | `deferredExpenseAccount` | Link(Account) |  |  | eval: parent.enable_deferred_expense | lưu | đã có |  |
| `deferred_revenue_account` | `deferredRevenueAccount` | Link(Account) |  |  | eval: parent.enable_deferred_revenue | lưu | đã có |  |

### Warehouse (Kho)

Bảng erp2 đề xuất: `warehouses`. Nguồn: `stock/doctype/warehouse/warehouse.json`.

| fieldname | cột erp2 | kiểu | bắt buộc | mặc định | điều kiện hiện | lưu/tính | đợt | ghi chú |
|---|---|---|---|---|---|---|---|---|
| `warehouse_name` | `name` | Data | có |  |  | lưu | đã có | app đã có (`name`) |
| `is_group` | `isGroup` | Check |  | 0 |  | lưu | đã có |  |
| `company` | — | Link(Company) | có |  |  | — | — | một công ty |
| `disabled` | `active` | Check |  | 0 |  | lưu | đã có | app đã có dạng `active` (đảo nghĩa) |
| `account` | `account` | Link(Account) |  |  |  | lưu | K1 | tài khoản hàng tồn kho của kho; kiểu Stock, không phải nhóm |
| `email_id` | `emailId` | Data |  |  |  | lưu | đã có |  |
| `phone_no` | `phoneNo` | Data |  |  |  | lưu | đã có |  |
| `mobile_no` | `mobileNo` | Data |  |  |  | lưu | đã có |  |
| `address_line_1` | `addressLine1` | Data |  |  |  | lưu | đã có |  |
| `address_line_2` | `addressLine2` | Data |  |  |  | lưu | đã có |  |
| `city` | `city` | Data |  |  |  | lưu | đã có |  |
| `state` | `state` | Data |  |  |  | lưu | đã có |  |
| `pin` | `pin` | Data |  |  |  | lưu | đã có |  |
| `parent_warehouse` | `parentWarehouse` | Link(Warehouse) |  |  |  | lưu | đã có |  |
| `lft` | `lft` | Int |  |  |  | lưu | đã có |  |
| `rgt` | `rgt` | Int |  |  |  | lưu | đã có |  |
| `old_parent` | `oldParent` | Link(Warehouse) |  |  |  | lưu | đã có |  |
| `warehouse_type` | `warehouseType` | Link(Warehouse Type) |  |  | eval:(!doc.is_group); | lưu | K1 |  |
| `default_in_transit_warehouse` | `defaultInTransitWarehouse` | Link(Warehouse) |  |  | eval: doc.warehouse_type !== 'Transit'; | lưu | K1 | kho đang đi đường mặc định; phải là kho loại Transit, không phải nhóm |
| `is_rejected_warehouse` | `isRejectedWarehouse` | Check |  | 0 |  | lưu | K4 | kho hàng bị từ chối khi nhận hàng |
| `customer` | — | Link(Customer) |  |  | eval:!doc.disabled | — | — | kho của khách (gia công); không làm |

### Company (ô kho)

Bảng erp2 đề xuất: `companies`. Nguồn: `setup/doctype/company/company.json`.

| fieldname | cột erp2 | kiểu | bắt buộc | mặc định | điều kiện hiện | lưu/tính | đợt | ghi chú |
|---|---|---|---|---|---|---|---|---|
| `default_warehouse_for_sales_return` | `defaultWarehouseForSalesReturn` | Link(Warehouse) |  |  |  | lưu | K4 |  |
| `enable_perpetual_inventory` | `enablePerpetualInventory` | Check |  | 1 |  | lưu | K1 | mặc định bật (1); tắt thì không ghi bút toán kho (stock_controller.py 201-209) |
| `default_inventory_account` | `defaultInventoryAccount` | Link(Account) |  |  |  | lưu | K1 | TT99/TT133: 156 (defaults.json đã có); tài khoản cuối cùng của dây chuyền chọn tài khoản kho |
| `stock_adjustment_account` | `stockAdjustmentAccount` | Link(Account) |  |  |  | lưu | K1 | chênh lệch kiểm kê; defaults.json đã có (632) |
| `stock_received_but_not_billed` | `stockReceivedButNotBilled` | Link(Account) |  |  |  | lưu | K4 | hàng đã nhận chưa có hoá đơn (Phiếu nhận hàng) |
| `asset_received_but_not_billed` | `assetReceivedButNotBilled` | Link(Account) |  |  | eval:!doc.__islocal | lưu | đã có | app đã có |
| `default_in_transit_warehouse` | `defaultInTransitWarehouse` | Link(Warehouse) |  |  |  | lưu | K1 |  |
| `default_warehouse` | `defaultWarehouse` | Link(Warehouse) |  |  |  | lưu | K1 | kho mặc định khi mặt hàng không nêu kho |
| `sample_retention_warehouse` | `sampleRetentionWarehouse` | Link(Warehouse) |  |  |  | lưu | K6 |  |
| `enable_provisional_accounting_for_non_stock_items` | `enableProvisionalAccountingForNonStockItems` | Check |  | 0 |  | lưu | K4 |  |
| `default_provisional_account` | `defaultProvisionalAccount` | Link(Account) |  |  |  | lưu | K4 |  |
| `auto_exchange_rate_revaluation` | `autoExchangeRateRevaluation` | Check |  | 0 |  | lưu | đã có | ngoài phạm vi kho (có sẵn) |
| `expenses_added_to_stock_account` | — | Link(Account) |  |  |  | — | — | chỉ dùng khi bật "book_stock_expense_gl_entries" của Accounts Settings, mặc định tắt; không làm |
| `expenses_added_to_stock_contra_account` | — | Link(Account) |  |  |  | — | — | như trên |
| `enable_item_wise_inventory_account` | `enableItemWiseInventoryAccount` | Check |  | 0 |  | lưu | K1 | quan trọng cho TT99/TT133: mỗi loại hàng một tài khoản (152, 153, 155, 156) xem D2 |
| `valuation_method` | `valuationMethod` | Select(FIFO
Moving Average
LIFO) | có | FIFO |  | lưu | K1 | bắt buộc, mặc định FIFO; thứ tự: mặt hàng, công ty, Stock Settings (utils.py 524) |
| `default_wip_warehouse` | — | Link(Warehouse) |  |  |  | — | — | sản xuất |
| `default_fg_warehouse` | — | Link(Warehouse) |  |  |  | — | — | sản xuất |
| `default_scrap_warehouse` | — | Link(Warehouse) |  |  |  | — | — | sản xuất |
| `stock_delivered_but_not_billed` | `stockDeliveredButNotBilled` | Link(Account) | có nếu enable_stock_delivered_but_not_billed |  | enable_stock_delivered_but_not_billed | lưu | K4 |  |
| `enable_stock_delivered_but_not_billed` | `enableStockDeliveredButNotBilled` | Check |  | 0 |  | lưu | K4 |  |


Quy tắc kiểm tra của Kho (`warehouse.py` 73-205, 213): tài khoản của kho phải là tài khoản kiểu Stock, không phải nhóm, cùng công ty; kho cha phải là kho nhóm; không đổi kho đã có tồn hay dòng sổ thành kho nhóm; không tắt kho còn tồn (Bin `actual_qty` khác 0); không xoá kho còn dòng sổ, còn Bin có tồn hoặc còn kho con (`on_trash`); kho đang đi đường phải thuộc loại Transit.

Đổi `isStockItem` hay phương pháp giá vốn của mặt hàng đã có dòng sổ: chặn. Phần này ghi vào `validate` của catalog `items` khi K1 làm.

## 3. Tổng hợp theo đợt

| Đợt | Việc chính của thiết lập |
|---|---|
| K1 | Phương pháp giá vốn (3 giá trị), tồn âm, đóng băng sổ, vai trò ghi lùi ngày, Stock Reposting Settings, trường kho trên Công ty và Kho, `isStockItem`, `defaultInventoryAccount` |
| K2 | `validate_material_transfer_warehouses`, Stock Entry Type |
| K3 | tự sửa hằng tuần, bảng số dư chốt |
| K4 | dung sai nhận/giao vượt, tự thêm giá vào bảng giá, trường chưa-lập-hoá-đơn của Công ty |
| K5 | mã vạch, đơn vị quy đổi, mức đặt hàng lại, yêu cầu vật tư tự động |
| K6 | toàn bộ cài đặt lô và sê-ri |
| K7 | giữ hàng, vượt lấy hàng, kiểm tra chất lượng |
