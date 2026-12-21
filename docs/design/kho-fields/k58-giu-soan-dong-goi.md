# K58: giữ hàng cho đơn bán, soạn hàng, đóng gói (đặc tả, 21/12/2026)

Ba phần Kho còn nợ (`kho-plan.md` dòng 40, `kho-tron-ven.md` dòng 54 đến 55): **Giữ hàng** (Stock Reservation Entry), **Danh sách soạn hàng** (Pick List), **Phiếu đóng gói** (Packing Slip).
Chưa viết mã. Mẫu: `docs/design/mockups/kho/k58-giu-hang.html`, `k58-soan-hang.html`, `k58-dong-goi.html`; ảnh: `storage/ui-workflow/kho/mau-k58/`.

Nguồn: ERPNext nhánh develop (`__version__ = "17.0.0-dev"`, `erpnext/__init__.py:8`), đọc trong container `erpnext-dev-bench-1`. Chủ cấm tự thêm nút, luồng: phần nào ERPNext không có thì không có ở đây. Bản develop khác v15 nhiều
(giữ hàng cho Lệnh sản xuất, Gia công; danh sách soạn giữ chỗ riêng); những chỗ đó ghi ở mục 8.

Viết tắt đường dẫn (đều dưới `erpnext/`):
`SRE` = `stock/doctype/stock_reservation_entry/stock_reservation_entry.py`; `SOR` = `selling/doctype/sales_order/services/reservation.py`; `SO` = `selling/doctype/sales_order/sales_order.py`;
`SOM` = `selling/doctype/sales_order/mapper.py`; `SC` = `controllers/selling_controller.py`; `SL` = `stock/stock_ledger.py`; `SS` = `stock/doctype/stock_settings/stock_settings.py`;
`BIN` = `stock/doctype/bin/bin.py`; `SB` = `stock/stock_balance.py`; `PL` = `stock/doctype/pick_list/pick_list.py`; `PLM` = `stock/doctype/pick_list/mapper.py`; `PS` = `stock/doctype/packing_slip/packing_slip.py`;
`DN` = `stock/doctype/delivery_note/delivery_note.py`; `DNM` = `stock/doctype/delivery_note/mapper.py`; `DNP` = `stock/doctype/delivery_note/services/packing.py`; `SU` = `controllers/status_updater.py`.

## 0. Tóm tắt, và cái gì nằm ngoài

| | ERPNext | Việc của người dùng | Ghi sổ kho, sổ cái |
| --- | --- | --- | --- |
| Giữ hàng | Stock Reservation Entry | "Hàng này đã có chủ": đơn bán DBH-… giữ 40 trên 60 cái ở kho Thủ Đức, đơn khác không lấy được | Không |
| Soạn hàng | Pick List | Thủ kho đi lấy hàng theo đơn: lấy ở kho nào, lô nào, sê-ri nào, lấy được bao nhiêu | Không |
| Đóng gói | Packing Slip | Thủ kho xếp hàng của phiếu giao nháp vào các kiện: kiện số mấy, nặng bao nhiêu | Không |

Cả ba **không tạo dòng sổ kho và không bút toán** (xem mục 9). Chỉ **Phiếu giao hàng** (đã có, đợt 2 Bán hàng) mới xuất kho.

**Không làm ở K58** (ERPNext có, app chưa có phần mang nó hoặc thuộc phiên khác):
- Giữ hàng cho Lệnh sản xuất, Kế hoạch sản xuất, Lệnh gia công, Lệnh gia công nhận (`voucher_type` thứ hai đến thứ năm của `SRE`, json); danh sách soạn mục đích "Chuyển vật tư sản xuất" (`work_order`, `for_qty`, `PL:380-412`, `PL:700-709`). Thuộc **Sản xuất**: K58 chừa chỗ (cột `voucherType`, `workOrder` để trống) để phiên đó nối vào, không dựng.
- Hàng gói (Product Bundle, Packed Item): app chưa có (`grep productBundle` không ra gì ở `server/`, `database/`). Bỏ `product_bundle_item`, `packed_items` của Pick List Item, Phiếu đóng gói, Phiếu giao; bỏ nhánh `pi_detail`.
- Giữ hàng cho **Yêu cầu vật tư** hay **Đơn mua** của Mua hàng không có trong ERPNext (chỉ có "giữ khi nhận hàng đúng đơn bán", mục 2.10).
- `Delivery Trip`, `Shipment`: ngoài phạm vi.

## 1. Thiết lập và công tắc

### 1.1 Công tắc (`server/features/manifest.ts`, kiểu `item`, cha `stock`)

Ba công tắc con của Kho, **mặc định tắt** như `itemBarcodes`: `stockReservation` (Giữ hàng), `pickLists` (Soạn hàng), `packingSlips` (Đóng gói). Tắt thì ẩn: trang, tab, nút, cột; **dữ liệu giữ nguyên** (quy ước của K57). Khác ERPNext: ERPNext chỉ có một cờ
(`enable_stock_reservation`, `stock_settings.json`); Pick List, Packing Slip luôn có. Tách ba công tắc vì công ty không soạn hàng vẫn có thể muốn giữ hàng và ngược lại; công tắc `stockReservation` **chính là** cờ `enable_stock_reservation` (không thêm cột thiết lập thứ hai).
`needs: ['stock', 'sales']` cho cả ba (Pick List mục đích Chuyển kho cần Mua hàng: mục 3.9). Ràng buộc tắt: theo `SS:238-289`:
- Bật khi **Cho phép tồn âm** đang bật: chặn (`SS:250-257`, `SS:262-269`; mã lỗi mới `STOCK_RESERVATION_NEGATIVE_STOCK`).
- Tắt khi còn giữ hàng chưa giao hết: chặn (`SS:271-281`, `has_open_stock_reservation` `SS:389-402`; `STOCK_RESERVATION_OPEN`). Người dùng phải huỷ giữ từng phiếu trước; không có nút "huỷ tất cả" (ERPNext không có).
- Tắt cờ thì "Tự động giữ hàng" tự tắt (`SS:241-242`).

### 1.2 Trường thiết lập (Thiết lập kho, nhóm mới "Giữ hàng và soạn hàng"), từ `stock_settings.json`

| ERPNext | Cột `stockSettings` | Nhãn | Kiểu | Mặc định | Ghi chú |
| --- | --- | --- | --- | --- | --- |
| `auto_reserve_stock` | `autoReserveStock` | Tự giữ hàng khi xác nhận đơn bán | boolean | tắt | hiện khi giữ hàng bật (`SS:241`); mô tả json: "Khi xác nhận đơn bán, tự giữ hàng" |
| `allow_partial_reservation` | `allowPartialReservation` | Cho giữ một phần | boolean | **tắt** (json không có `default`) | tắt thì dòng không đủ tồn **không** giữ gì (`SRE:2127-2136`) |
| `auto_reserve_serial_and_batch` | `autoReserveSerialAndBatch` | Tự chọn sê-ri, lô khi giữ | boolean | bật (`k-thiet-lap.md:52`, json `default 1`) | hiện khi giữ hàng bật; chọn theo "Chọn lô, sê-ri theo" bên dưới (`SRE:410-468`) |
| `auto_reserve_stock_for_sales_order_on_purchase` | `autoReserveStockForSalesOrderOnPurchase` | Nhận hàng đúng đơn bán thì giữ cho đơn đó | boolean | tắt | chỉ có nghĩa khi Mua hàng nối ngược đơn mua tạo từ đơn bán; xem mục 2.10 |
| `over_picking_allowance` | `overPickingAllowance` | Cho soạn dư (%) | percent, không âm | trống (0) | `SO` status `update_picking_status` (`selling/.../services/status.py:151-176`) và `PL:757-778` |
| `pick_serial_and_batch_based_on` | đã có (cách chọn lô) | Chọn lô, sê-ri theo | select | FIFO | ERPNext: FIFO, LIFO, Expiry. App **bỏ LIFO** (chủ đã bỏ cho giá vốn, `kho-plan.md` nhật ký 15/12); còn FIFO và Hết hạn trước (FEFO = `Expiry`). Dùng chung với phiếu giao (`server/sales/delivery.ts:341-375`) |
| `dont_reserve_sales_order_qty_on_sales_return` | `dontReserveOnReturn` (Thiết lập bán hàng, `dot-0-nen.md:40`) | Không giữ lại số đơn khi khách trả hàng | boolean | tắt | `SB:90-130`; xem mục 2.9 |

`pick_serial_and_batch_based_on` ở ERPNext chỉ hiện khi bật số sê-ri, lô và "tự tạo gói cho xuất"; ở đây công tắc `itemSerials`/`itemBatches` quyết định hiện hay ẩn.

## 2. Giữ hàng (`stockReservations`)

### 2.1 Bản chất

