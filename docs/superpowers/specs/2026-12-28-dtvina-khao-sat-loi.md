# DT Vina trên lõi erp-qt-mold: khảo sát mã (chỉ đọc)

- Repo: `E:/core_erp/erp-qt-mold`, HEAD `688576ff` (27/12/2026, merge từ `core/main`). Mọi `file:dòng` lấy ở commit này.
- Quy ước: **[Đ]** = đọc trong mã hoặc tài liệu repo. **[S]** = suy ra từ mã, chưa chạy thử. Không build, không chạy app, không chạy test.
- `config.yml` không được mở.

## 0. Tóm tắt cho người thiết kế

1. Bộ công tắc của lõi đóng được *phân hệ* và *mục nhỏ*. Phiếu giao, hoá đơn bán, phiếu nhận, hoá đơn mua, phiếu thu/chi, phiếu công đoạn, phiếu tiêu hao, điều chuyển tài sản và vị trí **không có khoá riêng**. Cách đóng nhỏ nhất: thêm "khoá của dự án" vào manifest qua 2 dòng hook; mọi lớp chặn (API, quyền, route, menu, Ctrl+K, nút Tạo) tự theo.
2. Đóng phiếu giao + hoá đơn thì **đơn bán, đơn mua không bao giờ tự hoàn thành**, và số "còn dùng được", cảnh báo tồn tối thiểu, hạn mức nợ **sai dần** nếu không ai đóng đơn bằng tay.
3. **Phiếu kho (`stockEntry`) chỉ nối được với Yêu cầu vật tư**, không nối đơn mua hay đơn bán. Nhập kho theo PO và xuất kho theo SO bằng phiếu kho tay là việc phải làm mới.
4. **Công nợ phải thu/phải trả đọc từ sổ `payment_ledger_entries`**, chỉ hoá đơn, phiếu nhận, phiếu thu/chi, bút toán ghi vào. Đóng các loại đó thì không có công nợ.
5. **Không được đóng *loại* `jobCard`** nếu lệnh sản xuất có công đoạn: ghi sản lượng trên lệnh chính là ghi phiếu công đoạn ngầm, và nhập thành phẩm bị chặn khi công đoạn chưa ghi đủ. Chỉ giấu *trang*, giữ loại mở.
6. Khi Kế toán bị trần đóng, phiếu thu/chi chỉ nhận khách hàng hoặc nhà cung cấp (không ghi được tiền thuê, lương, tạm ứng), và chi phí của lệnh sản xuất bị giấu.
7. Khuyến nghị kiến trúc **[S]**: *giữ động cơ, giấu mặt*. Phiếu nhận hàng, phiếu giao hàng, phiếu thu/chi, phiếu công đoạn vẫn mở ở tầng loại; giấu route/menu của lõi; dự án dựng màn riêng đặt tên khác ("Phiếu nhập kho theo đơn mua"…) gọi các loại này. Rẻ và ít sai hơn hẳn so với đóng loại rồi viết lại tiến độ, tồn, giá vốn, công nợ. Quyết định này cần chủ dự án chốt (mục 2.8).
8. Kho gốc nên lấy từ lõi `core` (erp2), không phải bản Quốc Thắng: bản này mang logo, tên, nhóm hàng Khuôn/Sơn/Nhựa, test riêng (mục 6.4).
9. Dòng "AI + NocoBase" mà giấy phép bắt buộc giữ **hiện không được vẽ ở đâu cả** (mục 5.6). Bản DT Vina phải khôi phục hoặc có giấy phép thương mại.

---

## 1. Giấu màn

### 1.1 Cơ chế **[Đ]**

| Lớp | Ở đâu | Chặn gì |
| --- | --- | --- |
| Danh sách khoá | `server/features/manifest.ts:7-36` (`FEATURE_KEYS`), `:128` (`FEATURES`) | `types`, `typesNeeding`, `apiPaths`, `permissions`, `settingsGroups`, `jobs`, `routes`, `hiddenFields`, `hiddenSettings` (`:46-94`) |
| Tính phần đóng | `server/features/closed.ts:119-155` (`workOut`) | gộp `types` của khoá tắt + `SHARED_TYPES` khi mọi phân hệ dùng nó tắt + `typesNeeding` |
| Quyền | `server/features/authz.ts:32-83` (`guardAuthorization`) | không ai, kể cả `root`, có quyền trên `doc.<loại>` đã đóng |
| Đường API | `server/features/http.ts:51-77` | 404 `FEATURE_OFF` theo `apiPaths` và `TYPE_PATHS` (`manifest.ts:1745-1759`) |
| Dịch vụ chứng từ | `server/documents/service.ts:1467-1481` (`isOn`, `viewScope` trả `false`) | cả quyền tự động của người tạo, người liên quan |
| Route client | `client/routing/feature-routes.ts:121-129` (`closes`) | bỏ route theo tên (`closed.routes`), theo `doc.<loại>`, theo mục quyền; router, menu, Ctrl+K, breadcrumb đọc chung cây đã lọc |
| Trường | `server/features/hidden.ts`; `useVisibleDescription` | đọc không trả, ghi thì 400 |
| Trần dự án | `server/features/project.ts:15-30` (`PROJECT_CEILING`), `server/config/features.ts:33-62` | quản trị không bật lại được; cấu hình bỏ khoá trần thì app không khởi động |

Client import thẳng `closedBy` và manifest của server (`client/routing/feature-routes.ts:8-12`, `client/lib/features.ts:8`), nên khai ở một chỗ là đủ cho hai phía. **[Đ]**

### 1.2 Màn cần giấu, đối chiếu khoá

| Màn DT Vina muốn giấu | Loại / route | Khoá có sẵn | Kết luận |
| --- | --- | --- | --- |
| Phiếu giao hàng | `deliveryNote`, `salesDeliveryNotes` | chỉ đóng cùng `sales` hoặc `stock` (`manifest.ts:692,705`) | **không có khoá** |
| Hoá đơn bán | `salesInvoice`, `salesInvoices` | chỉ cùng `sales` (`:693`) | **không có khoá** |
| Trả hàng bán | không phải loại; route `salesReturns` hỏi quyền `doc.deliveryNote` (`client/pages/sales/return/routes.ts:19-22`), API `sales/returns` | không | **không có khoá**; mất theo khi đóng `deliveryNote` |
| Thu tiền khách | route `salesReceipts` trên loại `paymentEntry` (`client/pages/sales/receipts-routes.ts:13-50`), API `sales/receipts`, `sales/collect` | `paymentEntry` là loại chung, chỉ đóng khi `accounting`+`purchasing`+`sales` cùng tắt (`:1689-1719`) | **không có khoá** |
| Phiếu nhận hàng | `purchaseReceipt`, `purchaseReceipts` | cùng `purchasing` hoặc `stock` (`:458,471`) | **không có khoá** |
| Hoá đơn mua | `purchaseInvoice` | cùng `purchasing` (`:459`) | **không có khoá** |
| Trả tiền NCC | route `purchasingPayments` trên `paymentEntry` (`client/pages/purchasing/routes.ts:145-161`) | như trên | **không có khoá** |
| Trả hàng NCC | `purchasingReturns*`, `purchasing/returns` | **`purchaseReturns`** (`:639-680`) | đóng sạch, giấu cả ô trên phiếu nhận/hoá đơn |
| Lô, hạn dùng | `stockBatches*`, báo cáo lô | **`batchExpiry`** (`:1187-1222`) giấu trang Lô, hạn; **không** giấu loại `batch` (thuộc `stock`, `:820`) và **không** giấu cờ `item.hasBatchNo` (không có trong manifest; ô ở `client/pages/stock/item-stock-fields.tsx:234-251`) | gần đủ; bản này đang bật (`project.ts:36-43`), DT Vina chuyển sang trần và giấu thêm `item.hasBatchNo` |
| Sê-ri, truy vết | | `serialNumbers`, `traceability` | đã ở trần |
| Phiếu công đoạn | `jobCard`, `manufacturingJobCards` | cùng `manufacturing` (`:1343`) | **không có khoá**; và đừng đóng loại (mục 2.4) |
| Phiếu tiêu hao | `manufactureConsumption`, `manufacturingConsumptions` | cùng `manufacturing` (`:1346`) | **không có khoá**; đóng loại an toàn |
| Tài sản: điều chuyển, vị trí | `assetMovement`, `location` | cùng `fixedAssets` (`:913`) | **không có khoá riêng** |
| Tài sản: thẻ thiết bị | `asset` | `fixedAssets` | đóng `fixedAssets` thì **mất luôn bảo trì** (`assetMaintenance.needs = ['fixedAssets']`, `:954`) và **mất nối máy với trạm** (`server/routes/manufacturing.ts:688-693`) |

