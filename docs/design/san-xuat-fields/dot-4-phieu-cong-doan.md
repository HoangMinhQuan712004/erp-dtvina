# Đợt 4: Phiếu công đoạn (Job Card), ghi sản lượng từng công đoạn

Phụ thuộc: đợt 2 (và 0). Kiểm riêng: lệnh có hai công đoạn; ghi giờ và số đạt cho công đoạn 1 rồi 2; công đoạn 2 không ghi khi công đoạn 1 chưa có số.
Nguồn: `M/job_card/job_card.json`, `job_card_time_log`, `job_card_item`; `job_card.py:194` (validate), `:219` (validate_pending_qty), `:333` (has_qty_left_to_make), `:384` (validate_job_card_qty), `:392` (get_allowed_wo_qty), `:544` (validate_time_logs), `:592` (validate_employee_time_overlap), `:1183` (on_submit), `:1287` (validate_time_logs_present), `:1304` (validate_completed_qty_matches_for_quantity), `:1364` (set_process_loss), `:1381` (update_work_order), `:1484` (update_work_order_data), `:1824` (set_status), `:1985` (validate_sequence_id), `:2000` (validate_later_operations), `:2121` (validate_previous_operation), `:2147` (validate_input_from_previous_operations), `:2669` (get_workstation_minutes); `work_order/services/operations.py:70` (calculate_operating_cost), `:463` (update_operation_status), `:480` (_operation_status); `work_order/mapper.py:514` (get_upstream_process_loss), `:543` (get_operation_target_qty), `:472` (make_job_card), `work_order/services/operations.py:139` (create_job_card). Các số dòng cũ của bản đặc tả trước (188, 208, 1031...) đã sai vì ERPNext đổi file; đã đối chiếu lại ngày 20/12/2026.

Phiếu công đoạn do hệ thống tạo khi duyệt lệnh có công đoạn (ERPNext `work_order.py:755` gọi `create_job_card`, `operations.py:139`): mỗi dòng công đoạn một phiếu nháp. Người dùng cũng tạo thêm được phiếu từ dòng công đoạn của lệnh với số lượng riêng (`make_job_card`, `mapper.py:472`).

## Đầu phiếu `jobCard`

| Trường                     | Kiểu               | Bắt buộc | ERPNext                | Ghi chú                                                                     |
| -------------------------- | ------------------ | -------- | ---------------------- | --------------------------------------------------------------------------- |
| code                       | số theo Đánh số    | có       | name                   |                                                                             |
| workOrderId                | lệnh               | có       | work_order             |                                                                             |
| operationId, workstationId |                    | có       | operation, workstation | từ dòng công đoạn                                                           |
| sequence                   | số                 |          | sequence_id            | `validate_sequence_id :1755`: công đoạn sau không ghi trước công đoạn trước |
| forQuantity + uomId        | số + ĐVT (hai cột) | có       | for_quantity           | số cần làm ở công đoạn này                                                  |
| totalCompletedQty          | số, tự             |          | total_completed_qty    | tổng số đạt từ `timeLogs`                                                   |
| processLossQty             | số, tự             |          | process_loss_qty       | `set_process_loss :1207`                                                    |
| pendingQty                 | số, tự             |          | pending_qty            | `forQuantity - totalCompletedQty - processLossQty`                          |
| totalTimeInMins            | số, tự             |          | total_time_in_mins     |                                                                             |
| status                     | chọn               |          | status                 | Mở, Đang làm, Tạm dừng, Hoàn thành, Huỷ (`set_status :1609`)                |

## Nhật ký thời gian `timeLogs`

