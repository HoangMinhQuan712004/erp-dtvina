# Mua hàng nhập khẩu

Trạng thái: đã duyệt, đã dựng mục 2 đến 6 (2026-12-11); mục 9.1 (tỷ giá phần trả trước) đã làm (2026-12-11). Hình phác: [nhập liệu](mockups/nhap-khau/lap.html), [sau khi duyệt](mockups/nhap-khau/da-duyet.html). Ảnh 1440 và 390: `storage/ui-workflow/nhap-khau/`.

## 1. Kết luận

Tất cả nằm trên **hoá đơn mua**. Bật "Hàng nhập khẩu" thì hoá đơn có thêm các ô của tờ khai hải quan và bảng "Thuế khâu nhập khẩu". Duyệt một lần ghi đủ ba việc: công nợ người bán (chỉ tiền hàng), thuế phải nộp Nhà nước, giá gốc hàng. Nộp thuế bằng **phiếu kế toán** đang có. Tờ khai 01/GTGT lấy số theo **ngày nộp thuế GTGT**. Không thêm loại chứng từ, nút hay màn mới.

Hiện nay làm không được: dòng thuế 1331 trên hoá đơn cộng vào phải trả người bán nước ngoài; cặp dòng cộng 1331, trừ 33312 làm [24a] bằng 0; phiếu kế toán tay thì tờ khai thiếu số.

Dòng thuế `category = 'valuation'` không ghi sổ **không phải lỗi**: ERPNext chỉ ghi dòng này khi hoá đơn có nhập kho (`update_stock`) hoặc hàng đã nhận qua phiếu nhập (`purchase_invoice/services/gl_composer.py`, `make_tax_gl_entries`). App chưa có kho nên bỏ qua là đúng.

## 2. Người dùng làm gì

| Bước | Việc | Thao tác trong app |
|---|---|---|
| 1 | Nhận tờ khai hải quan (thường kèm giấy nộp tiền thuế) và hoá đơn người bán | Mua hàng, Hoá đơn mua, Tạo mới |
| 2 | Chọn người bán, tiền tệ USD, tỷ giá ghi sổ; bật **Hàng nhập khẩu** | Hiện "Tờ khai hải quan" và "Thuế khâu nhập khẩu"; bảng "Thuế và phí" để trống, chỉ dùng khi người bán tính thêm phí |
| 3 | Nhập dòng hàng như hoá đơn thường (tài khoản 156, 152, 211...) | Mỗi dòng hàng tự có một dòng thuế |
| 4 | Nhập số tờ khai, ngày đăng ký, tỷ giá hải quan; nhập % thuế nhập khẩu từng dòng | Trị giá tính thuế và tiền thuế tự tính; sửa được cho khớp tờ khai tới từng đồng |
| 5 | Đã nộp thuế GTGT thì nhập ngày nộp và số giấy nộp tiền; chưa nộp thì để trống | |
| 6 | Duyệt | Ghi sổ (mục 4) |
| 7 | Nộp thuế: Phiếu kế toán, loại chứng từ ngân hàng, Nợ 33312, 3333 (3332, 33381) / Có 112; số tham chiếu là số giấy nộp tiền | Chứng từ đang có |
| 8 | Nếu bước 5 để trống: mở hoá đơn đã duyệt, điền hai ô ngày nộp, số giấy nộp tiền | Sửa được sau duyệt, không ghi lại sổ |
| 9 | Lập tờ khai GTGT của kỳ có ngày nộp | Số tự lên [23], [23a], [24], [24a], [25] |

Chi phí vận chuyển, bảo hiểm, bốc xếp: hoá đơn mua riêng của đơn vị dịch vụ, tài khoản chi phí 156 hoặc 152, như hiện nay. Không phân bổ theo mặt hàng (chưa có kho).

## 3. Ô trên hoá đơn mua

### 3.1 Đầu phiếu

Công tắc "Hàng nhập khẩu" (`isImport`, đã có) chuyển từ nhóm "Khác" lên dải ô đầu phiếu, cạnh tiền tệ và tỷ giá. Khi bật, hiện mục "Tờ khai hải quan" ngay dưới bảng dòng hàng:

