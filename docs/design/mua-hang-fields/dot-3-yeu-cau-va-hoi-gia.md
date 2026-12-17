# Mua hàng đợt 3: Yêu cầu vật tư, tự nhắc đặt hàng, Yêu cầu báo giá, Báo giá, So sánh

Ba loại mới: `materialRequest` (Yêu cầu vật tư, `YCVT-{YYYY}-{#####}`), `requestForQuotation` (Yêu cầu báo giá, `YCBG-{YYYY}-{#####}`), `supplierQuotation` (Báo giá nhà cung cấp, `BGNCC-{YYYY}-{#####}`). Cả ba **không ghi sổ** (kho, sổ cái, công nợ), nên đợt này không có bút toán; bút toán của phiếu kho và phiếu nhận lập từ yêu cầu giữ như đã có. Bật, tắt Kế toán, TT99, TT133 không đổi gì ở đợt này.

Nguồn: [mua-hang.md](../mua-hang.md) (TK §…); mẫu `mockups/mua-hang/{yeu-cau,so-sanh}.html`; [dot-1](dot-1-don-va-nhan.md), [dot-2](dot-2-hoa-don-va-tra-tien.md); ERPNext trong `erpnext-dev-bench-1` (đường dẫn tính từ `apps/erpnext/erpnext/`); `storage/ui-workflow/mua-hang/erpnext-chay-that.md` (CT §…). Luật không quy định mẫu yêu cầu mua, đơn mua (`luat-mua-hang.md` mục 10).

Tắt được (TK §1): mục "Yêu cầu vật tư" và mục "Hỏi giá" (Yêu cầu báo giá đi cùng Báo giá) trong `server/features/manifest.ts`, dưới `purchasing` như `purchaseOrdering`. Yêu cầu mục đích chuyển kho, xuất dùng cần Kho; tắt Kho thì `materialRequest` chỉ còn mục đích mua.

## 1. Yêu cầu vật tư

### 1.1 Đầu phiếu `materialRequests`

Có cột chung và cột quy trình như đơn mua (dot-1 §1).

| cột erp2           | nhãn        | kiểu                                                     | bắt buộc       | mặc định / nguồn                                                                               |
| ------------------ | ----------- | -------------------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------- |
| `purpose`          | Mục đích    | `purchase` mua, `transfer` chuyển kho, `issue` xuất dùng | ✓              | `purchase`. ERPNext `material_request_type` (bỏ Manufacture, Customer Provided)                |
| `transactionDate`  | Ngày lập    | date                                                     | ✓              | ngày công ty                                                                                   |
| `scheduleDate`     | Ngày cần    | date                                                     | ✓              | ngày muộn nhất của các dòng khi máy lập (`stock/reorder_item.py`), ngày sớm nhất khi người lập |
| `setWarehouse`     | Kho         | link `warehouse`                                         |                | kho cần hàng; với `issue` là kho xuất                                                          |
| `setFromWarehouse` | Lấy từ kho  | link `warehouse`                                         | khi `transfer` |                                                                                                |
| `itemSummary`      | Hàng cần    | string 500                                               |                | máy: tên các dòng, để danh sách khỏi đọc bảng dòng (mẫu `list`)                                |
| `autoReorder`      | Máy tự lập  | boolean                                                  |                | false. ERPNext `auto_created_via_reorder`                                                      |
| `reorderKey`       | (ẩn)        | string 200, unique, null                                 |                | §2                                                                                             |
| `remarks`          | Ghi chú     | text                                                     |                |                                                                                                |
| `progressOrdered`  | Đã đặt (%)  | decimal(7,2), index                                      |                | máy, §1.4                                                                                      |
| `progressReceived` | Đã nhận (%) | decimal(7,2), index                                      |                | máy                                                                                            |

Người yêu cầu là người lập phiếu; phiếu máy lập hiện "Máy tự lập". "Được giao" dùng khối Giao việc đang có (`assign-to.md`), không thêm cột.

### 1.2 Dòng `materialRequestItems`

