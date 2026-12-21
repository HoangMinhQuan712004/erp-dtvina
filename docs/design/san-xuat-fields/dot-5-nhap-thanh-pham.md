# Đợt 5: Nhập kho thành phẩm (Manufacture entry)

Phụ thuộc: đợt 2 (có công đoạn thì cần đợt 4). Kiểm riêng: lệnh có/không công đoạn; nhập một phần; nhập đủ thì lệnh Hoàn thành; sửa dòng nguyên liệu xuống số thực dùng.
Nguồn: `S/services/manufacturing.py` (add_finished_goods `:148`, ManufactureStockEntry `:280`, check_if_operations_completed `:554-576`, check_duplicate_entry_for_work_order `:603`, add_raw_materials `:655`, add_unconsumed_raw_materials `:674`, `add_raw_materials_based_on_work_order :704`, `add_raw_materials_based_on_transfer :931-952`, get_transfer_entries `:1129`, get_consumption_entries `:1181`, add_additional_cost `:1279`); `S/stock_entry.py` (validate `:378`, `set_basic_rate :756`, `_set_incoming_item_rate :903`, `get_basic_rate_for_manufactured_item :1214`, `_get_rm_cost_for_manufacture :1233`, `distribute_additional_costs :1298`, `validate_finished_goods :1447`, `set_process_loss_qty :2150`, `validate_job_card_pending_production :2251`).

## Đầu phiếu `manufactureEntry`

| Trường                 | Kiểu                                                | Bắt buộc | ERPNext          | Ghi chú                                                                                  |
| ---------------------- | --------------------------------------------------- | -------- | ---------------- | ---------------------------------------------------------------------------------------- |
| code                   | số theo Đánh số                                     | có       | name             |                                                                                          |
| workOrderId            | lệnh                                                | có       | work_order       | trạng thái Chưa bắt đầu hoặc Đang làm                                                    |
| fgCompletedQty + uomId | số + ĐVT (hai cột)                                  | có       | fg_completed_qty | số thành phẩm làm ra lần này, mặc định phần còn lại                                      |
| processLossQty         | số                                                  | không    | process_loss_qty | `set_process_loss_qty :2150`; số thành phẩm nhập kho = `fgCompletedQty - processLossQty` |
| fromBomId              | BOM                                                 |          | bom_no, from_bom | theo lệnh                                                                                |
| fromWarehouseId        | kho xưởng (hoặc kho nguyên liệu khi `skipTransfer`) | có       | from_warehouse   |                                                                                          |
| toWarehouseId          | kho thành phẩm                                      | có       | to_warehouse     |                                                                                          |
| additionalCosts        | bảng chi phí thêm                                   | không    | additional_costs | khi bật Kế toán (có TK); dùng cho chi phí chế biến                                       |
| postingDate            | ngày                                                | có       | posting_date     |                                                                                          |

## Dòng nguyên liệu tiêu hao

| Trường             | Kiểu               | ERPNext             | Ghi chú                                                                                                                                                                                                                                                                     |
| ------------------ | ------------------ | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| itemId             |                    | item_code           |                                                                                                                                                                                                                                                                             |
| qty + uomId        | số + ĐVT (hai cột) | qty, uom            | mặc định theo `backflushRawMaterialsBasedOn`: theo BOM `row.qty x fgCompletedQty / bom.quantity`, hoặc theo số đã chuyển `row.qty x fgCompletedQty / pendingQtyToMfg` và phiếu cuối "dùng hết phần còn" (`manufacturing.py:931-952`). **Sửa tay được**, xuống số thực dùng. |
| sourceWarehouseId  | kho                | s_warehouse         | kho xưởng                                                                                                                                                                                                                                                                   |
| batchId, serialNos |                    | batch_no, serial_no |                                                                                                                                                                                                                                                                             |
| isUnconsumed, bù   |                    |                     | `add_unconsumed_raw_materials :674` cho dòng chưa tiêu hao (ngoài phạm vi chi tiết; chỉ cần để số liệu khớp)                                                                                                                                                                |

## Dòng thành phẩm (một dòng)

| Trường             | Kiểu               | ERPNext          | Ghi chú                                                                                                                                      |
| ------------------ | ------------------ | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| itemId             |                    | item_code        | thành phẩm của lệnh                                                                                                                          |
| qty + uomId        | số + ĐVT (hai cột) | qty, uom         | = `fgCompletedQty - processLossQty`                                                                                                          |
| warehouseId        | kho                | t_warehouse      |                                                                                                                                              |
| isFinishedItem     | cờ                 | is_finished_item |                                                                                                                                              |
| rate               | tiền, tự           | basic_rate       | = (giá nguyên liệu dùng + chi phí chế biến) / số lượng thành phẩm; `_get_rm_cost_for_manufacture :1233`, `distribute_additional_costs :1298` |
| batchId, serialNos |                    |                  | lô tự sinh ngoài phạm vi                                                                                                                     |

## Kiểm tra theo ERPNext

