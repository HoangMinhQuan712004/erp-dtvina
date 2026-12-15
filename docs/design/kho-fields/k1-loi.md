# K1 — Lõi kho: sổ kho, tồn theo kho, giá vốn, bút toán kho, tính lại, khoá sổ

Đặc tả rút từ mã nguồn ERPNext (bản trong container `erpnext-dev-bench-1`, đã tách thành các lớp `stock/services/`). Mọi số dòng dưới đây là dòng trong file ERPNext đó. Phạm vi và nhãn đợt (K1, K2, K5...) theo `docs/design/kho-plan.md`. Luật Việt Nam (TT99/TT133) thắng ERPNext; phần luật do phiên KL kiểm, tài liệu này chỉ ghi ERPNext và chừa chỗ gắn phương pháp mới.

Tài liệu liên quan: `k2-chung-tu.md` (phiếu kho, kiểm kê), `k-thiet-lap.md` (Stock Settings, trường kho trên Mặt hàng, Kho, Công ty).

## 1. Cái gì thuộc K1

K1 là phần mọi chứng từ kho đều đi qua: (1) sổ kho (Stock Ledger Entry, SLE) là nguồn sự thật của mọi con số tồn và giá trị; (2) bảng tồn theo cặp mặt hàng - kho (Bin) là bản tóm tắt để đọc nhanh; (3) tính giá vốn khi ghi sổ; (4) bút toán kế toán sinh từ chênh lệch giá trị kho; (5) tính lại (Repost Item Valuation) khi có chứng từ ghi lùi ngày; (6) chặn ghi vào kỳ đã khoá (đóng băng, khoá sổ kho).

Quan hệ giữa ba thứ cần nhớ: chứng từ (Stock Entry...) sinh ra các dòng SLE; SLE cập nhật Bin; SLE cũng sinh bút toán `glEntries` qua `PostingService` có sẵn. Không có chứng từ nào ghi thẳng Bin hay `glEntries` của kho.

## 2. Bảng trường (từ JSON doctype của ERPNext)

Quy ước cột: `đợt` là phase theo kho-plan; `đã có` là app đã có cột; `—` là không làm (lý do ở cột ghi chú). Cột erp2 viết camelCase theo thói quen của app. Mọi cột số lượng và tiền là `float`, đồng bộ với `glEntries` (xem mục 8.4 về độ chính xác).

### Stock Ledger Entry (Sổ kho)

Bảng erp2 đề xuất: `stockLedgerEntries`. Nguồn: `stock/doctype/stock_ledger_entry/stock_ledger_entry.json`.

| fieldname | cột erp2 | kiểu | bắt buộc | mặc định | điều kiện hiện | lưu/tính | đợt | ghi chú |
|---|---|---|---|---|---|---|---|---|
| `item_code` | `itemCode` | Link(Item) |  |  |  | lưu | K1 | mã mặt hàng (id trong `items`); cột `itemCode` như các bảng dòng hiện có |
| `serial_no` | `serialNo` | Long Text |  |  |  | lưu | K6 | danh sách sê-ri kiểu cũ; K6 dùng gói sê-ri/lô |
| `batch_no` | `batchNo` | Data |  |  |  | lưu | K6 |  |
| `warehouse` | `warehouse` | Link(Warehouse) |  |  |  | lưu | K1 | id kho (lá, không phải kho nhóm) |
| `posting_date` | `postingDate` | Date |  |  |  | lưu | K1 |  |
| `posting_time` | `postingTime` | Time |  |  |  | lưu | K1 |  |
| `voucher_type` | `voucherType` | Link(DocType) |  |  |  | lưu | K1 | khoá loại chứng từ của app (ví dụ `stockEntry`) |
| `voucher_no` | `voucherNo` | Dynamic Link(voucher_type) |  |  |  | lưu | K1 | id bản ghi chứng từ, như `glEntries.voucher_no`; số đọc được nằm ở cột thêm `voucherNumber` |
| `voucher_detail_no` | `voucherDetailNo` | Data |  |  |  | lưu | K1 | id dòng chứng từ |
| `actual_qty` | `actualQty` | Float |  |  |  | lưu | K1 |  |
| `incoming_rate` | `incomingRate` | Currency |  |  |  | lưu | K1 |  |
| `outgoing_rate` | `outgoingRate` | Currency |  |  |  | lưu | K1 |  |
| `stock_uom` | `stockUom` | Link(UOM) |  |  |  | lưu | K1 | đơn vị tính gốc của mặt hàng |
| `qty_after_transaction` | `qtyAfterTransaction` | Float |  |  |  | lưu | K1 |  |
| `valuation_rate` | `valuationRate` | Currency |  |  |  | lưu | K1 |  |
| `stock_value` | `stockValue` | Currency |  |  |  | lưu | K1 |  |
| `stock_value_difference` | `stockValueDifference` | Currency |  |  |  | lưu | K1 |  |
| `stock_queue` | `stockQueue` | Long Text |  |  |  | lưu | K1 | JSON `[[số lượng, đơn giá], ...]` của FIFO/LIFO; để NULL khi bình quân di động |
| `project` | `project` | Link(Project) |  |  |  | lưu | K1 |  |
| `company` | — | Link(Company) |  |  |  | — | — | một công ty: app không có cột công ty ở bảng nào |
| `fiscal_year` | `fiscalYear` | Data |  |  |  | lưu | K1 |  |
| `is_cancelled` | `isCancelled` | Check |  | 0 |  | lưu | K1 |  |
| `to_rename` | — | Check |  | 1 |  | — | — | ERPNext đặt tên lại hàng loạt bằng việc nền; app dùng id cấp sẵn |
| `dependant_sle_voucher_detail_no` | `dependantSleVoucherDetailNo` | Data |  |  |  | lưu | K1 | nối hai chân của phiếu chuyển kho (xuất gắn với nhập); xem mục 3.2 |
| `recalculate_rate` | `recalculateRate` | Check |  | 0 |  | lưu | K1 |  |
| `serial_and_batch_bundle` | `serialAndBatchBundle` | Link(Serial and Batch Bundle) |  |  |  | lưu | K6 |  |
| `has_batch_no` | `hasBatchNo` | Check |  | 0 |  | lưu | K6 |  |
| `has_serial_no` | `hasSerialNo` | Check |  | 0 |  | lưu | K6 |  |
| `is_adjustment_entry` | `isAdjustmentEntry` | Check |  | 0 |  | lưu | K1 | cột và nhánh tính ở K1 (process_sle 1356, 1422); luồng tạo phiếu "Adjustment Entry" ở K3 |
| `auto_created_serial_and_batch_bundle` | `autoCreatedSerialAndBatchBundle` | Check |  | 0 | serial_and_batch_bundle | lưu | K6 |  |
| `posting_datetime` | `postingDatetime` | Datetime |  |  |  | lưu | K1 | khoá sắp xếp; ghép từ ngày và giờ ghi sổ |

