# K7 — Kiểm tra chất lượng, chốt giá theo quý/năm, nối kho với tài sản cố định

Đặc tả ba phần Kho còn thiếu. Chỉ là tài liệu: chưa có dòng code, schema hay migration nào. Ngày đọc nguồn ERPNext: 2026-12-18.

## 0. Cách đọc

Ba nhãn như `k1-phuong-phap.md`:

- **Luật**: có trong nguyên văn, ghi điều, khoản và trích.
- **Suy ra**: không có chữ nào nói thẳng, rút ra từ các chữ đã trích; ghi rõ suy từ đâu.
- **LUẬT KHÔNG NÓI**: luật im lặng; áp dụng ERPNext hoặc chờ điều phối chốt.

Viết tắt nguồn: LKT = Luật Kế toán 88/2015/QH13; TK99 = Thông tư 99/2025/TT-BTC; TK133 = Thông tư 133/2016/TT-BTC; VAS02 = Chuẩn mực 02. ERPNext = nhánh develop trong container `erpnext-dev-bench-1`, thư mục `/home/frappe/frappe-bench/apps/erpnext/erpnext`; số dòng dưới dạng `file:dòng`. Không lấy được mã commit (git trong container báo "dubious ownership").

Luật giao việc (kho-plan.md): luật Việt Nam đứng trên ERPNext; trường theo đúng và đủ ERPNext; không tự thêm nút hay luồng.

Ngoài phạm vi: kiểm khi xuất giao khách (Delivery Note, Sales Invoice) chỉ ghi chỗ nối ở A8; phần Mua hàng đang do phiên khác sửa, tài liệu này chỉ đọc nó.

---

## A. Kiểm tra chất lượng (Quality Inspection, gọi tắt QI)

### A1. Luật Việt Nam

Luật chỉ có một chỗ chạm tới: biên bản kiểm nghiệm vật tư, mẫu 03-VT.

- **Luật** (TK133, hướng dẫn mẫu 03-VT, Công báo 1105+1106 tr.83–84): áp dụng cho "Nhập kho với số lượng lớn; Các loại vật tư… có tính chất lý, hóa phức tạp; … quý hiếm"; "nếu phát hiện có sự khác biệt lớn về số lượng và chất lượng giữa hóa đơn và thực nhập thì vẫn phải lập biên bản kiểm nghiệm"; cột 2 và 3 ghi "số lượng đúng/không đúng quy cách, phẩm chất"; kèm chứng từ liên quan "gửi cho đơn vị bán… để giải quyết".
- **Luật** (TK99, hướng dẫn mẫu 03-VT, 59634 dòng 396–413, tr.12–13; mẫu 59631 dòng 1684–1715): cùng nội dung.
- **Suy ra**: luật không đòi kiểm chất lượng cho mọi lô, không quy định chỉ tiêu, mẫu thử hay quy trình. Chỉ tiêu và mẫu kiểm là việc của doanh nghiệp, nên theo ERPNext. Hàng không đúng quy cách ghi ở cột 3 rồi "giải quyết" với bên bán, không có chữ nào bắt nhập vào kho: việc hàng bị loại không vào sổ kho (quyết định điều phối đã có, purchasing.md) không trái luật.
- **LUẬT KHÔNG NÓI**: chặn xác nhận phiếu khi chưa kiểm. Theo ERPNext.

### A2. App đã có và còn thiếu

Đã có:

- Mẫu in 03-VT "Biên bản kiểm nghiệm" lấy từ phiếu nhận hàng (`server/print/seeds.ts` dòng 180–193; `stock-print.ts` ~304, 547).
- Phiếu nhận hàng có `rejectedQty`, `rejectedReason`, `rejectedStockQty`; hàng bị loại và hàng thừa giữ cho nhà cung cấp không vào sổ kho hay sổ cái (`ledgerQty`; purchasing.md).
- Ba ô thiết lập đã được ghi trong `k-thiet-lap.md` dòng 26, 42, 66, đợt K7: `actionIfQualityInspectionIsNotSubmitted`, `actionIfQualityInspectionIsRejected`, `allowToMakeQualityInspectionAfterPurchaseOrDelivery`. Ba trường mặt hàng ở dòng 171–173: `inspectionRequiredBeforePurchase`, `inspectionRequiredBeforeDelivery`, `qualityInspectionTemplate`. Trên phiếu kho: `inspectionRequired` (k2-chung-tu.md dòng 58) và `qualityInspection` ở dòng (dòng 130).

Chưa có: mọi thứ còn lại, tức loại chứng từ QI, ba danh mục (Template, Parameter, Parameter Group), cột `qualityInspection` trên dòng phiếu nhận và hoá đơn mua, bộ chặn xác nhận, báo cáo, và không có `rejectedWarehouse` (migration `202612170600_purchase_receipts.ts` không có).

### A3. Trường

**Mặt hàng** (đúng ERPNext): `inspectionRequiredBeforePurchase` (cờ kiểm khi nhập), `inspectionRequiredBeforeDelivery` (cờ kiểm khi xuất), `qualityInspectionTemplate` (liên kết mẫu kiểm; chỉ hiện khi một trong hai cờ bật).

**Thiết lập kho** (đã có trong k-thiet-lap): ba ô ở A2. Giá trị của hai ô hành động: `Stop` / `Warn` (ERPNext: `stock_settings`; trống tính như `Warn` ở nhánh chưa duyệt, `quality_inspection_service.py:137–165`).

**Phiếu kiểm (Quality Inspection)**: loại chứng từ `qualityInspection`, có duyệt (submit) và huỷ, số `KN-{YYYY}-{#####}` (ERPNext `MAT-QA-.YYYY.-`; theo luật đánh số của app, không dùng chuỗi ERPNext), quyền composite `doc.qualityInspection.*`. 22 trường ERPNext (`quality_inspection.json`):

| Trường | Ghi chú |
|---|---|
| `reportDate` | ngày lập |
| `status` | Accepted / Rejected / Cancelled; tự tính (A4) |
| `manualInspection` | tích thì không tự tính trạng thái, người kiểm tự chọn |
| `inspectionType` | Incoming / Outgoing / In Process |
| `referenceType`, `referenceName` | Purchase Receipt, Purchase Invoice, Stock Entry (Delivery Note, Sales Invoice khi làm Bán hàng) |
| `itemCode`, `itemName`, `description` | mặt hàng được kiểm |
| `batchNo`, `serialNo` | lô hoặc số sê-ri nếu có (lô đã có từ K1c) |
| `sampleSize` | bắt buộc > 0 khi duyệt |
| `itemSerialNo` | không dùng, bỏ |
| `qualityInspectionTemplate` | lấy từ mặt hàng |
| `inspectedBy` | người kiểm; mặc định người dùng hiện tại |
| `verifiedBy` | người xác nhận |
| `remarks` | ghi chú |
| `bomNo` | chưa có sản xuất, để trống; thêm cột khi làm sản xuất |
| `childRowReference` | dòng của phiếu tham chiếu được kiểm |
| `readings` | bảng chỉ tiêu đọc được |
| `amendedFrom` | theo cơ chế chứng từ có sẵn của app |