Một dòng giữ nói: **đơn bán X, dòng Y, đã giữ N đơn vị kho của mặt hàng Z ở kho W**. Người khác (đơn bán khác, danh sách soạn khác, phiếu kho) **không lấy được** phần đó. Khác con số "Tồn có thể bán" đang có (`server/sales/availability.ts`: tồn trừ phần chưa giao của các đơn khác, *không* giữ cứng), giữ hàng **chặn thật**.

Hai con số tồn có tên ERPNext:
- `reserved_qty` của Bin = số chưa giao của mọi đơn bán đang mở (không giữ cứng; đã là cột `reservedQty` của `stock_bins`, `k1-loi.md:63`) → làm `projectedQty` (`BIN:100-110`). **Không đổi.**
- `reserved_stock` của Bin = tổng số **giữ cứng** của các phiếu giữ (`BIN:196-205`) = `Σ(reserved_qty − delivered_qty − transferred_qty − consumed_qty)` (`SRE:1036-1056`, điều kiện `docstatus = 1` và `delivered_qty < reserved_qty`). Cột `reservedStock` của `stock_bins` (`k1-loi.md:76`) nay được điền.

**Tồn có thể giữ** (và có thể bán, khi giữ hàng bật) = `actualQty − reservedStock` (`SRE:924-980`; bản có lô: `get_batch_qty_for_stock`, `SRE:934-940`). Cột "Tồn có thể bán" trên dòng đơn bán đổi cách tính khi `stockReservation` bật: lấy số này (chi tiết 2.8).

### 2.2 Bảng `stockReservations` (một dòng một lần giữ, **không có dòng con ngoài sê-ri/lô**)

Từ `stock_reservation_entry.json` (đọc bằng `json.load` trong container). Cột chỉ đọc, do máy điền; **không ô nào do người dùng gõ** (hộp "Giữ hàng" chỉ chọn dòng, kho, số lượng).

| ERPNext | Cột | Nhãn | Kiểu | Ghi chú |
| --- | --- | --- | --- | --- |
| `name` (`MAT-SRE-.YYYY.-.#####`) | `code` | Số | string | đề xuất `GH-{YYYY}-{#####}`; đánh số ở trang Đánh số chứng từ |
| `item_code` | `itemCode` | Mặt hàng | link | bắt buộc (`SRE:355-373`) |
| `warehouse` | `warehouse` | Kho | link | bắt buộc; **không phải kho nhóm** (`SRE:375-380`); không kho đã ngừng; cùng công ty (`SRE:82-91`) |
| `voucher_type` | `voucherType` | Giữ cho | select | K58 chỉ có `salesOrder`; chừa cho Sản xuất |
| `voucher_no` | `voucherNo` | Chứng từ | link | đơn bán |
| `voucher_detail_no` | `voucherDetailNo` | Dòng chứng từ | id dòng | dòng của đơn (`SRE:120-122`) |
| `stock_uom` | `stockUom` | ĐVT kho | link | bắt buộc |
| `project` | `project` | Dự án | link | từ đơn; ẩn khi Dự án tắt |
| `company` | `company` | Công ty | link | bắt buộc |
| `reserved_qty` | `reservedQty` | Đã giữ | decimal | luôn theo **đơn vị kho**; số nguyên nếu ĐVT bắt số nguyên (`SRE:382-394`) |
| `delivered_qty` | `deliveredQty` | Đã giao | decimal | máy cộng khi phiếu giao xác nhận (2.7); mặc định 0 (`SRE:93-94`) |
| `available_qty` | `availableQty` | Tồn có thể giữ lúc giữ | decimal | bắt buộc (`SRE:355-373`); chụp lại lúc giữ để hiện "vì sao chỉ giữ được 40" |
| `voucher_qty` | `voucherQty` | Số của dòng đơn | decimal | `stock_qty` của dòng, theo đơn vị kho; bắt buộc |
| `status` | `status` | Trạng thái | select | mục 2.4 |
| `has_serial_no`, `has_batch_no` | `hasSerialNo`, `hasBatchNo` | | boolean | chép từ mặt hàng lúc giữ |
| `reservation_based_on` | `reservationBasedOn` | Giữ theo | select `qty`, `serialBatch` | mặc định `qty`; chỉ chọn được khi mặt hàng có sê-ri hoặc lô (`SRE:396-402`) |
| `from_voucher_type`, `from_voucher_no`, `from_voucher_detail_no` | `fromVoucherType`, `fromVoucherNo`, `fromVoucherDetailNo` | Lấy từ | | `pickList` (giữ từ danh sách soạn, mục 3.8) hoặc `purchaseReceipt` (2.10); trống khi giữ tay hoặc tự giữ lúc xác nhận |
| `amended_from` | — | | | **Không có**: sửa đổi bị cấm (`SRE:346-353`) |
| `consumed_qty`, `transferred_qty` | — | | | chỉ cho Sản xuất, Gia công; để cột nhưng K58 không dùng |
| `sb_entries` (bảng con Serial and Batch Entry) | bảng `stockReservationSerialBatch` | Sê-ri, lô đã giữ | | khi `reservationBasedOn = serialBatch`: `serialNo`, `batchNo`, `qty`, `deliveredQty`, `warehouse` (theo cách `SRE:470-596` đọc) |

Quyền ERPNext (json): **Stock User, Stock Manager, Sales User, Sales Manager, Purchase User, Purchase Manager, Manufacturing User, Manufacturing Manager, System Manager** đều đọc, ghi, tạo, xác nhận, huỷ, xoá.

### 2.3 Cách một phiếu giữ ra đời (ba cửa)

**(a) Tự động khi xác nhận đơn bán** (`SO:614-615`): đơn có `reserveStock` và không phải đơn gia công thì `create_stock_reservation_entries`. Cờ `reserveStock` ở đầu đơn do `autoReserveStock` bật sẵn khi **đơn mới** (`SOR:33-35`, gọi ở `SO:304`) và người dùng bỏ tích được; `validate` tắt cờ dòng nếu giữ hàng đã tắt hoặc dòng không phải hàng tồn kho (`SOR:23-31`).
Mỗi dòng có cờ `reserveStock` riêng (`sales_order_item.json`) và cột `stockReservedQty` (số đang giữ, chỉ đọc; `SRE:598-634`).

**(b) Bằng tay** nút "Giữ hàng" trên đơn bán đã xác nhận (nút này chỉ hiện khi `has_unreserved_stock`, `SO:236-238`, `SOR:62-76`). ERPNext mở hộp thoại chọn dòng, số lượng, kho (`sales_order.js`); hộp trả về `items_details` cho `create_stock_reservation_entries_for_so_items` (`SRE:1964`).

**(c) Từ danh sách soạn hàng**: mục 3.8 (`PL:710-743`).

Thuật toán của (a) và (b) nằm ở một hàm (`SRE:1964-2172`). Mỗi dòng đi qua đúng thứ tự này, **ghi lại vì thứ tự quyết định thông báo**:
1. Không đủ điều kiện: cờ dòng tắt → bỏ qua (`SRE:2020-2021`).
2. Dòng đã soạn mà chưa giao hết → lỗi "Dòng #n đã soạn, giữ hàng từ danh sách soạn" (`SRE:2022-2033`, dùng `get_undelivered_picked_qty_details` `SRE:1116-1134`).
3. Mặt hàng không phải hàng kho → bỏ cờ dòng, báo "không giữ được hàng không tồn kho" (`SRE:2036-2049`, `db_set reserve_stock = 0`).
4. Kho của dòng là kho nhóm → bỏ qua, báo (`SRE:2050-2060`; riêng lúc xác nhận đơn mà **kho của đơn là kho nhóm** thì dừng cả hàm, `SRE:1972-1982`).
5. `Số chưa giữ` = `stock_qty − delivered_qty × hệ số − đã giữ` (`SOR:168-193`); ≤ 0 → "dòng đã giữ rồi" (`SRE:2061-2075`).
6. `Tồn có thể giữ` = `get_available_qty_to_reserve` (2.1); ≤ 0 → "kho không còn hàng để giữ" (`SRE:2076-2088`).
7. `Số giữ` = nhỏ nhất của (chưa giữ, tồn có thể giữ, và số người dùng nhập nếu có) (`SRE:2089-2113`); làm tròn xuống số nguyên nếu ĐVT đòi (`SRE:1389-1397`).
8. Nếu `Số giữ` < `Số chưa giữ` (giữ một phần): báo "Chỉ còn 40 để giữ" (`SRE:2115-2126`); **nếu không bật "Cho giữ một phần" thì bỏ qua dòng**, không tạo gì (`SRE:2127-2136`).
9. Tạo phiếu (`SRE:2137-2167`); nếu có gói sê-ri, lô đã chọn (giữ từ danh sách soạn) thì ghi `reservationBasedOn = serialBatch` và các dòng sê-ri, lô (`SRE:2175-2238`, hàm `set_reserved_serial_batch_entries`).