### Bin (Tồn theo kho)

Bảng erp2 đề xuất: `stockBins`. Nguồn: `stock/doctype/bin/bin.json`.

| fieldname | cột erp2 | kiểu | bắt buộc | mặc định | điều kiện hiện | lưu/tính | đợt | ghi chú |
|---|---|---|---|---|---|---|---|---|
| `warehouse` | `warehouse` | Link(Warehouse) | có |  |  | lưu | K1 |  |
| `item_code` | `itemCode` | Link(Item) | có |  |  | lưu | K1 | duy nhất theo (item_code, warehouse) |
| `reserved_qty` | `reservedQty` | Float |  | 0.00 |  | lưu | K7 | giữ cho đơn bán |
| `actual_qty` | `actualQty` | Float |  | 0.00 |  | lưu | K1 |  |
| `ordered_qty` | `orderedQty` | Float |  | 0.00 |  | lưu | K4 | đã đặt mua chưa nhận (Đơn mua) |
| `indented_qty` | `indentedQty` | Float |  | 0.00 |  | lưu | K5 | đã yêu cầu vật tư chưa đặt |
| `planned_qty` | — | Float |  |  |  | — | — | kế hoạch sản xuất: sản xuất là phân hệ riêng |
| `projected_qty` | `projectedQty` | Float |  |  |  | lưu | K1 | = actual + ordered + indented + planned - reserved - ... (bin.py 100); K1 chỉ có actual |
| `reserved_qty_for_production` | — | Float |  |  |  | — | — | sản xuất |
| `reserved_qty_for_sub_contract` | — | Float |  |  |  | — | — | gia công ngoài |
| `stock_uom` | `stockUom` | Link(UOM) |  |  |  | lưu | K1 |  |
| `company` | — | Link(Company) |  |  |  | — | — | một công ty |
| `valuation_rate` | `valuationRate` | Float |  |  |  | lưu | K1 |  |
| `stock_value` | `stockValue` | Float |  |  |  | lưu | K1 |  |
| `reserved_qty_for_production_plan` | — | Float |  |  |  | — | — | sản xuất |
| `reserved_stock` | `reservedStock` | Float |  | 0 |  | lưu | K7 | tổng Stock Reservation Entry |

### Repost Item Valuation (Tính lại giá vốn)

Bảng erp2 đề xuất: `repostItemValuations`. Nguồn: `stock/doctype/repost_item_valuation/repost_item_valuation.json`.

| fieldname | cột erp2 | kiểu | bắt buộc | mặc định | điều kiện hiện | lưu/tính | đợt | ghi chú |
|---|---|---|---|---|---|---|---|---|
| `item_code` | `itemCode` | Link(Item) | có nếu eval:doc.based_on=='Item and Warehouse' |  | eval:doc.based_on=='Item and Warehouse' | lưu | K1 | bắt buộc khi based_on = Item and Warehouse |
| `warehouse` | `warehouse` | Link(Warehouse) | có nếu eval:doc.based_on=='Item and Warehouse' |  | eval:doc.based_on=='Item and Warehouse' | lưu | K1 |  |
| `posting_date` | `postingDate` | Date | có |  |  | lưu | K1 | điểm bắt đầu tính lại |
| `posting_time` | `postingTime` | Time |  |  |  | lưu | K1 |  |
| `status` | `status` | Select(Queued
In Progress
Completed
Skipped
Failed
Cancelled) |  | Queued |  | lưu | K1 | Queued, In Progress, Completed, Skipped, Failed, Cancelled |
| `amended_from` | — | Link(Repost Item Valuation) |  |  |  | — | — | app không "sửa lại" một lệnh tính lại; muốn chạy lại thì bấm Restart |
| `error_log` | `errorLog` | Long Text |  |  |  | lưu | K1 |  |
| `company` | — | Link(Company) |  |  |  | — | — | một công ty |
| `voucher_type` | `voucherType` | Link(DocType) | có nếu eval:doc.based_on=='Transaction' |  | eval:doc.based_on=='Transaction' | lưu | K1 | bắt buộc khi based_on = Transaction |
| `voucher_no` | `voucherNo` | Dynamic Link(voucher_type) | có nếu eval:doc.based_on=='Transaction' |  | eval:doc.based_on=='Transaction' | lưu | K1 |  |
| `based_on` | `basedOn` | Select(Transaction
Item and Warehouse) | có | Transaction |  | lưu | K1 |  |
| `allow_negative_stock` | `allowNegativeStock` | Check |  | 1 |  | lưu | K1 |  |
| `via_landed_cost_voucher` | `viaLandedCostVoucher` | Check |  | 0 |  | lưu | K4 | Landed Cost Voucher ở K4 |
| `allow_zero_rate` | `allowZeroRate` | Check |  | 0 |  | lưu | K1 |  |
| `items_to_be_repost` | — | Code |  |  |  | — | — | ERPNext giữ danh sách trong cột JSON ẩn; app giữ con trỏ (mục 4.1) |
| `current_index` | — | Int |  |  |  | — | — | thay bằng con trỏ `cursorItemCode`, `cursorWarehouse`, `cursorPostingDatetime`, `cursorSeq` |
| `gl_reposting_index` | `glRepostingIndex` | Int |  | 0 |  | lưu | K1 | số chứng từ đã ghi lại bút toán; để chạy tiếp sau khi dừng |
| `total_reposting_count` | `totalRepostingCount` | Int |  |  |  | lưu | K1 |  |
| `recreate_stock_ledgers` | `recreateStockLedgers` | Check |  | 0 | eval:doc.based_on == "Transaction" | lưu | K3 | xoá và dựng lại dòng sổ từ chứng từ (nút trên màn Tính lại); thuộc nhóm công cụ sửa sai, K3 |
| `reposting_reference` | `repostingReference` | Data |  |  | repost_only_accounting_ledgers | lưu | K1 | trỏ lệnh sổ kho đi trước của lệnh chỉ ghi lại bút toán |
| `repost_only_accounting_ledgers` | `repostOnlyAccountingLedgers` | Check |  | 0 | eval:doc.based_on === "Transaction" | lưu | K1 |  |
| `total_vouchers` | `totalVouchers` | Int |  |  |  | lưu | K1 |  |
| `vouchers_posted` | `vouchersPosted` | Int |  |  |  | lưu | K1 |  |
| `reposting_data_file` | — | Attach |  |  |  | — | — | ERPNext cất tiến độ vào file đính kèm; app cất ở con trỏ trên chính dòng |
| `recalculate_valuation_rate` | `recalculateValuationRate` | Check |  | 0 |  | lưu | K4 | tính lại đơn giá nhập từ Phiếu nhận hàng/hoá đơn mua; K1 chỉ có phiếu kho |