Đã đóng sẵn bằng trần, giữ nguyên: `salesPos`, `salesTaxLocations`, `foreignCurrency`, `landedCosts`, `buyingLists`, `periodValuation`. Trần hiện đóng mà DT Vina **cần mở lại**: `qualityInspection`, `assetMaintenance`; cân nhắc `quotations` (hỏi giá NCC) và `accounting` (mục 2.6).

### 1.3 Cách nhỏ nhất: khoá của dự án **[S, dựa trên mã đã đọc]**

Hai hook trong **một** file lõi `server/features/manifest.ts`:

```ts
import { PROJECT_FEATURE_KEYS, PROJECT_FEATURES } from '../project/feature-items.js'; // Project edition
export const FEATURE_KEYS = [ ...lõi..., ...PROJECT_FEATURE_KEYS ] as const;            // Project edition
export const FEATURES = [ ...lõi..., ...PROJECT_FEATURES ];                              // Project edition
```

File mới của dự án, ví dụ:

```ts
export const PROJECT_FEATURE_KEYS = ['dtSalesPapers', 'dtBuyingPapers', 'dtConsumption', 'dtAssetPapers', 'dtPages'] as const;
{ key: 'dtConsumption', kind: 'item', projectOnly: true, needs: [], types: [],
  typesNeeding: { manufactureConsumption: ['dtConsumption'] }, apiPaths: [], routes: [], ... }
```

Vì sao đúng khuôn:
- `fullEntry` đã làm y hệt: `projectOnly: true`, đóng loại của phân hệ khác bằng `typesNeeding` (`manifest.ts:1363-1382`). `workOut` xét `typesNeeding` của **mọi** khoá, không chỉ khoá đang tắt (`closed.ts:127-130`). **[Đ]**
- `projectOnly` thì không có dòng trên màn "Phân hệ và tính năng" (`server/features/service.ts:248`), nên không cần chữ giao diện cho khoá. **[Đ]**
- Test `tests/server/features.test.ts:180-206` đòi mỗi loại khai đúng một lần trong `types`; vì vậy với loại của lõi phải dùng `typesNeeding`, không lặp vào `types`. **[Đ]** Loại *mới* của dự án thì khai trong `types` của khoá dự án.
- `feature-items.ts` chỉ `import type` từ manifest để không tạo vòng import lúc chạy (`project.ts:1` đang làm thế). **[Đ]**
- Khoá nằm trong `PROJECT_CEILING`; khi chạy test lõi `activeCeiling()` rỗng (`project.ts:62-68`) nên suite của lõi vẫn thấy mọi loại mở. **[Đ]**

Hai mức đóng, dùng khác nhau:

| Mức | Khai | Hiệu quả | Dùng cho |
| --- | --- | --- | --- |
| **Đóng loại** | `typesNeeding` (+ `apiPaths`) | không ai tạo, xem, ghi; nút, menu, liên kết, bảng quyền, Excel, mẫu in, đánh số, quy trình đều mất | thứ không còn ai dùng, kể cả ngầm: `manufactureConsumption`; `assetMovement`, `location` nếu không cần |
| **Chỉ giấu trang** | `routes: ['manufacturingJobCards', …]` (đóng theo tên route, `feature-routes.ts:72,122`) | menu, Ctrl+K, URL mất; loại vẫn chạy ngầm; vẫn còn trong bảng quyền | `jobCard`, `deliveryNote`, `purchaseReceipt`, `paymentEntry` nếu theo hướng "giữ động cơ" |

Route con đi theo cha: bỏ `manufacturingJobCards` là bỏ cả `…New`, `…Record` (`feature-routes.ts:138-156` cắt cả nhánh). **[Đ]**

### 1.4 Nút và liên kết có tự mất không?

- "Tạo ▾" của bản ghi: `useCreateMenuState` lọc theo quyền tạo loại đích (`client/lib/create-menu.ts:127-160`). Đóng loại thì mất. **[Đ]** Đăng ký lại cùng `key` + `from` thì **thay** mục cũ (`:85-90`), nên file dự án đổi được đích của "Tạo phiếu giao" sang màn riêng mà không sửa `client/pages/sales/selling/routes.ts:119-157`. **[Đ]**
- Nút chính của ngăn đơn bán chọn từ các mục đó cộng quyền (`client/pages/sales/selling/record-drawer.tsx:749-757`). **[Đ]**
- Ngăn đơn mua viết tay: `canReceive`, `canBill`, `canPay` hỏi `useDocumentCan` (`client/pages/purchasing/order/record-drawer.tsx:354,355,368`). Đóng loại: mất. **Chỉ giấu trang: nút còn và dẫn tới URL chết** → cần hook hoặc thay cả trang bằng override (mục 4.5).
- Lệnh sản xuất: nút ghi công đoạn hỏi `useDocumentCan('jobCard', …)` (`client/pages/manufacturing/work-order/record-drawer.tsx:223,252-253`, `view.tsx:361-364`). **[Đ]**
- Bảng "Tổng quan" phân hệ: bước bị bỏ khi không xem được loại (`server/home-board/board.ts:204-232`). **[Đ]** Nhưng bước "Đơn cần giao" (`server/sales/board.ts:55-63`) và "Đơn cần nhận" (`server/purchasing/board.ts:42-50`) đặt trên chính đơn nên **vẫn hiện mãi** khi không có phiếu giao/nhận. **[S]**
- Mức quyền vai trò: `LEVEL_TABLE.manufacturing.anchors = ['jobCard']` (`server/permissions/levels.ts:136-147`). Đóng `jobCard` thì không còn loại neo, phạm vi mặc định thành "tất cả" (`:614-618`): mức "chỉ của tôi" của Sản xuất đọc sai. Thêm một lý do giữ loại này mở. **[Đ + S]**
- Khoảng 340 chỗ client gọi `useFeatureOff`/`useTypeClosed`, nhưng gần như toàn khoá phân hệ (`'fullEntry'` 114, `'accounting'` 83, `'stock'` 40); không chỗ nào hỏi riêng phiếu giao hay hoá đơn. Vì vậy phải rà bằng mắt sau khi đóng. **[Đ/S]**

### 1.5 File lõi cần hook cho phần giấu

| File | Hook | Bắt buộc? |
| --- | --- | --- |
| `server/features/manifest.ts` | 3 dòng ở 1.3 (file này đã có hook `activeSwitchedOn`) | có |
| `client/lib/module-map.ts` | bọc `MODULE_MAP` (mục 5.4) | chỉ khi đổi nhóm/thứ tự menu |
| `client/pages/purchasing/order/record-drawer.tsx` | điều kiện nút nhận/hoá đơn/trả tiền | chỉ khi chọn "giấu trang" mà không override trang |
| `server/sales/board.ts`, `server/purchasing/board.ts` | bỏ bước giao/nhận | nên có, hoặc override trang tổng quan |

`client/lib/module-process.ts` (sơ đồ phân hệ) lọc nút theo route còn mở nên không cần hook. **[S]**

---

## 2. Hệ quả khi đóng giao, hoá đơn, nhận, thu, chi

### 2.1 Đơn bán hàng