**Kiểm khi lưu** một phiếu (`SRE:82-122`, `SRE:697-783`):
- Đơn phải đã xác nhận (`SRE:105-111`) và cờ giữ hàng bật (`SRE:96-103`).
- Mặt hàng phải là một dòng của đơn (`SRE:113-118`).
- `Số giữ ≤ min(tồn có thể giữ (bỏ phiếu này), số của dòng − số đã giao theo đơn − số các phiếu giữ khác của dòng)` (`SRE:751-783`, `SRE:839-856`). Vượt: lỗi nêu năm con số (tồn thật, đã giữ, có thể giữ, của dòng, đã giao, đã giữ cho dòng, cho phép), `STOCK_RESERVATION_OVER_ALLOWED`.
- `Số giữ > Đã giao` của chính phiếu (`SRE:781-785`).
- Nếu `allowed ≤ 0` và đang sửa: thông báo "đã giữ hoặc đã giao" rồi tự huỷ phiếu (`SRE:740-749`) — ở đây **không tự huỷ**: trả lỗi `STOCK_RESERVATION_NOTHING_TO_RESERVE` (khác ERPNext, mục 7).
- Khóa đồng thời: ERPNext khoá hàng Bin và các phiếu giữ cùng mặt hàng, kho trong lúc tính (`SRE:951-975`, có nhánh PostgreSQL riêng). App dùng khoá sổ kho của `server/stock/lock.ts` theo (mặt hàng, kho) trong cùng giao dịch ghi; **đúng khi chạy hai tiến trình** (`architecture.md`). Khoá lấy theo thứ tự (mặt hàng, kho) tăng dần để hai giao dịch không bế tắc.

### 2.4 Trạng thái (`get_status`, `SRE:2368-2389`; `update_status` `SRE:669-673`)

Lấy từ `docstatus` và số lượng, **tính lại mỗi lần đổi**, không người dùng đặt:

| Điều kiện (theo thứ tự ERPNext) | ERPNext | Tên hiển thị | Chip (bảng màu `kho.css`) |
| --- | --- | --- | --- |
| huỷ | Cancelled | Đã huỷ | `cancel` |
| `delivered_qty ≥ reserved_qty` | Delivered | Đã giao | `ok` |
| `delivered_qty > 0` | Partially Delivered | Đã giao một phần | `transit` |
| `reserved_qty ≥ voucher_qty` | Reserved | Đã giữ đủ | `appr` |
| còn lại | Partially Reserved | Giữ một phần | `part` |

`Draft` không có ở app (phiếu tạo ra là đã hiệu lực, ERPNext cũng `save()` rồi `submit()` liền: `SRE:2165`, `SRE:1562`). `Closed`, `Partially Used` (Sản xuất, Gia công) **không có ở K58**. Dải màu số: `Đã giữ 40 trên 60 cái, còn thiếu 20` đọc từ `reservedQty`, `voucherQty`.

### 2.5 Sửa phiếu giữ

Sau khi hiệu lực, ERPNext cho sửa **chỉ số lượng giữ và sê-ri, lô** (`on_update_after_submit` `SRE:136-145`) với điều kiện `can_be_updated` (`SRE:675-695`): không sửa khi đã giao hoặc giao một phần; không sửa phiếu sinh từ danh sách soạn ("huỷ rồi tạo mới"); không đổi sê-ri, lô khi đã dùng. K58: màn ghi "Sửa số giữ" **không có**; chỉ có "Huỷ giữ" và giữ lại (người dùng huỷ rồi giữ lại). Quyết định ở mục 11, câu 3.

### 2.6 Huỷ giữ

- Trên đơn bán: nút "Huỷ giữ hàng" huỷ mọi phiếu còn hiệu lực của đơn, hoặc từng phiếu (`SOR:156-165`, `SRE:2240-2287`; điều kiện huỷ theo đơn: `docstatus = 1`; theo danh sách soạn: `delivered_qty < reserved_qty`, `SRE:2262-2270`).
- Tự động: huỷ đơn bán huỷ hết phiếu giữ của đơn (`SO:642`); huỷ danh sách soạn huỷ phiếu sinh từ nó (`PL:558-566`).
- Đóng một dòng đơn bán còn hàng giữ: **chặn**, "phải huỷ giữ trước" (`SO:696-705`, `validate_item_close`). Đóng cả đơn: ERPNext không chặn ở đây; phiếu giữ của đơn đóng không còn trong phần giữ (Bin `reserved_stock` chỉ cộng `docstatus=1` và `delivered < reserved`; đơn đóng vẫn cộng). Điểm này ERPNext **không tự huỷ**: ghi ở mục 11, câu 4.
- Khi huỷ: trả lại sê-ri, lô cho phiếu nguồn (`give_back_to_from_voucher`, `SRE:217-226`, `update_delivered_qty_in_from_voucher_reservations` `SRE:227-242`), tính lại `stockReservedQty` của dòng đơn và của dòng danh sách soạn (`SRE:598-660`), và `reservedStock` của Bin (`SRE:662-667`).

### 2.7 Phiếu giao dùng phần đã giữ

Khi phiếu giao có dòng "theo đơn bán" (`againstSalesOrder`, `soDetail`):
1. **Lúc lưu**: dòng phiếu giao nhận kho **đúng kho đang giữ** của dòng đơn. Dòng chưa chọn kho thì lấy kho giữ đầu tiên; chọn kho khác thì lỗi "Dòng #n: hàng đã giữ ở kho X" (`SC:95-121`, gọi ở `DN:326`). Bỏ qua khi là phiếu trả hoặc hoá đơn không cập nhật kho (`SC:96`).
2. **Lúc xác nhận**, **trước** khi ghi sổ kho (thứ tự `DN:575` rồi `DN:579`): với mỗi dòng, lấy các phiếu giữ còn mở của (đơn, dòng, kho), **cũ nhất trước, giữ theo sê-ri/lô trước giữ theo số lượng** (`SC:1198-1262`, `get_open_reservations`), cộng `deliveredQty` bằng `min(còn lại, số giao)`; dòng sê-ri đánh dấu `deliveredQty = 1`, dòng lô cộng theo số lô giao (`SC:1214-1253`). Rồi `update_status`, `reservedStock` Bin, `stockReservedQty` dòng đơn.
3. **Chặn lấy phần giữ của người khác**: mọi lần xuất kho (phiếu giao, phiếu kho xuất, kiểm kê giảm...) **không được làm tồn thấp hơn `reservedStock`** (`SL:2009`, `SL:3508-3509`, `SL:3544-3545`, `SL:3548-3555`, `validate_reserved_stock` `SL:3624-3637`; thông báo `SL:2724-2733`: "Chỉ có thể dùng 40, 60 đang giữ cho đơn bán khác"). Vì bước 2 chạy **trước** sổ kho, phần giữ của chính đơn đã trừ khỏi `reservedStock` nên phiếu giao của đơn không bị chặn. Ngoại lệ: kiểm kê có đếm thấp hơn (`SL:1986-1997`) chỉ giữ phần vượt số đếm; bật tồn âm thì chỉ kiểm khi lấy phần đã giữ (`SL:3504-3510`).
   Khóa sổ kho của app (`server/stock/ledger.ts`) cần một tham số mới: "phần giữ phải để lại" của (mặt hàng, kho) tính **theo thời điểm ghi sổ** (`SL:941-962`: chỉ phiếu giữ có `creation ≤ posting_datetime`).
4. **Lô**: xuất lô đang giữ cho đơn khác, tồn lô sau xuất < phần lô giữ → lỗi (`stock/services/serial_batch_validation_service.py:207-260`). **Sê-ri** đã giữ cho đơn khác: lỗi "Sê-ri X ở kho Y nhưng đã giữ cho đơn bán Z" (`stock/doctype/serial_and_batch_bundle/services/validation.py:448-460`); chọn sê-ri tự động bỏ sê-ri đang giữ cho đơn khác (`stock/serial_batch_bundle/availability/reservations.py:78-118`, `get_other_doc_reserved_serials`).
5. **Huỷ phiếu giao**: trả `deliveredQty` về cho các phiếu giữ (`SC:1263-1275`, `give_back_stock_reservations` `SC:1532-1630`), **trước** khi đảo sổ kho (`DN:594` (rồi `DN:598`)), lần lượt: sê-ri/lô không bị phiếu giao khác giữ trước, rồi phiếu giữ theo số lượng, rồi phần còn lại.

### 2.8 "Tồn có thể bán" và các màn có số tồn

`Tồn có thể bán` trên dòng đơn bán nháp (cột đang có): khi `stockReservation` tắt giữ nguyên công thức hiện tại; khi bật: `actualQty − reservedStock` của kho đã chọn (số này là cái `SRE:924` tính, **không** trừ phần chưa giao của đơn khác nữa, vì phần đó đã vào `reservedStock` nếu đơn kia được giữ). Hai số cùng tồn tại ở ERPNext (`projected_qty` trừ `reserved_qty`; `reserved_stock` riêng ở báo cáo "Tồn kho" và bảng tồn mặt hàng `stock/dashboard/item_dashboard.py`): K58 thêm cột "Đang giữ" vào **bảng Tồn kho** của Kho (`stock_bins.reservedStock`) và báo cáo "Hàng đã giữ" (ERPNext `stock/report/reserved_stock`).