- Không vượt qty lệnh cộng `overproductionPercentageForWorkOrder` (kiểm ở `work_order/services/status.py:268-292`, `_update_qty_for_purpose`: số đã làm cộng hao hụt quy trình không quá `target_qty` cộng mức vượt cho phép của loại phiếu; `material_transfer.py:575` cho phần chuyển).
- Lệnh có công đoạn: `check_if_operations_completed` (`manufacturing.py:554-576`): (số làm lần này + đã nhập + hao hụt quy trình của lệnh) không vượt, ở TỪNG công đoạn, `completedQty + hao hụt công đoạn + hao hụt các công đoạn trước + mức vượt % x completedQty`; bỏ kiểm khi lệnh theo dõi bán thành phẩm (`trackSemiFinishedGoods`). `validate_job_card_pending_production` (`stock_entry.py:2251`) chỉ kiểm khi phiếu gắn một phiếu công đoạn: không nhập quá phần còn lại của phiếu đó.
- Chặn nhập trùng (`check_duplicate_entry_for_work_order :603-625`): chỉ chặn khi các phiếu nhập khác (chưa huỷ) đã đủ số lượng lệnh cộng mức vượt cho phép; KHÔNG chặn nhập nhiều lần một phần.
- `validate_finished_goods` (`stock_entry.py:1447`): đúng một dòng thành phẩm, mặt hàng khớp lệnh.

## Giá thành tạm tính và bút toán

Giá thành phẩm = (giá trị nguyên liệu thực dùng + chi phí chế biến) / số thành phẩm (`stock_entry.py:1214`, `:1233`). Chi phí chế biến = giờ thực tế phiếu công đoạn x giá giờ trạm + `additionalOperatingCost` của lệnh (`work_order/services/operations.py:70-83`).

Khi bật Kế toán: bút toán theo `san-xuat.md` mục 5.1, 5.2 (TT99 Nợ 621 / Có 152; phần vượt mức Nợ 632; Nợ 155 / Có 154; TT133 Nợ 154 / Có 152; Nợ 155 / Có 154). "Mức bình thường" chưa có định nghĩa trong luật, xem `san-xuat.md` mục 9, điểm 1.

Khi tắt Kế toán: chỉ sổ kho và giá thành phẩm tạm tính (nguyên liệu + giờ x giá giờ); bút toán ngầm với TK tự điền; `additionalCosts`, TK ẩn.

Kiểm kê định kỳ (công ty `periodic`): không bút toán trong kỳ, chỉ sổ kho (`buildStockGl` trả `[]`), bút toán ở cuối kỳ qua đợt 6.

## Đối chiếu ERPNext lại ngày 20/12/2026 (mã v17.0.0-dev ở `/root/jobs/erpnext`, commit 18/12)

Số dòng cũ trong hai spec (đợt 3 và đợt 5) lệch so với mã hiện có, đã thay bằng số dòng đúng. Bốn chỗ sai về nội dung, đã sửa trong spec:

1. Trả nguyên liệu (`material_transfer.py:345`): ngoài lệnh Hoàn thành hoặc Đóng, ERPNext còn cho trả khi phiếu gắn một phiếu công đoạn còn nháp. Đợt này làm trường hợp lệnh Hoàn thành hoặc Đóng; trường hợp phiếu công đoạn nháp làm ở đợt 4.
2. Chặn nhập trùng (`manufacturing.py:603`): không chặn "một đợt một lần". Chỉ chặn khi các phiếu nhập khác đã đủ số lượng lệnh cộng mức vượt; nhập nhiều lần một phần vẫn được.
3. Kiểm vượt số lượng nằm ở `work_order/services/status.py:268-292`, không phải `validate_qty` (hàm đó chỉ kiểm số lượng dương và số nguyên). Phần chuyển nguyên liệu dùng `transferExtraMaterialsPercentage`, nếu 0 thì lấy `overproductionPercentageForWorkOrder` (`material_transfer.py:575`).
4. Công đoạn chưa xong (`manufacturing.py:554`): kiểm ở từng công đoạn và có tính hao hụt của công đoạn trước, bỏ kiểm khi lệnh theo dõi bán thành phẩm.

Giữ nguyên, đã kiểm đúng: thành phẩm nhập kho = `fgCompletedQty - processLossQty` (`manufacturing.py:148-150`); giá thành phẩm = (chi phí nguyên liệu - phế liệu) / số thành phẩm (`stock_entry.py:1214`); chi phí chế biến = phí thêm + (thực tế hoặc kế hoạch) + chi phí sửa (`operations.py:70-83`). Ghi chú thêm: ERPNext tự tính hao hụt từ dòng thành phẩm khi phiếu làm từ BOM (`stock_entry.py:2150-2180`): sửa số ở dòng thành phẩm xuống thì chênh lệch là hao hụt, và dòng thành phẩm nhiều hơn `fgCompletedQty` thì báo lỗi. App giữ ô `processLossQty` nhập tay như spec; khi sửa dòng thành phẩm thì điền lại ô này, hai chỗ luôn khớp nhau.

## Kế hoạch dựng gộp đợt 3 + 5 (chỉ kế hoạch, chưa sửa mã; bắt đầu khi điều phối báo đã commit đợt 2)

### Thứ tự và file sẽ đụng

Máy chủ trước, giao diện sau; mỗi bước có test xanh SQLite rồi PG mới sang bước kế.

