# Sản xuất lõi: đặc tả

Trạng thái: ĐẶC TẢ để duyệt, chưa có code. Ngày 2026-12-19. Chỉ tài liệu.
Đi kèm: `san-xuat-fields/dot-0..6-*.md` (trường từng đợt), `san-xuat-ui.md` (màn hình, mẫu cần vẽ).
Khuôn: `ban-hang.md`, `mua-hang.md`, `.agents/rules/stock.md`, `numbering.md`, `record-layout.md`, `line-details.md`, `features.md`.

Nguồn ERPNext là mã trong container `erpnext-dev-bench-1`, bản **v17.0.0-dev** (`erpnext/__init__.py`). Mã đã tách vào `services/`, nên đường dẫn dưới đây khác bản v15 mà `ban-hang.md` cite. Ký hiệu đường dẫn gốc: `M/` = `erpnext/manufacturing/doctype/`, `S/` = `erpnext/stock/doctype/stock_entry/`. Luật VN thắng ERPNext; ngoài luật, ERPNext là quyết định (không hỏi lại).

## 1. Phạm vi

Chủ dự án đã duyệt, không thêm không bớt.

Làm: BOM (Định mức nguyên vật liệu) có công đoạn và hao hụt; Lệnh sản xuất (Work Order); xuất nguyên liệu cho sản xuất, kể cả xuất nguyên thùng hoặc phuy rồi cân trả phần thừa; ghi sản lượng từng công đoạn (Job Card, Phiếu công đoạn); nhập kho thành phẩm (Manufacture entry); giá thành theo kỳ đúng thông tư (TK 154, và 621, 622, 627 theo TT99; TT133 dồn vào 154), kết chuyển cuối kỳ, đánh giá sản phẩm dở dang.

Hoãn, không đặc tả: MRP và Production Plan, hoạch định công suất, gia công ngoài.

Loại khỏi phạm vi vì v17 có mà phạm vi không nhắc: BOM nhiều cấp (lệnh chỉ một cấp, `use_multi_level_bom = 0`), `track_semi_finished_goods`, sản phẩm phụ và đồng sản phẩm và phế liệu (BOM Secondary Item), phantom BOM, vật tư thay thế, biến thể, Routing, loại trạm (workstation type), công đoạn con, kiểm tra chất lượng, giữ tồn (reserve stock), Repack và Disassemble, tự sinh serial và lô cho thành phẩm.

Sản xuất chạy được khi TẮT Kế toán: sổ kho, số lượng, lệnh, phiếu công đoạn, xuất NVL, nhập thành phẩm vẫn chạy. Chỉ giá thành kỳ (đợt 6) và bút toán cần Kế toán; tắt Kế toán thì bút toán chạy ngầm với tài khoản tự điền (cách app đã làm ở Mua hàng, xem `mua-hang.md`).

## 2. Luồng

1. **BOM** (Định mức) cho một thành phẩm: danh sách nguyên liệu và số lượng cho `quantity` thành phẩm, tuỳ chọn có công đoạn (mỗi công đoạn một trạm, thời gian, giá giờ), hao hụt của thành phẩm (`process_loss_percentage`).
2. **Lệnh sản xuất** từ BOM: số lượng cần làm, kho xưởng (WIP), kho thành phẩm. Khi lưu, hệ thống sao BOM thành `requiredItems` (nguyên liệu cần) và `operations` (công đoạn).
3. **Xuất nguyên liệu** (Material Transfer for Manufacture): chuyển từ kho nguyên liệu sang kho xưởng. Số lượng dòng sửa được. Xuất nguyên thùng là xuất bằng ĐVT quy đổi (1 Thùng = 20 kg). Muốn xuất thêm vượt lệnh thì dùng "Xuất thêm" (Additional Material Transfer).
4. **Ghi sản lượng công đoạn** (Job Card): mỗi công đoạn của lệnh có một phiếu; ghi thời gian, số lượng đạt, số lượng hao hụt.
5. **Nhập thành phẩm** (Manufacture entry): lấy nguyên liệu từ kho xưởng (theo BOM hoặc theo số đã chuyển; sửa xuống số thực dùng), nhập thành phẩm vào kho thành phẩm theo giá = (giá nguyên liệu dùng + chi phí chế biến) / số lượng thành phẩm.
6. **Trả nguyên liệu thừa** (Return Components): sau khi lệnh Hoàn thành hoặc Đóng, phần (đã chuyển trừ đã dùng) trả từ kho xưởng về kho nguyên liệu. Đây là bước "cân phần thừa, trả kho": người xưởng cân thùng mực còn lại, ghi số thực trả.
7. **Giá thành kỳ** (cần Kế toán): cuối kỳ gom chi phí, trừ dở dang, ra giá thành thực tế, điều chỉnh giá thành phẩm đã nhập.

