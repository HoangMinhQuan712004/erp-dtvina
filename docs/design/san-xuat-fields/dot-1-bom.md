# Đợt 1: BOM (Định mức nguyên vật liệu)

Phụ thuộc: đợt 0. Kiểm riêng: tạo BOM có nguyên liệu và công đoạn, duyệt, xem giá BOM.
Nguồn: `M/bom/bom.json`, `M/bom_item/`, `M/bom_operation/` (v17). Hành vi: `bom/bom.py:1347` (validate_operations), `:1378` (set_process_loss_qty), `:1030` (validate_materials), `:789` (manage_default_bom), `:829-839` (validate_operations_enabled_in_manufacturing_settings), `:654-665` (set_operations_from_routing), `:1308-1320` (set_routing_operations, is_routing_changed_alone), `:1340` (validate_routing); `bom/services/costing.py:147` (calculate_cost), `:358` (get_good_qty = quantity trừ process_loss_qty); `bom/services/operations_cost.py:16`.

## Đầu BOM `bom`

| Trường | Kiểu | Bắt buộc | ERPNext | Hiện khi / ghi chú |
|---|---|---|---|---|
| code | số theo Đánh số | có | name | |
| itemId | thành phẩm | có | item | chỉ mặt hàng loại "tồn kho" |
| quantity + uomId | số + ĐVT (hai cột) | có | quantity, uom | số thành phẩm mà định mức nguyên liệu tính cho |
| isActive | bật/tắt | có | is_active | |
| isDefault | bật/tắt | có | is_default | một BOM mặc định mỗi mặt hàng |
| withOperations | bật/tắt | không | with_operations | bật thì hiện bảng công đoạn |
| processLossPercentage | % | không | process_loss_percentage (ERPNext cũng có `process_loss_qty`, tự tính) | hao hụt của thành phẩm; `goodQty = quantity - processLossQty` |
| currencyId | tiền | có | currency | theo công ty |
| rawMaterialCost, operatingCost, totalCost | tiền, tự tính | | raw_material_cost, operating_cost, total_cost | ẩn khi tắt Kế toán nếu tiền là giá vốn; xem dưới |
| description | text | không | | |

Giá BOM: ERPNext tính theo tuỳ chọn `rm_cost_as_per` (giá mua cuối, giá bình quân, danh sách giá). App dùng giá bình quân hiện tại của kho (khớp `stock.md`); các lựa chọn khác không đưa (ghi "Cần điều phối quyết" nếu muốn thêm).

## Dòng nguyên liệu `bomItems`

| Trường | Kiểu | Bắt buộc | ERPNext | Ghi chú |
|---|---|---|---|---|
| itemId | mặt hàng | có | item_code | |
| qty + uomId | số + ĐVT (hai cột) | có | qty, uom | quy đổi `factorOf` → `stockQty` |
| stockQty | tự tính | | stock_qty | |
| lossPercentage | % | không | không có dòng riêng; hao hụt nguyên liệu khai bằng cách nâng định mức | **Không thêm** (ERPNext không có); định mức đã bao gồm hao hụt |
| sourceWarehouseId | kho | không | source_warehouse | kho nguyên liệu mặc định |
| operationId | công đoạn | không | operation | chỉ hiện khi `withOperations`; nguyên liệu dùng ở công đoạn nào |
| rate, amount | tiền, tự tính | | rate, amount | |
| includeItemInManufacturing | bật/tắt | không | include_item_in_manufacturing | |

Không đưa: `allow_alternative_item`, `is_phantom_item`, `bom_no` (BOM con), `sourced_by_supplier`, `do_not_explode` (đều ngoài phạm vi: nhiều cấp, thay thế, phantom, gia công).

## Dòng công đoạn `bomOperations` (hiện khi `withOperations`)

| Trường | Kiểu | Bắt buộc | ERPNext | Ghi chú |
|---|---|---|---|---|
| sequence | số thứ tự | có | idx / sequence_id | thứ tự bắt buộc ở đợt 4 |
| operationId | công đoạn | có | operation | |
| workstationId | trạm | có | workstation | mặc định từ công đoạn |
| timeInMins | số phút | có | time_in_mins | thời gian cho `quantity` thành phẩm |
| hourRate, operatingCost | tiền | tự tính | hour_rate, operating_cost | `operatingCost = hourRate * timeInMins / 60` |
| batchSize | số | không | batch_size | không đưa ở đợt này (ngoài phạm vi) |