1. Migration `202612260400_manufacturing_material_papers.ts` (tên cuối theo ngày thật): bảng cho ba loại phiếu `manufactureTransfer`, `manufactureConsumption`, `manufactureEntry` và dòng của chúng, theo khuôn sổ kho `server/stock/` (đọc `documents.ts`, `entry.ts` trước để quyết định dùng chung bảng phiếu kho hay bảng riêng; mặc định: phiếu riêng của Sản xuất, ghi sổ kho qua `ledger.ts`). Thêm vào `workOrders` không cần cột mới (`transferredQty`, `consumedQty`, `returnedQty`, `producedQty`, `processLossQty`, `additionalTransferredQty` đã có). Khoá duy nhất `code`; index belongsTo; trigram PG cho cột tìm; test up/down SQLite và PG, `documents-indexes` xanh.
2. `server/manufacturing/material-transfer.ts`: tạo, kiểm, duyệt phiếu xuất (thường, xuất thêm, trả thừa); chuyển ĐVT quy đổi sang `stockQty`; kiểm vượt mức dồn theo lệnh; cập nhật `transferredQty`, `returnedQty`, `additionalTransferredQty`, `materialTransferredForManufacturing` trong cùng giao dịch.
3. `server/manufacturing/manufacture-entry.ts`: mặc định dòng nguyên liệu theo `backflushRawMaterialsBasedOn` (theo BOM, hoặc theo đã chuyển với phiếu cuối dùng hết phần còn), dòng thành phẩm, hao hụt, giá thành tạm tính, kiểm vượt qty, chặn trùng, kiểm công đoạn khi lệnh có công đoạn; cập nhật `consumedQty`, `producedQty`, `processLossQty`, tính lại trạng thái lệnh (Hoàn thành khi `producedQty + processLossQty >= qty`); nối `work-order-progress.ts` (đã đọc `producedQty`).
4. `server/manufacturing/material-consumption.ts`: phiếu tiêu hao, chỉ khi bật `materialConsumption`; hai cờ `validateComponentsQuantitiesPerBom`, `getRmCostFromConsumptionEntry` nếu có trong thiết lập.
5. Bút toán: dùng `buildStockGl` của kho (không bút toán khi cùng TK kho hoặc kiểm kê định kỳ); phiếu nhập thành phẩm theo `san-xuat.md` mục 5.1, 5.2 khi bật Kế toán, tắt Kế toán thì chỉ sổ kho.
6. `server/routes/manufacturing.ts`: đường dẫn cho ba loại phiếu, `describeRoute`, `apiValidator`, ApiError chuẩn (409 trùng mã, 400 trạng thái), khoá mã nghiệp vụ; `server/manufacturing/error-reasons.ts` thêm lý do; `server/features/manifest.ts` khai báo ba loại và nhóm thông tin `price` cho trường tiền (giá, thành tiền, chi phí) để người làm sản xuất không thấy tiền.
7. Quyền: `client/pages/settings/permission-workspace.ts` thêm đối tượng và thao tác (View, Create, Edit, Delete, Approve; thao tác ngắn, không "Xuất nguyên liệu"); khai tên trang trong `page-permission-titles.ts`; locale vi-VN, en-US, zh-CN.
8. Giao diện: `client/pages/manufacturing/material/` (phiếu xuất, thẻ phone chỉ một ô nhập số trả), `client/pages/manufacturing/entry/` (phiếu nhập thành phẩm); `routes.ts` thêm trang và mục "Tạo ▾" trên lệnh; trong lệnh: tab Tổng quan có khối thiếu nguyên liệu và nút "Xuất nguyên liệu" (BẮT BUỘC, điều phối đã dặn), nút "Nhập thành phẩm", "Xuất thêm", "Trả nguyên liệu", tab nguyên liệu có cột "Đã xuất/Đã dùng/Đã trả" nối số thật. Không sửa `doc-lines.tsx` và `client/pages/sales/**`.
9. Doc: `.agents/rules/manufacturing.md` thêm mục phiếu xuất và nhập; cập nhật bảng mẫu-và-dựng ở cuối file này.

### Trạng thái phải chụp (4 độ rộng 1440, 1024, 768, 390; Kế toán bật và tắt; không nhóm giá)

Mỗi ảnh dựng đặt cạnh ảnh mẫu `storage/ui-workflow/san-xuat/mau/` tương ứng (`lenh-nguyen-lieu`, `lenh-nvl-dong`, `lenh-tra-khoa`, `lenh-phieu`, `nhap-tp-list`, `nhap-tp-sua`, `nhap-tp-hoan-thanh`, `nhap-tp-cd-chua-xong`):

- Lệnh chưa bắt đầu, thiếu nguyên liệu, nút "Xuất nguyên liệu" ở khối Tổng quan.
- Phiếu xuất: nhập số thường; xuất nguyên thùng (qty trong ĐVT Thùng, cột ĐVT riêng, `stockQty` hiện bên cạnh); vượt mức bị chặn có thông báo thật.
- Lệnh đang làm sau xuất; tab nguyên liệu có Đã xuất, thiếu 0; xuất thêm.
- Phiếu nhập thành phẩm: mặc định phần còn lại; nhập một phần (lệnh Đang làm, thanh tiến độ); nhập đủ (lệnh Hoàn thành); dòng nguyên liệu sửa xuống số thực dùng; có hao hụt.
- Lệnh Hoàn thành có phần thừa: phiếu trả (trên 390 chỉ một ô nhập số trả, dòng phụ tự tính số thực dùng); lệnh Đóng.
- Lỗi: nhập quá, công đoạn chưa xong (lệnh có công đoạn, nối phiếu công đoạn), lệnh sai trạng thái.
- Danh sách phiếu nhập; danh sách phiếu xuất; Nhật ký.
- Bản không nhóm giá: không có cột, khối hay chữ về tiền.