### Stock Closing Entry (Phiếu khoá sổ kho)

Bảng erp2 đề xuất: `stockClosingEntries`. Nguồn: `stock/doctype/stock_closing_entry/stock_closing_entry.json`.

| fieldname | cột erp2 | kiểu | bắt buộc | mặc định | điều kiện hiện | lưu/tính | đợt | ghi chú |
|---|---|---|---|---|---|---|---|---|
| `naming_series` | `namingSeries` | Select(CBAL-.#####) |  |  |  | lưu | K1 | theo khung đánh số của app (numbering.md); mẫu mặc định `CBAL-.#####` |
| `company` | — | Link(Company) | có |  |  | — | — | một công ty |
| `status` | `status` | Select(Draft
Queued
In Progress
Completed
Outdated
Failed
Cancelled) |  | Draft |  | lưu | K1 | Draft, Queued, In Progress, Completed, Outdated, Failed, Cancelled |
| `from_date` | `fromDate` | Date |  |  |  | lưu | K1 | tính từ phiếu trước (stock_closing_entry.py 145) |
| `to_date` | `toDate` | Date | có |  |  | lưu | K1 | không được ở tương lai |
| `amended_from` | — | Link(Stock Closing Entry) |  |  |  | — | — | theo khung chung Huỷ và Sửa lại |

### Stock Closing Balance (Số dư chốt)

Bảng erp2 đề xuất: `stockClosingBalances`. Nguồn: `stock/doctype/stock_closing_balance/stock_closing_balance.json`.

| fieldname | cột erp2 | kiểu | bắt buộc | mặc định | điều kiện hiện | lưu/tính | đợt | ghi chú |
|---|---|---|---|---|---|---|---|---|
| `item_code` | `itemCode` | Link(Item) |  |  |  | lưu | K3 | bảng và phần tính ở K3 (xem D6); K1 chỉ có phiếu khoá và chặn ghi |
| `warehouse` | `warehouse` | Link(Warehouse) |  |  |  | lưu | K3 |  |
| `posting_date` | `postingDate` | Date |  |  |  | lưu | K3 |  |
| `posting_time` | `postingTime` | Time |  |  |  | lưu | K3 |  |
| `posting_datetime` | `postingDatetime` | Datetime |  |  |  | lưu | K3 |  |
| `actual_qty` | `actualQty` | Float |  |  |  | lưu | K3 |  |
| `valuation_rate` | `valuationRate` | Currency |  |  |  | lưu | K3 |  |
| `stock_value` | `stockValue` | Currency |  |  |  | lưu | K3 |  |
| `company` | — | Link(Company) |  |  |  | — | — | một công ty |
| `stock_uom` | `stockUom` | Link(UOM) |  |  |  | lưu | K3 |  |
| `stock_value_difference` | `stockValueDifference` | Currency |  |  |  | lưu | K3 |  |
| `item_name` | — | Data |  |  |  | — | — | tên đọc từ mặt hàng khi cần |
| `item_group` | `itemGroup` | Link(Item Group) |  |  |  | lưu | K3 |  |
| `stock_closing_entry` | `stockClosingEntry` | Link(Stock Closing Entry) |  |  |  | lưu | K3 |  |
| `inventory_dimension_key` | — | Small Text |  |  |  | — | — | chiều kho tự định nghĩa là K7 |
| `batch_no` | `batchNo` | Link(Batch) |  |  |  | lưu | K6 |  |
| `fifo_queue` | `fifoQueue` | Long Text |  |  |  | lưu | K3 |  |

### Warehouse Type (Loại kho)

Bảng erp2 đề xuất: `warehouseTypes`. Nguồn: `stock/doctype/warehouse_type/warehouse_type.json`.

| fieldname | cột erp2 | kiểu | bắt buộc | mặc định | điều kiện hiện | lưu/tính | đợt | ghi chú |
|---|---|---|---|---|---|---|---|---|
| `description` | `description` | Small Text |  |  |  | lưu | K1 | bảng danh mục mới `warehouseTypes` (tên + mô tả); ERPNext đặt tên theo lời nhắc (autoname Prompt); seed "Transit" |


Cột erp2 thêm so với ERPNext (không có trong JSON):

| Bảng | Cột | Vì sao |
|---|---|---|
| `stockLedgerEntries` | `seq` (bigint) | khoá sắp xếp trong một cặp mặt hàng - kho, thay cho `creation` (D5) |
| `stockLedgerEntries` | `createdAt` | sắp xếp giữa các cặp khác nhau cùng một chứng từ |
| `stockLedgerEntries` | `voucherNumber` | số chứng từ đọc được, như `glEntries.voucher_number` |
| `stockLedgerEntries` | `isProvisionalRate` | giá xuất tạm của phương pháp bình quân cuối kỳ, chờ chốt kỳ (8.5) |
| `stockLedgerEntries` | `valuationMethod` | đóng dấu phương pháp đã dùng cho dòng này, để đổi phương pháp sau này không hiểu sai dòng cũ (mục 8.5) |
| `stockBins` | `lastSeq` (bigint) | bộ đếm `seq`, tăng dưới khoá hàng |
| `repostItemValuations` | `cursorItemCode`, `cursorWarehouse`, `cursorPostingDatetime`, `cursorSeq` | con trỏ chạy tiếp, thay file dữ liệu của ERPNext |

## 3. Thuật toán ghi sổ kho

### 3.1 Thứ tự ghi một chứng từ

ERPNext: `make_sl_entries(sl_entries, allow_negative_stock, via_landed_cost_voucher)` (stock_ledger.py 232-308) chạy như sau.

1. Nếu chứng từ bị huỷ (`is_cancelled`): `validate_cancellation` (373-399) kiểm có dòng sổ nào đang chờ tính lại hay chứng từ sau phụ thuộc không; `set_as_cancel` (401) đặt cờ `is_cancelled` lên các dòng cũ; các dòng huỷ sinh ra với số lượng đảo dấu.
2. Mỗi dòng: `make_entry` (412) lưu một SLE (chưa có `qty_after_transaction`, `stock_value` vì chưa tính).
3. Với mỗi cặp (mặt hàng, kho) có dòng mới: `repost_current_voucher` (332-360) gọi `update_entries_after` (class ở 772) tính lại từ dòng trước đó đến hết cặp. Đây là bước tính giá.
4. Nếu có dòng sổ đứng sau chứng từ này (ghi lùi ngày): `update_qty_in_future_sle` (2770) dịch `qty_after_transaction` của các dòng sau bằng một lệnh SQL, tới dòng kiểm kê kế tiếp (`get_next_stock_reco` 2923); việc tính lại giá trị cho các dòng sau được giao cho `Repost Item Valuation` (mục 4).
5. Cập nhật Bin bằng `update_bin` (2353) sau mỗi cặp.

Thứ tự trong cặp là `(posting_datetime, creation)`. App đặt `(postingDatetime, seq)` (D5).

Cách app ghép vào `PostingService` (xem D1): chứng từ kho khai `useStepHandler(type, handler)`; handler chạy bước 1-5 rồi gọi `postingInUse().post(...)` để sinh `glEntries`. Khi huỷ, handler đảo bút toán trước, sau đó đảo sổ kho. Mọi thứ trong một transaction (architecture.md: một hành động nghiệp vụ = một transaction).

### 3.2 Chuyển kho và `dependant_sle_voucher_detail_no`

Phiếu chuyển kho sinh hai chân: chân xuất (kho nguồn, `actual_qty` âm) rồi chân nhập (kho đích, dương), cùng `voucher_detail_no`. Chân nhập lấy đơn giá từ chân xuất: khi tính lại, nếu chân xuất đổi giá vốn thì chân nhập phải tính lại theo. ERPNext ghi dấu bằng `dependant_sle_voucher_detail_no` ở chân xuất và `include_dependant_sle_in_reposting` (1045) kéo chân phụ thuộc vào cùng lượt tính lại (`get_sle_to_repost` 1016, `process_sle_against_current_timestamp` 1186). `recalculate_rate` = 1 đánh dấu dòng cần tính lại đơn giá nhập từ chân xuất (dùng ở phiếu chuyển).

Hệ quả cho app: một lượt tính lại một cặp mặt hàng - kho có thể phát hiện giá đổi ở kho đích và phải tạo lệnh tính lại tiếp cho cặp kia. ERPNext làm bằng danh sách `items_to_be_repost` mở rộng dần; app làm bằng cách: khi chân xuất đổi giá, thêm (mặt hàng, kho đích, từ thời điểm đó) vào hàng đợi lệnh tính lại (không mở rộng danh sách trong một lệnh). Mỗi lệnh chỉ xử lý MỘT cặp, nên khoá và chunk (mục 4.2) đơn giản.

### 3.3 Bình quân di động (Moving Average)

Chạy trong `process_sle` (1261-1456) với `get_moving_average_values` (2131-2168):

- Dòng nhập (qty > 0): `stock_value = trước + qty x incoming_rate` (ERPNext làm tròn theo độ chính xác tiền), `valuation_rate = stock_value / qty_sau`.
- Dòng xuất (qty < 0): giá vốn xuất là `valuation_rate` hiện hành; `stock_value_difference = qty x valuation_rate`.
- Tồn về 0: `valuation_rate` giữ lại giá cũ; `stock_value` làm tròn về 0 (hàm `round_off_if_near_zero`, valuation.py 269).
- Tồn âm (khi cho phép): giá vốn lấy từ dòng nhập trước hoặc giá mặt hàng (`get_valuation_rate` 2625, đường dự phòng: giá mua gần nhất rồi `valuation_rate` của mặt hàng rồi `standardPrice`).

`stock_queue` để NULL cho phương pháp này.

### 3.4 FIFO và LIFO: hàng đợi nằm ở đâu

Lớp `FIFOValuation` (valuation.py 55-160) và `LIFOValuation` (163-266) giữ hàng đợi `[[số lượng, đơn giá], ...]`. Hàng đợi KHÔNG ở bảng riêng: nó là cột JSON `stock_queue` của mỗi SLE, sao chép từ dòng trước rồi sửa (`update_queue_values` 2170-2219). Xuất lấy từ đầu hàng đợi (FIFO) hay cuối (LIFO) và `stock_value_difference` = tổng giá các lô lấy ra. `Stock Closing Balance.fifo_queue` là bản chụp của hàng đợi tại ngày khoá.

Hệ quả hiệu năng: một dòng sổ FIFO mang theo cả hàng đợi, dòng dài khi có nhiều lô giá khác nhau. App giữ cách này (đơn giản, tính lại tuần tự) nhưng chỉ ghi cột khi phương pháp là FIFO/LIFO, và đo kích thước (nhiều lô hàng nghìn phần tử sẽ làm bảng phình).

### 3.5 Tồn âm

- Cổng: `is_negative_stock_allowed` (3109) cho phép khi Stock Settings `allow_negative_stock` HOẶC mặt hàng `allow_negative_stock`.
- `validate_negative_stock` (1660) chạy trong vòng tính lại, gom lỗi vào `exceptions`, `raise_exceptions` (2306) ném `NegativeStockError` một lần kèm danh sách. Nghĩa là thông báo lỗi liệt kê MỌI chỗ âm của chứng từ, không dừng ở chỗ đầu.
- Ghi lùi ngày: `validate_negative_qty_in_future_sle` (2966) với `get_future_sle_with_negative_qty` (3041) chặn việc chèn dòng làm các dòng đứng sau âm.

### 3.6 Ghi lùi ngày

Ba tầng (xem 3.1 bước 4): dịch số lượng bằng SQL (nhanh, đồng bộ trong transaction), kiểm âm kho tương lai (đồng bộ), tính lại giá trị (bất đồng bộ qua lệnh tính lại). `future_sle_exists` (stock_controller.py 816) và `repost_required_for_queue` (691) quyết định có tạo lệnh tính lại không: có dòng sổ sau thời điểm của chứng từ, hoặc phương pháp có hàng đợi và chứng từ đổi hàng đợi. `repost_future_sle_and_gle` (stock_ledger_service.py 219-258) tạo lệnh theo `based_on` = Transaction hay Item and Warehouse.

Người ghi lùi ngày bị chặn bởi `validate_with_last_transaction_posting_time` (stock_ledger_entry.py 423) trừ khi có vai trò `role_allowed_to_create_edit_back_dated_transactions`.

## 4. Tính lại giá vốn (Repost Item Valuation)

### 4.1 Cách ERPNext chạy

`on_submit` (repost_item_valuation.py 373) đưa lệnh vào hàng đợi; `deduplicate_similar_repost` (443) đánh dấu các lệnh Queued cùng đối tượng đến sau là Skipped. Việc nền lấy lệnh, `repost` (667-754):

1. `repost_sl_entries` (763): gọi `repost_future_sle` (stock_ledger.py 432-496) cho từng mặt hàng - kho; tiến độ ghi vào file đính kèm và `current_index`.
2. `repost_gl_entries` (792): gọi `repost_gle_for_stock_vouchers` (accounts/utils.py 1702-1751): dựng lại bút toán từ sổ kho, so với bút toán đang có (`compare_existing_and_expected_gle` 1878) và chỉ ghi lại phần khác; chạy theo cụm chứng từ có `gl_reposting_index`.
3. Lỗi tạm (deadlock, hết thời gian): xếp lại hàng; lỗi khác: Failed, báo vai trò `notify_reposting_error_to_role`.
4. Khung giờ (`in_configured_timeslot` 1024-1104) giới hạn giờ chạy theo Stock Reposting Settings.

Lệnh không được chạy trước kỳ đã đóng: `validate_period_closing_voucher` (197) chặn trước Period Closing Voucher, kỳ kế toán, hay Stock Closing Balance mới nhất.

Con trỏ app (thay file dữ liệu): `(cursorItemCode, cursorWarehouse, cursorPostingDatetime, cursorSeq)` + `glRepostingIndex`. Việc nền idempotent: chạy lại sau khi chết giữa chừng thì đọc con trỏ và tiếp tục.

### 4.2 Cách app chạy

- Một lệnh = một cặp (mặt hàng, kho) hoặc một chứng từ (`based_on`). Lệnh theo chứng từ được tách thành lệnh theo cặp khi chạy.
- Tính lại theo cụm 1000-2000 dòng sổ, keyset theo `(postingDatetime, seq)`, COMMIT giữa các cụm, nhường event loop. Mỗi cụm khoá `stockBins` của cặp đó (4.3 dưới đây), không giữ khoá giữa các cụm: khi có ghi mới chen vào, nó tạo lệnh tính lại mới, lệnh cũ sẽ gặp dòng mới ở lượt sau.
- Việc nền qua `@nocobase/jobs` (architecture.md), không `setInterval`. Khoá nằm trong DB.
- Ghi lại bút toán là bước riêng sau bước sổ kho, theo cụm khoảng 100 chứng từ.

### 4.3 Khoá khi hai tiến trình ghi cùng một cặp

ERPNext khoá hàng SLE trước đó bằng `for_update` (`get_previous_sle_of_current_voucher` 2418). App khoá hàng `stockBins` của cặp: chèn hàng với `ON CONFLICT DO NOTHING` rồi `SELECT ... FOR UPDATE`, theo thứ tự khoá sắp xếp của các cặp trong một chứng từ (như `lockEntries` ở `server/process/progress.ts`) để tránh deadlock. `stockBins.lastSeq` tăng dưới khoá, nên `seq` là dãy tăng không lệch đồng hồ giữa các tiến trình. SQLite (chạy thử): không có khoá hàng, như `lockEntries` hiện tại.

Chứng từ có 200 dòng thì khoá tối đa 200 hàng bin, theo thứ tự cố định; đo trước khi chốt giới hạn số dòng.

## 5. Bút toán kế toán của kho

`BaseStockGLComposer.compose` (base_stock_gl_composer.py 27-164), cho mỗi dòng sổ của chứng từ:

- Nợ tài khoản kho của kho = `stock_value_difference` (dương khi nhập). Có tài khoản đối ứng (`item_row.expense_account` hoặc `stock_adjustment_account` của công ty) cùng số tiền. Âm thì đảo bên.
- Chuyển kho giữa hai kho khác tài khoản: Nợ kho đích, Có kho nguồn; phần lệch làm tròn (internal transfer) vào tài khoản chênh lệch làm tròn.
- `check_expense_account` (262): không cho tài khoản đối ứng là kiểu "Stock" với dòng bút toán thường (tránh Nợ/Có cùng một loại tài khoản kho).
- Phiếu kho thêm chi phí bổ sung: `StockEntryGLComposer` thêm Nợ tài khoản kho / Có `expense_account` của dòng chi phí bổ sung (landed cost nhỏ).
- Kiểm kê: `StockReconciliationGLComposer` dùng `expense_account` và `cost_center` của phiếu làm bên đối ứng.

Chỉ sinh bút toán khi công ty bật kho liên tục (`enable_perpetual_inventory`, stock_controller.py 190-209, `make_gl_entries`); tắt thì sổ kho vẫn ghi nhưng không có bút toán.

Cách ghép vào app: `accounting.build` của loại chứng từ đọc các dòng SLE của chứng từ (như `get_stock_ledger_details`), không tự tính lại giá trị. Số liệu duy nhất = `stockValueDifference` của sổ kho.

## 6. Tài khoản kho theo kho / nhóm kho / công ty

`get_warehouse_account_map` (stock/__init__.py 19) và `get_warehouse_account` (67) tìm theo thứ tự:

1. `account` của chính kho.
2. Kho tổ tiên gần nhất có `account` (đi lên bằng `lft`/`rgt`; app đã có hai cột này).
3. `default_inventory_account` của công ty.
4. Tài khoản kiểu "Stock" duy nhất của công ty, nếu chỉ có một.
5. Không tìm thấy: báo lỗi.

Nếu công ty bật `enable_item_wise_inventory_account`, tài khoản kho lấy theo mặt hàng: dòng mặc định của mặt hàng, rồi của nhóm hàng, rồi của thương hiệu (`get_item_wise_inventory_account_map`, stock_controller.py 1068). Với TT99/TT133 điều này quan trọng: hàng hoá rơi vào 152/153/155/156 theo loại, không theo kho. Cần cột `defaultInventoryAccount` ở `itemDefaultRows` và `itemGroupDefaultRows` (D2). Thương hiệu: app không có, bỏ bước này.

TT99/TT133: biểu đồ tài khoản trong `server/accounting/charts/` đã có 151-158 (kiểu Stock) và 632; `defaults.json` của TT99 đã đặt `default_inventory_account` = 156 và `stock_adjustment_account` = 632.

## 7. Đóng băng và khoá sổ kho

| Cơ chế | ERPNext | Đợt |
|---|---|---|
| Ngày đóng băng | `check_stock_frozen_date` (stock_ledger_entry.py 488-510): chặn ghi trước `stock_frozen_upto` (và `stock_frozen_upto_days` ngày gần nhất), trừ vai trò `stock_auth_role` | K1 |
| Ghi lùi ngày | `validate_with_last_transaction_posting_time` (423): chặn ghi trước dòng sổ gần nhất của cặp, trừ vai trò `role_allowed_to_create_edit_back_dated_transactions` | K1 |
| Khoá theo Stock Closing Entry | `validate_stock_frozen_by_closing_entry` (stock_ledger.py 185-209): nếu đã có Period Closing Voucher, chặn ghi vào hoặc trước ngày của phiếu khoá sổ kho Completed mới nhất | K1 |
| Đánh dấu lỗi thời | `mark_stock_closing_outdated` (211-229): ghi vào kỳ đã có phiếu khoá thì phiếu chuyển Outdated | K1 |
| Chờ tính lại chặn khoá | `check_pending_reposting` (utils.py 722): có lệnh tính lại Queued/In Progress trước ngày thì không cho khoá | K1 |
| Tính số dư chốt | `Stock Closing Entry.on_submit` dựng `Stock Closing Balance` từng cặp (stock_closing_entry.py 29-99, 136-270) | K3 (D6) |

`validate_frozen_date`/`assertBooksOpen` của kế toán (`server/accounting/period-closing.ts`) không thay được: kho có ngày đóng băng riêng, cùng bản chất, đặt ở Stock Settings.

## 8. Ghép vào app

### 8.1 Bảng mới và chỉ mục

`stockLedgerEntries`, `stockBins`, `repostItemValuations`, `stockClosingEntries`, `warehouseTypes`; K3: `stockClosingBalances`. Chỉ mục sổ kho (tham chiếu stock_ledger_entry.py 471-485):

- `(itemCode, warehouse, postingDatetime, seq)` — tra dòng trước/sau của một cặp, là truy vấn nóng nhất; trên PostgreSQL thêm bản có điều kiện `WHERE is_cancelled = false`.
- `(voucherType, voucherNo)` — đọc/đảo dòng của một chứng từ.
- `(postingDatetime, createdAt)` — duyệt toàn cục theo thời gian, cho báo cáo K3.

Mọi `orderBy` ghi tên bảng; mọi danh sách phân trang keyset (architecture.md).

### 8.2 Khoá và đồng thời

Xem 4.3. Hai tiến trình ghi hai cặp khác nhau không chờ nhau. Hai tiến trình ghi cùng cặp tuần tự theo khoá hàng bin.

### 8.3 Hiệu năng với hàng triệu dòng sổ

- Tìm dòng trước: truy vấn chỉ mục `LIMIT 1` giảm dần, độ phức tạp không đổi theo số dòng.
- Dịch số lượng ghi lùi: một `UPDATE` giới hạn một cặp, tới dòng kiểm kê kế tiếp.
- Đọc chỉ các cột cần, không `select *`; số truy vấn của một chứng từ không tăng theo số dòng lịch sử (mọi cặp lấy một lần bằng `IN` rồi nhóm trong bộ nhớ).
- `stockQueue` NULL cho bình quân di động.
- Tính lại theo cụm có con trỏ, không giữ transaction dài.

### 8.4 Độ chính xác

App đang lưu số lượng và tiền là `float` (như `glEntries`). Giá trị kho nhân số lượng lẻ với đơn giá nhiều chữ số; sai số tích luỹ qua nhiều dòng. Làm theo `float_precision` trong `server/settings/erp-settings.ts`: làm tròn mỗi `stockValue`, `stockValueDifference` theo độ chính xác tiền trước khi lưu (như ERPNext `flt(..., precision)`), và đơn giá theo độ chính xác giá. Không đổi kiểu cột ở K1.

### 8.5 Phương pháp giá vốn: theo từng mặt hàng, và chỗ cho phương pháp mới

Luật (điều phối đã kiểm nguyên văn): TT99 (Công báo 1565+1566, tr. 93-94, mục 9) và TT133 (Công báo 1099+1100, tr. 62-63, khoản 8) cho chọn phương pháp tính giá xuất kho THEO TỪNG MẶT HÀNG và áp dụng nhất quán giữa các kỳ; bình quân gia quyền tính theo từng kỳ hoặc sau từng lô nhập. Hệ quả cho thiết kế:

1. Phương pháp đặt trên từng mặt hàng. ERPNext đã có `Item.valuation_method`; thứ tự tra là mặt hàng, rồi công ty, rồi Stock Settings (`get_valuation_method`, utils.py 524). Mặc định ở Stock Settings và Công ty đã đủ nên K1 giữ nguyên thứ tự.
2. "Nhất quán giữa các kỳ": đổi phương pháp của mặt hàng đã có dòng sổ bị chặn (như ERPNext chặn đổi ở Stock Settings, `cant_change_valuation_method` 175); nếu luật cho đổi vào đầu kỳ mới thì cho đổi bằng một lệnh "đổi phương pháp từ ngày X" (đầu kỳ), chờ KL.
3. `valuationMethod` là chuỗi, không phải enum ở cơ sở dữ liệu. Mỗi dòng sổ ghi dấu phương pháp đã dùng.
4. Giao diện `ValuationStrategy` theo tên phương pháp: `readState(dòng trước)`, `applyEntry(dòng)`, `writeState()` (ra `stockQueue`, JSON do chiến lược quy định). K1 làm `FIFO`, `Moving Average` (= bình quân sau mỗi lần nhập), `LIFO` (ERPNext có; TT99/TT133 chưa nêu LIFO ở mục này, chờ KL xác nhận có giữ không) và `Weighted Average (Period)` (dưới đây). Giá đích danh (cần lô, K6), giá bán lẻ và chi phí chuẩn (chỉ TT99; ERPNext có Standard Cost: `process_standard_cost`, stock_ledger.py 100-183) chưa làm, nhưng cùng giao diện nên thêm sau không đổi bảng.

#### Bình quân gia quyền cuối kỳ (`Weighted Average (Period)`): đề xuất cơ chế

ERPNext KHÔNG có phương pháp này (chỉ bình quân di động). Đề xuất xây trên chính cơ chế tính lại của k1 mục 4, không thêm đường tính mới:

- Trong kỳ: dòng nhập ghi bình thường; dòng xuất ghi theo giá tạm = đơn giá bình quân hiện hành của cặp (cùng cách tính của Moving Average, 3.3), cột `isProvisionalRate` = true. Sổ kho và bút toán trong kỳ dùng giá tạm nên báo cáo giữa kỳ vẫn chạy được.
- Chốt kỳ: một lệnh "Chốt giá bình quân kỳ" (cho một kỳ: mặc định tháng, theo kỳ kế toán của công ty) chạy theo cặp (mặt hàng, kho). Với mỗi cặp: `đơn giá kỳ = (giá trị tồn đầu kỳ + tổng giá trị nhập trong kỳ) / (số lượng tồn đầu kỳ + tổng số lượng nhập trong kỳ)`. Mọi dòng xuất trong kỳ được tính lại `outgoingRate = đơn giá kỳ`, `stockValueDifference = qty x đơn giá kỳ`, rồi chạy lại `stockValue` và `valuationRate` từ đầu kỳ đến cuối kỳ; cột `isProvisionalRate` = false. Giá trị tồn cuối kỳ = tồn đầu + nhập - xuất theo đơn giá kỳ, nên giữ đúng đẳng thức giá trị.
- Ghi lại bút toán: lệnh tính lại bước hai (`repostGlEntries`, 4.1) chạy `compare_existing_and_expected_gle` và chỉ ghi phần lệch; kết quả là các bút toán điều chỉnh giá vốn (Nợ/Có 632 và tài khoản kho). Chứng từ kỳ đã có bút toán được ghi lại, không tạo chứng từ điều chỉnh riêng.
- Vì sao qua Repost Item Valuation: nó đã có con trỏ chạy tiếp, khoá hàng bin, dedup và chặn trước kỳ đã khoá. Lệnh chốt kỳ là một lý do mới (`reason` = Period Average) của lệnh tính lại, bắt đầu từ ngày đầu kỳ.
- Chuyển kho trong kỳ: chân xuất ở giá tạm, chân nhập lấy theo chân xuất. Khi chốt kỳ, giá chân xuất đổi thì chân nhập kho đích đổi theo (3.2) và kho đích có thể thuộc kỳ khác; xử lý bằng lệnh tính lại cho kho đích. Điều chỉnh vòng giữa hai kho cùng mặt hàng dùng cùng một đơn giá kỳ nếu bình quân tính theo mặt hàng chung các kho (xem câu hỏi dưới đây), nên cần quyết định trước.
- Sau khi chốt kỳ: kỳ đó bị khoá bằng Stock Closing Entry (mục 7); ghi lùi vào kỳ đã chốt bị chặn như mọi kỳ đã khoá.
- Số bản ghi mới: bảng `stockValuationPeriods` (kỳ, trạng thái Open/Closing/Closed, người chốt, thời điểm) để theo dõi kỳ nào đã chốt và để việc chốt chạy lại được (idempotent); cột `isProvisionalRate` ở `stockLedgerEntries`.

Câu hỏi mở cho điều phối/KL: (a) bình quân tính riêng từng kho (như ERPNext) hay chung mặt hàng các kho? Luật nói "từng mặt hàng" nhưng không nói theo kho. (b) kỳ chốt: tháng hay quý theo công ty? (c) cho đổi phương pháp ở đầu kỳ mới không?

## 9. Quyết định cần điều phối viên duyệt

| Mã | Nội dung | Đề xuất |
|---|---|---|
| D1 | Chứng từ kho ghi sổ ra sao trong `PostingService` | dùng `useStepHandler(type, handler)` sẵn có (không sửa `posting.ts`): handler ghi SLE + Bin rồi gọi `post`; huỷ thì đảo GL trước rồi SLE. Cách khác: thêm hook `beforePost` vào `PostingGate` |
| D2 | Tài khoản kho theo mặt hàng | làm cả hai: theo kho (mặc định) và theo mặt hàng (`enableItemWiseInventoryAccount`), thêm cột `defaultInventoryAccount` ở dòng mặc định mặt hàng và nhóm hàng |
| D3 | `isStockItem` trên mặt hàng | thêm cột mới; mặc định bằng `itemType = goods`. Lý do: có hàng hoá không theo dõi kho (dịch vụ đi kèm, hàng mua tiêu thẳng chi phí) |
| D4 | Phương pháp giá vốn | đặt theo từng mặt hàng (mặc định ở công ty và Stock Settings). K1 làm FIFO, Moving Average, LIFO (chờ KL xác nhận giữ), và thêm `Weighted Average (Period)` (bình quân gia quyền cuối kỳ, 8.5). Giá đích danh, giá bán lẻ, chi phí chuẩn: chừa chỗ (giao diện `ValuationStrategy`), chưa làm |
| D9 | Chốt giá bình quân kỳ | giá tạm trong kỳ, cuối kỳ tính lại giá xuất và ghi lại sổ kho + bút toán qua Repost Item Valuation (lý do mới Period Average); thêm bảng `stockValuationPeriods` và cột `isProvisionalRate`; câu hỏi mở ở 8.5 |
| D5 | Khoá sắp xếp | `seq` theo cặp (tăng dưới khoá hàng bin) thay `creation`, tránh lệch đồng hồ giữa tiến trình |
| D6 | Stock Closing Balance | K1 chỉ có phiếu khoá và chặn ghi; bảng số dư chốt và bộ sinh để K3 (đi cùng báo cáo số dư) |
| D7 | Đóng gói lại (Repack) | không ở K2; đề xuất K7 hoặc phân hệ sản xuất, xem k2 |
| D8 | Khoá hàng bin theo thứ tự khoá | như 4.3; giới hạn số dòng một chứng từ chờ đo |

## 10. Quyết định của điều phối (15/12/2026)

| Mã | Quyết định |
|---|---|
| D1 | Theo đề xuất: dùng `useStepHandler`, không sửa `posting.ts`. |
| D2 | Theo đề xuất: tra tài khoản theo kho, và theo mặt hàng khi công ty bật cờ, thêm cột `defaultInventoryAccount`. Mặc định theo chế độ: hàng hoá 156, nguyên vật liệu 152, công cụ dụng cụ 153, thành phẩm 155 (TT133 dùng số hiệu của hệ thống TT133). Danh sách cuối chốt sau khi KL đối chiếu xong tài khoản. |
| D3 | Theo đề xuất. |
| D4 | **Bỏ LIFO.** Mục phương pháp của TT99 (Công báo 1565+1566, tr. 93–94, mục 9) và TT133 (Công báo 1099+1100, tr. 62–63, khoản 8) không có LIFO; phần mềm không cho chọn cách luật không liệt kê. Làm FIFO, bình quân gia quyền sau mỗi lần nhập (Moving Average) và bình quân gia quyền cuối kỳ. Xem 10b: chủ dự án đã quyết làm đủ mọi cách Thông tư liệt kê. |
| D5–D8 | Theo đề xuất. |
| D9 (a) | Bình quân cuối kỳ tính **chung mọi kho của công ty cho từng mặt hàng**. Hai lý do. Luật nói "giá trị trung bình của từng mặt hàng". Và cách này làm chuyển kho trong kỳ không đổi giá trị, nên không phải tính lại theo vòng giữa các kho. Bình quân di động vẫn tính theo cặp mặt hàng và kho, như ERPNext. |
| D9 (b) | Kỳ chốt là **tháng**, theo kỳ kế toán của công ty. |
| D9 (c) | Chỉ cho đổi phương pháp của một mặt hàng **từ ngày đầu một năm tài chính mới**, qua lệnh "đổi phương pháp từ ngày", có ghi nhật ký. Luật: "phải được áp dụng nhất quán giữa các kỳ kế toán, trừ khi có sự thay đổi chính sách kế toán" (TT99, mục 9). |

### 10b. Phương pháp tính giá: làm đủ theo Thông tư (chủ dự án 15/12/2026: "làm đầy đủ theo thông tư chứ")

Sửa D4. Danh sách phương pháp được chọn **đi theo chế độ kế toán của công ty**. Phần mềm không cho chọn cách mà Thông tư
của chế độ đó không liệt kê, và phải có đủ mọi cách Thông tư liệt kê.

| Phương pháp | TT133 (Công báo 1099+1100, tr. 62–63, khoản 8) | TT99 (Công báo 1565+1566, tr. 93–94, mục 9) | ERPNext | Đợt |
|---|---|---|---|---|
| a) Giá đích danh | có | có | không | K1b, ngay sau K2, làm cùng lô hàng (đưa phần lô của K6 lên trước). Xuất kho phải chỉ ra lô nhập; giá xuất = giá thực tế của lô đó. |
| b) Bình quân gia quyền, sau từng lô nhập | có | có | Moving Average | K1 |
| b) Bình quân gia quyền, theo kỳ | có | có | không | K1 (mục 8.5, 10) |
| c) Nhập trước, xuất trước | có | có | FIFO | K1 |
| d) Giá bán lẻ | có, chỉ cho hàng hoá (Điều 28 Tài khoản 156, khoản 1: "Một số đơn vị có đặc thù (ví dụ như các đơn vị kinh doanh siêu thị hoặc tương tự) có thể áp dụng … phương pháp giá bán lẻ") | có | không | K1. Giá xuất = giá bán trừ lợi nhuận biên theo tỷ lệ phần trăm hợp lý. Mỗi bộ phận bán lẻ có một tỷ lệ bình quân riêng. Cần thiết kế riêng: tỷ lệ đặt ở đâu (nhóm hàng hoặc bộ phận), giá bán lấy từ bảng giá nào. |
| đ) Chi phí chuẩn | không | có | Standard Cost (doctype Item Standard Cost: mặt hàng, công ty, `standard_rate`, `effective_date`, phiếu đánh giá lại) | K1, theo ERPNext (`process_standard_cost`, stock_ledger.py 100–183) |
| LIFO | không | không | có | Không làm |

