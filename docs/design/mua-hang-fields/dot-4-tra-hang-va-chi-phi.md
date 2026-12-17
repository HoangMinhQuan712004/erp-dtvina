# Mua hàng đợt 4: Trả hàng, Phân bổ chi phí mua, Bảng kê thu mua, Báo cáo

Trả hàng và bảng kê không phải loại mới: là `purchaseReceipt` / `purchaseInvoice` có cờ. Loại mới duy nhất: `landedCostVoucher` (Phân bổ chi phí mua, `PBCP-{YYYY}-{#####}`).

Nguồn: [mua-hang.md](../mua-hang.md) (TK §…); `luat-mua-hang.md` trong `storage/ui-workflow/mua-hang/` (Luật §…); `erpnext-chay-that.md` (CT §…); ERPNext trong `erpnext-dev-bench-1` (đường dẫn từ `apps/erpnext/erpnext/`); mẫu `mockups/mua-hang/{tra-hang,phan-bo-chi-phi,hoa-don,phieu-nhan,nha-cung-cap}.html`; [dot-1](dot-1-don-va-nhan.md), [dot-2](dot-2-hoa-don-va-tra-tien.md).

Đợt này dựa trên phần của đợt 2 §2 (sổ công nợ tách sổ cái), §4.1 (khớp hoá đơn), §4.2 (`spreadValueChange`, `postValueAdjustment`). Lúc viết tài liệu, `spreadValueChange` và `postValueAdjustment` **chưa thấy trong mã**.

Quy ước bút toán: "kho" là TK kho của mặt hàng (ví dụ dùng 152 vì là vật liệu; hàng hoá 156). Kế toán tắt: bút toán vẫn ghi ngầm y hệt, màn hình ẩn (TK §2). Công ty tính thuế GTGT trực tiếp: không có 1331, thuế nằm trong giá (dot-2 QĐ 11).

## 1. Trả hàng

### 1.1 Trường thêm

`purchaseReceipts`:

| cột                | nhãn               | kiểu                | ghi chú                             |
| ------------------ | ------------------ | ------------------- | ----------------------------------- |
| `isReturn`         | Trả hàng           | boolean, filterable | lọc "Loại" ở danh sách (TK §3.11.7) |
| `returnAgainst`    | Trả từ phiếu       | string 64, index    |                                     |
| `returnDocumentNo` | Số phiếu trả hàng  | string 140          | mẫu BBTL-08                         |
| `collectedBy`      | Người đến lấy hàng | string 140          |                                     |
| `progressReturned` | Đã trả (%)         | decimal(7,2)        | trên phiếu gốc, máy                 |

Ngày trả, giờ trả = `postingDate`, `postingTime`. Dòng `purchaseReceiptItems`: `returnAgainstItem` (index), `returnReason` (string 140; gợi ý Vón cục, Sai kích thước, Lẫn tạp chất, Giao nhầm), `returnedQty` (dòng gốc, máy).

`purchaseInvoices` đã có `isReturn`, `returnAgainst` (`server/accounting/invoice-fields.ts:86-95,304-329`) và `updateOutstandingForSelf`. Thêm: `returnDocumentNo`, `collectedBy`, `adjustmentBy` (`supplier` người bán lập hoá đơn điều chỉnh, mặc định; `buyer` công ty lập khi đã thoả thuận, Luật §8), `adjustmentReceivedDate` (Ngày nhận hoá đơn điều chỉnh; `billNo`, `billDate` dùng lại cho số và ngày), `offsetAmount` (phần trừ vào hoá đơn gốc, chụp lúc duyệt). Dòng: `returnAgainstItem`, `returnReason`, `purchaseReceiptItem`.

Số trên màn gõ **dương**; lưu **âm** như hoá đơn trả đang làm (`RETURN_QTY_POSITIVE`, `invoice-rules.ts`). Dòng được chọn đơn vị khác dòng gốc (mẫu trả xi măng theo bao trên phiếu tính tấn), quy đổi bằng `factorOf` (`server/catalogs/uom.ts`). Đơn giá, thuế, tỷ giá chép từ chứng từ gốc và khoá (`controllers/sales_and_purchase_return.py:72-77`).

Trạng thái chứng từ trả: Nháp, Đã xác nhận; hoá đơn trả có `adjustmentBy='supplier'` và chưa có `billNo` mang nhãn **Chờ hoá đơn điều chỉnh** (dot-2 QĐ 9), nút chính "Nhập hoá đơn điều chỉnh".

### 1.2 Trả từ đâu, còn trả được bao nhiêu

- Phiếu nhận chỉ trả được phần **chưa lập hoá đơn**; phần đã có hoá đơn trả từ hoá đơn (TK §3.8). Phiếu đã lập hết thì mục "Trả hàng" dẫn sang hoá đơn.
- Trả từ hoá đơn có phiếu nhận đi kèm thì chính hoá đơn trả ghi sổ kho (mẫu `co-hoa-don`, `duyet` có tab Sổ kho). ERPNext bắt lập phiếu trả trước rồi mới debit note (CT §5); app gộp một bước.
- Hàng không đạt chưa vào kho dùng "Ghi đã trả lại" (`returnToSupplier`, `server/purchasing/commands.ts`), không dùng mục này.

```text
phiếu: còn = đã nhận đạt (gồm thừa buy, unknown) − Σ đã trả đã duyệt − Σ matchedQty của hoá đơn đã duyệt
hoá đơn: còn = số dòng hoá đơn đã khớp hàng − Σ đã trả đã duyệt
còn trả được = min(còn, tồn ở kho của dòng tại giờ trả; hàng theo lô: tồn của lô đó trong kho)     (TK §3.11.2)
```

Quy về đơn vị tồn để so, đổi lại đơn vị dòng và làm tròn xuống. ERPNext điền sẵn trả hết; app để 0 (mẫu).

