# K1b: Phương pháp tính giá xuất kho và phương pháp kế toán hàng tồn kho (KS2)

Đặc tả để điều phối duyệt, chưa có dòng code nào. Nối tiếp `k1-loi.md` mục 8.5, 10, 10b, 10c và `k-thiet-lap.md`. Luật Việt Nam đứng trên ERPNext (chủ dự án 15/12/2026: "làm đầy đủ theo thông tư").

## 0. Cách đọc

Viết tắt file nguyên văn trong `storage/ui-workflow/kho/luat/`: **CTG** = `cach-tinh-gia.md`, **TK99** = `tai-khoan-tt99.md`, **TK133** = `tai-khoan-tt133.md`, **CT133** = `chung-tu-so-tt133.md`. "CTG 165-201" là dòng 165 đến 201 của file đó. **CB** là Công báo; số trang là số in ở đầu trang (dòng chứa số trang mở đầu trang đó). File gốc: TT99 ở `storage/legal-sources/tt99/congbao/`, TT133 ở `storage/legal-sources/tt133/tt133full.txt`.

Ba nhãn: **Luật** (có nguyên văn, kèm vị trí), **Suy ra** (rút từ chữ của luật nhưng luật không viết thẳng), **LUẬT KHÔNG NÓI** (không có chữ nào; nêu đề xuất và lý do, điều phối quyết). Các câu hỏi cần quyết đánh số Q1 đến Q12 ở mục 5.

Mọi chữ trong ngoặc kép là chép nguyên văn từ file nêu bên cạnh. Bút toán chỉ chép từ chỗ luật có; không có thì ghi rõ là không có.

## 1. Luật nói gì chung

Hai trục tách bạch, không nhầm:

- **Trục A, cách tính giá xuất kho** (đích danh, bình quân, FIFO, giá bán lẻ, chi phí chuẩn): chọn theo TỪNG MẶT HÀNG.
- **Trục B, phương pháp kế toán hàng tồn kho** (kê khai thường xuyên hay kiểm kê định kỳ): chọn cho CẢ DOANH NGHIỆP.

### 1.1 Trục A: danh sách được chọn, theo chế độ

| Cách | TT99 | TT133 | ERPNext |
|---|---|---|---|
| Giá đích danh | khoản 9a (CTG 167-170; CB 1565+1566 tr.93) | khoản 8a Điều 22 (CTG 435-438; CB 1099+1100 tr.63); Điều 24 1.c, 25 1.c, 27 1.đ, 28 1.c | KHÔNG có cách riêng. Gần nhất: định giá theo lô (mục 3.1) |
| Bình quân gia quyền, sau từng lô nhập | khoản 9b (CTG 171-175, "sau từng lô hàng nhập về") | khoản 8b (CTG 441-445); Điều 24 1.c "sau mỗi lần nhập" | CÓ: Moving Average |
| Bình quân gia quyền, theo kỳ | khoản 9b ("tính theo từng kỳ") | khoản 8b; Điều 24 1.c "hoặc cuối kỳ" | KHÔNG |
| Nhập trước xuất trước | khoản 9c (CTG 176-182) | khoản 8c (CTG 446-452) | CÓ: FIFO |
| Giá bán lẻ | khoản 9d (CTG 183-190, "ngành bán lẻ") | CHỈ hàng hoá: Điều 28 1.c (CTG 600-606; CB 1099+1100 tr.80) | KHÔNG |
| Chi phí chuẩn | khoản 9đ (CTG 193-196; CB tr.94) | không liệt kê | CÓ, cơ chế khác (mục 3.6) |
| Nhập sau xuất trước | không liệt kê (CTG 259) | không liệt kê (CTG 683) | CÓ (LIFO); app không làm (k1 D4) |

Thông tư 133 lặp ba cách cho từng tài khoản: 152 (Điều 24 1.c, TK133 553-559, tr.68), 153 (Điều 25 1.c, TK133 626-630, tr.69), 155 (Điều 27 1.đ, TK133 992-994, tr.79), 156 (Điều 28 1.c, TK133 1052-1063, tr.80). Cả bốn có đúng ba cách, thêm giá bán lẻ riêng ở 156.

**Nhất quán.** TT99 khoản 9 đoạn cuối: "phải được áp dụng nhất quán giữa các kỳ kế toán, trừ khi có sự thay đổi chính sách kế toán" (CTG 197-201, tr.94); lặp lại ở khoản 13 (CTG 221-225, tr.94) và ở nguyên tắc kế toán chi phí khoản 3 (CB 1573+1574 tr.39, file `59646-1-20251573-157499.txt` dòng 1298-1302). TT133 Điều 24 1.c: "phải đảm bảo tính nhất quán trong cả niên độ kế toán" (TK133 558-559, tr.68). TT133 chỉ buộc trong niên độ, TT99 buộc giữa các kỳ nhưng chừa "thay đổi chính sách". Hai chữ đó khớp quyết định D9(c) (đổi từ đầu năm tài chính).

### 1.2 Cổng chọn phương pháp trong app

Tài khoản kho của mặt hàng (152, 153, 155, 156, theo D2 của k1) quyết định mặt hàng thuộc loại nào. Danh sách cho phép:

| Giá trị `valuationMethod` | TT99 | TT133 |
|---|---|---|
| `Specific Identification` | mọi mặt hàng | 152, 153, 155, 156 |
| `Moving Average` | mọi mặt hàng | 152, 153, 155, 156 |
| `Weighted Average (Period)` | mọi mặt hàng | 152, 153, 155, 156 |
| `FIFO` | mọi mặt hàng | 152, 153, 155, 156 |
| `Retail` | mọi mặt hàng (luật giới hạn theo ngành, app không phân ngành được; ghi chú trên ô chọn) | chỉ 156 |
| `Standard Cost` | mọi mặt hàng (luật: "có thể áp dụng cho các doanh nghiệp sản xuất", không cấm khác) | không có |
| `Book Rate` (giá hạch toán, giá tạm tính) | 152 và 155 | 152 và 155 |

`Book Rate` chỉ ở 152 và 155 vì luật chỉ nói ở đó (mục 3.7). `Moving Average`, `Standard Cost`, `Book Rate` chỉ dùng được khi công ty ở kê khai thường xuyên (mục 4.10).

Kiểm khi lưu mặt hàng, khi lưu chế độ kế toán của công ty, và khi ghi dòng sổ kho (dòng sổ kho ghi dấu `valuationMethod`, k1 mục 8.5). Đổi chế độ của công ty mà còn mặt hàng đang ở phương pháp không còn nằm trong danh sách thì bị chặn, báo tên mặt hàng.

## 2. Giao diện `ValuationStrategy` (mở rộng mục 8.5 của k1)

K1 mục 8.5 có `readState`, `applyEntry`, `writeState`. Các cách mới cần thêm: phạm vi gộp, thứ cần tra thêm (lô, giá bán, giá tạm), và bước chốt kỳ. Đề xuất:

```ts
interface ValuationStrategy {
  name: string                         // đúng chuỗi lưu ở items.valuationMethod và stockLedgerEntries.valuationMethod
  pool: 'itemWarehouse' | 'itemWarehouseBatch'   // đơn vị giữ trạng thái khi ghi một dòng
  closePool?: 'itemAllWarehouses'      // đơn vị gộp khi chốt kỳ (chỉ cách tính theo kỳ)
  needs: { batch?: true; retailPrice?: true; provisionalRate?: 'movingAverage' | 'bookRate' | 'standardRate' }
  readState(prev: SleRow | null, seed?: ClosingBalance): State
  applyEntry(state: State, entry: SleDraft, ctx: ValuationContext): SleValued
  writeState(state: State): string | null            // ra stockQueue; null nếu không cần
  closePeriod?(scope: PeriodScope): SleRevaluation[] // chỉ Weighted Average (Period), Book Rate, Standard Cost
}
// SleValued: incomingRate, outgoingRate, stockValueDifference, valuationRate, stockValue,
//            isProvisionalRate, extras { batchNo, retailPrice, bookRate }
```

| Phương pháp | pool | trạng thái | tra thêm | `stockQueue` |
|---|---|---|---|---|
| Moving Average | cặp mặt hàng, kho | (số lượng, giá trị) | không | NULL |
| FIFO | cặp mặt hàng, kho | hàng đợi các lớp | không | JSON lớp |
| Weighted Average (Period) | cặp khi ghi; mọi kho khi chốt | như Moving Average để ra giá tạm | không | NULL |
| Specific Identification | cặp và lô | số dư từng lô (bảng `stockBatchBins`) | lô | NULL |
| Retail | cặp (không giữ trạng thái giá) | (số lượng, giá trị) | giá bán, tỷ lệ | NULL |
| Standard Cost, Book Rate | như Weighted Average (Period) | như trên | giá chuẩn, giá hạch toán | NULL |

Cột thêm ở `stockLedgerEntries` (ngoài các cột k1 đã nêu): `retailPrice` (giá bán chụp lại lúc ghi, để tính lại không đọc lại bảng giá), `bookRate` (giá hạch toán hoặc giá chuẩn đã dùng), `bookValueDifference` (số lượng nhân giá hạch toán), `returnAgainstDetailNo` (id dòng chứng từ của dòng bị trả lại, để dòng trả lại lấy đơn giá của dòng gốc; K2 và K4 điền). Cột `batchNo` và `hasBatchNo` của k1 chuyển từ K6 lên K1b (mục 3.1).

Dòng trả lại (khách trả hàng nhập kho, trả hàng mua) lấy đơn giá của dòng gốc qua `returnAgainstDetailNo`. ERPNext cũng làm vậy cho trả hàng có `return_against` (`update_rate_on_purchase_receipt`, stock_ledger.py 2045-2060).

## 3. Từng cách tính giá xuất kho

### 3.1 Giá đích danh (`Specific Identification`)

