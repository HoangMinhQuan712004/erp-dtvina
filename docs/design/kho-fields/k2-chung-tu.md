# K2 — Chứng từ kho: Phiếu kho (nhập, xuất, chuyển) và Kiểm kê / nhập tồn đầu kỳ

Rút từ mã nguồn ERPNext (container `erpnext-dev-bench-1`). Phần lõi sổ kho, giá vốn, bút toán xem `k1-loi.md`; mọi chứng từ dưới đây ghi sổ qua đó. Nhãn đợt theo `docs/design/kho-plan.md`. Luật Việt Nam thắng ERPNext; chỗ nào có thể vướng luật ghi "chờ KL".

## 1. Phiếu kho (Stock Entry)

### 1.1 Mục đích làm ở K2

| Mục đích ERPNext | Tên tiếng Việt | Đợt |
|---|---|---|
| Material Receipt | Nhập kho | K2 |
| Material Issue | Xuất kho | K2 |
| Material Transfer | Chuyển kho (một bước, hoặc hai bước qua kho đang đi đường) | K2 |
| Repack | Đóng gói lại | chưa xếp (D7: K7 hoặc sản xuất) |
| Manufacture, Disassemble, Send to Subcontractor, Material Consumption for Manufacture, Material Transfer for Manufacture | sản xuất, gia công ngoài | không làm (phân hệ sản xuất riêng) |

Nhập mua (từ nhà cung cấp) và xuất bán (cho khách) KHÔNG đi qua Phiếu kho: chúng là Phiếu nhận hàng / Phiếu giao hàng (K4). Phiếu kho chỉ cho nhập/xuất nội bộ (nhập quà tặng, tồn đầu, xuất hao hụt, xuất dùng nội bộ) và chuyển kho.

Loại phiếu (Stock Entry Type) là bảng danh mục chứa `purpose`; ba loại chuẩn của K2 do seed tạo (`is_standard` = 1, không xoá được). Người dùng thêm loại riêng cùng `purpose` (ví dụ "Xuất dùng nội bộ", "Nhập quà tặng") để chọn nhanh và gắn tài khoản chênh lệch mặc định theo loại (xem mục 3).

### 1.2 Bảng trường

### Stock Entry (Phiếu kho)

Bảng erp2 đề xuất: `stockEntries`. Nguồn: `stock/doctype/stock_entry/stock_entry.json`.

