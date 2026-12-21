# Đợt 6: Giá thành kỳ và sản phẩm dở dang (CẦN Kế toán)

Phụ thuộc: đợt 5. `typesNeeding: ['accounting']`: tắt Kế toán thì loại này ẩn. Kiểm riêng: một kỳ có hai lệnh (một xong, một dở); chạy giá thành ra thẻ S37-DN (TT99) hoặc S18-DNN (TT133); điều chỉnh giá thành phẩm.
ERPNext không có chứng từ này (nó tính giá lúc nhập, không có giá thành theo kỳ kiểu VN). Toàn bộ do luật bắt buộc; không có "trường ERPNext tương ứng".

Nguồn luật (đường dẫn `san-xuat.md` mục 4): TT99 sổ S36-DN, thẻ S37-DN (C:601-658; công thức giá thành :651-653; dở dang cuối kỳ từ biên bản kiểm kê :656); TT99 154 (A:485-530, :594-616, :623-690); TT99 155 1.c, 1.e (A:867, A:892); TT133 Điều 26 (D:1151-1441), Điều 27 (D:1442-1492), Điều 61, 62 (D:4311-4491); S17/S18-DNN (D:13250, :14244 (S17-DNN), :13286, :14270-14290 (S18-DNN)).

## Công thức (luật)

Giá thành sản phẩm = dở dang đầu kỳ cộng chi phí phát sinh trong kỳ trừ dở dang cuối kỳ (C:651-653; TT133 kết cấu 631 D:4379-4388). Dở dang cuối kỳ lấy từ "biên bản kiểm kê và đánh giá sản phẩm dở dang" (C:656).

## Chứng từ `productionCosting`

| Trường               | Kiểu                     | Bắt buộc | Ghi chú                                |
| -------------------- | ------------------------ | -------- | -------------------------------------- |
| code                 | số theo Đánh số          | có       |                                        |
| periodFrom, periodTo | ngày                     | có       | theo kỳ kế toán                        |
| costCenterId         | trung tâm chi phí / nơi  | không    | TT99 154 chi tiết theo nơi (A:485-530) |
| status               | Nháp, Đã chạy, Đã ghi sổ |          |                                        |

## Dòng theo sản phẩm (hoặc lệnh) `productionCostingLines`

| Trường                                                 | Kiểu             | Ghi chú                                                                                                                  |
| ------------------------------------------------------ | ---------------- | ------------------------------------------------------------------------------------------------------------------------ |
| itemId, workOrderId                                    |                  | một dòng mỗi lệnh có phát sinh trong kỳ                                                                                  |
| openingWipValue                                        | tiền             | dở dang đầu kỳ = dở dang cuối kỳ trước (tự điền)                                                                         |
| directMaterialCost                                     | tiền, tự         | TT99: Nợ 621 thực tế; TT133: Nợ 154 phần NVL                                                                             |
| directLaborCost                                        | tiền, tự phân bổ | TT99: 622; TT133: Nợ 154 phần nhân công; phân bổ cho lệnh theo giờ công đoạn (`san-xuat.md` mục 9, điểm 10)              |
| overheadCost                                           | tiền, tự phân bổ | TT99: 627 (6271-6278); TT133: Nợ 154 phần SXC; cố định theo công suất bình thường (A:509), biến đổi phân bổ hết (B:1630) |
| unabsorbedOverhead                                     | tiền             | SXC cố định không phân bổ do công suất thấp: Nợ 632 (A:642)                                                              |
| excessCost                                             | tiền             | NVL và nhân công vượt mức bình thường: Nợ 632 (B:1343; A:625, :630; D:1178-1180)                                         |
| endingWipQty + uomId, endingWipPercent, endingWipValue | số, %, tiền      | dở dang cuối kỳ: người dùng nhập số lượng và mức hoàn thành theo công đoạn (biên bản kiểm kê, C:656); app tính giá trị   |
| actualUnitCost, provisionalUnitCost, variance          | tiền             | giá thành thực tế, giá tạm tính (từ đợt 5), chênh                                                                        |

## Hành vi

1. Chạy: đọc phát sinh kỳ trên 621, 622, 627 (TT99) hoặc Nợ 154 ngoài NVL (TT133) từ sổ Kế toán; phân bổ cho lệnh; tính cột trên.
2. Ghi sổ (bút toán, `san-xuat.md` mục 5.1, 5.2): kết chuyển Nợ 154 / Có 621, 622, 627 (A:625, :630, :636); phần vượt và không phân bổ Nợ 632 (A:642); chênh giữa giá thành thực tế và giá tạm tính điều chỉnh vào giá trị thành phẩm đã nhập bằng `spreadValueChange` (`server/stock/spread.ts`), theo A:892 (TT133 Điều 27 e, D:1472-1479).
3. Sổ S36-DN hoặc S17-DNN: danh sách chi phí kỳ theo khoản mục; thẻ S37-DN hoặc S18-DNN: một thẻ cho mỗi sản phẩm (xem `san-xuat-ui.md`).