**Luật.** TT99 khoản 9a: "Phương pháp này được áp dụng dựa trên giá trị thực tế của từng thứ vật tư, hàng hóa mua vào, từng thứ sản phẩm sản xuất ra nên chỉ áp dụng cho các doanh nghiệp có ít mặt hàng hoặc mặt hàng ổn định và nhận diện được" (CTG 167-170, tr.93). TT133 khoản 8a: "dựa trên giá trị thực tế của từng lần nhập hàng hóa mua vào ... nhận diện được chi tiết về giá nhập của từng lô hàng tồn kho" (CTG 435-438, tr.63). Chuẩn mực 02 đoạn 14 nói như TT99 (CTG 65-66). Đơn vị nhận diện là "từng lần nhập", "từng lô". Giá xuất = giá thực tế của lô đó.

**ERPNext: KHÔNG có cách riêng.** Có định giá theo lô: ô `Batch.use_batchwise_valuation` mặc định bật cho lô mới (batch.py 207-217), trừ mặt hàng Moving Average khi Stock Settings bật `do_not_use_batchwise_valuation`. Hàng rời lô ở giá trung bình CỦA LÔ ("stock leaves a batch at the batch's own average rate", expected_valuation.py 14-31; `update_batched_values` stock_ledger.py 2230-2266, chú thích 2257-2259 "each batch individually uses moving average rates"), theo sê-ri thì ở giá lúc nhận. Khác luật ở bốn chỗ: lô nhận nhiều lần ở nhiều giá bị bình quân thành một giá; xuất có thể tự chọn lô (`auto_create_serial_and_batch_bundle_for_outward`, `pick_serial_and_batch_based_on`); tồn âm theo lô được phép (`allow_negative_stock_for_batch`); không buộc phải chọn lô.

**Phần lô tối thiểu (K1b).** Làm sau K2, cùng K2 vì phiếu kho cần cột "Lô". Dùng tên bảng và cột ghép được với ERPNext để K6 thêm vào, không đổi nghĩa.

| Bảng hoặc cột | Nội dung |
|---|---|
| `batches` (mới) | `id`, `code` (số lô), `itemCode`, `unitCost` (giá gốc của lô, do tính lại giữ đúng), `receiptVoucherType`, `receiptVoucherNo` (chứng từ nhập đầu tiên), cột chung của app. Duy nhất `(itemCode, code)`. K6 thêm: ngày sản xuất, hạn dùng, nhà cung cấp, cờ định giá theo lô |
| `stockBatchBins` (mới) | `itemCode`, `warehouse`, `batchNo`, `actualQty`, `stockValue`, `valuationRate`. Duy nhất theo ba cột đầu. Giữ dưới cùng khoá hàng `stockBins` của cặp (k1 4.3), khoá lô theo thứ tự `batchNo` |
| `items.hasBatchNo` (mới, K6 dùng tiếp) | mặt hàng `Specific Identification` bắt buộc bật |
| `stockLedgerEntries.batchNo`, `hasBatchNo` | như k1, chuyển lên K1b. Một dòng sổ một lô. K6 thêm `serialAndBatchBundle` sau; ERPNext vẫn còn đường `batch_no` trực tiếp trên dòng sổ (`update_batched_values`), nên không phải đổi dữ liệu K1b |
| Chỉ mục | `(itemCode, batchNo, postingDatetime, seq)` để tính lại một lô |

**Thuật toán.**
1. Nhập (mua, nhập thành phẩm, tồn đầu kỳ, kiểm kê thừa): lô lấy ở dòng chứng từ; chưa có thì tạo. `incomingRate` = giá gốc của dòng nhập. Quy tắc một lô một giá: nhập thêm vào lô đã có phải đúng `unitCost`; khác thì lỗi, bắt tạo lô mới. Nhập vào kho đích do chuyển kho mang theo giá của chân xuất nên không vi phạm.
2. Xuất: mỗi dòng chứng từ BẮT BUỘC một lô (k1 10b: "Xuất kho phải chỉ ra lô nhập"). Muốn xuất nhiều lô thì tách nhiều dòng. `outgoingRate` = `stockValue / actualQty` của `stockBatchBins` tại (mặt hàng, kho, lô). Không thấy lô hoặc số lượng vượt tồn của lô thì lỗi, bất kể cờ tồn âm (khác ERPNext: giá đích danh không có giá cho hàng không tồn tại).
3. Chuyển kho: chân xuất theo bước 2; chân nhập cùng mã lô ở kho đích với đơn giá chân xuất (k1 3.2).
4. Trả lại: nhập về cùng lô, đơn giá của dòng gốc (`returnAgainstDetailNo`).
5. Giá của lô đổi (chi phí mua phân bổ sau ở K4) thì `batches.unitCost` đổi và tính lại mọi dòng sổ của lô, kể cả chân nhập ở kho khác (k1 3.2 `dependant...`); lô độc lập nên việc tính lại không lan sang lô khác.
6. Không gợi ý lô tự động. Giao diện có thể liệt kê lô còn tồn để chọn nhưng người dùng phải chọn: chọn lô là hành động nhận diện của luật.

**Biên.** Lô tồn về 0 rồi nhập lại cùng mã: cho phép, giá phải bằng `unitCost`. Làm tròn: `stockValueDifference` làm tròn theo giá tiền (k1 8.4); lô còn dư lẻ giá trị khi qty về 0 thì xoá phần dư vào dòng xuất cuối của lô (như `round_off_if_near_zero`). Ngưỡng "ít mặt hàng": LUẬT KHÔNG NÓI con số (Q8); app không chặn, chỉ ghi chú luật trên ô chọn.

### 3.2 Bình quân gia quyền sau mỗi lần nhập (`Moving Average`)

**Luật.** TT99 khoản 9b: "Giá trị trung bình có thể được tính theo từng kỳ hoặc sau từng lô hàng nhập về" (CTG 171-175, tr.93). TT133 khoản 8b (CTG 441-445) và Điều 24 1.c "sau mỗi lần nhập". Chuẩn mực 02 đoạn 15 (CTG 66).

**ERPNext: CÓ** (Moving Average, k1 mục 3.3, `get_moving_average_values` stock_ledger.py 2131).

**Rà với luật.** Công thức k1 3.3 (giá trị tồn + giá trị nhập chia số lượng tồn + số lượng nhập) khớp chữ "giá trị trung bình của từng mặt hàng tồn kho đầu kỳ và giá trị từng mặt hàng ... mua hoặc sản xuất trong kỳ" áp theo từng lô nhập. Một điểm lệch chữ: luật nói "từng mặt hàng", k1 và ERPNext tính theo cặp (mặt hàng, kho). Luật không nhắc kho (Q1); giữ theo cặp vì gộp mọi kho cần khoá nóng trên mặt hàng.

**Biên.** Tồn về 0 giữ giá cũ (`round_off_if_near_zero`); tồn âm lấy giá dự phòng (k1 3.3); hàng nhận kèm khi mua phải ghi riêng theo giá trị hợp lý (TT99 khoản 7, CTG 144-148) nên `incomingRate` của hàng kèm là giá trị hợp lý, không bằng 0, việc đó thuộc K4. Trả hàng mua rời kho ở giá bình quân hiện hành (ERPNext, expected_valuation.py đầu file); luật không nói riêng.

### 3.3 Bình quân gia quyền cuối kỳ (`Weighted Average (Period)`): rà lại mục 8.5 và D9

**Luật.** Như 3.2, chữ "tính theo từng kỳ" (TT99 9b), "cuối kỳ" (TT133 Điều 24 1.c). **ERPNext: KHÔNG.**

Đối chiếu từng điều khoản của k1 8.5 với luật:

| Điều k1 | Khớp luật? |
|---|---|
| Đơn giá kỳ = (giá trị tồn đầu + tổng giá trị nhập) chia (số lượng tồn đầu + tổng số lượng nhập) | KHỚP. Đúng "giá trị trung bình của ... tồn kho đầu kỳ và ... được mua hoặc sản xuất trong kỳ" |
| Gộp mọi kho của công ty cho một mặt hàng (D9a) | KHỚP chữ "từng mặt hàng" |
| Kỳ chốt là tháng (D9b) | Luật chỉ nói "từng kỳ" (Q7 mục 5), D9b là quyết định của điều phối |
| Giá tạm trong kỳ là bình quân di động của cặp | Luật không nói giá tạm; chấp nhận được vì cuối kỳ phải tính lại |
| "Nợ/Có 632 và tài khoản kho" khi ghi lại bút toán (k1 dòng 343) | CHƯA ĐÚNG. Mỗi chứng từ xuất có tài khoản đối ứng của riêng nó (632, 621, 623, 627, 641, 642, 241... theo TT99 152 3.9, 3.10; 632 3.a). Ghi lại bút toán giữ nguyên tài khoản đối ứng của chứng từ và chỉ đổi số tiền. Sửa câu đó ở k1 |

**Thiếu so với luật (bổ sung).**

