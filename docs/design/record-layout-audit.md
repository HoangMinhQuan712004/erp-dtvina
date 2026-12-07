# Soát toàn bộ màn hình theo luật record-layout (máy chấm + xem ảnh)

- Ngày chạy: 2026-12-06. Staging: https://erpc.superbai.io/main. Image đang chạy: superbai/erp:1871f74e erp-staging-app-1; postgres:17-alpine erp-staging-db-1; redis:7-alpine erp-staging-redis-1. Image deploy đang dựng lại ngay trong lúc chạy; số đo là của bản staging lúc chạy, không phải của commit mới nhất.
- Số màn: 258 màn đo được (137 danh sách, 121 bản ghi), 13 loại không có bản ghi nào và không tạo được bản nháp (xem cuối tệp). Kết quả máy: `storage/ui-workflow/ui-audit/full-2026-12-06/report.md` (bề rộng 1780, 1440, 768, 390; sáng, tối ở màn đánh dấu `dark`), `full-2026-12-06-d480/report.md` (ngăn 480 ở 1440).
- Tổng lỗi (đã gộp theo màn, luật, phép đo, phần tử; một lỗi gộp mọi bề rộng): đợt 4: 25, đợt 5: 122, đợt 6: 282, đợt 2: 8, Khác: 81. Trong đó 22 nhóm lỗi lặp do thành phần chung, nằm ở mục "Thành phần chung" và không lặp lại ở từng màn.
- Mỗi lỗi ghi "máy đo" (phép đo của `scripts/ui-audit/`) hay "xem ảnh" (tôi xem ảnh). "nghi" là máy tự đánh dấu chưa chắc. Ảnh: đường dẫn tương đối từ gốc repo; mỗi lỗi dẫn 1 đến 2 ảnh.
- Phạm vi xem ảnh: ảnh của máy chỉ được lưu cho màn có lỗi, và tôi chỉ xem một số ảnh mẫu (mục "Lỗi chỉ thấy khi xem ảnh"), không xem hết 258 màn. Nên phần "xem ảnh" chưa đầy đủ; các luật chỉ xem ảnh mới chấm (2–4, 7–9, 11–15, 19, khoảng trắng chết, khối thừa, thứ bậc chữ, soạn khác xem) còn thiếu ở phần lớn màn.

## Thành phần chung

Lỗi lặp ở từ 3 màn trở lên do cùng một phần tử `data-slot`. Sửa một chỗ ở tệp thành phần là hết ở mọi màn bị ảnh hưởng. Tên tệp tìm bằng grep `data-slot`, có thể là tệp dùng chung hoặc tệp bọc; người sửa kiểm lại.

### Vùng chạm ≥ 44px (luật máy tính bảng), phép đo `touch`, phần tử `saved-views`

- Tệp thành phần: client/components/list-toolbar/saved-views.tsx
- Màn bị ảnh hưởng (53): `list:accounting-accounting-dimension-filters`, `list:accounting-accounting-periods`, `list:accounting-asset-capitalizations`, `list:accounting-asset-maintenances`, `list:accounting-asset-movements`, `list:accounting-asset-repairs`, `list:accounting-asset-shift-factors`, `list:accounting-asset-shifts`, `list:accounting-asset-value-adjustments`, `list:accounting-assets`, `list:accounting-auto-reconciliations`, `list:accounting-auto-repeats`, `list:accounting-bank-account-balances`, `list:accounting-bank-account-subtypes`, `list:accounting-bank-account-types`, `list:accounting-bank-accounts`, `list:accounting-bank-guarantees`, `list:accounting-bank-transaction-rules`, `list:accounting-bank-transactions`, `list:accounting-budgets`, `list:accounting-cost-center-allocations`, `list:accounting-countries`, `list:accounting-dunning-types`, `list:accounting-dunnings`, `list:accounting-exchange-rate-revaluations`, `list:accounting-finance-books`, `list:accounting-journal-entries`, `list:accounting-journal-entry-templates`, `list:accounting-ledger-merges`, `list:accounting-letter-heads`, `list:accounting-maintenance-logs`, `list:accounting-maintenance-teams`, `list:accounting-payment-entries`, `list:accounting-payment-requests`, `list:accounting-period-closings`, `list:accounting-print-headings`, `list:accounting-process-deferred`, `list:accounting-process-subscriptions`, `list:accounting-repost-accounting-ledgers`, `list:accounting-repost-payment-ledgers` và 13 màn khác
- [máy đo] bề rộng 768. Ví dụ: Vùng chạm 32×44px, dưới 44px. Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-accounting-dimension-filters/view-ch-nh-768-light-touch.png`

### Luật 24 (không thẻ gập ở thân), phép đo `folds`, phần tử `record-summary-fold`

- Tệp thành phần: client/components/record-page/record-side.tsx
- Màn bị ảnh hưởng (46): `rec:account:view`, `rec:accountCategory:view`, `rec:accountingDimension:view`, `rec:accountingPeriod:view`, `rec:assetCategory:view`, `rec:assetShiftFactor:view`, `rec:bank:view`, `rec:bankAccount:view`, `rec:bankAccountBalance:view`, `rec:bankAccountSubtype:view`, `rec:bankAccountType:view`, `rec:costCenter:view`, `rec:currency:view`, `rec:currencyExchange:view`, `rec:customer:view`, `rec:customerGroup:view`, `rec:dunningType:view`, `rec:financeBook:view`, `rec:financialReportTemplate:view`, `rec:fiscalYear:view`, `rec:industryType:view`, `rec:item:view`, `rec:itemGroup:view`, `rec:itemTaxTemplate:view`, `rec:journalEntryTemplate:view`, `rec:language:view`, `rec:letterHead:view`, `rec:location:view`, `rec:maintenanceTeam:view`, `rec:marketSegment:view`, `rec:modeOfPayment:view`, `rec:paymentTerm:view`, `rec:paymentTermsTemplate:view`, `rec:priceList:view`, `rec:printHeading:view`, `rec:project:view`, `rec:purchaseTaxesAndChargesTemplate:view`, `rec:salesTaxesAndChargesTemplate:view`, `rec:supplier:view`, `rec:supplierGroup:view` và 6 màn khác
- [máy đo] bề rộng 390, 768, 1440. Ví dụ: Thẻ gập trong thân màn hình. Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-customer-view/view-th-ng-tin-390-dark-folds.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-customer-view/view-th-ng-tin-768-light-folds.png`

### Luật 25 (tệp, bình luận, nhật ký là tab), phép đo `tabs`, phần tử `tabs-trigger`