## Kiểm kê định kỳ

- TT133 (D:4311-4388): kỳ đó dùng 631: kết chuyển Nợ 631 / Có 154 dở dang đầu kỳ; Nợ 631 NVL dùng; Nợ 632 / Có 631 giá thành nhập kho (D:4478-4490); Nợ 154 / Có 631 dở dang cuối kỳ. Mặc định 631 đã có ở `server/stock/period-closing.ts`.
- TT99: không có 631 và 611, luật không nói (cần xác minh, `kho-fields/k1-phuong-phap.md` mục 4.5, 4.6; Q9). Đề xuất như kê khai thường xuyên (`san-xuat.md` mục 9, điểm 2).

## Khi tắt Kế toán

Loại này ẩn hoàn toàn. Giá thành phẩm chỉ là giá tạm tính ở đợt 5.

## Hao hụt vượt định mức bình thường (luật bắt buộc, chủ dự án chốt 20/12/2026, chưa viết code)

Vì sao bắt buộc: phần hao hụt vượt mức bình thường không được tính vào giá trị hàng tồn kho mà phải vào giá vốn hàng bán. Căn cứ nguyên văn (đã đối chiếu bằng `sed -n`):

- TT133 Điều 26 khoản 1.đ, `tt133/tt133full.txt:1178-1180`: "Chi phí nguyên liệu, vật liệu, chi phí nhân công vượt trên mức bình thường và chi phí sản xuất chung cố định không phân bổ thì không được tính vào giá trị hàng tồn kho mà phải tính vào giá vốn hàng bán của kỳ kế toán." Điều 27 khoản 1.c (cùng file, dòng 1455-1457) lặp lại cho thành phẩm: không tính vào giá gốc thành phẩm "Chi phí nguyên liệu, vật liệu, chi phí nhân công và các chi phí sản xuất, kinh doanh khác phát sinh trên mức bình thường".
- TT99 TK 621 mục d, `tt99/congbao/59646-1-20251573-157499.txt:1375-1378`: "Đối với chi phí nguyên vật liệu trực tiếp vượt trên mức bình thường hoặc hao hụt được tính ngay vào giá vốn hàng bán, ghi: Nợ TK 632 - Giá vốn hàng bán / Có TK 621 - Chi phí nguyên liệu, vật liệu trực tiếp." Mục e (cùng file, dòng 1355-1356) và kết chuyển cuối kỳ `tt99/congbao/59637-1-20251567-156899.txt:626-629` ("Nợ TK 154 ... Nợ TK 632 - Giá vốn hàng bán (phần chi phí NVL trên mức bình thường) / Có TK 621 ...").
- TT133 Bên Có TK 154 (Điều 26 khoản 6), `tt133/tt133full.txt:1432-1438`: "Phản ánh chi phí nguyên vật liệu, chi phí nhân công vượt trên mức bình thường không được tính vào trị giá hàng tồn kho mà phải tính vào giá vốn hàng bán của kỳ kế toán. Đối với doanh nghiệp sản xuất theo đơn đặt hàng, ... thì phải hạch toán vào giá vốn hàng bán (Có TK 154, Nợ TK 632);". (Bản đầu của mục này ghi "chưa có nguyên văn" vì chỉ đọc dòng 1434-1438; đọc từ dòng 1432 thì câu bao cả nguyên liệu, nhân công vượt mức.) Phần này không thuộc "phế phẩm, sản phẩm phụ" đã gác lại.

### Định mức hao hụt bình thường: dùng `processLossPercentage` của BOM, không thêm trường mới

Lý do chọn: BOM đã có `processLossPercentage` (đợt 1, ERPNext `process_loss_percentage`; `bom/services/costing.py:358` coi số thành phẩm tốt là `quantity - processLossQty`). Con số đó chính là "hao hụt bình thường" mà người làm định mức đã khai, nên không bắt nhập hai chỗ. Chọn theo từng dòng nguyên liệu (hao hụt riêng từng vật liệu) bị loại vì: ERPNext không có, thêm cột ở bảng nguyên liệu của BOM và lệnh, và hao hụt trên phiếu nhập (`processLossQty`) đo bằng thành phẩm chứ không theo từng nguyên liệu, nên không có số thực tế để so từng dòng.