| cột erp2                                                 | nhãn                                | kiểu                     | bắt buộc       | mặc định / nguồn                                                                                                                                                                                                |
| -------------------------------------------------------- | ----------------------------------- | ------------------------ | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `itemCode`, `itemName`, `description`, `itemGroup`       | Mặt hàng                            |                          | ✓ mã           |                                                                                                                                                                                                                 |
| `qty`, `uom`, `conversionFactor`, `stockUom`, `stockQty` | Cần                                 | decimal                  | ✓              | `uom` = `purchaseUom` khi mua, `stockUom` khi khác (`server/catalogs/uom.ts`)                                                                                                                                   |
| `warehouse`                                              | Kho cần                             | link                     | ✓              | đầu phiếu                                                                                                                                                                                                       |
| `fromWarehouse`                                          | Lấy từ kho                          | link                     | khi `transfer` | đầu phiếu                                                                                                                                                                                                       |
| `scheduleDate`                                           | Ngày cần                            | date                     | ✓              | đầu phiếu                                                                                                                                                                                                       |
| `supplier`                                               | Đặt tiếp ở                          | link `supplier`          |                | người bán của đơn đã xác nhận gần nhất có mặt hàng; không có thì `defaultSupplier` của dòng mặc định mặt hàng (`itemDefaultRows`, khai ở `itemDefaultLines`, `server/catalogs/types.ts`). Sửa được cả sau duyệt |
| `onHandQty`                                              | Tồn khi lập                         | decimal                  |                | máy chụp lúc lưu (mẫu `duyet`)                                                                                                                                                                                  |
| `reorderLevel`, `reorderQty`, `projectedQty`             | Mức đặt lại, Lượng đặt, Tồn dự kiến | decimal                  |                | máy tự lập chụp (ERPNext `material_request_item`)                                                                                                                                                               |
| `orderedQty`                                             | Đã đặt / đã xuất                    | decimal, theo `stockQty` |                | máy                                                                                                                                                                                                             |
| `receivedQty`                                            | Đã nhận                             | decimal, theo `stockQty` |                | máy                                                                                                                                                                                                             |
| `expenseAccount`, `costCenter`, `project`                | ẩn khi Kế toán tắt                  | link                     |                | chép sang phiếu xuất                                                                                                                                                                                            |

Chỉ mục: `(purpose, status)`, `(transactionDate, id)`, `scheduleDate`, `progressOrdered`; dòng: `documentId`, `(itemCode, warehouse)`.

### 1.3 Cột thêm ở chứng từ phía sau

`purchaseOrderItems`: `materialRequest`, `materialRequestItem`, `supplierQuotation`, `supplierQuotationItem` (index hai cột `…Item`). `stockEntryItems`: `materialRequest`, `materialRequestItem`. `purchaseReceiptItems` không cần: phiếu nhận đi qua dòng đơn.

### 1.4 Trạng thái, phần trăm, ai cập nhật

| trạng thái quy trình và số                    | `purchase`       | `transfer`          | `issue`       |
| --------------------------------------------- | ---------------- | ------------------- | ------------- |
| nháp, đang duyệt, bị trả lại, đã huỷ, đã đóng | như dot-1 §2.2   |                     |               |
| đã duyệt, đã đặt 0                            | Chờ đặt hàng     | Chờ chuyển          | Chờ xuất      |
| 0 < đã đặt < 100                              | Đặt một phần     | Chuyển một phần     | Xuất một phần |
| đã đặt 100, đã nhận < 100                     | Đã đặt, chờ hàng | Đã chuyển, chờ nhận | (không có)    |
| hoàn thành                                    | Đã nhận đủ       | Đã nhận đủ          | Đã xuất đủ    |

Công thức: mỗi dòng `r = min(orderedQty / stockQty, 1)`; `progressOrdered` = trung bình r của các dòng (mỗi dòng nặng như nhau vì yêu cầu không có giá, khác đơn mua ở TK §3.5). ERPNext cộng số lượng các đơn vị khác nhau (`per_ordered`); không làm theo. Xem mục 7.

