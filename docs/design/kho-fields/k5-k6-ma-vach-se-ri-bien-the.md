# K5–K6: Mã vạch, số sê-ri, lô và hạn dùng, truy vết, biến thể mặt hàng

Đặc tả (chưa làm code). Nguồn ERPNext: nhánh develop, thư mục `apps/erpnext/erpnext` (viết tắt `E/`). Mọi chỗ ghi `file:dòng` là bằng chứng đã đọc. Luật Việt Nam đứng trên ERPNext (kho-plan.md). Phần Mua hàng đã có trong app; Bán hàng (phiếu giao hàng) chưa có, chỗ nối ghi "chỗ nối khi làm Bán hàng".

## Mục lục

1. Tóm tắt và cái đã có trong app
2. Luật (TT99/2025, TT133/2016, VAS 02)
3. Phần 1. Mã vạch mặt hàng
4. Phần 2. Số sê-ri và Serial and Batch Bundle
5. Phần 3. Lô và hạn dùng
6. Phần 4. Báo cáo truy vết
7. Phần 5. Biến thể mặt hàng
8. Nối vào từng chứng từ (phiếu kho, kiểm kê, nhận hàng, hoá đơn mua, trả hàng)
9. Công tắc tính năng và chỗ phải ẩn khi tắt
10. Quyền
11. Chỗ nối khi làm Bán hàng
12. Ngoài phạm vi
13. Câu cần điều phối chốt

Cột bảng trường: `fieldname ERPNext | cột erp2 | tên tiếng Việt | kiểu | bắt buộc | mặc định | ghi chú`.

## 1. Tóm tắt và cái đã có trong app

App đã có (K1c, `202612161700_stock_batches.ts`): bảng `batches` (`name`=số lô, `itemCode`, `unitCost`, `receiptVoucherType/No`; duy nhất `(itemCode,name)`), `stockBatchBins`, cờ `items.hasBatchNo`, cột `batchNo` ở `stockEntryItems`, `stockReconciliationItems`, `purchaseReceiptItems`, `purchaseInvoiceItems`; chỉ mục sổ kho `(itemCode,batchNo,postingDatetime,seq)`; `stockLedgerEntries` đã chừa cột `serialNo, batchNo, hasBatchNo, hasSerialNo, serialAndBatchBundle, autoCreatedSerialAndBatchBundle`; bảng `itemUoms` (đơn vị quy đổi) để mã vạch trỏ vào.

Chưa có: bảng mã vạch, bảng sê-ri, bundle, thuộc tính, cột hạn dùng trên lô, các cờ `hasSerialNo/hasExpiryDate/...` trên `items`, báo cáo truy vết.

Số trường theo phần (đếm theo các bảng trong file, kể cả trường ERPNext có mà ta không đưa vào): Mã vạch 9 (3 + 1 + 4 + 1 cài đặt); Sê-ri 85 (mặt hàng 4, Serial No 19, bundle 22, entry 20, dòng chứng từ 7, cài đặt 13); Lô và hạn dùng 20 (mặt hàng 5, bảng lô 15); Biến thể 27 (mặt hàng 5, thuộc tính 7, giá trị 2, bảng con 8, cài đặt 5); Truy vết: 4 báo cáo chính, không có trường lưu.

Nguyên tắc chung: giữ đúng tên trường ERPNext để đối chiếu; "một dòng sổ một lô" của K1c không đổi; sê-ri nằm trong bảng con của bundle, sổ kho chỉ giữ `serialAndBatchBundle`.

## 2. Luật

Đã đối chiếu nguyên văn trong `storage/legal-sources/`.

- Mã vạch, số sê-ri, hạn dùng: TT99, TT133, VAS 02, Luật Kế toán 2015 **luật không quy định** (tìm "sê-ri/seri", "hạn dùng", "mã vạch": không có trong phần kho; "số hiệu" chỉ nói về chứng từ và TSCĐ). Luật ghi nhãn hàng hoá nằm ngoài nguồn đã tải, chưa đối chiếu.
- Theo lô: TT133 khoản 8a (`tt133/tt133full.txt` 842–846) đích danh cần "nhận diện được chi tiết về giá nhập của từng lô hàng tồn kho"; 8b bình quân "sau từng lô hàng nhập về"; 8c FIFO "lô hàng nhập kho". TT99 khoản 9a (`tt99/congbao/59634-….txt` 3214–3218) đích danh cho mặt hàng "ít mặt hàng hoặc mặt hàng ổn định và nhận diện được"; 9b, 9c tương tự. VAS 02 đoạn 14 (`vas02/vas2-thuvienphapluat.txt` 54) cùng ý.
- Phương pháp phải dùng nhất quán giữa các kỳ (TT99 `59634` 3247–3249, trừ khi đổi chính sách kế toán). Hệ quả với giá trị theo sê-ri: xem câu chốt 2.
- TK 151: TT133 (981–982) "theo dõi chi tiết hàng mua đang đi đường theo từng chủng loại, từng lô hàng, từng hợp đồng kinh tế" (bắt buộc); TT99 TK151 (`59637-….txt` 41) "có thể theo dõi chi tiết … từng lô hàng" (không bắt buộc).
- Chi tiết kho: TT133 khoản 11 (899–900) theo "từng thứ, từng loại, quy cách … theo từng địa điểm quản lý". Thẻ kho (TT133 S08-DNN 14015–14043; TT99 S12-DN 372–392) mỗi thẻ một thứ "cùng nhãn hiệu, quy cách ở cùng một kho"; sổ chi tiết (TT99 S10-DN 314–340; TT133 S06-DNN) theo tài khoản, kho, mặt hàng. Không sổ nào yêu cầu cột lô, sê-ri, hạn dùng. Hệ quả: biến thể khác quy cách là mặt hàng riêng, thẻ kho riêng; mặt hàng mẫu không có tồn.
- Phiếu nhập kho 01-VT (TT133 11094; TT99 `59634` 327) có cột "tên, nhãn hiệu, quy cách, phẩm chất, mã số, đơn vị tính": không có cột lô/sê-ri bắt buộc.
- Biên bản kiểm kê (TT133 11228–11240; TT99 479–484) phân loại "Tốt 100% / Kém phẩm chất / Mất phẩm chất": là phẩm chất, không phải lô. Không thuộc phạm vi này.
- Hàng "bị hủy bỏ do hết hạn sử dụng, mất phẩm chất, hư hỏng": TT99 `59640-….txt` 1453–1456, hạch toán Nợ 229(2294)/632, Có 152/153/155/156; TT133 không có đoạn tương đương. Hệ quả: luật không cấm xuất lô hết hạn, còn dự phòng giảm giá do "hư hỏng, lỗi thời" (TT99 `59634` 3258). Vì vậy theo ERPNext: xuất lô hết hạn để huỷ vẫn được (xem 5.4).
- Chốt: không điều khoản nào bắt sổ theo lô/sê-ri/hạn dùng; chỉ đích danh và TK151 (TT133) ngầm cần nhận diện lô.