Mỗi cách chép nguyên văn vào `storage/ui-workflow/kho/luat/cach-tinh-gia.md` (phiên KL). Trước khi code, điều phối soát lại
từng câu, nhất là d) và đ): công thức, ai đặt tỷ lệ, khi nào xem lại chi phí chuẩn.

### 10c. Phương pháp kế toán hàng tồn kho của công ty (điều phối đã đọc nguyên văn, 15/12/2026)

- **TT133**, Điều 22 khoản 12, Công báo 1099+1100, tr. 64–65: "Trong một doanh nghiệp chỉ được áp dụng một trong hai phương pháp kế toán hàng tồn kho: Phương pháp kê khai thường xuyên hoặc phương pháp kiểm kê định kỳ … phải được thực hiện nhất quán trong niên độ kế toán."
  - Kiểm kê định kỳ: nhập trong kỳ ghi vào Tài khoản 611 "Mua hàng". Các tài khoản hàng tồn kho chỉ dùng ở đầu kỳ (kết chuyển số dư) và cuối kỳ (phản ánh tồn thực tế).
  - Giá xuất kho tính theo công thức: xuất = tồn đầu kỳ + nhập trong kỳ − tồn cuối kỳ.
  - Hệ thống tài khoản TT133 của app có 611 và 631.