| Ô | Trường | Bắt buộc | Ghi chú |
|---|---|---|---|
| Số tờ khai hải quan | `customsDeclarationNo` | khi duyệt | không kiểm trùng vì một tờ khai có thể ứng với nhiều hoá đơn |
| Ngày đăng ký tờ khai | `customsDeclarationDate` | khi duyệt | |
| Tỷ giá hải quan | `customsExchangeRate` | khi duyệt | nhập theo tờ khai; hoá đơn VND thì ẩn, bằng 1 |
| Ngày nộp thuế GTGT | `importVatPaidDate` | không | quyết định kỳ khấu trừ; sửa được sau duyệt |
| Số giấy nộp tiền | `importTaxReceiptNo` | khi có ngày nộp | sửa được sau duyệt |

Tỷ giá hoá đơn (`conversionRate`, đã có) vẫn là tỷ giá ghi sổ tiền hàng. Hai tỷ giá độc lập.

### 3.2 Bảng "Thuế khâu nhập khẩu"

Một dòng cho mỗi dòng hàng, tiền bằng VND, làm tròn nửa lên tới đồng sau từng phép tính.

| Cột | Trường (dòng hàng) | Mặc định và công thức |
|---|---|---|
| Mặt hàng | (đã có) | chỉ đọc |
| Trị giá tính thuế | `customsValue` | `netAmount` × tỷ giá hải quan. Sửa được (tờ khai có thể cộng cước, bảo hiểm) |
| Thuế suất NK | `importDutyRate` | 0 |
| Thuế nhập khẩu | `importDutyAmount` | trị giá tính thuế × thuế suất NK. Gồm cả thuế chống bán phá giá, tự vệ nếu có |
| Thuế suất GTGT | `importVatRate` | theo mẫu thuế mặt hàng, không có thì 10%. Chọn: Không chịu thuế (rỗng), 0, 5, 8, 10 |
| Thuế GTGT | `importVatAmount` | (trị giá tính thuế + NK + TTĐB + BVMT) × thuế suất GTGT |

Trong phần chi tiết dòng (bấm mở dòng, theo `line-details.md`): thuế suất TTĐB (`exciseRate`), thuế TTĐB (`exciseAmount` = (trị giá tính thuế + NK) × thuế suất), thuế BVMT (`environmentTaxAmount`, nhập tiền), công tắc "Thuế GTGT được khấu trừ" (`importVatDeductible`, mặc định bật). Dòng có TTĐB hoặc BVMT hiện một dòng phụ dưới tên hàng.

Số tiền đã sửa tay giữ nguyên cho tới khi người dùng đổi trị giá hoặc thuế suất của dòng đó; đổi thì tính lại.

Giá tính thuế GTGT theo Nghị định 181/2025 Điều 5 khoản 2: trị giá tính thuế nhập khẩu cộng thuế nhập khẩu, thuế nhập khẩu bổ sung, thuế TTĐB, thuế BVMT.

### 3.3 Cột phải

Nhóm "Tiền": **Phải trả người bán** (tiền tệ hoá đơn, kèm số quy đổi). Nhóm mới "Nộp Nhà nước": Thuế nhập khẩu, TTĐB, BVMT (dòng bằng 0 thì không vẽ), Thuế GTGT, **Tổng nộp**; ghi "Chưa nộp thuế GTGT" khi chưa có ngày nộp. Một dòng "Giá gốc hàng".

### 3.4 Ràng buộc

- Hoá đơn nhập khẩu không nhận dòng thuế trên tài khoản 133x, 333x trong bảng "Thuế và phí" (lỗi `ACCOUNTING_PI_IMPORT_VAT_ROW`). Mẫu thuế mua của người bán không tự áp. Phí khác người bán tính thêm vẫn nhập được.
- Thuế khâu nhập khẩu không vào `grandTotal`, `outstandingAmount`, lịch thanh toán, sổ công nợ.

## 4. Bút toán

Hai chế độ ghi giống nhau: TT99 và TT133 dùng cùng số hiệu 152, 156, 1331, 331, 33312, 3332, 3333, 33381.

Với mỗi hoá đơn:

1. Như hiện nay: Nợ tài khoản dòng hàng / Có 331 (tiền hàng × tỷ giá hoá đơn).
2. Nợ tài khoản dòng hàng / Có 3333, 3332, 33381 (thuế vào giá gốc).
3. Thuế GTGT được khấu trừ: Nợ 1331 (dòng tài sản cố định: 1332) / Có 33312.
4. Không được khấu trừ: Nợ tài khoản dòng hàng / Có 33312.