- Tiến độ có hai phần: `delivered` theo `deliveryNote`, `invoiced` theo `salesInvoice` (`server/sales/documents.ts:561-575`). Hoàn thành khi **mọi** phần ≥ 100 (`server/process/engine.ts:587-602`). `deliveredQty`, `invoicedQty` chỉ phiếu giao và hoá đơn ghi (`server/sales/delivery.ts`, `invoice-progress.ts`). **[Đ]**
- ⇒ không có phiếu giao/hoá đơn thì đơn đứng ở "Đã duyệt" vĩnh viễn. **[S]** Lối thoát có sẵn: đóng tay, vì `closeWithoutBelow: true` (`documents.ts:578`) cho Tạm dừng/Đóng ngay từ "Đã duyệt" (`server/process/lifecycle.ts:231`). **[Đ]**
- Lệnh sản xuất vẫn cập nhật `workOrderQty`, `producedQty` trên dòng đơn bán (`manufacturing.md`, đợt 2; `manifest.ts:1350-1353`), nên có số "đã sản xuất" mà không có số "đã giao". **[Đ]**
- Báo giá không ảnh hưởng: phần `ordered` theo `salesOrder` (`documents.ts:430-438`). **[Đ]**

### 2.2 Đơn mua hàng

- Hai phần `received` (`purchaseReceipt`) và `invoiced` (`purchaseInvoice`) (`server/purchasing/documents.ts:332-347`), đọc `receivedQty`, `invoicedQty` trên dòng (`server/purchasing/progress.ts:34-83`). Kết quả như đơn bán: chỉ đóng tay (`:349`). **[Đ]**
- **Giá mua gần nhất** đọc từ phiếu nhận đã duyệt (`server/purchasing/shared.ts:202-222`), điền vào đơn mua (`order.ts:184-204`). Không có phiếu nhận: luôn rỗng. NCC gần nhất trong báo cáo dưới tối thiểu cũng đọc phiếu nhận (`server/reports/stock.ts:617-630`). **[Đ]**

### 2.3 Tồn kho, tồn tối thiểu, nhập/xuất tay

- `stockEntry` có ba mục đích `materialReceipt | materialIssue | materialTransfer` (`server/stock/documents.ts:38-43`), `sources: [MATERIAL_REQUEST]` duy nhất (`:210`), dòng chỉ có `materialRequest`, `materialRequestItem` (`:350-354`). **Không có trường nào trỏ `purchaseOrder` hay `salesOrder`.** **[Đ]**
- "Còn dùng được" = tồn + đang mua (`qty - received_qty` của đơn mua) + đang làm − hứa giao (`qty - delivered_qty` của đơn bán) − giữ cho lệnh (`server/stock/usable.ts:10-15`, câu SQL `:158-165` và `:322-329`). Cả đơn bán, lệnh sản xuất, yêu cầu vật tư và **việc đặt lại hằng đêm** dùng chung (`server/purchasing/projected.ts:7-29`). **[Đ]**
- ⇒ Nhập kho bằng phiếu tay mà đơn mua còn mở: hàng bị tính **hai lần** (tồn + đang mua) ⇒ cảnh báo dưới tối thiểu **không nổ**. Xuất giao bằng phiếu tay mà đơn bán còn mở: bị trừ **hai lần** ⇒ báo thiếu giả. Đây là hỏng âm thầm nguy hiểm nhất. **[S]**
- Báo cáo "dưới tối thiểu" có sẵn: `reports/stock-low` (`server/reports/stock.ts:572`), mức ở `itemReorders` (`minimum`, `reorderQty`, `maxLevel`), việc đêm tạo yêu cầu vật tư (`server/purchasing/reorder.ts`), khoá `materialRequests` (`manifest.ts:523-554`). **[Đ]**

### 2.4 Lệnh sản xuất khi đóng phiếu công đoạn, phiếu tiêu hao

Đọc trong mã:
- Duyệt lệnh có công đoạn thì máy tạo phiếu công đoạn nháp cho từng dòng (`server/manufacturing/job-card-order.ts:37-43`), bằng một `systemCaller` tự cho mọi quyền (`:17-22`), không hỏi công tắc.
- Ghi sản lượng trên lệnh (`/manufacturing/workOrders/:id/report`) tạo, sửa, duyệt `jobCard` bằng quyền của người bấm (`server/manufacturing/work-order-report.ts:319-371`). Bắt đầu/Tạm dừng cũng vậy (`:162-222`).
- Nhập thành phẩm bị từ chối `ACCOUNTING_MFG_PAPER_OPERATIONS_NOT_DONE` khi lệnh có công đoạn mà `completedQty` các công đoạn chưa đủ (`server/manufacturing/finished-goods.ts:580-595`).
- Lệnh hoàn thành khi `producedQty + processLossQty >= qty`, chỉ đếm phiếu nhập thành phẩm (`work-order-progress.ts:7-49`, `work-order-types.ts:337-345`).
- Bản ngắn (`fullEntry` tắt) luôn chép công đoạn của BOM vào lệnh, bỏ qua thiết lập (`work-order.ts:161-164`); từng BOM vẫn tắt được "Có công đoạn" (`client/pages/manufacturing/bom/short.tsx:349`).

Kết luận:

| Trường hợp | Bắt đầu | Ghi sản lượng | Hoàn thành |
| --- | --- | --- | --- |
| Đóng loại `jobCard`, lệnh **có** công đoạn | được (xuất NVL) | **không** (403) | **không**: nhập thành phẩm bị chặn; phiếu nháp ngầm nằm lại, không ai mở được |
| Đóng loại `jobCard`, lệnh **không** công đoạn | được | không có gì để ghi | được: xuất NVL → nhập thành phẩm |
| **Giấu trang, giữ loại** | được | được, ngay trên lệnh | được |
| Đóng `manufactureConsumption` | không ảnh hưởng: chỉ mời khi thiết lập `materialConsumption` bật (`manufacturing.md`, màn đợt 3-6; `record-drawer.tsx:230,443`) | | |

DT Vina cần routing, ai làm bao nhiêu mỗi ca, và chi phí thực tế: cả ba đều lấy từ phiếu công đoạn (`jobCardTimeLogs`). Vậy chọn hàng thứ ba. **[S]**

Xuất NVL cho lệnh (`manufactureTransfer`) và nhập thành phẩm (`manufactureEntry`) là hai loại riêng, tự ghi sổ kho (`material-types.ts:11-24`, `material-register.ts:107-125`), không phụ thuộc phiếu bị giấu. **[Đ]**

### 2.5 Giá vốn hàng tồn

- Sổ kho định giá theo phương pháp của công ty/mặt hàng, không cần hoá đơn. Phiếu kho nhập lấy `basicRate` người dùng gõ; bỏ trống thì `receiptRate` tìm giá đang có (`server/stock/entry.ts:395-410`). **[Đ]**
- Giá đơn mua không tự chảy vào phiếu kho vì không có nối. Người nhập phải gõ giá, không thì giá nhập bằng giá cũ, hoặc bị chặn nếu chưa có giá nào. **[S]**
- Phiếu xuất NVL, nhập thành phẩm tính giá từ sổ kho nên vẫn đúng *nếu* phiếu nhập kho gõ đúng giá. **[S]**
- Bút toán ngầm: nhập bằng phiếu kho ghi Có tài khoản đối ứng của loại phiếu (`entry.ts:437-448`), không ghi phải trả. **[Đ]**

### 2.6 Công nợ và tiền

