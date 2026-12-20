# Sản xuất

Thiết kế: `docs/design/san-xuat.md`, `san-xuat-ui.md`, `san-xuat-mau.md`, đợt 0 ở `docs/design/san-xuat-fields/dot-0-nen.md`. Đợt 0 chỉ dựng nền; mỗi đợt sau thêm trường, dòng và quy trình bằng migration riêng.

## Phần nào ở đâu

- Dịch vụ trong `server/manufacturing/` (luật ở `rules.ts`, loại ở `types.ts`, thiết lập đọc có kiểu ở `settings.ts`, mã lỗi ở `error-reasons.ts`, quyền ở `access.ts`); route chỉ gọi dịch vụ. `server/providers/manufacturing.ts` đăng ký loại, luật và quyền.
- Migration `202612250100_manufacturing_foundation.ts` tạo `workstations`, `operations`, `manufacturingSettings` (một dòng `main`) và bảy bảng khung chứng từ. Mã duy nhất: `uq_workstations_code|name`, `uq_operations_code|name`; trùng thì 409 `ALREADY_EXISTS` (lý do `NUMBER_TAKEN`).
- Số và mã đều của trang Đánh số (không có ô dãy số riêng): Trạm `TR-{###}`, Công đoạn `CD{##}`, chứng từ `DM`, `LSX`, `CD`, `XNL`, `NTP`, `TH`, `GT` dạng `<KEY>-{YYYY}-{#####}` theo `postingDate`. Tiền tố `TH` (phiếu tiêu hao) do ta chọn vì thiết kế không nêu.
- Màn: Công đoạn và Trạm là danh mục trong module `manufacturing` (`client/pages/catalogs/modules.ts`, `config.ts`); thiết lập ở `/settings/general/manufacturing` (`client/pages/settings/general/groups.ts`, nhóm `manufacturing`); chữ ở `client/locales/manufacturing/`.

## Kế toán tắt hay bật

- Giá giờ của trạm: ERPNext tính bằng tổng các thành phần (Nhân công, Điện, Khấu hao máy, Vật tư phụ). Luật `hourRateOf`: có thành phần thì giá giờ = tổng; không thì lấy số gõ. Khi Kế toán tắt chỉ còn ô giá giờ gộp.
- Chỉ Kế toán bật mới có: các thành phần giá giờ, tài khoản chi phí của trạm, công suất bình thường, và `defaultOperatingCostAccountId` ở thiết lập. Xem `features.md` mục Sản xuất đợt 0.
- Công suất bình thường lớn hơn 0 và không quá 744 giờ/tháng; kho và tài khoản của trạm phải là nút lá; công đoạn chỉ nhận trạm mặc định còn hoạt động.

## Đợt 1: Định mức (BOM) và Quy trình công đoạn

Đặc tả `docs/design/san-xuat-fields/dot-1-bom.md`; hành vi theo ERPNext develop 18/12 (số dòng ở đầu đặc tả).

