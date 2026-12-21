# K57d: nối Kho với Tài sản (đặc tả ngắn, phase 1, 20/12/2026)

Ba việc: sửa chữa tài sản dùng vật tư kho; vốn hoá thẻ gộp có vật tư kho; phiếu nhận hàng nhận mặt hàng là tài sản cố định (mỗi đơn vị một thẻ nháp).
Nền: `docs/design/kho-fields/k7-chat-luong-chot-ky-tai-san.md` mục C và "Điều phối đã chốt" (18/12/2026). Phần này chỉ thêm cái khoá sổ cần để viết mã,
và nêu **chỗ lệch** với mục C (mục 8). Mã phase 1 là file mới: `server/assets/{stock-link-names,stock-link-errors,stock-rows,repair-stock,capitalization-stock,receipt-assets}.ts`,
migration `202612270100_asset_stock_link`, test `tests/server/asset-stock-link.test.ts` và `tests/database/asset-stock-link-migration.test.ts`.

## 0. Chỗ "TS0" có sẵn: không trùng

"TS0" là mã đợt "Tài sản không cần Kế toán" (`docs/design/tai-san-khong-ke-toan.md`), **không phải một phiếu**. Cái giống "ghi tăng" trong đó là nút
**"Khai nguyên giá"** (`POST /api/assets/:id/declareCost`, `server/assets/declare-cost.ts`, `client/pages/accounting/assets/asset-actions.tsx:189`): thẻ đã duyệt khi Kế toán
tắt không có nguyên giá, khai một lần, không bút toán. Hai mẫu in TS0 (`asset-chuan`, `assetRepair-chuan`; `.agents/rules/print.md` mục "Thẻ tài sản và phiếu sửa chữa")
ẩn bảng tài chính khi Kế toán tắt.

Nối vào, không làm lại:
- Thẻ do **phiếu nhận** làm ra có sẵn nguyên giá (Kế toán bật) nên không đi qua "Khai nguyên giá": `declareCost` chỉ nhận thẻ đã duyệt, `netPurchaseAmount = 0`,
  không `purchaseInvoice`. Thêm `purchaseReceipt` vào điều kiện ấy ở phase 2 (một dòng) để thẻ của phiếu nhận không bị khai đè khi giá bằng 0.
- Khi Kế toán tắt, `asset-rules.ts` đặt mọi số của thẻ về 0 (`booksOff`), nên thẻ làm từ phiếu nhận cũng không có giá; sau này bật Kế toán thì khai bằng đúng nút cũ.
- Mẫu in `assetRepair-chuan` thêm khối "Vật tư đã dùng" bằng cách thêm vào `HIDE_EMPTY_TABLE` của `scripts/print/build-document-templates.ts` (phase 2); số tiền ẩn khi Kế toán tắt như bảng hoá đơn.
- Không thêm loại phiếu mới, không đụng `declareCost`.

## 1. Cách app tính "Kế toán tắt"

Kế toán tắt chỉ **giấu** màn hình; sổ cái vẫn ghi ngầm (kho đã làm vậy cho bán hàng và mua hàng: `tests/server/sales-without-accounting.test.ts:226`). Hai hệ quả cho K57d:
- Dòng vật tư của sửa chữa **không bắt chọn tài khoản** khi Kế toán tắt; bút toán ngầm đi vào `stockAdjustmentAccount` của công ty (632 trong biểu đồ TT99), như mọi phiếu kho không nêu đối ứng.
- Sửa chữa khi Kế toán tắt không vốn hoá (`deriveRepair` ép `capitalize = false`), vốn hoá thẻ gộp đóng khi Kế toán tắt (TS0). Nên chỉ **sửa chữa có vật tư** và **phiếu nhận tài sản** chạy khi Kế toán tắt; công tắc `assetStock` vì vậy **không cần `accounting`**: `needs: ['stock', 'fixedAssets']`
  (mục C7 của k7 ghi cần `accounting`, sửa lại theo lệnh "Tài sản phải chạy được khi Kế toán tắt"). Phần vốn hoá của công tắc đóng theo `typesNeeding assetCapitalization: ['accounting']` đã có.