| sự kiện (cùng giao dịch với bước duyệt / huỷ)          | ghi                                                       | nguồn                                                           |
| ------------------------------------------------------ | --------------------------------------------------------- | --------------------------------------------------------------- |
| duyệt, huỷ đơn mua                                     | `orderedQty` ± `stockQty` của dòng đơn                    | `buying/doctype/purchase_order/purchase_order.py:410,434-448`   |
| duyệt, huỷ phiếu nhận hoặc hoá đơn nhập kho của đơn đó | `receivedQty` ± số đạt quy đổi                            | `stock/doctype/material_request`                                |
| trả hàng (đợt 4)                                       | `receivedQty` giảm                                        | dot-4 §1.6                                                      |
| duyệt, huỷ phiếu kho `materialIssue`                   | `orderedQty`, và `receivedQty` bằng nó                    | `material_request.py:441-531`                                   |
| duyệt, huỷ phiếu kho `materialTransfer` một bước       | cả hai số                                                 | như trên                                                        |
| chuyển hai bước                                        | phiếu đi cộng `orderedQty`, phiếu nhận cộng `receivedQty` | `.agents/rules/stock.md` (`addToTransit`, `outgoingStockEntry`) |

Theo cách đợt 1 (`server/purchasing/receipt.ts`): module mua hàng tự ghi số lên dòng nguồn sau `lockEntries` khoá yêu cầu, rồi tính lại phần trăm (`progress.ts`). Chỉ chứng từ **đã duyệt** được cộng (TK §3.5); nháp chỉ hiện "đang nháp n".

Đơn mua bị đóng khi chưa nhận đủ: `orderedQty` giữ nguyên, như ERPNext. Cần đặt lại thì lập đơn khác sau khi giảm số trên đơn cũ (lệnh sửa đơn).

Huỷ yêu cầu, đóng yêu cầu khoá: không tạo thêm đơn, phiếu; đã nhận vẫn ghi.

### 1.5 Luật kiểm

| lúc              | mã                             | câu                                                                                         | nguồn                                  |
| ---------------- | ------------------------------ | ------------------------------------------------------------------------------------------- | -------------------------------------- |
| lưu              | `PURCHASING_MR_NO_ITEMS`       | "Yêu cầu chưa có dòng hàng nào."                                                            | ERPNext `items` reqd                   |
| lưu              | `PURCHASING_MR_QTY`            | "Số lượng phải lớn hơn 0."                                                                  | ERPNext                                |
| lưu              | `PURCHASING_MR_SCHEDULE_DATE`  | "Ngày cần không được trước ngày lập."                                                       | ERPNext `material_request.py:validate` |
| lưu              | `PURCHASING_MR_WAREHOUSE`      | "Chọn kho cho {item}."                                                                      | ERPNext                                |
| lưu              | `PURCHASING_MR_SAME_WAREHOUSE` | "{item}: kho lấy và kho nhận phải khác nhau."                                               | `material_request.js`, phiếu kho       |
| lưu              | `PURCHASING_MR_ITEM_PURPOSE`   | "{item} không đánh dấu là hàng mua." (mua) / "{item} không quản lý tồn kho." (chuyển, xuất) | `buying_controller.py:458`             |
| huỷ              | `PURCHASING_MR_HAS_DOCUMENTS`  | "Không huỷ được: yêu cầu đã có {list}. Huỷ các phiếu này trước."                            | TK §3.5 (cùng cách đơn mua)            |
| đóng             |                                | được khi đã duyệt; mở lại được (`closeFromApproved`, dot-1 QĐ 4)                            | `material_request.py:401-433`          |
| duyệt đơn mua    | `PURCHASING_PO_OVER_REQUEST`   | "{item}: đặt {qty}, yêu cầu chỉ còn {remaining}."                                           | CT §8; `purchase_order.py:178-180`     |
| duyệt phiếu kho  | `PURCHASING_MR_OVER_ISSUE`     | "{item}: xuất {qty}, yêu cầu chỉ còn {remaining}."                                          | `material_request.py:475-531`          |
| duyệt đơn, phiếu | `PURCHASING_MR_CLOSED`         | "Yêu cầu {number} đã đóng."                                                                 | `material_request.py:542`              |

Thiết lập mua hàng thêm `overOrderAllowance` (%), mặc định 0 (`over_order_allowance`, CT §H). Phiếu kho không có mức vượt.

### 1.6 Từ yêu cầu lập chứng từ