1. Dòng nào tính vào "nhập trong kỳ". Luật nói "mua hoặc sản xuất" (TT99 9b). Đề xuất (LUẬT KHÔNG NÓI các loại khác, Q7): cộng mọi dòng nhập có đơn giá riêng từ nguồn ngoài (mua, nhập thành phẩm, nhập khác, kiểm kê thừa, nhận góp vốn) vào tử và mẫu. Hai chân của chuyển kho bị loại, vì gộp mọi kho nên chuyển kho không đổi giá trị. Hàng bán bị trả lại không tính vào tử mẫu mà lấy đơn giá chốt của dòng xuất gốc (dòng trả lại theo `returnAgainstDetailNo` đổi giá theo dòng gốc khi chốt, cùng cơ chế phụ thuộc như chuyển kho). Trả hàng mua tính là giảm nhập: trừ số lượng và trừ giá trị theo đơn giá của dòng mua gốc.
2. Làm tròn. Tồn cuối kỳ = số lượng cuối × đơn giá kỳ, làm tròn theo giá tiền. Cộng chênh lệch làm tròn vào dòng xuất cuối của mặt hàng trong kỳ để đúng đẳng thức giá trị tồn đầu + nhập − xuất = tồn cuối (đề xuất, luật không nói).
3. Mẫu số bằng 0 hoặc âm (tồn đầu + nhập ≤ 0): không chốt được mặt hàng đó, báo lỗi theo mặt hàng, các mặt hàng khác vẫn chốt.
4. Lưu kết quả để giải thích: bảng `stockValuationPeriodItems` (kỳ, mặt hàng, số lượng và giá trị tồn đầu, nhập, đơn giá kỳ, số lượng và giá trị xuất, tồn cuối, giá trị hạch toán nếu là `Book Rate`). Bảng `stockValuationPeriods` đã có ở k1.
5. Chạy lại được (idempotent): cho chốt lại kỳ chưa khoá bằng cách tính lại từ đầu. Mở lại kỳ đã chốt: LUẬT KHÔNG NÓI (Q7). Đề xuất: cho mở lại chỉ khi kỳ sau chưa chốt, qua huỷ phiếu khoá sổ kho của kỳ (k1 mục 7).
6. Điều kiện chốt: kỳ trước đã chốt; không còn lệnh tính lại Queued hoặc In Progress trước ngày cuối kỳ (k1 mục 7, `check_pending_reposting`).

**Ví dụ số (kiểm lại công thức).** Tồn đầu 100 cái, giá trị 1.050; nhập 200 cái giá trị 2.300; xuất 150 cái trong kỳ. Đơn giá kỳ = (1.050 + 2.300) / (100 + 200) = 11,1667; xuất 150 × 11,1667 = 1.675; tồn cuối 150 × 11,1667 = 1.675, cộng lại 3.350, đúng.

### 3.4 Nhập trước xuất trước (`FIFO`)

**Luật.** TT99 khoản 9c (CTG 176-182), TT133 khoản 8c (CTG 446-452): giá xuất là giá của lô nhập "ở thời điểm đầu kỳ hoặc gần đầu kỳ"; tồn cuối kỳ theo giá của lô nhập gần cuối kỳ. **ERPNext: CÓ** (k1 3.4, valuation.py 55-160).

Mô tả k1 3.4 khớp luật. Rà các biên:

- Lớp đầu tiên của mặt hàng là dòng tồn đầu kỳ (K2) với một đơn giá; năm sau lớp đầu tiên là phần còn lại của hàng đợi năm trước, vì `stockQueue` kế thừa từ dòng trước.
- Ghi lùi ngày chèn lớp vào giữa hàng đợi: đúng theo ngày ghi sổ, cần tính lại (k1 3.6 đã nói: phương pháp có hàng đợi thì chứng từ đổi hàng đợi phải tạo lệnh tính lại).
- Chuyển kho: chân nhập lấy đơn giá bình quân của các lớp đã xuất (k1 3.2). Hàng đợi theo cặp (mặt hàng, kho) nên lớp mất ranh giới khi sang kho khác. Luật không nói kho (xem Q1); giữ như ERPNext.
- Xuất vượt hàng đợi (tồn âm cho phép): phần thiếu lấy giá dự phòng của k1 3.3, không tạo lớp âm.

### 3.5 Giá bán lẻ (`Retail`)

**Luật.**
- TT99 khoản 9d (CTG 183-190, tr.93): "Giá xuất hàng tồn kho được xác định bằng cách lấy giá bán của hàng tồn kho trừ (-) lợi nhuận biên theo tỷ lệ phần trăm hợp lý. Tỷ lệ phần trăm hợp lý được sử dụng có tính đến các mặt hàng đó bị hạ giá xuống thấp hơn giá bán ban đầu của nó. Thông thường mỗi bộ phận bán lẻ sẽ sử dụng một tỷ lệ phần trăm bình quân riêng."
- TT133 Điều 28 1.c (CTG 600-606; TK133 1057-1063; CB 1099+1100 tr.80): "có thể áp dụng kỹ thuật xác định giá trị hàng tồn kho cuối kỳ theo phương pháp giá bán lẻ. Theo phương pháp này, giá trị xuất kho của hàng hóa được xác định căn cứ vào giá bán của hàng tồn kho trừ đi lợi nhuận biên (do doanh nghiệp tự xác định) theo tỷ lệ phần trăm hợp lý." Chỉ ở Tài khoản 156 (hàng hoá).

**ERPNext: KHÔNG** (Price List chỉ phục vụ bán hàng).

**Hai cách hiểu, LUẬT KHÔNG NÓI cách nào (Q2).** Cả hai thông tư đều viết "giá xuất" bằng giá bán trừ lợi nhuận biên, nhưng TT133 mở đầu bằng "kỹ thuật xác định giá trị hàng tồn kho cuối kỳ". (R1) Tính trên TỪNG LẦN XUẤT: giá xuất một đơn vị = giá bán × (1 − tỷ lệ). (R2) Tính trên TỒN CUỐI KỲ: giá trị tồn cuối = giá bán của hàng tồn × (1 − tỷ lệ), rồi giá trị xuất = đầu + nhập − tồn cuối. Đề xuất làm **R1**, vì cả hai thông tư viết "giá xuất" và "giá trị xuất kho" theo công thức này; R2 chỉ thêm được qua cơ chế chốt kỳ của mục 3.3 nếu chủ dự án muốn.

**Công thức (R1).** `outgoingRate = giá bán lẻ × (1 − tỷ lệ lợi nhuận biên / 100)`. Nhập vẫn ghi theo giá gốc thực tế. "Giá bán" là giá bán ban đầu chưa hạ giá, vì luật nói tỷ lệ đã "có tính đến" việc hạ giá "thấp hơn giá bán ban đầu".

**"Mỗi bộ phận bán lẻ" ứng với gì trong app (LUẬT KHÔNG NÓI, Q3).** Đề xuất: **kho** (nút trong cây kho, gồm quầy và cửa hàng; TT133 Điều 28 1.a gọi nơi để hàng hoá là "kho hàng, quầy hàng", TK133 1026-1028). Tìm tỷ lệ theo kho, nếu kho không có thì lên kho tổ tiên gần nhất (cùng cách như tìm tài khoản kho ở k1 mục 6). Thêm chiều nhóm hàng vì TT99 viết "nhiều mặt hàng có lợi nhuận biên tương tự".

**Bảng mới `retailMarginRates`:** `id`, `warehouse` (kho hoặc kho nhóm), `itemGroup` (rỗng = mọi nhóm), `marginPercent` (0 đến dưới 100), `priceList` (bảng giá bán, có thể rỗng), `effectiveFrom` (ngày), `note`, cột chung. Duy nhất `(warehouse, itemGroup, effectiveFrom)`. Chọn dòng có `effectiveFrom` lớn nhất không quá ngày ghi sổ; thứ tự: (kho, nhóm hàng), (kho, rỗng), rồi kho tổ tiên với cùng thứ tự. Ngày hiệu lực có để kế toán đổi tỷ lệ khi có đợt hạ giá, theo chữ "có tính đến các mặt hàng đó bị hạ giá".

**Giá bán lấy ở đâu (Q3).** Bảng giá `priceList` của dòng tỷ lệ (bảng `priceLists` có cờ `selling`, `priceListLines` có `item`, `price`); không có thì `items.standardPrice` ("Giá bán chuẩn", catalogs.md 685); không có cả hai thì LUẬT KHÔNG NÓI, đề xuất chặn ghi sổ với thông báo "chưa có giá bán lẻ của mặt hàng". `priceListLines` không có ngày hiệu lực, nên giá được chụp vào `stockLedgerEntries.retailPrice` lúc ghi và tính lại không đọc lại bảng giá. Giá bán có hay không có thuế GTGT: LUẬT KHÔNG NÓI; giá gốc không gồm thuế GTGT được khấu trừ, nên đề xuất bảng giá dùng cho cách này là giá chưa thuế, ghi chú trên ô chọn; việc xử lý giá niêm yết đã gồm thuế để sau.

**Rà soát tỷ lệ.** Luật buộc tỷ lệ "hợp lý" và "có tính đến" hạ giá nhưng không nói ai kiểm. Đề xuất một báo cáo chỉ đọc cho K3: với mỗi kho, so giá trị tồn trên sổ với tổng (tồn × giá bán × (1 − tỷ lệ)); không có nút tự sửa.

**Biên.** Tồn âm vẫn tính giá theo công thức. Trả lại hàng bán: đơn giá của dòng gốc. Chuyển kho giữa hai kho cùng bán lẻ: chân xuất theo tỷ lệ của kho nguồn, chân nhập lấy đúng giá đó. Mặt hàng không thuộc 156 trong TT133: bị chặn bởi cổng mục 1.2.

### 3.6 Chi phí chuẩn (`Standard Cost`, chỉ TT99)

**Luật.** TT99 khoản 9đ (CTG 193-196, CB 1565+1566 tr.94): "Phương pháp chi phí chuẩn (có thể áp dụng cho các doanh nghiệp sản xuất) được tính theo mức sử dụng bình thường của nguyên vật liệu và công cụ dụng cụ, nhân công, hiệu quả và hiệu suất sử dụng chi phí. Các yếu tố này thường xuyên được xem xét lại và nếu cần thiết, sẽ được điều chỉnh theo các điều kiện hiện tại." Ngoài chỗ này, cụm "chi phí chuẩn" không có ở bất kỳ file Công báo TT99 hay TT133 nào (đã grep).

