# Mua hàng đợt 2 — Hoá đơn mua, trả tiền, công nợ phải trả

Đợt này cần ba thứ chưa có trong lõi: dòng sổ kho chỉ có giá trị, dòng công nợ tách khỏi dòng sổ cái, và chứng từ "Ghi hàng đi đường". Hoá đơn mua và phiếu chi vẫn là hai loại đang có (`purchaseInvoice`, `paymentEntry`).

Nguồn: [mua-hang.md](../mua-hang.md) (TK §…); `luat-mua-hang.md`, `erpnext-chay-that.md` trong `storage/ui-workflow/mua-hang/` (Luật §…, CT §…). Đơn và phiếu nhận ở [dot-1-don-va-nhan.md](dot-1-don-va-nhan.md); khi Kế toán tắt ở [dot-0-nen.md](dot-0-nen.md) §2.

## 1. Trường thêm

### 1.1 Hoá đơn mua, đầu phiếu `purchaseInvoices`

| cột                                 | nhãn                    | kiểu                | mặc định | ghi chú                                                                                                        |
| ----------------------------------- | ----------------------- | ------------------- | -------- | -------------------------------------------------------------------------------------------------------------- |
| `updateStock`                       | Nhập kho cùng hoá đơn   | boolean             | false    | ERPNext `update_stock`; chỉ khi Kho bật; miễn luật "bắt buộc phiếu nhận trước" (`purchase_invoice.py:575-576`) |
| `setWarehouse`, `rejectedWarehouse` | Kho nhận, Kho không đạt | link                | đơn mua  | khi `updateStock`                                                                                              |
| `progressReceived`                  | Hàng đã về (%)          | decimal(7,2), index | máy      |                                                                                                                |
| `cashBlocked`                       | (ẩn)                    | boolean             | false    | đã cảnh báo trả tiền mặt                                                                                       |

`billNo`, `billDate` đã có; nhãn "Số hoá đơn", "Ngày hoá đơn".

### 1.2 Dòng `purchaseInvoiceItems`

| cột                                                                                                     | nhãn                       | kiểu                                                                               | ghi chú                                                          |
| ------------------------------------------------------------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `purchaseOrder`, `purchaseOrderItem`                                                                    | Đơn mua, dòng đơn          | string 64                                                                          | index `purchaseOrderItem`                                        |
| `purchaseReceipt`, `purchaseReceiptItem`                                                                | Phiếu nhận, dòng nhận      | string 64                                                                          | index `purchaseReceiptItem`                                      |
| `warehouse`, `batchNo`, `documentQty`, `rejectedQty`, `rejectedReason`, `surplusQty`, `surplusHandling` | như phiếu nhận             |                                                                                    | chỉ khi `updateStock`                                            |
| `missingHandling`                                                                                       | Phần chưa nhận             | `await` chờ giao nốt, `supplierAdjusts` người bán sẽ điều chỉnh, `unknown` chưa rõ | bắt buộc khi số trên hoá đơn > số đã nhận và dòng gắn phiếu nhận |
| `matchedQty`                                                                                            | Số đã khớp hàng            | decimal                                                                            | chụp lúc duyệt                                                   |
| `provisionalAmount`                                                                                     | Giá tạm tính được tất toán | decimal (tiền công ty)                                                             | chụp lúc duyệt                                                   |
| `awaitingQty`                                                                                           | Số hàng chưa về            | decimal, index                                                                     | giảm khi có phiếu nhận                                           |
| `onHandQty`                                                                                             | Số còn tồn lúc ghi chênh   | decimal                                                                            | chụp lúc duyệt                                                   |

Các cột "chụp lúc duyệt" để `build` cho cùng kết quả khi dựng lại sổ (`rebuildPaymentLedger`, `repostVoucher` gọi lại `build`).

### 1.3 Phiếu chi `paymentEntry`

Các trường cần đã có (`payment-fields.ts`): `bankAccount`, `modeOfPayment`, `chequeNo` (nhãn "Số giao dịch"), `chequeDate` ("Ngày giao dịch"), bảng tham chiếu và khấu trừ. Thêm:

| cột                | nhãn                  | kiểu                                           | ghi chú                               |
| ------------------ | --------------------- | ---------------------------------------------- | ------------------------------------- |
| `paymentSource`    | Nguồn tiền            | `cash` hoặc id tài khoản ngân hàng của công ty | suy ra `paidFrom`, `modeOfPayment`    |
| `purchaseDiscount` | Chiết khấu được hưởng | decimal                                        | máy sinh một dòng khấu trừ vào TK 515 |
| `cashWarning`      | (ẩn)                  | boolean                                        | ghi lại cảnh báo đã hiện              |

Công ty thêm `purchaseDiscountAccount` (mặc định 515). `defaultDiscountAccount` hiện là 635, dùng cho chiết khấu cho khách, không dùng ở đây.

### 1.4 Màn hình khi Kế toán tắt

Phiếu chi chỉ hiện: nhà cung cấp, ngày, nguồn tiền, số tiền, số và ngày giao dịch (khi qua ngân hàng), danh sách hoá đơn và số trả, chiết khấu, ghi chú. Server điền `paymentType='pay'`, `partyType='supplier'`, `paidTo` = TK phải trả của hoá đơn, `paidFrom` theo nguồn tiền. Hoá đơn ẩn các trường ở đợt 0 §2.5; `missingHandling` và `updateStock` vẫn hiện.

## 2. Sổ công nợ tách khỏi sổ cái

Hiện `paymentLedgerRows` (`posting.ts:~1598`) sinh dòng công nợ từ đúng các dòng sổ cái trên TK phải trả. TK §3.1 và §3.3 cần hai bên khác nhau. Thêm vào `PostingLine` (`posting-types.ts`):

- `only?: 'gl' | 'subledger'`.
- `post` và `rebuildPaymentLedger`: `insertGl` bỏ dòng `subledger`; `paymentLedgerRows` và `advanceLedgerRows` bỏ dòng `gl`; kiểm cân Nợ Có bỏ dòng `subledger`; không gộp dòng (`mergeSimilar`) giữa các giá trị `only` khác nhau.
- Cột mới: `gl_entries.outside_subledger` (dòng `gl`), `payment_ledger_entries.outside_gl` (dòng `subledger`), đều boolean default false. `reverse` chép hai cột sang dòng đảo.