**Đơn mua** `POST /api/purchasing/requests/:id/createOrders` `{ lines: [{ lineId, supplier, qty? }] }`, có `Idempotency-Key` (`buying/.../mapper.py:250`):

1. Khoá yêu cầu; đọc lại số còn = `stockQty − orderedQty − số đang nằm ở đơn nháp`.
2. Dòng không có người bán: `PURCHASING_MR_NO_SUPPLIER` "{item}: chọn nhà cung cấp."
3. Nhóm theo nhà cung cấp; mỗi nhóm một đơn **nháp** (loại tiền, bảng giá, điều khoản của nhà đó; giá theo dot-1 §1.2 `rate`), dòng giữ liên kết.
4. Không còn gì: `PURCHASING_MR_NOTHING_LEFT` "Các dòng đã đặt đủ."

Nút ghi số đơn sẽ lập ("Lập 2 đơn mua", mẫu). **Phiếu kho**: `…/createEntry` trả một phiếu nháp `materialTransfer` hoặc `materialIssue` với số còn lại, `fromWarehouse`/kho xuất theo dòng (`mapper.py:372`). Chuyển kho cần đi đường thì người dùng bật trên phiếu như hiện nay. **Hỏi giá**: `…/createRfq` chép các dòng còn phải đặt (`mapper.py:171`).

Quyền: xem, lập, duyệt của `materialRequest`; lập đơn cần thêm quyền lập `purchaseOrder`, lập phiếu kho cần quyền lập `stockEntry`.

## 2. Tự nhắc khi sắp hết hàng

### 2.1 Trường

Bảng con mới của mặt hàng `itemReorders` (ERPNext `item_reorder`; unique `(itemCode, warehouse, purpose)`, `stock/doctype/item/item.py:645-668`):

| cột                        | nhãn                         | ghi chú                                                                      |
| -------------------------- | ---------------------------- | ---------------------------------------------------------------------------- |
| `warehouseGroup`           | Cộng tồn của nhóm kho        | trống = chính `warehouse`; phải là nhóm chứa `warehouse` (`item.py:657-675`) |
| `warehouse`                | Kho đặt về                   | ✓, không phải nhóm                                                           |
| `reorderLevel`             | Mức đặt lại                  | theo đơn vị tồn                                                              |
| `reorderQty`               | Lượng mỗi lần đặt            | ✓ khi có mức (`item.py:669-670`)                                             |
| `purpose`, `fromWarehouse` | Lập yêu cầu loại, Lấy từ kho | `purchase` mặc định                                                          |

Cùng đợt, `suppliers` thêm `email`, `contactPerson` (dùng ở §3; danh mục hiện chưa có). `items` thêm `leadTimeDays` (Số ngày chờ hàng, mặc định 0; chưa có cột này). Thiết lập kho thêm `autoReorder` (tắt), `reorderTime` (06:00), `reorderNotifyRole`. Lỗi: `PURCHASING_REORDER_DUPLICATE` "Kho {warehouse} đã có mức đặt lại cho loại này.", `PURCHASING_REORDER_QTY_REQUIRED` "Nhập lượng mỗi lần đặt.", `PURCHASING_REORDER_GROUP` "Nhóm kho phải chứa kho đặt về."

### 2.2 Tồn dự kiến

ERPNext (`stock/doctype/bin/bin.py:12-18,101`): tồn thực + đang đặt mua + đang yêu cầu + đang sản xuất − đã giữ (bán, sản xuất, gia công). App chưa có bán, sản xuất, gia công, nên với mỗi (mặt hàng, kho), tính bằng đơn vị tồn:

```text
dựKiến = tồn thực (stock_bins)
       + đang đặt mua : Σ (qty − receivedQty) × hệ số, dòng đơn đã duyệt, chưa đóng, chưa huỷ; không âm (stock_balance.py:200-215)
       + đang yêu cầu : Σ (stockQty − orderedQty) của yêu cầu đã duyệt chưa đóng, mục đích mua hoặc chuyển vào kho này
                        trừ Σ tương tự của yêu cầu xuất dùng (stock_balance.py:154-180)
       + đang đi đường: số đã gửi chưa nhận của phiếu chuyển hai bước tới kho này
       + yêu cầu máy lập còn chờ duyệt (nháp, đang duyệt, bị trả lại)
```