**Chênh lệch giữa giá thực tế và giá chuẩn hạch toán vào đâu: LUẬT KHÔNG NÓI (Q5).** Chữ gần nhất của luật là "giá tạm tính" ở TK152 và TK155 của TT99: "giá tạm tính (có thể là giá thành kế hoạch, giá thành định mức, giá nhập kho thống nhất...)" (TK99 1188-1195, CB 1567+1568 tr.28), kèm công thức hệ số chênh lệch (mục 3.7). Giá "định mức" chính là giá chuẩn. Cách duy nhất luật hướng dẫn xử lý chênh lệch của giá tạm là phân bổ qua hệ số vào hàng xuất và hàng tồn, không có tài khoản chênh lệch nào.

**ERPNext: CÓ, cơ chế khác.**
- Bảng `Item Standard Cost`: `naming_series`, `item_code`, `company`, `standard_rate`, `effective_date`, `revaluation_entry`, `amended_from` (item_standard_cost.json). Kiểm: mặt hàng phải là hàng tồn kho và có phương pháp Standard Cost; đơn giá lớn hơn 0; ngày hiệu lực không ở tương lai và phải sau ngày của bản trước; lần đầu chỉ cho khi chưa có dòng sổ nào; đổi giá phải có hiệu lực từ ngày của dòng sổ cuối trở đi (item_standard_cost.py `validate_*`).
- Mọi dòng sổ của mặt hàng định giá theo giá chuẩn hiệu lực ở ngày ghi sổ (`process_standard_cost`, stock_ledger.py nhánh 1329-1333; `get_item_standard_rate` item_standard_cost.py 343-363). Không cho ghi lùi trước ngày hiệu lực của bản mới nhất (stock_ledger.py 100-183). Ghi lùi ngày chỉ dịch số lượng, không tính lại (stock_ledger.py 2804-2820).
- Đổi giá chuẩn tự sinh phiếu kiểm kê đánh giá lại tồn về giá mới (`create_revaluation_entry`), chênh lệch vào tài khoản chênh lệch tồn kho (`stock_adjustment_account`).
- Chênh lệch mua so với giá chuẩn vào tài khoản "Purchase Price Variance": lấy ở mặt hàng, rồi ở công ty (`get_purchase_price_variance_account` item_standard_cost.py 386-400; purchase_receipt/services/gl_composer.py 398-410; purchase_invoice/services/gl_composer.py 572-581; company.json `default_purchase_price_variance_account`). Sản xuất có tài khoản "Manufacturing Variance" riêng.
- Hai biểu đồ tài khoản của app (`vn_tt99_2025.json`, `vn_tt133_2016.json`) không có tài khoản chênh lệch nào (đếm "variance" bằng 0).

**Hai phương án cho chủ dự án (Q5).**
- **S1, đề xuất.** `Standard Cost` = giá chuẩn làm giá tạm trong kỳ, cuối kỳ chốt bằng hệ số chênh lệch như `Book Rate` (3.7): tồn và giá vốn kết thúc ở giá thực tế. Lý do: là cách duy nhất luật có cho chênh lệch của giá định mức; chuẩn mực 02 đoạn 04 buộc hàng tồn kho tính theo giá gốc (CTG 33); không cần tài khoản mới. Hệ quả nói thẳng: kết quả cuối kỳ của S1 bằng bình quân gia quyền cuối kỳ khi giá chuẩn không đổi trong kỳ; khác nhau chỉ ở giá tạm hiển thị trong kỳ và cột giá chuẩn trên sổ chi tiết.
- **S2.** Như ERPNext: tồn giữ ở giá chuẩn, chênh lệch hạch toán vào một tài khoản chênh lệch. Cần chủ dự án chọn số hiệu tài khoản vì luật không có, và cần cả phiếu đánh giá lại khi đổi giá chuẩn. Không đề xuất làm trước khi luật rõ.

Bảng giá chuẩn dùng chung với giá hạch toán: `itemStandardCosts` (`id`, `itemCode`, `kind` = `standard` hoặc `book`, `rate` lớn hơn 0, `effectiveDate`, `note`, cột chung; duy nhất `(itemCode, kind, effectiveDate)`). Theo S1 chỉ giữ các kiểm của ERPNext thuộc về dữ liệu (đơn giá dương, ngày không ở tương lai và tăng dần), bỏ phiếu đánh giá lại và chặn ghi lùi, vì tồn không giữ ở giá chuẩn.

### 3.7 Giá hạch toán, giá tạm tính và hệ số chênh lệch (`Book Rate`)

**Luật.**
- TT133 Điều 24 1.d, Tài khoản 152 (TK133 560-577, CB 1099+1100 tr.68): "Trường hợp doanh nghiệp sử dụng giá hạch toán trong kế toán chi tiết nhập, xuất nguyên liệu, vật liệu, thì cuối kỳ kế toán phải tính hệ số chênh lệch giữa giá thực tế và giá hạch toán của nguyên liệu, vật liệu để tính giá thực tế của nguyên liệu, vật liệu xuất dùng trong kỳ theo công thức:" (1) hệ số = (giá thực tế tồn đầu kỳ + giá thực tế nhập trong kỳ) chia (giá hạch toán tồn đầu kỳ + giá hạch toán nhập trong kỳ); (2) giá thực tế xuất dùng = giá hạch toán xuất dùng × hệ số.
- TT133 Điều 27 1.e, Tài khoản 155 (TK133 995-1002, CB tr.79): chỉ "trường hợp doanh nghiệp kế toán hàng tồn kho theo phương pháp kê khai thường xuyên", giá hạch toán "có thể là giá thành kế hoạch hoặc giá nhập kho được quy định thống nhất", dùng cùng công thức.
- TT99 Tài khoản 152 1.c (TK99 406-420, CB 1567+1568 tr.5) và Tài khoản 155 1.e (TK99 1188-1195, tr.28): gọi là "giá tạm tính", cùng công thức. TT99 phần sổ kế toán lại gọi "giá hạch toán": "Bảng kê số 3 chỉ sử dụng ở doanh nghiệp có sử dụng giá hạch toán trong hạch toán chi tiết vật liệu" (CB 1577+1578 tr.3, `59652-1-20251577-157899-2025-tt-btc.txt` dòng 59-61), công thức dòng 68-80, "Giá trị nguyên liệu, vật liệu xuất dùng trong tháng sẽ được xác định bằng (=) giá trị ... xuất kho theo giá hạch toán ... nhân (x) với hệ số chênh lệch" (tr.4, dòng 83-86).
- Mẫu 07-VT của TT133 ghi "theo giá thực tế và giá hạch toán" và hệ số "của từng loại vật liệu" (CT133 646-652; CB 1105+1106 tr.87).
- Phạm vi: chỉ 152 và 155. TT99 và TT133 không nói giá hạch toán cho 153, 156 (cả ba chữ "giá hạch toán", "giá tạm tính", "hệ số chênh lệch" không có ở TK 153 và 156 của hai file).

**ERPNext: KHÔNG** có giá hạch toán.

**Thiết kế.** `Book Rate` dùng cùng bộ máy với `Weighted Average (Period)` (mục 3.3), khác ở bốn chỗ:
1. Giá tạm trong kỳ cho dòng xuất là `itemStandardCosts` loại `book` hiệu lực ở ngày ghi sổ, không phải bình quân di động.
2. Mỗi dòng sổ giữ thêm `bookRate` và `bookValueDifference` (số lượng nhân giá hạch toán) bên cạnh giá trị thực tế. Sổ chi tiết và bảng phân bổ (07-VT) hiện hai cột "giá hạch toán" và "giá thực tế".
3. Chốt kỳ: `hệ số = (giá trị thực tế tồn đầu + giá trị thực tế nhập) / (giá trị hạch toán tồn đầu + giá trị hạch toán nhập)`; mỗi dòng xuất đổi sang `bookValueDifference × hệ số`.
4. Phạm vi hệ số: theo mặt hàng (đề xuất, vì luật viết "từng loại vật liệu" ở 07-VT). Theo nhóm hàng cũng là cách hiểu được; LUẬT KHÔNG NÓI (Q6). Cũng chưa rõ có mở cho 153 (TT133 Điều 25 1.a viết "quản lý và hạch toán như nguyên liệu, vật liệu") hay không; đề xuất không mở.

**Chạy thử số** (cùng ví dụ 3.3, giá hạch toán 10): hạch toán tồn đầu 100 × 10 = 1.000; nhập 200 × 10 = 2.000; hệ số = (1.050 + 2.300) / (1.000 + 2.000) = 1,11667; xuất hạch toán 150 × 10 = 1.500; thực tế = 1.500 × 1,11667 = 1.675. Cùng số với 3.3. Vậy với một mặt hàng và giá hạch toán không đổi trong kỳ, `Book Rate` ra đúng bằng bình quân gia quyền cuối kỳ; chúng chỉ khác khi giá hạch toán đổi giữa kỳ hoặc khi hệ số tính theo nhóm. Hạch toán đầu kỳ sau: tồn đầu kỳ mới = số lượng tồn cuối × giá hạch toán hiện hành, giá thực tế mang sang từ kỳ trước.

## 4. Phương pháp kế toán hàng tồn kho của công ty (trục B)

### 4.1 Luật