Ví dụ xuất nguyên thùng (chỉ minh hoạ): lệnh in cần 12 kg mực; xuất 1 thùng 20 kg; Phiếu nhập thành phẩm tiêu hao 12 kg theo BOM hoặc số thực dùng người xưởng nhập; cuối ca cân phần còn, "Trả nguyên liệu thừa" 8 kg về kho. Số chênh giữa định mức và thực dùng là chênh lệch thật của lệnh.

### 2.1 Xuất nguyên thùng và cân trả, đối chiếu ERPNext

| Việc | ERPNext làm thế nào (file:dòng) | App theo |
|---|---|---|
| Xuất vượt định mức một dòng | Dòng chuyển sửa tay được. `validate_component_and_quantities` (`S/services/material_transfer.py:473-486`, gọi từ `S/stock_entry.py:403-404`) gọi `_validate_no_excess_transfer` (`material_transfer.py:488-541`) khi phiếu có lệnh mà không ghi số thành phẩm (`fg_completed_qty` = 0): từng nguyên liệu không được quá phần còn được chuyển = cần theo lệnh cộng `transfer_extra_materials_percentage` (`M/work_order/services/required_items.py:650-658`, `get_allowed_transfer_qty`) trừ đã chuyển (`transferred_qty`, cập nhật ở `required_items.py:194-213`), tức tính dồn theo lệnh chứ không theo phiếu. Phiếu có ghi số thành phẩm thì chỉ kiểm khớp định mức khi bật "Validate Components and Quantities Per BOM" (`material_transfer.py:477-484`, mặc định tắt). | App kiểm từng dòng theo cách thứ nhất (phiếu xuất của app không có ô số thành phẩm), tính dồn theo lệnh. Cài đặt `transferExtraMaterialsPercentage`. Kiểm đã đối chiếu develop 2026-12-18. |
| Bỏ chặn khi nguyên liệu tiêu hao theo số đã chuyển | Chế độ `backflush_raw_materials_based_on = "Material Transferred for Manufacture"` bỏ kiểm vượt (`material_transfer.py:489-490`) và bỏ kiểm khớp định mức (`material_transfer.py:480`); đọc chế độ ở `S/services/stock_entry_base.py:27`, `M/bom/bom.py:2011`. | Giống. |
| Xuất thêm sau khi đã đủ | Nút "Additional Material Transfer" hiện khi có `transfer_extra_materials_percentage` và còn phần cho phép (`M/work_order/work_order.js:1007-1043`); phiếu ghi số thành phẩm `fg_completed_qty` và `is_additional_transfer_entry` (`M/work_order/mapper.py:255-288`), dòng nguyên liệu điền theo định mức của số đó, sửa được. Vì có số thành phẩm nên không qua `_validate_no_excess_transfer`; giới hạn tính theo thành phẩm: đã chuyển cộng xuất thêm không quá số lệnh cộng phần trăm (`M/work_order/work_order.py:712-727`, gọi ở `M/work_order/services/status.py:266-267`). | Giống: ô "Xuất thêm cho" theo số thành phẩm, tối đa phần còn cho phép. |
| Tiêu hao thực khác định mức | Phiếu nhập thành phẩm điền dòng nguyên liệu theo BOM hoặc theo số đã chuyển (`S/services/manufacturing.py:655-1015`; theo số đã chuyển ở `:931-1015`): `qty = row.qty * fg_completed_qty / pending_qty_to_mfg` (`:1009`), phiếu cuối "dùng hết phần còn". Người dùng sửa số dòng. | Giống. |
| Trả phần thừa | Nút "Return Components" (`work_order.js:340-352`) tạo phiếu `is_return = 1` (`M/work_order/mapper.py:929`); chỉ sau Completed hoặc Closed (`material_transfer.py:345-357`); chặn trả vượt (đã chuyển trừ đã dùng) ở `material_transfer.py:359-390`, phần còn trả được ở `:450-463`. Cập nhật `returned_qty` ở `required_items.py:278-283`. | Giống, gồm cả việc chỉ cho trả sau Hoàn thành. |
| Cân phần thừa | ERPNext không có bước cân riêng; người dùng nhập số lượng trả. | Màn điện thoại chỉ là cách nhập số lượng trả (xem `san-xuat-ui.md`), không thêm bước. |