**Hai người cùng trả**: duyệt trong một giao dịch, `lockEntries` chứng từ gốc và các đơn mua (cùng thứ tự dot-1 §2.4), tính lại "còn" và tồn **sau khi khoá**, rồi mới `stock.post`, `posting.post`. Người thứ hai nhận `PURCHASING_RETURN_OVER`. Duyệt hoá đơn mua khoá cùng khoá đó nên không lập hoá đơn đè lên phần đang trả.

**Hoá đơn nháp** đang lấy phiếu này (TK §3.11.1): không sửa nháp. Màn trả báo số nháp; lúc duyệt nháp, nếu số dòng > số còn lại thì đòi `missingHandling` (`supplierAdjusts`) hoặc "lấy lại số lượng": `PURCHASING_PI_RETURNED` "{item}: đã trả {qty} sau khi lập nháp. Lấy lại số lượng hoặc chọn người bán sẽ điều chỉnh."

### 1.3 Sổ kho

Một dòng `actualQty < 0` mỗi dòng trả, ép giá bằng `outgoingRate` (`server/stock/ledger.ts:143-144`, chú thích ghi sẵn "a return of purchase"). Giá ép = giá **hiện hành** của dòng nhận, đơn vị tồn:

```text
rv = (giá trị nhập của dòng + điều chỉnh giá hoá đơn + chi phí đã phân bổ, cả phần vào hàng đã xuất) ÷ stockQty nhận
```

(TK §3.8 "theo giá lúc nhận", §3.11.3 "giá đã gồm chi phí"; ERPNext `get_rate_for_return`, `sales_and_purchase_return.py:938`.)

| cách tính giá            | giá xuất thực (`strategy.ts`, `period.ts`)                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------------- |
| Bình quân di động        | `rv`, đơn giá bình quân còn lại tính lại. Nếu làm giá trị còn lại âm thì chỉ lấy tối đa giá trị đang có |
| FIFO                     | lấy lớp có giá bằng `rv`, không có thì lớp cũ nhất (`removeStock`)                                      |
| Đích danh                | giá lô (`batches.unitCost`), bỏ qua giá ép (`batchRate`)                                                |
| Bình quân cuối kỳ        | tính là **nhập âm** của kỳ ở giá `rv` (`period.ts:250-254`)                                             |
| Giá bán lẻ               | `rv`                                                                                                    |
| Giá chuẩn, giá hạch toán | theo mã hiện có: giá ép là giá ra, phần lệch với giá bảng do chốt kỳ tính                               |

Lô: trả đúng lô đã nhận (`batchNo` chép từ dòng gốc); `ACCOUNTING_STOCK_BATCH_SHORTAGE` khi lô không đủ.

Phần chênh: `chênh = |stockValueDifference| của dòng kho − tiền hàng trả (tiền công ty)`. Dương: Nợ 632. Âm: Có 632 (TK §3.11.3). Một công thức cho mọi cách tính.

Công ty kiểm kê định kỳ: sổ kho có dòng, bút toán chỉ một cặp đảo của lúc mua: TT133 Nợ 331 / Có 611 (thành phẩm: 632), TT99 Nợ 331 / Có kho; không tách chênh. Thêm chứng từ trả vào `isPurchaseReceipt` (`server/stock/gl.ts:240`). Nguồn: TT133 Điều 60 khoản 2, bên Có 611 gồm giá gốc hàng mua vào trả lại cho người bán (`storage/legal-sources/tt133/tt133full.txt` dòng 4297-4309).

### 1.4 Công nợ và thuế

| trường hợp                                          | sổ cái                                                 | sổ công nợ                                          |
| --------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------- |
| từ phiếu, chưa hoá đơn                              | Nợ 331 / Có kho (tiền tạm tính)                        | giảm khoản `isProvisional` của phiếu; không có thuế |
| từ hoá đơn, người bán lập điều chỉnh, **chưa nhận** | Nợ 331 / Có kho (tiền hàng)                            | trừ hoá đơn gốc                                     |
| nhập hoá đơn điều chỉnh                             | Nợ 331 / Có 1331 (thuế), ngày `adjustmentReceivedDate` | trừ tiếp hoá đơn gốc                                |
| đã có hoá đơn điều chỉnh, hoặc công ty lập          | Nợ 331 / Có kho, Có 1331, ngày trả                     | trừ cả thuế                                         |

Luật §8: TT99 TK 331 bút toán 3.7, TK 156 3.4, TK 133 3.5; TT133 không có bút toán, áp theo bên Nợ 331, bên Có 152, 156, 133 (Điều 18 khoản 2). Thuế giảm ở **kỳ nhận** hoá đơn điều chỉnh (TT91 Điều 10 khoản 6.d). TT99 và TT133 cùng bút toán ở bảng này.

Lệnh `POST /api/purchasing/invoices/:id/adjustment` `{ billNo, billDate, receivedDate }`: chỉ cho hoá đơn trả đang chờ, `receivedDate` ≥ ngày trả và kỳ còn mở; ghi thêm dòng thuế với `postingDate` riêng (`PostingLine.postingDate`, `posting-types.ts:116`) và `build` phải dựng lại được đúng như vậy. Tờ khai (`reports/vat-return.ts`) lấy thuế của hoá đơn trả theo ngày này, không theo ngày trả.

**Trừ vào đâu** (TK §3.8): `offsetAmount = min(số trả gồm thuế đang ghi, số còn nợ của hoá đơn gốc)`; phần này gắn `againstVoucher` = hoá đơn gốc, phần còn lại gắn vào chính chứng từ trả, thành khoản người bán nợ lại, được đề nghị trừ ở lần trả tiền sau (như khoản trả trước, dot-2 §4.5). `invoice-build.ts:380` hiện chỉ chọn một trong hai (`own`), phải tách được hai dòng. ERPNext để hai số dư riêng (CT §5).

Hoá đơn gốc trả tiền mặt đã mất khấu trừ (dot-2 QĐ 5): thuế giảm chỉ trên phần còn đang khấu trừ, phần đã vào giá hàng đi theo `rv`.