- Lệnh lấy sẵn tỷ lệ này lúc tạo từ BOM (đợt 2 đã chép `bomId`; đọc `processLossPercentage` của BOM đã duyệt khi chạy giá thành, không cần cột mới trên lệnh). Lệnh không có BOM: định mức 0, mọi hao hụt là vượt mức.
- Định mức của một phiếu nhập = `fgCompletedQty x processLossPercentage / 100`. Vượt mức = `max(0, processLossQty - định mức)`.

### Giá trị phần vượt

Giá gốc một đơn vị chưa trừ hao hụt `u = tổng giá vốn phiếu nhập / fgCompletedQty` (tổng giá vốn = `totalOutgoingValue + consumptionValue + totalAdditionalCosts + operatingCost` như đợt 5). Giá trị phần vượt `excessLossValue = vượt mức x u`. Đợt 5 giữ nguyên giá nhập tạm tính (chia cho cả hao hụt, `(fgCompletedQty - processLossQty)`), nên toàn bộ hao hụt đang nằm trong giá thành phẩm; đợt 6 lấy `excessLossValue` ra khỏi giá trị thành phẩm đã nhập.

Trường mới cho dòng giá thành (`productionCostingLines`): `normalLossQty`, `excessLossQty`, `excessLossValue`; cột `excessCost` của dòng cộng thêm `excessLossValue` và hiện chi tiết phần này trên thẻ (không gộp vào số vượt định mức của nhân công, chi phí chung).

### Bút toán lúc ghi sổ giá thành (đã sửa 20/12/2026 sau khi dựng)

Bản đầu viết Nợ 154 phần trong mức, Nợ 632 phần vượt, Có 621 rồi thêm Nợ 632 / Có 155; làm vậy 632 bị ghi hai lần phần vượt và 154 lệch. Bản dựng ghi gọn như sau, 154 khớp:

1. Mỗi lệnh có `I` chi phí kỳ (621+622+627 hoặc nợ 154), `W0` dở dang đầu kỳ, `W1` dở dang cuối kỳ, `C = W0 + I - W1` giá thành của phần đã làm (kể cả hao hụt), `X` giá trị hao hụt vượt mức, `P` giá các phiếu nhập đã đưa vào kho.
2. TT99, kết chuyển trước: Nợ 154 / Có 621, 622, 627 bằng `I` (T99-A:626-629 khoản 6.a, b, c). Phần vượt không tách ở dòng kết chuyển mà ở bước 3.
3. Cả hai: điều chỉnh giá thành phẩm nhập kho trong kỳ: Nợ 155 (và Nợ 632 với phần hàng đã bán) bằng `C - X - P`, Nợ 632 bằng `X`, Có 154 bằng `C - P`. Sau đó TK 154 còn đúng `W1`. Khi `C = P` (chưa có chi phí nhân công, chung ngoài phiếu), bút toán chỉ còn Nợ 632 / Có 155 bằng `X`. Cùng một kết quả với cách ghi Nợ 632 / Có 154 theo T133:1432-1438 rồi Nợ 154 / Có 155 để hạ giá thành phẩm; app gộp theo tài khoản.
4. Phần `C - X - P` chia cho từng phiếu nhập theo giá trị phiếu và ghi vào sổ kho bằng `spreadValueChange` (phần còn trong kho vào 155, phần đã bán vào 632); số lượng tồn không đổi. Huỷ giá thành: `stock.cancel` lấy các dòng giá trị về, bút toán đảo.
5. Hao hụt vượt mức tính theo từng phiếu nhập (định mức = số làm ra x % của BOM): phiếu dưới mức không bù cho phiếu vượt mức.
6. Kỳ kiểm kê định kỳ: xem mục "Giá thành khi kiểm kê định kỳ" bên dưới (đã làm).

### Test phải có (trước khi báo đợt 6 xong)

Chạy ở cả TT99 và TT133, SQLite rồi PG:

1. BOM hao hụt 5%; nhập 100, hao hụt 5: không có phần vượt, không Nợ 632; giá thành phẩm không đổi.
2. Cùng BOM, hao hụt 8: vượt 3, `excessLossValue = 3 x u`; ghi sổ giá thành Nợ 632 đúng số này; giá trị kho thành phẩm giảm đúng số này; số lượng tồn không đổi.
3. TT99: Nợ 154, Nợ 632, Có 621 khớp với 621 đã ghi lúc xuất; TT133: Nợ 632 / Có 155.
4. BOM không khai hao hụt (0%): mọi hao hụt là vượt mức.
5. Hai phiếu nhập trong kỳ, một vượt một không; tổng đúng và chỉ phần vượt vào 632.
6. Chạy lại giá thành cùng kỳ không ghi đôi; huỷ phiếu nhập trả giá trị về.
7. Bản tắt Kế toán: loại giá thành ẩn, không bút toán (giá thành phẩm là giá tạm tính của đợt 5, gồm cả hao hụt).

## Đã dựng phần máy chủ (20/12/2026, chưa nối vào file cũ)

Chỉ file mới. Migration `202612260600_manufacturing_costing` (cột trên vỏ `productionCostings`, bảng `productionCostingLines`, duy nhất `(documentId, workOrderId)`); `server/manufacturing/costing-errors.ts`, `costing.ts` (công thức `figure`, đọc sổ và phiếu `gather`, chạy `runCosting`, duyệt `confirmCosting`, bút toán `buildCostingLines`, bước duyệt/huỷ `costingStepHandler`), `costing-types.ts` (loại `productionCosting`, nhóm giá "Giá và chi phí"), `costing-register.ts` (`registerProductionCosting(container)`).

Cách chạy: đọc từ sổ cái trong kỳ (không tính chính phiếu giá thành): nguyên liệu là Nợ 621 (TT99) hoặc Nợ 154 (TT133) của các phiếu tiêu hao và phiếu nhập, ghép vào lệnh qua phiếu; nhân công và chung là số ròng các tài khoản 622*, 627* (TT99) hoặc Nợ ròng 154 ngoài các phiếu sản xuất (TT133, gộp vào cột chung vì TT133 không tách). Chia cho lệnh theo giờ của phiếu công đoạn đã duyệt trong kỳ; không có giờ thì theo số lượng làm ra; không có cả hai thì từ chối (`NO_BASIS`). Dở dang đầu kỳ lấy từ giá thành đã duyệt gần nhất trước kỳ. Dở dang cuối kỳ: người dùng gõ số lượng và % hoàn thành trên dòng, app tính `W1 = (W0 + I) x tương đương / (làm ra + tương đương)`. Chạy lại cho cùng bản nháp ra cùng dòng, giữ số dở dang đã gõ. Hai giá thành đã duyệt trùng ngày (cùng trung tâm chi phí hoặc một bên không có) bị từ chối (`OVERLAP`).

Chưa làm, kèm lý do:

- Nhân công vượt mức bình thường: chưa có định mức nhân công, `excessCost` chỉ chứa hao hụt vượt mức.
- Sổ S36-DN, thẻ S37-DN, S17-DNN, S18-DNN, màn hình và API nút "Chạy giá thành": làm cùng màn hình sau commit (mẫu theo phụ lục thông tư).

## Chi phí sản xuất chung cố định không phân bổ (20/12/2026)

**Luật.** TT99 TK 154 khoản 6.d, `tt99/congbao/59637-1-20251567-156899.txt:642-651`: "Trường hợp mức sản phẩm thực tế sản xuất ra thấp hơn công suất bình thường thì doanh nghiệp phải tính và xác định chi phí sản xuất chung cố định phân bổ vào chi phí chế biến cho mỗi đơn vị sản phẩm theo mức công suất bình thường để tính vào giá thành sản phẩm. Khoản chi phí sản xuất chung cố định không được tính vào giá thành sản phẩm theo quy định được ghi nhận vào giá vốn hàng bán trong kỳ, ghi: Nợ TK 154 / Nợ TK 632 - Giá vốn hàng bán (phần chi phí sản xuất chung cố định không phân bổ vào giá thành sản phẩm) / Có TK 627 - Chi phí sản xuất chung." Khoản 6.c (dòng 632-641) nói: sản phẩm thực tế cao hơn hoặc bằng công suất bình thường thì phân bổ toàn bộ (cố định và biến đổi) vào 154. TT133 Điều 26 khoản 1.đ, `tt133/tt133full.txt:1178-1180`: "chi phí sản xuất chung cố định không phân bổ thì không được tính vào giá trị hàng tồn kho mà phải tính vào giá vốn hàng bán"; Bên Có TK 154, `tt133full.txt:1434-1438`: "... chi phí sản xuất chung cố định không được tính vào trị giá hàng tồn kho thì phải hạch toán vào giá vốn hàng bán (Có TK 154, Nợ TK 632);". TT133 không định nghĩa công suất bình thường; app dùng cùng cách tính của TT99.