## 2. Bảng và cột (migration `202612270100_asset_stock_link`)

| Bảng | Cột mới |
|---|---|
| `assetRepairStockItems` (dòng của `assetRepairs`, khoá `stockItems`) | `itemCode`, `itemName`, `warehouse`, `consumedQuantity`, `valuationRate`, `totalValue`, `batchNo`, `serialNo`, `expenseAccount`, `costCenter` |
| `assetRepairs` | `consumedItemsCost` (mặc định 0) |
| `assetCapitalizationStockItems` (dòng của `assetCapitalizations`, khoá `stockItems`) | `itemCode`, `itemName`, `warehouse`, `stockQty`, `stockUom`, `valuationRate`, `amount`, `batchNo`, `serialNo`, `costCenter`, `purchaseReceiptItem` |
| `assetCapitalizations` | `stockItemsTotal` (mặc định 0) |
| `assets` | `purchaseReceipt`, `purchaseReceiptItem` (có chỉ mục) |
| `purchaseReceiptItems` | `isFixedAsset` (mặc định false), `assetCategory`, `assetLocation` |

`expenseAccount` và `costCenter` của dòng sửa chữa không phải cột ERPNext (ERPNext đọc từ dòng Stock Entry); app không có Stock Entry nên giữ ngay trên dòng.
Không cột nào có khoá ngoại; `down` bỏ đúng những gì `up` tạo. Khoá `stockItems` và các trường đầu phiếu phải được khai vào `createAssetRepairType`, `createAssetCapitalizationType`,
loại `asset` (hai trường `purchaseReceipt*`) và dòng phiếu nhận (ba trường) ở phase 2: phase 1 không sửa file cũ nên test ghi dòng thẳng vào bảng.

## 3. Sửa chữa có vật tư (`repair-stock.ts`)

ERPNext: `asset_repair.py` `stock_items` (65), `calculate_consumed_items_cost` (218-223), `calculate_total_repair_cost` (228-229), `on_submit` (231), `decrease_stock_quantity` (329-368: **Stock Entry Material Issue** gắn
`asset_repair`, ngày giờ = `completion_date`, `set_posting_time`), `set_consumed_items_cost_from_stock_entry` (370-392), `validate_serial_no` (395), `on_cancel` (254) và `cancel_stock_entry` (270). Bút toán: `services/gl_composer.py:31` (chi phí hoá đơn), `:77` (vật tư).

Luồng: người dùng thêm dòng vật tư vào phiếu sửa chữa nháp → đặt `repairStatus = completed` → duyệt.
- **Kiểm** (`deriveRepairStock`, gọi ở `lines` của luật và trước bước duyệt): mặt hàng là hàng kho và không phải tài sản, đang dùng; kho tồn tại; số lượng > 0; số serial khớp số lượng khi có nêu; khi vốn hoá mà công ty kê khai định kỳ → từ chối `ACCOUNTING_ASSET_STOCK_PERIODIC_CAPITALIZE` (không có bút toán lúc xuất nên không đưa được giá trị vào nguyên giá); khi không vốn hoá và Kế toán bật thì `expenseAccount` của dòng **mặc định là tài khoản chi phí khấu hao của nhóm tài sản (rồi của công ty)**, tức tài khoản theo nơi sử dụng tài sản (`depreciationAccounts().debit`); người dùng đổi được (kể cả 2413, 242 để phân bổ); chỉ khi không có tài khoản nào thì mới từ chối `ACCOUNTING_ASSET_STOCK_ACCOUNT`. Kế toán tắt hoặc vốn hoá: ô này để trống.
- **Duyệt** (`registerRepairStock` đặt bước thay cho bước ghi sổ mặc định của `assetRepair`): (1) `StockLedgerService.post` ghi một dòng sổ kho cho mỗi dòng vật tư (`voucherType = assetRepair`, `voucherId` = id phiếu, `voucherDetailNo` = id dòng, ngày = `completionDate`, xuất kho); giá vốn thực do sổ kho tính (phương pháp của công ty), thiếu tồn thì cả bước lùi;
  (2) `PostingService.post` ghi bút toán (`buildRepairWithStock` = bút toán hoá đơn cũ + bút toán từng dòng vật tư từ `buildStockGl`); (3) `afterRepairStockStep` ghi lại `valuationRate`, `totalValue` từng dòng từ sổ kho, `consumedItemsCost`, `totalRepairCost = repairCost + consumedItemsCost`. Vì `posting.afterStep` chạy **trước** `onStep` (`server/process/engine.ts`),
  `applyRepair` hiện có đọc `totalRepairCost` đã gồm vật tư và cộng vào `totalAssetCost`, `additionalAssetCost`, `valueAfterDepreciation` của thẻ mà không phải sửa.