Hai dòng cuối là của app: ERPNext không tính hàng đang trên đường chuyển nên đặt thừa, và ERPNext duyệt ngay nên không có yêu cầu chờ. Đơn tạm giữ vẫn tính. Yêu cầu chuyển **ra** khỏi kho không trừ (như ERPNext). Nhóm kho: cộng dự kiến của mọi kho con (`reorder_item.py:181-211`).

### 2.3 Tính lượng và gộp

Điều kiện (`reorder_item.py:59-61`): có mức hoặc lượng, và `dựKiến ≤ mức`. Lượng = `reorderQty`; nếu `dựKiến + reorderQty ≤ mức` thì cộng thêm `mức − dựKiến`. Mua: đổi sang `purchaseUom`, đơn vị chỉ nhận số nguyên (`uoms.wholeNumber`) thì làm tròn lên (`:258`). Ngày cần dòng = hôm nay + `leadTimeDays` (`:267`). Bỏ mặt hàng đã ngừng (`endOfLife`, `disabled`), không quản tồn, kho đã tắt.

**Gộp**: mỗi đêm một yêu cầu cho mỗi cặp (mục đích, kho đặt về), đúng như mẫu (một phiếu một kho). Không gộp vào yêu cầu đang mở. ERPNext gộp theo (loại, công ty).

**Duyệt**: máy lập rồi gửi duyệt ngay (ERPNext ghi sẵn, `:287`, CT §7). Loại không có luồng duyệt thì thành Đã duyệt; có luồng thì chờ người duyệt, và §2.2 vẫn tính nên đêm sau không sinh thêm.

### 2.4 Việc nền `purchasing.reorder`

Lịch chạy qua dịch vụ jobs (`@nocobase/jobs`), mỗi phút kiểm, chạy khi quá `reorderTime` của ngày công ty (`.agents/rules/architecture.md`). Đúng khi nhiều tiến trình:

1. Một tiến trình một nhịp lịch.
2. Mỗi (ngày, mục đích, kho) một giao dịch; `reorderKey = '{ngày}|{mục đích}|{kho}'` unique. Chạy lại hay chạy song song đụng khoá thì bỏ qua.
3. Lỗi của một nhóm không chặn nhóm khác; ghi log và báo người giữ `stock.settings` (`reorder_item.py` `notify_errors`).

Tắt Mua hàng hoặc mục Yêu cầu vật tư thì job dừng (`jobs` của manifest, `FeaturesService.isOff`).

**Báo cho ai**: một tin cho mỗi người, liệt kê các yêu cầu vừa lập, kiểu `erp2.purchasing.reorder`, kênh Hộp thư, đẩy, email; người nhận là người có vai `reorderNotifyRole`, trống thì người duyệt được `materialRequest` (ERPNext: vai Purchase Manager, Stock Manager, `:326-337`). Ghi qua `NoticeOutbox` trong giao dịch tạo yêu cầu (`notifications.md`).

Ví dụ (mẫu `duyet`): thép D16 tồn 25, mức 80, đang đặt 0, lượng đặt 275. Dự kiến 25 ≤ 80, 25 + 275 = 300 > 80, nên yêu cầu 275. Số 300 của mẫu ra khi lượng mỗi lần đặt là 300.

## 3. Yêu cầu báo giá `requestForQuotations`

| cột                          | nhãn     | kiểu             | bắt buộc | ghi chú                                 |
| ---------------------------- | -------- | ---------------- | -------- | --------------------------------------- |
| `transactionDate`            | Ngày hỏi | date             | ✓        |                                         |
| `scheduleDate`               | Cần hàng | date             |          | mẫu so sánh                             |
| `deliveryWarehouse`          | Giao tới | link `warehouse` |          | mẫu                                     |
| `subject`                    | Tiêu đề  | string 255       | ✓        | "Đề nghị báo giá {số}" (`subject` reqd) |
| `messageToSupplier`          | Lời nhắn | text             |          |                                         |
| `tcName`, `terms`, `remarks` |          |                  |          |                                         |