Căn cứ: TT99, hướng dẫn TK 152 mục 3.5, TK 156 mục 3.1.b, TK 333 mục 3.1.2, 3.2.2.b, 3.4.2, 3.9.2.b (Công báo số 1567 đến 1570 ngày 16/11/2025). TT133 Điều 18, 24, 28 và Điều 41 (điểm 1.4: thuế nhập khẩu, TTĐB, BVMT vào giá gốc; TK 33312). MISA và Fast ghi y như vậy.

### Ví dụ A: có thuế GTGT

10.000 USD, tỷ giá hoá đơn 26.300, tỷ giá hải quan 26.150, thuế NK 10%, GTGT 10%.

Trị giá tính thuế 261.500.000; thuế NK 26.150.000; giá tính GTGT 287.650.000; thuế GTGT 28.765.000.

| Nợ | Có | Số tiền |
|---|---|---|
| 156 | 331 (10.000 USD) | 263.000.000 |
| 156 | 3333 | 26.150.000 |
| 1331 | 33312 | 28.765.000 |

Phải trả người bán: 10.000 USD. Giá gốc hàng: 289.150.000. Phiếu nộp thuế: Nợ 3333 26.150.000, Nợ 33312 28.765.000 / Có 1121 54.915.000.

Không được khấu trừ thì dòng cuối là Nợ 156 / Có 33312, giá gốc 317.915.000.

### Ví dụ B: không chịu thuế GTGT

5.000 USD, cùng hai tỷ giá, thuế NK 10%.

| Nợ | Có | Số tiền |
|---|---|---|
| 156 | 331 (5.000 USD) | 131.500.000 |
| 156 | 3333 | 13.075.000 |

### Ví dụ C: trả lại hàng

Trả 20% lô hàng ở ví dụ A. Hoá đơn trả hàng như hiện nay (số lượng âm, tỷ giá của hoá đơn gốc), **không có bảng thuế nhập khẩu**:

| Nợ | Có | Số tiền |
|---|---|---|
| 331 (2.000 USD) | 156 | 52.600.000 |

Khi hải quan quyết định hoàn thuế nhập khẩu của hàng tái xuất (20%: 5.230.000), lập phiếu kế toán: Nợ 3333 / Có 156 (TT99 TK 333 mục 3.4.2.c; hàng đã bán thì Có 632). Nhận tiền: Nợ 112 / Có 3333.

Thuế GTGT đã nộp vẫn nằm ở 1331 và vẫn khấu trừ. Nếu cơ quan hải quan hoàn cả thuế GTGT: Nợ 33312 / Có 1331 và ghi số đó vào [37] của tờ khai (ô nhập tay đã có).

## 5. Tờ khai 01/GTGT và bảng kê mua vào

Kỳ của hoá đơn nhập khẩu là kỳ chứa **ngày nộp thuế GTGT**, không phải ngày hạch toán. Căn cứ: Nghị định 181/2025 Điều 25 (khấu trừ phải có chứng từ nộp thuế khâu nhập khẩu), Điều 23 khoản 5. Hoá đơn trong nước giữ nguyên theo ngày hạch toán.

| Chỉ tiêu | Hoá đơn nhập khẩu góp vào | Lấy số |
|---|---|---|
| [23] | cộng cùng hàng trong nước | giá tính thuế GTGT (trị giá tính thuế + NK + TTĐB + BVMT) của dòng chịu thuế |
| [23a] | phần nhập khẩu của [23] | như trên |
| [24] | cộng cùng hàng trong nước | `importVatAmount` |
| [24a] | phần nhập khẩu của [24] | như trên |
| [25] | cộng cùng hàng trong nước | `importVatAmount` của dòng được khấu trừ |

