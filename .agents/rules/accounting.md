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

## Sổ cái và đường ghi sổ (B4)

Hai bảng `glEntries` và `paymentLedgerEntries` (migration `202611281000_accounting_ledger`, cột theo so-va-thanh-toan.md 2.1,
2.2; không có `company`, `to_rename`; thêm `voucherNumber`, `sort`, `createdAt`; chiều kế toán là `dimension1..5`). Mọi câu
"tài khoản này đã có bút toán chưa" đi qua `LedgerProbe` (`ledger.ts`); `GL_LEDGER` (`ledger-probe.ts`) là bản đọc thật, đăng
ký ở `providers/accounting.ts`. Bảng sổ ghi bằng knex với tên vật lý (`ledger-sql.ts`), mỗi hàm là số câu lệnh cố định
dù bao nhiêu dòng; đổi tên bảng hay cột thì sửa ở đó.

**Khai báo `accounting` trên loại chứng từ** (`DocumentTypeDefinition.accounting`, kiểu ở `posting-types.ts`): `postingDate`
(trường `date`), `build` (đọc chứng từ đã lưu, trả các dòng Nợ/Có theo thứ tự controller của ERPNext), tuỳ chọn `party`,
`partyAccount`, `subtype`, `dueDate`, `isOpening`, `remarks`, `mergeWhenEnabled` (chỉ phiếu kế toán, chứng từ thanh toán;
hoá đơn không gộp), `balanceAllowance` (`fiveUnits` cho JE/PE, mặc định `half`), `skipBalanceCheck`, `outstandingColumn`
(cột số còn nợ do đường ghi sổ ghi lại), `deferred` (ghi nền). Bảng của loại có thêm cột `postingStatus` (`string(16)`, null);
nó không phải trường. Loại không khai `accounting` thì không ghi sổ.

**Cổng ghi sổ** (`server/process/posting.ts`, token `postingGateToken`, bản thật là `PostingService`): `afterTransition` của bộ
máy gọi sau cổng duyệt và cổng việc, trong giao dịch của bước. Đã duyệt (Gửi duyệt duyệt ngay, hoặc `approve` của luồng duyệt)
thì ghi sổ; Huỷ thì ghi bút toán đảo. `revert` tự động của phần thực hiện không ghi gì. Cái cần đọc bằng kết nối gốc (công ty,
thiết lập, người có vai trò được ghi vào tài khoản đóng băng) đọc TRƯỚC giao dịch (`prepare`, cache 30 s, `forget()` khi lưu
công ty/thiết lập) và đi vào bước qua input `$posting`; bước hệ thống (luồng duyệt) không có nó nên đọc qua `tx`.
Cờ `postingStatus`: `pending` (đang chờ việc nền, `deferred` trả true) → `posted` → `reversed`; ghi lại hoặc huỷ hai lần
không viết thêm dòng nào. Việc nền gọi `PostingService.postPending`. Chưa loại thật nào dùng `accounting` (B5 trở đi).

**Thứ tự kiểm** (`prepareEntries`, đúng accounting.md 3.5): 1 ngân sách (guard) → 2 chiều bù (guard) → 3 kỳ kế toán (guard) →
4 tài khoản bị tắt → 5 chia theo phân bổ trung tâm chi phí (guard), gộp (nếu loại cho và thiết lập bật), số âm đổi bên, một dòng
duy nhất bị từ chối → 6 sổ công nợ → 7 làm tròn rồi kiểm cân (làm tròn tối đa 5 đơn vị với JE/PE, 0,5 với loại khác) → 8 ngày
đóng băng (guard), phiếu kết chuyển (guard) → 9 từng dòng: năm tài chính, tài khoản nhóm/đóng băng, trung tâm chi phí bắt
buộc với tài khoản lãi lỗ, không dùng tài khoản lãi lỗ trong bút toán đầu kỳ, đối tượng chỉ ở tài khoản phải thu/phải trả
và không bị tắt/đóng băng, tiền tệ, chiều bắt buộc (guard), số dư tài khoản phải ở một bên (`balanceMustBe`) → 10 khoá
chứng từ được trả theo thứ tự khoá, ghi sổ công nợ, ghi sổ cái, tính lại số còn nợ. Một lần ghi hỏng thì giao dịch của bước
lui, không cần hoàn tác. Xem trước (`preview`) chạy đúng đường này nhưng gom mọi lý do thay vì dừng ở cái đầu.

**Chỗ cắm của B8 và các giai đoạn sau**: `PostingService.useGuards(guards)` (kiểu `PostingGuards`, mặc định `NO_GUARDS` không
từ chối gì): `validateBudget` (giai đoạn 3), `addDimensionOffsetEntries` và `distributeByCostCenterAllocation`,
`validateRequiredDimensions` (giai đoạn 2), `validateAccountingPeriod`, `validateFrozenDate`, `validatePeriodClosing` (B8).
Ném `AccountingError` để từ chối. Khi huỷ chỉ ba guard kỳ/đóng băng/kết chuyển được gọi (ngày của bút toán đảo là ngày huỷ nếu
sổ bất biến). Thêm lý do thì thêm cả `ACCOUNTING_ERRORS` và ba locale.

**Huỷ** (3.6): sổ thường thì bút toán cũ đánh dấu `isCancelled` và có thêm dòng đảo cũng `isCancelled`, dòng sổ công nợ cũ
`delinked`; **Sổ bất biến** (`accountSettings.enableImmutableLedger`, thiết lập Kế toán › Thiết lập) thì bút toán cũ giữ nguyên,
dòng đảo ghi sống theo ngày huỷ và năm tài chính của ngày đó. Số dư mọi nơi bỏ qua dòng `isCancelled`.

**Số còn nợ**: dòng sổ công nợ ký theo loại tài khoản (phải thu +, phải trả −), `againstVoucher*` trỏ chứng từ được trả
(mặc định chính chứng từ). Sau mỗi lần ghi hoặc huỷ, số còn nợ của các chứng từ bị chạm tính lại bằng một câu `GROUP BY`
và một câu `UPDATE … CASE` mỗi loại (như `update_voucher_outstanding`). Chứng từ bị chạm bị khoá (`lockEntries`, thứ tự khoá
theo khoá) trước khi ghi, nên hai khoản trả cùng một hoá đơn cộng đúng. SQLite chạy một kết nối nên test song song chỉ kiểm
kết quả; khoá `FOR UPDATE` thật chỉ chạy trên PostgreSQL.

**API** (`server/routes/ledger.ts`, cùng mẫu `auth.required()` + kiểm quyền riêng): `GET /api/accounting/ledger/balances?tree=
account|costCenter&from&to` (cần xem danh mục Tài khoản / Trung tâm chi phí; nhóm = tổng các nút con theo `lft/rgt`, hai câu
lệnh) và `GET /api/accounting/ledger/preview/:type/:id` (cần xem loại và đọc được chứng từ; không ghi gì).

Gộp tài khoản chuyển luôn dòng sổ cái và sổ công nợ sang tài khoản đích (`mergeAccounts`).

## Phiếu kế toán (B5)

Loại `journalEntry` (`server/accounting/journal-entry.ts`, tạo bằng `createJournalEntryType(references)` vì `build` cần `JournalReferences` trong container; đăng ký sau `ACCOUNTING_TYPES` ở `server/providers/accounting.ts`). Bảng `journalEntries` + `journalEntryAccounts` (migration `202611281100_accounting_journal_entry`, tự đủ, có `down`; thêm cột thì thêm migration mới). Số `PKT-{YYYY}-{#####}` đếm lại mỗi năm theo `postingDate`. Quy trình: Gửi duyệt là duyệt luôn (`submit` rồi `approved`), luật `submit` chặn khi lệch Nợ/Có hoặc thiếu số/ngày chứng từ ngân hàng (lý do hiện trên nút), phần `accounting` ghi sổ qua `PostingService`. Không có menu, route, thẻ trang chủ: khung chứng từ chỉ sinh API `/api/documents/journalEntry/...`; thẻ danh mục chỉ do `CATALOG_CONFIGS`. Quyền theo khung chứng từ (không cấp cho ai); không đụng khởi tạo quyền nên không cần chạy `authorization-assignment-safety`.

Ba chỗ kiểm, một bộ luật (`journal-rules.ts`, `checkJournal`, port `validate` của ERPNext): khi lưu (hook `lines`, tính các ô dẫn xuất `title`, tổng, `difference`, `remark`, `againstAccount`, `accountType`, tiền…); khi ghi sổ (`buildJournalLines` chạy lại ở chế độ `post`: bắt buộc cân và có số/ngày chứng từ ngân hàng); và luật `submit` ở trên. Lý do lỗi là `ACCOUNTING_JE_*` (và `ACCOUNTING_GL_PARTY_*` dùng chung với sổ cái): thêm lý do mới phải thêm vào `ACCOUNTING_ERRORS` (`errors.ts`) và `docs.errors.*` ở ba locale. Lỗi của luật `submit` hiện ra qua mã `RULE_REJECTED` với câu thông báo, không có `ACCOUNTING_JE_*` trong thân trả về.

18 loại phiếu đều chọn được. Có hành vi riêng: `openingEntry` (ép `isOpening`, cấm tài khoản lãi lỗ, đi qua tài khoản tạm đầu kỳ loại Temporary, vd. 33882), `bankEntry` (bắt buộc `chequeNo` + `chequeDate`), `debitNote`/`creditNote` (bỏ kiểm số còn nợ của hoá đơn được tham chiếu), `writeOffEntry` (có `writeOffBasedOn`/`writeOffAmount`, nút điền dòng từ hoá đơn chờ B6), `exchangeGainOrLoss` (bỏ kiểm cân/0 khi nhiều tiền tệ; ngủ tới giai đoạn 3). Còn lại chỉ là nhãn: nội bộ liên công ty, tiền mặt, thẻ tín dụng, đối ứng, tiêu thụ đặc biệt, khấu hao, thanh lý TS, bút toán định kỳ, đánh giá lại tỷ giá, doanh thu/chi phí trả trước.

Tham chiếu dòng (`referenceType`/`referenceName`): loại JE kiểm ngay (không phải chính nó, tài khoản có trong phiếu kia, đúng chiều Nợ/Có, còn dòng chưa khớp, phiếu đã duyệt, đối tượng đúng); `salesInvoice`/`purchaseInvoice`/`salesOrder`/`purchaseOrder`/`paymentEntry` đi qua `JournalReferences.register(type, resolver)` (`journal-references.ts`, token `journalReferencesToken`). **Đây là chỗ cắm của B6**: loại chưa đăng ký thì `ACCOUNTING_JE_REFERENCE_UNAVAILABLE`. Resolver trả `ReferencedInvoice` (đối tượng, tài khoản công nợ, còn nợ, đã duyệt) hoặc `ReferencedOrder`; `register` trả hàm gỡ. Dòng tham chiếu đơn hàng phải `isAdvance=yes` và được ghi như tạm ứng gắn chính phiếu (`againstVoucher` = phiếu, `advanceVoucherType/No` = đơn). Cảnh báo không chặn (tạm ứng chưa đánh dấu, dùng tài khoản tạm ứng mặc định) ở `GET /api/accounting/journalEntries/:id/warnings`.

Đảo bút toán: `POST /api/accounting/journalEntries/:id/reverse` (cần `create` trên loại và xem được phiếu gốc, có Idempotency-Key) tạo phiếu nháp mới đảo Nợ/Có, `reversalOf` trỏ về gốc. Mỗi phiếu chỉ một phiếu đảo còn sống (đã huỷ thì đảo lại được), phiếu đảo không đảo tiếp, gốc phải đã duyệt; kiểm trong `beforeCreate` dưới khoá hàng sổ đăng ký của gốc. `reversalOf` và `isSystemGenerated` không phải của client (create ép, update bỏ).

Phiếu hơn 100 dòng (`JOURNAL_INLINE_LINE_LIMIT`) để `postingStatus='pending'`; follow-up `postPending` (chạy sau commit, có thử lại) ghi sổ trong một giao dịch riêng. `PostingService.postPending` khoá hàng sổ đăng ký trước khi ghi nên hai tiến trình cùng ghi một phiếu chỉ ghi một lần.

Độ lệch so với ERPNext: một công ty và một tiền tệ nên không có `company`, nhiều tiền tệ bị từ chối (`ACCOUNTING_JE_MULTI_CURRENCY`); in/PDF, nút điền dòng từ hoá đơn và tỷ giá chờ các bước sau; `totalAmountInWords` chỉ cho VND (`money-words.ts`).

Lỗi của luật mang mã lý do và ô bị lỗi (`.agents/rules/documents.md`, "A rule's refusal names its reason and its cell"): khi lưu là `AccountingError(reason, message, field)` với `field` dạng `lines.accounts.<chỉ số từ 0>.<trường>` (`fail` trong `journal-rules.ts`); khi duyệt, `submitRule` trả `{ code, message, field }` (`ACCOUNTING_JE_UNBALANCED` chỉ `difference`, `ACCOUNTING_JE_CHEQUE_REQUIRED` chỉ `chequeNo` hoặc `chequeDate`). API trả `error.reason`, `fieldViolations[0].field` và `error.metadata.location` = `{ field, line?, row? }` (`row` từ 1). Mọi loại dùng `useRules` hưởng chung, vd. Item Tax `lines.taxes.0.maximumNetRate` → `{ field: 'maximumNetRate', line: 'taxes', row: 1 }`. Luật mới: trường chuỗi khai `filterable` thì PostgreSQL bắt có chỉ mục trigram (`documents-indexes`); mã tiền tệ không đáng, nên `accountCurrency` không `filterable`. Một migration đã áp lên dev thì không sửa nữa dù chưa commit: chỉ mục thêm sau nằm ở migration mới (`202611281110_accounting_journal_entry_indexes`).

## Màn phiếu kế toán đọc gì từ server (U5)

- `GET /api/accounting/ledger/entries/:type/:id`: bút toán đã ghi của một chứng từ (`server/accounting/ledger-entries.ts`): `postingStatus`, các dòng đã gắn tên tài khoản, đối tượng, trung tâm chi phí, dòng đảo của phiếu đã huỷ, tổng. Cần quyền xem chứng từ. Route preview gắn tên theo cùng hàm.
- `GET /api/accounting/journalEntries/:id/reversal`: phiếu này đảo phiếu nào và phiếu nào đảo phiếu này (phiếu đảo đã huỷ không tính), cho dải "Liên quan".
- Ô đối tượng của dòng là liên kết động: `GET /api/documents/:type/options/<line>.<field>/linked?target=…` (`dynamicLinkOptions` nhận `<line>.<field>`).
- Lỗi luật của phiếu có `metadata.location = {field, line?, row?}` (`row` tính từ 1); `ACCOUNTING_JE_UNBALANCED` chỉ có `difference`, `ACCOUNTING_JE_CHEQUE_REQUIRED` chỉ có `chequeNo` hoặc `chequeDate`. Preview của phiếu lệch trả chính lỗi đó (400), không trả danh sách bút toán.
- `item.py` chỉ kiểm khoảng giá thuần của dòng thuế ở **mặt hàng**; nhóm hàng không bị kiểm (như ERPNext), nên client cũng chỉ kiểm ở mặt hàng.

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
- **Xem trước (U4)**: `chart-preview.ts` liệt kê mọi lỗi của tệp theo dòng (số dòng là dòng của tệp, tiêu đề là dòng 1) rồi chạy lại `chartFromRows` và `assertChartComplete`, nên xem trước không bao giờ nói được khi nạp từ chối. Route: `GET charts/status`, `GET charts/sample`, `POST charts/preview` (mẫu có sẵn), `POST charts/preview-upload` (tệp), `GET company/suggestions`; đều `auth.required()` và quyền `accounting.settings`. Cha của dòng tệp được tìm theo cột Parent Account (tên), không theo số.
- Màn Cài đặt kế toán có bốn tab (Công ty, Thiết lập, Sơ đồ tài khoản, Khoá sổ), mỗi tab là một route; Công ty và Khoá sổ cùng lưu qua `accounting/company`. Hook `useAccountingForm` giữ bản nháp, thanh lưu nổi và hỏi khi rời tab chưa lưu.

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
- Hạn mức mới không được thấp hơn công nợ còn: đã làm ở B8 (`checkLimitAgainstOutstanding`, mục B8 dưới). Chưa làm: chặn nhà
  cung cấp (`onHold`) mới chỉ lưu và kiểm khi lưu, chặn thật ở B6, B7. Khách chưa có ô nhập hạn mức, số ngày trên form,
  chỉ qua API. Màn hình của các danh mục B3a có từ B3b (xem dưới), form chỉ có ô đầu, dòng con để bước U.

## Ngân hàng, hình thức thanh toán, thuế, ô kế toán của mặt hàng (B3b)

- Danh mục mới (`server/accounting/types.ts`, phân hệ Kế toán, nhóm menu "Ngân hàng và thanh toán" và "Thuế"): `bank`
  (`NGH`), `modeOfPayment` (`HTTT`, dòng `accounts`), `bankAccount` (`TKNH`), `salesTaxesAndChargesTemplate` (`MTB`, dòng
  `taxes`), `purchaseTaxesAndChargesTemplate` (`MTM`), `itemTaxTemplate` (`MTH`, ô `vatKind`: byRate/exempt/notDeclared).
  Mặt hàng có thêm `isPurchaseItem`, `isSalesItem` và dòng `itemDefaults`, `taxes`; nhóm hàng có `itemGroupDefaults`,
  `taxes` (`server/catalogs/types.ts`). `is_stock_item` của ERPNext là `itemType` sẵn có, không thêm cột. Migration
  `202611271200_accounting_banks_taxes` (chạy lại ngược được); `modeOfPayment` của điều khoản và dòng mẫu điều khoản đổi
  từ chuỗi thành liên kết, giá trị cũ thành bản ghi hình thức thanh toán, chuỗi toàn dấu cách thành rỗng. `belongsTo`
  tự tạo chỉ mục cột khoá (`idx_<bảng>_<cột>`), `down` phải gỡ chỉ mục đó, `dropFields` không gỡ.
- Luật: `banking.ts` (ngân hàng, hình thức thanh toán, tài khoản ngân hàng, IBAN chỉ kiểm tổng kiểm ISO 13616, không kiểm độ
  dài theo nước), `taxes.ts` (mẫu thuế bán, mua, mẫu thuế mặt hàng), `items.ts` (mặt hàng, nhóm hàng; `resolveItemDefaults`
  cho ô ảo `vf_` của dòng mặc định: dòng mặt hàng, rồi dòng nhóm hàng, rồi cột của công ty; chưa có tuyến mở ra ngoài,
  B6 gọi trực tiếp). Mỗi luật ghi dòng ERPNext nó theo. Ô tính của dòng thuế (`taxAmount`, `total`...) có cột nhưng
  chưa tính, để B6. "Valuation + Deduct" luôn bị từ chối. Không làm: POS, xoá liên hệ và địa chỉ của ngân hàng.