- Phải trả đọc `payable_open_items` nối `payment_ledger_entries` (`server/purchasing/payables.ts:12-17,76-140`); ba nhóm `debt`, `unbilled`, `prepaid` (`:15,165-166`). Phải thu và báo cáo công nợ bán cũng vậy (`server/reports/sales.ts:201-226`), cộng đơn chưa lập hoá đơn (`server/sales/receivables-view.ts:74-127`). Sổ này chỉ được ghi khi chứng từ ghi sổ (`server/accounting/posting.ts:563,694`). **[Đ]**
- Không hoá đơn ⇒ không có `debt`, không có hạn, không có tuổi nợ. Còn phiếu thu/chi thì chỉ hiện "trả trước". **[S]**
- Phiếu thu/chi đối trừ được với **đơn bán, đơn mua** (đặt cọc): `payment-rules.ts:724`, `payment-entry.ts:391`. Có thể dùng cho "đã thu/đã trả theo đơn", nhưng vẫn là trả trước chứ không giảm nợ. **[Đ/S]**
- **Hạn mức nợ** cộng `baseGrandTotal × (100 − progressInvoiced)` của mọi đơn chưa lập hoá đơn (`server/accounting/credit-limit.ts:165-212`). Không hoá đơn thì mọi đơn bán chưa đóng là nợ mãi, khách có hạn mức sẽ bị chặn dần. **[S]** Tránh bằng cách không đặt hạn mức, hoặc đóng đơn.
- **Kế toán đang ở trần**: phiếu thu/chi chỉ nhận `supplier` hoặc `customer`, còn lại bị từ chối `PURCHASING_PAYMENT_KIND` (`payment-rules.ts:849-866`); loại đối tác chỉ có hai (`payment-types.ts:21`). DT Vina cần thu/chi khác (thuê, điện, lương, tạm ứng) thì phải: (a) mở `accounting` (mở theo hàng chục màn sổ sách), hoặc (b) loại chứng từ tiền của dự án. **[Đ/S]**
- Đóng loại `paymentEntry` sẽ đóng cả hai chiều cùng lúc: loại dùng chung. Muốn có "Thu, chi" mà giấu "Thu tiền khách", "Trả tiền NCC" thì giấu hai route, giữ loại. **[S]**

### 2.7 Giả định của lõi sẽ gãy (danh sách kiểm)

| Giả định | Chỗ dùng | Hệ quả |
| --- | --- | --- |
| Đơn xong khi giao và lập hoá đơn đủ | `engine.ts:587-602` | đơn treo, trang Tổng quan đầy việc cũ |
| Hàng đang về = đặt − đã nhận | `usable.ts` | cảnh báo tối thiểu sai |
| Hứa giao = đặt − đã giao | `usable.ts` | "còn dùng được" âm giả |
| Nợ chưa hoá đơn = giá trị đơn | `credit-limit.ts` | vượt hạn mức giả |
| Giá mua gần nhất ở phiếu nhận | `shared.ts:202` | đơn mua không gợi ý giá |
| Lãi gộp ở dòng hoá đơn | `server/reports/sales.ts:38-70` | báo cáo lãi bán hàng rỗng |
| Kiểm chất lượng gắn với phiếu nhận, hoá đơn mua, phiếu kho | `server/stock/quality-documents.ts:47-71` | còn mỗi phiếu kho |
| Sản lượng ở phiếu công đoạn | `server/reports/manufacturing.ts:114-139` | báo cáo sản lượng, giờ máy bị đóng (`server/reports/tabs.ts:42,44`) |

### 2.8 Hai hướng, và khuyến nghị **[S]**

**A. Đóng loại, làm phiếu riêng.** Dự án viết `dtGoodsReceipt` (nguồn `purchaseOrder`) và `dtGoodsIssue` (nguồn `salesOrder`), tự ghi sổ kho qua `registerStockVoucherType` (`server/stock/gl.ts:723`, mẫu `material-register.ts:107`). Được thêm nguồn từ phía loại mới, nhưng:
- `execution.parts` của đơn nằm trong khai báo lõi (`documents.ts:561`, `:332`): loại mới không tham gia tiến độ nếu không sửa hai file đó;
- hệ thống muốn đúng tồn thì loại mới phải tự ghi `receivedQty`/`deliveredQty` trên dòng đơn, tức là viết lại phần khó nhất của `receipt.ts`, `delivery.ts` (huỷ, sửa, vượt số, đơn vị, khoá dòng);
- công nợ phải có sổ riêng hoặc ghi `payment_ledger`.

**B. Giữ động cơ, giấu mặt (khuyến nghị).** `purchaseReceipt` hiện là "Phiếu nhập kho (đơn mua)", `deliveryNote` là "Phiếu xuất kho (đơn bán)", màn rút gọn của dự án, kho gõ tay vẫn là `stockEntry`. Tiến độ, tồn, giá mua gần nhất, giá vốn đúng ngay. Phần `invoiced` còn thiếu: hoặc giữ `purchaseInvoice`/`salesInvoice` ngầm và đẻ hoá đơn tự động khi xác nhận (công nợ, hạn, tuổi nợ có ngay), hoặc cho đơn tự đóng khi giao/nhận đủ bằng một hook `useStepHandler`/`afterApproval` phía dự án.

B cần chủ dự án đồng ý rằng "giấu" nghĩa là không thấy, không phải không tồn tại. Nếu hồ sơ yêu cầu ghi "không có phiếu giao/hoá đơn" thì phải hỏi lại trước khi thiết kế.

---

## 3. Độ phủ theo chức năng

Ký hiệu: **Có** / **Tắt** (có, đang tắt ở bản này) / **Thiếu**.