- [23a] là giá tính thuế GTGT trên tờ khai hải quan, **không** phải tiền hàng ghi sổ (ví dụ A: 287.650.000, không phải 263.000.000).
- Dòng không chịu thuế không vào [23], [23a], giống cách app đang tính hàng trong nước. Hiện [23a] lấy mọi dòng nên có thể lớn hơn phần tương ứng của [23]; sửa luôn.
- Thuế của tiền hàng trên hoá đơn nhập khẩu (`base_net_amount`) không còn được đếm.
- Chưa có ngày nộp: không vào kỳ nào. Tờ khai hiện cảnh báo "N hoá đơn nhập khẩu chưa nộp thuế GTGT" (hoá đơn có ngày hạch toán đến hết kỳ), bấm vào ra danh sách.
- [22] chuyển kỳ (`carriedForward`) dùng cùng hàm `taxGroups` nên tự đúng.
- Bảng kê mua vào: hoá đơn nhập khẩu hiện ở nhóm thuế suất của dòng, số chứng từ là số giấy nộp tiền, ngày là ngày nộp, ghi chú là số tờ khai, giá trị là giá tính thuế GTGT.

Mẫu tờ khai đang dùng: Thông tư 89/2026/TT-BTC, từ kỳ 7/2026, vẫn có [23a], [24a]; [23] gồm cả [23a], [24] gồm cả [24a] ([MISA ASP](https://asp.misa.vn/tt/kien-thuc/to-khai-thue-gtgt/), [Kế toán Thiên Ưng](https://ketoanthienung.net/cach-lap-to-khai-thue-gtgt-mau-so-01-gtgt-theo-quy-thang.htm)).

## 6. Phần dựng

### 6.1 Migration (một tệp mới)

- `purchaseInvoices`: `customsDeclarationNo` string(32), `customsDeclarationDate` date, `customsExchangeRate` decimal(21,9), `importVatPaidDate` date, `importTaxReceiptNo` string(64); chỉ mục cho `importVatPaidDate` và `customsDeclarationNo` (cột lọc được phải có chỉ mục).
- `purchaseInvoiceItems`: `customsValue`, `importDutyAmount`, `exciseAmount`, `environmentTaxAmount`, `importVatAmount` decimal(21,9); `importDutyRate`, `exciseRate`, `importVatRate` decimal(9,4) cho phép rỗng; `importVatDeductible` boolean mặc định true.
- Công ty: `importDutyAccount` (3333), `importExciseAccount` (3332), `importEnvironmentTaxAccount` (33381), `importVatAccount` (33312), `importVatDeductibleAccount` (1331), `importVatAssetAccount` (1332). Điền theo số hiệu cho công ty đã có; thêm vào `*.defaults.json` của hai bộ tài khoản và schema `.strict()` của `PUT /api/accounting/company`. Thiếu tài khoản khi cần thì từ chối duyệt.

Không giữ đường tính cũ cho hoá đơn `isImport` chưa có tờ khai: dữ liệu hiện chỉ là dữ liệu thử.

### 6.2 Mã

| Nơi | Việc |
|---|---|
| `packages/accounting-calc` | hàm thuần `calculateImportTaxes` (client và server cùng gọi) |
| `invoice-fields.ts`, `places.ts`, `kinds.ts` | trường mới và chỗ đứng |
| `invoice-rules.ts` | tính, kiểm khi lưu và duyệt, ràng buộc 3.4 |
| `invoice-build.ts` | bút toán mục 4 |
| `after-approval.ts` | `importVatPaidDate`, `importTaxReceiptNo` sửa sau duyệt, không `repost` |
| `asset-purchase.ts` | nguyên giá thẻ tài sản từ dòng nhập khẩu cộng thuế vào giá gốc |
| `reports/vat-return.ts`, `reports/tax-statement.ts` | mục 5 |
| form, ngăn xem hoá đơn; 3 tệp locale | mục 3 |
| in theo mẫu | thêm thẻ cho các trường mới |

### 6.3 Test

- calc: ví dụ A, B; TTĐB và BVMT; dòng sửa tay; làm tròn; hoá đơn VND.
- server: bút toán A, B, không khấu trừ, trên cả hai bộ tài khoản; công nợ chỉ bằng tiền hàng; huỷ đảo đủ; trả hàng; thiếu tờ khai hoặc tài khoản thì từ chối; dòng thuế 1331 bị từ chối; điền ngày nộp sau duyệt không đổi sổ.
- tờ khai: nộp khác kỳ hạch toán; chưa nộp (cảnh báo); không khấu trừ; [23a] không vượt [23]; [22] kỳ sau.
- migration `up`, `down`; quyền 401, 403, 200 theo route đang có.
- Playwright: lập, duyệt, điền ngày nộp ở 1440, 1024, 768, 390; gõ trong bảng thuế phản hồi dưới 100 ms.

### 6.4 `.agents/rules/accounting.md` phải sửa

Mục "Hoá đơn bán và hoá đơn mua (B6b)" (bút toán nhập khẩu, khác ERPNext và lý do), "B16 phần 2" ([23a], [24a], kỳ theo ngày nộp, bảng kê), thêm mục "Mua hàng nhập khẩu" (trường, tài khoản công ty, sửa sau duyệt, trả hàng). `docs/design/accounting-fields/gd2-bao-cao.md` mục 7: [23a], [24a] không còn nhập tay.

## 7. Nguồn

**Luật** (đã đọc nguyên văn, trừ mục ghi khác):

- [Nghị định 181/2025/NĐ-CP](https://vanban.chinhphu.vn/?pageid=27160&docid=214336) Điều 5 khoản 2 (giá tính thuế), Điều 15 khoản 2 (thời điểm), Điều 23 khoản 5, Điều 25, Điều 26 (từ 5 triệu đồng phải thanh toán không dùng tiền mặt, kể cả hàng nhập khẩu). Bản đọc là toàn văn đăng lại ở [Kế toán Thiên Ưng](https://ketoanthienung.net/nghi-dinh-181-2025-nd-cp-huong-dan-luat-thue-gtgt.htm). Sửa đổi: [359/2025](https://vanban.chinhphu.vn/?docid=216388&pageid=27160) (Điều 4, 37, 39), [144/2026](https://vanban.chinhphu.vn/?docid=218020&pageid=27160) (Điều 4, 9, 23 khoản 2, 26 khoản 2 điểm g, phụ lục): không đụng các điều dùng ở đây.
- TT99/2025/TT-BTC (Công báo), TT133/2016/TT-BTC như mục 4. Tỷ giá: TT99 TK 413 mục 1.4, TT133 Điều 52.
- Tỷ giá tính thuế hải quan (chưa đọc nguyên văn): tỷ giá mua chuyển khoản của Vietcombank cuối ngày thứ Năm tuần trước, áp cho cả tuần; Nghị định 08/2015 Điều 21 khoản 5, sửa bởi Nghị định 167/2025 ([Đại biểu Nhân dân](https://daibieunhandan.vn/ty-gia-tinh-thue-cho-to-khai-hai-quan-ap-dung-quy-dinh-nao-10427682.html)). App không tự lấy, người dùng nhập theo tờ khai.

**Phần mềm khác:**

| Bên | Hỏi những ô nào | Ghi sổ, nộp thuế |
|---|---|---|
| [MISA AMIS](https://helpact.misa.vn/kb/muahang_nhapkhau_nhapkho/), [SME](https://helpsme.misa.vn/2023/kb/muahang_nhapkhau_nhapkho/) | loại chứng từ "Mua hàng nhập khẩu"; số tờ khai; tỷ giá và tỷ giá hải quan; tab Thuế từng dòng: giá tính thuế, % và tiền NK, chống bán phá giá, TTĐB, GTGT, TK; tab phân bổ phí trước hải quan, phí về kho | như mục 4; [nộp thuế](https://helpact.misa.vn/kb/nopthuegtgt_hangnhapkhau_bangtienguinganhang/): chọn tờ khai, nhập ngày nộp, sinh chứng từ chi |
| [Fast Business](https://fbohelp.fast.com.vn/fbohelp/pktran/), [Fast Accounting](https://fa11r09help.fast.com.vn/index.php/fa11help/nhap-hang-nhap-khau/) | phiếu tờ khai hải quan: ngày, tỷ giá; từng dòng: giá và tiền tính thuế, mã, % và tiền NK, TTĐB, GTGT | như mục 4 |
| ERPNext lõi | không có tờ khai hải quan; mã HS (`customs_tariff_number`) trên mặt hàng; thuế vào giá hàng qua dòng "Valuation" hoặc Landed Cost Voucher, cả hai cần kho; [UAE reverse charge](https://github.com/frappe/erpnext/blob/develop/erpnext/regional/united_arab_emirates/utils.py) trừ thuế khỏi tổng phải trả rồi ghi bút toán bù | |
| [India Compliance (ERPNext)](https://github.com/resilient-tech/india-compliance/tree/develop/india_compliance/gst_india/doctype/bill_of_entry) | chứng từ riêng "Bill of Entry" lấy dòng từ hoá đơn mua: số, ngày, trị giá tính thuế, thuế hải quan, thuế GST, cờ không được khấu trừ | Nợ chi phí hải quan, Nợ thuế đầu vào / Có phải trả hải quan; người bán không đổi |
| [Odoo](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/inventory/product_management/inventory_valuation/landed_costs.html) | thuế nhập khẩu là một dòng chi phí rồi phân bổ vào hàng đã nhập kho | cần kho |

Lấy từ ERPNext: người bán chỉ nhận tiền hàng, thuế đứng ngoài công nợ; trường sửa sau duyệt (`allow_on_submit`); nộp thuế bằng Journal Entry; cờ không được khấu trừ theo dòng (India). Lấy từ MISA: đặt ngay trên chứng từ mua (ít thao tác hơn một chứng từ Bill of Entry riêng), hai tỷ giá, bảng thuế từng dòng. Theo luật: tài khoản, giá tính thuế, kỳ khấu trừ.

## 8. Bên xuất khẩu

| Việc | Hiện trạng | Kết luận |
|---|---|---|
| [29] | lấy dòng hoá đơn bán thuế suất 0% | đúng. Lưu ý: dòng bán không có thuế nào cũng rơi vào [29]; hàng không chịu thuế phải gắn mẫu thuế "Không chịu thuế" |
| Thời điểm | ngày hạch toán hoá đơn | đúng nếu người dùng ghi chậm nhất ngày làm việc sau ngày thông quan (Nghị định 181 Điều 15 khoản 1) |
| Điều kiện khấu trừ đầu vào của hàng xuất khẩu | hợp đồng, hoá đơn, tờ khai, thanh toán qua ngân hàng (Điều 27) | hồ sơ, tệp gửi trong bình luận; app không cần thêm ô |
| Thuế xuất khẩu | không nhập được trên hoá đơn bán (dòng thuế 3333 sẽ cộng vào phải thu khách) | không thiếu luật: lập phiếu kế toán Nợ 511 / Có 3333 (TT99 TK 333 mục 3.3.2.a cho phép ghi doanh thu gồm thuế rồi ghi giảm; TT133 Điều 41 mục 1.3 cũng vậy). Nộp: Nợ 3333 / Có 112 |
| Tỷ giá doanh thu | tỷ giá hoá đơn, người dùng sửa được; lãi lỗ tỷ giá vào 515, 635 | đúng; phần khách trả trước theo tỷ giá ngày nhận tiền (mục 9.1) |

Không thêm gì cho bên xuất khẩu trong đợt này.

## 9. Chỗ chưa chắc, kèm đề xuất mặc định

1. **Tỷ giá của phần đã trả trước: đã làm** (2026-12-11), cho cả mua và bán, hai chế độ ghi như nhau. Cách ghi ở mục 9.1.
2. **Kỳ khấu trừ.** Nghị định không có câu "khấu trừ vào kỳ nộp thuế"; suy ra từ Điều 25 cộng thực hành kê khai. Đề xuất: theo ngày nộp.
3. **Mẫu 01/GTGT của TT89/2026** chưa đọc được bản gốc, cách ghi [23a], [24a] lấy từ nguồn thứ cấp.
4. **TTĐB của xăng** nhập khẩu ghi qua 1383 (TT99). Đề xuất: không làm riêng.
5. **Ngoài phạm vi:** nhập khẩu uỷ thác, tạm nhập tái xuất, hàng đang đi đường qua 151 (người dùng chọn 151 làm tài khoản dòng hàng, cuối kỳ sau chuyển 156 bằng phiếu kế toán), dịch vụ mua của nhà thầu nước ngoài.

### 9.1 Tiền trả trước bằng ngoại tệ (đã làm)

Thông tư: phần hàng (doanh thu) ứng với tiền đã trả (nhận) trước ghi theo tỷ giá ngày trả trước, phần còn lại theo tỷ giá hoá đơn; phần đã cấn không sinh chênh lệch tỷ giá. Mã: `server/accounting/advance-rate.ts`.

**Khi nào áp:** hoá đơn ngoại tệ, lúc ghi sổ bảng tiền trả trước có khoản (phiếu thu/chi hoặc dòng phiếu kế toán) nằm đúng tài khoản công nợ của hoá đơn, cùng đồng tiền, tỷ giá khác tỷ giá hoá đơn, và **ngày ghi sổ không sau ngày ghi sổ hoá đơn**. Ngoài trường hợp đó sổ ghi như trước, tới từng đồng.

Khoản thu/chi có ngày sau ngày hoá đơn không phải tiền trả trước: cấn vào bảng đó thì hoá đơn vẫn ghi theo tỷ giá của nó, phiếu chênh lệch tỷ giá của phiếu thu/chi được lập ngay khi duyệt hoá đơn.

**Ghi:** dòng 131/331 tách mỗi khoản một dòng (ngoại tệ cấn × tỷ giá của khoản đó) cộng một dòng phần còn lại theo tỷ giá hoá đơn. Chênh so với ghi một tỷ giá dồn vào dòng hàng/doanh thu theo tỷ lệ giá trị dòng, dòng cuối nhận số dư làm tròn. Thuế, các ô quy đổi trên hoá đơn, tờ khai và bảng kê GTGT vẫn theo tỷ giá hoá đơn. Giá gốc thẻ tài sản cố định và số phân bổ nhiều kỳ lấy theo số đã vào sổ.

Ví dụ: mua 10.000 USD, tỷ giá hoá đơn 25.500, đã trả trước 4.000 USD tỷ giá 25.000.

| Nợ | Có | Số tiền |
|---|---|---|
| 156 | 331 (4.000 USD) | 100.000.000 |
| 156 | 331 (6.000 USD) | 153.000.000 |

Không có 515, 635. Dòng tham chiếu của phiếu chi mang tỷ giá 25.000, chênh lệch 0. Trả 6.000 USD còn lại ở 25.600 thì lỗ 600.000 vào 635 như trước.

**Sau khi ghi sổ:**

- Huỷ hoá đơn đảo đúng các dòng đã ghi và luôn gỡ khoản trả trước ra (kể cả khi công ty tắt tự gỡ thanh toán lúc huỷ).
- Gỡ cấn trừ, hoặc huỷ phiếu thu/chi, phiếu kế toán của khoản đã ghi theo tỷ giá riêng: **bị từ chối** (`ACCOUNTING_PE_ADVANCE_RATE_BOOKED`), phải huỷ hoá đơn trước. Cho gỡ thì sổ hoá đơn còn tỷ giá của một khoản tiền nó không còn giữ, và lần cấn sau tính chênh lệch sai.
- Cấn trừ thủ công về sau (màn đối trừ), kể cả khoản có ngày trước hoá đơn: giữ như cũ, chênh lệch vào 515, 635; sổ hoá đơn không ghi lại. Muốn đúng thông tư thì huỷ hoá đơn, lập lại và chọn khoản đó ở bảng tiền trả trước.
- Ghi lại sổ đọc cùng dữ liệu nên ra y như lúc ghi.

**Trả hàng của hoá đơn đó:**

- Dòng hàng/doanh thu đảo đúng tỷ lệ đã ghi của hoá đơn gốc; thuế theo tỷ giá hoá đơn.
- Dòng 131/331: phần trừ vào nợ hoá đơn gốc còn lại theo tỷ giá hoá đơn; phần vượt nợ còn lại (tiền đã trả đủ) theo tỷ giá khoản trả trước (bình quân nếu nhiều khoản), tối đa bằng số trả trước chưa phiếu trả nào dùng.
- Lệch giữa hai bên vào 515 hoặc 635 (tài khoản chênh lệch tỷ giá của công ty). Trả hết ngoại tệ thì 131/331 về đúng 0 đồng.
- Số vượt nợ phụ thuộc nợ còn lại đúng ngày duyệt nên được lưu ở cột `advanceRateReturned` của phiếu trả. Hoàn tiền cho phần đó lấy tỷ giá đã ghi của phiếu trả.

Với ví dụ trên, trả lại 20% (2.000 USD):

| Lúc trả hàng | Nợ 331 | Có 156 | Chênh lệch |
|---|---|---|---|
| Còn nợ 6.000 USD | 51.000.000 | 50.600.000 | Có 515 400.000 |
| Đã trả đủ | 50.000.000 | 50.600.000 | Nợ 635 600.000 |

Dòng đầu: trả nốt 4.000 USD thì 331 về 0.