**Dòng chỉ tiêu (Quality Inspection Reading)**: `specification` (tên chỉ tiêu), `value` (giá trị chuẩn), `reading1`…`reading10` (mẫu đọc, mười ô), `status` (Accepted/Rejected), `acceptanceFormula`, `formulaBasedCriteria`, `minValue`, `maxValue`, `readingValue`, `manualInspection`, `numeric`, `parameterGroup`.

**Danh mục** (ba bảng, mỗi bảng có trang quản lý theo cách các danh mục khác của app):

- Mẫu kiểm (Quality Inspection Template): `name` (tên mẫu, khoá duy nhất), bảng `parameters` (Item Quality Inspection Parameter: `specification`, `value`, `numeric`, `formulaBasedCriteria`, `minValue`, `maxValue`, `acceptanceFormula`).
- Chỉ tiêu (Quality Inspection Parameter): `parameter` (tên, khoá duy nhất), `description`, `parameterGroup`.
- Nhóm chỉ tiêu (Quality Inspection Parameter Group): tên khoá duy nhất.

**Dòng phiếu tham chiếu**: cột `qualityInspection` trên dòng phiếu nhận hàng, dòng hoá đơn mua và dòng phiếu kho; `inspectionRequired` trên phiếu kho. Dòng phiếu giao và hoá đơn bán: xem A8.

### A4. Quy tắc kiểm (nguồn ERPNext)

1. **Tạo từ dòng**: `make_quality_inspections` (`stock_controller.py:753–790`) lấy `sample_size` bằng min(số lượng dòng, 1) mặc định, không vượt số lượng dòng; mỗi dòng một phiếu kiểm. Nếu dòng đã có phiếu: lỗi "Every row of Item … already has a Quality Inspection" (`quality_inspection.py:111–162`).
2. **Duyệt phiếu kiểm** (`before_submit`, `quality_inspection.py:188–194`): `sampleSize` > 0; mỗi dòng chỉ tiêu phải có trạng thái đọc.
3. **Trạng thái tự tính** (`inspect_and_set_status`, 340–357): `Rejected` nếu có dòng `Rejected`, ngược lại `Accepted`; bỏ qua nếu `manualInspection`.
4. **Trạng thái từng dòng chỉ tiêu** (`set_status_based_on_acceptance_values`, 400–425): kiểu số: `minValue ≤` mọi `readingN` `≤ maxValue` thì Accepted; kiểu không số: `readingValue == value`. Có công thức (`formulaBasedCriteria`): `safe_eval` với biến `reading_1..10`, `mean`, `reading_value` (427–483). **App phải viết bộ đánh giá biểu thức an toàn bằng TypeScript** (phân tích cú pháp số học, so sánh, `and`/`or`/`not`, `mean`; không dùng `eval`/`Function`).
5. **Định dạng số** (`validate_reading_number_format`, 359–398): chấp nhận theo locale; app dùng quy ước số của mình (dấu thập phân phẩy).
6. **Khi duyệt/lưu phiếu kiểm**, `update_qc_reference` (287–338) ghi mã phiếu kiểm lên dòng tham chiếu. Theo `actionIfQualityInspectionIsNotSubmitted`: `Warn` hoặc trống ghi khi lưu; `Stop` chỉ ghi khi duyệt.
7. **Huỷ phiếu kiểm** (`before_cancel`, 243–271): bị chặn nếu phiếu tham chiếu đã duyệt và còn trỏ tới.
8. **Chặn khi xác nhận phiếu** (`quality_inspection_service.py`):
   - Phạm vi (`validate_inspection`, 84–124): phiếu nhận hàng; hoá đơn mua có `updateStock` (hoá đơn không nhập kho thì bỏ qua); phiếu kho chỉ khi `inspectionRequired` bật; phiếu **trả hàng** (`is_return`) không kiểm (`stock_controller.py:57`). Chỉ xét dòng có mặt hàng bật cờ kiểm tương ứng (nhập: `inspectionRequiredBeforePurchase`).
   - Thiếu phiếu kiểm trên dòng (`validate_qi_presence`, 126–135): lưu chỉ cảnh báo, **duyệt** thì lỗi `QualityInspectionRequiredError`.
   - Phiếu kiểm chưa duyệt (`validate_qi_submission`, 137–150): theo `actionIfQualityInspectionIsNotSubmitted`: `Stop` thì lỗi, `Warn` thì cảnh báo.
   - Phiếu kiểm `Rejected` (`validate_qi_rejection`, 152–165): theo `actionIfQualityInspectionIsRejected`: `Stop` lỗi, `Warn` cảnh báo.
   - Phiếu kiểm phải trỏ đúng phiếu, đúng mặt hàng (`validate_qi_reference`, 168–193).
   - Cờ `allowToMakeQualityInspectionAfterPurchaseOrDelivery` bật thì **bỏ qua toàn bộ vòng kiểm** (hàm `return`, không chỉ bỏ qua một dòng) và cho lập phiếu kiểm sau khi phiếu đã duyệt (`validate_inspection_required`, `quality_inspection.py:164–186`).
9. **Lọc mặt hàng và phiếu theo mục đích** (`item_query` 486–586, `quality_inspection_query` 589–606): khi chọn mặt hàng hay phiếu kiểm trên chứng từ chỉ hiện cái hợp: nhập (Material Receipt, Material Transfer, Manufacture…) ↔ kiểm Incoming; xuất (Material Issue, Send to Subcontractor…) ↔ kiểm Outgoing (`INSPECTION_FIELDNAME_MAP` 21–27, `QI_INCOMING_PURPOSES` 30–35, `QI_OUTGOING_PURPOSES` 43–50).

### A5. Luồng thao tác

1. Quản lý kho tạo chỉ tiêu và mẫu kiểm; trên mặt hàng bật cờ kiểm khi nhập và chọn mẫu.
2. Lập phiếu nhận hàng. Tại dòng của mặt hàng có cờ: nút "Tạo phiếu kiểm" (đã có chỗ ở k2-chung-tu.md dòng 254, đợt K7) mở phiếu kiểm đã điền sẵn mặt hàng, mẫu, chỉ tiêu.
3. Người kiểm nhập số mẫu và giá trị đọc, hệ thống tự ra trạng thái từng chỉ tiêu và của cả phiếu; duyệt phiếu kiểm. Mã phiếu hiện ở dòng phiếu nhận.
4. Duyệt phiếu nhận: nếu dòng thiếu phiếu kiểm, chưa duyệt, hoặc bị loại, hệ thống chặn hoặc cảnh báo theo thiết lập (A4.8).
5. Với dòng bị loại: người dùng nhập số lượng bị loại và lý do trên dòng phiếu nhận như hiện nay (A6).

### A6. Bút toán và kho bị loại