## 3. Phần 1. Mã vạch mặt hàng

Công tắc: `itemBarcodes`.

### 3.1 Item Barcode (bảng con của mặt hàng)

Bảng erp2 đề xuất: `itemBarcodes` (`id, documentId, sort, barcode, barcodeType, uom`). Nguồn: `E/stock/doctype/item_barcode/item_barcode.json`.

| fieldname | cột | Việt | kiểu | bắt buộc | mặc định | ghi chú |
|---|---|---|---|---|---|---|
| `barcode` | `barcode` | Mã vạch | văn bản | có | | duy nhất toàn bảng |
| `barcode_type` | `barcodeType` | Loại mã | chọn | không | rỗng | EAN, UPC-A, CODE-39, EAN-13, EAN-8, GS1, GTIN, GTIN-14, ISBN, ISBN-10, ISBN-13, ISSN, JAN, PZN, UPC |
| `uom` | `uom` | Đơn vị tính | liên kết đơn vị | không | rỗng | phải nằm trong `itemUoms` của mặt hàng |

Trên mặt hàng: `barcodes` (Mã vạch), bảng con trên. Không hiện khi mặt hàng là mẫu có biến thể? Giữ như ERPNext: bảng `barcodes` bị cấm sao chép sang biến thể (E/`stock/doctype/item_variant_settings/item_variant_settings.py` danh sách trường không hợp lệ).

Quy tắc kiểm (`E/stock/doctype/item/item.py`):
- 609–643: mã đã dùng ở mặt hàng khác → lỗi "Mã vạch {0} đã dùng ở mặt hàng {1}"; nếu có `barcode_type` thì kiểm số kiểm tra (EAN theo độ dài thành EAN-8 hoặc EAN-13, UPC-A thành UPC), sai → lỗi mã vạch không hợp lệ. Mã không khai loại thì không kiểm số.
- Mã trùng trong cùng một mặt hàng: lỗi (cùng đoạn).
- Mã vạch có đơn vị: khi quét, dòng chứng từ lấy đơn vị đó (`barcode_scanner.js` 473–480 `set_barcode_uom`).

### 3.2 Trường quét trên chứng từ

| fieldname | cột | Việt | kiểu | ghi chú |
|---|---|---|---|---|
| `scan_barcode` | (không lưu) | Quét mã | ô nhập | đầu chứng từ; bật/tắt bằng cài đặt `show_barcode_field` |
| `barcode` | `barcode` | Mã vạch | văn bản chỉ đọc | trên dòng; điền khi mặt hàng có đúng một mã (`E/stock/get_item_details.py` 826–831 `update_barcode_value`) |
| `has_item_scanned` | `hasItemScanned` | Đã quét | bit, chỉ đọc | dùng chọn dòng khi quét tiếp |
| `scan_mode` | `scanMode` | Chế độ quét | bit | chỉ ở kiểm kê: bật thì không nạp số lượng hiện có (`stock_reconciliation.js` 104–111: "Scan mode enabled, existing quantity will not be fetched.") |

Cài đặt (Cài đặt kho): `show_barcode_field` → `showBarcodeField` "Hiện ô quét mã vạch", mặc định 1 (`stock_settings.py` 116–129).

### 3.3 Luồng quét (`public/js/utils/barcode_scanner.js`)

1. Nhập hoặc quét mã vào ô `scan_barcode`, Enter (`process_scan` 49–107). Máy chủ `scan_barcode` (`E/stock/utils.py` 754–783) tìm theo thứ tự: mã vạch mặt hàng, số sê-ri, lô (`get_barcode_matches` 786–814, nhớ đệm 120 giây).
2. Trùng nhiều bản ghi → hộp chọn một (`select_scan_match` 127–172).
3. Mã là tên kho → đặt kho đang quét cho các dòng sau (576–634); không thêm dòng.
4. Mã là lô của mặt hàng có sê-ri → lỗi "quét số sê-ri thay vì lô" (utils.py 754–783).
5. Tìm dòng sẵn có cùng mặt hàng, đơn vị, kho, lô và `hasItemScanned` chưa bật (`get_row_to_modify_on_scan` 534–574); không có thì dùng dòng trống, rồi mới thêm dòng. Dòng đó +1 số lượng (hoặc hỏi số lượng với mặt hàng cần nhập, `set_item` 239–259, `prepare_item_for_scan` 261–292).
6. Quét sê-ri: thêm vào danh sách sê-ri của dòng, không cho trùng, không phân biệt hoa thường (`set_serial_no` 456–471, `is_duplicate_serial_no` 515–532: "Serial No {0} is already added").
7. Mã không khớp: "Không có mặt hàng với mã vạch {0}" (`get_item_details.py` 465–482).

Màn hình áp dụng: phiếu kho (kho đích cho nhập, kho nguồn cho xuất: `stock_entry.js` 1436–1441, 1593), kiểm kê (`stock_reconciliation.js` 10–13, đơn vị = đơn vị kho), phiếu nhận hàng và hoá đơn mua có nhập kho (`transaction.js` 41, 686–689). POS không có.

Báo cáo: không riêng; báo cáo mặt hàng có cột mã vạch ở phần biến thể (không bắt buộc).

## 4. Phần 2. Số sê-ri và Serial and Batch Bundle

Công tắc: `serialNumbers`.

### 4.1 Trường trên mặt hàng

| fieldname | cột | Việt | kiểu | bắt buộc | mặc định | ghi chú |
|---|---|---|---|---|---|---|
| `has_serial_no` | `hasSerialNo` | Có số sê-ri | bit | không | 0 | chỉ cho mặt hàng tồn kho (item.py 543–548); không đổi được sau khi có chứng từ nộp (1248–1291, `cant_change`) |
| `use_serial_no_wise_valuation` | `useSerialNoWiseValuation` | Tính giá theo từng sê-ri | bit | không | xem câu chốt 2 | item.py 1293–1334 |
| `warranty_period` | `warrantyPeriod` | Số ngày bảo hành | số nguyên | không | rỗng | dùng khi giao hàng (chỗ nối khi làm Bán hàng) |

### 4.2 Serial No (Số sê-ri)