## 3. Khác ERPNext và vì sao

| Điểm | ERPNext v17 | App | Vì sao |
|---|---|---|---|
| Số, mã | Naming series riêng | Mọi số lấy từ trang Đánh số (`numbering.md`) | Quy tắc app |
| Nhập thành phẩm một chứng từ cho cả tiêu hao và thành phẩm | Stock Entry nhiều mục đích | Loại phiếu riêng cho từng mục đích (xuất NVL, nhập thành phẩm, tiêu hao), cùng chạy trên sổ kho `server/stock/` | Khuôn app (`stock.md`): mỗi loại một đăng ký chứng từ |
| Số lượng và ĐVT | Một ô qty và ô uom | Hai cột riêng (`record-layout.md` 22b) | Quy tắc app |
| Bút toán | Chi phí công đoạn ghi vào `default_operating_cost_account` (`bom/services/operations_cost.py:16`) | Nợ 154 theo thông tư, chi tiết bên dưới | Luật VN thắng |
| NVL vượt mức bình thường | ERPNext tính hết vào giá thành phẩm | Phần vượt định mức tính vào 632, không vào giá thành phẩm | TT99 TK 621 e (`59646-1-20251573-157499.txt:1343`), TK 155 1.c (`59637-1-20251567-156899.txt:867`); TT133 Điều 26 nguyên tắc (`tt133full.txt:1178-1180`) |
| Chi phí sản xuất chung cố định | ERPNext không phân biệt | Phân bổ theo công suất bình thường, phần không phân bổ vào 632 | TT99 TK 154 đ (`59637-1-20251567-156899.txt:509`) |
| Giá thành kỳ | ERPNext không có giá thành theo kỳ kiểu VN | Chứng từ Giá thành kỳ (đợt 6) | Luật bắt buộc (S36/S37, S17/S18) |
| Kho xưởng | `wip_warehouse` | Kho thường, cùng TK kho nguyên liệu | Hai kho cùng TK kho thì chuyển kho không bút toán (`stock.md`) |
| TT133 không có 621, 622, 627 | Không liên quan | Dồn thẳng vào 154; sổ S17-DNN tách khoản mục bằng TK chi tiết 154 | `tt133full.txt:7757` (chart có 154, không có 621/622/627) |

## 4. Bảng luật có nguồn

Đường dẫn dưới `storage/legal-sources/`. TT99 NVL, 154, 155: `tt99/congbao/59637-1-20251567-156899.txt` (gọi A). TT99 621, 622, 627: `tt99/congbao/59646-1-20251573-157499.txt` (gọi B). TT99 sổ: `tt99/congbao/59652-1-20251577-157899-2025-tt-btc.txt` (gọi C). TT133: `tt133/tt133full.txt` (gọi D). VAS 02: `vas02/vas2-thuvienphapluat.txt`.