- **Huỷ**: bước huỷ đảo bút toán rồi `StockLedgerService.cancel` (dòng cũ `isCancelled`, thêm dòng đảo); `applyRepair(-1)` trừ lại phần nguyên giá. Không có phiếu kho nào khác để huỷ lẻ (ERPNext `stock_entry.py` cấm huỷ riêng; ở đây không có phiếu riêng).
- **Bút toán** (dòng sổ kho tính `stockValueDifference`, bên đối ứng do `repairStockComposer`): không vốn hoá: **Nợ** `expenseAccount` của dòng (mặc định tài khoản chi phí theo nơi dùng: TT99 thường 6274, TT133 6422/6421 theo nhóm) / **Có** 152 hoặc 153, theo giá vốn thực. Vốn hoá (nâng cấp, cải tạo làm tăng nguyên giá): **Nợ 241 (2414 TT99, 2413 TT133) / Có 152**, rồi cùng bước hoàn thành **Nợ 211 / Có 241**; hai dòng sau do `StockGlComposer.extraLines` trả về trong `buildStockGl`, nên gắn với dòng sổ kho và `rewriteStockGl` tính lại cả ba dòng cùng nhau. Thẻ chỉ cộng nguyên giá ở bước hoàn thành (`applyRepair`). Kê khai định kỳ: không bút toán.
- Chỗ lệch ERPNext: ERPNext ghi Stock Entry (Nợ chi phí / Có kho) rồi Asset Repair (Có chi phí / Nợ nguyên giá); thông tư thắng nên ở đây đi qua 241 như mục 8.

## 4. Vốn hoá thẻ gộp có vật tư (`capitalization-stock.ts`)

ERPNext: `asset_capitalization.py` `stock_items` (asset_capitalization_stock_item), `validate_consumed_stock_item` (256), `validate_source_mandatory` (338), `calculate_totals` (403), `update_stock_ledger` (429-444, **không qua Stock Entry**, dòng sổ kho riêng),
`get_target_account` (467), `add_to_target_asset_cost` (494); bút toán `services/gl_composer.py:45` (vật tư: Có tài khoản kho, `-stock_value_difference`), `:124` (Nợ đích).
- Luồng giữ nguyên: đích là thẻ gộp nháp, ít nhất một trong ba nguồn (thẻ, dịch vụ, **vật tư**: sửa `ACCOUNTING_ASSET_CAP_SOURCE_REQUIRED` ở phase 2 để tính cả dòng vật tư).
- Duyệt: `registerCapitalizationStock` ghi dòng sổ kho (`voucherType = assetCapitalization`), rồi bút toán (`buildCapitalizationWithStock`), rồi `afterCapitalizationStockStep` ghi `amount`, `valuationRate` từng dòng, `stockItemsTotal`, và đặt `totalValue = assetItemsTotal + serviceItemsTotal + stockItemsTotal` (cũng `targetIncomingRate`)
  **trước** `addToTarget` của bước hiện có, nên thẻ đích nhận cả phần vật tư.