- Migration: `202612250300_manufacturing_bom` (đầu BOM + `bomItems` + `bomOperations`), `202612250310_manufacturing_operations_switch` (công tắc `enableOperationsAndJobCards` ở `manufacturingSettings`, mặc định tắt), `202612250320_manufacturing_routing` (`routings`, `routingOperations`, `boms.routingId`), `202612250330_manufacturing_bom_approval_facts` (`approvedById`, `approvedAt`, `costUpdatedAt`), `202612250340_manufacturing_trigram_indexes` (chỉ mục trigram PostgreSQL của ba danh mục và sáu vỏ chứng từ). Không sửa các migration này sau khi merge: sửa bằng migration mới.
- Máy chủ ở `server/manufacturing/`: `bom-types.ts` (khai báo; `operationLine()` là một khai báo dòng công đoạn dùng cho cả BOM và Quy trình), `bom.ts` (`buildBom`, `bomRules`: kiểm tra, quy đổi, hao hụt, giá, điền công đoạn từ quy trình), `bom-cost.ts` (giá như `costing.py`), `bom-approval.ts` (BOM mặc định, `manage_default_bom`, sau duyệt chỉ đổi `isActive`/`isDefault`/`description`/`costUpdatedAt`; `costUpdatedAt` là "Cập nhật giá" (`updateBomCost`, ERPNext `update_cost`): tính lại giá bình quân và giá giờ hiện tại, chỉ khi Kế toán bật, định mức đã huỷ thì từ chối; bước duyệt ghi `approvedById`, `approvedAt` cho khối "Dùng"), `bom-explode.ts` (`explodeBom`, `defaultBomOf`, `qtyBeforeProcessLoss`: hàm dịch vụ dùng lại cho Lệnh sản xuất ở đợt 2), `routing.ts`/`routing-types.ts`. Không có route riêng: BOM và Quy trình đi qua `/api/documents/:type/...` (đã có `auth.required()` và quyền `doc.bom`, `doc.routing`).
- "Đang dùng" và "Ngừng dùng" là BOM đã duyệt với `isActive` bật hoặc tắt (như `allow_on_submit` của ERPNext), không phải trạng thái mới. Mỗi mặt hàng một BOM mặc định, giữ bằng khoá hàng của mặt hàng trong dịch vụ (chỉ xét BOM đã duyệt và đang dùng), không bằng chỉ mục duy nhất một phần vì BOM nháp chỉ mang nguyện vọng làm mặc định.
- Giá dòng nguyên liệu lấy bình quân kho, rồi giá cuối sổ kho, rồi giá vốn của mặt hàng (không lấy số gõ vào). Tiền (đơn giá, thành tiền, giá giờ, chi phí, tổng) vẫn tính và lưu khi Kế toán tắt, chỉ bị ẩn khi đọc (`hiddenFields.bom`, `hiddenFields.routing` ở `server/features/manifest.ts`).
- "Có công đoạn" chỉ bật được khi Thiết lập sản xuất bật "Cho dùng công đoạn" (BOM đã có công đoạn thì giữ). BOM chọn Quy trình thì bảng công đoạn điền từ quy trình; quy trình ngưng dùng không chọn được.
- Màn: `client/pages/manufacturing/` (`routes.ts`, `operation-lines.tsx` là bảng công đoạn dùng chung cho BOM và Quy trình, `routing-lines.tsx`, `bom/`: `list-page`, `create`, `record-drawer`, `fields`, `model`, `status`). Menu "Định mức (BOM)" là dòng riêng của menu Sản xuất (như mock, `module-map.ts` cũng để nó ngoài nhóm Thiết lập); Quy trình công đoạn trong nhóm Danh mục (`catalogs/modules.ts`, `config.ts`, `parts.ts`). Mọi bảng dòng là `DocLines` (cấu hình cột, kéo rộng, đổi chỗ); số lượng và ĐVT là hai cột.
- Chưa có ở đợt 1 vì thuộc đợt sau: nút "Tạo lệnh", tab "Lệnh sản xuất", "Lệnh đang làm/đã xong" ở ngăn BOM. Giá BOM trên ngăn là số lưu lúc lưu/duyệt (bình quân kho lúc đó), không tính lại mỗi lần mở.
- Quy tắc bảng của chủ dự án (19/12/2026, `san-xuat-mau.md` mục "Sửa theo quy tắc bảng"): mọi bảng Sản xuất đủ cấu hình cột, sắp xếp, kéo rộng, đổi chỗ, không cắt tên/số tiền/số chứng từ, số lượng và ĐVT hai cột.

## Đợt 2: Lệnh sản xuất

Đặc tả `docs/design/san-xuat-fields/dot-2-lenh-san-xuat.md` (số dòng ERPNext đã mở nguồn kiểm 20/12/2026).