- **Phiếu kiểm không có bút toán** (ERPNext không có lớp GL cho QI). Không đụng sổ kho, sổ cái.
- **Kho bị loại**: ERPNext có `rejected_warehouse` trên dòng và đầu phiếu nhận (`buying_controller.py:83–84`); `receivedQty = qty + rejectedQty` (1064–1076); hàng bị loại nhập vào kho bị loại với giá trị 0 trừ khi bật `set_valuation_rate_for_rejected_materials` (803–818), SLE ở 1298–1310; kho bị loại bắt buộc khi có số lượng bị loại, không trùng kho chấp nhận (subcontracting 300–316).
- App hiện: số lượng bị loại **không vào kho** (quyết định điều phối trước). Đối chiếu: giữ quyết định này không trái luật (A1) nhưng khác ERPNext; hệ quả là không có kho bị loại để quản lý hàng chờ trả. → **Câu hỏi 1**.
- Phương án nếu điều phối chọn theo ERPNext: thêm `rejectedWarehouse` trên dòng và đầu phiếu nhận; số lượng bị loại ghi sổ kho vào kho đó với giá trị 0 (không có bút toán, vì giá trị 0); bật `setValuationRateForRejectedMaterials` thì theo giá nhận; phiếu trả hàng mua trừ từ kho đó. Hai ô thiết lập của Mua hàng (`set_valuation_rate_for_rejected_materials`, `bill_for_rejected_quantity_in_purchase_invoice`, `buying_settings.py` ~55–105) thuộc phần Mua hàng.

### A7. Màn hình, quyền, công tắc, báo cáo

- Trang "Phiếu kiểm" trong phân hệ Kho (danh sách DataTable, trang bản ghi theo record-layout.md, tab "Nhật ký" riêng theo luật chung); ba trang danh mục (Mẫu kiểm, Chỉ tiêu, Nhóm chỉ tiêu) cùng nhóm với các danh mục Kho.
- Chạm tới: trang mặt hàng (ba trường), trang thiết lập kho (ba ô), dòng phiếu nhận, dòng hoá đơn mua có nhập kho, dòng phiếu kho (cột `qualityInspection`, nút tạo phiếu kiểm).
- Quyền: `doc.qualityInspection.*` cho phiếu kiểm; mỗi danh mục một quyền riêng (tên chốt khi làm); ERPNext cấp quyền đầy đủ cho vai Quality Manager (`quality_inspection.json`) và đọc cho Stock User, Stock Manager (báo cáo). Không cấp cho `authenticated:*`. Khai báo ở `permission-workspace.ts`.
- Công tắc: `qualityInspection` (`kind: 'item'`, `parent: 'stock'`, `needs: ['stock']`, `types`: `qualityInspection`; `apiPaths` và `routes` của nó; `hiddenFields`: ba trường mặt hàng, ba ô thiết lập, cột và nút trên dòng phiếu). Mặc định **tắt**; migration đặt key vào `featureToggles.disabled` cho cài đặt cũ (mẫu `202612180600_foreign_currency_switch.ts`, `202612180601_foreign_currency_new_installation.ts`); khai test `tests/server/features.test.ts`.
- Báo cáo: ERPNext chỉ có **"Tóm tắt kiểm tra chất lượng"** (`manufacturing/report/quality_inspection_summary`): cột Id, ngày, trạng thái, mặt hàng, tên mặt hàng, cỡ mẫu, loại kiểm, loại tham chiếu, phiếu tham chiếu, người kiểm; bộ lọc từ ngày, đến ngày, trạng thái, mặt hàng, người kiểm; biểu đồ tròn Accepted/Rejected. Làm đúng bấy nhiêu. (Có tên một báo cáo chi phí chất lượng kém nhưng chưa đọc; không đưa vào.)

### A8. Chỗ nối khi làm Bán hàng

Phiếu giao hàng và hoá đơn bán có `updateStock` dùng chung bộ chặn A4.8 với `inspectionType = Outgoing` và cờ `inspectionRequiredBeforeDelivery`; cột `qualityInspection` trên dòng của chúng. Phiếu kiểm đã cho `referenceType` chỗ chứa hai loại này. Chưa làm gì thêm ở đợt này.

**Trạng thái (19/12/2026):** K57c đã làm phần nhận hàng (phiếu nhận, hoá đơn mua có cập nhật kho, phiếu kho). Phiếu giao hàng (Bán hàng đợt 2) và hoá đơn bán có cập nhật kho (Bán hàng đợt 3) làm trong các đợt đó: gọi `qualityGate` của `server/stock/quality-gate.ts` với `inspectionType = Outgoing` và cờ `inspectionRequiredBeforeDelivery`, thêm cột `qualityInspection` vào dòng, dùng `useVoucherQuality` và `QualityBanner` của `client/pages/stock/quality/` như phiếu nhận. Công tắc "Kiểm tra chất lượng" tắt thì cổng mở.

---

## B. Chốt giá bình quân cuối kỳ theo quý và theo năm

### B1. Hiện trạng

- Chốt theo **tháng** (`YYYY-MM`) cho công ty kê khai thường xuyên: `server/stock/period.ts`, `periodBounds` chỉ nhận `/^\d{4}-(0[1-9]|1[0-2])$/`; bảng `stockValuationPeriods` (`period` string(7), `startDate`, `endDate`, `status`, đếm mặt hàng và dòng, `provisionalValue`, `finalValue`, duy nhất `(company, period)`), `stockValuationPeriodItems`, cột `periodRate` trên sổ cái kho.
- Điều kiện chốt: kê khai thường xuyên; hết tháng, không sau hôm nay; tháng trước đã chốt; không có repost Queued hoặc In Progress. Tháng Queued, Running, Closed khoá mọi ghi tới cuối tháng (`server/stock/lock.ts`, `lockedUpTo`). Mở lại chỉ khi kỳ sau chưa chốt (`reopen`).
- Giá tạm (`isProvisionalRate`) trong kỳ; cuối kỳ repost ghi lại giá xuất và bút toán (`rewriteStockGl`, `gl.ts` 445+; ghi ở ngày chứng từ, hoặc ngày hôm nay nếu `enableImmutableLedger`).
- Công ty **kiểm kê định kỳ** dùng `stockPeriodClosing` (`period-closing.ts`) với `period_kind` ∈ `month|quarter|year` chọn tự do **trên từng chứng từ**. Đây là chỗ có thể đổi tháng/quý giữa năm.
- Đổi phương pháp tính giá chỉ từ ngày đầu niên độ, ghi `inventoryMethodChanges` (`method-change.ts`). Quyết định đã có: Q7 (kỳ là tháng), Q11 (kỳ kiểm kê bằng kỳ kế toán của công ty), Q12 (đổi phương pháp từ đầu niên độ, không hồi tố).

### B2. Luật: kỳ nào, ai chọn, đổi giữa năm

**Kỳ nào được dùng.**
- **Luật** (LKT Điều 12 khoản 1): "Kỳ kế toán gồm kỳ kế toán năm, kỳ kế toán quý, kỳ kế toán tháng"; b) "Kỳ kế toán quý là 03 tháng, tính từ đầu ngày 01 tháng đầu quý đến hết ngày cuối cùng của tháng cuối quý"; c) "Kỳ kế toán tháng là 01 tháng, tính từ đầu ngày 01 đến hết ngày cuối cùng của tháng." Điều 12 không có kỳ nửa năm. Điều 3 khoản 14: kỳ kế toán là khoảng thời gian "từ thời điểm đơn vị kế toán bắt đầu ghi sổ kế toán đến thời điểm kết thúc việc ghi sổ kế toán, khóa sổ kế toán để lập báo cáo tài chính."
- **Luật** (TK99 khoản 9b, 59634 dòng 3218–3222, Công báo 1565+1566 tr.93): "Phương pháp bình quân gia quyền: Theo phương pháp này, giá trị của từng mặt hàng tồn kho được tính theo giá trị trung bình của từng mặt hàng tồn kho đầu kỳ và giá trị từng mặt hàng tồn kho được mua hoặc sản xuất trong kỳ. Giá trị trung bình có thể được tính theo từng kỳ hoặc sau từng lô hàng nhập về, phụ thuộc vào điều kiện cụ thể của mỗi doanh nghiệp."
- **Luật** (TK133 Điều 22 khoản 8b, dòng 849–853, tr.63; VAS02 đoạn 15, `caselaw-236203.txt` dòng 178): cùng câu. TK133 Điều 24 khoản 1 c) (dòng 1052–1056, tr.68): "Phương pháp bình quân gia quyền sau mỗi lần nhập hoặc cuối kỳ;".
- **Suy ra**: luật chỉ nói "từng kỳ", không gọi tên tháng, quý hay năm. Kỳ hợp lệ của "từng kỳ" là kỳ kế toán của Điều 12: tháng, quý, năm. Nửa năm không phải kỳ kế toán nên **không cho**.

