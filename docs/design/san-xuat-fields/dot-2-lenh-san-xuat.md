# Đợt 2: Lệnh sản xuất (Work Order)

Phụ thuộc: đợt 1. Kiểm riêng: tạo lệnh từ BOM, thấy nguyên liệu và công đoạn sao ra, các trạng thái theo số đã làm (đợt 3, 5 cung cấp số).
Nguồn: `M/work_order/work_order.json` (`sales_order` :249, `sales_order_item` :465), `work_order_item`, `work_order_operation`; hành vi (ERPNext develop, số dòng đã mở nguồn kiểm 20/12/2026) `work_order.py:357` (validate), `:568` (validate_sales_order), `:747` (on_submit), `:761` (on_cancel), `:1055` (validate_cancel), `:1080` (validate_qty), `:1125` (validate_operations), `:1353` (update_work_order_qty_in_so); `services/status.py:141` (get_status), `:166` (_submitted_status), `:269` (_update_qty_for_purpose), `:390` (set_process_loss_qty), `:538` (update_work_order_qty_in_so), `:631` (qty_against_sales_order); `services/required_items.py:94` (set_required_items), `:194` (update_transferred_qty_for_required_items), `:278` (update_returned_qty), `:485` (update_consumed_qty_for_required_items), `:552` (add_additional_items); `services/operations.py:69` (calculate_operating_cost), `:274` (set_work_order_operations).

## Đầu lệnh `workOrder`

| Trường                                                                                 | Kiểu                                 | Bắt buộc | ERPNext                                                                                        | Hiện khi / ghi chú                                                                              |
| -------------------------------------------------------------------------------------- | ------------------------------------ | -------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| code                                                                                   | số theo Đánh số                      | có       | name                                                                                           |                                                                                                 |
| itemId                                                                                 | thành phẩm                           | có       | production_item                                                                                |                                                                                                 |
| bomId                                                                                  | BOM đã duyệt                         | có       | bom_no                                                                                         | mặc định BOM mặc định của mặt hàng                                                              |
| qty + uomId                                                                            | số + ĐVT (hai cột)                   | có       | qty, stock_uom                                                                                 | số cần làm                                                                                      |
| producedQty                                                                            | số, tự cộng từ phiếu nhập thành phẩm |          | produced_qty                                                                                   | chỉ đọc                                                                                         |
| processLossQty                                                                         | số, tự                               |          | process_loss_qty                                                                               | chỉ đọc; `status.py:390`                                                                        |
| materialTransferredForManufacturing                                                    | số, tự                               |          | material_transferred_for_manufacturing                                                         | chỉ đọc, từ đợt 3                                                                               |
| additionalTransferredQty                                                               | số, tự                               |          | additional_transferred_qty                                                                     | chỉ đọc, từ đợt 3                                                                               |
| wipWarehouseId                                                                         | kho xưởng                            | có       | wip_warehouse                                                                                  | mặc định thiết lập                                                                              |
| fgWarehouseId                                                                          | kho thành phẩm                       | có       | fg_warehouse                                                                                   | mặc định thiết lập                                                                              |
| sourceWarehouseId                                                                      | kho nguyên liệu                      | không    | source_warehouse                                                                               |                                                                                                 |
| skipTransfer                                                                           | bật/tắt                              | không    | skip_transfer                                                                                  | bật thì nhập thành phẩm lấy thẳng từ kho nguyên liệu, không qua kho xưởng                       |
| transferMaterialAgainst                                                                | chọn: Lệnh / Phiếu công đoạn         | không    | transfer_material_against                                                                      | khi `withOperations` và không `skipTransfer`                                                    |
| plannedStartDate, expectedEndDate                                                      | ngày giờ                             | không    | planned_start_date, expected_end_date                                                          | chỉ ghi, không hoạch định (hoãn)                                                                |
| status                                                                                 | chọn                                 |          | status                                                                                         | `Nháp, Chưa bắt đầu, Đang làm, Hoàn thành, Đóng, Huỷ` theo `status.py:141-166`                  |
| plannedOperatingCost, actualOperatingCost, additionalOperatingCost, totalOperatingCost | tiền                                 |          | planned_operating_cost, actual_operating_cost, additional_operating_cost, total_operating_cost | `operations.py:69`; ẩn khi tắt Kế toán nếu chỉ kế toán dùng; `additionalOperatingCost` nhập tay |

Không đưa: `production_plan`, `project`, `use_multi_level_bom`, `track_semi_finished_goods`, `reserve_stock`, `subcontracting_inward_order`, `required_items`'s `allow_alternative_item`.

## Nối từ đơn bán hàng (điều phối bổ sung 19/12/2026, theo ERPNext lõi)

ERPNext cho lập lệnh và yêu cầu nguyên liệu thẳng từ đơn bán; đây là lõi, không phải kế hoạch sản xuất.