- Migration `202612250700_manufacturing_work_order`: cột của `workOrders`, bảng `workOrderItems`, `workOrderOperations`, hai cột `workOrderQty`, `producedQty` trên dòng đơn bán. Ngày dự kiến là `date`, không phải ngày giờ (theo mẫu).
- Máy chủ `server/manufacturing/`: `work-order-types.ts` (khai báo), `work-order.ts` (`buildWorkOrder` dựng đầu và dòng từ BOM bằng `explodeBom`; dòng nguyên liệu và công đoạn do máy chủ dựng, người dùng không sửa tay: muốn đổi nguyên liệu thì sửa định mức), `work-order-steps.ts` (huỷ bị chặn khi đã xuất NVL hoặc nhập thành phẩm; cập nhật `workOrderQty`/`producedQty` trên dòng đơn bán theo `qty_against_sales_order`), `work-order-sales.ts` (lập lệnh và yêu cầu nguyên liệu từ đơn bán), `work-order-view.ts` (xem trước lệnh và khối "Dùng" của BOM). Đường `/api/manufacturing/*` ở `server/routes/manufacturing.ts`, đóng theo công tắc Sản xuất.
- Trạng thái: `approved` đọc là "Chưa bắt đầu"; `active`, `paused`, `completed`, `closed`, `cancelled` theo `process.execution`. Chuyển bằng `submit`, `pause`, `resume`, `close`, `cancel` của khung chứng từ.
- "Cho dùng công đoạn" (thiết lập) phải bật thì lệnh mới chép công đoạn của BOM (ERPNext không đọc công tắc này; đây là yêu cầu của chủ dự án).
- Màn `client/pages/manufacturing/work-order/` (danh sách, tạo, ngăn bản ghi, `fields.tsx` dùng chung cho nháp và đã duyệt). Ngăn BOM có nút "Tạo lệnh", tab "Lệnh sản xuất", khối "Dùng" với hai số.
- Thẻ điện thoại (390) của bản ghi định mức và lệnh: khối Giá định mức/Dùng/Kế hoạch/Kho/Chi phí đi vào `after` của `DocumentFrame` (khe "properties", sau thân bài, trước "Người"), không vào `totals` (khe "summary", nằm TRÊN các tab); thẻ dòng tự khai bằng `cardBody`. Migration `202612260310` bổ sung quan hệ `belongsTo`, chỉ mục ngày bắt đầu và chỉ mục trigram cho lệnh.
- Nối đơn bán: server, migration, hộp thoại `from-order/dialogs.tsx` đã xong, mở qua tuỳ chọn `dialog` của `registerCreateMenuEntry` (`from-order/menu-dialogs.tsx`) ngay trên ngăn đơn bán, tạo xong không điều hướng, không có trang/route `from-order`; hai mục "Tạo ▾ → Lệnh sản xuất / Yêu cầu nguyên liệu" đăng ký trong `routes.ts` qua `registerCreateMenuEntry` (feature manufacturing, chỉ đơn đã duyệt). Lệnh nháp chưa tính vào "Đã ra lệnh" tới khi duyệt; cần kho xưởng mặc định trong Thiết lập sản xuất.

## Ẩn tiền với người làm sản xuất (chủ dự án 20/12/2026, áp cho mọi đợt)

- Mọi trường tiền của Sản xuất nằm trong nhóm thông tin `price` "Giá và chi phí", đánh dấu `highRisk` (hàm `manufacturingPriceGroup()` ở `bom-types.ts`; Mua hàng làm tương tự ở `purchasing/documents.ts`). Trạm (giá giờ và các thành phần), BOM (đầu, dòng nguyên liệu, dòng công đoạn), Lệnh sản xuất (chi phí, `rate`, `hourRate`) đã vào nhóm.
- Đợt 3 đến 6 cũng phải đưa tiền của mình vào chính nhóm này (khai báo `fieldGroups` của loại chứng từ, không tạo nhóm khác): phiếu xuất, nhập thành phẩm, tiêu hao, giá thành kỳ. Phiếu công đoạn: `hourRate`, chi phí.
- Không gán nhóm cho vai nào có sẵn. Nhóm hiện ở trang Vai trò, tab Quyền, có dấu cảnh báo; chỉ người được cấp `group.price.view` mới thấy, `group.price.edit` mới sửa. Ghi trường giá khi không có quyền sửa nhóm thì máy chủ từ chối (403 `GROUP_NOT_EDITABLE`), chặt hơn "bỏ qua".
- Màn: người không có nhóm không thấy cột, khối, mục "Cập nhật giá" nào về tiền, cũng không có ô trống hay chữ "Ẩn". Màn đọc tín hiệu từ mô tả loại (`useNoMoney` ở `client/pages/manufacturing/price-group.ts`): mô tả không có trường đầu của nhóm thì không vẽ tiền. Kế toán tắt vẫn ẩn tiền như trước; hai lớp cộng lại.
- Quy trình công đoạn không có trường tiền ở đầu nên không lập được nhóm (nhóm cần ít nhất một trường ở đầu); tiền của dòng quy trình chỉ bị ẩn bởi Kế toán tắt.
- Test `tests/server/manufacturing-work-order.test.ts` (ca "price group") và `tests/server/authorization-assignment-safety.test.ts`.

## Chưa làm trong đợt 0

Cột "Giờ tháng này" của trạm, "Định mức đang dùng" của công đoạn, số lần bị chặn ở đầu trang thiết lập và tab phiếu công đoạn trong ngăn trạm cần dữ liệu của đợt sau; đợt 0 không hiện chúng.