**Ai chọn.**
- **Luật** (TK99 khoản 9 đoạn cuối, dòng 3244–3248, tr.94): "Doanh nghiệp căn cứ vào đặc điểm, tính chất, số lượng, chủng loại của từng mặt hàng tồn kho cũng như yêu cầu quản lý của doanh nghiệp để lựa chọn phương pháp xác định giá trị xuất kho và tồn kho cuối kỳ của từng mặt hàng tồn kho cho phù hợp và phải được áp dụng nhất quán giữa các kỳ kế toán, trừ khi có sự thay đổi chính sách kế toán." TK133 Điều 24 khoản 1 c): "Doanh nghiệp lựa chọn phương pháp tính giá nào thì phải đảm bảo tính nhất quán trong cả niên độ kế toán."
- **Suy ra**: doanh nghiệp chọn, theo "điều kiện cụ thể" (câu 9b). Chọn theo từng mặt hàng được (câu "của từng mặt hàng"), nhưng K1 đã quyết phương pháp ở mức công ty (D9a, chung mọi kho); kỳ chốt cũng đặt ở mức công ty cho đơn giản, đúng tinh thần nhất quán.

**Đổi giữa năm.**
- **Luật** (TK133 Điều 22 khoản 12, dòng 905–910, tr.64): "Trong một doanh nghiệp chỉ được áp dụng một trong hai phương pháp kế toán hàng tồn kho… phải được thực hiện nhất quán trong niên độ kế toán." (TK133 Điều 24 1c: nhất quán "trong cả niên độ kế toán".) LKT Điều 6 khoản 2: "Các quy định và phương pháp kế toán đã chọn phải được áp dụng nhất quán trong kỳ kế toán năm; trường hợp thay đổi các quy định và phương pháp kế toán đã chọn thì đơn vị kế toán phải giải trình trong báo cáo tài chính."
- **Suy ra**: kỳ tính bình quân (tháng hay quý hay năm) là một phần của phương pháp đã chọn; **không đổi giữa niên độ**, chỉ đổi từ đầu niên độ mới. TK99 (câu 9 cuối) cho đổi khi "có sự thay đổi chính sách kế toán" nên đổi là đổi chính sách, phải giải trình.
- **Căng thẳng (TK99 Điều 30 khoản 1 điểm c, 59631 dòng 1083–1084, tr.53)**: "Trường hợp doanh nghiệp tự nguyện thay đổi chính sách kế toán thì phải áp dụng hồi tố đối với thay đổi chính sách kế toán đó." Q12 đã quyết không hồi tố khi đổi phương pháp. Với đổi kỳ chốt (tháng → quý), hồi tố nghĩa là tính lại giá các kỳ cũ theo kỳ mới, trái với kỳ đã khoá. **LUẬT KHÔNG NÓI** cách hồi tố cho hàng tồn kho; chưa đọc chuẩn mực áp dụng (VAS 29 không có trong `storage/legal-sources`). → **Câu hỏi 3**.

**Kiểm kê, khoá sổ.** **Luật** (LKT Điều 26 khoản 6): "Đơn vị kế toán phải khóa sổ kế toán vào cuối kỳ kế toán trước khi lập báo cáo tài chính và trong các trường hợp khác theo quy định của pháp luật." (Điều 40 khoản 2 a): kiểm kê "Cuối kỳ kế toán năm".) TK99 Điều 15 khoản 2: báo cáo giữa niên độ gồm báo cáo quý (cả quý IV) và bán niên; khoản 3 a: báo cáo tháng theo yêu cầu. **Suy ra**: chốt theo quý khớp với báo cáo quý; chốt theo năm khớp báo cáo năm nhưng các báo cáo quý trong năm sẽ mang giá tạm.

### B3. Ô thiết lập

- Một ô ở mức công ty: `valuationPeriodKind` ∈ `month` (mặc định) | `quarter` | `year`. Đặt ở thiết lập ban đầu cạnh phương pháp tính giá và kiểu kê khai (quyết định "hỏi ngay lúc thiết lập, có mặc định"), sửa được ở thiết lập kho theo luật đổi ở B7.
- Chỉ có tác dụng khi phương pháp là `Weighted Average (Period)` hoặc công ty ở `periodic`. Với `periodic`, ô này **thay** cách chọn `period_kind` trên từng chứng từ `stockPeriodClosing`: chứng từ mới lấy theo ô, không cho chọn lại (đóng chỗ đổi tháng/quý giữa năm đã nêu ở B1).
- Nửa năm không có trong danh sách chọn.

### B4. Khoá sổ và mở lại

- Kỳ: tháng `YYYY-MM`, quý `YYYY-Qn`, năm `YYYY`; đều vừa cột `period` string(7). Thêm cột `periodKind` vào `stockValuationPeriods`; duy nhất mới `(company, periodKind, period)` (thực tế một công ty chỉ có một kind trong một niên độ, xem B7).
- Biên kỳ theo lịch (quý: tháng 1–3, 4–6, 7–9, 10–12). Niên độ kế toán lệch năm dương lịch (LKT Điều 12 khoản 1 a: "bắt đầu từ đầu ngày 01 tháng đầu quý") thì quý và năm tính theo niên độ của công ty, không theo lịch. App có năm tài chính trong `accounting` (`accounting.md`: fiscal years) → dùng nó khi Kế toán bật; khi Kế toán tắt thì năm dương lịch. `periodBounds`, `previousPeriod`, `monthOf` phải khái quát hoá theo `periodKind`.
- Điều kiện chốt giữ nguyên bốn điều kiện cũ, đổi "tháng trước" thành "kỳ trước cùng loại". Kỳ Queued, Running, Closed khoá mọi ghi tới cuối kỳ (kỳ quý khoá ba tháng). `lockedUpTo` lấy ngày cuối lớn nhất qua mọi loại.
- Mở lại: chỉ kỳ gần nhất đã chốt, chỉ khi kỳ sau chưa chốt; mở lại là mở **cả kỳ** (quý hay năm), không mở một tháng bên trong. → **Câu hỏi 10**.
- Chốt theo năm trong năm đang chạy: không chốt được trước cuối niên độ; các tháng trong năm dùng giá tạm cho tới lúc chốt. Báo cáo giữa kỳ phải ghi rõ "giá tạm".