- **TT99**, nguyên tắc kế toán hàng tồn kho khoản 13, Công báo 1565+1566, tr. 94–95. Có hai cách:
  - a) xác định hàng xuất "theo từng lần phát sinh";
  - b) xác định "trên cơ sở số lượng và giá trị hàng tồn kho cuối kỳ", theo cùng công thức trên.

  TT99 không gọi tên hai phương pháp này và không có Tài khoản 611, 631. Hệ thống tài khoản TT99 của app cũng không có hai tài khoản đó.
- **Hệ quả.** Công ty có ô "Phương pháp kế toán hàng tồn kho" gồm hai lựa chọn: kê khai thường xuyên (mặc định, là kho liên tục của ERPNext) và kiểm kê định kỳ (với TT99 là cách b).
  - Ô này chỉ đổi được từ đầu niên độ.
  - Kiểm kê định kỳ cần một đặc tả riêng: bút toán đầu kỳ và cuối kỳ của từng chế độ, sổ kho vẫn ghi số lượng hay không, báo cáo nào đổi.
  - Bút toán TT99 cách b chưa tìm được nguyên văn. Phải đọc các tài khoản 152 đến 156 của TT99 trước khi đặc tả.
- **Giá hạch toán** (TT133 Điều 24, tài khoản 152, điểm d, công thức hệ số chênh lệch). Phiên KL nêu nhưng chưa soát sâu. Đưa vào cùng đặc tả trên.
