# Báo cáo máy chấm giao diện, 2026-12-06

Chạy trên https://erpc.superbai.io/main. 271 màn, 1097 tổ hợp (màn × tab × độ rộng × giao diện × chế độ), 48 phút. 2213 lỗi riêng biệt (đã gộp hàng lặp và độ rộng), 1957 chắc chắn, 256 nghi.

## Tổng số lỗi theo luật

| Luật | Lỗi | Chắc chắn | Nghi | Số lần lặp cộng dồn |
| --- | ---: | ---: | ---: | ---: |
| Luật 5: tab nói số đếm | 246 | 0 | 246 | 246 |
| Mục 10b: danh mục giữ nguyên (cấu hình cột, kéo cột, cột cuối, thanh cuộn) | 74 | 74 | 0 | 74 |
| Luật 16: đoạn dài căn trái | 3 | 0 | 3 | 13 |
| Luật 17: mỗi thông tin một lần | 7 | 0 | 7 | 7 |
| Luật 18: trường vô nghĩa không vẽ | 2 | 2 | 0 | 2 |
| Luật 20: cỡ chữ trong thang | 558 | 558 | 0 | 916 |
| Luật 22: không cắt chữ, kích thước hàng | 237 | 237 | 0 | 303 |
| Luật 23: ô nhập một chiều cao | 3 | 3 | 0 | 4 |
| Luật 24: không thẻ gập ở thân, trường bắt buộc không bị gập | 134 | 134 | 0 | 134 |
| Luật 25: tệp và bình luận là tab | 811 | 811 | 0 | 811 |
| Lỗi trang (console, 5xx) | 14 | 14 | 0 | 14 |
| Hai cột cuộn độc lập | 1 | 1 | 0 | 1 |
| Bảng: không gì vượt ô, cột tên ≥ 13rem | 20 | 20 | 0 | 255 |
| Vùng chạm ≥ 44px (768, 390) | 103 | 103 | 0 | 357 |

## Tổng số lỗi theo màn

| Màn | Lỗi | Chắc chắn | Luật vi phạm |
| --- | ---: | ---: | --- |
| list:accounting | 54 | 54 | 20, 22 |
| list:settings-background-jobs | 38 | 38 | 20, 22 |
| list:settings-capabilities | 38 | 38 | 20, 22, touch |
| rec:salesInvoice:draft | 36 | 30 | 5, 20, 22, 23, 24, 25, table, touch |
| rec:purchaseInvoice:draft | 32 | 26 | 5, 20, 23, 24, 25, scroll, table |
| rec:asset:approved | 28 | 22 | 5, 17, 18, 20, 25 |
| rec:journalEntry:approved | 27 | 21 | 5, 20, 22, 24, 25, touch |
| rec:journalEntry:draft | 27 | 21 | 5, 20, 22, 23, 24, 25 |
| rec:purchaseInvoice:approved | 27 | 20 | 5, 17, 18, 20, 24, 25, touch |
| rec:salesInvoice:approved | 26 | 19 | 5, 17, 20, 24, 25, touch |
| rec:paymentEntry:approved | 25 | 19 | 5, 20, 22, 24, 25 |
| list:settings-users | 23 | 23 | 20, 22 |
| rec:priceList:edit | 20 | 17 | 5, 16, 20, 22, 25 |
| rec:item:view | 19 | 17 | 5, 20, 24, 25 |
| rec:project:view | 19 | 17 | 5, 20, 24, 25, touch |
| rec:customer:edit | 18 | 16 | 5, 20, 22, 24, 25, page |
| rec:accountingDimension:view | 18 | 16 | 5, 20, 24, 25 |
| rec:accountingPeriod:view | 18 | 15 | 5, 17, 20, 24, 25 |
| rec:bankAccount:view | 18 | 16 | 5, 20, 24, 25 |
| rec:paymentTerm:view | 18 | 16 | 5, 20, 24, 25 |
| rec:customer:view | 17 | 15 | 5, 20, 24, 25 |
| rec:account:view | 17 | 15 | 5, 20, 24, 25 |
| rec:assetCategory:view | 17 | 15 | 5, 20, 24, 25 |
| rec:bankAccountBalance:view | 17 | 15 | 5, 20, 24, 25 |
| rec:dunningType:view | 17 | 15 | 5, 20, 24, 25 |
| rec:financialReportTemplate:view | 17 | 15 | 5, 20, 24, 25 |
| rec:item:edit | 17 | 15 | 5, 20, 24, 25 |
| rec:itemTaxTemplate:view | 17 | 15 | 5, 20, 24, 25 |
| rec:journalEntryTemplate:view | 17 | 15 | 5, 20, 24, 25 |
| rec:letterHead:view | 17 | 15 | 5, 20, 24, 25 |
| rec:maintenanceTeam:view | 17 | 15 | 5, 20, 24, 25 |
| rec:paymentTerm:edit | 17 | 15 | 5, 20, 24, 25 |
| rec:paymentTermsTemplate:view | 17 | 15 | 5, 20, 24, 25 |
| rec:priceList:view | 17 | 15 | 5, 20, 24, 25 |
| rec:project:edit | 17 | 15 | 5, 20, 25, touch |
| rec:purchaseTaxesAndChargesTemplate:view | 17 | 15 | 5, 20, 24, 25 |
| rec:salesTaxesAndChargesTemplate:view | 17 | 15 | 5, 20, 24, 25 |
| rec:supplier:view | 17 | 15 | 5, 20, 24, 25 |
| rec:termsAndConditions:view | 17 | 15 | 5, 20, 24, 25 |
| rec:account:edit | 16 | 14 | 5, 20, 24, 25, touch |
| list:inbox | 15 | 15 | 20, 22 |
| rec:bankAccount:edit | 15 | 13 | 5, 20, 24, 25 |
| rec:financialReportTemplate:edit | 15 | 12 | 5, 17, 20, 25 |
| rec:itemTaxTemplate:edit | 15 | 12 | 5, 16, 20, 25 |
| rec:letterHead:edit | 15 | 13 | 5, 20, 25, touch |
| rec:supplier:edit | 15 | 13 | 5, 20, 24, 25 |
| rec:accountingPeriod:edit | 14 | 12 | 5, 20, 25 |
| rec:bankAccountBalance:edit | 14 | 12 | 5, 20, 25 |
| rec:dunningType:edit | 14 | 12 | 5, 20, 25 |
| rec:journalEntryTemplate:edit | 14 | 12 | 5, 20, 25 |
| rec:maintenanceTeam:edit | 14 | 12 | 5, 20, 25 |
| rec:paymentTermsTemplate:edit | 14 | 12 | 5, 20, 25 |
| rec:processDeferredAccounting:approved | 14 | 11 | 5, 17, 20, 25 |
| rec:purchaseTaxesAndChargesTemplate:edit | 14 | 12 | 5, 20, 25 |
| rec:salesTaxesAndChargesTemplate:edit | 14 | 12 | 5, 20, 25 |
| rec:termsAndConditions:edit | 14 | 12 | 5, 20, 25 |
| rec:currency:view | 13 | 11 | 5, 20, 24, 25, touch |
| rec:assetMovement:approved | 12 | 10 | 5, 20, 25, touch |
| rec:currencyExchange:view | 12 | 10 | 5, 20, 24, 25, touch |
| rec:dunning:draft | 12 | 10 | 5, 20, 24, 25 |
| rec:industryType:view | 12 | 10 | 5, 20, 24, 25, touch |
| rec:location:view | 12 | 10 | 5, 20, 24, 25, touch |
| rec:warehouse:view | 12 | 10 | 5, 20, 24, 25, touch |
| list:accounting-reports-general-ledger | 11 | 11 | 20, 22, touch |
| rec:assetCategory:edit | 11 | 9 | 5, 20, 25 |
| rec:costCenterAllocation:draft | 11 | 9 | 5, 20, 25 |
| rec:customerGroup:view | 11 | 9 | 5, 20, 24, 25 |
| rec:exchangeRateRevaluation:draft | 11 | 9 | 5, 20, 25 |
| rec:modeOfPayment:view | 11 | 9 | 5, 20, 24, 25 |
| rec:processDeferredAccounting:draft | 11 | 9 | 5, 20, 25 |
| rec:processSubscription:approved | 11 | 9 | 5, 20, 25 |
| rec:processSubscription:draft | 11 | 9 | 5, 20, 25 |
| rec:repostAccountingLedger:draft | 11 | 9 | 5, 20, 25 |
| rec:repostPaymentLedger:draft | 11 | 9 | 5, 20, 25 |
| rec:unreconcilePayment:approved | 11 | 9 | 5, 20, 25 |
| rec:warehouse:edit | 11 | 9 | 5, 20, 24, 25, touch |
| list:settings-organization | 10 | 10 | 20, 22 |
| list:settings-database-explorer | 10 | 10 | 20, 22 |
| rec:accountCategory:view | 10 | 8 | 5, 20, 24, 25 |
| rec:assetShiftFactor:view | 10 | 8 | 5, 20, 24, 25 |
| rec:bank:view | 10 | 8 | 5, 20, 24, 25 |
| rec:bankAccountSubtype:view | 10 | 8 | 5, 20, 24, 25 |
| rec:bankAccountType:view | 10 | 8 | 5, 20, 24, 25 |
| rec:costCenter:view | 10 | 8 | 5, 20, 24, 25 |
| rec:currencyExchange:edit | 10 | 8 | 5, 20, 25, touch |
| rec:customerGroup:edit | 10 | 8 | 5, 20, 24, 25 |
| rec:financeBook:view | 10 | 8 | 5, 20, 24, 25 |
| rec:fiscalYear:view | 10 | 8 | 5, 20, 24, 25 |
| rec:industryType:edit | 10 | 8 | 5, 20, 25, touch |
| rec:itemGroup:view | 10 | 8 | 5, 20, 24, 25 |
| rec:language:view | 10 | 8 | 5, 20, 24, 25 |
| rec:location:edit | 10 | 8 | 5, 20, 25, touch |
| rec:marketSegment:view | 10 | 8 | 5, 20, 24, 25 |
| rec:printHeading:view | 10 | 8 | 5, 20, 24, 25 |
| rec:supplierGroup:view | 10 | 8 | 5, 20, 24, 25 |
| rec:taxCategory:view | 10 | 8 | 5, 20, 24, 25 |
| rec:territory:view | 10 | 8 | 5, 20, 24, 25 |
| rec:uom:view | 10 | 8 | 5, 20, 24, 25 |
| rec:uomCategory:view | 10 | 8 | 5, 20, 24, 25 |
| list:accounting-reports-trial-balance | 9 | 9 | 20, 22, table, touch |
| list:accounting-reports-balance-sheet | 9 | 9 | 20, 22, touch |
| rec:itemGroup:edit | 9 | 7 | 5, 20, 24, 25 |
| rec:language:edit | 9 | 7 | 5, 20, 24, 25 |
| rec:modeOfPayment:edit | 9 | 7 | 5, 20, 24, 25 |
| rec:supplierGroup:edit | 9 | 7 | 5, 20, 24, 25 |
| list:purchasing | 8 | 8 | 20, 22 |
| rec:accountCategory:edit | 8 | 6 | 5, 20, 25 |
| rec:assetShiftFactor:edit | 8 | 6 | 5, 20, 25 |
| rec:bank:edit | 8 | 6 | 5, 20, 25 |
| rec:bankAccountSubtype:edit | 8 | 6 | 5, 20, 25 |
| rec:bankAccountType:edit | 8 | 6 | 5, 20, 25 |
| rec:costCenter:edit | 8 | 6 | 5, 20, 25 |
| rec:financeBook:edit | 8 | 6 | 5, 20, 25 |
| rec:marketSegment:edit | 8 | 6 | 5, 20, 25 |
| rec:printHeading:edit | 8 | 6 | 5, 20, 25 |
| rec:taxCategory:edit | 8 | 6 | 5, 20, 25 |
| rec:territory:edit | 8 | 6 | 5, 20, 25 |
| rec:uom:edit | 8 | 6 | 5, 20, 25 |
| rec:uomCategory:edit | 8 | 6 | 5, 20, 25 |
| list:purchasing-purchase-invoices | 7 | 7 | 20, 22, table, touch |
| list:accounting-auto-repeats | 7 | 7 | 10b, 20, page |
| list:accounting-bank-account-balances | 7 | 7 | 10b, 20, page |
| list:accounting-bank-account-subtypes | 7 | 7 | 10b, 20, page |
| list:accounting-bank-account-types | 7 | 7 | 10b, 20, page |
| list:accounting-reports-gross-net | 7 | 7 | 20, 22 |
| list:accounting-reports-profit-and-loss | 7 | 7 | 20, 22 |
| list:inbox-tab-todo | 7 | 7 | 20 |
| list:accounting-journal-entries | 6 | 6 | 20, 22, table, touch |
| list:accounting-payment-entries | 6 | 6 | 20, 22, table, touch |
| list:accounting-accounting-dimension-filters | 6 | 6 | 10b, 20, touch |
| list:accounting-accounting-periods | 6 | 6 | 10b, 20, touch |
| list:accounting-asset-maintenances | 6 | 6 | 10b, 20, touch |
| list:accounting-asset-shift-factors | 6 | 6 | 10b, 20, touch |
| list:accounting-bank-transaction-rules | 6 | 6 | 10b, 20, touch |
| list:accounting-dunning-types | 6 | 6 | 10b, 20, touch |
| list:accounting-finance-books | 6 | 6 | 10b, 20, touch |
| list:accounting-journal-entry-templates | 6 | 6 | 10b, 20, touch |
| list:accounting-letter-heads | 6 | 6 | 10b, 20, touch |
| list:accounting-maintenance-teams | 6 | 6 | 10b, 20, touch |
| list:accounting-print-headings | 6 | 6 | 10b, 20, touch |
| list:accounting-reports-vat-return | 6 | 6 | 20, touch |
| list:accounting-subscription-plans | 6 | 6 | 10b, 20, touch |
| list:accounting-subscriptions | 6 | 6 | 10b, 20, touch |
| list:accounting-tax-categories | 6 | 6 | 10b, 20, touch |
| list:accounting-tax-rules | 6 | 6 | 10b, 20, touch |
| list:accounting-terms-and-conditions | 6 | 6 | 10b, 20, touch |
| list:purchasing-suppliers | 6 | 6 | 20, 22, table, touch |
| list:settings-audit-events | 6 | 6 | 20, 22, table |
| list:sales-customers | 5 | 5 | 20, 22, table, touch |
| list:accounting-accounting-dimensions | 5 | 5 | 10b, 20 |
| list:accounting-asset-movements | 5 | 5 | 20, 22, table, touch |
| list:accounting-bank-accounts | 5 | 5 | 20, 22, page |
| list:accounting-countries | 5 | 5 | 20, 22, table, touch |
| list:accounting-ledger-merges | 5 | 5 | 20, 22, table, touch |
| list:accounting-process-deferred | 5 | 5 | 20, 22, table, touch |
| list:accounting-process-subscriptions | 5 | 5 | 20, 22, table, touch |
| list:accounting-unreconcile-payments | 5 | 5 | 20, 22, table, touch |
| list:sales-items | 5 | 5 | 20, 22, table, touch |
| list:stock-items | 5 | 5 | 20, 22, table, touch |
| list:sales-sales-invoices | 4 | 4 | 20, table, touch |
| list:settings-permissions | 4 | 4 | 20, touch |
| list:accounting-asset-capitalizations | 4 | 4 | 10b, 20, touch |
| list:accounting-asset-repairs | 4 | 4 | 10b, 20, touch |
| list:accounting-asset-shifts | 4 | 4 | 10b, 20, touch |
| list:accounting-asset-value-adjustments | 4 | 4 | 10b, 20, touch |
| list:accounting-assets | 4 | 4 | 20, table, touch |
| list:accounting-auto-reconciliations | 4 | 4 | 10b, 20, touch |
| list:accounting-bank-guarantees | 4 | 4 | 10b, 20, touch |
| list:accounting-bank-transactions | 4 | 4 | 10b, 20, touch |
| list:accounting-budgets | 4 | 4 | 10b, 20, touch |
| list:accounting-cost-center-allocations | 4 | 4 | 10b, 20, touch |
| list:accounting-dunnings | 4 | 4 | 10b, 20, touch |
| list:accounting-exchange-rate-revaluations | 4 | 4 | 10b, 20, touch |
| list:accounting-maintenance-logs | 4 | 4 | 10b, 20, touch |
| list:accounting-payment-requests | 4 | 4 | 10b, 20, touch |
| list:accounting-period-closings | 4 | 4 | 10b, 20, touch |
| list:accounting-reports-cash-flow | 4 | 4 | 20, 22 |
| list:accounting-repost-accounting-ledgers | 4 | 4 | 10b, 20, touch |
| list:accounting-repost-payment-ledgers | 4 | 4 | 10b, 20, touch |
| list:excel | 4 | 4 | 20, 22, touch |
| list:sales-item-groups | 4 | 4 | 20, 22, touch |
| list:settings-accounting-company | 4 | 4 | 20, 22 |
| list:settings-excel | 4 | 4 | 20, 22, touch |
| list:settings-notifications-types | 4 | 4 | 20, 22 |
| list:settings | 4 | 4 | 20 |
| list:accounting-account-categories | 3 | 3 | 20, 22 |
| list:accounting-accounts | 3 | 3 | 20, 22 |
| list:accounting-asset-categories | 3 | 3 | 20, 22 |
| list:accounting-bank-clearance | 3 | 3 | 20, page |
| list:accounting-banks | 3 | 3 | 20, 22 |
| list:accounting-cost-centers | 3 | 3 | 20, 22 |
| list:accounting-currencies | 3 | 3 | 20, 22 |
| list:accounting-currency-exchanges | 3 | 3 | 20, 22 |
| list:accounting-financial-report-templates | 3 | 3 | 20, 22 |
| list:accounting-fiscal-years | 3 | 3 | 20, 22 |
| list:accounting-item-tax-templates | 3 | 3 | 20, 22 |
| list:accounting-languages | 3 | 3 | 20, 22 |
| list:accounting-locations | 3 | 3 | 20, 22 |
| list:accounting-modes-of-payment | 3 | 3 | 20, 22 |
| list:accounting-payment-terms-templates | 3 | 3 | 20, 22 |
| list:accounting-payment-terms | 3 | 3 | 20, 22 |
| list:accounting-projects | 3 | 3 | 20, 22 |
| list:accounting-purchase-tax-templates | 3 | 3 | 20, 22 |
| list:accounting-reports-aging-receivable | 3 | 3 | 20, touch |
| list:accounting-reports-party-ledger | 3 | 3 | 20, touch |
| list:accounting-reports-tax-statement | 3 | 3 | 20, touch |
| list:accounting-sales-tax-templates | 3 | 3 | 20, 22 |
| list:purchasing-supplier-groups | 3 | 3 | 20, 22 |
| list:sales-customer-groups | 3 | 3 | 20, 22 |
| list:sales-industry-types | 3 | 3 | 20, 22 |
| list:sales-market-segments | 3 | 3 | 20, 22 |
| list:sales-price-lists | 3 | 3 | 20, 22 |
| list:sales-territories | 3 | 3 | 20, 22 |
| list:sales | 3 | 3 | 20 |
| list:settings-general-system | 3 | 3 | 20 |
| list:settings-notifications-channels | 3 | 3 | 20 |
| list:settings-numbering | 3 | 3 | 20 |
| list:settings-print-templates | 3 | 3 | 20, 22 |
| list:stock-item-groups | 3 | 3 | 20, 22 |
| list:stock-uom-categories | 3 | 3 | 20, 22 |
| list:stock-uoms | 3 | 3 | 20, 22 |
| list:stock-warehouses | 3 | 3 | 20, 22 |
| list:stock | 3 | 3 | 20 |
| list:todos | 3 | 3 | 20 |
| list:accounting-opening-invoices | 2 | 2 | 20, table |
| list:accounting-reports-aging-payable | 2 | 2 | 20, touch |
| list:accounting-reports-asset-depreciation-ledger | 2 | 2 | 20 |
| list:accounting-reports-asset-register | 2 | 2 | 20 |
| list:accounting-reports-audit-books | 2 | 2 | 20 |
| list:accounting-reports-budget-variance | 2 | 2 | 20 |
| list:accounting-reports-dimension-balance | 2 | 1 | 16, 20 |
| list:accounting-reports-report-runs | 2 | 2 | 20 |
| list:accounting-reports-tt99-b01 | 2 | 2 | 20 |
| list:accounting-reports-tt99-b02 | 2 | 2 | 20 |
| list:accounting-reports-tt99-b03 | 2 | 2 | 20 |
| list:settings-process-definitions | 2 | 2 | 20 |
| list:accounting-bank-reconciliation | 1 | 1 | 20 |
| list:accounting-bank-statements | 1 | 1 | 20 |
| list:accounting-reconciliation | 1 | 1 | 20 |
| list:accounting-reports-asset-balances | 1 | 1 | 20 |
| list:accounting-reports-bank-reconciliation | 1 | 1 | 20 |
| list:accounting-reports-day-book | 1 | 1 | 20 |
| list:accounting-reports-party-summary | 1 | 1 | 20 |
| list:accounting-reports-profitability | 1 | 1 | 20 |
| list:accounting-reports-ratios | 1 | 1 | 20 |

## Màn không mở được hoặc không đo được

- none:accountingDimensionFilter (light-desktop): accountingDimensionFilter: không có bản ghi và không tạo được
- none:assetCapitalization (light-desktop): assetCapitalization: không có bản ghi và không tạo được
- none:assetMaintenance (light-desktop): assetMaintenance: không có bản ghi và không tạo được
- none:assetRepair (light-desktop): assetRepair: không có bản ghi và không tạo được
- none:assetValueAdjustment (light-desktop): assetValueAdjustment: không có bản ghi và không tạo được
- none:autoRepeat (light-desktop): autoRepeat: không có bản ghi và không tạo được
- none:bankGuarantee (light-desktop): bankGuarantee: không có bản ghi và không tạo được
- none:bankTransactionRule (light-desktop): bankTransactionRule: không có bản ghi và không tạo được
- none:budget (light-desktop): budget: không có bản ghi và không tạo được
- none:paymentRequest (light-desktop): paymentRequest: không có bản ghi và không tạo được
- none:subscriptionPlan (light-desktop): subscriptionPlan: không có bản ghi và không tạo được
- none:subscription (light-desktop): subscription: không có bản ghi và không tạo được
- none:taxRule (light-desktop): taxRule: không có bản ghi và không tạo được
- rec:accountingDimension:edit (light-desktop): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:bankTransaction:any (light-desktop): không thấy khung bản ghi sau khi mở
- rec:bankTransaction:draft (light-desktop): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:costCenterAllocation:any (light-desktop): bản ghi mở thẳng ở chế độ soạn
- rec:country:edit (light-desktop): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:country:view (light-desktop): không thấy khung bản ghi sau khi mở
- rec:currency:edit (light-desktop): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:dunning:any (light-desktop): bản ghi mở thẳng ở chế độ soạn
- rec:exchangeRateRevaluation:any (light-desktop): bản ghi mở thẳng ở chế độ soạn
- rec:fiscalYear:edit (light-desktop): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:repostAccountingLedger:any (light-desktop): bản ghi mở thẳng ở chế độ soạn
- rec:repostPaymentLedger:any (light-desktop): bản ghi mở thẳng ở chế độ soạn
- rec:unreconcilePayment:draft (light-desktop): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:accountingDimension:edit (light-touch): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:assetCategory:edit (light-touch): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:bankTransaction:any (light-touch): không thấy khung bản ghi sau khi mở
- rec:bankTransaction:draft (light-touch): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:costCenterAllocation:any (light-touch): bản ghi mở thẳng ở chế độ soạn
- rec:country:edit (light-touch): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:country:view (light-touch): không thấy khung bản ghi sau khi mở
- rec:currency:edit (light-touch): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:dunning:any (light-touch): bản ghi mở thẳng ở chế độ soạn
- rec:exchangeRateRevaluation:any (light-touch): bản ghi mở thẳng ở chế độ soạn
- rec:fiscalYear:edit (light-touch): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:repostAccountingLedger:any (light-touch): bản ghi mở thẳng ở chế độ soạn
- rec:repostPaymentLedger:any (light-touch): bản ghi mở thẳng ở chế độ soạn
- rec:unreconcilePayment:draft (light-touch): không mở được chế độ soạn (không phải nháp và không có nút Sửa)

## Bản ghi do máy chấm tạo

- bankAccountType: nháp "[e2e] audit" id 8e88e619-a9ba-42dd-9277-cc5aa2db841e (/accounting/bank-account-types)
- bankAccountSubtype: nháp "[e2e] audit" id d515035e-7635-41a0-8180-2f30d14d4d7d (/accounting/bank-account-subtypes)
- accountingPeriod: nháp "[e2e] audit" id 4de2ccd1-98cd-4dd3-a948-4d79c8899675 (/accounting/accounting-periods)
- financeBook: nháp "[e2e] audit" id ab78c1d2-5de8-41b0-930d-0ec11fa3d798 (/accounting/finance-books)
- assetShiftFactor: nháp "[e2e] audit" id 8d906f49-a53a-4cfe-9c5f-a18843f1fe21 (/accounting/asset-shift-factors)
- maintenanceTeam: nháp "[e2e] audit" id afd6ee4b-4a8f-4ebe-adc2-169e1250b845 (/accounting/maintenance-teams)
- costCenterAllocation: nháp "[e2e] audit" id ee1490ab-ae75-4cc0-bfb8-f0e0884fabb9 (/accounting/cost-center-allocations)
- taxCategory: nháp "[e2e] audit" id 760d5021-49a0-44bf-abbc-32e7baeb56f4 (/accounting/tax-categories)
- journalEntryTemplate: nháp "[e2e] audit" id 9d94fb53-4dc3-4994-972e-d7d72f737d00 (/accounting/journal-entry-templates)
- dunningType: nháp "[e2e] audit" id cc152af8-9efd-40ec-9673-3a5ee1ea0436 (/accounting/dunning-types)
- dunning: nháp "[e2e] audit" id 8d529f4c-b1b5-4bc6-a2be-0867ad28b343 (/accounting/dunnings)
- repostAccountingLedger: nháp "[e2e] audit" id 4ec4d732-4607-45c2-a0ab-90c2f30ccd80 (/accounting/repost-accounting-ledgers)
- repostPaymentLedger: nháp "[e2e] audit" id 4f9b0ca9-ec5d-4408-92ca-b443ab6c7492 (/accounting/repost-payment-ledgers)
- letterHead: nháp "[e2e] audit" id b2915b48-7b8e-4e13-a596-bf78a3e5ccab (/accounting/letter-heads)
- printHeading: nháp "[e2e] audit" id 3ebcb858-0197-4ee2-a47b-b7d622d534b6 (/accounting/print-headings)
- termsAndConditions: nháp "[e2e] audit" id 8b9aa5c2-7058-4d49-878d-c45ffd6cceb9 (/accounting/terms-and-conditions)
- exchangeRateRevaluation: nháp "[e2e] audit" id af98b9dd-6624-4b8e-af6b-da7fdac371f5 (/accounting/exchange-rate-revaluations)
- bankAccountBalance: nháp "[e2e] audit" id c77a3c95-6a68-4ddc-a549-cfdffbe7e40b (/accounting/bank-account-balances)
- bankTransaction: nháp "[e2e] audit" id b28cc367-839a-48e4-b130-3daee2c42607 (/accounting/bank-transactions)

## Luật chưa đo được bằng máy

- Luật 2–3 (một dòng mục đích, một dòng dữ kiện): đo được có hay không từng khối, không đo được nội dung có đúng ý nghĩa.
- Luật 4 (nút việc tiếp theo ở đầu trang): chỉ xem ảnh, tên nút phụ thuộc trạng thái nghiệp vụ.
- Luật 7 (ô dẫn xuất nói nghĩa, không nói số 0), 8 (chip lọc trạng thái khi từ 6 dòng), 9 (nhóm rỗng không vẽ), 11–15, 19: cần hiểu nội dung, chỉ người xem ảnh mới chấm; máy chỉ bắt được dạng "công tắc tắt ở màn xem" (luật 18) và "số in hai lần" (luật 17).
- Luật 12–13 (thanh tiến độ, hạn đỏ có số ngày) và luật 14–15 (ổ khoá, ô trống nét đứt): không có dấu hiệu DOM ổn định để đo.
- Khoảng trắng chết, khối thừa, thứ bậc chữ, "soạn có giống xem không": chỉ so ảnh với mẫu của chủ dự án (trang so sánh của từng đợt).
- Chữ bị che bởi tooltip hoặc popover (ảnh owner-scroll-trap: tiêu đề "Thành tiền" bị tooltip nút xoá đè): không đo được vì tooltip chỉ hiện khi rê chuột.
- Số in hai lần ở ngoài cột trái/phải của màn bản ghi, và số trong câu văn (luật 17): chỉ đo được chuỗi ≥ 4 chữ số hoặc ngày, báo dạng "nghi".

## Chi tiết