- Tệp thành phần: client/components/ui/tabs.tsx
- Màn bị ảnh hưởng (46): `rec:accountCategory:edit`, `rec:accountCategory:view`, `rec:assetShiftFactor:edit`, `rec:assetShiftFactor:view`, `rec:bank:edit`, `rec:bank:view`, `rec:bankAccountSubtype:edit`, `rec:bankAccountSubtype:view`, `rec:bankAccountType:edit`, `rec:bankAccountType:view`, `rec:costCenter:edit`, `rec:costCenter:view`, `rec:currency:view`, `rec:currencyExchange:edit`, `rec:currencyExchange:view`, `rec:customerGroup:edit`, `rec:customerGroup:view`, `rec:financeBook:edit`, `rec:financeBook:view`, `rec:fiscalYear:view`, `rec:industryType:edit`, `rec:industryType:view`, `rec:itemGroup:edit`, `rec:itemGroup:view`, `rec:language:edit`, `rec:language:view`, `rec:location:edit`, `rec:location:view`, `rec:marketSegment:edit`, `rec:marketSegment:view`, `rec:modeOfPayment:edit`, `rec:modeOfPayment:view`, `rec:printHeading:edit`, `rec:printHeading:view`, `rec:supplierGroup:edit`, `rec:supplierGroup:view`, `rec:taxCategory:edit`, `rec:taxCategory:view`, `rec:territory:edit`, `rec:territory:view` và 6 màn khác
- [máy đo] bề rộng 390, 1440. Ví dụ: Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0). Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-accountcategory-edit/edit-th-ng-tin-1440-light-tabs.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-accountcategory-edit/edit-th-ng-tin-390-light-tabs.png`

### Luật 24 (không thẻ gập ở thân), phép đo `folds`, phần tử `doc-fold`

- Tệp thành phần: client/components/document-form/doc-fold.tsx
- Màn bị ảnh hưởng (21): `rec:account:edit`, `rec:bankAccount:edit`, `rec:bankAccount:view`, `rec:currency:view`, `rec:customer:edit`, `rec:customerGroup:edit`, `rec:dunning:draft`, `rec:item:edit`, `rec:item:view`, `rec:itemGroup:edit`, `rec:journalEntry:approved`, `rec:journalEntry:draft`, `rec:language:edit`, `rec:modeOfPayment:edit`, `rec:modeOfPayment:view`, `rec:paymentEntry:approved`, `rec:paymentTerm:edit`, `rec:paymentTerm:view`, `rec:supplier:edit`, `rec:supplierGroup:edit`, `rec:warehouse:edit`
- [máy đo] bề rộng 390, 768, 1440, 1780. Ví dụ: Thẻ gập trong thân màn hình. Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-customer-edit/edit-th-ng-tin-1440-dark-folds.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-customer-edit/edit-th-ng-tin-390-dark-folds.png`

### Luật 20 (cỡ chữ trong thang), phép đo `font`, phần tử `empty-title`

- Tệp thành phần: client/components/ui/empty.tsx
- Màn bị ảnh hưởng (18): `list:accounting-accounting-dimension-filters`, `list:accounting-accounting-dimensions`, `list:accounting-asset-maintenances`, `list:accounting-auto-repeats`, `list:accounting-bank-transaction-rules`, `list:accounting-reports-asset-depreciation-ledger`, `list:accounting-reports-asset-register`, `list:accounting-reports-audit-books`, `list:accounting-reports-budget-variance`, `list:accounting-reports-report-runs`, `list:accounting-subscription-plans`, `list:accounting-subscriptions`, `list:accounting-tax-rules`, `list:inbox-tab-todo`, `list:settings-database-explorer`, `list:settings-numbering`, `list:todos`, `rec:processDeferredAccounting:approved`
- [máy đo] bề rộng 390, 768, 1440, 1780. Ví dụ: Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (empty-title/div). Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/17px-empty-title-div.png`

### Luật 27 (không cột trống), phép đo `emptyColumn`, phần tử `document-totals-slot`

- Tệp thành phần: client/components/document-form/document-form.tsx
- Màn bị ảnh hưởng (14): `rec:asset:approved`, `rec:assetMovement:approved`, `rec:costCenterAllocation:draft`, `rec:dunning:draft`, `rec:exchangeRateRevaluation:draft`, `rec:journalEntry:approved`, `rec:journalEntry:draft`, `rec:paymentEntry:approved`, `rec:processDeferredAccounting:approved`, `rec:processDeferredAccounting:draft`, `rec:processSubscription:approved`, `rec:processSubscription:draft`, `rec:repostAccountingLedger:draft`, `rec:repostPaymentLedger:draft`
- [máy đo] bề rộng 1440, 1780. Ví dụ: Cột phải chỉ có 2 khối, dưới trống 64% chiều cao (luật 27: trên 60%). Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-journalentry-approved/view-chi-ti-t-1440-dark-emptycolumn.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-journalentry-approved/view-chi-ti-t-1780-light-emptycolumn.png`

### Vùng chạm ≥ 44px (luật máy tính bảng), phép đo `touch`, phần tử `record-link`

- Tệp thành phần: client/components/document-list.tsx, client/components/record-link.tsx, client/pages/settings/organization/overview/unit-log.tsx
- Màn bị ảnh hưởng (13): `list:accounting-asset-movements`, `list:accounting-countries`, `list:accounting-journal-entries`, `list:accounting-payment-entries`, `list:accounting-process-deferred`, `list:accounting-process-subscriptions`, `list:accounting-unreconcile-payments`, `list:purchasing-suppliers`, `list:sales-customers`, `list:sales-items`, `list:sales-sales-invoices`, `list:stock-items`, `rec:assetMovement:approved`
- [máy đo] bề rộng 390, 768. Ví dụ: Vùng chạm 123×43px, dưới 44px. Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-asset-movements/view-ch-nh-768-light-touch.png`

### Vùng chạm ≥ 44px (luật máy tính bảng), phép đo `touch`, phần tử `record-header`

- Tệp thành phần: client/components/record-page/record-page.tsx
- Màn bị ảnh hưởng (11): `rec:currency:view`, `rec:currencyExchange:edit`, `rec:currencyExchange:view`, `rec:industryType:edit`, `rec:industryType:view`, `rec:location:edit`, `rec:location:view`, `rec:project:edit`, `rec:project:view`, `rec:warehouse:edit`, `rec:warehouse:view`
- [máy đo] bề rộng 390. Ví dụ: Vùng chạm 39×44px, dưới 44px. Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-currency-view/view-th-ng-tin-390-light-touch.png`

### Luật 20 (cỡ chữ trong thang), phép đo `font`, phần tử `divflex`

- Tệp thành phần: (chưa tìm thấy tệp)
- Màn bị ảnh hưởng (9): `list:accounting-reports-balance-sheet`, `list:accounting-reports-cash-flow`, `list:accounting-reports-gross-net`, `list:accounting-reports-profit-and-loss`, `list:inbox`, `list:inbox-tab-todo`, `list:settings-capabilities`, `list:settings-organization`, `list:settings-permissions`
- [máy đo] bề rộng 390, 768, 1440, 1780. Ví dụ: Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (detail-header/h2). Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/17px-detail-header-h2.png`

### Luật 22 (không cắt chữ, cỡ hàng), phép đo `rowSize`, phần tử `table-row`

- Tệp thành phần: client/components/ui/table.tsx
- Màn bị ảnh hưởng (5): `list:accounting-reports-cash-flow`, `list:accounting-reports-tt99-b01`, `list:accounting-reports-tt99-b02`, `list:accounting-reports-tt99-b03`, `list:settings-notifications-types`
- [máy đo] bề rộng 768, 1440, 1780. Ví dụ: Hàng thấp nhất của bảng cao 36px mà không có chữ xuống dòng, luật 32px. Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-cash-flow/view-ch-nh-1440-light-rowsize.png`

### Vùng chạm ≥ 44px (luật máy tính bảng), phép đo `touch`, phần tử `voucher-link`

- Tệp thành phần: client/pages/accounting/asset-reports/shared.tsx, client/pages/accounting/audit/day-book-table.tsx, client/pages/accounting/audit/audit-page.tsx
- Màn bị ảnh hưởng (5): `list:accounting-reports-aging-payable`, `list:accounting-reports-aging-receivable`, `list:accounting-reports-general-ledger`, `list:accounting-reports-party-ledger`, `list:accounting-reports-tax-statement`
- [máy đo] bề rộng 390, 768. Ví dụ: Vùng chạm 125×20px, dưới 44px. Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-aging-payable/view-ch-nh-390-light-touch.png`

### Luật 22 (không cắt chữ, cỡ hàng), phép đo `clip`, phần tử `li`

- Tệp thành phần: client/components/list-detail/list-detail.tsx, client/pages/catalogs/lines-reading-table.tsx, client/pages/catalogs/lines-editor.tsx
- Màn bị ảnh hưởng (4): `list:accounting`, `list:purchasing`, `list:settings-capabilities`, `list:settings-database-explorer`
- [máy đo] bề rộng 390, 768, 1440, 1780. Ví dụ: Chỉ có title, không hiện khi chạm; dùng CutText (rộng 474px trong ô 434px): "Bút toán Nợ Có nhập tay: phiếu ngân hàng". Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting/view-ch-nh-1780-light-clip.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting/view-ch-nh-768-light-clip.png`