**ERPNext** (đã tra `/root/jobs/erpnext/erpnext`): không có chi phí chung cố định hay biến đổi, không có công suất bình thường, không có phần không phân bổ (`grep fixed_overhead|normal_capacity|unabsorbed` không ra gì; Workstation chỉ có `production_capacity`, số việc chạy song song, và `hour_rate`). Cách làm là của app, theo thông tư.

**Quyết định (gọn nhất, không sửa file cũ):**

- Đánh dấu chi phí chung cố định bằng bảng mới `manufacturingFixedOverheads` (`kind` là `account` hoặc `costCenter`, `targetId`; duy nhất theo cặp). Một khoản phát sinh là cố định khi tài khoản của nó (một tài khoản con của 627) hoặc trung tâm chi phí của nó được đánh dấu. Chưa đánh dấu gì thì không có gì cố định, mọi chi phí chung vào giá thành (đúng 6.c). Lý do không đặt cờ trên tài khoản: form tài khoản và chart là file cũ; lý do có thêm trung tâm chi phí: TT133 không có tiểu khoản 627, mọi chi phí chung nằm ở 154 nên chỉ phân biệt được theo nơi phát sinh. Đổi sang cờ trên tài khoản về sau chỉ là đổi nơi đọc ở `gather`.
- Nhân công 622 không bao giờ cố định.
- Công suất bình thường lấy từ trạm: `workstations.normalCapacityHours` (giờ một tháng ở công suất bình thường, đã có từ đợt 0, chỉ hiện khi bật Kế toán). Công suất bình thường của kỳ = tổng giờ của các trạm có khai x số tháng của kỳ (kỳ lẻ tính theo ngày trên số ngày của tháng, `monthsOf`). Giờ thực tế = tổng giờ các phiếu công đoạn đã duyệt trong kỳ của các trạm đó. `capacityRatio = min(1, thực tế / bình thường)`. Không trạm nào khai công suất thì tỷ lệ là 1 (không có gì để so).
- Phần không phân bổ `U = cố định x (1 - capacityRatio)`; chia cho lệnh theo cùng căn cứ với chi phí chung (giờ, rồi số lượng); `unabsorbedOverhead` của dòng ghi phần của lệnh; chi phí chung vào giá thành của lệnh là phần còn lại.
- Bút toán: TT99 `Nợ 154 (phần phân bổ), Nợ 632 (U) / Có 627` (đúng câu 6.d, tài khoản 627 con nào có phát sinh thì ghi Có đúng số của nó); TT133 `Nợ 632 / Có 154` bằng U (T133:1434-1438); TT133 kiểm kê định kỳ `Nợ 632 / Có 631` bằng U (luật không nói, theo đúng chỗ chi phí đang nằm).

## Giá thành khi kiểm kê định kỳ (20/12/2026)

**Điều chỉnh một điểm trong lệnh giao: TK 631 là của TT133, không phải TT99.** Điều 61 TT133 (`tt133/tt133full.txt:4311-4388`) là "Tài khoản 631 - Giá thành sản xuất". TT99 không có TK 631 (tìm `631` trong cả thư mục `tt99/` chỉ ra một dòng không liên quan, `59652-...157899...txt:434`; đã ghi từ trước ở `kho-fields/k1-phuong-phap.md` mục 4.5, luật TT99 không nói bút toán, Q9). Nên hai chế độ khác nhau:

**TT133, kiểm kê định kỳ, dùng 631.** Nguyên văn: "Tài khoản này dùng để phản ánh tổng hợp chi phí sản xuất và tính giá thành sản phẩm, dịch vụ ... trong trường hợp hạch toán hàng tồn kho theo phương pháp kiểm kê định kỳ;" (T133:4313-4316); "Đối với doanh nghiệp hạch toán hàng tồn kho theo phương pháp kê khai thường xuyên không sử dụng tài khoản này;" (4317-4318); "Chỉ hạch toán vào tài khoản 631 các loại chi phí ...: chi phí nguyên liệu, vật liệu trực tiếp; chi phí nhân công trực tiếp; ... chi phí sản xuất chung." (4321-4325); Bên Nợ: "Chi phí sản xuất, kinh doanh sản phẩm, dịch vụ dở dang đầu kỳ; Chi phí sản xuất, kinh doanh sản phẩm, dịch vụ thực tế phát sinh trong kỳ." (4380-4382); Bên Có: "Giá thành sản phẩm nhập kho, dịch vụ hoàn thành kết chuyển vào tài khoản 632 'Giá vốn hàng bán'. Chi phí sản xuất, kinh doanh sản phẩm, dịch vụ dở dang cuối kỳ kết chuyển vào tài khoản 154 ..." (4383-4387); "Tài khoản 631 không có số dư cuối kỳ." (4388). TK 154 trong chế độ này "chỉ phản ánh giá trị thực tế của sản phẩm, dịch vụ dở dang đầu kỳ và cuối kỳ" (T133:1155-1157). TK 632 (2.2.2): Nợ "Trị giá vốn của thành phẩm, dịch vụ tồn kho đầu kỳ; ... Trị giá vốn của thành phẩm sản xuất xong nhập kho" (4480-4483), Có "Kết chuyển giá vốn của thành phẩm, dịch vụ tồn kho cuối kỳ vào bên Nợ TK 155; TK 154" (4485-4486).