### Test (SQLite rồi PG, một file một lần, `--maxWorkers=2`)

`tests/server/manufacturing-material-papers.test.ts`, `manufacturing-material-papers-migration.test.ts`, và test client `tests/client/manufacturing-material-create-menu.test.ts`, cộng giữ xanh các test hiện có (features, documents-indexes, authorization-assignment-safety, page-permission-titles, locale-key-parity). Chuỗi bắt buộc kiểm trong một test chạy liền:

1. Xuất: lệnh cần 12 kg, xuất 1 thùng (1 thùng = 20 kg) được khi mức cho phép đủ, bị chặn khi `transferExtraMaterialsPercentage` = 0 và vượt; `transferredQty` = 20 kg, `stockQty` đúng, sổ kho kho nguồn giảm và kho xưởng tăng đúng giá bình quân.
2. Xuất thêm: tính vào `additionalTransferredQty`, tổng không vượt mức, vượt thì 400.
3. Nhập một phần: lệnh qty 100, nhập 40; nguyên liệu mặc định theo `backflushRawMaterialsBasedOn` cả hai chế độ; `producedQty` 40, lệnh Đang làm; nhập quá qty cộng mức vượt bị chặn; nhập nhiều lần một phần không bị chặn trùng.
4. Nhập đủ: nhập 60 còn lại (có hao hụt ví dụ 2 thì thành phẩm 58 và `producedQty + processLossQty` = 100); lệnh Hoàn thành; phiếu nhập thêm sau đó bị chặn trùng.
5. Sửa dòng nguyên liệu xuống số thực dùng: `consumedQty` theo số thực dùng, không theo BOM.
6. Trả nguyên liệu thừa: chỉ khi lệnh Hoàn thành hoặc Đóng; trần = đã chuyển trừ đã dùng; trả quá trần 400; lệnh còn Đang làm 400; `returnedQty` đúng, kho xưởng về kho nguồn.
7. Giá thành tạm tính: (giá trị nguyên liệu dùng + chi phí chế biến) / số thành phẩm; có và không có công đoạn; bật và tắt Kế toán (tắt thì không bút toán TK, chỉ sổ kho; TT99 và TT133 đúng cặp tài khoản của `san-xuat.md` 5.1, 5.2; kiểm kê định kỳ không bút toán).
8. Quyền và an ninh: không đăng nhập 401, không quyền 403 (vai trò member 404 khi tính năng tắt), nhóm `price` ẩn tiền với người không có nhóm cả ở API; phân hệ Sản xuất tắt thì 404; khoá duy nhất `code` trả 409.
9. Hai tiến trình: duyệt hai phiếu xuất cùng lúc trên một lệnh không vượt mức (khoá dòng lệnh).
10. Migration: up và down trên SQLite và PG, `documents-indexes` xanh.

Kiểm cuối: tsc server và client, eslint và prettier trên file đã sửa, ui-audit 0 lỗi, 11 dòng "Tự soát trước khi báo xong", ảnh mẫu cạnh ảnh dựng cho từng trạng thái ở trên.

## Đã dựng phần máy chủ (20/12/2026, chưa nối vào file cũ)

Chỉ file mới, chưa sửa file nào có sẵn. Danh sách file mới: `database/main/migrations/202612260400_manufacturing_material_papers.ts` (bảng dòng `manufactureTransferItems`, `manufactureConsumptionItems`, `manufactureEntryItems`, `manufactureEntryCosts` và cột đầu phiếu trên ba vỏ của đợt 0); `server/manufacturing/material-errors.ts`, `material-common.ts`, `material-issue.ts` (phiếu xuất, xuất thêm, trả), `consumption.ts` (phiếu tiêu hao), `finished-goods.ts` (phiếu nhập thành phẩm, giá thành tạm tính), `material-types.ts` (ba loại phiếu), `material-rules.ts` (luật lưu), `material-register.ts` (`registerMaterialPapers(container)`: loại, luật, bút toán TK 621/154, bước ghi sổ kho); tests `manufacturing-material-papers.test.ts`, `manufacturing-material-papers-migration.test.ts`.

Quyết định của app khi dựng, khác hay thêm so với ERPNext:

1. Phiếu xuất không có ô số thành phẩm (như `san-xuat.md` đã chốt). `materialTransferredForManufacturing` của lệnh = số thành phẩm mà nguyên liệu khan nhất đủ cho (đã chuyển trừ đã trả, chia cho cần, nhân số lượng lệnh), tối đa bằng số lượng lệnh; phần vượt là `additionalTransferredQty`. Xuất thêm không bị chặn từng dòng, chỉ chặn tổng ở mức lệnh cộng `transferExtraMaterialsPercentage`.
2. Xuất thường chặn từng nguyên liệu ở "cần x (1 + mức thêm) trừ đã chuyển"; bỏ chặn khi thiết lập "Theo số đã chuyển".
3. Trả: trần mỗi nguyên liệu = đã chuyển trừ đã trả trừ đã dùng; chỉ khi lệnh Hoàn thành hoặc Đóng.
4. Nhập thành phẩm: nguyên liệu mặc định theo định mức (cần x số làm / số lệnh) hoặc theo số đã chuyển (phiếu nào làm hết phần đã chuyển thì dùng hết phần còn); giá thành phẩm = (giá nguyên liệu theo giá bình quân kho xưởng + giá trị phiếu tiêu hao chưa tính + chi phí thêm + phần chi phí chế biến của lệnh theo tỷ lệ số lượng) / số thành phẩm nhập kho. Sau khi ghi sổ, giá trị từng dòng và giá thành phẩm ghi lại theo sổ kho.
5. Bút toán: dòng xuất nguyên liệu đi 621 (TT99) hoặc 154 (TT133), thành phẩm vào kho đối ứng 154; chuyển kho giữa hai kho khác TK kho đối ứng theo TK kho đích. Cuối kỳ 154 ← 621, 622, 627 là việc đợt 6.
6. Hao hụt: ô `processLossQty` nhập tay; thành phẩm nhập kho = `fgCompletedQty - processLossQty`; hao hụt không qua kho.
7. Trạng thái lệnh "Đang làm" và "Hoàn thành" do engine quy trình đặt (`settle`) khi có phiếu liên kết dưới lệnh; `registerMaterialPapers` gọi `settle` sau mỗi bước ghi sổ.

## Đã nối vào ứng dụng (20/12/2026)

Điểm 1 đến 4 và 9 của danh sách dưới đây đã làm: ba vỏ bỏ khỏi `types.ts`, `ManufacturingProvider.boot` gọi `registerMaterialPapers`; mười lăm lý do `ACCOUNTING_MFG_PAPER_*` vào `MANUFACTURING_ERRORS` (đặt ở `material-reasons.ts`, tệp không import gì, vì `accounting/errors.ts` đọc `error-reasons.ts` lúc đang nạp) và vào `accounting.errors.*` ba ngôn ngữ; `manifest.ts` ẩn tiền khi tắt Kế toán cho ba phiếu; ba loại phiếu khai `accounting` (`buildStockGl`) và migration `202612260810_manufacturing_posting_status` thêm `postingStatus` cho bốn đầu phiếu, nếu thiếu thì bước duyệt dừng ở `PostingService.post`. Test qua API thật: `manufacturing-papers-api.test.ts` (xuất, nhập, huỷ, trả, tiêu hao tắt/bật, 401, 403, 404, nhóm giá ẩn tiền, hai lần duyệt cùng lúc). Phiếu tạo qua API phải gửi `sources: [{ type: 'workOrder', id }]` để vào chuỗi của lệnh; không có nó, bước duyệt ghi sổ nhưng lệnh không đổi trạng thái. Route đọc cho màn: `GET /manufacturing/workOrders/:id/overview` (từng nguyên liệu cần, đã xuất, đã dùng, đã trả, tồn kho nguồn, thiếu) và `GET /manufacturing/workOrders/:id/paperDefaults?kind=transfer|additional|return|entry&qty=` (đầu phiếu và dòng điền sẵn).

Còn lại: điểm 5 (khoá tên trường ba phiếu), 6 (tên trang trong `page-permission-titles.ts`), 7 (màn hình), 8 (`.agents/rules/manufacturing.md`).

## Nối sau commit (còn lại sau lần nối 20/12/2026)

