# Tài sản không cần Kế toán (đặc tả, 18/12/2026)

Trạng thái: **đặc tả chờ duyệt**, chưa có dòng code nào. Làm theo `storage/ui-workflow/kho/brief-ts0.md`. Mẫu cách làm là lần tách Mua hàng
(`storage/ui-workflow/mua-hang/brief-mh0b.md`).

## 1. Quyết định của chủ dự án (18/12/2026) và cách đọc

Tắt Kế toán, Tài sản vẫn quản lý máy móc thiết bị:

- Dùng được: thẻ thiết bị (mã, tên, nhóm, số sê-ri, hãng, ngày đưa vào dùng, vị trí, người giữ, giấy tờ, ảnh, trạng thái); điều chuyển nơi
  dùng và người giữ; bảo trì (lịch định kỳ, việc, người làm, nhật ký, nhắc tới hạn); sửa chữa (lý do, người sửa, thời gian dừng máy, chi phí ghi
  để theo dõi, không bút toán thấy được); báo cáo thiết bị theo nơi dùng, bảo trì sắp tới hạn và quá hạn.
- Chỉ hiện khi Kế toán bật: nguyên giá, khấu hao và lịch khấu hao, đánh giá lại, thanh lý, bán, tách, vốn hoá, tài khoản, bút toán.

Chữ "hiện" ở bảng dưới là **giữ khi Kế toán tắt**; "ẩn" là **chỉ khi Kế toán bật**. Bằng chứng ERPNext là
`/home/frappe/frappe-bench/apps/erpnext/erpnext/assets/…` trong container `erpnext-dev-bench-1`, đã đọc ngày 18/12; viết tắt `AM` =
`doctype/asset_movement/asset_movement.py`, `AR` = `doctype/asset_repair/asset_repair.py`, `AML` =
`doctype/asset_maintenance_log/asset_maintenance_log.py`, `AMT` = `doctype/asset_maintenance/asset_maintenance.py`, `FAR` =
`report/fixed_asset_register/fixed_asset_register.py`.

## 2. Việc ERPNext xác nhận (nền của mọi dòng "hiện" bên dưới)

| Chứng từ | Có ghi sổ không | Bằng chứng |
| --- | --- | --- |
| Asset Movement | Không. `on_submit` và `on_cancel` chỉ gọi `set_latest_location_and_custodian_in_asset` | `AM:128-141` (không có `make_gl_entries` trong file) |
| Asset Maintenance, Asset Maintenance Log | Không. Nhật ký duyệt chỉ dời ngày của việc và đổi trạng thái thẻ | `AML:69-78`, `AML:111-134`; `AMT:80-84` (`on_update` chỉ giao việc) |
| Asset Repair | Chỉ khi `capitalize_repair_cost` bật: `make_gl_entries` nằm trong nhánh đó. Không vốn hoá thì không bút toán, chi phí đã nằm ở hoá đơn mua | `AR:233-240` (duyệt), `AR:252-259` (huỷ), `AR:409-412` |
| Thời gian dừng máy | Tính từ ngày hỏng và ngày hoàn thành, không dính sổ | `AR:291-296`, `AR:467-469` |
| Báo cáo theo vị trí | Sổ tài sản có "nhóm theo Location" | `FAR:28`, `FAR:62-67`, `FAR:420-449` |
| Báo cáo bảo trì | Report "Asset Maintenance": tên, mặt hàng, loại, việc, người làm, trạng thái, ngày tới hạn, ngày làm xong gần nhất | `report/asset_maintenance/asset_maintenance.json` |
| Quá hạn | Việc nền đặt nhật ký và việc `Planned` có hạn trước hôm nay thành `Overdue` | `AML:136-157` |

Ba chỗ lệch ERPNext mà chủ đã quyết, nên không phải lỗi của đặc tả (mục 8): thẻ không có nguyên giá (ERPNext bắt `net_purchase_amount` khi
không phải thẻ gộp, `asset.py:488` và `asset.json`), chi phí sửa chữa gõ tay (ERPNext cộng từ hoá đơn mua, `AR:223-227`), thẻ đã duyệt được
khai nguyên giá sau (ERPNext khoá, chỉ `asset_name`, `image`, `maintenance_required` sửa được sau khi duyệt, `asset.json`).

## 3. Đường đi, quyền

### 3.1 Đường client: chọn `/fixed-assets/…`

Hiện mọi trang Tài sản là con của route `/accounting` (nhóm `accountingFixedAssets` trong `client/pages/catalogs/routes.ts`, đường
`/accounting/assets`, `/accounting/asset-movements`…). Khi Kế toán tắt, `openRoutes()` đổi trang chủ `/accounting` thành `goneHome`
(một `Navigate` về `/`, không vẽ `Outlet`), nên **con của nó không mở được** dù route con còn trong cây. Giữ `/accounting/assets/…` thì phải
sửa chính khung Kế toán cho nó vẽ `Outlet` khi đã đóng, và breadcrumb của người không có quyền Kế toán vẫn nêu "Kế toán". Ít đổi và đúng hơn:
chuyển các trang Tài sản sang con của route Tài sản `/fixed-assets` (đã có, `name: fixedAssets.home`, `client/pages/subsystem-home/routes.ts`),
cùng cách Mua hàng làm với `/purchasing/…`.