| Việc | Luật | Nguồn |
|---|---|---|
| Xuất NVL dùng sản xuất: Nợ 621, 623, 627, 641, 642 / Có 152 | TT99 TK 152 mục 3.9 | A:263 |
| Hao hụt trong định mức: Nợ 632 / Có 152 | TT99 TK 152 mục 3.13a | A:297 (mục 3.13 :289) |
| NVL dùng không hết nhập lại kho: Nợ 152 / Có 621 | TT99 TK 621 mục 3.c | B:1371 |
| NVL vượt mức bình thường kết chuyển ngay 632 | TT99 TK 621 nguyên tắc e | B:1343 |
| Nợ 154 / Có 621; phần vượt Nợ 632 / Có 621 | TT99 TK 154 mục 6a | A:625 |
| Nợ 154 / Có 622; phần vượt Nợ 632 / Có 622 | TT99 TK 154 mục 6b | A:630 |
| Nợ 154 / Có 627 (phần phân bổ); phần không phân bổ Nợ 632 / Có 627 | TT99 TK 154 mục 6c, 6d | A:636, A:642 |
| SXC cố định theo công suất bình thường; biến đổi phân bổ hết | TT99 TK 154 nguyên tắc đ; TK 627 đ | A:509; B:1630 |
| Nhập kho thành phẩm: Nợ 155 / Có 154 | TT99 TK 154 mục 6h; TK 155 3.1 | A:672; A:914 |
| Giá thành phẩm không gồm NVL, nhân công vượt mức bình thường | TT99 TK 155 1.c | A:867 |
| Giá tạm tính điều chỉnh cuối kỳ theo hệ số chênh lệch giá thành thực tế | TT99 TK 155 1.e | A:892 |
| Chi tiết 154 theo nơi, loại sản phẩm, công đoạn | TT99 TK 154 nguyên tắc | A:485-530 |
| Sổ chi phí SXKD S36-DN; Thẻ tính giá thành S37-DN | TT99 phụ lục | C:601-627; C:629-658 (công thức :651-653, dở dang cuối kỳ từ biên bản kiểm kê :656) |
| TT133 154: tập hợp chi phí, vượt mức vào giá vốn, SXC | TT133 Điều 26 | D:1151-1186 (kết cấu :1410-1440) |
| TT133 155 giá thành sản xuất; không tính vào giá gốc phần vượt mức | TT133 Điều 27 | D:1442-1492 |
| Kiểm kê định kỳ: 611, 631, 632 | TT133 Điều 60, 61, 62 | D:4274-4310; D:4311-4388 (kết cấu :4379-4388); D:4389-4491 (2.2.2 sản xuất :4478-4490) |
| Kê khai thường xuyên không dùng 631 | TT133 Điều 61 | D:4317-4318 |
| Chart TT133 không có 621, 622, 627; có 154, 631 | Danh mục tài khoản | D:7757; D:7897 |
| Sổ S17-DNN, thẻ S18-DNN | TT133 phụ lục | D:13250, :14244 (S17-DNN), :13286, :14270-14290 (S18-DNN) |
| Chi phí chế biến, công suất bình thường, đồng sản phẩm | VAS 02 | vas2-thuvienphapluat.txt:30 (công suất bình thường), :34-35 (đồng sản phẩm, sản phẩm phụ) |

Cần xác minh (luật chưa tìm được nguyên văn):
- TT99 không có TK 611 và 631 và không có bút toán kiểm kê định kỳ riêng (`kho-fields/k1-phuong-phap.md` mục 4.5, 4.6: luật không nói, Q9).
- TT133 không nói nguyên văn việc nhập lại nguyên liệu thừa vào kho; chỉ có TT99 B:1371.
- Không có định nghĩa "mức bình thường" cho nguyên liệu; luật chỉ nói phần vượt tính vào 632 (B:1343; D:1178-1180).

## 5. Bút toán

Bảng này là cách app ghi, dựng từ luật ở mục 4. Ở công ty `periodic` (kiểm kê định kỳ) `buildStockGl` trả mảng rỗng trong kỳ nên xem mục 5.4.

### 5.1 Kê khai thường xuyên, TT99

- Xuất NVL sang kho xưởng cùng TK 152: không bút toán.
- Phiếu nhập thành phẩm: NVL thực dùng Nợ 621 / Có 152 (A:263; B:1360). Phần NVL vượt mức bình thường Nợ 632 / Có 152. Chi phí chế biến tính từ giờ công đoạn thực tế nhân giá giờ trạm (ERPNext `M/work_order/services/operations.py:69`) cộng `additionalOperatingCost` của lệnh: Nợ 622 hoặc 627 theo khoản mục của trạm / Có 334, 214, 111... do kế toán định (bút toán chi phí gốc không do Sản xuất sinh, xem 5.3). Thành phẩm: Nợ 155 / Có 154 theo giá tạm tính (A:672; A:914).
- Cuối kỳ (đợt 6): Nợ 154 / Có 621, 622, 627 (A:625, :630, :636-642); chênh giữa giá thành thực tế và giá tạm tính điều chỉnh vào giá trị thành phẩm bằng `spreadValueChange` (`server/stock/spread.ts`), theo A:892.

### 5.2 Kê khai thường xuyên, TT133