### Luật 20 (cỡ chữ trong thang), phép đo `font`, phần tử `stat-tile`

- Tệp thành phần: client/components/stat-tile.tsx
- Màn bị ảnh hưởng (4): `list:accounting`, `list:purchasing`, `list:sales`, `list:stock`
- [máy đo] bề rộng 390, 768, 1440, 1780. Ví dụ: Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (stat-tile/span). Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/24px-stat-tile-span.png`

### Luật 24 (không thẻ gập ở thân), phép đo `folds`, phần tử `collapsible`

- Tệp thành phần: client/components/ui/collapsible.tsx
- Màn bị ảnh hưởng (4): `rec:accountingDimension:view`, `rec:customerGroup:edit`, `rec:customerGroup:view`, `rec:journalEntry:approved`
- [máy đo] bề rộng 390, 1440. Ví dụ: Thẻ gập trong thân màn hình. Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-accountingdimension-view/view-nh-t-k-20-1440-light-folds.png`

### Vùng chạm ≥ 44px (luật máy tính bảng), phép đo `touch`, phần tử `custom-reports`

- Tệp thành phần: client/components/accounting-report/custom-reports.tsx
- Màn bị ảnh hưởng (4): `list:accounting-reports-aging-receivable`, `list:accounting-reports-balance-sheet`, `list:accounting-reports-general-ledger`, `list:accounting-reports-trial-balance`
- [máy đo] bề rộng 768. Ví dụ: Vùng chạm 32×44px, dưới 44px. Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-aging-receivable/view-ch-nh-768-light-touch.png`

### Luật 20 (cỡ chữ trong thang), phép đo `font`, phần tử `doc-totals-head`

- Tệp thành phần: client/components/document-form/doc-totals.tsx
- Màn bị ảnh hưởng (3): `rec:journalEntry:approved`, `rec:journalEntry:draft`, `rec:paymentEntry:approved`
- [máy đo] bề rộng 390, 768, 1440, 1780. Ví dụ: Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-head/span). Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/24px-doc-totals-head-span.png`

### Luật 20 (cỡ chữ trong thang), phép đo `font`, phần tử `doc-totals-words`

- Tệp thành phần: client/components/document-form/doc-totals.tsx, client/pages/accounting/journal/form.tsx, client/pages/accounting/invoices/form.tsx
- Màn bị ảnh hưởng (3): `rec:journalEntry:approved`, `rec:journalEntry:draft`, `rec:paymentEntry:approved`
- [máy đo] bề rộng 390, 768, 1440, 1780. Ví dụ: Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-words/p). Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/12-5px-doc-totals-words-p.png`

### Luật 22 (không cắt chữ, cỡ hàng), phép đo `clip`, phần tử `record-link`

- Tệp thành phần: client/components/document-list.tsx, client/components/record-link.tsx, client/pages/settings/organization/overview/unit-log.tsx
- Màn bị ảnh hưởng (3): `list:accounting-bank-accounts`, `list:purchasing-suppliers`, `list:settings-organization`
- [máy đo] bề rộng 768, 1440, 1780. Ví dụ: "…" không có tooltip hiện đủ chữ (cao 72px trong ô 48px): "Công ty TNHH Samsung Electronics Việt Na". Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-purchasing-suppliers/view-ch-nh-1780-light-clip.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-purchasing-suppliers/view-ch-nh-768-light-clip.png`

### Luật 29 (không cắt dọc), phép đo `verticalCut`, phần tử `record-link`

- Tệp thành phần: client/components/document-list.tsx, client/components/record-link.tsx, client/pages/settings/organization/overview/unit-log.tsx
- Màn bị ảnh hưởng (3): `list:accounting-bank-accounts`, `list:purchasing-suppliers`, `list:settings-organization`
- [máy đo] bề rộng 768, 1440, 1780. Ví dụ: Hộp cắt chữ theo chiều dọc (nội dung cao 72px, hộp 48px). Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-purchasing-suppliers/view-ch-nh-1780-light-verticalcut.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-purchasing-suppliers/view-ch-nh-768-light-verticalcut.png`

### Luật 20 (cỡ chữ trong thang), phép đo `font`, phần tử `tt99-row`

- Tệp thành phần: client/pages/accounting/financial/tt99-view.tsx
- Màn bị ảnh hưởng (3): `list:accounting-reports-tt99-b01`, `list:accounting-reports-tt99-b02`, `list:accounting-reports-tt99-b03`
- [máy đo] bề rộng 390. Ví dụ: Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (tt99-row/span). Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/17px-tt99-row-span.png`

### Luật 35 (dải tab cuộn, mờ dần), phép đo `tabStrip`, phần tử `tabs-trigger`