### 1.5 Ngoại tệ

Trả ở tỷ giá chứng từ gốc, nên giá trị hàng không sinh chênh lệch. Khoản nợ đã đánh giá lại thì giảm theo tỷ giá ghi sổ của nó, chênh vào 515 hoặc 635 (`ngoai-te.md`, QĐ 2). Phần thành khoản người bán nợ lại giữ nguyên tệ và tỷ giá gốc; chỉ trừ vào hoá đơn cùng loại tiền (QĐ 1). Hàng nhập khẩu: không đảo thuế nhập khẩu trên chứng từ trả (`nhap-khau.md` mục 4, ví dụ C; cờ `isImport` tự chép ở `invoice-rules.ts:746-750`); hoàn thuế lập phiếu kế toán.

### 1.6 Đơn mua và yêu cầu vật tư

`receivedQty` của dòng đơn = nhận − trả (CT §5: ERPNext cũng giảm). Hoá đơn trả còn giảm `invoicedQty` (dot-2 §2.1), nên đơn chờ cả hàng lẫn hoá đơn cho phần trả; ERPNext giữ "billed 100%". `progressReceived`, `progressInvoiced` tính lại (`progress.ts`); đơn đã Hoàn thành mở lại. `receivedQty` của yêu cầu vật tư giảm theo. Đơn đã đóng vẫn trả được.

### 1.7 Luật kiểm

| lúc        | mã                                                              | câu                                                                                                                   |
| ---------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| lưu        | `PURCHASING_RETURN_EMPTY`                                       | "Nhập số lượng trả cho ít nhất một dòng."                                                                             |
| lưu        | `PURCHASING_RETURN_QTY`                                         | "{item}: số trả phải lớn hơn 0."                                                                                      |
| lưu        | `PURCHASING_RETURN_SOURCE`                                      | "Chỉ trả được từ chứng từ đã xác nhận." (phiếu trả không làm gốc: `RETURN_AGAINST_IS_RETURN` đang có)                 |
| lưu        | `PURCHASING_RETURN_DATE`                                        | "Ngày trả không được trước ngày nhận." (`sales_and_purchase_return.py:54-70`; hoá đơn: `RETURN_DATE_BEFORE_ORIGINAL`) |
| lưu, duyệt | `PURCHASING_RETURN_OVER`                                        | "{item}: chỉ trả được {qty} {uom}. Đã nhận {n} nhưng {kho} chỉ còn {m}." (`validate_quantity`, CT §5)                 |
| lưu        | `PURCHASING_RETURN_INVOICED`                                    | "{item} đã có hoá đơn {number}. Trả từ hoá đơn đó."                                                                   |
| lưu        | `PURCHASING_RETURN_REASON`                                      | "Chọn lý do trả."                                                                                                     |
| duyệt      | `ACCOUNTING_STOCK_*`, `ACCOUNTING_ASSET_PURCHASE_RETURN_LINKED` | đang có (`asset-purchase.ts:260`)                                                                                     |
| huỷ        | `PURCHASING_RETURN_CREDIT_USED`                                 | "Không huỷ được: khoản người bán nợ lại đã trừ vào {list}. Huỷ đối trừ trước."                                        |
| huỷ        | `PURCHASING_PR_HAS_RETURN` / `PI_HAS_RETURN`                    | (huỷ chứng từ gốc) "Không huỷ được: đã có phiếu trả {list}."                                                          |

Huỷ chứng từ trả: `reverse`, `stock.cancel`, ghi lại `receivedQty`, `settle`. Người không có quyền giá lập và duyệt được trả từ phiếu nhận, không thấy tiền (mẫu).

### 1.8 Ví dụ số

**A. Từ phiếu, chưa hoá đơn** (mẫu `tu-phieu`): trả 40 bao xi măng = 2 tấn × 1.600.000 = 3.200.000, 500 viên gạch × 1.250 = 625.000.

| chế độ                   | Nợ  | Có  | số tiền   |
| ------------------------ | --- | --- | --------- |
| TT99, TT133 thường xuyên | 331 | 152 | 3.825.000 |
| TT133 định kỳ            | 331 | 611 | 3.825.000 |
| TT99 định kỳ             | 331 | 152 | 3.825.000 |

Nợ = Có. Nợ tạm tính của phiếu 81.500.000 → 77.675.000.

**B. Hoá đơn còn nợ** (`co-hoa-don`): 5 m³ đá × 380.000 + 800 viên × 1.250 = 2.900.000; thuế 8% 232.000.

| lúc                              | Nợ  | Có   | số tiền   | còn nợ hoá đơn          |
| -------------------------------- | --- | ---- | --------- | ----------------------- |
| xác nhận trả, chưa có điều chỉnh | 331 | 152  | 2.900.000 | 64.800.000 → 61.900.000 |
| nhập hoá đơn điều chỉnh          | 331 | 1331 | 232.000   | 61.668.000              |

Nợ 3.132.000 = Có 3.132.000.

**C. Hoá đơn đã trả đủ** (`da-tra-tien`, đã có điều chỉnh): 2 tấn × 1.580.000 = 3.160.000, thuế 252.800.
Nợ 331 3.412.800 / Có 152 3.160.000, Có 1331 252.800. TK 331 dư Nợ 3.412.800 = người bán nợ lại.

**D. Trả sau khi đã phân bổ chi phí** (nối §2.7 B): xi măng nhận 600 bao giá 80.000, còn 130 bao; chi phí 960.000, phần còn kho 208.000. Trả 40 bao khi chưa có hoá đơn. `rv` = 80.000 + 960.000 ÷ 600 = 81.600. Tồn trước trả: 130 × 80.000 + 208.000 = 10.608.000 = 130 × 81.600.

| Nợ  | Có  | số tiền   |
| --- | --- | --------- |
| 331 | 152 | 3.200.000 |
| 632 | 152 | 64.000    |