- TT133 Điều 22 khoản 12 (CTG 497-542; CB 1099+1100 tr.64-65): "Trong một doanh nghiệp chỉ được áp dụng một trong hai phương pháp kế toán hàng tồn kho: Phương pháp kê khai thường xuyên hoặc phương pháp kiểm kê định kỳ ... phải được thực hiện nhất quán trong niên độ kế toán."
- Kê khai thường xuyên (12a, CTG 504-517): "theo dõi và phản ánh thường xuyên, liên tục, có hệ thống tình hình nhập, xuất, tồn ... trên sổ kế toán ... giá trị hàng tồn kho trên sổ kế toán có thể được xác định ở bất kỳ thời điểm nào trong kỳ kế toán."
- Kiểm kê định kỳ (12b, CTG 520-542, tr.65): trị giá xuất = trị giá tồn đầu kỳ + tổng trị giá nhập trong kỳ − trị giá tồn cuối kỳ; "mọi biến động của vật tư, hàng hóa (nhập kho, xuất kho) không theo dõi, phản ánh trên các tài khoản kế toán hàng tồn kho. Giá trị của vật tư, hàng hóa mua và nhập kho trong kỳ được theo dõi, phản ánh trên Tài khoản 611 'Mua hàng'"; kiểm kê "tiến hành cuối mỗi kỳ kế toán"; "các tài khoản kế toán hàng tồn kho chỉ sử dụng ở đầu kỳ kế toán (để kết chuyển số dư đầu kỳ) và cuối kỳ kế toán (để phản ánh giá trị thực tế hàng tồn kho cuối kỳ)".
- TT99 khoản 13 (CTG 221-256; CB 1565+1566 tr.94-95): doanh nghiệp chọn xác định hàng xuất "theo từng lần phát sinh" (13a) hay "trên cơ sở số lượng và giá trị hàng tồn kho cuối kỳ" (13b, công thức "Số lượng/Trị giá hàng xuất = Số lượng/Trị giá hàng tồn kho đầu kỳ + Tổng số lượng/trị giá hàng nhập kho trong kỳ − Số lượng/Trị giá hàng tồn kho cuối kỳ", CTG 243-246), "phải được áp dụng nhất quán giữa các kỳ kế toán, trừ khi có sự thay đổi chính sách kế toán". TT99 không gọi tên hai cách và không có Tài khoản 611, 631.
- TT99 nguyên tắc khoản 1 (CTG 108-111, tr.91): nhóm tài khoản hàng tồn kho "phản ánh trị giá hiện có và tình hình biến động hàng tồn kho ... (kể cả trường hợp giá trị hàng xuất kho được tính theo từng lần phát sinh hoặc được tính trên cơ sở giá trị hàng tồn kho cuối kỳ)". Tức theo TT99 cách b vẫn dùng các tài khoản 15x suốt kỳ.

### 4.2 Ô cấu hình

`companies.inventoryAccountingMethod`: `perpetual` (kê khai thường xuyên, mặc định) hoặc `periodic` (kiểm kê định kỳ). Một giá trị cho cả công ty ("Trong một doanh nghiệp chỉ được áp dụng một trong hai"). Nhãn trên giao diện: TT133 dùng tên của luật; TT99 viết theo luật là "xác định theo từng lần phát sinh" và "xác định trên cơ sở tồn cuối kỳ".

Ô `enablePerpetualInventory` của k-thiet-lap (dòng 245) bỏ làm cột riêng, thành giá trị suy ra (`= method là perpetual`), để không có hai nguồn. Tắt kho liên tục của ERPNext (có sổ kho nhưng không có bút toán) KHÔNG phải kiểm kê định kỳ: ERPNext không có bước kết chuyển cuối kỳ.

Đổi giá trị này (4.9): chỉ từ ngày đầu niên độ, qua lệnh có ghi nhật ký; chặn nếu niên độ đích đã có chứng từ kho ghi sổ ngoài chứng từ tồn đầu kỳ.

### 4.3 Kê khai thường xuyên (mặc định)

Đã đặc tả ở k1 mục 3 đến 5: mỗi chứng từ kho sinh dòng sổ kho và bút toán ngay. Bút toán TT99 do luật cho (chép nguyên văn): nhập mua nguyên vật liệu "Nợ TK 152 / Nợ TK 133 ... / Có các TK 111, 112, 141, 331,... (tổng giá thanh toán)" (TK99 3.1, dòng 447-451); xuất dùng "Nợ các TK 621, 623, 627, 641, 642,... / Có TK 152" (TK99 3.9, dòng 536-538); xuất bán sản phẩm "Nợ TK 632 / Có TK 155" (TK99 3.2 của 155, dòng 1214-1219); xuất bán hàng hoá "Nợ TK 632 / Có TK 156" (TK99 3.9 của 156, dòng 1503-1505); tổng quát "Nợ TK 632 / Có các TK 154, 155, 156, 157, 215,..." (632 mục 3.a, CB 1573+1574 tr.56). TT133 không có mục bút toán (TK133 mục 0); luật chỉ có "Kết cấu" bên Nợ và bên Có, nên bút toán TT133 kê khai thường xuyên ghép từ Kết cấu, giống TT99 vì hai bên kết cấu cùng nội dung. Phần này không đổi ở K1b.

### 4.4 Kiểm kê định kỳ, chế độ TT133

Luật TT133 không có bút toán dạng Nợ/Có (TK133 mục 0). Phần dưới chép nguyên dòng Kết cấu của từng tài khoản, rồi ghép cặp. Mức ghép: **Khớp** (hai tài khoản cùng có một dòng chữ nói về cùng khoản, cặp duy nhất), **Suy ra** (hợp lý theo kết cấu nhưng chữ không nêu tài khoản đối ứng), **KHÔNG NÓI** (không có chữ về cặp).

Vị trí trích: TK133 là số dòng; trang Công báo cho từng tài khoản: 151 tr.66, 152 tr.68-69, 153 tr.70, 154 tr.77-78, 155 tr.79, 156 tr.81-82, 157 tr.82 (tất cả CB 1099+1100); 611 tr.69-70, 631 tr.72, 632 mục 2.2.1 tr.74, 2.2.2 tr.75 (CB 1101+1102).

**Đầu kỳ**

| Khoản | Chữ của luật (rút ngắn nguyên văn) | Cặp | Mức |
|---|---|---|---|
| Tồn đầu kỳ nguyên liệu, vật liệu, công cụ, dụng cụ, hàng hoá | 611 Nợ: "Kết chuyển giá gốc hàng hóa, nguyên liệu, vật liệu, công cụ, dụng cụ tồn kho đầu kỳ (theo kết quả kiểm kê)" (TK133 1376-1377). 152 Có: "Kết chuyển trị giá thực tế của nguyên liệu, vật liệu tồn kho đầu kỳ" (596-597). 153 Có (658-659). 156 Có: "Kết chuyển giá trị hàng hóa tồn kho đầu kỳ" (1110-1111) | Nợ 611 / Có 152, 153, 156 | Khớp |
| Hàng mua đang đi đường đầu kỳ | 151 Có: "Kết chuyển trị giá thực tế của hàng hóa, vật tư đã mua đang đi đường đầu kỳ" (487-489) | Có 151; bên Nợ KHÔNG NÓI. Đề xuất Nợ 611 | KHÔNG NÓI (Q10) |
| Thành phẩm tồn đầu kỳ (doanh nghiệp sản xuất) | 155 Có: "Kết chuyển trị giá thực tế của thành phẩm tồn kho đầu kỳ" (1014-1015). 632 Nợ 2.2.2: "Trị giá vốn của thành phẩm, dịch vụ tồn kho đầu kỳ" (1571) | Nợ 632 / Có 155 | Khớp |
| Dở dang đầu kỳ | 154 Có: "Kết chuyển chi phí sản xuất, kinh doanh dở dang đầu kỳ" (956-957). 631 Nợ: "Chi phí sản xuất, kinh doanh sản phẩm, dịch vụ dở dang đầu kỳ" (1465) | Nợ 631 / Có 154 | Khớp |
| Hàng gửi đi bán đầu kỳ | 157 Có: "Đầu kỳ kết chuyển trị giá hàng hóa, thành phẩm đã gửi đi bán ... chưa được xác định là đã bán đầu kỳ" (1146-1148) | Có 157; bên Nợ KHÔNG NÓI. Đề xuất đối xứng với cuối kỳ: Nợ 632 | KHÔNG NÓI (Q10) |

**Trong kỳ**

| Khoản | Chữ của luật | Cặp | Mức |
|---|---|---|---|
| Mua nguyên liệu, vật liệu, công cụ, dụng cụ, hàng hoá nhập kho | 611 Nợ: "Giá gốc hàng hóa, nguyên liệu, vật liệu, công cụ, dụng cụ, mua vào trong kỳ" (1378); 611 1.d: "ghi nhận giá gốc hàng mua vào tài khoản 611 'Mua hàng'" (1366-1371) | Nợ 611; bên Có KHÔNG NÓI. Đề xuất Có 111, 112, 331 như hoá đơn mua hiện nay, thay 152, 153, 156 bằng 611 | KHÔNG NÓI (Q10) |
| Trả lại người bán, giảm giá | 611 Có: "Giá gốc ... mua vào trả lại cho người bán hoặc được giảm giá" (1385-1386) | Có 611; bên Nợ KHÔNG NÓI. Đề xuất Nợ 111, 112, 331 | KHÔNG NÓI (Q10) |
| Xuất dùng, xuất bán | 12b: "mọi biến động ... (nhập kho, xuất kho) không theo dõi, phản ánh trên các tài khoản kế toán hàng tồn kho" (CTG 527-530). 611 1.d: "Khi xuất sử dụng, hoặc xuất bán chỉ ghi một lần vào cuối kỳ kế toán căn cứ vào kết quả kiểm kê" (1370-1371) | KHÔNG có bút toán trong kỳ | Luật |
| Chi phí sản xuất phát sinh trong kỳ (doanh nghiệp sản xuất) | 631 Nợ: "Chi phí sản xuất, kinh doanh sản phẩm, dịch vụ thực tế phát sinh trong kỳ" (1466) | Nợ 631; bên Có KHÔNG NÓI | KHÔNG NÓI (Q10) |

**Cuối kỳ**