- Bút toán: **Nợ** tài khoản đích (241 CWIP nếu nhóm của đích bật CWIP, không thì 211; `capitalizationTargetAccount`) / **Có** 152 theo giá vốn thực, mỗi dòng vật tư một cặp dòng; cộng với bút toán thẻ và dịch vụ cũ (Có nguyên giá, Nợ hao mòn, Có chi phí dịch vụ, Nợ đích).
- Đóng khi Kế toán tắt (TS0). Kê khai định kỳ: từ chối như mục 3.
- Không làm: "gom dòng cùng mặt hàng chia giá" (`split_valuation_rate_for_grouped_stock_items`, 197): app giữ mỗi dòng với số serial/lô riêng; giá vốn lấy từ sổ kho nên không cần chia.

## 5. Phiếu nhận mặt hàng tài sản (`receipt-assets.ts`)

ERPNext: `buying_controller.py` `auto_make_assets` (1897), `make_asset` (1961), `update_fixed_asset` (2011), `validate_asset_return` (705); `purchase_receipt.py:313` (`is_fixed_asset` và CWIP); `purchase_receipt/services/gl_composer.py` (tài sản nhận chưa hoá đơn).
- Dòng phiếu nhận có `isFixedAsset`, `assetCategory`, `assetLocation` (đều do mặt hàng điền; vị trí bắt buộc khi mặt hàng tự tạo thẻ). Dòng **không vào sổ kho**; bỏ chặn `isStockItem` của `receipt.ts:218` riêng cho loại này (phase 2).
- Khi duyệt phiếu: mỗi đơn vị một thẻ nháp (một thẻ cho cả lô nếu mặt hàng gộp), `purchaseReceipt` và `purchaseReceiptItem` trên thẻ, số lượng nguyên (`applyReceiptAssetRow`), tạo trong giao dịch của phiếu bằng tên người duyệt, đếm số thẻ đã tạo nên bước thứ hai chỉ thêm phần thiếu (`planReceiptAssets`, `makeReceiptAssets`).
- **Bút toán** (quy ước đã chốt 7: Có 331 tạm, không dùng ô `assetReceivedButNotBilled`): **Nợ** 211 (hoặc 241 khi nhóm bật CWIP) / **Có** tài khoản phải trả nhà cung cấp (đánh dấu tạm), theo `baseNetAmount` của dòng; ngoại tệ giữ số tiền của dòng bên cạnh (`receiptAssetLines`, ghép vào `buildReceiptLines` ở phase 2 cùng chỗ `booked` của dòng hàng).
- Hoá đơn mua nối với dòng phiếu: `planAssets` (asset-purchase.ts) trừ thêm số thẻ đã có theo `purchaseReceiptItem` (`receiptCardsOfLine`), nên hoá đơn không tạo thẻ lần hai; hoá đơn vẫn xoá phần "nhận chưa hoá đơn" bằng cơ chế hiện có của hàng kho.
- Trả hàng: phiếu nhận có thẻ đã duyệt thì không trả (`checkReceiptAssetReturn`, bản đơn giản của `validate_asset_return`; ERPNext mới hơn cho trả phần số lượng thẻ không giữ, chưa làm). Huỷ phiếu: thẻ đã duyệt chặn; thẻ nháp bị xoá nếu mặt hàng tự tạo thẻ, không thì tách khỏi phiếu (`receiptCardsOnCancel`).
- Kế toán tắt: thẻ vẫn được tạo, mọi số của thẻ 0; sổ ghi ngầm như mọi phiếu nhận.

## 6. Luật (nguyên văn, kèm file và dòng của bản chép trong `storage/legal-sources/`)