- Tệp thành phần: client/components/ui/tabs.tsx
- Màn bị ảnh hưởng (3): `list:inbox`, `list:inbox-tab-todo`, `list:settings-accounting-company`
- [máy đo] bề rộng 390, 768. Ví dụ: Tab "Đã xử lý" bị cắt nửa ở mép phải mà không có lớp mờ (luật 35). Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-inbox-tab-todo/view-ch-nh-390-light-tabstrip.png`

### Vùng chạm ≥ 44px (luật máy tính bảng), phép đo `touch`, phần tử `toggle-group-item`

- Tệp thành phần: client/components/ui/toggle-group.tsx
- Màn bị ảnh hưởng (3): `rec:account:edit`, `rec:letterHead:edit`, `rec:project:edit`
- [máy đo] bề rộng 390. Ví dụ: Vùng chạm 37×44px, dưới 44px. Ảnh: `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-account-edit/edit-th-ng-tin-390-light-touch.png`

## Lỗi chỉ thấy khi xem ảnh

Ghi từ ảnh mẫu ở `storage/ui-workflow/ui-audit/full-2026-12-06/shots/`. Mỗi dòng: luật, bề rộng, mô tả có phần tử, ảnh.

- Đợt 4 · `rec:journalEntry:approved` · luật 1 và 10 [xem ảnh] · 1780 · Khối "Cân" xanh vẫn là thẻ có viền trong cột phải (`div[data-slot=document-totals-slot]`), luật cũ đã bị thay. · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-journalentry-approved/view-chi-ti-t-1780-light-folds.png`
- Đợt 4 · `rec:journalEntry:approved` · luật 36 [xem ảnh] · 390 · Nút "⋯" rơi xuống hàng dưới nút "X" trong đầu trang (`data-slot=record-header`). · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-journalentry-approved/view-chi-ti-t-390-dark-folds.png`
- Đợt 4 · `rec:journalEntry:approved` · luật 28 và 27 [xem ảnh] · 1780 · "Thông tin thêm" là nhãn-trên-giá-trị dưới bảng dòng, nửa dưới màn trống; "Diễn giải" in "5000000" chưa có dấu chấm nghìn. · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-journalentry-approved/view-chi-ti-t-1780-light-folds.png`
- Đợt 5 · `rec:asset:approved` · luật 28, 27, 1 [xem ảnh] · 1780 · Lưới nhãn-trên-giá-trị 2, 3, 4 cột lẫn lộn; cột phải gần như trống; đầu trang ghi "Đã duyệt" mà thân ghi "Đã huỷ bỏ" (hai trạng thái cho một việc); ô "Hoá đơn mua" xám như bị khoá không có ổ khoá (luật 32). · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-asset-approved/view-th-ng-tin-1780-light-emptycolumn.png`
- Đợt 6 · `rec:item:view` · luật 24, 7, 30 [xem ảnh] · 768 · Thẻ gập "Tóm tắt" ở đầu thân; "Có trong bảng giá 0" chỉ là số 0; giá trị "Nhóm hàng" và "Đơn vị tính" lệch hàng với ô bên cạnh; câu "1 ô để trống, dùng mặc định của công ty" khó hiểu. · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-item-view/view-th-ng-tin-768-light-folds.png`
- Đợt 6 · `rec:customer:view` · luật 24, 35, 36 [xem ảnh] · 390 nền tối · Thẻ gập "Tóm tắt" ở đầu thân; tab "Nhật ký" bị cắt nửa chữ; nút "⋯" dưới nút "X"; nút "Sửa" nằm trôi ở chân màn. · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-customer-view/view-th-ng-tin-390-dark-folds.png`

## Đợt 4: phiếu kế toán, chứng từ thanh toán, bút toán đầu kỳ

25 lỗi riêng biệt (7 liệt kê dưới đây, 18 thuộc Thành phần chung).

Lỗi đã biết từ phiên bảng dòng (`wave4-notes.md`):

- Chữ còn tiếng Anh, chưa có số luật riêng (luật i18n) [xem danh sách, đã biết] · 1440 · danh sách Phiếu kế toán: diễn giải sinh tự động còn tiếng Anh "Scrap Entry for asset TS-2026-00168". Dịch chuỗi sinh ở server qua khoá locale. Ảnh: chưa chụp riêng; xem danh sách `list:accounting-journal-entries`.
- Vùng chạm [máy đo, đã biết] · 768 · Journal entries `button[data-slot=saved-views]` 32×44 và `a[data-slot=record-link]` 129×43. Các dòng này trùng mục Vùng chạm ở dưới.
- Vùng chạm [đã biết, máy chưa thấy trong lượt này] · Ledger merges 768 `saved-views` 32×44; Trial balance 768 `custom-reports` 32×44 và `a[data-slot=account-link]` 80×16; Báo cáo thuế 390 `a[data-slot=voucher-link]` 119×20.

### `list:accounting-payment-entries`

Chế độ: view. Lỗi:

- Luật 22 [máy đo] · 768 · "…" không có tooltip hiện đủ chữ (cao 72px trong ô 48px): "Công ty TNHH Thương mại Tổng hợp Đại Phá" · `td[data-slot=table-cell] > span.line-clamp-2` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-payment-entries/view-ch-nh-768-light-clip.png`
- Luật 22 [máy đo] · 768 · "…" không có tooltip hiện đủ chữ (cao 72px trong ô 48px): "Công ty TNHH Thương mại và Dịch vụ Hoàng" · `td[data-slot=table-cell] > span.line-clamp-2` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-payment-entries/view-ch-nh-768-light-clip.png`
- Luật 29 [máy đo] · 768 · Hộp cắt chữ theo chiều dọc (nội dung cao 72px, hộp 48px) · `td[data-slot=table-cell] > span.line-clamp-2` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-payment-entries/view-ch-nh-768-light-verticalcut.png`

### `rec:paymentEntry:approved`

Chế độ: view. Lỗi:

- Luật 17 [máy đo, nghi] · 390, 768, 1440, 1780 · Số/ngày "06/12/2026" in 2 lần (nghi trùng): "06/12/2026" và "[e2e] REF-1, ngày 06/12/2026" · `dl[data-slot=doc-meta] > div.min-w-0 > dd.text-sm` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-paymententry-approved/view-chi-ti-t-1440-dark-printedtwice.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-paymententry-approved/view-chi-ti-t-390-dark-printedtwice.png`
- Luật 28 [máy đo, nghi] · 390, 768, 1440, 1780 · Chế độ xem trộn ô nhập cỡ đầy với chữ chỉ đọc trong một lưới (luật 28) · `textarea[data-slot=textarea]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-paymententry-approved/view-chi-ti-t-1440-dark-readviewinputs.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-paymententry-approved/view-chi-ti-t-390-dark-readviewinputs.png`

### `rec:journalEntry:approved`

Chế độ: view. Lỗi:

- Luật 28 [máy đo, nghi] · 390, 768, 1440, 1780 · Chế độ xem trộn ô nhập cỡ đầy với chữ chỉ đọc trong một lưới (luật 28) · `textarea[data-slot=textarea]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-journalentry-approved/view-chi-ti-t-1440-dark-readviewinputs.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-journalentry-approved/view-chi-ti-t-390-dark-readviewinputs.png`

### `rec:journalEntry:draft`

Chế độ: edit. Lỗi:

- Luật 32 [máy đo, nghi] · 390, 768, 1440, 1780 · Ô khoá hoặc chỉ đọc vẽ như ô nhập mà không có ổ khoá (luật 32) · `textarea[data-slot=textarea]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-journalentry-draft/edit-chi-ti-t-1440-dark-inputsurface.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-journalentry-draft/edit-chi-ti-t-390-dark-inputsurface.png`

## Đợt 5: chứng từ kế toán dùng khung doc-screen, danh sách và báo cáo kế toán

122 lỗi riêng biệt (37 liệt kê dưới đây, 85 thuộc Thành phần chung).

### `list:accounting-reports-general-ledger`

Chế độ: view. Lỗi:

- Luật 20 [máy đo] · 768, 1440, 1780 · Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (ledger-summary/dd) · `dl[data-slot=ledger-summary] > div.flex > dd.truncate` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/17px-ledger-summary-dd.png`
- Luật 22 [máy đo] · 1780 · Tên ở cột tên của bảng bị cắt, phải xuống dòng hoặc đủ chỗ (cao 72px trong ô 48px): "Hoá đơn mua mẫu 02: trả ngay bằng tiền m" · `span[data-slot=cut-text]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-general-ledger/view-ch-nh-1780-light-clip.png`
- Luật 22 [máy đo] · 1780 · Tên ở cột tên của bảng bị cắt, phải xuống dòng hoặc đủ chỗ (cao 72px trong ô 48px): "Phiếu chi mẫu 01: trả một phần hoá đơn m" · `span[data-slot=cut-text]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-general-ledger/view-ch-nh-1780-light-clip.png`
- Luật 22 [máy đo] · 768 · Tên ở cột tên của bảng bị cắt, phải xuống dòng hoặc đủ chỗ (cao 72px trong ô 48px): "Thuế GTGT được khấu trừ của hàng hóa, dị" · `span[data-slot=cut-text]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-general-ledger/view-ch-nh-768-light-clip.png`
- Luật 29 [máy đo] · 768, 1780 · Hộp cắt chữ theo chiều dọc (nội dung cao 72px, hộp 48px) · `span[data-slot=cut-text]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-general-ledger/view-ch-nh-1780-light-verticalcut.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-general-ledger/view-ch-nh-768-light-verticalcut.png`

### `list:accounting-reports-vat-return`

Chế độ: view. Lỗi:

- Luật 20 [máy đo] · 390 · Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (vat-row/span) · `div[data-slot=vat-row] > span.flex > span.break-words` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/17px-vat-row-span.png`
- Luật 20 [máy đo] · 390 · Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (vat-drill/span) · `a[data-slot=vat-drill] > span.tabular-nums` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/17px-vat-drill-span.png`
- Luật 30 [máy đo] · 1440 · Ô cùng hàng bắt đầu dòng chữ lệch nhau 6px (luật 30: cùng một dòng đầu) · `tr[data-slot=vat-row] > td.border-s` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-vat-return/view-ch-nh-1440-light-rowalign.png`
- Vùng chạm [máy đo] · 390 · Vùng chạm 11×44px, dưới 44px · `a[data-slot=vat-drill]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-vat-return/view-ch-nh-390-light-touch.png`

### `list:accounting-reports-trial-balance`

Chế độ: view. Lỗi:

- Luật 20 [máy đo] · 390 · Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (trial-row/span) · `div[data-slot=trial-row] > span.flex > span.min-w-0 > span.font-semibold` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/17px-trial-row-span.png`
- Luật 20 [máy đo] · 390 · Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (account-link/span) · `a[data-slot=account-link] > span.tabular-nums` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/17px-account-link-span.png`
- Vùng chạm [máy đo] · 768 · Vùng chạm 80×16px, dưới 44px · `a[data-slot=account-link]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-trial-balance/view-ch-nh-768-light-touch.png`

### `list:accounting-reports-dimension-balance`

Chế độ: view. Lỗi:

- Luật 16 [máy đo, nghi] · 390 · Đoạn chữ nhiều dòng căn phải (luật: căn trái dưới nhãn) · `div[data-slot=report-card] > div.flex > span.min-w-0 > a.inline-flex` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-dimension-balance/view-ch-nh-390-light-align.png`
- Luật table [máy đo] · 1440 · Phần tử lấn ra ngoài ô 40px · `span[data-slot=data-table-heading]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-dimension-balance/view-ch-nh-1440-light-celloverflow.png`
- Luật table [máy đo] · 1440 · Chữ trong ô sát đường kẻ cột: cách mép phải -40px, cần ít nhất 4px (bảng danh sách) · `span[data-slot=data-table-heading]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-dimension-balance/view-ch-nh-1440-light-cellpadding.png`

### `list:accounting-reports-party-ledger`

Chế độ: view. Lỗi:

- Luật 20 [máy đo] · 1440 · Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (ledger-summary/dd) · `dl[data-slot=ledger-summary] > div.flex > dd.truncate` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/17px-ledger-summary-dd.png`
- Luật 22 [máy đo] · 1440 · Tên ở cột tên của bảng bị cắt, phải xuống dòng hoặc đủ chỗ (cao 96px trong ô 48px): "Amount VND 800000 received from [e2e] Kh" · `span[data-slot=cut-text]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-party-ledger/view-ch-nh-1440-light-clip.png`
- Luật 29 [máy đo] · 1440 · Hộp cắt chữ theo chiều dọc (nội dung cao 96px, hộp 48px) · `span[data-slot=cut-text]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-party-ledger/view-ch-nh-1440-light-verticalcut.png`

### `rec:asset:approved`

Chế độ: view. Lỗi:

- Luật 17 [máy đo, nghi] · 390, 768, 1440, 1780 · Số/ngày "02/12/2026" in 3 lần (nghi trùng): "02/12/2026" và "02/12/2026" · `div[data-slot=doc-field] > p.min-h-8` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-asset-approved/view-th-ng-tin-1780-light-printedtwice.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-asset-approved/view-th-ng-tin-768-light-printedtwice.png`
- Luật 17 [máy đo, nghi] · 390, 768, 1440, 1780 · Số/ngày "10.000.000" in 3 lần (nghi trùng): "10.000.000" và "10.000.000" · `div[data-slot=doc-field] > p.min-h-8` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-asset-approved/view-th-ng-tin-1780-light-printedtwice.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-asset-approved/view-th-ng-tin-768-light-printedtwice.png`
- Luật 18 [máy đo] · 390, 768, 1440, 1780 · Công tắc đang tắt vẫn được vẽ ở màn xem · `span[data-slot=switch]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-asset-approved/view-th-ng-tin-1780-light-switchoff.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-asset-approved/view-th-ng-tin-768-light-switchoff.png`

### `list:accounting-reports-aging-receivable`

Chế độ: view. Lỗi:

- Luật 35 [máy đo] · 390, 768 · Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) · `div[data-slot=age-tabs]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-aging-receivable/view-ch-nh-768-light-tabstrip.png`
- Luật 35 [máy đo] · 768 · Tab "91–120 ngày00" bị cắt nửa ở mép phải mà không có lớp mờ (luật 35) · `div[data-slot=age-tabs] > button[role=tab]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-aging-receivable/view-ch-nh-768-light-tabstrip.png`
- Luật 35 [máy đo] · 390 · Tab "0–30 ngày56118.561.0" bị cắt nửa ở mép phải mà không có lớp mờ (luật 35) · `div[data-slot=age-tabs] > button[role=tab]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-aging-receivable/view-ch-nh-768-light-tabstrip.png`

### `list:accounting-reports-balance-sheet`

Chế độ: view. Lỗi:

- Luật 20 [máy đo] · 390 · Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (statement-row/span) · `span.min-w-0 > a.inline-flex > span.min-w-0 > span.tabular-nums` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/17px-statement-row-span.png`
- Luật 30 [máy đo] · 768 · Ô cùng hàng bắt đầu dòng chữ lệch nhau 10px (luật 30: cùng một dòng đầu) · `td[data-slot=table-cell]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-balance-sheet/view-ch-nh-768-light-rowalign.png`
- Vùng chạm [máy đo] · 768 · Vùng chạm 43×44px, dưới 44px · `div[data-slot=data-table-tree-cell] > div.min-w-0 > span.min-w-0 > a` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-balance-sheet/view-ch-nh-768-light-touch.png`

### `rec:processDeferredAccounting:approved`

Chế độ: view. Lỗi:

- Luật 17 [máy đo, nghi] · 390, 768, 1440, 1780 · Số/ngày "04/12/2026" in 2 lần (nghi trùng): "04/12/2026" và "04/12/2026" · `div[data-slot=doc-field] > p.min-h-8` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-processdeferredaccounting-approved/view-th-ng-tin-1780-light-printedtwice.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-processdeferredaccounting-approved/view-th-ng-tin-768-light-printedtwice.png`
- Luật 20 [máy đo] · 390, 768, 1440, 1780 · Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (deferred-run-bookings/h3) · `section[data-slot=deferred-run-bookings] > h3.text-base` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/17px-deferred-run-bookings-h3.png`

### `list:accounting-reports-aging-payable`

Chế độ: view. Lỗi:

- Luật 35 [máy đo] · 390 · Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) · `div[data-slot=age-tabs]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-aging-payable/view-ch-nh-390-light-tabstrip.png`
- Luật 35 [máy đo] · 390 · Tab "31–60 ngày00" bị cắt nửa ở mép phải mà không có lớp mờ (luật 35) · `div[data-slot=age-tabs] > button[role=tab]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-accounting-reports-aging-payable/view-ch-nh-390-light-tabstrip.png`

### `rec:dunning:draft`

Chế độ: edit. Lỗi:

- Luật 22 [máy đo] · 390, 1440, 1780 · "…" không có tooltip hiện đủ chữ (rộng 138px trong ô 132px): "VND, Đồng Việt Nam" · `span[data-slot=select-value]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-dunning-draft/edit-th-ng-tin-1780-light-clip.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-dunning-draft/edit-th-ng-tin-390-light-clip.png`

### `rec:exchangeRateRevaluation:draft`

Chế độ: edit. Lỗi:

- Luật 32 [máy đo, nghi] · 390, 768, 1440, 1780 · Ô khoá hoặc chỉ đọc vẽ như ô nhập mà không có ổ khoá (luật 32) · `input[data-slot=input]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-exchangeraterevaluation-draft/edit-th-ng-tin-1780-light-inputsurface.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-exchangeraterevaluation-draft/edit-th-ng-tin-768-light-inputsurface.png`

### `list:accounting-reports-cash-flow`

Chế độ: view. Lỗi:

- Luật 20 [máy đo] · 390 · Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (statement-row/span) · `div[data-slot=statement-row] > div.flex > div.flex > span.min-w-0` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/17px-statement-row-span.png`