1. `server/manufacturing/types.ts`: bỏ ba `shell(MANUFACTURE_TRANSFER | MANUFACTURE_ENTRY | MANUFACTURE_CONSUMPTION, ...)` khỏi `manufacturingDocumentTypes()`; các hằng `MANUFACTURE_*` chuyển sang đọc từ `material-types.ts` (hoặc để nguyên giá trị).
2. `server/providers/manufacturing.ts`: trong `boot()`, sau khi đăng ký loại và luật của lệnh sản xuất, gọi `registerMaterialPapers(container)` và đẩy các hàm trả vào `this.releases`.
3. `server/manufacturing/error-reasons.ts`: trải `MATERIAL_ERRORS` (từ `material-errors.ts`) vào `MANUFACTURING_ERRORS`; thêm các lý do vào `accounting.errors.*` của ba file `client/locales/manufacturing/*.ts`; bỏ phép ép kiểu trong `materialError`.
4. `server/features/manifest.ts`: `hiddenFields` khi tắt Kế toán cho ba loại phiếu (các cột tiền: `rate`, `amount`, `totalAmount`, `totalOutgoingValue`, `totalAdditionalCosts`, `operatingCost`, `consumptionValue`, bảng `costs`); `manufactureConsumption` chỉ mở khi `materialConsumption` bật (cùng cách `typesNeeding` đã dùng).
5. Locale: khoá `manufacturing.manufactureTransfer.*`, `manufactureEntry.*`, `manufactureConsumption.*` (tên trường, tên dòng, lựa chọn), đủ vi-VN, en-US, zh-CN; thêm vào `tests/client/locale-key-parity`.
6. Quyền: `client/pages/settings/permission-workspace.ts` (đối tượng và thao tác ngắn View, Create, Edit, Delete, Approve), `page-permission-titles.ts` cho các trang mới.
7. Lệnh sản xuất: tab nguyên liệu nối cột Đã xuất, Đã dùng, Đã trả với số thật (đã có sẵn cột); khối thiếu nguyên liệu và nút "Xuất nguyên liệu", "Xuất thêm", "Trả nguyên liệu", "Nhập thành phẩm" ở tab Tổng quan (bắt buộc); `routes.ts` thêm trang phiếu và mục "Tạo ▾" trên lệnh.
8. `.agents/rules/manufacturing.md`: mục các phiếu xuất, tiêu hao, nhập thành phẩm; `docs/design/san-xuat-fields/dot-3-xuat-nvl.md` đã sửa tham chiếu, giữ nguyên.
9. Test sau khi nối: duyệt qua API thật (`/documents/manufactureTransfer/records/:id/...`) thay cho `approvePaper` (phiếu tạo qua API, nút duyệt gọi bước `submit`), kiểm lại cùng các điều kiện đã có ở `manufacturing-material-papers.test.ts` ("status": lệnh Chưa bắt đầu sang Đang làm ở phiếu xuất đầu tiên được duyệt, về lại Chưa bắt đầu khi huỷ phiếu đó, Hoàn thành khi các phiếu nhập đủ số lượng, mở lại khi huỷ phiếu nhập cuối) và ở `manufacturing-material-gl-tt99/tt133.test.ts` (bút toán từng bước, mục "Căn cứ thông tư" bên dưới); cộng Kế toán tắt, kiểm kê định kỳ không bút toán, quyền (401, 403, 404 khi tắt Sản xuất, nhóm giá ẩn tiền), hai tiến trình duyệt cùng lúc một lệnh. Trước khi nối, các test đó chạy trên ba vỏ của đợt 0: `paper()` ghi dòng phiếu và đăng ký phiếu vào chuỗi chứng từ dưới lệnh (`DocumentChain.register` và `link`), `approvePaper` chạy đúng việc bước duyệt làm (phiếu ghi sổ kho, `touch` trạng thái, `settle` của engine), `cancelPaper` làm bước huỷ; bút toán lấy từ `buildStockGl` với các hàm đối ứng `transferComposer`, `issueToCostComposer`, `entryComposer` do `material-register.ts` xuất ra. Khi `registerMaterialPapers` thay các vỏ, `approvePaper` và `cancelPaper` đổi thành gọi API và hai chỗ `chain.register`/`touch` bỏ đi.

## Test bút toán và trạng thái lệnh (20/12/2026)

Ba file mới: `tests/server/manufacturing-material-gl-tt99.test.ts`, `manufacturing-material-gl-tt133.test.ts` (kèm `manufacturing-material-gl-cases.ts` và `manufacturing-material-world.ts` dùng chung), và một ca "status" thêm vào `manufacturing-material-papers.test.ts`. Câu chuyện chung của hai test bút toán: lệnh 20 thành phẩm, định mức cho 10 là 2 và 3 nguyên liệu, mỗi cái 1.000 đồng; kho nguồn, kho xưởng đều là TK 152, kho thành phẩm là TK 155.

| Bước                                                                                              | TT99 (chart `vn_tt99_2025`)                                                        | TT133 (chart `vn_tt133_2016`)                                                      |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 1. Xuất 5 và 7 sang kho xưởng                                                                     | không bút toán (hai kho cùng TK 152)                                               | không bút toán                                                                     |
| 2. Phiếu tiêu hao 1 nguyên liệu thứ nhất (1.000)                                                  | Nợ 621 1.000, Có 152 1.000                                                         | Nợ 154 1.000, Có 152 1.000                                                         |
| 3. Nhập 10 thành phẩm lần 1: dùng 2.000 và 3.000, cộng 1.000 của phiếu tiêu hao, thành phẩm 6.000 | Nợ 621 2.000, Có 152 2.000; Nợ 621 3.000, Có 152 3.000; Nợ 155 6.000, Có 154 6.000 | Nợ 154 2.000, Có 152 2.000; Nợ 154 3.000, Có 152 3.000; Nợ 155 6.000, Có 154 6.000 |
| 4. Nhập 10 thành phẩm lần 2 (thành phẩm 5.000)                                                    | như bước 3 với 5.000 ở TK 155 và TK 154                                            | như bước 3 với 5.000                                                               |
| 5. Trả 1 nguyên liệu còn lại ở kho xưởng về kho nguồn (lệnh đã Hoàn thành)                        | không bút toán                                                                     | không bút toán                                                                     |
| Cộng                                                                                              | Nợ 621 = 11.000, Có 154 = 11.000, Nợ 155 = 11.000                                  | Nợ 154 = Có 154 = 11.000, tài khoản 154 hết số dư                                  |

Hai điểm app khác cách đọc thẳng thông tư, để chủ dự án biết:

1. TT99 hạch toán nguyên liệu dùng vào Nợ 621 rồi cuối kỳ mới kết chuyển 621 sang 154 (dòng 626-629 ở bảng dưới). Phiếu nhập thành phẩm ghi Có 154 ngay lúc nhập kho, nên trong kỳ TK 154 có số dư Có cho tới khi bút toán kết chuyển cuối kỳ (đợt 6) ghi Nợ 154, Có 621. Tổng hai bên đã khớp ở dòng "Cộng".
2. Hao hụt vượt mức bình thường (TT99: Nợ 632, Có 621; TT133: Có 154, Nợ 632) chưa tách: app đưa hao hụt `processLossQty` vào giá thành, chia cho số thành phẩm nhập kho (`finished-goods.ts`). Tách 632 cần định mức hao hụt "bình thường", app chưa có trường đó.

Trả nguyên liệu thừa: app không bút toán vì chuyển sang kho xưởng cũng không bút toán (kho xưởng vẫn là TK 152); bút toán "Nợ TK 152, Có TK 621" của thông tư chỉ phát sinh khi nguyên liệu đã được ghi vào 621 mà không dùng hết, mà app chỉ ghi vào 621 lúc dùng thật (phiếu tiêu hao hoặc phiếu nhập), nên phần trả luôn là phần chưa ghi vào 621.

## Căn cứ thông tư của các bút toán (trích nguyên văn, file:dòng)

Đường dẫn gốc `storage/legal-sources/`. TT99 là công báo số 1567 + 1568 (TK 151 đến 158) và 1573 + 1574 (TK 621): `tt99/congbao/59637-1-20251567-156899.txt` (gọi tắt T99-A) và `tt99/congbao/59646-1-20251573-157499.txt` (T99-B). TT133: `tt133/tt133full.txt` (T133).

**1. Xuất nguyên liệu dùng cho sản xuất, TT99 (Nợ 621, Có 152)**

- T99-B:1360-1365: "a) Khi xuất nguyên liệu, vật liệu sử dụng cho hoạt động sản xuất sản phẩm hoặc thực hiện dịch vụ trong kỳ, ghi: Nợ TK 621 - Chi phí nguyên liệu, vật liệu trực tiếp / Có TK 152 - Nguyên liệu, vật liệu."
- T99-B:1348-1350 (Bên Nợ TK 621): "Trị giá thực tế nguyên liệu, vật liệu xuất dùng trực tiếp cho hoạt động sản xuất sản phẩm hoặc thực hiện dịch vụ trong kỳ kế toán."
- T99-B:1352-1354 (Bên Có TK 621): "Kết chuyển trị giá nguyên liệu, vật liệu thực tế sử dụng cho sản xuất, kinh doanh trong kỳ vào Tài khoản 154 - Chi phí sản xuất, kinh doanh dở dang và chi tiết cho từng đối tượng để tính giá thành sản phẩm, dịch vụ."

**2. Xuất nguyên liệu dùng cho sản xuất, TT133 (Nợ 154, Có 152)**

- Chưa có nguyên văn câu "Nợ TK 154 ... Có TK 152": Điều 24 (TK 152) và Điều 26 (TK 154) của TT133 không có mục "Phương pháp kế toán một số giao dịch kinh tế chủ yếu" cho nguyên liệu xuất dùng (tìm "TK 152" trong `tt133full.txt`: chỉ dòng 1115 và 11292, không câu định khoản). Căn cứ là kết cấu hai tài khoản:
- T133:1087-1089 (Bên Có TK 152, Điều 24 khoản 2): "Trị giá thực tế của nguyên liệu, vật liệu xuất kho dùng vào sản xuất, kinh doanh, để bán, thuê ngoài gia công chế biến hoặc đưa đi góp vốn;"
- T133:1412-1414 (Bên Nợ TK 154, Điều 26 khoản 6): "Các chi phí nguyên liệu, vật liệu trực tiếp, chi phí nhân công trực tiếp, chi phí sử dụng máy thi công, chi phí sản xuất chung phát sinh trong kỳ liên quan đến sản xuất sản phẩm và chi phí thực hiện dịch vụ;"
- T133:1172-1176 (Điều 26 khoản 1.d): "Chi phí sản xuất, kinh doanh phản ánh trên Tài khoản 154 gồm những chi phí sau: - Chi phí nguyên liệu, vật liệu trực tiếp; ..." TT133 không có TK 621; Điều 26 khoản 2.b (T133:1200-1203) liệt kê chi phí nguyên liệu, vật liệu trực tiếp là nội dung "được phản ánh vào Tài khoản 154".

**3. Nhập kho thành phẩm, TT99 (Nợ 155, Có 154)**

- T99-A:914-917 (TK 155 khoản 3.1): "Nhập kho sản phẩm do doanh nghiệp sản xuất ra hoặc thuê ngoài gia công chế biến, ghi: Nợ TK 155 - Sản phẩm / Có TK 154 - Chi phí sản xuất, kinh doanh dở dang."
- T99-A:672-674 (TK 154, mục h): "Giá thành sản phẩm thực tế nhập kho trong kỳ, ghi: Nợ TK 155 - Sản phẩm / Có TK 154 - Chi phí sản xuất, kinh doanh dở dang."
- T99-A:606-607 (Bên Có TK 154): "Giá thành sản xuất thực tế của sản phẩm đã sản xuất, chế tạo xong nhập kho hoặc chuyển thẳng đi bán, tiêu dùng nội bộ, sử dụng ngay cho hoạt động XDCB,..."
- T99-A:902-904 (Bên Nợ TK 155): "Trị giá của sản phẩm nhập kho;"