Đối chiếu cho từng người bán, tại ngày D:

```text
chưa vào sổ(D) = Σ công nợ outside_gl ≤ D − Σ sổ cái 331 outside_subledger ≤ D   (dư Có dương)
dư Có 331(D)  = Σ sổ công nợ ≤ D − chưa vào sổ(D)
```

"Chưa vào sổ" bằng 0 vào ngày cuối tháng sau khi việc nền §4.3 chạy.

Ba nhóm trên màn công nợ phải trả (`purchasing/reports/aging`):

| nhóm                      | lấy từ sổ công nợ                                              | hạn                   |
| ------------------------- | -------------------------------------------------------------- | --------------------- |
| Nợ theo hoá đơn           | `against_voucher_type` = `purchaseInvoice` hoặc `journalEntry` | `due_date`, chia tuổi |
| Hàng nhận chưa có hoá đơn | `against_voucher_type` = `purchaseReceipt`                     | không                 |
| Đã trả trước              | phần chưa gắn của `paymentEntry`                               | không                 |

Dòng phiếu nhận (`is_provisional`, đợt 1) không được đưa vào gợi ý trả, đối trừ (`reconciliation.ts`) hay phiếu chi (`PAYMENT_REFERENCE_TYPES` không có `purchaseReceipt`). `server/accounting/reports/aging.ts` phải tách nhóm này khỏi các cột tuổi nợ.

## 3. Luật kiểm của hoá đơn gắn đơn, phiếu nhận

| mã                                   | câu                                                                                                              |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `PURCHASING_PI_PR_REQUIRED`          | "{item}: phải nhận hàng trước khi nhập hoá đơn." (`purchase_invoice.py:575-576`; miễn khi nhập kho cùng hoá đơn) |
| `PURCHASING_PI_PO_REQUIRED`          | "{item}: phải lập đơn mua trước." (`:554`)                                                                       |
| `PURCHASING_PI_OVER_ORDER`           | "{item}: hoá đơn vượt số còn lại của đơn ({remaining})." (`status_updater.py:918-982`, theo số lượng, TK §3.5)   |
| `PURCHASING_PI_RECEIPT_SUPPLIER`     | "Phiếu nhận {number} là của nhà cung cấp khác."                                                                  |
| `PURCHASING_PI_RECEIPT_NOT_APPROVED` | "Phiếu nhận {number} chưa duyệt."                                                                                |
| `PURCHASING_PI_MISSING_HANDLING`     | "{item}: hoá đơn nhiều hơn hàng đã nhận {qty}. Chọn cách xử lý."                                                 |
| `PURCHASING_PI_CURRENCY`             | "Loại tiền phải giống phiếu nhận."                                                                               |
| `PURCHASING_PI_RATE_DIFFERS`         | "{item}: giá khác giá trên đơn." (cảnh báo hoặc chặn theo thiết lập, `:492-518`)                                 |
| `ACCOUNTING_PI_BILL_NO_DUPLICATE`    | đã có (`invoice-rules.ts:1520-1550`)                                                                             |
| `PURCHASING_PI_RECEIVED_LATER`       | "Không huỷ được: đã nhận hàng theo hoá đơn này ({list})."                                                        |

Dùng `room` với `remaining: 'counted'` và khoá nguồn như đợt 1 §2.4.

## 4. Thuật toán

### 4.1 Hoá đơn cho hàng đã nhận (TK §3.1)

Hàm mới `server/purchasing/matching.ts:matchInvoice(tx, invoiceId)`, gọi ở `useInvoicePostingHooks.beforePost` (`invoice-build.ts:335`), sau khi khoá các phiếu nhận.

1. Với mỗi dòng có `purchaseReceiptItem`: `conLai` = số đạt của dòng nhận − Σ `matchedQty` của hoá đơn đã duyệt; `matchedQty = min(số dòng hoá đơn, conLai)`.
2. `provisionalAmount` = `baseNetAmount` của dòng nhận × `matchedQty` ÷ số đạt. Hoá đơn khớp hết phần còn lại thì lấy đúng số còn lại (không lệch làm tròn).
3. `chenh` = tiền hàng hoá đơn của phần khớp − `provisionalAmount`.
4. `buildInvoiceLines` sinh cho phần khớp:

| dòng    | loại               | TK, số                                                                        |
| ------- | ------------------ | ----------------------------------------------------------------------------- |
| sổ cái  | `only:'gl'`        | Có 331 = thuế + `chenh` (âm thì Nợ); Nợ 133 = thuế; phần `chenh` theo §4.2    |
| công nợ | `only:'subledger'` | tất toán phiếu nhận: −`provisionalAmount` (`againstVoucher` = phiếu nhận)     |
| công nợ | `only:'subledger'` | mở nợ hoá đơn: `provisionalAmount` + `chenh` + thuế, có `dueDate` và lịch trả |

5. Duyệt xong ghi `invoicedQty` lên dòng nhận và dòng đơn, `settle`.

Huỷ hoá đơn: `reverse` và đảo dòng sổ kho giá trị; khoản tạm tính tự mở lại.

Ngoại tệ: hoá đơn gắn phiếu nhận lấy tỷ giá của phiếu nhận (nhiều phiếu thì tỷ giá bình quân theo tiền), nên chuyển từ tạm tính sang hoá đơn không sinh chênh lệch tỷ giá. Chênh lệch chỉ sinh khi trả tiền (515/635, đã có ở `payment-rules.ts`). Căn cứ: nợ ghi theo tỷ giá ngày giao dịch là ngày nhận hàng (Luật §5, VAS10 đoạn 08).

Nhập kho cùng hoá đơn (`updateStock`): `afterPost` gọi `stock.post` với các dòng như đợt 1 §5.1, `voucherType='purchaseInvoice'`; TK chi phí của dòng là TK kho (kiểm kê định kỳ TT133: 611 hoặc 632). Không qua khoản tạm tính. `afterCancel` gọi `stock.cancel`. Thêm `purchaseInvoice` vào `isPurchaseReceipt` khi phiếu có `updateStock`.