### B5. Giá tạm và kiểm kê định kỳ

- Phiếu xuất trong kỳ chưa chốt ghi giá tạm đúng như tháng hiện nay (`isProvisionalRate`, theo bình quân chạy). Cuối kỳ quý/năm, chốt ghi lại giá kỳ cho mọi dòng xuất trong cả kỳ.
- Kỳ càng dài, độ lệch giữa giá tạm và giá kỳ càng lớn, nên bút toán điều chỉnh (B6) lớn hơn. Đây là hệ quả của luật cho phép kỳ dài, không có luật nào cấm.
- Công ty `periodic`: chốt qua `stockPeriodClosing` với kỳ lấy từ ô; công thức giữ như K1 mục 3.3 (nhập trong kỳ gồm mua, sản xuất, nhập khác, kiểm kê thừa; trả hàng mua trừ nhập; hai chân chuyển kho bị loại; làm tròn vào dòng xuất cuối; mẫu số ≤ 0 báo lỗi theo mặt hàng).

### B6. Báo cáo và bút toán

- Bút toán điều chỉnh khi chốt: chênh lệch giá xuất mỗi dòng ghi lại qua `rewriteStockGl`, ở ngày chứng từ gốc (như tháng). Với quý/năm, ngày chứng từ có thể rơi vào tháng đã chốt về kế toán (`accounts_frozen_till_date`, `server/accounting/frozen.ts`). Có hai lối: (a) giữ ngày chứng từ, cho chốt giá ghi xuyên khoá kế toán như tháng đang làm (đã khớp luật vì kỳ kế toán còn chưa đóng); (b) ghi vào ngày cuối kỳ chốt như cơ chế `immutable`. **LUẬT KHÔNG NÓI**; đề xuất (a) khi chưa có sổ bất biến và giữ cơ chế hiện có khi `enableImmutableLedger`. → **Câu hỏi 4**.
- Báo cáo tồn kho, giá vốn, thẻ kho, nhật ký xuất nhập tồn: kỳ chưa chốt hiện giá tạm kèm nhãn; kỳ đã chốt hiện giá kỳ. Cột `periodRate` đã có.
- Báo cáo tài chính quý khi chốt theo năm: ghi chú "giá vốn theo giá tạm đến khi chốt năm".

### B7. Chuyển từ tháng sang quý (hoặc năm)

- Chỉ từ **ngày đầu niên độ**, giống đổi phương pháp (Q12); mọi kỳ của niên độ trước đã chốt. Ghi `inventoryMethodChanges` với phạm vi mới `valuationPeriodKind` (giá trước, giá sau, người đổi, ngày). Nhắc người dùng giải trình trên báo cáo tài chính (LKT Điều 6 khoản 2).
- Không hồi tố (theo Q12); điều này trái chữ TK99 Điều 30 khoản 1 c) nếu coi là tự nguyện đổi chính sách → câu hỏi 3.
- Kỳ chốt cũ (tháng) vẫn nằm nguyên; kỳ mới (quý) bắt đầu từ ngày đầu niên độ; cùng một niên độ không có hai loại kỳ.

### B8. Công tắc

Không thêm khoá. Chốt giá theo kỳ đã mặc định bật; ô `valuationPeriodKind` mặc định `month`, nên cài đặt cũ không đổi hành vi. Cột và ô mới không cần `hiddenFields` trừ khi công ty không dùng phương pháp kỳ (đã ẩn theo K1).

### B9. Ví dụ số (đã tính tay)

Một mặt hàng. Mở đầu 100 cái, giá trị 1.000.000. 5/1 nhập 200 cái, 2.200.000. 5/2 nhập 100 cái, 1.300.000. 10/1 xuất 150. 20/2 xuất 120. Tồn cuối 130.

| Cách | Giá | Giá vốn xuất | Tồn cuối | Tổng |
|---|---|---|---|---|
| Quý | (1.000.000+2.200.000+1.300.000)/400 = 11.250 | 270 × 11.250 = 3.037.500 | 130 × 11.250 = 1.462.500 | 4.500.000 |
| Tháng | T1: 3.200.000/300 = 10.666,67; T2: (3.200.000−1.600.000+1.300.000)/(300−150+100) = 11.600 | 1.600.000 + 120 × 11.600 = 2.992.000 | 130 × 11.600 = 1.508.000 | 4.500.000 |

Quý cho giá vốn lớn hơn 45.500 và tồn nhỏ hơn 45.500. Bài test cần hai dòng này, và test tổng không đổi.

### B10. Việc cần làm

1. Cột công ty `valuationPeriodKind`; cột `periodKind` trên `stockValuationPeriods`; migration tự chứa.
2. Khái quát `periodBounds`, `previousPeriod`, `monthOf`, `lockedUpTo`, `blockers`, `reopen` theo kind.
3. `stockPeriodClosing` lấy kỳ từ ô công ty.
4. Phạm vi mới của `inventoryMethodChanges` và API đổi kỳ chỉ từ đầu niên độ.
5. Màn hình: ô ở thiết lập ban đầu và thiết lập kho; trang chốt kỳ hiện quý/năm; nhãn "giá tạm" trên báo cáo.
6. Quyền: dùng `stock.valuationPeriods`, `stock.methodChange` hiện có (không thêm quyền mới).
7. Test: ví dụ B9, biên quý lệch niên độ, mở lại cả quý, khoá ghi cả quý, đổi kỳ giữa năm bị chặn.

---

## C. Nối kho với tài sản cố định

### C1. Hiện trạng

Từ `.agents/rules/accounting.md` mục B20-4 và mã `server/accounting/asset-*.ts`, `maintenance-asset.ts`:

- Có Asset Repair (`assetRepair`, số `SC-…`) và Asset Capitalization (`assetCapitalization`, số `VH-…`) **nhưng không có phần Kho**: dòng sửa chữa chỉ có `invoices` (hoá đơn mua + tài khoản chi phí); không có `stockItems`, `consumedItemsCost`, `stockItemsTotal`.
- Sổ cái hiện có: sửa chữa có vốn hoá ghi Có tài khoản chi phí / Nợ nguyên giá ở ngày hoàn thành; vốn hoá có dòng thẻ dùng, dòng dịch vụ, đích CWIP.
- Hoá đơn mua có dòng `isFixedAsset` tạo thẻ nháp (`asset-purchase.ts`, `auto_make_assets`).
- Phiếu nhận hàng chỉ nhận mặt hàng `isStockItem` (`server/purchasing/receipt.ts` ~208–360), nên mặt hàng tài sản không đi qua phiếu nhận.
- Cột công ty `assetReceivedButNotBilled` có nhưng chưa dùng; app ghi phiếu nhận vào 331 tạm (`isProvisional`; mã hiện có `stockReceivedButNotBilled` ở `server/accounting/constants.ts:196` cho hàng nhận chưa hoá đơn).

### C2. ERPNext