Bảng erp2 đề xuất: `serialNos`. Nguồn: `E/stock/doctype/serial_no/serial_no.json`. Do hệ thống quản, người dùng không tạo tay kèm kho (`serial_no.py` 86–93), không sửa tay các trường `STOCK_MANAGED_FIELDS` (29–36, 98–107), không xoá khi đã có giao dịch (125–136).

| fieldname | cột | Việt | kiểu | bắt buộc | mặc định |
|---|---|---|---|---|---|
| `serial_no` | `name` | Số sê-ri | văn bản | có | |
| `item_code` | `itemCode` | Mặt hàng | liên kết | có | |
| `item_name` | `itemName` | Tên mặt hàng | chỉ đọc | | |
| `description` | `description` | Mô tả | văn bản | | |
| `item_group` | `itemGroup` | Nhóm mặt hàng | chỉ đọc | | |
| `brand` | `brand` | Nhãn hiệu | chỉ đọc | | |
| `company` | `company` | Công ty | liên kết | có | |
| `warehouse` | `warehouse` | Kho | liên kết, chỉ đọc | | |
| `batch_no` | `batchNo` | Số lô | liên kết, chỉ đọc | | |
| `purchase_rate` | `purchaseRate` | Giá mua | tiền, chỉ đọc | | |
| `status` | `status` | Trạng thái | chọn, chỉ đọc | | Active, Inactive, Consumed, Delivered, Expired |
| `reference_doctype` | `referenceDoctype` | Loại chứng từ nhập | chỉ đọc | | |
| `reference_name` | `referenceName` | Số chứng từ nhập | chỉ đọc | | |
| `posting_date` | `postingDate` | Ngày nhập | ngày | | |
| `warranty_period` | `warrantyPeriod` | Số ngày bảo hành | số nguyên | | lấy từ mặt hàng |
| `warranty_expiry_date` | `warrantyExpiryDate` | Hạn bảo hành | ngày | | đặt khi giao hàng (`stock/serial_batch_bundle.py` 540–570), chỗ nối khi làm Bán hàng |
| `maintenance_status` | `maintenanceStatus` | Tình trạng bảo trì | chọn | | Under Warranty, Out of Warranty, Under AMC, Out of AMC; cập nhật hằng ngày (`serial_no.py` 109–123, 190–200) |
| `customer` | `customer` | Khách hàng | liên kết | | chỗ nối khi làm Bán hàng |
| `amc_expiry_date` | `amcExpiryDate` | Hạn hợp đồng dịch vụ | ngày | | ngoài phạm vi (12) |

Trường `asset`, `asset_status`, `location`, `employee`, `work_order` của ERPNext: không đưa vào (TSCĐ nối sau, sản xuất không làm). Ghi để khỏi hỏi lại.

Trạng thái (`stock/serial_batch_bundle.py` 40–79 `get_serial_no_status`):
- Nhập có kho → Active.
- Xuất: Delivered nếu chứng từ xuất không phải mua hàng (chỗ nối khi làm Bán hàng); Consumed nếu phiếu kho Manufacture/Material Issue/Repack/Material Consumption (erp2: chỉ Material Issue); Inactive cho Material Receipt xuất ngược, nhập bị huỷ.
- Expired: do báo cáo/công việc nền khi lô hết hạn (không có công việc riêng trong ERPNext; trạng thái đặt qua `status` chỉnh tay hạn chế). Giữ: chỉ liệt kê, không tự đổi.

### 4.3 Serial and Batch Bundle (Gói sê-ri và lô)

Bảng erp2: `serialAndBatchBundles` (cha) và `serialAndBatchEntries` (con). Nguồn: `serial_and_batch_bundle.json`, `serial_and_batch_entry.json`. Hệ thống tạo khi nộp chứng từ; **không có danh sách, màn hình hay nút riêng** (ERPNext với `use_serial_batch_fields`=1 cũng tạo ngầm: `serial_batch_bundle_service.py` 214–286 `make_bundle_using_old_serial_batch_fields`). Dòng chứng từ nhập sê-ri (mỗi dòng một sê-ri) và/hoặc lô.