Dòng `requestForQuotationItems`: `itemCode`, `itemName`, `description`, `qty`, `uom`, `conversionFactor`, `stockUom`, `stockQty`, `warehouse`, `scheduleDate`, `materialRequest`, `materialRequestItem`.

Bảng `requestForQuotationSuppliers`: `supplier` ✓, `supplierName`, `contactPerson`, `email`, `sendEmail` (bật), `emailSentAt`, `emailKey`, `quoteStatus` `pending`/`received` (máy: nhận khi có báo giá đã duyệt trỏ về; huỷ báo giá thì về `pending`, `supplier_quotation.py:201-214`).

Kiểm: `PURCHASING_RFQ_NO_ITEMS` "Chưa có dòng hàng nào.", `PURCHASING_RFQ_NO_SUPPLIER` "Chọn ít nhất một nhà cung cấp.", `PURCHASING_RFQ_DUPLICATE_SUPPLIER` "{supplier} được chọn hai lần." (`request_for_quotation.py:128-131`), `PURCHASING_RFQ_HAS_QUOTATIONS` "Không huỷ được: đã có báo giá {list}." Trạng thái: Nháp, Đã gửi (đã duyệt), Đã đóng, Đã huỷ. Nhà bị chặn đặt hàng vẫn hỏi giá được, có cảnh báo (kiểm `on_hold` của đơn mua ở dot-1 §3.1).

### 3.1 Gửi email: app đã có gì

- `AccountingMailer` (`server/accounting/accounting-mail.ts:176`): `canEmail`, `email` (không có tệp đính), `emailReport` (có `attachments` trỏ file trên drive, tối đa 18 MB). Kênh thư chưa cấu hình trả `ACCOUNTING_MAIL_NOT_CONFIGURED`, tắt ở Thiết lập thông báo trả `…_SWITCHED_OFF`.
- In theo mẫu (`server/print/`, `.agents/rules/print.md`): thêm mục tiêu in `requestForQuotation`, một mẫu có bảng hàng để nhà cung cấp điền giá; PDF lưu drive rồi đính vào thư.
- Cổng nhà cung cấp: không làm (TK §7 "Để sau"). Thư chỉ để đọc và trả lời; người mua gõ báo giá tay.

Lệnh `POST /api/purchasing/rfqs/:id/send` `{ supplierRows, subject?, message? }` (đã duyệt, quyền gửi là quyền `submit`): tạo PDF riêng cho mỗi nhà (không lộ nhà khác), một thư mỗi địa chỉ, khoá idempotency `rfq:{id}:{supplierRow}:{Idempotency-Key}`, ghi `emailSentAt`. Phải thêm vào mailer một phương thức gửi loại thông báo mua hàng kèm tệp (không mượn `autoEmailReport`), chuỗi chữ ở locale. Lỗi: `PURCHASING_RFQ_NO_EMAIL` "{supplier} chưa có email." (`:161-166`), `PURCHASING_MAIL_NOT_CONFIGURED` "Chưa cấu hình gửi thư. In PDF để gửi tay.", `PURCHASING_MAIL_SWITCHED_OFF` "Thông báo email đang tắt."

## 4. Báo giá nhà cung cấp `supplierQuotations`

| cột                                                                                    | nhãn                     | kiểu       | bắt buộc | ghi chú                                          |
| -------------------------------------------------------------------------------------- | ------------------------ | ---------- | -------- | ------------------------------------------------ |
| `supplier`, `supplierName`                                                             | Nhà cung cấp             |            | ✓        |                                                  |
| `transactionDate`                                                                      | Ngày báo giá             | date       | ✓        |                                                  |
| `validTill`                                                                            | Giá giữ đến              | date       |          | ≥ ngày báo giá (`supplier_quotation.py:176-178`) |
| `quotationNumber`                                                                      | Số báo giá của người bán | string 140 |          |                                                  |
| `requestForQuotation`                                                                  | Yêu cầu báo giá          | link       |          |                                                  |
| `currency`, `conversionRate`                                                           | Loại tiền, Tỷ giá        |            | ✓        | tỷ giá ngày báo giá                              |
| `deliveryDays`                                                                         | Giao trong (ngày)        | integer    |          | mẫu "Giao trong 3 ngày"                          |
| `paymentTermsTemplate`                                                                 | Điều khoản thanh toán    | link       |          | mẫu "Trả sau 30 ngày"; NCC → nhóm                |
| `taxCategory`, `taxesAndCharges`, `applyDiscountOn`, giảm giá, các cột tổng và `base*` |                          |            |          | như đơn mua (`server/accounting/taxes.ts`)       |
| `tcName`, `terms`, `remarks`, tệp đính báo giá giấy                                    |                          |            |          |                                                  |
| `progressOrdered`                                                                      | Đã đặt (%)               | decimal    |          | máy                                              |