### 4.2 Giá trị hàng đổi sau khi đã nhập (TK §3.2)

Dùng cho chênh giá hoá đơn (đợt 2), giảm giá sau mua, chi phí mua về muộn (đợt sau). Căn cứ chia: Luật §1 (TT99 TK 156 bút toán 3.3; TT133 Điều 22 khoản 6).

```text
spreadValueChange(tx, { receiptSle, amount, postingDatetime, voucher, detailNo })
  → { adjustments: [{warehouse, batchNo, amount}], issued: [{account, amount}] }
```

Mọi số "còn tồn" lấy **tại thời điểm ghi của chứng từ làm thay đổi**. Phiếu xuất sau thời điểm đó tự được định giá lại bởi hàng đợi tính lại (`enqueueRepost`), không tính vào phần đã xuất, tránh ghi hai lần.

| phương pháp (`stock/methods.ts`) | số còn tồn Q                                                                          | dòng giá trị đặt ở                                      | phần đã xuất vào                                              |
| -------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------- |
| FIFO                             | lần theo lớp: đọc lại sổ kho của mặt hàng, gắn nguồn cho từng lớp, theo cả chuyển kho | các kho còn giữ lớp đó                                  | TK đối ứng của từng phiếu đã tiêu lớp; phiếu không có thì 632 |
| Đích danh                        | min(tồn lô ở mọi kho, số đã nhận)                                                     | kho giữ lô; sửa `batches.unitCost`                      | TK của phiếu xuất lô, mặc định 632                            |
| Bình quân di động                | min(tồn mọi kho, số đã nhận)                                                          | chia theo tồn từng kho                                  | 632                                                           |
| Giá bán lẻ                       | như bình quân di động                                                                 | như trên                                                | 632                                                           |
| Bình quân cuối kỳ                | không chia                                                                            | một dòng ở kho đã nhận, tính vào giá trị nhập của tháng | kỳ tính giá tự chia                                           |
| Giá hạch toán                    | không chia                                                                            | như bình quân cuối kỳ                                   | hệ số cuối kỳ tự chia                                         |
| Giá chuẩn                        | không chia                                                                            | như bình quân cuối kỳ                                   | hệ số cuối kỳ tự chia                                         |

`phanTon = làm tròn(amount × Q ÷ số đã nhận)`, `phanXuat = amount − phanTon`. Nếu giảm giá làm giá trị kho âm thì phần vượt đưa vào `phanXuat`. Ba phương pháp cuối: nếu tồn đầu kỳ + nhập trong tháng của chứng từ bằng 0 thì toàn bộ vào 632 (`planItem` từ chối kỳ không có số lượng).

Công ty kiểm kê định kỳ không chia: toàn bộ chênh vào 611 (TT133, thành phẩm 632) hoặc TK kho (TT99); giá vốn xuất tính ở cuối kỳ.

Bút toán: Nợ TK kho `phanTon`, Nợ TK xuất `phanXuat` (giảm giá thì đảo bên), đối ứng vào dòng 331 ở §4.1.

Việc phải viết trong `server/stock/`:

- Cột mới `stock_ledger_entries.value_adjustment`; `StockLedgerService.postValueAdjustment(tx, voucher)` (`post` hiện từ chối `actualQty = 0`, mã `ACCOUNTING_STOCK_QTY_ZERO`).
- `strategy.ts`: dòng điều chỉnh cho giá trị mới = giá trị trước + điều chỉnh, đơn giá = giá trị ÷ số lượng. FIFO cộng vào đơn giá của lớp đã lần ra.
- `repost.ts` đọc lại cột này; `period.ts:planItem` cộng nó vào `receiptValue` (hiện chỉ cộng `actualQty × incomingRate`).
- `cancel` đảo được dòng số lượng 0.
- `trace.ts` mới: lần lớp FIFO.

Kỳ đã đóng: phiếu nhận không bị đụng; mọi bút toán ghi ngày hoá đơn. Ngày hoá đơn rơi vào kỳ đã khoá thì bị chặn như mọi chứng từ (`assertOpen`, kỳ kế toán).

### 4.3 Hoá đơn về trước hàng (TK §3.3, Luật §3)

Lúc duyệt hoá đơn, dòng hàng theo dõi tồn, không `updateStock`, phần chưa khớp phiếu nhận (không gắn phiếu, hoặc `missingHandling='await'`):

1. `awaitingQty` = phần đó.
2. Chỉ sinh dòng công nợ `only:'subledger'` = tiền hàng + thuế của phần đó (thuế theo `itemWiseTaxDetails`), có hạn trả. Không sổ cái.
3. Dòng dịch vụ, và mọi dòng khi Kho tắt: ghi sổ ngay như hiện nay.

**Hàng về** (phiếu nhận lập từ dòng hoá đơn; giá và tỷ giá lấy của hoá đơn, khoá):

| lúc nhận                                                    | bút toán của phiếu nhận (`only:'gl'` ở dòng 331)                            | sổ công nợ |
| ----------------------------------------------------------- | --------------------------------------------------------------------------- | ---------- |
| chưa có chứng từ đi đường cho phần này                      | Nợ kho, Nợ 133 / Có 331, ngày nhận                                          | không thêm |
| đã ghi 151 ở kỳ trước                                       | Nợ kho / Có 151                                                             | không      |
| đã ghi 151 nhưng ngày nhận nằm trong đúng kỳ đó (nhập muộn) | huỷ chứng từ đi đường của hoá đơn, ghi như dòng đầu, lập lại phần còn thiếu | không      |

Ngày nhận trước ngày hoá đơn: dòng Nợ 133 và phần 331 tương ứng lấy `postingDate` của hoá đơn, phần kho lấy ngày nhận. Kiểm kê định kỳ TT133: thay "kho" bằng 611 (thành phẩm 632).

**Chứng từ "Ghi hàng đi đường"** (`goodsInTransitEntry`, số `HDD-{YYYY}-{#####}`, máy lập, không tạo tay): đầu phiếu `purchaseInvoice`, `periodEnd`, `postingDate = periodEnd`; dòng: dòng hoá đơn, số lượng, tiền, thuế. Bút toán: Nợ 151, Nợ 133 / Có 331 (`only:'gl'`, đối tượng nhà cung cấp, `againstVoucher` = hoá đơn). Unique `(purchase_invoice, period_end)` khi chưa huỷ.