- Tên route **giữ nguyên** (`accountingAssets`, `accountingAssetMovements`, `accountingMaintenanceLogs`…), `authz` giữ nguyên
  (`doc.asset` view…). Lý do: tên route là id quyền trang đã lưu; đổi tên phải có migration quyền (AGENTS.md, "Pages and routes").
  Chỉ đường (`path`) đổi, và sửa `page-permission-titles.ts` không cần vì không đổi tên.
- Đường mới: `/fixed-assets/assets`, `/asset-movements`, `/asset-maintenances`, `/maintenance-logs`, `/asset-repairs`, `/maintenance-teams`,
  `/asset-categories`, `/locations`, `/reports/by-location`, `/reports/maintenance-due`; những màn chỉ có khi Kế toán bật
  (`/asset-value-adjustments`, `/asset-capitalizations`, `/asset-shifts`, `/asset-shift-factors`, ba báo cáo tài chính) cũng chuyển sang
  `/fixed-assets/…` để một nơi duy nhất, nhưng đóng theo mục 4.
- `/accounting/assets…` và các đường cũ khác thành chuyển hướng tới đường mới (link đã lưu, thông báo cũ). Ba chỗ viết cứng
  đường trang cũ phải sửa: `client/pages/accounting/maintenance/log-fields.tsx:150`, `assets/movement-fields.tsx:307`,
  `assets/asset-actions.tsx:50` (đường trang); `assets/value-adjustment-fields.tsx:67` và `assets/adjust-screens.tsx:102` là đường API đánh giá lại, ẩn khi tắt nên giữ `accounting/…`.
- Cơ chế gắn nhóm vào trang chủ Tài sản làm đúng như `moduleRoute` làm cho `purchasing` (route cha có `componentLoader` và con); nếu
  trang chủ hiện tại (`SubsystemHomePage`, lá) không chứa được con thì đổi nó thành cha, giữ nguyên tên `fixedAssetsHome`. Đây là chỗ rủi ro
  nhất của khung, sẽ thử trước khi viết các phần khác.

### 3.2 Đường API: chọn `/api/assets/…`

`/api/accounting/*` đóng cả cây khi Kế toán tắt (`ACCOUNTING_OPEN_PATHS` chỉ mở sáu đường của Công ty). Thêm vào danh sách mở thì Tài sản
đứng dưới tên Kế toán và lẫn với các đường tài chính. Chọn `/api/assets/…` như `/api/purchasing/…`: cùng dịch vụ, đường mới gọi chung.

| Đường cũ | Đường mới | Khi Kế toán tắt |
| --- | --- | --- |
| `GET accounting/assetDefaults` | `GET assets/defaults` | mở; trả nhóm và vị trí mặc định, không trả sổ khấu hao, tài khoản |
| `GET accounting/assetSchedule`, `PUT …/rows`, `POST accounting/assets/:id/bookDepreciation` | giữ ở `accounting/…` | đóng |
| `POST accounting/assets/:id/split\|scrap\|restore` | giữ ở `accounting/…` | đóng |
| `GET accounting/assets/:id/valueAdjustmentDefaults`, `accounting/assetRepairs/purchaseInvoiceAccounts`, `accounting/assetCapitalizations/consumedAsset` | giữ | đóng |
| `POST accounting/reports/assets/register\|depreciationLedger\|balances`, `GET …/options/:kind` | giữ | đóng |
| mới | `POST assets/reports/byLocation`, `POST assets/reports/maintenanceDue`, `GET assets/reports/options/:kind` | mở, quyền `assets.reports` |
| mới | `POST assets/:id/declareCost` (mục 7) | đóng (cần Kế toán bật) |
| `/api/documents/{asset,assetCategory,location,assetMovement,assetRepair,maintenanceTeam,assetMaintenance,assetMaintenanceLog}` | không đổi | mở |

Manifest (`server/features/manifest.ts`, chỉ mục này):

- `fixedAssets.needs = []`.
- `fixedAssets.apiPaths` thành `['assets']`; sáu đường `accounting/asset*` và `accounting/reports/assets` chuyển sang `apiPaths` của mục
  `accounting` (đã đóng theo `accounting`; thêm để khi bật lại Kế toán mà tắt Tài sản thì vẫn đóng).
- `fixedAssets.types` giữ tám loại dùng khi tắt Kế toán; ba loại `assetShiftAllocation`, `assetValueAdjustment`, `assetCapitalization` và
  danh mục `assetShiftFactor` chuyển vào `typesNeeding: { …: ['accounting'] }`.
- `fixedAssets.permissions = []`: `assets.reports` phải mở khi Kế toán tắt nên không khai ở đây. Khai nó ở `server/assets/access.ts` (mới,
  theo `server/purchasing/access.ts`); `accounting.reports` đã đóng sẵn theo Kế toán.