- Phiếu nhập thành phẩm: NVL Nợ 154 / Có 152; thành phẩm Nợ 155 / Có 154 (D:1410-1440; D:1442).
- Chi phí nhân công, SXC vào thẳng Nợ 154 (không có 622, 627, D:7757); cuối kỳ phần vượt mức bình thường Nợ 632 / Có 154 (D:1438).

### 5.3 Chi phí gốc nhân công và SXC

Lương, khấu hao, điện của xưởng do Kế toán và Nhân sự ghi (bút toán thường). Sản xuất không tự sinh chúng. Đợt 6 chỉ đọc số dư phát sinh trên 621, 622, 627 (TT99) hoặc Nợ 154 ngoài NVL (TT133) của kỳ để phân bổ. Đây là cách "gom chi phí" của S36/S37.

### 5.4 Kiểm kê định kỳ

- TT133: trong kỳ không bút toán, chỉ sổ kho. Cuối kỳ qua 631 (D:4311-4388): Nợ 631 / Có 154 dở dang đầu kỳ; Nợ 631 / Có 611 hoặc 152 NVL dùng trong kỳ; Nợ 632 / Có 631 giá thành nhập kho (D:4478-4490); Nợ 154 / Có 631 dở dang cuối kỳ. Mặc định 631 đã có trong `server/stock/period-closing.ts`.
- TT99: không có 631 và 611, luật không nói bút toán (cần xác minh, Q9 ở `kho-fields/k1-phuong-phap.md`). Đề xuất: lệnh Giá thành kỳ chạy cùng các bút toán 5.1 vào cuối kỳ. Đưa vào "Cần điều phối quyết".

## 6. Công tắc, loại chứng từ, đánh số

Khoá phân hệ `manufacturing` thêm vào `FEATURE_KEYS` của `server/features/manifest.ts` (hiện chưa có; `loai-cong-ty-plan.md:99` đã dự kiến ngành `manufacturing`): `needs: ['stock']`, `startsOff`, `types` liệt kê dưới đây, `typesNeeding` cho Giá thành kỳ là `['accounting']`.

Loại mới: danh mục `operation` (Công đoạn), `workstation` (Trạm sản xuất); chứng từ `bom`, `workOrder`, `jobCard`, `manufactureTransfer` (xuất NVL, có cờ `isReturn` và `isAdditionalTransfer`), `manufactureEntry` (nhập thành phẩm), `manufactureConsumption` (tiêu hao, bật bằng cài đặt `materialConsumption`, mặc định tắt), `productionCosting` (giá thành kỳ).

Tiền tố mặc định đề xuất, kiểm chưa trùng với danh sách đã dùng (BGNCC BL CPB CTB DC DGL DMH DTTD GDNH GDT GLP GLS KC KK NKBT NN NS PBBP PBCP PCA PK PKT PNH SC TS TT VH YCBG YCTT YCVT; Bán hàng dự kiến BG, DBH, PGH): DM (BOM), LSX, CD (phiếu công đoạn), XNL, NTP, GT. Đây chỉ là mẫu mặc định khai ở `numbering: { pattern, reset, dateField }`; mọi số vẫn chỉnh ở trang Đánh số.

## 7. Dùng lại và dựng mới

Dùng lại (đã kiểm có trong repo): `server/stock/ledger.ts`, `gl.ts` (`registerStockVoucherType`, `buildStockGl`), `spread.ts` (`spreadValueChange`), `period-closing.ts`, `entry-types.ts` (đã có loại "Nhập thành phẩm" về 154 và "Xuất huỷ hàng hỏng, hao hụt trong định mức" về 632), `documents.ts`, `closing.ts`, `strategy.ts`; `server/features/manifest.ts`; `server/purchasing/documents.ts` làm khuôn một chứng từ nhiều dòng; lô và sê-ri, quy đổi ĐVT (`item_uoms`, `ItemUnitSelect`, `factorOf`); chart `server/accounting/charts/vn_tt99_2025.json` (có 154, 621, 622, 623, 627, 6271-6278, 152) và `vn_tt133_2016.json` (có 151-157, 631).

Dựng mới: khoá `manufacturing`; collection và migration cho 8 loại ở mục 6; `server/manufacturing/` (BOM, lệnh, phiếu công đoạn, xuất NVL, nhập thành phẩm, giá thành kỳ); màn hình theo `san-xuat-ui.md`. `server/sales/access.ts` là thư mục bán hàng duy nhất hiện có, không có khuôn nào để copy ở đó.

