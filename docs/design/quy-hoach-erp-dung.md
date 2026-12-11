# Kế hoạch dựng và nghiệm thu: điều hướng ERP bám ERPNext và MISA

Ngày 2026-12-10. Chủ duyệt bản quy hoạch [quy-hoach-erp.md](quy-hoach-erp.md) (commit 4e23ef77) và mockup
`storage/ui-workflow/quy-hoach-erp/`: "oki lên plan rồi làm đi, nhớ nghiệm thu". Tài liệu này chỉ nói dựng thế nào và
nghiệm thu ra sao. Cột của từng phân hệ, luật L1 đến L10 và lý do nằm trong bản quy hoạch.

## Giữ nguyên

- Không đổi route id, `path`, `authz`, id quyền trang. Chỉ đổi chỗ trang hiện trong menu. Quyền vai trò không đổi.
- Không mất trang nào: trang không có dòng riêng trong cột vẫn tới được qua Tổng quan của phân hệ (lối vào đủ mọi trang),
  trang Tất cả báo cáo và Ctrl K.
- Giữ những gì đang chạy tốt của đợt 10 phân hệ: bảng con khi rê (mở trong 50 ms), trang chủ phân hệ có sơ đồ quy trình,
  tấm trượt trên điện thoại, màu từng phân hệ, nhóm gập.

## Ngoại lệ AGENTS.md do chủ ra lệnh

AGENTS.md ghi mọi màn quản trị nằm trong System settings. Chủ đã chốt thiết lập của phân hệ nào nằm trong phân hệ đó.
Cách làm: trang thiết lập vẫn khai báo bằng `defineSystemSettingsRoutes()` dưới `/settings`, giữ quyền trang; chỉ thêm
lối vào trong nhóm Thiết lập của phân hệ, và khi mở từ đó thì thanh và cột là của phân hệ. Ghi ngoại lệ này vào
`.agents/rules/shell.md`.

## Mảng A: menu phân hệ (phiên `dung-menu`)

Tệp chính: `client/lib/module-map.ts`, `client/lib/navigation-transform.ts`, `client/layouts/module-navigation.ts`,
`client/layouts/app-layout.tsx`, `client/layouts/components/module-rail.tsx`, `client/components/module-flyout.tsx`,
`client/hooks/use-module-flyout.ts`, `client/pages/subsystem-home/`, `client/locales/module-map/`, test điều hướng.

1. **Năm phân hệ** theo thứ tự Kế toán, Mua hàng, Bán hàng, Kho, Tài sản. Bỏ các phân hệ Quỹ và ngân hàng, Thuế, Ngân
   sách, Báo cáo, Danh mục khỏi thanh. Trang chủ cũ của chúng (fundsHome, taxHome, budgetingHome, catalogsHome) không còn
   trong menu; route giữ nguyên, nếu mở thẳng thì chuyển về Tổng quan Kế toán. reportsHome thành trang **Tất cả báo cáo**.
2. **Khuôn cột mới** trong `MODULE_MAP`: mục phẳng (không tiêu đề), nhóm gập có vạch con bên trong (ví dụ "Danh mục",
   "Cuối kỳ", "Công cụ sửa sổ"), nhóm Báo cáo có dòng cuối "Tất cả báo cáo". Một nhóm chỉ còn một trang thì đứng phẳng.
3. **Ánh xạ trang** theo bảng ở mục "Ánh xạ" dưới đây. Mỗi trang có đúng một phân hệ chủ, có thể có thêm lối vào ở phân
   hệ khác. Test kiểm: mọi trang có menu xuất hiện ở ít nhất một chỗ; mỗi trang đúng một chủ.
4. **Tô sáng nơi mở** (L4): bấm một mục ở phân hệ nào thì thanh, cột, breadcrumb là của phân hệ đó, kể cả khi trang thuộc
   chủ khác (Hoá đơn bán mở từ Kế toán vẫn ở Kế toán). Mở từ Ctrl K, thông báo, liên kết trong chứng từ, hoặc tải lại
   trang mà không có dấu vết thì về phân hệ chủ. Không đổi URL để làm việc này.
5. **Trang thiết lập trong phân hệ**: các trang dưới `/settings` có trong bảng ánh xạ thì khi mở từ phân hệ (hoặc mở
   thẳng) hiện thanh và cột của phân hệ đó, không hiện cột Cài đặt.