- `fixedAssets.jobs`: tách tên việc. `'assets'` hiện bọc cả việc khấu hao (`book`) lẫn việc bảo trì (`maintenance`)
  (`server/providers/assets.ts:304,342`). Việc khấu hao đổi tên `assetBooks` và khai ở `jobs` của mục `accounting`; việc bảo trì `maintenance`
  giữ tên `assets`.
- Báo cáo tài chính và màn chỉ-Kế-toán đóng theo **tên route** vì chúng thuộc `ownedPages` của `fixedAssets` (còn bật): khai trong `routes`
  của mục `accounting`: `accountingAssetValueAdjustments`, `accountingAssetCapitalizations`, `accountingAssetShifts`,
  `accountingAssetShiftFactors`, `accountingAssetRegister`, `accountingAssetDepreciationLedger`, `accountingAssetBalances` (đối chiếu lại tên
  thật trong `client/lib/module-map.ts` khi dựng; ba loại chứng từ đã đóng theo `authz doc.<loại>` nên chỉ báo cáo cần khai tên).

### 3.3 Quyền riêng của Tài sản

| Quyền | Việc | Cấp cho ai (migration `…_assets_own_settings`) |
| --- | --- | --- |
| `assets.reports` (xem) | hai báo cáo mới và ô chọn của bộ lọc | người đang giữ `accounting.reports` xem, như mục 2.4 của Mua hàng |
| `doc.asset.*`, `doc.assetMovement.*`, `doc.assetRepair.*`, `doc.assetMaintenance*.*`, `doc.maintenanceTeam.*`, `doc.assetCategory.*`, `doc.location.*` | thẻ, điều chuyển, sửa chữa, bảo trì, nhóm, vị trí | **không đổi** (id quyền do việc đăng ký loại sinh ra, đã có) |
| `doc.asset.scrap`, `doc.asset.restore`, `doc.assetValueAdjustment.*`, `doc.assetCapitalization.*`, `doc.assetShiftAllocation.*`, `doc.assetShiftFactor.*` | thanh lý, đánh giá lại, vốn hoá, phân ca | không đổi; đóng với mọi người khi Kế toán tắt (lớp `guardAuthorization`) |
| `accounting.settings` | ba ô khấu hao trong Cài đặt kế toán | không dùng cho Tài sản: Tài sản không có trang thiết lập riêng khi Kế toán tắt (mục 4.9) |

Hiện trong ma trận quyền của vai trò dưới tên ngắn "Báo cáo thiết bị". Test chống cấp rộng: `tests/server/authorization-assignment-safety.test.ts`
phải vẫn đạt (không cấp cho `authenticated:*`).

## 4. Bảng đầy đủ: màn, trường, nút, báo cáo, thông báo, menu

### 4.1 Màn và trang

| Màn (nguồn) | Khi Kế toán tắt | Lý do và bằng chứng |
| --- | --- | --- |
| Trang chủ Tài sản (`subsystem-home/home.tsx`) | hiện, bỏ khối "tài chính" của sơ đồ (bước khấu hao, đánh giá lại, vốn hoá, phân ca); "Mới cập nhật" chỉ liệt kê loại còn mở | sơ đồ và danh sách đã đọc `closed().types`; sơ đồ cần `useFeatureOff('accounting')` cho bước vẽ tay |
| Thẻ tài sản (`/assets`, loại `asset`) | hiện; giữ tên "Thẻ tài sản" (đổi tên là việc của chủ) | không ghi sổ khi lập (mục 2) |
| Điều chuyển tài sản (`/asset-movements`) | hiện nguyên | `AM:128-141` không ghi sổ |
| Bảo trì tài sản (danh mục `assetMaintenance`) và Đội bảo trì (`maintenanceTeam`) | hiện nguyên | `AMT:80-84` |
| Nhật ký bảo trì (`assetMaintenanceLog`) | hiện nguyên | `AML:69-78` |
| Sửa chữa tài sản (`assetRepair`) | hiện, bỏ phần tài chính (4.3) | `AR:233-240` |
| Nhóm tài sản (danh mục `assetCategory`) | hiện, chỉ phần tên/mô tả; bảng sổ khấu hao và bảng tài khoản ẩn | tài khoản và sổ là kế toán; ERPNext `asset_category` có cả hai nhưng chỉ `get_depreciation_accounts` đọc chúng |
| Vị trí (danh mục `location`, cây) | hiện nguyên | cây vị trí không dính sổ |
| Đánh giá lại (`assetValueAdjustment`) | ẩn | chủ: đánh giá lại; đổi giá trị, ghi bút toán (`asset_value_adjustment.py`) |
| Vốn hoá (`assetCapitalization`) | ẩn | chủ: vốn hoá |
| Phân ca khấu hao (`assetShiftAllocation`) và Hệ số ca (`assetShiftFactor`) | ẩn | chỉ phục vụ lịch khấu hao |
| Ba báo cáo Sổ TSCĐ, Sổ khấu hao, Khấu hao và số dư | ẩn | cột nguyên giá, khấu hao; đọc sổ cái |
| Báo cáo "Thiết bị theo nơi dùng", "Bảo trì sắp tới hạn và quá hạn" | **mới, hiện cả khi Kế toán bật** | chủ; mục 5 |
| Drawer của báo cáo (`accountingAssetRegisterAsset`…) | ẩn cùng báo cáo | |
| Bảng điều khiển/ô cài đặt khấu hao ở Công ty và Cài đặt kế toán | ẩn (đã nằm trong màn Kế toán; Công ty còn mở nhưng bảy ô tài sản cố định thêm vào `hiddenFields` của `company`: `accumulatedDepreciationAccount`, `depreciationExpenseAccount`, `depreciationCostCenter`, `capitalWorkInProgressAccount`, `assetReceivedButNotBilled`, `disposalGainAccount`, `disposalLossAccount`) | tài khoản; màn Công ty giữ `COMPANY_OPEN_FIELDS` nên chỉ cần không đưa các ô này vào danh sách mở (kiểm lại khi dựng) |

