# Đợt 3: Xuất nguyên liệu cho sản xuất (kể cả nguyên thùng, xuất thêm, trả thừa, tiêu hao)

Phụ thuộc: đợt 2. Kiểm riêng: xuất 1 thùng 20 kg cho lệnh cần 12 kg; xuất thêm; trả phần thừa sau khi lệnh Hoàn thành (cần đợt 5 để có "đã dùng", kiểm phần trả sau).
Nguồn: `S/services/material_transfer.py` (MaterialTransferForManufactureStockEntry `:310`, `validate_work_order_status_for_return :345`, `validate_returned_qty_within_work_order :359`, `get_returnable_qty :450`, `_validate_no_excess_transfer :488`, `_is_overproduction_allowed :575`, `_calculate_item_transfer_qty :589`, `update_job_card_and_work_order :690`); `S/services/manufacturing.py` (MaterialConsumptionForManufactureStockEntry `:1590`); `work_order/mapper.py:256` (make_stock_entry), `:918` (make_stock_return_entry); `work_order.js:348` (nút Return Components), `:1010-1045` (nút Additional Material Transfer); `work_order/services/required_items.py:650` (get_allowed_transfer_qty).

Một loại `manufactureTransfer` trên sổ kho `server/stock/`, bốn dạng chọn bằng cờ: chuyển thường, xuất thêm (`isAdditionalTransfer`, ERPNext `is_additional_transfer_entry`), trả thừa (`isReturn`, ERPNext `is_return`), và (khi bật `materialConsumption`) phiếu tiêu hao `manufactureConsumption` riêng (ERPNext purpose Material Consumption for Manufacture).

## Đầu phiếu

| Trường | Kiểu | Bắt buộc | ERPNext | Ghi chú |
|---|---|---|---|---|
| code | số theo Đánh số | có | name | |
| workOrderId | lệnh | có | work_order | trạng thái phải Chưa bắt đầu hoặc Đang làm; trả thừa thì Hoàn thành hoặc Đóng (`material_transfer.py:345`) |
| fromWarehouseId | kho nguyên liệu | có | from_warehouse | theo `skipTransfer` thì không tạo phiếu này |
| toWarehouseId | kho xưởng | có | to_warehouse | mặc định `wipWarehouseId` của lệnh |
| jobCardId | phiếu công đoạn | không | job_card | khi `transferMaterialAgainst` = Phiếu công đoạn |
| fgCompletedQty | số, tự | | fg_completed_qty | số thành phẩm mà đợt chuyển này phục vụ |
| isReturn, isAdditionalTransfer | cờ | | is_return, is_additional_transfer_entry | |
| postingDate | ngày | có | posting_date | |

## Dòng nguyên liệu

| Trường | Kiểu | Bắt buộc | ERPNext | Ghi chú |
|---|---|---|---|---|
| itemId | mặt hàng | có | item_code | |
| qty | số | có | qty | **sửa tay được** (đây là xuất nguyên thùng); mặc định = cần cho lệnh trừ đã chuyển |
| uomId | ĐVT, cột riêng | có | uom | chọn ĐVT quy đổi "Thùng" thì `stockQty = qty x factor` (1 Thùng = 20 kg) |
| stockQty | số, tự | | transfer_qty | |
| batchId, serialNos | lô, sê-ri | khi mặt hàng theo dõi | batch_no, serial_no | theo `stock.md` |
| rate, amount | tiền | tự | basic_rate, amount | giá bình quân kho nguồn |

## Kiểm tra theo ERPNext

- Xuất vượt mức: `_validate_no_excess_transfer` (`material_transfer.py:488-573`). Mức cho phép = `requiredQty` cộng `transferExtraMaterialsPercentage` (`required_items.py:650`; `work_order.py:712-717`). Bỏ kiểm khi `backflushRawMaterialsBasedOn` = "Material Transferred for Manufacture" (`S/services/stock_entry_base.py:27`, `bom/bom.py:2006`).
- Xuất thêm: nút "Additional Material Transfer" (`work_order.js:1010-1045`, hiện khi bật `transferExtraMaterialsPercentage` và còn phần được phép) tạo phiếu `isAdditionalTransfer`; số cộng vào `additionalTransferredQty` của lệnh (`work_order.py:661-675`), không bị mức cho phép chặn.
- Trả thừa: nút "Trả nguyên liệu" (`work_order.js:316-330`; `mapper.py:808`); sau Hoàn thành hoặc Đóng, hoặc khi phiếu gắn một phiếu công đoạn còn nháp (`material_transfer.py:345-357`); app đợt này chỉ làm trường hợp đầu, trường hợp phiếu công đoạn nháp làm ở đợt 4; trần = đã chuyển trừ đã dùng của từng mặt hàng, tính từ các phiếu chuyển và phiếu tiêu hao đã duyệt (`material_transfer.py:359-371`, `:450-461`); nút Return Components chỉ hiện khi còn phần chưa dùng (`work_order.js:340-352`). Chiều chuyển ngược: kho xưởng về `sourceWarehouseId` hoặc kho nguồn ban đầu của dòng.
- Khi duyệt: lệnh cập nhật `transferredQty`, `returnedQty` từng dòng (`required_items.py:194-213`, `:278-283`) và `materialTransferredForManufacturing`; trạng thái lệnh tính lại (`status.py:112` update_status, `:141` get_status).
- Khi bật `validateComponentsQuantitiesPerBom`: dòng nguyên liệu không được thấp hơn định mức BOM (ERPNext `validate_components_quantities_per_bom`, chỉ kiểm khi tiêu hao).

## Bút toán và Kế toán

- Kho nguồn và kho xưởng cùng TK kho (152): không bút toán (`stock.md`: chuyển kho cùng TK kho).
- Khác TK kho: Nợ TK kho xưởng / Có TK kho nguồn (khuôn `buildStockGl`).
- Tắt Kế toán: chỉ sổ kho; giá nguyên liệu chuyển theo giá bình quân.
- Trả thừa: ngược lại, vào kho theo giá đã xuất. Với TT99 phần nhập lại là hoàn chi phí 621 (Nợ 152 / Có 621, `59646-1-20251573-157499.txt:1371`) chỉ phát sinh nếu 621 đã ghi; vì NVL ở kho xưởng chưa vào 621 (ghi ở phiếu nhập thành phẩm, đợt 5) nên trả thừa chỉ là chuyển kho.

## Màn xuất nguyên thùng, cân trả (theo ERPNext, không thêm nút)

Nhập số trả thừa là nhập `qty` của dòng phiếu trả. Trên điện thoại chỉ một ô nhập (số trả kho) kèm dòng phụ tự tính số thực dùng (đã xuất trừ số trả); không thêm trường lưu (`san-xuat.md` mục 10, điểm 8; xem `san-xuat-ui.md`).