**Việc nền** `purchasing.goodsInTransit`, chạy 00:30 hằng ngày (không nằm trong `accounting.jobs` để vẫn chạy khi Kế toán tắt):

```text
với mỗi hoá đơn đã duyệt có awaitingQty > 0 và ngày ghi sổ ≤ cuối tháng gần nhất đã qua:
  trong một giao dịch: khoá hoá đơn (lockEntries); đọc lại awaitingQty;
  phần chưa có chứng từ đi đường → lập và duyệt goodsInTransitEntry ngày cuối tháng đó
  kỳ đã khoá → báo người giữ purchasing.settings, không tự đổi ngày
```

Chạy lại hoặc chạy song song không ghi hai lần nhờ khoá và unique. Duyệt một hoá đơn có ngày thuộc tháng đã qua thì lập chứng từ ngay, không đợi việc nền. Huỷ hoá đơn huỷ luôn chứng từ đi đường; đã có phiếu nhận thì chặn huỷ hoá đơn.

Danh sách "Hàng mua đang đi đường": các dòng hoá đơn đã duyệt có `awaitingQty > 0`, kèm cờ đã ghi 151.

Tờ khai thuế (`reports/vat-return.ts`) đọc theo ngày hoá đơn. Sổ 133 khớp tờ khai vào cuối tháng vì thuế của phần chưa về được ghi muộn nhất là ngày cuối tháng đó.

### 4.4 Nhận khác hoá đơn (TK §3.4)

| `missingHandling` | sổ cái phần thiếu                    | công nợ          | sau đó                                                                |
| ----------------- | ------------------------------------ | ---------------- | --------------------------------------------------------------------- |
| `await`           | không (§4.3)                         | đủ theo hoá đơn  | phiếu nhận, hoặc 151 cuối tháng                                       |
| `supplierAdjusts` | không                                | chỉ phần đã nhận | hoá đơn điều chỉnh của người bán gắn vào dòng này và **không ghi gì** |
| `unknown`         | Nợ 1381 (tiền hàng), Nợ 133 / Có 331 | đủ               | xử lý 1381 bằng phiếu kế toán (Kế toán tắt: xem mục 8)                |

Nguồn: Luật §4 (TK 1381; TT99 TK 151 bút toán 3.d).

Hàng thừa `hold`: trả lại bằng phiếu xuất từ kho không đạt, giá trị 0. `unknown`: 3381 (đợt 1 §5.2).

In 03-VT từ phiếu nhận có `rejectedQty`, `surplusQty` hoặc số đạt khác số chứng từ: mẫu in mới theo `.agents/rules/print.md`.

### 4.5 Trả tiền nhà cung cấp (TK §3.7)

**Lấy dữ liệu** `GET /api/purchasing/pay/open?supplier=`:

1. hoá đơn đã duyệt còn nợ (`outstandingAmount > 0`, không tạm giữ), xếp theo `dueDate`;
2. đơn mua đã duyệt còn trả trước được: `tổng − advancePaid > 0`, chưa đóng, chưa đủ hoá đơn;
3. khoản đã trả trước chưa gắn: `advanceEntries` (`payments.ts:119`);
4. gợi ý: tích các hoá đơn đã tới hạn, rải số tiền theo thứ tự hạn.

**Trả** `POST /api/purchasing/pay`, có `Idempotency-Key`: tạo `paymentEntry` qua `DocumentService.create` rồi duyệt trong cùng giao dịch; `checkPayment` (`payment-rules.ts:605`) điền tài khoản, khoá hoá đơn, kiểm số còn nợ. Trả một phần, trả nhiều hoá đơn là nhiều dòng tham chiếu. Chiết khấu: phân bổ = tiền trả + chiết khấu, thêm dòng khấu trừ vào 515 (Luật §5, TT99 TK 331 bút toán 3.6).

**Trả trước theo đơn**: tham chiếu `purchaseOrder`. Đăng ký bộ đọc đơn mua vào `ctx.references()` (đang trả lỗi `REFERENCE_UNAVAILABLE`, `payment-rules.ts` `readReference`), trả `{ kind:'order', approved, party, total, advancePaid, closed, fullyBilled }`. Đơn tạm giữ vẫn nhận trả trước (CT §8). Bút toán Nợ 331 / Có 111 hoặc 112.

**Trên hoá đơn mới**: hiện các khoản trả trước, đơn nguồn trước; người dùng đề nghị trừ hoặc bật `allocateAdvancesAutomatically` (`takeAdvances`, `payments.ts:459`). Trừ trả trước chỉ chuyển dòng công nợ, không bút toán.

**Cảnh báo tiền mặt** `cashVatWarning(tx, supplier, invoices)`, khi nguồn là tiền mặt: có hoá đơn có tổng đã gồm thuế ≥ 5.000.000, hoặc tổng các hoá đơn đã duyệt cùng ngày hoá đơn của người bán ≥ 5.000.000 (Luật §5: NĐ 181 Điều 26 khoản 3). Câu: "Trả tiền mặt từ 5 triệu đồng: thuế GTGT không được khấu trừ và khoản chi không được tính khi tính thuế thu nhập doanh nghiệp. Vẫn ghi?" Không chặn.

**Tài khoản ngân hàng**: hàm mới `ensureBankLedger(tx, bankAccountId)` mở TK con dưới `company.defaultBankAccount` (112 TT99, 1121 TT133) rồi gán `bankAccounts.companyAccount` (`banking.ts:240-275`: không nhóm, không dùng chung). Chỗ vướng ở mục 8.

**Ngoại tệ**: dùng phần đã có: tỷ giá ghi sổ của hoá đơn, chênh lệch vào 515/635, tiền trả trước giữ tỷ giá lúc trả (`advance-rate.ts`). Đánh giá lại cuối kỳ (`exchangeRateRevaluation`) là việc của Kế toán, gồm cả khoản tạm tính. Nguồn: Luật §5 (TT99 TK 413 khoản 1.4.2 đến 1.4.4; TT133 Điều 39 khoản 4).