| Khoản | Chữ của luật | Cặp | Mức |
|---|---|---|---|
| Tồn cuối kỳ nguyên liệu, vật liệu, công cụ, dụng cụ, hàng hoá | 152 Nợ: "Kết chuyển trị giá thực tế của nguyên liệu, vật liệu tồn kho cuối kỳ" (586-587); 153 Nợ (650-651); 156 Nợ: "Kết chuyển giá trị hàng hóa tồn kho cuối kỳ" (1096-1097). 611 Có: "Kết chuyển giá gốc ... tồn kho cuối kỳ (theo kết quả kiểm kê)" (1380-1381) | Nợ 152, 153, 156 / Có 611 | Khớp |
| Hàng mua đang đi đường cuối kỳ | 151 Nợ: "Kết chuyển trị giá thực tế của hàng hóa, vật tư mua đang đi đường cuối kỳ" (482-483) | Nợ 151; bên Có KHÔNG NÓI. Đề xuất Có 611 | KHÔNG NÓI (Q10) |
| Giá trị xuất bán, doanh nghiệp thương mại | 632 2.2.1 Nợ: "Trị giá vốn của hàng hóa đã xuất bán trong kỳ" (1557). 611 Có: "giá gốc hàng hóa xuất bán và hàng hóa gửi đi bán (chưa được xác định là đã bán trong kỳ)" (1382-1384) | Nợ 632 / Có 611 | Suy ra (chữ hai bên cùng khoản, nhưng 611 Có còn nói cả hàng gửi bán, xem dòng dưới) |
| Hàng gửi đi bán chưa xác định là đã bán, cuối kỳ | 157 Nợ: "Cuối kỳ kết chuyển trị giá hàng hóa, thành phẩm đã gửi đi bán chưa được xác định là đã bán cuối kỳ" (1139-1141). 632 2.2.1 Có: "Kết chuyển giá vốn của hàng hóa đã gửi bán nhưng chưa được xác định là tiêu thụ" (1561-1562) | Nợ 157 / Có 632 | Khớp, chỉ doanh nghiệp thương mại; sản xuất (2.2.2) không có dòng này: KHÔNG NÓI |
| Giá trị nguyên liệu, vật liệu xuất sử dụng (doanh nghiệp sản xuất) | 611 Có: "Giá gốc ... xuất sử dụng trong kỳ" (1382-1383) | Có 611; bên Nợ KHÔNG NÓI. Đề xuất Nợ 631 (631 1.c nêu "Chi phí nguyên liệu, vật liệu trực tiếp", dòng 1406), hoặc 154 hay 642 theo mẫu 07-VT của TT133 (CT133 mẫu 07-VT: "154 hoặc 631, 642, 242", tom-tat-cho-thiet-ke.md dòng 41) | KHÔNG NÓI (Q10) |
| Giá thành thành phẩm nhập kho (doanh nghiệp sản xuất) | 632 2.2.2 Nợ: "Trị giá vốn của thành phẩm sản xuất xong nhập kho và dịch vụ đã hoàn thành" (1574). 631 Có: "Giá thành sản phẩm nhập kho, dịch vụ hoàn thành kết chuyển vào tài khoản 632" (1468-1469) | Nợ 632 / Có 631 | Khớp |
| Thành phẩm tồn cuối kỳ | 155 Nợ: "Kết chuyển trị giá thực tế của thành phẩm tồn kho cuối kỳ" (1009-1010). 632 2.2.2 Có: "Kết chuyển giá vốn của thành phẩm, dịch vụ tồn kho cuối kỳ vào bên Nợ TK 155 'Thành phẩm'; TK 154" (1576-1577) | Nợ 155 / Có 632 | Khớp |
| Dở dang cuối kỳ | 154 Nợ: "Kết chuyển chi phí sản xuất, kinh doanh dở dang cuối kỳ" (936-937). 631 Có: "Chi phí sản xuất, kinh doanh sản phẩm, dịch vụ dở dang cuối kỳ kết chuyển vào tài khoản 154" (1470-1471) | Nợ 154 / Có 631 | Khớp |
| Kết chuyển giá vốn | 632 2.2.1 Có: "Kết chuyển giá vốn của hàng hóa đã xuất bán vào bên Nợ tài khoản 911" (1565-1566); 2.2.2 Có: "... vào bên Nợ TK 911" (1580-1581) | Nợ 911 / Có 632 | Khớp |
| Dự phòng giảm giá hàng tồn kho | 632 Nợ 2.2.1 và 2.2.2: "Số trích lập dự phòng giảm giá hàng tồn kho" (1558-1559, 1572-1573); Có: hoàn nhập (1563-1564, 1578-1579) | Như kê khai thường xuyên, không phụ thuộc phương pháp. Nợ 632 / Có 2294 và đảo lại (cặp của 2294 xem TK99 3.4, dòng 2066 ff.) | Khớp |

Cuối kỳ có điều kiện đúng: sau các bút toán trên, 611 hết số dư, đúng chữ "Tài khoản 611 không có số dư cuối kỳ" (TK133 1387). Điều đó đúng vì xuất = đầu + nhập − tồn cuối, nên tổng bên Nợ 611 (tồn đầu + mua) bằng tổng bên Có 611 (tồn cuối + xuất + trả lại); đây là phép kiểm tự động khi chốt kỳ (nếu 611 còn dư thì không cho chốt).

### 4.5 Kiểm kê định kỳ, chế độ TT99 (cách b khoản 13)

**LUẬT KHÔNG NÓI bút toán** (Q9). Đã tìm: không có Tài khoản 611, 631 trong TT99 (`vn_tt99_2025.json` cũng không có, TK99 mục 0); các Kết cấu 151 đến 158 và 632 của TT99 chép ở TK99 không có dòng nào "kết chuyển ... tồn kho đầu kỳ" hay "cuối kỳ" (`grep "kết chuyển"` ở TK99 chỉ ra các dòng về chi phí sản xuất và bất động sản); toàn bộ 10 file Công báo TT99 chỉ có chữ "kiểm kê định kỳ" một lần, ở một mẫu sổ nói về đối chiếu tài sản (file `59652-...157899...txt` dòng 434), không phải về hàng tồn kho.

Luật chỉ cho: công thức xuất (khoản 13b), việc dùng tài khoản 15x suốt kỳ (khoản 1), và bút toán xuất của kê khai thường xuyên (mục 4.3). Đề xuất (Suy ra, chỉ dùng bút toán TT99 đã có): trong kỳ ghi nhập như bình thường (TT99 152 3.1, 156 3.1...) và KHÔNG ghi xuất; cuối kỳ ghi MỘT LẦN các bút toán xuất của mục 4.3 với số tiền tính theo công thức 13b. Sau đó số dư 152, 153, 155, 156 đúng bằng tồn kiểm kê (khớp chữ "Số dư bên Nợ: Trị giá thực tế ... tồn kho tại thời điểm kết thúc kỳ kế toán", TK99 443-445). Không cần tài khoản mới. Cách này cũng khớp thuyết minh báo cáo tài chính: luật bắt nêu "tính giá trị hàng xuất kho theo từng lần phát sinh hay ... trên cơ sở giá trị hàng tồn kho cuối kỳ" (CB 1581+1582 tr.42, file `59658-...158299...txt` dòng 1313-1315).

### 4.6 Sổ kho trong kỳ có còn ghi số lượng không

**Luật không cấm và có chỗ buộc thẻ kho ghi hằng ngày.** Điều 22 12b của TT133 chỉ nói các TÀI KHOẢN hàng tồn kho không theo dõi biến động. Thẻ kho (S08-DNN, CT133 891-927; CB 1107+1108 tr.70-72) "Theo dõi số lượng nhập, xuất, tồn, kho từng thứ ... ở từng kho"; "Hàng ngày thủ kho căn cứ vào Phiếu nhập kho, Phiếu xuất kho ghi vào các cột tương ứng trong thẻ kho. Mỗi chứng từ ghi 1 dòng, cuối ngày tính số tồn kho". Mẫu sổ không phân biệt phương pháp kế toán. 611 1.đ buộc "mở sổ chi tiết để hạch toán giá gốc hàng tồn kho mua vào theo từng thứ".

Đề xuất (Suy ra): ở `periodic`, phiếu kho và `stockLedgerEntries` vẫn ghi SỐ LƯỢNG mọi biến động (thẻ kho, tồn theo kho, truy vết). Khác `perpetual` ở GIÁ TRỊ: dòng xuất trong kỳ mang giá tạm (`isProvisionalRate` = true), phiếu xuất KHÔNG sinh bút toán (không `glEntries`); phiếu nhập mua sinh bút toán vào 611 (TT133) hoặc 15x (TT99, cách b). Phiếu kiểm kê (K2) trong chế độ này không sinh bút toán thừa thiếu: nó chỉ đặt số lượng thực kiểm làm đầu vào của lệnh chốt (luật nói kiểm kê để tính xuất, không phải để ghi thừa thiếu).

Hệ quả cho k1 mục 5: `accounting.build` của phiếu kho đọc chế độ công ty; `periodic` thì phiếu xuất và kiểm kê không sinh `glEntries`. Báo cáo "so giá trị kho với sổ cái" (K3) chỉ so được SAU khi chốt kỳ.

### 4.7 Lệnh "Kết chuyển cuối kỳ" (chạy thế nào)

Một lệnh cho một kỳ (kỳ chốt của công ty, mặc định tháng, Q11), chạy nền theo cụm mặt hàng (`@nocobase/jobs`, architecture.md), idempotent. Bảng mới `stockPeriodClosings` (kỳ, trạng thái Draft/Running/Completed/Failed, người chạy, thời điểm, số mặt hàng) và `stockPeriodClosingItems` (kỳ, mặt hàng, số lượng và giá trị tồn đầu, nhập, xuất, tồn cuối, tài khoản đối ứng đã dùng). Chứng từ ghi sổ là loại `stockPeriodClosing`, một chứng từ cho cả kỳ.