| Trường           | Kiểu      | Bắt buộc | ERPNext            | Ghi chú                                                                                                                                                                                                                                        |
| ---------------- | --------- | -------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| employeeId       | nhân viên | không    | employee           |                                                                                                                                                                                                                                                |
| fromTime, toTime | ngày giờ  | có       | from_time, to_time |                                                                                                                                                                                                                                                |
| timeInMins       | số, tự    |          | time_in_mins       |                                                                                                                                                                                                                                                |
| completedQty     | số        | có       | completed_qty      | số đạt trong lượt này                                                                                                                                                                                                                          |
| lossQty          |           |          | không có           | Đã xác minh: ERPNext v17 không cho nhập hao hụt. `set_process_loss` (`:1364`) tự tính: khi đã có số đạt hoặc hao hụt, hao hụt = `forQuantity - đạt - pendingQty` (không âm). Phần chưa làm mà không để cho phiếu khác phải ghi là `pendingQty` |

## Kiểm tra theo ERPNext

- Tổng đạt cộng hao hụt không vượt `forQuantity` (`validate_job_card_qty :338`).
- Khi duyệt phải có nhật ký (`validate_time_logs_present :1130`), tổng đạt khớp (`:1147`).
- Duyệt phiếu cập nhật `completedQty`, `processLossQty`, giờ thực tế của dòng công đoạn trong lệnh (`update_work_order :1224`, `:1322`) và chi phí công đoạn thực tế (`work_order/services/operations.py:69`).
- Công đoạn sau không hoàn thành trước công đoạn trước (`validate_later_operations :1770`).

## Dòng nguyên liệu `jobCardItems`

ERPNext có bảng này khi `transfer_material_against = Job Card`: nguyên liệu chuyển theo từng phiếu và `consumed_qty` (`set_consumed_qty_in_job_card_item :1387`). App chỉ có khi `transferMaterialAgainst` = Phiếu công đoạn. Nếu lệnh chuyển theo lệnh, bảng ẩn.

## Tắt Kế toán

Không ảnh hưởng: phiếu chỉ ghi giờ và số lượng. `actualOperatingCost` chỉ hiện khi bật Kế toán.

## Đã xác minh lại với ERPNext và quyết định của app (20/12/2026)

Khác với bản đặc tả đầu:

1. **Hao hụt do hệ thống tính** (không nhập tay): `processLossQty = max(forQuantity - totalCompletedQty - pendingQty, 0)` khi đã có số đạt hoặc đã có hao hụt (`:1364`). Muốn để phần chưa làm cho phiếu khác thì điền `pendingQty`.
2. **Duyệt phiếu bắt buộc** (`validate_job_card :1266`): lệnh không Tạm dừng/Đóng (`CLOSED_WORK_ORDER_STATUSES = Closed, Stopped`, `:52`); phiếu không đang Tạm dừng; có nhật ký thời gian; đạt + hao hụt + pending = `forQuantity` (nên phiếu chưa ghi số nào không duyệt được).
3. **Số phút của phiếu** là phút xưởng bận, không cộng chồng: các lượt giờ chồng nhau tính một lần (`get_workstation_minutes :2669`). Lượt chỉ có số phút không có giờ thì cộng thêm.
4. **Không một người làm hai chỗ cùng lúc**: cùng phiếu hoặc phiếu khác chưa huỷ (`validate_employee_time_overlap :592`). App không có danh mục nhân viên nên "người làm" là tên gõ tay (`employeeName`), so theo tên.
5. **Số lượng các phiếu của một công đoạn** không vượt số lượng lệnh cộng mức vượt cho phép (`validate_job_card_qty :384`, `get_allowed_wo_qty :392`): tổng `forQuantity - pendingQty` của các phiếu chưa huỷ.
6. **Thứ tự công đoạn** (`validate_sequence_id :1985`, khi phiếu có nhật ký hoặc hao hụt và khi duyệt): công đoạn sau không ghi trước khi công đoạn trước có số đạt, và số đạt của nó (cộng các phiếu đã duyệt) không vượt số đạt công đoạn trước (`:2121`). Khi duyệt, nếu đạt + hao hụt của công đoạn này vượt số đạt công đoạn trước mà công đoạn trước đã Hoàn thành và phần vượt không quá hao hụt của phiếu này thì trừ phần vượt khỏi hao hụt và `forQuantity` của phiếu (`:2147`); ngược lại báo lỗi.
7. **Huỷ hoặc duyệt phiếu không để công đoạn sau đã làm hay hao hụt nhiều hơn** số đạt công đoạn này (`validate_later_operations :2000`).
8. **Ghi vào dòng công đoạn của lệnh** (`update_work_order :1381`, `update_work_order_data :1484`): `completedQty`, `processLossQty`, `pendingQty` (tổng các phiếu đã duyệt), `actualOperationTime` (tổng phút), giờ bắt đầu sớm nhất và kết thúc muộn nhất. Trạng thái dòng (`_operation_status`, `operations.py:480`): Chưa làm nếu chưa có số nào và còn mục tiêu; Đang làm nếu đạt + hao hụt dưới mục tiêu; Hoàn thành khi đủ. **Mục tiêu của dòng = số lượng lệnh trừ hao hụt các công đoạn trước** (`get_operation_target_qty`, `mapper.py:543`, `get_upstream_process_loss :514`: mỗi cấp thứ tự cộng hao hụt lớn nhất của cấp, không quá phần cấp trước còn lại).
9. **Chi phí công đoạn thực tế** của dòng = tổng (phút của phiếu đã duyệt x giá giờ của phiếu / 60) (`_job_card_operating_costs`, `operations.py:106`); lệnh: `actualOperatingCost` = tổng các dòng, `totalOperatingCost` = chi phí thêm + (thực tế hoặc, nếu chưa có thực tế, kế hoạch) (`:78`). Giá giờ của phiếu: giá trên dòng công đoạn của lệnh nếu cùng trạm, không thì giá của trạm (`set_hour_rate :229`).
10. **Huỷ phiếu** mà thành phẩm đã nhập vượt số đạt cộng hao hụt của công đoạn đó thì chặn, bắt huỷ phiếu nhập trước (`validate_produced_quantity :1463`).
11. **Trạng thái**: duyệt/huỷ theo vòng đời chung (Nháp, Đã duyệt, Đã huỷ); thêm cột `workStatus` do máy chủ viết: Mở, Đang làm (đã có nhật ký), Tạm dừng, Hoàn thành (đã duyệt), Huỷ. Lệnh chỉ tính phiếu đã duyệt ở bên dưới (`draftsBelowDoNotCount`) nên phiếu nháp tạo sẵn không làm lệnh "Đang làm"; phiếu đầu tiên duyệt thì engine đặt lệnh sang Đang làm.

Không làm ở bản này (ERPNext có, app chưa có nền): sản phẩm bán thành phẩm (`track_semi_finished_goods`), phiếu sửa lỗi (corrective), công đoạn con, lô công đoạn (`batch_size`: mỗi dòng một phiếu cho cả số lượng, cần thêm thì tạo thêm có số lượng), lịch và công suất trạm, dòng nguyên liệu trên phiếu (`transfer_material_against = Job Card`: nguyên liệu vẫn xuất theo lệnh ở đợt 3), kiểm tra chất lượng, gia công ngoài.

## Đã dựng phần máy chủ (20/12/2026, chưa nối vào file cũ)

Chỉ file mới: `database/main/migrations/202612260500_manufacturing_job_cards.ts` (cột phiếu trên vỏ `jobCards`, bảng `jobCardTimeLogs`, bốn cột trên `workOrderOperations`: `pendingQty`, `actualOperationTime`, `actualStartTime`, `actualEndTime`); `server/manufacturing/job-card-errors.ts`, `job-card.ts` (tính tổng, kiểm tra, duyệt/huỷ ghi vào lệnh, `createJobCards`), `job-card-types.ts` (loại `jobCard`), `job-card-register.ts` (`registerJobCards(container)`: loại, luật lưu, bước duyệt/huỷ rồi `settle` của engine); tests `manufacturing-job-cards.test.ts`, `manufacturing-job-cards-migration.test.ts`.

## Đã nối vào ứng dụng (20/12/2026)