**Asset Repair** (`assets/doctype/asset_repair/asset_repair.py`, 646 dòng):
- Trường: `failureDate`, `completionDate`, `repairStatus` (Pending/Completed/Cancelled), `description`, `actionsPerformed`, `downtime`, `repairCost`, `consumedItemsCost`, `totalRepairCost`, `capitalizeRepairCost`, `increaseInAssetLife`, `assetValueUpdated`, `costCenter`, `project`, bảng `stockItems` và `invoices`.
- Dòng tiêu hao (`asset_repair_consumed_item`): `itemCode` (bắt buộc), `warehouse` (bắt buộc), `valuationRate`, `consumedQuantity`, `totalValue`, `serialNo`, `serialAndBatchBundle`. Dòng hoá đơn: `purchaseInvoice`, `expenseAccount` (bắt buộc), `repairCost` (bắt buộc).
- Kiểm: `validate_asset` 88–97 chặn thẻ Sold, Scrapped, Capitalized; hết khấu hao thì tắt vốn hoá. Chỉ duyệt khi `repairStatus == Completed` (287–289). `validate_serial_no` 392–407.
- Khi duyệt (`on_submit` 229–243): `decrease_stock_quantity` (326–365) tạo **Stock Entry loại Material Issue** gắn `asset_repair`, ngày `completionDate`, dòng `s_warehouse`, `basic_rate`, kèm cost center, project, chiều kế toán; `set_consumed_items_cost_from_stock_entry` (367–390) lấy giá vốn thực từ sổ kho; `update_asset_value` (298–312) cộng `total_asset_cost`, `additional_asset_cost`, `value_after_depreciation` nếu vốn hoá.
- Huỷ: huỷ phiếu kho sinh ra (`cancel_stock_entry` 268–273); không huỷ phiếu kho riêng, phải huỷ Asset Repair (`stock_entry.py:530–536`).
- Bút toán (`asset_repair/services/gl_composer.py`): chi phí hoá đơn: Có tài khoản chi phí / Nợ nguyên giá (30–74); vật tư tiêu hao: Có `expense_account` của dòng Stock Entry (hoặc `default_expense_account` nếu không kê khai thường xuyên) / Nợ nguyên giá, `against_voucher` = Stock Entry (76–130). Chỉ khi vốn hoá.

**Asset Capitalization** (`asset_capitalization.py`, 898 dòng):
- Đích phải là Composite Asset đang nháp, cùng công ty (`validate_target_asset` 227–252). Ít nhất một trong ba nguồn: vật tư kho, tài sản, dịch vụ (336–342). Dòng kho (`asset_capitalization_stock_item`): `itemCode`, `warehouse`, `stockQty`, `stockUom`, `valuationRate`, `amount`, `actualQty`, `costCenter`, `batchNo`, `serialNo`, `serialAndBatchBundle`, `useSerialBatchFields`, `purchaseReceiptItem`.
- Ghi sổ kho riêng (không qua Stock Entry): `update_stock_ledger` 427–442 (SLE `actual_qty = -stock_qty`); đổi giá đã nhập thì `update_stock_item_rate` 502–526 (lỗi nếu thẻ đích đã duyệt); gom dòng cùng mặt hàng chia giá (195–217); tài sản nguồn thanh lý khi duyệt (`dispose_consumed_assets` 528–544).
- Bút toán (`asset_capitalization/services/gl_composer.py`): vật tư: Có tài khoản kho của dòng, `−stock_value_difference` (hoặc Có `default_expense_account` nếu không kê khai thường xuyên) (44–76); dịch vụ (101–121); Nợ tài khoản đích bằng tổng (123–141). Tài khoản đích: CWIP nếu bật, không thì tài khoản nguyên giá (`get_target_account` 465–477).

**Mặt hàng tài sản qua phiếu nhận**:
- Mặt hàng `is_fixed_asset` phải không kho, bắt buộc nhóm tài sản, không đổi sau khi có sổ kho hay thẻ (`item.py:433–448`). Trường: `isFixedAsset`, `assetCategory`, `assetNamingSeries`, `autoCreateAssets`, `isGroupedAsset`.
- Phiếu nhận có dòng tài sản: mỗi đơn vị một thẻ nháp (`auto_make_assets` `buying_controller.py:1437–1500`, `make_asset` 1501–1545; cần dãy số và `asset_location`); `validate_cwip_accounts` (`purchase_receipt.py:299–310`); trả hàng tài sản (`validate_asset_return` 507–560).
- Bút toán (`purchase_receipt/services/gl_composer.py:286–320`): Có `asset_received_but_not_billed` / Nợ tài khoản chi phí hoặc nguyên giá của dòng; tài khoản đó trừ bù khi có hoá đơn.

### C3. Luật và tài khoản

- **Luật** (TK99 TK211 khoản 1 g), 59637 ~dòng 1769–1775, Công báo 1567+1568 tr.53–54): sửa chữa, bảo dưỡng thường xuyên ghi chi phí sản xuất kinh doanh trong kỳ; bảo dưỡng định kỳ ghi chi phí chờ phân bổ; "Đối với các chi phí phát sinh sau ghi nhận ban đầu để nâng cấp, cải tạo làm tăng năng lực hoặc kéo dài thời gian sử dụng của TSCĐ (tăng lợi ích kinh tế của TSCĐ) thì được hạch toán tăng nguyên giá TSCĐ." Khoản 1 e) (dòng 1750–1760) liệt kê các trường hợp đổi nguyên giá; khoản 2 Bên Nợ: "Điều chỉnh tăng nguyên giá của TSCĐ do xây lắp, trang bị thêm hoặc do cải tạo nâng cấp".
- **Luật** (TK99 TK241, 59640 dòng 1486–1680, Công báo 1569+1570 tr.45–55): 1a) "Tài khoản này chỉ dùng ở đơn vị không thành lập ban quản lý dự án"; gồm sửa chữa, bảo dưỡng định kỳ, nâng cấp, cải tạo. Bốn tài khoản cấp 2: 2411 Mua sắm TSCĐ; 2412 Xây dựng cơ bản; **2413 Sửa chữa, bảo dưỡng định kỳ TSCĐ**; **2414 Nâng cấp, cải tạo TSCĐ**. 1đ) sửa chữa thường xuyên → chi phí; nâng cấp, cải tạo làm tăng năng lực → tăng nguyên giá. 3.3 a) Nợ 241 (2413) / Có 111, 112, 152, 214…; 3.3 b) kết chuyển Nợ 242 / Có 241 (2413), rồi phân bổ Nợ 623, 627, 641, 642 / Có 242 (tr.55). 3.4: Nợ 241 (2414) / Có 112, 331…; kết chuyển Nợ 211 / Có 241 (2414) (tr.55–56). 3.2.8: Nợ 211, 213, 217 / Có 241. 3.2.5: xuất thiết bị: Nợ 241 / Có 152.
- **Luật** (TK99 TK152 mục 3.10, 59637 dòng 266–268, tr.9): "Xuất nguyên liệu, vật liệu sử dụng cho hoạt động đầu tư xây dựng cơ bản hoặc sửa chữa, bảo dưỡng hoặc nâng cấp, cải tạo TSCĐ, ghi: Nợ TK 241 - Xây dựng cơ bản dở dang / Có TK 152 - Nguyên liệu, vật liệu." Mục 3.9: xuất cho sản xuất kinh doanh: Nợ 621, 623, 627, 641, 642 / Có 152. TK153 bắt đầu dòng 343 (tr.12).
- **Luật** (TK99 chuyển tiếp, 59631 dòng 1049–1050): số dư 2413 "Sửa chữa lớn TSCĐ", phần nâng cấp, cải tạo chưa xong, chuyển sang 2414.
- **Luật** (TK133 Điều 31 TK211, Bên Nợ, dòng 1953–1954): "Điều chỉnh tăng nguyên giá của TSCĐ do xây lắp, trang bị thêm hoặc do cải tạo nâng cấp, do đánh giá lại".
- **Luật** (TK133 Điều 37 TK241, dòng 2614–2730, Công báo 1101+1102 tr.27–29): 1d) "Chi phí sửa chữa, bảo dưỡng, duy trì cho TSCĐ hoạt động bình thường được hạch toán trực tiếp vào chi phí sản xuất, kinh doanh trong kỳ…"; ba tài khoản cấp 2: 2411 Mua sắm TSCĐ, 2412 Xây dựng cơ bản, **2413 Sửa chữa lớn TSCĐ** ("Trường hợp sửa chữa thường xuyên TSCĐ thì không hạch toán vào tài khoản này"); Bên Nợ: "Chi phí cải tạo, nâng cấp, sửa chữa lớn TSCĐ, BĐSĐT"; Bên Có: "Kết chuyển chi phí cải tạo, nâng cấp, sửa chữa lớn TSCĐ, BĐSĐT phát sinh sau ghi nhận ban đầu vào các tài khoản có liên quan khi quyết toán được duyệt".
- **Luật** (TK133 Điều 24 khoản 2, dòng 1087–1089, tr.69): Bên Có 152: "Trị giá thực tế của nguyên liệu, vật liệu xuất kho dùng vào sản xuất, kinh doanh, để bán, thuê ngoài gia công chế biến hoặc đưa đi góp vốn".
- **Suy ra** (TK133): vật tư dùng để sửa chữa lớn, nâng cấp, cải tạo ghi Nợ 241 (2413) / Có 152. TK133 không có phần "phương pháp kế toán một số giao dịch" cho 241 và 152, nên bút toán này chỉ suy từ Bên Có 152 + Bên Nợ 241, không phải trích thẳng một dòng ví dụ.