- Khung: ô liên kết `late: true` cho vòng kiểu bảng giá <-> mặt hàng <-> nhà cung cấp; `DocumentRegistry.unresolvedLateLinks()`
  phải rỗng sau khi khởi động (có test). `pickWhere` nhận danh sách giá trị, `pickWhereAny` là các lựa chọn thay thế
  (ERPNext `get_expense_account`/`get_income_account`). Xem [documents.md](documents.md#late-links-and-picker-alternatives-accounting-planmd-b3b).
- Bộ nạp sơ đồ: tệp `<khoá>.taxes.json` đứng cạnh sơ đồ (không phải mẫu sơ đồ, `isChartFile` loại ra) tạo mẫu thuế bán, mua
  và mẫu thuế mặt hàng, bỏ qua mẫu trùng tên; tài khoản gọi bằng số hiệu. `releaseAccountReferences` xoá mẫu thuế, dòng
  thuế mặt hàng, tài khoản của hình thức thanh toán và đối tượng, và đặt rỗng cột tài khoản/bộ phận của dòng mặc định
  trước khi xoá tài khoản; vì vậy nạp lại sơ đồ làm lại các mẫu thuế (mẫu tự tạo thêm bằng tay mất theo). Mẫu thật
  `vn_tt99_2025.taxes.json`: thuế GTGT bán 10 % (33311), mua khấu trừ 10 % (1331), mẫu mặt hàng 0/5/8/10 %, không chịu
  thuế, không kê khai.
- Màn hình: mọi danh mục B3a và B3b có `CatalogConfig` và chỗ trong menu; form chỉ có ô đầu. Chưa có trình sửa dòng
  (mẫu điều khoản, mẫu thuế, hình thức thanh toán, dòng mặc định, thuế mặt hàng), cũng chưa có ô `partyType`/`party` của
  tài khoản ngân hàng: mẫu cần dòng bắt buộc chỉ tạo được qua API cho tới bước U.

## Tính tiền và thuế hoá đơn (B6a)

Gói nội bộ `@erp2/accounting-calc` (`packages/accounting-calc`, TypeScript thuần, không DB, không React) là **nơi duy nhất**
tính tiền, thuế, tổng và lịch thanh toán của hoá đơn. Client (số liệu trực tiếp lúc gõ) và server (số được lưu) cùng gọi nó,
nên không có hai bản tính. Mã trong gói là bản port của `controllers/taxes_and_totals.py` và
`accounts/services/payment_schedule.py`; mỗi hàm ghi dòng ERPNext nó theo. Khai báo là `workspace:*` ở `dependencies` của gốc
(server dùng); import `from '@erp2/accounting-calc'`. Dev chạy thẳng từ `src/`, build/typecheck dùng `dist` (chạy
`pnpm --filter @erp2/accounting-calc build` trước khi `tsc` gốc kiểm một file có import gói). `pnpm --filter @erp2/accounting-calc check`
chạy lint, format, typecheck (cả test), test, build.

- **Tính hoá đơn:** `calculateInvoice(input, options)` → `InvoiceCalculation` (mọi số ERPNext tính: từng dòng hàng
  `rate/amount/netRate/netAmount/stockQty/base*`, từng dòng thuế `taxAmount/total/netAmount/base*`, `itemWiseTaxDetails`, các
  tổng `netTotal/grandTotal/roundedTotal/roundingAdjustment/totalTaxesAndCharges/…`, `totalAdvance`, `outstandingAmount`).
  Hàm thuần: không đổi đầu vào, cùng đầu vào cho cùng kết quả. Đầu vào `InvoiceInput`: `kind` (`sales`/`purchase`), `items`,
  `taxes`, `itemTaxTemplates` (mẫu thuế theo mặt hàng đã nạp sẵn, khoá theo id mẫu; **người gọi** chỉ giữ dòng thuộc tài
  khoản của công ty), tỷ giá, cờ trả hàng / điều chỉnh tăng giá, chiết khấu thêm, tạm ứng, xoá nợ. Tên trường là camelCase của
  tên ERPNext; liệt kê (`onNetTotal`, `grandTotal`, `percentage`…) cùng khoá với danh mục (`CHARGE_TYPES`…).
- **Thứ tự tính** (đúng `_calculate`, `tt:87-99`): tỷ giá → giá trị dòng (bảng giá, margin, chiết khấu dòng, `rate`, `amount`,
  `base_*`) → bản đồ thuế suất theo mặt hàng → đặt lại dòng thuế (kiểm cấu hình) → giải ngược thuế đã gồm trong giá →
  `netTotal` → thuế từng dòng hàng × từng dòng thuế (năm kiểu: `actual`, `onNetTotal`, `onPreviousRowAmount`,
  `onPreviousRowTotal`, `onItemQuantity`) và `itemWiseTaxDetails` → chỉnh lệch thuế gồm trong giá → `grandTotal`,
  `roundedTotal`, `roundingAdjustment` → **chiết khấu thêm** (đổi % ra tiền, chia theo tỷ lệ `netAmount`, rồi **chạy lại từ
  bản đồ thuế**; ngoại lệ chiết khấu tiền mặt/phi thương mại trên Tổng thanh toán chỉ trừ vào `grandTotal`) → tạm ứng và
  `outstandingAmount`. Thứ tự này giữ nguyên: đổi là lệch ERPNext.
- **Làm tròn** như Frappe `flt(x, precision)`: sau từng bước. `options.precision` = `{ currency, float }` (mặc định VND:
  `{0, 3}`); `options.roundingMethod`: `bankers` (mặc định, cài đặt của máy ERPNext tham chiếu), `bankersLegacy` (mặc định của
  ERPNext), `commercial` (làm tròn nửa ra xa số 0). **Chưa có quyết định của chủ nghiệp vụ** dùng cái nào cho VND; số kế toán
  Việt Nam thường làm tròn nửa lên; B6b đã đặt thành thiết lập (`roundingMethod`, mặc định `bankers`), xem mục B6b. Precision hiện **một** cho mọi
  trường tiền, kể cả cột `base_*`; ERPNext cho cột `base_*` precision của tiền công ty, giai đoạn 3 (ngoại tệ) phải tách.
- **Cờ kiểm:** cấu hình dòng thuế sai (hàng tham chiếu, thuế gồm trong giá không hợp lệ) và thiếu tỷ giá ngoại tệ luôn ném
  `AccountingCalcError` (có `code`, `row`). Chiết khấu thêm vượt tổng và tạm ứng vượt số phải trả chỉ ném khi
  `options.validate` (server khi lưu; client khi xem trước thì để tắt). Server phải nạp `previousReturnDiscountAmount` (tổng
  chiết khấu các hoá đơn trả hàng đã duyệt của cùng hoá đơn gốc) vì gói không đọc DB.
- **Lịch thanh toán:** `buildPaymentSchedule(input, options)` → `{ rows, dueDate, amountToPay, baseAmountToPay }`. Nhận số từ
  `calculateInvoice`, ngày hoá đơn / ngày hoá đơn nhà cung cấp, các điều khoản của mẫu đã nạp (`terms`) hoặc dòng đã có
  (`rows`). Trả hàng, đầu kỳ và hoá đơn bán POS không có lịch; hoá đơn mua trả ngay quên mẫu và có một dòng. Hạn theo
  `dueDateBasedOn` (`daysAfterInvoiceDate`, `daysAfterEndOfInvoiceMonth`, `monthsAfterEndOfInvoiceMonth`) và không sớm hơn ngày
  hoá đơn; số tiền dòng = tỷ lệ × (tổng làm tròn − xoá nợ − tạm ứng). Kiểm: `validatePaymentTermsTemplate` (tỷ lệ tròn 100),
  `validatePaymentScheduleDates`, `validatePaymentScheduleAmount` (lệch quá 0,1 thì lỗi). **Lệch ERPNext có chủ ý:** ERPNext
  không dồn phần lệch làm tròn vào dòng cuối, nên tiền không lẻ (VND) mà chia 50/50 một tổng lẻ (hoặc 30/30/40…) thì tổng các
  dòng thiếu 1 và chính ERPNext từ chối hoá đơn ("Total Payment Amount … must be equal"). `absorbRoundingInLastRow` (mặc định
  `true`) đưa phần lệch vào dòng cuối; đặt `false` để có đúng dòng của ERPNext. Ngày: `addDays`, `addMonths`, `lastDayOfMonth`
  trên chuỗi `YYYY-MM-DD` (UTC); `server/accounting/payment-terms.ts` (B3a) có bản trùng hành vi, B6b nên chuyển sang gói.
- **Không port** (erp2 không có): luật giá, giảm giá mang từ chứng từ khác, quy tắc vận chuyển, POS/tiền thối/điểm thưởng, trọng
  lượng, tài khoản làm tròn theo vùng, `dont_recompute_tax`, kiểm hiệu lực mẫu thuế mặt hàng (người gọi chỉ nạp mẫu còn hiệu
  lực), hoá đơn gộp, lấy điều khoản từ đơn hàng, hoa hồng. Chỗ cần thì ghi trong chú thích đầu `totals.ts`.
- **Test:** `packages/accounting-calc/tests/`. `fixtures/invoice-cases.json` (36 ca), `schedule-cases.json` (13 ca),
  `rounding-cases.json` (1116 giá trị) do **chính ERPNext tính**, sinh bằng `generate_erpnext_fixtures.py` /
  `generate_rounding_fixtures.py` (cách chạy ở đầu mỗi tệp: dựng `frappe.get_doc` trong bộ nhớ, không `insert`, không lưu gì;
  mẫu thuế mặt hàng và mẫu điều khoản phục vụ từ bộ nhớ). Thêm ca mới = thêm vào script rồi sinh lại, đừng sửa tay JSON. Hai
  test nhỏ `tests/client/accounting-calc.test.ts` và `tests/server/accounting-calc.test.ts` chứng minh import chạy ở hai phía.

## Hoá đơn bán và hoá đơn mua (B6b)

Hai loại chứng từ `salesInvoice` (số `HDB-{YYYY}-{#####}`) và `purchaseInvoice` (`HDM-…`), đếm lại mỗi năm theo `postingDate`.
Trả hàng (`isReturn`, `returnAgainst`) và điều chỉnh tăng giá (`isDebitNote`, chỉ có ở hoá đơn bán) là **cùng chứng từ có cờ**, như
ERPNext; loại phiếu trên sổ cái (`subtype`) là `creditNote` / `debitNote` / chính loại. Mỗi loại có năm bảng dòng: `items`, `taxes`,
`advances`, `paymentSchedule`, `itemWiseTaxDetails`; trường là mọi trường giai đoạn 1 của `docs/design/accounting-fields/hoa-don.md`
(bảng 1.1 đến 1.10) cộng các cột `base_*`/tiền tệ "3 lưu từ GĐ1". Mã: `server/accounting/invoice-types.ts` (thông số hai loại),
`invoice-fields.ts` (trường, sinh từ bảng ERPNext), `invoice-errors.ts` (lý do), `invoice-store.ts` (đọc dữ liệu liên quan),
`invoice-rules.ts` (kiểm khi lưu, theo thứ tự hoa-don.md 2.1), `invoice-build.ts` (luật gắn vào khung chứng từ và dòng sổ cái),
`invoice-status.ts` (trạng thái thanh toán, thuần), `invoices.ts` (đọc lại sau thanh toán, quét quá hạn, giữ hoá đơn mua,
resolver cho phiếu kế toán), `invoice-type.ts` (khai báo loại), `server/providers/invoices.ts` (đăng ký, việc nền hằng ngày).
Bảng do `202611281300_accounting_invoices` tạo (mười hai bảng, `down` xoá đúng mười hai).

**Lưu (`lines` hook).** `checkInvoice` làm theo thứ tự hoa-don.md 2.1: cờ và đối tượng (bị tắt/bị chặn), năm tài chính, tài khoản
phải thu / phải trả (mặc định từ khách, nhóm khách, công ty), từng dòng hàng (tài khoản doanh thu / chi phí, bộ phận, mẫu thuế mặt
hàng, chiết khấu tối đa, đơn vị nguyên), dòng thuế chép từ mẫu, kiểm trả hàng, **`calculateInvoice`**, lịch thanh toán
(**`buildPaymentSchedule`** từ mẫu điều khoản của khách/nhà cung cấp/công ty), hoá đơn mua (số hoá đơn nhà cung cấp không trùng,
giữ lại). Các số do server tính **thay** giá trị gửi lên (tổng, `base_*`, `outstandingAmount`, `paymentStatus`, `inWords`, ảnh chụp
tên/mã số thuế/địa chỉ đối tượng, số tiền của dòng). Lỗi mang `ACCOUNTING_SI_*` / `ACCOUNTING_PI_*` (hơn 60 lý do chung, mỗi
loại thêm vài lý do riêng) và `metadata.location` = `{field, line, row}`; lỗi tính của gói đổi sang lý do cùng tên
(`calcReason`). Mỗi lý do mới phải có khoá `accounting.errors.<lý do>` ở ba locale (`tests/client/app-locale-coverage.test.ts`).
Không trường nào `required` ở khung: server điền được gì thì điền rồi mới từ chối bằng lý do của luật, không phải "bắt buộc" trơn.

**Duyệt = ghi sổ, huỷ = đảo.** Qua `PostingService` (B4). `buildInvoiceLines` sắp dòng sổ cái theo hoa-don.md 3.1/3.2: dòng đối
tượng (phải thu / phải trả), thuế, dòng hàng, chênh lệch làm tròn, hoá đơn mua trả ngay (trả tiền), xoá nợ; chạy lại `checkInvoice`
ở chế độ ghi sổ nên số ghi đúng số đã duyệt. `outstandingAmount` nằm trên hoá đơn và **tính lại từ sổ công nợ** mỗi khi phiếu
kế toán/phiếu thu chi/hoá đơn trả hàng đụng tới (`afterOutstanding`); sau mỗi bước duyệt/huỷ `afterStep` đọc lại trạng thái và
hoá đơn gốc của phiếu trả hàng (có thể thành "Đã trả hàng"). Trả hàng: số lượng dòng phải âm; hoá đơn gốc (`returnAgainst`) có thể để trống, còn đã nêu thì phải đã duyệt, cùng đối tượng
và tài khoản, không trả hàng của một hoá đơn trả hàng, không vượt số lượng/đơn giá gốc; `updateOutstandingForSelf` đúng/sai
quyết định nó giữ số còn nợ âm của riêng nó hay trừ vào số còn nợ của hoá đơn gốc, và tự đổi thành đúng khi giá trị trả vượt
số còn nợ của hoá đơn gốc (`accounts_controller.py:199-245`).

**Trạng thái thanh toán (`paymentStatus`, hoa-don.md 2.5).** Cột `status` của chứng từ là bước duyệt, nên `status` của ERPNext
thành `paymentStatus` (`draft`, `cancelled`, `overdue`, `partlyPaid`, `unpaid`, `creditNoteIssued`/`debitNoteIssued`, `return`,
`paid`, `submitted`). Quá hạn ưu tiên hơn "thanh toán một phần" như `status.py`. Lịch thanh toán `outstanding`/`paidAmount` theo
tiền đã trả, **trả dòng đến hạn sớm nhất trước** (`settleSchedule`). Việc nền hằng ngày (`InvoicesProvider`, một lần cho mọi
tiến trình, hiện trên màn "Việc nền") đưa hoá đơn quá hạn thành `overdue`.

**Hoá đơn mua:** trả ngay (`isPaid`, `cashBankAccount`) thêm dòng ghi nợ phải trả/ghi có tiền và không có lịch còn nợ; giữ lại
(`onHold`, `releaseDate`) **không sửa qua chứng từ** (đã duyệt thì không sửa) mà qua `setPurchaseHold` (hàm service, B8 hoặc màn
hình sau gắn vào). Resolver cho phiếu kế toán: `registerInvoiceReferences`; hoá đơn mua đang giữ chặn phiếu đến `releaseDate` (hoặc
mãi nếu không có ngày).

**Điểm cắm cho bước sau.** `useInvoicePostingHooks` ở `invoice-build.ts`: B7 cấn tạm ứng vào bảng `advances` (bảng và cột đã có,
chưa có logic cấn), B8 kiểm hạn mức tín dụng và hạn mức quá hạn ngay sau khi ghi sổ hoá đơn bán (cùng giao dịch, xem mục B8). Chưa làm: đơn hàng, phiếu giao, kho, POS, các trường "Không làm".

**Lệch ERPNext (có chủ ý, theo quyết định của điều phối).**

1. **Dòng cuối của lịch thanh toán nhận phần lệch làm tròn** (`absorbRoundingInLastRow: true`): VND không có số lẻ, chia 50/50 một
   tổng lẻ ra 226110 và 226111; ERPNext để lệch rồi từ chối hoá đơn. Ghi chi tiết ở mục B6a.
2. **Cách làm tròn** là một thiết lập (`accountSettings.roundingMethod`, `bankers` mặc định, hoặc `commercial`; migration
   `202611281200`, trường API `roundingMethod`, chưa có UI). Gói tính tiền đọc nó. **Đường ghi sổ (`roundTo` của B4) vẫn làm tròn
   nửa ra xa số 0** nhưng số tiền hoá đơn đã được gói làm tròn trước nên bước đó không đổi giá trị.
3. `status` thành `paymentStatus`; `is_opening` là ô tick (không phải "Yes"/"No"); không có cột `company` (một công ty).
4. Không có `enable_discount_accounting`: hai cột `discountAccount` / `additionalDiscountAccount` có nhưng **chưa ghi sổ**; chiết
   khấu thêm giảm thẳng doanh thu như ERPNext khi cờ tắt.
5. Hoá đơn trả hàng kiểm hoá đơn gốc ngay lúc lưu (đã duyệt, cùng đối tượng, ngày không trước ngày gốc, số lượng và đơn giá không
   vượt gốc, tính cả các lần trả trước); ERPNext chỉ kiểm một phần ở lúc lưu và phần còn lại ở sổ cái.
6. Thuế theo mặt hàng tra theo **tài khoản thuế** như ERPNext: hai dòng thuế cùng tài khoản thì thuế suất của dòng sau đè dòng
   trước. Muốn hai thuế khác nhau phải dùng hai tài khoản.
7. Mọi bảng dòng không nhận trường lạ (`replaceLines` từ chối ngoài khai báo); thời gian ghi sổ là chuỗi `HH:MM:SS`.
8. `conversion_factor` mặc định 1 (không có bảng quy đổi đơn vị theo mặt hàng ở giai đoạn 1). `server/accounting/payment-terms.ts`
   (B3a) giữ bản tính ngày riêng, cùng hành vi với gói (đã có test); chưa gộp.

## Chứng từ thanh toán và tiền trả trước (B7a, server)

Loại `paymentEntry` (`server/accounting/payment-entry.ts`, luật lưu `payment-rules.ts`, tính số thuần `payment-calc.ts`, dịch vụ cấn `payments.ts`, provider `server/providers/payments.ts`). Bảng: `paymentEntries`, `paymentEntryReferences`, `paymentEntryDeductions`, `advanceTaxesAndCharges`, `advancePaymentLedgerEntries` (migration `202611281400_accounting_payment_entry`, có 3 mẫu số theo điều kiện PT/PC/CT-{YYYY}-{#####}).

1. **Ba kiểu**: `receive` (Thu tiền), `pay` (Chi tiền), `internalTransfer` (Chuyển nội bộ). Mẫu số chọn theo `paymentType` qua `numberingSeries.conditions`.
2. **Thứ tự kiểm lúc lưu** (`checkPayment`, lỗi `ACCOUNTING_PE_*` kèm trường và dòng, ví dụ `lines.references.0.allocatedAmount`): loại, ngày, năm tài chính, hình thức thanh toán, đối tượng, tài khoản, ngân hàng, số tham chiếu và ngày (tài khoản loại ngân hàng bắt buộc `chequeNo`/`chequeDate`), số tiền, khấu trừ, tham chiếu, thuế, tính số. Lúc duyệt (`mode: 'post'`) kiểm lại và **khoá các hoá đơn trỏ tới `FOR UPDATE` theo thứ tự id** rồi mới đọc số còn nợ, nên hai phiếu cùng trả một hoá đơn thì phiếu sau thấy phần còn lại và bị chặn (test PostgreSQL).
3. **Tham chiếu**: hoá đơn bán, hoá đơn mua, phiếu kế toán; đơn bán/đơn mua là chỗ cắm qua `journalReferencesToken` (resolver `kind: 'order'`), chưa đăng ký thì `ACCOUNTING_PE_REFERENCE_UNAVAILABLE`. Số phân bổ không vượt số còn nợ đọc lại lúc lưu (và không vượt phần còn lại của đợt thanh toán nếu hoá đơn trả theo đợt, khi đó dòng phải chọn đợt). Phần chưa phân bổ là tiền trả trước: dòng sổ công nợ trỏ chính phiếu.
4. **Khấu trừ** gồm phí ngân hàng, chênh lệch, chiết khấu trả sớm (`paymentTermDiscount` tính lúc lưu theo lịch thanh toán, đồng bộ lại lúc duyệt). Duyệt chỉ khi `differenceAmount` bằng 0 (`ACCOUNTING_PE_DIFFERENCE_NOT_ZERO`). Chuyển nội bộ mà nhận ít hơn chi thì phần chênh thành một dòng khấu trừ vào `company.bankChargesAccount` (thiếu thì `ACCOUNTING_PE_EXCHANGE_ACCOUNT_REQUIRED`).
5. **Bút toán** (`buildPaymentLines`): bên đối tượng (từng tham chiếu, rồi phần chưa phân bổ), tiền, khấu trừ, thuế. Ghi sổ cái, sổ công nợ qua đường B4; `advancePaymentLedgerEntries` chỉ ghi cho tham chiếu đơn hàng (như ERPNext), nên khoản trả trước thường không có dòng ở đó. Huỷ đảo sổ, trả lại số còn nợ và trạng thái của hoá đơn.
6. **Tiền trả trước trên hoá đơn**: bảng `advances` của hoá đơn lấy các phiếu thanh toán đã duyệt còn `unallocatedAmount` (`GET /api/accounting/invoices/:type/:id/advances`, cần quyền xem loại hoá đơn). `allocateAdvancesAutomatically` tự cấn lúc lưu. Cấn = thêm dòng tham chiếu vào phiếu thanh toán rồi dựng lại sổ công nợ của phiếu (`PostingService.rebuildPaymentLedger`), sổ cái giữ nguyên, nên số còn nợ hoá đơn luôn đi từ sổ công nợ. Advance từ phiếu kế toán là B7b.
7. **Huỷ hoá đơn đã có thanh toán**: theo `unlinkPaymentOnCancellationOfInvoice` (mặc định bật): bật thì các phiếu tự gỡ và phần đó thành tiền trả trước, tắt thì chặn bằng `ACCOUNTING_PE_INVOICE_HAS_PAYMENTS`.
8. **Làm tròn**: đường ghi sổ đọc `roundingMethod` (`bankers`/`commercial`) của Cài đặt kế toán (`roundTo(value, precision, method)`); test ở `accounting-ledger.test.ts`.
9. **Chỗ cắm còn lại cho B7b**: `allocateToReference`, `releaseReference`, `rebuildPaymentLedger` dùng chung cho đối trừ công nợ và gỡ đối trừ; đơn hàng; giao diện, menu, route, thẻ trang chủ (U6). Quyền đi theo khung chứng từ, không cấp cho ai.
10. **`JournalReferences` không đăng ký cho `paymentEntry`**: ERPNext không kiểm gì ở đó và `PARTY_REFERENCES` không có phiếu thanh toán.

Lệch ERPNext (có chủ đích): một tiền tệ, tỷ giá 1, ngoại tệ chỉ lưu cột; thuế của phiếu tính trước các số cần thuế gộp (ERPNext tính ngược); tài khoản bank-type bắt buộc `chequeNo`/`chequeDate` như `validate_transaction_reference`; Dunning và Payment Entry không có trong loại tham chiếu; phiếu duyệt rồi dựng lại sổ công nợ thì bỏ qua kiểm số còn nợ để khỏi đếm đôi.

Test: `tests/server/accounting-payment-entry.test.ts` (thu đủ, thu một phần, thu dư thành trả trước, chi nhà cung cấp, chuyển nội bộ, phí ngân hàng, chiết khấu trả sớm, vượt số còn nợ, hai phiếu song song, cấn trả trước, huỷ hoá đơn và huỷ phiếu, API 401/403/200), `tests/database/accounting-payment-entry-migration.test.ts`. Chạy cả trên PostgreSQL như mục sổ cái.

## Hoá đơn trên khung chung (việc B của "Làm lại 2", 2026-11-29)

Form lập, ngăn xem và hộp "Ghi nhận thanh toán" của hoá đơn bán và mua nằm ở `client/pages/accounting/invoices/` và dựng bằng `#components/document-form`. `calc.ts`, `engine.ts`, `kinds.ts` giữ nguyên (luật nằm trong dữ liệu của `kinds.ts`, `holds(rule, {values, parent})` với `parent` là cài đặt `discountsAndMargin`/`discountAccounting`).

- **Nơi mỗi trường đứng**: `places.ts` (`SALES_PLACES`, `PURCHASE_PLACES`, `ROW_PLACES`, trường mang sang như tiền tệ và tỷ giá ở `CARRIED`). `tests/client/accounting-invoice-places.test.ts` đếm so với bảng trường của server: thêm trường GĐ1 mà không khai ở đây thì test đỏ.
- **Form** `form.tsx` (`InvoiceForm`) dùng chung cho tạo mới (`create.tsx`) và sửa bản nháp trong ngăn bản ghi (`save.pageSaves` để lưu qua `page.save`). Ô vẽ bằng `useFieldKit` (`doc-fields.tsx`), ô số là `number-cell.tsx`, tổng là `invoiceTotals` (`totals.ts`, thuần). `edited.ts` đếm số ô đã sửa, bỏ các số tiền suy ra. `DocLines` đo cả ngăn nên cạnh cột tổng 20rem phải đo cột trái: `useColumnWidth()` đưa `layout` vào (cần 740 cho dòng hàng). Cột số lượng dùng `role: 'rate'` vì `quantity` có nền thẻ 5,5rem, không đủ cho số kèm đơn vị.
- **Ngăn xem** `view.tsx` (`InvoiceView`): `DocView`, `DocMeta`, bảng dòng chế độ xem, các nhóm xem sinh từ `places.ts`, ô trống không hiện; `record-drawer.tsx` chọn form (nháp hoặc trả lại, người có quyền sửa) hay ngăn xem. Đã duyệt chỉ có **một nhãn trạng thái** (`RecordPage singleStatus`); danh mục chưa có tên thì không in mã thô (bỏ qua giá trị chưa đọc được tên).
- **Sửa sau duyệt**: `AfterApprovalEditor` nhận `rows` (dòng hàng: tài khoản, trung tâm chi phí, tài khoản chiết khấu khi `enableDiscountAccounting`; dòng thuế: tài khoản, trung tâm chi phí) và gửi `{values, lines:{items:[{values:{id,…}}]}}`; khoá dòng là id dòng.
- **Dải nhắc** hạn quá điều khoản: `DueDateStrip` (`notices.tsx`) từ `GET accounting/invoices/<loại>/:id/warnings`, lý do `ACCOUNTING_SI|PI_DUE_DATE_BEYOND_TERMS`.
- **Hộp "Ghi nhận thanh toán"** `pay-dialog.tsx`: ba ô (số tiền, ngày, tài khoản tiền), lập phiếu thanh toán nháp qua `usePrefill` và `recalculate` của `payments/`; hoá đơn trả hàng hoặc còn nợ âm thì là "Hoàn tiền" (phiếu chi, số phân bổ âm). Toast có nút mở phiếu.
- Test: `accounting-invoice-form.test.tsx` (ô, tổng theo dòng, tài khoản chiết khấu, dải hạn, ngăn xem, đã huỷ, hộp thanh toán), `accounting-invoice-places.test.ts`, `accounting-a1.test.tsx` (sửa dòng), `tests/server/accounting-payment-entry.test.ts` (hoàn tiền cho hoá đơn trả hàng), Playwright `accounting-invoices-flows.test.ts` (dùng `[data-doc-row]`, ô theo nhãn, `data-slot=doc-totals`, nhóm gập qua `data-slot=doc-fold`).
- Dev server biên dịch trang lần đầu chậm: test Playwright đặt hạn ô 15 giây.

## Màn chứng từ thanh toán trên khung chung (việc C của "Làm lại 2", 2026-11-29)

Form lập, ngăn xem và hộp "Lấy chứng từ còn nợ" nằm ở `client/pages/accounting/payments/` và dựng bằng `#components/document-form`; `layout.tsx` cũ đã xoá. Nơi mỗi trường đứng: `placement.ts` (`HEAD_PLACES` 47 trường theo so-va-thanh-toan.md 3.1: đầu 6, tiền 11, hệ thống 11, phân bổ 4, khấu trừ 1, diễn giải 3, kế toán 5, thuế 6; `company` không phải cột vì một công ty nên 48 của thiết kế thành 47). Các cột server có mà bảng thiết kế không kể (tiền tệ tài khoản, tỷ giá, lãi lỗ tỷ giá, `currency` của dòng thuế) nằm ở `CARRIED_*`: màn không có ô, giữ nguyên giá trị. `tests/client/accounting-payment-doc.test.ts` đếm từng nhóm và so với `HEAD_SURFACE` và các bảng trường của server, nên thêm cột bên server mà quên đặt chỗ thì test đỏ.

- Ô của đầu và ô trong bảng dòng đều vẽ bằng `DocControl` (`doc-control.tsx`, chọn điều khiển theo kiểu trường); bảng tham chiếu, khấu trừ, thuế là `DocLines` (`references-table.tsx`, `line-tables.tsx`), luật bắt buộc/khoá vẫn là `checkConfig()`, `DEDUCTION_RULES`, `TAX_RULES`.
- **Lấy chứng từ còn nợ**: hộp `lg` tự lọc, mở ra đã áp 30 ngày gần nhất, đọc lại 300 ms sau lần gõ cuối (`FILTER_DELAY_MS`), không có nút Lọc; có số tiền và bật "Tự chia" thì tích sẵn chứng từ đến hạn sớm nhất cho đủ số (`preselected`). Bốn bộ lọc: ngày hạch toán từ/đến, hạn trước, còn nợ từ.
- **Còn nợ hiện tại** ở dòng tham chiếu: `useReferenceFacts` (`outstanding.ts`) đọc một lần danh sách hoá đơn đã duyệt của đối tượng (tối đa 200, sắp theo hạn) cho cả phiếu, không gọi từng chứng từ; chỉ hiện dòng "Hiện còn X" khi khác lúc lập phiếu từ 0,5 trở lên. Chứng từ ngoài 200 dòng đó không có số hiện tại (coi như không biết là lệch).
- **Sửa sau khi duyệt**: `AfterApprovalEditor` đặt trong khe `afterApproval` của `DocView`, đóng sẵn, tại chỗ. `AFTER_APPROVAL_FIELDS.paymentEntry` chỉ có `costCenter` và `partyName`, không có trường dòng nên chưa có sửa dòng.
- **Lưu và rời trang**: `RecordPage` đưa `save` và `saving` vào context; ngăn xem lưu bằng thanh dưới (`DocBar shortcuts={false}` để không lưu hai lần khi nhấn Ctrl S). Câu hỏi ba lối "Còn N ô chưa lưu" qua `usePageLeave(..., { save, summary })` ở cả form lập lẫn ngăn xem.
- Hộp "Ghi nhận thanh toán" của hoá đơn (`invoices/pay-dialog.tsx`) là hộp nhanh của việc B; form đầy đủ vào bằng `/accounting/payment-entries/new?fromInvoice=<loại>:<id>&back=<đường dẫn hoá đơn>`.
- Luồng Playwright (`tests/playwright/accounting-payments-flows.test.ts`) dùng `data-doc-field`, `data-total`, `data-slot=payment-allocation`/`payment-deductions` và `[data-doc-row]`; nút mở fold có tên "Mở X"/"Thu gọn X". Đứt giữa chừng ("page reloaded") hầu như là dev server khởi động lại khi phiên khác sửa file server, không phải lỗi luồng: đợi `GET /main/` trả 200 rồi chạy lại.

## Phiếu kế toán trên khung chung (việc D của "Làm lại 2", 2026-11-29)

Form lập, ngăn xem và hộp Nhập nhanh của phiếu kế toán nằm ở `client/pages/accounting/journal/` và dựng bằng `#components/document-form`; `JournalFields` (`form.tsx`) dùng chung cho form lập (`create.tsx`), sửa bản nháp và ngăn xem (`record-drawer.tsx`, `frame='document'`, rộng `DRAWER_WIDTH.invoice`). Locale mới ở `accountingJournal` (`client/locales/accounting-journal/`); các khoá `accountingDocument.journal.*` cũ (nhập nhanh, lấy dòng, đảo bút toán) vẫn dùng.

- **Nơi mỗi trường đứng**: `placement.ts` (4.1: đầu 8, thêm 9, dòng 1, cân 5, hệ thống 2 = 25 trường vì `company` không phải cột; 4.2: cột 5, dưới dòng gõ được 6, chỉ đọc 3, hệ thống 5 = 19). `multiCurrency`, `accountCurrency`, `exchangeRate` chỉ được giữ (`CARRIED_*`). `tests/client/accounting-journal-doc.test.ts` đếm từng nhóm và so với `createJournalEntryType`, nên thêm cột bên server mà quên đặt chỗ thì test đỏ.
- **Loại phiếu**: `DocKindPicker` năm loại (phiếu kế toán, ngân hàng, tiền mặt, số dư đầu kỳ, xoá nợ) và "Khác" mở một ô chọn mười ba loại còn lại. Loại ngân hàng đưa số và ngày chứng từ ngân hàng lên đầu (bắt buộc); các loại khác để cặp ô này trong "Thông tin thêm" cho tới khi có giá trị hay lỗi. Loại xoá nợ có "Xoá nợ theo" và số tiền; loại đầu kỳ khoá `isOpening`.
- **Bảng dòng**: `DocLines` bốn cột Tài khoản, Đối tượng, Nợ, Có; dưới dòng là chi phí, ghi chú, tài khoản ngân hàng, tham chiếu, ứng trước, kiểu đối tượng và hai ô chỉ đọc (loại tài khoản, đối ứng). Cột đối tượng chỉ là ô chọn khi tài khoản là phải thu hoặc phải trả: chọn xong tài khoản, màn đọc `documents/account/records/:id` (như `fetchOnPick` cũ), điền loại đối tượng (khách hoặc nhà cung cấp) rồi tự mở ô chọn đối tượng; tài khoản khác ghi "Không áp dụng". Gõ một bên Nợ hoặc Có thì bên kia trống (`JOURNAL_LINES_SPEC.afterChange`). Cạnh cột cân 20rem, bảng đo cột trái như hoá đơn (cần 700px, dưới đó là thẻ).
- **Khối cân** `DocBalance` ở khe `totals`: xem components.md luật 21. "Thêm dòng cân" làm như `get_balance` của ERPNext (journal_entry.py): số lệch đặt vào dòng CUỐI CÙNG chưa có số tiền (giữ tài khoản của nó), chỉ khi không có dòng nào như vậy mới thêm dòng mới (`startOf`); con trỏ vào ô tài khoản của dòng đó. Nút lấy dòng của loại đầu kỳ và xoá nợ (`useJournalFill`) và "Nhập nhanh" là nút phụ ở đầu bảng, không còn menu ⋯.
- **Lưu**: "Lưu nháp" là nút chính, "Lưu và duyệt" là mục thứ hai của nút tách (`?approve=1`, `SubmitGate.autoStart` ở ngăn bản ghi, giống hoá đơn). Câu hỏi rời trang qua `usePageLeave` với số ô gõ (`edited.ts`, bỏ tổng, tiêu đề, diễn giải tự sinh, tài khoản và loại do tài khoản đem lại); bản mới tính từ giá trị mặc định nên không bị coi là đã sửa. Lỗi server vào `DocErrorStrip`; lỗi cân đối in ngay trong khối cân.
- **Sửa sau khi duyệt**: `AfterApprovalTrigger` trong thanh nút của ngăn, thẻ `AfterApprovalEditor` mở dưới phần meta. Đối chiếu `journal_entry.json` (2026-11-29, R2-D): `allow_on_submit` của phiếu là `title`, `pay_to_recd_from` (cả hai có), `letter_head`, `select_print_heading`, `auto_repeat` (giai đoạn 3, không có); của dòng là `cost_center` (có: `AFTER_APPROVAL.journalEntry.lines.accounts`, bảng "Bộ phận" của từng dòng trong thẻ, ghi lại sổ khi đổi) và `project` (giai đoạn 2, không có). Ô theo `voucher_type` (`depends_on`) đã có đủ ở giai đoạn 1: số và ngày chứng từ ngân hàng bắt buộc ở loại ngân hàng, cụm xoá nợ ở loại xoá nợ, `isOpening` bị khoá ở loại đầu kỳ; còn `inter_company_journal_entry_reference`, `stock_entry`, `apply_tds` và cụm phiếu định kỳ thuộc giai đoạn 2-3. **Lệch ERPNext còn lại**: `referenceName` là ô chuỗi 64 ký tự, không phải ô chọn chứng từ theo loại (ERPNext lọc theo chưa thanh toán, tài khoản và đối tượng của dòng, rồi điền số còn nợ vào dòng khi chọn, `journal_entry.js` `reference_name_query` và `get_outstanding`); server vẫn kiểm đúng (`journal-references.ts`) nên nhập sai bị từ chối chứ không ghi sai.
- **Ngăn xem** (R2-D step 0): không bao giờ hiện `true`/`false` (components.md luật 26), cột Tài khoản có số rồi tên, cột Đối tượng ẩn khi không dòng nào có đối tượng, thẻ dòng ở 390 xếp Nợ và Có cạnh nhau (luật 27), thanh loại phiếu thành ô chọn dưới 40rem (luật 28).
- **Nhập nhanh** `QuickEntryDialog` là `DocDialog size='sm'` với `DocField` có dấu sao; không có chữ "không bắt buộc".
- Test: `accounting-journal-doc.test.ts`, `accounting-journal-form.test.tsx` (dải cân, Thêm dòng cân, đối tượng theo tài khoản, bộ chọn loại, sửa sau duyệt), `accounting-journal-fill.test.tsx` (lấy dòng, Nhập nhanh), Playwright `accounting-journal-flows.test.ts` (luồng E đến G) và `accounting-journal-extra-flows.test.ts`.

## Đối trừ công nợ và gỡ đối trừ (B7b, server)

Công cụ đối trừ (`Payment Reconciliation`) là API không lưu bản ghi; Unreconcile Payment là chứng từ lưu như ERPNext. Mã: `server/accounting/reconciliation.ts` (danh sách, ghép, áp), `reconciliation-errors.ts` (`ACCOUNTING_RECON_*`, khoá dịch `accounting.errors.*`), `reconciliation-note.ts`, `journal-advances.ts` (dòng phiếu kế toán `isAdvance`), `unreconcile.ts` (loại `unreconcilePayment`, mẫu số `GDT-{YYYY}-{#####}`), tuyến `server/routes/reconciliation.ts`, đăng ký ở `server/providers/payments.ts`. Migration `202611281500_accounting_unreconcile_payment` (bảng `unreconcilePayments`, `unreconcilePaymentEntries`).

1. **API** (mỗi tuyến tự `auth.required()` rồi kiểm quyền): `GET /api/accounting/reconciliation/entries` (khoản chưa đối trừ và hoá đơn còn nợ, bộ lọc giai đoạn 1: ngày, số tiền, trung tâm chi phí, tài khoản tiền, số, giới hạn), `POST .../allocate` (ghép tự động như `allocate_entries`, không ghi gì), `POST .../reconcile` (áp, cần `Idempotency-Key`), `GET /api/accounting/unreconcile/linked` (các hoá đơn một chứng từ đã trả), `POST /api/accounting/unreconcile` (tạo và duyệt chứng từ gỡ). Lỗi `ACCOUNTING_RECON_*` kèm ô (`lines.allocations.<n>.<trường>`).
2. **Quyền**: một mục cài đặt `accounting.reconciliation` với hai hành động `reconcile`, `unreconcile` (đặt ở nhóm `erp2.accounting`), không cấp cho ai, vai "Thành viên" không đổi. Thiếu quyền thì 403 `ACCOUNTING_RECONCILIATION_FORBIDDEN`; chứng từ `unreconcilePayment` tạo qua `/api/documents` cũng kiểm `unreconcile` ở `beforeCreate`. Chưa có màn cấp quyền riêng: cấp qua trang vai trò.
3. **Bên trả**: phiếu thanh toán đã duyệt còn `unallocatedAmount`; dòng phiếu kế toán trên tài khoản đối tượng chưa trỏ chứng từ nào (cờ `isAdvance` chỉ hiện trong danh sách "trả trước", nhưng mọi dòng như vậy đều đối trừ được như ERPNext); hoá đơn trả hàng còn dư có. **Bên được trả**: hoá đơn bán/mua không phải trả hàng, và phiếu kế toán còn nợ trên sổ công nợ.
4. **Áp** (`ReconciliationService.reconcile`): một giao dịch có `Idempotency-Key`, khoá các chứng từ `FOR UPDATE` theo thứ tự khoá (kể cả chứng từ nguồn đang trỏ tới), đọc lại số rồi mới ghi. Phiếu thanh toán: thêm dòng tham chiếu (`allocateToReference`). Dòng phiếu kế toán: tách dòng khi dùng một phần (dòng cũ co lại, dòng mới sao chép mang tên chứng từ), gọi `rebuildPaymentLedger`. Sổ công nợ của mọi chứng từ đổi được dựng lại, số còn nợ, trạng thái, lịch thanh toán hoá đơn đọc lại; sổ cái không dựng lại (như `reconcile_against_document`). Mỗi chứng từ đổi có một dòng nhật ký `accounting.reconcile`.
5. **Hoá đơn trả hàng**: tạo phiếu kế toán `creditNote` (khách) hoặc `debitNote` (nhà cung cấp) do hệ thống sinh (`isSystemGenerated`), duyệt luôn. **Không cùng giao dịch**: `DocumentService.create/transition` mở giao dịch riêng nên bước này chạy sau bước áp phiếu thanh toán; lỗi thì xoá nháp và báo `metadata.applied/notes` phần đã xong. Hai lượt cùng một hoá đơn thì lượt sau bị chặn lúc duyệt bởi `ACCOUNTING_RECON_NOTE_OUTSTANDING` (`assertNoteWithinOutstanding`, hậu kiểm số còn nợ không âm). Người dùng cần quyền tạo và duyệt phiếu kế toán.
6. **Gỡ đối trừ**: chứng từ `unreconcilePayment` (loại chứng từ, số chứng từ, các dòng chọn gỡ lấy từ sổ công nợ) duyệt qua móc mới `DocumentTypeDefinition.onStep` (gọi trong giao dịch duyệt, sau cổng ghi sổ): gỡ dòng tham chiếu (`releaseReference` có lọc `paymentId`) hoặc tên chứng từ trên dòng phiếu kế toán (`releaseJournalReference`), xoá `against_voucher` ở sổ cái (`clearAgainst`), bỏ dòng sổ trả trước (`forgetAdvanceRows`), dựng lại sổ công nợ; khoản vừa gỡ thành trả trước lại. Chứng từ này không huỷ được (`UNRECONCILE_NO_CANCEL`).
7. **Trả trước từ phiếu kế toán**: `advanceEntries` trả thêm dòng `isAdvance` mở (`referenceType: 'journalEntry'`, `referenceRow`), bảng `advances` của hoá đơn chấp nhận và tự cấn chúng (`takeAdvances` → `splitJournalLine`); `checkJournal` bỏ qua khi phiếu đã `posted` đang dựng lại sổ công nợ (tránh đếm đôi số còn nợ).

Lệch ERPNext (có chủ đích): một tiền tệ nên không có bút toán lãi/lỗ tỷ giá; không có `project`; không tự huỷ phiếu kế toán đổi trả kiểu cũ (`return_exchange`); giao dịch phiếu ghi công nợ trả hàng tách làm hai bước (mục 5); danh sách giới hạn mặc định 50 dòng mỗi bên, tối đa 500 (có ô `invoiceLimit`/`paymentLimit`, A1 mục 3.2); cờ `isAdvance` của phiếu thanh toán luôn `false` trong danh sách (ERPNext dùng cờ tài khoản riêng); quyền là một mục cài đặt riêng, không theo phiếu; chứng từ gỡ không huỷ được; sổ cái của phiếu thanh toán giữ nguyên lúc đối trừ.

## Kiểm soát: ngày khoá sổ, hạn mức công nợ, hoá đơn đầu kỳ (B8, server)

Provider `erp2/accounting-controls` (`server/providers/accounting-controls.ts`), đứng sau provider thanh toán.

**Ngày khoá sổ** (`frozen.ts`). Guard `validateFrozenDate` của `PostingService.useGuards`: chặn mọi dòng sổ có ngày <= `accountsFrozenTillDate`, khi duyệt (`ACCOUNTING_FROZEN_POSTING`) và khi huỷ (`ACCOUNTING_FROZEN_CANCEL`), cho hoá đơn, phiếu kế toán, phiếu thanh toán, phiếu kế toán giấy báo có/nợ do đối trừ tạo, chứng từ gỡ đối trừ. Lỗi chỉ vào ô `postingDate`; `metadata` có `frozenTillDate`, `postingDate`. Vai `roleAllowedForFrozenEntries` được miễn; **admin không có ngoại lệ**: `holdsRole` dùng gán vai thật, admin không tự có vai nên chỉ ai được gán đúng vai đó mới qua. Cờ miễn (`bypassFrozen`, `bypassCredit`, `bypassOverdue`) đọc một lần trong `PostingGate.prepare` trước giao dịch (đọc vai trong giao dịch sẽ nghẽn SQLite) và nằm trong `PostingPlan`. Bước hệ thống không có người (engine duyệt) không có plan nên không được miễn. Lưu bản nháp không bị chặn (ERPNext cũng chỉ kiểm khi ghi sổ).

**Hạn mức công nợ** (`credit-limit.ts`). Thứ tự khách, nhóm khách, công ty (`creditLimit`, 0 là không giới hạn). Công nợ = Σ nợ - Σ có của khách trên `gl_entries` chưa huỷ. Kiểm trong `afterPost` của hoá đơn bán, **sau khi ghi sổ, cùng giao dịch** như ERPNext (`sales_invoice.on_submit`), nên số công nợ đã gồm hoá đơn này; vượt thì `ACCOUNTING_CREDIT_LIMIT_EXCEEDED` (ô `customer`, `metadata` có `outstanding`, `limit`) và cả bước duyệt lùi lại. Không kiểm hoá đơn trả hàng và hoá đơn đầu kỳ (`isCreditChecked`). Vai `creditController` (Thiết lập kế toán) qua được. Hạn mức quá hạn: bật bởi `enableOverdueBillingThreshold`, ngưỡng `overdueBillingThreshold` của khách (hoặc nhóm), tính theo `get_overdue_portion`; vai `roleAllowedToBypassOverdueBilling` qua được. Khi lưu khách, hạn mức mới khác 0 mà thấp hơn công nợ còn thì từ chối `ACCOUNTING_CREDIT_LIMIT_BELOW_OUTSTANDING` (ô `lines.creditLimits.<i>.creditLimit`). Khi lưu hoá đơn chỉ cảnh báo: `GET /api/accounting/invoices/salesInvoice/:id/warnings` trả `{ warnings: [{ reason, message, metadata }] }`, chỉ khi `previewMode` bật, hoá đơn còn nháp, không phải trả hàng/đầu kỳ, người xem không phải `creditController`.

**Tên route của thẻ "Công nợ đầu kỳ" trên trang chủ Kế toán: `accountingOpeningInvoices`.** Trang này đã có từ U8 (commit `6ac5ea5`, `client/pages/accounting/opening/`), route khai đúng tên đó và thẻ ở trang chủ dẫn tới nó; đừng đổi tên route mà quên thẻ.

**Công cụ hoá đơn đầu kỳ** (`opening-invoices.ts`, `server/routes/opening-invoices.ts`). API không lưu bản ghi công cụ; tạo hoá đơn bán/mua `isOpening` qua `DocumentService` rồi duyệt, ghi lên tài khoản tạm (lá đầu tiên loại `temporary`, hoặc tài khoản trên dòng), không có lịch thanh toán, không kiểm hạn mức. `GET /accounting/openingInvoices/summary`, `POST /accounting/openingInvoices` (dưới 50 dòng chạy ngay, 200 kèm kết quả từng dòng; từ 50 dòng nhận 202 + `runId`, chạy nền qua `@nocobase/jobs` executor `erp2.opening-invoices`, lưu ở bảng `openingInvoiceRuns`, lưu tiến độ mỗi 25 dòng, chạy lại tiếp được nhờ dấu `[OIC:<runId>:<dòng>]` trong `remarks`), `GET /accounting/openingInvoices/runs/:id` (chỉ người tạo đọc). Cần mục quyền `accounting.openingInvoices` (action `create`), **không cấp cho ai**; thiếu quyền trả 403 `ACCOUNTING_OPENING_FORBIDDEN`. Số lượng mặc định 1; không chia hết thì số lượng thành 1, đơn giá bằng cả số tiền (ghi số lượng gốc ở mô tả).

**Vá B7b.** `ReconciliationService.reconcile` gọi `checkNotes` ngay sau `check`, trước khi áp bất cứ gì: người gọi phải có quyền tạo và duyệt phiếu kế toán (`ACCOUNTING_RECON_NOTE_FORBIDDEN`) và ngày giấy báo không bị khoá (`ACCOUNTING_FROZEN_POSTING`, ô `lines.allocations.<i>.debitOrCreditNotePostingDate`).

**Lệch ERPNext (có chủ đích):**

- Không làm cờ "bỏ qua kiểm hạn mức theo khách" (`bypass_credit_limit_check`): bảng trường ghi "Không làm" và trong ERPNext nó chỉ ảnh hưởng đơn bán hàng, chưa có ở giai đoạn 1.
- Công nợ không cộng phần đơn bán hàng và phiếu giao (chưa có).
- Hoá đơn đầu kỳ: mỗi dòng lỗi được báo riêng và các dòng khác vẫn chạy (ERPNext ném lỗi ở dòng sai đầu tiên, trước khi tạo gì); `invoiceNumber` không chọn được số hoá đơn (đánh số là của loại chứng từ), đi vào `remarks` và, với hoá đơn mua, vào `billNo`; tạo nhà cung cấp còn thiếu phải kèm `supplierGroup`; tối đa 5000 dòng; POST nhận `Idempotency-Key`: gửi lại cùng khoá trả đúng kết quả cũ (nhánh chạy ngay lẫn nhánh nền, nhánh nền không xếp thêm run). Khoá được giành TRƯỚC khi làm (`claimReceipt` trong `server/shared/operation-receipt.ts`: một INSERT trên khoá chính của `mutationReceipts`, commit ngay): ai thua thì nhận kết quả cũ nếu dòng đã xong, hoặc 409 `OPERATION_IN_PROGRESS` nếu đang chạy. Dòng chưa xong giữ `expiresAt` = bây giờ + 5 phút (bảng không có cột nào khác để làm hạn; job dọn hằng giờ cũng đã đọc cột này), quá hạn thì được xoá và giành lại; chạy xong `expiresAt` dời tới hết cửa sổ thử lại. Lỗi giữa chừng thì trả khoá (`releaseReceipt`).
- Chặn ghi sổ vào kỳ khoá còn áp cho chứng từ gỡ đối trừ (`ACCOUNTING_FROZEN_UNRECONCILE`, ô `voucherNo`, theo ngày của chứng từ gốc): ERPNext không kiểm chỗ này.
- Vai trùng tên `root` là vai quản trị: ai giữ vai đó thì qua, khác ERPNext (chặn cả Administrator dù có vai).
- Cảnh báo khi lưu chỉ hiện khi `previewMode` bật và bỏ qua hoá đơn đầu kỳ.

## Màn hoá đơn bán và hoá đơn mua (U6)

Mã ở `client/pages/accounting/invoices/`, khung chung ở `client/components/accounting-document/`. Một bộ mã cho cả hai loại: `kinds.ts` (`INVOICE_KINDS.sales`/`purchase`) nói loại nào hỏi gì; không rẽ nhánh ở nơi khác.

- **Tính tiền ở client** dùng chính `@erp2/accounting-calc` như server (`calc.ts` là cầu nối: form giữ chữ, gói giữ số). `engine.ts` (`useInvoiceEngine`) chạy lại phép tính sau mỗi thay đổi, điền các ô theo đối tượng và mặt hàng (tên, mã số thuế, bảng giá, điều khoản, tài khoản, đơn giá, thuế mặt hàng), dựng lại lịch thanh toán từ điều khoản trừ khi người dùng đã sửa tay (`manualSchedule`). Gói từ chối thì form giữ nguyên số đã gõ và nói lý do (`calcRefusal.*`), không hiện tiền sai. Ô nào người dùng không gõ được thì phép tính ghi đè; ô người dùng gõ thì để nguyên.
- **Lịch thanh toán dựng lại phải bằng lịch đã lưu**: các số `creditDays`, `creditMonths`, `discountValidity` rơi về `0` (không để rỗng), nếu không mở hoá đơn nháp đã lưu sẽ hiện "Chưa lưu" vô cớ. Engine chỉ trả bản mới về form khi nó khác bản đang có.
- **Danh sách khai `HEAD_SURFACE` và `ITEM_SURFACE`** (`kinds.ts`): mỗi trường GĐ1 của server phải nằm đúng một trong ba chỗ `form` (gõ được), `shown` (số hoặc ảnh chụp chỉ đọc), `kept` (mang theo không hiện: `base_*`, tiền tệ). `tests/client/accounting-invoice-fields.test.ts` so với `server/accounting/invoice-fields.ts`; thêm trường ở server mà quên ở đây là test đỏ.
- **Bảng dòng hàng cần `tableFrom` đủ lớn** (840 cho dòng hàng, 960 thuế, 720 lịch, 760 tiền ứng trước): ngăn chi tiết hẹp thì bảng bị ép còn vài px; dưới ngưỡng thì dòng thành thẻ.
- **Mỗi dòng của tiền trả trước hiện số chứng từ** (cột `remarks`, "Lấy tiền trả trước" ghi số phiếu vào đó); mã định danh nằm ở phần chi tiết dòng, không ai phải đọc UUID.
- **Trả hàng và điều chỉnh tăng** (`draft.ts`, `draftFromOriginal`) chỉ mang những trường loại hoá đơn đó có: hoá đơn bán không có `isPaid`, `onHold`, `paidAmount`, server từ chối trường lạ (`FIELD_NOT_ALLOWED`). Lọc theo `description.fields`, đừng liệt kê tay theo loại.
- **Chip lọc của danh sách** (Chưa trả, Quá hạn, Nháp) đặt điều kiện `in` lên `paymentStatus`; điều kiện `in` chỉ được giữ khi trường có `options`, nên `list-page.tsx` gắn lựa chọn cho `paymentStatus` ở `filterFields`. Thiếu bước đó URL đổi mà danh sách không đổi (đã gặp). Test: `Quá hạn` trong `tests/playwright/accounting-invoices-flows.test.ts`.
- **Trạng thái thanh toán**: thanh trạng thái chung vẫn hiện bước của chứng từ ("Đã duyệt"); huy hiệu thanh toán chỉ vẽ khi đã duyệt (nháp, huỷ dùng màu của trạng thái chứng từ). Server trả `overdue` thay `unpaid`/`partlyPaid`; client đọc số tiền để biết còn là "Chưa trả" hay "Trả một phần" và thêm chữ đỏ "Quá hạn" (`invoice-status.ts`). Năm màu là token `--status-pay-{unpaid,partly,paid,return,noted}` và `-foreground` trong `client/theme/themes/default.css` và `compact.css`, theo bảng màu chủ dự án chọn; không ghi vào `docs/design/table.md`.
- **Cảnh báo hạn mức công nợ** chỉ có khi `previewMode` của Thiết lập kế toán bật (như `pre_submit_validation` của ERPNext): `GET /accounting/invoices/salesInvoice/:id/warnings` trả rỗng khi tắt. Khi duyệt bị từ chối, dải đỏ hiện câu có hạn mức, số sẽ nợ và số vượt. Muốn xem dải cảnh báo ở dev: bật `previewMode`, lập hoá đơn lớn hơn hạn mức của khách, rồi tắt lại.
- **Dải lỗi nhiều chỗ** (`ErrorStepper`): hai lỗi trở lên mới hiện "N chỗ cần sửa" và nút nhảy sang chỗ kế tiếp; các nhóm gấp (Kế toán, Thông tin thêm, Chiết khấu) tự mở khi chứa lỗi. Tài khoản phải thu/phải trả khởi đầu là mặc định của công ty để không thành lỗi thứ hai khi người dùng quên chọn khách.
- **Giữ thanh toán** (hoá đơn mua đã duyệt): `POST /accounting/invoices/purchaseInvoice/:id/hold`, thân `{ onHold, releaseDate?, holdComment? }`; có test route ở `tests/server/accounting-invoices.test.ts`. Giữ và bỏ giữ ghi dòng nhật ký trong cùng giao dịch (`accounting.invoiceHold` / `accounting.invoiceRelease`, loại `purchaseInvoice`; chi tiết có `releaseDate` và `reason`, bỏ giữ ghi cả giá trị đang giữ), hiện ở tab Nhật ký qua `activityLines` (`client/components/record-page/model.ts`); test route kiểm bảng `auditEvents`.
- **Ngày hạch toán** (`postingDate`) bắt buộc, mặc định hôm nay, không nút xoá, một tên "Ngày hạch toán" ở form, danh sách, xem và nhật ký. Chỉ sửa được khi bật "Cho sửa ngày giờ hạch toán" (`setPostingTime`, như ERPNext); tắt công tắc thì ngày về hôm nay (`engine.ts`). Công tắc chỉ hiện khi còn nháp. Ô nào bảng trường 1.1–1.10 ghi bắt buộc mà server tự điền trước khi từ chối thì khai ở `expected` của `kinds.ts` (vẽ như bắt buộc, không chặn lưu nháp), ô thật sự bắt buộc khai ở `mandatory`.
- **Xem hoá đơn** dùng `LinesSpec.view` (bảng chỉ đọc từ 768, 7 cột, dòng tổng, bấm dòng mở chi tiết; dưới ngưỡng là thẻ). Drawer hoá đơn rộng `DRAWER_WIDTH.invoice` và cột bên của trang chỉ hiện từ 1100 (`sideFromPx`). Cột Thuế suất lấy từ chi tiết thuế theo mặt hàng (`itemTaxRateText`, theo số thứ tự dòng). "Bằng chữ" tính ngay trên form bằng `moneyInWords` của `@erp2/accounting-calc` (cùng hàm với server; sau khi thêm export phải build lại `dist` của gói).
- **Cổng Playwright** (`tests/playwright/accounting-invoices-flows.test.ts`) tự dọn: huỷ chứng từ đã duyệt, xoá nháp; chứng từ đã huỷ thì không xoá được nên mỗi lần chạy để lại các hoá đơn "Đã huỷ" trong dev. **Mọi chứng từ do luồng thử tạo trên dev phải mang dấu `[e2e]` ở đầu diễn giải (`remarks`)** (hàm `mark` và hằng `E2E_MARK` trong file test; phiếu thanh toán đặt `remarks` có dấu), để người dọn dev phân biệt được với dữ liệu thật; chứng từ đã huỷ giữ nguyên, không xoá. Luồng thử xong phải huỷ chứng từ đã duyệt: một hoá đơn thử còn duyệt sẽ ăn vào hạn mức công nợ của khách thử và làm luồng sau không duyệt được ("Không duyệt được vì công nợ"). Không bao giờ duyệt hoá đơn mẫu có sẵn (HDB-…/HDM-… do `seed-accounting`). Khách thử An Phát có hạn mức 50.000.000: giữ tổng các hoá đơn thử dưới mức đó khi chạy luồng A.
- **Lint hay vấp** ở các file này: không ghi/đọc `ref` lúc render (dùng `useLayoutEffect`), không `setState` trong effect, ref đặt tên `*Ref`, file có component không xuất hàm khác (tách sang `.ts`: `notice-text.ts`, `invoice-status.ts`), không dùng chỉ số làm `key`.
- **Locale**: chữ của màn nằm ở `client/locales/accounting-invoice/{vi-VN,en-US,zh-CN}.ts` (xuất `messages`) và được rải vào `accountingInvoice` ở ba file locale chính. Ba file chính hay mang thay đổi dở của phiên khác: khi commit chỉ đưa hunk của mình vào chỉ mục (blob đã dàn), rồi kiểm `git show HEAD:client/locales/<f>.ts` phân tích được bằng TypeScript `createSourceFile` (không có `parseDiagnostics`) và khoá mới nằm đúng cha.

## Màn chứng từ thanh toán và đối trừ (U7)

Mã ở `client/pages/accounting/payments/` (danh sách, form, ngăn, hộp "Lấy chứng từ còn nợ"), `client/pages/accounting/reconciliation/` (trang công cụ Đối trừ công nợ) và `client/components/accounting-document/unreconcile-dialog.tsx` (hộp Gỡ đối trừ dùng chung). Chữ ở `client/locales/accounting-payment/*` (xuất `messages` và `reconciliation`, rải vào `accountingPayment` và `accountingReconciliation`).

- **Hàm tính tiền dùng chung**: `calculatePayment` nằm ở `packages/accounting-calc/src/payment-calc.ts`; `server/accounting/payment-calc.ts` chỉ xuất lại. `calc.ts` của màn là cầu nối chữ-sang-số, `engine.ts` (`usePaymentEngine`) chạy lại phép tính mỗi lần gõ và lo việc đổi kiểu (đổi kiểu thì đối tượng, hai tài khoản và bảng phân bổ làm lại từ đầu, tài khoản mặc định của công ty điền vào đúng bên).
- **Số tiền theo ERPNext**: kiểu Chi tiền, số tiền ra khỏi ngân hàng = số phân bổ + khấu trừ, nên phí ngân hàng làm số chi lớn hơn số nợ; kiểu Thu tiền, số thu + khấu trừ = số phân bổ. "Chênh lệch" khác 0 thì không duyệt được; nút "Xoá chênh lệch" thêm một dòng khấu trừ bằng tài khoản xoá sổ của công ty (không có thì nói thiếu và dẫn tới Thiết lập kế toán). Dòng khấu trừ mới tự mang tài khoản chi phí ngân hàng và trung tâm chi phí của công ty.
- **Số tham chiếu và ngày tham chiếu ngân hàng** bắt buộc khi một trong hai tài khoản có loại `bank` (`BANK_TYPED` ở `kinds.ts`); loại tài khoản được đọc lại mỗi khi tài khoản đổi.
- **Danh sách khai `HEAD_SURFACE`** như hoá đơn: trường GĐ1 nằm ở `form`, `shown` hoặc `kept`. `partyName` ở `kept` (form chỉ cho chọn đối tượng, ô chọn đã hiện tên); tỷ giá và số tiền quy đổi được giữ trong bản nháp, không có ô nhập.
- **Từ hoá đơn**: nút `data-action=record-payment` ("Ghi nhận thanh toán", "Hoàn tiền" cho hoá đơn trả hàng hoặc số nợ âm) trỏ tới `/accounting/payment-entries/new?fromInvoice=<loại>:<id>&back=<đường dẫn>`. `prefill.ts` điền đối tượng, tài khoản công nợ, một dòng phân bổ và số tiền; duyệt xong thì quay lại `back`. Hoá đơn bán thường và hoá đơn mua trả hàng là Thu tiền; hoá đơn mua thường và hoá đơn bán trả hàng là Chi tiền.
- **Chứng từ còn nợ** lọc theo ngày hạch toán (mặc định 30 ngày), hạn thanh toán và số còn nợ; "Tự chia" chia số tiền đã gõ cho chứng từ cũ nhất trước (`allocateOldestFirst`), không chứng từ nào quá số còn nợ, hoá đơn trả hàng lấy nguyên. Sửa tay được sau đó.
- **Server lọc được `party` và `totalAllocatedAmount`** của phiếu thanh toán (`filterable`) vì hộp Gỡ đối trừ ở hoá đơn tìm các phiếu đã duyệt của đối tượng có `totalAllocatedAmount != 0`; `party` còn là liên kết động theo `partyType`.
- **Quyền**: trang Đối trừ công nợ dùng quyền trang `accounting.reconciliation` (hành động `reconcile`, `unreconcile`); không cấp cho ai. Nút không có quyền thì không vẽ. Nhãn tiếng Việt của quyền là "Đối trừ công nợ" (kèm "Đối trừ", "Gỡ đối trừ").
- **Gỡ đối trừ**: cảnh báo `UNRECONCILE_NO_CANCEL` hiện trước khi gửi; mỗi phiếu một POST `accounting/unreconcile`. Phiếu gỡ không huỷ được, nên Playwright để lại một phiếu gỡ mỗi lần chạy luồng 3 (chứng từ bị gỡ đã huỷ hết).
- **Cổng Playwright** (`tests/playwright/accounting-payments-flows.test.ts`, bốn luồng ở 1440 và 1024 chuột, 768 và 390 cảm ứng, sáng và tối) đánh dấu `[e2e]` và huỷ mọi chứng từ ở cuối để không vượt hạn mức 50.000.000 của An Phát. Ở 390 một dòng mới của bảng khấu trừ mở ngay ô chọn tài khoản (như dòng hàng), nên test chọn lại tài khoản trong hộp tìm.
- **Test client**: `tests/client/accounting-payments.test.tsx` (luật form, tính tiền, chia theo hạn, đọc đường dẫn từ hoá đơn, đổi kiểu, hộp Gỡ đối trừ và cảnh báo; trang Đối trừ đã chuyển sang `tests/client/accounting-reconciliation.test.tsx`).

## Công nợ đầu kỳ, ngày khoá sổ và hạn mức trên màn (U8)

Mã ở `client/pages/accounting/opening/` (trang, hộp dán, kết quả, `model.ts`), `client/components/accounting-document/` (`frozen-controls.ts`, `frozen-date.tsx`, `frozen-notes.ts`, `credit-check.ts`, `credit-dialog.tsx`) và chữ ở `client/locales/accounting-opening/*` (xuất `messages` và `guards`, rải vào `accountingOpening` và `accountingGuards`).

- **API mới**: `GET /api/accounting/controls` (ngày khoá sổ, `mayWriteFrozen`, `isCreditController` của người đang hỏi; ai xem được một chứng từ kế toán hoặc dùng công cụ đầu kỳ thì hỏi được, còn lại 403) và `GET /api/accounting/invoices/salesInvoice/:id/creditCheck` (hỏi khi bấm Duyệt, bỏ qua `previewMode`; trả số liệu hạn mức và số nợ quá hạn cùng việc người này có qua được không; không ghi gì). Server vẫn kiểm lại khi duyệt.
- **Ô tài khoản lọc theo loại**: tuỳ chọn liên kết nhận `accountType=cash,bank` (danh sách phân bằng dấu phẩy) khi nguồn là tài khoản (`wherePick` trong `server/documents/service.ts`). Phiếu thanh toán: bên tiền là `cash,bank`, bên đối tượng là `receivable` (khách) hay `payable` (nhà cung cấp). Lọc ở ô chọn chỉ là tiện; server từ chối bên tiền không phải tiền mặt hay ngân hàng bằng `ACCOUNTING_PE_ACCOUNT_MONEY_TYPE` (đi cùng `ACCOUNT_PARTY_TYPE` có từ B7).
- **Báo ngày khoá sổ làm một lần**: `useAccountingControls()` đọc `accounting/controls` một lần mỗi form; `frozenNotes(...)` trả bản đồ `notes` cho `CatalogFields` và `FrozenDateNote` vẽ dòng dưới ô ngày hạch toán (`data-slot=frozen-date-note`, `data-allowed` khi người này có vai trò được ghi). Không có vai trò: chữ cam, nói lưu nháp được nhưng không duyệt được. Có vai trò: chữ xám, nói vẫn được ghi. Dòng này thay cảnh báo riêng của hoá đơn ở U6; form mới chỉ gọi `frozenNotes`, không tự viết.
- **Hộp vượt hạn mức** (`CreditApprovalDialog`, `role=alertdialog`): người không có vai trò `creditController` đọc số liệu và chỉ có nút "Mở tuổi nợ của khách" (không có nút duyệt); người có vai trò thấy "Vẫn duyệt". Nợ quá hạn vượt ngưỡng cũng chặn như vậy khi cài đặt bật.
- **Trang Công nợ đầu kỳ** (`accountingOpeningInvoices`, quyền trang `accounting.openingInvoices`; dựng lại R2-D 2026-11-29 trên khung chứng từ: `DocumentFrame` + `DocLines` + `DocBar`, không còn `LinesEditor`). Đầu trang một hàng ba ô: phân đoạn Bán/Mua có chữ phụ (`opening-type`, `role=radiogroup`), công tắc "Tạo khách hàng/nhà cung cấp nếu chưa có" và ô Trung tâm chi phí (mặc định công ty nằm ở dòng gợi ý của từng dòng, hết "không bắt buộc"); nhóm nhà cung cấp mới chỉ hiện khi Mua và bật tạo (dấu sao). Hộp `?` giải nghĩa Hoá đơn đầu kỳ, Bán, Mua, Tài khoản tạm, Tạo đối tượng. Bảng là `DocLines`: Khách hàng (hoặc Tên khách hàng khi bật tạo), Số hoá đơn, Ngày hạch toán, Hạn thanh toán, (Mua: Ngày hoá đơn nhà cung cấp), Số còn nợ (VND); ⌄ mở Tài khoản tạm đầu kỳ, Tên dòng hàng, Số lượng, Trung tâm chi phí của dòng (7.2 giai đoạn 1: 12 ô, `tests/client/accounting-opening.test.tsx` đếm theo bảng 7.1 và 7.2); dưới 768px là thẻ và ba ô ngày vào ⌄. Mỗi dòng một thùng rác có tên "Xoá dòng N". `DocBar`: trái số dòng đủ và tổng (kèm "Đã có sẵn N hoá đơn…" từ 48rem), phải nút chính **không bao giờ xám không lý do**: bảng trống thì ghi "Thêm dòng" và đưa con trỏ tới ô đầu; có dòng gõ dở thì bấm nút làm thanh đỏ (`border-destructive`) ghi "Dòng 3 thiếu khách hàng và số tiền" (liên kết cuộn tới ô, ô thiếu viền đỏ, dòng ghi "Thiếu …") và KHÔNG tạo gì, như ERPNext `get_invoices` kiểm mọi dòng trước khi tạo (`missingOf` ở `model.ts`: thiếu đối tượng hoặc số tiền rỗng/0); đang tạo thì nút ghi "Đang tạo…". `Ctrl S` chạy nút chính (khung chung; thiết kế ghi Ctrl Enter nhưng phím ấy mở rộng dòng trong `DocLines`). Ngày hạch toán ≤ ngày khoá sổ: một dòng `FrozenDateNote` dưới bảng. Khi bật "Tạo đối tượng" cột đổi thành tên và nhà cung cấp mới cần nhóm nhà cung cấp. Dưới 50 dòng server trả ngay (`mode: now`), từ 50 dòng là việc nền (202 và `runId`, trang hỏi `accounting/openingInvoices/runs/:id` và hiện tiến độ). Kết quả theo số dòng: dòng tạo được rời bảng và vào danh sách "Đã tạo" (mở hoá đơn trong ngăn), dòng lỗi ở lại với lý do trên dòng và liệt kê trong khung kết quả. Gửi một lần với `Idempotency-Key` qua `useSubmission`. Số hoá đơn người gõ vào chỗ nào thì vào `remarks` của hoá đơn (số hoá đơn của hệ thống vẫn tự đánh). **Lệch ERPNext**: không có ô công ty (một công ty); mỗi dòng lỗi được báo riêng sau khi các dòng đủ đã tạo (ERPNext dừng ở dòng sai đầu tiên của máy chủ), nhưng dòng thiếu dữ liệu thì chặn cả đợt như ERPNext; công tắc tạo đối tượng đổi cả cột (ERPNext giữ cả hai cột); `Ctrl S` thay vì nút Submit; không lưu bản ghi công cụ.
- **Không có tệp mẫu Excel**: khung nhập của dự án chỉ có mẫu cho loại chứng từ; công cụ này không phải chứng từ nên hộp dán cho nút "Sao chép dòng tiêu đề" thay thế và nói rõ lý do.
- **Thẻ trang chủ** "Công nợ đầu kỳ" và "Đối trừ công nợ" đã có ở `client/pages/accounting/home/index.tsx` (U10); U8 không thêm thẻ nào.
- **Test**: client `tests/client/accounting-opening.test.tsx` (đọc dán, thân gửi lên, dòng lỗi ở lại, công tắc đổi cột, cột Mua, hộp hỏi đổi loại, nút khoá, ghi chú khoá sổ theo vai trò, hộp hạn mức theo vai trò); server `tests/server/accounting-controls.test.ts` (ca U8: controls, creditCheck, lọc ô chọn, từ chối bên tiền); Playwright `tests/playwright/accounting-opening-flows.test.ts` (bốn luồng ở 1440 chuột và 390 cảm ứng, sáng và tối; dữ liệu đánh dấu `[e2e]` và huỷ ở cuối; luồng 3 giả lập `accounting/controls` bằng `page.route` vì dev chưa có ngày khoá sổ).

## Phiếu kế toán: nút lấy dòng và Nhập nhanh (U5b)

Mã ở `client/pages/accounting/journal/` (`fill-bar.tsx`, `fill-lines.ts`, `quick-entry.tsx`; hai nút và "Nhập nhanh" nằm ở đầu bảng dòng trong `form.tsx`) và `server/accounting/journal-fill.ts`.

- **Hai nút lấy dòng** nằm trên bảng dòng, chỉ khi sửa: "Lấy tài khoản bảng cân đối" ở loại `openingEntry`, "Lấy hoá đơn còn nợ" ở loại `writeOffEntry` (chưa chọn "Xoá nợ theo" thì báo ngay tại chỗ, không gọi server). Bảng đã có dòng người dùng gõ thì hỏi Thêm vào (chọn sẵn, bỏ qua tài khoản hoặc hoá đơn đã có) hay Thay; sau khi đặt dòng, thông báo có "Hoàn tác" trả bảng cũ. Hai nút gọi `GET accounting/journalEntries/balanceSheetAccounts` và `outstandingInvoices` (quyền tạo phiếu); dòng hoá đơn có tiền ở bên tất toán, thêm một dòng cân đối không tài khoản mang tổng ở bên kia, người dùng chọn tài khoản (ERPNext cũng để trống).
- **Nhập nhanh** (`QuickEntryDialog`, hộp `sm`): chỉ nhận tài khoản không cần đối tượng; tài khoản phải thu/phải trả bị server từ chối thiếu đối tượng thì hộp nói vì sao và bảo nhập ở bảng dòng. Tài khoản doanh thu/chi phí lấy trung tâm chi phí mặc định của công ty. Diễn giải đặt `customRemark` và `remark`.
- **Khung lỗi Công nợ đầu kỳ** đánh số theo vị trí hiện trên bảng (`placedFailures`), dòng đã bị xoá thì rời khung, bấm tên dòng thì cuộn và focus ô lỗi.

## Báo cáo kế toán: số liệu và API (B9, server)

Mã ở `server/accounting/reports/` (một file một báo cáo, `service.ts` là cửa chung), route `server/routes/accounting-reports.ts` (`/api/accounting/reports/*`), provider `server/providers/accounting-reports.ts`, xuất Excel `server/accounting/reports/export.ts` nối vào `server/excel/service.ts` (`startReportExport`, loại task `@report`). Chưa có màn hình; `export.ts` ghi đúng chữ ba ngôn ngữ ở `server/locales/*` nhánh `accountingReports`.

- **Quyền**: một mục cài đặt `accounting.reports` (action `view`), đặt ở khu `erp2.accounting`, KHÔNG cấp cho ai, không đổi vai "Thành viên". Mọi route có `auth.required()`, `authz.middleware()` và tự kiểm mục này (403 `ACCOUNTING_REPORTS_FORBIDDEN`); báo cáo đọc mọi dòng sổ, không lọc theo phạm vi chứng từ. Xuất Excel kiểm lại mục này lúc đặt việc.
- **Danh sách chọn của bộ lọc báo cáo** `GET /api/accounting/options/:kind` (tài khoản, trung tâm chi phí, mẫu điều khoản thanh toán, khách hàng, nhà cung cấp, nhóm khách hàng, nhóm nhà cung cấp, khu vực) mở cho người có `accounting.settings` (đọc) HOẶC `accounting.reports` (view), chỉ đọc, không cấp thêm quyền nào; thiếu cả hai thì 403 `ACCOUNTING_SETTINGS_FORBIDDEN`. Bảng cân đối mặc định bù trừ số dư (`showNetValues` bật; tắt thì mỗi cột đầu/cuối kỳ có cả hai bên). Test: `tests/server/accounting-reports.test.ts` ("pick-lists" và "net default").
- **Lỗi**: `ReportError` (400, 404, 413) đổi thành `ApiError` miền `accounting`; chữ ở `client/locales/accounting-controls/*` (`accounting.errors.ACCOUNTING_REPORT_*`). Quá trần (`AGING_ROWS_MAX` 50.000 dòng tuổi nợ, `STATEMENT_ROWS_MAX` 100.000 hoá đơn của bảng kê, 5.000 đối tượng lệch của đối chiếu) là 413 `ACCOUNTING_REPORT_TOO_LARGE` kèm `metadata {rows, max}`; xuất Excel không bị trần.
- **Sổ cái** `GET .../generalLedger` (`from`, `to` bắt buộc; `accounts` tài khoản nhóm gồm cả con, `partyType`, `parties`, `voucher` theo id hoặc số hiển thị, `againstVoucher`, `costCenters` nhóm gồm cả con, `groupBy` none|account|party|voucher, `showCancelled`, `showOpeningEntries`, `page`, `cursor`, `limit` 1..1000 mặc định 200, `sortBy`, `sortDir`). Phân trang theo SỐ TRANG (Làm lại 3, việc B): `page` từ 1; kèm `cursor` (nextCursor của trang trước) thì một câu có chỉ mục, không có thì server tự tìm con trỏ bằng MỘT `OFFSET` trên khoá (tối đa 20 000 dòng, quá thì 400 `ACCOUNTING_REPORT_PAGE_TOO_DEEP`); câu trả lời có `page`, `prevCursor` (chỉ khi nhảy trang không có cursor), `nextCursor`, `total` đếm tối đa 5 000 và `totalCapped`; phép đếm sắp theo ngày để đi chỉ mục chứ không Seq Scan. Phân trang keyset theo `(posting_date, COALESCE(voucher_number, voucher_no), sort, id)`; số dư đầu mỗi trang là MỘT phép cộng có chỉ mục tới ngay trước khoá của con trỏ, nên số dư luỹ kế đúng qua mọi trang và mỗi trang tốn số câu cố định. `summary` (đầu kỳ, cộng, cuối kỳ) có ở MỌI trang (dải bốn số của màn); `groups` là đầu kỳ/cộng/cuối kỳ của từng nhóm; mỗi dòng có `voucherType` (khoá loại, như `salesInvoice`) và `voucherNo` (id chứng từ). Đầu kỳ chỉ tính khi lọc tài khoản/đối tượng hoặc gộp theo tài khoản/đối tượng (như ERPNext); tài khoản lãi lỗ của năm trước không vào đầu kỳ. `groupBy=voucher` gộp các dòng cùng chứng từ+tài khoản+đối tượng.
- **Sổ chi tiết công nợ** `GET .../partyLedger` (`partyType` customer|supplier, mặc định các tài khoản phải thu hoặc phải trả không phải nhóm, gộp theo đối tượng).
- **Bảng cân đối số phát sinh** `GET .../trialBalance` (`fiscalYear` hoặc năm chứa `from`, ngày bị kẹp vào năm và báo `clamped`; `costCenters`, `showZeroValues`, `showNetValues`, `showGroupAccounts`, `showOpeningEntries`, `showUnclosedProfitLoss`, `withPeriodClosingEntryForOpening`, `withPeriodClosingEntryForCurrentPeriod`). Ba câu GROUP BY theo tài khoản rồi cộng lên cây trong bộ nhớ (đảo thứ tự `lft`); nhóm bằng tổng con ở cột chưa ròng, cột ròng thì ròng lại ở từng cấp. Đầu kỳ đọc số dư đóng sổ của phiếu kết chuyển gần nhất (mục B10 dưới). Năm trước chưa kết chuyển thì đầu kỳ và cuối kỳ LỆCH đúng như ERPNext: cờ `unbalanced` báo, và `showUnclosedProfitLoss=true` đưa lãi lỗ năm trước vào đầu kỳ cho cân.
- **Tuổi nợ** `GET .../aging` (`accountType` receivable|payable, `mode` detail|summary, `reportDate`, `ageingBasedOn` dueDate|postingDate|supplierInvoiceDate, `ageAsOn` reportDate|today, `ranges` mặc định theo cài đặt "Khoảng tuổi nợ", lọc đối tượng, tài khoản, trung tâm chi phí, nhóm khách, khu vực, nhóm nhà cung cấp, mẫu điều khoản). Hoá đơn còn nợ tìm bằng `HAVING ABS(SUM(amount)) >= 0.5/10^độ chính xác` trên sổ công nợ (không tính `delinked`); khoảng tuổi lấy ngày gốc trừ ngày tính, ngày gốc sau ngày tính vào cột "Chưa đến hạn". Dạng tổng hợp có ứng trước, hạn mức tín dụng, nhóm, khu vực, và `glBalance`/`difference` so với sổ cái.
- **Bảng kê hoá đơn theo thuế suất** `GET .../taxStatement` (`kind` sales|purchase): hoá đơn đã duyệt, không đầu kỳ; mỗi dòng vào nhóm không chịu thuế / không kê khai / 0 / 5 / 8 / 10 % / khác theo `vatKind` của mẫu thuế mặt hàng, không có thì theo tổng thuế suất của chi tiết thuế; hoá đơn trả hàng ra số âm; hoá đơn nhiều thuế suất hiện ở từng nhóm.
- **Đối chiếu** `GET .../ledgerCheck`: so sổ cái với sổ công nợ theo (tài khoản, đối tượng) bằng hai câu GROUP BY; chỉ với đối tượng lệch mới so từng chứng từ như `general_and_payment_ledger_comparison.py`. Sổ đúng thì tốn 2 câu; `consistent` true khi không lệch.
- **Xuất Excel** `POST .../export` (202, bắt buộc `Idempotency-Key`, nhận `report` + `filters` như màn hình + `locale`); chạy nền ở `server/excel`, ghi từng trang 1.000 dòng nên bộ nhớ chỉ tăng một trang. Lịch sử Excel ở client còn hiện `@report` thô cho tới khi có màn.
- **Chỉ mục** (migration `202611281700_accounting_reports_indexes`, cùng chữ trên SQLite và PostgreSQL, mọi chỉ mục lọc `is_cancelled = false`/`delinked = false`): `gle_report_order`, `gle_report_account_order`, `gle_report_party_order` cùng khoá với thứ tự sắp của sổ cái nên một trang đọc 200 mục chỉ mục; `gle_report_opening`; `ple_report_account_party`. Hai bài học khi đọc EXPLAIN: (1) cột chọn `to_char(posting_date) AS posting_date` che cột thật trong ORDER BY và keyset, nên mọi chỗ sắp/so khoá dùng `gl_entries.posting_date` (`PDATE`); (2) keyset viết thành row value `(a,b,c,d) > (?,?,?,?)` để PostgreSQL đi tiếp từ khoá thay vì lọc những gì đã qua.
- **Đo trên PostgreSQL 16, sổ 100.000 dòng và 40.000 dòng sổ công nợ** (`tests/server/accounting-reports-performance.test.ts`, 15 lượt, ms): sổ cái một tài khoản trang 200 p95 50 (7 câu); trang sâu p95 137 (16 câu gồm một lượt lấy con trỏ); sổ cái không lọc p95 65; theo một đối tượng p95 25; gộp theo tài khoản p95 270; sổ chi tiết công nợ p95 225 (12 câu); bảng cân đối p95 213 (7 câu); tuổi nợ chi tiết một khách p95 98; tuổi nợ tổng hợp của toàn bộ 25.000 hoá đơn còn nợ p95 1.526 (8 câu, đọc cả tài khoản nên dùng quét tuần tự; chặn bởi `AGING_ROWS_MAX`); đối chiếu toàn bộ p95 156 (4 câu). Test đòi p95 dưới 3.000 và không có `Seq Scan` trên sổ ở mọi báo cáo trừ hai báo cáo quét cả tài khoản (tuổi nợ tổng hợp, đối chiếu).
- **Chỗ lệch ERPNext**: dòng cờ đầu kỳ chỉ tính trong `[from, to]`; không chuyển hướng dòng của hoá đơn trả hàng; không có `basedOnPaymentTerms` (tuổi nợ theo đợt thanh toán), `show_net_values_in_party_account`, `ignore_err`, `ignore_cr_dr_notes`, chiều kế toán, sổ tài chính, tiền trình bày; đối chiếu so theo đối tượng trước rồi mới theo chứng từ nên lệch bù trừ ở mức đối tượng không bị bắt; khoá sắp dòng sổ cái là `(ngày, số chứng từ, sort, id)` chứ không theo `creation`; nhóm đối tượng sắp theo tên; tuổi nợ dùng ngày đến hạn của dòng sổ công nợ; bảng kê thuế nhóm theo tổng thuế suất chi tiết thuế của dòng; tuổi nợ tính trong bộ nhớ rồi cắt trang (có trần).
- **Test**: `tests/server/accounting-reports.test.ts` (sổ nhỏ biết trước: hoá đơn mua bán, thanh toán, phiếu kế toán, trả hàng, chứng từ huỷ; số dư luỹ kế qua ranh giới trang cỡ 1, 2, 3; cân đối; tuổi nợ theo hai cách tính ngày; đối chiếu đúng và lệch giả; Excel; 401/403/200), `tests/server/accounting-reports-performance.test.ts` (đặt `ACCOUNTING_REPORTS_PERF_OUT=<file>` để ghi số đo và kế hoạch EXPLAIN; trên SQLite chỉ chạy sổ nhỏ), `tests/database/accounting-reports-migration.test.ts`. Chạy cả ba trên PostgreSQL bằng lệnh ở mục Test.

## Báo cáo kế toán: bộ nhớ đệm Tuổi nợ và trang sâu của Sổ cái gộp (R2-B)

- Tuổi nợ chi tiết (`aging.ts`, `detailRows`) đọc qua `cachedResult` (`server/accounting/reports/result-cache.ts`): 60 giây mỗi tiến trình, tối đa 16 mục mỗi kết nối, khoá là bộ lọc (không gồm trang, `slice`), ngày tính tuổi, khoảng tuổi, cơ sở, ngày cắt, tài khoản, `withNumbers`. Trang kế và tab tuổi dùng lại cùng kết quả. Lệnh ghi sổ trong CÙNG tiến trình (`insertGl`, `insertPle`, `markGlCancelled`, `delinkPleOf` ở `ledger-sql.ts`) xoá cache ngay; tiến trình khác có thể cũ tới 60 giây (đã ghi ở architecture.md mục 7). Xuất Excel không đọc cache. Lỗi không được giữ; hai yêu cầu cùng khoá đợi chung một lần tính.
- Sổ cái gộp theo tài khoản hoặc đối tượng, trang 3 trên 100 000 dòng: p95 792 ms xuống 212 ms (PostgreSQL, 14 → 11 câu lệnh). Nguyên nhân: mỗi `locate` (hai lần, cho con trỏ trang và trang trước) và `grouped` tính lại tổng theo nhóm và đếm dòng theo nhóm, cộng tổng toàn báo cáo. Nay tổng theo nhóm tính một lần mỗi yêu cầu (`once(plan, 'sums')`), số dòng mỗi nhóm lấy từ `periodLines` của chính tổng đó, tổng toàn báo cáo cộng từ các nhóm. Ca đo tên bắt đầu bằng `generalLedger deep:` nên ngưỡng 300 ms áp cho nó.
- Bảng kê thuế có chip "Đã huỷ": `showCancelled` lấy cả hoá đơn đã huỷ, dòng huỷ gắn nhãn và gạch số, KHÔNG cộng vào tổng nhóm và tổng cộng (số dòng vẫn tính).

## Sửa thiếu sót phiên rà B (A1)

Làm theo `docs/design/accounting-audit-b.md` mục 3 và 4; mọi chỗ bám ERPNext, chỗ lệch ghi bên dưới.

1. **`voucher_detail_no` luôn null** do `typedLines` của hoá đơn (`invoice-build.ts`) và phiếu thanh toán (`payment-entry.ts`) chỉ giữ trường đã khai nên bỏ mất `id` của dòng; giờ giữ `id`, và dòng sổ mang id dòng nguồn (hoá đơn: dòng hàng và dòng thuế; phiếu thanh toán: dòng tham chiếu; phiếu kế toán: `referenceDetailNo`). Dữ liệu dev cũ ghi lại bằng `pnpm nocobase app dev repost-ledger-details --confirm-dev` (xem `cli/commands/dev/repost-ledger-details.ts`; `--dry-run` chỉ đếm). Nó gọi `PostingService.repost` cho từng chứng từ đã duyệt mà sổ chưa có số dòng nào, không xoá chứng từ.
2. **Giới hạn và bộ lọc công cụ đối trừ**: `GET /accounting/reconciliation/entries` nhận `invoiceLimit`, `paymentLimit` (1 đến 500, mặc định 50) và trả `paymentsPage`, `invoicesPage` (`{ shown, total, capped, limit }`); số tổng đếm tối đa 1000 như luật đếm có trần ở `architecture.md`. Màn hiện "đang hiện 50 trên N" khi bị cắt. Bộ lọc phụ (tài khoản tiền, bộ phận, số hoá đơn, số thanh toán, hai khoảng tiền, hai giới hạn) nằm trong ngăn "Lọc" và thành chip (`client/pages/accounting/reconciliation/params-row.tsx`, giá trị trên URL ở `filters-model.ts`; từ "Làm lại 3" việc C chọn đối tượng là tự đọc, không còn nút "Lấy chứng từ"). Tài khoản tiền chỉ lọc dòng phiếu kế toán như ERPNext.
3. **Hạn mức công nợ trên phiếu kế toán** (`checkJournalCreditLimit` trong `journal-entry.ts`, như `JournalEntry.check_credit_limit`): lúc duyệt, mỗi khách bị ghi Nợ trên phiếu thì kiểm hạn mức; vượt thì `ACCOUNTING_CREDIT_LIMIT_EXCEEDED`, vai kiểm soát hạn mức qua được; dòng Có không bị kiểm.
4. **Sửa sau khi duyệt** (`allow_on_submit`): loại chứng từ khai `afterApproval` (`server/accounting/after-approval.ts`, bảng `AFTER_APPROVAL`). PATCH trên chứng từ đã duyệt chỉ nhận các trường đó (và cột dòng khai riêng, sửa theo `id` dòng); trường khác `NOT_EDITABLE`. Đổi trường mà sổ được dựng từ nó (bộ phận, tài khoản) thì ghi lại sổ (`PostingService.repost`, giữ nguyên ngày khoá sổ và kiểm tra như duyệt; tính ngày khoá là chặt, không có đường bỏ qua). Giao diện: thẻ "Sửa sau khi duyệt" (`client/components/accounting-document/after-approval-editor.tsx`) trong ngăn của hoá đơn, phiếu thanh toán và phiếu kế toán đã duyệt; mới sửa được trường đầu phiếu, cột dòng chỉ có trên API.
5. **Ghi trả trước vào tài khoản riêng** (`book_advance_payments_in_separate_party_account`): lúc lưu nháp `liabilityAccount` (`payment-rules.ts`, như `set_liability_account`) đặt cờ và tài khoản phía đối tượng (mặc định theo dòng đối tượng, nhóm, rồi `defaultAdvanceReceivedAccount`/`defaultAdvancePaidAccount` của công ty; không có thì `ACCOUNTING_PE_ADVANCE_ACCOUNT_REQUIRED`); không áp dụng khi tài khoản trái loại đối tượng hoặc có tham chiếu ngoài đơn hàng. Duyệt: Có tài khoản trả trước thay vì công nợ. Đối trừ vào hoá đơn: cặp bút toán chuyển Nợ tài khoản trả trước / Có công nợ ghi theo `reconcileEffectOn` (ngày hiệu lực đối trừ theo cài đặt công ty, `payments.ts: reconciliationEffectDate`), gỡ đối trừ thì đảo cặp (`posting.ts: postAdvanceTransfers/reverseAdvanceTransfers`). Kiểm loại tài khoản đối tượng (`validate_account_party_type`) cho phép tài khoản không có loại hoặc loại vốn. Lệch ERPNext: cờ tắt khi loại tài khoản không hợp loại đối tượng (ERPNext để bật).
6. **Số còn nợ của dòng tham chiếu phiếu thanh toán** là ảnh chụp lúc lập phiếu, đúng ERPNext (`update_reference_in_payment_entry` ghi `outstanding_amount` lúc đối trừ, `update_outstanding_amounts` chỉ chạy lúc duyệt và huỷ). Cột ghi "Còn nợ lúc lập phiếu"; số hiện tại nằm ở hoá đơn.
7. **Ngày hạch toán giấy báo có/nợ khi đối trừ hoá đơn trả hàng** (`noteDate`, mặc định hôm nay, báo ngày khoá sổ; giao diện ở `reconciliation/dock.tsx`, `problemOf` không cho gửi khi ngày rơi vào kỳ khoá trừ vai được miễn; test `tests/client/accounting-reconciliation.test.tsx`) và 3 bộ lọc báo cáo: số chứng từ đối ứng (`againstVoucher`, Sổ cái), hiện tài khoản nhóm (`showGroupAccounts`, bảng cân đối thử, mặc định bật), tính tuổi đến (`ageAsOn`, tuổi nợ).

Test: `accounting-invoices`, `accounting-payment-entry`, `accounting-journal-entry`, `accounting-controls` (server); `tests/client/accounting-a1.test.tsx`.

## Dữ liệu mẫu cho dev

`pnpm nocobase app dev seed-accounting --confirm-dev` (thêm `--dry-run` để đếm trước, `--user <username>` để chọn người ghi; mặc định là tài khoản cũ nhất, không tạo tài khoản) nạp cây trung tâm chi phí, năm tài chính, ngân hàng, hình thức và điều khoản thanh toán, các cây nhóm khách, khu vực, nhóm nhà cung cấp, nhóm hàng, khoảng 40 khách, 20 nhà cung cấp, 44 mặt hàng và 3 bảng giá. Lệnh ghi qua `DocumentService` (đủ luật, số hiệu, `lft`/`rgt`, nhật ký), tìm theo tên nên chạy lại không tạo trùng, chỉ thêm cái còn thiếu, từ chối khi `NODE_ENV=production` hoặc thiếu `--confirm-dev`. Dữ liệu ở `cli/commands/dev/lib/accounting-sample-data.ts`, logic ở `accounting-sample.ts`; test `tests/cli/seed-accounting.test.ts`. Nó không đổi nút đang có (nên cây mẫu dùng khu vực "Bắc Bộ/Trung Bộ/Nam Bộ", không dùng "Miền Bắc/Nam" đã là lá), chỉ điền mã số thuế công ty khi trống, nạp sơ đồ TT99 khi sổ chưa có tài khoản nào, và thêm hai tài khoản ngân hàng 1121, 1122 vì sơ đồ chỉ có một tài khoản lá loại Ngân hàng (112) mà mỗi tài khoản ngân hàng của công ty cần tài khoản sổ cái riêng.

Từ B6b lệnh còn tạo 6 hoá đơn bán, 1 hoá đơn trả hàng, 4 hoá đơn mua (đã thu một phần, chưa thu, quá hạn, trả ngay, nháp) và một phiếu kế toán thu một phần của một hoá đơn bán, tìm theo `remarks` / `userRemark` nên chạy lại không trùng; hoá đơn duyệt qua `DocumentService.transition` (ghi sổ), nháp để nguyên. Dữ liệu ở `accounting-sample-invoices.ts`.

Từ B7a lệnh còn tạo 3 phiếu thanh toán (thu đủ hoá đơn bán 05, một khoản khách trả trước chưa cấn, chi một phần hoá đơn mua 03), tìm theo `remarks` (đặt `customRemarks` để luật không ghi đè), duyệt luôn.

Từ B5 lệnh còn tạo 3 phiếu kế toán mẫu, tìm theo `userRemark` (nên chạy lại không trùng) và duyệt luôn qua `DocumentService.transition`: hai phiếu số dư đầu kỳ (tiền mặt 111, Vietcombank 1121) đối ứng tài khoản tạm đầu kỳ 33882, và một phiếu chi tiền thuê kho. Phiếu đã có thì để nguyên dù đang ở trạng thái nào.

Từ B7b lệnh còn đối trừ khoản khách trả trước PT-2026-00002 (2.000.000) vào hoá đơn bán mẫu 04 qua `ReconciliationService` (ghi cả nhật ký), chỉ khi phiếu còn nguyên số chưa phân bổ nên chạy lại không làm gì; dữ liệu `ADVANCE_RECONCILIATION` ở `accounting-sample-invoices.ts`.

## Nhật ký (audit)

Công ty, thiết lập và nạp sơ đồ ghi hành động `accounting.companyUpdate`, `accounting.settingsUpdate`, `accounting.chartLoad`
(loại đối tượng `accounting.company`, `accounting.settings`, `accounting.chart`, module cài đặt `accounting`); gộp tài khoản
ghi `accounting.accountMerge` trên loại `account`; đối trừ ghi `accounting.reconcile`, gỡ đối trừ ghi `accounting.unreconcile` (trên từng chứng từ đổi). Thêm hành động thì thêm vào `AUDIT_ACTIONS` ở
`client/pages/settings/audit/model.ts` và khoá `audit.actions.accounting.*` ở ba locale.

## Test

B7b: `tests/server/accounting-reconciliation.test.ts` (một phiếu thu vào hai hoá đơn, đối trừ một phần và lỗi vượt, dòng phiếu kế toán trả trước, hoá đơn trả hàng qua giấy báo có, gỡ đối trừ, hai lượt cùng một hoá đơn, 401/403/200), `tests/database/accounting-unreconcile-migration.test.ts`; chạy cùng bộ phiếu thanh toán, hoá đơn, phiếu kế toán, sổ cái trên SQLite và PostgreSQL.

B5: `tests/server/accounting-journal-entry.test.ts` (lập → duyệt → ghi sổ → huỷ, từng kiểm, phiếu ngân hàng và số dư đầu kỳ, JE→JE và sổ công nợ, chỗ cắm resolver, phiếu đảo, hơn 100 dòng ghi nền, 401/403/200), `tests/database/accounting-journal-entry-migration.test.ts`; chạy bộ này và bộ sổ cái trên PostgreSQL bằng lệnh ở cuối mục.

B4: `tests/server/accounting-ledger.test.ts` (loại thử GJ/INV đăng ký trong test: ghi, huỷ, sổ bất biến, làm tròn, từng kiểm bước 9, gộp, số âm, guard theo thứ tự, sổ công nợ và số còn nợ, hai khoản trả cùng lúc, số câu lệnh không tăng theo số dòng, cổng qua API, ghi nền, số dư, 401/403/200 của hai API), `tests/database/accounting-ledger-migration.test.ts`.

`tests/server/accounting-units.test.ts` (đọc tệp sơ đồ, ngày năm tài chính, khoảng tuổi nợ),
`tests/server/accounting-setup.test.ts` (tuyến 401/403/200, nạp mẫu, CSV, Excel, luật từng loại, gộp, năm tài chính),
`tests/database/accounting-setup-migration.test.ts`; B3a: `tests/server/accounting-parties.test.ts`,
`tests/server/payment-terms-dates.test.ts`, `tests/database/accounting-parties-migration.test.ts`; B3b:
`tests/server/accounting-banking-taxes.test.ts` (tuyến 401/403/200, luật, bộ nạp mẫu thuế), `tests/database/accounting-banks-taxes-migration.test.ts`,
`tests/client/catalog-accounting-b3.test.ts` (cấu hình, menu, ba locale). Mẫu thử có thuế: `tests/fixtures/accounting-charts-tax/minitax*` (thư mục riêng để test danh sách mẫu không thấy). Mẫu thử nhỏ ở `tests/fixtures/accounting-charts/` (dùng
`AccountingService.useChartsDirectory`); mẫu thật `vn_tt99_2025` chỉ được kiểm là đọc được và đủ điều kiện nạp.

The ledger suite on PostgreSQL (the row lock and the two partial indexes do nothing on SQLite): start `postgres:16` on a free port, then `NOCOBASE_TEST_DB_DIALECT=postgres POSTGRES_HOST=127.0.0.1 POSTGRES_PORT=<port> POSTGRES_USER=nocobase POSTGRES_PASSWORD=nocobase POSTGRES_DATABASE=nocobase_collection_builder flock /tmp/erp2-heavy.lock pnpm exec vitest run tests/server/accounting-ledger.test.ts tests/database/accounting-ledger-migration.test.ts --maxWorkers=1`, and remove the container afterwards. Two tests there run only on PostgreSQL (waiting on the lock; key-order locking without deadlock). `writeOutstanding` casts its amounts to `NUMERIC` on PostgreSQL, which types a bound parameter in a `CASE` result as text.

Từ B8 lệnh còn tạo 2 hoá đơn đầu kỳ (một bán `DK-MAU-BAN-01`, một mua `DK-MAU-MUA-01`) qua `OpeningInvoiceService`, tìm theo số hoá đơn trong `remarks` nên chạy lại không trùng; hạn mức công nợ của khách mẫu đã có sẵn trong `CUSTOMERS` (`creditLimit`). Không đặt ngày khoá sổ trên dev.

## Sửa thiếu sót phiên rà A, hoá đơn và khai báo (A2)

Nguồn: `docs/design/accounting-audit-a.md` mục 2 và 3. Mọi chỗ theo mã ERPNext; test ở `tests/server/accounting-invoices-a2.test.ts` (chạy cả trên PostgreSQL).

1. **Chiết khấu thanh toán / ngoài thương mại** (`is_cash_or_non_trade_discount`): `buildInvoiceLines` ghi Nợ `additionalDiscountAccount` bằng `baseDiscountAmount` (`gl_composer.py:101-110`), doanh thu không bị trừ; bật cờ mà có `discountAmount` thì bắt buộc có tài khoản (`ACCOUNTING_SI_DISCOUNT_ACCOUNT_REQUIRED`, ô `additionalDiscountAccount`). Luật bắt buộc này không có ở ERPNext, thêm theo đề bài. Số kiểm: 1.000.000 + thuế 10%, chiết khấu 110.000 → Nợ phải thu 990.000, Nợ chiết khấu 110.000, Có doanh thu 1.000.000, Có thuế 100.000.
2. **`enableDiscountAccounting`** (cột mới ở `accountSettings`, migration `202611291000_accounting_discount_accounting`, hàng "Hạch toán chiết khấu" nhóm Hoá đơn): CHỈ HOÁ ĐƠN BÁN, vì ERPNext không có hạch toán chiết khấu ở hoá đơn mua. Bật thì dòng có `discountAccount` ghi Nợ tài khoản đó / Có doanh thu số `discountAmount × qty`; chiết khấu cả hoá đơn ghi Nợ `additionalDiscountAccount`, doanh thu giữ giá trước chiết khấu (`net_amount + distributed_discount_amount` nếu có phân bổ, ngược lại `amount`), thuế lấy số trước chiết khấu khi `applyDiscountOn = grandTotal`. Ca ERPNext: hàng 100, thuế 10, chiết khấu 20% trên tổng → Có thuế 10, Nợ phải thu 88, Nợ chiết khấu 22, Có doanh thu 100. Sửa sau duyệt (`additionalDiscountAccount`, `items.discountAccount`) vẫn dựng lại sổ.
3. **`onlyIncludeAllocatedPayments`**: `advanceEntries(…, { onlyAllocated })` bỏ mọi phiếu thanh toán (ERPNext chỉ giữ khoản gắn với đơn, erp2 chưa có đơn nên không còn khoản nào) và giữ dòng phiếu kế toán mở như ERPNext. Cả tuyến `advances` lẫn tự cấn lúc lưu đọc cờ.
4. **Hạn thanh toán vượt mẫu** (`invoice-due-date.ts`, `validate_due_date` của `party.py`): khi lưu, không `ignoreDefaultPaymentTermsTemplate` và không đối chiếu lịch gõ tay: hạn gõ (hoặc dòng lịch muộn nhất) trước ngày chứng từ → `DUE_DATE_BEFORE_POSTING`; sau hạn tính từ mẫu (`templateDueDate`, port `get_due_date_from_template`) → `ACCOUNTING_SI_/PI_DUE_DATE_BEYOND_TERMS` kèm `{allowedDate, daysOver}`, trừ người giữ vai `creditController` (`holdsRole` qua `prepare`), khi đó chỉ nhắc: tuyến `GET /accounting/invoices/{salesInvoice,purchaseInvoice}/:id/warnings` trả cảnh báo `…_DUE_DATE_BEYOND_TERMS`. Hạn người kiểm soát đã chốt muộn hơn thì giữ nguyên (không bị lịch đè). Khi ghi sổ (`post`) không kiểm lại vì không có người dùng.
5. **Tài khoản gốc tạo bằng tay**: không có `parentAccount` = gốc; bắt `isGroup` (`ACCOUNTING_ACCOUNT_ROOT_MUST_BE_GROUP`) và `rootType` (`ACCOUNTING_ACCOUNT_ROOT_TYPE_REQUIRED`); `reportType` suy từ `rootType` (`set_root_and_report_type`). Form danh mục chỉ thêm nhóm `accountRoot` (hai ô hiện khi chưa chọn cha), giữ kiểu cũ vì "Làm lại 4".
6. **`createChartOfAccountsBasedOn`**: `validate_coa_input` của ERPNext đổi mọi giá trị khác "Existing Company" thành "Standard Template", và erp2 một công ty nên không có "Existing Company": cột luôn `standardTemplate` (`updateCompany`, `chart-load.ts`). Tab "Sơ đồ tài khoản" hiện ô "Tạo sơ đồ dựa trên" (chỉ đọc) kèm tên mẫu; `chartStatus` trả thêm cột này.
7. **Cột `base_*` cho GĐ3**: đã có cột và server tính; không làm giao diện (một tiền tệ).

Giao diện hoá đơn đổi cho R1-B mang sang: `kinds.ts` (`DISCOUNT_BLOCK` thêm `additionalDiscountAccount`, hiện khi có cờ hoặc khi bật `enableDiscountAccounting`, bắt buộc khi có cờ), `form.tsx` (truyền `discountAccounting` vào parent), `engine.ts` (kiểu settings). Chưa có dải nhắc hạn vượt mẫu ở client, chỉ có API.

**Tuổi nợ và Bảng kê thuế (Làm lại 3, việc B).** Cả hai cắt trang ở server bằng `pageByGroups` (`reports/shared.ts`): thêm nguyên nhóm (đối tượng hoặc nhóm thuế suất) cho tới khi trang đủ `limit`, được chạy tới hết nhóm cuối tới `limit*1.5`; nhóm lớn hơn `limit*1.5` bị cắt thành trang `limit` dòng và đầu nhóm lặp lại kèm `continued` ("(tiếp)"). Tuổi nợ nhận `page`, `limit`, `slice` (`notDue` hoặc chỉ số khoảng tuổi, cắt TRƯỚC khi chia trang) và `groupBy=party`; trả `total` (dòng trong khoảng), `totals` và `sliceTotals` của CẢ kết quả (tab không nhảy số khi chọn một tab), `page`, `pageCount`, `groups`. Bảng kê thuế nhận `page`, `limit`; trả `count`, `pageCount`, `pageGroups`. Test: `tests/server/accounting-report-paging.test.ts`, `accounting-reports.test.ts`; trang sâu 100 000 dòng trên PostgreSQL trong `accounting-reports-performance.test.ts` (các ca `generalLedger deep:`, p95 dưới 300 ms, không Seq Scan).


## Kỳ kế toán, phiếu kết chuyển, số dư đóng sổ, sổ bất biến (B10, GĐ2)

Đặc tả: `docs/design/accounting-fields/gd2-so-ky-chieu.md` mục 1, 8, 11. Mã: `server/accounting/period.ts` (kỳ), `period-closing.ts` (phiếu và việc nền), `period-closing-type.ts` (loại chứng từ), `period-errors.ts`, `immutable.ts`, `reports/closing-balances.ts`, `server/routes/accounting-periods.ts`. Migration `202611291100_accounting_period_closing`. Test `tests/server/accounting-period-closing.test.ts` (chạy cả PostgreSQL), `tests/database/accounting-period-closing-migration.test.ts`, `tests/server/accounting-immutable.test.ts`. Chưa có giao diện: U11.

1. **Kỳ kế toán** (`accountingPeriod`, danh mục như ERPNext `Accounting Period`, quyền `doc.accountingPeriod` theo quyết định 8: kế toán tạo, sửa, xoá). Luật `validate_dates`, `validate_overlap` (kỳ tắt vẫn tính), ngày kết thúc không ở tương lai (`ACCOUNTING_PERIOD_FUTURE`), bảng `closedDocuments` mặc định là mọi loại có `accounting` cộng phiếu kết chuyển, tất cả `closed`. Một công ty nên không có cột công ty và tên không thêm viết tắt công ty.
2. **Hai chỗ chặn của kỳ**, cả hai bỏ qua người giữ vai `exemptedRole` của kỳ: (a) lúc LƯU chứng từ kể cả nháp (`validate_accounting_period_on_doc_save`): `DocumentService.useSaveCheck`, vì `useRules` chỉ cho một bộ luật mỗi loại; (b) lúc ghi sổ và HUỶ (`validate_accounting_period`): `createPeriodGuards` điền `validateAccountingPeriod`. Khi huỷ, kiểm theo ngày CŨ của bút toán (đúng `general_ledger.py:682`) cả khi sổ bất biến. Vai được miễn tra TRƯỚC giao dịch (`PostingPlan.exemptedRoles`, `GuardContext.exemptedRoles`) vì ảnh chụp tổ chức không đọc được trong giao dịch.
3. **Phiếu kết chuyển** (`periodClosingVoucher`, số `KC-{YYYY}-{#####}`): `validatePcv` theo thứ tự `period_closing_voucher.py` (ngày, kỳ trước xong, ngày đầu kỳ, không có phiếu sau, tài khoản kết chuyển là nợ phải trả hoặc vốn, không nhóm, không đóng băng, đúng tiền tệ, ngày đóng băng). Phiếu KHÔNG đi đường `accounting.build` mà có bước riêng (`PostingService.useStepHandler`): duyệt thì `PeriodClosingService.start` tạo một dòng tiến trình mỗi ngày mỗi loại báo cáo (lãi lỗ và bảng cân đối; phiếu đầu tiên thêm các ngày số dư đầu kỳ), rồi followUp `runClosing` chạy sau commit.
4. **Việc nền theo ngày** (quyết định 1: đường không-cũ của ERPNext, bảng tiến trình là sổ ghi). Mỗi ngày nhận bằng một UPDATE nguyên tử có điều kiện đúng trạng thái vừa đọc, nên hai tiến trình không nhận trùng. Ngày `running` quá `pcvJobTimeout` (Thiết lập Kế toán, mặc định 3600 giây) bị nhận lại, nên tiến trình chết thì chạy lại được. Một ngày hỏng quá 3 lần thì phiếu `failed`, `resume` đưa về hàng đợi. Lịch `erp2.accounting-pcv` quét mỗi 60 giây. Khi mọi ngày xong, `summarize` trong MỘT giao dịch và dưới khoá chứng từ: dòng sổ cái đảo lãi lỗ theo từng tổ hợp chiều cộng một dòng tài khoản kết chuyển, ngày ghi sổ là `period_end_date`, và số dư đóng sổ (cộng dồn với phiếu trước).
5. **Số dư đóng sổ** (`accountClosingBalances`, có `dimension1..5` và `project`): khoá gộp `(tài khoản, tiền tệ, trung tâm chi phí, dự án, sổ tài chính, cờ, chiều)`. Lãi lỗ có hàng cờ 1 (dòng kết chuyển) và cờ 0 (số trước kết chuyển), bảng cân đối giữ gộp Nợ và Có.
6. **Huỷ phiếu**: kiểm có phiếu sau thì chặn, kỳ kế toán đóng loại phiếu thì chặn, ngày đóng băng; đảo bút toán ngay nếu không quá 5.000 dòng, quá thì followUp `finishCancel`; xoá số dư đóng sổ của phiếu.
7. **`validatePeriodClosing`** (`validate_against_pcv`): không ghi hay huỷ bút toán có ngày đến hết `period_end_date` của phiếu đã duyệt gần nhất; không ghi bút toán đầu kỳ khi đã có phiếu. Khi huỷ, ngày kiểm là NGÀY HUỶ nếu sổ bất biến (cùng ngày kiểm đóng băng).
8. **Bảng cân đối số phát sinh đọc số dư đóng sổ** (`reports/closing-balances.ts`, `trial_balance.py` `get_rootwise_opening_balances`): đầu kỳ là số dư đóng sổ của phiếu duyệt gần nhất có `period_end_date` trước `from`, cộng sổ cái từ ngày sau đó đến trước `from`. `ignoreAccountClosingBalance` bật thì đọc thẳng sổ cái. `withPeriodClosingEntryForOpening` và `withPeriodClosingEntryForCurrentPeriod` (mặc định true): tắt thì bỏ dòng của phiếu kết chuyển khỏi đầu kỳ hoặc trong kỳ.
9. **Sổ bất biến, phần còn lại**: cờ `showReversals` (mặc định true; false ẩn dòng đảo, nhận ra bằng ghi chú `On cancellation of`) ở Sổ cái; khoá cuộn thêm `id` thay cho `creation` của ERPNext (id duy nhất nên ổn định); `assertCanDeleteCancelledEntries` từ chối `deleteCancelledEntries` của repost (B12 gọi); chứng từ đã huỷ không xoá được vì `DocumentService.remove` chỉ xoá nháp; tắt cờ được (quyết định 6b).
10. **Route**: `GET /api/accounting/periods/closableTypes`, `GET /api/accounting/periodClosing/defaults?fiscalYear=`, `GET .../periodClosing/:id/progress`, `POST .../periodClosing/:id/resume`. Lập, duyệt, huỷ phiếu và kỳ đi qua `/api/documents/...`.

**Lệch ERPNext có chủ ý (B10):** (a) trang đọc số dư đóng sổ chỉ tính phiếu có `gleProcessingStatus = completed` (ERPNext chỉ xét `docstatus = 1`, nên đọc lúc việc nền chạy dở sẽ mất số); (b) không có sổ tài chính, tiền trình bày trong báo cáo; (c) kỳ không có cột công ty; (d) từ chối `deleteCancelledEntries` khi sổ bất biến (ERPNext cho); (e) khoá cuộn sổ cái dùng `id` thay `creation`; (f) tiến trình theo dõi tức thời qua realtime để U11. Các mục "lệch có chủ ý" dựa trên "chưa có kết chuyển" đã gỡ khỏi mục Bảng cân đối.

**Đối trừ: `default_advance_account` (B10 bước 0).** ERPNext (`payment_reconciliation.js`, `.py:212, :381`; `party.py:483, :567`): ô hiện khi đã chọn đối tượng, bắt buộc, điền sẵn bằng tài khoản ứng trước của đối tượng, rồi nhóm của nó, rồi mặc định của công ty (`defaultAdvanceReceivedAccount` hoặc `defaultAdvancePaidAccount`); phiếu thanh toán trả vào tài khoản đó và có cờ `bookAdvancePaymentsInSeparatePartyAccount` cũng được lấy cùng phiếu ở tài khoản phải thu; dòng phiếu kế toán nợ trên tài khoản ứng trước cũng tính là còn nợ. erp2: `defaultAdvanceAccount` ở `GET .../reconciliation/entries` và `POST .../reconcile`, `GET .../reconciliation/advanceAccount?partyType&party` cho giá trị điền sẵn (`partyAdvanceAccount`); không gửi thì giữ cách cũ (`paymentAccountsOf`, theo cờ của công ty). Máy chủ chỉ đòi tài khoản tồn tại và không là nhóm (`ACCOUNTING_RECON_ADVANCE_ACCOUNT_INVALID`); loại tài khoản (phải thu hoặc phải trả, nợ phải trả cho khách, tài sản cho nhà cung cấp) là bộ lọc của ô chọn như ERPNext, vì sơ đồ Việt Nam để tiền khách ứng trước ngay ở 131. Bên hoá đơn: ERPNext thêm tài khoản này vào danh sách tài khoản của dòng sổ công nợ; erp2 thêm vào dòng phiếu kế toán còn nợ, và (U11-B10) hoá đơn bán, hoá đơn mua ghi thẳng vào tài khoản ứng trước cũng được liệt kê khi tài khoản đó được gọi tên (`invoiceAccounts` trong `reconciliation.ts`: tài khoản phải thu hoặc phải trả của công ty, thêm tài khoản ứng trước nếu có); bước `reconcile` vẫn chặt như cũ (hoá đơn ở tài khoản khác thì `ACCOUNTING_RECON_INVOICE_PARTY_MISMATCH`), nên đây là giới hạn đã biết: hoá đơn ở tài khoản ứng trước hiện chỉ hiện ra, chưa đối trừ được ở công cụ này. Test: `tests/server/accounting-reconciliation.test.ts` ("default advance account").

**Ô tham chiếu của dòng phiếu kế toán (U11-B10 bước 0).** ERPNext (`journal_entry.js` `reference_name_query`, `journal_entry.py` `get_against_jv`, `get_outstanding`, `validate_reference_doc`): loại tham chiếu rồi chứng từ, lọc theo tài khoản và đối tượng của dòng; chọn xong thì điền số còn nợ, bên Nợ hoặc Có và đối tượng. erp2: `server/accounting/journal-reference-options.ts` (`referenceChoices`, `referenceOutstanding`), hai route `GET /api/accounting/journalEntries/referenceChoices` và `/referenceOutstanding` (cùng quyền `create` của phiếu kế toán); đơn hàng chưa có nên danh sách rỗng. Máy khách: `client/pages/accounting/journal/reference-fill.ts` (điền) và `reference-picker.tsx` (ô chọn, dùng `CatalogPicker`, vô hiệu khi chưa có loại hoặc chưa có tài khoản). Tuỳ chọn trả về phải có `number` (cột số của ô chọn). Test: `tests/server/accounting-journal-references.test.ts`, `tests/client/accounting-journal-reference.test.tsx`.

**Màn B10 (U11).** Kỳ kế toán là danh mục thường (`CATALOG_CONFIGS.accountingPeriod`, nhóm "Kỳ kế toán" của module Kế toán): `roleFields: ['exemptedRole']` vẽ vai trò bằng `RoleField` của trang cài đặt; bảng "Chứng từ bị đóng" là `PeriodClosedLines` (`catalogs/period-lines.tsx`), dựng lại dòng `documentType` thành ô chọn từ `GET accounting/periods/closableTypes` (tên loại là khoá `accounting.<type>.title`). Phiếu kết chuyển có thư mục `client/pages/accounting/closing/` (danh sách, form, ngăn kéo, tiến độ): tiến độ đọc `GET accounting/periodClosing/:id/progress` mỗi 3 giây khi còn chạy, nút "Chạy tiếp" chỉ hiện khi phiếu `failed` hoặc có dòng `paused`, khay ngày chỉ liệt kê tối đa 12 dòng chưa xong rồi nói số còn lại (`progress-model.ts`); phiếu nháp không gọi xem trước bút toán (route trả 404 vì phiếu không có `accounting`), tab "Bút toán" của phiếu đã duyệt đọc `GET accounting/ledger/entries/periodClosingVoucher/:id` (route cho riêng loại này, `ledgerEntriesOf` chịu bảng không có `posting_status`). Cài đặt Kế toán thêm `ignoreAccountClosingBalance` (công tắc) và `pcvJobTimeout` (số giây, cùng hàng với hai ô độ dài ghi chú), và hộp xác nhận khi BẬT sổ bất biến (tắt không hỏi). Báo cáo: Bảng cân đối thêm hai công tắc mặc định bật `withPeriodClosingEntryForOpening` và `...ForCurrentPeriod` (URL ghi `=false` khi tắt); Sổ cái thêm chip "Bút toán đảo" (`showReversals`, mặc định bật, URL ghi `showReversals=0`). Test: `tests/client/accounting-closing-ui.test.ts`, `tests/client/accounting-settings-page.test.tsx`, `tests/client/accounting-reports.test.tsx`, `tests/client/catalog-form-layout.test.ts`.


## Chiều kế toán, bộ lọc chiều, phân bổ trung tâm chi phí, dự án (B11, GĐ2)

Đặc tả: `docs/design/accounting-fields/gd2-so-ky-chieu.md` mục 2, 3, 11. Mã: `server/accounting/dimension-types.ts` (khai báo), `dimension-rules.ts` (luật), `dimensions.ts` (đường ghi sổ), `dimension-values.ts` (chép chiều từ chứng từ), `cost-center-allocation.ts`, `reports/dimension-filter.ts`, migration `202611291200_accounting_dimensions.ts`, locale `client/locales/accounting-dimension/`. Chưa có trang, menu hay ô nhập nào (U11-B11); các khai báo `project`, `accountingDimension`, `accountingDimensionFilter`, `costCenterAllocation` có đường `/api/documents/...` nhưng chưa vào menu.

1. **Năm chỗ cố định, không cột chạy lúc chạy.** ERPNext thêm một cột vào 53 doctype cho mỗi chiều. Erp2 có sẵn `dimension1..5` (cột sổ cái, sổ thanh toán, số dư đóng sổ) và B11 thêm `dimension1..5` + `project` vào mọi bảng chứng từ: hoá đơn bán và mua (đầu, dòng hàng, dòng thuế), phiếu thanh toán (đầu, khoản trừ, thuế ứng trước), dòng phiếu kế toán, đầu phiên chạy hoá đơn đầu kỳ. Một chiều là một hàng `accountingDimensions` lấy CHỖ TRỐNG ĐẦU TIÊN (`slot` 1 đến 5, duy nhất, máy chủ cấp; sửa chỗ là `ACCOUNTING_DIMENSION_SLOT_LOCKED`; hết chỗ là `..._NO_FREE_SLOT`, chiều tắt vẫn giữ chỗ). Danh mục của chiều (`documentType`) không đổi được sau khi tạo, không được là danh mục của sổ (tài khoản, trung tâm chi phí, năm tài chính, dự án, chính các chiều và bộ lọc, kỳ, phân bổ) và mỗi danh mục chỉ là một chiều. Xoá chiều đã có bút toán trong sổ cái: `ACCOUNTING_DIMENSION_IN_USE` (tắt thì được).
2. **Cột chiều trên chứng từ khai ở `dimensionFields()`** và gộp vào khai báo từng loại (đầu và bảng dòng), KHÔNG vào các bảng trường dùng chung (`SALES_HEADER_FIELDS`…), để màn hình hiện ô theo chiều đang dùng (`GET /api/accounting/dimensions`) thay vì danh sách cố định. Ô chiều là chuỗi (id bản ghi của danh mục của chiều); kiểm "là bản ghi của danh mục" làm ở `createDimensionSaveCheck` cho ĐẦU chứng từ, ô trên dòng chỉ bị bộ lọc kiểm lúc ghi sổ.
3. **Chép vào sổ** (`base_gl_composer.py:67-77`): `dimensionCarrier(connection, head)` đọc các chiều đang dùng một lần; giá trị ở dòng thắng giá trị ở đầu, chiều đã tắt cho `null`. Dự án không phải chiều, mỗi composer nói nơi lấy: dòng phải thu/phải trả, dòng thanh toán ngay, xoá nợ, làm tròn, chiết khấu thêm lấy ở ĐẦU; dòng hàng lấy `dòng ?? đầu`; dòng thuế lấy dự án ở đầu và chiều ở dòng thuế; dòng Nợ chiết khấu theo hàng chỉ lấy dự án ở dòng; phiếu kế toán lấy ở dòng; phiếu thanh toán lấy ở đầu, khoản trừ và thuế lấy ở dòng. Phiếu kế toán đảo (`makeReverse`) chép cả ô chiều.
4. **Bốn chỗ ở đường ghi sổ** (thứ tự mười bước giữ nguyên): bước 2 `addDimensionOffsetEntries` (`make_acc_dimensions_offsetting_entry`, ERPNext làm cho MỌI dòng và đổi chiều tiền tệ giao dịch cũng đảo, ERPNext để nguyên số giao dịch của dòng gốc), bước 5a `distributeByCostCenterAllocation` (bỏ qua phiếu kết chuyển; dòng của tài khoản làm tròn dồn nguyên về trung tâm đầu của bản phân bổ, không chia; mỗi phần là số tiền nhân phần trăm CỘNG DỒN rồi trừ các phần trước nên tổng đúng bằng dòng gốc, `split_gl_entry_by_cost_center_allocation`), bước 9 `validateRequiredDimensions` (`validate_allowed_dimensions` của bộ lọc: bắt buộc / cho phép / hạn chế theo cặp (cột, tài khoản), bộ lọc đã tắt không tính; rồi `validate_dimensions_for_pl_and_bs`: chiều bắt buộc cho thu nhập, chi phí hoặc bảng cân đối đòi giá trị) và dòng làm tròn do đường ghi sổ tự thêm (`update_accounting_dimensions`: lấy chiều ở đầu chứng từ, hoặc mặc định của chiều nếu bắt buộc theo loại tài khoản). `mandatory_for_pl/bs` KHÔNG kiểm khi ghi lại sổ (`fromRepost`, `post(..., { fromRepost: true })` ở `repost()`).
5. **Bộ lọc chiều** (`accountingDimensionFilter`): `fieldname` do luật gán (`costCenter`, `project` hoặc `dimension<chỗ>`), một tài khoản chỉ nằm ở một bộ lọc của cùng chiều (`..._FILTER_ACCOUNT_USED`), tắt `applyRestrictionOnValues` thì xoá bảng giá trị. Đọc bằng `readFilterMap` (ba câu lệnh dù có bao nhiêu bộ lọc); `build_map` giữ hàng đầu tiên của mỗi cặp.
6. **Phân bổ trung tâm chi phí** (`costCenterAllocation`, số `PBBP-{#####}` không đặt lại, một công ty nên không cột `company`): `checkAllocation` làm đủ `validate` của ERPNext, chạy lúc LƯU và lúc DUYỆT (bản khác có thể được duyệt giữa chừng): mỗi tỷ lệ > 0, tổng đúng 100 (đổi sang số nguyên 1e9), `valid_from` phải SAU ngày bút toán cuối của trung tâm chính (`ACCOUNTING_CCA_VALID_FROM`, lỗi chứ không phải cảnh báo), không trùng (trung tâm chính, ngày) với bản đã duyệt, trung tâm không phải nhóm và không ngừng dùng, trung tâm chính không nằm trong danh sách và không là phần nhận của bản đã duyệt khác, phần nhận không là trung tâm chính của bản đã duyệt khác. Cảnh báo (không chặn) `FUTURE_ALLOCATION` khi có bản duyệt muộn hơn của cùng trung tâm. Bản có hiệu lực là bản ĐÃ DUYỆT có `valid_from` lớn nhất không sau ngày ghi sổ, hai câu lệnh dù chứng từ có bao nhiêu dòng. **Huỷ bản phân bổ** (quyết định 7): ERPNext không có hook huỷ, chỉ lọc `docstatus = 1` khi tìm bản có hiệu lực, nên huỷ chỉ làm bút toán MỚI thôi chia; bút toán đã chia giữ nguyên. Đọc từ mã nguồn trong container `erpnext-dev-bench-1` (`cost_center_allocation.py`, `general_ledger.py`), không thử trên dữ liệu.
7. **Dự án** (`project`, số `DA00001`): `name` là `project_name`; trạng thái, ngày dự kiến, khách hàng, trung tâm chi phí, ghi chú. Không có phân hệ dự án (công việc, chấm công, giá thành). Ngày bắt đầu sau ngày kết thúc: `ACCOUNTING_PROJECT_DATES`.
8. **Cài đặt**: `enableAccountingDimensions` (ERPNext chỉ dùng để hiện ô trên biểu mẫu: máy chủ vẫn ghi chiều khi tắt, `GET /api/accounting/dimensions` trả cờ cho màn hình) và `disableIncludeDimensions`.
9. **Báo cáo** (chỉ máy chủ): Sổ cái, Sổ chi tiết đối tượng, Bảng cân đối số phát sinh (cả phần đọc số dư đóng sổ), Tuổi nợ và Bảng kê thuế nhận `projects` và `dimension1..5` (danh sách id, chọn nhiều) và chỉ giữ dòng có cột nằm trong danh sách. Sổ cái có `includeDimensions` (mặc định bật, tắt khi `disableIncludeDimensions`): mỗi dòng trả `project` và `dimensions[5]`; hàng gộp theo chứng từ không có hai khoá này.
10. **Công cụ hoá đơn đầu kỳ** nhận `project` và `dimension1..5` ở đầu yêu cầu và ở từng dòng (dòng thắng), chép vào hoá đơn và dòng hàng.
11. **Lệch ERPNext có chủ ý (B11)**: (a) năm chỗ cố định thay cho cột sinh lúc chạy; (b) `includeDimensions` chỉ thêm hai khoá vào dòng chưa gộp, không thêm vào khoá gộp theo chứng từ (đổi khoá gộp làm hỏng con trỏ phân trang); (c) ô chiều ở dòng chứng từ chưa kiểm là bản ghi của danh mục; (d) số giao dịch của dòng bù đảo theo (ERPNext để nguyên, sai khi có tiền tệ giao dịch).
12. **Việc của U11-B11** (giao diện): trang Chiều kế toán, Bộ lọc chiều, Phân bổ trung tâm chi phí, Dự án; ô chiều và dự án trên đầu và dòng của hoá đơn, phiếu thanh toán, phiếu kế toán theo `GET /api/accounting/dimensions` (hiện ô theo `enabled` và `active`, điền sẵn `defaultDimension`); bộ lọc chiều và cột chiều ở báo cáo; cảnh báo `FUTURE_ALLOCATION` (chưa có route trả; `allocationWarnings` ở `cost-center-allocation.ts` là hàm sẵn); đưa bốn danh mục vào menu của module Kế toán.