Điểm 1, 2, 4, 5, 7 và một phần 10 đã làm: `registerJobCards` gọi từ `ManufacturingProvider.boot`; duyệt lệnh có công đoạn thì mỗi dòng công đoạn có một phiếu nháp (`orderStepCards` trong `job-card-order.ts`, gắn vào chuỗi của lệnh bằng `sources`), huỷ lệnh thì phiếu nháp chuyển Đã huỷ, còn phiếu đã duyệt thì chặn (`ACCOUNTING_MFG_WO_HAS_ENTRIES`); mười lăm lý do `ACCOUNTING_MFG_JOB_CARD_*` vào `MANUFACTURING_ERRORS` và ba file locale; `manifest.ts` ẩn `hourRate` khi tắt Kế toán. Test qua API thật: `manufacturing-job-cards-api.test.ts` (phiếu tự tạo, điền và duyệt, lệnh chuyển Đang làm, huỷ phiếu, huỷ lệnh, 401, 404, nhóm giá, hai lần duyệt cùng lúc).

Còn lại: điểm 3 (bốn trường vào dòng công đoạn của lệnh), 6 (route thêm phiếu, Tạm dừng/Tiếp tục), 8, 9 (màn hình), phần còn lại của 10. Loại `jobCard` chỉ dùng khi thiết lập "Dùng công đoạn" bật: luật đã chặn ở bước lưu lệnh có công đoạn (`work-order.ts`), nên không cần công tắc riêng.

## Nối sau commit (đợt 4)

1. `server/manufacturing/types.ts`: bỏ `shell(JOB_CARD, ...)`; `JOB_CARD` đọc từ `job-card-types.ts`.
2. `server/providers/manufacturing.ts`: trong `boot()` gọi `registerJobCards(container)` (đẩy các hàm trả về vào `this.releases`) sau khi đăng ký lệnh sản xuất.
3. `server/manufacturing/work-order-types.ts` + migration/mapper của lệnh: thêm bốn trường `pendingQty`, `actualOperationTime`, `actualStartTime`, `actualEndTime` vào dòng công đoạn (cột đã có từ migration mới; nhóm giá không đụng).
4. Khi lệnh được duyệt (bước `approve` của lệnh có công đoạn, `work-order-steps.ts` hoặc `onStep`): gọi `createJobCards(tx, deps, caller, orderId)`; khi lệnh bị huỷ: các phiếu nháp của nó bị xoá, phiếu đã duyệt chặn huỷ lệnh (`assertNothingDone` thêm vế "còn phiếu công đoạn đã duyệt").
5. `server/manufacturing/error-reasons.ts`: trải `JOB_CARD_ERRORS`, thêm vào `accounting.errors.*` ba file locale; bỏ phép ép kiểu trong `jobCardError`.
6. Route tạo phiếu thêm cho một dòng công đoạn (`POST .../workOrder/:id/jobCards`, gọi `createJobCards` với `picks`), có `apiValidator`, `describeRoute`, `auth.required()`; nút Tạm dừng/Tiếp tục (đổi `isPaused`, thêm một lượt nhật ký 0 như `pause_job :1942`, `resume_job :1960`).
7. `server/features/manifest.ts`: `hiddenFields` khi tắt Kế toán cho phiếu (`hourRate`); loại `jobCard` chỉ mở khi `enableOperationsAndJobCards` bật.
8. Locale `manufacturing.jobCard.*` (trường, dòng, lựa chọn `workStatus`) vi-VN, en-US, zh-CN, vào `locale-key-parity`; quyền `permission-workspace.ts` và `page-permission-titles.ts`.
9. UI: trang phiếu (đầu, nhật ký thời gian, hao hụt tự tính hiện ngay), tab Công đoạn của lệnh nối cột Đã làm, Hao hụt, Giờ thực tế với số thật và link sang phiếu, danh sách phiếu theo trạm/ca cho người trên xưởng (390 là chính), Nhật ký.
10. Test sau khi nối: tạo và duyệt qua API thật; `createJobCards` (một phiếu mỗi dòng công đoạn, không tạo hai lần, thêm phiếu có số lượng, vượt số lượng bị chặn); lệnh bị huỷ; Kế toán tắt ẩn giá giờ; quyền (401, 403, 404); hai tiến trình duyệt cùng lúc hai phiếu một công đoạn.