6. **Lối vào lọc sẵn**: Thu nợ (Thu, chi tiền lọc phiếu thu khách hàng), Trả lại hàng bán (Hoá đơn bán lọc hoá đơn trả
   lại), Trả lại hàng mua (Hoá đơn mua lọc hoá đơn trả lại). Mở danh sách với bộ lọc sẵn qua URL, mục đó sáng trong cột.
   Dữ liệu chưa có loại "trả lại" thì không hiện mục, ghi lại để báo.
7. **Nhóm nhớ trạng thái** (L9) theo người, trên máy đó; trang đang xem luôn mở nhóm chứa nó.
8. **Bảng con khi rê** chỉ bật cho phân hệ khác phân hệ đang đứng, khớp từng mục với cột. Cài đặt vẫn có bảng con khi
   đang ở phân hệ.
9. **Tổng quan phân hệ**: Kế toán, Mua hàng, Bán hàng, Kho, Tài sản đều có trang chủ với sơ đồ quy trình đã có thật và
   khối "Mọi lối vào" liệt kê đủ nhóm và trang của phân hệ (như màn 6 của mockup). Đã bỏ 2026-12-11: chủ chê Tổng quan
   nhồi mọi thứ, xem L2 trong quy-hoach-erp.md.
10. **Tất cả báo cáo**: một trang, ô tìm, nhóm theo loại; vào từ "Tất cả báo cáo" của phân hệ nào thì lọc sẵn loại báo cáo
    của phân hệ đó. Báo cáo không có dòng trong cột phải có ở trang này. Công ty theo Thông tư 99 không thấy mẫu Thông tư
    133 và ngược lại, như hiện nay. Đánh dấu yêu thích không làm ở đợt này.
11. Chữ tiếng Việt theo `.agents/rules/i18n-vi.md`, đủ en-US và zh-CN.

## Mảng B: Cài đặt hệ thống (phiên `dung-cai-dat`)

Tệp chính: `client/pages/settings/shell-routes.ts`, `parent` và tiêu đề trong các tệp `routes.ts` của trang cài đặt,
`client/pages/settings/settings-home.tsx`, locale của cài đặt. KHÔNG sửa các tệp của mảng A.

1. Bốn nhóm theo L6, bằng `defineSettingsCategories` và `parent`: **Công ty và con người** (Công ty, Tổ chức, Người dùng,
   Vai trò); **Dùng chung** (Quy trình duyệt, Tác vụ định kỳ, Đánh số chứng từ, Mẫu in, Thông báo, Nhập và xuất Excel,
   Nhật ký, Thiết lập hệ thống); **Thiết lập theo phân hệ** (Kế toán, Mua hàng, Bán hàng, Kho; lối tắt như trang ERPNext
   Settings); **Kỹ thuật**, gập, để cuối (Agent, Dịch vụ mô hình, Runner, Skill, Mức sử dụng, Xác thực, API key, Việc
   nền, Lưu trữ tệp, Cơ sở dữ liệu, Plugin). Không nhóm nào chỉ một mục.
2. "Cài đặt chung" tách theo nghĩa: tab Hệ thống thành **Thiết lập hệ thống** trong Dùng chung; các tab Bán hàng, Mua
   hàng, Kho chỉ hiện ở Thiết lập theo phân hệ (và trong cột phân hệ, mảng A). Nếu không tách được mà không đổi route id
   thì giữ một module, đặt tên và tab sao cho người dùng thấy đúng, rồi ghi lý do.
3. Đầu thư, Tiêu đề in, Điều khoản và điều kiện hiện dưới Mẫu in; Ngôn ngữ, Quốc gia dưới Thiết lập hệ thống. Các trang
   này là route `accounting*`; mảng A đưa chúng vào vùng Cài đặt qua bảng ánh xạ (`settings`), mảng B chỉ cần biết tên
   route của Mẫu in và Thiết lập hệ thống để A đặt cạnh.
4. Thẻ trang chủ Cài đặt theo đúng bốn nhóm.
5. Plugin nào không chuyển nhóm được bằng `parent` hay `defineSettingsCategories` thì ghi rõ và nêu cách xử lý (theo
   `.agents/skills/nocobase-app-development/references/settings-navigation.md`).

## Ánh xạ trang

Tên route bỏ tiền tố `accounting` viết là `~`. "Phẳng" là mục phẳng; "nhóm: X | vạch: Y" là nhóm gập X, sau vạch con Y.
Trang nào trong code chưa có ở đây thì đặt theo nghĩa vào nhóm gần nhất và báo lại.