Nợ 3.264.000 = Có 3.264.000 (40 × 81.600). Còn 90 bao = 7.344.000. Định kỳ TT133: chỉ Nợ 331 / Có 611 3.200.000.

## 2. Phân bổ chi phí mua

### 2.1 Trường

Đầu `landedCostVouchers`: cột chung; `postingDate` ✓, `postingTime`, `distributeBy` (`amount` Giá trị hàng mặc định, `qty` Số lượng, `manual` Gõ tay; `landed_cost_voucher.py:52`), `remarks` (Diễn giải), `totalCharges`, `totalImportDuty`, `totalToStock`, `totalToIssued`.

`landedCostReceipts` (nhiều được, `purchase_receipts`): `receiptType` (`purchaseReceipt`, hoặc `purchaseInvoice` có `updateStock`), `receiptId`.

`landedCostCharges` (cũng là bảng con `purchaseReceiptCharges` gõ trên phiếu nhận, §2.5):

| cột                                              | nhãn                   | ghi chú                                                                    |
| ------------------------------------------------ | ---------------------- | -------------------------------------------------------------------------- |
| `chargeType`                                     | Khoản chi              | `transport`, `handling`, `customs`, `importDuty`, `other`                  |
| `description`                                    | Diễn giải              |                                                                            |
| `sourceKind`                                     | Nguồn                  | `invoice` Lấy từ hoá đơn, `manual` Gõ tay                                  |
| `purchaseInvoice`, `purchaseInvoiceItem`         | Hoá đơn                | khi `invoice`                                                              |
| `supplier`, `payeeName`                          | Trả cho                | chưa trả thì `supplier` bắt buộc (TK §3.11.4); trả ngay thì tên tự do được |
| `paymentSource`, `bankAccount`                   | Nguồn tiền             | trống = còn nợ; `cash` hoặc tài khoản ngân hàng (dot-2 §1.3)               |
| `amount`                                         | Số tiền (tiền công ty) | > 0                                                                        |
| `creditAccount`                                  | (ẩn)                   | máy chụp lúc duyệt                                                         |
| `customsDeclarationNo`, `customsDeclarationDate` | Tờ khai                | khi `importDuty`                                                           |

Dòng `landedCostItems` (máy lấy sẵn khi chọn phiếu, không có nút "Get Items"): `receiptType`, `receiptId`, `receiptItemId`, `itemCode`, `receivedQty` (tồn, đã trừ trả), `amountBefore`, `remainingQty`, `manualAmount`, `importDutyAmount`, `charges` (phần chia), `total`, `toStock`, `toIssued`, `rateBefore`, `rateAfter` (đơn vị dòng). `remainingQty` trở xuống chụp lúc duyệt để dựng lại được.

Chỉ mục: `(postingDate, id)`; `landedCostReceipts(receiptId)`; `landedCostCharges(purchaseInvoiceItem)`, `(customsDeclarationNo)`; `landedCostItems(receiptItemId)`.

Vào từ trình đơn ba chấm của phiếu nhận, hoá đơn kiêm nhập kho, hoặc mục "Chi phí mua hàng" (bật tắt được, cần Kho; TK §3.11.7).

### 2.2 Chia và làm tròn

Cơ sở chia (không gồm thuế nhập khẩu): `amount` = tiền hàng quy đổi (`baseNetAmount` phần đạt); `qty` = số quy về **một** đơn vị chung qua bảng quy đổi (không quy được thì khoá nút, TK §3.11.6); `manual` = người dùng gõ từng dòng, tổng phải bằng tổng chi phí trừ thuế nhập khẩu.

```text
phần_i = làm_tròn(chia × cơ_sở_i ÷ Σ cơ_sở)      làm tròn tới đơn vị tiền công ty (đồng)
lệch = chia − Σ phần_i → cộng vào dòng có cơ sở lớn nhất (bằng nhau: dòng đầu)
charges_i + importDuty_i = total_i
toStock_i = làm_tròn(total_i × Q còn ÷ Q nhận);  toIssued_i = total_i − toStock_i
```

Nhờ lấy hiệu, cộng lại đúng từng đồng. ERPNext dồn lệch từ dòng cuối lên (`landed_cost_voucher.py:703-712`). Đơn giá mới hiển thị = (tiền cũ + total) ÷ số, làm tròn chỉ để xem.

**Hàng đã xuất một phần** (TK §3.2, Luật §1): `Q còn` và nơi đặt giá trị lấy đúng bảng `spreadValueChange` dot-2 §4.2 (FIFO theo lớp, lô theo lô, bình quân `min(tồn mọi kho, số nhận)`, cuối kỳ và giá chuẩn dồn vào kỳ). Phần còn: một dòng sổ kho chỉ có giá trị (`postValueAdjustment`). Phần đã xuất: TK đối ứng của phiếu xuất, mặc định 632. Kỳ đã khoá không bị đụng: mọi thứ ghi theo ngày phiếu phân bổ.

Hai phiếu phân bổ cho một dòng cộng dồn vào `rv`; mỗi phiếu tính `Q còn` tại lúc của nó.

### 2.3 Thuế nhập khẩu (TK §3.11.5)

Gõ theo từng mặt hàng ở cột riêng, không chia; Σ cột phải bằng dòng khoản chi `importDuty`. Ghi Có 3333 (`company.importDutyAccount`, `server/accounting/import-purchase.ts`). Chặn: dòng nhận hoặc dòng hoá đơn đã có `importDutyAmount`; phiếu phân bổ đã duyệt khác có cùng `customsDeclarationNo` hoặc đã ghi thuế cho dòng này. Chiều ngược: duyệt hoá đơn `isImport` gắn dòng nhận đã có thuế ở phiếu phân bổ cũng chặn. Thuế GTGT nhập khẩu không vào giá và phiếu này không ghi nó (mục 7).

### 2.4 Cước lấy từ hoá đơn (TK §3.11.4)