### `list:accounting-reports-gross-net`

Chế độ: view. Lỗi:

- Luật 20 [máy đo] · 390 · Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (statement-row/span) · `div[data-slot=statement-row] > div.flex > div.flex > span.min-w-0` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/17px-statement-row-span.png`

### `list:accounting-reports-profit-and-loss`

Chế độ: view. Lỗi:

- Luật 20 [máy đo] · 390 · Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (statement-row/span) · `span.min-w-0 > a.inline-flex > span.min-w-0 > span.tabular-nums` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/17px-statement-row-span.png`

### `rec:costCenterAllocation:draft`

Chế độ: edit. Lỗi:

- Luật 36 [máy đo] · 390, 768 · Hai nút ở đầu trang đè lên nhau (luật 36) · `header[data-slot=record-header]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-costcenterallocation-draft/edit-th-ng-tin-768-light-narrowhead.png`

## Đợt 6: danh mục, người dùng, vai trò, tổ chức, nhật ký, cài đặt, màn chỉ xem

282 lỗi riêng biệt (37 liệt kê dưới đây, 245 thuộc Thành phần chung).

### `list:settings-capabilities`

Chế độ: view. Lỗi:

- Luật 20 [máy đo] · 1440, 1780 · Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/h1) · `div.h-full > div.flex > header.flex-col > h1.font-heading` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/24px-sidebar-wrapper-h1.png`
- Luật 20 [máy đo] · 390, 768, 1440, 1780 · Cỡ chữ 11.2px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/span) · `span.flex > span.flex > span.flex > span.inline-flex` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/11-2px-sidebar-wrapper-span.png`
- Luật 20 [máy đo] · 1440, 1780 · Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/p) · `div.min-w-0 > article.flex > header.flex > p.max-w-3xl` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/17px-sidebar-wrapper-p.png`
- Luật 20 [máy đo] · 390, 768 · Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/h1) · `div.h-full > div.flex > header.flex > h1.font-heading` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/24px-sidebar-wrapper-h1.png`
- Luật 29 [máy đo] · 390, 768, 1440, 1780 · Hộp cắt chữ theo chiều dọc (nội dung cao 32px, hộp 16px) · `li > a.flex > span.flex > span.line-clamp-1` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-settings-capabilities/view-ch-nh-1780-light-verticalcut.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-settings-capabilities/view-ch-nh-768-light-verticalcut.png`
- Vùng chạm [máy đo] · 390, 768 · Vùng chạm 208×32px, dưới 44px · `div.grid > section.flex > div[role=tablist] > button[role=tab]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-settings-capabilities/view-ch-nh-768-light-touch.png`
- Vùng chạm [máy đo] · 390, 768 · Vùng chạm 641×36px, dưới 44px · `div.grid > section.flex > label.relative > input.h-9` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-settings-capabilities/view-ch-nh-768-light-touch.png`

### `rec:priceList:edit`

Chế độ: edit. Lỗi:

- Luật 16 [máy đo, nghi] · 1440 · Đoạn chữ nhiều dòng căn phải (luật: căn trái dưới nhãn) · `section[data-slot=lines-editor] > div.min-w-0 > div.grid > span.relative` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-pricelist-edit/edit-th-ng-tin-1440-light-align.png`
- Luật 22 [máy đo] · 390 · "…" không có tooltip hiện đủ chữ (cao 62px trong ô 44px): "Laptop Dell Inspiron 15 3520 i5-1235U 8G" · `li[data-slot=price-line] > div.grid > button.min-h-11` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-pricelist-edit/edit-th-ng-tin-390-light-clip.png`
- Luật 22 [máy đo] · 390 · "…" không có tooltip hiện đủ chữ (cao 62px trong ô 44px): "Laptop Lenovo IdeaPad Slim 3 15IAH8 i5-1" · `li[data-slot=price-line] > div.grid > button.min-h-11` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-pricelist-edit/edit-th-ng-tin-390-light-clip.png`
- Luật 22 [máy đo] · 390 · "…" không có tooltip hiện đủ chữ (cao 62px trong ô 44px): "Máy tính để bàn HP ProDesk 400 G9 Mini T" · `li[data-slot=price-line] > div.grid > button.min-h-11` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-pricelist-edit/edit-th-ng-tin-390-light-clip.png`
- Luật 22 [máy đo] · 390 · "…" không có tooltip hiện đủ chữ (cao 62px trong ô 44px): "Máy tính All-in-One Asus V440VAK 23.8 in" · `li[data-slot=price-line] > div.grid > button.min-h-11` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-pricelist-edit/edit-th-ng-tin-390-light-clip.png`
- Luật 22 [máy đo] · 390 · "…" không có tooltip hiện đủ chữ (cao 62px trong ô 44px): "Bộ nhớ RAM Kingston Fury Beast 16GB DDR4" · `li[data-slot=price-line] > div.grid > button.min-h-11` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-pricelist-edit/edit-th-ng-tin-390-light-clip.png`
- Luật 29 [máy đo] · 390 · Hộp cắt chữ theo chiều dọc (nội dung cao 62px, hộp 44px) · `li[data-slot=price-line] > div.grid > button.min-h-11` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-pricelist-edit/edit-th-ng-tin-390-light-verticalcut.png`

### `list:settings-organization`

Chế độ: view. Lỗi:

- Luật 20 [máy đo] · 768 · Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (button/h2) · `button[data-slot=button] > h2.min-w-0` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/17px-button-h2.png`
- Luật 22 [máy đo, nghi] · 1440, 1780 · Chỉ có title, không hiện khi chạm; dùng CutText (rộng 178px trong ô 161px): "Phòng Hành chính Nhân sự" · `div[data-slot=org-tree-row] > span.min-w-0` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-settings-organization/view-ch-nh-1440-dark-clip.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-settings-organization/view-ch-nh-1780-light-clip.png`
- Luật 22 [máy đo, nghi] · 1440, 1780 · Chỉ có title, không hiện khi chạm; dùng CutText (rộng 180px trong ô 161px): "Phòng Công nghệ thông tin" · `div[data-slot=org-tree-row] > span.min-w-0` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-settings-organization/view-ch-nh-1440-dark-clip.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-settings-organization/view-ch-nh-1780-light-clip.png`
- Luật 22 [máy đo, nghi] · 1440, 1780 · Chỉ có title, không hiện khi chạm; dùng CutText (rộng 181px trong ô 149px): "Phòng Kinh doanh Đà Nẵng" · `div[data-slot=org-tree-row] > span.min-w-0` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-settings-organization/view-ch-nh-1440-dark-clip.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-settings-organization/view-ch-nh-1780-light-clip.png`

### `list:settings-accounting-company`

Chế độ: view. Lỗi:

- Luật 20 [máy đo] · 390, 768, 1440, 1780 · Cỡ chữ 12.48px nằm ngoài thang 12/13/14/15/16/20 (setting-row/p) · `div[data-slot=setting-row] > div.flex > p.leading-snug` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/12-48px-setting-row-p.png`
- Luật 22 [máy đo] · 390 · "…" không có tooltip hiện đủ chữ (rộng 315px trong ô 276px): "Ngày cũ nhất của hoá đơn hoặc khoản trả " · `span[data-slot=select-value]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-settings-accounting-company/view-ch-nh-390-light-clip.png`
- Luật 35 [máy đo] · 390, 768 · Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) · `div[data-slot=tabs] > div.min-w-0 > div.flex > div.min-w-0` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-settings-accounting-company/view-ch-nh-768-light-tabstrip.png`

### `list:settings-permissions`

Chế độ: view. Lỗi:

- Luật 20 [máy đo] · 390, 768 · Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (button/h2) · `button[data-slot=button] > h2.min-w-0` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/17px-button-h2.png`
- Vùng chạm [máy đo] · 390 · Vùng chạm 40×44px, dưới 44px · `button[data-slot=popover-trigger]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-settings-permissions/view-ch-nh-390-dark-touch.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-settings-permissions/view-ch-nh-390-light-touch.png`