| Trường / hành động                                     | ERPNext                                                                         | Ghi chú                                                                                                                                                                                                                                                             |
| ------------------------------------------------------ | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| salesOrderId trên lệnh                                 | work_order.json:249 `sales_order`                                               | không bắt buộc; kiểm bằng `work_order.py:568` validate_sales_order (đơn đã xác nhận, chưa đóng; thành phẩm có trên đơn)                                                                                                                                             |
| salesOrderLineId trên lệnh                             | work_order.json:465 `sales_order_item`                                          | dòng đơn được lệnh phục vụ                                                                                                                                                                                                                                          |
| workOrderQty, producedQty trên dòng đơn bán            | sales_order_item.json:722 `work_order_qty`, :777 `produced_qty`                 | chỉ đọc; cập nhật khi lệnh duyệt/huỷ và khi nhập thành phẩm (`work_order.py:1353` update_work_order_qty_in_so, `status.py:538`)                                                                                                                                     |
| "Tạo ▾ → Lệnh sản xuất" trên đơn bán đã xác nhận       | `sales_order.py:962` get_work_order_items, `mapper.py:925-956` make_work_orders | hộp chọn dòng: chỉ dòng có BOM mặc định, chưa đóng, số còn = số đặt − số đã lên lệnh; mỗi dòng chọn một lệnh nháp                                                                                                                                                   |
| "Tạo ▾ → Yêu cầu nguyên liệu" trên đơn bán đã xác nhận | `mapper.py:992` make_raw_material_request                                       | bung BOM các dòng chọn, trừ tồn có thể dùng; nguyên liệu đủ thì báo "không lập vì đã đủ"; tạo yêu cầu nguyên liệu (Mua hàng vòng 3) mục đích Mua (loại yêu cầu của Mua hàng chỉ có Mua, Chuyển kho, Xuất; ERPNext tạo yêu cầu loại Mua rồi duyệt ngay, app để nháp) |

Hai nút chỉ hiện khi bật Sản xuất; tắt Sản xuất thì đơn bán không có gì của sản xuất. Không phụ thuộc Kế toán.

## Dòng nguyên liệu cần `requiredItems`

| Trường              | Kiểu               | ERPNext          | Ghi chú                                                              |
| ------------------- | ------------------ | ---------------- | -------------------------------------------------------------------- |
| itemId              | mặt hàng           | item_code        | sao từ BOM, nhân tỷ lệ `qty / bom.quantity` (`required_items.py:94`) |
| requiredQty + uomId | số + ĐVT (hai cột) | required_qty     |                                                                      |
| transferredQty      | tự                 | transferred_qty  | `required_items.py:194`                                              |
| consumedQty         | tự                 | consumed_qty     | `required_items.py:485`                                              |
| returnedQty         | tự                 | returned_qty     | `required_items.py:278`                                              |
| sourceWarehouseId   | kho                | source_warehouse |                                                                      |
| operationId         | công đoạn          | operation        |                                                                      |

Thêm dòng nguyên liệu vào lệnh sau khi đã duyệt: ERPNext cho qua `add_additional_items` (`required_items.py:552`); app chỉ cho khi lệnh chưa Hoàn thành.

## Dòng công đoạn `operations`

| Trường                                    | Kiểu   | ERPNext                                       | Ghi chú                                                                 |
| ----------------------------------------- | ------ | --------------------------------------------- | ----------------------------------------------------------------------- |
| sequence, operationId, workstationId      |        | idx, operation, workstation                   | sao từ BOM                                                              |
| timeInMins, hourRate                      |        | time_in_mins, hour_rate                       |                                                                         |
| plannedOperatingCost, actualOperatingCost | tiền   | planned_operating_cost, actual_operating_cost | thực tế = tổng giờ ghi ở phiếu công đoạn x giá giờ (`operations.py:69`) |
| completedQty, processLossQty              | số, tự | completed_qty, process_loss_qty               | từ phiếu công đoạn (đợt 4)                                              |
| status                                    | chọn   | status                                        | Chưa làm, Đang làm, Hoàn thành                                          |

## Kiểm tra (theo ERPNext)

- `validate_qty` (`work_order.py:1080`): qty lớn hơn 0.
- Chỉ BOM đã duyệt và đang hoạt động; BOM có công đoạn thì `operations` bắt buộc (`:1125`).
- Không huỷ lệnh khi đã có phiếu xuất NVL hoặc nhập thành phẩm đã duyệt (`:1055`).

## Đã dựng (20/12/2026)

Máy chủ: bảng lệnh, dòng nguyên liệu, dòng công đoạn, hai cột `workOrderQty`/`producedQty` của dòng đơn bán; trạng thái, duyệt, hủy, dừng, chạy lại theo `work_order.py`/`status.py`; số lệnh qua Numbering; đường `workOrders/preview`, `boms/:id/usage`, `salesOrders/:id/workItems`, `.../workOrders`, `.../rawMaterialRequest`. Giao diện: danh sách, ngăn bản ghi (tab Nguyên liệu, Công đoạn), trang lập mới, nút "Tạo lệnh" và tab "Lệnh sản xuất" của định mức, khối "Dùng". Tiền nằm trong nhóm "Giá và chi phí" (xem manufacturing.md).