Chọn dòng **không theo dõi tồn** của hoá đơn đã duyệt. Lấy được tối đa = tiền dòng chưa thuế quy đổi (cộng thuế không được khấu trừ nếu có) − Σ đã lấy ở phiếu đã duyệt. Khoá hoá đơn (`lockEntries`) rồi mới tính, hai phiếu cùng lấy không vượt (`validate_vendor_invoice_claims`, `landed_cost_voucher.py:492-512`). Có đúng TK mà dòng hoá đơn đã ghi Nợ; không ghi 331 lần hai; hai dòng cùng TK không được gộp mất với dòng Nợ kho.

### 2.5 Chi phí gõ trên phiếu nhận (mẫu `tren-phieu`)

Bảng `purchaseReceiptCharges`, `purchaseReceipts.chargeDistributeBy`. Chỉ `manual`, không có thuế nhập khẩu (hàng nhập làm ở hoá đơn hoặc phiếu phân bổ). Không sinh chứng từ: phần chia cộng thẳng vào `incomingRate` và `valuationRate` của dòng đạt khi duyệt; bút toán Nợ kho / Có 331 (người được trả), 111 hoặc 112. Thủ kho gõ được khoản chi nhưng không thấy giá sau chia (khoản chi **không** thuộc nhóm thông tin "Giá", kết quả chia thì thuộc). Phiếu đã có hoá đơn không chặn chuyện này.

### 2.6 Luật kiểm

| lúc            | mã                              | câu                                                                          |
| -------------- | ------------------------------- | ---------------------------------------------------------------------------- |
| lưu            | `PURCHASING_LC_NO_RECEIPT`      | "Chọn phiếu nhận." (`landed_cost_voucher.py:128-130`)                        |
| lưu            | `PURCHASING_LC_RECEIPT_STATE`   | "{number} chưa xác nhận, đã huỷ, hoặc không nhập kho." (`:132-185`)          |
| lưu            | `PURCHASING_LC_NO_CHARGE`       | "Thêm ít nhất một khoản chi lớn hơn 0."                                      |
| lưu            | `PURCHASING_LC_BASIS_ZERO`      | "Tổng giá trị (số lượng) của hàng bằng 0, chọn cách chia khác." (`:340-357`) |
| lưu            | `PURCHASING_LC_UNITS`           | "Không chia theo số lượng được vì {units} không cộng chung với nhau."        |
| duyệt          | `PURCHASING_LC_MANUAL_TOTAL`    | "Số gõ tay lệch {amount} so với tổng chi phí." (`:373-409`)                  |
| lưu            | `PURCHASING_LC_PAYEE`           | "Chưa trả tiền thì chọn nhà cung cấp được trả."                              |
| duyệt          | `PURCHASING_LC_CLAIMED`         | "Hoá đơn {number} chỉ còn {amount} chưa phân bổ."                            |
| duyệt          | `PURCHASING_LC_DUTY_EXISTS`     | "Thuế nhập khẩu của {item} đã ghi ở {number}."                               |
| duyệt          | `PURCHASING_LC_DUTY_TOTAL`      | "Thuế theo mặt hàng phải bằng {amount}."                                     |
| duyệt          | `PURCHASING_LC_ALL_RETURNED`    | "{item} đã trả hết, không còn gì để chia."                                   |
| huỷ            | `PURCHASING_LC_HAS_RETURN`      | "Không huỷ được: hàng đã trả sau phiếu này ({list})."                        |
| huỷ hoá đơn    | `PURCHASING_PI_COST_ALLOCATED`  | "Không huỷ được: chi phí đã phân bổ ở {list}."                               |
| huỷ phiếu nhận | `PURCHASING_PR_HAS_LANDED_COST` | "Không huỷ được: đã phân bổ chi phí ở {list}."                               |

Huỷ phiếu phân bổ: đảo bút toán và dòng giá trị (`cancel` dòng số 0, dot-2 §4.2), trả lại hạn mức hoá đơn; phiếu xuất sau đó do lệnh tính lại lo. Kỳ đã khoá thì bị chặn như mọi chứng từ.

Trả tiền mặt cho cước từ 5 triệu: cùng cảnh báo dot-2 §4.5.

### 2.7 Bút toán và ví dụ

| chế độ                     | Nợ                                            | Có                                   |
| -------------------------- | --------------------------------------------- | ------------------------------------ |
| thường xuyên (TT99, TT133) | kho `toStock`; 632 / TK phiếu xuất `toIssued` | 331, 111, 112, TK dòng hoá đơn, 3333 |
| TT133 định kỳ              | 611 (thành phẩm 632) toàn bộ                  | như trên                             |
| TT99 định kỳ               | kho toàn bộ                                   | như trên                             |

Luật: giá gốc gồm chi phí mua (Luật §1); không dùng tài khoản trung gian (Luật §12). TT99 cho đưa khoản nhỏ thẳng vào 632: người dùng làm việc đó bằng cách không lập phiếu.

**A. Hàng còn nguyên** (`nhap`): cước 1.600.000 (hoá đơn) + bốc xếp 417.000 (tiền mặt) = 2.017.000. Thép D16 28.025.000, D10 22.400.000 → 1.121.000 và 896.000; giá mới 306.800 và 116.480.
Nợ 152 2.017.000 / Có TK của dòng hoá đơn cước 1.600.000, Có 111 417.000.

**B. Đã xuất một phần** (`hang-da-ban`): cước 1.200.000 + bốc xếp 430.000 = 1.630.000, tiền hàng 81.500.000.

| dòng               | chia      | còn / nhận   | vào kho | đã xuất   |
| ------------------ | --------- | ------------ | ------- | --------- |
| xi măng 48.000.000 | 960.000   | 130/600      | 208.000 | 752.000   |
| cát 21.000.000     | 420.000   | 18/50        | 151.200 | 268.800   |
| gạch 12.500.000    | 250.000   | 3.200/10.000 | 80.000  | 170.000   |
| cộng               | 1.630.000 |              | 439.200 | 1.190.800 |