### 2.9 Trả hàng

- **Phiếu trả hàng không đụng phiếu giữ**: `update_stock_reservation_entries` thoát ngay khi `is_return` (`SC:1181-1183`). Hàng khách trả về chỉ làm tăng tồn.
- Cờ `dontReserveOnReturn` chỉ đổi con số **`reservedQty` của Bin** (số chưa giao của đơn mở, `SB:90-130`): bật thì `qty − delivered − returned` thay vì `qty − delivered`; **không** đổi phiếu giữ. Cờ thuộc Thiết lập bán hàng (`dot-0-nen.md:40` ghi "bỏ nếu không làm giữ chỗ": nay có giữ chỗ nên **bật lại** cột này ở K58).
- Phiếu giao bị huỷ: mục 2.7.5.

### 2.10 Nhận hàng đúng đơn bán, và Mua hàng

`auto_reserve_stock_for_sales_order_on_purchase` (`SS`/json): khi phiếu nhận hàng, hoá đơn mua cập nhật kho nhận hàng mua từ đơn mua **lập từ đơn bán**, giữ ngay cho đơn bán đó (`stock/doctype/purchase_receipt/services/reservation.py`, `from_voucher_type = purchaseReceipt`). Cần Mua hàng nối ngược "đơn mua từ đơn bán" (app đã có `materialRequest` với `purpose`, **chưa có** liên kết đơn mua đến dòng đơn bán). K58 **để cột và cờ, chưa dựng** (mục 11, câu 5).

### 2.11 Quyền (khoá) và dữ liệu

Khoá quyền mới: `stock.reservations` với hành động `view` (xem Giữ hàng), `create` (giữ), `cancel` (huỷ giữ); không có `edit`, `delete`, `submit`. Ánh xạ từ ERPNext: Stock User và Sales User đều có đủ (đọc, ghi, tạo, xác nhận, huỷ, xoá). Để vai trò **thủ kho** và **bán hàng** cùng giữ được, cấp `create`, `cancel` cho cả hai nhóm; việc cấp cho vai trò cụ thể làm ở trang Vai trò, **không seed** (AGENTS.md "Visible and manageable role assignments"). Trang xem theo `scope` phạm vi dữ liệu của đơn bán.
Không có trường tiền: **không cần nhóm `price`**. Người kho thấy đủ.

## 3. Soạn hàng (`pickLists`, `pickListItems`)

### 3.1 Bản chất

Danh sách soạn là phiếu cho thủ kho: lấy gì, ở kho nào (và lô, sê-ri nào), bao nhiêu, rồi ghi đã lấy bao nhiêu. Sau khi xác nhận, nó **giữ phần đã soạn khỏi những danh sách soạn khác** (giữ mềm), và có thể **giữ cứng** bằng phiếu giữ (3.8). Từ danh sách soạn lập **phiếu giao** (3.7) hoặc phiếu chuyển kho (3.9).
ERPNext: `naming_series` `STO-PICK-.YYYY.-` (`pick_list.json`), có thể xác nhận và huỷ; quyền chỉ **Stock User, Stock Manager, Manufacturing User, Manufacturing Manager** (không có Sales User). `Pick List Item` không có quyền riêng (bảng con).

### 3.2 Đầu phiếu `pickLists`

| ERPNext | Cột | Nhãn | Kiểu | Bắt buộc | Mặc định, ghi chú |
| --- | --- | --- | --- | --- | --- |
| `naming_series` | `code` | Số | | ✓ | `SH-{YYYY}-{#####}` (Soạn hàng) |
| `company` | `company` | Công ty | link | ✓ | |
| `purpose` | `purpose` | Mục đích | select | ✓ | `delivery` (Giao hàng), `materialTransfer` (Chuyển kho). Mặc định ERPNext là "Chuyển vật tư sản xuất": **K58 mặc định `delivery`** và không có giá trị thứ ba (Sản xuất) |
| `customer`, `customer_name` | `customer`, `customerName` | Khách hàng | link, chỉ đọc | khi giao | lấy từ đơn, hiện khi `purpose = delivery` (json `depends_on`) |
| `parent_warehouse` | `parentWarehouse` | Kho cha | link | | nếu nêu, chỉ chọn vị trí trong kho này và các kho con (`PL:793-803`) |
| `material_request` | `materialRequest` | Yêu cầu vật tư | link | | khi chuyển kho |
| `locations` | bảng `pickListItems` | Dòng soạn | bảng | ✓ | |
| `group_same_items` | `groupSameItems` | Gộp mặt hàng giống nhau khi in | boolean | | chỉ ảnh hưởng in (`PL:968-986`) |
| `consider_rejected_warehouses` | `considerRejectedWarehouses` | Tính cả kho hàng lỗi | boolean | | mặc định tắt; bật thì chọn vị trí cả ở kho hàng lỗi (`PL:2241-2252`, `PL:2080-2106`) |
| `pick_manually` | `pickManually` | Soạn tay (không tự gợi ý vị trí) | boolean | | bật thì `set_item_locations` không chạy khi lưu (`PL:180-187`) |
| `scan_mode`, `scan_barcode` | `scanMode`, `scanBarcode` | Chế độ quét | boolean, ô gõ | | bật thì **mọi dòng phải soạn đủ** mới xác nhận (`PL:423-436`); phụ thuộc `itemBarcodes` |
| `prompt_qty` | `promptQty` | Hỏi số lượng khi quét | boolean | | chỉ thao tác quét |
| `ignore_pricing_rule` | `ignorePricingRule` | Bỏ qua quy tắc giá | boolean | | chép vào phiếu giao khi lập từ danh sách; app **chưa có** quy tắc giá nên **bỏ cột** |
| `status` | `status` | Trạng thái | select | ✓ chỉ đọc | 3.5 |
| `delivery_status`, `per_delivered` | `deliveryStatus`, `progressDelivered` | Đã giao | select, percent | | máy điền từ phiếu giao (3.6) |
| `work_order`, `for_qty` | — | | | | thuộc Sản xuất, **không có** ở K58 |
| `amended_from` | `amendedFrom` | | | | sửa đổi sau huỷ (khung chứng từ chung) |

### 3.3 Dòng `pickListItems`

Từ `pick_list_item.json`:

| ERPNext | Cột | Nhãn | Kiểu | Ghi chú |
| --- | --- | --- | --- | --- |
| `item_code` | `itemCode` | Mặt hàng | link | ✓ |
| `item_name`, `description`, `item_group` | `itemName`, `description`, `itemGroup` | | chỉ đọc | chép từ mặt hàng |
| `warehouse` | `warehouse` | Kho lấy | link | ✓ khi lưu (`PL:296-319`, "Dòng n: thiếu kho"); cùng công ty (`PL:303-318`) |
| `qty` | `qty` | Cần soạn | decimal | ✓, mặc định 1; theo ĐVT của dòng |
| `uom`, `conversion_factor`, `stock_uom`, `stock_qty` | `uom`, `conversionFactor`, `stockUom`, `stockQty` | ĐVT, hệ số, ĐVT kho, SL kho | | `stockQty = qty × hệ số` làm tròn (`PL:135-158`); hệ số lấy từ dòng đơn bán gốc nếu có (`PL:160-178`) |
| `picked_qty` | `pickedQty` | Đã soạn | decimal | số thủ kho lấy thực tế; trống thì **khi xác nhận** lấy bằng `stockQty` (`PL:423-436`); số thực nhập tay được |
| `batch_no` | `batchNo` | Lô | link | khi `use_serial_batch_fields` |
| `serial_no` | `serialNo` | Sê-ri | text | mỗi dòng một số; app dùng bảng sê-ri của sổ kho hiện có thay vì text, như phiếu giao |
| `serial_and_batch_bundle`, `use_serial_batch_fields`, `pick_serial_and_batch`, `serial_batch_entries_html` | — | | | bộ gói sê-ri của ERPNext; app đã có bộ chọn lô, sê-ri của sổ kho nên **bỏ**, dùng cột `serialNo`, `batchNo` và bảng sê-ri |
| `sales_order`, `sales_order_item` | `salesOrder`, `salesOrderItem` | Đơn bán, dòng đơn | link, id | chỉ đọc |
| `material_request`, `material_request_item` | `materialRequest`, `materialRequestItem` | | | chỉ đọc |
| `product_bundle_item` | — | | | bỏ (không có hàng gói) |
| `stock_reserved_qty` | `stockReservedQty` | Đang giữ | decimal | chỉ đọc; tổng phiếu giữ sinh từ dòng này (`SRE:636-660`) |
| `delivered_qty` | `deliveredQty` | Đã giao | decimal | chỉ đọc; cộng từ dòng phiếu giao (3.6) |
| `transferred_qty` | `transferredQty` | Đã chuyển | decimal | chỉ đọc, cho chuyển kho |
| `actual_qty`, `company_total_stock` | `actualQty`, `companyTotalStock` | Tồn kho, Tồn công ty | decimal | chỉ đọc, hiện lúc lập từ đơn (`SOM:1119-1121`); không lưu |