## 5. Công nợ nằm ở đâu qua từng bước

| chứng từ                | sổ cái 331                  | sổ công nợ               |
| ----------------------- | --------------------------- | ------------------------ |
| phiếu nhận từ đơn       | Có tạm tính                 | + phiếu nhận             |
| hoá đơn cho phiếu đó    | Có thuế + chênh             | − phiếu nhận, + hoá đơn  |
| hoá đơn chưa có hàng    | không                       | + hoá đơn (`outside_gl`) |
| phiếu nhận theo hoá đơn | Có đủ (`outside_subledger`) | không                    |
| chứng từ đi đường       | Có đủ (`outside_subledger`) | không                    |
| trả trước               | Nợ                          | − phiếu chi (chưa gắn)   |
| trả hoá đơn             | Nợ                          | − hoá đơn                |

## 6. Ví dụ số

TT99, kê khai thường xuyên, bình quân di động, thuế 10%. Số dư sau mỗi bước: 331 ghi dư Có; "CN" là tổng sổ công nợ. Số tính bằng đồng.

### 6.1 Giá hoá đơn cao hơn

| bước                           | bút toán (Nợ / Có)               | 331    | 133   | 156    | 151 | CN               | Nợ=Có  |
| ------------------------------ | -------------------------------- | ------ | ----- | ------ | --- | ---------------- | ------ |
| Nhận 10 × 1.000                | 156 10.000 / 331 10.000          | 10.000 | 0     | 10.000 | 0   | 10.000 (phiếu)   | 10.000 |
| Hoá đơn 10 × 1.100, thuế 1.100 | 133 1.100, 156 1.000 / 331 2.100 | 12.100 | 1.100 | 11.000 | 0   | 12.100 (hoá đơn) | 2.100  |

### 6.2 Giá hoá đơn thấp hơn

| bước                       | bút toán                     | 331    | 133 | 156    | 151 | CN     | Nợ=Có  |
| -------------------------- | ---------------------------- | ------ | --- | ------ | --- | ------ | ------ |
| Nhận 10 × 1.000            | 156 10.000 / 331 10.000      | 10.000 | 0   | 10.000 | 0   | 10.000 | 10.000 |
| Hoá đơn 10 × 900, thuế 900 | 133 900, 331 100 / 156 1.000 | 9.900  | 900 | 9.000  | 0   | 9.900  | 1.000  |

### 6.3 Một nửa đã xuất

| bước              | bút toán                                | 331    | 133   | 156    | 151 | 632   | Nợ=Có  |
| ----------------- | --------------------------------------- | ------ | ----- | ------ | --- | ----- | ------ |
| Nhận 10 × 1.000   | 156 10.000 / 331 10.000                 | 10.000 | 0     | 10.000 | 0   | 0     | 10.000 |
| Xuất 5            | 632 5.000 / 156 5.000                   | 10.000 | 0     | 5.000  | 0   | 5.000 | 5.000  |
| Hoá đơn giá 1.100 | 133 1.100, 156 500, 632 500 / 331 2.100 | 12.100 | 1.100 | 5.500  | 0   | 5.500 | 2.100  |

Tồn 5 cái giá 1.100.

### 6.4 Tháng nhận hàng đã đóng

Nhận 10 ngày 10/10, xuất 5 ngày 20/10, đóng tháng 10. Hoá đơn giá 1.100 ngày 05/12. Bút toán đúng như bước cuối của 6.3 nhưng ghi ngày 05/12; dòng giá trị sổ kho (+500, số lượng 0) ngày 05/12. Tháng 10 giữ 156 = 5.000, 331 = 10.000, 632 = 5.000. Sau 05/12: 331 12.100, 133 1.100, 156 5.500, 151 0, 632 5.500. Nợ = Có = 2.100. Nếu trong tháng 11 đã xuất thêm 2 cái thì tại 05/12 còn 3: 156 nhận 300, 632 nhận 700.

### 6.5 Hoá đơn trước hàng, cùng tháng

| bước                                  | bút toán                           | 331    | 133   | 156    | 151 | CN     | chưa vào sổ |
| ------------------------------------- | ---------------------------------- | ------ | ----- | ------ | --- | ------ | ----------- |
| Hoá đơn 01/12: 10 × 1.000, thuế 1.000 | không                              | 0      | 0     | 0      | 0   | 11.000 | 11.000      |
| Nhận 15/12                            | 156 10.000, 133 1.000 / 331 11.000 | 11.000 | 1.000 | 10.000 | 0   | 11.000 | 0           |

Nợ = Có = 11.000.

### 6.6 Hoá đơn trước hàng, qua tháng

| bước                 | bút toán                           | 331    | 133   | 156    | 151    | CN     | chưa vào sổ |
| -------------------- | ---------------------------------- | ------ | ----- | ------ | ------ | ------ | ----------- |
| Hoá đơn 20/11        | không                              | 0      | 0     | 0      | 0      | 11.000 | 11.000      |
| Việc nền, ngày 30/11 | 151 10.000, 133 1.000 / 331 11.000 | 11.000 | 1.000 | 0      | 10.000 | 11.000 | 0           |
| Nhận 05/12           | 156 10.000 / 151 10.000            | 11.000 | 1.000 | 10.000 | 0      | 11.000 | 0           |

### 6.7 Hoá đơn 100, nhận 95

Đơn 100 × 1.000; hoá đơn 100.000 + thuế 10.000. Sau phiếu nhận 95: Nợ 156 95.000 / Có 331 95.000.

| cách                     | bút toán của hoá đơn                | 331     | 133    | 156     | 151   | 1381  | CN      | Nợ=Có  |
| ------------------------ | ----------------------------------- | ------- | ------ | ------- | ----- | ----- | ------- | ------ |
| chờ giao nốt             | 133 9.500 / 331 9.500               | 104.500 | 9.500  | 95.000  | 0     | 0     | 110.000 | 9.500  |
| … rồi nhận 5             | 156 5.000, 133 500 / 331 5.500      | 110.000 | 10.000 | 100.000 | 0     | 0     | 110.000 | 5.500  |
| … hoặc hết tháng chưa về | 151 5.000, 133 500 / 331 5.500      | 110.000 | 10.000 | 95.000  | 5.000 | 0     | 110.000 | 5.500  |
| người bán sẽ điều chỉnh  | 133 9.500 / 331 9.500               | 104.500 | 9.500  | 95.000  | 0     | 0     | 104.500 | 9.500  |
| chưa rõ nguyên nhân      | 133 10.000, 1381 5.000 / 331 15.000 | 110.000 | 10.000 | 95.000  | 0     | 5.000 | 110.000 | 15.000 |