| Nợ  | số tiền   | Có                                     | số tiền   |
| --- | --------- | -------------------------------------- | --------- |
| 152 | 439.200   | TK dòng hoá đơn (TT99 642, TT133 6422) | 1.200.000 |
| 632 | 1.190.800 | 111                                    | 430.000   |

Nợ 1.630.000 = Có 1.630.000. Định kỳ TT133: Nợ 611 1.630.000.

**C. Nhập khẩu** (`nhap-khau`): thuế 36.610.000 (máy hàn 15.690.000, que hàn 20.920.000), hải quan 1.660.000, cước 3.600.000. Chi phí khác 5.260.000 chia theo 157.800.000 : 105.200.000 → 3.156.000 và 2.104.000. Tổng máy hàn 18.846.000, que hàn 23.024.000; giá mới 4.416.150 và 641.120.

| Nợ  | Có                       | số tiền    |
| --- | ------------------------ | ---------- |
| 156 | 3333                     | 36.610.000 |
| 156 | TK dòng hoá đơn hải quan | 1.660.000  |
| 156 | TK dòng hoá đơn cước     | 3.600.000  |

Nợ = Có = 41.870.000.

## 3. Bảng kê thu mua (TK §3.10, Luật §7)

### 3.1 Trường

`purchaseInvoices` thêm:

| cột              | nhãn                          | kiểu                                           | bắt buộc              | cột mẫu 02/TNDN / 06-VT           |
| ---------------- | ----------------------------- | ---------------------------------------------- | --------------------- | --------------------------------- |
| `purchaseKind`   | Loại                          | `invoice` (mặc định), `buyingList`             | ✓                     |                                   |
| `sellerName`     | (chụp từ NCC)                 | string 255                                     | ✓                     | (2)                               |
| `sellerAddress`  | Địa chỉ người bán             | text                                           | ✓                     | (3); 06-VT C                      |
| `sellerIdNumber` | Số căn cước                   | string 20                                      | ✓                     | (4)                               |
| `sellerPhone`    | Số điện thoại                 | string 32                                      |                       | (5)                               |
| `buyingPlace`    | Nơi thu mua                   | link danh mục mới `buyingPlace` (tên, địa chỉ) | ✓                     | đầu mẫu                           |
| `buyerName`      | Người lập bảng kê / Người mua | string                                         | ✓, mặc định người lập | chữ ký                            |
| `signerName`     | Người ký duyệt                | string                                         |                       | đại diện hoặc người được uỷ quyền |

Dòng: `itemName` (6), `qty`/`uom` (7), `rate` (8), `amount` (9), `lineNote` (10, mới). (1) = `postingDate`. 06-VT thêm: STT, quy cách (mô tả), bộ phận (đơn vị người lập), Quyển số, Số, Nợ, Có (TK ẩn khi Kế toán tắt, ô để trống trên giấy).

`suppliers` thêm `idNumber`, `address`, `phone`, `buyingPlace` (chưa có cột nào trong bốn). Chọn người bán quen thì điền sẵn và ghi "Đã mua n lần, gần nhất d"; người mới gõ tên tạo nhà cung cấp cá nhân khi lưu; sửa thông tin trên bảng kê thì lưu ngược vào danh mục, bảng kê cũ giữ bản chụp. Số căn cước là dữ liệu cá nhân: một nhóm thông tin riêng.

### 3.2 Luật

- Không có dòng thuế, không chọn mẫu thuế, không vào tờ khai (Luật §7 "không được khấu trừ"): `PURCHASING_BL_TAX` "Bảng kê thu mua không có thuế được khấu trừ."
- Không bắt buộc số hoá đơn; không kiểm trùng số; miễn "bắt buộc phiếu nhận, đơn mua". Không lập từ phiếu nhận (TK §3.11 mẫu 13).
- `PURCHASING_BL_SELLER` "Bảng kê cần địa chỉ và số căn cước của người bán."; `PURCHASING_BL_PLACE` "Chọn nơi thu mua."; `PURCHASING_BL_FOREIGN` "Bảng kê thu mua chỉ lập bằng đồng Việt Nam."
- Nhập kho và trả tiền trong cùng lần xác nhận (`updateStock`, "Trả tiền luôn" như dot-2); huỷ đảo cả ba.
- **Cảnh báo tiền mặt** (TK §3.11.9; NĐ 320 Điều 9 khoản 1.b): Σ mọi bảng kê đã duyệt của người bán (trùng `supplier` hoặc `sellerIdNumber`) cùng `postingDate`, cộng phiếu đang lập, ≥ 5.000.000 và nguồn là tiền mặt. Câu chỉ nhắc thuế thu nhập doanh nghiệp; không chặn; lưu `cashWarning`. Dùng chung `cashVatWarning` (dot-2 §4.5) với thông báo khác theo `purchaseKind`.

Bút toán (TT99, TT133 như nhau): Nợ kho (dịch vụ: TK chi phí) / Có 331; trả luôn: Nợ 331 / Có 111 hoặc 112. Định kỳ TT133 Nợ 611. Ví dụ `bang-ke` 4.285.000 (gạo 250 kg × 14.500 = 3.625.000, nếp 30 kg × 22.000 = 660.000): Nợ 156 4.285.000 / Có 331; Nợ 331 / Có 111 4.285.000. Ví dụ tiền mặt: 3.770.000 + 1.740.000 = 5.510.000, cảnh báo, "Vẫn trả tiền mặt" ghi Nợ 331 / Có 111 1.740.000.

### 3.3 In

Hai mẫu mới trong `server/print/templates/` (qua `scripts/print/build-templates.ts`), chữ chép nguyên từ TT20 `tt20-2026.txt` dòng 215-255 và phụ lục 06-VT của đúng thông tư công ty:

- **Từng chứng từ**: 02/TNDN và 06-VT, mục tiêu in loại `document` cho `purchaseInvoice` với điều kiện `purchaseKind='buyingList'` (`whenField`).
- **Gộp 02/TNDN**: mục tiêu loại `report`, lọc tháng và nơi thu mua, từ danh sách hoá đơn. Xếp theo ngày mua; mỗi nơi một bảng và một bảng tổng hợp chung (ghi chú mẫu, `tt20-2026.txt` dòng 254-255). Chỉ chứng từ đã duyệt, chưa huỷ. Quyền `purchasing.reports`. Quá 100 chứng từ chạy nền như in nhiều (`printRuns`).

Đầu mẫu lấy từ trang Công ty (tên, mã số thuế, địa chỉ, điện thoại); tổng bằng số và chữ (`money-words.ts`).

## 4. Báo cáo còn lại (TK §6)

Đợt 2 đã có công nợ phải trả (`/api/purchasing/reports/aging`) và sổ theo nhà cung cấp (`/reports/supplierLedger`); "Hàng mua đang đi đường" là danh sách của dot-2 §4.3. Mọi báo cáo dưới đây: `/api/purchasing/reports/<tên>`, quyền `purchasing.reports`, lọc theo phạm vi xem, đếm có trần, xuất Excel qua việc nền; cột tiền ẩn với người không có quyền giá.

| báo cáo                                                                                                 | cột                                                                                                                                       | bộ lọc                                                         | nguồn                                                                                              | chỉ mục                                                              |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `openOrders` Đơn mua còn thiếu (`purchase_order_analysis`)                                              | đơn, ngày, NCC, mặt hàng, kho, ngày cần, trễ (ngày), đặt, đã nhận, còn nhận, đã lập HĐ, còn lập HĐ, giá trị còn chờ                       | ngày đặt, NCC, mặt hàng, kho, chỉ trễ                          | `purchaseOrderItems` của đơn đã duyệt, chưa đóng, chưa huỷ                                         | `purchaseOrders(status, transactionDate)`; dòng `documentId` (đã có) |
| `openRequests` Yêu cầu còn phải đặt và nhận (`requested_items_to_order_and_receive`)                    | yêu cầu, ngày cần, mục đích, mặt hàng, kho, cần, đã đặt, còn đặt, đã nhận, còn nhận                                                       | ngày, mục đích, mặt hàng, kho                                  | `materialRequestItems`                                                                             | `materialRequests(status, scheduleDate)`                             |
| `unbilledReceipts` Hàng nhận chưa có hoá đơn                                                            | phiếu, ngày, NCC, mặt hàng, số nhận, đã trả, đã lập HĐ, còn lại, giá trị tạm tính, tuổi (ngày)                                            | đến ngày, NCC, kho                                             | dòng phiếu nhận trừ `matchedQty`, trả; tổng phải khớp nhóm `isProvisional` của sổ công nợ          | `purchaseReceipts(progressInvoiced, postingDate)`                    |
| `itemHistory` Lịch sử mua theo mặt hàng (`item_wise_purchase_history`; tab "Hàng mua" của nhà cung cấp) | mặt hàng, mua lần cuối, giá lần cuối (đơn vị tồn), giá 6 tháng (đường nhỏ), thay đổi %, nơi khác rẻ hơn; mở dòng: ngày, chứng từ, số, giá | từ, đến, NCC, mặt hàng, nhóm                                   | dòng hoá đơn đã duyệt (trừ trả); chưa có hoá đơn thì dòng phiếu nhận                               | `(itemCode, documentId)` hai bảng dòng (đã có ở phiếu)               |
| `analysis` Phân tích mua theo kỳ (`purchase_analytics`)                                                 | dòng theo NCC, nhóm NCC, mặt hàng hoặc nhóm hàng; cột theo tháng/quý/năm + tổng                                                           | loại chứng từ (đơn, phiếu, hoá đơn), giá trị hoặc số lượng, kỳ | đầu và dòng chứng từ đã duyệt, hoá đơn trả trừ đi                                                  | `purchaseInvoices(postingDate, supplier)`                            |
| `quotationComparison` So sánh báo giá                                                                   | mặt hàng, NCC, báo giá, số, giá mỗi đơn vị tồn, loại tiền, thấp nhất, hạn giữ giá, ngày giao                                              | từ, đến, mặt hàng, NCC, yêu cầu, gồm hết hạn                   | dot-3 §5                                                                                           | `supplierQuotationItems(itemCode)`                                   |
| Nhật ký mua hàng S03a3-DN / S03a3-DNN                                                                   | ngày ghi sổ, số, ngày chứng từ, diễn giải, Nợ: hàng hoá, nguyên vật liệu, TK khác (số hiệu, số tiền), Có 331; số trang, cộng mang sang    | năm, từ, đến                                                   | dòng sổ cái có Có 331 của mua chịu và mua có trả trước; **không** gồm mua trả tiền ngay (`isPaid`) | chỉ mục sổ cái theo ngày, tài khoản đang có                          |
| Sổ chi tiết thanh toán S31-DN / S12-DNN                                                                 | A-E, thời hạn được chiết khấu, phát sinh Nợ Có, số dư Nợ Có; dư đầu, cộng, dư cuối                                                        | tài khoản 331, NCC, kỳ                                         | sổ công nợ và sổ cái như `supplierLedger`                                                          | đang có                                                              |
| S32-DN / S13-DNN                                                                                        | thêm loại ngoại tệ, tỷ giá, cột ngoại tệ và VND                                                                                           |                                                                | cùng nguồn; làm theo `ngoai-te.md` mục 4                                                           |                                                                      |

Ba sổ chỉ hiện khi Kế toán bật (TK §6); cột lấy theo Luật §9, mẫu in chép nguyên chữ từ phụ lục. S03a3 và S31 là sổ hướng dẫn.

## 5. Migration đợt 4

Cột trả hàng (§1.1); bảng phân bổ chi phí, bảng chi phí trên phiếu nhận, dãy số `PBCP`; cột bảng kê, `suppliers` bốn cột, danh mục `buyingPlace`; chỉ mục báo cáo; mẫu in. Mỗi cái có `down`. Trình đơn và phím bật tắt "Chi phí mua hàng" thêm trong `server/features/manifest.ts`.