### 4.2 Thẻ tài sản: từng trường (`server/accounting/asset-types.ts:323-466`)

| Trường | Khi tắt | Ghi chú |
| --- | --- | --- |
| `assetName` (tên), `itemCode` (mặt hàng), `itemName`, `assetCategory` (nhóm, lấy từ mặt hàng) | hiện | `itemCode` bắt buộc như `asset.json` `reqd=1`; mặt hàng phải là mặt hàng thiết bị (mục 4.7) |
| `assetType` | ẩn; thẻ luôn là thẻ thường (rỗng) | loại tài sản có sẵn, gộp, thành phần là nghiệp vụ kế toán (CWIP) |
| `location` (vị trí), `custodian` (người giữ) | hiện; vị trí bắt buộc (`asset.json` `reqd=1`); chỉ đổi qua điều chuyển như hiện nay | |
| `department` | hiện (đơn vị, chiều tổ chức, không phải chiều kế toán) | kiểm lại: nếu `department` chỉ để mang vào bút toán khấu hao thì ẩn |
| `costCenter` | ẩn | trung tâm chi phí là kế toán; luật `ACCOUNTING_ASSET_COST_CENTER_MISSING` (`asset-rules.ts:395-422`) bỏ qua khi tắt |
| `purchaseDate` (ngày mua) | hiện, bắt buộc (`asset.json` `reqd=1`) | |
| `availableForUseDate` (ngày đưa vào dùng) | hiện; bắt buộc khi duyệt thẻ (kể cả khi Kế toán tắt, như `asset.py:415`) | chủ nêu "ngày đưa vào dùng"; ERPNext chỉ bắt khi duyệt `asset.py:415` |
| `disposalDate`, `journalEntryForScrap` | ẩn | thanh lý |
| `calculateDepreciation`, `isFullyDepreciated`, `openingAccumulatedDepreciation`, `openingNumberOfBookedDepreciations`, `depreciationMethod`, `totalNumberOfDepreciations`, `frequencyOfDepreciation`, `nextDepreciationDate`, `defaultFinanceBook`, `deprEntryPostingStatus`, bảng `financeBooks` | ẩn; máy chủ lưu `calculateDepreciation = false` | khấu hao |
| `maintenanceRequired` | hiện, sửa được sau khi duyệt (như hiện nay) | `allow_on_submit` ở `asset.json` |
| `netPurchaseAmount`, `purchaseAmount`, `additionalAssetCost`, `totalAssetCost`, `valueAdjustmentAmount`, `valueAfterDepreciation` | ẩn; lưu 0 | nguyên giá. Luật `ACCOUNTING_ASSET_NET_AMOUNT_REQUIRED` (`asset-rules.ts:308-313`) bỏ khi tắt (lệch ERPNext theo lệnh chủ, mục 9) |
| `assetStatus` | hiện, thu gọn: Nháp, Đã duyệt, Đang bảo trì (`inMaintenance`), Đang hỏng (`outOfOrder`), Đã huỷ. Các trạng thái khấu hao, bán, huỷ bỏ, vốn hoá không xảy ra khi tắt và không liệt kê trong bộ lọc | bộ lọc của danh sách đọc từ mô tả đã lọc |
| `bookedFixedAsset`, `postingStatus`-loại cột nội bộ | ẩn | |
| `purchaseInvoice`, `purchaseInvoiceItem` | ẩn | thẻ tạo từ hoá đơn mua là đường kế toán (hoá đơn mua đã ẩn cột tài sản, `manifest.ts:222-225`) |
| `splitFrom`, `assetQuantity` | ẩn | tách thẻ; số lượng thẻ thường là 1 |
| `policyNumber`, `insurer`, `insuredValue`, `insuranceStartDate`, `insuranceEndDate`, `comprehensiveInsurance` | hiện (bảo hiểm thiết bị, "giấy tờ") | ERPNext để trong nhóm Insurance, không dính sổ |
| **số sê-ri, hãng, ảnh** | xem 4.2a | chủ nêu mà thẻ hiện chưa có cột |