1. **Điều kiện.** Kỳ trước đã chốt. Không còn lệnh tính lại chờ hoặc đang chạy (k1 mục 7). Mỗi (mặt hàng, kho) có tồn hoặc có phát sinh trong kỳ phải có phiếu kiểm kê K2 đã ghi sổ ở ngày cuối kỳ, vì luật buộc kiểm kê "cuối mỗi kỳ kế toán" (CTG 531-533, TT99 CTG 247-250). Thiếu thì chặn, liệt kê các cặp thiếu.
2. **Tồn cuối kỳ** = số lượng kiểm kê × giá theo phương pháp tính giá của mặt hàng: `Weighted Average (Period)` đơn giá kỳ (3.3); `FIFO` lấy lớp nhập mới nhất đủ số lượng kiểm kê; `Specific Identification` số lượng kiểm kê từng lô × giá lô; `Retail` giá bán × (1 − tỷ lệ). Thêm vào đó thất thoát không có phiếu thể hiện qua bước 3.
3. **Giá trị và số lượng xuất** = đầu + nhập − tồn cuối, theo mặt hàng, đúng công thức của luật. Phần chênh giữa xuất theo công thức và xuất đã có phiếu là "thất thoát chưa có phiếu", nằm trong giá trị xuất (luật không tách, TT133 12b) và ghi thành một cột riêng ở `stockPeriodClosingItems` để kế toán thấy.
4. **Gán lại giá cho dòng xuất trong kỳ** để sổ kho khớp: đơn giá = giá trị xuất theo công thức / số lượng xuất theo công thức, cộng chênh lệch làm tròn vào dòng xuất cuối; `isProvisionalRate` = false.
5. **Ghi bút toán.** TT133: các cặp ở mục 4.4 (đầu kỳ, xuất, tồn cuối, kết chuyển giá vốn), một chứng từ ghi ngày cuối kỳ. TT99: các bút toán xuất của mục 4.3 với số tiền theo bước 3 (Q9). Tài khoản đối ứng theo nơi dùng: LUẬT KHÔNG NÓI cách chia xuất cuối kỳ giữa 632, 621, 623, 627, 641, 642, 154 (Q10). Đề xuất: chia theo nơi dùng ghi ở các phiếu xuất (số lượng phiếu × đơn giá xuất); phần thất thoát chưa có phiếu và phần chênh làm tròn vào tài khoản đối ứng mặc định của loại hàng (156 thì 632, 152 hoặc 153 thì 631 ở TT133 hoặc 632 ở TT99). Bảng đề xuất chia hiện cho kế toán xem và sửa trước khi bấm ghi, không có nút nào ngoài nút ghi.
6. **Khoá kỳ**: tạo phiếu khoá sổ kho (k1 mục 7) và đặt kỳ ở `stockValuationPeriods` thành Closed. Ghi lùi vào kỳ đã chốt bị chặn như mọi kỳ đã khoá.
7. **Kiểm cuối**: 611 hết số dư (chỉ TT133); tổng giá trị tồn các tài khoản 15x bằng tổng tồn cuối ở bước 2.

Các phương pháp chạy kèm kê khai thường xuyên (`Weighted Average (Period)`, `Book Rate`, `Standard Cost`) dùng cùng lệnh nhưng không có bước 1 về kiểm kê, vì tồn đã có trên sổ; lệnh chỉ làm bước 2 đến 4 và ghi lại bút toán theo k1 mục 8.5.

### 4.8 Báo cáo nào đổi

| Báo cáo | Thay đổi khi `periodic` |
|---|---|
| Thuyết minh báo cáo tài chính | Phải nêu phương pháp. TT133: "Phương pháp hạch toán hàng tồn kho: Nêu rõ áp dụng phương pháp kê khai thường xuyên hay phương pháp kiểm kê định kỳ" (CB 1103+1104 tr.59, tt133full.txt dòng 7061-7062). TT99: "Nêu rõ doanh nghiệp tính giá trị hàng xuất kho theo từng lần phát sinh hay tính giá trị hàng xuất kho trên cơ sở giá trị hàng tồn kho cuối kỳ" (CB 1581+1582 tr.42). Cả hai cũng buộc nêu phương pháp tính giá (đích danh, bình quân, FIFO, giá bán lẻ...). Lấy từ ô công ty, không nhập tay |
| Sổ chi tiết vật liệu, dụng cụ, sản phẩm, hàng hoá (S10-DN, S06-DNN) | Cột xuất theo số lượng hằng ngày, theo giá trị chỉ sau chốt kỳ (LUẬT KHÔNG NÓI cách trình bày giữa kỳ; đề xuất để trống cột giá trị xuất, ghi chú "chờ chốt kỳ") |
| Bảng tổng hợp chi tiết (S11-DN, S07-DNN) | Đối chiếu với Sổ Cái 152, 153, 155, 156 chỉ ở đầu và cuối kỳ (TT133 12b); phát sinh Nợ và Có trong kỳ của các tài khoản này là các bút toán kết chuyển (CT133 880-901) |
| Thẻ kho (S12-DN, S08-DNN) | Không đổi (mục 4.6) |
| Báo cáo tồn kho, giá trị tồn (K3) | Giữa kỳ hiển thị giá tạm, dán nhãn "tạm tính" |
| So giá trị kho với sổ cái (K3) | Chỉ so được sau khi chốt |
| Bảng cân đối kế toán, báo cáo kết quả kinh doanh | Không đổi cách lập; số liệu có sau chốt kỳ |
| Bảng phân bổ nguyên liệu, công cụ (07-VT) | Chỉ xuất ra sau chốt kỳ |

### 4.9 Đổi phương pháp

- Trục B: TT133 "phải được thực hiện nhất quán trong niên độ kế toán" (CTG 500-502); TT99 "nhất quán giữa các kỳ kế toán, trừ khi có sự thay đổi chính sách kế toán" (CTG 224-225). Đề xuất chung cho hai chế độ: đổi chỉ từ ngày đầu niên độ (fiscalYears), qua lệnh "Đổi phương pháp kế toán hàng tồn kho từ ngày" có ghi nhật ký (bảng `inventoryMethodChanges`: ngày hiệu lực, giá trị cũ và mới, người đổi, lý do). Điều kiện: niên độ đích chưa có chứng từ kho ghi sổ ngoài tồn đầu kỳ. Thời điểm đổi của TT99: LUẬT KHÔNG NÓI (Q12), TT99 cho phép "thay đổi chính sách" mà không nêu ngày; chọn đầu niên độ để khớp TT133 và D9(c).
- Hồi tố: LUẬT KHÔNG NÓI trong các nguồn đã tải (chuẩn mực về thay đổi chính sách kế toán không có trong `storage/legal-sources/`). Đề xuất không hồi tố: số dư đầu niên độ mới là số dư cuối niên độ trước.
- Trục A theo từng mặt hàng đã có quyết định D9(c) ở k1 mục 10: chỉ từ đầu năm tài chính, qua lệnh "đổi phương pháp từ ngày", có nhật ký; dòng sổ cũ giữ dấu `valuationMethod` của nó.

### 4.10 Ghép trục A với trục B

| Phương pháp tính giá | `perpetual` | `periodic` | Lý do |
|---|---|---|---|
| Moving Average | có | KHÔNG | cần giá trị từng lần xuất để tính lại bình quân sau mỗi lần nhập; `periodic` không ghi giá trị xuất trong kỳ (Suy ra) |
| Weighted Average (Period) | có | có | tồn cuối = kiểm kê × đơn giá kỳ |
| FIFO | có | có | tồn cuối lấy từ các lô nhập mới nhất |
| Specific Identification | có | có | kiểm kê theo lô |
| Retail | có | có | tồn cuối = giá bán × (1 − tỷ lệ) |
| Standard Cost, Book Rate | có | KHÔNG | TT133 Điều 27 1.e nói giá hạch toán chỉ ở kê khai thường xuyên (155); chưa có chữ cho `periodic` ở 152 nên đề xuất cùng quy tắc (Suy ra) |

Cổng kiểm khi lưu chế độ công ty và khi lưu mặt hàng (mục 1.2) thêm cột này.

## 5. LUẬT KHÔNG NÓI: câu hỏi cho điều phối

| # | Câu hỏi | Đề xuất |
|---|---|---|
| Q1 | Bình quân sau mỗi lần nhập và FIFO: gộp theo mặt hàng hay theo cặp (mặt hàng, kho)? Luật chỉ nói "từng mặt hàng" | Giữ theo cặp như ERPNext (khoá nóng khi gộp); chỉ bình quân cuối kỳ gộp mọi kho (D9a) |
| Q2 | Giá bán lẻ: tính giá xuất theo từng lần xuất (R1) hay tồn cuối kỳ rồi suy xuất (R2)? Hai thông tư viết "giá xuất" nhưng TT133 mở bằng "xác định giá trị hàng tồn kho cuối kỳ" | R1; R2 chỉ làm sau nếu chủ dự án muốn |
| Q3 | Giá bán lẻ: "bộ phận bán lẻ" là gì; giá bán lấy ở đâu; giá có thuế hay không; thiếu giá thì sao | Kho (có nhóm hàng); bảng giá của dòng tỷ lệ rồi `items.standardPrice`; giá chưa thuế; thiếu giá thì chặn |
| Q5 | Chi phí chuẩn: chênh lệch hạch toán vào đâu | S1: chốt bằng hệ số như giá hạch toán (cách duy nhất luật hướng dẫn cho "giá định mức"). S2 (như ERPNext) cần tài khoản chênh lệch mới |
| Q6 | Giá hạch toán: hệ số theo mặt hàng hay nhóm hàng; mở cho 153, 156? | Theo mặt hàng; không mở 153, 156 |
| Q7 | Bình quân cuối kỳ: nhập khác (thừa kiểm kê, góp vốn), hàng bán trả lại, trả hàng mua tính thế nào; kỳ chốt; mở lại kỳ | Mục 3.3 điểm 1 và 5; kỳ tháng (D9b) |
| Q8 | Đích danh: ngưỡng "ít mặt hàng"; lô nhận nhiều giá; tồn âm lô | Không chặn theo số mặt hàng; một lô một giá; cấm tồn âm lô |
| Q9 | Kiểm kê định kỳ TT99 (cách b): bút toán; ngày ghi | Dùng bút toán xuất của kê khai thường xuyên ghi một lần cuối kỳ, không có tài khoản mới; ngày cuối kỳ |
| Q10 | Kiểm kê định kỳ TT133: các cặp "KHÔNG NÓI" ở mục 4.4 (151 đầu và cuối kỳ; 157 đầu kỳ; đối ứng của mua hàng, trả lại, chi phí sản xuất; đối ứng của nguyên liệu xuất sử dụng); cách chia xuất cuối kỳ theo nơi dùng | Như cột "đề xuất" ở mục 4.4 và 4.7 bước 5; kế toán xem và sửa bảng chia trước khi ghi |
| Q11 | Kỳ kiểm kê bắt buộc bằng kỳ chốt giá (tháng)? Luật chỉ nói "cuối mỗi kỳ kế toán" | Tháng, cho công ty đặt quý hoặc năm nếu kỳ kế toán của họ là quý hoặc năm |
| Q12 | Thời điểm và hồi tố khi đổi phương pháp (đặc biệt TT99 "thay đổi chính sách") | Chỉ từ đầu niên độ, không hồi tố |