Bundle (cha): `company`, `item_code`, `item_name`, `item_group`, `has_serial_no`, `has_batch_no`, `voucher_type`, `voucher_no`, `voucher_detail_no`, `is_cancelled`, `amended_from`, `avg_rate`, `total_amount`, `total_qty`, `warehouse`, `type_of_transaction` (Inward/Outward/Maintenance/Asset Repair; erp2 chỉ Inward, Outward), `is_rejected`, `entries` (bắt buộc), `returned_against`, `naming_series` (SABB-.########), `is_packed`, `posting_datetime`. `is_packed` và `Asset Repair`: không dùng.

Entry (con): `serial_no`, `batch_no`, `qty` (mặc định 1), `warehouse`, `incoming_rate`, `outgoing_rate`, `stock_value_difference`, `is_outward`, `stock_queue`, `delivered_qty`, `reference_for_reservation` (không dùng), `posting_datetime`, `voucher_type`, `voucher_no`, `voucher_detail_no`, `type_of_transaction`, `is_cancelled`, `item_code`, `fg_serial_no`, `fg_batch_no` (hai trường cuối thuộc sản xuất, không dùng).

Trường trên dòng chứng từ:

| fieldname | cột | Việt | kiểu | ghi chú |
|---|---|---|---|---|
| `serial_no` | `serialNo` | Số sê-ri | văn bản nhiều dòng | mỗi dòng một sê-ri; số dòng = số lượng |
| `batch_no` | `batchNo` | Số lô | đã có | |
| `serial_and_batch_bundle` | `serialAndBatchBundle` | Gói sê-ri/lô | liên kết, chỉ đọc | hệ thống đặt |
| `use_serial_batch_fields` | `useSerialBatchFields` | Dùng ô sê-ri/lô trên dòng | bit | mặc định 1 theo cài đặt |
| `current_serial_no` | `currentSerialNo` | Sê-ri hiện có | chỉ đọc | kiểm kê |
| `current_serial_and_batch_bundle` | `currentSerialAndBatchBundle` | Gói hiện có | chỉ đọc | kiểm kê |
| `reconcile_all_serial_batch` | `reconcileAllSerialBatch` | Đối chiếu mọi sê-ri/lô | bit | kiểm kê |

Cài đặt kho (K6, `stock_settings.json`): `use_serial_batch_fields` (mặc định 1), `disable_serial_no_and_batch_selector`, `pick_serial_and_batch_based_on` (FIFO, LIFO, Expiry; erp2 bỏ LIFO), `auto_create_serial_and_batch_bundle_for_outward` (xem câu chốt 1), `allow_existing_serial_no`, `do_not_update_serial_batch_on_creation_of_auto_bundle`, `use_naming_series`, `naming_series_prefix`, `set_serial_and_batch_bundle_naming_based_on_naming_series`, `enable_serial_and_batch_no_for_item`, `use_inline_serial_batch_editor`, `do_not_use_batchwise_valuation`, `allow_negative_stock_for_batch`. 13 cài đặt; `enable_serial_and_batch_no_for_item` kiểm ở item.py 1427–1441.

### 4.4 Số tự động (SỬA 19/12/2026, chủ dự án)

Không có ô chuỗi đặt số riêng: số lô và số sê-ri máy tự đặt lấy từ trang Đánh số chứng từ (loại `batch`, mẫu mặc định LO; loại `serialNo`, mẫu SR), qua NumberingService (`plan` + `issueReserved`). Mặt hàng và Thiết lập kho chỉ hiện dòng "Lô tiếp theo: …" kèm link "Đổi mẫu số ở Đánh số chứng từ". Đoạn dưới đây là bản cũ của ERPNext, không làm theo.


`serial_no_series` (ví dụ `SN-.#####`). Nhập hàng có số lượng mà không khai sê-ri thì hệ thống sinh theo chuỗi (`stock/serial_batch_bundle.py` `SerialBatchCreation` 1393–1404 và 1504–1584 `get_auto_created_serial_nos`). Không có chuỗi và mặt hàng có sê-ri → lỗi buộc nhập tay (`SerialBatchBundle.validate_item` 239–266).

### 4.5 Quy tắc kiểm (`serial_and_batch_bundle.py`)

- Số lượng dòng = số sê-ri (1377–1428); mặt hàng có sê-ri mà thiếu sê-ri → lỗi; mặt hàng có lô mà thiếu lô → lỗi.
- Sê-ri phải của đúng mặt hàng (1448–1459), lô của đúng mặt hàng (1461–1470); sê-ri thuộc lô nêu (1430–1446).
- Trùng sê-ri trong một gói: lỗi (336–395, 1617–1642); không phân biệt hoa thường: duy nhất `(item, lower(số))` (`serial_batch_identity.py`).
- Nhập sê-ri đang có trong kho: lỗi (336–395), trừ khi bật `allow_existing_serial_no` (211–245). Không dùng lại sê-ri Delivered ở nhập sản xuất (bỏ vì không có sản xuất).
- Xuất: sê-ri phải ở đúng kho nêu và đang Active (163–180, 276–334): lỗi "không xuất được … đã giao, ngưng hoạt động hoặc ở kho khác".
- Quá khứ/huỷ: có giao dịch sau trên cùng sê-ri hoặc lô thì không cho lùi ngày hay huỷ (1048–1146, `SerialNoExistsInFutureTransactionError`).
- Lô không âm (798–808, 1872–1887; `BatchNegativeStockError`), khớp với K1c.
- Trả hàng: sê-ri/lô trả phải nằm trong chứng từ gốc, theo giá gốc (1472–1530); phần bán hàng 1532–1565 là chỗ nối khi làm Bán hàng.
- Kho trong gói khớp kho dòng (`serial_batch_bundle_service.py` 35–84); không trùng gói giữa các dòng (86–117).
- Mặt hàng mẫu có biến thể không có sê-ri/tồn.

### 4.6 Giá trị theo sê-ri

Mặc định ERPNext (`use_serial_no_wise_valuation`=1): giá xuất của mỗi sê-ri là giá nhập gần nhất của chính sê-ri ở kho đó trước giờ ghi sổ (`serial_and_batch_bundle.py` 706–816 `SerialNoValuation`; `stock/utils.py` 515–520), bất kể phương pháp mặt hàng. Tắt cờ thì ERPNext ép mặt hàng về Bình quân (item.py 1308–1334). Vênh luật: xem câu chốt 2.

### 4.7 Luồng thao tác

1. Mặt hàng: bật "Có số sê-ri", khai chuỗi đặt số.
2. Nhận hàng (hoặc hoá đơn mua có nhập kho, phiếu kho nhập): ở dòng nhập số lượng, ô sê-ri liệt kê hoặc quét từng sê-ri; để trống thì hệ thống sinh theo chuỗi. Nộp → gói Inward, từng sê-ri thành Active tại kho.
3. Phiếu kho xuất/chuyển: chọn sê-ri (quét hoặc chọn từ danh sách sê-ri đang ở kho); nộp → Inactive/Consumed, chuyển kho đổi `warehouse`.
4. Kiểm kê: sê-ri hiện có hiện sẵn; sửa danh sách thì hệ thống tính phần thừa/thiếu (`stock_reconciliation.py` 357–440, 621–701).
5. Trả mua: chọn sê-ri thuộc chứng từ gốc.

## 5. Phần 3. Lô và hạn dùng

Công tắc: `batchExpiry`. Phần K1c giữ nguyên, chỉ mở rộng.

### 5.1 Trường thêm trên mặt hàng

| fieldname | cột | Việt | kiểu | bắt buộc | mặc định | ghi chú |
|---|---|---|---|---|---|---|
| `has_batch_no` | `hasBatchNo` | Có số lô | bit | không | 0 | đã có |
| `create_new_batch` | `createNewBatch` | Tự tạo lô mới | bit | không | 0 | hiện khi `hasBatchNo` |
| `has_expiry_date` | `hasExpiryDate` | Có hạn dùng | bit | không | 0 | hiện khi `hasBatchNo` |
| `shelf_life_in_days` | `shelfLifeInDays` | Số ngày dùng được | số nguyên | có khi `hasBatchNo` và `hasExpiryDate` | 0 | item.py 462–473: `hasBatchNo`, `hasExpiryDate`, `createNewBatch` thì phải > 0 |

`retain_sample`, `sample_quantity`: ngoài phạm vi (12).

### 5.2 Cột thêm trên bảng `batches` (Batch)

Nguồn: `E/stock/doctype/batch/batch.json`.

| fieldname | cột | Việt | kiểu | bắt buộc | mặc định | ghi chú |
|---|---|---|---|---|---|---|
| `batch_id` | `name` | Số lô | văn bản | có | | đã có; sinh từ chuỗi mặt hàng, nếu không thì chuỗi cài đặt, nếu không thì mã ngẫu nhiên (batch.py 129–153); erp2 hiện dùng ngẫu nhiên 7 ký tự (`nameNewBatch`) |
| `item` | `itemCode` | Mặt hàng | liên kết | có | | đã có |
| `manufacturing_date` | `manufacturingDate` | Ngày sản xuất | ngày | không | ngày chứng từ nhập, không có thì hôm nay | batch.py 223–236 |
| `expiry_date` | `expiryDate` | Hạn dùng | ngày | có nếu `hasExpiryDate` | `manufacturingDate + shelfLifeInDays` | batch.py 238–254; thiếu → lỗi "Expiry Date Mandatory" |
| `supplier` | `supplier` | Nhà cung cấp | liên kết | không | từ chứng từ nhập | |
| `reference_doctype`, `reference_name` | `receiptVoucherType`, `receiptVoucherNo` | Chứng từ nhập | | | | đã có |
| `description` | `description` | Mô tả | văn bản | không | | |
| `parent_batch` | `parentBatch` | Lô gốc | liên kết | không | | chỉ do tách lô |
| `disabled` | `disabled` | Ngưng dùng | bit | không | 0 | |
| `batch_qty` | (tính) | Số lượng lô | chỉ đọc | | | tính từ `stockBatchBins` |
| `stock_uom` | (tính) | Đơn vị kho | chỉ đọc | | | |
| `item_name` | (tính) | Tên mặt hàng | chỉ đọc | | | |
| `use_batchwise_valuation` | (tính) | Tính giá theo lô | bit, chỉ đọc | | | `true` khi phương pháp mặt hàng là đích danh; xem batch.py 205–217 |
| `allow_negative_stock_for_batch` | `allowNegativeStockForBatch` | | | | | **không đưa vào**: K1c cấm âm tồn lô |
| `qty_to_produce`, `produced_qty` | | | | | | sản xuất, không dùng |

`unitCost` K1c giữ nguyên (đích danh theo lô), không phải của ERPNext.

### 5.3 Luồng

1. Mặt hàng: bật Có số lô; bật Có hạn dùng và khai số ngày dùng được; bật Tự tạo lô mới nếu muốn hệ thống đặt số.
2. Nhận hàng/hoá đơn mua có nhập kho: dòng nhận ô lô và ngày sản xuất, hạn dùng. Để trống lô và mặt hàng bật tự tạo thì sinh lô mới (K1c `nameNewBatch`, thay bằng chuỗi nếu có). Hạn dùng để trống thì tính từ ngày sản xuất cộng số ngày dùng được.
3. Phiếu kho xuất, chuyển, kiểm kê: người dùng chọn lô; hộp chọn lô hiện số lượng, hạn dùng, sắp theo hạn dùng.
4. Màn hình lô: bảng lô thêm cột ngày sản xuất, hạn dùng, ngưng dùng.

### 5.4 Quy tắc chặn lô hết hạn

ERPNext có chặn:
- Dòng phiếu kho (`stock_entry_detail.py` 89–108, gọi ở `stock_entry.py` 389, 1950): lô ngưng dùng → lỗi; lô có `ngày ghi sổ > hạn dùng` → lỗi "Lô {0} của mặt hàng {1} đã hết hạn".
- Gói (`serial_batch_bundle_service.py` 119–199): nhập hoặc xuất (không phải trả hàng) có lô hết hạn hoặc ngưng dùng → lỗi (`validate_batch_is_usable` 157–175; `get_unusable_outward_bundle_batches` 812–837: `expiry_date < ngày ghi sổ OR disabled`). Ngoại lệ: phiếu kho Material Issue và Material Transfer được xuất/chuyển lô hết hạn (119–155), để huỷ hoặc dời hàng; lô ngưng dùng vẫn lỗi. Trả hàng không kiểm.
- Đường cũ trên sổ (`stock_ledger_entry.py` 392–406): giống, trừ Stock Entry, trả mua, trả bán.
- Hạn dùng bằng đúng ngày ghi sổ: vẫn dùng được (chỉ chặn khi hạn < ngày ghi sổ).
- Mã lỗi erp2: `ACCOUNTING_STOCK_BATCH_EXPIRED`, `ACCOUNTING_STOCK_BATCH_DISABLED`, theo dãy `..._BATCH_*` đã có.

Luật không cấm (mục 2), TT99 còn cho huỷ hàng hết hạn qua phiếu xuất kho: khớp ngoại lệ Material Issue.

### 5.5 Cảnh báo lô sắp hết hạn và nút "Expired Batches"

- Nút "Lô hết hạn" (`Expired Batches`) trong "Lấy mặt hàng từ" ở phiếu kho Material Issue nháp (`stock_entry.js` 500–531; `stock_entry/services/serial_batch.py` 355–397 `get_expired_batch_items`): nạp các lô còn tồn đã hết hạn để lập phiếu huỷ.
- Cảnh báo sắp hết hạn: ERPNext không có thông báo tự động; có báo cáo Batch Item Expiry Status (mục 6.4). Không tự thêm thông báo hay công việc nền (kho-plan.md: không tự thêm luồng).

### 5.6 Tự chọn lô

ERPNext có, nhưng chỉ cho Delivery Note, Sales Invoice, POS, không phải trả hàng, khi bật `auto_create_serial_and_batch_bundle_for_outward` (`serial_batch_bundle_service.py` 330–338 `auto_picks_outward_serial_batch`; xem 309–330). Thứ tự (`serial_and_batch_bundle.py` 3511–3579 `get_available_batches`, 3262–3323 `get_auto_batch_nos`): FIFO = tạo lô sớm trước; LIFO = muộn trước; Expiry = hạn dùng sớm trước, rỗng cuối; bỏ lô hết hạn (trừ khi tính tồn). Sê-ri: FIFO theo ngày tạo, Expiry theo hạn lô rồi `amc_expiry_date` rồi 9999-12-31 (2678–2758, 2778–2823).

Phiếu kho, nhận hàng, hoá đơn mua trong ERPNext **không** tự chọn lô. Vì vậy ở erp2 chỉ đưa "tự chọn" cho chỗ nối khi làm Bán hàng; xung đột với K1c: xem câu chốt 1.

## 6. Phần 4. Báo cáo truy vết

Công tắc: `traceability`. Nằm nhóm "Lô và sê-ri" trong Báo cáo kho. Quyền xem: Thủ kho, Mua hàng (và Bán hàng khi có).

### 6.1 Serial No Ledger (Sổ sê-ri) — `E/stock/report/serial_no_ledger`

Lọc: mặt hàng (bắt buộc), kho, số sê-ri, ngày ghi sổ (mặc định hôm nay), giờ ghi sổ. Cột: ngày, giờ, loại chứng từ, số chứng từ, công ty, kho, trạng thái, số sê-ri, giá trị (đơn giá), số lượng (±1), loại đối tác, đối tác (nhà cung cấp cho phiếu nhận hàng/hoá đơn mua; khách hàng cho chứng từ bán: chỗ nối khi làm Bán hàng).

### 6.2 Batch-Wise Balance History (Tồn theo lô) — `E/stock/report/batch_wise_balance_history`

Lọc: công ty (bắt buộc), từ ngày (bắt buộc, mặc định đầu năm tài chính), đến ngày (bắt buộc), mặt hàng, loại kho, kho, số lô. Cột: mặt hàng, tên, mô tả, kho, lô, tồn đầu, nhập, xuất, tồn cuối, đơn giá, giá trị tồn cuối, ĐVT, hàng đã đặt giữ (chỗ nối khi làm Bán hàng). Quá 100.000 dòng sổ thì bắt chọn mặt hàng hoặc kho (`SLE_COUNT_LIMIT`).

### 6.3 Serial and Batch Traceability (Truy vết sê-ri và lô) — `E/stock/report/serial_no_and_batch_traceability`

Lọc: mặt hàng, lô (nhiều), sê-ri (nhiều), hướng truy vết (Ngược, Xuôi, Cả hai; mặc định Ngược). Bắt buộc có ít nhất một bộ lọc. Cột: mã mặt hàng, tên, sê-ri, lô, hạn dùng lô, số lượng, loại chứng từ, số chứng từ nguồn, kho, thời điểm ghi sổ, nhà cung cấp, khách hàng, hạn bảo hành, hạn hợp đồng dịch vụ. Ngược: từ chứng từ nhập về nhà cung cấp. Xuôi: theo gói xuất đến chứng từ giao (chỗ nối khi làm Bán hàng). Bỏ cột Work Order và đoạn theo Manufacture/Repack (không có sản xuất); phiếu kho dời lô (chuyển kho) vẫn theo.

### 6.4 Batch Item Expiry Status (Lô sắp hết hạn) — `E/stock/report/batch_item_expiry_status`

Lọc: từ ngày (bắt buộc, mặc định đầu năm tài chính), đến ngày (bắt buộc, mặc định hôm nay cộng 30), mặt hàng. Cột: mặt hàng, tên, lô, ĐVT kho, số lượng, hết hạn ngày, số ngày còn lại (hạn − hôm nay). Chỉ lô không ngưng dùng, số lượng > 0, hạn trong khoảng; sắp theo hạn rồi ngày tạo.

### 6.5 Bốn báo cáo khác của ERPNext

Báo cáo theo bộ dựng của ERPNext (`serial_no_status`, `serial_no_warranty_expiry`, `serial_no_service_contract_expiry`): đưa `serial_no_status` (số sê-ri, mặt hàng, trạng thái, kho, nhóm, nhãn hiệu, chứng từ nhập, khách hàng) làm danh sách sê-ri; hai báo cáo hết bảo hành/hợp đồng chỉ khi có Bán hàng. Báo cáo script: `available_serial_no`, `available_batch_report` (lọc công ty, đến ngày, mặt hàng, kho, loại kho, lô, "gồm lô hết hạn", "hiện tên mặt hàng"), `serial_and_batch_summary`, `serial_and_batch_wise_stock_balance`, `batch_split_tree`, `negative_batch_report`, `stock_qty_vs_batch_qty`, `stock_qty_vs_serial_no_count`, `incorrect_serial_and_batch_bundle`, `incorrect_serial_no_valuation`: để sau, không thuộc yêu cầu; hai báo cáo đối chiếu sai lệch là kiểm tra nội bộ, làm kèm test chứ không thành màn hình.

Xuất Excel và phân quyền xem theo `import-export.md`; bảng theo `record-layout.md`.

## 7. Phần 5. Biến thể mặt hàng

Công tắc: `itemVariants`.

### 7.1 Trường trên mặt hàng

| fieldname | cột | Việt | kiểu | bắt buộc | mặc định | ghi chú |
|---|---|---|---|---|---|---|
| `has_variants` | `hasVariants` | Có biến thể | bit | không | 0 | hiện khi không phải biến thể; không đổi được sau khi có tồn (item.py 1094–1113) |
| `variant_of` | `variantOf` | Biến thể của | liên kết, chỉ đọc | | | |
| `variant_based_on` | `variantBasedOn` | Biến thể theo | chọn | | Item Attribute | Item Attribute, Manufacturer; erp2: chỉ Item Attribute (câu chốt 5) |
| `attributes` | `itemVariantAttributes` | Thuộc tính | bảng | có khi `(hasVariants hoặc variantOf)` và theo thuộc tính | | |
| `default_item_manufacturer`, `default_manufacturer_part_no` | | | | | | thuộc "theo nhà sản xuất": không đưa |

### 7.2 Item Attribute (Thuộc tính)

Bảng: `itemAttributes` (+ `itemAttributeValues`). Tên theo `attribute_name` (autoname `field:attribute_name`).

| fieldname | cột | Việt | kiểu | bắt buộc | mặc định |
|---|---|---|---|---|---|
| `attribute_name` | `name` | Tên thuộc tính | văn bản | có | |
| `numeric_values` | `numericValues` | Giá trị số | bit | | 0 |
| `from_range` | `fromRange` | Từ | số | khi giá trị số | |
| `increment` | `increment` | Bước | số | khi giá trị số | |
| `to_range` | `toRange` | Đến | số | khi giá trị số | |
| `disabled` | `disabled` | Ngưng dùng | bit | | 0 |
| `item_attribute_values` | | Giá trị | bảng | | |

Item Attribute Value: `attribute_value` (Giá trị, có), `abbr` (Viết tắt, có).

Quy tắc (`item_attribute.py` 43–136): thuộc tính số cần từ < đến và bước > 0; không đổi `numeric_values` khi đã dùng; không trùng giá trị hoặc viết tắt (không phân biệt hoa thường); ngưng dùng thuộc tính thì đặt lại ở mặt hàng.

### 7.3 Item Variant Attribute (bảng con `attributes`)

`variant_of` (chỉ đọc), `attribute` (có), `attribute_value`, `numeric_values`, `from_range`, `increment`, `to_range`, `disabled`.

### 7.4 Item Variant Settings (Cài đặt biến thể)

Một bản (đơn): `do_not_update_variants` (không cập nhật biến thể khi sửa mẫu), `allow_rename_attribute_value` (cho đổi tên giá trị thuộc tính), `allow_different_uom` (cho ĐVT biến thể khác mẫu), bảng `fields` gồm `variant_field` → `field_name` (trường nào của mẫu sao chép sang biến thể). Không được chọn: `barcodes`, `attributes`, `has_variants`, `variant_of`.

### 7.5 Quy tắc kiểm (`item.py`, `controllers/item_variant.py`)

- Biến thể phải có ít nhất một thuộc tính (`get_variant` 30–60); không trùng bộ thuộc tính với biến thể khác của cùng mẫu: "Mặt hàng biến thể {0} đã có cùng thuộc tính" (item.py 1188–1212).
- Thuộc tính của biến thể phải có trong bảng thuộc tính của mẫu (1025–1092); mẫu không bắt buộc đủ thuộc tính (một số bỏ trống được theo ERPNext ở 118–137).
- Thuộc tính số: trong khoảng và đúng bước (`validate_is_incremental` 140–174); giá trị chữ phải có trong danh sách (293–321).
- ĐVT biến thể bằng ĐVT mẫu, trừ khi bật `allow_different_uom` (item.py 1122–1141).
- Không đổi `hasVariants`, `variantOf`, thuộc tính sau khi có chứng từ kho của mẫu (1094–1113); không đổi `variant_based_on` (1115–1120).
- Mẫu không có tồn: sổ kho từ chối (`stock_ledger_entry.py` 357–361 `ItemTemplateCannotHaveStock`); danh sách chọn mặt hàng cho chứng từ loại bỏ mẫu (`controllers/queries.py` 386, `get_item_details.py` 503–506).
- Xoá mẫu thì xoá các biến thể (item.py 711–712).
- Sửa mẫu → cập nhật biến thể: ≤ 30 biến thể làm ngay, hơn thì chạy nền (item.py 944–963, 1881–1888), trừ khi bật `do_not_update_variants`.

### 7.6 Tạo biến thể

Mã biến thể "MẪU-VT1-VT2" (viết tắt giá trị; thuộc tính số dùng chính giá trị) (`make_variant_item_code` 572–579); mô tả theo `set_variant_description` 555–569. Trường sao chép từ mẫu trừ: naming_series, item_code, item_name, published_in_website, opening_stock, variant_of, valuation_rate (và ĐVT khi cho khác) (`copy_attributes_to_variant` 503–515, 518–536), cộng các trường khai ở Cài đặt biến thể.

Luồng:
1. Mẫu: đặt Có biến thể, thêm thuộc tính, lưu.
2. Nút "Tạo ▸ Một biến thể": hộp chọn giá trị từng thuộc tính; có sẵn thì báo và mở (item.js 1284–1340).
3. Nút "Tạo ▸ Nhiều biến thể": hộp chọn nhiều giá trị mỗi thuộc tính; sinh mọi tổ hợp (`generate_keyed_value_combinations` 448–500). Quá 600 tổ hợp bị từ chối ("không tạo quá 500 mặt hàng một lần", 400–426); dưới 10 tạo ngay, từ 10 trở lên chạy nền (item.js 1472–1489).
4. Nút "Xem biến thể", "Cài đặt biến thể", "Báo cáo chi tiết biến thể" ở mẫu (item.js 243–299).

Đây là nút và luồng của ERPNext, không phải của ta.

### 7.7 Item Variant Details (báo cáo) — `E/stock/report/item_variant_details`

Lọc: mặt hàng mẫu (nhiều), nhóm mặt hàng (nhiều), kho (nhiều). Báo cáo cây theo mẫu. Cột: mặt hàng, nhóm, giá mua trung bình theo bảng giá, giá bán trung bình theo bảng giá, ĐVT kho, tồn hiện tại, "đang sản xuất" (bỏ), "đơn bán đang mở" (chỗ nối khi làm Bán hàng), thêm một cột mỗi thuộc tính.

## 8. Nối vào từng chứng từ

| Chứng từ | Mã vạch | Sê-ri | Lô và hạn dùng |
|---|---|---|---|
| Phiếu kho (`stockEntries`) | ô quét, kho đích hoặc nguồn theo loại | cột sê-ri trên dòng nhập, xuất, chuyển | lô; chặn lô hết hạn trừ xuất/chuyển |
| Kiểm kê | quét, `scanMode` | `reconcileAllSerialBatch`, sê-ri hiện có | lô, hạn dùng hiện |
| Phiếu nhận hàng | quét | nhập sê-ri đúng bằng `ledgerQty` (hàng từ chối và thừa giữ cho nhà cung cấp không vào sổ, nên không cần gói riêng) | lô, ngày sản xuất, hạn dùng |
| Hoá đơn mua `updateStock` | quét | như nhận hàng | như nhận hàng |
| Trả hàng mua | chọn từ chứng từ gốc | sê-ri thuộc gốc, giá gốc | lô thuộc gốc, bỏ kiểm hết hạn |

Hoá đơn mua nối với đơn/nhận hàng ("hàng hoá hoá đơn đưa vào tính đã nhận trên đơn") thì sê-ri và lô theo chứng từ nhập; trả hàng của hoá đơn đã nối nhận hàng vẫn bị từ chối đến đợt 4 (purchasing.md).

## 9. Công tắc tính năng

Theo `.agents/rules/features.md`, thêm năm mục nhỏ vào `FEATURE_KEYS` trong `server/features/manifest.ts`, cha `stock`, nhóm "Kho":

| Khoá | Tên hiện | needs | Ẩn khi tắt |
|---|---|---|---|
| `itemBarcodes` | Mã vạch | `stock` | `items.barcodes`; trường quét và `barcode`, `hasItemScanned`, `scanMode` ở phiếu kho, kiểm kê, nhận hàng, hoá đơn mua; cài đặt `showBarcodeField` |
| `serialNumbers` | Số sê-ri | `stock` | `items.hasSerialNo, useSerialNoWiseValuation, warrantyPeriod`; `serialNo` và các trường gói ở bốn chứng từ trên; menu và API sê-ri; cài đặt K6 nêu ở 4.3 |
| `batchExpiry` | Hạn dùng | `stock` | `items.hasExpiryDate, shelfLifeInDays, createNewBatch`; cột ngày sản xuất, hạn dùng, ngưng dùng ở bảng lô; cột hạn dùng ở dòng chứng từ; lỗi chặn lô hết hạn; nút "Lô hết hạn" |
| `traceability` | Truy vết | `stock` | mục "Lô và sê-ri" trong Báo cáo kho; từng báo cáo chỉ hiện khi phần nó dựa vào đang bật (sê-ri hoặc lô) |
| `itemVariants` | Biến thể | `stock` | `items.hasVariants, variantOf, variantBasedOn, attributes`; thuộc tính; nút tạo biến thể; báo cáo biến thể |

Với mỗi mục khai đủ: `types` (kiểu mới như `serialNo`, `itemAttribute`), `apiPaths`, `permissions`, `settingsGroups`, `hiddenFields`, `hiddenSettings`, `routes`; chuỗi ở `client/locales/features/` và tông màu ở `client/pages/settings/features/model.ts`. Phần lô K1c (`hasBatchNo`, kiểu `batch`, đích danh) vẫn thuộc `stock`, không ẩn theo `batchExpiry`.

"Mặc định tắt" chưa có cơ chế: `server/config/features.ts` chỉ có `disabled` (trần của bản cài). Tiền lệ `foreignCurrency`: bản cài mới bật, migration `202612180600` tắt ở bản cài cũ không có dữ liệu. Câu chốt 3.

`needs` chỉ có "và": `traceability` không diễn đạt được "sê-ri hoặc lô", nên dùng `needs: ['stock']` và ẩn từng báo cáo theo phần bật (câu chốt 4).

## 10. Quyền

Giữ cách ERPNext (đối chiếu rwcd): Lô: Item Manager rwcd. Sê-ri: Stock User rwc (không sửa tay các trường do kho quản), Stock Manager và Item Manager rwcd (xoá chỉ khi chưa dùng). Thuộc tính mặt hàng: Item Manager rwcd. Báo cáo truy vết và Sổ sê-ri: Stock User, Purchase User, Sales User. Trong `permission-workspace.ts`: đối tượng `stock.serialNos`, `stock.itemAttributes` với thao tác ngắn Xem, Tạo, Sửa, Xoá; khoá tên bảng viết theo bảng đăng ký (`serialNos`, không phải `stock.serialNos`) ở `conditions.database` và `scopeTitles`. Mọi khoá nghiệp vụ có ràng buộc duy nhất ở migration (số sê-ri `(itemCode, lower(name))`, mã vạch, tên thuộc tính) và lỗi trùng trả `ALREADY_EXISTS` 409.

Mỗi báo cáo có `describeRoute()`, `apiValidator()`, `auth.required()`.

## 11. Chỗ nối khi làm Bán hàng

- Phiếu giao hàng, hoá đơn bán: xuất theo sê-ri, trạng thái Delivered, `warrantyExpiryDate = ngày giao + warrantyPeriod` (`stock/serial_batch_bundle.py` 540–570), khách hàng trên sê-ri.
- Tự chọn lô/sê-ri khi xuất (mục 5.6).
- Trả hàng bán: lô còn có thể trả (`serial_and_batch_bundle.py` 1532–1565).
- Cột khách hàng ở Sổ sê-ri, truy vết Xuôi; "đơn bán đang mở" ở báo cáo biến thể; "hàng đặt giữ" ở tồn theo lô.
- Báo cáo hết bảo hành và hết hợp đồng dịch vụ.

## 12. Ngoài phạm vi

`retain_sample`/`sample_quantity`; hợp đồng dịch vụ (AMC) và bảo trì; trường TSCĐ của sê-ri; sản xuất (Work Order, Manufacture/Repack, `fg_serial_no`); biến thể theo nhà sản xuất; tách lô (`batch.py` 357–400, cần phiếu Repack); phân loại phẩm chất Tốt/Kém/Mất khi kiểm kê.

## 13. Câu cần điều phối chốt

1. **Tự chọn lô vs K1c.** ERPNext tự chọn FIFO, Expiry (và LIFO) cho chứng từ bán; K1c (`k1-phuong-phap.md` 3.1 bước 6) nói "chọn lô là hành động nhận diện của luật", không gợi ý tự động. Đề xuất: khi làm Bán hàng, tự chọn chỉ điền đề xuất để người dùng xác nhận, không áp cho mặt hàng đích danh; không có LIFO (bỏ LIFO). Có giữ đề xuất này không?
2. **Giá theo sê-ri vs phương pháp tính giá.** ERPNext mặc định tính mỗi sê-ri theo giá nhập của chính nó, đè phương pháp mặt hàng; TT99 khoản 9 và TT133 khoản 8 buộc dùng nhất quán phương pháp đã chọn, đích danh chỉ cho hàng "nhận diện được". Đề xuất: `useSerialNoWiseValuation` là suy ra, bật chỉ khi phương pháp mặt hàng là đích danh; còn lại giá theo phương pháp mặt hàng và sê-ri chỉ để theo dõi. Chốt?
3. **"Mặc định tắt".** Cơ chế hiện chỉ có "trần tắt". Chọn: (a) thêm khái niệm "mặc định tắt cho mục mới" vào manifest; (b) theo `foreignCurrency`, bản cài mới bật rồi migration tắt nếu không có dữ liệu. Đề xuất (a), vì yêu cầu là mặc định tắt cả bản cài mới.
4. **`traceability` cần "sê-ri hoặc lô".** `needs` chỉ có "và". Đề xuất `needs: ['stock']`, ẩn từng báo cáo theo phần bật. Chốt hay thêm toán tử "hoặc" vào manifest?
5. **Biến thể theo nhà sản xuất.** ERPNext cho hai kiểu; đề xuất chỉ làm "theo thuộc tính". Làm cả hai hay chỉ một?
6. **Quét mã vạch trên Mua hàng.** Quét trên phiếu nhận hàng và hoá đơn mua sửa file Mua hàng đang do phiên khác sửa; phần đặc tả chỉ xin chỗ cắm (ô quét và cột `barcode`, `serialNo`). Phối hợp thứ tự làm với phiên đó.

### Điều phối đã chốt (18/12/2026)

1. Tự chọn lô theo FIFO hoặc hạn dùng chỉ điền sẵn đề xuất, người dùng xác nhận. Mặt hàng tính giá đích danh không tự chọn: chọn lô
   là hành động nhận diện theo luật. Không có LIFO.
2. Giá theo từng sê-ri chỉ bật khi phương pháp của mặt hàng là đích danh. Phương pháp khác thì sê-ri chỉ để theo dõi, giá theo phương
   pháp của mặt hàng (dùng nhất quán một phương pháp, VAS 02).
3. Thêm khái niệm "mặc định tắt" vào manifest công tắc: bản cài mới và bản đang chạy đều tắt cho tới khi người quản trị bật. Khái niệm
   này cũng dùng lại cho bộ mặc định theo loại công ty (docs/design/loai-cong-ty.md).
4. `traceability` dùng `needs: ['stock']`; từng báo cáo ẩn theo phần sê-ri hoặc lô đang bật.
5. Biến thể chỉ làm "theo thuộc tính". "Theo nhà sản xuất" cần danh mục Nhà sản xuất mà app chưa có; ghi lại để làm khi có danh mục đó.
6. Phần chạm phiếu nhận hàng, hoá đơn mua và trả hàng chỉ bắt đầu sau khi Mua hàng đã lưu và qua lượt chạy thử trọn luồng.