## 8. Thứ tự đợt

Mỗi đợt nửa ngày đến một ngày, kiểm riêng được. Chi tiết trường ở `san-xuat-fields/`.

| Đợt | Nội dung | Sau | Song song với |
|---|---|---|---|
| 0 | Nền: khoá `manufacturing`, Công đoạn, Trạm, thiết lập Sản xuất, đánh số, quyền | | |
| 1 | BOM (công đoạn, hao hụt, giá BOM) | 0 | 4 chuẩn bị |
| 2 | Lệnh sản xuất (sao BOM, trạng thái) | 1 | |
| 3 | Xuất NVL: nguyên thùng, xuất thêm, trả thừa, tiêu hao | 2 | 5 |
| 4 | Phiếu công đoạn ghi sản lượng | 0 và 2 | 3 |
| 5 | Nhập thành phẩm, bút toán tạm tính | 2 (và 4 khi lệnh có công đoạn) | 3 |
| 6 | Giá thành kỳ, dở dang (cần Kế toán) | 5 | |

Đợt 4 cần lệnh nên thật sự bắt đầu sau đợt 2. Đợt 3 và 5 độc lập nhau sau đợt 2, nhưng "Return Components" của đợt 3 cần đợt 5 để có "đã dùng"; kiểm riêng phần xuất, trả để sau.

## 9. Cần điều phối quyết

1. Mức bình thường của nguyên liệu: đề xuất lấy định mức BOM cộng hao hụt khai trên BOM; phần vượt vào 632 (B:1343; D:1178-1180). Luật không định nghĩa.
2. TT99 với kiểm kê định kỳ: luật im (mục 5.4). Đề xuất chạy bút toán giá thành cuối kỳ như kê khai thường xuyên.
3. TT133 tách khoản mục cho thẻ S18-DNN: đề xuất mở TK chi tiết 154 theo khoản mục (NVL, nhân công, SXC).
4. Phế liệu thu hồi và sản phẩm phụ: TT99 TK 154 bên Có có phế liệu thu hồi (A:615) nhưng đã loại khỏi phạm vi; có đưa vào không.
5. Kho xưởng dùng chung TK 152 (không bút toán khi chuyển) hay TK 154: đề xuất 152.
6. Phiếu tiêu hao riêng (`materialConsumption` của ERPNext, mặc định tắt): bật hay chưa.
7. Cho trả nguyên liệu thừa sớm hơn ERPNext (hiện chỉ sau Hoàn thành hoặc Đóng): đề xuất theo ERPNext.
8. (Đã chốt ở mục 10) Điện thoại: một ô số trả kho, dòng phụ tự tính số thực dùng, không thêm trường.
9. Nơi lưu công suất bình thường (cần để phân bổ SXC cố định): đề xuất trên Trạm.
10. Tiêu thức phân bổ 622 và 627 cho lệnh: đề xuất theo giờ công đoạn thực tế.
11. Trả NVL thừa theo TT133: luật không nói nguyên văn (mục 4).

## 10. Điều phối đã chốt (19/12/2026)

1. Mức bình thường của nguyên liệu = định mức BOM cộng hao hụt khai trên BOM; phần vượt vào 632.
2. TT99 với kiểm kê định kỳ: chạy bút toán giá thành cuối kỳ như kê khai thường xuyên; giữ ghi chú "cần xác minh" (Q9 của kho-fields/k1-phuong-phap.md).
3. TT133: mở TK chi tiết 154 theo khoản mục (NVL, nhân công, SXC) cho thẻ S18-DNN.
4. Phế liệu thu hồi và sản phẩm phụ: chủ dự án 19/12 "hiện tại không cần". Không làm trong lõi. Kế hoạch sản xuất (Production Plan), dự báo, lịch sản xuất tổng cũng không làm (cùng câu trả lời).
5. Kho xưởng dùng TK 152, chuyển kho không bút toán.
6. Phiếu tiêu hao riêng: theo ERPNext, cài đặt có sẵn, mặc định tắt.
7. Trả nguyên liệu thừa: theo ERPNext, chỉ sau Hoàn thành hoặc Đóng.
8. Màn điện thoại: MỘT ô số nhập là số trả kho (người xưởng cân rồi gõ), có dòng phụ hiện số thực dùng tự tính (đã chuyển trừ trả). Không thêm bước, không thêm trường lưu.
9. Công suất bình thường lưu trên Trạm (luật cần, ERPNext không có).
10. Phân bổ 622, 627 cho lệnh theo giờ công đoạn thực tế.
11. Trả NVL thừa theo TT133: luật không nói nguyên văn; ghi giảm 154 tương ứng, giữ "cần xác minh".