### 6.8 Mua đầy đủ, nối đợt 1 §6.1 (CT §1)

Đã có: 156 = 331 = 19.500.000.

| bước                                             | bút toán                              | 331        | 133       | 156        | 151 | CN         | Nợ=Có      |
| ------------------------------------------------ | ------------------------------------- | ---------- | --------- | ---------- | --- | ---------- | ---------- |
| Hoá đơn 22.000.000, XIMANG thiếu 5 chọn chờ giao | 133 1.950.000 / 331 1.950.000         | 21.450.000 | 1.950.000 | 19.500.000 | 0   | 22.000.000 | 1.950.000  |
| Nhận 5 XIMANG                                    | 156 500.000, 133 50.000 / 331 550.000 | 22.000.000 | 2.000.000 | 20.000.000 | 0   | 22.000.000 | 550.000    |
| Trả 13.200.000 qua ngân hàng                     | 331 13.200.000 / 112 13.200.000       | 8.800.000  | 2.000.000 | 20.000.000 | 0   | 8.800.000  | 13.200.000 |
| Trả 8.800.000                                    | 331 8.800.000 / 112 8.800.000         | 0          | 2.000.000 | 20.000.000 | 0   | 0          | 8.800.000  |

ERPNext chạy cùng kịch bản còn treo 500.000 ở tài khoản trung gian; ở đây không còn gì treo.

### 6.9 Trả trước rồi trừ (CT §2)

Đơn 1.000 × 1.000, tổng 1.100.000.

| bước                   | bút toán                      | 331      | 133     | 156       | 151 | CN                       | Nợ=Có     |
| ---------------------- | ----------------------------- | -------- | ------- | --------- | --- | ------------------------ | --------- |
| Trả trước 300.000      | 331 300.000 / 112 300.000     | −300.000 | 0       | 0         | 0   | −300.000                 | 300.000   |
| Nhận đủ                | 156 1.000.000 / 331 1.000.000 | 700.000  | 0       | 1.000.000 | 0   | 700.000                  | 1.000.000 |
| Hoá đơn, trừ trả trước | 133 100.000 / 331 100.000     | 800.000  | 100.000 | 1.000.000 | 0   | 800.000 (hoá đơn còn nợ) | 100.000   |
| Trả 800.000            | 331 800.000 / 112 800.000     | 0        | 100.000 | 1.000.000 | 0   | 0                        | 800.000   |

Với ngân hàng, số trong cột "112" là TK con của tài khoản ngân hàng đã chọn. Trả tiền mặt thì Có 111 (TT133: 1111).

## 7. Migration của đợt 2

| tên                                      | làm gì                                                               |
| ---------------------------------------- | -------------------------------------------------------------------- |
| `202612180100_purchase_invoice_matching` | cột §1.1, §1.2 và chỉ mục                                            |
| `202612180200_subledger_split`           | `gl_entries.outside_subledger`, `payment_ledger_entries.outside_gl`  |
| `202612180300_stock_value_adjustment`    | `stock_ledger_entries.value_adjustment`                              |
| `202612180400_goods_in_transit`          | bảng chứng từ đi đường, dãy số, unique                               |
| `202612180500_payment_purchasing`        | cột §1.3, `purchaseDiscountAccount` điền 515 cho công ty đã nạp biểu |

## 8. Cần điều phối quyết

1. **TT99 không có TK 1121.** Biểu TT99 chỉ có 112, là tài khoản lá loại Bank (`server/accounting/charts/vn_tt99_2025.json`). TK §3.7 nói mở con của 1121. Mở con dưới 112 buộc đổi 112 thành nhóm, không được khi 112 đã có bút toán, và `defaultBankAccount` đang trỏ vào 112. Đề xuất: 112 chưa có bút toán thì đổi thành nhóm, mở con 11201, 11202…; đã có thì tài khoản ngân hàng đầu tiên dùng chính 112, và chỉ công ty có một tài khoản mới chạy được cho tới khi kế toán chuyển số dư.
2. **Sổ công nợ lệch 331 giữa tháng.** TK §3.3 (nợ hiện ngay) và Luật §3 (trong kỳ chưa ghi sổ) buộc lệch. TK §3.1 "cộng lại bằng số dư 331" và nghiệm thu §8 chỉ đúng khi cộng thêm cột "chưa vào sổ", hoặc đúng vào cuối tháng. Đề xuất màn công nợ hiện thêm dòng "Trong đó hàng đang đi đường chưa vào sổ".
3. **"Người bán sẽ điều chỉnh hoá đơn" và tờ khai thuế.** Sổ 133 chỉ ghi phần đã nhận, còn `vat-return.ts` đọc cả hoá đơn. Đề xuất tờ khai lấy thuế đã ghi sổ của hoá đơn này. Người bán cuối cùng giao bù thay vì điều chỉnh thì người dùng đổi dòng sang "chờ giao nốt" (cần một lệnh đổi sau duyệt).
4. **Thuế của phần thiếu chưa rõ nguyên nhân.** Ở trên ghi đủ vào 133 theo hoá đơn. Luật đã thu thập không nói thuế của hàng không về có được khấu trừ không.
5. **Trả tiền mặt từ 5 triệu.** Luật bỏ quyền khấu trừ (Luật §5), TK §3.7 chỉ cảnh báo, nên 133 và tờ khai vẫn tính khấu trừ. Đề xuất sau cảnh báo cho đánh dấu thuế của hoá đơn là không được khấu trừ (`vatDeductible` đã có ở dòng thuế); tự chuyển 133 vào chi phí để kế toán làm.
6. **Tỷ giá hoá đơn gắn phiếu nhận** lấy tỷ giá phiếu nhận (§4.1). TK không nói.
7. **Xử lý số dư 1381, 3381 khi Kế toán tắt**: người dùng Mua hàng không có màn hình nào để tất toán. Đề xuất ẩn hai lựa chọn "chưa rõ" khi Kế toán tắt.
8. **Lần lớp FIFO** (§4.2) phải đọc lại toàn bộ sổ kho của mặt hàng; mặt hàng nhiều dòng sẽ chậm lúc duyệt hoá đơn. Phương án nhanh hơn là lấy tồn ở kho nhận trừ số nhập sau, kém chính xác khi có chuyển kho.