## 6. Chưa chắc

- Số chênh của đích danh và giá chuẩn khi trả sau phân bổ suy từ mã `strategy.ts`, chưa chạy thử.
- `spreadValueChange` chưa có mã; ví dụ §2.7 B giả định bình quân di động.
- `invoice-build.ts` có tách được một chứng từ trả thành hai dòng công nợ mà `rebuildPaymentLedger` không lệch hay không: phải thử.

## 7. Cần điều phối quyết

1. **Công ty tự lập hoá đơn trả hàng.** TT91 Điều 10 khoản 5.c.1: người mua lập thì "thực hiện nghĩa vụ thuế theo quy định khi bán hàng" (Luật §8), tức có thể là thuế đầu ra (3331) trên tờ khai; TT99 TK 133 bút toán 3.5 lại ghi Có 133. TK §3.8 chỉ nói chọn được. Đề xuất: sổ ghi Có 1331 như TT99, hỏi kế toán cách kê khai trước khi mở lựa chọn này; chưa rõ thì chỉ lưu lựa chọn, tờ khai để kế toán chỉnh.
2. **Thuế GTGT nhập khẩu khi thuế nhập khẩu đi qua phiếu phân bổ.** Mẫu `nhap-khau` ghi "được khấu trừ nên không vào đây", nhưng tờ khai 01/GTGT chỉ đọc [23a], [24a] từ hoá đơn `isImport` (`nhap-khau.md` mục 5), phiếu phân bổ không ghi Nợ 1331 / Có 33312. Đề xuất: hàng nhập khẩu làm trọn trên hoá đơn `isImport` (đã có); khoản `importDuty` ở phiếu phân bổ chỉ cho lô đã nhận bằng phiếu nhận và không có hoá đơn `isImport`, kèm câu nhắc; hoặc bỏ hẳn khoản này.
3. **Chi phí gõ trên phiếu nhận, trả tiền mặt ngay** ghi Có 111 mà không có phiếu chi (02-TT), sổ quỹ hiện dòng từ phiếu nhận. TK §3.11.4 cho phép. Đề xuất: ghi Có 331 rồi máy lập phiếu chi trong cùng giao dịch.
4. **Cước trả cho người không lập hoá đơn** cũng cần bảng kê 02/TNDN (Luật §7). Đề xuất chỉ nhắc, không tự lập.
5. **Hoá đơn cước đã kết chuyển chi phí ở kỳ trước**: ghi Có 642 ở kỳ sau cho số dư âm trong kỳ đó. TK §3.11.4 yêu cầu Có đúng TK đã ghi Nợ. Đề xuất giữ, và khi Kế toán bật khuyên chọn tài khoản chi phí mua riêng trên dòng hoá đơn.
6. **Trả hàng làm giảm cả "đã lập hoá đơn"** (§1.6) khác ERPNext; đơn đã xong sẽ mở lại và chờ. Người bán không giao bù thì phải đóng đơn. Đề xuất giữ (khớp mẫu "đơn còn thiếu 5 m³").

## 8. Quyết định của điều phối (2026-12-17)

Thắng mọi chỗ khác trong file này.

1. **Công ty tự lập hoá đơn trả hàng.** TT91 Điều 10 khoản 5.c.1 ghi hai bên "thực hiện nghĩa vụ thuế theo quy định khi bán hàng hóa", nên thuế trên hoá đơn này là thuế đầu ra:
   ghi Nợ 331 / Có kho, Có 33311, vào chỉ tiêu thuế đầu ra của tờ khai kỳ lập hoá đơn. Nhờ vậy sổ khớp tờ khai và khớp hoá đơn đã gửi cơ quan thuế. Người bán lập hoá đơn
   điều chỉnh thì vẫn Có 1331 (TT99 TK 133 bút toán 3.5). Số thuế phải nộp như nhau ở cả hai cách. Đây là cách hiểu câu luật, chưa có công văn nói riêng: ghi rõ trong
   tài liệu người dùng và đối chiếu lại khi làm tờ khai.
2. **Thuế nhập khẩu chỉ làm ở hoá đơn nhập khẩu** (`docs/design/nhap-khau.md`), nơi đã có tờ khai, thuế nhập khẩu và thuế GTGT. Bỏ khoản chi `importDuty`, cột thuế nhập khẩu và
   hai trường tờ khai ở phiếu phân bổ. Hàng nhận bằng phiếu nhận rồi mới lập hoá đơn nhập khẩu thì thuế vào giá hàng theo `mua-hang.md` mục 3.2. Phiếu phân bổ
   của lô nhập khẩu chỉ còn phí hải quan, vận chuyển; có dòng nhắc thuế đã nằm ở hoá đơn nào, hoặc chưa có hoá đơn thì nhắc lập.
   Chi phí chia theo tiền hàng trước thuế nhập khẩu.
3. **Trả tiền mặt hoặc chuyển khoản ngay** (trên phiếu nhận và phiếu phân bổ): mỗi dòng được cấp một số phiếu chi lúc xác nhận, theo dãy số của phiếu chi, in được mẫu 02-TT; sổ quỹ
   ghi số đó. Người không có quyền chi tiền chỉ chọn được "Chưa trả".
4. **Cước trả cho người không lập hoá đơn:** nhắc lập bảng kê, không tự lập.
5. **Cước của hoá đơn kỳ trước:** giữ cách ghi Có đúng tài khoản đã ghi Nợ. Số bên Có trong kỳ là đúng vì chi phí được chuyển sang giá hàng.
6. **Trả hàng mở lại đơn:** giữ. Người bán không giao bù thì đóng đơn; màn trả hàng đã xác nhận có sẵn lệnh "Đóng đơn mua" khi đơn chỉ còn thiếu phần vừa trả.