Bút toán của giá thành (mỗi lệnh):

1. `Nợ 631 / Có 154` bằng dở dang đầu kỳ `W0` (631 Bên Nợ, 154 chỉ giữ dở dang).
2. `Nợ 632 / Có 631` bằng giá thành `C` của phần làm xong (631 Bên Có, đưa vào 632). Hao hụt vượt mức nằm trong `C` nên đã ở 632; tồn kho cuối kỳ do kiểm kê lấy giá trị từ sổ kho đã hạ đi phần vượt (`spreadValueChange`), nên 632 = tồn đầu + giá thành - tồn cuối giữ đúng.
3. `Nợ 154 / Có 631` bằng dở dang cuối kỳ `W1`.
4. `Nợ 632 / Có 631` bằng chi phí chung cố định không phân bổ U.
   Phần "Nợ 631" của nguyên vật liệu, nhân công, chung trong kỳ do phiếu kết chuyển cuối kỳ (nguyên vật liệu, Q10) và bút toán nhật ký của kế toán ghi; giá thành đọc nhân công và chung từ Nợ ròng của 631 ngoài các phiếu sản xuất, phiếu giá thành và phiếu kết chuyển cuối kỳ, và đọc nguyên vật liệu của lệnh từ sổ kho (các phiếu sản xuất không ghi bút toán). Nếu kế toán chia nguyên vật liệu sang 631 khác với sổ kho thì 631 còn số dư và kế toán thấy ngay trên sổ; đó là chỗ kiểm cho Q10.

**TT99, kiểm kê định kỳ, không có 631.** Luật không nói (Q9); app theo cách đã chốt cho cả kho: bút toán như kê khai thường xuyên, ghi một lần cuối kỳ. Vì các phiếu sản xuất không ghi bút toán nên phiếu giá thành tự ghi thành phẩm: `Nợ 154 / Có 621, 622, 627` (kết chuyển, như T99-A:626-629), rồi `Nợ 155` (phần ở lại kho, vào tài khoản kho của kho thành phẩm), `Nợ 632` (hao hụt vượt mức `X`) `/ Có 154` bằng `C` (T99-A:672-674, TK 154 mục h: "Giá thành sản phẩm thực tế nhập kho trong kỳ, ghi: Nợ TK 155 / Có TK 154"). 154 còn lại đúng `W1`. Phần giá trị đưa vào kho đi cùng sổ kho nên phiếu kết chuyển cuối kỳ của kho lấy đúng giá trị.

Không bút toán nào của chế độ định kỳ ghi phần `spreadValueChange` (chỉ sổ kho), vì giá trị tồn do phiếu kết chuyển cuối kỳ tính từ sổ kho.

## Test (20/12/2026)

Sáu file: `manufacturing-costing-tt99.test.ts` và `-tt133.test.ts` (11 ca, kê khai thường xuyên), `manufacturing-costing-periodic-tt99.test.ts` và `-tt133.test.ts` (2 ca, kiểm kê định kỳ), `manufacturing-costing-migration.test.ts`. Danh sách ca ở `manufacturing-costing-scenarios.ts` (trợ giúp `manufacturing-costing-cases.ts`). Mọi ca ghi Nợ/Có từng dòng (nguyên liệu 10.000 cho 20 thành phẩm):