## Quyết định của điều phối (2026-12-16)

Thắng mọi chỗ khác trong file này.

1. **Tài khoản ngân hàng không tự mở tài khoản con.** Bỏ `ensureBankLedger`. `companyAccount` được để trống; trống thì dùng `defaultBankAccount`. Luật "không
   dùng chung" chỉ áp cho `companyAccount` đã khai. Dòng sổ cái của tiền gửi giữ `bankAccount` của phiếu chi để sổ tiền gửi lọc theo từng tài
   khoản ngân hàng. Không đụng cấu trúc TK 112 của TT99.
2. **Phần chưa vào sổ giữa tháng**: hiện dòng "Trong đó hàng đang đi đường chưa vào sổ" khi bật Kế toán. Tắt Kế toán thì không hiện.
3. **"Người bán sẽ điều chỉnh"**: ghi **đủ thuế** theo hoá đơn. Ví dụ §6.7: Nợ 133 10.000 / Có 331 10.000, dư 331 là 105.000, sổ công nợ 105.000. Hoá đơn điều
   chỉnh ghi Nợ 331 500 / Có 133 500 ở kỳ nhận được nó. Nhờ vậy sổ 133 và tờ khai luôn khớp (luật mục 8, TT91 Điều 10 khoản 6.d). Có lệnh đổi sang "chờ
   giao nốt" khi người bán giao bù.
4. **"Chưa rõ nguyên nhân"**: ghi đủ thuế theo hoá đơn, như §4.4. Chỉ có khi bật Kế toán.
5. **Trả tiền mặt làm mất khấu trừ**: sau khi người dùng xác nhận, phiếu chi ghi thêm phần thuế tương ứng với số trả tiền mặt: Có 133, đối ứng chia theo
   `spreadValueChange` (hàng còn vào tài khoản kho, hàng đã xuất vào 632), dịch vụ vào tài khoản chi phí của dòng. Tờ khai giảm thuế được khấu trừ ở kỳ trả. Huỷ
   phiếu chi thì đảo. Trả nhiều lần: theo luật mục 5 (NĐ 181 Điều 26 khoản 2.đ, NĐ 144), chỉ phần không có chứng từ chuyển khoản bị mất. Bỏ cột `cashBlocked`, thay bằng
   số thuế đã mất trên từng dòng tham chiếu của phiếu chi. Người làm đợt này phải lập bảng các trường hợp kèm câu trích trước khi viết mã.
6. **Tỷ giá** của hoá đơn gắn phiếu nhận lấy theo phiếu nhận, như §4.1. Thuế tính theo tỷ giá của hoá đơn.
7. **Lần lớp FIFO**: lớp trong `stockQueue` mang thêm mã dòng nhập gốc, chuyển kho chép theo, nên không phải đọc lại cả sổ. Dòng cũ chưa có mã thì đọc lại một
   lần.
8. Các cột `rejectedWarehouse` ở §1.1 và §1.2 bỏ theo quyết định của đợt 1.
9. **Nhãn "Chờ hoá đơn điều chỉnh"** cho hoá đơn có dòng "người bán sẽ điều chỉnh", lọc được ở danh sách, gỡ khi nhập hoá đơn điều chỉnh.
10. **`isPaid`** ("Trả tiền luôn") theo cùng quy tắc tiền mặt từ 5 triệu như phiếu chi.
11. **Phương pháp tính thuế GTGT của công ty** (chủ, 16/12/2026; `docs/design/loai-cong-ty.md` mục "Luồng thiết lập"). Thêm trường ở công ty: khấu trừ hoặc trực tiếp trên doanh
    thu; công ty đang có là khấu trừ. Trực tiếp thì thuế GTGT trên hoá đơn mua không vào 1331 mà vào giá nhập (hàng) hoặc chi phí. Màn "Thiết lập công ty" đang chạy thêm hai câu bày
    đủ các cách và chọn sẵn: giá xuất kho (khi có Kho) và thuế GTGT.

12. **Hai việc để lại từ đợt 0** (điều phối chốt 17/12): (a) mặt hàng có quản lý tồn kho mà mua thẳng bằng hoá đơn đang ghi ngầm vào chi phí mặc định, đợt này phải vào kho và tài khoản kho; (b) màn hoá đơn mua khi dựng lại phải hết lỗi của máy chấm giao diện (báo cáo `storage/ui-workflow/ui-audit/mh0b/report.md`: ô bị cắt chữ, ô nhập lệch chiều cao, dải trên tab cao 102px, nút 26px); khi Kế toán tắt vẫn phải có nút ghi nhận thanh toán, đề nghị thanh toán.

## Bảng các trường hợp trả tiền mặt từ 5 triệu (lập trước khi viết mã, đợt MH2c)

Nguồn trong `storage/legal-sources/mua-hang/`:

- [A] `nd181-2025-1.txt` Điều 26: "phải có chứng từ thanh toán không dùng tiền mặt đối với hàng hóa, dịch vụ mua vào (bao gồm cả hàng hóa nhập khẩu) từ 05
  triệu đồng trở lên đã bao gồm thuế giá trị gia tăng"; khoản 1: "trừ các chứng từ bên mua nộp tiền mặt vào tài khoản của bên bán".
- [B] cùng điều, khoản 3: "mua hàng hóa, dịch vụ của một người nộp thuế có giá trị dưới 05 triệu đồng nhưng mua nhiều lần trong cùng một ngày có tổng giá trị
  từ 05 triệu đồng trở lên thì chỉ được khấu trừ thuế đối với trường hợp có chứng từ thanh toán không dùng tiền mặt".