### Luật 5: tab nói số đếm

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:account:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-account-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:account:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:account:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-account-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:account:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:accountCategory:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,133,52,40 | [ảnh](shots/rec-accountcategory-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:accountCategory:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,133,52,40 |  |
| rec:accountCategory:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,133,52,40 | [ảnh](shots/rec-accountcategory-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:accountCategory:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,133,52,40 |  |
| rec:accountingDimension:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-accountingdimension-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:accountingDimension:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:accountingPeriod:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-accountingperiod-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:accountingPeriod:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:accountingPeriod:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-accountingperiod-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:accountingPeriod:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:asset:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 942,69,52,40 | [ảnh](shots/rec-asset-approved/view-th-ng-tin-1780-light-tabs.png) |
| rec:asset:approved | Lịch khấu hao | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 602,69,52,40 |  |
| rec:asset:approved | Điều chuyển | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 602,69,52,40 |  |
| rec:asset:approved | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 602,69,52,40 |  |
| rec:assetCategory:edit | Thông tin | 1440 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-assetcategory-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:assetCategory:edit | Nhật ký | 1440 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:assetCategory:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-assetcategory-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:assetCategory:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:assetMovement:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 728,69,52,40 | [ảnh](shots/rec-assetmovement-approved/view-th-ng-tin-1780-light-tabs.png) |
| rec:assetMovement:approved | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 388,69,52,40 |  |
| rec:assetShiftFactor:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-assetshiftfactor-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:assetShiftFactor:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:assetShiftFactor:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,101,52,40 | [ảnh](shots/rec-assetshiftfactor-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:assetShiftFactor:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,101,52,40 |  |
| rec:bank:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-bank-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:bank:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:bank:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-bank-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:bank:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:bankAccount:edit | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 856,69,52,40 | [ảnh](shots/rec-bankaccount-edit/edit-th-ng-tin-1780-light-tabs.png) |
| rec:bankAccount:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:bankAccount:view | Thông tin | 1780, 1440, 1024, 768, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 856,69,52,40 | [ảnh](shots/rec-bankaccount-view/view-th-ng-tin-1780-light-tabs.png) |
| rec:bankAccount:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:bankAccountBalance:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-bankaccountbalance-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:bankAccountBalance:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:bankAccountBalance:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-bankaccountbalance-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:bankAccountBalance:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:bankAccountSubtype:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-bankaccountsubtype-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:bankAccountSubtype:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:bankAccountSubtype:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,101,52,40 | [ảnh](shots/rec-bankaccountsubtype-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:bankAccountSubtype:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,101,52,40 |  |
| rec:bankAccountType:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-bankaccounttype-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:bankAccountType:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:bankAccountType:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,101,52,40 | [ảnh](shots/rec-bankaccounttype-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:bankAccountType:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,101,52,40 |  |
| rec:costCenter:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-costcenter-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:costCenter:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:costCenter:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,101,52,40 | [ảnh](shots/rec-costcenter-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:costCenter:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,101,52,40 |  |
| rec:costCenterAllocation:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 728,69,52,40 | [ảnh](shots/rec-costcenterallocation-draft/edit-th-ng-tin-1780-light-tabs.png) |
| rec:costCenterAllocation:draft | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 388,69,52,40 |  |
| rec:currency:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-currency-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:currency:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:currencyExchange:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-currencyexchange-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:currencyExchange:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:currencyExchange:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,101,52,40 | [ảnh](shots/rec-currencyexchange-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:currencyExchange:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,101,52,40 |  |
| rec:customer:edit | Thông tin | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 382,69,52,40 | [ảnh](shots/rec-customer-edit/edit-th-ng-tin-1440-dark-tabs.png) |
| rec:customer:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 382,69,52,40 |  |
| rec:customer:view | Thông tin | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 382,69,52,40 | [ảnh](shots/rec-customer-view/view-th-ng-tin-1440-dark-tabs.png) |
| rec:customer:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 382,69,52,40 |  |
| rec:customerGroup:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-customergroup-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:customerGroup:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:customerGroup:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-customergroup-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:customerGroup:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:dunning:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 728,69,52,40 | [ảnh](shots/rec-dunning-draft/edit-th-ng-tin-1780-light-tabs.png) |
| rec:dunning:draft | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 388,69,52,40 |  |
| rec:dunningType:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-dunningtype-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:dunningType:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:dunningType:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-dunningtype-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:dunningType:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:exchangeRateRevaluation:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 728,69,52,40 | [ảnh](shots/rec-exchangeraterevaluation-draft/edit-th-ng-tin-1780-light-tabs.png) |
| rec:exchangeRateRevaluation:draft | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 388,69,52,40 |  |
| rec:financeBook:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-financebook-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:financeBook:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:financeBook:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-financebook-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:financeBook:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:financialReportTemplate:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,101,52,40 | [ảnh](shots/rec-financialreporttemplate-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:financialReportTemplate:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,101,52,40 |  |
| rec:financialReportTemplate:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,101,52,40 | [ảnh](shots/rec-financialreporttemplate-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:financialReportTemplate:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,101,52,40 |  |
| rec:fiscalYear:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-fiscalyear-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:fiscalYear:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:industryType:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,101,52,40 | [ảnh](shots/rec-industrytype-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:industryType:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,101,52,40 |  |
| rec:industryType:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,101,52,40 | [ảnh](shots/rec-industrytype-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:industryType:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,101,52,40 |  |
| rec:item:edit | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 382,69,52,40 | [ảnh](shots/rec-item-edit/edit-th-ng-tin-1780-light-tabs.png) |
| rec:item:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 382,69,52,40 |  |
| rec:item:view | Thông tin | 1780, 1440, 1024, 768, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 382,69,52,40 | [ảnh](shots/rec-item-view/view-th-ng-tin-1780-light-tabs.png) |
| rec:item:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 382,69,52,40 |  |
| rec:itemGroup:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-itemgroup-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:itemGroup:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:itemGroup:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-itemgroup-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:itemGroup:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:itemTaxTemplate:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-itemtaxtemplate-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:itemTaxTemplate:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:itemTaxTemplate:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-itemtaxtemplate-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:itemTaxTemplate:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:journalEntry:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-dark-tabs.png) |
| rec:journalEntry:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-dark-tabs.png) |
| rec:journalEntry:approved | Bút toán | 1440, 390 | xem | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 |  |
| rec:journalEntry:approved | Bút toán | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 |  |
| rec:journalEntry:approved | Nhật ký | 1440, 390 | xem | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 |  |
| rec:journalEntry:approved | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 |  |
| rec:journalEntry:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-dark-tabs.png) |
| rec:journalEntry:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-dark-tabs.png) |
| rec:journalEntry:draft | Bút toán | 1440, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 |  |
| rec:journalEntry:draft | Bút toán | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 |  |
| rec:journalEntry:draft | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 |  |
| rec:journalEntry:draft | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 |  |
| rec:journalEntryTemplate:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-journalentrytemplate-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:journalEntryTemplate:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:journalEntryTemplate:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-journalentrytemplate-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:journalEntryTemplate:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:language:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-language-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:language:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:language:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-language-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:language:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:letterHead:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-letterhead-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:letterHead:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:letterHead:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-letterhead-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:letterHead:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:location:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-location-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:location:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:location:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-location-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:location:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:maintenanceTeam:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-maintenanceteam-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:maintenanceTeam:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:maintenanceTeam:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-maintenanceteam-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:maintenanceTeam:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:marketSegment:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-marketsegment-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:marketSegment:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:marketSegment:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-marketsegment-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:marketSegment:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:modeOfPayment:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-modeofpayment-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:modeOfPayment:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:modeOfPayment:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-modeofpayment-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:modeOfPayment:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:paymentEntry:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 | [ảnh](shots/rec-paymententry-approved/view-chi-ti-t-1440-dark-tabs.png) |
| rec:paymentEntry:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 | [ảnh](shots/rec-paymententry-approved/view-chi-ti-t-1440-dark-tabs.png) |
| rec:paymentEntry:approved | Bút toán | 1440, 390 | xem | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 |  |
| rec:paymentEntry:approved | Bút toán | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 |  |
| rec:paymentEntry:approved | Nhật ký | 1440, 390 | xem | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 |  |
| rec:paymentEntry:approved | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 |  |
| rec:paymentTerm:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-paymentterm-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:paymentTerm:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:paymentTerm:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-paymentterm-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:paymentTerm:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:paymentTermsTemplate:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 382,69,52,40 | [ảnh](shots/rec-paymenttermstemplate-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:paymentTermsTemplate:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 382,69,52,40 |  |
| rec:paymentTermsTemplate:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 382,69,52,40 | [ảnh](shots/rec-paymenttermstemplate-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:paymentTermsTemplate:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 382,69,52,40 |  |
| rec:priceList:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:priceList:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:priceList:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-pricelist-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:priceList:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:printHeading:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-printheading-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:printHeading:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:printHeading:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-printheading-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:printHeading:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:processDeferredAccounting:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 728,69,52,40 | [ảnh](shots/rec-processdeferredaccounting-approved/view-th-ng-tin-1780-light-tabs.png) |
| rec:processDeferredAccounting:approved | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 388,69,52,40 |  |
| rec:processDeferredAccounting:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 728,69,52,40 | [ảnh](shots/rec-processdeferredaccounting-draft/edit-th-ng-tin-1780-light-tabs.png) |
| rec:processDeferredAccounting:draft | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 388,69,52,40 |  |
| rec:processSubscription:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 728,69,52,40 | [ảnh](shots/rec-processsubscription-approved/view-th-ng-tin-1780-light-tabs.png) |
| rec:processSubscription:approved | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 388,69,52,40 |  |
| rec:processSubscription:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 728,69,52,40 | [ảnh](shots/rec-processsubscription-draft/edit-th-ng-tin-1780-light-tabs.png) |
| rec:processSubscription:draft | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 388,69,52,40 |  |
| rec:project:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-project-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:project:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:project:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-project-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:project:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:purchaseInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 | [ảnh](shots/rec-purchaseinvoice-approved/view-chi-ti-t-1440-dark-tabs.png) |
| rec:purchaseInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 | [ảnh](shots/rec-purchaseinvoice-approved/view-chi-ti-t-1440-dark-tabs.png) |
| rec:purchaseInvoice:approved | Bút toán | 1440, 390 | xem | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 |  |
| rec:purchaseInvoice:approved | Bút toán | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 |  |
| rec:purchaseInvoice:approved | Nhật ký | 1440, 390 | xem | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 |  |
| rec:purchaseInvoice:approved | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 |  |
| rec:purchaseInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 | [ảnh](shots/rec-purchaseinvoice-draft/edit-chi-ti-t-1440-dark-tabs.png) |
| rec:purchaseInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 | [ảnh](shots/rec-purchaseinvoice-draft/edit-chi-ti-t-1440-dark-tabs.png) |
| rec:purchaseInvoice:draft | Bút toán | 1440, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 |  |
| rec:purchaseInvoice:draft | Bút toán | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 |  |
| rec:purchaseInvoice:draft | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 |  |
| rec:purchaseInvoice:draft | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 |  |
| rec:purchaseTaxesAndChargesTemplate:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-purchasetaxesandchargestemplate-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:purchaseTaxesAndChargesTemplate:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:purchaseTaxesAndChargesTemplate:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-purchasetaxesandchargestemplate-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:purchaseTaxesAndChargesTemplate:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:repostAccountingLedger:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 728,69,52,40 | [ảnh](shots/rec-repostaccountingledger-draft/edit-th-ng-tin-1780-light-tabs.png) |
| rec:repostAccountingLedger:draft | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 388,69,52,40 |  |
| rec:repostPaymentLedger:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 728,69,52,40 | [ảnh](shots/rec-repostpaymentledger-draft/edit-th-ng-tin-1780-light-tabs.png) |
| rec:repostPaymentLedger:draft | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 388,69,52,40 |  |
| rec:salesInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-dark-tabs.png) |
| rec:salesInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-dark-tabs.png) |
| rec:salesInvoice:approved | Bút toán | 1440, 390 | xem | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 |  |
| rec:salesInvoice:approved | Bút toán | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 |  |
| rec:salesInvoice:approved | Nhật ký | 1440, 390 | xem | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 |  |
| rec:salesInvoice:approved | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 |  |
| rec:salesInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-dark-tabs.png) |
| rec:salesInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-dark-tabs.png) |
| rec:salesInvoice:draft | Bút toán | 1440, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 |  |
| rec:salesInvoice:draft | Bút toán | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 |  |
| rec:salesInvoice:draft | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 |  |
| rec:salesInvoice:draft | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 |  |
| rec:salesTaxesAndChargesTemplate:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 382,69,52,40 | [ảnh](shots/rec-salestaxesandchargestemplate-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:salesTaxesAndChargesTemplate:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 382,69,52,40 |  |
| rec:salesTaxesAndChargesTemplate:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 382,69,52,40 | [ảnh](shots/rec-salestaxesandchargestemplate-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:salesTaxesAndChargesTemplate:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 382,69,52,40 |  |
| rec:supplier:edit | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 856,69,52,40 | [ảnh](shots/rec-supplier-edit/edit-th-ng-tin-1780-light-tabs.png) |
| rec:supplier:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:supplier:view | Thông tin | 1780, 1440, 1024, 768, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 856,69,52,40 | [ảnh](shots/rec-supplier-view/view-th-ng-tin-1780-light-tabs.png) |
| rec:supplier:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:supplierGroup:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-suppliergroup-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:supplierGroup:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:supplierGroup:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-suppliergroup-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:supplierGroup:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:taxCategory:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-taxcategory-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:taxCategory:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:taxCategory:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-taxcategory-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:taxCategory:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:termsAndConditions:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-termsandconditions-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:termsAndConditions:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:termsAndConditions:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 | [ảnh](shots/rec-termsandconditions-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:termsAndConditions:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 516,69,52,40 |  |
| rec:territory:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-territory-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:territory:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:territory:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-territory-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:territory:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:unreconcilePayment:approved | Chi tiết | 1780, 1440, 1024, 768, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 713,69,52,40 | [ảnh](shots/rec-unreconcilepayment-approved/view-chi-ti-t-1780-light-tabs.png) |
| rec:unreconcilePayment:approved | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 373,69,52,40 |  |
| rec:uom:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-uom-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:uom:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:uom:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-uom-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:uom:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:uomCategory:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-uomcategory-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:uomCategory:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:uomCategory:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 | [ảnh](shots/rec-uomcategory-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:uomCategory:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 868,69,52,40 |  |
| rec:warehouse:edit | Thông tin | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 382,69,52,40 | [ảnh](shots/rec-warehouse-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:warehouse:edit | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 382,69,52,40 |  |
| rec:warehouse:view | Thông tin | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 382,69,52,40 | [ảnh](shots/rec-warehouse-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:warehouse:view | Nhật ký | 1440, 390 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 382,69,52,40 |  |

### Mục 10b: danh mục giữ nguyên (cấu hình cột, kéo cột, cột cuối, thanh cuộn)

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting-accounting-dimension-filters | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,240,1434,224 | [ảnh](shots/list-accounting-accounting-dimension-filters/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-accounting-dimension-filters | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,240,1434,224 | [ảnh](shots/list-accounting-accounting-dimension-filters/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-accounting-dimensions | chính | 1440 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,240,1094,253 | [ảnh](shots/list-accounting-accounting-dimensions/view-ch-nh-1440-light-keeplist.png) |
| list:accounting-accounting-dimensions | chính | 1440 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,240,1094,253 | [ảnh](shots/list-accounting-accounting-dimensions/view-ch-nh-1440-light-keeplist.png) |
| list:accounting-accounting-periods | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-accounting-periods/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-accounting-periods | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-accounting-periods/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-asset-capitalizations | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-asset-capitalizations/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-asset-capitalizations | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-asset-capitalizations/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-asset-maintenances | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,216,1434,224 | [ảnh](shots/list-accounting-asset-maintenances/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-asset-maintenances | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,216,1434,224 | [ảnh](shots/list-accounting-asset-maintenances/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-asset-repairs | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-asset-repairs/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-asset-repairs | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-asset-repairs/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-asset-shift-factors | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-asset-shift-factors/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-asset-shift-factors | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-asset-shift-factors/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-asset-shifts | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-asset-shifts/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-asset-shifts | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-asset-shifts/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-asset-value-adjustments | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-asset-value-adjustments/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-asset-value-adjustments | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-asset-value-adjustments/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-auto-reconciliations | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-auto-reconciliations/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-auto-reconciliations | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-auto-reconciliations/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-auto-repeats | chính | 1780, 1440, 1024 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,240,1434,224 | [ảnh](shots/list-accounting-auto-repeats/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-auto-repeats | chính | 1780, 1440, 1024 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,240,1434,224 | [ảnh](shots/list-accounting-auto-repeats/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-bank-account-balances | chính | 1780, 1440, 1024 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-bank-account-balances/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-bank-account-balances | chính | 1780, 1440, 1024 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-bank-account-balances/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-bank-account-subtypes | chính | 1780, 1440, 1024 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-bank-account-subtypes/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-bank-account-subtypes | chính | 1780, 1440, 1024 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-bank-account-subtypes/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-bank-account-types | chính | 1780, 1440, 1024 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-bank-account-types/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-bank-account-types | chính | 1780, 1440, 1024 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-bank-account-types/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-bank-guarantees | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-bank-guarantees/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-bank-guarantees | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-bank-guarantees/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-bank-transaction-rules | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-bank-transaction-rules/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-bank-transaction-rules | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-bank-transaction-rules/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-bank-transactions | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,218,1434,97 | [ảnh](shots/list-accounting-bank-transactions/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-bank-transactions | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,218,1434,97 | [ảnh](shots/list-accounting-bank-transactions/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-budgets | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-budgets/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-budgets | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-budgets/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-cost-center-allocations | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-cost-center-allocations/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-cost-center-allocations | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-cost-center-allocations/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-dunning-types | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-dunning-types/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-dunning-types | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-dunning-types/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-dunnings | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-dunnings/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-dunnings | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-dunnings/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-exchange-rate-revaluations | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-exchange-rate-revaluations/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-exchange-rate-revaluations | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-exchange-rate-revaluations/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-finance-books | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-finance-books/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-finance-books | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-finance-books/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-journal-entry-templates | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,240,1434,224 | [ảnh](shots/list-accounting-journal-entry-templates/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-journal-entry-templates | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,240,1434,224 | [ảnh](shots/list-accounting-journal-entry-templates/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-letter-heads | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,216,1434,224 | [ảnh](shots/list-accounting-letter-heads/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-letter-heads | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,216,1434,224 | [ảnh](shots/list-accounting-letter-heads/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-maintenance-logs | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-maintenance-logs/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-maintenance-logs | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-maintenance-logs/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-maintenance-teams | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-maintenance-teams/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-maintenance-teams | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-maintenance-teams/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-payment-requests | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,218,1434,97 | [ảnh](shots/list-accounting-payment-requests/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-payment-requests | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,218,1434,97 | [ảnh](shots/list-accounting-payment-requests/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-period-closings | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-period-closings/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-period-closings | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-period-closings/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-print-headings | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-print-headings/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-print-headings | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-print-headings/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-repost-accounting-ledgers | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-repost-accounting-ledgers/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-repost-accounting-ledgers | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-repost-accounting-ledgers/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-repost-payment-ledgers | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-repost-payment-ledgers/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-repost-payment-ledgers | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,222,1434,97 | [ảnh](shots/list-accounting-repost-payment-ledgers/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-subscription-plans | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,216,1434,224 | [ảnh](shots/list-accounting-subscription-plans/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-subscription-plans | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,216,1434,224 | [ảnh](shots/list-accounting-subscription-plans/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-subscriptions | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,216,1434,224 | [ảnh](shots/list-accounting-subscriptions/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-subscriptions | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,216,1434,224 | [ảnh](shots/list-accounting-subscriptions/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-tax-categories | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,240,1434,224 | [ảnh](shots/list-accounting-tax-categories/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-tax-categories | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,240,1434,224 | [ảnh](shots/list-accounting-tax-categories/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-tax-rules | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,264,1434,224 | [ảnh](shots/list-accounting-tax-rules/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-tax-rules | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,264,1434,224 | [ảnh](shots/list-accounting-tax-rules/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-terms-and-conditions | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu nút cấu hình cột (Settings2) | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-terms-and-conditions/view-ch-nh-1780-light-keeplist.png) |
| list:accounting-terms-and-conditions | chính | 1780, 1440, 1024, 768 | xem | Bảng thiếu tay nắm kéo cột | `div[data-slot=data-table]` | 314,216,1434,201 | [ảnh](shots/list-accounting-terms-and-conditions/view-ch-nh-1780-light-keeplist.png) |

### Luật 16: đoạn dài căn trái

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting-reports-dimension-balance | chính | 390 | xem | (nghi) Đoạn chữ nhiều dòng căn phải (luật: căn trái dưới nhãn) (×11) | `div[data-slot=report-card] > div.flex > span.min-w-0 > a.inline-flex` | 275,453,80,44 | [ảnh](shots/list-accounting-reports-dimension-balance/view-ch-nh-390-light-align.png) |
| rec:itemTaxTemplate:edit | Thông tin | 1440 | soạn | (nghi) Đoạn chữ nhiều dòng căn phải (luật: căn trái dưới nhãn) | `section[data-slot=lines-editor] > div.min-w-0 > div.grid > span.relative` | 822,341,112,28 | [ảnh](shots/rec-itemtaxtemplate-edit/edit-th-ng-tin-1440-light-align.png) |
| rec:priceList:edit | Thông tin | 1440 | soạn | (nghi) Đoạn chữ nhiều dòng căn phải (luật: căn trái dưới nhãn) | `section[data-slot=lines-editor] > div.min-w-0 > div.grid > span.relative` | 828,283,160,28 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-1440-light-align.png) |

### Luật 17: mỗi thông tin một lần

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:accountingPeriod:view | Thông tin | 1440, 390 | xem | (nghi) Số/ngày "05/12/2026" in 2 lần (nghi trùng): "05/12/2026" và "05/12/2026" [vị trí 2: div[data-slot=catalog-grid] > dl.flex > dd.min-w-0 > span.tabular-nums] | `div[data-slot=catalog-grid] > dl.flex > dd.min-w-0 > span.tabular-nums` | 441,222,82,17 | [ảnh](shots/rec-accountingperiod-view/view-th-ng-tin-1440-light-printedtwice.png) |
| rec:asset:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | (nghi) Số/ngày "02/12/2026" in 3 lần (nghi trùng): "02/12/2026" và "02/12/2026" [vị trí 2: div[data-slot=doc-field] > p.min-h-8] | `div[data-slot=doc-field] > p.min-h-8` | 1033,477,174,32 | [ảnh](shots/rec-asset-approved/view-th-ng-tin-1780-light-printedtwice.png) |
| rec:asset:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | (nghi) Số/ngày "10.000.000" in 3 lần (nghi trùng): "10.000.000" và "10.000.000" [vị trí 2: div[data-slot=doc-field] > p.min-h-8] | `div[data-slot=doc-field] > p.min-h-8` | 653,549,364,32 | [ảnh](shots/rec-asset-approved/view-th-ng-tin-1780-light-printedtwice.png) |
| rec:financialReportTemplate:edit | Thông tin | 1440, 390 | soạn | (nghi) Số/ngày "1.000" in 2 lần (nghi trùng): "-1.000" và "(1.000)" [vị trí 2: button[data-slot=toggle-group-item]] | `button[data-slot=toggle-group-item]` | 773,341,61,32 | [ảnh](shots/rec-financialreporttemplate-edit/edit-th-ng-tin-1440-light-printedtwice.png) |
| rec:processDeferredAccounting:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | (nghi) Số/ngày "04/12/2026" in 2 lần (nghi trùng): "04/12/2026" và "04/12/2026" [vị trí 2: div[data-slot=doc-field] > p.min-h-8] | `div[data-slot=doc-field] > p.min-h-8` | 1033,165,364,32 | [ảnh](shots/rec-processdeferredaccounting-approved/view-th-ng-tin-1780-light-printedtwice.png) |
| rec:purchaseInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | (nghi) Số/ngày "02/12/2026" in 2 lần (nghi trùng): "02/12/2026" và "02/12/2026" [vị trí 2: dl[data-slot=doc-meta] > div.min-w-0 > dd.text-sm] | `dl[data-slot=doc-meta] > div.min-w-0 > dd.text-sm` | 690,155,176,20 | [ảnh](shots/rec-purchaseinvoice-approved/view-chi-ti-t-1440-dark-printedtwice.png) |
| rec:salesInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | (nghi) Số/ngày "05/12/2026" in 2 lần (nghi trùng): "05/12/2026" và "05/12/2026" [vị trí 2: dl[data-slot=doc-meta] > div.min-w-0 > dd.text-sm] | `dl[data-slot=doc-meta] > div.min-w-0 > dd.text-sm` | 690,155,176,20 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-dark-printedtwice.png) |

### Luật 18: trường vô nghĩa không vẽ

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:asset:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Công tắc đang tắt vẫn được vẽ ở màn xem | `span[data-slot=switch]` | 1033,364,32,18 | [ảnh](shots/rec-asset-approved/view-th-ng-tin-1780-light-switchoff.png) |
| rec:purchaseInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Công tắc đang tắt vẫn được vẽ ở màn xem | `span[data-slot=switch]` | 499,296,32,18 | [ảnh](shots/rec-purchaseinvoice-approved/view-chi-ti-t-1440-dark-switchoff.png) |

### Luật 20: cỡ chữ trong thang

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-font.png) |
| list:accounting | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,83,32 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-font.png) |
| list:accounting | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (×3) | `div[data-slot=stat-tile] > span.flex > span.font-heading` | 371,287,398,32 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-font.png) |
| list:accounting-account-categories | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-account-categories/view-ch-nh-1440-light-font.png) |
| list:accounting-account-categories | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,171,32 | [ảnh](shots/list-accounting-account-categories/view-ch-nh-1440-light-font.png) |
| list:accounting-accounting-dimension-filters | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-accounting-dimension-filters/view-ch-nh-1780-light-font.png) |
| list:accounting-accounting-dimension-filters | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,217,32 | [ảnh](shots/list-accounting-accounting-dimension-filters/view-ch-nh-1780-light-font.png) |
| list:accounting-accounting-dimension-filters | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 951,341,161,25 | [ảnh](shots/list-accounting-accounting-dimension-filters/view-ch-nh-1780-light-font.png) |
| list:accounting-accounting-dimensions | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-accounting-dimensions/view-ch-nh-1440-light-font.png) |
| list:accounting-accounting-dimensions | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,149,32 | [ảnh](shots/list-accounting-accounting-dimensions/view-ch-nh-1440-light-font.png) |
| list:accounting-accounting-dimensions | chính | 1440, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 727,341,267,25 | [ảnh](shots/list-accounting-accounting-dimensions/view-ch-nh-1440-light-font.png) |
| list:accounting-accounting-periods | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-accounting-periods/view-ch-nh-1780-light-font.png) |
| list:accounting-accounting-periods | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,115,32 | [ảnh](shots/list-accounting-accounting-periods/view-ch-nh-1780-light-font.png) |
| list:accounting-accounting-periods | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 957,317,148,25 | [ảnh](shots/list-accounting-accounting-periods/view-ch-nh-1780-light-font.png) |
| list:accounting-accounts | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-accounts/view-ch-nh-1440-light-font.png) |
| list:accounting-accounts | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,191,32 | [ảnh](shots/list-accounting-accounts/view-ch-nh-1440-light-font.png) |
| list:accounting-asset-capitalizations | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-asset-capitalizations/view-ch-nh-1780-light-font.png) |
| list:accounting-asset-categories | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-asset-categories/view-ch-nh-1440-light-font.png) |
| list:accounting-asset-categories | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,142,32 | [ảnh](shots/list-accounting-asset-categories/view-ch-nh-1440-light-font.png) |
| list:accounting-asset-maintenances | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-asset-maintenances/view-ch-nh-1780-light-font.png) |
| list:accounting-asset-maintenances | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,144,32 | [ảnh](shots/list-accounting-asset-maintenances/view-ch-nh-1780-light-font.png) |
| list:accounting-asset-maintenances | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 956,317,150,25 | [ảnh](shots/list-accounting-asset-maintenances/view-ch-nh-1780-light-font.png) |
| list:accounting-asset-movements | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-asset-movements/view-ch-nh-1780-light-font.png) |
| list:accounting-asset-repairs | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-asset-repairs/view-ch-nh-1780-light-font.png) |
| list:accounting-asset-shift-factors | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-asset-shift-factors/view-ch-nh-1780-light-font.png) |
| list:accounting-asset-shift-factors | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,93,32 | [ảnh](shots/list-accounting-asset-shift-factors/view-ch-nh-1780-light-font.png) |
| list:accounting-asset-shift-factors | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 949,317,165,25 | [ảnh](shots/list-accounting-asset-shift-factors/view-ch-nh-1780-light-font.png) |
| list:accounting-asset-shifts | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-asset-shifts/view-ch-nh-1780-light-font.png) |
| list:accounting-asset-value-adjustments | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-asset-value-adjustments/view-ch-nh-1780-light-font.png) |
| list:accounting-assets | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-assets/view-ch-nh-1780-light-font.png) |
| list:accounting-auto-reconciliations | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-auto-reconciliations/view-ch-nh-1780-light-font.png) |
| list:accounting-auto-repeats | chính | 1780, 1440, 1024 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-auto-repeats/view-ch-nh-1780-light-font.png) |
| list:accounting-auto-repeats | chính | 1780, 1440, 1024 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,158,32 | [ảnh](shots/list-accounting-auto-repeats/view-ch-nh-1780-light-font.png) |
| list:accounting-auto-repeats | chính | 1780, 1440, 1024 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 960,341,143,25 | [ảnh](shots/list-accounting-auto-repeats/view-ch-nh-1780-light-font.png) |
| list:accounting-bank-account-balances | chính | 1780, 1440, 1024 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-bank-account-balances/view-ch-nh-1780-light-font.png) |
| list:accounting-bank-account-balances | chính | 1780, 1440, 1024 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,276,32 | [ảnh](shots/list-accounting-bank-account-balances/view-ch-nh-1780-light-font.png) |
| list:accounting-bank-account-balances | chính | 1780, 1440, 1024 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 930,317,202,25 | [ảnh](shots/list-accounting-bank-account-balances/view-ch-nh-1780-light-font.png) |
| list:accounting-bank-account-subtypes | chính | 1780, 1440, 1024 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-bank-account-subtypes/view-ch-nh-1780-light-font.png) |
| list:accounting-bank-account-subtypes | chính | 1780, 1440, 1024 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,325,32 | [ảnh](shots/list-accounting-bank-account-subtypes/view-ch-nh-1780-light-font.png) |
| list:accounting-bank-account-subtypes | chính | 1780, 1440, 1024 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 866,317,330,25 | [ảnh](shots/list-accounting-bank-account-subtypes/view-ch-nh-1780-light-font.png) |
| list:accounting-bank-account-types | chính | 1780, 1440, 1024 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-bank-account-types/view-ch-nh-1780-light-font.png) |
| list:accounting-bank-account-types | chính | 1780, 1440, 1024 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,272,32 | [ảnh](shots/list-accounting-bank-account-types/view-ch-nh-1780-light-font.png) |
| list:accounting-bank-account-types | chính | 1780, 1440, 1024 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 888,317,287,25 | [ảnh](shots/list-accounting-bank-account-types/view-ch-nh-1780-light-font.png) |
| list:accounting-bank-accounts | chính | 1780, 1440, 1024 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-bank-accounts/view-ch-nh-1780-light-font.png) |
| list:accounting-bank-accounts | chính | 1780, 1440, 1024 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,227,32 | [ảnh](shots/list-accounting-bank-accounts/view-ch-nh-1780-light-font.png) |
| list:accounting-bank-clearance | chính | 1780, 1440, 1024 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-bank-clearance/view-ch-nh-1780-light-font.png) |
| list:accounting-bank-guarantees | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-bank-guarantees/view-ch-nh-1780-light-font.png) |
| list:accounting-bank-reconciliation | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-bank-reconciliation/view-ch-nh-1780-light-font.png) |
| list:accounting-bank-statements | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-bank-statements/view-ch-nh-1780-light-font.png) |
| list:accounting-bank-transaction-rules | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-bank-transaction-rules/view-ch-nh-1780-light-font.png) |
| list:accounting-bank-transaction-rules | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,273,32 | [ảnh](shots/list-accounting-bank-transaction-rules/view-ch-nh-1780-light-font.png) |
| list:accounting-bank-transaction-rules | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 887,317,289,25 | [ảnh](shots/list-accounting-bank-transaction-rules/view-ch-nh-1780-light-font.png) |
| list:accounting-bank-transactions | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-bank-transactions/view-ch-nh-1780-light-font.png) |
| list:accounting-banks | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-banks/view-ch-nh-1440-light-font.png) |
| list:accounting-banks | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,119,32 | [ảnh](shots/list-accounting-banks/view-ch-nh-1440-light-font.png) |
| list:accounting-budgets | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-budgets/view-ch-nh-1780-light-font.png) |
| list:accounting-cost-center-allocations | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-cost-center-allocations/view-ch-nh-1780-light-font.png) |
| list:accounting-cost-centers | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-cost-centers/view-ch-nh-1440-light-font.png) |
| list:accounting-cost-centers | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,189,32 | [ảnh](shots/list-accounting-cost-centers/view-ch-nh-1440-light-font.png) |
| list:accounting-countries | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-countries/view-ch-nh-1780-light-font.png) |
| list:accounting-countries | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,97,32 | [ảnh](shots/list-accounting-countries/view-ch-nh-1780-light-font.png) |
| list:accounting-currencies | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-currencies/view-ch-nh-1440-light-font.png) |
| list:accounting-currencies | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,73,32 | [ảnh](shots/list-accounting-currencies/view-ch-nh-1440-light-font.png) |
| list:accounting-currency-exchanges | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-currency-exchanges/view-ch-nh-1440-light-font.png) |
| list:accounting-currency-exchanges | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,66,32 | [ảnh](shots/list-accounting-currency-exchanges/view-ch-nh-1440-light-font.png) |
| list:accounting-dunning-types | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-dunning-types/view-ch-nh-1780-light-font.png) |
| list:accounting-dunning-types | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,139,32 | [ảnh](shots/list-accounting-dunning-types/view-ch-nh-1780-light-font.png) |
| list:accounting-dunning-types | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 935,317,192,25 | [ảnh](shots/list-accounting-dunning-types/view-ch-nh-1780-light-font.png) |
| list:accounting-dunnings | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-dunnings/view-ch-nh-1780-light-font.png) |
| list:accounting-exchange-rate-revaluations | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-exchange-rate-revaluations/view-ch-nh-1780-light-font.png) |
| list:accounting-finance-books | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-finance-books/view-ch-nh-1780-light-font.png) |
| list:accounting-finance-books | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,126,32 | [ảnh](shots/list-accounting-finance-books/view-ch-nh-1780-light-font.png) |
| list:accounting-finance-books | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 938,317,187,25 | [ảnh](shots/list-accounting-finance-books/view-ch-nh-1780-light-font.png) |
| list:accounting-financial-report-templates | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-financial-report-templates/view-ch-nh-1440-light-font.png) |
| list:accounting-financial-report-templates | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,165,32 | [ảnh](shots/list-accounting-financial-report-templates/view-ch-nh-1440-light-font.png) |
| list:accounting-fiscal-years | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-fiscal-years/view-ch-nh-1440-light-font.png) |
| list:accounting-fiscal-years | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,148,32 | [ảnh](shots/list-accounting-fiscal-years/view-ch-nh-1440-light-font.png) |
| list:accounting-item-tax-templates | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-item-tax-templates/view-ch-nh-1440-light-font.png) |
| list:accounting-item-tax-templates | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,264,32 | [ảnh](shots/list-accounting-item-tax-templates/view-ch-nh-1440-light-font.png) |
| list:accounting-journal-entries | chính | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-journal-entries/view-ch-nh-1440-dark-font.png) |
| list:accounting-journal-entry-templates | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-journal-entry-templates/view-ch-nh-1780-light-font.png) |
| list:accounting-journal-entry-templates | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,143,32 | [ảnh](shots/list-accounting-journal-entry-templates/view-ch-nh-1780-light-font.png) |
| list:accounting-journal-entry-templates | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 946,341,170,25 | [ảnh](shots/list-accounting-journal-entry-templates/view-ch-nh-1780-light-font.png) |
| list:accounting-languages | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-languages/view-ch-nh-1440-light-font.png) |
| list:accounting-languages | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,108,32 | [ảnh](shots/list-accounting-languages/view-ch-nh-1440-light-font.png) |
| list:accounting-ledger-merges | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-ledger-merges/view-ch-nh-1780-light-font.png) |
| list:accounting-ledger-merges | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 314,80,150,32 | [ảnh](shots/list-accounting-ledger-merges/view-ch-nh-1780-light-font.png) |
| list:accounting-letter-heads | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-letter-heads/view-ch-nh-1780-light-font.png) |
| list:accounting-letter-heads | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,86,32 | [ảnh](shots/list-accounting-letter-heads/view-ch-nh-1780-light-font.png) |
| list:accounting-letter-heads | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 951,317,160,25 | [ảnh](shots/list-accounting-letter-heads/view-ch-nh-1780-light-font.png) |
| list:accounting-locations | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-locations/view-ch-nh-1440-light-font.png) |
| list:accounting-locations | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,48,32 | [ảnh](shots/list-accounting-locations/view-ch-nh-1440-light-font.png) |
| list:accounting-maintenance-logs | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-maintenance-logs/view-ch-nh-1780-light-font.png) |
| list:accounting-maintenance-teams | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-maintenance-teams/view-ch-nh-1780-light-font.png) |
| list:accounting-maintenance-teams | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,110,32 | [ảnh](shots/list-accounting-maintenance-teams/view-ch-nh-1780-light-font.png) |
| list:accounting-maintenance-teams | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 959,317,145,25 | [ảnh](shots/list-accounting-maintenance-teams/view-ch-nh-1780-light-font.png) |
| list:accounting-modes-of-payment | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-modes-of-payment/view-ch-nh-1440-light-font.png) |
| list:accounting-modes-of-payment | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,227,32 | [ảnh](shots/list-accounting-modes-of-payment/view-ch-nh-1440-light-font.png) |
| list:accounting-opening-invoices | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-opening-invoices/view-ch-nh-1780-light-font.png) |
| list:accounting-payment-entries | chính | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-payment-entries/view-ch-nh-1440-dark-font.png) |
| list:accounting-payment-requests | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-payment-requests/view-ch-nh-1780-light-font.png) |
| list:accounting-payment-terms | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-payment-terms/view-ch-nh-1440-light-font.png) |
| list:accounting-payment-terms | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,245,32 | [ảnh](shots/list-accounting-payment-terms/view-ch-nh-1440-light-font.png) |
| list:accounting-payment-terms-templates | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-payment-terms-templates/view-ch-nh-1440-light-font.png) |
| list:accounting-payment-terms-templates | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,296,32 | [ảnh](shots/list-accounting-payment-terms-templates/view-ch-nh-1440-light-font.png) |
| list:accounting-period-closings | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-period-closings/view-ch-nh-1780-light-font.png) |
| list:accounting-print-headings | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-print-headings/view-ch-nh-1780-light-font.png) |
| list:accounting-print-headings | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,105,32 | [ảnh](shots/list-accounting-print-headings/view-ch-nh-1780-light-font.png) |
| list:accounting-print-headings | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 946,317,170,25 | [ảnh](shots/list-accounting-print-headings/view-ch-nh-1780-light-font.png) |
| list:accounting-process-deferred | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-process-deferred/view-ch-nh-1780-light-font.png) |
| list:accounting-process-subscriptions | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-process-subscriptions/view-ch-nh-1780-light-font.png) |
| list:accounting-projects | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-projects/view-ch-nh-1440-light-font.png) |
| list:accounting-projects | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,64,32 | [ảnh](shots/list-accounting-projects/view-ch-nh-1440-light-font.png) |
| list:accounting-purchase-tax-templates | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-purchase-tax-templates/view-ch-nh-1440-light-font.png) |
| list:accounting-purchase-tax-templates | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,217,32 | [ảnh](shots/list-accounting-purchase-tax-templates/view-ch-nh-1440-light-font.png) |
| list:accounting-reconciliation | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-reconciliation/view-ch-nh-1780-light-font.png) |
| list:accounting-reports-aging-payable | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-aging-payable/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-aging-receivable | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-reports-aging-receivable/view-ch-nh-1780-light-font.png) |
| list:accounting-reports-asset-balances | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-asset-balances/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-asset-depreciation-ledger | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-asset-depreciation-ledger/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-asset-depreciation-ledger | chính | 1440, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 764,292,193,25 | [ảnh](shots/list-accounting-reports-asset-depreciation-ledger/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-asset-register | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-asset-register/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-asset-register | chính | 1440, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 772,292,178,25 | [ảnh](shots/list-accounting-reports-asset-register/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-audit-books | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-audit-books/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-audit-books | chính | 1440, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 829,341,63,25 | [ảnh](shots/list-accounting-reports-audit-books/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-balance-sheet | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-reports-balance-sheet/view-ch-nh-1780-light-font.png) |
| list:accounting-reports-balance-sheet | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×3) | `div.flex > div.flex > span.min-w-0 > a.inline-flex` | 73,723,57,44 |  |
| list:accounting-reports-balance-sheet | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×12) | `span.min-w-0 > a.inline-flex > span.min-w-0 > span.tabular-nums` | 41,835,33,20 |  |
| list:accounting-reports-balance-sheet | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×6) | `span.min-w-0 > a.inline-flex > span.min-w-0 > span.font-normal` | 80,835,71,20 |  |
| list:accounting-reports-balance-sheet | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×6) | `span.min-w-0 > a.inline-flex > span.min-w-0 > span` | 124,935,178,20 |  |
| list:accounting-reports-balance-sheet | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×3) | `div[data-slot=statement-row] > div.flex > div.flex > span.min-w-0` | 29,1535,326,25 |  |
| list:accounting-reports-bank-reconciliation | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-bank-reconciliation/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-budget-variance | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-budget-variance/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-budget-variance | chính | 1440, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 701,332,321,25 | [ảnh](shots/list-accounting-reports-budget-variance/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-cash-flow | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-cash-flow/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-cash-flow | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×7) | `div[data-slot=statement-row] > div.flex > div.flex > span.min-w-0` | 29,747,326,25 | [ảnh](shots/list-accounting-reports-cash-flow/view-ch-nh-390-light-font.png) |
| list:accounting-reports-cash-flow | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×8) | `div.flex > div.flex > span.min-w-0 > a.inline-flex` | 29,824,128,44 | [ảnh](shots/list-accounting-reports-cash-flow/view-ch-nh-390-light-font.png) |
| list:accounting-reports-day-book | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-day-book/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-dimension-balance | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-dimension-balance/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-general-ledger | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-1780-light-font.png) |
| list:accounting-reports-general-ledger | chính | 1780, 1440, 1024, 768 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×2) | `dl[data-slot=ledger-summary] > div.flex > dd.truncate` | 327,217,689,25 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-1780-light-font.png) |
| list:accounting-reports-gross-net | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-gross-net/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-gross-net | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×2) | `div[data-slot=statement-row] > div.flex > div.flex > span.min-w-0` | 29,335,326,25 | [ảnh](shots/list-accounting-reports-gross-net/view-ch-nh-390-light-font.png) |
| list:accounting-reports-gross-net | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×2) | `div.flex > div.flex > span.min-w-0 > a.inline-flex` | 73,412,225,44 | [ảnh](shots/list-accounting-reports-gross-net/view-ch-nh-390-light-font.png) |
| list:accounting-reports-gross-net | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×6) | `span.min-w-0 > a.inline-flex > span.min-w-0 > span.tabular-nums` | 41,514,33,20 | [ảnh](shots/list-accounting-reports-gross-net/view-ch-nh-390-light-font.png) |
| list:accounting-reports-gross-net | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×4) | `span.min-w-0 > a.inline-flex > span.min-w-0 > span.font-normal` | 41,514,307,45 | [ảnh](shots/list-accounting-reports-gross-net/view-ch-nh-390-light-font.png) |
| list:accounting-reports-gross-net | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×2) | `span.min-w-0 > a.inline-flex > span.min-w-0 > span` | 124,730,141,20 | [ảnh](shots/list-accounting-reports-gross-net/view-ch-nh-390-light-font.png) |
| list:accounting-reports-party-ledger | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-party-ledger/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-party-ledger | chính | 1440 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×4) | `dl[data-slot=ledger-summary] > div.flex > dd.truncate` | 327,221,248,25 | [ảnh](shots/list-accounting-reports-party-ledger/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-party-summary | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-party-summary/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-profit-and-loss | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-profit-and-loss/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-profit-and-loss | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×2) | `div.flex > div.flex > span.min-w-0 > a.inline-flex` | 73,723,225,44 | [ảnh](shots/list-accounting-reports-profit-and-loss/view-ch-nh-390-light-font.png) |
| list:accounting-reports-profit-and-loss | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×6) | `span.min-w-0 > a.inline-flex > span.min-w-0 > span.tabular-nums` | 41,825,33,20 | [ảnh](shots/list-accounting-reports-profit-and-loss/view-ch-nh-390-light-font.png) |
| list:accounting-reports-profit-and-loss | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×4) | `span.min-w-0 > a.inline-flex > span.min-w-0 > span.font-normal` | 41,825,307,45 | [ảnh](shots/list-accounting-reports-profit-and-loss/view-ch-nh-390-light-font.png) |
| list:accounting-reports-profit-and-loss | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×3) | `div[data-slot=statement-row] > div.flex > div.flex > span.min-w-0` | 29,929,326,25 | [ảnh](shots/list-accounting-reports-profit-and-loss/view-ch-nh-390-light-font.png) |
| list:accounting-reports-profit-and-loss | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×2) | `span.min-w-0 > a.inline-flex > span.min-w-0 > span` | 124,1122,141,20 | [ảnh](shots/list-accounting-reports-profit-and-loss/view-ch-nh-390-light-font.png) |
| list:accounting-reports-profitability | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-profitability/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-ratios | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-ratios/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-report-runs | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-report-runs/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-report-runs | chính | 1440, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 778,292,166,25 | [ảnh](shots/list-accounting-reports-report-runs/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-tax-statement | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-tax-statement/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-tax-statement | chính | 1440 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×4) | `dl[data-slot=tax-summary] > div.flex > dd.truncate` | 327,265,248,25 | [ảnh](shots/list-accounting-reports-tax-statement/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-trial-balance | chính | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-trial-balance/view-ch-nh-1440-dark-font.png) |
| list:accounting-reports-trial-balance | chính | 390d, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×4) | `div[data-slot=trial-row] > span.flex > span.min-w-0 > span.font-semibold` | 77,261,57,20 | [ảnh](shots/list-accounting-reports-trial-balance/view-ch-nh-390-dark-font.png) |
| list:accounting-reports-trial-balance | chính | 390d, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×12) | `a[data-slot=account-link] > span.tabular-nums` | 89,403,33,20 | [ảnh](shots/list-accounting-reports-trial-balance/view-ch-nh-390-dark-font.png) |
| list:accounting-reports-trial-balance | chính | 390d, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×6) | `a[data-slot=account-link] > span.font-normal` | 127,403,71,20 | [ảnh](shots/list-accounting-reports-trial-balance/view-ch-nh-390-dark-font.png) |
| list:accounting-reports-trial-balance | chính | 390d, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×6) | `a[data-slot=account-link] > span` | 126,545,178,20 | [ảnh](shots/list-accounting-reports-trial-balance/view-ch-nh-390-dark-font.png) |
| list:accounting-reports-tt99-b01 | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-tt99-b01/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-tt99-b01 | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×20) | `div[data-slot=tt99-row] > span.flex > span.min-w-0` | 29,303,192,25 | [ảnh](shots/list-accounting-reports-tt99-b01/view-ch-nh-390-light-font.png) |
| list:accounting-reports-tt99-b02 | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-tt99-b02/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-tt99-b02 | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×10) | `div[data-slot=tt99-row] > span.flex > span.min-w-0` | 29,381,277,50 | [ảnh](shots/list-accounting-reports-tt99-b02/view-ch-nh-390-light-font.png) |
| list:accounting-reports-tt99-b03 | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-tt99-b03/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-tt99-b03 | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×11) | `div[data-slot=tt99-row] > span.flex > span.min-w-0` | 29,381,186,25 | [ảnh](shots/list-accounting-reports-tt99-b03/view-ch-nh-390-light-font.png) |
| list:accounting-reports-vat-return | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-reports-vat-return/view-ch-nh-1440-light-font.png) |
| list:accounting-reports-vat-return | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×24) | `div[data-slot=vat-row] > span.flex > span.break-words` | 29,531,326,50 | [ảnh](shots/list-accounting-reports-vat-return/view-ch-nh-390-light-font.png) |
| list:accounting-reports-vat-return | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=vat-row] > span.font-medium` | 29,607,326,25 | [ảnh](shots/list-accounting-reports-vat-return/view-ch-nh-390-light-font.png) |
| list:accounting-reports-vat-return | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×11) | `a[data-slot=vat-drill] > span.tabular-nums` | 257,1009,98,25 | [ảnh](shots/list-accounting-reports-vat-return/view-ch-nh-390-light-font.png) |
| list:accounting-reports-vat-return | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×11) | `div[data-slot=vat-row] > span.flex > span.tabular-nums` | 344,1212,11,25 | [ảnh](shots/list-accounting-reports-vat-return/view-ch-nh-390-light-font.png) |
| list:accounting-repost-accounting-ledgers | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-repost-accounting-ledgers/view-ch-nh-1780-light-font.png) |
| list:accounting-repost-payment-ledgers | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-repost-payment-ledgers/view-ch-nh-1780-light-font.png) |
| list:accounting-sales-tax-templates | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-accounting-sales-tax-templates/view-ch-nh-1440-light-font.png) |
| list:accounting-sales-tax-templates | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,210,32 | [ảnh](shots/list-accounting-sales-tax-templates/view-ch-nh-1440-light-font.png) |
| list:accounting-subscription-plans | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-subscription-plans/view-ch-nh-1780-light-font.png) |
| list:accounting-subscription-plans | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,137,32 | [ảnh](shots/list-accounting-subscription-plans/view-ch-nh-1780-light-font.png) |
| list:accounting-subscription-plans | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 949,317,164,25 | [ảnh](shots/list-accounting-subscription-plans/view-ch-nh-1780-light-font.png) |
| list:accounting-subscriptions | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-subscriptions/view-ch-nh-1780-light-font.png) |
| list:accounting-subscriptions | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,103,32 | [ảnh](shots/list-accounting-subscriptions/view-ch-nh-1780-light-font.png) |
| list:accounting-subscriptions | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 963,317,136,25 | [ảnh](shots/list-accounting-subscriptions/view-ch-nh-1780-light-font.png) |
| list:accounting-tax-categories | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-tax-categories/view-ch-nh-1780-light-font.png) |
| list:accounting-tax-categories | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,120,32 | [ảnh](shots/list-accounting-tax-categories/view-ch-nh-1780-light-font.png) |
| list:accounting-tax-categories | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 956,341,150,25 | [ảnh](shots/list-accounting-tax-categories/view-ch-nh-1780-light-font.png) |
| list:accounting-tax-rules | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-tax-rules/view-ch-nh-1780-light-font.png) |
| list:accounting-tax-rules | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,101,32 | [ảnh](shots/list-accounting-tax-rules/view-ch-nh-1780-light-font.png) |
| list:accounting-tax-rules | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 964,365,135,25 | [ảnh](shots/list-accounting-tax-rules/view-ch-nh-1780-light-font.png) |
| list:accounting-terms-and-conditions | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-terms-and-conditions/view-ch-nh-1780-light-font.png) |
| list:accounting-terms-and-conditions | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,258,32 | [ảnh](shots/list-accounting-terms-and-conditions/view-ch-nh-1780-light-font.png) |
| list:accounting-terms-and-conditions | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 938,317,186,25 | [ảnh](shots/list-accounting-terms-and-conditions/view-ch-nh-1780-light-font.png) |
| list:accounting-unreconcile-payments | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-accounting-unreconcile-payments/view-ch-nh-1780-light-font.png) |
| list:excel | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-excel/view-ch-nh-1780-light-font.png) |
| list:excel | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 145,84,206,32 | [ảnh](shots/list-excel/view-ch-nh-1780-light-font.png) |
| list:inbox | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-inbox/view-ch-nh-1780-light-font.png) |
| list:inbox | chính | 1780, 1440 | xem | Cỡ chữ 13.5px nằm ngoài thang 12/13/14/15/16/20 (×4) | `button[data-slot=tabs-trigger]` | 69,58,63,32 | [ảnh](shots/list-inbox/view-ch-nh-1780-light-font.png) |
| list:inbox | chính | 1780, 1440, 1024 | xem | Cỡ chữ 11.5px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=tabs-trigger] > span.font-normal` | 300,66,14,17 | [ảnh](shots/list-inbox/view-ch-nh-1780-light-font.png) |
| list:inbox | chính | 1780, 1440, 1024 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (×7) | `div.flex > div.flex > div[role=group] > button.inline-flex` | 69,138,70,26 | [ảnh](shots/list-inbox/view-ch-nh-1780-light-font.png) |
| list:inbox | chính | 1780, 1440, 1024 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (×2) | `div.flex > div[role=group] > button.inline-flex > span.tabular-nums` | 438,142,16,18 | [ảnh](shots/list-inbox/view-ch-nh-1780-light-font.png) |
| list:inbox | chính | 1780, 1440, 1024 | xem | Cỡ chữ 11.5px nằm ngoài thang 12/13/14/15/16/20 (×3) | `div.min-h-0 > div > section > h2.px-4` | 57,205,537,33 | [ảnh](shots/list-inbox/view-ch-nh-1780-light-font.png) |
| list:inbox | chính | 1780, 1440, 1024 | xem | Cỡ chữ 13.5px nằm ngoài thang 12/13/14/15/16/20 (×2) | `a[data-slot=row-link] > span.truncate` | 132,246,389,20 | [ảnh](shots/list-inbox/view-ch-nh-1780-light-font.png) |
| list:inbox | chính | 1780, 1440, 1024 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (×2) | `a[data-slot=row-link] > span.flex > span.min-w-0` | 132,267,329,18 | [ảnh](shots/list-inbox/view-ch-nh-1780-light-font.png) |
| list:inbox | chính | 1780, 1440, 1024 | xem | Cỡ chữ 13.5px nằm ngoài thang 12/13/14/15/16/20 (×27) | `button[data-slot=row-select] > span.truncate` | 132,308,399,20 | [ảnh](shots/list-inbox/view-ch-nh-1780-light-font.png) |
| list:inbox | chính | 1780, 1440, 1024 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (×27) | `button[data-slot=row-select] > span.flex > span.min-w-0` | 132,329,207,18 | [ảnh](shots/list-inbox/view-ch-nh-1780-light-font.png) |
| list:inbox | chính | 1780, 1440, 1024 | xem | Cỡ chữ 18px nằm ngoài thang 12/13/14/15/16/20 | `div.grid > div.grid > div.grid > h2.font-heading` | 1025,361,331,28 | [ảnh](shots/list-inbox/view-ch-nh-1780-light-font.png) |
| list:inbox | chính | 1780, 1440, 1024 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (×2) | `div.grid > dl.grid > div.grid > dd.text-2xl` | 980,466,192,32 | [ảnh](shots/list-inbox/view-ch-nh-1780-light-font.png) |
| list:inbox-tab-todo | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-inbox-tab-todo/view-ch-nh-1780-light-font.png) |
| list:inbox-tab-todo | chính | 1780, 1440 | xem | Cỡ chữ 13.5px nằm ngoài thang 12/13/14/15/16/20 (×4) | `button[data-slot=tabs-trigger]` | 69,58,64,32 | [ảnh](shots/list-inbox-tab-todo/view-ch-nh-1780-light-font.png) |
| list:inbox-tab-todo | chính | 1780, 1440, 1024 | xem | Cỡ chữ 11.5px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=tabs-trigger] > span.font-normal` | 300,66,14,17 | [ảnh](shots/list-inbox-tab-todo/view-ch-nh-1780-light-font.png) |
| list:inbox-tab-todo | chính | 1780, 1440, 1024 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (×7) | `div.flex > div.flex > div[role=group] > button.inline-flex` | 69,138,70,26 | [ảnh](shots/list-inbox-tab-todo/view-ch-nh-1780-light-font.png) |
| list:inbox-tab-todo | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 244,345,170,25 | [ảnh](shots/list-inbox-tab-todo/view-ch-nh-1780-light-font.png) |
| list:inbox-tab-todo | chính | 1780, 1440, 1024 | xem | Cỡ chữ 18px nằm ngoài thang 12/13/14/15/16/20 | `div.grid > div.grid > div.grid > h2.font-heading` | 1025,361,331,28 | [ảnh](shots/list-inbox-tab-todo/view-ch-nh-1780-light-font.png) |
| list:inbox-tab-todo | chính | 1780, 1440, 1024 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (×2) | `div.grid > dl.grid > div.grid > dd.text-2xl` | 980,466,192,32 | [ảnh](shots/list-inbox-tab-todo/view-ch-nh-1780-light-font.png) |
| list:purchasing | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-purchasing/view-ch-nh-1780-light-font.png) |
| list:purchasing | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,109,32 | [ảnh](shots/list-purchasing/view-ch-nh-1780-light-font.png) |
| list:purchasing | chính | 1780, 1440, 1024, 768 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (×2) | `div[data-slot=stat-tile] > span.flex > span.font-heading` | 371,263,641,32 | [ảnh](shots/list-purchasing/view-ch-nh-1780-light-font.png) |
| list:purchasing-purchase-invoices | chính | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-purchasing-purchase-invoices/view-ch-nh-1440-dark-font.png) |
| list:purchasing-supplier-groups | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-purchasing-supplier-groups/view-ch-nh-1440-light-font.png) |
| list:purchasing-supplier-groups | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,220,32 | [ảnh](shots/list-purchasing-supplier-groups/view-ch-nh-1440-light-font.png) |
| list:purchasing-suppliers | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-purchasing-suppliers/view-ch-nh-1780-light-font.png) |
| list:purchasing-suppliers | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,151,32 | [ảnh](shots/list-purchasing-suppliers/view-ch-nh-1780-light-font.png) |
| list:sales | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-sales/view-ch-nh-1780-light-font.png) |
| list:sales | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,103,32 | [ảnh](shots/list-sales/view-ch-nh-1780-light-font.png) |
| list:sales | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (×3) | `div[data-slot=stat-tile] > span.flex > span.font-heading` | 371,263,398,32 | [ảnh](shots/list-sales/view-ch-nh-1780-light-font.png) |
| list:sales-customer-groups | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-sales-customer-groups/view-ch-nh-1440-light-font.png) |
| list:sales-customer-groups | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,200,32 | [ảnh](shots/list-sales-customer-groups/view-ch-nh-1440-light-font.png) |
| list:sales-customers | chính | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-sales-customers/view-ch-nh-1440-dark-font.png) |
| list:sales-customers | chính | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,132,32 | [ảnh](shots/list-sales-customers/view-ch-nh-1440-dark-font.png) |
| list:sales-industry-types | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-sales-industry-types/view-ch-nh-1440-light-font.png) |
| list:sales-industry-types | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,73,32 | [ảnh](shots/list-sales-industry-types/view-ch-nh-1440-light-font.png) |
| list:sales-item-groups | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-sales-item-groups/view-ch-nh-1780-light-font.png) |
| list:sales-item-groups | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,127,32 | [ảnh](shots/list-sales-item-groups/view-ch-nh-1780-light-font.png) |
| list:sales-items | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-sales-items/view-ch-nh-1780-light-font.png) |
| list:sales-items | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,102,32 | [ảnh](shots/list-sales-items/view-ch-nh-1780-light-font.png) |
| list:sales-market-segments | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-sales-market-segments/view-ch-nh-1440-light-font.png) |
| list:sales-market-segments | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,226,32 | [ảnh](shots/list-sales-market-segments/view-ch-nh-1440-light-font.png) |
| list:sales-price-lists | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-sales-price-lists/view-ch-nh-1440-light-font.png) |
| list:sales-price-lists | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,94,32 | [ảnh](shots/list-sales-price-lists/view-ch-nh-1440-light-font.png) |
| list:sales-sales-invoices | chính | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-sales-sales-invoices/view-ch-nh-1440-dark-font.png) |
| list:sales-territories | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-sales-territories/view-ch-nh-1440-light-font.png) |
| list:sales-territories | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,91,32 | [ảnh](shots/list-sales-territories/view-ch-nh-1440-light-font.png) |
| list:settings | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-settings/view-ch-nh-1780-light-font.png) |
| list:settings | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,177,32 | [ảnh](shots/list-settings/view-ch-nh-1780-light-font.png) |
| list:settings | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×3) | `div.h-full > section.w-full > section.space-y-3 > h2.font-heading` | 314,172,1428,25 | [ảnh](shots/list-settings/view-ch-nh-1780-light-font.png) |
| list:settings | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×14) | `a[data-slot=settings-card] > div.flex > span.font-medium` | 383,226,354,25 | [ảnh](shots/list-settings/view-ch-nh-1780-light-font.png) |
| list:settings-accounting-company | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-settings-accounting-company/view-ch-nh-1780-light-font.png) |
| list:settings-accounting-company | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 524,84,83,32 | [ảnh](shots/list-settings-accounting-company/view-ch-nh-1780-light-font.png) |
| list:settings-accounting-company | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 12.48px nằm ngoài thang 12/13/14/15/16/20 (×50) | `div[data-slot=setting-row] > div.flex > p.leading-snug` | 717,349,406,17 | [ảnh](shots/list-settings-accounting-company/view-ch-nh-1780-light-font.png) |
| list:settings-audit-events | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-settings-audit-events/view-ch-nh-1780-light-font.png) |
| list:settings-audit-events | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,83,32 | [ảnh](shots/list-settings-audit-events/view-ch-nh-1780-light-font.png) |
| list:settings-background-jobs | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-1780-light-font.png) |
| list:settings-background-jobs | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,94,32 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-1780-light-font.png) |
| list:settings-background-jobs | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×3) | `section.flex > div > h2.flex > span` | 346,212,51,25 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-1780-light-font.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-font.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `div.h-full > div.flex > header.flex-col > h1.font-heading` | 314,80,1428,32 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-font.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 11.2px nằm ngoài thang 12/13/14/15/16/20 (×29) | `span.flex > span.flex > span.flex > span.inline-flex` | 475,272,48,17 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-font.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024 | xem | Cỡ chữ 11.2px nằm ngoài thang 12/13/14/15/16/20 | `div.flex > div.flex > span.flex > span.inline-flex` | 922,137,48,17 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-font.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div.min-w-0 > article.flex > header.flex > p.max-w-3xl` | 754,192,768,56 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-font.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div.flex > section.overflow-hidden > div.border-b > h3.text-base` | 775,333,946,25 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-font.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div.flex > section.space-y-3 > div.flex > h3.text-base` | 778,804,251,25 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-font.png) |
| list:settings-capabilities | chính | 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `div.h-full > div.flex > header.flex > h1.font-heading` | 89,80,641,32 | [ảnh](shots/list-settings-capabilities/view-ch-nh-768-light-font.png) |
| list:settings-database-explorer | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-settings-database-explorer/view-ch-nh-1780-light-font.png) |
| list:settings-database-explorer | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,265,32 | [ảnh](shots/list-settings-database-explorer/view-ch-nh-1780-light-font.png) |
| list:settings-database-explorer | chính | 1780, 1440, 1024 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 1124,528,118,25 | [ảnh](shots/list-settings-database-explorer/view-ch-nh-1780-light-font.png) |
| list:settings-excel | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-settings-excel/view-ch-nh-1780-light-font.png) |
| list:settings-excel | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,206,32 | [ảnh](shots/list-settings-excel/view-ch-nh-1780-light-font.png) |
| list:settings-general-system | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-settings-general-system/view-ch-nh-1780-light-font.png) |
| list:settings-general-system | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 527,84,150,32 | [ảnh](shots/list-settings-general-system/view-ch-nh-1780-light-font.png) |
| list:settings-general-system | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 12.48px nằm ngoài thang 12/13/14/15/16/20 (×5) | `div[data-slot=setting-row] > div.flex > p.leading-snug` | 492,349,634,17 | [ảnh](shots/list-settings-general-system/view-ch-nh-1780-light-font.png) |
| list:settings-notifications-channels | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-settings-notifications-channels/view-ch-nh-1780-light-font.png) |
| list:settings-notifications-channels | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,118,32 | [ảnh](shots/list-settings-notifications-channels/view-ch-nh-1780-light-font.png) |
| list:settings-notifications-channels | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (×3) | `article.flex > header.flex > div.grid > h2.text-base` | 383,231,384,25 | [ảnh](shots/list-settings-notifications-channels/view-ch-nh-1780-light-font.png) |
| list:settings-notifications-types | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-settings-notifications-types/view-ch-nh-1780-light-font.png) |
| list:settings-notifications-types | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,118,32 | [ảnh](shots/list-settings-notifications-types/view-ch-nh-1780-light-font.png) |
| list:settings-numbering | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-settings-numbering/view-ch-nh-1780-light-font.png) |
| list:settings-numbering | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,194,32 | [ảnh](shots/list-settings-numbering/view-ch-nh-1780-light-font.png) |
| list:settings-numbering | chính | 1780, 1440, 1024 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 1131,517,104,25 | [ảnh](shots/list-settings-numbering/view-ch-nh-1780-light-font.png) |
| list:settings-organization | chính | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-settings-organization/view-ch-nh-1440-dark-font.png) |
| list:settings-organization | chính | 1780, 1440d, 1440, 1024 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div.flex > div.flex > div.flex > h2.min-w-0` | 614,68,106,25 | [ảnh](shots/list-settings-organization/view-ch-nh-1440-dark-font.png) |
| list:settings-organization | chính | 1780, 1440d, 1440, 1024, 768 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (×3) | `div.flex > div[role=group] > div.min-w-0 > div.text-2xl` | 574,189,266,32 | [ảnh](shots/list-settings-organization/view-ch-nh-1440-dark-font.png) |
| list:settings-organization | chính | 768 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=button] > h2.min-w-0` | 124,74,106,25 | [ảnh](shots/list-settings-organization/view-ch-nh-768-light-font.png) |
| list:settings-permissions | chính | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-settings-permissions/view-ch-nh-1440-dark-font.png) |
| list:settings-permissions | chính | 1780, 1440d, 1440, 1024 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div.flex > div.flex > div.flex > h2.min-w-0` | 614,68,116,25 | [ảnh](shots/list-settings-permissions/view-ch-nh-1440-dark-font.png) |
| list:settings-permissions | chính | 768, 390d, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=button] > h2.min-w-0` | 59,70,116,25 | [ảnh](shots/list-settings-permissions/view-ch-nh-390-dark-font.png) |
| list:settings-print-templates | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-settings-print-templates/view-ch-nh-1780-light-font.png) |
| list:settings-print-templates | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,73,32 | [ảnh](shots/list-settings-print-templates/view-ch-nh-1780-light-font.png) |
| list:settings-process-definitions | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-settings-process-definitions/view-ch-nh-1780-light-font.png) |
| list:settings-process-definitions | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,100,32 | [ảnh](shots/list-settings-process-definitions/view-ch-nh-1780-light-font.png) |
| list:settings-users | chính | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-settings-users/view-ch-nh-1440-dark-font.png) |
| list:settings-users | chính | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,128,32 | [ảnh](shots/list-settings-users/view-ch-nh-1440-dark-font.png) |
| list:stock | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-stock/view-ch-nh-1780-light-font.png) |
| list:stock | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,44,32 | [ảnh](shots/list-stock/view-ch-nh-1780-light-font.png) |
| list:stock | chính | 1780, 1440, 1024, 768 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (×2) | `div[data-slot=stat-tile] > span.flex > span.font-heading` | 371,207,641,32 | [ảnh](shots/list-stock/view-ch-nh-1780-light-font.png) |
| list:stock-item-groups | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-stock-item-groups/view-ch-nh-1440-light-font.png) |
| list:stock-item-groups | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,127,32 | [ảnh](shots/list-stock-item-groups/view-ch-nh-1440-light-font.png) |
| list:stock-items | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-stock-items/view-ch-nh-1780-light-font.png) |
| list:stock-items | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,102,32 | [ảnh](shots/list-stock-items/view-ch-nh-1780-light-font.png) |
| list:stock-uom-categories | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-stock-uom-categories/view-ch-nh-1440-light-font.png) |
| list:stock-uom-categories | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,184,32 | [ảnh](shots/list-stock-uom-categories/view-ch-nh-1440-light-font.png) |
| list:stock-uoms | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-stock-uoms/view-ch-nh-1440-light-font.png) |
| list:stock-uoms | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,115,32 | [ảnh](shots/list-stock-uoms/view-ch-nh-1440-light-font.png) |
| list:stock-warehouses | chính | 1440, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1366,10,20,16 | [ảnh](shots/list-stock-warehouses/view-ch-nh-1440-light-font.png) |
| list:stock-warehouses | chính | 1440, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 370,84,44,32 | [ảnh](shots/list-stock-warehouses/view-ch-nh-1440-light-font.png) |
| list:todos | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 10px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=popover-trigger] > span.absolute` | 1706,10,20,16 | [ảnh](shots/list-todos/view-ch-nh-1780-light-font.png) |
| list:todos | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=page-header] > div.row-start-1 > div.flex > h1.font-heading` | 145,84,125,32 | [ảnh](shots/list-todos/view-ch-nh-1780-light-font.png) |
| list:todos | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 848,332,142,25 | [ảnh](shots/list-todos/view-ch-nh-1780-light-font.png) |
| rec:account:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,287,32 | [ảnh](shots/rec-account-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:account:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,287,32 |  |
| rec:account:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,287,32 | [ảnh](shots/rec-account-view/view-th-ng-tin-1440-light-font.png) |
| rec:account:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,287,32 |  |
| rec:accountCategory:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,446,96 | [ảnh](shots/rec-accountcategory-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:accountCategory:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,446,96 |  |
| rec:accountCategory:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,342,96 | [ảnh](shots/rec-accountcategory-view/view-th-ng-tin-1440-light-font.png) |
| rec:accountCategory:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,342,96 |  |
| rec:accountingDimension:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,241,32 | [ảnh](shots/rec-accountingdimension-view/view-th-ng-tin-1440-light-font.png) |
| rec:accountingDimension:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,241,32 |  |
| rec:accountingPeriod:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,392,32 | [ảnh](shots/rec-accountingperiod-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:accountingPeriod:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,392,32 |  |
| rec:accountingPeriod:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,392,32 | [ảnh](shots/rec-accountingperiod-view/view-th-ng-tin-1440-light-font.png) |
| rec:accountingPeriod:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,392,32 |  |
| rec:asset:approved | Thông tin | 1780, 1440, 1024, 768 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 745,29,180,32 | [ảnh](shots/rec-asset-approved/view-th-ng-tin-1780-light-font.png) |
| rec:asset:approved | Lịch khấu hao | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 405,29,180,32 |  |
| rec:asset:approved | Điều chuyển | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 405,29,180,32 |  |
| rec:asset:approved | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 405,29,180,32 |  |
| rec:assetCategory:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,367,32 | [ảnh](shots/rec-assetcategory-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:assetCategory:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,367,32 |  |
| rec:assetCategory:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,367,32 | [ảnh](shots/rec-assetcategory-view/view-th-ng-tin-1440-light-font.png) |
| rec:assetCategory:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,367,32 |  |
| rec:assetMovement:approved | Thông tin | 1780, 1440, 1024, 768 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 745,29,184,32 | [ảnh](shots/rec-assetmovement-approved/view-th-ng-tin-1780-light-font.png) |
| rec:assetMovement:approved | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 405,29,184,32 |  |
| rec:assetShiftFactor:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,376,32 | [ảnh](shots/rec-assetshiftfactor-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:assetShiftFactor:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,376,32 |  |
| rec:assetShiftFactor:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,342,64 | [ảnh](shots/rec-assetshiftfactor-view/view-th-ng-tin-1440-light-font.png) |
| rec:assetShiftFactor:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,342,64 |  |
| rec:bank:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,161,32 | [ảnh](shots/rec-bank-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:bank:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,161,32 |  |
| rec:bank:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,161,32 | [ảnh](shots/rec-bank-view/view-th-ng-tin-1440-light-font.png) |
| rec:bank:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,161,32 |  |
| rec:bankAccount:edit | Thông tin | 1780, 1440, 1024, 768 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 873,29,613,32 | [ảnh](shots/rec-bankaccount-edit/edit-th-ng-tin-1780-light-font.png) |
| rec:bankAccount:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,613,32 |  |
| rec:bankAccount:view | Thông tin | 1780, 1440, 1024, 768 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 873,29,613,32 | [ảnh](shots/rec-bankaccount-view/view-th-ng-tin-1780-light-font.png) |
| rec:bankAccount:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,613,32 |  |
| rec:bankAccountBalance:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,638,32 | [ảnh](shots/rec-bankaccountbalance-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:bankAccountBalance:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,638,32 |  |
| rec:bankAccountBalance:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,638,32 | [ảnh](shots/rec-bankaccountbalance-view/view-th-ng-tin-1440-light-font.png) |
| rec:bankAccountBalance:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,638,32 |  |
| rec:bankAccountSubtype:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,439,32 | [ảnh](shots/rec-bankaccountsubtype-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:bankAccountSubtype:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,439,32 |  |
| rec:bankAccountSubtype:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,342,64 | [ảnh](shots/rec-bankaccountsubtype-view/view-th-ng-tin-1440-light-font.png) |
| rec:bankAccountSubtype:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,342,64 |  |
| rec:bankAccountType:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,400,32 | [ảnh](shots/rec-bankaccounttype-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:bankAccountType:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,400,32 |  |
| rec:bankAccountType:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,342,64 | [ảnh](shots/rec-bankaccounttype-view/view-th-ng-tin-1440-light-font.png) |
| rec:bankAccountType:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,342,64 |  |
| rec:costCenter:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,400,32 | [ảnh](shots/rec-costcenter-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:costCenter:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,400,32 |  |
| rec:costCenter:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,342,64 | [ảnh](shots/rec-costcenter-view/view-th-ng-tin-1440-light-font.png) |
| rec:costCenter:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,342,64 |  |
| rec:costCenterAllocation:draft | Thông tin | 1780, 1440, 1024, 768 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 745,29,146,32 | [ảnh](shots/rec-costcenterallocation-draft/edit-th-ng-tin-1780-light-font.png) |
| rec:costCenterAllocation:draft | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 405,29,146,32 |  |
| rec:currency:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,50,32 | [ảnh](shots/rec-currency-view/view-th-ng-tin-1440-light-font.png) |
| rec:currency:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,50,32 |  |
| rec:currencyExchange:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,359,32 | [ảnh](shots/rec-currencyexchange-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:currencyExchange:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,359,32 |  |
| rec:currencyExchange:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,342,64 | [ảnh](shots/rec-currencyexchange-view/view-th-ng-tin-1440-light-font.png) |
| rec:currencyExchange:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,266,64 |  |
| rec:customer:edit | Thông tin | 1780, 1440d, 1440, 1024, 768 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,343,32 | [ảnh](shots/rec-customer-edit/edit-th-ng-tin-1440-dark-font.png) |
| rec:customer:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,348,32 |  |
| rec:customer:view | Thông tin | 1780, 1440d, 1440, 1024, 768 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,343,32 | [ảnh](shots/rec-customer-view/view-th-ng-tin-1440-dark-font.png) |
| rec:customer:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,348,32 |  |
| rec:customerGroup:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,279,32 | [ảnh](shots/rec-customergroup-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:customerGroup:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,279,32 |  |
| rec:customerGroup:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,279,32 | [ảnh](shots/rec-customergroup-view/view-th-ng-tin-1440-light-font.png) |
| rec:customerGroup:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,279,32 |  |
| rec:dunning:draft | Thông tin | 1780, 1440, 1024, 768 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 745,29,180,32 | [ảnh](shots/rec-dunning-draft/edit-th-ng-tin-1780-light-font.png) |
| rec:dunning:draft | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 405,29,180,32 |  |
| rec:dunningType:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,342,32 | [ảnh](shots/rec-dunningtype-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:dunningType:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,342,32 |  |
| rec:dunningType:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,342,32 | [ảnh](shots/rec-dunningtype-view/view-th-ng-tin-1440-light-font.png) |
| rec:dunningType:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,342,32 |  |
| rec:exchangeRateRevaluation:draft | Thông tin | 1780, 1440, 1024, 768 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 745,29,195,32 | [ảnh](shots/rec-exchangeraterevaluation-draft/edit-th-ng-tin-1780-light-font.png) |
| rec:exchangeRateRevaluation:draft | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 405,29,195,32 |  |
| rec:financeBook:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,336,32 | [ảnh](shots/rec-financebook-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:financeBook:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,336,32 |  |
| rec:financeBook:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,336,32 | [ảnh](shots/rec-financebook-view/view-th-ng-tin-1440-light-font.png) |
| rec:financeBook:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,336,32 |  |
| rec:financialReportTemplate:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,722,64 | [ảnh](shots/rec-financialreporttemplate-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:financialReportTemplate:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,722,64 |  |
| rec:financialReportTemplate:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,618,64 | [ảnh](shots/rec-financialreporttemplate-view/view-th-ng-tin-1440-light-font.png) |
| rec:financialReportTemplate:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,618,64 |  |
| rec:fiscalYear:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,60,32 | [ảnh](shots/rec-fiscalyear-view/view-th-ng-tin-1440-light-font.png) |
| rec:fiscalYear:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,60,32 |  |
| rec:industryType:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,370,64 | [ảnh](shots/rec-industrytype-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:industryType:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,370,64 |  |
| rec:industryType:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,266,64 | [ảnh](shots/rec-industrytype-view/view-th-ng-tin-1440-light-font.png) |
| rec:industryType:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,266,64 |  |
| rec:item:edit | Thông tin | 1780, 1440, 1024, 768 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,397,32 | [ảnh](shots/rec-item-edit/edit-th-ng-tin-1780-light-font.png) |
| rec:item:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,397,32 |  |
| rec:item:view | Thông tin | 1780, 1440, 1024, 768 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,397,32 | [ảnh](shots/rec-item-view/view-th-ng-tin-1780-light-font.png) |
| rec:item:view | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 | `p[data-slot=catalog-view-defaults]` | 307,451,1128,18 | [ảnh](shots/rec-item-view/view-th-ng-tin-1780-light-font.png) |
| rec:item:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,397,32 |  |
| rec:itemGroup:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,165,32 | [ảnh](shots/rec-itemgroup-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:itemGroup:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,165,32 |  |
| rec:itemGroup:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,165,32 | [ảnh](shots/rec-itemgroup-view/view-th-ng-tin-1440-light-font.png) |
| rec:itemGroup:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,165,32 |  |
| rec:itemTaxTemplate:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,387,32 | [ảnh](shots/rec-itemtaxtemplate-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:itemTaxTemplate:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,387,32 |  |
| rec:itemTaxTemplate:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,387,32 | [ảnh](shots/rec-itemtaxtemplate-view/view-th-ng-tin-1440-light-font.png) |
| rec:itemTaxTemplate:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,387,32 |  |
| rec:journalEntry:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,200,32 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-dark-font.png) |
| rec:journalEntry:approved | Chi tiết | 1780, 1440d, 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=doc-totals-head] > span.text-2xl` | 1274,154,124,24 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-dark-font.png) |
| rec:journalEntry:approved | Chi tiết | 1780, 1440d, 1440 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 | `p[data-slot=doc-totals-words]` | 1112,193,302,45 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-dark-font.png) |
| rec:journalEntry:approved | Bút toán | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,200,32 |  |
| rec:journalEntry:approved | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,200,32 |  |
| rec:journalEntry:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,198,32 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-dark-font.png) |
| rec:journalEntry:draft | Chi tiết | 1780, 1440d, 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=doc-totals-head] > span.text-2xl` | 1366,154,32,24 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-dark-font.png) |
| rec:journalEntry:draft | Chi tiết | 1780, 1440d, 1440 | soạn | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 | `p[data-slot=doc-totals-words]` | 1112,193,302,45 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-dark-font.png) |
| rec:journalEntry:draft | Chi tiết | 1024, 768, 390d, 390 | soạn | Cỡ chữ 18px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=doc-bar-total] > span.text-lg` | 13,808,52,26 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-390-dark-font.png) |
| rec:journalEntry:draft | Bút toán | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,198,32 |  |
| rec:journalEntry:draft | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,198,32 |  |
| rec:journalEntryTemplate:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,433,32 | [ảnh](shots/rec-journalentrytemplate-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:journalEntryTemplate:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,433,32 |  |
| rec:journalEntryTemplate:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,433,32 | [ảnh](shots/rec-journalentrytemplate-view/view-th-ng-tin-1440-light-font.png) |
| rec:journalEntryTemplate:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,433,32 |  |
| rec:language:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,224,32 | [ảnh](shots/rec-language-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:language:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,224,32 |  |
| rec:language:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,224,32 | [ảnh](shots/rec-language-view/view-th-ng-tin-1440-light-font.png) |
| rec:language:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,224,32 |  |
| rec:letterHead:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,310,32 | [ảnh](shots/rec-letterhead-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:letterHead:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,310,32 |  |
| rec:letterHead:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,310,32 | [ảnh](shots/rec-letterhead-view/view-th-ng-tin-1440-light-font.png) |
| rec:letterHead:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,310,32 |  |
| rec:location:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,218,32 | [ảnh](shots/rec-location-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:location:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,218,32 |  |
| rec:location:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,218,32 | [ảnh](shots/rec-location-view/view-th-ng-tin-1440-light-font.png) |
| rec:location:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,218,32 |  |
| rec:maintenanceTeam:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,400,32 | [ảnh](shots/rec-maintenanceteam-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:maintenanceTeam:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,400,32 |  |
| rec:maintenanceTeam:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,400,32 | [ảnh](shots/rec-maintenanceteam-view/view-th-ng-tin-1440-light-font.png) |
| rec:maintenanceTeam:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,400,32 |  |
| rec:marketSegment:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,228,32 | [ảnh](shots/rec-marketsegment-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:marketSegment:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,228,32 |  |
| rec:marketSegment:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,228,32 | [ảnh](shots/rec-marketsegment-view/view-th-ng-tin-1440-light-font.png) |
| rec:marketSegment:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,228,32 |  |
| rec:modeOfPayment:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,164,32 | [ảnh](shots/rec-modeofpayment-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:modeOfPayment:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,164,32 |  |
| rec:modeOfPayment:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,164,32 | [ảnh](shots/rec-modeofpayment-view/view-th-ng-tin-1440-light-font.png) |
| rec:modeOfPayment:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,164,32 |  |
| rec:paymentEntry:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,180,32 | [ảnh](shots/rec-paymententry-approved/view-chi-ti-t-1440-dark-font.png) |
| rec:paymentEntry:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=doc-totals-head] > span.text-2xl` | 1258,154,140,24 | [ảnh](shots/rec-paymententry-approved/view-chi-ti-t-1440-dark-font.png) |
| rec:paymentEntry:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 | `p[data-slot=doc-totals-words]` | 1112,193,302,65 | [ảnh](shots/rec-paymententry-approved/view-chi-ti-t-1440-dark-font.png) |
| rec:paymentEntry:approved | Bút toán | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,180,32 |  |
| rec:paymentEntry:approved | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,180,32 |  |
| rec:paymentTerm:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,505,32 | [ảnh](shots/rec-paymentterm-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:paymentTerm:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,505,32 |  |
| rec:paymentTerm:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,505,32 | [ảnh](shots/rec-paymentterm-view/view-th-ng-tin-1440-light-font.png) |
| rec:paymentTerm:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,505,32 |  |
| rec:paymentTermsTemplate:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,606,32 | [ảnh](shots/rec-paymenttermstemplate-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:paymentTermsTemplate:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,606,32 |  |
| rec:paymentTermsTemplate:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,606,32 | [ảnh](shots/rec-paymenttermstemplate-view/view-th-ng-tin-1440-light-font.png) |
| rec:paymentTermsTemplate:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,606,32 |  |
| rec:priceList:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,169,32 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:priceList:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,169,32 |  |
| rec:priceList:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,169,32 | [ảnh](shots/rec-pricelist-view/view-th-ng-tin-1440-light-font.png) |
| rec:priceList:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,169,32 |  |
| rec:printHeading:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,339,32 | [ảnh](shots/rec-printheading-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:printHeading:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,339,32 |  |
| rec:printHeading:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,339,32 | [ảnh](shots/rec-printheading-view/view-th-ng-tin-1440-light-font.png) |
| rec:printHeading:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,339,32 |  |
| rec:processDeferredAccounting:approved | Thông tin | 1780, 1440, 1024, 768 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 745,29,134,32 | [ảnh](shots/rec-processdeferredaccounting-approved/view-th-ng-tin-1780-light-font.png) |
| rec:processDeferredAccounting:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `section[data-slot=deferred-run-bookings] > h3.text-base` | 653,293,744,25 | [ảnh](shots/rec-processdeferredaccounting-approved/view-th-ng-tin-1780-light-font.png) |
| rec:processDeferredAccounting:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=empty-title]` | 963,430,125,25 | [ảnh](shots/rec-processdeferredaccounting-approved/view-th-ng-tin-1780-light-font.png) |
| rec:processDeferredAccounting:approved | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 405,29,134,32 |  |
| rec:processDeferredAccounting:draft | Thông tin | 1780, 1440, 1024, 768 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 745,29,130,32 | [ảnh](shots/rec-processdeferredaccounting-draft/edit-th-ng-tin-1780-light-font.png) |
| rec:processDeferredAccounting:draft | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 405,29,130,32 |  |
| rec:processSubscription:approved | Thông tin | 1780, 1440, 1024, 768 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 745,29,130,32 | [ảnh](shots/rec-processsubscription-approved/view-th-ng-tin-1780-light-font.png) |
| rec:processSubscription:approved | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 405,29,130,32 |  |
| rec:processSubscription:draft | Thông tin | 1780, 1440, 1024, 768 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 745,29,135,32 | [ảnh](shots/rec-processsubscription-draft/edit-th-ng-tin-1780-light-font.png) |
| rec:processSubscription:draft | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 405,29,135,32 |  |
| rec:project:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,449,32 | [ảnh](shots/rec-project-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:project:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,449,32 |  |
| rec:project:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,449,32 | [ảnh](shots/rec-project-view/view-th-ng-tin-1440-light-font.png) |
| rec:project:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,449,32 |  |
| rec:purchaseInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,209,32 | [ảnh](shots/rec-purchaseinvoice-approved/view-chi-ti-t-1440-dark-font.png) |
| rec:purchaseInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=doc-totals-head] > span.text-2xl` | 1258,154,140,24 | [ảnh](shots/rec-purchaseinvoice-approved/view-chi-ti-t-1440-dark-font.png) |
| rec:purchaseInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 | `p[data-slot=doc-totals-words]` | 1112,193,302,45 | [ảnh](shots/rec-purchaseinvoice-approved/view-chi-ti-t-1440-dark-font.png) |
| rec:purchaseInvoice:approved | Bút toán | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,209,32 |  |
| rec:purchaseInvoice:approved | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,209,32 |  |
| rec:purchaseInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,212,32 | [ảnh](shots/rec-purchaseinvoice-draft/edit-chi-ti-t-1440-dark-font.png) |
| rec:purchaseInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 | `p[data-slot=doc-field-sub]` | 307,-1288,367,16 | [ảnh](shots/rec-purchaseinvoice-draft/edit-chi-ti-t-1440-dark-font.png) |
| rec:purchaseInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=doc-totals-head] > span.text-2xl` | 1258,154,140,24 | [ảnh](shots/rec-purchaseinvoice-draft/edit-chi-ti-t-1440-dark-font.png) |
| rec:purchaseInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 | `p[data-slot=doc-totals-words]` | 1112,418,302,45 | [ảnh](shots/rec-purchaseinvoice-draft/edit-chi-ti-t-1440-dark-font.png) |
| rec:purchaseInvoice:draft | Chi tiết | 1024, 768, 390d, 390 | soạn | Cỡ chữ 18px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=doc-bar-total] > span.text-lg` | 13,808,106,26 | [ảnh](shots/rec-purchaseinvoice-draft/edit-chi-ti-t-390-dark-font.png) |
| rec:purchaseInvoice:draft | Bút toán | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,212,32 |  |
| rec:purchaseInvoice:draft | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,212,32 |  |
| rec:purchaseTaxesAndChargesTemplate:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,344,32 | [ảnh](shots/rec-purchasetaxesandchargestemplate-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:purchaseTaxesAndChargesTemplate:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,344,32 |  |
| rec:purchaseTaxesAndChargesTemplate:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,344,32 | [ảnh](shots/rec-purchasetaxesandchargestemplate-view/view-th-ng-tin-1440-light-font.png) |
| rec:purchaseTaxesAndChargesTemplate:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,344,32 |  |
| rec:repostAccountingLedger:draft | Thông tin | 1780, 1440, 1024, 768 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 745,29,202,32 | [ảnh](shots/rec-repostaccountingledger-draft/edit-th-ng-tin-1780-light-font.png) |
| rec:repostAccountingLedger:draft | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 405,29,202,32 |  |
| rec:repostPaymentLedger:draft | Thông tin | 1780, 1440, 1024, 768 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 745,29,195,32 | [ảnh](shots/rec-repostpaymentledger-draft/edit-th-ng-tin-1780-light-font.png) |
| rec:repostPaymentLedger:draft | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 405,29,195,32 |  |
| rec:salesInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,198,32 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-dark-font.png) |
| rec:salesInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=doc-totals-head] > span.text-2xl` | 1274,154,124,24 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-dark-font.png) |
| rec:salesInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 | `p[data-slot=doc-totals-words]` | 1112,193,302,65 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-dark-font.png) |
| rec:salesInvoice:approved | Bút toán | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,193,32 |  |
| rec:salesInvoice:approved | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,193,32 |  |
| rec:salesInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,199,32 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-dark-font.png) |
| rec:salesInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=doc-totals-head] > span.text-2xl` | 1328,154,70,24 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-dark-font.png) |
| rec:salesInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 | `p[data-slot=doc-totals-words]` | 1112,418,302,45 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-dark-font.png) |
| rec:salesInvoice:draft | Chi tiết | 768, 390d, 390 | soạn | Cỡ chữ 18px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=doc-bar-total] > span.text-lg` | 13,802,53,26 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-390-dark-font.png) |
| rec:salesInvoice:draft | Bút toán | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,198,32 |  |
| rec:salesInvoice:draft | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,198,32 |  |
| rec:salesTaxesAndChargesTemplate:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,181,32 | [ảnh](shots/rec-salestaxesandchargestemplate-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:salesTaxesAndChargesTemplate:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,181,32 |  |
| rec:salesTaxesAndChargesTemplate:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,181,32 | [ảnh](shots/rec-salestaxesandchargestemplate-view/view-th-ng-tin-1440-light-font.png) |
| rec:salesTaxesAndChargesTemplate:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,181,32 |  |
| rec:supplier:edit | Thông tin | 1780, 1440, 1024, 768 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 873,29,443,32 | [ảnh](shots/rec-supplier-edit/edit-th-ng-tin-1780-light-font.png) |
| rec:supplier:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,443,32 |  |
| rec:supplier:view | Thông tin | 1780, 1440, 1024, 768 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 873,29,443,32 | [ảnh](shots/rec-supplier-view/view-th-ng-tin-1780-light-font.png) |
| rec:supplier:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,443,32 |  |
| rec:supplierGroup:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,297,32 | [ảnh](shots/rec-suppliergroup-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:supplierGroup:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,297,32 |  |
| rec:supplierGroup:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,297,32 | [ảnh](shots/rec-suppliergroup-view/view-th-ng-tin-1440-light-font.png) |
| rec:supplierGroup:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,297,32 |  |
| rec:taxCategory:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,333,32 | [ảnh](shots/rec-taxcategory-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:taxCategory:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,333,32 |  |
| rec:taxCategory:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,333,32 | [ảnh](shots/rec-taxcategory-view/view-th-ng-tin-1440-light-font.png) |
| rec:taxCategory:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,333,32 |  |
| rec:termsAndConditions:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,425,32 | [ảnh](shots/rec-termsandconditions-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:termsAndConditions:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,425,32 |  |
| rec:termsAndConditions:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,425,32 | [ảnh](shots/rec-termsandconditions-view/view-th-ng-tin-1440-light-font.png) |
| rec:termsAndConditions:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 533,29,425,32 |  |
| rec:territory:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,179,32 | [ảnh](shots/rec-territory-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:territory:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,179,32 |  |
| rec:territory:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,179,32 | [ảnh](shots/rec-territory-view/view-th-ng-tin-1440-light-font.png) |
| rec:territory:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,179,32 |  |
| rec:unreconcilePayment:approved | Chi tiết | 1780, 1440, 1024, 768 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 745,29,202,32 | [ảnh](shots/rec-unreconcilepayment-approved/view-chi-ti-t-1780-light-font.png) |
| rec:unreconcilePayment:approved | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 405,29,202,32 |  |
| rec:uom:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,134,32 | [ảnh](shots/rec-uom-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:uom:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,134,32 |  |
| rec:uom:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,134,32 | [ảnh](shots/rec-uom-view/view-th-ng-tin-1440-light-font.png) |
| rec:uom:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,134,32 |  |
| rec:uomCategory:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,234,32 | [ảnh](shots/rec-uomcategory-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:uomCategory:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,234,32 |  |
| rec:uomCategory:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,234,32 | [ảnh](shots/rec-uomcategory-view/view-th-ng-tin-1440-light-font.png) |
| rec:uomCategory:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 885,29,234,32 |  |
| rec:warehouse:edit | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,182,32 | [ảnh](shots/rec-warehouse-edit/edit-th-ng-tin-1440-light-font.png) |
| rec:warehouse:edit | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,182,32 |  |
| rec:warehouse:view | Thông tin | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,182,32 | [ảnh](shots/rec-warehouse-view/view-th-ng-tin-1440-light-font.png) |
| rec:warehouse:view | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,182,32 |  |

### Luật 22: không cắt chữ, kích thước hàng

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 474px trong ô 434px): "Bút toán Nợ Có nhập tay: phiếu ngân hàng" | `li > a.flex > span.flex > span.text-xs` | 888,688,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 909px trong ô 434px): "Mọi bút toán đã ghi sổ trong một khoảng " | `li > a.flex > span.flex > span.text-xs` | 358,912,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 804px trong ô 434px): "Số dư đầu kỳ, số phát sinh trong kỳ và s" | `li > a.flex > span.flex > span.text-xs` | 888,912,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 635px trong ô 434px): "Khách hàng còn nợ mình bao nhiêu và đã n" | `li > a.flex > span.flex > span.text-xs` | 358,996,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 643px trong ô 434px): "Mình còn nợ nhà cung cấp bao nhiêu và đã" | `li > a.flex > span.flex > span.text-xs` | 888,996,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 672px trong ô 434px): "Khách hàng còn nợ mình bao nhiêu, hoặc m" | `li > a.flex > span.flex > span.text-xs` | 358,1044,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 793px trong ô 434px): "Hoá đơn đã duyệt của một kỳ, chia theo t" | `li > a.flex > span.flex > span.text-xs` | 358,1128,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 491px trong ô 434px): "Nhóm báo cáo của tài khoản (như tiền, ph" | `li > a.flex > span.flex > span.text-xs` | 358,1264,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 557px trong ô 434px): "Khoảng ngày mà sổ đóng với những loại ch" | `li > a.flex > span.flex > span.text-xs` | 888,1352,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 437px trong ô 434px): "Các tiền tệ của sổ sách. Bật tiền tệ nào" | `li > a.flex > span.flex > span.text-xs` | 358,1440,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 608px trong ô 434px): "Tỷ giá của một cặp tiền theo ngày. Chứng" | `li > a.flex > span.flex > span.text-xs` | 888,1440,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 1037px trong ô 434px): "Một chiều ngoài tài khoản và trung tâm c" | `li > a.flex > span.flex > span.text-xs` | 358,1576,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 641px trong ô 434px): "Giới hạn giá trị của một chiều theo tài " | `li > a.flex > span.flex > span.text-xs` | 888,1576,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 443px trong ô 434px): "Mỗi nhóm có các tài khoản của nhóm và sổ" | `li > a.flex > span.flex > span.text-xs` | 358,1712,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 604px trong ô 434px): "Tài khoản ngân hàng của công ty, nối với" | `li > a.flex > span.flex > span.text-xs` | 888,1984,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 458px trong ô 434px): "Tiền mặt, chuyển khoản hay hình thức khá" | `li > a.flex > span.flex > span.text-xs` | 358,2128,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 495px trong ô 434px): "Thuế suất riêng của mặt hàng hoặc nhóm h" | `li > a.flex > span.flex > span.text-xs` | 358,2264,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 860px trong ô 434px): "Nhóm để phân loại khách hàng và nhà cung" | `li > a.flex > span.flex > span.text-xs` | 888,2264,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 1233px trong ô 434px): "Điều kiện để hoá đơn tự chọn mẫu thuế và" | `li > a.flex > span.flex > span.text-xs` | 358,2312,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 601px trong ô 434px): "Bộ dòng tài khoản dựng sẵn cho các bút t" | `li > a.flex > span.flex > span.text-xs` | 358,2584,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 508px trong ô 434px): "Các dòng và công thức làm nên một báo cá" | `li > a.flex > span.flex > span.text-xs` | 888,2584,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 456px trong ô 434px): "Giá và chu kỳ thanh toán của một gói dịc" | `li > a.flex > span.flex > span.text-xs` | 358,2632,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) |
| list:accounting | chính | 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 425px trong ô 284px): "Nhập hoá đơn của nhà cung cấp, duyệt (gh" | `li > a.flex > span.flex > span.text-xs` | 738,418,284,16 |  |
| list:accounting | chính | 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 435px trong ô 284px): "Gán một khoản thanh toán hoặc tiền trả t" | `li > a.flex > span.flex > span.text-xs` | 358,554,284,16 |  |
| list:accounting | chính | 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 367px trong ô 284px): "Nhập số khách hàng và nhà cung cấp còn n" | `li > a.flex > span.flex > span.text-xs` | 738,554,284,16 |  |
| list:accounting | chính | 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 383px trong ô 284px): "Hệ thống tài khoản của công ty, theo cây" | `li > a.flex > span.flex > span.text-xs` | 358,994,284,16 |  |
| list:accounting | chính | 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 339px trong ô 284px): "Nơi ghi nhận chi phí và doanh thu để xem" | `li > a.flex > span.flex > span.text-xs` | 738,994,284,16 |  |
| list:accounting | chính | 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 429px trong ô 284px): "Kỳ kế toán một năm của công ty; năm kế t" | `li > a.flex > span.flex > span.text-xs` | 358,1130,284,16 |  |
| list:accounting | chính | 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 297px trong ô 284px): "Tên các sổ ghi bút toán riêng, để báo cá" | `li > a.flex > span.flex > span.text-xs` | 358,1266,284,16 |  |
| list:accounting | chính | 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 317px trong ô 284px): "Dự án để gắn vào chứng từ và xem lãi lỗ " | `li > a.flex > span.flex > span.text-xs` | 358,1402,284,16 |  |
| list:accounting | chính | 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 349px trong ô 284px): "Hệ số của từng ca làm việc, dùng khi khấ" | `li > a.flex > span.flex > span.text-xs` | 358,1538,284,16 |  |
| list:accounting | chính | 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 380px trong ô 284px): "Gộp nhiều điều khoản thành một lịch trả;" | `li > a.flex > span.flex > span.text-xs` | 358,1626,284,16 |  |
| list:accounting | chính | 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 398px trong ô 284px): "Một đợt trả tiền của hoá đơn: tỷ lệ, các" | `li > a.flex > span.flex > span.text-xs` | 738,1626,284,16 |  |
| list:accounting | chính | 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 369px trong ô 284px): "Ngân hàng mà công ty, khách hàng và nhà " | `li > a.flex > span.flex > span.text-xs` | 358,1762,284,16 |  |
| list:accounting | chính | 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 418px trong ô 284px): "Phân loại tài khoản ngân hàng theo tính " | `li > a.flex > span.flex > span.text-xs` | 358,1810,284,16 |  |
| list:accounting | chính | 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 336px trong ô 284px): "Chia nhỏ một loại tài khoản ngân hàng th" | `li > a.flex > span.flex > span.text-xs` | 738,1810,284,16 |  |
| list:accounting | chính | 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 408px trong ô 284px): "Số dư cuối kỳ ghi trên sao kê của từng t" | `li > a.flex > span.flex > span.text-xs` | 358,1858,284,16 |  |
| list:accounting | chính | 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 391px trong ô 284px): "Luật tự khớp giao dịch ngân hàng với tài" | `li > a.flex > span.flex > span.text-xs` | 738,1858,284,16 |  |
| list:accounting | chính | 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 362px trong ô 284px): "Các dòng thuế và phí áp lên hoá đơn bán," | `li > a.flex > span.flex > span.text-xs` | 358,1994,284,16 |  |
| list:accounting | chính | 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 408px trong ô 284px): "Các dòng thuế và phí áp lên hoá đơn mua," | `li > a.flex > span.flex > span.text-xs` | 738,1994,284,16 |  |
| list:accounting | chính | 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 341px trong ô 284px): "Phần đầu và cuối trang in trên hoá đơn: " | `li > a.flex > span.flex > span.text-xs` | 738,2178,284,16 |  |
| list:accounting | chính | 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 369px trong ô 284px): "Các ngôn ngữ dùng cho khách hàng, nhà cu" | `li > a.flex > span.flex > span.text-xs` | 738,2226,284,16 |  |
| list:accounting | chính | 1024, 768 | xem | Chữ bị cắt ngang (rộng 274px trong ô 189px): "Lập, duyệt (ghi sổ) và theo dõi tiền khá" | `li > a.flex > span.flex > span.text-xs` | 133,418,189,16 |  |
| list:accounting | chính | 1024, 768 | xem | Chữ bị cắt ngang (rộng 277px trong ô 189px): "Phiếu thu, phiếu chi tiền và việc gán và" | `li > a.flex > span.flex > span.text-xs` | 133,466,189,16 |  |
| list:accounting | chính | 1024 | xem | Chữ bị cắt ngang (rộng 210px trong ô 189px): "Bảng kê hoá đơn theo thuế suất" | `li > a.flex > span.flex > span.truncate` | 133,886,189,20 |  |
| list:accounting | chính | 1024, 768 | xem | Chữ bị cắt ngang (rộng 268px trong ô 189px): "Nơi đặt tài sản, xếp thành cây: nhà, tần" | `li > a.flex > span.flex > span.text-xs` | 418,1490,189,16 |  |
| list:accounting | chính | 1024, 768 | xem | Chữ bị cắt ngang (rộng 237px trong ô 189px): "Phí, lãi suất và lời thư cho mỗi lần nhắ" | `li > a.flex > span.flex > span.text-xs` | 133,1674,189,16 |  |
| list:accounting | chính | 1024 | xem | Chữ bị cắt ngang (rộng 200px trong ô 189px): "Phân loại tài khoản ngân hàng" | `li > a.flex > span.flex > span.truncate` | 418,1790,189,20 |  |
| list:accounting | chính | 1024, 768 | xem | Chữ bị cắt ngang (rộng 279px trong ô 189px): "Điều khoản mẫu, được điền vào hoá đơn kh" | `li > a.flex > span.flex > span.text-xs` | 133,2178,189,16 |  |
| list:accounting | chính | 1024, 768 | xem | Chữ bị cắt ngang (rộng 284px trong ô 189px): "Tiêu đề in trên chứng từ thay cho tiêu đ" | `li > a.flex > span.flex > span.text-xs` | 133,2226,189,16 |  |
| list:accounting | chính | 1024, 768 | xem | Chữ bị cắt ngang (rộng 284px trong ô 189px): "Các quốc gia của địa chỉ, nhà cung cấp v" | `li > a.flex > span.flex > span.text-xs` | 133,2274,189,16 |  |
| list:accounting-account-categories | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,247,1086,37 | [ảnh](shots/list-accounting-account-categories/view-ch-nh-1440-light-rowsize.png) |
| list:accounting-accounts | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,37 | [ảnh](shots/list-accounting-accounts/view-ch-nh-1440-light-rowsize.png) |
| list:accounting-asset-categories | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,37 | [ảnh](shots/list-accounting-asset-categories/view-ch-nh-1440-light-rowsize.png) |
| list:accounting-asset-movements | chính | 1780, 1440, 1024 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,253,1432,37 | [ảnh](shots/list-accounting-asset-movements/view-ch-nh-1780-light-rowsize.png) |
| list:accounting-bank-accounts | chính | 1780, 1440, 1024 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,313,1432,37 | [ảnh](shots/list-accounting-bank-accounts/view-ch-nh-1780-light-rowsize.png) |
| list:accounting-banks | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,37 | [ảnh](shots/list-accounting-banks/view-ch-nh-1440-light-rowsize.png) |
| list:accounting-cost-centers | chính | 1440 | xem | Hàng thấp nhất của bảng cao 36px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,36 | [ảnh](shots/list-accounting-cost-centers/view-ch-nh-1440-light-rowsize.png) |
| list:accounting-countries | chính | 1780, 1440, 1024, 768 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,247,1426,37 | [ảnh](shots/list-accounting-countries/view-ch-nh-1780-light-rowsize.png) |
| list:accounting-currencies | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,37 | [ảnh](shots/list-accounting-currencies/view-ch-nh-1440-light-rowsize.png) |
| list:accounting-currency-exchanges | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,271,1092,37 | [ảnh](shots/list-accounting-currency-exchanges/view-ch-nh-1440-light-rowsize.png) |
| list:accounting-financial-report-templates | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,37 | [ảnh](shots/list-accounting-financial-report-templates/view-ch-nh-1440-light-rowsize.png) |
| list:accounting-fiscal-years | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,37 | [ảnh](shots/list-accounting-fiscal-years/view-ch-nh-1440-light-rowsize.png) |
| list:accounting-item-tax-templates | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,37 | [ảnh](shots/list-accounting-item-tax-templates/view-ch-nh-1440-light-rowsize.png) |
| list:accounting-journal-entries | chính | 1780, 1440d, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 132px trong ô 123px): "Phiếu thanh lý tài sản" (×3) | `td[data-slot=table-cell] > span.block` | 613,562,123,19 | [ảnh](shots/list-accounting-journal-entries/view-ch-nh-1440-dark-clip.png) |
| list:accounting-journal-entries | chính | 1780, 1440d, 1440, 1024 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,257,1680,37 | [ảnh](shots/list-accounting-journal-entries/view-ch-nh-1440-dark-rowsize.png) |
| list:accounting-languages | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,247,1086,37 | [ảnh](shots/list-accounting-languages/view-ch-nh-1440-light-rowsize.png) |
| list:accounting-ledger-merges | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt ngang (rộng 340px trong ô 288px): "[e2e] TK gộp A P1 merger on 2026-11-29 1" | `a[data-slot=record-link] > span.block` | 351,218,288,19 | [ảnh](shots/list-accounting-ledger-merges/view-ch-nh-1780-light-clip.png) |
| list:accounting-locations | chính | 1440 | xem | Hàng thấp nhất của bảng cao 36px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,36 | [ảnh](shots/list-accounting-locations/view-ch-nh-1440-light-rowsize.png) |
| list:accounting-modes-of-payment | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,37 | [ảnh](shots/list-accounting-modes-of-payment/view-ch-nh-1440-light-rowsize.png) |
| list:accounting-payment-entries | chính | 1440d, 1440, 1024, 768 | xem | Hàng thấp nhất của bảng cao 46px, luật 32px | `tr[data-slot=table-row]` | 315,253,1092,46 | [ảnh](shots/list-accounting-payment-entries/view-ch-nh-1440-dark-rowsize.png) |
| list:accounting-payment-entries | chính | 1024, 768 | xem | Chữ bị cắt dọc (cao 56px trong ô 37px): "Công ty TNHH Thương mại Tổng hợp Đại Phá" | `td[data-slot=table-cell] > span.line-clamp-2` | 439,257,140,37 | [ảnh](shots/list-accounting-payment-entries/view-ch-nh-1024-light-clip.png) |
| list:accounting-payment-entries | chính | 1024, 768 | xem | Chữ bị cắt dọc (cao 56px trong ô 37px): "Công ty TNHH Thương mại và Dịch vụ Hoàng" | `td[data-slot=table-cell] > span.line-clamp-2` | 439,349,140,37 | [ảnh](shots/list-accounting-payment-entries/view-ch-nh-1024-light-clip.png) |
| list:accounting-payment-terms | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,37 | [ảnh](shots/list-accounting-payment-terms/view-ch-nh-1440-light-rowsize.png) |
| list:accounting-payment-terms-templates | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,37 | [ảnh](shots/list-accounting-payment-terms-templates/view-ch-nh-1440-light-rowsize.png) |
| list:accounting-process-deferred | chính | 1780, 1440, 1024 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,253,1432,37 | [ảnh](shots/list-accounting-process-deferred/view-ch-nh-1780-light-rowsize.png) |
| list:accounting-process-subscriptions | chính | 1780, 1440, 1024 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,253,1426,37 | [ảnh](shots/list-accounting-process-subscriptions/view-ch-nh-1780-light-rowsize.png) |
| list:accounting-projects | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,37 | [ảnh](shots/list-accounting-projects/view-ch-nh-1440-light-rowsize.png) |
| list:accounting-purchase-tax-templates | chính | 1440 | xem | Hàng thấp nhất của bảng cao 36px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,36 | [ảnh](shots/list-accounting-purchase-tax-templates/view-ch-nh-1440-light-rowsize.png) |
| list:accounting-reports-balance-sheet | chính | 1780, 1440, 1024 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,711,1426,37 | [ảnh](shots/list-accounting-reports-balance-sheet/view-ch-nh-1780-light-rowsize.png) |
| list:accounting-reports-cash-flow | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,707,1086,37 | [ảnh](shots/list-accounting-reports-cash-flow/view-ch-nh-1440-light-rowsize.png) |
| list:accounting-reports-general-ledger | chính | 1780, 1024 | xem | Chữ bị cắt dọc (cao 56px trong ô 37px): "Hoá đơn mua mẫu 02: trả ngay bằng tiền m" (×4) | `span[data-slot=cut-text]` | 628,487,196,37 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-1780-light-clip.png) |
| list:accounting-reports-general-ledger | chính | 1780 | xem | Chữ bị cắt dọc (cao 56px trong ô 37px): "Hoá đơn mua mẫu 01: chưa trảSố hoá đơn n" (×3) | `span[data-slot=cut-text]` | 628,671,196,37 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-1780-light-clip.png) |
| list:accounting-reports-general-ledger | chính | 1780, 768 | xem | Chữ bị cắt dọc (cao 56px trong ô 37px): "Công ty Cổ phần Công nghệ và Thiết bị Vă" (×2) | `span[data-slot=cut-text]` | 1073,809,196,37 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-1780-light-clip.png) |
| list:accounting-reports-general-ledger | chính | 1780, 1024 | xem | Chữ bị cắt dọc (cao 56px trong ô 37px): "Phiếu chi mẫu 01: trả một phần hoá đơn m" | `span[data-slot=cut-text]` | 628,1026,196,37 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-1780-light-clip.png) |
| list:accounting-reports-general-ledger | chính | 768 | xem | Chữ bị cắt dọc (cao 56px trong ô 37px): "Thuế GTGT được khấu trừ của hàng hóa, dị" | `span[data-slot=cut-text]` | 297,985,128,37 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-768-light-clip.png) |
| list:accounting-reports-general-ledger | chính | 768 | xem | Chữ bị cắt dọc (cao 48px trong ô 32px): "Công ty TNHH Một thành viên Phân phối Đi" (×2) | `span[data-slot=cut-text]` | 257,1487,168,32 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-768-light-clip.png) |
| list:accounting-reports-general-ledger | chính | 768 | xem | Hàng thấp nhất của bảng cao 46px, luật 44px | `tr[data-slot=table-row]` | 90,392,639,78 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-768-light-rowsize.png) |
| list:accounting-reports-gross-net | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,357,1092,37 | [ảnh](shots/list-accounting-reports-gross-net/view-ch-nh-1440-light-rowsize.png) |
| list:accounting-reports-profit-and-loss | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,747,1086,37 | [ảnh](shots/list-accounting-reports-profit-and-loss/view-ch-nh-1440-light-rowsize.png) |
| list:accounting-reports-trial-balance | chính | 1780, 1440d, 1440, 1024 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,333,1086,37 | [ảnh](shots/list-accounting-reports-trial-balance/view-ch-nh-1440-dark-rowsize.png) |
| list:accounting-sales-tax-templates | chính | 1440 | xem | Hàng thấp nhất của bảng cao 36px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,36 | [ảnh](shots/list-accounting-sales-tax-templates/view-ch-nh-1440-light-rowsize.png) |
| list:accounting-unreconcile-payments | chính | 1780, 1440, 1024 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,249,1432,37 | [ảnh](shots/list-accounting-unreconcile-payments/view-ch-nh-1780-light-rowsize.png) |
| list:excel | chính | 1780, 1440, 1024, 768 | xem | Hàng thấp nhất của bảng cao 43px, luật 32px | `tr[data-slot=table-row]` | 90,227,1651,43 | [ảnh](shots/list-excel/view-ch-nh-1780-light-rowsize.png) |
| list:inbox | chính | 1024 | xem | Chữ bị cắt ngang (rộng 329px trong ô 232px): "Bạn đọc được tin này nghĩa là kênh Hộp t" (×2) | `a[data-slot=row-link] > span.flex > span.min-w-0` | 132,299,232,18 | [ảnh](shots/list-inbox/view-ch-nh-1024-light-clip.png) |
| list:inbox | chính | 1024 | xem | Chữ bị cắt ngang (rộng 323px trong ô 239px): "Tệp xuất 4677 dòng Sổ cái chi tiết đã sẵ" (×2) | `button[data-slot=row-select] > span.flex > span.min-w-0` | 132,1856,239,18 | [ảnh](shots/list-inbox/view-ch-nh-1024-light-clip.png) |
| list:inbox | chính | 390 | xem | Chữ bị cắt ngang (rộng 343px trong ô 248px): "Bạn đọc được tin này nghĩa là kênh Hộp t" (×2) | `a[data-slot=row-link] > span.flex > span.max-w-full` | 72,338,248,19 | [ảnh](shots/list-inbox/view-ch-nh-390-light-clip.png) |
| list:purchasing | chính | 1780, 1440, 1024, 390 | xem | Chữ bị cắt ngang (rộng 320px trong ô 308px): "Công ty TNHH In ấn và Quảng cáo Màu Sắc " | `li > a.flex > span.flex > span.truncate` | 1432,406,308,20 | [ảnh](shots/list-purchasing/view-ch-nh-1780-light-clip.png) |
| list:purchasing | chính | 1780, 1440, 1024, 390 | xem | Chữ bị cắt ngang (rộng 363px trong ô 308px): "Công ty TNHH Dịch vụ Vệ sinh Công nghiệp" | `li > a.flex > span.flex > span.truncate` | 1432,502,308,20 | [ảnh](shots/list-purchasing/view-ch-nh-1780-light-clip.png) |
| list:purchasing | chính | 1780, 1440, 1024, 390 | xem | Chữ bị cắt ngang (rộng 417px trong ô 308px): "Công ty TNHH Tư vấn Giải pháp Quản trị D" | `li > a.flex > span.flex > span.truncate` | 1432,550,308,20 | [ảnh](shots/list-purchasing/view-ch-nh-1780-light-clip.png) |
| list:purchasing | chính | 1780, 1440, 1024, 390 | xem | Chữ bị cắt ngang (rộng 415px trong ô 308px): "Công ty TNHH Dịch vụ Bảo trì và Sửa chữa" | `li > a.flex > span.flex > span.truncate` | 1432,598,308,20 | [ảnh](shots/list-purchasing/view-ch-nh-1780-light-clip.png) |
| list:purchasing | chính | 1024 | xem | Chữ bị cắt ngang (rộng 499px trong ô 439px): "Công ty và cá nhân bán hàng cho mình, kè" | `li > a.flex > span.flex > span.text-xs` | 133,550,439,16 |  |
| list:purchasing-purchase-invoices | chính | 1440d, 1440, 768 | xem | Chữ bị cắt dọc (cao 56px trong ô 37px): "Công ty TNHH Phân phối Công nghệ Sao Việ" (×2) | `td[data-slot=table-cell] > span.line-clamp-2` | 760,416,148,37 | [ảnh](shots/list-purchasing-purchase-invoices/view-ch-nh-1440-dark-clip.png) |
| list:purchasing-purchase-invoices | chính | 1440d, 1440, 1024, 768 | xem | Hàng thấp nhất của bảng cao 46px, luật 32px | `tr[data-slot=table-row]` | 315,253,1092,53 | [ảnh](shots/list-purchasing-purchase-invoices/view-ch-nh-1440-dark-rowsize.png) |
| list:purchasing-purchase-invoices | chính | 768 | xem | Chữ bị cắt dọc (cao 56px trong ô 37px): "[e2e] dm2 1024-mouse-dark 76331 ncc" (×3) | `td[data-slot=table-cell] > span.line-clamp-2` | 408,313,140,37 | [ảnh](shots/list-purchasing-purchase-invoices/view-ch-nh-768-light-clip.png) |
| list:purchasing-purchase-invoices | chính | 768 | xem | Chữ bị cắt dọc (cao 56px trong ô 37px): "Công ty Cổ phần Thiết bị Tin học Viễn Đô" | `td[data-slot=table-cell] > span.line-clamp-2` | 408,561,140,37 | [ảnh](shots/list-purchasing-purchase-invoices/view-ch-nh-768-light-clip.png) |
| list:purchasing-supplier-groups | chính | 1440 | xem | Hàng thấp nhất của bảng cao 36px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,36 | [ảnh](shots/list-purchasing-supplier-groups/view-ch-nh-1440-light-rowsize.png) |
| list:purchasing-suppliers | chính | 1780, 1440, 1024, 768 | xem | Chữ bị cắt dọc (cao 56px trong ô 37px): "Công ty TNHH Samsung Electronics Việt Na" | `a[data-slot=record-link]` | 351,662,202,37 | [ảnh](shots/list-purchasing-suppliers/view-ch-nh-1780-light-clip.png) |
| list:purchasing-suppliers | chính | 1780, 1440, 1024, 768 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,289,1426,46 | [ảnh](shots/list-purchasing-suppliers/view-ch-nh-1780-light-rowsize.png) |
| list:sales-customer-groups | chính | 1440 | xem | Hàng thấp nhất của bảng cao 36px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,36 | [ảnh](shots/list-sales-customer-groups/view-ch-nh-1440-light-rowsize.png) |
| list:sales-customers | chính | 1780, 1440d, 1440, 1024, 768 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,289,1086,37 | [ảnh](shots/list-sales-customers/view-ch-nh-1440-dark-rowsize.png) |
| list:sales-industry-types | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,247,1086,37 | [ảnh](shots/list-sales-industry-types/view-ch-nh-1440-light-rowsize.png) |
| list:sales-item-groups | chính | 1780, 1440, 1024, 768 | xem | Hàng thấp nhất của bảng cao 36px, luật 32px | `tr[data-slot=table-row]` | 315,247,1432,36 | [ảnh](shots/list-sales-item-groups/view-ch-nh-1780-light-rowsize.png) |
| list:sales-items | chính | 1780, 1440, 1024, 768 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,293,1477,37 | [ảnh](shots/list-sales-items/view-ch-nh-1780-light-rowsize.png) |
| list:sales-market-segments | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,37 | [ảnh](shots/list-sales-market-segments/view-ch-nh-1440-light-rowsize.png) |
| list:sales-price-lists | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,37 | [ảnh](shots/list-sales-price-lists/view-ch-nh-1440-light-rowsize.png) |
| list:sales-territories | chính | 1440 | xem | Hàng thấp nhất của bảng cao 36px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,36 | [ảnh](shots/list-sales-territories/view-ch-nh-1440-light-rowsize.png) |
| list:settings-accounting-company | chính | 390 | xem | Chữ bị cắt ngang (rộng 315px trong ô 276px): "Ngày cũ nhất của hoá đơn hoặc khoản trả " | `span[data-slot=select-value]` | 44,5207,276,20 | [ảnh](shots/list-settings-accounting-company/view-ch-nh-390-light-clip.png) |
| list:settings-audit-events | chính | 1780, 1440 | xem | Chữ bị cắt ngang (rộng 190px trong ô 188px): "customer-20261206-0455.xlsx" (×2) | `td[data-slot=table-cell] > span.flex > span.truncate` | 1073,467,188,19 | [ảnh](shots/list-settings-audit-events/view-ch-nh-1780-light-clip.png) |
| list:settings-audit-events | chính | 1780, 1440 | xem | Hàng thấp nhất của bảng cao 43px, luật 32px | `tr[data-slot=table-row]` | 315,289,1426,43 | [ảnh](shots/list-settings-audit-events/view-ch-nh-1780-light-rowsize.png) |
| list:settings-audit-events | chính | 1440 | xem | Chữ bị cắt ngang (rộng 116px trong ô 96px): "172.21.0.1" (×44) | `td[data-slot=table-cell]` | 1421,293,96,43 |  |
| list:settings-background-jobs | chính | 1780, 1440, 1024, 768 | xem | Hàng thấp nhất của bảng cao 43px, luật 32px (×2) | `tr[data-slot=table-row]` | 315,1352,1426,43 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-1780-light-rowsize.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 226px trong ô 96px): "@nocobase/app-plugin-schedulerLịch" | `td[data-slot=table-cell]` | 90,450,96,44 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 151px trong ô 96px): "app.mutation-receiptsLịch" | `td[data-slot=table-cell]` | 90,494,96,44 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 175px trong ô 96px): "erp2.accounting-deferredLịch" | `td[data-slot=table-cell]` | 90,538,96,44 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 199px trong ô 96px): "erp2.accounting-depreciationLịch" | `td[data-slot=table-cell]` | 90,582,96,44 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 206px trong ô 96px): "erp2.accounting-financial-runsLịch" | `td[data-slot=table-cell]` | 90,626,96,44 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 187px trong ô 96px): "erp2.accounting-fiscal-yearLịch" | `td[data-slot=table-cell]` | 90,670,96,44 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 185px trong ô 96px): "erp2.accounting-fx-revalueLịch" | `td[data-slot=table-cell]` | 90,714,96,44 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 211px trong ô 96px): "erp2.accounting-invoice-statusLịch" | `td[data-slot=table-cell]` | 90,758,96,44 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 144px trong ô 96px): "erp2.accounting-pcvLịch" | `td[data-slot=table-cell]` | 90,802,96,44 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 161px trong ô 96px): "erp2.accounting-repostLịch" | `td[data-slot=table-cell]` | 90,846,96,44 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 116px trong ô 96px): "erp2.assignmentLịch" | `td[data-slot=table-cell]` | 90,934,96,44 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 124px trong ô 96px): "erp2.audit-outboxLịch" | `td[data-slot=table-cell]` | 90,978,96,44 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 138px trong ô 96px): "erp2.audit-retentionLịch" | `td[data-slot=table-cell]` | 90,1022,96,44 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 109px trong ô 96px): "erp2.bank-rulesLịch" | `td[data-slot=table-cell]` | 90,1066,96,44 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 197px trong ô 96px): "erp2.submission-queue-clearLịch" | `td[data-slot=table-cell]` | 90,1286,96,44 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 231px trong ô 96px): "@nocobase/app-plugin-foundationViệc" | `td[data-slot=table-cell]` | 90,1330,96,44 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 234px trong ô 96px): "@nocobase/app-plugin-notificationViệc" | `td[data-slot=table-cell]` | 90,1374,96,44 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 153px trong ô 96px): "erp2.opening-invoicesViệc" | `td[data-slot=table-cell]` | 90,1462,96,44 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 160px trong ô 96px): "erp2.submission-queueViệc" | `td[data-slot=table-cell]` | 90,1647,96,44 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 66px trong ô 63px): "Số lần chạy" | `button[data-slot=data-table-sort] > span.truncate` | 630,1784,63,16 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 128px trong ô 112px): "app.mutation-receipts" | `td[data-slot=table-cell] > span.flex > span.text-xs` | 100,1844,112,16 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 150px trong ô 112px): "erp2.accounting-deferred" | `td[data-slot=table-cell] > span.flex > span.text-xs` | 100,1901,112,16 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 171px trong ô 112px): "erp2.accounting-depreciation" (×2) | `td[data-slot=table-cell] > span.flex > span.text-xs` | 100,1959,112,16 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 181px trong ô 112px): "erp2.accounting-financial-runs" (×2) | `td[data-slot=table-cell] > span.flex > span.text-xs` | 100,2074,112,16 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 164px trong ô 112px): "erp2.accounting-fiscal-year" | `td[data-slot=table-cell] > span.flex > span.text-xs` | 100,2189,112,16 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 161px trong ô 112px): "erp2.accounting-fx-revalue" | `td[data-slot=table-cell] > span.flex > span.text-xs` | 100,2247,112,16 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 183px trong ô 112px): "erp2.accounting-invoice-status" | `td[data-slot=table-cell] > span.flex > span.text-xs` | 100,2304,112,16 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 121px trong ô 112px): "erp2.accounting-pcv" | `td[data-slot=table-cell] > span.flex > span.text-xs` | 100,2362,112,16 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 137px trong ô 112px): "erp2.accounting-repost" (×5) | `td[data-slot=table-cell] > span.flex > span.text-xs` | 100,2419,112,16 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 121px trong ô 112px): "assignment-sweep" | `td[data-slot=table-cell] > span.flex > span.truncate` | 100,2746,112,19 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 115px trong ô 112px): "erp2.audit-retention" | `td[data-slot=table-cell] > span.flex > span.text-xs` | 100,2880,112,16 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 138px trong ô 112px): "notice-outbox-sweep" | `td[data-slot=table-cell] > span.flex > span.truncate` | 100,3034,112,19 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt ngang (rộng 172px trong ô 112px): "erp2.submission-queue-clear" | `td[data-slot=table-cell] > span.flex > span.text-xs` | 100,3225,112,16 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-background-jobs | chính | 768 | xem | Chữ bị cắt dọc (cao 66px trong ô 60px): "@nocobase/app-plugin-schedulerapp.mutati" | `td[data-slot=table-cell]` | 208,3367,354,60 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Đưa trợ lý AI vào công việc nghiệp vụ để" | `li > a.flex > span.flex > span.line-clamp-1` | 391,311,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Cho phép các hệ thống bên ngoài đã được " | `li > a.flex > span.flex > span.line-clamp-1` | 391,388,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Cho người dùng đăng nhập bằng danh tính " | `li > a.flex > span.flex > span.line-clamp-1` | 391,465,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Kiểm soát trang, thao tác và dữ liệu mà " | `li > a.flex > span.flex > span.line-clamp-1` | 391,542,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Thu hẹp thêm quyền truy cập dữ liệu của " | `li > a.flex > span.flex > span.line-clamp-1` | 391,619,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | Chữ bị cắt dọc (cao 48px trong ô 16px): "Điều phối các thao tác diễn ra cùng lúc " | `li > a.flex > span.flex > span.line-clamp-1` | 391,696,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Duyệt các kết nối cơ sở dữ liệu, collect" | `li > a.flex > span.flex > span.line-clamp-1` | 391,773,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Đính kèm tệp vào bản ghi nghiệp vụ với c" | `li > a.flex > span.flex > span.line-clamp-1` | 391,850,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | Chữ bị cắt dọc (cao 48px trong ô 16px): "Khám phá các tính năng sẵn có, tình huốn" | `li > a.flex > span.flex > span.line-clamp-1` | 391,927,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Cho người dùng chuyển ngôn ngữ ứng dụng " | `li > a.flex > span.flex > span.line-clamp-1` | 391,1004,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Sắp xếp tri thức để các nhóm tìm và dùng" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1081,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Kết nối tài khoản email, gửi, nhận và đồ" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1158,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Thông báo cho đúng người khi sự kiện ngh" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1235,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Gom thông báo cá nhân vào trong ứng dụng" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1312,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Gửi thông báo nghiệp vụ qua email, Feish" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1389,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Gửi thông báo tới trình duyệt và điện th" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1466,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Chạy công việc định kỳ vào thời điểm chỉ" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1543,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Cung cấp cho Agent hướng dẫn xây dựng tà" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1620,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Quản lý thành viên ứng dụng, trạng thái " | `li > a.flex > span.flex > span.line-clamp-1` | 391,1697,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Kết nối cơ sở dữ liệu và xem các kết nối" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1774,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Dùng chung khoá giữa các tiến trình máy " | `li > a.flex > span.flex > span.line-clamp-1` | 391,1851,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | Chữ bị cắt dọc (cao 48px trong ô 16px): "Chia việc nền và lịch chạy định kỳ cho m" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1928,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | Chữ bị cắt dọc (cao 48px trong ô 16px): "Giữ việc chờ gửi như thông báo và email " | `li > a.flex > span.flex > span.line-clamp-1` | 391,2005,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | Chữ bị cắt dọc (cao 48px trong ô 16px): "Truyền cập nhật trực tiếp qua Redis, để " | `li > a.flex > span.flex > span.line-clamp-1` | 391,2082,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Chạy công việc dài ở chế độ nền trong kh" | `li > a.flex > span.flex > span.line-clamp-1` | 391,2159,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | Chữ bị cắt dọc (cao 48px trong ô 16px): "Định nghĩa trạng thái bản ghi nghiệp vụ," | `li > a.flex > span.flex > span.line-clamp-1` | 391,2236,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Xử lý các đợt công việc dồn dập qua queu" | `li > a.flex > span.flex > span.line-clamp-1` | 391,2313,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) |
| list:settings-capabilities | chính | 390 | xem | Chữ bị cắt dọc (cao 32px trong ô 16px): "Giữ trang luôn mới khi thông tin nghiệp " | `li > a.flex > span.flex > span.line-clamp-1` | 93,2551,262,16 |  |
| list:settings-database-explorer | chính | 1780, 1440, 1024 | xem | Chữ bị cắt ngang (rộng 261px trong ô 233px): "authorizationPermissionSetAssignments" | `li > a.flex > span.flex > span.truncate` | 363,2206,233,20 | [ảnh](shots/list-settings-database-explorer/view-ch-nh-1780-light-clip.png) |
| list:settings-database-explorer | chính | 1780, 1440, 1024 | xem | Chữ bị cắt ngang (rộng 266px trong ô 233px): "authorizationRestrictionRuleAssignments" | `li > a.flex > span.flex > span.truncate` | 363,2282,233,20 | [ảnh](shots/list-settings-database-explorer/view-ch-nh-1780-light-clip.png) |
| list:settings-database-explorer | chính | 1780, 1440, 1024 | xem | Chữ bị cắt ngang (rộng 255px trong ô 233px): "bankStatementImportLogColumnMaps" | `li > a.flex > span.flex > span.truncate` | 363,2738,233,20 | [ảnh](shots/list-settings-database-explorer/view-ch-nh-1780-light-clip.png) |
| list:settings-database-explorer | chính | 1780, 1440, 1024, 390 | xem | Chữ bị cắt ngang (rộng 296px trong ô 233px): "processPaymentReconciliationLogAllocatio" | `li > a.flex > span.flex > span.truncate` | 363,7184,233,20 | [ảnh](shots/list-settings-database-explorer/view-ch-nh-1780-light-clip.png) |
| list:settings-database-explorer | chính | 1780, 1440, 1024 | xem | Chữ bị cắt ngang (rộng 240px trong ô 233px): "processPeriodClosingVoucherDetails" | `li > a.flex > span.flex > span.truncate` | 363,7298,233,20 | [ảnh](shots/list-settings-database-explorer/view-ch-nh-1780-light-clip.png) |
| list:settings-database-explorer | chính | 1780, 1440, 1024 | xem | Chữ bị cắt ngang (rộng 235px trong ô 233px): "purchaseInvoiceItemWiseTaxDetails" | `li > a.flex > span.flex > span.truncate` | 363,7488,233,20 | [ảnh](shots/list-settings-database-explorer/view-ch-nh-1780-light-clip.png) |
| list:settings-database-explorer | chính | 1780, 1440, 1024 | xem | Chữ bị cắt ngang (rộng 248px trong ô 233px): "purchaseTaxesAndChargesTemplates" | `li > a.flex > span.flex > span.truncate` | 363,7716,233,20 | [ảnh](shots/list-settings-database-explorer/view-ch-nh-1780-light-clip.png) |
| list:settings-excel | chính | 1780, 1440, 1024, 768 | xem | Hàng thấp nhất của bảng cao 43px, luật 32px | `tr[data-slot=table-row]` | 315,245,1426,43 | [ảnh](shots/list-settings-excel/view-ch-nh-1780-light-rowsize.png) |
| list:settings-notifications-types | chính | 1780, 1440, 1024, 768 | xem | Hàng thấp nhất của bảng cao 40px, luật 32px | `tr[data-slot=table-row]` | 314,294,1428,40 | [ảnh](shots/list-settings-notifications-types/view-ch-nh-1780-light-rowsize.png) |
| list:settings-notifications-types | chính | 1780, 1440, 1024 | xem | Hàng tiêu đề cao 36px, luật 30px | `tr[data-slot=table-row]` | 314,258,1428,36 | [ảnh](shots/list-settings-notifications-types/view-ch-nh-1780-light-rowsize.png) |
| list:settings-organization | chính | 1780, 1440d, 1440, 1024 | xem | Chữ bị cắt ngang (rộng 178px trong ô 161px): "Phòng Hành chính Nhân sự" | `div[data-slot=org-tree-row] > span.min-w-0` | 346,362,161,20 | [ảnh](shots/list-settings-organization/view-ch-nh-1440-dark-clip.png) |
| list:settings-organization | chính | 1780, 1440d, 1440, 1024 | xem | Chữ bị cắt ngang (rộng 180px trong ô 161px): "Phòng Công nghệ thông tin" | `div[data-slot=org-tree-row] > span.min-w-0` | 346,394,161,20 | [ảnh](shots/list-settings-organization/view-ch-nh-1440-dark-clip.png) |
| list:settings-organization | chính | 1780, 1440d, 1440, 1024 | xem | Chữ bị cắt ngang (rộng 181px trong ô 149px): "Phòng Kinh doanh Đà Nẵng" | `div[data-slot=org-tree-row] > span.min-w-0` | 358,458,149,20 | [ảnh](shots/list-settings-organization/view-ch-nh-1440-dark-clip.png) |
| list:settings-organization | chính | 768 | xem | Chữ bị cắt ngang (rộng 125px trong ô 121px): "Nguyễn Văn Hùng" | `button[data-slot=record-link]` | 197,318,121,20 | [ảnh](shots/list-settings-organization/view-ch-nh-768-light-clip.png) |
| list:settings-organization | chính | 768 | xem | Chữ bị cắt ngang (rộng 85px trong ô 81px): "Trần Thị Mai" | `button[data-slot=record-link]` | 189,366,81,20 | [ảnh](shots/list-settings-organization/view-ch-nh-768-light-clip.png) |
| list:settings-organization | chính | 768 | xem | Chữ bị cắt ngang (rộng 101px trong ô 97px): "Lê Quang Vinh" | `button[data-slot=record-link]` | 189,396,97,20 | [ảnh](shots/list-settings-organization/view-ch-nh-768-light-clip.png) |
| list:settings-print-templates | chính | 1780, 1440, 1024, 768, 390 | xem | Hàng thấp nhất của bảng cao 43px, luật 32px | `tr[data-slot=table-row]` | 315,245,1432,43 | [ảnh](shots/list-settings-print-templates/view-ch-nh-1780-light-rowsize.png) |
| list:settings-users | chính | 1780, 1440d, 1440, 390d, 390 | xem | Chữ bị cắt ngang (rộng 189px trong ô 187px): "pham.van.binh@anphat.example" | `span.flex > span.text-xs > span.flex > span.min-w-0` | 484,321,187,16 | [ảnh](shots/list-settings-users/view-ch-nh-1440-dark-clip.png) |
| list:settings-users | chính | 1780, 1440d, 1440, 390d, 390 | xem | Chữ bị cắt ngang (rộng 190px trong ô 186px): "tran.dinh.trong@anphat.example" | `span.flex > span.text-xs > span.flex > span.min-w-0` | 485,374,186,16 | [ảnh](shots/list-settings-users/view-ch-nh-1440-dark-clip.png) |
| list:settings-users | chính | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Chữ bị cắt ngang (rộng 197px trong ô 179px): "nguyen.thi.xuan@anphat.example" | `span.flex > span.text-xs > span.flex > span.min-w-0` | 492,480,179,16 | [ảnh](shots/list-settings-users/view-ch-nh-1440-dark-clip.png) |
| list:settings-users | chính | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Chữ bị cắt ngang (rộng 198px trong ô 178px): "phan.thanh.tung@anphat.example" | `span.flex > span.text-xs > span.flex > span.min-w-0` | 493,641,178,16 | [ảnh](shots/list-settings-users/view-ch-nh-1440-dark-clip.png) |
| list:settings-users | chính | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Chữ bị cắt ngang (rộng 208px trong ô 168px): "nguyen.van.thanh@anphat.example" | `span.flex > span.text-xs > span.flex > span.min-w-0` | 503,747,168,16 | [ảnh](shots/list-settings-users/view-ch-nh-1440-dark-clip.png) |
| list:settings-users | chính | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Chữ bị cắt ngang (rộng 195px trong ô 181px): "trinh.cong.minh@anphat.example" | `span.flex > span.text-xs > span.flex > span.min-w-0` | 490,908,181,16 | [ảnh](shots/list-settings-users/view-ch-nh-1440-dark-clip.png) |
| list:settings-users | chính | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Chữ bị cắt ngang (rộng 193px trong ô 183px): "pham.thu.trang@anphat.example" | `span.flex > span.text-xs > span.flex > span.min-w-0` | 488,961,183,16 | [ảnh](shots/list-settings-users/view-ch-nh-1440-dark-clip.png) |
| list:settings-users | chính | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Chữ bị cắt ngang (rộng 197px trong ô 179px): "nguyen.duc.anh@anphat.example" | `span.flex > span.text-xs > span.flex > span.min-w-0` | 492,1012,179,16 | [ảnh](shots/list-settings-users/view-ch-nh-1440-dark-clip.png) |
| list:settings-users | chính | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Chữ bị cắt ngang (rộng 201px trong ô 175px): "vo.thi.thanh.thuy@anphat.example" | `span.flex > span.text-xs > span.flex > span.min-w-0` | 496,1120,175,16 | [ảnh](shots/list-settings-users/view-ch-nh-1440-dark-clip.png) |
| list:settings-users | chính | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Chữ bị cắt ngang (rộng 218px trong ô 158px): "nguyen.thi.kim.loan@anphat.example" | `span.flex > span.text-xs > span.flex > span.min-w-0` | 513,1226,158,16 | [ảnh](shots/list-settings-users/view-ch-nh-1440-dark-clip.png) |
| list:settings-users | chính | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Chữ bị cắt ngang (rộng 215px trong ô 161px): "huynh.thanh.phong@anphat.example" | `span.flex > span.text-xs > span.flex > span.min-w-0` | 510,1281,161,16 | [ảnh](shots/list-settings-users/view-ch-nh-1440-dark-clip.png) |
| list:settings-users | chính | 1780, 1440d, 1440 | xem | Hàng thấp nhất của bảng cao 43px, luật 32px | `tr[data-slot=table-row]` | 315,251,1397,43 | [ảnh](shots/list-settings-users/view-ch-nh-1440-dark-rowsize.png) |
| list:settings-users | chính | 390d, 390 | xem | Chữ bị cắt ngang (rộng 156px trong ô 152px): "minh02227227@gmail.com" | `span.flex > span.text-xs > span.flex > span.min-w-0` | 151,391,152,16 | [ảnh](shots/list-settings-users/view-ch-nh-390-dark-clip.png) |
| list:settings-users | chính | 390d, 390 | xem | Chữ bị cắt ngang (rộng 179px trong ô 118px): "doan.van.quy@anphat.example" | `span.flex > span.text-xs > span.flex > span.min-w-0` | 185,913,118,16 | [ảnh](shots/list-settings-users/view-ch-nh-390-dark-clip.png) |
| list:settings-users | chính | 390d, 390 | xem | Chữ bị cắt ngang (rộng 165px trong ô 132px): "vo.van.hau@anphat.example" | `span.flex > span.text-xs > span.flex > span.min-w-0` | 171,1285,132,16 | [ảnh](shots/list-settings-users/view-ch-nh-390-dark-clip.png) |
| list:settings-users | chính | 390d, 390 | xem | Chữ bị cắt ngang (rộng 151px trong ô 146px): "le.thi.my@anphat.example" | `span.flex > span.text-xs > span.flex > span.min-w-0` | 157,1499,146,16 | [ảnh](shots/list-settings-users/view-ch-nh-390-dark-clip.png) |
| list:settings-users | chính | 390d, 390 | xem | Chữ bị cắt ngang (rộng 165px trong ô 132px): "ho.thi.dung@anphat.example" | `span.flex > span.text-xs > span.flex > span.min-w-0` | 171,1927,132,16 | [ảnh](shots/list-settings-users/view-ch-nh-390-dark-clip.png) |
| list:settings-users | chính | 390d, 390 | xem | Chữ bị cắt ngang (rộng 155px trong ô 142px): "ta.thi.hoa@anphat.example" | `span.flex > span.text-xs > span.flex > span.min-w-0` | 161,2299,142,16 | [ảnh](shots/list-settings-users/view-ch-nh-390-dark-clip.png) |
| list:settings-users | chính | 390d, 390 | xem | Chữ bị cắt ngang (rộng 182px trong ô 115px): "luu.quang.huy@anphat.example" | `span.flex > span.text-xs > span.flex > span.min-w-0` | 188,2507,115,16 | [ảnh](shots/list-settings-users/view-ch-nh-390-dark-clip.png) |
| list:settings-users | chính | 390d, 390 | xem | Chữ bị cắt ngang (rộng 157px trong ô 140px): "le.thi.bich@anphat.example" | `span.flex > span.text-xs > span.flex > span.min-w-0` | 163,3255,140,16 | [ảnh](shots/list-settings-users/view-ch-nh-390-dark-clip.png) |
| list:settings-users | chính | 390d, 390 | xem | Chữ bị cắt ngang (rộng 170px trong ô 127px): "tran.van.loc@anphat.example" | `span.flex > span.text-xs > span.flex > span.min-w-0` | 176,3623,127,16 | [ảnh](shots/list-settings-users/view-ch-nh-390-dark-clip.png) |
| list:stock-item-groups | chính | 1440 | xem | Hàng thấp nhất của bảng cao 36px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,36 | [ảnh](shots/list-stock-item-groups/view-ch-nh-1440-light-rowsize.png) |
| list:stock-items | chính | 1780, 1440, 1024, 768 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,293,1477,37 | [ảnh](shots/list-stock-items/view-ch-nh-1780-light-rowsize.png) |
| list:stock-uom-categories | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,247,1086,37 | [ảnh](shots/list-stock-uom-categories/view-ch-nh-1440-light-rowsize.png) |
| list:stock-uoms | chính | 1440 | xem | Hàng thấp nhất của bảng cao 37px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,37 | [ảnh](shots/list-stock-uoms/view-ch-nh-1440-light-rowsize.png) |
| list:stock-warehouses | chính | 1440 | xem | Hàng thấp nhất của bảng cao 36px, luật 32px | `tr[data-slot=table-row]` | 315,247,1092,36 | [ảnh](shots/list-stock-warehouses/view-ch-nh-1440-light-rowsize.png) |
| rec:customer:edit | Thông tin | 1024 | soạn | Chữ bị cắt ngang (rộng 91px trong ô 88px): "Chọn khu vực" | `button[data-slot=catalog-picker] > span.min-w-0` | 93,119,88,20 | [ảnh](shots/rec-customer-edit/edit-th-ng-tin-1024-light-clip.png) |
| rec:journalEntry:approved | Bút toán | 1440 | xem | Hàng thấp nhất của bảng cao 46px, luật 32px | `tr[data-slot=table-row]` | 308,174,1106,46 | [ảnh](shots/rec-journalentry-approved/view-b-t-to-n-1440-light-rowsize.png) |
| rec:journalEntry:draft | Bút toán | 1440 | soạn | Hàng thấp nhất của bảng cao 46px, luật 32px | `tr[data-slot=table-row]` | 308,206,1106,46 | [ảnh](shots/rec-journalentry-draft/edit-b-t-to-n-1440-light-rowsize.png) |
| rec:paymentEntry:approved | Bút toán | 1440 | xem | Hàng thấp nhất của bảng cao 46px, luật 32px | `tr[data-slot=table-row]` | 308,174,1106,46 | [ảnh](shots/rec-paymententry-approved/view-b-t-to-n-1440-light-rowsize.png) |
| rec:priceList:edit | Thông tin | 390 | soạn | Chữ bị cắt dọc (cao 62px trong ô 44px): "Laptop Dell Inspiron 15 3520 i5-1235U 8G" | `li[data-slot=price-line] > div.grid > button.min-h-11` | 17,462,162,44 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-390-light-clip.png) |
| rec:priceList:edit | Thông tin | 390 | soạn | Chữ bị cắt dọc (cao 62px trong ô 44px): "Laptop Lenovo IdeaPad Slim 3 15IAH8 i5-1" | `li[data-slot=price-line] > div.grid > button.min-h-11` | 17,515,162,44 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-390-light-clip.png) |
| rec:priceList:edit | Thông tin | 390 | soạn | Chữ bị cắt dọc (cao 62px trong ô 44px): "Máy tính để bàn HP ProDesk 400 G9 Mini T" | `li[data-slot=price-line] > div.grid > button.min-h-11` | 17,568,162,44 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-390-light-clip.png) |
| rec:priceList:edit | Thông tin | 390 | soạn | Chữ bị cắt dọc (cao 62px trong ô 44px): "Máy tính All-in-One Asus V440VAK 23.8 in" | `li[data-slot=price-line] > div.grid > button.min-h-11` | 17,621,162,44 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-390-light-clip.png) |
| rec:priceList:edit | Thông tin | 390 | soạn | Chữ bị cắt dọc (cao 62px trong ô 44px): "Bộ nhớ RAM Kingston Fury Beast 16GB DDR4" | `li[data-slot=price-line] > div.grid > button.min-h-11` | 17,727,162,44 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-390-light-clip.png) |
| rec:salesInvoice:draft | Chi tiết | 1440d, 1440 | soạn | Chữ bị cắt ngang (rộng 184px trong ô 117px): "Chọn điều khoản thanh toán" | `button[data-slot=catalog-picker] > span.min-w-0` | 407,-357,117,20 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-dark-clip.png) |

### Luật 23: ô nhập một chiều cao

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:journalEntry:draft | Chi tiết | 1440d, 1440, 1024 | soạn | Ô nhập trong một hàng lệch nhau: cao 32 đến 110px, tâm lệch 0px | `button[data-slot=catalog-picker]` | 379,470,168,110 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-dark-inputheights.png) |
| rec:purchaseInvoice:draft | Chi tiết | 1440d, 1440, 1024 | soạn | Ô nhập trong một hàng lệch nhau: cao 32 đến 70px, tâm lệch 0px (×2) | `button[data-slot=catalog-picker]` | 379,-1048,180,70 | [ảnh](shots/rec-purchaseinvoice-draft/edit-chi-ti-t-1440-dark-inputheights.png) |
| rec:salesInvoice:draft | Chi tiết | 1440d, 1440 | soạn | Ô nhập trong một hàng lệch nhau: cao 32 đến 50px, tâm lệch 0px | `button[data-slot=catalog-picker]` | 379,-909,165,50 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-dark-inputheights.png) |

### Luật 24: không thẻ gập ở thân, trường bắt buộc không bị gập

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:account:edit | Thông tin | 1440, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 441,375,654,137 | [ảnh](shots/rec-account-edit/edit-th-ng-tin-1440-light-folds.png) |
| rec:account:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,350,151 | [ảnh](shots/rec-account-view/view-th-ng-tin-390-light-folds.png) |
| rec:account:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,151 |  |
| rec:accountCategory:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,207,622,47 | [ảnh](shots/rec-accountcategory-view/view-th-ng-tin-1440-light-folds.png) |
| rec:accountCategory:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,207,622,47 |  |
| rec:accountingDimension:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=collapsible]` | 441,191,648,24 | [ảnh](shots/rec-accountingdimension-view/view-nh-t-k-1440-light-folds.png) |
| rec:accountingDimension:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,213,350,151 | [ảnh](shots/rec-accountingdimension-view/view-th-ng-tin-390-light-folds.png) |
| rec:accountingDimension:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,213,350,151 |  |
| rec:accountingPeriod:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,215,350,151 | [ảnh](shots/rec-accountingperiod-view/view-th-ng-tin-390-light-folds.png) |
| rec:accountingPeriod:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,215,356,151 |  |
| rec:assetCategory:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,215,350,151 | [ảnh](shots/rec-assetcategory-view/view-th-ng-tin-390-light-folds.png) |
| rec:assetCategory:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,215,356,151 |  |
| rec:assetShiftFactor:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,175,622,47 | [ảnh](shots/rec-assetshiftfactor-view/view-th-ng-tin-1440-light-folds.png) |
| rec:assetShiftFactor:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,175,622,47 |  |
| rec:bank:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 | [ảnh](shots/rec-bank-view/view-th-ng-tin-1440-light-folds.png) |
| rec:bank:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 |  |
| rec:bankAccount:edit | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 781,495,654,137 | [ảnh](shots/rec-bankaccount-edit/edit-th-ng-tin-1780-light-folds.png) |
| rec:bankAccount:view | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 781,311,654,74 | [ảnh](shots/rec-bankaccount-view/view-th-ng-tin-1780-light-folds.png) |
| rec:bankAccount:view | Thông tin | 1024, 768, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 281,175,712,46 |  |
| rec:bankAccount:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,215,356,151 |  |
| rec:bankAccountBalance:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,350,151 | [ảnh](shots/rec-bankaccountbalance-view/view-th-ng-tin-390-light-folds.png) |
| rec:bankAccountBalance:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,151 |  |
| rec:bankAccountSubtype:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,175,622,47 | [ảnh](shots/rec-bankaccountsubtype-view/view-th-ng-tin-1440-light-folds.png) |
| rec:bankAccountSubtype:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,175,622,47 |  |
| rec:bankAccountType:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,175,622,47 | [ảnh](shots/rec-bankaccounttype-view/view-th-ng-tin-1440-light-folds.png) |
| rec:bankAccountType:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,175,622,47 |  |
| rec:costCenter:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,175,622,47 | [ảnh](shots/rec-costcenter-view/view-th-ng-tin-1440-light-folds.png) |
| rec:costCenter:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,175,622,47 |  |
| rec:currency:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 | [ảnh](shots/rec-currency-view/view-th-ng-tin-1440-light-folds.png) |
| rec:currency:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 793,326,622,74 | [ảnh](shots/rec-currency-view/view-th-ng-tin-1440-light-folds.png) |
| rec:currency:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 |  |
| rec:currencyExchange:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,175,622,47 | [ảnh](shots/rec-currencyexchange-view/view-th-ng-tin-1440-light-folds.png) |
| rec:currencyExchange:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,175,622,47 |  |
| rec:customer:edit | Thông tin | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 307,63,782,283 | [ảnh](shots/rec-customer-edit/edit-th-ng-tin-1440-dark-folds.png) |
| rec:customer:view | Thông tin | 768, 390d, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,350,296 | [ảnh](shots/rec-customer-view/view-th-ng-tin-390-dark-folds.png) |
| rec:customer:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,296 |  |
| rec:customerGroup:edit | Thông tin | 1440, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 793,353,622,169 | [ảnh](shots/rec-customergroup-edit/edit-th-ng-tin-1440-light-folds.png) |
| rec:customerGroup:edit | Nhật ký | 1440, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=collapsible]` | 793,231,622,24 |  |
| rec:customerGroup:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,103 | [ảnh](shots/rec-customergroup-view/view-th-ng-tin-1440-light-folds.png) |
| rec:customerGroup:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,103 |  |
| rec:customerGroup:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=collapsible]` | 793,358,622,24 |  |
| rec:dunning:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 653,481,744,273 | [ảnh](shots/rec-dunning-draft/edit-th-ng-tin-1780-light-folds.png) |
| rec:dunningType:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,350,151 | [ảnh](shots/rec-dunningtype-view/view-th-ng-tin-390-light-folds.png) |
| rec:dunningType:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,151 |  |
| rec:financeBook:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 | [ảnh](shots/rec-financebook-view/view-th-ng-tin-1440-light-folds.png) |
| rec:financeBook:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 |  |
| rec:financialReportTemplate:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,243,350,151 | [ảnh](shots/rec-financialreporttemplate-view/view-th-ng-tin-390-light-folds.png) |
| rec:financialReportTemplate:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,243,356,151 |  |
| rec:fiscalYear:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 | [ảnh](shots/rec-fiscalyear-view/view-th-ng-tin-1440-light-folds.png) |
| rec:fiscalYear:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 |  |
| rec:industryType:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,175,622,47 | [ảnh](shots/rec-industrytype-view/view-th-ng-tin-1440-light-folds.png) |
| rec:industryType:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,175,622,47 |  |
| rec:item:edit | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 307,119,1122,111 | [ảnh](shots/rec-item-edit/edit-th-ng-tin-1780-light-folds.png) |
| rec:item:edit | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "[e2e] TSCĐ UB20-2 7mdw nhóm" [vị trí 2: div[data-slot=doc-fold]] | `button[data-slot=catalog-picker]` | 600,330,536,32 | [ảnh](shots/rec-item-edit/edit-th-ng-tin-1780-light-requiredinfold.png) |
| rec:item:edit | Nhật ký | 1440, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "[e2e] TSCĐ UB20-2 7mdw nhóm" [vị trí 2: div[data-slot=doc-fold]] | `button[data-slot=catalog-picker]` | 0,0,0,0 |  |
| rec:item:view | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 307,311,1128,158 | [ảnh](shots/rec-item-view/view-th-ng-tin-1780-light-folds.png) |
| rec:item:view | Thông tin | 768, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 82,179,655,254 | [ảnh](shots/rec-item-view/view-th-ng-tin-768-light-folds.png) |
| rec:item:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,215,356,254 |  |
| rec:itemGroup:edit | Thông tin | 1440, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 793,283,616,473 | [ảnh](shots/rec-itemgroup-edit/edit-th-ng-tin-1440-light-folds.png) |
| rec:itemGroup:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,103 | [ảnh](shots/rec-itemgroup-view/view-th-ng-tin-1440-light-folds.png) |
| rec:itemGroup:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,103 |  |
| rec:itemTaxTemplate:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,215,350,151 | [ảnh](shots/rec-itemtaxtemplate-view/view-th-ng-tin-390-light-folds.png) |
| rec:itemTaxTemplate:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,215,356,151 |  |
| rec:journalEntry:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 307,545,750,116 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-dark-folds.png) |
| rec:journalEntry:approved | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=collapsible]` | 307,291,1108,24 |  |
| rec:journalEntry:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 307,647,750,493 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-dark-folds.png) |
| rec:journalEntryTemplate:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,215,350,151 | [ảnh](shots/rec-journalentrytemplate-view/view-th-ng-tin-390-light-folds.png) |
| rec:journalEntryTemplate:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,215,356,151 |  |
| rec:language:edit | Thông tin | 1440, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 793,375,622,207 | [ảnh](shots/rec-language-edit/edit-th-ng-tin-1440-light-folds.png) |
| rec:language:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 | [ảnh](shots/rec-language-view/view-th-ng-tin-1440-light-folds.png) |
| rec:language:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 |  |
| rec:letterHead:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,350,151 | [ảnh](shots/rec-letterhead-view/view-th-ng-tin-390-light-folds.png) |
| rec:letterHead:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,151 |  |
| rec:location:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 | [ảnh](shots/rec-location-view/view-th-ng-tin-1440-light-folds.png) |
| rec:location:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 |  |
| rec:maintenanceTeam:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,215,350,151 | [ảnh](shots/rec-maintenanceteam-view/view-th-ng-tin-390-light-folds.png) |
| rec:maintenanceTeam:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,215,356,151 |  |
| rec:marketSegment:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 | [ảnh](shots/rec-marketsegment-view/view-th-ng-tin-1440-light-folds.png) |
| rec:marketSegment:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 |  |
| rec:modeOfPayment:edit | Thông tin | 1440, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 793,283,622,155 | [ảnh](shots/rec-modeofpayment-edit/edit-th-ng-tin-1440-light-folds.png) |
| rec:modeOfPayment:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 | [ảnh](shots/rec-modeofpayment-view/view-th-ng-tin-1440-light-folds.png) |
| rec:modeOfPayment:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 793,326,622,74 | [ảnh](shots/rec-modeofpayment-view/view-th-ng-tin-1440-light-folds.png) |
| rec:modeOfPayment:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 |  |
| rec:paymentEntry:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 307,528,750,66 | [ảnh](shots/rec-paymententry-approved/view-chi-ti-t-1440-dark-folds.png) |
| rec:paymentTerm:edit | Thông tin | 1440, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 441,449,654,267 | [ảnh](shots/rec-paymentterm-edit/edit-th-ng-tin-1440-light-folds.png) |
| rec:paymentTerm:edit | Thông tin | 1440, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "ngày" [vị trí 2: div[data-slot=doc-fold]] | `input[data-slot=input-group-control]` | 777,667,100,32 | [ảnh](shots/rec-paymentterm-edit/edit-th-ng-tin-1440-light-requiredinfold.png) |
| rec:paymentTerm:edit | Nhật ký | 1440, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "ngày" [vị trí 2: div[data-slot=doc-fold]] | `input[data-slot=input-group-control]` | 0,0,0,0 |  |
| rec:paymentTerm:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 441,275,654,150 | [ảnh](shots/rec-paymentterm-view/view-th-ng-tin-1440-light-folds.png) |
| rec:paymentTerm:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,215,350,151 | [ảnh](shots/rec-paymentterm-view/view-th-ng-tin-390-light-folds.png) |
| rec:paymentTerm:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,215,356,151 |  |
| rec:paymentTermsTemplate:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,215,350,151 | [ảnh](shots/rec-paymenttermstemplate-view/view-th-ng-tin-390-light-folds.png) |
| rec:paymentTermsTemplate:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,215,356,151 |  |
| rec:priceList:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,350,220 | [ảnh](shots/rec-pricelist-view/view-th-ng-tin-390-light-folds.png) |
| rec:priceList:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,220 |  |
| rec:printHeading:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 | [ảnh](shots/rec-printheading-view/view-th-ng-tin-1440-light-folds.png) |
| rec:printHeading:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 |  |
| rec:project:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,215,350,151 | [ảnh](shots/rec-project-view/view-th-ng-tin-390-light-folds.png) |
| rec:project:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,215,356,151 |  |
| rec:purchaseInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 307,488,750,66 | [ảnh](shots/rec-purchaseinvoice-approved/view-chi-ti-t-1440-dark-folds.png) |
| rec:purchaseInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 307,-911,750,193 | [ảnh](shots/rec-purchaseinvoice-draft/edit-chi-ti-t-1440-dark-folds.png) |
| rec:purchaseInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "Tài khoản phải trả*Bắt buộc331Phải trả c" [vị trí 2: div[data-slot=doc-fold]] | `div[data-slot=doc-field]` | 324,-68,350,58 | [ảnh](shots/rec-purchaseinvoice-draft/edit-chi-ti-t-1440-dark-requiredinfold.png) |
| rec:purchaseInvoice:draft | Bút toán | 1440, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "Tài khoản phải trả*Bắt buộc331Phải trả c" [vị trí 2: div[data-slot=doc-fold]] | `div[data-slot=doc-field]` | 0,0,0,0 |  |
| rec:purchaseInvoice:draft | Nhật ký | 1440, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "Tài khoản phải trả*Bắt buộc331Phải trả c" [vị trí 2: div[data-slot=doc-fold]] | `div[data-slot=doc-field]` | 0,0,0,0 |  |
| rec:purchaseTaxesAndChargesTemplate:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,350,151 | [ảnh](shots/rec-purchasetaxesandchargestemplate-view/view-th-ng-tin-390-light-folds.png) |
| rec:purchaseTaxesAndChargesTemplate:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,151 |  |
| rec:salesInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 307,476,750,86 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-dark-folds.png) |
| rec:salesInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 307,-792,750,237 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-dark-folds.png) |
| rec:salesInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "Tài khoản phải thu*Bắt buộc131Phải thu c" [vị trí 2: div[data-slot=doc-fold]] | `div[data-slot=doc-field]` | 324,-68,350,58 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-dark-requiredinfold.png) |
| rec:salesInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "Bảng giá*Bắt buộcChọn bảng giá" [vị trí 2: div[data-slot=doc-fold]] | `div[data-slot=doc-field]` | 690,321,350,58 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-dark-requiredinfold.png) |
| rec:salesInvoice:draft | Bút toán | 1440, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "Tài khoản phải thu*Bắt buộc131Phải thu c" [vị trí 2: div[data-slot=doc-fold]] | `div[data-slot=doc-field]` | 0,0,0,0 |  |
| rec:salesInvoice:draft | Bút toán | 1440, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "Bảng giá*Bắt buộcChọn bảng giá" [vị trí 2: div[data-slot=doc-fold]] | `div[data-slot=doc-field]` | 0,0,0,0 |  |
| rec:salesInvoice:draft | Nhật ký | 1440, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "Tài khoản phải thu*Bắt buộc131Phải thu c" [vị trí 2: div[data-slot=doc-fold]] | `div[data-slot=doc-field]` | 0,0,0,0 |  |
| rec:salesInvoice:draft | Nhật ký | 1440, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "Bảng giá*Bắt buộcChọn bảng giá" [vị trí 2: div[data-slot=doc-fold]] | `div[data-slot=doc-field]` | 0,0,0,0 |  |
| rec:salesTaxesAndChargesTemplate:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,350,151 | [ảnh](shots/rec-salestaxesandchargestemplate-view/view-th-ng-tin-390-light-folds.png) |
| rec:salesTaxesAndChargesTemplate:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,151 |  |
| rec:supplier:edit | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 781,563,648,121 | [ảnh](shots/rec-supplier-edit/edit-th-ng-tin-1780-light-folds.png) |
| rec:supplier:view | Thông tin | 1024, 768, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 281,175,712,56 | [ảnh](shots/rec-supplier-view/view-th-ng-tin-1024-light-folds.png) |
| rec:supplier:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,215,356,220 |  |
| rec:supplierGroup:edit | Thông tin | 1440, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 793,353,622,169 | [ảnh](shots/rec-suppliergroup-edit/edit-th-ng-tin-1440-light-folds.png) |
| rec:supplierGroup:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,103 | [ảnh](shots/rec-suppliergroup-view/view-th-ng-tin-1440-light-folds.png) |
| rec:supplierGroup:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,103 |  |
| rec:taxCategory:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 | [ảnh](shots/rec-taxcategory-view/view-th-ng-tin-1440-light-folds.png) |
| rec:taxCategory:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 |  |
| rec:termsAndConditions:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,215,350,151 | [ảnh](shots/rec-termsandconditions-view/view-th-ng-tin-390-light-folds.png) |
| rec:termsAndConditions:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,215,356,151 |  |
| rec:territory:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,103 | [ảnh](shots/rec-territory-view/view-th-ng-tin-1440-light-folds.png) |
| rec:territory:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,103 |  |
| rec:uom:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,103 | [ảnh](shots/rec-uom-view/view-th-ng-tin-1440-light-folds.png) |
| rec:uom:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,103 |  |
| rec:uomCategory:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 | [ảnh](shots/rec-uomcategory-view/view-th-ng-tin-1440-light-folds.png) |
| rec:uomCategory:view | Nhật ký | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,143,622,47 |  |
| rec:warehouse:edit | Thông tin | 1440, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 307,283,788,347 | [ảnh](shots/rec-warehouse-edit/edit-th-ng-tin-1440-light-folds.png) |
| rec:warehouse:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,115 | [ảnh](shots/rec-warehouse-view/view-th-ng-tin-390-light-folds.png) |
| rec:warehouse:view | Nhật ký | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,115 |  |

### Luật 25: tệp và bình luận là tab

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:account:edit | Thông tin | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-account-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:account:edit | Thông tin | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-account-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:account:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-account-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:account:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-account-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:account:edit | Nhật ký | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:account:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:account:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:account:edit | Thông tin | 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,1101,350,93 | [ảnh](shots/rec-account-edit/edit-th-ng-tin-390-light-files.png) |
| rec:account:edit | Thông tin | 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,1218,350,131 | [ảnh](shots/rec-account-edit/edit-th-ng-tin-390-light-files.png) |
| rec:account:edit | Thông tin | 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 17,972,350,105 | [ảnh](shots/rec-account-edit/edit-th-ng-tin-390-light-files.png) |
| rec:account:view | Thông tin | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-account-view/view-th-ng-tin-1440-light-files.png) |
| rec:account:view | Thông tin | 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-account-view/view-th-ng-tin-1440-light-files.png) |
| rec:account:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-account-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:account:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-account-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:account:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:account:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:account:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:account:view | Thông tin | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,871,350,93 | [ảnh](shots/rec-account-view/view-th-ng-tin-390-light-files.png) |
| rec:account:view | Thông tin | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,988,350,131 | [ảnh](shots/rec-account-view/view-th-ng-tin-390-light-files.png) |
| rec:account:view | Thông tin | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,233,348,104 | [ảnh](shots/rec-account-view/view-th-ng-tin-390-light-files.png) |
| rec:account:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,233,354,104 |  |
| rec:accountCategory:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,133,63,40 | [ảnh](shots/rec-accountcategory-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:accountCategory:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,133,63,40 | [ảnh](shots/rec-accountcategory-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:accountCategory:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,133,63,40 |  |
| rec:accountCategory:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,133,63,40 |  |
| rec:accountCategory:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,133,63,40 | [ảnh](shots/rec-accountcategory-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:accountCategory:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,133,63,40 | [ảnh](shots/rec-accountcategory-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:accountCategory:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,133,63,40 |  |
| rec:accountCategory:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,133,63,40 |  |
| rec:accountingDimension:view | Thông tin | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-accountingdimension-view/view-th-ng-tin-1440-light-files.png) |
| rec:accountingDimension:view | Thông tin | 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-accountingdimension-view/view-th-ng-tin-1440-light-files.png) |
| rec:accountingDimension:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-accountingdimension-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:accountingDimension:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-accountingdimension-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:accountingDimension:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:accountingDimension:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:accountingDimension:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:accountingDimension:view | Thông tin | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,653,350,77 | [ảnh](shots/rec-accountingdimension-view/view-th-ng-tin-390-light-files.png) |
| rec:accountingDimension:view | Thông tin | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,754,350,131 | [ảnh](shots/rec-accountingdimension-view/view-th-ng-tin-390-light-files.png) |
| rec:accountingDimension:view | Thông tin | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,259,348,104 | [ảnh](shots/rec-accountingdimension-view/view-th-ng-tin-390-light-files.png) |
| rec:accountingDimension:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,259,348,104 |  |
| rec:accountingPeriod:edit | Thông tin | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-accountingperiod-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:accountingPeriod:edit | Thông tin | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-accountingperiod-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:accountingPeriod:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-accountingperiod-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:accountingPeriod:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-accountingperiod-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:accountingPeriod:edit | Nhật ký | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:accountingPeriod:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:accountingPeriod:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:accountingPeriod:edit | Thông tin | 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,2747,350,93 | [ảnh](shots/rec-accountingperiod-edit/edit-th-ng-tin-390-light-files.png) |
| rec:accountingPeriod:edit | Thông tin | 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,2864,350,131 | [ảnh](shots/rec-accountingperiod-edit/edit-th-ng-tin-390-light-files.png) |
| rec:accountingPeriod:edit | Thông tin | 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 17,2618,350,105 | [ảnh](shots/rec-accountingperiod-edit/edit-th-ng-tin-390-light-files.png) |
| rec:accountingPeriod:view | Thông tin | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-accountingperiod-view/view-th-ng-tin-1440-light-files.png) |
| rec:accountingPeriod:view | Thông tin | 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-accountingperiod-view/view-th-ng-tin-1440-light-files.png) |
| rec:accountingPeriod:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-accountingperiod-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:accountingPeriod:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-accountingperiod-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:accountingPeriod:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:accountingPeriod:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:accountingPeriod:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:accountingPeriod:view | Thông tin | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,2156,350,93 | [ảnh](shots/rec-accountingperiod-view/view-th-ng-tin-390-light-files.png) |
| rec:accountingPeriod:view | Thông tin | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,2273,350,131 | [ảnh](shots/rec-accountingperiod-view/view-th-ng-tin-390-light-files.png) |
| rec:accountingPeriod:view | Thông tin | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,261,348,104 | [ảnh](shots/rec-accountingperiod-view/view-th-ng-tin-390-light-files.png) |
| rec:accountingPeriod:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,261,354,104 |  |
| rec:asset:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 653,787,744,77 | [ảnh](shots/rec-asset-approved/view-th-ng-tin-1780-light-files.png) |
| rec:asset:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 653,888,744,123 | [ảnh](shots/rec-asset-approved/view-th-ng-tin-1780-light-files.png) |
| rec:asset:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 653,675,744,88 | [ảnh](shots/rec-asset-approved/view-th-ng-tin-1780-light-files.png) |
| rec:asset:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Lịch khấu hao, Điều chuyển, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-asset-approved/view-th-ng-tin-1780-light-tabs.png) |
| rec:asset:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Lịch khấu hao, Điều chuyển, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-asset-approved/view-th-ng-tin-1780-light-tabs.png) |
| rec:asset:approved | Lịch khấu hao | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Lịch khấu hao, Điều chuyển, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:asset:approved | Lịch khấu hao | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Lịch khấu hao, Điều chuyển, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:asset:approved | Điều chuyển | 1440, 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 313,659,1102,77 |  |
| rec:asset:approved | Điều chuyển | 1440, 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 313,760,1102,123 |  |
| rec:asset:approved | Điều chuyển | 1440, 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 313,547,1102,88 |  |
| rec:asset:approved | Điều chuyển | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Lịch khấu hao, Điều chuyển, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:asset:approved | Điều chuyển | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Lịch khấu hao, Điều chuyển, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:asset:approved | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Lịch khấu hao, Điều chuyển, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:asset:approved | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Lịch khấu hao, Điều chuyển, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:asset:approved | Lịch khấu hao | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 13,437,364,77 |  |
| rec:asset:approved | Lịch khấu hao | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 13,538,364,131 |  |
| rec:asset:approved | Lịch khấu hao | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 13,309,364,104 |  |
| rec:assetCategory:edit | Thông tin | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-assetcategory-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:assetCategory:edit | Thông tin | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-assetcategory-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:assetCategory:edit | Thông tin | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-assetcategory-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:assetCategory:edit | Thông tin | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-assetcategory-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:assetCategory:edit | Nhật ký | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:assetCategory:edit | Nhật ký | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:assetCategory:edit | Nhật ký | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:assetCategory:view | Thông tin | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-assetcategory-view/view-th-ng-tin-1440-light-files.png) |
| rec:assetCategory:view | Thông tin | 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-assetcategory-view/view-th-ng-tin-1440-light-files.png) |
| rec:assetCategory:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-assetcategory-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:assetCategory:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-assetcategory-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:assetCategory:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:assetCategory:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:assetCategory:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:assetCategory:view | Thông tin | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,1194,350,93 | [ảnh](shots/rec-assetcategory-view/view-th-ng-tin-390-light-files.png) |
| rec:assetCategory:view | Thông tin | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,1311,350,131 | [ảnh](shots/rec-assetcategory-view/view-th-ng-tin-390-light-files.png) |
| rec:assetCategory:view | Thông tin | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,261,348,104 | [ảnh](shots/rec-assetcategory-view/view-th-ng-tin-390-light-files.png) |
| rec:assetCategory:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,261,354,104 |  |
| rec:assetMovement:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 653,476,750,77 | [ảnh](shots/rec-assetmovement-approved/view-th-ng-tin-1780-light-files.png) |
| rec:assetMovement:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 653,577,750,123 | [ảnh](shots/rec-assetmovement-approved/view-th-ng-tin-1780-light-files.png) |
| rec:assetMovement:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 653,364,750,88 | [ảnh](shots/rec-assetmovement-approved/view-th-ng-tin-1780-light-files.png) |
| rec:assetMovement:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-assetmovement-approved/view-th-ng-tin-1780-light-tabs.png) |
| rec:assetMovement:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-assetmovement-approved/view-th-ng-tin-1780-light-tabs.png) |
| rec:assetMovement:approved | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:assetMovement:approved | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:assetShiftFactor:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-assetshiftfactor-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:assetShiftFactor:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-assetshiftfactor-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:assetShiftFactor:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:assetShiftFactor:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:assetShiftFactor:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 | [ảnh](shots/rec-assetshiftfactor-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:assetShiftFactor:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 | [ảnh](shots/rec-assetshiftfactor-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:assetShiftFactor:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 |  |
| rec:assetShiftFactor:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 |  |
| rec:bank:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-bank-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:bank:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-bank-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:bank:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:bank:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:bank:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-bank-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:bank:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-bank-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:bank:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:bank:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:bankAccount:edit | Thông tin | 1780, 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1460,207,319,77 | [ảnh](shots/rec-bankaccount-edit/edit-th-ng-tin-1780-light-files.png) |
| rec:bankAccount:edit | Thông tin | 1780, 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1460,284,319,615 | [ảnh](shots/rec-bankaccount-edit/edit-th-ng-tin-1780-light-files.png) |
| rec:bankAccount:edit | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 773,69,63,40 | [ảnh](shots/rec-bankaccount-edit/edit-th-ng-tin-1780-light-tabs.png) |
| rec:bankAccount:edit | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 773,69,63,40 | [ảnh](shots/rec-bankaccount-edit/edit-th-ng-tin-1780-light-tabs.png) |
| rec:bankAccount:edit | Thông tin | 1024, 768, 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 281,992,712,77 |  |
| rec:bankAccount:edit | Thông tin | 1024, 768, 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 281,1093,712,123 |  |
| rec:bankAccount:edit | Thông tin | 1024, 768, 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 281,879,712,89 |  |
| rec:bankAccount:edit | Nhật ký | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:bankAccount:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:bankAccount:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:bankAccount:view | Thông tin | 1780, 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1460,207,319,77 | [ảnh](shots/rec-bankaccount-view/view-th-ng-tin-1780-light-files.png) |
| rec:bankAccount:view | Thông tin | 1780, 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1460,284,319,615 | [ảnh](shots/rec-bankaccount-view/view-th-ng-tin-1780-light-files.png) |
| rec:bankAccount:view | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 773,69,63,40 | [ảnh](shots/rec-bankaccount-view/view-th-ng-tin-1780-light-tabs.png) |
| rec:bankAccount:view | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 773,69,63,40 | [ảnh](shots/rec-bankaccount-view/view-th-ng-tin-1780-light-tabs.png) |
| rec:bankAccount:view | Thông tin | 1024, 768, 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 281,624,712,77 |  |
| rec:bankAccount:view | Thông tin | 1024, 768, 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 281,725,712,123 |  |
| rec:bankAccount:view | Thông tin | 1024, 768, 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 281,511,712,89 |  |
| rec:bankAccount:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:bankAccount:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:bankAccount:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:bankAccount:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,261,354,104 |  |
| rec:bankAccountBalance:edit | Thông tin | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-bankaccountbalance-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:bankAccountBalance:edit | Thông tin | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-bankaccountbalance-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:bankAccountBalance:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-bankaccountbalance-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:bankAccountBalance:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-bankaccountbalance-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:bankAccountBalance:edit | Nhật ký | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:bankAccountBalance:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:bankAccountBalance:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:bankAccountBalance:edit | Thông tin | 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,560,356,93 | [ảnh](shots/rec-bankaccountbalance-edit/edit-th-ng-tin-390-light-files.png) |
| rec:bankAccountBalance:edit | Thông tin | 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,677,356,131 | [ảnh](shots/rec-bankaccountbalance-edit/edit-th-ng-tin-390-light-files.png) |
| rec:bankAccountBalance:edit | Thông tin | 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 17,431,356,105 | [ảnh](shots/rec-bankaccountbalance-edit/edit-th-ng-tin-390-light-files.png) |
| rec:bankAccountBalance:view | Thông tin | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-bankaccountbalance-view/view-th-ng-tin-1440-light-files.png) |
| rec:bankAccountBalance:view | Thông tin | 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-bankaccountbalance-view/view-th-ng-tin-1440-light-files.png) |
| rec:bankAccountBalance:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-bankaccountbalance-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:bankAccountBalance:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-bankaccountbalance-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:bankAccountBalance:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:bankAccountBalance:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:bankAccountBalance:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:bankAccountBalance:view | Thông tin | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,703,350,93 | [ảnh](shots/rec-bankaccountbalance-view/view-th-ng-tin-390-light-files.png) |
| rec:bankAccountBalance:view | Thông tin | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,820,350,131 | [ảnh](shots/rec-bankaccountbalance-view/view-th-ng-tin-390-light-files.png) |
| rec:bankAccountBalance:view | Thông tin | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,233,348,104 | [ảnh](shots/rec-bankaccountbalance-view/view-th-ng-tin-390-light-files.png) |
| rec:bankAccountBalance:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,233,354,104 |  |
| rec:bankAccountSubtype:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-bankaccountsubtype-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:bankAccountSubtype:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-bankaccountsubtype-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:bankAccountSubtype:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:bankAccountSubtype:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:bankAccountSubtype:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 | [ảnh](shots/rec-bankaccountsubtype-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:bankAccountSubtype:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 | [ảnh](shots/rec-bankaccountsubtype-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:bankAccountSubtype:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 |  |
| rec:bankAccountSubtype:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 |  |
| rec:bankAccountType:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-bankaccounttype-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:bankAccountType:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-bankaccounttype-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:bankAccountType:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:bankAccountType:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:bankAccountType:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 | [ảnh](shots/rec-bankaccounttype-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:bankAccountType:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 | [ảnh](shots/rec-bankaccounttype-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:bankAccountType:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 |  |
| rec:bankAccountType:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 |  |
| rec:costCenter:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-costcenter-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:costCenter:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-costcenter-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:costCenter:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:costCenter:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:costCenter:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 | [ảnh](shots/rec-costcenter-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:costCenter:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 | [ảnh](shots/rec-costcenter-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:costCenter:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 |  |
| rec:costCenter:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 |  |
| rec:costCenterAllocation:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 653,482,750,77 | [ảnh](shots/rec-costcenterallocation-draft/edit-th-ng-tin-1780-light-files.png) |
| rec:costCenterAllocation:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 653,583,750,123 | [ảnh](shots/rec-costcenterallocation-draft/edit-th-ng-tin-1780-light-files.png) |
| rec:costCenterAllocation:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 653,370,750,88 | [ảnh](shots/rec-costcenterallocation-draft/edit-th-ng-tin-1780-light-files.png) |
| rec:costCenterAllocation:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-costcenterallocation-draft/edit-th-ng-tin-1780-light-tabs.png) |
| rec:costCenterAllocation:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-costcenterallocation-draft/edit-th-ng-tin-1780-light-tabs.png) |
| rec:costCenterAllocation:draft | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:costCenterAllocation:draft | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:currency:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-currency-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:currency:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-currency-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:currency:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:currency:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:currencyExchange:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-currencyexchange-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:currencyExchange:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-currencyexchange-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:currencyExchange:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:currencyExchange:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:currencyExchange:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 | [ảnh](shots/rec-currencyexchange-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:currencyExchange:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 | [ảnh](shots/rec-currencyexchange-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:currencyExchange:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 |  |
| rec:currencyExchange:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 |  |
| rec:customer:edit | Thông tin | 1780, 1440d, 1440, 1024 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,340,319,77 | [ảnh](shots/rec-customer-edit/edit-th-ng-tin-1440-dark-files.png) |
| rec:customer:edit | Thông tin | 1780, 1440d, 1440, 1024 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,417,319,482 | [ảnh](shots/rec-customer-edit/edit-th-ng-tin-1440-dark-files.png) |
| rec:customer:edit | Thông tin | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 | [ảnh](shots/rec-customer-edit/edit-th-ng-tin-1440-dark-tabs.png) |
| rec:customer:edit | Thông tin | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 | [ảnh](shots/rec-customer-edit/edit-th-ng-tin-1440-dark-tabs.png) |
| rec:customer:edit | Thông tin | 768, 390d, 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,958,350,93 | [ảnh](shots/rec-customer-edit/edit-th-ng-tin-390-dark-files.png) |
| rec:customer:edit | Thông tin | 768, 390d, 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,1075,350,131 | [ảnh](shots/rec-customer-edit/edit-th-ng-tin-390-dark-files.png) |
| rec:customer:edit | Thông tin | 768, 390d, 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 17,829,350,105 | [ảnh](shots/rec-customer-edit/edit-th-ng-tin-390-dark-files.png) |
| rec:customer:edit | Nhật ký | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,340,319,77 |  |
| rec:customer:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 |  |
| rec:customer:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 |  |
| rec:customer:view | Thông tin | 1780, 1440d, 1440, 1024 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,340,319,77 | [ảnh](shots/rec-customer-view/view-th-ng-tin-1440-dark-files.png) |
| rec:customer:view | Thông tin | 1780, 1440d, 1440, 1024 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,417,319,482 | [ảnh](shots/rec-customer-view/view-th-ng-tin-1440-dark-files.png) |
| rec:customer:view | Thông tin | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 | [ảnh](shots/rec-customer-view/view-th-ng-tin-1440-dark-tabs.png) |
| rec:customer:view | Thông tin | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 | [ảnh](shots/rec-customer-view/view-th-ng-tin-1440-dark-tabs.png) |
| rec:customer:view | Thông tin | 768, 390d, 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,852,350,93 | [ảnh](shots/rec-customer-view/view-th-ng-tin-390-dark-files.png) |
| rec:customer:view | Thông tin | 768, 390d, 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,969,350,131 | [ảnh](shots/rec-customer-view/view-th-ng-tin-390-dark-files.png) |
| rec:customer:view | Thông tin | 768, 390d, 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,377,348,105 | [ảnh](shots/rec-customer-view/view-th-ng-tin-390-dark-files.png) |
| rec:customer:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,340,319,77 |  |
| rec:customer:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 |  |
| rec:customer:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 |  |
| rec:customer:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,377,354,105 |  |
| rec:customerGroup:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-customergroup-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:customerGroup:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-customergroup-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:customerGroup:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:customerGroup:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:customerGroup:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-customergroup-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:customerGroup:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-customergroup-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:customerGroup:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:customerGroup:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:dunning:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 653,1006,744,77 | [ảnh](shots/rec-dunning-draft/edit-th-ng-tin-1780-light-files.png) |
| rec:dunning:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 653,1107,744,123 | [ảnh](shots/rec-dunning-draft/edit-th-ng-tin-1780-light-files.png) |
| rec:dunning:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 653,894,744,88 | [ảnh](shots/rec-dunning-draft/edit-th-ng-tin-1780-light-files.png) |
| rec:dunning:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-dunning-draft/edit-th-ng-tin-1780-light-tabs.png) |
| rec:dunning:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-dunning-draft/edit-th-ng-tin-1780-light-tabs.png) |
| rec:dunning:draft | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:dunning:draft | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:dunningType:edit | Thông tin | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-dunningtype-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:dunningType:edit | Thông tin | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-dunningtype-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:dunningType:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-dunningtype-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:dunningType:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-dunningtype-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:dunningType:edit | Nhật ký | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:dunningType:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:dunningType:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:dunningType:edit | Thông tin | 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,933,350,93 | [ảnh](shots/rec-dunningtype-edit/edit-th-ng-tin-390-light-files.png) |
| rec:dunningType:edit | Thông tin | 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,1050,350,131 | [ảnh](shots/rec-dunningtype-edit/edit-th-ng-tin-390-light-files.png) |
| rec:dunningType:edit | Thông tin | 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 17,804,350,105 | [ảnh](shots/rec-dunningtype-edit/edit-th-ng-tin-390-light-files.png) |
| rec:dunningType:view | Thông tin | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-dunningtype-view/view-th-ng-tin-1440-light-files.png) |
| rec:dunningType:view | Thông tin | 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-dunningtype-view/view-th-ng-tin-1440-light-files.png) |
| rec:dunningType:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-dunningtype-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:dunningType:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-dunningtype-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:dunningType:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:dunningType:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:dunningType:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:dunningType:view | Thông tin | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,736,350,93 | [ảnh](shots/rec-dunningtype-view/view-th-ng-tin-390-light-files.png) |
| rec:dunningType:view | Thông tin | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,853,350,131 | [ảnh](shots/rec-dunningtype-view/view-th-ng-tin-390-light-files.png) |
| rec:dunningType:view | Thông tin | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,233,348,104 | [ảnh](shots/rec-dunningtype-view/view-th-ng-tin-390-light-files.png) |
| rec:dunningType:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,233,354,104 |  |
| rec:exchangeRateRevaluation:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 653,405,750,77 | [ảnh](shots/rec-exchangeraterevaluation-draft/edit-th-ng-tin-1780-light-files.png) |
| rec:exchangeRateRevaluation:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 653,506,750,123 | [ảnh](shots/rec-exchangeraterevaluation-draft/edit-th-ng-tin-1780-light-files.png) |
| rec:exchangeRateRevaluation:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 653,293,750,88 | [ảnh](shots/rec-exchangeraterevaluation-draft/edit-th-ng-tin-1780-light-files.png) |
| rec:exchangeRateRevaluation:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-exchangeraterevaluation-draft/edit-th-ng-tin-1780-light-tabs.png) |
| rec:exchangeRateRevaluation:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-exchangeraterevaluation-draft/edit-th-ng-tin-1780-light-tabs.png) |
| rec:exchangeRateRevaluation:draft | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:exchangeRateRevaluation:draft | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:financeBook:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-financebook-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:financeBook:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-financebook-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:financeBook:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:financeBook:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:financeBook:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-financebook-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:financeBook:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-financebook-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:financeBook:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:financeBook:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:financialReportTemplate:edit | Thông tin | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,239,319,77 | [ảnh](shots/rec-financialreporttemplate-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:financialReportTemplate:edit | Thông tin | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,316,319,583 | [ảnh](shots/rec-financialreporttemplate-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:financialReportTemplate:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,101,63,40 | [ảnh](shots/rec-financialreporttemplate-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:financialReportTemplate:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,101,63,40 | [ảnh](shots/rec-financialreporttemplate-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:financialReportTemplate:edit | Nhật ký | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,239,319,77 |  |
| rec:financialReportTemplate:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,101,63,40 |  |
| rec:financialReportTemplate:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,101,63,40 |  |
| rec:financialReportTemplate:edit | Thông tin | 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,9463,350,93 | [ảnh](shots/rec-financialreporttemplate-edit/edit-th-ng-tin-390-light-files.png) |
| rec:financialReportTemplate:edit | Thông tin | 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,9580,350,131 | [ảnh](shots/rec-financialreporttemplate-edit/edit-th-ng-tin-390-light-files.png) |
| rec:financialReportTemplate:edit | Thông tin | 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 17,9334,350,105 | [ảnh](shots/rec-financialreporttemplate-edit/edit-th-ng-tin-390-light-files.png) |
| rec:financialReportTemplate:view | Thông tin | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,239,319,77 | [ảnh](shots/rec-financialreporttemplate-view/view-th-ng-tin-1440-light-files.png) |
| rec:financialReportTemplate:view | Thông tin | 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,316,319,583 | [ảnh](shots/rec-financialreporttemplate-view/view-th-ng-tin-1440-light-files.png) |
| rec:financialReportTemplate:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,101,63,40 | [ảnh](shots/rec-financialreporttemplate-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:financialReportTemplate:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,101,63,40 | [ảnh](shots/rec-financialreporttemplate-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:financialReportTemplate:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,239,319,77 |  |
| rec:financialReportTemplate:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,101,63,40 |  |
| rec:financialReportTemplate:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,101,63,40 |  |
| rec:financialReportTemplate:view | Thông tin | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,9632,350,93 | [ảnh](shots/rec-financialreporttemplate-view/view-th-ng-tin-390-light-files.png) |
| rec:financialReportTemplate:view | Thông tin | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,9749,350,131 | [ảnh](shots/rec-financialreporttemplate-view/view-th-ng-tin-390-light-files.png) |
| rec:financialReportTemplate:view | Thông tin | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,289,348,104 | [ảnh](shots/rec-financialreporttemplate-view/view-th-ng-tin-390-light-files.png) |
| rec:financialReportTemplate:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,289,354,104 |  |
| rec:fiscalYear:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-fiscalyear-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:fiscalYear:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-fiscalyear-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:fiscalYear:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:fiscalYear:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:industryType:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 | [ảnh](shots/rec-industrytype-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:industryType:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 | [ảnh](shots/rec-industrytype-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:industryType:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 |  |
| rec:industryType:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 |  |
| rec:industryType:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 | [ảnh](shots/rec-industrytype-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:industryType:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 | [ảnh](shots/rec-industrytype-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:industryType:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 |  |
| rec:industryType:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,101,63,40 |  |
| rec:item:edit | Thông tin | 1780, 1440, 1024 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1460,298,319,77 | [ảnh](shots/rec-item-edit/edit-th-ng-tin-1780-light-files.png) |
| rec:item:edit | Thông tin | 1780, 1440, 1024 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1460,375,319,524 | [ảnh](shots/rec-item-edit/edit-th-ng-tin-1780-light-files.png) |
| rec:item:edit | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 | [ảnh](shots/rec-item-edit/edit-th-ng-tin-1780-light-tabs.png) |
| rec:item:edit | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 | [ảnh](shots/rec-item-edit/edit-th-ng-tin-1780-light-tabs.png) |
| rec:item:edit | Nhật ký | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,298,319,77 |  |
| rec:item:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 |  |
| rec:item:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 |  |
| rec:item:edit | Thông tin | 768, 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 82,1506,655,93 | [ảnh](shots/rec-item-edit/edit-th-ng-tin-768-light-files.png) |
| rec:item:edit | Thông tin | 768, 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 82,1623,655,131 | [ảnh](shots/rec-item-edit/edit-th-ng-tin-768-light-files.png) |
| rec:item:edit | Thông tin | 768, 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 82,1377,655,105 | [ảnh](shots/rec-item-edit/edit-th-ng-tin-768-light-files.png) |
| rec:item:view | Thông tin | 1780, 1440, 1024 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1460,298,319,77 | [ảnh](shots/rec-item-view/view-th-ng-tin-1780-light-files.png) |
| rec:item:view | Thông tin | 1780, 1440, 1024 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1460,375,319,524 | [ảnh](shots/rec-item-view/view-th-ng-tin-1780-light-files.png) |
| rec:item:view | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 | [ảnh](shots/rec-item-view/view-th-ng-tin-1780-light-tabs.png) |
| rec:item:view | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 | [ảnh](shots/rec-item-view/view-th-ng-tin-1780-light-tabs.png) |
| rec:item:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,298,319,77 |  |
| rec:item:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 |  |
| rec:item:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 |  |
| rec:item:view | Thông tin | 768, 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 82,1008,655,93 | [ảnh](shots/rec-item-view/view-th-ng-tin-768-light-files.png) |
| rec:item:view | Thông tin | 768, 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 82,1125,655,131 | [ảnh](shots/rec-item-view/view-th-ng-tin-768-light-files.png) |
| rec:item:view | Thông tin | 768, 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 83,327,653,105 | [ảnh](shots/rec-item-view/view-th-ng-tin-768-light-files.png) |
| rec:item:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,363,354,105 |  |
| rec:itemGroup:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-itemgroup-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:itemGroup:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-itemgroup-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:itemGroup:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:itemGroup:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:itemGroup:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-itemgroup-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:itemGroup:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-itemgroup-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:itemGroup:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:itemGroup:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:itemTaxTemplate:edit | Thông tin | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-itemtaxtemplate-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:itemTaxTemplate:edit | Thông tin | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-itemtaxtemplate-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:itemTaxTemplate:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-itemtaxtemplate-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:itemTaxTemplate:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-itemtaxtemplate-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:itemTaxTemplate:edit | Nhật ký | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:itemTaxTemplate:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:itemTaxTemplate:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:itemTaxTemplate:edit | Thông tin | 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,1371,350,93 | [ảnh](shots/rec-itemtaxtemplate-edit/edit-th-ng-tin-390-light-files.png) |
| rec:itemTaxTemplate:edit | Thông tin | 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,1488,350,131 | [ảnh](shots/rec-itemtaxtemplate-edit/edit-th-ng-tin-390-light-files.png) |
| rec:itemTaxTemplate:edit | Thông tin | 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 17,1242,350,105 | [ảnh](shots/rec-itemtaxtemplate-edit/edit-th-ng-tin-390-light-files.png) |
| rec:itemTaxTemplate:view | Thông tin | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-itemtaxtemplate-view/view-th-ng-tin-1440-light-files.png) |
| rec:itemTaxTemplate:view | Thông tin | 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-itemtaxtemplate-view/view-th-ng-tin-1440-light-files.png) |
| rec:itemTaxTemplate:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-itemtaxtemplate-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:itemTaxTemplate:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-itemtaxtemplate-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:itemTaxTemplate:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:itemTaxTemplate:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:itemTaxTemplate:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:itemTaxTemplate:view | Thông tin | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,1268,350,93 | [ảnh](shots/rec-itemtaxtemplate-view/view-th-ng-tin-390-light-files.png) |
| rec:itemTaxTemplate:view | Thông tin | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,1385,350,131 | [ảnh](shots/rec-itemtaxtemplate-view/view-th-ng-tin-390-light-files.png) |
| rec:itemTaxTemplate:view | Thông tin | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,261,348,104 | [ảnh](shots/rec-itemtaxtemplate-view/view-th-ng-tin-390-light-files.png) |
| rec:itemTaxTemplate:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,261,354,104 |  |
| rec:journalEntry:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 307,795,750,77 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-dark-files.png) |
| rec:journalEntry:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 307,896,750,123 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-dark-files.png) |
| rec:journalEntry:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 307,683,750,88 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-dark-files.png) |
| rec:journalEntry:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-dark-tabs.png) |
| rec:journalEntry:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-dark-tabs.png) |
| rec:journalEntry:approved | Bút toán | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:journalEntry:approved | Bút toán | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:journalEntry:approved | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:journalEntry:approved | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:journalEntry:approved | Bút toán | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 13,700,358,77 |  |
| rec:journalEntry:approved | Bút toán | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 13,801,358,131 |  |
| rec:journalEntry:approved | Bút toán | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 13,572,358,104 |  |
| rec:journalEntry:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 307,1274,750,77 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-dark-files.png) |
| rec:journalEntry:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 307,1375,750,123 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-dark-files.png) |
| rec:journalEntry:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 307,1162,750,88 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-dark-files.png) |
| rec:journalEntry:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-dark-tabs.png) |
| rec:journalEntry:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-dark-tabs.png) |
| rec:journalEntry:draft | Bút toán | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:journalEntry:draft | Bút toán | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:journalEntry:draft | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:journalEntry:draft | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:journalEntry:draft | Bút toán | 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 13,708,358,93 |  |
| rec:journalEntry:draft | Bút toán | 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 13,825,358,131 |  |
| rec:journalEntry:draft | Bút toán | 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 13,580,358,104 |  |
| rec:journalEntryTemplate:edit | Thông tin | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-journalentrytemplate-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:journalEntryTemplate:edit | Thông tin | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-journalentrytemplate-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:journalEntryTemplate:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-journalentrytemplate-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:journalEntryTemplate:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-journalentrytemplate-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:journalEntryTemplate:edit | Nhật ký | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:journalEntryTemplate:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:journalEntryTemplate:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:journalEntryTemplate:edit | Thông tin | 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,771,350,93 | [ảnh](shots/rec-journalentrytemplate-edit/edit-th-ng-tin-390-light-files.png) |
| rec:journalEntryTemplate:edit | Thông tin | 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,888,350,131 | [ảnh](shots/rec-journalentrytemplate-edit/edit-th-ng-tin-390-light-files.png) |
| rec:journalEntryTemplate:edit | Thông tin | 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 17,642,350,105 | [ảnh](shots/rec-journalentrytemplate-edit/edit-th-ng-tin-390-light-files.png) |
| rec:journalEntryTemplate:view | Thông tin | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-journalentrytemplate-view/view-th-ng-tin-1440-light-files.png) |
| rec:journalEntryTemplate:view | Thông tin | 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-journalentrytemplate-view/view-th-ng-tin-1440-light-files.png) |
| rec:journalEntryTemplate:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-journalentrytemplate-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:journalEntryTemplate:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-journalentrytemplate-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:journalEntryTemplate:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:journalEntryTemplate:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:journalEntryTemplate:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:journalEntryTemplate:view | Thông tin | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,820,350,93 | [ảnh](shots/rec-journalentrytemplate-view/view-th-ng-tin-390-light-files.png) |
| rec:journalEntryTemplate:view | Thông tin | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,937,350,131 | [ảnh](shots/rec-journalentrytemplate-view/view-th-ng-tin-390-light-files.png) |
| rec:journalEntryTemplate:view | Thông tin | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,261,348,104 | [ảnh](shots/rec-journalentrytemplate-view/view-th-ng-tin-390-light-files.png) |
| rec:journalEntryTemplate:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,261,354,104 |  |
| rec:language:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-language-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:language:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-language-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:language:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:language:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:language:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-language-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:language:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-language-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:language:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:language:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:letterHead:edit | Thông tin | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-letterhead-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:letterHead:edit | Thông tin | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-letterhead-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:letterHead:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-letterhead-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:letterHead:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-letterhead-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:letterHead:edit | Nhật ký | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:letterHead:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:letterHead:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:letterHead:edit | Thông tin | 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,1272,350,93 | [ảnh](shots/rec-letterhead-edit/edit-th-ng-tin-390-light-files.png) |
| rec:letterHead:edit | Thông tin | 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,1389,350,131 | [ảnh](shots/rec-letterhead-edit/edit-th-ng-tin-390-light-files.png) |
| rec:letterHead:edit | Thông tin | 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 17,1143,350,105 | [ảnh](shots/rec-letterhead-edit/edit-th-ng-tin-390-light-files.png) |
| rec:letterHead:view | Thông tin | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-letterhead-view/view-th-ng-tin-1440-light-files.png) |
| rec:letterHead:view | Thông tin | 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-letterhead-view/view-th-ng-tin-1440-light-files.png) |
| rec:letterHead:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-letterhead-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:letterHead:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-letterhead-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:letterHead:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:letterHead:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:letterHead:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:letterHead:view | Thông tin | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,963,350,93 | [ảnh](shots/rec-letterhead-view/view-th-ng-tin-390-light-files.png) |
| rec:letterHead:view | Thông tin | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,1080,350,131 | [ảnh](shots/rec-letterhead-view/view-th-ng-tin-390-light-files.png) |
| rec:letterHead:view | Thông tin | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,233,348,104 | [ảnh](shots/rec-letterhead-view/view-th-ng-tin-390-light-files.png) |
| rec:letterHead:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,233,354,104 |  |
| rec:location:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-location-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:location:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-location-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:location:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:location:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:location:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-location-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:location:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-location-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:location:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:location:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:maintenanceTeam:edit | Thông tin | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-maintenanceteam-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:maintenanceTeam:edit | Thông tin | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-maintenanceteam-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:maintenanceTeam:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-maintenanceteam-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:maintenanceTeam:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-maintenanceteam-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:maintenanceTeam:edit | Nhật ký | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:maintenanceTeam:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:maintenanceTeam:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:maintenanceTeam:edit | Thông tin | 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,715,350,93 | [ảnh](shots/rec-maintenanceteam-edit/edit-th-ng-tin-390-light-files.png) |
| rec:maintenanceTeam:edit | Thông tin | 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,832,350,131 | [ảnh](shots/rec-maintenanceteam-edit/edit-th-ng-tin-390-light-files.png) |
| rec:maintenanceTeam:edit | Thông tin | 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 17,586,350,105 | [ảnh](shots/rec-maintenanceteam-edit/edit-th-ng-tin-390-light-files.png) |
| rec:maintenanceTeam:view | Thông tin | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-maintenanceteam-view/view-th-ng-tin-1440-light-files.png) |
| rec:maintenanceTeam:view | Thông tin | 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-maintenanceteam-view/view-th-ng-tin-1440-light-files.png) |
| rec:maintenanceTeam:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-maintenanceteam-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:maintenanceTeam:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-maintenanceteam-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:maintenanceTeam:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:maintenanceTeam:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:maintenanceTeam:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:maintenanceTeam:view | Thông tin | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,764,350,93 | [ảnh](shots/rec-maintenanceteam-view/view-th-ng-tin-390-light-files.png) |
| rec:maintenanceTeam:view | Thông tin | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,881,350,131 | [ảnh](shots/rec-maintenanceteam-view/view-th-ng-tin-390-light-files.png) |
| rec:maintenanceTeam:view | Thông tin | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,261,348,104 | [ảnh](shots/rec-maintenanceteam-view/view-th-ng-tin-390-light-files.png) |
| rec:maintenanceTeam:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,261,354,104 |  |
| rec:marketSegment:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-marketsegment-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:marketSegment:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-marketsegment-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:marketSegment:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:marketSegment:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:marketSegment:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-marketsegment-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:marketSegment:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-marketsegment-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:marketSegment:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:marketSegment:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:modeOfPayment:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-modeofpayment-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:modeOfPayment:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-modeofpayment-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:modeOfPayment:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:modeOfPayment:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:modeOfPayment:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-modeofpayment-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:modeOfPayment:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-modeofpayment-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:modeOfPayment:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:modeOfPayment:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:paymentEntry:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 307,790,750,77 | [ảnh](shots/rec-paymententry-approved/view-chi-ti-t-1440-dark-files.png) |
| rec:paymentEntry:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 307,891,750,123 | [ảnh](shots/rec-paymententry-approved/view-chi-ti-t-1440-dark-files.png) |
| rec:paymentEntry:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 307,678,750,88 | [ảnh](shots/rec-paymententry-approved/view-chi-ti-t-1440-dark-files.png) |
| rec:paymentEntry:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 | [ảnh](shots/rec-paymententry-approved/view-chi-ti-t-1440-dark-tabs.png) |
| rec:paymentEntry:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 | [ảnh](shots/rec-paymententry-approved/view-chi-ti-t-1440-dark-tabs.png) |
| rec:paymentEntry:approved | Bút toán | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:paymentEntry:approved | Bút toán | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:paymentEntry:approved | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:paymentEntry:approved | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:paymentEntry:approved | Bút toán | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 13,720,358,77 |  |
| rec:paymentEntry:approved | Bút toán | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 13,821,358,131 |  |
| rec:paymentEntry:approved | Bút toán | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 13,592,358,104 |  |
| rec:paymentTerm:edit | Thông tin | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-paymentterm-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:paymentTerm:edit | Thông tin | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-paymentterm-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:paymentTerm:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-paymentterm-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:paymentTerm:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-paymentterm-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:paymentTerm:edit | Nhật ký | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:paymentTerm:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:paymentTerm:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:paymentTerm:edit | Thông tin | 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,1383,350,93 | [ảnh](shots/rec-paymentterm-edit/edit-th-ng-tin-390-light-files.png) |
| rec:paymentTerm:edit | Thông tin | 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,1500,350,131 | [ảnh](shots/rec-paymentterm-edit/edit-th-ng-tin-390-light-files.png) |
| rec:paymentTerm:edit | Thông tin | 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 17,1254,350,105 | [ảnh](shots/rec-paymentterm-edit/edit-th-ng-tin-390-light-files.png) |
| rec:paymentTerm:view | Thông tin | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-paymentterm-view/view-th-ng-tin-1440-light-files.png) |
| rec:paymentTerm:view | Thông tin | 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-paymentterm-view/view-th-ng-tin-1440-light-files.png) |
| rec:paymentTerm:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-paymentterm-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:paymentTerm:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-paymentterm-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:paymentTerm:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:paymentTerm:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:paymentTerm:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:paymentTerm:view | Thông tin | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,1117,350,93 | [ảnh](shots/rec-paymentterm-view/view-th-ng-tin-390-light-files.png) |
| rec:paymentTerm:view | Thông tin | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,1234,350,131 | [ảnh](shots/rec-paymentterm-view/view-th-ng-tin-390-light-files.png) |
| rec:paymentTerm:view | Thông tin | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,261,348,104 | [ảnh](shots/rec-paymentterm-view/view-th-ng-tin-390-light-files.png) |
| rec:paymentTerm:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,261,354,104 |  |
| rec:paymentTermsTemplate:edit | Thông tin | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-paymenttermstemplate-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:paymentTermsTemplate:edit | Thông tin | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-paymenttermstemplate-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:paymentTermsTemplate:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 | [ảnh](shots/rec-paymenttermstemplate-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:paymentTermsTemplate:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 | [ảnh](shots/rec-paymenttermstemplate-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:paymentTermsTemplate:edit | Nhật ký | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:paymentTermsTemplate:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 |  |
| rec:paymentTermsTemplate:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 |  |
| rec:paymentTermsTemplate:edit | Thông tin | 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,879,350,93 | [ảnh](shots/rec-paymenttermstemplate-edit/edit-th-ng-tin-390-light-files.png) |
| rec:paymentTermsTemplate:edit | Thông tin | 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,996,350,131 | [ảnh](shots/rec-paymenttermstemplate-edit/edit-th-ng-tin-390-light-files.png) |
| rec:paymentTermsTemplate:edit | Thông tin | 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 17,750,350,105 | [ảnh](shots/rec-paymenttermstemplate-edit/edit-th-ng-tin-390-light-files.png) |
| rec:paymentTermsTemplate:view | Thông tin | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-paymenttermstemplate-view/view-th-ng-tin-1440-light-files.png) |
| rec:paymentTermsTemplate:view | Thông tin | 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-paymenttermstemplate-view/view-th-ng-tin-1440-light-files.png) |
| rec:paymentTermsTemplate:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 | [ảnh](shots/rec-paymenttermstemplate-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:paymentTermsTemplate:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 | [ảnh](shots/rec-paymenttermstemplate-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:paymentTermsTemplate:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:paymentTermsTemplate:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 |  |
| rec:paymentTermsTemplate:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 |  |
| rec:paymentTermsTemplate:view | Thông tin | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,978,350,93 | [ảnh](shots/rec-paymenttermstemplate-view/view-th-ng-tin-390-light-files.png) |
| rec:paymentTermsTemplate:view | Thông tin | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,1095,350,131 | [ảnh](shots/rec-paymenttermstemplate-view/view-th-ng-tin-390-light-files.png) |
| rec:paymentTermsTemplate:view | Thông tin | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,261,348,104 | [ảnh](shots/rec-paymenttermstemplate-view/view-th-ng-tin-390-light-files.png) |
| rec:paymentTermsTemplate:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,261,354,104 |  |
| rec:priceList:edit | Thông tin | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,264,319,77 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:priceList:edit | Thông tin | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,341,319,558 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:priceList:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:priceList:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:priceList:edit | Nhật ký | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,264,319,77 |  |
| rec:priceList:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:priceList:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:priceList:edit | Thông tin | 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,1348,350,93 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-390-light-files.png) |
| rec:priceList:edit | Thông tin | 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,1465,350,131 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-390-light-files.png) |
| rec:priceList:edit | Thông tin | 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 17,1219,350,105 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-390-light-files.png) |
| rec:priceList:view | Thông tin | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,264,319,77 | [ảnh](shots/rec-pricelist-view/view-th-ng-tin-1440-light-files.png) |
| rec:priceList:view | Thông tin | 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,341,319,558 | [ảnh](shots/rec-pricelist-view/view-th-ng-tin-1440-light-files.png) |
| rec:priceList:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-pricelist-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:priceList:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-pricelist-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:priceList:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,264,319,77 |  |
| rec:priceList:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:priceList:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:priceList:view | Thông tin | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,1458,350,93 | [ảnh](shots/rec-pricelist-view/view-th-ng-tin-390-light-files.png) |
| rec:priceList:view | Thông tin | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,1575,350,131 | [ảnh](shots/rec-pricelist-view/view-th-ng-tin-390-light-files.png) |
| rec:priceList:view | Thông tin | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,301,348,105 | [ảnh](shots/rec-pricelist-view/view-th-ng-tin-390-light-files.png) |
| rec:priceList:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,301,354,105 |  |
| rec:printHeading:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-printheading-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:printHeading:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-printheading-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:printHeading:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:printHeading:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:printHeading:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-printheading-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:printHeading:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-printheading-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:printHeading:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:printHeading:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:processDeferredAccounting:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 653,664,744,77 | [ảnh](shots/rec-processdeferredaccounting-approved/view-th-ng-tin-1780-light-files.png) |
| rec:processDeferredAccounting:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 653,765,744,123 | [ảnh](shots/rec-processdeferredaccounting-approved/view-th-ng-tin-1780-light-files.png) |
| rec:processDeferredAccounting:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 653,552,744,88 | [ảnh](shots/rec-processdeferredaccounting-approved/view-th-ng-tin-1780-light-files.png) |
| rec:processDeferredAccounting:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-processdeferredaccounting-approved/view-th-ng-tin-1780-light-tabs.png) |
| rec:processDeferredAccounting:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-processdeferredaccounting-approved/view-th-ng-tin-1780-light-tabs.png) |
| rec:processDeferredAccounting:approved | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:processDeferredAccounting:approved | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:processDeferredAccounting:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 653,475,750,77 | [ảnh](shots/rec-processdeferredaccounting-draft/edit-th-ng-tin-1780-light-files.png) |
| rec:processDeferredAccounting:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 653,576,750,123 | [ảnh](shots/rec-processdeferredaccounting-draft/edit-th-ng-tin-1780-light-files.png) |
| rec:processDeferredAccounting:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 653,363,750,88 | [ảnh](shots/rec-processdeferredaccounting-draft/edit-th-ng-tin-1780-light-files.png) |
| rec:processDeferredAccounting:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-processdeferredaccounting-draft/edit-th-ng-tin-1780-light-tabs.png) |
| rec:processDeferredAccounting:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-processdeferredaccounting-draft/edit-th-ng-tin-1780-light-tabs.png) |
| rec:processDeferredAccounting:draft | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:processDeferredAccounting:draft | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:processSubscription:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 653,331,750,77 | [ảnh](shots/rec-processsubscription-approved/view-th-ng-tin-1780-light-files.png) |
| rec:processSubscription:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 653,432,750,123 | [ảnh](shots/rec-processsubscription-approved/view-th-ng-tin-1780-light-files.png) |
| rec:processSubscription:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 653,219,750,88 | [ảnh](shots/rec-processsubscription-approved/view-th-ng-tin-1780-light-files.png) |
| rec:processSubscription:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-processsubscription-approved/view-th-ng-tin-1780-light-tabs.png) |
| rec:processSubscription:approved | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-processsubscription-approved/view-th-ng-tin-1780-light-tabs.png) |
| rec:processSubscription:approved | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:processSubscription:approved | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:processSubscription:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 653,331,750,77 | [ảnh](shots/rec-processsubscription-draft/edit-th-ng-tin-1780-light-files.png) |
| rec:processSubscription:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 653,432,750,123 | [ảnh](shots/rec-processsubscription-draft/edit-th-ng-tin-1780-light-files.png) |
| rec:processSubscription:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 653,219,750,88 | [ảnh](shots/rec-processsubscription-draft/edit-th-ng-tin-1780-light-files.png) |
| rec:processSubscription:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-processsubscription-draft/edit-th-ng-tin-1780-light-tabs.png) |
| rec:processSubscription:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-processsubscription-draft/edit-th-ng-tin-1780-light-tabs.png) |
| rec:processSubscription:draft | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:processSubscription:draft | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:project:edit | Thông tin | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-project-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:project:edit | Thông tin | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-project-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:project:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-project-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:project:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-project-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:project:edit | Nhật ký | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:project:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:project:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:project:edit | Thông tin | 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,1080,350,93 | [ảnh](shots/rec-project-edit/edit-th-ng-tin-390-light-files.png) |
| rec:project:edit | Thông tin | 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,1197,350,131 | [ảnh](shots/rec-project-edit/edit-th-ng-tin-390-light-files.png) |
| rec:project:edit | Thông tin | 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 17,951,350,105 | [ảnh](shots/rec-project-edit/edit-th-ng-tin-390-light-files.png) |
| rec:project:view | Thông tin | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-project-view/view-th-ng-tin-1440-light-files.png) |
| rec:project:view | Thông tin | 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-project-view/view-th-ng-tin-1440-light-files.png) |
| rec:project:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-project-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:project:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-project-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:project:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:project:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:project:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:project:view | Thông tin | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,767,350,93 | [ảnh](shots/rec-project-view/view-th-ng-tin-390-light-files.png) |
| rec:project:view | Thông tin | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,884,350,131 | [ảnh](shots/rec-project-view/view-th-ng-tin-390-light-files.png) |
| rec:project:view | Thông tin | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,261,348,104 | [ảnh](shots/rec-project-view/view-th-ng-tin-390-light-files.png) |
| rec:project:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,261,354,104 |  |
| rec:purchaseInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 307,864,750,77 | [ảnh](shots/rec-purchaseinvoice-approved/view-chi-ti-t-1440-dark-files.png) |
| rec:purchaseInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 307,965,750,123 | [ảnh](shots/rec-purchaseinvoice-approved/view-chi-ti-t-1440-dark-files.png) |
| rec:purchaseInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 307,752,750,88 | [ảnh](shots/rec-purchaseinvoice-approved/view-chi-ti-t-1440-dark-files.png) |
| rec:purchaseInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 | [ảnh](shots/rec-purchaseinvoice-approved/view-chi-ti-t-1440-dark-tabs.png) |
| rec:purchaseInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 | [ảnh](shots/rec-purchaseinvoice-approved/view-chi-ti-t-1440-dark-tabs.png) |
| rec:purchaseInvoice:approved | Bút toán | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:purchaseInvoice:approved | Bút toán | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:purchaseInvoice:approved | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:purchaseInvoice:approved | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:purchaseInvoice:approved | Bút toán | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 13,682,358,77 |  |
| rec:purchaseInvoice:approved | Bút toán | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 13,783,358,131 |  |
| rec:purchaseInvoice:approved | Bút toán | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 13,554,358,104 |  |
| rec:purchaseInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 307,947,750,77 | [ảnh](shots/rec-purchaseinvoice-draft/edit-chi-ti-t-1440-dark-files.png) |
| rec:purchaseInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 307,1048,750,123 | [ảnh](shots/rec-purchaseinvoice-draft/edit-chi-ti-t-1440-dark-files.png) |
| rec:purchaseInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 307,835,750,88 | [ảnh](shots/rec-purchaseinvoice-draft/edit-chi-ti-t-1440-dark-files.png) |
| rec:purchaseInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 | [ảnh](shots/rec-purchaseinvoice-draft/edit-chi-ti-t-1440-dark-tabs.png) |
| rec:purchaseInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 | [ảnh](shots/rec-purchaseinvoice-draft/edit-chi-ti-t-1440-dark-tabs.png) |
| rec:purchaseInvoice:draft | Bút toán | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:purchaseInvoice:draft | Bút toán | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:purchaseInvoice:draft | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:purchaseInvoice:draft | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:purchaseInvoice:draft | Bút toán | 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 13,579,358,93 |  |
| rec:purchaseInvoice:draft | Bút toán | 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 13,696,358,131 |  |
| rec:purchaseInvoice:draft | Bút toán | 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 13,451,358,104 |  |
| rec:purchaseTaxesAndChargesTemplate:edit | Thông tin | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-purchasetaxesandchargestemplate-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:purchaseTaxesAndChargesTemplate:edit | Thông tin | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-purchasetaxesandchargestemplate-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:purchaseTaxesAndChargesTemplate:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-purchasetaxesandchargestemplate-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:purchaseTaxesAndChargesTemplate:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-purchasetaxesandchargestemplate-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:purchaseTaxesAndChargesTemplate:edit | Nhật ký | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:purchaseTaxesAndChargesTemplate:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:purchaseTaxesAndChargesTemplate:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:purchaseTaxesAndChargesTemplate:edit | Thông tin | 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,991,350,93 | [ảnh](shots/rec-purchasetaxesandchargestemplate-edit/edit-th-ng-tin-390-light-files.png) |
| rec:purchaseTaxesAndChargesTemplate:edit | Thông tin | 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,1108,350,131 | [ảnh](shots/rec-purchasetaxesandchargestemplate-edit/edit-th-ng-tin-390-light-files.png) |
| rec:purchaseTaxesAndChargesTemplate:edit | Thông tin | 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 17,862,350,105 | [ảnh](shots/rec-purchasetaxesandchargestemplate-edit/edit-th-ng-tin-390-light-files.png) |
| rec:purchaseTaxesAndChargesTemplate:view | Thông tin | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-purchasetaxesandchargestemplate-view/view-th-ng-tin-1440-light-files.png) |
| rec:purchaseTaxesAndChargesTemplate:view | Thông tin | 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-purchasetaxesandchargestemplate-view/view-th-ng-tin-1440-light-files.png) |
| rec:purchaseTaxesAndChargesTemplate:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-purchasetaxesandchargestemplate-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:purchaseTaxesAndChargesTemplate:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-purchasetaxesandchargestemplate-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:purchaseTaxesAndChargesTemplate:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:purchaseTaxesAndChargesTemplate:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:purchaseTaxesAndChargesTemplate:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:purchaseTaxesAndChargesTemplate:view | Thông tin | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,954,350,93 | [ảnh](shots/rec-purchasetaxesandchargestemplate-view/view-th-ng-tin-390-light-files.png) |
| rec:purchaseTaxesAndChargesTemplate:view | Thông tin | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,1071,350,131 | [ảnh](shots/rec-purchasetaxesandchargestemplate-view/view-th-ng-tin-390-light-files.png) |
| rec:purchaseTaxesAndChargesTemplate:view | Thông tin | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,233,348,104 | [ảnh](shots/rec-purchasetaxesandchargestemplate-view/view-th-ng-tin-390-light-files.png) |
| rec:purchaseTaxesAndChargesTemplate:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,233,354,104 |  |
| rec:repostAccountingLedger:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 653,474,750,77 | [ảnh](shots/rec-repostaccountingledger-draft/edit-th-ng-tin-1780-light-files.png) |
| rec:repostAccountingLedger:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 653,575,750,123 | [ảnh](shots/rec-repostaccountingledger-draft/edit-th-ng-tin-1780-light-files.png) |
| rec:repostAccountingLedger:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 653,362,750,88 | [ảnh](shots/rec-repostaccountingledger-draft/edit-th-ng-tin-1780-light-files.png) |
| rec:repostAccountingLedger:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-repostaccountingledger-draft/edit-th-ng-tin-1780-light-tabs.png) |
| rec:repostAccountingLedger:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-repostaccountingledger-draft/edit-th-ng-tin-1780-light-tabs.png) |
| rec:repostAccountingLedger:draft | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:repostAccountingLedger:draft | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:repostPaymentLedger:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 653,505,750,77 | [ảnh](shots/rec-repostpaymentledger-draft/edit-th-ng-tin-1780-light-files.png) |
| rec:repostPaymentLedger:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 653,606,750,123 | [ảnh](shots/rec-repostpaymentledger-draft/edit-th-ng-tin-1780-light-files.png) |
| rec:repostPaymentLedger:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 653,393,750,88 | [ảnh](shots/rec-repostpaymentledger-draft/edit-th-ng-tin-1780-light-files.png) |
| rec:repostPaymentLedger:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-repostpaymentledger-draft/edit-th-ng-tin-1780-light-tabs.png) |
| rec:repostPaymentLedger:draft | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,63,40 | [ảnh](shots/rec-repostpaymentledger-draft/edit-th-ng-tin-1780-light-tabs.png) |
| rec:repostPaymentLedger:draft | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:repostPaymentLedger:draft | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,63,40 |  |
| rec:salesInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 307,774,750,77 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-dark-files.png) |
| rec:salesInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 307,875,750,123 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-dark-files.png) |
| rec:salesInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 307,662,750,88 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-dark-files.png) |
| rec:salesInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-dark-tabs.png) |
| rec:salesInvoice:approved | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-dark-tabs.png) |
| rec:salesInvoice:approved | Bút toán | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:salesInvoice:approved | Bút toán | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:salesInvoice:approved | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:salesInvoice:approved | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:salesInvoice:approved | Bút toán | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 13,682,358,77 |  |
| rec:salesInvoice:approved | Bút toán | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 13,783,358,131 |  |
| rec:salesInvoice:approved | Bút toán | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 13,554,358,104 |  |
| rec:salesInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 307,947,750,101 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-dark-files.png) |
| rec:salesInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 307,1072,750,123 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-dark-files.png) |
| rec:salesInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 307,835,750,88 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-dark-files.png) |
| rec:salesInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-dark-tabs.png) |
| rec:salesInvoice:draft | Chi tiết | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-dark-tabs.png) |
| rec:salesInvoice:draft | Bút toán | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:salesInvoice:draft | Bút toán | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:salesInvoice:draft | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:salesInvoice:draft | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:salesInvoice:draft | Bút toán | 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 13,708,358,125 |  |
| rec:salesInvoice:draft | Bút toán | 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 13,857,358,131 |  |
| rec:salesInvoice:draft | Bút toán | 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 13,580,358,104 |  |
| rec:salesTaxesAndChargesTemplate:edit | Thông tin | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-salestaxesandchargestemplate-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:salesTaxesAndChargesTemplate:edit | Thông tin | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-salestaxesandchargestemplate-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:salesTaxesAndChargesTemplate:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 | [ảnh](shots/rec-salestaxesandchargestemplate-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:salesTaxesAndChargesTemplate:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 | [ảnh](shots/rec-salestaxesandchargestemplate-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:salesTaxesAndChargesTemplate:edit | Nhật ký | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:salesTaxesAndChargesTemplate:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 |  |
| rec:salesTaxesAndChargesTemplate:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 |  |
| rec:salesTaxesAndChargesTemplate:edit | Thông tin | 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,987,350,93 | [ảnh](shots/rec-salestaxesandchargestemplate-edit/edit-th-ng-tin-390-light-files.png) |
| rec:salesTaxesAndChargesTemplate:edit | Thông tin | 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,1104,350,131 | [ảnh](shots/rec-salestaxesandchargestemplate-edit/edit-th-ng-tin-390-light-files.png) |
| rec:salesTaxesAndChargesTemplate:edit | Thông tin | 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 17,858,350,105 | [ảnh](shots/rec-salestaxesandchargestemplate-edit/edit-th-ng-tin-390-light-files.png) |
| rec:salesTaxesAndChargesTemplate:view | Thông tin | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-salestaxesandchargestemplate-view/view-th-ng-tin-1440-light-files.png) |
| rec:salesTaxesAndChargesTemplate:view | Thông tin | 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-salestaxesandchargestemplate-view/view-th-ng-tin-1440-light-files.png) |
| rec:salesTaxesAndChargesTemplate:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 | [ảnh](shots/rec-salestaxesandchargestemplate-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:salesTaxesAndChargesTemplate:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 | [ảnh](shots/rec-salestaxesandchargestemplate-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:salesTaxesAndChargesTemplate:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:salesTaxesAndChargesTemplate:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 |  |
| rec:salesTaxesAndChargesTemplate:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 |  |
| rec:salesTaxesAndChargesTemplate:view | Thông tin | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,950,350,93 | [ảnh](shots/rec-salestaxesandchargestemplate-view/view-th-ng-tin-390-light-files.png) |
| rec:salesTaxesAndChargesTemplate:view | Thông tin | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,1067,350,131 | [ảnh](shots/rec-salestaxesandchargestemplate-view/view-th-ng-tin-390-light-files.png) |
| rec:salesTaxesAndChargesTemplate:view | Thông tin | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,233,348,104 | [ảnh](shots/rec-salestaxesandchargestemplate-view/view-th-ng-tin-390-light-files.png) |
| rec:salesTaxesAndChargesTemplate:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,233,354,104 |  |
| rec:supplier:edit | Thông tin | 1780, 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1460,264,319,77 | [ảnh](shots/rec-supplier-edit/edit-th-ng-tin-1780-light-files.png) |
| rec:supplier:edit | Thông tin | 1780, 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1460,341,319,558 | [ảnh](shots/rec-supplier-edit/edit-th-ng-tin-1780-light-files.png) |
| rec:supplier:edit | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 773,69,63,40 | [ảnh](shots/rec-supplier-edit/edit-th-ng-tin-1780-light-tabs.png) |
| rec:supplier:edit | Thông tin | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 773,69,63,40 | [ảnh](shots/rec-supplier-edit/edit-th-ng-tin-1780-light-tabs.png) |
| rec:supplier:edit | Thông tin | 1024, 768, 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 281,1287,712,77 |  |
| rec:supplier:edit | Thông tin | 1024, 768, 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 281,1388,712,123 |  |
| rec:supplier:edit | Thông tin | 1024, 768, 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 281,1174,712,89 |  |
| rec:supplier:edit | Nhật ký | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,264,319,77 |  |
| rec:supplier:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:supplier:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:supplier:view | Thông tin | 1780, 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1460,264,319,77 | [ảnh](shots/rec-supplier-view/view-th-ng-tin-1780-light-files.png) |
| rec:supplier:view | Thông tin | 1780, 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1460,341,319,558 | [ảnh](shots/rec-supplier-view/view-th-ng-tin-1780-light-files.png) |
| rec:supplier:view | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 773,69,63,40 | [ảnh](shots/rec-supplier-view/view-th-ng-tin-1780-light-tabs.png) |
| rec:supplier:view | Thông tin | 1780, 1440, 1024, 768, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 773,69,63,40 | [ảnh](shots/rec-supplier-view/view-th-ng-tin-1780-light-tabs.png) |
| rec:supplier:view | Thông tin | 1024, 768, 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 281,560,712,77 |  |
| rec:supplier:view | Thông tin | 1024, 768, 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 281,661,712,123 |  |
| rec:supplier:view | Thông tin | 1024, 768, 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 281,447,712,89 |  |
| rec:supplier:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,264,319,77 |  |
| rec:supplier:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:supplier:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:supplier:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,329,354,105 |  |
| rec:supplierGroup:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-suppliergroup-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:supplierGroup:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-suppliergroup-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:supplierGroup:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:supplierGroup:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:supplierGroup:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-suppliergroup-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:supplierGroup:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-suppliergroup-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:supplierGroup:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:supplierGroup:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:taxCategory:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-taxcategory-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:taxCategory:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-taxcategory-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:taxCategory:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:taxCategory:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:taxCategory:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-taxcategory-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:taxCategory:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-taxcategory-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:taxCategory:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:taxCategory:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:termsAndConditions:edit | Thông tin | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-termsandconditions-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:termsAndConditions:edit | Thông tin | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-termsandconditions-edit/edit-th-ng-tin-1440-light-files.png) |
| rec:termsAndConditions:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-termsandconditions-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:termsAndConditions:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-termsandconditions-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:termsAndConditions:edit | Nhật ký | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:termsAndConditions:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:termsAndConditions:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:termsAndConditions:edit | Thông tin | 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,948,350,93 | [ảnh](shots/rec-termsandconditions-edit/edit-th-ng-tin-390-light-files.png) |
| rec:termsAndConditions:edit | Thông tin | 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,1065,350,131 | [ảnh](shots/rec-termsandconditions-edit/edit-th-ng-tin-390-light-files.png) |
| rec:termsAndConditions:edit | Thông tin | 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 17,819,350,105 | [ảnh](shots/rec-termsandconditions-edit/edit-th-ng-tin-390-light-files.png) |
| rec:termsAndConditions:view | Thông tin | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 | [ảnh](shots/rec-termsandconditions-view/view-th-ng-tin-1440-light-files.png) |
| rec:termsAndConditions:view | Thông tin | 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-comments]` | 1120,284,319,615 | [ảnh](shots/rec-termsandconditions-view/view-th-ng-tin-1440-light-files.png) |
| rec:termsAndConditions:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-termsandconditions-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:termsAndConditions:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 | [ảnh](shots/rec-termsandconditions-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:termsAndConditions:view | Nhật ký | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở cột phải) | `section[data-slot=record-attachments]` | 1120,207,319,77 |  |
| rec:termsAndConditions:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:termsAndConditions:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 433,69,63,40 |  |
| rec:termsAndConditions:view | Thông tin | 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 17,711,350,93 | [ảnh](shots/rec-termsandconditions-view/view-th-ng-tin-390-light-files.png) |
| rec:termsAndConditions:view | Thông tin | 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 17,828,350,131 | [ảnh](shots/rec-termsandconditions-view/view-th-ng-tin-390-light-files.png) |
| rec:termsAndConditions:view | Thông tin | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,261,348,104 | [ảnh](shots/rec-termsandconditions-view/view-th-ng-tin-390-light-files.png) |
| rec:termsAndConditions:view | Nhật ký | 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 18,261,354,104 |  |
| rec:territory:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-territory-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:territory:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-territory-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:territory:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:territory:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:territory:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-territory-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:territory:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-territory-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:territory:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:territory:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:unreconcilePayment:approved | Chi tiết | 1780, 1440, 1024, 768, 390 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 653,659,1102,77 | [ảnh](shots/rec-unreconcilepayment-approved/view-chi-ti-t-1780-light-files.png) |
| rec:unreconcilePayment:approved | Chi tiết | 1780, 1440, 1024, 768, 390 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 653,760,1102,123 | [ảnh](shots/rec-unreconcilepayment-approved/view-chi-ti-t-1780-light-files.png) |
| rec:unreconcilePayment:approved | Chi tiết | 1780, 1440, 1024, 768, 390 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 653,547,1102,88 | [ảnh](shots/rec-unreconcilepayment-approved/view-chi-ti-t-1780-light-files.png) |
| rec:unreconcilePayment:approved | Chi tiết | 1780, 1440, 1024, 768, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,48,40 | [ảnh](shots/rec-unreconcilepayment-approved/view-chi-ti-t-1780-light-tabs.png) |
| rec:unreconcilePayment:approved | Chi tiết | 1780, 1440, 1024, 768, 390 | xem | Thiếu tab "Bình luận" (các tab: Chi tiết, Nhật ký) | `button[data-slot=tabs-trigger]` | 645,69,48,40 | [ảnh](shots/rec-unreconcilepayment-approved/view-chi-ti-t-1780-light-tabs.png) |
| rec:unreconcilePayment:approved | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,48,40 |  |
| rec:unreconcilePayment:approved | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Chi tiết, Nhật ký) | `button[data-slot=tabs-trigger]` | 305,69,48,40 |  |
| rec:uom:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-uom-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:uom:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-uom-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:uom:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:uom:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:uom:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-uom-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:uom:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-uom-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:uom:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:uom:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:uomCategory:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-uomcategory-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:uomCategory:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-uomcategory-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:uomCategory:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:uomCategory:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:uomCategory:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-uomcategory-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:uomCategory:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 | [ảnh](shots/rec-uomcategory-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:uomCategory:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:uomCategory:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 785,69,63,40 |  |
| rec:warehouse:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 | [ảnh](shots/rec-warehouse-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:warehouse:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 | [ảnh](shots/rec-warehouse-edit/edit-th-ng-tin-1440-light-tabs.png) |
| rec:warehouse:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 |  |
| rec:warehouse:edit | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 |  |
| rec:warehouse:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 | [ảnh](shots/rec-warehouse-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:warehouse:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 | [ảnh](shots/rec-warehouse-view/view-th-ng-tin-1440-light-tabs.png) |
| rec:warehouse:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 |  |
| rec:warehouse:view | Nhật ký | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,63,40 |  |

### Lỗi trang (console, 5xx)

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting-auto-repeats | chính | 768 | xem | Lỗi console: Failed to load resource: the server responded with a status of 502 () | `-` | 0,0,0,0 |  |
| list:accounting-auto-repeats | chính | 768 | xem | Phản hồi 5xx: 502 /accounting/auto-repeats | `-` | 0,0,0,0 |  |
| list:accounting-bank-account-balances | chính | 768 | xem | Lỗi console: Failed to load resource: the server responded with a status of 502 () | `-` | 0,0,0,0 |  |
| list:accounting-bank-account-balances | chính | 768 | xem | Phản hồi 5xx: 502 /accounting/bank-account-balances | `-` | 0,0,0,0 |  |
| list:accounting-bank-account-subtypes | chính | 768 | xem | Lỗi console: Failed to load resource: the server responded with a status of 502 () | `-` | 0,0,0,0 |  |
| list:accounting-bank-account-subtypes | chính | 768 | xem | Phản hồi 5xx: 502 /accounting/bank-account-subtypes | `-` | 0,0,0,0 |  |
| list:accounting-bank-account-types | chính | 768 | xem | Lỗi console: Failed to load resource: the server responded with a status of 502 () | `-` | 0,0,0,0 |  |
| list:accounting-bank-account-types | chính | 768 | xem | Phản hồi 5xx: 502 /accounting/bank-account-types | `-` | 0,0,0,0 |  |
| list:accounting-bank-accounts | chính | 768 | xem | Lỗi console: Failed to load resource: the server responded with a status of 502 () | `-` | 0,0,0,0 |  |
| list:accounting-bank-accounts | chính | 768 | xem | Phản hồi 5xx: 502 /accounting/bank-accounts | `-` | 0,0,0,0 |  |
| list:accounting-bank-clearance | chính | 768 | xem | Lỗi console: Failed to load resource: the server responded with a status of 502 () | `-` | 0,0,0,0 |  |
| list:accounting-bank-clearance | chính | 768 | xem | Phản hồi 5xx: 502 /accounting/bank-clearance | `-` | 0,0,0,0 |  |
| rec:customer:edit | Thông tin | 768 | soạn | Lỗi console: Failed to load resource: the server responded with a status of 502 () | `-` | 0,0,0,0 |  |
| rec:customer:edit | Thông tin | 768 | soạn | Phản hồi 5xx: 502 /api/settings/system | `-` | 0,0,0,0 |  |

### Hai cột cuộn độc lập

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:purchaseInvoice:draft | Chi tiết | 1440 | soạn | Con lăn trên khung chi tiết dòng không cuộn được cột (scrollTop 0 → 0, còn 400px) | `[data-slot=document-totals-slot]` | 1103,131,320,704 |  |

### Bảng: không gì vượt ô, cột tên ≥ 13rem

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting-asset-movements | chính | 768 | xem | Phần tử lấn ra ngoài ô 14px (×4) | `span[data-slot=checkbox]` | 86,262,44,44 | [ảnh](shots/list-accounting-asset-movements/view-ch-nh-768-light-celloverflow.png) |
| list:accounting-assets | chính | 768 | xem | Phần tử lấn ra ngoài ô 14px (×4) | `span[data-slot=checkbox]` | 86,262,44,44 | [ảnh](shots/list-accounting-assets/view-ch-nh-768-light-celloverflow.png) |
| list:accounting-countries | chính | 768 | xem | Phần tử lấn ra ngoài ô 14px (×21) | `span[data-slot=checkbox]` | 86,233,44,44 | [ảnh](shots/list-accounting-countries/view-ch-nh-768-light-celloverflow.png) |
| list:accounting-journal-entries | chính | 768 | xem | Phần tử lấn ra ngoài ô 14px (×21) | `span[data-slot=checkbox]` | 86,262,44,44 | [ảnh](shots/list-accounting-journal-entries/view-ch-nh-768-light-celloverflow.png) |
| list:accounting-ledger-merges | chính | 768 | xem | Phần tử lấn ra ngoài ô 14px (×2) | `span[data-slot=checkbox]` | 86,205,44,44 | [ảnh](shots/list-accounting-ledger-merges/view-ch-nh-768-light-celloverflow.png) |
| list:accounting-opening-invoices | chính | 1024 | xem | Cột tên rộng 176px (11.0rem), dưới 13rem khi bảng rộng 56rem | `div[data-slot=doc-lines] > div[role=row] > div[role=columnheader]` | 126,284,176,36 | [ảnh](shots/list-accounting-opening-invoices/view-ch-nh-1024-light-namecolumn.png) |
| list:accounting-payment-entries | chính | 768 | xem | Phần tử lấn ra ngoài ô 14px (×4) | `span[data-slot=checkbox]` | 86,262,44,44 | [ảnh](shots/list-accounting-payment-entries/view-ch-nh-768-light-celloverflow.png) |
| list:accounting-process-deferred | chính | 768 | xem | Phần tử lấn ra ngoài ô 14px (×13) | `span[data-slot=checkbox]` | 86,262,44,44 | [ảnh](shots/list-accounting-process-deferred/view-ch-nh-768-light-celloverflow.png) |
| list:accounting-process-subscriptions | chính | 768 | xem | Phần tử lấn ra ngoài ô 14px (×19) | `span[data-slot=checkbox]` | 86,262,44,44 | [ảnh](shots/list-accounting-process-subscriptions/view-ch-nh-768-light-celloverflow.png) |
| list:accounting-reports-trial-balance | chính | 768 | xem | Phần tử lấn ra ngoài ô 3px | `div[data-slot=data-table-tree-cell] > div.min-w-0 > span.font-semibold` | 140,967,173,16 | [ảnh](shots/list-accounting-reports-trial-balance/view-ch-nh-768-light-celloverflow.png) |
| list:accounting-unreconcile-payments | chính | 768 | xem | Phần tử lấn ra ngoài ô 14px (×5) | `span[data-slot=checkbox]` | 86,246,44,44 | [ảnh](shots/list-accounting-unreconcile-payments/view-ch-nh-768-light-celloverflow.png) |
| list:purchasing-purchase-invoices | chính | 768 | xem | Phần tử lấn ra ngoài ô 14px (×9) | `span[data-slot=checkbox]` | 86,262,44,44 | [ảnh](shots/list-purchasing-purchase-invoices/view-ch-nh-768-light-celloverflow.png) |
| list:purchasing-suppliers | chính | 768 | xem | Phần tử lấn ra ngoài ô 14px (×21) | `span[data-slot=checkbox]` | 86,290,44,44 | [ảnh](shots/list-purchasing-suppliers/view-ch-nh-768-light-celloverflow.png) |
| list:sales-customers | chính | 768 | xem | Phần tử lấn ra ngoài ô 14px (×21) | `span[data-slot=checkbox]` | 86,290,44,44 | [ảnh](shots/list-sales-customers/view-ch-nh-768-light-celloverflow.png) |
| list:sales-items | chính | 768 | xem | Phần tử lấn ra ngoài ô 14px (×21) | `span[data-slot=checkbox]` | 86,290,44,44 | [ảnh](shots/list-sales-items/view-ch-nh-768-light-celloverflow.png) |
| list:sales-sales-invoices | chính | 768 | xem | Phần tử lấn ra ngoài ô 14px (×21) | `span[data-slot=checkbox]` | 86,262,44,44 | [ảnh](shots/list-sales-sales-invoices/view-ch-nh-768-light-celloverflow.png) |
| list:settings-audit-events | chính | 1440 | xem | Phần tử lấn ra ngoài ô 10px (×44) | `td[data-slot=table-cell] > span.block` | 1431,306,96,16 | [ảnh](shots/list-settings-audit-events/view-ch-nh-1440-light-celloverflow.png) |
| list:stock-items | chính | 768 | xem | Phần tử lấn ra ngoài ô 14px (×21) | `span[data-slot=checkbox]` | 86,290,44,44 | [ảnh](shots/list-stock-items/view-ch-nh-768-light-celloverflow.png) |
| rec:purchaseInvoice:draft | Chi tiết | 1780, 1024 | soạn | Cột tên rộng 176px (11.0rem), dưới 13rem khi bảng rộng 66rem | `div[data-slot=doc-lines] > div[role=row] > div[role=columnheader]` | 361,-804,176,36 | [ảnh](shots/rec-purchaseinvoice-draft/edit-chi-ti-t-1780-light-namecolumn.png) |
| rec:salesInvoice:draft | Chi tiết | 1440d, 1440 | soạn | Phần tử lấn ra ngoài ô 5px | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 638,-894,78,20 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-dark-celloverflow.png) |

### Vùng chạm ≥ 44px (768, 390)

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting-accounting-dimension-filters | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,200,32,44 | [ảnh](shots/list-accounting-accounting-dimension-filters/view-ch-nh-768-light-touch.png) |
| list:accounting-accounting-periods | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,200,32,44 | [ảnh](shots/list-accounting-accounting-periods/view-ch-nh-768-light-touch.png) |
| list:accounting-asset-capitalizations | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-asset-capitalizations/view-ch-nh-768-light-touch.png) |
| list:accounting-asset-maintenances | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-asset-maintenances/view-ch-nh-768-light-touch.png) |
| list:accounting-asset-movements | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-asset-movements/view-ch-nh-768-light-touch.png) |
| list:accounting-asset-movements | chính | 768 | xem | Vùng chạm 152×43px, dưới 44px | `a[data-slot=record-link]` | 126,363,132,19 | [ảnh](shots/list-accounting-asset-movements/view-ch-nh-768-light-touch.png) |
| list:accounting-asset-repairs | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-asset-repairs/view-ch-nh-768-light-touch.png) |
| list:accounting-asset-shift-factors | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-asset-shift-factors/view-ch-nh-768-light-touch.png) |
| list:accounting-asset-shifts | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-asset-shifts/view-ch-nh-768-light-touch.png) |
| list:accounting-asset-value-adjustments | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-asset-value-adjustments/view-ch-nh-768-light-touch.png) |
| list:accounting-assets | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-assets/view-ch-nh-768-light-touch.png) |
| list:accounting-assets | chính | 768 | xem | Vùng chạm 118×43px, dưới 44px | `a[data-slot=record-link]` | 126,363,98,19 | [ảnh](shots/list-accounting-assets/view-ch-nh-768-light-touch.png) |
| list:accounting-auto-reconciliations | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-auto-reconciliations/view-ch-nh-768-light-touch.png) |
| list:accounting-bank-guarantees | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-bank-guarantees/view-ch-nh-768-light-touch.png) |
| list:accounting-bank-transaction-rules | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-bank-transaction-rules/view-ch-nh-768-light-touch.png) |
| list:accounting-bank-transactions | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,184,32,44 | [ảnh](shots/list-accounting-bank-transactions/view-ch-nh-768-light-touch.png) |
| list:accounting-budgets | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-budgets/view-ch-nh-768-light-touch.png) |
| list:accounting-cost-center-allocations | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-cost-center-allocations/view-ch-nh-768-light-touch.png) |
| list:accounting-countries | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-countries/view-ch-nh-768-light-touch.png) |
| list:accounting-dunning-types | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-dunning-types/view-ch-nh-768-light-touch.png) |
| list:accounting-dunnings | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-dunnings/view-ch-nh-768-light-touch.png) |
| list:accounting-exchange-rate-revaluations | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-exchange-rate-revaluations/view-ch-nh-768-light-touch.png) |
| list:accounting-finance-books | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-finance-books/view-ch-nh-768-light-touch.png) |
| list:accounting-journal-entries | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-journal-entries/view-ch-nh-768-light-touch.png) |
| list:accounting-journal-entries | chính | 768 | xem | Vùng chạm 159×43px, dưới 44px (×18) | `a[data-slot=record-link]` | 126,363,139,19 | [ảnh](shots/list-accounting-journal-entries/view-ch-nh-768-light-touch.png) |
| list:accounting-journal-entry-templates | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,200,32,44 | [ảnh](shots/list-accounting-journal-entry-templates/view-ch-nh-768-light-touch.png) |
| list:accounting-ledger-merges | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,148,32,44 | [ảnh](shots/list-accounting-ledger-merges/view-ch-nh-768-light-touch.png) |
| list:accounting-letter-heads | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-letter-heads/view-ch-nh-768-light-touch.png) |
| list:accounting-maintenance-logs | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-maintenance-logs/view-ch-nh-768-light-touch.png) |
| list:accounting-maintenance-teams | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-maintenance-teams/view-ch-nh-768-light-touch.png) |
| list:accounting-payment-entries | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-payment-entries/view-ch-nh-768-light-touch.png) |
| list:accounting-payment-requests | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,189,32,44 | [ảnh](shots/list-accounting-payment-requests/view-ch-nh-768-light-touch.png) |
| list:accounting-period-closings | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-period-closings/view-ch-nh-768-light-touch.png) |
| list:accounting-print-headings | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-print-headings/view-ch-nh-768-light-touch.png) |
| list:accounting-process-deferred | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-process-deferred/view-ch-nh-768-light-touch.png) |
| list:accounting-process-deferred | chính | 768 | xem | Vùng chạm 103×43px, dưới 44px (×10) | `a[data-slot=record-link]` | 126,363,83,19 | [ảnh](shots/list-accounting-process-deferred/view-ch-nh-768-light-touch.png) |
| list:accounting-process-subscriptions | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-process-subscriptions/view-ch-nh-768-light-touch.png) |
| list:accounting-process-subscriptions | chính | 768 | xem | Vùng chạm 113×43px, dưới 44px (×16) | `a[data-slot=record-link]` | 126,363,93,19 | [ảnh](shots/list-accounting-process-subscriptions/view-ch-nh-768-light-touch.png) |
| list:accounting-reports-aging-payable | chính | 390 | xem | Vùng chạm 125×20px, dưới 44px (×6) | `a[data-slot=voucher-link]` | 29,329,125,20 | [ảnh](shots/list-accounting-reports-aging-payable/view-ch-nh-390-light-touch.png) |
| list:accounting-reports-aging-receivable | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=custom-reports]` | 349,148,32,44 | [ảnh](shots/list-accounting-reports-aging-receivable/view-ch-nh-768-light-touch.png) |
| list:accounting-reports-aging-receivable | chính | 768, 390 | xem | Vùng chạm 270×19px, dưới 44px (×24) | `a[data-slot=voucher-link]` | 345,410,270,19 | [ảnh](shots/list-accounting-reports-aging-receivable/view-ch-nh-768-light-touch.png) |
| list:accounting-reports-balance-sheet | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=custom-reports]` | 349,148,32,44 | [ảnh](shots/list-accounting-reports-balance-sheet/view-ch-nh-768-light-touch.png) |
| list:accounting-reports-balance-sheet | chính | 768 | xem | Vùng chạm 43×44px, dưới 44px | `div[data-slot=data-table-tree-cell] > div.min-w-0 > span.min-w-0 > a` | 140,897,43,44 | [ảnh](shots/list-accounting-reports-balance-sheet/view-ch-nh-768-light-touch.png) |
| list:accounting-reports-general-ledger | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=custom-reports]` | 461,148,32,44 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-768-light-touch.png) |
| list:accounting-reports-general-ledger | chính | 768, 390 | xem | Vùng chạm 112×16px, dưới 44px (×73) | `a[data-slot=voucher-link]` | 100,413,112,16 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-768-light-touch.png) |
| list:accounting-reports-party-ledger | chính | 390 | xem | Vùng chạm 119×20px, dưới 44px (×23) | `a[data-slot=voucher-link]` | 29,509,119,20 | [ảnh](shots/list-accounting-reports-party-ledger/view-ch-nh-390-light-touch.png) |
| list:accounting-reports-tax-statement | chính | 390 | xem | Vùng chạm 119×20px, dưới 44px (×16) | `a[data-slot=voucher-link]` | 29,491,119,20 | [ảnh](shots/list-accounting-reports-tax-statement/view-ch-nh-390-light-touch.png) |
| list:accounting-reports-trial-balance | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=custom-reports]` | 461,148,32,44 | [ảnh](shots/list-accounting-reports-trial-balance/view-ch-nh-768-light-touch.png) |
| list:accounting-reports-trial-balance | chính | 768 | xem | Vùng chạm 80×16px, dưới 44px (×11) | `a[data-slot=account-link]` | 132,505,80,16 | [ảnh](shots/list-accounting-reports-trial-balance/view-ch-nh-768-light-touch.png) |
| list:accounting-reports-vat-return | chính | 390 | xem | Vùng chạm 11×44px, dưới 44px (×6) | `a[data-slot=vat-drill]` | 344,1580,11,44 | [ảnh](shots/list-accounting-reports-vat-return/view-ch-nh-390-light-touch.png) |
| list:accounting-repost-accounting-ledgers | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-repost-accounting-ledgers/view-ch-nh-768-light-touch.png) |
| list:accounting-repost-payment-ledgers | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-repost-payment-ledgers/view-ch-nh-768-light-touch.png) |
| list:accounting-subscription-plans | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-subscription-plans/view-ch-nh-768-light-touch.png) |
| list:accounting-subscriptions | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,200,32,44 | [ảnh](shots/list-accounting-subscriptions/view-ch-nh-768-light-touch.png) |
| list:accounting-tax-categories | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,200,32,44 | [ảnh](shots/list-accounting-tax-categories/view-ch-nh-768-light-touch.png) |
| list:accounting-tax-rules | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,224,32,44 | [ảnh](shots/list-accounting-tax-rules/view-ch-nh-768-light-touch.png) |
| list:accounting-terms-and-conditions | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-terms-and-conditions/view-ch-nh-768-light-touch.png) |
| list:accounting-unreconcile-payments | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,189,32,44 | [ảnh](shots/list-accounting-unreconcile-payments/view-ch-nh-768-light-touch.png) |
| list:accounting-unreconcile-payments | chính | 768 | xem | Vùng chạm 151×43px, dưới 44px (×2) | `a[data-slot=record-link]` | 126,347,131,19 | [ảnh](shots/list-accounting-unreconcile-payments/view-ch-nh-768-light-touch.png) |
| list:excel | chính | 768 | xem | Vùng chạm 112×19px, dưới 44px (×20) | `td[data-slot=table-cell] > span.flex > a.truncate` | 100,254,112,19 | [ảnh](shots/list-excel/view-ch-nh-768-light-touch.png) |
| list:purchasing-purchase-invoices | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-purchasing-purchase-invoices/view-ch-nh-768-light-touch.png) |
| list:purchasing-suppliers | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,233,32,44 | [ảnh](shots/list-purchasing-suppliers/view-ch-nh-768-light-touch.png) |
| list:sales-customers | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,233,32,44 | [ảnh](shots/list-sales-customers/view-ch-nh-768-light-touch.png) |
| list:sales-item-groups | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-sales-item-groups/view-ch-nh-768-light-touch.png) |
| list:sales-items | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,233,32,44 | [ảnh](shots/list-sales-items/view-ch-nh-768-light-touch.png) |
| list:sales-sales-invoices | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-sales-sales-invoices/view-ch-nh-768-light-touch.png) |
| list:sales-sales-invoices | chính | 768 | xem | Vùng chạm 171×43px, dưới 44px (×18) | `a[data-slot=record-link]` | 126,364,116,16 | [ảnh](shots/list-sales-sales-invoices/view-ch-nh-768-light-touch.png) |
| list:settings-capabilities | chính | 768, 390 | xem | Vùng chạm 208×32px, dưới 44px (×3) | `div.grid > section.flex > div[role=tablist] > button[role=tab]` | 93,188,208,32 | [ảnh](shots/list-settings-capabilities/view-ch-nh-768-light-touch.png) |
| list:settings-capabilities | chính | 768, 390 | xem | Vùng chạm 641×36px, dưới 44px | `div.grid > section.flex > label.relative > input.h-9` | 89,236,641,36 | [ảnh](shots/list-settings-capabilities/view-ch-nh-768-light-touch.png) |
| list:settings-excel | chính | 768 | xem | Vùng chạm 85×19px, dưới 44px (×20) | `td[data-slot=table-cell] > span.flex > a.truncate` | 100,296,85,19 | [ảnh](shots/list-settings-excel/view-ch-nh-768-light-touch.png) |
| list:settings-permissions | chính | 390d, 390 | xem | Vùng chạm 40×44px, dưới 44px | `button[data-slot=popover-trigger]` | 219,211,40,44 | [ảnh](shots/list-settings-permissions/view-ch-nh-390-dark-touch.png) |
| list:stock-items | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,233,32,44 | [ảnh](shots/list-stock-items/view-ch-nh-768-light-touch.png) |
| rec:account:edit | Thông tin | 390 | soạn | Vùng chạm 37×44px, dưới 44px (×2) | `button[data-slot=toggle-group-item]` | 34,819,37,44 | [ảnh](shots/rec-account-edit/edit-th-ng-tin-390-light-touch.png) |
| rec:assetMovement:approved | Thông tin | 390 | xem | Vùng chạm 268×43px, dưới 44px | `a[data-slot=record-link]` | 54,392,260,17 | [ảnh](shots/rec-assetmovement-approved/view-th-ng-tin-390-light-touch.png) |
| rec:currency:view | Thông tin | 390 | xem | Vùng chạm 39×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,39,44 | [ảnh](shots/rec-currency-view/view-th-ng-tin-390-light-touch.png) |
| rec:currency:view | Nhật ký | 390 | xem | Vùng chạm 39×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,39,44 |  |
| rec:currencyExchange:edit | Thông tin | 390 | soạn | Vùng chạm 35×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,35,44 | [ảnh](shots/rec-currencyexchange-edit/edit-th-ng-tin-390-light-touch.png) |
| rec:currencyExchange:edit | Nhật ký | 390 | soạn | Vùng chạm 35×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,35,44 |  |
| rec:currencyExchange:view | Thông tin | 390 | xem | Vùng chạm 35×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,35,44 | [ảnh](shots/rec-currencyexchange-view/view-th-ng-tin-390-light-touch.png) |
| rec:currencyExchange:view | Nhật ký | 390 | xem | Vùng chạm 35×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,35,44 |  |
| rec:industryType:edit | Thông tin | 390 | soạn | Vùng chạm 37×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,37,44 | [ảnh](shots/rec-industrytype-edit/edit-th-ng-tin-390-light-touch.png) |
| rec:industryType:edit | Nhật ký | 390 | soạn | Vùng chạm 37×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,37,44 |  |
| rec:industryType:view | Thông tin | 390 | xem | Vùng chạm 37×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,37,44 | [ảnh](shots/rec-industrytype-view/view-th-ng-tin-390-light-touch.png) |
| rec:industryType:view | Nhật ký | 390 | xem | Vùng chạm 37×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,37,44 |  |
| rec:journalEntry:approved | Chi tiết | 768 | xem | Vùng chạm 20×70px, dưới 44px (×2) | `div[data-slot=doc-lines] > div[role=row] > div[role=cell] > button.flex` | 91,411,20,70 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-768-light-touch.png) |
| rec:letterHead:edit | Thông tin | 390 | soạn | Vùng chạm 42×44px, dưới 44px (×2) | `button[data-slot=toggle-group-item]` | 17,679,42,44 | [ảnh](shots/rec-letterhead-edit/edit-th-ng-tin-390-light-touch.png) |
| rec:location:edit | Thông tin | 390 | soạn | Vùng chạm 26×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,26,44 | [ảnh](shots/rec-location-edit/edit-th-ng-tin-390-light-touch.png) |
| rec:location:edit | Nhật ký | 390 | soạn | Vùng chạm 26×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,26,44 |  |
| rec:location:view | Thông tin | 390 | xem | Vùng chạm 26×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,26,44 | [ảnh](shots/rec-location-view/view-th-ng-tin-390-light-touch.png) |
| rec:location:view | Nhật ký | 390 | xem | Vùng chạm 26×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,26,44 |  |
| rec:project:edit | Thông tin | 390 | soạn | Vùng chạm 33×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,33,44 | [ảnh](shots/rec-project-edit/edit-th-ng-tin-390-light-touch.png) |
| rec:project:edit | Thông tin | 390 | soạn | Vùng chạm 43×44px, dưới 44px | `button[data-slot=toggle-group-item]` | 156,405,43,44 | [ảnh](shots/rec-project-edit/edit-th-ng-tin-390-light-touch.png) |
| rec:project:edit | Nhật ký | 390 | soạn | Vùng chạm 33×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,33,44 |  |
| rec:project:view | Thông tin | 390 | xem | Vùng chạm 33×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,33,44 | [ảnh](shots/rec-project-view/view-th-ng-tin-390-light-touch.png) |
| rec:project:view | Nhật ký | 390 | xem | Vùng chạm 33×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,33,44 |  |
| rec:purchaseInvoice:approved | Chi tiết | 768 | xem | Vùng chạm 20×44px, dưới 44px | `div[data-slot=doc-lines] > div[role=row] > div[role=cell] > button.flex` | 91,505,20,44 | [ảnh](shots/rec-purchaseinvoice-approved/view-chi-ti-t-768-light-touch.png) |
| rec:salesInvoice:approved | Chi tiết | 768 | xem | Vùng chạm 20×44px, dưới 44px | `div[data-slot=doc-lines] > div[role=row] > div[role=cell] > button.flex` | 91,467,20,44 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-768-light-touch.png) |
| rec:salesInvoice:draft | Chi tiết | 768, 390d, 390 | soạn | Vùng chạm 306×36px, dưới 44px | `section[data-slot=record-attachments] > ul.flex > li.flex > button.flex` | 13,1158,306,36 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-390-dark-touch.png) |
| rec:salesInvoice:draft | Bút toán | 390 | soạn | Vùng chạm 306×36px, dưới 44px | `section[data-slot=record-attachments] > ul.flex > li.flex > button.flex` | 13,777,306,36 |  |
| rec:warehouse:edit | Thông tin | 390 | soạn | Vùng chạm 22×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,22,44 | [ảnh](shots/rec-warehouse-edit/edit-th-ng-tin-390-light-touch.png) |
| rec:warehouse:edit | Nhật ký | 390 | soạn | Vùng chạm 22×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,22,44 |  |
| rec:warehouse:view | Thông tin | 390 | xem | Vùng chạm 22×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,22,44 | [ảnh](shots/rec-warehouse-view/view-th-ng-tin-390-light-touch.png) |
| rec:warehouse:view | Nhật ký | 390 | xem | Vùng chạm 22×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,22,44 |  |