| Chức năng | Trạng thái | Bảng chính | Máy chủ | Trang |
| --- | --- | --- | --- | --- |
| Khách hàng, nhóm khách | Có | `customers` | `server/catalogs/types.ts` | `client/pages/catalogs/` (`salesCustomers`) |
| Báo giá | Có | `quotations`, `quotationItems` | `server/sales/documents.ts`, `quotation-*.ts` | `client/pages/sales/selling/` |
| Báo giá lại (phiên bản) | Có: báo giá **mới** trỏ `supersedes` bản cũ, bản cũ bị khoá (`documents.ts:353`, `requote.ts`; `sales.md` "Báo giá lại"). Không phải R1/R2 trong cùng một số | như trên | `server/sales/requote.ts` | `requote-dialog.tsx` |
| Báo giá → đơn | Có, theo dòng, đặt nhiều lần (`documents.ts:459,556`) | `salesOrderItems.quotationItem` | `server/process/*` | "Lấy dòng từ báo giá" |
| Gửi báo giá, thư trả lời | Có (SMTP/IMAP) | `quotationMails` | `quotation-send.ts`, `mail-inbox.ts` | `send-dialog.tsx`, `conversation.tsx` |
| Hợp đồng | **Thiếu** (không có loại; chỉ có `termsAndConditions`) | | | |
| CRM, lịch hoạt động | **Thiếu** (không lead/opportunity/lịch). Có thay thế một phần: ToDo, giao việc, bình luận | `todos`… | `server/todo`, `server/assignment` | `client/pages/work` |
| Bảng giá thành có lợi nhuận | **Thiếu**. Có giá định mức BOM; `marginType` chỉ ở hoá đơn (`client/pages/accounting/invoices/calc.ts:100`) và biên bán lẻ của Kho (đang đóng). Không có bảng dự toán NVL + gia công + % lãi → giá báo | `boms.totalCost` | `server/manufacturing/bom-cost.ts` | BOM |
| Đơn bán | Có | `salesOrders`, `salesOrderItems` | `server/sales/` | `selling/` |
| Nhà cung cấp | Có | `suppliers` | `server/purchasing/types.ts` | `purchasingSuppliers` |
| Yêu cầu vật tư (mua/chuyển/xuất) | Có | `materialRequests` | `request-types.ts:20`, `request*.ts` | `client/pages/purchasing/request/` |
| Hỏi giá, so sánh giá NCC | **Tắt** (`quotations`) | `requestForQuotations`, `supplierQuotations` | `quote-*.ts` | `purchasing/quote/` |
| Đơn mua | Có | `purchaseOrders` | `server/purchasing/documents.ts` | `purchasing/order/` |
| Kho, phiếu nhập/xuất/chuyển tay, kiểm kê | Có | `stockEntries`, `stockReconciliations`, `stockLedgerEntries`, `stockBins` | `server/stock/` | `client/pages/stock/` |
| Tồn tối thiểu | Có | `itemReorders` | `purchasing/reorder*.ts`, `reports/stock.ts:572` | báo cáo "Dưới tối thiểu", ô mức trên mặt hàng |
| BOM | Có (nhiều cấp, kèm công đoạn) | `boms`, `bomItems`, `bomOperations` | `server/manufacturing/bom*.ts` | `manufacturing/bom/` |
| Quy trình công đoạn | Có, kể cả nhánh song song | `routings`, `routingOperations` | `routing*.ts`, `operation-graph.ts` | danh mục |
| Lệnh sản xuất | Có, một lệnh nhiều mã, từ đơn bán | `workOrders`, `workOrderItems`, `workOrderOperations`, `workOrderProducts` | `work-order*.ts` | `manufacturing/work-order/` |
| Kế hoạch sản xuất, Gantt | **Thiếu**; tài liệu ghi hoãn có chủ ý (`docs/design/san-xuat.md:15,163,223`) | | | |
| Gia công ngoài | **Thiếu**, cũng hoãn (`san-xuat.md:15`). Đơn mua dịch vụ có (`server/purchasing/service-orders.ts`), không gửi NVL đi, không nối công đoạn | | | |
| Chi phí lệnh: kế hoạch và thực tế | **Có số, đang bị giấu**: `plannedOperatingCost`, `actualOperatingCost` (`work-order-types.ts:138-149`), cập nhật từ giờ phiếu công đoạn (`job-card.ts:770-792`); NVL thực dùng `consumedQty`, báo cáo NVL so định mức. Kế toán tắt thì `hiddenFields.workOrder` giấu hết (`manifest.ts:412-428`) | `workOrders`… | | báo cáo `mfg-material` |
| Ai làm bao nhiêu | Có theo người, theo ngày (`jobCardTimeLogs.employeeName`, `reports/manufacturing.ts:114-190`) | `jobCardTimeLogs` | | báo cáo `mfg-output` |
| Theo **ca** | **Thiếu** (không có bảng ca, không có danh mục nhân viên; `employeeName` là chữ tự do) | | | |
| Máy | Có hai chỗ: trạm `workstations` (nối máy qua `assetId`, trạng thái ngừng: migration `202612300920`) và thẻ `assets` | `workstations`, `assets` | `machines.ts` | danh mục Trạm, Tài sản |
| Công suất/giờ | **Thiếu** sản lượng/giờ. Chỉ `normalCapacityHours` (giờ/tháng) cho giá thành, bị giấu khi Kế toán tắt (`manufacturing/types.ts:64`, `manifest.ts:389-398`) | | | |
| Lịch bảo trì, nhật ký, sửa chữa | **Tắt** (`assetMaintenance`): đội, lịch theo chu kỳ, nhật ký, phiếu sửa, báo cáo tới hạn, việc đêm (`manifest.ts:948-975`) | `assetMaintenances`, `assetMaintenanceTasks`, `assetMaintenanceLogs`, `assetRepairs` | `server/accounting/maintenance-*.ts` | `client/pages/accounting/maintenance/` |
| Phiếu báo hỏng (ticket) | Một phần: "Báo máy ngừng" dời việc sang trạm khác, báo người giữ (`/manufacturing/machines/:id/down`) và `assetRepair`. Không có hàng đợi ticket | | | |
| OEE | **Thiếu** (không chỗ nào nhắc) | | | |
| Phụ tùng | Một phần: phiếu sửa lấy vật tư từ kho (`assetRepair.stockItems`, khoá `assetStock`) | | `server/assets/repair-stock.ts` | |
| Phiếu kiểm chất lượng | **Tắt** (`qualityInspection`): phiếu, chỉ tiêu, mẫu, công thức min/max, cổng chặn | `qualityInspections`, `qualityInspectionReadings` | `server/stock/quality-*.ts` | `client/pages/stock/quality*` |
| Kiểm theo công đoạn/thành phẩm | **Thiếu**: phiếu kiểm chỉ gắn 3 loại (`quality-documents.ts:47-71`); có giá trị `InProcess` nhưng không gắn được lệnh hay phiếu công đoạn | | | |
| Thư viện lỗi, phiếu lỗi/8D | **Thiếu** | | | |
| Thu, chi | Có, gắn khách/NCC | `paymentEntries` | `server/accounting/payment-*.ts` | `sales/receipts`, `purchasing/pay` |
| Sổ quỹ | **Tắt/thiếu**: số tiền mặt, ngân hàng có trong báo cáo kế toán đang bị trần đóng (`accounting/reports/home-finance.ts:28-79`); chưa thấy sổ quỹ S07 dạng riêng ngoài sổ cái | | | |
| Dòng tiền theo tuần | **Thiếu** (chỉ công nợ theo tuần: `bucketOf`, `payables.ts:62-67`) | | | |
| Phải thu, phải trả | Có, cần hoá đơn (mục 2.6) | `paymentLedgerEntries` | `sales/receivables*.ts`, `purchasing/payables.ts` | `salesReceivables`, `purchasingPayables` |
| Trang chủ, bảng tổng quan | Có: "nhà máy" khi Kế toán tắt (`client/pages/home/index.tsx`, `home/factory/`), bảng từng phân hệ (`server/home-board/`) | | | |
| Excel nhập/xuất | Có, **tự động cho mọi loại đăng ký** (mẫu, xem trước, hoàn tác) (`server/excel/`, `import-export.md`) | `excelTasks` | | |
| In | Có: mẫu Word/Excel do người dùng tải lên, thẻ tự sinh theo loại, PDF qua LibreOffice (`print.md`) | `printTemplates` | `server/print/` | `/settings/print` |
| Vai trò, phạm vi dữ liệu, nhóm thông tin | Có | role của plugin authorization | `server/permissions/`, `server/documents/access.ts` | `/settings/…` |
| Nhật ký thao tác | Có, tự động cho loại đăng ký | `auditEvents` | `server/audit/` | |
| Đánh số, quy trình duyệt, giao việc, thông báo | Có, tự nhận loại mới | | `server/numbering`, `server/approval` | `/settings/process`… |

**Phải làm mới** (không có nền): hợp đồng, CRM/lịch hoạt động, dự toán có lợi nhuận, kế hoạch + Gantt, gia công ngoài, ca làm, OEE, công suất/giờ, thư viện lỗi và phiếu lỗi, sổ quỹ, dự báo dòng tiền tuần, thu/chi không đối tác.

---

## 4. Các khe mở rộng

### 4.1 Một loại chứng từ mới đi qua đâu

Máy chủ:

| Việc | Nơi | Dự án thêm từ file riêng được? |
| --- | --- | --- |
| Khai loại (trường, dòng, nguồn, đánh số, nhóm thông tin, quy trình) | `defineDocumentType()` rồi `registry.add()` (`server/documents/registry.ts:1010`) | Được: provider của dự án |
| Luật lưu | `documents.useRules(type, rules)` (`service.ts:877`) | Được |
| Ghi sổ kho/bước duyệt | `posting.useStepHandler`, `registerStockVoucherType` | Được. Chú ý `useStepHandler` là **một** handler mỗi loại (`posting.ts:218-224`): đăng ký cho loại của lõi là **ghi đè** |
| Bảng | migration trong `database/main/migrations/` đủ cột chung (`documents.md`, `process.md`): `number`, `status`, năm danh sách phạm vi `scope*`, `paramVersionId`, `lifecycleVersion`, `statusChangedAt`, `processDefinition`, `progress<Phần>`; chỉ mục `(createdAt, id)`; GIN trigram trên PostgreSQL | Được: file mới |
| Quyền `doc.<key>`, nhật ký, tìm kiếm, Excel, in, đánh số, duyệt | tự có khi đăng ký (`documents.md` "Declaring a type") | Không cần làm gì |
| Provider, route | `server/providers/index.ts`, `server/routes/index.ts` là hai mảng tĩnh | **Hook 1 dòng mỗi file** (`...projectProviders` đặt sau `ManufacturingProvider`, `AssetsProvider`; `...projectRoutes`). Nguồn phải đăng ký trước loại dùng nó (`registry.ts:1050-1055`) |
| Khoá tính năng | `manifest.ts` | đã có hook ở 1.3 (test `features.test.ts:180` bắt buộc khai) |
| Mục quyền `settings` | `authz.settings.add` trong provider (`server/providers/manufacturing.ts:157-178`) | Được |
| Mức vai trò (Không/Xem/Làm/Quản lý) | `server/permissions/levels.ts:25,83`, `HOME_ORDER` | **File lõi**, hằng số, kiểu đóng. Cần hook, hoặc chấp nhận loại dự án chỉ chỉnh ở bảng quyền chi tiết |
| Bảng Tổng quan phân hệ | `server/{sales,purchasing,stock,manufacturing}/board.ts`, `home-board/kept-answer.ts:87-144` | file lõi |
| Mẫu in kèm sẵn | `server/print/document-seeds.ts`, `seeds.ts` | file lõi; hoặc tải mẫu lên bằng tay/bằng migration |

