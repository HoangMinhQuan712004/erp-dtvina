# Kế toán, giai đoạn 1: thiết lập (accounting-plan.md, B2)

Phần này giữ những thứ **không đọc ra được từ code**. Cột, tên trường và nguồn ERPNext nằm trong chú thích đầu mỗi tệp
`server/accounting/*.ts`; bảng trường ở [khai-bao.md](../../docs/design/accounting-fields/khai-bao.md).

## Có gì

- Ba danh mục trong phân hệ `accounting` (tông xanh lá): `account` (Tài khoản), `costCenter` (Trung tâm chi phí),
  `fiscalYear` (Năm tài chính). Khai báo ở `server/accounting/types.ts`; bảng ở migration `202611271000_accounting_setup`.
  Tài khoản và trung tâm chi phí là cây (khung ở [documents.md](documents.md#tree-catalogs-accounting-planmd-b1)) với
  **nhiều gốc** (`multiRoot: true`): mỗi loại gốc một gốc, chỉ bộ nạp sơ đồ tạo gốc.
- Hai hàng duy nhất: `companies` (id `main`) và `accountSettings` (id `main`), tạo bằng migration, không có create/delete.
  Một công ty: không có cột `company` trên bảng nào, và `company_name` / `tax_id` nằm ở bảng công ty.
- Quyền: mục settings `accounting.settings` (đọc, sửa) cho công ty, thiết lập và bộ nạp sơ đồ. Ba danh mục dùng quyền
  `doc.<type>` như mọi danh mục. Không cấp quyền nào cho ai.
- Trang: System settings › Kế toán (`client/pages/settings/accounting`, ba tab: Công ty, Thiết lập, Sơ đồ tài khoản), API
  `/api/accounting/*` (`server/routes/accounting.ts`). Ba danh mục hiện trong menu phân hệ Kế toán.

## Luật theo từng loại (`DocumentRules`)

Khung danh mục không có chỗ cho luật riêng của từng loại; B2 thêm `server/documents/rules.ts` và `DocumentService.useRules(type,
rules)`. Móc: `prepare` (đọc trước giao dịch, vì SQLite không cho đọc bằng kết nối gốc khi đang trong giao dịch),
`beforeCreate`, `beforeUpdate`, `afterUpdate`, `beforeRemove`, `beforeActive`. Giao dịch của luật là giao dịch của việc ghi:
mọi đọc trong luật đi qua `tx`. Luật của kế toán ở `server/accounting/rules.ts`, đăng ký ở `server/providers/accounting.ts`.

Lý do từ chối là `ACCOUNTING_*` (`server/accounting/errors.ts`); tuyến `/api/documents` đổi chúng ra mã trạng thái qua
`accountingStatus`, và lời của chúng nằm ở `docs.errors.*` trong ba tệp locale. Thêm một lý do thì thêm cả ba chỗ: bảng
`ACCOUNTING_ERRORS`, ba locale, và test.

## Sổ cái chưa có (B4)

Mọi câu "tài khoản này đã có bút toán chưa" đi qua `LedgerProbe` (`server/accounting/ledger.ts`). Đến B4 nó trả "chưa có, số
dư 0" (`NO_LEDGER`, đánh dấu `TODO(B4)`), nên các luật chờ sổ cái đều cho qua. B4 thay bằng đọc thật qua
`accountingLedgerToken`.use(probe); test bật các nhánh đó bằng probe riêng (xem `accounting-setup.test.ts`). Chưa làm ở
B4: chuyển bút toán sổ cái khi gộp tài khoản (`TODO(B4)` trong `service.ts`).

## Sơ đồ tài khoản

- Mẫu nằm ở `server/accounting/charts/<khoá>.json` (+ `<khoá>.defaults.json`), do **phiên khác** viết; mã đọc mọi `*.json`
  trừ `*.defaults.json`. Khoá tệp là giá trị `chartOfAccounts` của công ty. Mẫu `disabled: "Yes"` không được đưa ra.
- **Build**: server biên dịch bằng `tsc` nên không tự mang tệp JSON đọc từ đĩa. `tsconfig.server.json` đã thêm
  `resolveJsonModule` và `server/accounting/charts/*.json` vào `include` để `tsc` chép chúng sang
  `dist/server/accounting/charts`. Đừng bỏ hai dòng đó; thêm tệp mẫu mới vào cùng thư mục là đủ.
- Nạp (`chart-load.ts`) chỉ khi `LedgerProbe.hasAnyEntries` là false, xoá hết tài khoản và trung tâm chi phí cũ, ghi cây bằng
  một lượt DFS (`lft`/`rgt` liên tục qua các gốc, như `rebuild_tree`), tạo gốc theo tên công ty và "Chính", rồi điền tài khoản
  mặc định: theo loại tài khoản (tài khoản lá có `lft` nhỏ nhất, như `set_default_accounts`), sau đó theo số tài khoản trong
  tệp `.defaults.json` (ERPNext tìm theo tên tiếng Anh, sơ đồ tiếng Việt không có tên đó). Cột tệp nêu mà không có tài khoản lá
  tương ứng thì để trống và báo ở `defaultsMissing`.
- **Khác ERPNext**: ERPNext chỉ đòi đủ năm gốc và các loại bắt buộc khi nhập từ tệp (`validate_root`,
  `get_mandatory_account_types`); erp2 đòi cho mọi sơ đồ, kể cả mẫu có sẵn. Hai kiểm tra đó là `assertChartComplete`.
- Tệp CSV/Excel: tám cột của `chart_of_accounts_importer`, tối đa 2 MB; lỗi dòng gộp lại thành một thông báo.

## Giai đoạn 1 chỉ có một tiền tệ

`defaultCurrency` mặc định VND và tài khoản luôn mang tiền tệ của công ty; giá trị khác bị từ chối
(`ACCOUNTING_ACCOUNT_CURRENCY`). Nhánh `ACCOUNTING_ACCOUNT_CURRENCY_LOCKED` (đổi tiền tệ khi có bút toán) chưa đạt tới được
cho đến khi làm đa tiền tệ (giai đoạn 3). Đổi tiền tệ công ty bị chặn khi có bút toán và mọi tài khoản mặc định phải cùng
tiền tệ.

## Năm tài chính và lịch

`autoCreateFiscalYears` (port `auto_create_fiscal_year`) chạy mỗi ngày qua `jobExecutorServiceToken`
(`erp2.accounting-fiscal-year`): năm kết thúc trong vòng 3 ngày và không phải năm ngắn thì tạo năm kế tiếp, đánh dấu
`autoCreated`. Tiến trình nào cũng chạy được: năm đã có tên đó thì bỏ qua, tên là duy nhất (`uq_fiscal_years_name`), nên hai
tiến trình chạy cùng lúc chỉ tạo một năm. Ngày là chuỗi `YYYY-MM-DD`, mọi so sánh là so sánh chuỗi.

## Đối tượng và điều khoản thanh toán (B3a)

- Danh mục mới: `paymentTerm` (`DK`), `paymentTermsTemplate` (`MDK`, dòng `terms`) trong phân hệ Kế toán
  (`server/accounting/types.ts`); `supplier` (`NCC`), `supplierGroup` (`NNCC`, cây) trong phân hệ **Mua hàng**
  (`purchasing`, tông xanh dương, `server/purchasing/types.ts`). Khách hàng và nhóm khách đã có thêm ô và dòng
  (`server/catalogs/types.ts`); bảng giá có cờ `buying`/`selling` (mặc định chỉ bán). Bảng ở migration
  `202611271100_accounting_parties`.
- Luật ở `server/accounting/party.ts` (từng luật ghi dòng ERPNext nó theo), ngày đến hạn ở `server/accounting/payment-terms.ts`
  (B6 gọi). Thứ tự provider quan trọng: `AccountingProvider`, `CatalogsProvider`, `PurchasingProvider`, vì khách nêu tên
  tài khoản và mẫu thanh toán nên chúng phải được đăng ký trước.
- Một công ty nên bảng tài khoản (`accounts`) và bảng hạn mức (`creditLimits`) của đối tượng tối đa **một dòng** (ERPNext cho
  một dòng mỗi công ty). `creditLimit` và `creditDays` cũ của khách đã chuyển: hạn mức thành dòng hạn mức, số ngày thành mẫu
  "Công nợ N ngày" (migration chạy lại ngược được). `creditLimit` của **công ty** là ô khác, giữ nguyên.
- Dòng mẫu điều khoản lấy ô từ điều khoản nó chọn (`fetch_from`), ghi đè giá trị gõ vào; tổng tỷ lệ phải 100 %.
- Móc `lines` của `DocumentRules` và `pickWhere` của ô chọn: xem [documents.md](documents.md#rules-that-see-lines-and-filter-a-picker-accounting-planmd-b3a).
- Chưa làm, có đánh dấu: `TODO(B3b)` `modeOfPayment` đang là chuỗi, đổi thành liên kết khi có Hình thức thanh toán;
  `TODO(B8)` hạn mức mới không được thấp hơn công nợ còn, kiểm hạn mức khi ghi hoá đơn; chặn nhà cung cấp (`onHold`) mới
  chỉ lưu và kiểm khi lưu, chặn thật ở B6, B7. Màn hình cho bốn danh mục mới và các dòng con để bước U (chưa có
  `CatalogConfig`, nên chưa hiện trong menu); khách chưa có ô nhập hạn mức, số ngày trên form, chỉ qua API.

## Nhật ký (audit)

Công ty, thiết lập và nạp sơ đồ ghi hành động `accounting.companyUpdate`, `accounting.settingsUpdate`, `accounting.chartLoad`
(loại đối tượng `accounting.company`, `accounting.settings`, `accounting.chart`, module cài đặt `accounting`); gộp tài khoản
ghi `accounting.accountMerge` trên loại `account`. Thêm hành động thì thêm vào `AUDIT_ACTIONS` ở
`client/pages/settings/audit/model.ts` và khoá `audit.actions.accounting.*` ở ba locale.

## Test

`tests/server/accounting-units.test.ts` (đọc tệp sơ đồ, ngày năm tài chính, khoảng tuổi nợ),
`tests/server/accounting-setup.test.ts` (tuyến 401/403/200, nạp mẫu, CSV, Excel, luật từng loại, gộp, năm tài chính),
`tests/database/accounting-setup-migration.test.ts`; B3a: `tests/server/accounting-parties.test.ts`,
`tests/server/payment-terms-dates.test.ts`, `tests/database/accounting-parties-migration.test.ts`. Mẫu thử nhỏ ở `tests/fixtures/accounting-charts/` (dùng
`AccountingService.useChartsDirectory`); mẫu thật `vn_tt99_2025` chỉ được kiểm là đọc được và đủ điều kiện nạp.