Bản chép TT99 là `tt99/congbao/59637-1-20251567-156899.txt` (TK152, TK211) và `59640-1-20251569-157099.txt` (TK241); TT133 là `tt133/tt133full.txt`.
- TT99 TK211, khoản 1 g), `59637…:1764-1766`: "Các chi phí sửa chữa, bảo dưỡng TSCĐ phát sinh thường xuyên hằng kỳ để TSCĐ hoạt động bình thường được ghi nhận vào chi phí sản xuất kinh doanh trong kỳ." và (`:1771-1774`) "Đối với các chi phí phát sinh sau ghi nhận ban đầu để nâng cấp, cải tạo làm tăng năng lực hoặc kéo dài thời gian sử dụng của TSCĐ (tăng lợi ích kinh tế của TSCĐ) thì được hạch toán tăng nguyên giá TSCĐ." → sửa chữa **không vốn hoá**: Nợ chi phí (tài khoản người dùng chọn) / Có 152; **vốn hoá**: tăng nguyên giá.
- TT99 TK152, mục 3.10, `59637…:266-268`: "Xuất nguyên liệu, vật liệu sử dụng cho hoạt động đầu tư xây dựng cơ bản hoặc sửa chữa, bảo dưỡng hoặc nâng cấp, cải tạo TSCĐ, ghi: Nợ TK 241 - Xây dựng cơ bản dở dang / Có TK 152 - Nguyên liệu, vật liệu."
- TT99 TK241, `59640…:1590-1596`: "Tài khoản 2413 - Sửa chữa, bảo dưỡng định kỳ TSCĐ … Trường hợp sửa chữa thường xuyên TSCĐ thì không hạch toán vào tài khoản này mà hạch toán ngay vào chi phí sản xuất, kinh doanh trong kỳ." "Tài khoản 2414 - Nâng cấp, cải tạo TSCĐ"; mục 3.4 (`:1831-1839`): "Kết chuyển tăng nguyên giá TSCĐ khi hoạt động cải tạo, nâng cấp TSCĐ hoàn thành … Nợ TK 211 - TSCĐ hữu hình / Có TK 241 - XDCB dở dang (2414)."
- TT99 TK211, mua sắm, `59637…:1809-1814`: "Khi mua sắm TSCĐ hữu hình … Nợ TK 211 - TSCĐ hữu hình (giá mua chưa có thuế GTGT) / Nợ TK 133 … / Có các TK 111, 112, 331, 341, 352,..." → phiếu nhận: Nợ 211 / Có 331.
- TT133 Điều 37 TK241, `tt133full.txt:2705-2706`: "Tài khoản 2413 - Sửa chữa lớn TSCĐ … Trường hợp sửa chữa thường xuyên TSCĐ thì không hạch toán vào tài khoản này"; `:2717`: Bên Nợ "Chi phí cải tạo, nâng cấp, sửa chữa lớn TSCĐ, BĐSĐT."; TK152 Bên Có, Điều 24, `:1088`: "Trị giá thực tế của nguyên liệu, vật liệu xuất kho dùng vào sản xuất, kinh doanh…". TT133 không có mục "phương pháp kế toán" cho 152 và 241, nên Nợ 241 (hoặc 211) / Có 152 là **suy ra** từ Bên Nợ 241/211 và Bên Có 152, không phải một câu ví dụ.