**4. Nhập kho thành phẩm, TT133 (Nợ 155, Có 154)**

- Chưa có nguyên văn câu "Nợ TK 155 ... Có TK 154" (Điều 27 không có mục phương pháp kế toán). Căn cứ là kết cấu:
- T133:1482-1483 (Bên Nợ TK 155, Điều 27 khoản 2): "Trị giá của thành phẩm nhập kho;"
- T133:1421-1423 (Bên Có TK 154, Điều 26 khoản 6): "Giá thành sản xuất thực tế của sản phẩm đã chế tạo xong nhập kho, chuyển đi bán, tiêu dùng nội bộ ngay hoặc sử dụng ngay vào hoạt động XDCB;"
- T133:1451-1454 (Điều 27 khoản 1.b): "Thành phẩm do các bộ phận sản xuất chính và sản xuất phụ của doanh nghiệp sản xuất ra phải được đánh giá theo giá thành sản xuất (giá gốc), bao gồm: Chi phí nguyên liệu, vật liệu trực tiếp, chi phí nhân công trực tiếp, chi phí sản xuất chung và những chi phí khác có liên quan trực tiếp đến việc sản xuất sản phẩm."

**5. Nguyên liệu dùng không hết nhập lại kho (trả thừa)**

- TT99, T99-B:1371-1374 (TK 621 mục c): "Trường hợp số nguyên liệu, vật liệu xuất ra không sử dụng hết vào hoạt động sản xuất sản phẩm hoặc thực hiện dịch vụ cuối kỳ nhập lại kho, ghi: Nợ TK 152 - Nguyên liệu, vật liệu / Có TK 621 - Chi phí nguyên liệu, vật liệu trực tiếp."
- TT99, T99-B:1357 (Bên Có TK 621): "Trị giá nguyên liệu, vật liệu trực tiếp sử dụng không hết được nhập lại kho."
- TT133: chưa có nguyên văn câu định khoản cho nguyên liệu xuất dùng không hết. Gần nhất là T133:1431 (Bên Có TK 154): "Trị giá nguyên liệu, vật liệu, hàng hóa gia công xong nhập lại kho;", chỉ nói về hàng gia công xong.

**6. Kết chuyển nguyên liệu từ 621 sang 154 (việc cuối kỳ, đợt 6, chưa làm trong phiếu)**

- T99-A:626-629 (TK 154 khoản 6.a): "Cuối kỳ, kết chuyển chi phí nguyên liệu, vật liệu trực tiếp theo từng đối tượng tập hợp chi phí, ghi: Nợ TK 154 - Chi phí sản xuất, kinh doanh dở dang / Nợ TK 632 - Giá vốn hàng bán (phần chi phí NVL trên mức bình thường) / Có TK 621 - Chi phí nguyên liệu, vật liệu trực tiếp."

**7. Hao hụt trên mức bình thường (chưa tách trong app)**

- TT99, T99-B:1375-1378 (TK 621 mục d): "Đối với chi phí nguyên vật liệu trực tiếp vượt trên mức bình thường hoặc hao hụt được tính ngay vào giá vốn hàng bán, ghi: Nợ TK 632 - Giá vốn hàng bán / Có TK 621 - Chi phí nguyên liệu, vật liệu trực tiếp."
- TT133, T133:1434-1438: "... thì phải hạch toán vào giá vốn hàng bán (Có TK 154, Nợ TK 632);" (nói về chi phí sản xuất chung cố định không được tính vào giá trị hàng tồn kho); T133:1178-1180 (Điều 26 khoản 1.đ): "Chi phí nguyên liệu, vật liệu, chi phí nhân công vượt trên mức bình thường và chi phí sản xuất chung cố định không phân bổ thì không được tính vào giá trị hàng tồn kho mà phải tính vào giá vốn hàng bán của kỳ kế toán."

**8. Chuyển nguyên liệu sang kho xưởng và trả về kho nguồn**

- Chưa có nguyên văn câu định khoản cho việc chuyển nguyên liệu giữa kho nguồn và kho xưởng. Thông tư chỉ yêu cầu kế toán chi tiết thành phẩm theo từng kho (với nguyên liệu, Điều 24 TT133 chỉ đòi nguyên tắc giá gốc, không nói chi tiết theo kho): TT133 Điều 27 khoản 1.g (T133:1479-1480, "Kế toán chi tiết thành phẩm phải thực hiện theo từng kho, từng loại, nhóm, thứ thành phẩm."); TT99 T99-A:899-900 (TK 155 mục g): "Kế toán chi tiết thành phẩm phải thực hiện theo từng kho, từng loại, nhóm, thứ sản phẩm và phải theo dõi chi tiết số lượng và giá trị,...". Vì vậy chuyển kho giữa hai kho cùng TK 152 không có bút toán trong app.

Số dòng trên đã đối chiếu bằng `sed -n` vào từng file ngày 20/12/2026.