**4.2a. Ba thứ chủ nêu mà thẻ chưa có.** `asset.json` của ERPNext không có ô số sê-ri hay hãng (chỉ có `image`, kiểm bằng cách đọc danh
sách `fieldname`). Chủ yêu cầu rõ nên thêm hai cột chuỗi `serialNumber` (số sê-ri, 64) và `manufacturer` (hãng, 140) vào thẻ, hiện
cả khi Kế toán bật (ô của riêng erp2, ghi trong "chỗ lệch ERPNext", mục 8). Ảnh đại diện là cột `image` (mục 11); giấy tờ: thẻ dùng khối tệp đính kèm có sẵn của trang bản
ghi (`.agents/rules/record-page.md`, `files.md`); ảnh chính của thẻ `image` (ERPNext có, `allow_on_submit`) **erp2 chưa có**; có thể dựng bằng cách lấy tệp
ảnh đầu của khối đính kèm làm ảnh đại diện, không thêm cột. Cần chủ xác nhận (mục 11, câu 3).

### 4.3 Sửa chữa (`asset-adjust-types.ts:92-160`)

| Trường | Khi tắt | Ghi chú |
| --- | --- | --- |
| `asset`, `assetName`, `failureDate` (ngày hỏng), `completionDate`, `repairStatus`, `description` (lý do), `actionsPerformed` (việc đã làm), `downtime` | hiện | `AR:291-296` |
| Người sửa | **chưa có cột**; thêm `repairedBy` (người dùng của app, `ref: 'user'`), hiện cả khi bật | chủ nêu "người sửa"; ERPNext không có ô này (ghi trong mục 9) |
| `repairCost` (chi phí) | hiện và **gõ tay được** khi Kế toán tắt; bật Kế toán thì tính từ bảng hoá đơn như hiện nay | chủ: "chi phí ghi để theo dõi"; ERPNext `AR:223-227` tính từ hoá đơn |
| `totalRepairCost` | hiện, bằng `repairCost` khi tắt | `AR:226-227` |
| `capitalizeRepairCost`, `increaseInAssetLife`, `assetValueUpdated`, `costCenter`, `project` | ẩn; lưu `false` | vốn hoá. `project` không phải kế toán nhưng nằm cùng nhóm Kế toán; ẩn theo `costCenter` |
| Bảng `invoices` (hoá đơn mua, tài khoản chi phí) | ẩn | cần tài khoản chi phí |
| Duyệt, huỷ | hiện; **không ghi sổ** vì `buildRepairLines` trả rỗng khi `capitalizeRepairCost` sai (`asset-adjust-posting.ts:41`) | `AR:233-240` |

Thẻ `outOfOrder` (có sửa chữa đang chờ) và việc không huỷ được thẻ khi đang hỏng giữ nguyên (`asset-rules.ts:807-816`).

### 4.4 Điều chuyển (`asset-types.ts:481-540`)

Mọi trường hiện: `purpose`, `transactionDate`, `referenceDoctype`, `referenceName`, bảng `assets` với `asset`, `sourceLocation`,
`targetLocation`, `fromEmployee`, `toEmployee`. Luật `asset-movement-rules.ts` không đụng sổ. Phiếu `receipt` đầu tiên do duyệt thẻ tự tạo
(`asset-rules.ts`, `make_asset_movement`, `asset.py:619`) vẫn chạy.

### 4.5 Bảo trì, đội, nhật ký (`maintenance-types.ts`)

Mọi trường hiện (không có trường tiền, tài khoản). Việc giao việc (`assignInternal`), việc nền `maintenance` (01:10), trạng thái thẻ
`inMaintenance` giữ nguyên. Chủ nêu "nhắc tới hạn": nhắc đã có là **việc cần làm (To-do) giao cho người làm** và trạng thái `overdue`; không
có thông báo email/đẩy cho bảo trì (ERPNext cũng không có: `AMT:141-160` chỉ tạo ToDo). Có làm thêm thông báo hay không là câu 4 mục 11.

### 4.6 Nhóm tài sản (`asset-types.ts`, `asset-category-rules.ts`)

| Phần | Khi tắt |
| --- | --- |
| `name`/`assetCategoryName`, mô tả | hiện |
| `nonDepreciableCategory`, `enableCwipAccounting`, bảng `financeBooks`, bảng `accounts` | ẩn |
| Luật `ACCOUNTING_ASSET_CATEGORY_ACCOUNTS_REQUIRED` (`asset-category-rules.ts:136`), `…DEPRECIATION_ACCOUNTS`, `…CWIP_ACCOUNT`, `…BOOK_*` | bỏ khi tắt (máy chủ đã ẩn bảng thì không có dòng để kiểm) |

Nhóm lập khi Kế toán tắt chưa có tài khoản: bật Kế toán sau, thẻ dùng nhóm đó mà bật khấu hao sẽ bị `checkDepreciationAccounts`
(`asset-rules.ts:172-194`) từ chối với câu đã có ("Please set Fixed Asset Account in Asset Category …"), người dùng vào nhóm điền tài khoản.
Không cần luật mới.

### 4.7 Mặt hàng (`manifest.ts:606-616`)

Thẻ đòi một mặt hàng phi kho đang dùng đã đánh dấu "tài sản cố định" (`asset-rules.ts:229-255`). Hiện cả bốn trường `isFixedAsset`,
`assetCategory`, `assetNamingSeries`, `autoCreateAssets`, `isGroupedAsset` đang ẩn theo `fixedAssets`. Khi tắt Kế toán:

- `isFixedAsset` và `assetCategory` **hiện** (nhãn "Là máy móc thiết bị", "Nhóm thiết bị"): bỏ khỏi `hiddenFields.item` của `fixedAssets`.
- `assetNamingSeries`, `autoCreateAssets`, `isGroupedAsset` ẩn (chỉ có tác dụng khi hoá đơn mua tự tạo thẻ, đường kế toán) nên chuyển sang
  `hiddenFields.item` của mục `accounting`.
- Người lập thẻ cần quyền xem mặt hàng. Người được giao quản lý thiết bị mà không có quyền tạo mặt hàng thì nhờ người có quyền lập mặt hàng
  "thiết bị" một lần: không thêm nút "tạo nhanh mặt hàng" (ERPNext không có).

### 4.8 Nút và thao tác trên thẻ (`assets/asset-actions.tsx`)

| Nút | Khi tắt | Ghi chú |
| --- | --- | --- |
| Điều chuyển (`move`) | hiện | |
| Bảo trì tài sản (`maintain`, khi `maintenanceRequired`) | hiện | `asset.js:141` |
| Sửa chữa (`repair`) | hiện | |
| Đánh giá lại (`adjust`) | ẩn | |
| Phiếu khấu hao (`entry`), Sổ cái (`ledger`) | ẩn | |
| Tách thẻ (`split`), Huỷ bỏ (`scrap`), Bán (`sell`), Khôi phục (`restore`) | ẩn | chủ: thanh lý, bán, tách |
| Huỷ thẻ (huỷ chứng từ) | hiện | chỉ khi không `inMaintenance`/`outOfOrder` (`asset-rules.ts:807-816`); bước "kiểm liên kết ngược" không còn gì kế toán để kiểm khi tắt |
| **Khai nguyên giá** | mới, chỉ khi Kế toán bật (mục 7) | |

Tab của thẻ: Lịch khấu hao ẩn; Điều chuyển, Bảo trì (nếu có), Nhật ký hiện. Tab "Nhật ký" của bản ghi giữ theo luật chung (`components.md`).
"Liên quan" của thẻ (`asset-related.ts`) chỉ liệt kê loại còn mở nên không lộ hoá đơn bán, phiếu khấu hao.

### 4.9 Thiết lập và công ty

Tài sản không có trang thiết lập riêng; ba ô khấu hao nằm ở Cài đặt kế toán (`bookAssetDepreciationEntryAutomatically`,
`calculateDeprUsingTotalDays`, `roleToNotifyOnDepreciationFailure`) và bảy ô trên công ty (mục 4.1). Tất cả ẩn khi tắt (khai
`hiddenSettings.accounting` và `hiddenFields.company` ở mục `accounting`; kiểm lại tên nhóm thật khi dựng). Không thêm màn cài đặt mới.

### 4.10 Thông báo, việc nền, Ctrl+K, menu

| Thứ | Khi tắt |
| --- | --- |
| Thông báo `depreciationFailed` | không phát (việc `book` không chạy); thông báo cũ ẩn theo `erp2.accounting.*` (đã có trong `inbox.ts`) |
| Việc nền `erp2.accounting-depreciation/book` (khấu hao + `postDueAssets`) | dừng (tên `assetBooks` thuộc `accounting`) |
| Việc nền `…/maintenance` (01:10) | chạy |
| To-do giao việc bảo trì | giữ |
| Ctrl+K | đọc từ cây route đã lọc nên tự đúng; kiểm trang "Cài đặt" của Ctrl+K không còn mục khấu hao |
| Menu cột Tài sản (`module-map.ts:444-469`) | khi tắt: Thẻ tài sản, Điều chuyển; nhóm Bảo trì (Bảo trì tài sản, Nhật ký bảo trì, Sửa chữa, Đội bảo trì); nhóm Báo cáo (hai báo cáo mới); nhóm Thiết lập (Nhóm tài sản, Vị trí). Ẩn: Phân ca, nhóm "Thay đổi giá trị", ba báo cáo tài chính, Hệ số ca. Nhóm thành rỗng thì cả nhóm biến (đã là luật của `prune`) |
| "Tất cả báo cáo" (`allReports('fixedAssets','assets')`) | nhận hai báo cáo mới |
| Số "Cần chú ý", AI, in | in: ba mẫu `asset-chuan`, `assetMovement-chuan`, `assetMaintenanceLog-chuan`, `assetRepair-chuan` còn dùng; **phải soát** mẫu `assetRepair-chuan.docx` và `asset-chuan.docx` không in cột nguyên giá khi tắt (tên mẫu trong `server/print/document-seeds.ts:160-190`), nếu có thì thêm vào `hiddenFields` hoặc tách mẫu; việc này là bước dựng, ghi lại kết quả |

## 5. Báo cáo mới (2)

Không có số tiền, đọc thẳng bảng thẻ và bảng nhật ký, không qua sổ cái. Trần dòng theo `architecture.md` (phân trang máy chủ, không tải hết).