- TT99 TK152 mục 3.9, `59637…:264-266`: "Khi xuất kho nguyên liệu, vật liệu sử dụng vào sản xuất, kinh doanh, ghi: Nợ các TK 621, 623, 627, 641, 642,... / Có TK 152" → 621 chỉ cho sản xuất trực tiếp; sửa chữa thường xuyên đi vào chi phí theo nơi dùng (tài khoản chi phí khấu hao của nhóm tài sản), không tự gán 621.
- TT133 sửa chữa thường xuyên, `tt133full.txt:2651-2656`: "Chi phí sửa chữa, bảo dưỡng, duy trì cho TSCĐ hoạt động bình thường được hạch toán trực tiếp vào chi phí sản xuất, kinh doanh trong kỳ."; nơi dùng theo TT133 là 154/6421/6422, nên mặc định lấy tài khoản chi phí khấu hao của nhóm (TT133: 6422 trong chart mẫu).
- Kê khai định kỳ, đã tra: TT133 Điều 22 khoản b (`tt133full.txt:928-944`) "…mọi biến động của vật tư, hàng hóa (nhập kho, xuất kho) không theo dõi, phản ánh trên các tài khoản kế toán hàng tồn kho"; Điều 60 TK611, điểm d (`:4274-4310`, khoảng `:4285-4289`): "Khi xuất sử dụng, hoặc xuất bán chỉ ghi một lần vào cuối kỳ kế toán căn cứ vào kết quả kiểm kê". TT99 không có đoạn TK611. Cả hai thông tư **không có câu nào cho "Nợ 241 / Có 611" theo từng lần xuất**, nên giữ từ chối `ACCOUNTING_ASSET_STOCK_PERIODIC_CAPITALIZE`; dòng không vốn hoá thì không có bút toán lúc xuất, đúng chữ của Điều 22.

## 7. Khác ERPNext

1. Không có Stock Entry riêng, dòng sổ kho mang `voucherType` của chính phiếu; hai tầng của ERPNext thay bằng hai tầng của thông tư (241 → 211).
2. Giá trị dòng vật tư (`valuationRate`, `totalValue`, `amount`) trước khi duyệt là ước tính (số lượng × giá chuẩn của mặt hàng); khi duyệt ghi đè bằng giá của sổ kho, như ERPNext (370-392).
3. Kê khai định kỳ + vốn hoá: từ chối (ERPNext dùng `default_expense_account`).
4. Trả hàng tài sản bản đơn giản (mục 5).
5. Không "gom dòng chia giá" (mục 4).

## 8. Quyết định theo thông tư (điều phối 12/2026 sau khi nhận pha 1)

- **Sửa chữa không vốn hoá**: không gán 621. Tài khoản mặc định theo nơi dùng (mục 3, 6). Đã kiểm trên chart TT99 (6274) và TT133 (không có 6274/627, nhóm dùng 6422).
- **Sửa chữa vốn hoá** đi qua 241 như thông tư: Nợ 2414 (TT99, "nâng cấp, cải tạo") hoặc 2413 (TT133, "sửa chữa lớn"; TT133 không có 2414) / Có 152, rồi Nợ 211 / Có 241 khi hoàn thành. Lưu ý TT99: **2413 là sửa chữa định kỳ** (kết chuyển sang 242, `59640…:1805-1830`), không phải đường vào nguyên giá; chỉ 2414 kết chuyển Nợ 211 / Có 241 (2414) (`:1835-1839`). Vì vậy "vốn hoá" ở đây luôn là nâng cấp cải tạo.
- **Vốn hoá thẻ gộp (`assetCapitalization`)**: một tầng Nợ 211 (hoặc CWIP của nhóm) / Có 152, giống ERPNext `get_target_account` (`asset_capitalization.py:467`): thẻ đích là tài sản gộp ở trạng thái nháp, giá trị tập hợp thẳng vào tài khoản của thẻ đích (CWIP khi nhóm bật). Thông tư không cấm: TK 211 mua sắm "Nợ TK 211 / Có …" (`59637…:1809-1814`) và TK 152 3.10 chỉ đòi Nợ 241 cho XDCB, sửa chữa, nâng cấp của **TSCĐ hiện có**; ghép thẻ gộp từ vật tư là lắp ráp tài sản mới.
- **`assetStock` không cần `accounting`** (điều phối đồng ý): Kế toán tắt chỉ ẩn màn, sổ vẫn ghi bên dưới với tài khoản điều chỉnh kho của công ty (632).
- **Phiếu nhập kho, dòng tài sản** (điều phối duyệt 12/2026): "Nhóm tài sản" và "Vị trí tài sản" không làm cột; ở dòng phụ khi xem, trong cửa sổ/sheet chi tiết dòng khi sửa, vẫn bắt buộc như cũ. Dưới tên mặt hàng có chip "Tài sản cố định" và chữ "không nhập kho". Để bảng không cuộn ngang ở 1440 kể cả khi bật K57b/K57c, các cột lô, hạn dùng, sê-ri, lý do không đạt ẩn mặc định (nằm ở dòng phụ/chi tiết dòng), "Phiếu giao ghi" ẩn ở bản xem, cột kiểm chất lượng hẹp lại.
- Phần bảo dưỡng định kỳ qua 242 vẫn chọn tay (dòng không vốn hoá nhận mọi tài khoản).