| Ca                                                                         | TT99                                                                                                            | TT133                                                                                    |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 1. Hao hụt đúng định mức (10%: 2 trên 20)                                  | Nợ 154 10.000 / Có 621 10.000, không 632; giá kho không đổi                                                     | không bút toán; giá kho không đổi                                                        |
| 2. Hao hụt 5 trên 20, định mức 2: vượt 3                                   | thêm Nợ 632 1.500 / Có 155 1.500; giá kho giảm 1.500, số lượng 15 giữ nguyên                                    | Nợ 632 1.500 / Có 155 1.500                                                              |
| 3. Cân đối và TK 154 hết số dư                                             | Nợ = Có; 154 và 621 ròng 0 cùng với phiếu                                                                       | Nợ = Có; 154 ròng 0                                                                      |
| 4. BOM định mức 0%: hao hụt 2 đều vượt                                     | Nợ 632 1.000                                                                                                    | Nợ 632 1.000                                                                             |
| 5. Hai phiếu (hao 1 và hao 3, định mức 1 mỗi phiếu)                        | vượt 0 và 2: Nợ 632 1.000, không bù                                                                             | như TT99                                                                                 |
| 6. Chạy lại, giá thành thứ hai bị từ chối, huỷ trả giá trị, huỷ phiếu nhập | `OVERLAP`; giá kho về như cũ khi huỷ; ghi lại chỉ một lần; huỷ phiếu nhập thì không còn gì để tính (`NO_LINES`) | như TT99                                                                                 |
| 7. Chia chi phí cho hai lệnh theo giờ (1 : 3)                              | 622 4.000 và 627 8.000 chia 1:3; Nợ 154 20.000, Nợ 155 12.000, Có 621 20.000, 622 4.000, 627 8.000              | 154 12.000 chia 1:3: Nợ 155 12.000 / Có 154 12.000                                       |
| 8. Dở dang cuối kỳ chuyển sang đầu kỳ sau                                  | 5.000/3 còn dở dang; kỳ sau mở đầu bằng số đó                                                                   | như TT99                                                                                 |
| 9. Tắt Kế toán                                                             | `closedBy(['accounting'])` đóng loại `productionCosting`                                                        | như TT99                                                                                 |
| 10. Chung cố định 8.000, trạm dùng 1 giờ trên 4 giờ bình thường            | phân bổ 2.000, không phân bổ 6.000: Nợ 154 10.000, Nợ 155 2.000, Nợ 632 6.000, Có 621 10.000, Có 627x 8.000     | Nợ 632 6.000, Nợ 155 2.000 / Có 154 8.000                                                |
| 11. Công suất đạt (4 giờ), hoặc chưa đánh dấu gì                           | không phần nào sang 632                                                                                         | như TT99                                                                                 |
| P1. Định kỳ, hao hụt vượt 1.500                                            | Nợ 155 8.500, Nợ 632 1.500 / Có 621 10.000; 621 và 154 ròng 0; sổ kho hạ 1.500                                  | Nợ 632 10.000 / Có 631 10.000; 631 ròng 0 cùng phiếu kết chuyển; sổ kho hạ 1.500         |
| P2. Định kỳ, dở dang 5.000/3 sang kỳ sau                                   | kỳ 1 Nợ 154 W1, Nợ 155 C / Có 621; kỳ 2 mở đầu bằng W1                                                          | kỳ 1 Nợ 154 W1, Nợ 632 C / Có 631 (W1+C); kỳ 2 Có 154 W1, Nợ 632 W1+5.000 / Có 631 5.000 |

Ngày của mỗi ca khác nhau để các kỳ không chạm nhau; các ca 1 đến 5 đọc sổ cái do `buildStockGl` của các phiếu viết (cách app ghi), ca định kỳ không có sổ cái phiếu (các phiếu không ghi bút toán) mà có một dòng nhật ký loại `stockPeriodClosing` thay phiếu kết chuyển. Chạy lại ở đây là chạy `runCosting` và `confirmCosting` trực tiếp, bút toán lấy từ `buildCostingLines`; chưa qua `posting.post`.

Kết quả: SQLite 27 test pass (11 + 11 + 2 + 2 + 1); PostgreSQL 27 test pass; `eslint` và `prettier` sạch.

Giả định tôi đã đặt cần chủ dự án biết: (a) dở dang cuối kỳ dùng công thức sản lượng ước tính tương đương, thông tư không nói công thức (TT133 Điều 26 chỉ nói TK 154 "phản ánh ... chi phí sản xuất kinh doanh dở dang đầu kỳ, cuối kỳ", T133:1160-1163; TT99 :656 nói lấy từ biên bản kiểm kê và đánh giá); (b) giá trị hao hụt vượt mức dùng giá thành thực tế cả nhân công và chung (không chỉ nguyên liệu như câu T99-A:626-629) vì hao hụt thành phẩm mang theo mọi chi phí đã dồn vào nó; (c) TT133 gộp nhân công và chung vào cột chung; (d) tỷ lệ công suất tính chung cho mọi trạm có khai công suất, không theo từng trạm; (e) kiểm kê định kỳ TT99 theo Q9, TT133 theo Điều 61.

