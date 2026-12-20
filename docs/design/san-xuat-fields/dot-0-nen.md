# Đợt 0: nền Sản xuất

Phụ thuộc: không. Kiểm riêng: bật công tắc `manufacturing`, tạo Công đoạn và Trạm, đổi thiết lập, thấy mục menu.
Ký hiệu: `M/` = `erpnext/manufacturing/doctype/` trong container v17 (xem `san-xuat.md`). Tên trường app viết camelCase; cột "ERPNext" là tên gốc. Khi tắt Kế toán: các trường TK ẩn (`hiddenFields`), tự điền.

## Công tắc

`manufacturing` thêm vào `FEATURE_KEYS` (`server/features/manifest.ts`): `needs: ['stock']`, `startsOff`. Giá thành kỳ có `typesNeeding: ['accounting']`. Ngành `manufacturing` của Loại công ty (`loai-cong-ty-plan.md:99`) bật khoá này.

## Công đoạn `operation` (danh mục), ERPNext `M/operation/operation.json`

| Trường | Kiểu | Bắt buộc | ERPNext | Hiện khi |
|---|---|---|---|---|
| code | số theo trang Đánh số | có | name | luôn |
| name | text, duy nhất | có | name | luôn |
| defaultWorkstationId | liên kết Trạm | không | workstation | luôn |
| description | text dài | không | description | luôn |

Không đưa: `is_corrective_operation`, `create_job_card_based_on_batch_size`, `quality_inspection_template`, `sub_operations` (ngoài phạm vi, `san-xuat.md` mục 1).

## Trạm `workstation` (danh mục), ERPNext `M/workstation/workstation.json`

| Trường | Kiểu | Bắt buộc | ERPNext | Hiện khi |
|---|---|---|---|---|
| code, name | text | có | workstation_name | luôn |
| hourRate | tiền, chi phí mỗi giờ | không (0) | hour_rate | luôn |
| hourRateElectricity, hourRateConsumable, hourRateRent, hourRateLabour | tiền | không | workstation_cost (Workstation Cost, thành phần chi phí giờ) | khi bật Kế toán (để tách TK) |
| operatingComponentAccountId | TK chi phí theo thành phần | không | get_component_account | khi bật Kế toán |
| normalCapacityHours | số giờ kỳ | không | không có (luật: SXC cố định theo công suất bình thường, TT99 A:509) | khi bật Kế toán |
| workingHours | lịch ngày | không | working_hours | Hoãn (hoạch định công suất) |
| warehouseId | kho xưởng mặc định | không | warehouse | luôn |

`hourRate` ERPNext là tổng các thành phần (`workstation.json`, kiểm lại khi viết). Chọn một: nhập tổng, hoặc nhập từng thành phần thì tổng tự tính. `normalCapacityHours` là trường luật bắt buộc, không có ở ERPNext (ghi "luật bắt buộc" khi duyệt).

## Thiết lập Sản xuất `manufacturingSettings` (một dòng), ERPNext `M/manufacturing_settings/manufacturing_settings.json`

Chỉ đưa các trường dùng ở các đợt sau:

| Trường | Kiểu | Mặc định | ERPNext | Dùng ở |
|---|---|---|---|---|
| overproductionPercentageForWorkOrder | % | 0 | overproduction_percentage_for_work_order | đợt 2, 5 |
| transferExtraMaterialsPercentage | % | 0 | transfer_extra_materials_percentage (qua `status.py:284`) | đợt 3 |
| backflushRawMaterialsBasedOn | chọn: BOM / Material Transferred for Manufacture | BOM | backflush_raw_materials_based_on | đợt 3, 5 |
| materialConsumption | bật/tắt | tắt | material_consumption | đợt 3 |
| validateComponentsQuantitiesPerBom | bật/tắt | tắt | validate_components_quantities_per_bom | đợt 3 |
| enableOperationsAndJobCards | bật/tắt | **tắt** | enable_operations_and_job_cards (`manufacturing_settings.json` 264-269, nhãn "Enable Operations & Job Cards", mô tả "Allows operations in a BOM. Work Orders make Job Cards for these operations.") | đợt 1 (chặn bật `withOperations` ở BOM, `bom.py:829-839`), đợt 2 và 4 |
| defaultWipWarehouseId, defaultFgWarehouseId | kho | trống | default_wip_warehouse, default_fg_warehouse | đợt 2 |
| defaultOperatingCostAccountId | TK | theo chart | default_operating_cost_account | đợt 5, chỉ khi bật Kế toán |

Công tắc `enableOperationsAndJobCards` thêm ở đợt 1 bằng migration `202612250310_manufacturing_operations_switch` (nhãn trên màn: "Cho dùng công đoạn", mặc định tắt như ERPNext). Cài đặt khác của ERPNext (capacity planning, mins between operations, allow production on holidays, disable capacity planning) thuộc phần hoãn, không đưa.

## Đánh số và quyền

Đăng ký 8 loại trên trang Đánh số với mẫu mặc định (tiền tố ở `san-xuat.md` mục 6). Quyền: nhóm "Sản xuất" trong `client/pages/settings/permission-workspace.ts`; hành động `Xem`, `Tạo`, `Sửa`, `Xoá`, ngắn gọn; thêm `Đóng`, `Hoàn thành` cho lệnh; mỗi khoá kinh doanh có ràng buộc duy nhất ở migration (xem AGENTS.md).

## Đã dựng (2026-12-19)

- Công tắc `manufacturing`, hai danh mục Công đoạn và Trạm, nhóm thiết lập `manufacturing`, quyền `manufacturing.settings`, chín loại cùng mẫu đánh số, mục Sản xuất trong menu. Chi tiết ở `.agents/rules/manufacturing.md`.
- Ngăn Trạm: khổ rộng như ngăn phiếu (mép trái 288px ở 1440), đầu có Kho xưởng; biểu mẫu luôn mở cho người sửa được, mỗi số chỉ ở biểu mẫu (nhóm Giá giờ: ô Giá giờ tự cộng các thành phần và chỉ đọc khi đã khai một thành phần, `readOnlyWhen` và `form-derive.ts`). Chưa có cột phải: theo luật 27 nó chỉ có khi mang số riêng, sẽ là "tháng này đã chạy" ở đợt 4; khi đó Người nằm ở đó.
- Chưa dựng, chờ đợt sau có dữ liệu: tab "Phiếu công đoạn tháng này" và cột Giờ của ngăn Trạm, cột "Giờ tháng này" của danh sách, "Công suất: tháng này đã chạy", "Công đoạn mặc định" ở đầu ngăn Trạm, "Định mức đang dùng" của Công đoạn, số lần bị chặn ở đầu trang thiết lập (đợt 4 cho phiếu công đoạn).