Client:

| Việc | Nơi | Từ file riêng? |
| --- | --- | --- |
| Route danh sách/tạo/bản ghi | `defineAppRoutes()`; gom ở `client/routes.ts:150-175` | hook 1 dòng (`...projectRoutes`). Loại nằm dưới phân hệ lõi thì gắn cứng trong `client/pages/catalogs/routes.ts:372-410` |
| Menu | `client/lib/module-map.ts:194` | hook (mục 5.4) |
| Danh mục đơn giản | `client/pages/catalogs/config.ts` (`CatalogKey` là kiểu union, `:81-126`, `CATALOG_SUBSYSTEM` `:2396`), `modules.ts:60`, `parts.ts` | **file lõi**; danh mục dự án nên tự dựng trang bằng `DocumentListPage`/`DocLines` |
| Tìm kiếm chung, Mở/Tạo | `client/lib/document-links.ts:43` (`DOCUMENT_TYPE_ROUTES`) | file lõi, hook 1 dòng |
| "Tạo ▾" | `registerCreateMenuEntry` | **Được** |
| Tên hiện cho quyền trang | `client/pages/settings/page-permission-titles.ts` | file lõi, hook 1 dòng; test `tests/client/page-permission-titles.test.ts` |
| Bảng quyền vai trò | `client/pages/settings/permissions/role-page/model.ts` | file lõi |
| Chữ | `client/locales/{vi-VN,en-US,zh-CN}.ts` | file lõi, hay xung đột nhất (mục 6). Sản xuất gộp bằng `mergeLocale(viVN, manufacturingVi)` ở **dòng cuối** (`client/locales/vi-VN.ts:8037`): dự án bọc thêm một lớp ở đúng dòng đó. Chữ máy chủ ở `server/locales/` |
| Độ rộng ngăn, tên nhật ký, dòng ngắn | `drawer-widths.ts`, `settings/audit/detail-keys.ts`, `short-line-drawer.ts` | file lõi, tuỳ chọn |

Kiểm bằng ví dụ thật:
- Danh mục `routing` chạm: `server/manufacturing/routing-types.ts` + `routing.ts` + `types.ts:104` + `providers/manufacturing.ts:145`, migration `202612250320_manufacturing_routing`, `manifest.ts:1340`, `levels.ts:144`, `catalogs/config.ts:126,1724,2391,2459`, `modules.ts:411`, `parts.ts:227`, `module-map.ts:494`, `module-process.ts:308`, `role-page/model.ts:170`, `kept-answer.ts:94`, `tests/client/client-routes.test.ts:34-37`, ba file chữ. **[Đ]**
- Chứng từ `manufactureTransfer`: `material-types.ts:108`, `material-register.ts:107`, route ở `client/pages/manufacturing/routes.ts`, và `document-links.ts:127`, `drawer-widths.ts:86`, `use-work-links.ts:16`, `detail-keys.ts:43`, `page-permission-titles.ts:99`, `role-page/model.ts:132`, `server/assignment/steps.ts:457`, `accounting/home-amounts.ts:94`. **[Đ]**

### 4.2 Không mở rộng được từ ngoài

- Không có hàm thêm **trường** hay **nguồn** vào loại của lõi. `registry.applyExtras` có nhưng là một khe toàn cục, mỗi lần gọi **thay** hết phần thêm trước và do chiều kế toán dùng (`registry.ts:1110-1166`, gọi ở `server/accounting/dimension-schema.ts:323`). Dự án gọi nó thì hai bên xoá nhau. **[Đ/S]** → dữ liệu thêm của dự án đặt ở **bảng riêng 1-1** nối theo id, không thêm cột vào bảng lõi.
- `execution.parts` của một loại cố định khi khai. **[Đ]**
- Báo cáo ngắn (`server/reports/tabs.ts:26-45`) là hằng số; báo cáo dự án làm route riêng.

### 4.3 Plugin trong `packages/`

- Có 6 gói: `accounting-calc`, `approval-graph` (thư viện thường) và bốn plugin Redis chỉ có phía máy chủ (`packages/app-plugin-queue-redis/server/plugin.ts`: `defineServerPlugin({ baseDir, packageName, serviceProviders })`). **Chưa có plugin nào trong repo mang trang, menu hay migration nghiệp vụ.** **[Đ]**
- Khung cho phép: `AppServerPluginDefinition` có `serviceProviders`, `routes`, `database` (migration theo `baseDir`), `locales` (`node_modules/@nocobase/app-server/dist/plugins/types.d.ts`); `defineClientPlugin` có `routes`, `locales`, `routeComponentOverrides`, `headerActions`. Ví dụ đủ hai phía + bảng là plugin ngoài `@nocobase/app-plugin-scheduler` (`dist/{client,server,database}`). **[Đ]**
- Nhưng một module nghiệp vụ DT Vina cần `documentRegistryToken`, `documentServiceToken`, `DocumentListPage`, `DocLines`… là mã **của app**, không xuất qua gói nào (`package.json:232-246` chỉ có `imports` nội bộ `#components/*`…). Plugin trong `packages/` muốn dùng phải import ngược vào app hoặc tách lõi thành gói: không khả thi mà không sửa lõi. **[S]** `workspace.md` cũng nói trang, route, migration của app ở trong app. **[Đ]**

### 4.4 Bố cục đề nghị **[S]**

```
server/project/          feature-items.ts, providers.ts, routes/, dtvina/<module>/
client/project/          routes.ts, module-map.ts, locales/, pages/
database/main/migrations/2026…_dtv_*.ts
tests/server/project-*.test.ts, tests/client/project-*.test.tsx
.agents/rules/project.md  (viết lại cho DT Vina)
```

Hook đánh dấu `Project edition` (đang dùng sẵn, 5 chỗ): `manifest.ts`, `config/features.ts`, `providers/index.ts`, `routes/index.ts`, `client/routes.ts`, `module-map.ts`, `document-links.ts`, ba file `client/locales/*.ts` (dòng cuối), `server/locales/*.ts`, `route-overrides.ts`, `page-permission-titles.ts`, `theme-presets.ts` + `styles.css` (1 import), và `levels.ts` nếu cần mức vai trò. Khoảng 13–16 file, mỗi file 1–3 dòng.

### 4.5 Thay cả trang của lõi

`client/route-overrides.ts` thay component của một route theo `routeId`. Repo mới dùng cho trang của plugin, nhưng khung áp nó lên **cả route do app khai**: `applyClientRouteComponentOverrides(contributions.routes, …)` với `contributions` gồm `applicationContribution` và mọi plugin (`node_modules/@nocobase/app-client/dist/runtime/index.js:36-55`, `plugins.js:611-650`). **[Đ]** App mang `packageName: 'erp2'` (`client/runtime.ts:14`), nên id có dạng `erp2:purchaseOrdersRecord` **[S, theo mẫu id của plugin]**; id sai thì app báo lỗi ngay khi khởi động, dễ phát hiện.

Đây là khe tốt nhất để **đổi giao diện mà không sửa trang lõi**: một hook `...projectRouteOverrides` trong `route-overrides.ts`, rồi dự án thay ngăn đơn mua, đơn bán, lệnh sản xuất, trang chủ (`erp2:home`) bằng trang riêng. Route, quyền, menu, liên kết giữ nguyên. Lưu ý: override không thừa hưởng `presentation` (ngăn kéo/hộp thoại) nên phải khai lại; và trang đã thay không nhận sửa lỗi của lõi. Còn có `excludedRouteIds` để bỏ hẳn route (`runtime/index.js:43`), nhưng `routes` của khoá tính năng làm được và đồng bộ với máy chủ hơn.

---

## 5. Giao diện

### 5.1 Cách dựng **[Đ]**