## 9. Đã làm ở phase 2 và hoá đơn đến sau phiếu nhận

Phase 2 đã nối: bảng `stockItems` của hai loại chứng từ, `buildRepairWithStock` và `buildCapitalizationWithStock`, `rewriteStockGl` chạy lại khi tính lại giá, dòng tài sản của phiếu nhận (tạo thẻ nháp sau duyệt, gỡ thẻ nháp khi huỷ), công tắc `assetStock`, ba bảng trên màn hình (`stock-lines.tsx`, cột ĐVT riêng cạnh Số lượng, chi tiết dòng theo `line-details.md`), mẫu in `assetRepair-chuan` và `assetCapitalization-chuan`.

Hoá đơn mua đến sau phiếu nhận tài sản (điều phối chốt 12/2026: không chặn, theo cách app đang làm với dòng hàng đã nhận):

- Hoá đơn không ghi lại Nợ 211 / Có 331 cho phần đã ghi lúc nhận; nợ phải trả chuyển từ giá tạm sang giá hoá đơn như dòng hàng đã nhận (`provisionalAmount`).
- Thuế GTGT của tài sản vào Nợ 1332 chứ không phải 1331: TT99 `59637-1-20251567-156899.txt:1809-1814` (dòng 1813 "Nợ TK 133 (1332)"), TT133 `tt133full.txt:590-593` (định nghĩa TK 1332). Dòng thuế của hoá đơn bị bớt phần thuế này (`taxAway` trong `invoice-goods.ts`), phần đó nằm trong `stockSpread` ghi vào 1332.
- Giá hoá đơn khác giá nhận: chênh lệch cộng vào TK 211 (tài khoản của nhóm tài sản) và vào nguyên giá thẻ qua `followReceiptPrice` (`asset-purchase.ts`), chia đều trên các thẻ của dòng nhận. Thẻ nháp sửa thẳng; thẻ đã duyệt không có khấu hao đi đường `additionalAssetCost`; thẻ đã duyệt đang khấu hao bị từ chối bằng `ACCOUNTING_ASSET_RECEIPT_PRICE_DEPRECIATING`. Huỷ hoá đơn thì trừ lại.
- Test API: `tests/server/asset-stock-link.test.ts`, hai ca (cùng giá: `1332 Nợ`, `331 Có`, không thẻ thứ hai; giá cao hơn: `211 Nợ` đúng phần chênh, thẻ nháp tăng rồi trở lại khi huỷ).

Dòng hoá đơn tài sản không khớp phiếu nhận (`capture.ts` chế độ `plain`, `invoice-goods.ts`): thuế GTGT cũng vào Nợ 1332 (cùng căn cứ trên), trừ công ty khai thuế trực tiếp (thuế nằm trong giá vốn, không có 1332). Test: `asset-stock-link.test.ts` ca "no receipt took in" (2 × 5.000.000, thuế 10%: `1332 Nợ 1.000.000`, `211 Nợ 10.000.000`, `331 Có 11.000.000`; huỷ thì sạch) và ca "approved (no depreciation)" (thẻ đã duyệt chưa khấu hao nhận chênh lệch giá qua `additionalAssetCost`).

Chưa làm: số lượng thiếu một phần của dòng tài sản (hoá đơn mua ít hơn số nhận).