| Báo cáo | Cột | Bộ lọc | Bằng chứng |
| --- | --- | --- | --- |
| **Thiết bị theo nơi dùng** | nơi dùng (nhóm theo vị trí, có cây), mã thẻ, tên, nhóm, người giữ, ngày đưa vào dùng, trạng thái; tổng số thiết bị mỗi nơi | vị trí (kèm nhánh con), nhóm, người giữ, trạng thái | `FAR:28,62-67,420-449` (nhóm theo Location) bỏ cột tiền |
| **Bảo trì sắp tới hạn và quá hạn** | thẻ, việc bảo trì, loại, người làm, ngày tới hạn, số ngày còn/quá hạn, ngày làm xong gần nhất, trạng thái | khoảng "tới hạn trong N ngày" (mặc định 30), chỉ quá hạn, đội, người làm, nhóm | `report/asset_maintenance/asset_maintenance.json` cột; quá hạn `AML:136-157` |

Cả hai nằm trong nhóm "Báo cáo" của cột Tài sản, mở bằng `assets.reports`, hiện chưa có In và Excel (làm sau, theo khung chung `useReportExport`). Khi
Kế toán bật cũng hiện, cạnh ba báo cáo tài chính.

## 6. Sổ ngầm: thẻ lập khi tắt Kế toán

- **Không ghi gì.** Duyệt thẻ thường chỉ ghi sổ khi hoá đơn mua đã đưa nguyên giá vào dở dang (`asset-posting.ts`, `ASSET_ACCOUNTING`), mà hoá
  đơn mua không tạo thẻ khi tắt (cột tài sản đã ẩn). Điều chuyển, bảo trì, sửa chữa (không vốn hoá) không có dòng sổ. Đường ghi sổ ngầm của
  `posting` vì vậy không được gọi cho Tài sản, không có nợ có, không có tên tài khoản trong bất cứ phản hồi nào.
- Thẻ lưu `calculateDepreciation = false`, `netPurchaseAmount = 0`, `valueAfterDepreciation = 0`, không có lịch, không có dòng sổ khấu hao.
- Máy chủ ép các giá trị này khi tắt (không tin ô ẩn): trường ẩn gửi lên thì 400 `FIELD_NOT_ALLOWED` như luật chung của `hiddenFields`.
- Luật thẻ khi tắt (`asset-rules.ts`): chạy kiểm mặt hàng, nhóm, ngày; **bỏ** các kiểm nguyên giá, trung tâm chi phí, sổ khấu hao, ngày bắt
  đầu khấu hao, hoá đơn mua (mọi khối gắn với `calculate`/`net`). Cách làm: hàm nhận cờ "kế toán đóng" từ `featuresServiceToken.closed()` và
  rẽ nhánh, không sao chép luật.

## 7. Bật Kế toán sau: người dùng nhập nguyên giá và bắt đầu khấu hao từ lúc đó

Thẻ đã duyệt thì ERPNext khoá nguyên giá (mục 2) nên cần một thao tác rõ. Chọn **"Khai nguyên giá"** trên thẻ, hiện chỉ khi Kế toán bật và thẻ
`netPurchaseAmount = 0`, chưa có lịch khấu hao, trạng thái đã duyệt, không có hoá đơn mua:

1. Người dùng nhập: nguyên giá, ngày bắt đầu khấu hao (mặc định hôm nay, không trước ngày mua), khấu hao đã có trước đó
   (`openingAccumulatedDepreciation`, mặc định 0 và số kỳ đã ghi, như thẻ "Existing Asset" `asset.py:298,523-535`), có bật khấu hao hay không,
   nhóm (đã chọn ở mặt hàng; thiếu tài khoản thì lỗi có sẵn của nhóm), trung tâm chi phí, và dòng sổ (lấy từ nhóm như thẻ mới).
2. Máy chủ làm trong một giao dịch: ghi các cột nguyên giá và giá trị còn lại, `assetType` giữ rỗng, đặt `calculateDepreciation`, tạo lịch
   từ ngày bắt đầu (cùng hàm `syncDraftSchedules` + `activateSchedules`, không viết lịch lại), đặt trạng thái. **Không ghi sổ** ghi nhận tài
   sản (đã có từ trước, số dư đầu kỳ do "Số dư đầu kỳ" nhập như thẻ có sẵn trong ERPNext); khấu hao chỉ tính từ ngày bắt đầu trở đi, không
   truy hồi.
3. Một nhật ký (audit) `asset.declareCost`, khoá Idempotency-Key, quyền `doc.asset` update.

Đây là lệch ERPNext có chủ ý duy nhất cần cơ chế mới; cách ERPNext thuần (huỷ thẻ, lập thẻ "Existing Asset" mới) sẽ huỷ cả phiếu điều chuyển
và mất lịch sử nơi dùng (`asset.py` `on_cancel`), nên không dùng. Cần chủ xác nhận (câu 1 mục 11).

## 8. Chỗ lệch ERPNext (tổng hợp, mỗi chỗ có lý do)