Q4 (thiếu giá bán lẻ) đã gộp vào Q3.

## 6. Điều chỉnh các tài liệu k1 và k-thiet-lap

Việc phải sửa khi duyệt tài liệu này: (1) k1 mục 8.5 điểm 4 và mục 10b: giá đích danh chuyển từ K6 lên K1b, giá bán lẻ và chi phí chuẩn cùng làm ở K1 (đã ghi ở 10b), thêm `Book Rate`; (2) k1 dòng 343: sửa câu "Nợ/Có 632 và tài khoản kho" theo mục 3.3; (3) k1 mục 2 bảng `stockLedgerEntries`: thêm bốn cột (mục 2), chuyển `batchNo`, `hasBatchNo` sang K1b; (4) k-thiet-lap dòng 245: `enablePerpetualInventory` thành suy ra từ `inventoryAccountingMethod`; (5) k-thiet-lap dòng 21: danh sách `valuationMethod` thành bảy giá trị ở mục 1.2.

## 7. Bảng việc cần làm

Cột "đợt": K1 = lõi server (kê khai thường xuyên); K1b = sau K2, làm cùng lô hàng (k1 10b); K1c = sau K2, cần phiếu kiểm kê của K2 (đề xuất đặt tên đợt mới cho kiểm kê định kỳ); K2, K3, K4 theo kho-plan.

| # | Thứ cần làm | Bảng hoặc cột mới | Đợt | Nguồn luật | ERPNext |
|---|---|---|---|---|---|
| 1 | Cổng chọn phương pháp theo chế độ và loại hàng; mặt hàng không còn hợp lệ khi đổi chế độ | hằng trong code, kiểm khi lưu mặt hàng và công ty | K1 | TT99 khoản 9; TT133 Điều 24 1.c, 25 1.c, 27 1.đ, 28 1.c | Có ô 4 giá trị, không theo chế độ |
| 2 | Giao diện `ValuationStrategy` mở rộng | `stockLedgerEntries.retailPrice`, `bookRate`, `bookValueDifference`, `returnAgainstDetailNo` | K1 | k1 8.5 | Không (tách hàm khác) |
| 3 | Giá đích danh với lô tối thiểu | `batches`, `stockBatchBins`, `items.hasBatchNo`, `stockLedgerEntries.batchNo`, `hasBatchNo`, chỉ mục lô | K1b | TT99 9a; TT133 8a; CM02 đoạn 14 | Một phần (định giá theo lô, bình quân trong lô) |
| 4 | Bình quân sau mỗi lần nhập | không | K1 | TT99 9b; TT133 8b | Có |
| 5 | Bình quân cuối kỳ (rà lại) | `stockValuationPeriods`, `stockValuationPeriodItems`, `isProvisionalRate` | K1 | TT99 9b; TT133 Điều 24 1.c | Không |
| 6 | FIFO | `stockQueue` | K1 | TT99 9c; TT133 8c | Có |
| 7 | Giá bán lẻ | `retailMarginRates`, `stockLedgerEntries.retailPrice` | K1 | TT99 9d; TT133 Điều 28 1.c | Không |
| 8 | Chi phí chuẩn (S1) | `itemStandardCosts` loại `standard` | K1 | TT99 9đ; TT99 TK155 1.e (giá tạm tính) | Có, cơ chế khác |
| 9 | Giá hạch toán, giá tạm tính, hệ số | `itemStandardCosts` loại `book`, `bookRate`, `bookValueDifference`, cột giá trị hạch toán ở `stockValuationPeriodItems` | K1 | TT133 Điều 24 1.d, 27 1.e; TT99 TK152 1.c, TK155 1.e; mẫu 07-VT | Không |
| 10 | Ô phương pháp kế toán hàng tồn kho của công ty và nhật ký đổi | `companies.inventoryAccountingMethod`, `inventoryMethodChanges` | K1 | TT133 Điều 22 khoản 12; TT99 khoản 13 | Không (chỉ bật tắt kho liên tục) |
| 11 | Bút toán nhập mua vào 611 (TT133) khi `periodic` | bộ dựng bút toán của hoá đơn mua và phiếu nhập chọn 611 | K1c, K4 | TT133 Điều 60 | Không |
| 12 | Lệnh kết chuyển cuối kỳ (cả hai chế độ) | `stockPeriodClosings`, `stockPeriodClosingItems`, loại chứng từ `stockPeriodClosing` | K1c | TT133 Điều 22 12b, Điều 60, 61, 62; TT99 khoản 13b | Không |
| 13 | Phiếu kiểm kê không sinh bút toán trong `periodic` | cờ trong bộ dựng bút toán K2 | K2 | TT133 Điều 22 12b | Không |
| 14 | Phiếu xuất không sinh bút toán trong `periodic` | cờ trong bộ dựng bút toán K1 | K1c | TT133 Điều 22 12b; Điều 60 1.d | Không |
| 15 | Đổi phương pháp từ đầu niên độ; lệnh đổi phương pháp mặt hàng | `inventoryMethodChanges`, `valuationMethodChanges` (D9c) | K1 | TT133 Điều 24 1.c; TT99 khoản 9 và 13 | Chặn đổi khi có dòng sổ, không có lệnh |
| 16 | Báo cáo đổi: thuyết minh, sổ chi tiết, tổng hợp chi tiết, so sổ cái, 07-VT | không có bảng mới | K3 | TT133 thuyết minh (5); TT99 thuyết minh; S06, S07, S10, S11; 07-VT | Không |
| 17 | Báo cáo rà tỷ lệ lợi nhuận biên | không có bảng mới | K3 | TT99 9d ("hợp lý") | Không |

## 8. Quyết định của điều phối (15/12/2026)

Các câu ở mục 5 luật không nói. Điều phối quyết như sau. Mỗi chỗ suy ra phải có ghi chú trên màn hình, ở ô chọn hoặc trên
bảng xem trước, nói rõ "luật không quy định, phần mềm làm như sau".

| Câu | Quyết định |
|---|---|
| Q1 | Theo đề xuất: bình quân sau mỗi lần nhập và FIFO tính theo cặp mặt hàng và kho, như ERPNext. Chỉ bình quân cuối kỳ gộp mọi kho (D9a). |
| Q2 | R1: giá bán lẻ tính trên từng lần xuất. |
| Q3 | Theo đề xuất: "bộ phận bán lẻ" là kho (lấy theo cây kho) kết hợp nhóm hàng. Giá lấy từ bảng giá của dòng tỷ lệ, rồi đến giá bán chuẩn; giá chưa thuế; thiếu giá thì chặn ghi sổ. |
| Q5 | S1: dùng giá chuẩn làm giá tạm trong kỳ, cuối kỳ chốt bằng hệ số chênh lệch. Không thêm tài khoản chênh lệch. |
| Q6 | Theo đề xuất: hệ số tính theo mặt hàng; chỉ áp cho 152 và 155, không mở cho 153 và 156. |
| Q7 | Theo mục 3.3 điểm 1 và 5. Kỳ là tháng. Chỉ mở lại được kỳ đã chốt khi kỳ sau chưa chốt. |
| Q8 | Theo đề xuất: không chặn theo số mặt hàng; mỗi lô một giá; cấm tồn âm theo lô. |
| Q9 | Theo đề xuất: dùng bút toán xuất của kê khai thường xuyên, ghi một lần vào ngày cuối kỳ. |
| Q10 | Theo đề xuất ở mục 4.4 và 4.7 bước 5. Kế toán xem và sửa bảng chia xuất theo nơi dùng trước khi ghi sổ. |
| Q11 | Kỳ kiểm kê bằng kỳ kế toán của công ty: tháng, quý hoặc năm. |
| Q12 | Chỉ đổi phương pháp từ đầu niên độ, không hồi tố. |

Thứ tự đợt: K1a gồm lõi sổ kho, bình quân sau mỗi lần nhập, FIFO, cổng chọn phương pháp, tài khoản kho, bút toán, tính lại
giá vốn, khoá sổ và ô phương pháp của công ty. Sau đó đến K1b, gồm bình quân cuối kỳ, giá bán lẻ, chi phí chuẩn và giá
hạch toán. K2 là chứng từ kho. K1c là kiểm kê định kỳ và đích danh cùng lô, sau K2.

> **18/12/2026:** Q12 "không hồi tố" sai với đổi tự nguyện (VAS 29 đoạn 10b). Xem `luat-ho-i-to-gia-kho.md` mục 9.
>
> 18/12/2026: chủ dự án quyết chọn một lần lúc thiết lập, bỏ lệnh đổi (Q12 không còn dùng).