## 11. Đối chiếu trích dẫn

Đã mở từng dòng bằng `sed -n` ngày 2026-12-19. A, B, C, D, VAS như mục 4. "Đúng" = dòng đúng nội dung; "Sửa" = số dòng đã đổi.

| Trích dẫn | Nguyên văn ngắn | Kết quả |
|---|---|---|
| A:263 | "Khi xuất kho nguyên liệu, vật liệu sử dụng vào sản xuất, kinh doanh, ghi: Nợ các TK 621, 623, 627..." | Đúng |
| A:289 | "Đối với nguyên liệu, vật liệu thừa, thiếu phát hiện khi kiểm kê" | Đúng |
| A:297 | "Nếu thiếu do giá trị nguyên liệu, vật liệu hao hụt trong phạm vi định mức, ghi: Nợ TK 632" | Đúng |
| A:485-530 | "TÀI KHOẢN 154 - CHI PHÍ SẢN XUẤT, KINH DOANH DỞ DANG" (nguyên tắc d :500, đ :509, e :520) | Đúng |
| A:509 | "Cuối kỳ, phân bổ và kết chuyển chi phí sản xuất chung cố định... theo mức công suất bình thường" | Đúng |
| A:615 | "Trị giá phế liệu thu hồi, giá trị sản phẩm hỏng không sửa chữa được" (bên Có 154) | Sửa (trước ghi A:594-616) |
| A:625 | "kết chuyển chi phí nguyên liệu, vật liệu trực tiếp... Nợ TK 154, Nợ TK 632 (phần... trên mức bình thường), Có TK 621" | Đúng |
| A:630 | "kết chuyển chi phí nhân công trực tiếp... Nợ TK 154, Nợ TK 632... Có TK 622" | Đúng |
| A:636 | "mức sản phẩm thực tế... cao hơn hoặc bằng công suất bình thường... Nợ TK 154 Có TK 627" | Đúng |
| A:642 | "mức sản phẩm thực tế... thấp hơn công suất bình thường... Nợ TK 632 (phần... không phân bổ)" | Đúng |
| A:672 | "Giá thành sản phẩm thực tế nhập kho trong kỳ, ghi: Nợ TK 155 Có TK 154" | Đúng |
| A:867 | "Không được tính vào giá gốc sản phẩm... chi phí... phát sinh trên mức bình thường" | Đúng |
| A:892 | "Trường hợp doanh nghiệp ghi sổ chi tiết nhập, xuất kho sản phẩm hàng..." (hệ số chênh lệch) | Đúng |
| A:914 | "Nhập kho sản phẩm do doanh nghiệp sản xuất ra... Nợ TK 155 Có TK 154" | Đúng |
| B:1343 | "Phần chi phí nguyên liệu, vật liệu trực tiếp vượt trên mức bình thường... kết chuyển ngay vào Tài khoản 632" | Đúng |
| B:1360 | "Khi xuất nguyên liệu, vật liệu sử dụng cho hoạt động sản xuất sản phẩm" (Nợ 621 Có 152) | Đúng |
| B:1371 | "số nguyên liệu, vật liệu xuất ra không sử dụng hết... nhập lại kho: Nợ TK 152 Có TK 621" | Đúng |
| B:1630 | "Chi phí sản xuất chung phản ánh trên Tài khoản 627... hạch toán chi tiết theo 2 loại" | Đúng |
| C:601-627 | "SỔ CHI PHÍ SẢN XUẤT, KINH DOANH" (S36-DN) | Đúng |
| C:629-658 | "THẺ TÍNH GIÁ THÀNH SẢN PHẨM, DỊCH VỤ" (S37-DN) | Đúng |
| C:651-653 | "Giá thành sản phẩm = dở dang đầu kỳ + phát sinh - dở dang cuối kỳ" | Sửa (trước ghi :645-654) |
| C:656 | "Căn cứ vào biên bản kiểm kê và đánh giá sản phẩm dở dang" | Đúng |
| D:1151-1186 | "Điều 26. Tài khoản 154 - Chi phí sản xuất, kinh doanh dở dang" | Đúng |
| D:1178-1180 | "chi phí nguyên liệu... nhân công vượt trên mức bình thường... tính vào giá vốn hàng bán" | Sửa (trước ghi :1180, đ bắt đầu :1178) |
| D:1410-1440 | "Kết cấu và nội dung phản ánh của Tài khoản 154"; bên Có :1424 | Sửa (trước ghi :1405) |
| D:1438 | "phải hạch toán vào giá vốn hàng bán (Có TK 154, Nợ TK 632)" | Đúng |
| D:1442-1492 | "Điều 27. Tài khoản 155 - Thành phẩm" (Điều 28 bắt đầu :1493) | Sửa (trước ghi :1500) |
| D:1472-1479 | "hệ số chênh lệch giữa giá thành thực tế và giá hạch toán của thành phẩm" | Đúng (dòng mới thêm) |
| D:4274-4310 | "Điều 60. Tài khoản 611 - Mua hàng" | Đúng |
| D:4311-4388 | "Điều 61. Tài khoản 631 - Giá thành sản xuất"; kết cấu :4379 | Đúng |
| D:4317-4318 | "kê khai thường xuyên không sử dụng tài khoản này" | Sửa (trước ghi :4322) |
| D:4389-4491 | "Điều 62. Tài khoản 632 - Giá vốn hàng bán" (Điều 63 :4492) | Đúng |
| D:4478-4490 | "2.2.2. Đối với doanh nghiệp sản xuất và kinh doanh dịch vụ" | Sửa (trước ghi :4476, đó là số trang) |
| D:7757 | "13 154 Chi phí sản xuất, kinh doanh dở dang" | Đúng |
| D:7897 | "42 631 Giá thành sản xuất" | Đúng |
| D:12267-12268 | "Sổ chi phí sản xuất, kinh doanh S17-DNN; Thẻ tính giá thành S18-DNN" | Đúng |
| D:13250, :13286 | "Mẫu số S17-DNN"; "Mẫu số S18-DNN" | Sửa (trước ghi :14250-14290 gộp) |
| D:14244, :14270-14290 | "(Mã số S17-DNN)" hướng dẫn; "THẺ TÍNH GIÁ THÀNH... (Mẫu số S18-DNN)" hướng dẫn và công thức | Sửa |
| VAS:30 | "Chi phí sản xuất chung cố định phân bổ... dựa trên công suất bình thường" | Sửa (trước ghi :25-35) |
| VAS:34-35 | "một quy trình sản xuất ra nhiều loại sản phẩm"; "sản phẩm phụ... giá trị thuần có thể thực hiện được" | Sửa |