### 3.4 Lập từ đơn bán (`SOM:1061-1190`)

Nút "Soạn hàng" trong "Tạo ▾" của đơn bán đã xác nhận (đăng ký bằng `registerCreateMenuEntry`, `client/lib/create-menu.ts`; mục này là một mục `to`, không phải `dialog`). **Chặn nếu đơn đang giữ hàng**: `validate_no_reserved_stock` (`PL:1247-1259`; `SOM:1137-1138`): "Đơn bán X đang giữ hàng, huỷ giữ rồi mới lập danh sách soạn" (`PICK_LIST_SALES_ORDER_RESERVED`). Đây là chỗ khó hiểu nhất của ERPNext: **hai đường đi loại trừ nhau**.
- Đường A: giữ hàng ngay từ đơn (Giữ hàng) rồi giao thẳng.
- Đường B: soạn hàng trước (danh sách soạn), rồi *từ danh sách soạn* giữ cứng phần đã soạn (3.8) rồi giao.

Dòng được đưa vào (`SOM:1128-1135`, `should_pick_order_item`): chưa giao hết (`|delivered| < |qty|`), không đóng dòng, không phải giao thẳng từ nhà cung cấp, **không phải hàng gói**, và `số cần soạn > 0`.
`Cần soạn` = `stock_qty − picked_qty − max(đã giao không qua danh sách soạn, 0)` (`SOM:1073-1075`, `SOM:1108-1116`). Đã soạn một nửa thì lập lần hai chỉ lấy nửa còn lại.
Đơn không có dòng cần soạn: lỗi (`validate`: "Nothing to pick").

Sau khi lập, **gợi ý vị trí** chạy ngay (3.5 `set_item_locations`).

### 3.5 Gợi ý vị trí, lô, sê-ri (`set_item_locations`, `PL:780-914`)

Chạy khi lưu nháp **trừ khi** `pickManually` (`PL:180-187`) và khi người dùng bấm "Lấy vị trí" (`get_item_locations`). Thứ tự:
1. Gom các dòng cùng (mặt hàng, ĐVT, kho, lô, nguồn) thành một lượng (`aggregate_item_qty`, `PL:929-960`). **Bỏ qua mặt hàng không phải hàng kho** (và không phải hàng gói).
2. Kho tìm: `parentWarehouse` và con; bỏ kho **Transit** (kho đang chuyển; `PL:916-927`); bỏ kho hàng lỗi nếu không tích `considerRejectedWarehouses`; **ưu tiên kho đã ghi trên dòng đơn** (`priority_warehouses = [kho của dòng]`, `PL:884`, `PL:1834-1855`).
3. Vị trí theo loại mặt hàng (`PL:1763-1832`):
   - Có **sê-ri và lô**: lô trước (FIFO), rồi sê-ri cũ nhất trong lô của kho (`PL:1937-1982`, `order by creation`).
   - Có **sê-ri**: các sê-ri của kho, cũ nhất trước (`PL:1985-2031`).
   - Có **lô**: các lô có tồn, theo `pick_serial_and_batch_based_on` (FIFO hoặc hết hạn trước) (`PL:2034-2077`).
   - Khác: các Bin có tồn dương, theo **ngày tạo Bin** (`order by bin.creation`, `PL:2080-2106`).
4. Trừ phần **đã giữ cho đơn khác** (không trừ phần của chính đơn nguồn): hàng không sê-ri/lô trừ `reserved_qty` theo kho (`PL:2109-2122`); hàng có sê-ri trừ từng sê-ri đã giữ (`PL:2125-2139`); hàng có lô qua `get_auto_batch_nos` (tính sẵn phần giữ).
5. Trừ phần **đang bị danh sách soạn khác giữ** (`filter_locations_by_picked_materials`, `PL:1903-1935`; `get_pick_list_holders` `PL:1418-1462`).
6. Chọn đủ số cần: nếu **một vị trí đủ cả số** thì lấy riêng vị trí đó (`PL:1843-1855`: `location.qty ≥ required` → dừng); nếu không thì lấy lần lượt các vị trí theo thứ tự đến đủ. Mặt hàng ĐVT số nguyên: giữ hết vị trí, ưu tiên kho ưu tiên, cắt theo từng dòng (`keep_all_locations`, `PL:871-876`, `PL:1704-1760`, làm tròn xuống `floor`).
7. Thiếu: cảnh báo nêu số thiếu "N đơn vị của X không có ở kho nào" và, nếu phần thiếu do danh sách khác giữ, **liệt kê các danh sách đang giữ** (`PL:1858-1900`). **Không chặn lưu**: phiếu vẫn lưu với phần tìm được.
8. Dòng đã có `pickedQty` (đã soạn tay) **được giữ nguyên**, chỉ dòng chưa soạn được tính lại (`PL:834-846`); khi xác nhận rồi bấm "Cập nhật vị trí" mà hết hàng thì dòng về `stockQty = 0, pickedQty = 0` và cảnh báo "Nhập kho thêm rồi cập nhật, hoặc huỷ" (`PL:889-905`).

### 3.6 Trạng thái và con số tiến độ (`SU:186-197`, `PL:609-614`, `PL:625-651`, `PL:1210-1220`)

| Điều kiện (xét từ trên xuống, **cái đứng cuối thắng**: `get_status` đảo thứ tự) | ERPNext | Tên | Chip |
| --- | --- | --- | --- |
| nháp | Draft | Nháp | `draft` |
| đã xác nhận | Open | Đang mở | `appr` |
| (chuyển kho) đã chuyển một phần | Partially Transferred | Chuyển một phần | `transit` |
| (giao hàng) `deliveryStatus = Partly Delivered` | Partly Delivered | Giao một phần | `transit` |
| (chuyển kho) đã chuyển đủ; hoặc (giao) `Fully Delivered` | Completed | Hoàn thành | `ok` |
| huỷ | Cancelled | Đã huỷ | `cancel` |

`progressDelivered` = `Σ delivered_qty / Σ picked_qty` của các dòng (`PL:1210-1220`, `_calculate_target_parent_percentage`).
Trên đơn bán: `per_picked` = `Σ picked_qty / Σ stock_qty` của các dòng hàng kho, không đóng (`selling/.../status.py:151-178`); vượt `stock_qty × (1 + overPickingAllowance%)` thì lỗi "Tổng soạn X lớn hơn đặt Y, chỉnh Cho soạn dư" (`:171-176`).

### 3.7 Luật kiểm khi lưu và xác nhận

Khi lưu (`PL:124-133`): `set_stock_qty`; ĐVT số nguyên; **không soạn lô đã hết hạn** (`PL:474-503`); `validate_stock_qty` (dưới); trạng thái sê-ri phải nằm đúng kho (`PL:321-349`); khớp đơn gốc (cùng công ty, `PL:351-361`).
- **Soạn không vượt tồn tự do** (`validate_free_stock_qty`, `PL:270-294`; hàng không lô): `tồn tự do = tồn Bin − đã bị danh sách soạn khác giữ − đã giữ cứng cho đơn khác` (`get_availability_row`, `PL:1663-1683`). Số soạn là `pickedQty` nếu có, không thì `stockQty` khi đã xác nhận (`PL:214-219`). Vượt: lỗi "Dòng n: đã soạn 40 lớn hơn tồn 30 ở kho W" (`PICK_LIST_INSUFFICIENT_STOCK`).
- **Hàng có lô**: tương tự, theo từng lô (`PL:220-245`).
- Khoá cố vấn: trên PostgreSQL, `transaction_advisory_lock(("pick-allocate", item_code))` theo thứ tự mặt hàng (`PL:189-194`) để hai người cùng gợi ý không chia trùng. App: khoá sổ kho theo mặt hàng (như 2.3), đúng khi nhiều tiến trình.
- Đơn gốc đã soạn xong 100%: lỗi "Dòng n: mặt hàng đã soạn xong" (`PL:363-372`).

Khi xác nhận (`PL:374-379`, `PL:464-472`):
- `purpose = delivery`: **đơn gốc không được đang giữ hàng** (`validate_sales_order`, `PL:414-422`).
- Chế độ quét: dòng soạn thiếu thì lỗi "Dòng n: soạn thiếu, còn cần N" (`PL:423-428`); không quét: dòng trống `pickedQty` lấy bằng `stockQty` (`PL:430-436`).
- Số sê-ri, lô đã chọn phải **đúng bằng số đã soạn** (`PL:437-449`).
- Rồi: ghi `picked_qty` lên dòng đơn bán (`PL:680-690`, `get_picked_items_qty`) với kiểm vượt (`PL:757-778`); `per_picked` của đơn (`PL:691-699`); trạng thái.