`validate_operations` ở ERPNext (`bom.py:1347`): bắt buộc có công đoạn khi bật `with_operations`, chỉ hỏi lúc duyệt (docstatus 1); mỗi dòng cần công đoạn, trạm và thời gian lớn hơn 0. App giữ y vậy.

## Hành vi

Duyệt BOM = khoá. Một mặt hàng nhiều BOM, một mặc định. Không có BOM nhiều cấp. Sửa BOM đã duyệt: tạo BOM mới (ERPNext "Update Cost" chỉ cập nhật giá; bản sao theo khuôn Mua hàng).

## Công tắc "Cho dùng công đoạn" (bổ sung 19/12/2026, theo ERPNext develop 18/12)

Thiết lập sản xuất có `enableOperationsAndJobCards` (`manufacturing_settings.json` 264-269), mặc định tắt. `validate_operations_enabled_in_manufacturing_settings` (`bom.py:829-839`) chặn bật `withOperations` trên BOM khi công tắc tắt, trừ BOM đã bật từ trước (`doc_before_save.with_operations`): BOM đó vẫn lưu được. Máy chủ làm đúng như vậy (lý do lỗi `ACCOUNTING_MFG_BOM_OPERATIONS_OFF`, 400, ở trường `withOperations`). Màn BOM: công tắc tắt thì ô "Có công đoạn" bị khoá, một dòng chữ chỉ chỗ bật ở Thiết lập, Sản xuất; BOM đã có công đoạn thì ô vẫn bật được và tắt được. Migration `202612250310_manufacturing_operations_switch`.

## Quy trình công đoạn (bổ sung 19/12/2026, chủ dự án đồng ý đưa vào đợt này)

Danh mục `routing` theo `manufacturing/doctype/routing`: tên (duy nhất, 409 khi trùng), ngưng dùng (cờ `active` chung của danh mục), bảng công đoạn cùng kiểu dòng với `bomOperations` (một khai báo `operationLine` cho cả hai, và một thành phần `OperationLines` vẽ cả hai bảng). Mã theo trang Đánh số, `QT{##}`. Luật máy chủ (`routing.py`): `set_routing_id` (dòng không có thứ tự thì theo dòng trước, dòng lùi lại thì từ chối `ACCOUNTING_MFG_ROUTING_SEQUENCE`), giá giờ của dòng trống lấy từ trạm, chi phí = giá giờ x phút / 60. Với Kế toán tắt, giá giờ và chi phí của dòng bị ẩn như ở BOM.

BOM có ô `routingId` ("Quy trình công đoạn", hiện khi bật "Có công đoạn", `bom.json` 289-293):
- Chọn hoặc đổi quy trình ở màn thì bảng công đoạn điền lại từ quy trình (`bom.js` 742-751); bật "Có công đoạn" khi đã có quy trình mà chưa có dòng cũng điền (`bom.js` 297). Sau khi điền, từng dòng vẫn sửa được.
- Máy chủ khi lưu điền lại nếu bảng đang trống hoặc chỉ đổi quy trình mà dòng chưa bị sửa (`set_routing_operations`, `is_routing_changed_alone`: so thứ tự, công đoạn, trạm, phút, giá giờ với bản đã lưu; chi phí không so).
- Quy trình đã ngưng dùng không chọn được (`validate_routing`, `ACCOUNTING_MFG_BOM_ROUTING_OFF`); chỉ hỏi khi quy trình được chọn mới, nên BOM đã giữ quy trình sau đó bị ngưng vẫn lưu được.
- Menu: nhóm Danh mục của Sản xuất, cạnh Công đoạn và Trạm. Workspace Manufacturing của ERPNext để liên kết Routing không kèm điều kiện, nên menu luôn hiện khi bật Sản xuất, không phụ thuộc công tắc "Cho dùng công đoạn". Migration `202612250320_manufacturing_routing`.

## Đã dựng (19/12/2026)

Ảnh nằm ở `storage/ui-workflow/san-xuat/dot-1/` (`bom-*-kt-<rộng>.png` Kế toán bật, `bom-*-kt-tat-<rộng>.png` Kế toán tắt, `qt-*` là Quy trình công đoạn; bốn bề rộng 1440, 1024, 768, 390). Mỗi bảng có nút "Cấu hình cột", cột có đường kẻ mảnh, Số lượng và ĐVT là hai cột. Cặp ảnh mock và bản dựng so ở 1440 và 390.