Số dòng không thuộc mục 4 nhưng cũng đã kiểm: D:4379-4388 (631 kết cấu, đúng), D:1151-1441 (dot-6, Điều 26 đến hết kết cấu 154, đúng).

## 12. Chừa chỗ cho phần bổ sung sau (19/12/2026)

Chủ dự án có thể bổ sung sau: Kế hoạch sản xuất (Production Plan), dự báo, lịch sản xuất tổng; phế liệu và sản phẩm phụ. Khi dựng lõi:
- Tạo Lệnh sản xuất và tạo Yêu cầu vật tư cho lệnh là hàm dịch vụ ở `server/manufacturing/` (nhận đầu vào dữ liệu, không phụ thuộc màn hình), như ERPNext `production_plan.py` gọi lại hàm tạo Work Order. Nút trên màn chỉ gọi hàm đó.
- Bung nguyên liệu từ BOM (số cần theo số lượng, có hao hụt) là một hàm dùng chung, để kế hoạch sau này gọi lại.
- Không thêm trường hay bảng nào cho kế hoạch hay phế liệu bây giờ; phần bổ sung sau thêm bằng migration mới (trường liên kết `productionPlan` để trống cho dữ liệu cũ).
- Ghi sản lượng và thời gian vào Phiếu công đoạn cũng là hàm dịch vụ (nhận phiếu, khoảng thời gian, số đạt, số hỏng) có khoá chống ghi trùng theo `submission.md`, để sau này gateway IoT gọi qua API (khoá API riêng, vai trò chỉ ghi sản lượng) mà không đổi lõi. Chưa thêm trường "nguồn" hay bảng nối máy bây giờ.