Khác biệt luật với ERPNext:

| Điểm | ERPNext | Luật VN |
|---|---|---|
| Sửa chữa thường xuyên có dùng vật tư | không vốn hoá thì chi phí, nhưng người dùng chọn | chi phí SXKD trong kỳ (Nợ 621/623/627/641/642 / Có 152) |
| Bảo dưỡng định kỳ | không phân biệt | TK99: qua 2413, kết chuyển 242, phân bổ chi phí; không vào nguyên giá |
| Nâng cấp, cải tạo | `capitalize_repair_cost` rồi Nợ nguyên giá ngay | qua 241 (TK99 2414; TK133 2413), kết chuyển Nợ 211 khi hoàn thành/quyết toán |
| Dùng 241 | không | TK99: chỉ ở đơn vị không có ban quản lý dự án |

### C4. Asset Repair có vật tư kho

Thêm vào Asset Repair đã có: bảng `stockItems` (dòng tiêu hao: `itemCode`, `warehouse`, `consumedQuantity`, `valuationRate`, `totalValue`, `serialNo`/lô nếu có; thêm cột `expenseAccount` cho dòng, xem dưới), `consumedItemsCost`, `totalRepairCost = repairCost + consumedItemsCost`. Giữ các trường ERPNext còn lại như bảng C2; những trường app đã có giữ nguyên.

Quy tắc: các kiểm của ERPNext ở C2 (`validate_asset`, chỉ duyệt khi Completed, serial) cộng:
- mặt hàng phải là hàng kho (`isStockItem`), không phải tài sản; kho thuộc công ty; số lượng > 0 và đủ tồn (theo thiết lập âm kho của app);
- dòng vật tư bắt buộc `expenseAccount`: mặc định 241 con tương ứng chế độ (2414 TK99; 2413 TK133) khi `capitalizeRepairCost` bật; khi không vốn hoá thì **bắt buộc chọn** tài khoản chi phí (621/623/627/641/642), không có mặc định;
- vật tư tiêu hao và hoá đơn dùng chung bộ kiểm "vốn hoá" hiện có (thẻ hết khấu hao thì tắt vốn hoá).

Luồng: người dùng thêm dòng vật tư → hoàn thành sửa chữa → duyệt. Khi duyệt hệ thống tạo **phiếu kho ẩn** loại xuất kho gắn Asset Repair (ngày `completionDate`) qua `registerStockVoucherType`; giá vốn thực lấy từ sổ kho; không cho sửa hay huỷ phiếu kho ẩn riêng, chỉ qua huỷ Asset Repair (khớp ERPNext).

Bút toán: Nợ `expenseAccount` của dòng / Có 152 (hoặc 153 theo nhóm mặt hàng) theo giá vốn; đây là bút toán của phiếu kho ẩn, theo cùng cơ chế GL kho hiện có. Nếu vốn hoá, thêm bút toán ERPNext: Có `expenseAccount` / Nợ nguyên giá (chủ yếu 211) ở ngày hoàn thành. Với kê khai thường xuyên ghi theo giá thực; với kiểm kê định kỳ (`periodic`) vật tư xuất ghi theo quy ước kỳ, không có bút toán Có 152 từng lần (giữ đúng quy ước `periodic` hiện có của K1).

Không làm: chuyển 241 → 211 tự động khi hoàn thành (ERPNext không có; kết chuyển 2414/2413 → 211 theo TK99 3.4 là việc của người dùng qua thao tác tài sản hiện có), và luồng 242 cho bảo dưỡng định kỳ (**LUẬT**: bắt buộc nếu doanh nghiệp bảo dưỡng định kỳ theo TK99, nhưng ERPNext không có; theo luật giao việc không tự thêm luồng) → **Câu hỏi 5**. Khi `capitalizeRepairCost` tắt, người dùng tự chọn tài khoản chi phí hoặc 2413 TK99 (không ngăn).

### C5. Asset Capitalization có vật tư kho

Thêm bảng `stockItems` vào Asset Capitalization (trường dòng ở C2), `stockItemsTotal`, cộng vào `totalValue` của đích.

Quy tắc: theo C2 (đích Composite Asset nháp cùng công ty; ít nhất một trong ba nguồn; mặt hàng kho; kho cùng công ty; số lượng > 0 đủ tồn; gom dòng cùng mặt hàng chia giá). Huỷ chỉ qua Asset Capitalization.

Ghi sổ kho: SLE xuất riêng cho từng dòng (như ERPNext, không qua phiếu kho khác) bằng `registerStockVoucherType('assetCapitalization')`. Bút toán: Nợ tài khoản đích (CWIP/241 khi bật, hoặc nguyên giá 211) / Có 152 hoặc 153 theo giá vốn thực (kê khai thường xuyên) — khớp TK99 TK152 mục 3.10 cho vật tư (nợ 241, có 152) khi đích là 241; khi đích trực tiếp là 211 là cách ERPNext (`get_target_account`), không có câu luật nói thẳng. **Suy ra**; ghi nhận.

### C6. Mặt hàng tài sản qua phiếu nhận hàng