Sau khi xác nhận **không sửa được dòng nếu có phiếu giữ sinh từ nó** (`PL:535-541`: "huỷ giữ rồi mới sửa"). Cho "Cập nhật vị trí" (gợi ý lại) sau xác nhận.
Huỷ: huỷ phiếu giữ sinh từ nó (`PL:558-566`), tính lại `pickedQty` của đơn (`PL:542-557`). Chặn nếu đã có phiếu giao xác nhận lập từ nó: ERPNext để `ignore_linked_doctypes` gồm `Delivery Note` (`PL:543-548`) nên **không chặn**; phiếu giao còn đó, `pick_list_item` trỏ vào. Chọn: huỷ danh sách soạn khi phiếu giao đã xác nhận → **chặn** (khác ERPNext, mục 7).

### 3.8 Giữ hàng từ danh sách soạn

Nút "Giữ hàng" trên danh sách soạn đang mở (`PL:106-122` onload, `PL:710-743`): với mỗi dòng có đơn bán, tạo phiếu giữ của dòng đơn **ở đúng kho, lô, sê-ri đã soạn**, số = `pickedQty − stockReservedQty` (phần chưa giữ). Mang theo `fromVoucherType = pickList`, id danh sách, id dòng. Phiếu giữ ra đời **luôn giữ theo sê-ri/lô** nếu dòng có gói sê-ri, lô (`SRE:2155-2160`, `SRE:2175-2196`), ngược lại giữ theo số lượng.
- Chỉ danh sách mục đích giao hàng, đã xác nhận (`PL:1222-1245`: `has_unreserved_stock`, `has_reserved_stock`).
- Nút "Huỷ giữ" cạnh đó (`PL:745-755`) huỷ các phiếu sinh từ danh sách soạn.
- Dòng đã soạn mà đơn vẫn đang giữ riêng (đường A): lỗi 2.3 bước 2.

### 3.9 Tạo phiếu giao từ danh sách soạn (`PLM:30-93`, `PLM:252-347`)

- Nút "Tạo ▾ Phiếu giao hàng" trên danh sách soạn đã xác nhận, **mục đích giao hàng** (đăng ký `registerCreateMenuEntry` từ `pickList`).
- Gom các đơn bán của danh sách theo **khách và đầu phiếu giống nhau** (khách, địa chỉ, tiền tệ, bảng giá, thuế, chiết khấu, điều khoản thanh toán: `PLM:95-146`, `SALES_ORDER_HEADER_FIELDS`); mỗi nhóm một phiếu giao **nháp**, **có thể ra nhiều phiếu** (thông báo "đã tạo A và B", `PLM:80-93`). Dòng không có đơn bán (soạn tay không đơn) vào một phiếu riêng (`PLM:67-74`).
- Dòng phiếu giao: kho, lô, sê-ri **lấy từ dòng soạn**; số = `(pickedQty − deliveredQty) / hệ số` (`PLM:323-327`); dòng hết số thì bỏ (`PLM:331-337`); gắn `pickList`, `pickListItem` (`child_item.against_pick_list`, `pick_list_item`, `PLM:323-324`).
- Kiểm khi lưu phiếu giao: dòng `pickListItem` phải **đúng mặt hàng đã soạn** (`validate_against_pick_list_items`, `SC:1323-1346`). Phiếu giao nhận lô, sê-ri của dòng soạn thay vì chọn lại (`DN:319`, `set_serial_and_batch_bundle_from_pick_list`; app: dòng phiếu giao nhận thẳng `batchNo`, bảng sê-ri).
- Khi phiếu giao xác nhận hay huỷ: `delivered_qty` của dòng soạn cập nhật (`DN:204-216`, `status_updater`), trạng thái danh sách soạn cập nhật (`DN:557`, `DN:601`).
- Hai cột mới trên `deliveryNoteItems`: `pickList` (đã có tên ở `k2-chung-tu.md:91`, `:139`), `pickListItem`.
- **Chuyển kho** (`PLM:463-495`, mục đích `materialTransfer`): "Tạo phiếu chuyển kho" lập phiếu kho chuyển nháp từ các dòng, kho nguồn = kho lấy; gắn `materialRequest`, `transferredQty` cộng khi phiếu kho xác nhận. Cần đường `server/purchasing/request-commands.ts` (`purpose: 'materialTransfer'`). Lập danh sách soạn từ **Yêu cầu vật tư** dạng Chuyển (nút "Soạn hàng" trên yêu cầu): có trong ERPNext (`material_request` json, `PL:1269-1295`) và là cách `materialTransfer` ra đời. Gộp vào K58 nhưng đặt **sau** đường giao hàng (mục 11, câu 6).

## 4. Đóng gói (`packingSlips`, `packingSlipItems`)

### 4.1 Bản chất

Phiếu đóng gói **chỉ tồn tại trên phiếu giao nháp**: thủ kho xếp từng dòng phiếu giao vào các kiện, đánh số kiện (từ kiện số … đến kiện số …), cân. Không có sổ kho, không có đơn giá. In ra dán lên kiện.
ERPNext: `autoname MAT-PAC-.YYYY.-.#####`, **không có `status`**, quyền Stock User, Sales User, Item Manager, Stock Manager, Sales Manager (đọc, ghi, tạo, xác nhận, huỷ, xoá). Là chứng từ có xác nhận (`is_submittable`).

### 4.2 Đầu phiếu `packingSlips`

| ERPNext | Cột | Nhãn | Kiểu | Bắt buộc | Ghi chú |
| --- | --- | --- | --- | --- | --- |
| `naming_series` | `code` | Số | | ✓ | `DG-{YYYY}-{#####}` |
| `delivery_note` | `deliveryNote` | Phiếu giao hàng | link | ✓ | phải là **phiếu nháp** (`PS:89-93`) |
| `from_case_no` | `fromCaseNo` | Từ kiện số | int | ✓ | ≥ 1 (`PS:95-98`); trống thì lấy kiện kế tiếp (`PS:254-266`, `set_missing_values` `PS:208-221`) |
| `to_case_no` | `toCaseNo` | Đến kiện số | int | | trống = bằng `fromCaseNo` (`PS:99-102`); không nhỏ hơn `fromCaseNo` (`PS:103-105`) |
| `items` | bảng `packingSlipItems` | Hàng trong kiện | bảng | ✓ | |
| `net_weight_pkg`, `net_weight_uom` | `netWeight`, `netWeightUom` | Cân tịnh, ĐVT cân | decimal, link | chỉ đọc | máy tính (4.4) |
| `gross_weight_pkg`, `gross_weight_uom` | `grossWeight`, `grossWeightUom` | Cân cả bì | decimal, link | | trống thì lấy bằng cân tịnh (`PS:283-285`); ĐVT cân cả bì luôn bằng ĐVT cân tịnh (`PS:269-270`) |
| `letter_head` | `letterHead` | Tiêu đề thư | | | app không có; **bỏ** (mẫu in lấy trang đầu của công ty) |
| `amended_from` | `amendedFrom` | | | | |

**Kiện số là của cả phiếu giao**, không phải của từng phiếu đóng gói: "Từ kiện 1 đến kiện 3" nghĩa là các dòng trong phiếu này đóng chung vào ba kiện giống nhau (`PS:95-128`).

### 4.3 Dòng `packingSlipItems`

| ERPNext | Cột | Nhãn | Kiểu | Ghi chú |
| --- | --- | --- | --- | --- |
| `dn_detail` | `dnDetail` | Dòng phiếu giao | id | ✓ (không có `pi_detail`, mục 0) |
| `item_code`, `item_name`, `description` | `itemCode`, `itemName`, `description` | Mặt hàng | | chép từ dòng phiếu giao; `itemCode` phải đúng mặt hàng của dòng (`PS:186-193`) |
| `batch_no` | `batchNo` | Lô | | chép |
| `qty` | `qty` | Số lượng đóng | decimal | ✓ > 0 (`PS:132-136`) |
| `stock_uom` | `stockUom` | ĐVT | link | **ERPNext gán ĐVT của dòng phiếu giao vào đây** (`DNM:334`: `"uom": "stock_uom"`), đặt tên là ĐVT kho nhưng mang ĐVT bán; K58 gọi cột `uom` cho thật, giữ cùng nghĩa |
| `net_weight`, `weight_uom` | `netWeight`, `weightUom` | Cân tịnh một đơn vị, ĐVT cân | decimal, link | trống thì lấy từ mặt hàng `weight_per_unit × hệ số dòng phiếu giao` và `weight_uom` (`PS:208-221`) |
| `page_break` | `pageBreak` | Ngắt trang khi in | boolean | chỉ cho in |