| Trạng thái | Mock | Bản dựng | Lệch và lý do |
|---|---|---|---|
| Menu Sản xuất | "Định mức (BOM)" là một dòng riêng trong menu, Thiết lập có Công đoạn, Trạm, Quy trình công đoạn | Giống; các màn chưa dựng (Lệnh, Phiếu công đoạn…) ẩn | Không |
| Danh sách, có dữ liệu (`bom-ds`) | Bốn tab Đang dùng, Nháp, Ngừng dùng, Tất cả; cột Số, Thành phẩm kèm chip Mặc định, Trạng thái, Tính cho, ĐVT, Công đoạn, Giá định mức | Giống; ô Công đoạn để trống khi không có công đoạn (không chữ "Không có" trong cột số, luật 22b); giá làm tròn đồng | Không |
| Danh sách, rỗng | Biểu tượng, một câu, nút Tạo định mức | Giống | Không |
| Đầu bản ghi (`bom-mo`) | Số, chip Đang dùng, chip Mặc định; Thành phẩm là liên kết tới mặt hàng; Tính cho; Hao hụt thành phẩm; tab có số đếm | Giống | "Tạo lệnh" và tab Lệnh sản xuất để sang đợt 2 |
| Tab Nguyên liệu | Bảng nguyên liệu có dòng Cộng; cột phải Giá định mức | Giống; cột phải thêm "Dùng: Duyệt ngày, người" | Lệnh đang làm, Lệnh đã xong tháng này sang đợt 2 |
| Tab Công đoạn (`bom-cong-doan`) | Cột "Thời gian cho 1.000 cái", đọc "1 giờ", "40 phút", "1 giờ 15 phút", Cộng "3 giờ 45 phút" | Giống; ô nhập khi nháp vẫn là phút, tiêu đề "Thời gian (phút)"; tên trạm không xuống dòng; ô canh giữa theo chiều dọc; chi phí từng dòng in thường, chỉ dòng Cộng đậm | Không |
| Không công đoạn (`bom-khong-cd`) | Không có tab Công đoạn; hộp thông tin "Định mức không có công đoạn…"; thẻ nguyên liệu ở 390 một hàng: tên đậm trái, "510 tờ" phải | Giống | Không |
| Nháp (`bom-nhap`) | Sửa tại chỗ, thanh lưu hiện sau thay đổi đầu tiên | Giống | Không |
| Tạo mới (`bom-moi`) | Ngăn tạo với công tắc Có công đoạn, Quy trình công đoạn, Mặc định | Giống; "Có công đoạn" tắt kèm dòng chỉ về Thiết lập khi công tắc hệ thống tắt | Theo yêu cầu bổ sung |
| Quy trình công đoạn: danh sách, bản ghi (`qt-ds`, `qt-mo`) | Danh mục trong nhóm Thiết lập, bảng công đoạn sửa tại chỗ | Giống | Không |
| Kế toán tắt | Không thấy giá, chi phí | Các ô và cột giá ẩn; cột phải không có Giá định mức; menu "…" không có "Cập nhật giá" | Không |

## Cập nhật giá (bổ sung 19/12/2026)

ERPNext có nút "Update Cost" trong nhóm Actions của BOM chưa huỷ (bom.js:369-376; `update_cost`, bom.py:1416). Bản dựng: mục "Cập nhật giá" trong menu "…" của định mức đã duyệt, chỉ khi Kế toán bật. Nó tính lại giá nguyên liệu theo giá bình quân kho hiện tại và giá giờ của trạm hiện tại, ghi vào các dòng và đầu định mức, ghi `costUpdatedAt` (giờ của máy chủ) và một dòng trong Nhật ký (đường `PATCH` của định mức đã duyệt, trường `costUpdatedAt` nằm trong `afterApproval`). Định mức đã huỷ thì bị từ chối. Giá định mức hiển thị là số đã lưu lúc duyệt hoặc lần cập nhật gần nhất; không làm "Update BOM Cost Automatically". Cột `approvedById`, `approvedAt`, `costUpdatedAt` do migration `202612250330` thêm; khối "Dùng" của cột phải đọc ngày và người duyệt từ đó.