### `list:settings`

Chế độ: view. Lỗi:

- Luật 20 [máy đo] · 390, 768, 1440, 1780 · Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/h2) · `div.h-full > section.w-full > section.space-y-3 > h2.font-heading` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/17px-sidebar-wrapper-h2.png`
- Luật 20 [máy đo] · 390, 768, 1440, 1780 · Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (settings-card/span) · `a[data-slot=settings-card] > div.flex > span.font-medium` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/17px-settings-card-span.png`

### `list:settings-background-jobs`

Chế độ: view. Lỗi:

- Luật 20 [máy đo] · 390, 768, 1440, 1780 · Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (tabs-content/span) · `section.flex > div > h2.flex > span` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/17px-tabs-content-span.png`

### `list:settings-general-system`

Chế độ: view. Lỗi:

- Luật 20 [máy đo] · 390, 768, 1440, 1780 · Cỡ chữ 12.48px nằm ngoài thang 12/13/14/15/16/20 (setting-row/p) · `div[data-slot=setting-row] > div.flex > p.leading-snug` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/12-48px-setting-row-p.png`

### `list:settings-notifications-channels`

Chế độ: view. Lỗi:

- Luật 20 [máy đo] · 390, 768, 1440, 1780 · Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (tabs-content/h2) · `article.flex > header.flex > div.grid > h2.text-base` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/17px-tabs-content-h2.png`

### `rec:accountingPeriod:view`

Chế độ: view. Lỗi:

- Luật 17 [máy đo, nghi] · 390, 1440 · Số/ngày "05/12/2026" in 2 lần (nghi trùng): "05/12/2026" và "05/12/2026" · `div[data-slot=catalog-grid] > dl.flex > dd.min-w-0 > span.tabular-nums` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-accountingperiod-view/view-th-ng-tin-1440-light-printedtwice.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-accountingperiod-view/view-th-ng-tin-390-light-printedtwice.png`

### `rec:financialReportTemplate:edit`

Chế độ: edit. Lỗi:

- Luật 17 [máy đo, nghi] · 390, 1440 · Số/ngày "1.000" in 2 lần (nghi trùng): "-1.000" và "(1.000)" · `button[data-slot=toggle-group-item]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-financialreporttemplate-edit/edit-th-ng-tin-1440-light-printedtwice.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-financialreporttemplate-edit/edit-th-ng-tin-390-light-printedtwice.png`

### `rec:item:edit`

Chế độ: edit. Lỗi:

- Luật 24 [máy đo] · 390, 768, 1440, 1780 · Trường bắt buộc nằm trong thẻ gập (đang mở): "[e2e] TSCĐ UB20-2 7mdw nhóm" · `button[data-slot=catalog-picker]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-item-edit/edit-th-ng-tin-1780-light-requiredinfold.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-item-edit/edit-th-ng-tin-768-light-requiredinfold.png`

### `rec:item:view`

Chế độ: view. Lỗi:

- Luật 20 [máy đo] · 390, 768, 1440, 1780 · Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (catalog-view-defaults/p) · `p[data-slot=catalog-view-defaults]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/12-5px-catalog-view-defaults-p.png`

### `rec:itemTaxTemplate:edit`

Chế độ: edit. Lỗi:

- Luật 16 [máy đo, nghi] · 1440 · Đoạn chữ nhiều dòng căn phải (luật: căn trái dưới nhãn) · `section[data-slot=lines-editor] > div.min-w-0 > div.grid > span.relative` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-itemtaxtemplate-edit/edit-th-ng-tin-1440-light-align.png`

### `rec:paymentTerm:edit`

Chế độ: edit. Lỗi:

- Luật 24 [máy đo] · 390, 1440 · Trường bắt buộc nằm trong thẻ gập (đang mở): "ngày" · `input[data-slot=input-group-control]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-paymentterm-edit/edit-th-ng-tin-1440-light-requiredinfold.png`, `storage/ui-workflow/ui-audit/full-2026-12-06/shots/rec-paymentterm-edit/edit-th-ng-tin-390-light-requiredinfold.png`

### `list:settings-excel`

Chế độ: view. Lỗi:

- Vùng chạm [máy đo] · 768 · Vùng chạm 85×24px, dưới 44px · `td[data-slot=table-cell] > span.flex > a.truncate` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-settings-excel/view-ch-nh-768-light-touch.png`

### `rec:bankAccountBalance:edit`

Chế độ: edit. Lỗi:

- Luật 35 [máy đo] · ngăn 480 · Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) · `div[data-slot=route-overlay-body]` · `storage/ui-workflow/ui-audit/full-2026-12-06-d480/shots/rec-bankaccountbalance-edit/edit-th-ng-tin-1440-light-tabstrip.png`

### `rec:bankAccountBalance:view`

Chế độ: view. Lỗi:

- Luật 35 [máy đo] · ngăn 480 · Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) · `div[data-slot=route-overlay-body]` · `storage/ui-workflow/ui-audit/full-2026-12-06-d480/shots/rec-bankaccountbalance-view/view-th-ng-tin-1440-light-tabstrip.png`

## Đợt 2: hoá đơn bán và mua (chỉ lỗi mới)

8 lỗi riêng biệt (5 liệt kê dưới đây, 3 thuộc Thành phần chung).

### `list:purchasing-purchase-invoices`

Chế độ: view. Lỗi:

- Luật 22 [máy đo] · 768 · "…" không có tooltip hiện đủ chữ (cao 72px trong ô 48px): "[e2e] dm2 1024-mouse-dark 76331 ncc" · `td[data-slot=table-cell] > span.line-clamp-2` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-purchasing-purchase-invoices/view-ch-nh-768-light-clip.png`
- Luật 22 [máy đo] · 768 · "…" không có tooltip hiện đủ chữ (cao 72px trong ô 48px): "Công ty TNHH Phân phối Công nghệ Sao Việ" · `td[data-slot=table-cell] > span.line-clamp-2` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-purchasing-purchase-invoices/view-ch-nh-768-light-clip.png`
- Luật 22 [máy đo] · 768 · "…" không có tooltip hiện đủ chữ (cao 72px trong ô 48px): "Công ty Cổ phần Thiết bị Tin học Viễn Đô" · `td[data-slot=table-cell] > span.line-clamp-2` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-purchasing-purchase-invoices/view-ch-nh-768-light-clip.png`
- Luật 29 [máy đo] · 768 · Hộp cắt chữ theo chiều dọc (nội dung cao 72px, hộp 48px) · `td[data-slot=table-cell] > span.line-clamp-2` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-purchasing-purchase-invoices/view-ch-nh-768-light-verticalcut.png`