| fieldname | cột erp2 | kiểu | bắt buộc | mặc định | điều kiện hiện | lưu/tính | đợt | ghi chú |
|---|---|---|---|---|---|---|---|---|
| `naming_series` | `namingSeries` | Select(MAT-STE-.YYYY.-) | có |  |  | lưu | K2 | theo khung đánh số |
| `stock_entry_type` | `stockEntryType` | Link(Stock Entry Type) | có |  |  | lưu | K2 |  |
| `weight_per_piece` | — | Float |  |  | eval:doc.purpose == 'Repack' | — | — | chỉ cho Repack |
| `outgoing_stock_entry` | `outgoingStockEntry` | Link(Stock Entry) |  |  | eval:doc.purpose == 'Material Transfer' | lưu | K2 | phiếu xuất đang đi đường mà phiếu này nhận |
| `source_stock_entry` | — | Link(Stock Entry) |  |  | eval:doc.purpose == 'Disassemble' | — | — | chỉ cho Disassemble (sản xuất) |
| `purpose` | `purpose` | Select(Material Issue
Material Receipt
Material Transfer
Material Transfer for Manufacture
Material Consumption for Manufacture
Manufacture
Repack
Send to Subcontractor
Disassemble
Receive from Customer
Return Raw Material to Customer
Subcontracting Delivery
Subcontracting Return) |  |  |  | lưu | K2 | lấy từ loại phiếu; K2 làm ba giá trị: Material Issue, Material Receipt, Material Transfer |
| `company` | — | Link(Company) | có |  |  | — | — | một công ty |
| `work_order` | — | Link(Work Order) |  |  | eval:in_list(["Material Transfer for Manufacture", "Manufacture", "Mat | — | — | sản xuất |
| `is_fg_conversion` | — | Check |  | 0 |  | — | — | gia công |
| `purchase_order` | — | Link(Purchase Order) |  |  | eval: erpnext.stock.is_subcontracting_or_return_transfer(doc) | — | — | gia công ngoài |
| `subcontracting_order` | — | Link(Subcontracting Order) |  |  | eval: erpnext.stock.is_subcontracting_or_return_transfer(doc) | — | — | gia công ngoài |
| `delivery_note_no` | — | Link(Delivery Note) |  |  | eval:doc.purpose=="Sales Return" | — | — | mục đích Sales Return không còn trong danh sách mục đích của bản ERPNext này |
| `sales_invoice_no` | — | Link(Sales Invoice) |  |  | eval:doc.purpose=="Sales Return" | — | — | như trên |
| `purchase_receipt_no` | — | Link(Purchase Receipt) |  |  | eval:doc.purpose=="Purchase Return" | — | — | mục đích Purchase Return không còn; trả hàng làm ở K4 trên Phiếu nhận hàng |
| `posting_date` | `postingDate` | Date |  | Today |  | lưu | K2 |  |
| `posting_time` | `postingTime` | Time |  | Now |  | lưu | K2 |  |
| `set_posting_time` | `setPostingTime` | Check |  | 0 | eval:doc.docstatus==0 | lưu | K2 |  |
| `inspection_required` | `inspectionRequired` | Check |  | 0 |  | lưu | K7 | kiểm tra chất lượng |
| `from_bom` | — | Check |  | 0 | eval:in_list(["Material Issue", "Manufacture", "Repack", "Send to Subc | — | — | không có định mức nguyên vật liệu |
| `bom_no` | — | Link(BOM) |  |  | from_bom | — | — |  |
| `fg_completed_qty` | — | Float |  |  | from_bom | — | — |  |
| `use_multi_level_bom` | — | Check |  | 1 | from_bom | — | — |  |
| `from_warehouse` | `fromWarehouse` | Link(Warehouse) |  |  |  | lưu | K2 | kho mặc định cho các dòng |
| `source_warehouse_address` | — | Link(Address) |  |  | from_warehouse | — | — | địa chỉ lấy từ chính kho, không lưu lại trên phiếu |
| `source_address_display` | — | Text Editor |  |  |  | — | — |  |
| `to_warehouse` | `toWarehouse` | Link(Warehouse) |  |  |  | lưu | K2 |  |
| `target_warehouse_address` | — | Link(Address) |  |  | to_warehouse | — | — |  |
| `target_address_display` | — | Text Editor |  |  |  | — | — |  |
| `scan_barcode` | — | Data |  |  |  | — | K5 | ô quét, không lưu; chờ mã vạch |
| `items` | `items` | Table(Stock Entry Detail) | có |  |  | lưu | K2 | bảng dòng `stockEntryItems` |
| `total_incoming_value` | `totalIncomingValue` | Currency |  |  |  | tính | K2 | lưu để hiện ở danh sách (chỉ đọc) |
| `total_outgoing_value` | `totalOutgoingValue` | Currency |  |  |  | tính | K2 |  (chỉ đọc) |
| `value_difference` | `valueDifference` | Currency |  |  |  | tính | K2 |  (chỉ đọc) |
| `additional_costs` | `additionalCosts` | Table(Landed Cost Taxes and Charges) |  |  |  | lưu | K2 | bảng `stockEntryAdditionalCosts` (Landed Cost Taxes and Charges) |
| `total_additional_costs` | `totalAdditionalCosts` | Currency |  |  |  | tính | K2 |  (chỉ đọc) |
| `supplier` | — | Link(Supplier) |  |  | eval: erpnext.stock.is_subcontracting_or_return_transfer(doc) | — | — | gia công ngoài |
| `supplier_name` | — | Data |  |  | eval: erpnext.stock.is_subcontracting_or_return_transfer(doc) | — | — |  |
| `supplier_address` | — | Link(Address) |  |  | eval: erpnext.stock.is_subcontracting_or_return_transfer(doc) | — | — |  |
| `address_display` | — | Text Editor |  |  |  | — | — |  |
| `select_print_heading` | — | Link(Print Heading) |  |  |  | — | — | mẫu in theo Thông tư (K2, bước in), không dùng tiêu đề in của ERPNext |
| `letter_head` | — | Link(Letter Head) |  |  |  | — | — | tiêu đề thư lấy từ công ty |
| `is_opening` | `isOpening` | Select(No
Yes) |  |  |  | lưu | K2 | No/Yes; Yes thì tài khoản chênh lệch phải là tài khoản bảng cân đối (stock_entry_detail.py 163) |
| `project` | `project` | Link(Project) |  |  |  | lưu | K2 |  |
| `remarks` | `remarks` | Text |  |  |  | lưu | K2 |  |
| `per_transferred` | `perTransferred` | Percent |  |  |  | tính | K2 | phần trăm đã nhận của phiếu chuyển đang đi đường (chỉ đọc) |
| `total_amount` | `totalAmount` | Currency |  |  | total_amount | tính | K2 |  (chỉ đọc) |
| `job_card` | — | Link(Job Card) |  |  |  | — | — | sản xuất |
| `amended_from` | — | Link(Stock Entry) |  |  |  | — | — | theo khung chung Huỷ và Sửa lại |
| `credit_note` | — | Link(Journal Entry) |  |  |  | — | — | ẩn, không còn dùng |
| `pick_list` | `pickList` | Link(Pick List) |  |  |  | lưu | K7 |  |
| `add_to_transit` | `addToTransit` | Check |  | 0 | eval: doc.purpose=='Material Transfer' && !doc.outgoing_stock_entry | lưu | K2 | chuyển kho qua kho đang đi đường (hai bước) |
| `apply_putaway_rule` | `applyPutawayRule` | Check |  | 0 | eval:in_list(["Material Transfer", "Material Receipt"], doc.purpose) | lưu | K7 | quy tắc cất hàng |
| `is_return` | — | Check |  | 0 |  | — | — | ẩn, chỉ cho nhánh trả hàng cũ |
| `process_loss_qty` | — | Float |  |  | eval: doc.fg_completed_qty > 0 && in_list(["Manufacture", "Repack"], d | — | — | sản xuất |
| `process_loss_percentage` | — | Percent |  |  | eval:doc.from_bom && doc.fg_completed_qty > 0 && in_list(["Manufacture | — | — | sản xuất |
| `asset_repair` | — | Link(Asset Repair) |  |  | eval:doc.asset_repair | — | — | vật tư sửa chữa tài sản: mở lại khi làm nối Sửa chữa tài sản với kho (gd3-tai-san.md, cột "Kho") |
| `last_scanned_warehouse` | — | Data |  |  | eval: doc.last_scanned_warehouse | — | K5 | ô tạm của máy quét |
| `is_additional_transfer_entry` | — | Check |  | 0 |  | — | — | chỉ cho gia công |
| `subcontracting_inward_order` | — | Link(Subcontracting Inward Order) |  |  | subcontracting_inward_order | — | — | gia công |
| `cost_center` | `costCenter` | Link(Cost Center) |  |  |  | lưu | K2 |  |

### Stock Entry Detail (Dòng phiếu kho)

Bảng erp2 đề xuất: `stockEntryItems`. Nguồn: `stock/doctype/stock_entry_detail/stock_entry_detail.json`.

| fieldname | cột erp2 | kiểu | bắt buộc | mặc định | điều kiện hiện | lưu/tính | đợt | ghi chú |
|---|---|---|---|---|---|---|---|---|
| `barcode` | `barcode` | Data |  |  |  | lưu | K5 |  |
| `s_warehouse` | `sWarehouse` | Link(Warehouse) |  |  |  | lưu | K2 | kho xuất (có ở Xuất và Chuyển) |
| `t_warehouse` | `tWarehouse` | Link(Warehouse) |  |  |  | lưu | K2 | kho nhập (có ở Nhập và Chuyển) |
| `item_code` | `itemCode` | Link(Item) | có |  |  | lưu | K2 |  |
| `item_name` | `itemName` | Data |  |  |  | lưu | K2 |  |
| `description` | `description` | Text Editor |  |  |  | lưu | K2 |  |
| `image` | — | Attach |  |  |  | — | — | app không lưu ảnh trên dòng |
| `qty` | `qty` | Float | có |  |  | lưu | K2 |  |
| `basic_rate` | `basicRate` | Currency |  |  |  | lưu | K2 | đơn giá nhập (dòng có t_warehouse, không có s_warehouse) |
| `basic_amount` | `basicAmount` | Currency |  |  |  | tính | K2 |  (chỉ đọc) |
| `additional_cost` | `additionalCost` | Currency |  |  |  | tính | K2 | phần chi phí bổ sung chia cho dòng (chỉ đọc) |
| `amount` | `amount` | Currency |  |  |  | tính | K2 |  (chỉ đọc) |
| `valuation_rate` | `valuationRate` | Currency |  |  |  | tính | K2 | đơn giá sau khi cộng chi phí bổ sung (chỉ đọc) |
| `uom` | `uom` | Link(UOM) | có |  |  | lưu | K2 | K2: bằng đơn vị gốc; đổi được khi có bảng quy đổi (K5) |
| `conversion_factor` | `conversionFactor` | Float | có |  | eval:doc.uom != doc.stock_uom | lưu | K2 |  |
| `stock_uom` | `stockUom` | Link(UOM) | có |  | eval:doc.uom != doc.stock_uom | lưu | K2 |  |
| `transfer_qty` | `transferQty` | Float |  |  | eval:doc.uom != doc.stock_uom | tính | K2 | = qty x conversion_factor (chỉ đọc) |
| `retain_sample` | `retainSample` | Check |  | 0 |  | lưu | K6 |  |
| `sample_quantity` | `sampleQuantity` | Int |  |  | retain_sample | lưu | K6 |  |
| `serial_no` | `serialNo` | Text |  |  | eval:doc.use_serial_batch_fields === 1 | lưu | K6 |  |
| `batch_no` | `batchNo` | Link(Batch) |  |  | eval:doc.use_serial_batch_fields === 1 | lưu | K6 |  |
| `quality_inspection` | `qualityInspection` | Link(Quality Inspection) |  |  | eval:parent.inspection_required | lưu | K7 |  |
| `expense_account` | `expenseAccount` | Link(Account) |  |  | eval:cint(erpnext.is_perpetual_inventory_enabled(parent.company)) | lưu | K2 | tài khoản chênh lệch ("Difference Account"); lấy mặc định ở mục 3 của k2 |
| `cost_center` | `costCenter` | Link(Cost Center) |  |  | eval:cint(erpnext.is_perpetual_inventory_enabled(parent.company)) | lưu | K2 |  |
| `allow_zero_valuation_rate` | `allowZeroValuationRate` | Check |  | 0 |  | lưu | K2 |  |
| `actual_qty` | `actualQty` | Float |  |  |  | tính | K2 | tồn của kho nguồn tại thời điểm ghi sổ; sửa được sau duyệt (chỉ đọc) |
| `bom_no` | — | Link(BOM) |  |  |  | — | — |  |
| `allow_alternative_item` | `allowAlternativeItem` | Check |  | 0 | s_warehouse | lưu | K7 |  |
| `material_request` | `materialRequest` | Link(Material Request) |  |  |  | lưu | K5 |  |
| `material_request_item` | `materialRequestItem` | Link(Material Request Item) |  |  |  | lưu | K5 |  |
| `pick_list_item` | `pickListItem` | Link(Pick List Item) |  |  |  | lưu | K7 |  |
| `original_item` | `originalItem` | Link(Item) |  |  |  | lưu | K7 |  |
| `subcontracted_item` | — | Link(Item) |  |  | eval:parent.purpose == 'Send to Subcontractor' | — | — | gia công |
| `against_stock_entry` | `againstStockEntry` | Link(Stock Entry) |  |  |  | lưu | K2 | phiếu xuất mà dòng nhập này nhận |
| `ste_detail` | `steDetail` | Data |  |  |  | lưu | K2 | dòng phiếu xuất tương ứng |
| `transferred_qty` | `transferredQty` | Float |  |  |  | lưu | K2 | số đã nhận |
| `item_group` | `itemGroup` | Data |  |  |  | tính | K2 | đọc từ mặt hàng |
| `reference_purchase_receipt` | `referencePurchaseReceipt` | Link(Purchase Receipt) |  |  |  | lưu | K4 |  |
| `project` | `project` | Link(Project) |  |  |  | lưu | K2 |  |
| `po_detail` | — | Data |  |  |  | — | — | gia công |
| `sco_rm_detail` | — | Data |  |  |  | — | — | gia công |
| `set_basic_rate_manually` | — | Check |  | 0 | eval:parent.purpose==="Repack" && doc.t_warehouse | — | — | chỉ cho Repack |
| `putaway_rule` | `putawayRule` | Link(Putaway Rule) |  |  | eval:in_list(["Material Transfer", "Material Receipt"], parent.purpose | lưu | K7 |  |
| `is_finished_item` | — | Check |  | 0 | eval:!doc.valuation_type && !doc.secondary_item_type | — | — | sản xuất, Repack |
| `job_card_item` | — | Data |  |  |  | — | — | sản xuất |
| `has_item_scanned` | `hasItemScanned` | Check |  | 0 | barcode | lưu | K5 |  |
| `serial_and_batch_bundle` | `serialAndBatchBundle` | Link(Serial and Batch Bundle) |  |  | eval:doc.use_serial_batch_fields === 0 // doc.docstatus === 1 | lưu | K6 |  |
| `use_serial_batch_fields` | `useSerialBatchFields` | Check |  | 0 |  | lưu | K6 |  |
| `landed_cost_voucher_amount` | `landedCostVoucherAmount` | Currency |  |  |  | lưu | K4 |  |
| `customer_provided_item_cost` | — | Currency |  |  | eval:parent.purpose == "Receive from Customer" | — | — | hàng khách cấp (gia công) |
| `scio_detail` | — | Data |  |  |  | — | — | gia công |
| `against_fg` | — | Link(Subcontracting Inward Order Item) | có nếu eval:parent.purpose === "Receive from Customer" && !doc.scio |  | eval:parent.purpose === "Receive from Customer" && !doc.scio_detail | — | — | gia công |
| `secondary_item_type` | — | Select(
Co-Product
By-Product
Scrap
Additional Finished Good) |  |  | eval:parent.purpose == "Manufacture" && doc.t_warehouse && !doc.is_fin | — | — | sản xuất |
| `bom_secondary_item` | — | Data |  |  |  | — | — | sản xuất |
| `valuation_type` | — | Select(
Valuation Rate
% of Component Cost
Manual) |  |  | secondary_item_type | — | — | sản xuất |

### Stock Entry Type (Loại phiếu kho)

Bảng erp2 đề xuất: `stockEntryTypes`. Nguồn: `stock/doctype/stock_entry_type/stock_entry_type.json`.

| fieldname | cột erp2 | kiểu | bắt buộc | mặc định | điều kiện hiện | lưu/tính | đợt | ghi chú |
|---|---|---|---|---|---|---|---|---|
| `purpose` | `purpose` | Select(Material Issue
Material Receipt
Material Transfer
Material Transfer for Manufacture
Material Consumption for Manufacture
Manufacture
Repack
Send to Subcontractor
Disassemble
Receive from Customer
Return Raw Material to Customer
Subcontracting Delivery
Subcontracting Return) | có | Material Issue |  | lưu | K2 | đặt một lần; K2 chỉ cho phép Material Issue, Material Receipt, Material Transfer |
| `add_to_transit` | `addToTransit` | Check |  | 0 | eval: doc.purpose == 'Material Transfer' | lưu | K2 | chỉ khi purpose = Material Transfer |
| `batch_split` | — | Check |  | 0 | eval: doc.purpose == 'Repack' | — | — | chỉ cho Repack |
| `is_standard` | `isStandard` | Check |  | 0 |  | lưu | K2 | chỉ đọc; ba loại chuẩn của K2 do seed tạo, không xoá được |

### Landed Cost Taxes and Charges (Chi phí bổ sung của phiếu kho)

Bảng erp2 đề xuất: `stockEntryAdditionalCosts`. Nguồn: `stock/doctype/landed_cost_taxes_and_charges/landed_cost_taxes_and_charges.json`.

| fieldname | cột erp2 | kiểu | bắt buộc | mặc định | điều kiện hiện | lưu/tính | đợt | ghi chú |
|---|---|---|---|---|---|---|---|---|
| `description` | `description` | Small Text | có |  |  | lưu | K2 |  |
| `amount` | `amount` | Currency | có |  |  | lưu | K2 |  |
| `expense_account` | `expenseAccount` | Link(Account) | có nếu eval:cint(erpnext.is_perpetual_inventory_enabled(parent.comp |  | eval:cint(erpnext.is_perpetual_inventory_enabled(parent.company)) | lưu | K2 | bắt buộc khi công ty bật kho liên tục |
| `account_currency` | — | Link(Currency) |  |  |  | — | — | một tiền tệ công ty |
| `exchange_rate` | — | Float |  |  |  | — | — |  |
| `base_amount` | `baseAmount` | Currency |  |  |  | lưu | K2 | bằng amount (một tiền tệ); giữ để khớp cột của khung chung |
| `has_corrective_cost` | — | Check |  | 0 |  | — | — | phục vụ sản xuất |
| `has_operating_cost` | — | Check |  | 0 |  | — | — | sản xuất |
| `operation_id` | — | Data |  |  |  | — | — | sản xuất |
| `qty` | — | Float |  |  |  | — | — | sản xuất |
| `operating_component` | — | Data |  |  |  | — | — | sản xuất |
| `cost_center` | `costCenter` | Link(Cost Center) |  |  |  | lưu | K2 |  |
| `project` | `project` | Link(Project) |  |  |  | lưu | K2 |  |


## 2. Quy tắc kiểm tra và ghi sổ

### 2.1 `validate` (stock_entry.py 343-406)

Thứ tự ERPNext, giữ nguyên cho K2: (1) kiểm kho theo mục đích: `se_material_receipt_issue.py` yêu cầu nhập có `t_warehouse` và không có `s_warehouse`, xuất ngược lại; `se_material_transfer.py` 31-120 yêu cầu cả hai, và nếu bật `validate_material_transfer_warehouses` thì kho xuất khác kho nhập; (2) kho đang đi đường phải là kho loại Transit và phiếu hai bước (`add_to_transit`) bắt buộc `to_warehouse` là kho đang đi đường; (3) mặt hàng phải là hàng kho (`is_stock_item`, D3 ở k1), đang hoạt động, chưa quá `end_of_life`; (4) `set_transfer_qty` (stock_entry_detail.py 192) = qty x conversion_factor; (5) tính đơn giá (mục 2.2); (6) tồn kho đủ cho dòng xuất (qua cổng tồn âm của k1 3.5); (7) tài khoản chênh lệch (mục 3); (8) khung giờ ghi sổ và đóng băng (k1 mục 7).

### 2.2 Đơn giá

- Dòng xuất (có `s_warehouse`): `basic_rate` lấy theo giá vốn của kho nguồn tại thời điểm ghi (`get_incoming_rate`, utils.py 364-487), theo phương pháp của mặt hàng. Người dùng không sửa được.
- Dòng nhập thuần (chỉ có `t_warehouse`): người dùng nhập `basic_rate`; để 0 thì phải bật `allow_zero_valuation_rate` trên dòng.
- Chuyển kho: dòng nhập lấy đơn giá của dòng xuất cùng dòng; chi phí bổ sung chia cho các dòng nhập theo tỷ lệ `basic_amount`, cộng vào `valuation_rate` của dòng nhập (`additional_cost`).
- Dòng chuyển kho ghi sổ hai chân: chân xuất kho nguồn rồi chân nhập kho đích; chân nhập có `recalculate_rate` = 1 (k1 3.2).

### 2.3 Ghi sổ, huỷ (stock_entry.py 416-478, 1178-1353)

- `on_submit` (416-440) gọi `update_stock_ledger` (1178-1208): dựng danh sách dòng sổ (`get_sle_for_source_warehouse` rồi `get_sle_for_target_warehouse`, 1250-1353) và gọi `make_sl_entries` (k1 3.1); sau đó `make_gl_entries` (1355, k1 mục 5).
- `on_cancel` (442-478): đảo theo thứ tự ngược `(nguồn + đích)[::-1]` để dòng nhập bị đảo trước dòng xuất; huỷ phiếu nhận của hai bước thì cập nhật `per_transferred` và `transferred_qty` về phiếu xuất. Không cho huỷ phiếu xuất khi đã có phiếu nhận (`outgoing_stock_entry`).
- Trạng thái app dùng của ERPNext: Nháp, Đã ghi sổ (Submitted), Đã huỷ. Theo `documents.md` của app: Nháp, Đang duyệt, Bị trả lại, Đã duyệt, Đã huỷ; nếu loại chứng từ không có chuỗi duyệt thì Nháp, Đã duyệt, Đã huỷ. Phiếu kho K2 khai chuỗi duyệt rỗng (duyệt = ghi sổ) trừ khi chủ yêu cầu duyệt: quyết định này thuộc chủ, mặc định không duyệt.

### 2.4 Chuyển kho hai bước (qua kho đang đi đường)

`add_to_transit` = 1: phiếu xuất ghi hàng vào kho đang đi đường (loại Transit). Người nhận mở "Nhận hàng" (nút `End Transit`, hiện khi phiếu xuất đã ghi sổ và `per_transferred` < 100): tạo phiếu nhập từ kho đang đi đường sang kho đích bằng `make_stock_in_entry` (stock_entry.py), mang `outgoing_stock_entry` và `ste_detail`. Phiếu nhập này có thể nhận một phần (`transferred_qty` cộng dồn, `per_transferred` tính lại). Nút "Lấy hàng từ phiếu đang đi" (Get Items From, Transit Entry) làm điều tương tự từ phiếu nhận đang nháp.

## 3. Tài khoản chênh lệch của dòng (`expense_account`)

`validate_expense_account` (stock_entry_detail.py 147):

- Công ty bật kho liên tục: bắt buộc có tài khoản chênh lệch ở dòng nhập thuần và dòng xuất thuần (không bắt buộc ở chuyển kho cùng tài khoản).
- Không được là tài khoản kiểu "Stock" (không Nợ/Có cùng loại tài khoản kho).
- `is_opening` = Yes: phải là tài khoản bảng cân đối.
- Mặc định: tài khoản gắn với loại phiếu nếu có; nếu không, `stock_adjustment_account` của công ty (TT99: 632 theo `defaults.json`, cần KL xác nhận có đúng cho nhập thừa/xuất hao hụt, vì nhập thừa thường là thu nhập khác, xuất hao hụt là 1381 hoặc 632 tuỳ nguyên nhân). Chờ KL.

Đề xuất thêm cột `expenseAccount` vào `stockEntryTypes` (ERPNext không có trường này; đây là chỗ app có thể làm gọn hơn, nhưng thuộc "không tự thêm nút/luồng" — đề xuất để chủ quyết, mặc định KHÔNG làm, dùng `stock_adjustment_account` của công ty).

## 4. Các nút "Tạo ▾" và nút khác trên Phiếu kho (stock_entry.js, stock_controller.js)

| Nút ERPNext | Nhóm | Điều kiện | Đợt |
|---|---|---|---|
| Kiểm tra chất lượng (Quality Inspection) | Tạo | nháp, có `inspection_required` | K7 |
| Yêu cầu vật tư (Material Request) | Tạo | nháp | K5 |
| Tháo rời (Disassemble) | Tạo | phiếu Manufacture đã ghi sổ | không làm (sản xuất) |
| Phiếu giữ mẫu (Sample Retention Stock Entry) | Tạo | Material Receipt/Manufacture có `sample_quantity` | K6 |
| Nhận hàng (End Transit) | Tạo | phiếu chuyển đang đi đường đã ghi sổ, `per_transferred` < 100 | K2 |
| Các phiếu đã nhận (Received Stock Entries) | Xem | phiếu xuất đang đi đường | K2 |
| Lấy hàng từ: Hoá đơn mua | Lấy hàng | nháp | K4 |
| Lấy hàng từ: Yêu cầu vật tư | Lấy hàng | nháp | K5 |
| Lấy hàng từ: Phiếu đang đi đường | Lấy hàng | nháp, Material Transfer | K2 |
| Lấy hàng từ: Định mức nguyên vật liệu (BOM) | Lấy hàng | Repack/Manufacture | không làm |
| Hàng thay thế (Alternate Item) | Thao tác | Material Transfer for Manufacture | K7 |
| Ghép nguyên liệu với thành phẩm | Thao tác | sản xuất, gia công | không làm |
| Sổ kho (Stock Ledger) | Xem | đã ghi sổ | K2 (xem `stockLedgerEntries` lọc theo chứng từ) |
| Sổ cái kế toán (Accounting Ledger) | Xem | đã ghi sổ, kho liên tục | K2 (đã có chung trong khung chứng từ) |

Nút "Xem trước sổ kho / bút toán" (preview) trước khi ghi sổ: app đã có `PostingService.preview` (nó trả `glEntries` dự kiến); K2 bổ sung xem trước dòng sổ kho (kho, số lượng, giá trị) dùng chung hàm tính giá không ghi, trong cùng một transaction rồi rollback.

## 5. Kiểm kê (Stock Reconciliation)

### 5.1 Bảng trường

### Stock Reconciliation (Kiểm kê, nhập tồn đầu kỳ)

Bảng erp2 đề xuất: `stockReconciliations`. Nguồn: `stock/doctype/stock_reconciliation/stock_reconciliation.json`.

| fieldname | cột erp2 | kiểu | bắt buộc | mặc định | điều kiện hiện | lưu/tính | đợt | ghi chú |
|---|---|---|---|---|---|---|---|---|
| `naming_series` | `namingSeries` | Select(MAT-RECO-.YYYY.-) | có |  |  | lưu | K2 |  |
| `company` | — | Link(Company) | có |  |  | — | — | một công ty |
| `purpose` | `purpose` | Select(
Opening Stock
Stock Reconciliation
Adjustment Entry) | có |  |  | lưu | K2 | Opening Stock, Stock Reconciliation; giá trị Adjustment Entry thêm ở K3 |
| `is_made_from_valuation_comparison` | `isMadeFromValuationComparison` | Check |  | 0 |  | lưu | K3 |  |
| `posting_date` | `postingDate` | Date | có | Today |  | lưu | K2 |  |
| `posting_time` | `postingTime` | Time | có | Now |  | lưu | K2 |  |
| `set_posting_time` | `setPostingTime` | Check |  | 0 |  | lưu | K2 |  |
| `items` | `items` | Table(Stock Reconciliation Item) | có |  |  | lưu | K2 | bảng `stockReconciliationItems` |
| `expense_account` | `expenseAccount` | Link(Account) |  |  |  | lưu | K2 | tài khoản chênh lệch; mặc định `stock_adjustment_account` của công ty |
| `cost_center` | `costCenter` | Link(Cost Center) |  |  |  | lưu | K2 | mặc định cost_center của công ty |
| `difference_amount` | `differenceAmount` | Currency |  |  |  | tính | K2 |  (chỉ đọc) |
| `amended_from` | — | Link(Stock Reconciliation) |  |  |  | — | — | theo khung chung Huỷ và Sửa lại |
| `scan_barcode` | — | Data |  |  |  | — | K5 |  |
| `scan_mode` | `scanMode` | Check |  | 0 |  | lưu | K5 |  |
| `set_warehouse` | `setWarehouse` | Link(Warehouse) |  |  |  | lưu | K2 | điền kho cho mọi dòng |
| `last_scanned_warehouse` | — | Data |  |  | eval: doc.last_scanned_warehouse | — | K5 |  |

### Stock Reconciliation Item (Dòng kiểm kê)

Bảng erp2 đề xuất: `stockReconciliationItems`. Nguồn: `stock/doctype/stock_reconciliation_item/stock_reconciliation_item.json`.

| fieldname | cột erp2 | kiểu | bắt buộc | mặc định | điều kiện hiện | lưu/tính | đợt | ghi chú |
|---|---|---|---|---|---|---|---|---|
| `barcode` | `barcode` | Data |  |  |  | lưu | K5 |  |
| `item_code` | `itemCode` | Link(Item) | có |  |  | lưu | K2 |  |
| `item_name` | `itemName` | Data |  |  |  | lưu | K2 |  |
| `warehouse` | `warehouse` | Link(Warehouse) | có |  |  | lưu | K2 |  |
| `qty` | `qty` | Float |  |  |  | lưu | K2 | để trống nghĩa là "không đổi số lượng" (stock_reconciliation.py 1052) |
| `stock_uom` | `stockUom` | Link(UOM) |  |  |  | lưu | K2 |  |
| `valuation_rate` | `valuationRate` | Currency |  |  |  | lưu | K2 | để trống nghĩa là "không đổi giá" |
| `amount` | `amount` | Currency |  |  |  | tính | K2 |  (chỉ đọc) |
| `serial_no` | `serialNo` | Long Text |  |  | eval:doc.use_serial_batch_fields === 1 | lưu | K6 |  |
| `current_qty` | `currentQty` | Float |  | 0 |  | lưu | K2 | tồn lúc lưu; ghi lại để huỷ |
| `current_serial_no` | `currentSerialNo` | Long Text |  |  |  | lưu | K6 |  |
| `current_valuation_rate` | `currentValuationRate` | Currency |  |  |  | lưu | K2 |  |
| `current_amount` | `currentAmount` | Currency |  |  |  | lưu | K2 |  |
| `quantity_difference` | `quantityDifference` | Read Only |  |  |  | tính | K2 | loại "Read Only", không có cột |
| `amount_difference` | `amountDifference` | Currency |  |  |  | lưu | K2 |  |
| `batch_no` | `batchNo` | Link(Batch) |  |  | eval:doc.use_serial_batch_fields === 1 | lưu | K6 |  |
| `allow_zero_valuation_rate` | `allowZeroValuationRate` | Check |  | 0 |  | lưu | K2 |  |
| `has_item_scanned` | `hasItemScanned` | Data |  |  | barcode | lưu | K5 |  |
| `serial_and_batch_bundle` | `serialAndBatchBundle` | Link(Serial and Batch Bundle) |  |  | eval:doc.use_serial_batch_fields === 0 // doc.docstatus === 1 | lưu | K6 |  |
| `current_serial_and_batch_bundle` | `currentSerialAndBatchBundle` | Link(Serial and Batch Bundle) |  |  | eval:doc.use_serial_batch_fields === 0 // doc.docstatus === 1 | lưu | K6 |  |
| `item_group` | `itemGroup` | Link(Item Group) |  |  |  | tính | K2 |  |
| `use_serial_batch_fields` | `useSerialBatchFields` | Check |  | 0 |  | lưu | K6 |  |
| `reconcile_all_serial_batch` | `reconcileAllSerialBatch` | Check |  | 0 | eval:!doc.use_serial_batch_fields | lưu | K6 |  |


### 5.2 Mục đích

- Opening Stock (Nhập tồn đầu kỳ): chỉ cho cặp mặt hàng - kho chưa có giao dịch (`validate_opening_stock` 1311); tài khoản chênh lệch phải là tài khoản bảng cân đối (TT99/TT133: nguồn vốn, ví dụ 411 hoặc 3388; chờ KL cho tài khoản mặc định).
- Stock Reconciliation (Kiểm kê): đặt tồn và/hoặc đơn giá của cặp về giá trị đếm được.
- Adjustment Entry (từ báo cáo so sánh giá trị tồn): đợt K3; cột `is_made_from_valuation_comparison` có từ K2.

### 5.3 `validate` (stock_reconciliation.py 80-116, 824-909)

- Không trùng (mặt hàng, kho) trong một phiếu.
- Số lượng và đơn giá không âm; để trống = không đổi (qty: 1052).
- Mặt hàng phải là hàng kho, không quá `end_of_life`.
- Đơn giá của dòng chưa có đơn giá: lấy theo dòng sổ trước, rồi giá mua, rồi `valuation_rate` của mặt hàng (`get_valuation_rate`); không có thì lỗi trừ khi bật `allow_zero_valuation_rate`.
- `remove_items_with_no_change`: bỏ các dòng không đổi trước khi ghi.
- Không ra dòng sổ nào: lỗi "không có dòng sổ nào được tạo" (không cho ghi sổ phiếu rỗng).
- Tài khoản chênh lệch (`validate_expense_account` 1288): kho liên tục thì bắt buộc; với Opening Stock hoặc cặp chưa có dòng sổ thì phải là tài khoản bảng cân đối.

### 5.4 Ghi sổ (1001-1084, 1119, 1165-1232)

- `update_stock_ledger`: với mỗi dòng đổi, tính chênh lệch số lượng và giá trị so với tồn hiện tại tại thời điểm ghi, sinh dòng sổ nhập/xuất tương ứng (`get_sle_for_items`).
- `make_adjustment_entry` (1119): tồn về 0 mà vẫn còn giá trị mắc kẹt thì sinh dòng xuất bù giá trị.
- Kiểm kê là điểm neo của hàng đợi giá: dòng sổ kiểm kê đặt lại `stock_queue` (FIFO) và `valuation_rate`, nên việc dịch số lượng ghi lùi dừng ở kiểm kê kế tiếp (k1 3.1 bước 4).
- Huỷ (226): đảo các dòng sổ, không phục hồi `current_qty` đã lưu.
- Nút "Lấy hàng từ kho" (Fetch Items from Warehouse): nháp, mục đích khác Adjustment Entry; đọc tồn hiện tại của một kho/nhóm kho để điền `qty`, `valuation_rate`, `current_qty`: K2. Quét mã vạch và chế độ quét: K5. Số sê-ri/lô: K6.

Chờ KL: luật kế toán Việt Nam thường đòi "biên bản kiểm kê" riêng (có thành phần kiểm kê, xử lý chênh lệch theo quyết định) trước khi ghi nhận thừa/thiếu; phiên KL xác nhận có cần thêm bước/biểu mẫu trước khi ghi sổ không, và tài khoản xử lý chênh lệch (1381/3381 chờ xử lý) có khác 632 hay không.