Dòng `supplierQuotationItems`: các cột dòng đơn mua (`itemCode`, `qty`, `uom`, `conversionFactor`, `stockUom`, `stockQty`, `priceListRate`, `discountPercentage`, `rate`, `amount`, `netRate`, `netAmount`, `baseNetAmount`, `itemTaxTemplate`), thêm `leadTimeDays`, `requestForQuotationItem`, `materialRequest`, `materialRequestItem`, `orderedQty`. Cột giá thuộc nhóm thông tin "Giá" như đơn mua.

Trạng thái: Nháp, Còn hiệu lực, Đã đặt một phần, Đã đặt, Hết hạn (suy ra `validTill` < hôm nay khi chưa đặt đủ, không cần việc nền; `supplier_quotation.py:180-195,273`), Đã huỷ. Kiểm: `PURCHASING_SQ_NO_ITEMS`, `_QTY` như đơn; `_VALID_TILL` "Ngày giữ giá không được trước ngày báo giá."; `_RFQ_SUPPLIER` "{supplier} không có trong yêu cầu {number}."; `_HAS_ORDERS` "Không huỷ được: đã lập đơn {list}." Nhập từ yêu cầu báo giá chỉ chép dòng và số, không chép giá (`request_for_quotation/mapper.py:17`).

## 5. So sánh báo giá

`GET /api/purchasing/rfqs/:id/comparison` (mẫu `so-sanh`): hàng là dòng yêu cầu báo giá, cột là báo giá **đã duyệt** của nó (mỗi nhà lấy bản mới nhất). Hết hạn vẫn hiện, ghi "Hết hạn", không chọn được.

```text
giá mỗi đơn vị tồn (tiền công ty, chưa thuế) = baseNetAmount ÷ stockQty   (buying/report/supplier_quotation_comparison: get_price_per_stock_unit)
thành tiền nếu chọn = giá trên × số cần (stockQty của yêu cầu)
thấp nhất = nhỏ nhất theo hàng; bằng nhau thì leadTimeDays ngắn hơn
"nếu mua hết của một nhà" = Σ theo nhà; thiếu dòng thì ghi "thiếu {item}"
```

Ngoại tệ: dùng `base*` đã lưu theo tỷ giá ngày báo giá, dòng chú thích ghi "1 USD = … ngày …". Thuế không vào so sánh (mẫu "giá chưa thuế"). Nhiều dòng cùng mặt hàng trong một báo giá: lấy dòng trỏ đúng dòng yêu cầu.

Ví dụ (mẫu): xi măng 1.600 bao (80.000 / 79.000 / 81.000), cát 60 m³ (420.000 / 405.000 / 410.000), đá 60 m³ (380.000 / 372.000 / không), gạch 20.000 viên (1.250 / 1.280 / 1.220). Mặc định chọn thấp nhất: Đồng Tâm 173.020.000, Phú Thành 24.400.000, tổng 197.420.000. Mua hết Đồng Tâm 198.620.000, chênh 1.200.000.

Câu gợi ý "mua hết của một nhà" hiện khi nhà đó báo đủ và đắt hơn phương án chọn không quá 2% tổng (ngưỡng tự đặt, mục 7).