**Tiền đề (cần làm trong K58): mặt hàng cần hai cột `weightPerUnit` và `weightUom`** (đã liệt kê K7, `k-thiet-lap.md:145-146`, chưa có ở `items`). Không có thì `netWeight` của dòng đóng gói phải gõ tay, không tự điền.

### 4.4 Luật kiểm (`PS:59-70`, `PS:129-206`, `PS:268-288`)

1. Phiếu giao phải **nháp** (`PS:89-93`); đã xác nhận thì không lập thêm.
2. Số kiện: 4.2. Với dải kiện nhiều số: **không trùng với phiếu đóng gói đã xác nhận khác của cùng phiếu giao**; nếu trùng báo "Kiện đã dùng. Thử từ kiện số N" với N = kiện cuối lớn nhất + 1 (`PS:107-128`).
3. Mỗi dòng đóng gói có `dnDetail` hợp lệ, thuộc đúng phiếu giao, đúng mặt hàng (`PS:138-149`, `PS:186-193`).
4. **Còn lại để đóng** = `qty dòng phiếu giao − packedQty` của dòng đó (`packedQty` là cột mới trên `deliveryNoteItems`, chỉ đọc, không chép khi sao). Dòng đóng gói không vượt "còn lại" (`PS:194-206`); **tổng các dòng đóng gói cùng một dòng phiếu giao trong phiếu này** cũng không vượt (`PS:150-163`). Lỗi: "Dòng n: tổng đóng 14 lớn hơn 12 còn lại cho X".
5. Dòng đã đóng đủ không đóng tiếp: "Dòng n: đã có phiếu đóng gói cho X" (`PS:194-198`).
6. Số nguyên khi ĐVT đòi (`PS:65-66`, `validate_uom_is_integer`).
7. **Mọi dòng đóng gói cùng ĐVT cân**, nếu khác thì lỗi "ĐVT cân khác nhau làm cân tịnh sai" (`PS:272-282`). `netWeight (phiếu) = Σ dòng.netWeight × dòng.qty`, làm tròn 2 chữ số (`PS:283`).

Khi xác nhận: cộng `packedQty` lên dòng phiếu giao (`PS:36-57`: `status_updater`, `target_field packed_qty`, `join_field dn_detail`; không kiểm vượt thêm ở tầng này vì đã kiểm ở bước 4).
Khi huỷ: **chặn nếu phiếu giao đã xác nhận** (`PS:75-85`), trừ khi huỷ do chính phiếu giao bị huỷ (`flags.cancelled_by_delivery_note`). Trừ `packedQty` về.

### 4.5 Luật trên phiếu giao

- Nút "Tạo ▾ Phiếu đóng gói" hiện trên phiếu giao **nháp** có dòng chưa đóng hết (`DN:684`, `DNP:28-33`; nút `stock/doctype/delivery_note/delivery_note.js:285-310`: điều kiện `docstatus == 0`, chưa là bản mới, `has_unpacked_items`, có quyền tạo). Phiếu đóng gói được lập sẵn mọi dòng còn lại (`qty − packedQty > 0`, không đóng dòng đã `closed`) (`DNM:310-360`).
- **Xác nhận phiếu giao** khi đã có phiếu đóng gói đã xác nhận: **mọi dòng đã đóng ít nhất một phần phải đóng đủ**: `packedQty ≠ qty` thì lỗi "Dòng n: số đóng phải bằng số trên dòng" (`DNP:15-26`, gọi từ `DN:329`, `DN:547`). **Dòng chưa đóng chút nào (`packedQty = 0`) được qua.** Không có phiếu đóng gói nào thì không kiểm.
- **Huỷ phiếu giao** tự huỷ mọi phiếu đóng gói đã xác nhận của nó (`DNP:35-47`, gọi ở `DN:600`), báo "Đã huỷ phiếu đóng gói".
- Phiếu giao bị sao (Tạo bản sao): không chép `packedQty` (`no_copy`).

## 5. Nối đơn bán, danh sách soạn, giữ hàng, phiếu giao, phiếu đóng gói

```
Đơn bán DBH ──giữ (a/b)──────────────► Giữ hàng GH ──trừ khi giao──┐
   │                                                                 ▼
   ├──Tạo ▾ Soạn hàng (đơn chưa giữ)──► Danh sách soạn SH ──Giữ hàng (3.8)──► Giữ hàng GH (fromVoucher = SH)
   │                                          │                                   │
   └──Tạo ▾ Phiếu giao hàng──────────────────┴─Tạo ▾ Phiếu giao hàng────────────► Phiếu giao PGH (nháp)
                                                                                   │ Tạo ▾ Phiếu đóng gói
                                                                                   ▼
                                                                         Phiếu đóng gói DG (nháp) ──xác nhận──► packedQty
```

Cột và bảng mới trên bảng đang có (một migration mới, **không sửa migration đã gộp**):
- `salesOrderItems`: `reserveStock` (boolean), `stockReservedQty`, `pickedQty` (decimal 0).
- `salesOrders`: `reserveStock`, `progressPicked` (`per_picked`).
- `deliveryNoteItems`: `pickList`, `pickListItem`, `packedQty`.
- `items`: `weightPerUnit`, `weightUom` (mục 4.3).
- `stockSettings`: các cột 1.2; `sellingSettings`: `dontReserveOnReturn`.
- `stock_bins.reservedStock` đã có (`k1-loi.md:76`): bắt đầu điền.
- Bảng mới: `stockReservations`, `stockReservationSerialBatch`, `pickLists`, `pickListItems`, `pickListItemSerials` (sê-ri của dòng soạn), `packingSlips`, `packingSlipItems`.

Mọi khoá chính, chỉ mục theo cột lọc của danh sách (đơn, kho, mặt hàng, trạng thái) và cột nối (`salesOrderItem`, `pickListItem`, `dnDetail`); Postgres trigram cho tìm số, theo `performance.md`. Tìm "tồn có thể giữ" của nhiều mặt hàng chạy **một câu lệnh** cho cả trang (như `availability.ts`), không từng dòng.

## 6. Số cho màn hình (số thật thay chữ)

- Dòng đơn: **"Đã giữ 40 trên 60 cái, còn thiếu 20"** = `reservedQty` trên `voucherQty` (đơn vị kho đổi sang ĐVT dòng, chia hệ số), "còn thiếu" = `voucherQty − đã giao × hệ số − đã giữ`.
- Phiếu giữ: **"Đã giao 15 trên 40 đã giữ, còn 25 đang chờ giao"**.
- Danh sách soạn: **"Đã soạn 32 trên 40 cái, còn thiếu 8"**; thiếu thì thêm **"Kho Dĩ An còn 6, 2 cái chưa tìm được"**; dòng bị chặn vì giữ: **"SH-… đang giữ 12 cái này"**.
- Phiếu đóng gói: **"Đã đóng 18 trên 24 dòng hàng, còn 6"**, **"Kiện 1 đến 2, cân tịnh 41,5 kg"**.

## 7. Chỗ khác ERPNext (có chủ đích)

1. Tên `Closed`, `Partially Used`, `consumed_qty`, `transferred_qty` của phiếu giữ không dùng (Sản xuất, Gia công).
2. `allowed_qty ≤ 0` lúc sửa: ERPNext tự huỷ phiếu và báo (`SRE:740-749`); app **báo lỗi, không tự huỷ**: tránh một lệnh sửa làm mất phiếu.
3. Danh sách soạn đã có phiếu giao xác nhận lập từ nó: ERPNext vẫn cho huỷ (`PL:543-548` bỏ qua liên kết Phiếu giao); app **chặn huỷ** (mục 3.7 cuối). Mã lỗi `PICK_LIST_HAS_DELIVERY`.
4. Chọn lô, sê-ri: bỏ LIFO (3.1).
5. Bộ gói sê-ri, lô của ERPNext (`serial_and_batch_bundle`) bỏ, dùng bảng sê-ri và cột `batchNo` của sổ kho hiện có (đã làm ở phiếu giao).
6. Quy tắc giá, hàng gói, Lệnh sản xuất: bỏ (mục 0).
7. `Stock Reservation Entry` ERPNext có `Draft` thoáng qua; app tạo là có hiệu lực, không có "Nháp" (2.4).
8. Công tắc tách ba (1.1).

## 8. Quyền

| Khoá | Hành động | Nhóm tiền | Ai (gợi ý, không seed) |
| --- | --- | --- | --- |
| `stock.reservations` | `view`, `create`, `cancel` | không có tiền | thủ kho, nhân viên bán hàng, trưởng phòng bán |
| `stock.pickLists` | `view`, `create`, `edit`, `submit`, `cancel` | không có tiền | thủ kho (ERPNext: Stock User, Stock Manager, Manufacturing User/Manager; không có Sales User) |
| `stock.packingSlips` | `view`, `create`, `edit`, `submit`, `cancel` | không có tiền | thủ kho và nhân viên bán (ERPNext: Stock User, Sales User, Item Manager, Stock Manager, Sales Manager) |