## Đã nối vào ứng dụng (20/12/2026)

Điểm 1, 2, 5 (phần máy chủ), 6 (phần API) và 8 (route) đã làm: `registerProductionCosting` gọi từ `ManufacturingProvider.boot`; bảy lý do `ACCOUNTING_MFG_COSTING_*` vào `MANUFACTURING_ERRORS` và ba file locale (lý do `PERIODIC` bỏ vì không còn dùng); `POST /manufacturing/costings/:id/run`; `GET` và `PUT /manufacturing/fixedOverheads` với quyền riêng `manufacturing.fixedOverheads` (xem, sửa; không cấp sẵn cho ai) và ghi Nhật ký (`manufacturing.fixedOverheadsUpdate`). Test qua API thật: `manufacturing-costing-api.test.ts` (phiếu xuất, nhập 20 hao hụt 5, giá thành chạy và duyệt bằng `posting.post`, bút toán cân, 154 hết, 632 = 1.500, huỷ thì đảo; 401, 403, 404, bảng đánh dấu và Nhật ký).

Còn lại: điểm 3, 4 (màn hình), 5 (khoá locale tên trường, trang quyền), 7 (bốn sổ), 8 (màn đánh dấu), 9, 10.

## Nối sau commit (đợt 6)

1. `server/manufacturing/types.ts`: bỏ `shell(PRODUCTION_COSTING, ...)`; `server/providers/manufacturing.ts` `boot()` gọi `registerProductionCosting(container)` sau lệnh sản xuất và đẩy kết quả vào `this.releases`.
2. `server/manufacturing/error-reasons.ts`: trải `COSTING_ERRORS`; locale `accounting.errors.*` (vi-VN, en-US, zh-CN) cho bảy lý do.
3. Chặn huỷ phiếu nhập thành phẩm của kỳ đã có giá thành duyệt (`beforeCancel` của `registerStockVoucherType` ở `material-register.ts`): hiện huỷ phiếu nhập không tự điều chỉnh giá thành đã duyệt; phải huỷ giá thành trước.
4. API: `POST /documents/productionCosting/records/:id/run` gọi `runCosting` (khoá lệnh, `apiValidator`, `describeRoute`, `auth.required()`, quyền), nút "Chạy giá thành" và "Dở dang cuối kỳ" (sửa `endingWipQty`, `endingWipPercent` rồi chạy lại); màn: danh sách, đầu phiếu, bảng dòng, tab Nhật ký; ba kích thước (1440, 768, 390).
5. `features/manifest.ts` đã có `typesNeeding: { productionCosting: ['accounting'] }`; thêm `hiddenFields` nếu cần; locale `manufacturing.costing.*` và `manufacturing.docs.productionCosting.title`; `permission-workspace.ts`, `page-permission-titles.ts`.
6. Test sau khi nối: duyệt và huỷ qua API thật (phiếu qua `documents`, bút toán thật qua `posting.post`, `assertBalanced`); `registerProductionCosting` có mặt trong `locale-key-parity`, quyền (401, 403, 404 khi tắt Kế toán, nhóm giá ẩn tiền với người xưởng), hai tiến trình duyệt cùng lúc hai giá thành trùng kỳ.
7. Sổ S36-DN, thẻ S37-DN (TT99) và S17-DNN, S18-DNN (TT133) làm báo cáo riêng sau; số chi tiết đã nằm trên `productionCostingLines`.
8. Màn cài đặt "Chi phí chung cố định" (danh sách tài khoản con 627 và trung tâm chi phí đánh dấu cố định, ghi vào `manufacturingFixedOverheads`; có Nhật ký, quyền riêng) và ô "Công suất bình thường (giờ/tháng)" đã có trên form trạm; nếu sau này chart/form tài khoản có cờ cố định thì đổi `gather` đọc cờ đó. API `GET/PUT` cho bảng đánh dấu.
9. Kiểm kê định kỳ: khi nối, chặn (như điểm 3) huỷ giá thành đã duyệt khi phiếu kết chuyển cuối kỳ của kỳ đó còn hiệu lực, và ngược lại hỏi người dùng thứ tự: chạy phiếu kết chuyển cuối kỳ trước, giá thành sau (giá thành đọc nguyên liệu từ sổ kho, nhưng 631 chỉ về 0 khi cả hai đã ghi).
10. `.agents/rules/manufacturing.md`: ghi mục giá thành kỳ (công thức, nguồn đọc, "chưa làm").