## Khác mẫu và lý do

1. Ngày kế hoạch/dự kiến là kiểu `date`, không phải giờ (ERPNext lưu datetime): hạng mục chưa cần giờ.
2. Lệnh chỉ có công đoạn khi bật "Cho dùng công đoạn" (theo yêu cầu đợt); ERPNext không đọc công tắc này ở lệnh.
3. Yêu cầu nguyên liệu từ đơn bán để ở nháp; ERPNext duyệt luôn.
4. Chưa làm (đợt 3 và 5 gộp): tab Tổng quan, tiến độ theo phiếu công việc, số đếm trên tab danh sách ("Đang làm 3, Trễ hạn 1"), tab "Chờ trả nguyên liệu", thêm nguyên liệu sau khi duyệt. Ô "Lệnh đang làm" của định mức hiện số, chưa là liên kết. Tab "Lệnh sản xuất" của định mức chưa có số đếm (số đếm làm luật 35 báo lỗi ở 390).
5. Giá công đoạn theo định tuyến không đưa vào nhóm giá được (đầu định tuyến không có trường tiền).
6. Người không có nhóm "Giá và chi phí" gửi trường tiền thì máy chủ trả 403 `GROUP_NOT_EDITABLE` (chặt hơn "bỏ qua").
7. Ảnh "không nhóm giá" chụp bằng cách chặn mô tả loại chứng từ trong trình duyệt; việc từ chối thật do kiểm thử máy chủ bảo đảm.
8. Nối từ đơn bán: hai mục "Tạo ▾ → Lệnh sản xuất / Yêu cầu nguyên liệu" đã gắn qua `registerCreateMenuEntry` (`client/pages/manufacturing/routes.ts`), mở hộp thoại chọn dòng (`from-order/menu-dialogs.tsx`) ngay trên ngăn đơn bán qua tuỳ chọn `dialog`, không còn trang/route `from-order`; mục chỉ hiện trên đơn đã duyệt, không `skipDeliveryNote`. Tạo xong hộp thoại đóng, đơn vẫn ở đó và cột "Đã ra lệnh" làm mới. Cột "Đã ra lệnh / Đã sản xuất" có trên bảng (1440), thẻ phone 390 của đơn bán chưa hiện vì `cardLines` thuộc Bán hàng. Lệnh nháp chưa tính vào "Đã ra lệnh" tới khi duyệt (ERPNext).
9. Bản ghi định mức và lệnh ở 390: Giá định mức, Dùng, Kế hoạch, Kho, Chi phí nằm sau thân bài và trước "Người" (đúng mẫu); thẻ dòng nguyên liệu, công đoạn, tab lệnh tự khai (`cardBody`), thiếu "dùng ở ..." của dòng định mức vì dòng định mức chưa có công đoạn và thiếu mã phiếu công việc ở thẻ công đoạn (đợt sau).

## Đối chiếu mẫu và bản dựng (ảnh cạnh nhau trong `storage/ui-workflow/san-xuat/dot-2/doi-chieu-*.png`)

| Trạng thái                          | Mẫu                      | Bản dựng                       | Kết quả                                                                                               |
| ----------------------------------- | ------------------------ | ------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Danh sách 1440                      | `lenh-list-1440`         | `lenh-list-kt-1440`            | xem doi-chieu-lenh-list-1440                                                                          |
| Lệnh chưa bắt đầu, Kế toán bật 1440 | `lenh-chua-bat-dau-1440` | `lenh-chua-bat-dau-kt-1440`    | khớp bố cục; khác: không có tab Tổng quan (đợt sau)                                                   |
| Lệnh chưa bắt đầu, Kế toán tắt 390  | `lenh-chua-bat-dau-390`  | `lenh-chua-bat-dau-kt-tat-390` | khớp thứ tự khối; khác: không có tab Tổng quan                                                        |
| Công đoạn 390                       | `lenh-cong-doan-kt-390`  | `lenh-cong-doan-kt-390`        | khớp bố cục thẻ; khác: không có mã phiếu công việc, nhãn Thời gian kế hoạch/Giá giờ vì lệnh chưa chạy |
| Định mức 390                        | `bom-mo-kt-390`          | `bom-mo-kt-390`                | khớp thứ tự khối; thẻ nguyên liệu không có "dùng ở"                                                   |
| Tab lệnh của định mức 390           | không có mẫu riêng       | `bom-lenh-kt-390`              | theo yêu cầu điều phối 20/12                                                                          |
| Không nhóm giá                      | `lenh-*`, `bom-mo`       | `*-khong-gia-*`                | không cột, khối, mục tiền                                                                             |