Cấu hình đối tượng, hành động, trang trong `client/pages/settings/permission-workspace.ts` theo `AGENTS.md`: tên hành động ngắn (`Xem`, `Tạo`, `Sửa`, `Xác nhận`, `Huỷ`); phạm vi dữ liệu `scopeTitles` theo **tên bảng** (`stockReservations`, `pickLists`, `packingSlips`), không theo ID chứng từ; **Giữ hàng không có `Xoá`**. Ba khoá có khoá duy nhất cho mã (`ALREADY_EXISTS`, bắt `isUniqueConstraintViolation`). Mọi tuyến `/api/stock/reservations|pick-lists|packing-slips` dùng `auth.required()` và kiểm quyền riêng.
**Người kho không thấy tiền:** ba chứng từ này **không có cột tiền** (số lượng, cân), nên không cần nhóm `price`; trên **phiếu giao** các cột tiền vẫn bị ẩn theo nhóm `price` (đợt 2). Danh sách soạn lập phiếu giao mà người kho không có nhóm `price` thì phiếu giao nháp **vẫn được lập**, đơn giá chép từ đơn bán lưu ở máy chủ, không trả về màn hình.

## 9. Sổ sách và luật Việt Nam

**Không có nghiệp vụ kế toán** ở cả ba chứng từ: không `StockLedgerService.post`, không `PostingService.post`, không dòng sổ nào. ERPNext cũng vậy: `SRE` chỉ cập nhật `delivered_qty`, `status` và Bin; `PL` chỉ cập nhật `picked_qty`, `delivered_qty`; `PS` chỉ cập nhật `packed_qty` (đọc `SRE:130-135`, `PL:464-472`, `PS:72-74`: không có `make_gl_entries` hay `update_stock_ledger`).
Hàng giữ vẫn **thuộc hàng tồn kho** của doanh nghiệp (chưa chuyển quyền sở hữu, chưa xuất kho): giá trị tồn, bảng "tổng hợp nhập xuất tồn" **không đổi** vì giữ, soạn, đóng gói. Chuyển quyền thật chỉ khi **Phiếu giao hàng** xác nhận.

Đối chiếu văn bản: chứng từ kế toán về hàng tồn kho gồm **Phiếu nhập kho (01-VT), Phiếu xuất kho (02-VT), Biên bản kiểm nghiệm (03-VT), Bảng kê chi tiết vật tư còn lại (04-VT), Biên bản kiểm kê (05-VT), Bảng kê mua hàng (06-VT)**:
- TT133: `storage/legal-sources/tt133/tt133full.txt:9341` ("2  Phiếu xuất kho  02-VT") và `:11073`.
- TT99: `storage/legal-sources/tt99/congbao/59631-1-20251563-156499.txt:1165-1166` ("1 Phiếu nhập kho 01-VT / 2 Phiếu xuất kho 02-VT").
Không có danh sách soạn, phiếu đóng gói, phiếu giữ hàng trong danh mục này, nên **ba chứng từ là chứng từ nội bộ**, không bắt buộc theo mẫu thông tư; không có mẫu in theo thông tư (khác phiếu nhận và phiếu giao).
Một ràng buộc có thật cho **phiếu giao**: 02-VT, hướng dẫn ghi (`tt133full.txt:11123-11150`): "Cột 1: số lượng theo yêu cầu xuất kho", "Cột 2: Thủ kho ghi số lượng thực tế xuất kho (số lượng thực tế xuất kho chỉ có thể bằng hoặc ít hơn số lượng yêu cầu)". Hệ quả cho K58: `Cho soạn dư (%)` (1.2) chỉ để thủ kho **lấy dư** ra khỏi giá; **số trên phiếu giao vẫn bị chặn vượt đơn** bởi `overDeliveryAllowance` của đợt 2 (`server/sales/delivery.ts:240`). Mặc định hai ngưỡng này đều bằng 0.
Mẫu in "Danh sách soạn" và "Phiếu đóng gói" **ERPNext có** (`stock/print_format/pick_list`; phiếu đóng gói dùng khung in mặc định): làm ở bước sau (mục 11, câu 7), không có luật, chỉ có bố cục.

## 10. Khoá, chạy hai tiến trình, hiệu năng

- Giữ hàng, gợi ý vị trí soạn, và xuất kho kiểm `reservedStock` **cùng một khoá** theo (mặt hàng, kho) trong giao dịch ghi (2.3, 3.7). Không dùng bộ nhớ riêng của tiến trình.
- `reservedStock` của Bin **tính lại bằng tổng** sau mỗi thay đổi một phiếu giữ (`BIN:196-205`), không cộng trừ dồn, để một lần ghi hỏng không làm sai mãi.
- Trang "Hàng đã giữ", "Danh sách soạn", "Phiếu đóng gói": con trỏ (keyset) theo `performance.md`, tổng đếm chỉ khi cần; ô tìm bằng chỉ mục trigram; "Tồn có thể giữ" cho cả bảng dòng trong **một** lần gọi.
- Gợi ý vị trí (`set_item_locations`) gom cả danh sách thành một lượt truy vấn theo mặt hàng, không một truy vấn mỗi dòng.

## 11. Cần điều phối chốt

1. **Ba công tắc hay một.** Tôi đề xuất ba (`stockReservation`, `pickLists`, `packingSlips`, mặc định tắt) vì ba phần dùng độc lập; ERPNext chỉ có một cờ cho giữ hàng. Một công tắc nếu muốn ít ô trong Thiết lập.
2. **Tên tiếng Việt và số chứng từ.** `Giữ hàng` (GH), `Danh sách soạn hàng` (SH), `Phiếu đóng gói` (DG). "Soạn hàng" dễ hiểu hơn "lấy hàng", nhưng "Danh sách soạn hàng" là tên bản dịch ERPNext tiếng Việt: chốt tên.
3. **Có cho sửa số giữ không.** ERPNext cho sửa số lượng và sê-ri/lô sau khi hiệu lực (`SRE:136-145`) với nhiều điều kiện (`SRE:675-695`). Tôi đề xuất **không làm** (huỷ rồi giữ lại), ít nhánh lỗi, ít khoá; nếu chủ muốn đúng ERPNext thì thêm hộp "Sửa số giữ".
4. **Đóng cả đơn bán còn hàng giữ.** ERPNext chặn đóng **dòng** (`SO:696-705`) nhưng không thấy chặn đóng **cả đơn** trong mã đọc được; phần giữ của đơn đã đóng tiếp tục chiếm tồn. Đề xuất: đóng đơn **chặn** nếu còn phiếu giữ (cùng lỗi với dòng). Chủ chốt có theo ERPNext (không chặn, để phần giữ nằm đó) hay chặn.
5. **Nhận hàng đúng đơn bán tự giữ** (`autoReserveStockForSalesOrderOnPurchase`). Cần Mua hàng nối ngược đơn mua tới dòng đơn bán, app chưa có. Đề xuất để cột và công tắc, **không dựng** ở K58, làm khi Mua hàng nối.
6. **Danh sách soạn mục đích Chuyển kho (từ Yêu cầu vật tư).** Có trong ERPNext, cần phiên Mua hàng sở hữu Yêu cầu vật tư đồng ý nút "Soạn hàng" trên yêu cầu dạng Chuyển. Đề xuất: làm sau đường giao hàng, và hỏi phiên Mua hàng trước khi thêm nút.
7. **Mẫu in.** Danh sách soạn (ERPNext có `print_format/pick_list`) và Phiếu đóng gói. Đề xuất: làm ở bước sau K58, cùng đợt mẫu in kho.
8. **Mã lỗi `PICK_LIST_HAS_DELIVERY` (chặn huỷ danh sách soạn khi đã có phiếu giao).** Khác ERPNext (mục 7.3). Đề xuất giữ chặn.
9. **Soạn dư.** Mặc định `Cho soạn dư (%) = 0`, giữ như ERPNext (trống). Có muốn mặc định 5%? Đề xuất 0 để 02-VT cột 2 ≤ cột 1.
10. **Phiếu giao tạo từ danh sách soạn với người kho không có nhóm `price`** (mục 8, cuối): chép đơn giá phía máy chủ, không hiện. Cần phiên Bán hàng đồng ý vì đụng `server/sales/delivery.ts`. Phiên Bán hàng giữ hoá đơn bán (đợt 3): K58 **không sửa file của họ**; phần cột `pickList`, `pickListItem`, `packedQty` trên `deliveryNoteItems` và nút trong "Tạo ▾" nhờ phiên đó làm hoặc cho phép.
11. **`weightPerUnit`, `weightUom` trên Mặt hàng** (4.3): thêm cột ở K58 hay để phiên Mặt hàng. Không có thì phiếu đóng gói nhập cân tay.