- Cho phiếu nhận nhận mặt hàng `isFixedAsset` (bỏ chặn `isStockItem` cho riêng loại này): dòng không vào sổ kho; mỗi đơn vị một thẻ nháp (cần nhóm tài sản và vị trí); số lượng nguyên.
- Bút toán: Nợ nguyên giá hoặc 241 (CWIP khi bật) / Có tài khoản nhận chưa hoá đơn. ERPNext dùng `asset_received_but_not_billed`; app hiện ghi phiếu nhận vào 331 tạm (purchasing.md). Đề xuất theo quy ước của app (Có 331 tạm), tương tự hàng kho; không dùng ô `assetReceivedButNotBilled`. → **Câu hỏi 7**.
- Hoá đơn mua nối với phiếu nhận tài sản: không tạo thẻ nháp lần hai (`purchaseReceiptItem` trỏ phiếu nhận), theo quy tắc ERPNext đã có cho hàng kho; trả hàng tài sản theo `validate_asset_return`.
- Phụ thuộc: hoá đơn mua có dòng tài sản đã có (asset-purchase.ts); phần mới chỉ là phiếu nhận.

### C7. Màn hình, quyền, công tắc

- Màn hình bị ảnh hưởng: trang Asset Repair (thêm bảng "Vật tư đã dùng" cạnh bảng hoá đơn), trang Asset Capitalization (thêm bảng vật tư kho), phiếu nhận hàng (cho dòng tài sản và cột thẻ), `client/pages/accounting/`. Dùng sub-line/panel theo line-details.md, tab Nhật ký riêng theo luật chung.
- Quyền: dùng `doc.assetRepair.*`, `doc.assetCapitalization.*`, `doc.purchaseReceipt.*` hiện có. Người dùng thêm vật tư cần thêm quyền đọc tồn kho (xem kho-tron-ven). Không cấp cho `authenticated:*`.
- Công tắc: `assetStock` (`kind: 'item'`, `parent: 'fixedAssets'`, `needs: ['stock', 'fixedAssets', 'accounting']`, `types`, `hiddenFields` cho bảng vật tư và dòng tài sản trên phiếu nhận). Mặc định tắt cho cài đặt cũ qua migration `featureToggles.disabled`. Chỉ hiện khi Kế toán bật (`fixedAssets` đã `needs: ['accounting']`). Khai test `tests/server/features.test.ts`.

### C8. Thứ tự làm

1. Asset Repair + vật tư (dùng phiếu kho ẩn; ít chạm nhất).
2. Asset Capitalization + vật tư.
3. Phiếu nhận hàng tài sản.
4. Công tắc `assetStock` và test ẩn/hiện khi Kế toán tắt.

---

## Câu cần điều phối chốt

1. **Hàng bị loại trên phiếu nhận**: giữ quyết định hiện tại (không vào kho; chỉ thêm liên kết phiếu kiểm và lý do; luật mẫu 03-VT ủng hộ, A1) hay làm đúng ERPNext (thêm `rejectedWarehouse`, nhập vào kho bị loại giá trị 0). Đề xuất giữ, ghi trường `rejected_warehouse` là "—" có lý do.
2. **Kỳ chốt giá**: cho tháng, quý, năm (luật cho phép, B2; không có nửa năm), một ô ở mức công ty, mặc định tháng, chi phối cả `stockPeriodClosing`. Đồng ý không?
3. **Hồi tố khi đổi kỳ chốt** (tháng → quý): TK99 Điều 30 khoản 1 điểm c đòi hồi tố khi tự nguyện đổi chính sách; Q12 đã quyết không hồi tố. VAS 29 không có trong kho tài liệu luật nên chưa đối chiếu được. Cần bổ sung nguồn hoặc giữ Q12 và ghi rõ giới hạn.
4. **Ngày bút toán điều chỉnh khi chốt quý/năm**: ở ngày chứng từ gốc (như tháng) hay ngày cuối kỳ khi tháng đã khoá kế toán. Đề xuất (a) ngày chứng từ, giữ cơ chế `immutable` hiện có.
5. **Tài khoản 242 cho bảo dưỡng định kỳ** (TK99 3.3 b): có làm không. ERPNext không có luồng này; theo luật giao việc chưa làm.
6. **Tài khoản vật tư sửa chữa**: mặc định 241 con (2414 TK99, 2413 TK133) khi vốn hoá, bắt buộc chọn tài khoản chi phí khi không vốn hoá. Đồng ý không?
7. **Phiếu nhận tài sản**: ghi Có 331 tạm theo quy ước hiện có, hay dùng ô công ty `assetReceivedButNotBilled` như ERPNext.
8. **Tên khoá công tắc** `qualityInspection` và `assetStock`, đều mặc định tắt cho cài đặt cũ.
9. **TK99 chỉ cho dùng 241 ở đơn vị không có ban quản lý dự án**: nhắc trên màn hình thiết lập, không chặn. Đồng ý không?
10. **Mở lại kỳ quý/năm đã chốt**: mở cả kỳ (không mở từng tháng bên trong). Đồng ý không?

### Điều phối đã chốt (18/12/2026)

1. Số lượng bị loại trên phiếu nhận giữ như hiện nay: không vào kho, ghi trên biên bản kiểm nghiệm (mẫu 03-VT). Không thêm kho bị loại.
2. Kỳ chốt giá bình quân: tháng, quý hoặc năm, một ô ở mức công ty, mặc định tháng.
3. Đổi kỳ chốt và cả Q12 (đổi phương pháp không hồi tố) chờ kết quả đối chiếu VAS 29 (`luat-ho-i-to-gia-kho.md`). Nếu luật bắt buộc
   hồi tố thì sửa cả phần đổi phương pháp đã làm, không chỉ phần đổi kỳ.
4. Bút toán điều chỉnh khi chốt quý hoặc năm ghi theo ngày của từng chứng từ xuất gốc, giống cách chốt tháng hiện có.
5. Không làm luồng 242 cho bảo dưỡng định kỳ: ERPNext không có, không tự thêm. Sửa chữa không vốn hoá ghi vào tài khoản chi phí người
   dùng chọn (được chọn 2413 hoặc 242 nếu muốn phân bổ).
6. Vật tư sửa chữa khi vốn hoá: TT99 ghi Nợ 2414 (Nâng cấp, cải tạo TSCĐ), TT133 ghi Nợ 2413 (Sửa chữa lớn TSCĐ); không vốn hoá thì bắt
   buộc chọn tài khoản chi phí. Đã kiểm tên tài khoản trong `server/accounting/charts/vn_tt99_2025.json` và `vn_tt133_2016.json`.
7. Phiếu nhận tài sản giữ quy ước hiện có của app (Có 331 tạm), không thêm ô `assetReceivedButNotBilled`.
8. Hai công tắc `qualityInspection` và `assetStock`, đều mặc định tắt (theo khái niệm "mặc định tắt" chốt ở k5-k6 câu 3).
9. Không thêm dòng nhắc về ban quản lý dự án trên màn thiết lập.
10. Mở lại kỳ quý hoặc năm đã chốt thì mở cả kỳ.

> **18/12/2026, chủ dự án:** cách tính giá và kỳ tính bình quân (tháng, quý, năm) chỉ chọn một lần lúc thiết lập, như MISA; đã có số liệu kho thì khoá, không có lệnh đổi. Mục 2 và 3 ở trên sửa theo: kỳ chọn lúc thiết lập, khoá sau lần chốt đầu tiên; không làm luồng hồi tố.