`POST …/comparison/createOrders` `{ picks: [{ requestItemId, quotationItemId }] }`, `Idempotency-Key`: khoá yêu cầu và báo giá; nhóm theo (nhà cung cấp, loại tiền), mỗi nhóm một đơn mua nháp; số = số cần quy sang đơn vị của báo giá (`stockQty ÷ conversionFactor`); giá, chiết khấu, thuế, điều khoản chép từ báo giá, tỷ giá theo ngày lập đơn; dòng giữ liên kết báo giá và yêu cầu vật tư. Lỗi: `PURCHASING_SQ_EXPIRED` "Báo giá {number} đã hết hạn.", `PURCHASING_CMP_NOTHING_PICKED` "Chưa chọn dòng nào.", `_ORDERED` "{item} đã được đặt từ báo giá này." `orderedQty` của báo giá cập nhật khi duyệt, huỷ đơn; không chặn đặt vượt số báo (người mua thương lượng thêm là bình thường).

## 6. Migration đợt 3

Tên gợi ý, đánh số sau migration mới nhất lúc làm: bảng yêu cầu vật tư và cột liên kết (§1.3); `itemReorders`, `items.leadTimeDays`, cột thiết lập kho; bảng hỏi giá, báo giá; `buyingSettings.overOrderAllowance`; mẫu in hỏi giá và chứng từ. Mỗi cái có `down`.

## 7. Cần điều phối quyết

1. **Phần trăm "Đã đặt".** Mẫu danh sách ghi 63% cho YCVT-19 còn ngăn chi tiết ghi "Mặt hàng đặt đủ 1 trên 3". Trung bình tỷ lệ từng dòng ra 56%, cộng số lượng kiểu ERPNext ra 78%: không cách nào ra 63%. Đề xuất trung bình tỷ lệ dòng (§1.4), ngăn chi tiết giữ "n trên m"; sửa số trong mẫu.
2. **Máy lập: duyệt ngay hay để nháp.** Lời giao nói "yêu cầu nháp được gộp hay tách"; ERPNext duyệt luôn (`reorder_item.py:287`); mẫu là phiếu đã đặt một phần. Đề xuất gửi duyệt ngay (§2.3).
3. **Hàng đi đường, yêu cầu chờ duyệt trong tồn dự kiến** (§2.2) là hai chỗ lệch ERPNext.
4. **Hàng trong hoá đơn đã xác nhận chưa về mà không có đơn mua** (`awaitingQty`, dot-2) không vào tồn dự kiến theo ERPNext, nên có thể đặt trùng. Đề xuất cộng thêm.
5. **Ngưỡng gợi ý "mua hết một nhà"** không có trong thiết kế; đề xuất 2%.

## 8. Chưa chắc

- Phương thức mailer kèm tệp cho loại thông báo mua hàng chưa có; phải thêm và thử với kênh thư thật.
- Danh mục `suppliers` hiện **chưa có** cột email, điện thoại, địa chỉ, người liên hệ (đã đọc `database/main/collections/suppliers/collection.json`). Đợt 3 phải thêm `email`, `contactPerson`; đợt 4 thêm `address`, `phone`, `idNumber` cho bảng kê. Chưa thêm thì người mua gõ email trên từng yêu cầu báo giá.

## 9. Quyết định của điều phối (2026-12-17)

Thắng mọi chỗ khác trong file này.

1. **"Đã đặt"** là trung bình tỷ lệ của các dòng, mỗi dòng tối đa 100%. YCVT-19 trong mẫu sửa thành 56%. Ngăn chi tiết giữ "đặt đủ 1 trên 3".
2. **Yêu cầu máy lập** gửi duyệt ngay như ERPNext. Không có luồng duyệt thì xác nhận luôn; có luồng thì chờ người duyệt.
3. **Tồn dự kiến** cộng cả hàng đang chuyển kho, yêu cầu còn chờ duyệt, và hàng trong hoá đơn đã xác nhận chưa về mà không có đơn mua. Không cộng thì mỗi đêm máy
   lại lập thêm một yêu cầu cho cùng số hàng thiếu.
4. **"Mua hết của một nhà"** không có ngưỡng ngầm. Có ít nhất một nhà chào đủ mọi mặt hàng thì luôn hiện số tiền đắt hơn và số đơn bớt đi, người mua tự chọn.
5. **Nhà cung cấp** thêm `email`, `phone`, `address`, `contactPerson`, `idNumber` ngay ở đợt 3, một migration cho cả hai đợt. Gửi hỏi giá dùng kênh thư đang có; chưa khai
   máy chủ thư thì nút gửi khoá kèm lý do, vẫn tải được file PDF.