- [C] cùng điều, khoản 2.đ: "phần giá trị còn lại được thanh toán bằng tiền có giá trị từ 05 triệu đồng trở lên thì chỉ được khấu trừ thuế đối với trường hợp có
  chứng từ thanh toán không dùng tiền mặt"; khoản 2.h: "từng lần theo hóa đơn dưới 05 triệu đồng theo giá đã có thuế giá trị gia tăng ... thì không cần chứng từ".
- [D] `nd144-2026.txt` Điều 4 (sửa khoản 2.g): "Đến thời điểm thanh toán theo hợp đồng ... không có chứng từ thanh toán không dùng tiền mặt thì cơ sở kinh doanh
  phải kê khai, điều chỉnh giảm số thuế giá trị gia tăng đầu vào được khấu trừ đối với phần giá trị hàng hóa, dịch vụ không có chứng từ".
- [E] `nd320-2025-1.txt` Điều 9 khoản 1.c, c1: khoản chi từng lần từ 05 triệu, và nhiều lần cùng ngày của một người bán cộng từ 05 triệu, "chỉ được tính vào chi
  phí được trừ trong trường hợp có chứng từ thanh toán không dùng tiền mặt".
- [F] cùng điều, c3: mua chưa trả thì được tính chi phí; "khi thanh toán doanh nghiệp không có chứng từ thanh toán không dùng tiền mặt thì doanh nghiệp phải kê
  khai, điều chỉnh giảm chi phí đối với phần giá trị ... vào kỳ tính thuế phát sinh việc thanh toán bằng tiền mặt".
- [G] `vbhn114` Điều 14 khoản 1.e và `nd181-2025-1.txt` Điều 23 khoản 16: thuế không được khấu trừ được tính vào chi phí, "trừ số thuế giá trị gia tăng của hàng
  hóa, dịch vụ mua vào từng lần có giá trị từ 05 triệu đồng trở lên không có chứng từ thanh toán không dùng tiền mặt".

"Tổng ngày" là tổng tiền sau thuế (quy đồng) của các hoá đơn đã duyệt, không phải trả hàng, cùng người bán, cùng ngày hoá đơn.

| #   | Trường hợp                                                                     | Thuế GTGT bị giảm                                    | Chi phí không được trừ | Nguồn                               |
| --- | ------------------------------------------------------------------------------ | ---------------------------------------------------- | ---------------------- | ----------------------------------- |
| 1   | Tổng ngày dưới 5.000.000, trả tiền mặt                                         | không                                                | không                  | C                                   |
| 2   | Hoá đơn đúng 5.000.000 hoặc hơn, trả tiền mặt                                  | thuế × số trả mặt / tổng hoá đơn                     | số trả mặt             | A, E, G                             |
| 3   | Nhiều hoá đơn cùng ngày, cùng người bán, mỗi cái dưới 5 triệu, tổng từ 5 triệu | như (2), cho từng hoá đơn trả mặt                    | số trả mặt             | B, E                                |
| 4   | Hoá đơn thứ hai trong ngày làm tổng vượt 5 triệu, hoá đơn đầu đã trả mặt       | ghi phần thiếu của hoá đơn đầu khi duyệt hoá đơn sau | số đã trả mặt          | B, E                                |
| 5   | Trả một phần mặt, một phần chuyển khoản                                        | chỉ phần trả mặt                                     | chỉ phần trả mặt       | C, D, F                             |
| 6   | Trả nhiều lần bằng tiền mặt, mỗi lần dưới 5 triệu, hoá đơn từ 5 triệu          | mỗi lần một phần, cộng dồn đúng tỷ lệ                | số trả mặt             | A, D                                |
| 7   | Chưa trả                                                                       | không                                                | không                  | C (trả chậm), F                     |
| 8   | Trả chuyển khoản; nộp tiền mặt vào tài khoản người bán tính là tiền mặt        | không                                                | không                  | A                                   |
| 9   | "Trả tiền luôn" bằng tiền mặt                                                  | như (2)                                              | như (2)                | A, E                                |
| 10  | Trả trước tiền mặt rồi trừ vào hoá đơn                                         | ghi khi trừ vào hoá đơn                              | ghi khi trừ            | F                                   |
| 11  | Phần được chiết khấu thanh toán                                                | không tính là tiền mặt                               | không                  | C (chỉ "được thanh toán bằng tiền") |
| 12  | Công ty tính thuế trực tiếp trên doanh thu                                     | không có thuế để giảm                                | số trả mặt             | E                                   |
| 13  | Số dư đầu kỳ                                                                   | không (không kê khai lại)                            | số trả mặt             | E, F                                |
| 14  | Huỷ phiếu chi hoặc gỡ đối chiếu                                                | đảo                                                  | đảo                    |                                     |

Cách ghi khi có giảm thuế: Có 133; Nợ kho (hàng còn) hoặc 632 (đã xuất) hoặc tài khoản chi phí của dòng; ngày ghi là ngày trả (hoặc ngày ghi sổ hoá đơn nếu
sau). Số thuế đã mất **không** được cộng vào chi phí được trừ (G): số này lưu riêng cùng số chi bị loại để làm tờ khai thuế TNDN.

Lưu ở bảng riêng `purchaseCashLosses` (một dòng cho mỗi hoá đơn và lần trả), không ghi thêm cột vào hoá đơn hay phiếu chi: một hoá đơn
trả mặt nhiều lần, một phiếu chi trả nhiều hoá đơn, và số giảm được viết lại khi hoá đơn cùng ngày được duyệt sau hoặc hàng về thêm; dòng
riêng cho phép đảo đúng phần đã ghi, cộng vào tờ khai theo kỳ và giữ số chi bị loại cho tờ khai thuế TNDN.

Chưa làm trong đợt này, cần chốt: (a) NĐ 144 cho khấu trừ lại khi sau đó có chứng từ chuyển khoản, chỉ xảy ra khi đã giảm vì quá hạn hợp đồng [D]; (b) giảm
thuế vì đến hạn hợp đồng mà chưa trả (không có tiền mặt nào) [D]; (c) trả tiền mặt bằng bút toán tay.