| # | Lệch | Lý do |
| --- | --- | --- |
| 1 | Thẻ lập được không có nguyên giá khi Kế toán tắt | lệnh chủ; ERPNext bắt `net_purchase_amount` |
| 2 | Chi phí sửa chữa gõ tay khi tắt | lệnh chủ; ERPNext tính từ hoá đơn mua |
| 3 | "Khai nguyên giá" cho thẻ đã duyệt | lệnh chủ về bật Kế toán sau; ERPNext khoá |
| 4 | Cột mới `serialNumber`, `manufacturer`, `repairedBy` | lệnh chủ nêu rõ; ERPNext không có |
| 5 | Mặt hàng hiện `isFixedAsset`, `assetCategory` khi tắt Kế toán | thẻ đòi mặt hàng thiết bị |
| 6 | Đổi đường `/accounting/…` thành `/fixed-assets/…`, `/api/accounting/…` thành `/api/assets/…` | mục 3 |

## 9. Kiểm khi dựng (bước 2)

- Test máy chủ: mở rộng `tests/server/features.test.ts`, `features-books.test.ts` (tắt Kế toán, TT99 và TT133): lập nhóm, mặt hàng, thẻ,
  duyệt, điều chuyển, bảo trì, nhật ký, sửa chữa có chi phí gõ tay; không dòng `glEntries` nào; quét chữ mọi phản hồi tìm tên tài khoản
  (số 211, 214, 811, 711, 241, tên tài khoản); bật lại Kế toán, "Khai nguyên giá" tạo lịch từ ngày bắt đầu. Đường mới: đã đăng nhập, chưa
  đăng nhập (401), không quyền (403) cho từng đường `assets/…`; ghi trường ẩn 400.
- Migration quyền `assets.reports`: up và down trên cơ sở dữ liệu thật; `tests/server/authorization-assignment-safety.test.ts` vẫn đạt.
- Client: `tests/client/features.test.tsx` thêm ca Tài sản khi tắt (menu, route, chuyển hướng đường cũ); kiểm `page-permission-titles`
  (không đổi tên nên không đổi).
- Trình duyệt: dev không tắt được Kế toán (có kỳ đã khoá) nên dùng ứng dụng thử với `FEATURES_DISABLED=accounting` trên cơ sở dữ liệu riêng
  như phiên Mua hàng; bốn cỡ 1440, 1024, 768, 390; người chỉ có quyền Tài sản; đọc từng trang tìm chữ kế toán (`features.md`, "Checked by
  using it"); ảnh vào `storage/ui-workflow/kho/ts0/`. ui-audit 0 lỗi.
- Kế toán bật: người dùng không thấy gì đổi ngoài quyền mới, hai báo cáo mới, ba ô mới (`serialNumber`, `manufacturer`, `repairedBy`) và nút
  "Khai nguyên giá".

## 10. Chỗ nối cho phiên K57d (không làm ở đây)

Dùng vật tư kho cho sửa chữa (`AR:216-221,323-390`: bảng `stock_items`, phiếu xuất kho `Material Issue` gắn `asset_repair`) và vốn hoá có
dòng hàng tồn: chỉ chừa chỗ. Cụ thể: bảng `invoices` của sửa chữa không đụng; thêm bảng `stockItems` thuộc K57d sẽ nối vào `repairCost`/
`totalRepairCost` (đã tách hai số, mục 4.3); `typesNeeding` của sửa chữa không cần `stock` ở bước này.

## 11. Quyết định của chủ (18/12/2026, sau khi duyệt đặc tả)

1. **"Khai nguyên giá"** làm theo thẻ có sẵn của ERPNext (`is_existing_asset`): nhập nguyên giá, hao mòn luỹ kế đầu kỳ, ngày bắt đầu
   khấu hao; không bút toán lúc khai (số dư đầu kỳ đi qua phần nhập số dư đầu kỳ của Kế toán); mỗi thẻ khai một lần, khi chưa có nguyên
   giá, khai xong khoá như ERPNext; không khấu hao bù kỳ trước; giữ lịch sử điều chuyển và bảo trì.
2. **Đường `/fixed-assets/…`** được đồng ý; đường cũ chuyển hướng; sửa test và Playwright dùng đường cũ; kiểm
   `tests/client/client-routes.test.ts` và `page-permission-titles`.
3. **Cột mới** `serialNumber`, `manufacturer`, `repairedBy` và `image` (ảnh đại diện như ERPNext, không lấy từ tệp đính kèm), bằng migration mới.
4. **Nhắc tới hạn** dùng cơ chế giao việc sẵn có (Assign To, "Việc của tôi") và thông báo Hộp thư đi kèm cơ chế đó; không thêm email.
   Mục 4.2a: ảnh đại diện là cột `image`, không phải tệp đính kèm đầu tiên.

## Phụ lục TS0 (2026-12-19): xuất và in hai báo cáo, mẫu in

Hai báo cáo có nút "Xuất Excel" và "In" (PDF) chạy nền qua `POST /api/assets/reports/export`; mẫu in thẻ và phiếu sửa chữa bỏ bảng khấu hao
và bảng hoá đơn khi Kế toán tắt. Chi tiết kỹ thuật ở `.agents/rules/import-export.md` và `print.md`.