Kế toán (chủ, trang chủ `accounting`):

- Phẳng: `~Accounts`, `salesInvoices` (chủ Bán hàng), `purchaseInvoices` (chủ Mua hàng), `~PaymentEntries`,
  `~JournalEntries`.
- Ngân hàng: `~BankTransactions`, `~BankStatements`, `~BankReconciliation`, `~BankClearance`, `~PaymentRequests`,
  `~BankGuarantees`, `~BankReconciliationStatement` | vạch Danh mục: `~BankAccounts`, `~Banks`, `~BankTransactionRules`,
  `~BankAccountTypes`, `~BankAccountSubtypes`, `~BankAccountBalances`.
- Thuế: `~VatReturn`, `~TaxStatement` | vạch Danh mục: `~SalesTaxTemplates`, `~PurchaseTaxTemplates`,
  `~ItemTaxTemplates`, `~TaxCategories`, `~TaxRules`.
- Tổng hợp: `~Reconciliation`, `~UnreconcilePayments`, `~AutoReconciliations`, `~AutoRepeats` | vạch Cuối kỳ:
  `~ProcessDeferred`, `~Revaluations`, `~PeriodClosings`, `accountingClosing` (trang cài đặt Khoá sổ).
- Ngân sách: `~Budgets`, `~CostCenterAllocations`, `~BudgetVariance`.
- Báo cáo (trong cột): B01, B02, B03 của chế độ công ty (`~Tt99B01..03` hoặc mẫu Thông tư 133 tương ứng), `~FinancialNotes`,
  `~DayBook`, `~GeneralLedger`, `~TrialBalance`, rồi "Tất cả báo cáo". Chỉ trên trang Tất cả báo cáo: `~BalanceSheet`,
  `~ProfitAndLoss`, `~CashFlow`, `~Ratios`, `~ReportRuns`, các mẫu không lợi nhuận và giữa niên độ, `~AuditBooks`,
  `~PartyLedger`, `~PartySummary`, `~GrossNet`, `~Profitability`, `~DimensionBalance`.
- Thiết lập: `accountingSettings` (gọi là "Thiết lập kế toán", mở tab đầu; các tab Công ty, Thiết lập, Tỷ giá, Nạp hệ
  thống tài khoản, Email báo cáo), `~OpeningInvoices` (gọi là "Số dư ban đầu") | vạch Danh mục: `~FiscalYears`,
  `~AccountingPeriods`, `~CostCenters`, `~Projects`, `~AccountingDimensions`, `~AccountingDimensionFilters`,
  `~AccountCategories`, `~FinanceBooks`, `~JournalEntryTemplates`, `~ModeOfPayments`, `~PaymentTerms`,
  `~PaymentTermsTemplates`, `~Currencies`, `~CurrencyExchanges`, `~FinancialReportTemplates` | vạch Công cụ sửa sổ:
  `~RepostAccountingLedgers`, `~RepostPaymentLedgers`, `~LedgerMerges`, `accountingSubmissionQueue`.

Mua hàng (trang chủ `purchasing`):

- Phẳng: `purchasingSuppliers`, `purchaseInvoices`, Trả lại hàng mua (lọc sẵn).
- Mặt hàng: lối vào `stockItems` (chủ Kho), `stockItemGroups`.
- Báo cáo: `~AgingPayable`, sổ chi tiết và tổng hợp công nợ phải trả (`~PartyLedger`, `~PartySummary` lọc nhà cung cấp,
  nếu trang nhận bộ lọc qua URL), Tất cả báo cáo.
- Thiết lập: `generalBuyingSettings` | vạch Danh mục: `purchasingSupplierGroups`.

Bán hàng (trang chủ `sales`):

- Phẳng: `salesCustomers`, `salesInvoices`, Trả lại hàng bán (lọc sẵn), Thu nợ (lọc sẵn), `~Dunnings`.
- Mặt hàng: `salesItems`, `salesPriceLists`. (`salesItemGroups` thành lối vào; nếu `salesItems` và `stockItems` là hai route
  cùng một màn thì giữ cả hai như hiện nay.)
- Thuê bao: `~Subscriptions`, `~ProcessSubscriptions`, `~SubscriptionPlans`.
- Báo cáo: `~AgingReceivable`, sổ chi tiết và tổng hợp công nợ phải thu (như Mua hàng), Tất cả báo cáo.
- Thiết lập: `generalSellingSettings` | vạch Danh mục: `salesCustomerGroups`, `salesItemGroups`, `salesTerritories`,
  `salesMarketSegments`, `salesIndustryTypes`, `~DunningTypes`.