- Khung hai tầng: thanh biểu tượng 56px (`module-rail.tsx`) + cột phân hệ 224px. Bề rộng gắn trong TSX: `'--sidebar-width': 'calc(3.5rem + 14rem + 2px)'` (`client/layouts/components/app-sidebar.tsx:192-198`), và ngưỡng gập tính theo hằng `DOCKED_SIDEBAR_REM = 3.5 + 14` (`:55`).
- Theme: token CSS ở `client/theme/themes/default.css`, `compact.css`; bộ mặc định **là `compact`** (`theme-presets.ts:6-8`). Sửa `default.css` một mình thì người dùng mặc định không thấy gì. `styles.css:14-15` import cả hai.

### 5.2 Yêu cầu của DT Vina, chỉ bằng token?

| Muốn | Bằng token | Ghi chú |
| --- | --- | --- |
| Nhấn `#0071e3` | Được: `--primary`, `--accent-foreground`, `--accent`; hiện `#1d4ed8` (`compact.css:81`) | tương phản chữ: 4,70:1 trên trắng (đạt AA), **4,31:1 trên `#f5f5f7` (không đạt 4,5)** |
| Nền `#f5f5f7` | Được: `--background` (hiện trắng, `:75`) | nhưng thiết kế hiện tại coi vùng làm việc trắng, sidebar xám; đổi thì bảng, ô nhập, phần đầu trang (`bg-background/85`) đổi theo. Test `tests/client/theme-contrast.test.ts:63-71` **đỏ** với `--primary: #0071e3` trên nền này; dùng `#0066cc` cho chữ liên kết (5,11:1) hoặc chỉnh |
| Thẻ trắng | Được: `--card: #ffffff` | |
| Bo 14px | Được: `Card` dùng `rounded-xl` = `--radius × 1.4` (`styles.css:157`); `--radius: 0.625rem` (10px) → 14px | kéo theo mọi góc khác (`rounded-lg` 10px…). 202 chỗ dùng `rounded-[…]` cố định không theo |
| Inter/hệ thống | Đã đúng (`--font-sans`: hệ thống Apple rồi Inter) | đổi thứ tự nếu muốn Inter trước |
| Sidebar 252px | **Không**: gắn trong `app-sidebar.tsx:192-198` và `:55` | hook 2 chỗ, hoặc CSS `!important` trong file dự án + ngưỡng gập vẫn tính 14rem |
| Sidebar mờ xuyên | Một phần: `--sidebar` nhận màu có alpha, nhưng `backdrop-filter` không phải token; phải thêm CSS vào `[data-slot="sidebar"]` | và nội dung phải nằm *dưới* sidebar mới thấy mờ; hiện sidebar chiếm cột riêng **[S]** |
| **Một** cột nhóm mở/đóng, không có thanh biểu tượng | **Không** | thiết kế hiện tại cố ý bỏ nhóm gập (`shell.md`: "no folding groups"; `ColumnEntry` kiểu `group` mở panel). Phải thay `AppSidebar` bằng bản dự án: hook ở `app-layout.tsx:489-495`, dùng lại `splitShellNavigation`/`arrangeModules` làm dữ liệu |

### 5.3 Theme của dự án

Thêm `client/theme/themes/dtvina.css` (sao token của `compact.css`, `[data-theme='dtvina']`), một dòng import trong `styles.css`, một mục trong `theme-presets.ts` và đổi `defaultThemePreset`. Ba file lõi, vài dòng. **[S]** Khối luật nút bo góc ở cuối `default.css`/`compact.css` gắn với tên theme (`:root[data-theme='compact'] …`) nên theme mới phải chép cả khối đó. **[Đ]** 300 chỗ mã client có màu hex cố định (đa số minh hoạ) không theo token. **[Đ]**

### 5.4 Nhóm và thứ tự menu cho riêng dự án

- `MODULE_MAP` (`client/lib/module-map.ts:194`) là nơi duy nhất nói menu; `ModuleKey` là kiểu đóng 6 giá trị (`:40-46`) và `feature-routes.ts:60` hỏi `closed.has(module.key)`, tức mỗi phân hệ phải là một `FeatureKey`. Một phân hệ mới của dự án (CRM, Chất lượng, Tài chính…) cần: thêm khoá vào `PROJECT_FEATURE_KEYS` (`kind: 'subsystem'`) và nới kiểu `ModuleKey`. **[Đ/S]**
- Hook gọn: đổi tên hằng thành `CORE_MODULE_MAP` và `export const MODULE_MAP = projectModules(CORE_MODULE_MAP)`. Trong file dự án: sắp lại, bỏ dòng, thêm phân hệ. Trang vẫn phải có **đúng một chủ**, nếu không `tests/client/module-map.test.ts:95-141` đỏ; test này kiểm cả thứ tự phân hệ, nên để hook trả bản lõi khi `underTest`. **[Đ/S]**
- Chỉ muốn đổi thứ tự/giấu vài dòng thì không cần phân hệ mới.

### 5.5 Trang chủ

Khi `accounting` tắt, trang chủ là "Nhà máy" (`client/pages/home/index.tsx`, nhánh `noAccounting`), có khu theo phiếu giao/nhận/hoá đơn (`home/factory/index.tsx:52-60`). Dashboard DT Vina nên là trang riêng; đổi bằng override `erp2:home` (mục 4.5). **[Đ/S]**

### 5.6 Thông báo NocoBase bắt buộc

- `LICENSE.txt` 5.2: không được gỡ hay đổi dòng "AI + NocoBase" và "Build reliable business systems", hay liên kết tới nocobase.com, ở góc trái dưới giao diện của **mọi ứng dụng, kể cả ứng dụng giao cho khách**; đổi khung thì phải để ở chỗ dễ thấy tương đương. Gỡ được chỉ khi có giấy phép thương mại (6.6). **[Đ]**
- Hiện trạng: component còn (`client/layouts/components/sidebar-footer.tsx`), nhưng `app-layout.tsx:487-489` đã bỏ, `AppSidebarFooter` không được import ở đâu; chữ trong component cũng bị đổi thành "AI + Quốc Thắng ERP" (`:62`). `shell.md:117-119` ghi "giữ bỏ khi nâng khung" theo lệnh chủ. **[Đ]**
- ⇒ Với bản Community, app hiện **không** thoả 5.2. Bản DT Vina phải vẽ lại dòng này nguyên văn trong sidebar mới, trừ khi công ty có giấy phép thương mại (không thấy bằng chứng trong repo). Báo cho chủ quyết trước khi giao khách. Đây là nhận xét kỹ thuật từ văn bản giấy phép, không phải tư vấn pháp lý.

---

## 6. Gộp lõi mới vào bản khách

### 6.1 Nhịp và xung đột thật **[Đ]**

- 69 merge `core/main` chỉ từ 22 đến 27/12/2026: lõi đi rất nhanh.
- File có kết quả gộp khác cả hai cha (`git diff-tree --cc` trên mọi merge), tức là nơi phải hoà hai bên:
  - `client/locales/{en-US,vi-VN,zh-CN}.ts`: 27 lần (đổi tên sản phẩm cùng lúc lõi thêm chữ);
  - `server/features/manifest.ts`: 13 lần;
  - `client/styles.css`: 8 lần (chỗ sửa bề rộng logo);
  - `.agents/rules/shell.md` 5, `client/service-provider.ts` 4, `AGENTS.md`, `module-rail.tsx`, `server/catalogs/default-masters/install.ts`, `client/pages/company-type/setup/model.ts`, `index.html`, `scripts/i18n/english-words.mjs`: vài lần.
- Xung đột thật được ghi trong thông điệp merge: `scripts/i18n/english-words.mjs` (`a57fa13a`), `default-masters/install.ts` (`5eb00481`).
- So với cha lõi, bản Quốc Thắng chỉ khác 57 file (+1057/−373), phần lớn là logo, tên và test (`git diff --stat HEAD^2 HEAD`).

### 6.2 Luật đang có (`.agents/rules/project.md`) **[Đ]**