### `rec:salesInvoice:draft`

Chế độ: edit. Lỗi:

- Luật table [máy đo] · 1440 · nền tối · nút cấu hình cột chồng lên chữ của tiêu đề "Còn nợ" khi cuộn ngang hết cỡ sang trái (data-table): nó phải đứng trong ô của nó, không che tiêu đề nào · `data-table > data-table-settings` · (không có ảnh: ghi theo số đo)

## Khác: trang tổng, Excel, việc được giao

81 lỗi riêng biệt (17 liệt kê dưới đây, 64 thuộc Thành phần chung).

### `list:inbox`

Chế độ: view. Lỗi:

- Luật 20 [máy đo] · 1440, 1780 · Cỡ chữ 13.5px nằm ngoài thang 12/13/14/15/16/20 (tabs-trigger/button) · `button[data-slot=tabs-trigger]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/13-5px-tabs-trigger-button.png`
- Luật 20 [máy đo] · 1440, 1780 · Cỡ chữ 11.5px nằm ngoài thang 12/13/14/15/16/20 (tabs-trigger/span) · `button[data-slot=tabs-trigger] > span.font-normal` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/11-5px-tabs-trigger-span.png`
- Luật 20 [máy đo] · 1440, 1780 · Cỡ chữ 11.5px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/h2) · `div.min-h-0 > div > section > h2.px-4` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/11-5px-sidebar-wrapper-h2.png`
- Luật 20 [máy đo] · 1440, 1780 · Cỡ chữ 13.5px nằm ngoài thang 12/13/14/15/16/20 (row-link/span) · `a[data-slot=row-link] > span.truncate` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/13-5px-row-link-span.png`
- Luật 20 [máy đo] · 1440, 1780 · Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (row-link/span) · `a[data-slot=row-link] > span.flex > span.min-w-0` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/12-5px-row-link-span.png`
- Luật 20 [máy đo] · 1440, 1780 · Cỡ chữ 13.5px nằm ngoài thang 12/13/14/15/16/20 (row-select/span) · `button[data-slot=row-select] > span.truncate` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/13-5px-row-select-span.png`
- Luật 20 [máy đo] · 1440, 1780 · Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (row-select/span) · `button[data-slot=row-select] > span.flex > span.min-w-0` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/12-5px-row-select-span.png`
- Luật 20 [máy đo] · 1440, 1780 · Cỡ chữ 18px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/h2) · `div.grid > div.grid > div.grid > h2.font-heading` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/18px-sidebar-wrapper-h2.png`
- Luật 20 [máy đo] · 1440, 1780 · Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/dd) · `div.grid > dl.grid > div.grid > dd.text-2xl` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/24px-sidebar-wrapper-dd.png`
- Luật 22 [máy đo] · 390 · "…" không có tooltip hiện đủ chữ (rộng 343px trong ô 248px): "Bạn đọc được tin này nghĩa là kênh Hộp t" · `a[data-slot=row-link] > span.flex > span.max-w-full` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-inbox/view-ch-nh-390-light-clip.png`
- Luật 35 [máy đo] · 390 · Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) · `div[data-slot=tabs-list]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-inbox/view-ch-nh-390-light-tabstrip.png`

### `list:inbox-tab-todo`

Chế độ: view. Lỗi:

- Luật 20 [máy đo] · 1440, 1780 · Cỡ chữ 13.5px nằm ngoài thang 12/13/14/15/16/20 (tabs-trigger/button) · `button[data-slot=tabs-trigger]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/13-5px-tabs-trigger-button.png`
- Luật 20 [máy đo] · 1440, 1780 · Cỡ chữ 11.5px nằm ngoài thang 12/13/14/15/16/20 (tabs-trigger/span) · `button[data-slot=tabs-trigger] > span.font-normal` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/11-5px-tabs-trigger-span.png`
- Luật 20 [máy đo] · 1440, 1780 · Cỡ chữ 18px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/h2) · `div.grid > div.grid > div.grid > h2.font-heading` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/18px-sidebar-wrapper-h2.png`
- Luật 20 [máy đo] · 1440, 1780 · Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/dd) · `div.grid > dl.grid > div.grid > dd.text-2xl` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/_font/24px-sidebar-wrapper-dd.png`
- Luật 35 [máy đo] · 390 · Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) · `div[data-slot=tabs-list]` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-inbox-tab-todo/view-ch-nh-390-light-tabstrip.png`

### `list:excel`

Chế độ: view. Lỗi:

- Vùng chạm [máy đo] · 768 · Vùng chạm 112×24px, dưới 44px · `td[data-slot=table-cell] > span.flex > a.truncate` · `storage/ui-workflow/ui-audit/full-2026-12-06/shots/list-excel/view-ch-nh-768-light-touch.png`

## Danh mục giữ nguyên (mục 10b): máy đo được gì

Đo được: nút cấu hình cột có ô "Dính" (`columns`: mở hộp, kiểm ô, đóng bằng Esc), tay nắm kéo cột, bánh răng không che tiêu đề và không trôi khỏi khung khi cuộn ngang, cột cuối không bị cắt, hai cột cuộn riêng (`scroll`). Chưa đo được: Ctrl S (lưu nháp) chưa có phép đo, sắp xếp, tìm kiếm, lọc, Xuất Excel, chọn dòng hàng loạt, phân trang, đo bề rộng theo nội dung. Chưa có thông tin trong lượt này để khẳng định cho từng bảng; ghi `columns` lỗi của lượt này ở các mục màn phía trên.

## Màn không đo được

13 loại không có bản ghi nào và `--rebuild-screens` không tạo được bản nháp `[e2e] audit …`: `accountingDimensionFilter`, `assetMaintenance`, `taxRule`, `subscriptionPlan`, `subscription`, `paymentRequest`, `autoRepeat`, `bankGuarantee`, `budget`, `assetCapitalization`, `assetRepair`, `assetValueAdjustment`, `bankTransactionRule`. Lý do: máy tạo nháp chỉ điền trường schema đánh dấu bắt buộc, còn server đòi thêm trường bắt buộc có điều kiện không nằm trong schema (ví dụ `taxRule` đòi `salesTaxTemplate`: "Tax Template is mandatory"). Cần người điền tay một bản nháp cho mỗi loại; danh sách vẫn mở được.

Ngoại lệ được duyệt (điều phối, 2026-12-07): màn Năng lực nền tảng (`/settings/capabilities`, `list:settings-capabilities`) do plugin `@nocobase/app-plugin-foundation` vẽ, ứng dụng không sở hữu mã của nó; cỡ chữ 36 và vài vùng chạm dưới 44px là của plugin, đổi chúng bằng token sẽ động tới màn khác, nên giữ nguyên và không tính vào lỗi đợt 6b.

Máy chưa đo: `--drawer-width 480` chỉ chạy ở 1440 sáng; 1024 không chạy (brief không yêu cầu). Không có màn nào ghi "staging không sẵn sàng".

## Máy chấm: lưu ý cho người điều phối

- `run.mjs` không có chế độ `--help`: gõ `--help` chạy thật với ngày mặc định và chỉ dựng lại báo cáo của `2026-12-06`.
- `report.md` chỉ gộp các màn của lần chạy cuối khi có `--screens`; phải chạy `--report-only` không kèm `--screens` để có bảng đủ 258 màn. Đã làm.
- Chưa có luật nào bị nghi đo sai trong lượt này; phép đo luật 22 (`clip`) gắn "nghi" cho tên tổ chức trong cây (`org-tree-row`): cần người điều phối xem có phải lỗi thật.