Kho (trang chủ `stock`):

- Phẳng: `stockItems`, `stockWarehouses`.
- Thiết lập: `generalStockSettings` | vạch Danh mục: `stockItemGroups`, `stockUoms`, `stockUomCategories`.

Tài sản (trang chủ `fixedAssetsHome`, đổi tên thành "Tài sản"):

- Phẳng: `~Assets`, `~AssetMovements`, `~AssetShifts`.
- Thay đổi giá trị: `~AssetValueAdjustments`, `~AssetCapitalizations`.
- Bảo trì: `~AssetMaintenances`, `~MaintenanceLogs`, `~AssetRepairs`, `~MaintenanceTeams`.
- Báo cáo: `~AssetRegister`, `~AssetDepreciationLedger`, `~AssetBalances`, Tất cả báo cáo.
- Thiết lập: `~AssetCategories`, `~Locations`, `~AssetShiftFactors`.

Vùng Cài đặt (mảng B dựng nhóm, mảng A đặt trang): `~LetterHeads`, `~PrintHeadings`, `~TermsAndConditions` cạnh
`printAdmin`; `~Languages`, `~Countries` cạnh Thiết lập hệ thống.

## Thứ tự

1. A và B chạy song song; mỗi bên chỉ sửa tệp của mình. Tệp locale chung (`client/locales/*.ts`) chỉ thêm khối của mình,
   sửa bằng Edit đúng chỗ, không ghi đè cả tệp.
2. Mỗi bên tự kiểm: test điều hướng liên quan, tsc và eslint trên tệp đã sửa (lần lượt, trong `flock
/tmp/erp2-heavy.lock`), xem trình duyệt ở 1440, 1024, 768, 390 bằng tài khoản thử. Commit qua chỉ mục tạm.
3. Tôi nghiệm thu chung (mục dưới) trên bản dev sau khi cả hai xong, rồi build ảnh và đưa lên staging, chạy smoke, nghiệm
   thu lại trên staging.

## Nghiệm thu

Làm trên trình duyệt thật, mỗi bước ghi đã bấm gì, thấy gì, có ảnh. Ở 1440, 1024, 768 và 390, sáng và tối.

1. Thanh: đúng 5 phân hệ theo thứ tự; Tìm kiếm, Hộp thư, Trang chủ ở trên; Cài đặt ở cuối.
2. Mỗi phân hệ: vừa mở, cột đúng như mục 5 của bản quy hoạch, số dòng đúng (12, 7, 10, 4, 8), không quá 13.
3. Đếm bấm mục 6 của bản quy hoạch: từng dòng đúng số đã ghi.
4. Lối vào nhiều chỗ: Hoá đơn bán mở từ Kế toán thì Kế toán sáng; từ Bán hàng thì Bán hàng sáng; tải lại trang thì về
   chủ; mở từ Ctrl K thì về chủ.
5. Thiết lập trong phân hệ: Thiết lập bán hàng, Thiết lập kế toán, Khoá sổ mở ra vẫn ở cột phân hệ; URL vẫn `/settings/...`.
6. Lối vào lọc sẵn: Thu nợ, Trả lại hàng bán, Trả lại hàng mua mở đúng danh sách đã lọc, mục sáng đúng.
7. Không mất trang: mọi trang của bảng ánh xạ mở được từ menu, Tổng quan phân hệ hoặc Tất cả báo cáo; Ctrl K tìm được.
8. Nhóm nhớ trạng thái sau khi chuyển phân hệ và tải lại.
9. Bảng con: rê phân hệ khác thì hiện, khớp cột; rê phân hệ đang đứng thì không hiện.
10. Cài đặt hệ thống: bốn nhóm, không nhóm một mục, Kỹ thuật gập cuối; Thiết lập theo phân hệ mở đúng trang.
11. Quyền: tài khoản chỉ có quyền Bán hàng chỉ thấy phân hệ Bán hàng, không nhóm rỗng.
12. Điện thoại và máy tính bảng: tấm trượt có hàng 5 phân hệ, cột phân hệ đang đứng ở dưới; máy tính bảng chạm biểu
    tượng mở cột.
13. Không lỗi console, không lỗi mạng 5xx; rê và mở nhóm dưới 100 ms.