- Đi một chiều: `git fetch core && git merge core/main`, không push `core`. Lỗi chung sửa ở lõi rồi gộp về.
- Khoá mới của lõi không dùng thì cho vào `PROJECT_CEILING`; `startsOff` cần dùng thì cho vào `PROJECT_SWITCHED_ON`. Ghi trong commit merge.
- Mỗi chỗ sửa lõi mang chú thích "Project edition".
- Test lõi chạy với dữ liệu dự án tắt (`underTest`); đổi lại suite không thử trần trên các màn, phải rà bằng mắt.

### 6.3 Migration và tên

- Tên theo thời gian, đã merge là bất biến (sửa cả định dạng cũng đổi checksum); chạy mọi file chưa chạy, xếp theo tên, kể cả tên cũ hơn file đã chạy (`node_modules/@nocobase/db/dist/src/migration/migrator.js:40-75`). **[Đ]**
- Repo đặt mốc **đi trước lịch**: tên mới nhất là `202612310100` khi hôm nay 28/12; lõi đã thêm `202612302300..2320` sau khi bản này có `202612310100`. **[Đ]** ⇒ trên máy cũ và máy cài mới thứ tự chạy khác nhau. Vì vậy: **[S]**
  - migration dự án mang tiền tố riêng, `2026MMDDHHMM_dtv_<việc>`, và chỉ tạo/sửa **bảng `dtv*`**;
  - không `alter` bảng lõi; cần thêm dữ liệu thì bảng 1-1 `dtvSalesOrderExtras(orderId unique)`;
  - khoá loại, bảng, chỉ mục, khoá tính năng, route name, namespace chữ của dự án đều có tiền tố `dtv` để không trùng lõi về sau.
- Rollback: `down` của `202612300910`, `202612300920` hỏng trên SQLite (`manufacturing.md`); giữ nguyên. **[Đ]**

### 6.4 Bản sao này mang theo gì của Quốc Thắng **[Đ]**

- `server/features/project.ts`, `server/project/masters.ts` (nhóm Khuôn, Sơn, Nhựa; đơn vị Phuy) chạy khi khai công ty (`install.ts:401`); migration `202612310100_qt_mold_default_masters.ts` nằm lại lịch sử (vô hại khi công ty chưa khai, theo test `project-edition.test.ts`).
- Tên và logo: `client/config/app.ts:6`, `service-provider.ts:107`, `app-brand.tsx`, `sidebar-footer.tsx`, `rebrand.ts`, `server/plugins.ts` (tiêu đề web push), `index.html`, `public/assets/*`, `config.example.yml:75`, `deploy/config.example.yml:11`, và các test đi kèm.
- ⇒ Nếu quyền truy cập cho phép, tạo DT Vina từ `core/main` (`thonglv111/erp-core`) rồi thêm lại cơ chế `project.ts` sẽ sạch hơn sao từ repo này: merge về sau không phải kéo theo thay đổi của Quốc Thắng, và commit "dọn Quốc Thắng" không cần tồn tại. Nếu buộc sao từ đây, vẫn đặt remote `core` là lõi, không gộp từ repo Quốc Thắng. **[S]**
- Tránh đổi tên sản phẩm trong ba file chữ: đặt tên ở `client/config/app.ts`/`config.yml` và lớp bọc của dự án, vì đó là nguồn xung đột số một.

---

## 7. Chi phí test và chạy

- Lệnh: `pnpm test` = `vitest run`; `pnpm typecheck` = `tsc -b` ba project; `pnpm lint` = oxlint; `pnpm test:e2e` = Playwright; `pnpm check` = tất cả + build (`package.json:247-264`). **[Đ]**
- Quy mô: server 484 file test, client 445, database 139, project 21, playwright 146. Chạy cả bộ không khả thi trên máy này. **[Đ/S]**
- Luật: chỉ kiểm phần chạm tới, không chạy `pnpm check` theo thói quen (`AGENTS.md`, "Before you finish"). **[Đ]**
- Chạy từng phần được: `pnpm exec vitest run tests/server/project-edition.test.ts --maxWorkers=1`, hoặc thêm `--project node|client` (hai project trong `vitest.config.ts`). **[Đ]**
- Mỗi file test dựng app: cài SQLite đủ migration lần đầu 66 giây, các file sau khoảng 10 giây nhờ bản mẫu ở `node_modules/.cache/erp2-test-database` (`workspace.md`, "Test database template"). Mẫu khoá theo băm của `server/`, `database/`, `packages/`…: **sửa mã máy chủ là cài lại một lần**. **[Đ]**
- Bộ nhớ: tài liệu yêu cầu một việc nặng một lúc trên máy **8 GB**, dưới `flock /tmp/erp2-heavy.lock`, `--maxWorkers=1`, mỗi lần giữ tối đa ~10 phút (`workspace.md:13-15`). Máy hiện còn dưới 1 GB: `tsc`, build, Playwright nên chạy ở máy khác/CI. **[Đ/S]** (Khoá này là lệnh Linux.)
- Build image: 7–12 phút (`build-and-deploy.md:166`); image 1,4 GB. **[Đ]**
- PostgreSQL: ledger và trigram chỉ thử thật trên PostgreSQL (`NOCOBASE_TEST_DB_DIALECT=postgres`, `accounting.md:592`). **[Đ]**
- Test lõi sẽ vỡ khi thêm hook và cần sửa/bọc `underTest`: `features.test.ts` (mọi loại phải khai), `module-map.test.ts`, `client-routes.test.ts` (danh sách route), `page-permission-titles.test.ts`, `theme-contrast.test.ts`, `project-edition.test.ts`. **[S]**

Thứ tự test đề nghị cho mỗi lát: 1 file đơn vị thuần (không dựng app) → 1 file server của loại mới → 1 file migration up/down → 1 file client của trang.

---

## 8. Rủi ro làm hướng này trở nên không đáng

| Rủi ro | Mức | Khi nào thành lý do dừng |
| --- | --- | --- |
| Khách đòi *không tồn tại* phiếu giao/nhận/hoá đơn, nhưng vẫn đòi đơn tự xong, tồn đúng, công nợ | Cao | nếu không chấp nhận hướng B, dự án viết lại phần khó nhất của lõi, mất phần lớn lợi ích dùng chung |
| Khoảng 12 mảng phải làm mới (cuối mục 3) | Cao | lõi chủ yếu cho nền (quyền, chứng từ, duyệt, Excel, in, kho, BOM, lệnh); khối lượng lớn vẫn là mã mới |
| Giấy phép 5.2 | Cao khi giao khách | phải quyết trước bản giao đầu |
| Lõi đổi hằng ngày (69 merge/6 ngày) | Trung bình | gộp thưa (theo tuần, theo thẻ) và giữ hook ≤ 16 file |
| Thay trang lõi bằng override | Trung bình | trang override không nhận sửa lỗi của lõi |
| Trần Kế toán vs "thu chi, sổ quỹ, dòng tiền" | Trung bình | mở Kế toán hay tự viết sổ tiền: phải chốt sớm, đổi giữa chừng tốn |

## 9. Chưa kiểm được

- Chưa chạy: hook `PROJECT_FEATURE_KEYS` có qua kiểm kiểu và không tạo vòng import trong bản build client.
- Hành vi thật khi `jobCard` bị đóng mà lệnh có công đoạn: kết luận từ mã; phần `systemCaller` tạo phiếu nháp thì thành công theo đường đọc, chưa chạy.
- Dạng chính xác của `routeId` cho route của app (`erp2:<tên>`): suy từ mẫu, chưa chạy.
- Không có ref `core/main` cục bộ; so sánh với lõi dựa trên cha thứ hai của merge gần nhất.
- "Khoảng N lần" ở 6.1 đếm file trong merge có diff kết hợp, không phải số xung đột Git đã báo.
- Giao diện: chưa mở app; các câu về trang Tổng quan, sơ đồ, sidebar là suy từ mã.
- Công ty có giấy phép thương mại NocoBase hay không.
- Sổ quỹ: chỉ tìm theo tên file và từ khoá trong `server/accounting/reports`; bên Kế toán (đang đóng) có thể có sổ tương đương ở báo cáo sổ cái theo tài khoản tiền.
