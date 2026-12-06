# Báo cáo máy chấm giao diện, full-2026-12-06

Chạy trên https://erpc.superbai.io/main. 258 màn, 1240 tổ hợp (màn × tab × độ rộng × giao diện × chế độ), 61 phút. 722 lỗi riêng biệt (đã gộp hàng lặp và độ rộng), 639 chắc chắn, 83 nghi.

## Tổng số lỗi theo luật

| Luật | Lỗi | Chắc chắn | Nghi | Số lần lặp cộng dồn |
| --- | ---: | ---: | ---: | ---: |
| Luật 16: đoạn dài căn trái | 3 | 0 | 3 | 13 |
| Luật 17: mỗi thông tin một lần | 6 | 0 | 6 | 6 |
| Luật 18: trường vô nghĩa không vẽ | 1 | 1 | 0 | 1 |
| Luật 20: cỡ chữ trong thang | 79 | 79 | 0 | 454 |
| Luật 22: không cắt chữ, kích thước hàng | 120 | 54 | 66 | 133 |
| Luật 24: không thẻ gập ở thân, trường bắt buộc không bị gập | 169 | 169 | 0 | 169 |
| Luật 25: tệp và bình luận là tab | 184 | 184 | 0 | 184 |
| Luật 27: không có cột trống | 14 | 11 | 3 | 14 |
| Luật 28: chế độ xem không trộn ô nhập với chữ (nghi) | 2 | 0 | 2 | 2 |
| Luật 29: không cắt chữ theo chiều dọc | 9 | 8 | 1 | 59 |
| Luật 30: một căn dòng cho mỗi hàng bảng | 2 | 2 | 0 | 8 |
| Luật 32: ô sửa được trông sửa được, ô khoá trông bị khoá | 2 | 0 | 2 | 2 |
| 35 | 12 | 12 | 0 | 12 |
| 36 | 4 | 4 | 0 | 4 |
| Bảng: không gì vượt ô, cột tên ≥ 13rem | 3 | 3 | 0 | 7 |
| Vùng chạm ≥ 44px (768, 390) | 112 | 112 | 0 | 558 |

## Tổng số lỗi theo màn

| Màn | Lỗi | Chắc chắn | Luật vi phạm |
| --- | ---: | ---: | --- |
| list:accounting | 50 | 1 | 20, 22 |
| list:settings-capabilities | 36 | 36 | 20, 22, 29, touch |
| list:inbox | 14 | 14 | 20, 22, 35 |
| list:settings-organization | 10 | 3 | 20, 22, 29 |
| rec:currency:view | 9 | 9 | 24, 25, touch |
| list:inbox-tab-todo | 8 | 8 | 20, 35 |
| list:settings-database-explorer | 8 | 1 | 20, 22 |
| rec:currencyExchange:view | 8 | 8 | 24, 25, touch |
| rec:industryType:view | 8 | 8 | 24, 25, touch |
| rec:location:view | 8 | 8 | 24, 25, touch |
| rec:warehouse:view | 8 | 8 | 24, 25, touch |
| rec:project:view | 8 | 8 | 24, touch |
| list:accounting-reports-general-ledger | 7 | 7 | 20, 22, 29, touch |
| rec:customerGroup:view | 7 | 7 | 24, 25 |
| rec:modeOfPayment:view | 7 | 7 | 24, 25 |
| rec:priceList:edit | 7 | 6 | 16, 22, 29 |
| rec:warehouse:edit | 7 | 7 | 24, 25, touch |
| rec:journalEntry:approved | 6 | 4 | 20, 24, 27, 28 |
| rec:paymentEntry:approved | 6 | 3 | 17, 20, 24, 27, 28 |
| rec:accountCategory:view | 6 | 6 | 24, 25 |
| rec:assetShiftFactor:view | 6 | 6 | 24, 25 |
| rec:bank:view | 6 | 6 | 24, 25 |
| rec:bankAccountSubtype:view | 6 | 6 | 24, 25 |
| rec:bankAccountType:view | 6 | 6 | 24, 25 |
| rec:costCenter:view | 6 | 6 | 24, 25 |
| rec:currencyExchange:edit | 6 | 6 | 25, touch |
| rec:customerGroup:edit | 6 | 6 | 24, 25 |
| rec:financeBook:view | 6 | 6 | 24, 25 |
| rec:fiscalYear:view | 6 | 6 | 24, 25 |
| rec:industryType:edit | 6 | 6 | 25, touch |
| rec:item:view | 6 | 6 | 20, 24 |
| rec:itemGroup:view | 6 | 6 | 24, 25 |
| rec:language:view | 6 | 6 | 24, 25 |
| rec:location:edit | 6 | 6 | 25, touch |
| rec:marketSegment:view | 6 | 6 | 24, 25 |
| rec:printHeading:view | 6 | 6 | 24, 25 |
| rec:supplierGroup:view | 6 | 6 | 24, 25 |
| rec:taxCategory:view | 6 | 6 | 24, 25 |
| rec:territory:view | 6 | 6 | 24, 25 |
| rec:uom:view | 6 | 6 | 24, 25 |
| rec:uomCategory:view | 6 | 6 | 24, 25 |
| rec:journalEntry:draft | 5 | 3 | 20, 24, 27, 32 |
| list:purchasing | 5 | 1 | 20, 22 |
| list:settings-accounting-company | 5 | 5 | 20, 22, 35 |
| rec:accountingDimension:view | 5 | 5 | 24 |
| rec:accountingPeriod:view | 5 | 4 | 17, 24 |
| rec:bankAccount:view | 5 | 5 | 24 |
| rec:costCenterAllocation:draft | 5 | 5 | 27, 36 |
| rec:item:edit | 5 | 5 | 24 |
| rec:language:edit | 5 | 5 | 24, 25 |
| rec:modeOfPayment:edit | 5 | 5 | 24, 25 |
| rec:paymentTerm:edit | 5 | 5 | 24 |
| rec:paymentTerm:view | 5 | 5 | 24 |
| rec:supplierGroup:edit | 5 | 5 | 24, 25 |
| list:accounting-payment-entries | 5 | 5 | 22, 29, touch |
| list:accounting-reports-aging-receivable | 5 | 5 | 35, touch |
| list:accounting-reports-balance-sheet | 5 | 5 | 20, 30, touch |
| list:purchasing-purchase-invoices | 5 | 5 | 22, 29, touch |
| rec:itemGroup:edit | 5 | 5 | 24, 25 |
| rec:project:edit | 5 | 5 | touch |
| list:accounting-reports-trial-balance | 4 | 4 | 20, touch |
| rec:customer:view | 4 | 4 | 24 |
| list:accounting-reports-party-ledger | 4 | 4 | 20, 22, 29, touch |
| list:accounting-reports-vat-return | 4 | 4 | 20, 30, touch |
| list:purchasing-suppliers | 4 | 4 | 22, 29, touch |
| rec:accountCategory:edit | 4 | 4 | 25 |
| rec:asset:approved | 4 | 2 | 17, 18, 27 |
| rec:assetShiftFactor:edit | 4 | 4 | 25 |
| rec:bank:edit | 4 | 4 | 25 |
| rec:bankAccountSubtype:edit | 4 | 4 | 25 |
| rec:bankAccountType:edit | 4 | 4 | 25 |
| rec:costCenter:edit | 4 | 4 | 25 |
| rec:financeBook:edit | 4 | 4 | 25 |
| rec:marketSegment:edit | 4 | 4 | 25 |
| rec:printHeading:edit | 4 | 4 | 25 |
| rec:processDeferredAccounting:approved | 4 | 3 | 17, 20, 27 |
| rec:taxCategory:edit | 4 | 4 | 25 |
| rec:territory:edit | 4 | 4 | 25 |
| rec:uom:edit | 4 | 4 | 25 |
| rec:uomCategory:edit | 4 | 4 | 25 |
| rec:account:view | 4 | 4 | 24 |
| rec:assetCategory:view | 4 | 4 | 24 |
| rec:bankAccountBalance:view | 4 | 4 | 24 |
| rec:dunningType:view | 4 | 4 | 24 |
| rec:financialReportTemplate:view | 4 | 4 | 24 |
| rec:itemTaxTemplate:view | 4 | 4 | 24 |
| rec:journalEntryTemplate:view | 4 | 4 | 24 |
| rec:letterHead:view | 4 | 4 | 24 |
| rec:maintenanceTeam:view | 4 | 4 | 24 |
| rec:paymentTermsTemplate:view | 4 | 4 | 24 |
| rec:priceList:view | 4 | 4 | 24 |
| rec:purchaseTaxesAndChargesTemplate:view | 4 | 4 | 24 |
| rec:salesTaxesAndChargesTemplate:view | 4 | 4 | 24 |
| rec:supplier:view | 4 | 4 | 24 |
| rec:termsAndConditions:view | 4 | 4 | 24 |
| list:settings-permissions | 3 | 3 | 20, touch |
| list:accounting-reports-cash-flow | 3 | 3 | 20, 22 |
| list:accounting-reports-dimension-balance | 3 | 2 | 16, table |
| list:settings-notifications-types | 3 | 3 | 22 |
| rec:dunning:draft | 3 | 3 | 22, 24, 27 |
| list:accounting-bank-accounts | 3 | 3 | 22, 29, touch |
| list:accounting-reports-aging-payable | 3 | 3 | 35, touch |
| list:accounting-accounting-dimension-filters | 2 | 2 | 20, touch |
| list:accounting-asset-maintenances | 2 | 2 | 20, touch |
| list:accounting-auto-repeats | 2 | 2 | 20, touch |
| list:accounting-bank-transaction-rules | 2 | 2 | 20, touch |
| list:accounting-reports-tt99-b01 | 2 | 2 | 20, 22 |
| list:accounting-reports-tt99-b02 | 2 | 2 | 20, 22 |
| list:accounting-reports-tt99-b03 | 2 | 2 | 20, 22 |
| list:accounting-subscription-plans | 2 | 2 | 20, touch |
| list:accounting-subscriptions | 2 | 2 | 20, touch |
| list:accounting-tax-rules | 2 | 2 | 20, touch |
| list:settings | 2 | 2 | 20 |
| rec:account:edit | 2 | 2 | 24, touch |
| rec:assetMovement:approved | 2 | 2 | 27, touch |
| rec:exchangeRateRevaluation:draft | 2 | 1 | 27, 32 |
| list:accounting-asset-movements | 2 | 2 | touch |
| list:accounting-countries | 2 | 2 | touch |
| list:accounting-journal-entries | 2 | 2 | touch |
| list:accounting-process-deferred | 2 | 2 | touch |
| list:accounting-process-subscriptions | 2 | 2 | touch |
| list:accounting-reports-gross-net | 2 | 2 | 20 |
| list:accounting-reports-profit-and-loss | 2 | 2 | 20 |
| list:accounting-unreconcile-payments | 2 | 2 | touch |
| list:sales-customers | 2 | 2 | touch |
| list:sales-items | 2 | 2 | touch |
| list:sales-sales-invoices | 2 | 2 | touch |
| list:stock-items | 2 | 2 | touch |
| rec:customer:edit | 1 | 1 | 24 |
| rec:salesInvoice:draft | 1 | 1 | table |
| list:accounting-accounting-dimensions | 1 | 1 | 20 |
| list:accounting-reports-asset-depreciation-ledger | 1 | 1 | 20 |
| list:accounting-reports-asset-register | 1 | 1 | 20 |
| list:accounting-reports-audit-books | 1 | 1 | 20 |
| list:accounting-reports-budget-variance | 1 | 1 | 20 |
| list:accounting-reports-report-runs | 1 | 1 | 20 |
| list:sales | 1 | 1 | 20 |
| list:settings-background-jobs | 1 | 1 | 20 |
| list:settings-general-system | 1 | 1 | 20 |
| list:settings-notifications-channels | 1 | 1 | 20 |
| list:settings-numbering | 1 | 1 | 20 |
| list:stock | 1 | 1 | 20 |
| list:todos | 1 | 1 | 20 |
| rec:bankAccount:edit | 1 | 1 | 24 |
| rec:financialReportTemplate:edit | 1 | 0 | 17 |
| rec:itemTaxTemplate:edit | 1 | 0 | 16 |
| rec:processDeferredAccounting:draft | 1 | 1 | 27 |
| rec:processSubscription:approved | 1 | 1 | 27 |
| rec:processSubscription:draft | 1 | 1 | 27 |
| rec:repostAccountingLedger:draft | 1 | 1 | 27 |
| rec:repostPaymentLedger:draft | 1 | 1 | 27 |
| rec:supplier:edit | 1 | 1 | 24 |
| list:accounting-accounting-periods | 1 | 1 | touch |
| list:accounting-asset-capitalizations | 1 | 1 | touch |
| list:accounting-asset-repairs | 1 | 1 | touch |
| list:accounting-asset-shift-factors | 1 | 1 | touch |
| list:accounting-asset-shifts | 1 | 1 | touch |
| list:accounting-asset-value-adjustments | 1 | 1 | touch |
| list:accounting-assets | 1 | 1 | touch |
| list:accounting-auto-reconciliations | 1 | 1 | touch |
| list:accounting-bank-account-balances | 1 | 1 | touch |
| list:accounting-bank-account-subtypes | 1 | 1 | touch |
| list:accounting-bank-account-types | 1 | 1 | touch |
| list:accounting-bank-guarantees | 1 | 1 | touch |
| list:accounting-bank-transactions | 1 | 1 | touch |
| list:accounting-budgets | 1 | 1 | touch |
| list:accounting-cost-center-allocations | 1 | 1 | touch |
| list:accounting-dunning-types | 1 | 1 | touch |
| list:accounting-dunnings | 1 | 1 | touch |
| list:accounting-exchange-rate-revaluations | 1 | 1 | touch |
| list:accounting-finance-books | 1 | 1 | touch |
| list:accounting-journal-entry-templates | 1 | 1 | touch |
| list:accounting-ledger-merges | 1 | 1 | touch |
| list:accounting-letter-heads | 1 | 1 | touch |
| list:accounting-maintenance-logs | 1 | 1 | touch |
| list:accounting-maintenance-teams | 1 | 1 | touch |
| list:accounting-payment-requests | 1 | 1 | touch |
| list:accounting-period-closings | 1 | 1 | touch |
| list:accounting-print-headings | 1 | 1 | touch |
| list:accounting-reports-tax-statement | 1 | 1 | touch |
| list:accounting-repost-accounting-ledgers | 1 | 1 | touch |
| list:accounting-repost-payment-ledgers | 1 | 1 | touch |
| list:accounting-tax-categories | 1 | 1 | touch |
| list:accounting-terms-and-conditions | 1 | 1 | touch |
| list:excel | 1 | 1 | touch |
| list:sales-item-groups | 1 | 1 | touch |
| list:settings-excel | 1 | 1 | touch |
| rec:letterHead:edit | 1 | 1 | touch |

## Luật 20: nhóm cỡ chữ ngoài thang (để quyết: thêm vào thang hay sửa)

| Cỡ chữ | Thành phần (data-slot / thẻ) | Số phần tử | Số màn | Ví dụ chữ | Màn mẫu | Ảnh |
| --- | --- | ---: | ---: | --- | --- | --- |
| 17px | statement-row/span | 63 | 4 | 111 | list:accounting-reports-balance-sheet | [ảnh](shots/_font/17px-statement-row-span.png) (có trong git) |
| 12.48px | setting-row/p | 55 | 2 | In trên mọi chứng từ. | list:settings-accounting-company | [ảnh](shots/_font/12-48px-setting-row-p.png) (có trong git) |
| 17px | tt99-row/span | 41 | 3 | A - TÀI SẢN NGẮN HẠN | list:accounting-reports-tt99-b01 | [ảnh](shots/_font/17px-tt99-row-span.png) (có trong git) |
| 17px | vat-row/span | 36 | 1 | Không phát sinh hoạt động mua, bán trong | list:accounting-reports-vat-return | [ảnh](shots/_font/17px-vat-row-span.png) (có trong git) |
| 13.5px | row-select/span | 30 | 1 | Lần nhập #54 đã xong: customer | list:inbox | [ảnh](shots/_font/13-5px-row-select-span.png) (có trong git) |
| 12.5px | row-select/span | 30 | 1 | Thêm 1, cập nhật 0, không nhập 0. | list:inbox | [ảnh](shots/_font/12-5px-row-select-span.png) (có trong git) |
| 11.2px | sidebar-wrapper/span | 30 | 1 | Plugin | list:settings-capabilities | [ảnh](shots/_font/11-2px-sidebar-wrapper-span.png) (có trong git) |
| 17px | account-link/span | 24 | 1 | 111 | list:accounting-reports-trial-balance | [ảnh](shots/_font/17px-account-link-span.png) (có trong git) |
| 17px | empty-title/div | 18 | 18 | Chưa có bộ lọc chiều | list:accounting-auto-repeats | [ảnh](shots/_font/17px-empty-title-div.png) (có trong git) |
| 17px | statement-row/a | 15 | 4 | Tài sản | list:accounting-reports-balance-sheet | [ảnh](shots/_font/17px-statement-row-a.png) (có trong git) |
| 12.5px | sidebar-wrapper/button | 14 | 2 | Duyệt | list:inbox | [ảnh](shots/_font/12-5px-sidebar-wrapper-button.png) (có trong git) |
| 17px | settings-card/span | 14 | 1 | Người dùng | list:settings | [ảnh](shots/_font/17px-settings-card-span.png) (có trong git) |
| 17px | vat-drill/span | 11 | 1 | 77.270.000 | list:accounting-reports-vat-return | [ảnh](shots/_font/17px-vat-drill-span.png) (có trong git) |
| 24px | stat-tile/span | 10 | 4 | 241.517.000 | list:accounting | [ảnh](shots/_font/24px-stat-tile-span.png) (có trong git) |
| 13.5px | tabs-trigger/button | 8 | 2 | Tất cả | list:inbox | [ảnh](shots/_font/13-5px-tabs-trigger-button.png) (có trong git) |
| 17px | ledger-summary/dd | 6 | 2 | 590.654.000 | list:accounting-reports-general-ledger | [ảnh](shots/_font/17px-ledger-summary-dd.png) (có trong git) |
| 17px | trial-row/span | 4 | 1 | Tài sản | list:accounting-reports-trial-balance | [ảnh](shots/_font/17px-trial-row-span.png) (có trong git) |
| 24px | sidebar-wrapper/dd | 4 | 2 | 0 | list:inbox | [ảnh](shots/_font/24px-sidebar-wrapper-dd.png) (có trong git) |
| 24px | tab-body/div | 3 | 1 | 3 | list:settings-organization | [ảnh](shots/_font/24px-tab-body-div.png) (có trong git) |
| 24px | doc-totals-head/span | 3 | 3 | 5.000.000 | rec:journalEntry:approved | [ảnh](shots/_font/24px-doc-totals-head-span.png) (có trong git) |
| 12.5px | doc-totals-words/p | 3 | 3 | Bằng chữ: Năm triệu đồng chẵn | rec:journalEntry:approved | [ảnh](shots/_font/12-5px-doc-totals-words-p.png) (có trong git) |
| 17px | tabs-content/span | 3 | 1 | Queue | list:settings-background-jobs | [ảnh](shots/_font/17px-tabs-content-span.png) (có trong git) |
| 17px | tabs-content/h2 | 3 | 1 | Hộp thư | list:settings-notifications-channels | [ảnh](shots/_font/17px-tabs-content-h2.png) (có trong git) |
| 17px | sidebar-wrapper/h2 | 3 | 1 | Tài khoản và quyền | list:settings | [ảnh](shots/_font/17px-sidebar-wrapper-h2.png) (có trong git) |
| 17px | detail-header/h2 | 2 | 2 | Ban giám đốc | list:settings-organization | [ảnh](shots/_font/17px-detail-header-h2.png) (có trong git) |
| 17px | button/h2 | 2 | 2 | Kế toán trưởng | list:settings-organization | [ảnh](shots/_font/17px-button-h2.png) (có trong git) |
| 11.5px | tabs-trigger/span | 2 | 2 | 99+ | list:inbox | [ảnh](shots/_font/11-5px-tabs-trigger-span.png) (có trong git) |
| 18px | sidebar-wrapper/h2 | 2 | 2 | Chọn một tin để đọc | list:inbox | [ảnh](shots/_font/18px-sidebar-wrapper-h2.png) (có trong git) |
| 12.5px | sidebar-wrapper/span | 2 | 1 | 30 | list:inbox | [ảnh](shots/_font/12-5px-sidebar-wrapper-span.png) (có trong git) |
| 11.5px | sidebar-wrapper/h2 | 2 | 1 | Hôm nay | list:inbox | [ảnh](shots/_font/11-5px-sidebar-wrapper-h2.png) (có trong git) |
| 13.5px | row-link/span | 2 | 1 | [Thử] Tin thử của kênh Hộp thư | list:inbox | [ảnh](shots/_font/13-5px-row-link-span.png) (có trong git) |
| 12.5px | row-link/span | 2 | 1 | Bạn đọc được tin này nghĩa là kênh Hộp t | list:inbox | [ảnh](shots/_font/12-5px-row-link-span.png) (có trong git) |
| 17px | sidebar-wrapper/h3 | 2 | 1 | Ứng dụng này | list:settings-capabilities | [ảnh](shots/_font/17px-sidebar-wrapper-h3.png) (có trong git) |
| 24px | sidebar-wrapper/h1 | 1 | 1 | Tính năng và tiện ích mở rộng | list:settings-capabilities | [ảnh](shots/_font/24px-sidebar-wrapper-h1.png) (có trong git) |
| 17px | sidebar-wrapper/p | 1 | 1 | Đưa trợ lý AI vào công việc nghiệp vụ để | list:settings-capabilities | [ảnh](shots/_font/17px-sidebar-wrapper-p.png) (có trong git) |
| 12.5px | catalog-view-defaults/p | 1 | 1 | 1 ô để trống, dùng mặc định của công ty. | rec:item:view | [ảnh](shots/_font/12-5px-catalog-view-defaults-p.png) (có trong git) |
| 17px | deferred-run-bookings/h3 | 1 | 1 | Các kỳ đã ghi | rec:processDeferredAccounting:approved | [ảnh](shots/_font/17px-deferred-run-bookings-h3.png) (có trong git) |

## Luật 33: cùng một thứ cùng một tên (thống kê theo loại màn)

| Loại màn | Thứ | Tên | Số màn | Màn mẫu | Khác nhau? |
| --- | --- | --- | ---: | --- | --- |
| approved | nút xác nhận | Đã duyệt | 7 | rec:journalEntry:approved, rec:paymentEntry:approved, rec:asset:approved | không |
| approved | tab đầu | Thông tin | 4 | rec:asset:approved, rec:assetMovement:approved, rec:processDeferredAccounting:approved | CÓ (3 tên) |
| approved | tab đầu | Chi tiết | 3 | rec:journalEntry:approved, rec:paymentEntry:approved, rec:unreconcilePayment:approved | CÓ (3 tên) |
| approved | tab đầu | Dòng hàng | 2 | rec:purchaseInvoice:approved, rec:salesInvoice:approved | CÓ (3 tên) |
| draft | nút lưu | Lưu nháp | 7 | rec:journalEntry:draft, rec:purchaseInvoice:draft, rec:salesInvoice:draft | CÓ (2 tên) |
| draft | nút lưu | Lưu | 3 | rec:costCenterAllocation:draft, rec:repostAccountingLedger:draft, rec:repostPaymentLedger:draft | CÓ (2 tên) |
| draft | nút xác nhận | Xác nhận | 10 | rec:journalEntry:draft, rec:purchaseInvoice:draft, rec:salesInvoice:draft | không |
| draft | tab đầu | Thông tin | 7 | rec:costCenterAllocation:draft, rec:dunning:draft, rec:exchangeRateRevaluation:draft | CÓ (3 tên) |
| draft | tab đầu | Dòng hàng | 2 | rec:purchaseInvoice:draft, rec:salesInvoice:draft | CÓ (3 tên) |
| draft | tab đầu | Chi tiết | 1 | rec:journalEntry:draft | CÓ (3 tên) |
| khác | nút lưu | Lưu | 43 | rec:customer:edit, rec:account:edit, rec:accountCategory:edit | không |
| khác | tab đầu | Thông tin | 89 | rec:customer:edit, rec:customer:view, rec:account:edit | không |

## Staging không sẵn sàng (không phải lỗi của màn, chạy lại khi staging ổn)

Không có.

## Màn không mở được hoặc không đo được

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
- rec:itemGroup:edit (light-desktop): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:repostAccountingLedger:any (light-desktop): bản ghi mở thẳng ở chế độ soạn
- rec:repostPaymentLedger:any (light-desktop): bản ghi mở thẳng ở chế độ soạn
- rec:unreconcilePayment:draft (light-desktop): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:accountingDimension:edit (light-touch): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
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

Không tạo bản ghi nào.

## Luật chưa đo được bằng máy

- Luật 2–3 (một dòng mục đích, một dòng dữ kiện): đo được có hay không từng khối, không đo được nội dung có đúng ý nghĩa.
- Luật 4 (nút việc tiếp theo ở đầu trang): chỉ xem ảnh, tên nút phụ thuộc trạng thái nghiệp vụ.
- Luật 7 (ô dẫn xuất nói nghĩa, không nói số 0), 8 (chip lọc trạng thái khi từ 6 dòng), 9 (nhóm rỗng không vẽ), 11–15, 19: cần hiểu nội dung, chỉ người xem ảnh mới chấm; máy chỉ bắt được dạng "công tắc tắt ở màn xem" (luật 18) và "số in hai lần" (luật 17).
- Luật 12–13 (thanh tiến độ, hạn đỏ có số ngày) và luật 14–15 (ổ khoá, ô trống nét đứt): không có dấu hiệu DOM ổn định để đo.
- Khoảng trắng chết, khối thừa, thứ bậc chữ, "soạn có giống xem không": chỉ so ảnh với mẫu của chủ dự án (trang so sánh của từng đợt).
- Chữ bị che bởi tooltip hoặc popover (ảnh owner-scroll-trap: tiêu đề "Thành tiền" bị tooltip nút xoá đè): không đo được vì tooltip chỉ hiện khi rê chuột.
- Số in hai lần ở ngoài cột trái/phải của màn bản ghi, và số trong câu văn (luật 17): chỉ đo được chuỗi ≥ 4 chữ số hoặc ngày, báo dạng "nghi".

## Chi tiết

### Luật 16: đoạn dài căn trái

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting-reports-dimension-balance | chính | 390 | xem | (nghi) Đoạn chữ nhiều dòng căn phải (luật: căn trái dưới nhãn) (×11) | `div[data-slot=report-card] > div.flex > span.min-w-0 > a.inline-flex` | 275,453,80,44 | [ảnh](shots/list-accounting-reports-dimension-balance/view-ch-nh-390-light-align.png) (chỉ trên đĩa) |
| rec:itemTaxTemplate:edit | Thông tin | 1440 | soạn | (nghi) Đoạn chữ nhiều dòng căn phải (luật: căn trái dưới nhãn) | `section[data-slot=lines-editor] > div.min-w-0 > div.grid > span.relative` | 822,335,112,28 | [ảnh](shots/rec-itemtaxtemplate-edit/edit-th-ng-tin-1440-light-align.png) (chỉ trên đĩa) |
| rec:priceList:edit | Thông tin | 1440 | soạn | (nghi) Đoạn chữ nhiều dòng căn phải (luật: căn trái dưới nhãn) | `section[data-slot=lines-editor] > div.min-w-0 > div.grid > span.relative` | 828,277,160,28 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-1440-light-align.png) (chỉ trên đĩa) |

### Luật 17: mỗi thông tin một lần

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:accountingPeriod:view | Thông tin | 1440, 390 | xem | (nghi) Số/ngày "05/12/2026" in 2 lần (nghi trùng): "05/12/2026" và "05/12/2026" [vị trí 2: div[data-slot=catalog-grid] > dl.flex > dd.min-w-0 > span.tabular-nums] | `div[data-slot=catalog-grid] > dl.flex > dd.min-w-0 > span.tabular-nums` | 441,216,82,17 | [ảnh](shots/rec-accountingperiod-view/view-th-ng-tin-1440-light-printedtwice.png) (chỉ trên đĩa) |
| rec:asset:approved | Thông tin | 1780, 1440, 768, 390 | xem | (nghi) Số/ngày "02/12/2026" in 3 lần (nghi trùng): "02/12/2026" và "02/12/2026" [vị trí 2: div[data-slot=doc-field] > p.min-h-8] | `div[data-slot=doc-field] > p.min-h-8` | 1036,473,176,32 | [ảnh](shots/rec-asset-approved/view-th-ng-tin-1780-light-printedtwice.png) (có trong git) |
| rec:asset:approved | Thông tin | 1780, 1440, 768, 390 | xem | (nghi) Số/ngày "10.000.000" in 3 lần (nghi trùng): "10.000.000" và "10.000.000" [vị trí 2: div[data-slot=doc-field] > p.min-h-8] | `div[data-slot=doc-field] > p.min-h-8` | 653,545,367,32 | [ảnh](shots/rec-asset-approved/view-th-ng-tin-1780-light-printedtwice.png) (có trong git) |
| rec:financialReportTemplate:edit | Thông tin | 1440, 390 | soạn | (nghi) Số/ngày "1.000" in 2 lần (nghi trùng): "-1.000" và "(1.000)" [vị trí 2: button[data-slot=toggle-group-item]] | `button[data-slot=toggle-group-item]` | 773,303,61,32 | [ảnh](shots/rec-financialreporttemplate-edit/edit-th-ng-tin-1440-light-printedtwice.png) (chỉ trên đĩa) |
| rec:paymentEntry:approved | Chi tiết | 1780, 1440d, 1440, 768, 390d, 390 | xem | (nghi) Số/ngày "06/12/2026" in 2 lần (nghi trùng): "06/12/2026" và "[e2e] REF-1, ngày 06/12/2026" [vị trí 2: dl[data-slot=doc-meta] > div.min-w-0 > dd.text-sm] | `dl[data-slot=doc-meta] > div.min-w-0 > dd.text-sm` | 693,151,177,20 | [ảnh](shots/rec-paymententry-approved/view-chi-ti-t-1440-dark-printedtwice.png) (có trong git) |
| rec:processDeferredAccounting:approved | Thông tin | 1780, 1440, 768, 390 | xem | (nghi) Số/ngày "04/12/2026" in 2 lần (nghi trùng): "04/12/2026" và "04/12/2026" [vị trí 2: div[data-slot=doc-field] > p.min-h-8] | `div[data-slot=doc-field] > p.min-h-8` | 1036,161,367,32 | [ảnh](shots/rec-processdeferredaccounting-approved/view-th-ng-tin-1780-light-printedtwice.png) (chỉ trên đĩa) |

### Luật 18: trường vô nghĩa không vẽ

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:asset:approved | Thông tin | 1780, 1440, 768, 390 | xem | Công tắc đang tắt vẫn được vẽ ở màn xem | `span[data-slot=switch]` | 1036,360,32,18 | [ảnh](shots/rec-asset-approved/view-th-ng-tin-1780-light-switchoff.png) (có trong git) |

### Luật 20: cỡ chữ trong thang

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting | chính | 1780, 1440, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (stat-tile/span) (×3) | `div[data-slot=stat-tile] > span.flex > span.font-heading` | 371,287,398,32 | [ảnh](shots/_font/24px-stat-tile-span.png) (có trong git) |
| list:accounting-accounting-dimension-filters | chính | 1780, 1440, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (empty-title/div) | `div[data-slot=empty-title]` | 951,341,161,25 | [ảnh](shots/_font/17px-empty-title-div.png) (có trong git) |
| list:accounting-accounting-dimensions | chính | 1440, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (empty-title/div) | `div[data-slot=empty-title]` | 727,341,267,25 | [ảnh](shots/_font/17px-empty-title-div.png) (có trong git) |
| list:accounting-asset-maintenances | chính | 1780, 1440, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (empty-title/div) | `div[data-slot=empty-title]` | 956,317,150,25 | [ảnh](shots/_font/17px-empty-title-div.png) (có trong git) |
| list:accounting-auto-repeats | chính | 1780, 1440, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (empty-title/div) | `div[data-slot=empty-title]` | 960,341,143,25 | [ảnh](shots/_font/17px-empty-title-div.png) (có trong git) |
| list:accounting-bank-transaction-rules | chính | 1780, 1440, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (empty-title/div) | `div[data-slot=empty-title]` | 887,317,289,25 | [ảnh](shots/_font/17px-empty-title-div.png) (có trong git) |
| list:accounting-reports-asset-depreciation-ledger | chính | 1440, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (empty-title/div) | `div[data-slot=empty-title]` | 764,292,193,25 | [ảnh](shots/_font/17px-empty-title-div.png) (có trong git) |
| list:accounting-reports-asset-register | chính | 1440, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (empty-title/div) | `div[data-slot=empty-title]` | 772,292,178,25 | [ảnh](shots/_font/17px-empty-title-div.png) (có trong git) |
| list:accounting-reports-audit-books | chính | 1440, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (empty-title/div) | `div[data-slot=empty-title]` | 829,341,63,25 | [ảnh](shots/_font/17px-empty-title-div.png) (có trong git) |
| list:accounting-reports-balance-sheet | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (statement-row/a) (×3) | `div.flex > div.flex > span.min-w-0 > a.inline-flex` | 73,723,57,44 | [ảnh](shots/_font/17px-statement-row-a.png) (có trong git) |
| list:accounting-reports-balance-sheet | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (statement-row/span) (×27) | `span.min-w-0 > a.inline-flex > span.min-w-0 > span.tabular-nums` | 41,835,33,20 | [ảnh](shots/_font/17px-statement-row-span.png) (có trong git) |
| list:accounting-reports-budget-variance | chính | 1440, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (empty-title/div) | `div[data-slot=empty-title]` | 701,332,321,25 | [ảnh](shots/_font/17px-empty-title-div.png) (có trong git) |
| list:accounting-reports-cash-flow | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (statement-row/span) (×7) | `div[data-slot=statement-row] > div.flex > div.flex > span.min-w-0` | 29,747,326,25 | [ảnh](shots/_font/17px-statement-row-span.png) (có trong git) |
| list:accounting-reports-cash-flow | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (statement-row/a) (×8) | `div.flex > div.flex > span.min-w-0 > a.inline-flex` | 29,824,128,44 | [ảnh](shots/_font/17px-statement-row-a.png) (có trong git) |
| list:accounting-reports-general-ledger | chính | 1780, 1440, 768 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (ledger-summary/dd) (×2) | `dl[data-slot=ledger-summary] > div.flex > dd.truncate` | 327,217,689,25 | [ảnh](shots/_font/17px-ledger-summary-dd.png) (có trong git) |
| list:accounting-reports-gross-net | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (statement-row/span) (×14) | `div[data-slot=statement-row] > div.flex > div.flex > span.min-w-0` | 29,335,326,25 | [ảnh](shots/_font/17px-statement-row-span.png) (có trong git) |
| list:accounting-reports-gross-net | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (statement-row/a) (×2) | `div.flex > div.flex > span.min-w-0 > a.inline-flex` | 73,412,225,44 | [ảnh](shots/_font/17px-statement-row-a.png) (có trong git) |
| list:accounting-reports-party-ledger | chính | 1440 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (ledger-summary/dd) (×4) | `dl[data-slot=ledger-summary] > div.flex > dd.truncate` | 327,221,248,25 | [ảnh](shots/_font/17px-ledger-summary-dd.png) (có trong git) |
| list:accounting-reports-profit-and-loss | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (statement-row/a) (×2) | `div.flex > div.flex > span.min-w-0 > a.inline-flex` | 73,723,225,44 | [ảnh](shots/_font/17px-statement-row-a.png) (có trong git) |
| list:accounting-reports-profit-and-loss | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (statement-row/span) (×15) | `span.min-w-0 > a.inline-flex > span.min-w-0 > span.tabular-nums` | 41,825,33,20 | [ảnh](shots/_font/17px-statement-row-span.png) (có trong git) |
| list:accounting-reports-report-runs | chính | 1440, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (empty-title/div) | `div[data-slot=empty-title]` | 778,292,166,25 | [ảnh](shots/_font/17px-empty-title-div.png) (có trong git) |
| list:accounting-reports-trial-balance | chính | 390d, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (trial-row/span) (×4) | `div[data-slot=trial-row] > span.flex > span.min-w-0 > span.font-semibold` | 77,255,57,20 | [ảnh](shots/_font/17px-trial-row-span.png) (có trong git) |
| list:accounting-reports-trial-balance | chính | 390d, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (account-link/span) (×24) | `a[data-slot=account-link] > span.tabular-nums` | 89,392,33,20 | [ảnh](shots/_font/17px-account-link-span.png) (có trong git) |
| list:accounting-reports-tt99-b01 | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (tt99-row/span) (×20) | `div[data-slot=tt99-row] > span.flex > span.min-w-0` | 29,303,192,25 | [ảnh](shots/_font/17px-tt99-row-span.png) (có trong git) |
| list:accounting-reports-tt99-b02 | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (tt99-row/span) (×10) | `div[data-slot=tt99-row] > span.flex > span.min-w-0` | 29,381,277,50 | [ảnh](shots/_font/17px-tt99-row-span.png) (có trong git) |
| list:accounting-reports-tt99-b03 | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (tt99-row/span) (×11) | `div[data-slot=tt99-row] > span.flex > span.min-w-0` | 29,381,186,25 | [ảnh](shots/_font/17px-tt99-row-span.png) (có trong git) |
| list:accounting-reports-vat-return | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (vat-row/span) (×36) | `div[data-slot=vat-row] > span.flex > span.break-words` | 29,531,326,50 | [ảnh](shots/_font/17px-vat-row-span.png) (có trong git) |
| list:accounting-reports-vat-return | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (vat-drill/span) (×11) | `a[data-slot=vat-drill] > span.tabular-nums` | 257,1009,98,25 | [ảnh](shots/_font/17px-vat-drill-span.png) (có trong git) |
| list:accounting-subscription-plans | chính | 1780, 1440, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (empty-title/div) | `div[data-slot=empty-title]` | 949,317,164,25 | [ảnh](shots/_font/17px-empty-title-div.png) (có trong git) |
| list:accounting-subscriptions | chính | 1780, 1440, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (empty-title/div) | `div[data-slot=empty-title]` | 963,317,136,25 | [ảnh](shots/_font/17px-empty-title-div.png) (có trong git) |
| list:accounting-tax-rules | chính | 1780, 1440, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (empty-title/div) | `div[data-slot=empty-title]` | 964,365,135,25 | [ảnh](shots/_font/17px-empty-title-div.png) (có trong git) |
| list:inbox | chính | 1780, 1440 | xem | Cỡ chữ 13.5px nằm ngoài thang 12/13/14/15/16/20 (tabs-trigger/button) (×4) | `button[data-slot=tabs-trigger]` | 69,58,63,32 | [ảnh](shots/_font/13-5px-tabs-trigger-button.png) (có trong git) |
| list:inbox | chính | 1780, 1440 | xem | Cỡ chữ 11.5px nằm ngoài thang 12/13/14/15/16/20 (tabs-trigger/span) | `button[data-slot=tabs-trigger] > span.font-normal` | 300,66,21,17 | [ảnh](shots/_font/11-5px-tabs-trigger-span.png) (có trong git) |
| list:inbox | chính | 1780, 1440 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/button) (×7) | `div.flex > div.flex > div[role=group] > button.inline-flex` | 69,138,70,26 | [ảnh](shots/_font/12-5px-sidebar-wrapper-button.png) (có trong git) |
| list:inbox | chính | 1780, 1440 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/span) (×2) | `div.flex > div[role=group] > button.inline-flex > span.tabular-nums` | 438,142,16,18 | [ảnh](shots/_font/12-5px-sidebar-wrapper-span.png) (có trong git) |
| list:inbox | chính | 1780, 1440 | xem | Cỡ chữ 11.5px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/h2) (×2) | `div.min-h-0 > div > section > h2.px-4` | 57,205,537,33 | [ảnh](shots/_font/11-5px-sidebar-wrapper-h2.png) (có trong git) |
| list:inbox | chính | 1780, 1440 | xem | Cỡ chữ 13.5px nằm ngoài thang 12/13/14/15/16/20 (row-link/span) (×2) | `a[data-slot=row-link] > span.truncate` | 132,246,389,20 | [ảnh](shots/_font/13-5px-row-link-span.png) (có trong git) |
| list:inbox | chính | 1780, 1440 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (row-link/span) (×2) | `a[data-slot=row-link] > span.flex > span.min-w-0` | 132,267,329,18 | [ảnh](shots/_font/12-5px-row-link-span.png) (có trong git) |
| list:inbox | chính | 1780, 1440 | xem | Cỡ chữ 13.5px nằm ngoài thang 12/13/14/15/16/20 (row-select/span) (×30) | `button[data-slot=row-select] > span.truncate` | 132,308,399,20 | [ảnh](shots/_font/13-5px-row-select-span.png) (có trong git) |
| list:inbox | chính | 1780, 1440 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (row-select/span) (×30) | `button[data-slot=row-select] > span.flex > span.min-w-0` | 132,329,207,18 | [ảnh](shots/_font/12-5px-row-select-span.png) (có trong git) |
| list:inbox | chính | 1780, 1440 | xem | Cỡ chữ 18px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/h2) | `div.grid > div.grid > div.grid > h2.font-heading` | 1025,361,331,28 | [ảnh](shots/_font/18px-sidebar-wrapper-h2.png) (có trong git) |
| list:inbox | chính | 1780, 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/dd) (×2) | `div.grid > dl.grid > div.grid > dd.text-2xl` | 980,466,192,32 | [ảnh](shots/_font/24px-sidebar-wrapper-dd.png) (có trong git) |
| list:inbox-tab-todo | chính | 1780, 1440 | xem | Cỡ chữ 13.5px nằm ngoài thang 12/13/14/15/16/20 (tabs-trigger/button) (×4) | `button[data-slot=tabs-trigger]` | 69,58,64,32 | [ảnh](shots/_font/13-5px-tabs-trigger-button.png) (có trong git) |
| list:inbox-tab-todo | chính | 1780, 1440 | xem | Cỡ chữ 11.5px nằm ngoài thang 12/13/14/15/16/20 (tabs-trigger/span) | `button[data-slot=tabs-trigger] > span.font-normal` | 300,66,21,17 | [ảnh](shots/_font/11-5px-tabs-trigger-span.png) (có trong git) |
| list:inbox-tab-todo | chính | 1780, 1440 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/button) (×7) | `div.flex > div.flex > div[role=group] > button.inline-flex` | 69,138,70,26 | [ảnh](shots/_font/12-5px-sidebar-wrapper-button.png) (có trong git) |
| list:inbox-tab-todo | chính | 1780, 1440, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (empty-title/div) | `div[data-slot=empty-title]` | 244,345,170,25 | [ảnh](shots/_font/17px-empty-title-div.png) (có trong git) |
| list:inbox-tab-todo | chính | 1780, 1440 | xem | Cỡ chữ 18px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/h2) | `div.grid > div.grid > div.grid > h2.font-heading` | 1025,361,331,28 | [ảnh](shots/_font/18px-sidebar-wrapper-h2.png) (có trong git) |
| list:inbox-tab-todo | chính | 1780, 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/dd) (×2) | `div.grid > dl.grid > div.grid > dd.text-2xl` | 980,466,192,32 | [ảnh](shots/_font/24px-sidebar-wrapper-dd.png) (có trong git) |
| list:purchasing | chính | 1780, 1440, 768 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (stat-tile/span) (×2) | `div[data-slot=stat-tile] > span.flex > span.font-heading` | 371,263,641,32 | [ảnh](shots/_font/24px-stat-tile-span.png) (có trong git) |
| list:sales | chính | 1780, 1440, 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (stat-tile/span) (×3) | `div[data-slot=stat-tile] > span.flex > span.font-heading` | 371,263,398,32 | [ảnh](shots/_font/24px-stat-tile-span.png) (có trong git) |
| list:settings | chính | 1780, 1440, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/h2) (×3) | `div.h-full > section.w-full > section.space-y-3 > h2.font-heading` | 314,172,1428,25 | [ảnh](shots/_font/17px-sidebar-wrapper-h2.png) (có trong git) |
| list:settings | chính | 1780, 1440, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (settings-card/span) (×14) | `a[data-slot=settings-card] > div.flex > span.font-medium` | 383,226,354,25 | [ảnh](shots/_font/17px-settings-card-span.png) (có trong git) |
| list:settings-accounting-company | chính | 1780, 1440, 768, 390 | xem | Cỡ chữ 12.48px nằm ngoài thang 12/13/14/15/16/20 (setting-row/p) (×50) | `div[data-slot=setting-row] > div.flex > p.leading-snug` | 717,349,406,17 | [ảnh](shots/_font/12-48px-setting-row-p.png) (có trong git) |
| list:settings-background-jobs | chính | 1780, 1440, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (tabs-content/span) (×3) | `section.flex > div > h2.flex > span` | 346,212,51,25 | [ảnh](shots/_font/17px-tabs-content-span.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/h1) | `div.h-full > div.flex > header.flex-col > h1.font-heading` | 314,80,1428,32 | [ảnh](shots/_font/24px-sidebar-wrapper-h1.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 768, 390 | xem | Cỡ chữ 11.2px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/span) (×30) | `span.flex > span.flex > span.flex > span.inline-flex` | 475,272,48,17 | [ảnh](shots/_font/11-2px-sidebar-wrapper-span.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/p) | `div.min-w-0 > article.flex > header.flex > p.max-w-3xl` | 754,192,768,56 | [ảnh](shots/_font/17px-sidebar-wrapper-p.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/h3) (×2) | `div.flex > section.overflow-hidden > div.border-b > h3.text-base` | 775,333,946,25 | [ảnh](shots/_font/17px-sidebar-wrapper-h3.png) (có trong git) |
| list:settings-capabilities | chính | 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/h1) | `div.h-full > div.flex > header.flex > h1.font-heading` | 89,80,641,32 | [ảnh](shots/_font/24px-sidebar-wrapper-h1.png) (có trong git) |
| list:settings-database-explorer | chính | 1780, 1440 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (empty-title/div) | `div[data-slot=empty-title]` | 1124,528,118,25 | [ảnh](shots/_font/17px-empty-title-div.png) (có trong git) |
| list:settings-general-system | chính | 1780, 1440, 768, 390 | xem | Cỡ chữ 12.48px nằm ngoài thang 12/13/14/15/16/20 (setting-row/p) (×5) | `div[data-slot=setting-row] > div.flex > p.leading-snug` | 492,349,634,17 | [ảnh](shots/_font/12-48px-setting-row-p.png) (có trong git) |
| list:settings-notifications-channels | chính | 1780, 1440, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (tabs-content/h2) (×3) | `article.flex > header.flex > div.grid > h2.text-base` | 383,231,384,25 | [ảnh](shots/_font/17px-tabs-content-h2.png) (có trong git) |
| list:settings-numbering | chính | 1780, 1440 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (empty-title/div) | `div[data-slot=empty-title]` | 1131,517,104,25 | [ảnh](shots/_font/17px-empty-title-div.png) (có trong git) |
| list:settings-organization | chính | 1780, 1440d, 1440 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (detail-header/h2) | `div.flex > div.flex > div.flex > h2.min-w-0` | 614,68,106,25 | [ảnh](shots/_font/17px-detail-header-h2.png) (có trong git) |
| list:settings-organization | chính | 1780, 1440d, 1440, 768 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (tab-body/div) (×3) | `div.flex > div[role=group] > div.min-w-0 > div.text-2xl` | 574,189,266,32 | [ảnh](shots/_font/24px-tab-body-div.png) (có trong git) |
| list:settings-organization | chính | 768 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (button/h2) | `button[data-slot=button] > h2.min-w-0` | 124,74,106,25 | [ảnh](shots/_font/17px-button-h2.png) (có trong git) |
| list:settings-permissions | chính | 1780, 1440d, 1440 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (detail-header/h2) | `div.flex > div.flex > div.flex > h2.min-w-0` | 614,68,116,25 | [ảnh](shots/_font/17px-detail-header-h2.png) (có trong git) |
| list:settings-permissions | chính | 768, 390d, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (button/h2) | `button[data-slot=button] > h2.min-w-0` | 59,70,116,25 | [ảnh](shots/_font/17px-button-h2.png) (có trong git) |
| list:stock | chính | 1780, 1440, 768 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (stat-tile/span) (×2) | `div[data-slot=stat-tile] > span.flex > span.font-heading` | 371,207,641,32 | [ảnh](shots/_font/24px-stat-tile-span.png) (có trong git) |
| list:todos | chính | 1780, 1440, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (empty-title/div) | `div[data-slot=empty-title]` | 848,332,142,25 | [ảnh](shots/_font/17px-empty-title-div.png) (có trong git) |
| rec:item:view | Thông tin | 1780, 1440, 768, 390 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (catalog-view-defaults/p) | `p[data-slot=catalog-view-defaults]` | 307,445,1096,18 | [ảnh](shots/_font/12-5px-catalog-view-defaults-p.png) (có trong git) |
| rec:journalEntry:approved | Chi tiết | 1780, 1440d, 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-head/span) | `div[data-slot=doc-totals-head] > span.text-2xl` | 1274,150,124,24 | [ảnh](shots/_font/24px-doc-totals-head-span.png) (có trong git) |
| rec:journalEntry:approved | Chi tiết | 1780, 1440d, 1440 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-words/p) | `p[data-slot=doc-totals-words]` | 1112,189,302,45 | [ảnh](shots/_font/12-5px-doc-totals-words-p.png) (có trong git) |
| rec:journalEntry:draft | Chi tiết | 1780, 1440d, 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-head/span) | `div[data-slot=doc-totals-head] > span.text-2xl` | 1366,150,32,24 | [ảnh](shots/_font/24px-doc-totals-head-span.png) (có trong git) |
| rec:journalEntry:draft | Chi tiết | 1780, 1440d, 1440 | soạn | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-words/p) | `p[data-slot=doc-totals-words]` | 1112,189,302,45 | [ảnh](shots/_font/12-5px-doc-totals-words-p.png) (có trong git) |
| rec:paymentEntry:approved | Chi tiết | 1780, 1440d, 1440, 768, 390d, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-head/span) | `div[data-slot=doc-totals-head] > span.text-2xl` | 1296,150,102,24 | [ảnh](shots/_font/24px-doc-totals-head-span.png) (có trong git) |
| rec:paymentEntry:approved | Chi tiết | 1780, 1440d, 1440, 768, 390d, 390 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-words/p) | `p[data-slot=doc-totals-words]` | 1112,189,302,45 | [ảnh](shots/_font/12-5px-doc-totals-words-p.png) (có trong git) |
| rec:processDeferredAccounting:approved | Thông tin | 1780, 1440, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (deferred-run-bookings/h3) | `section[data-slot=deferred-run-bookings] > h3.text-base` | 653,289,750,25 | [ảnh](shots/_font/17px-deferred-run-bookings-h3.png) (có trong git) |
| rec:processDeferredAccounting:approved | Thông tin | 1780, 1440, 768, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (empty-title/div) | `div[data-slot=empty-title]` | 966,426,125,25 | [ảnh](shots/_font/17px-empty-title-div.png) (có trong git) |

### Luật 22: không cắt chữ, kích thước hàng

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 474px trong ô 434px): "Bút toán Nợ Có nhập tay: phiếu ngân hàng" | `li > a.flex > span.flex > span.text-xs` | 888,688,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 909px trong ô 434px): "Mọi bút toán đã ghi sổ trong một khoảng " | `li > a.flex > span.flex > span.text-xs` | 358,912,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 804px trong ô 434px): "Số dư đầu kỳ, số phát sinh trong kỳ và s" | `li > a.flex > span.flex > span.text-xs` | 888,912,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 635px trong ô 434px): "Khách hàng còn nợ mình bao nhiêu và đã n" | `li > a.flex > span.flex > span.text-xs` | 358,996,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 643px trong ô 434px): "Mình còn nợ nhà cung cấp bao nhiêu và đã" | `li > a.flex > span.flex > span.text-xs` | 888,996,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 672px trong ô 434px): "Khách hàng còn nợ mình bao nhiêu, hoặc m" | `li > a.flex > span.flex > span.text-xs` | 358,1044,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 793px trong ô 434px): "Hoá đơn đã duyệt của một kỳ, chia theo t" | `li > a.flex > span.flex > span.text-xs` | 358,1128,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 491px trong ô 434px): "Nhóm báo cáo của tài khoản (như tiền, ph" | `li > a.flex > span.flex > span.text-xs` | 358,1264,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 557px trong ô 434px): "Khoảng ngày mà sổ đóng với những loại ch" | `li > a.flex > span.flex > span.text-xs` | 888,1352,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 437px trong ô 434px): "Các tiền tệ của sổ sách. Bật tiền tệ nào" | `li > a.flex > span.flex > span.text-xs` | 358,1440,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 608px trong ô 434px): "Tỷ giá của một cặp tiền theo ngày. Chứng" | `li > a.flex > span.flex > span.text-xs` | 888,1440,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 1037px trong ô 434px): "Một chiều ngoài tài khoản và trung tâm c" | `li > a.flex > span.flex > span.text-xs` | 358,1576,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 641px trong ô 434px): "Giới hạn giá trị của một chiều theo tài " | `li > a.flex > span.flex > span.text-xs` | 888,1576,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 443px trong ô 434px): "Mỗi nhóm có các tài khoản của nhóm và sổ" | `li > a.flex > span.flex > span.text-xs` | 358,1712,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 604px trong ô 434px): "Tài khoản ngân hàng của công ty, nối với" | `li > a.flex > span.flex > span.text-xs` | 888,1984,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 458px trong ô 434px): "Tiền mặt, chuyển khoản hay hình thức khá" | `li > a.flex > span.flex > span.text-xs` | 358,2128,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 495px trong ô 434px): "Thuế suất riêng của mặt hàng hoặc nhóm h" | `li > a.flex > span.flex > span.text-xs` | 358,2264,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 860px trong ô 434px): "Nhóm để phân loại khách hàng và nhà cung" | `li > a.flex > span.flex > span.text-xs` | 888,2264,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 1233px trong ô 434px): "Điều kiện để hoá đơn tự chọn mẫu thuế và" | `li > a.flex > span.flex > span.text-xs` | 358,2312,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 601px trong ô 434px): "Bộ dòng tài khoản dựng sẵn cho các bút t" | `li > a.flex > span.flex > span.text-xs` | 358,2584,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 508px trong ô 434px): "Các dòng và công thức làm nên một báo cá" | `li > a.flex > span.flex > span.text-xs` | 888,2584,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1780, 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 456px trong ô 434px): "Giá và chu kỳ thanh toán của một gói dịc" | `li > a.flex > span.flex > span.text-xs` | 358,2632,434,16 | [ảnh](shots/list-accounting/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting | chính | 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 425px trong ô 284px): "Nhập hoá đơn của nhà cung cấp, duyệt (gh" | `li > a.flex > span.flex > span.text-xs` | 738,640,284,16 |  |
| list:accounting | chính | 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 435px trong ô 284px): "Gán một khoản thanh toán hoặc tiền trả t" | `li > a.flex > span.flex > span.text-xs` | 358,776,284,16 |  |
| list:accounting | chính | 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 367px trong ô 284px): "Nhập số khách hàng và nhà cung cấp còn n" | `li > a.flex > span.flex > span.text-xs` | 738,776,284,16 |  |
| list:accounting | chính | 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 383px trong ô 284px): "Hệ thống tài khoản của công ty, theo cây" | `li > a.flex > span.flex > span.text-xs` | 358,1216,284,16 |  |
| list:accounting | chính | 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 339px trong ô 284px): "Nơi ghi nhận chi phí và doanh thu để xem" | `li > a.flex > span.flex > span.text-xs` | 738,1216,284,16 |  |
| list:accounting | chính | 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 429px trong ô 284px): "Kỳ kế toán một năm của công ty; năm kế t" | `li > a.flex > span.flex > span.text-xs` | 358,1352,284,16 |  |
| list:accounting | chính | 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 297px trong ô 284px): "Tên các sổ ghi bút toán riêng, để báo cá" | `li > a.flex > span.flex > span.text-xs` | 358,1488,284,16 |  |
| list:accounting | chính | 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 317px trong ô 284px): "Dự án để gắn vào chứng từ và xem lãi lỗ " | `li > a.flex > span.flex > span.text-xs` | 358,1624,284,16 |  |
| list:accounting | chính | 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 349px trong ô 284px): "Hệ số của từng ca làm việc, dùng khi khấ" | `li > a.flex > span.flex > span.text-xs` | 358,1760,284,16 |  |
| list:accounting | chính | 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 380px trong ô 284px): "Gộp nhiều điều khoản thành một lịch trả;" | `li > a.flex > span.flex > span.text-xs` | 358,1848,284,16 |  |
| list:accounting | chính | 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 398px trong ô 284px): "Một đợt trả tiền của hoá đơn: tỷ lệ, các" | `li > a.flex > span.flex > span.text-xs` | 738,1848,284,16 |  |
| list:accounting | chính | 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 369px trong ô 284px): "Ngân hàng mà công ty, khách hàng và nhà " | `li > a.flex > span.flex > span.text-xs` | 358,1984,284,16 |  |
| list:accounting | chính | 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 418px trong ô 284px): "Phân loại tài khoản ngân hàng theo tính " | `li > a.flex > span.flex > span.text-xs` | 358,2032,284,16 |  |
| list:accounting | chính | 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 336px trong ô 284px): "Chia nhỏ một loại tài khoản ngân hàng th" | `li > a.flex > span.flex > span.text-xs` | 738,2032,284,16 |  |
| list:accounting | chính | 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 408px trong ô 284px): "Số dư cuối kỳ ghi trên sao kê của từng t" | `li > a.flex > span.flex > span.text-xs` | 358,2080,284,16 |  |
| list:accounting | chính | 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 391px trong ô 284px): "Luật tự khớp giao dịch ngân hàng với tài" | `li > a.flex > span.flex > span.text-xs` | 738,2080,284,16 |  |
| list:accounting | chính | 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 362px trong ô 284px): "Các dòng thuế và phí áp lên hoá đơn bán," | `li > a.flex > span.flex > span.text-xs` | 358,2216,284,16 |  |
| list:accounting | chính | 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 408px trong ô 284px): "Các dòng thuế và phí áp lên hoá đơn mua," | `li > a.flex > span.flex > span.text-xs` | 738,2216,284,16 |  |
| list:accounting | chính | 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 341px trong ô 284px): "Phần đầu và cuối trang in trên hoá đơn: " | `li > a.flex > span.flex > span.text-xs` | 738,2400,284,16 |  |
| list:accounting | chính | 1440, 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 369px trong ô 284px): "Các ngôn ngữ dùng cho khách hàng, nhà cu" | `li > a.flex > span.flex > span.text-xs` | 738,2448,284,16 |  |
| list:accounting | chính | 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 274px trong ô 233px): "Lập, duyệt (ghi sổ) và theo dõi tiền khá" | `li > a.flex > span.flex > span.text-xs` | 133,744,233,16 | [ảnh](shots/list-accounting/view-ch-nh-768-light-clip.png) (có trong git) |
| list:accounting | chính | 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 277px trong ô 233px): "Phiếu thu, phiếu chi tiền và việc gán và" | `li > a.flex > span.flex > span.text-xs` | 133,792,233,16 | [ảnh](shots/list-accounting/view-ch-nh-768-light-clip.png) (có trong git) |
| list:accounting | chính | 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 268px trong ô 233px): "Nơi đặt tài sản, xếp thành cây: nhà, tần" | `li > a.flex > span.flex > span.text-xs` | 462,1828,233,16 | [ảnh](shots/list-accounting/view-ch-nh-768-light-clip.png) (có trong git) |
| list:accounting | chính | 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 237px trong ô 233px): "Phí, lãi suất và lời thư cho mỗi lần nhắ" | `li > a.flex > span.flex > span.text-xs` | 133,2012,233,16 | [ảnh](shots/list-accounting/view-ch-nh-768-light-clip.png) (có trong git) |
| list:accounting | chính | 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 279px trong ô 233px): "Điều khoản mẫu, được điền vào hoá đơn kh" | `li > a.flex > span.flex > span.text-xs` | 133,2516,233,16 | [ảnh](shots/list-accounting/view-ch-nh-768-light-clip.png) (có trong git) |
| list:accounting | chính | 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 284px trong ô 233px): "Tiêu đề in trên chứng từ thay cho tiêu đ" | `li > a.flex > span.flex > span.text-xs` | 133,2564,233,16 | [ảnh](shots/list-accounting/view-ch-nh-768-light-clip.png) (có trong git) |
| list:accounting | chính | 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 284px trong ô 233px): "Các quốc gia của địa chỉ, nhà cung cấp v" | `li > a.flex > span.flex > span.text-xs` | 133,2612,233,16 | [ảnh](shots/list-accounting/view-ch-nh-768-light-clip.png) (có trong git) |
| list:accounting-bank-accounts | chính | 768 | xem | "…" không có tooltip hiện đủ chữ (cao 72px trong ô 48px): "Tài khoản VND thanh toán - Techcombank T" | `a[data-slot=record-link]` | 144,436,141,48 | [ảnh](shots/list-accounting-bank-accounts/view-ch-nh-768-light-clip.png) (chỉ trên đĩa) |
| list:accounting-payment-entries | chính | 768 | xem | "…" không có tooltip hiện đủ chữ (cao 72px trong ô 48px): "Công ty TNHH Thương mại Tổng hợp Đại Phá" | `td[data-slot=table-cell] > span.line-clamp-2` | 457,668,140,48 | [ảnh](shots/list-accounting-payment-entries/view-ch-nh-768-light-clip.png) (chỉ trên đĩa) |
| list:accounting-payment-entries | chính | 768 | xem | "…" không có tooltip hiện đủ chữ (cao 72px trong ô 48px): "Công ty TNHH Thương mại và Dịch vụ Hoàng" | `td[data-slot=table-cell] > span.line-clamp-2` | 457,804,140,48 | [ảnh](shots/list-accounting-payment-entries/view-ch-nh-768-light-clip.png) (chỉ trên đĩa) |
| list:accounting-reports-cash-flow | chính | 1440 | xem | Hàng thấp nhất của bảng cao 36px mà không có chữ xuống dòng, luật 32px | `tr[data-slot=table-row]` | 315,707,1086,36 | [ảnh](shots/list-accounting-reports-cash-flow/view-ch-nh-1440-light-rowsize.png) (chỉ trên đĩa) |
| list:accounting-reports-general-ledger | chính | 1780 | xem | Tên ở cột tên của bảng bị cắt, phải xuống dòng hoặc đủ chỗ (cao 72px trong ô 48px): "Hoá đơn mua mẫu 02: trả ngay bằng tiền m" (×4) | `span[data-slot=cut-text]` | 566,526,249,48 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-1780-light-clip.png) (chỉ trên đĩa) |
| list:accounting-reports-general-ledger | chính | 1780 | xem | Tên ở cột tên của bảng bị cắt, phải xuống dòng hoặc đủ chỗ (cao 72px trong ô 48px): "Phiếu chi mẫu 01: trả một phần hoá đơn m" | `span[data-slot=cut-text]` | 566,1174,249,48 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-1780-light-clip.png) (chỉ trên đĩa) |
| list:accounting-reports-general-ledger | chính | 768 | xem | Tên ở cột tên của bảng bị cắt, phải xuống dòng hoặc đủ chỗ (cao 72px trong ô 48px): "Thuế GTGT được khấu trừ của hàng hóa, dị" | `span[data-slot=cut-text]` | 287,1138,138,48 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-768-light-clip.png) (chỉ trên đĩa) |
| list:accounting-reports-party-ledger | chính | 1440 | xem | Tên ở cột tên của bảng bị cắt, phải xuống dòng hoặc đủ chỗ (cao 96px trong ô 48px): "Amount VND 800000 received from [e2e] Kh" (×8) | `span[data-slot=cut-text]` | 466,1386,316,48 | [ảnh](shots/list-accounting-reports-party-ledger/view-ch-nh-1440-light-clip.png) (chỉ trên đĩa) |
| list:accounting-reports-tt99-b01 | chính | 1440 | xem | Hàng tiêu đề cao 45px, luật 30px cho 1 dòng (30px cho một dòng) | `tr[data-slot=table-row]` | 315,283,1086,45 | [ảnh](shots/list-accounting-reports-tt99-b01/view-ch-nh-1440-light-rowsize.png) (chỉ trên đĩa) |
| list:accounting-reports-tt99-b02 | chính | 1440 | xem | Hàng tiêu đề cao 45px, luật 30px cho 1 dòng (30px cho một dòng) | `tr[data-slot=table-row]` | 315,283,1092,45 | [ảnh](shots/list-accounting-reports-tt99-b02/view-ch-nh-1440-light-rowsize.png) (chỉ trên đĩa) |
| list:accounting-reports-tt99-b03 | chính | 1440 | xem | Hàng tiêu đề cao 45px, luật 30px cho 1 dòng (30px cho một dòng) | `tr[data-slot=table-row]` | 315,287,1092,45 | [ảnh](shots/list-accounting-reports-tt99-b03/view-ch-nh-1440-light-rowsize.png) (chỉ trên đĩa) |
| list:inbox | chính | 390 | xem | "…" không có tooltip hiện đủ chữ (rộng 343px trong ô 248px): "Bạn đọc được tin này nghĩa là kênh Hộp t" | `a[data-slot=row-link] > span.flex > span.max-w-full` | 72,338,248,19 | [ảnh](shots/list-inbox/view-ch-nh-390-light-clip.png) (chỉ trên đĩa) |
| list:purchasing | chính | 1780, 1440, 390 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 320px trong ô 308px): "Công ty TNHH In ấn và Quảng cáo Màu Sắc " | `li > a.flex > span.flex > span.truncate` | 1432,406,308,20 | [ảnh](shots/list-purchasing/view-ch-nh-1780-light-clip.png) (chỉ trên đĩa) |
| list:purchasing | chính | 1780, 1440, 390 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 363px trong ô 308px): "Công ty TNHH Dịch vụ Vệ sinh Công nghiệp" | `li > a.flex > span.flex > span.truncate` | 1432,502,308,20 | [ảnh](shots/list-purchasing/view-ch-nh-1780-light-clip.png) (chỉ trên đĩa) |
| list:purchasing | chính | 1780, 1440, 390 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 417px trong ô 308px): "Công ty TNHH Tư vấn Giải pháp Quản trị D" | `li > a.flex > span.flex > span.truncate` | 1432,550,308,20 | [ảnh](shots/list-purchasing/view-ch-nh-1780-light-clip.png) (chỉ trên đĩa) |
| list:purchasing | chính | 1780, 1440, 390 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 415px trong ô 308px): "Công ty TNHH Dịch vụ Bảo trì và Sửa chữa" | `li > a.flex > span.flex > span.truncate` | 1432,598,308,20 | [ảnh](shots/list-purchasing/view-ch-nh-1780-light-clip.png) (chỉ trên đĩa) |
| list:purchasing-purchase-invoices | chính | 768 | xem | "…" không có tooltip hiện đủ chữ (cao 72px trong ô 48px): "[e2e] dm2 1024-mouse-dark 76331 ncc" (×3) | `td[data-slot=table-cell] > span.line-clamp-2` | 426,316,140,48 | [ảnh](shots/list-purchasing-purchase-invoices/view-ch-nh-768-light-clip.png) (chỉ trên đĩa) |
| list:purchasing-purchase-invoices | chính | 768 | xem | "…" không có tooltip hiện đủ chữ (cao 72px trong ô 48px): "Công ty TNHH Phân phối Công nghệ Sao Việ" (×2) | `td[data-slot=table-cell] > span.line-clamp-2` | 426,520,140,48 | [ảnh](shots/list-purchasing-purchase-invoices/view-ch-nh-768-light-clip.png) (chỉ trên đĩa) |
| list:purchasing-purchase-invoices | chính | 768 | xem | "…" không có tooltip hiện đủ chữ (cao 72px trong ô 48px): "Công ty Cổ phần Thiết bị Tin học Viễn Đô" | `td[data-slot=table-cell] > span.line-clamp-2` | 426,656,140,48 | [ảnh](shots/list-purchasing-purchase-invoices/view-ch-nh-768-light-clip.png) (chỉ trên đĩa) |
| list:purchasing-suppliers | chính | 1780, 1440, 768 | xem | "…" không có tooltip hiện đủ chữ (cao 72px trong ô 48px): "Công ty TNHH Samsung Electronics Việt Na" | `a[data-slot=record-link]` | 365,741,202,48 | [ảnh](shots/list-purchasing-suppliers/view-ch-nh-1780-light-clip.png) (chỉ trên đĩa) |
| list:settings-accounting-company | chính | 390 | xem | "…" không có tooltip hiện đủ chữ (rộng 315px trong ô 276px): "Ngày cũ nhất của hoá đơn hoặc khoản trả " | `span[data-slot=select-value]` | 44,5207,276,20 | [ảnh](shots/list-settings-accounting-company/view-ch-nh-390-light-clip.png) (chỉ trên đĩa) |
| list:settings-capabilities | chính | 1780, 1440, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Đưa trợ lý AI vào công việc nghiệp vụ để" | `li > a.flex > span.flex > span.line-clamp-1` | 391,311,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Cho phép các hệ thống bên ngoài đã được " | `li > a.flex > span.flex > span.line-clamp-1` | 391,388,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Cho người dùng đăng nhập bằng danh tính " | `li > a.flex > span.flex > span.line-clamp-1` | 391,465,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Kiểm soát trang, thao tác và dữ liệu mà " | `li > a.flex > span.flex > span.line-clamp-1` | 391,542,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Thu hẹp thêm quyền truy cập dữ liệu của " | `li > a.flex > span.flex > span.line-clamp-1` | 391,619,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 48px trong ô 16px): "Điều phối các thao tác diễn ra cùng lúc " | `li > a.flex > span.flex > span.line-clamp-1` | 391,696,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Duyệt các kết nối cơ sở dữ liệu, collect" | `li > a.flex > span.flex > span.line-clamp-1` | 391,773,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Đính kèm tệp vào bản ghi nghiệp vụ với c" | `li > a.flex > span.flex > span.line-clamp-1` | 391,850,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 48px trong ô 16px): "Khám phá các tính năng sẵn có, tình huốn" | `li > a.flex > span.flex > span.line-clamp-1` | 391,927,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Cho người dùng chuyển ngôn ngữ ứng dụng " | `li > a.flex > span.flex > span.line-clamp-1` | 391,1004,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Sắp xếp tri thức để các nhóm tìm và dùng" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1081,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Kết nối tài khoản email, gửi, nhận và đồ" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1158,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Thông báo cho đúng người khi sự kiện ngh" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1235,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Gom thông báo cá nhân vào trong ứng dụng" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1312,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Gửi thông báo nghiệp vụ qua email, Feish" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1389,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Gửi thông báo tới trình duyệt và điện th" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1466,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Chạy công việc định kỳ vào thời điểm chỉ" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1543,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Cung cấp cho Agent hướng dẫn xây dựng tà" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1620,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Quản lý thành viên ứng dụng, trạng thái " | `li > a.flex > span.flex > span.line-clamp-1` | 391,1697,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Kết nối cơ sở dữ liệu và xem các kết nối" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1774,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Dùng chung khoá giữa các tiến trình máy " | `li > a.flex > span.flex > span.line-clamp-1` | 391,1851,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 48px trong ô 16px): "Chia việc nền và lịch chạy định kỳ cho m" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1928,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 48px trong ô 16px): "Giữ việc chờ gửi như thông báo và email " | `li > a.flex > span.flex > span.line-clamp-1` | 391,2005,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 48px trong ô 16px): "Truyền cập nhật trực tiếp qua Redis, để " | `li > a.flex > span.flex > span.line-clamp-1` | 391,2082,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Chạy công việc dài ở chế độ nền trong kh" | `li > a.flex > span.flex > span.line-clamp-1` | 391,2159,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 48px trong ô 16px): "Định nghĩa trạng thái bản ghi nghiệp vụ," | `li > a.flex > span.flex > span.line-clamp-1` | 391,2236,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Xử lý các đợt công việc dồn dập qua queu" | `li > a.flex > span.flex > span.line-clamp-1` | 391,2313,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Giữ trang luôn mới khi thông tin nghiệp " | `li > a.flex > span.flex > span.line-clamp-1` | 93,2551,262,16 |  |
| list:settings-database-explorer | chính | 1780, 1440 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 261px trong ô 233px): "authorizationPermissionSetAssignments" | `li > a.flex > span.flex > span.truncate` | 363,2206,233,20 | [ảnh](shots/list-settings-database-explorer/view-ch-nh-1780-light-clip.png) (chỉ trên đĩa) |
| list:settings-database-explorer | chính | 1780, 1440 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 266px trong ô 233px): "authorizationRestrictionRuleAssignments" | `li > a.flex > span.flex > span.truncate` | 363,2282,233,20 | [ảnh](shots/list-settings-database-explorer/view-ch-nh-1780-light-clip.png) (chỉ trên đĩa) |
| list:settings-database-explorer | chính | 1780, 1440 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 255px trong ô 233px): "bankStatementImportLogColumnMaps" | `li > a.flex > span.flex > span.truncate` | 363,2738,233,20 | [ảnh](shots/list-settings-database-explorer/view-ch-nh-1780-light-clip.png) (chỉ trên đĩa) |
| list:settings-database-explorer | chính | 1780, 1440, 390 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 296px trong ô 233px): "processPaymentReconciliationLogAllocatio" | `li > a.flex > span.flex > span.truncate` | 363,7184,233,20 | [ảnh](shots/list-settings-database-explorer/view-ch-nh-1780-light-clip.png) (chỉ trên đĩa) |
| list:settings-database-explorer | chính | 1780, 1440 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 240px trong ô 233px): "processPeriodClosingVoucherDetails" | `li > a.flex > span.flex > span.truncate` | 363,7298,233,20 | [ảnh](shots/list-settings-database-explorer/view-ch-nh-1780-light-clip.png) (chỉ trên đĩa) |
| list:settings-database-explorer | chính | 1780, 1440 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 235px trong ô 233px): "purchaseInvoiceItemWiseTaxDetails" | `li > a.flex > span.flex > span.truncate` | 363,7488,233,20 | [ảnh](shots/list-settings-database-explorer/view-ch-nh-1780-light-clip.png) (chỉ trên đĩa) |
| list:settings-database-explorer | chính | 1780, 1440 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 248px trong ô 233px): "purchaseTaxesAndChargesTemplates" | `li > a.flex > span.flex > span.truncate` | 363,7716,233,20 | [ảnh](shots/list-settings-database-explorer/view-ch-nh-1780-light-clip.png) (chỉ trên đĩa) |
| list:settings-notifications-types | chính | 1780, 1440 | xem | Hàng thấp nhất của bảng cao 40px mà không có chữ xuống dòng, luật 32px | `tr[data-slot=table-row]` | 314,296,1428,40 | [ảnh](shots/list-settings-notifications-types/view-ch-nh-1780-light-rowsize.png) (chỉ trên đĩa) |
| list:settings-notifications-types | chính | 1780, 1440 | xem | Hàng tiêu đề cao 38px, luật 30px cho 1 dòng (30px cho một dòng) | `tr[data-slot=table-row]` | 314,258,1428,38 | [ảnh](shots/list-settings-notifications-types/view-ch-nh-1780-light-rowsize.png) (chỉ trên đĩa) |
| list:settings-notifications-types | chính | 768 | xem | Hàng thấp nhất của bảng cao 40px, luật 44px | `tr[data-slot=table-row]` | 89,352,641,40 | [ảnh](shots/list-settings-notifications-types/view-ch-nh-768-light-rowsize.png) (chỉ trên đĩa) |
| list:settings-organization | chính | 1780, 1440d, 1440 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 178px trong ô 161px): "Phòng Hành chính Nhân sự" | `div[data-slot=org-tree-row] > span.min-w-0` | 346,362,161,20 | [ảnh](shots/list-settings-organization/view-ch-nh-1440-dark-clip.png) (chỉ trên đĩa) |
| list:settings-organization | chính | 1780, 1440d, 1440 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 180px trong ô 161px): "Phòng Công nghệ thông tin" | `div[data-slot=org-tree-row] > span.min-w-0` | 346,394,161,20 | [ảnh](shots/list-settings-organization/view-ch-nh-1440-dark-clip.png) (chỉ trên đĩa) |
| list:settings-organization | chính | 1780, 1440d, 1440 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 181px trong ô 149px): "Phòng Kinh doanh Đà Nẵng" | `div[data-slot=org-tree-row] > span.min-w-0` | 358,458,149,20 | [ảnh](shots/list-settings-organization/view-ch-nh-1440-dark-clip.png) (chỉ trên đĩa) |
| list:settings-organization | chính | 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 125px trong ô 121px): "Nguyễn Văn Hùng" | `button[data-slot=record-link]` | 197,318,121,20 | [ảnh](shots/list-settings-organization/view-ch-nh-768-light-clip.png) (chỉ trên đĩa) |
| list:settings-organization | chính | 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 85px trong ô 81px): "Trần Thị Mai" | `button[data-slot=record-link]` | 189,366,81,20 | [ảnh](shots/list-settings-organization/view-ch-nh-768-light-clip.png) (chỉ trên đĩa) |
| list:settings-organization | chính | 768 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 101px trong ô 97px): "Lê Quang Vinh" | `button[data-slot=record-link]` | 189,396,97,20 | [ảnh](shots/list-settings-organization/view-ch-nh-768-light-clip.png) (chỉ trên đĩa) |
| rec:dunning:draft | Thông tin | 1780, 1440, 390 | soạn | "…" không có tooltip hiện đủ chữ (rộng 138px trong ô 132px): "VND, Đồng Việt Nam" | `span[data-slot=select-value]` | 1234,215,132,20 | [ảnh](shots/rec-dunning-draft/edit-th-ng-tin-1780-light-clip.png) (chỉ trên đĩa) |
| rec:priceList:edit | Thông tin | 390 | soạn | "…" không có tooltip hiện đủ chữ (cao 62px trong ô 44px): "Laptop Dell Inspiron 15 3520 i5-1235U 8G" | `li[data-slot=price-line] > div.grid > button.min-h-11` | 17,462,162,44 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-390-light-clip.png) (chỉ trên đĩa) |
| rec:priceList:edit | Thông tin | 390 | soạn | "…" không có tooltip hiện đủ chữ (cao 62px trong ô 44px): "Laptop Lenovo IdeaPad Slim 3 15IAH8 i5-1" | `li[data-slot=price-line] > div.grid > button.min-h-11` | 17,515,162,44 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-390-light-clip.png) (chỉ trên đĩa) |
| rec:priceList:edit | Thông tin | 390 | soạn | "…" không có tooltip hiện đủ chữ (cao 62px trong ô 44px): "Máy tính để bàn HP ProDesk 400 G9 Mini T" | `li[data-slot=price-line] > div.grid > button.min-h-11` | 17,568,162,44 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-390-light-clip.png) (chỉ trên đĩa) |
| rec:priceList:edit | Thông tin | 390 | soạn | "…" không có tooltip hiện đủ chữ (cao 62px trong ô 44px): "Máy tính All-in-One Asus V440VAK 23.8 in" | `li[data-slot=price-line] > div.grid > button.min-h-11` | 17,621,162,44 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-390-light-clip.png) (chỉ trên đĩa) |
| rec:priceList:edit | Thông tin | 390 | soạn | "…" không có tooltip hiện đủ chữ (cao 62px trong ô 44px): "Bộ nhớ RAM Kingston Fury Beast 16GB DDR4" | `li[data-slot=price-line] > div.grid > button.min-h-11` | 17,727,162,44 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-390-light-clip.png) (chỉ trên đĩa) |

### Luật 24: không thẻ gập ở thân, trường bắt buộc không bị gập

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:account:edit | Thông tin | 1440, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 441,369,654,137 | [ảnh](shots/rec-account-edit/edit-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:account:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 | [ảnh](shots/rec-account-view/view-th-ng-tin-390-light-folds.png) (chỉ trên đĩa) |
| rec:account:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 |  |
| rec:account:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 |  |
| rec:account:view | Nhật ký1 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 |  |
| rec:accountCategory:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,189,622,94 | [ảnh](shots/rec-accountcategory-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:accountCategory:view | Nhật ký0 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,189,622,94 |  |
| rec:accountingDimension:view | Nhật ký20 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=collapsible]` | 441,185,648,24 | [ảnh](shots/rec-accountingdimension-view/view-nh-t-k-20-1440-light-folds.png) (chỉ trên đĩa) |
| rec:accountingDimension:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 | [ảnh](shots/rec-accountingdimension-view/view-th-ng-tin-390-light-folds.png) (chỉ trên đĩa) |
| rec:accountingDimension:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:accountingDimension:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:accountingDimension:view | Nhật ký20 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,350,206 |  |
| rec:accountingPeriod:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,350,206 | [ảnh](shots/rec-accountingperiod-view/view-th-ng-tin-390-light-folds.png) (chỉ trên đĩa) |
| rec:accountingPeriod:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:accountingPeriod:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:accountingPeriod:view | Nhật ký1 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:assetCategory:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,350,206 | [ảnh](shots/rec-assetcategory-view/view-th-ng-tin-390-light-folds.png) (chỉ trên đĩa) |
| rec:assetCategory:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:assetCategory:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:assetCategory:view | Nhật ký1 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:assetShiftFactor:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,160 | [ảnh](shots/rec-assetshiftfactor-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:assetShiftFactor:view | Nhật ký1 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,160 |  |
| rec:bank:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,160 | [ảnh](shots/rec-bank-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:bank:view | Nhật ký1 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,160 |  |
| rec:bankAccount:edit | Thông tin | 1780, 1440, 768, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 781,489,654,137 | [ảnh](shots/rec-bankaccount-edit/edit-th-ng-tin-1780-light-folds.png) (chỉ trên đĩa) |
| rec:bankAccount:view | Thông tin | 1780, 1440, 768, 390 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 781,305,654,74 | [ảnh](shots/rec-bankaccount-view/view-th-ng-tin-1780-light-folds.png) (chỉ trên đĩa) |
| rec:bankAccount:view | Thông tin | 768, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 257,211,494,206 | [ảnh](shots/rec-bankaccount-view/view-th-ng-tin-768-light-folds.png) (chỉ trên đĩa) |
| rec:bankAccount:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:bankAccount:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:bankAccount:view | Nhật ký2 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:bankAccountBalance:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 | [ảnh](shots/rec-bankaccountbalance-view/view-th-ng-tin-390-light-folds.png) (chỉ trên đĩa) |
| rec:bankAccountBalance:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 |  |
| rec:bankAccountBalance:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 |  |
| rec:bankAccountBalance:view | Nhật ký1 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 |  |
| rec:bankAccountSubtype:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,163,622,160 | [ảnh](shots/rec-bankaccountsubtype-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:bankAccountSubtype:view | Nhật ký1 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,163,622,160 |  |
| rec:bankAccountType:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,163,622,160 | [ảnh](shots/rec-bankaccounttype-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:bankAccountType:view | Nhật ký1 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,163,622,160 |  |
| rec:costCenter:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,160 | [ảnh](shots/rec-costcenter-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:costCenter:view | Nhật ký0 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,160 |  |
| rec:currency:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,94 | [ảnh](shots/rec-currency-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:currency:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 793,367,622,74 | [ảnh](shots/rec-currency-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:currency:view | Nhật ký0 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,94 |  |
| rec:currencyExchange:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,160 | [ảnh](shots/rec-currencyexchange-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:currencyExchange:view | Nhật ký1 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,163,622,160 |  |
| rec:customer:edit | Thông tin | 1780, 1440d, 1440, 768, 390d, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 307,63,782,283 | [ảnh](shots/rec-customer-edit/edit-th-ng-tin-1440-dark-folds.png) (có trong git) |
| rec:customer:view | Thông tin | 768, 390d, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,350 | [ảnh](shots/rec-customer-view/view-th-ng-tin-390-dark-folds.png) (chỉ trên đĩa) |
| rec:customer:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,350 |  |
| rec:customer:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,350 |  |
| rec:customer:view | Nhật ký1 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,350 |  |
| rec:customerGroup:edit | Thông tin | 1440, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 793,347,622,169 | [ảnh](shots/rec-customergroup-edit/edit-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:customerGroup:edit | Nhật ký9 | 1440, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=collapsible]` | 793,225,622,24 |  |
| rec:customerGroup:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,194 | [ảnh](shots/rec-customergroup-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:customerGroup:view | Nhật ký9 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,194 |  |
| rec:customerGroup:view | Nhật ký9 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=collapsible]` | 793,443,622,24 |  |
| rec:dunning:draft | Thông tin | 1780, 1440, 768, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 653,477,744,273 | [ảnh](shots/rec-dunning-draft/edit-th-ng-tin-1780-light-folds.png) (chỉ trên đĩa) |
| rec:dunningType:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 | [ảnh](shots/rec-dunningtype-view/view-th-ng-tin-390-light-folds.png) (chỉ trên đĩa) |
| rec:dunningType:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 |  |
| rec:dunningType:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 |  |
| rec:dunningType:view | Nhật ký1 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 |  |
| rec:financeBook:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,160 | [ảnh](shots/rec-financebook-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:financeBook:view | Nhật ký1 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,160 |  |
| rec:financialReportTemplate:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,237,350,140 | [ảnh](shots/rec-financialreporttemplate-view/view-th-ng-tin-390-light-folds.png) (chỉ trên đĩa) |
| rec:financialReportTemplate:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,237,356,140 |  |
| rec:financialReportTemplate:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,237,356,140 |  |
| rec:financialReportTemplate:view | Nhật ký0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,237,356,140 |  |
| rec:fiscalYear:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,94 | [ảnh](shots/rec-fiscalyear-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:fiscalYear:view | Nhật ký0 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,94 |  |
| rec:industryType:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,163,622,94 | [ảnh](shots/rec-industrytype-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:industryType:view | Nhật ký0 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,163,622,94 |  |
| rec:item:edit | Thông tin | 1780, 1440, 768, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 307,119,1090,111 | [ảnh](shots/rec-item-edit/edit-th-ng-tin-1780-light-folds.png) (có trong git) |
| rec:item:edit | Thông tin | 1780, 1440, 768, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "[e2e] TSCĐ UB20-2 7mdw nhóm" [vị trí 2: div[data-slot=doc-fold]] | `button[data-slot=catalog-picker]` | 592,330,520,32 | [ảnh](shots/rec-item-edit/edit-th-ng-tin-1780-light-requiredinfold.png) (có trong git) |
| rec:item:edit | Tệp đính kèm0 | 1440, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "[e2e] TSCĐ UB20-2 7mdw nhóm" [vị trí 2: div[data-slot=doc-fold]] | `button[data-slot=catalog-picker]` | 0,0,0,0 |  |
| rec:item:edit | Bình luận0 | 1440, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "[e2e] TSCĐ UB20-2 7mdw nhóm" [vị trí 2: div[data-slot=doc-fold]] | `button[data-slot=catalog-picker]` | 0,0,0,0 |  |
| rec:item:edit | Nhật ký1 | 1440, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "[e2e] TSCĐ UB20-2 7mdw nhóm" [vị trí 2: div[data-slot=doc-fold]] | `button[data-slot=catalog-picker]` | 0,0,0,0 |  |
| rec:item:view | Thông tin | 1780, 1440, 768, 390 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 307,305,1096,158 | [ảnh](shots/rec-item-view/view-th-ng-tin-1780-light-folds.png) (chỉ trên đĩa) |
| rec:item:view | Thông tin | 768, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 82,167,661,308 | [ảnh](shots/rec-item-view/view-th-ng-tin-768-light-folds.png) (chỉ trên đĩa) |
| rec:item:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,308 |  |
| rec:item:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,308 |  |
| rec:item:view | Nhật ký1 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,308 |  |
| rec:itemGroup:edit | Thông tin | 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 17,-164,350,865 | [ảnh](shots/rec-itemgroup-edit/edit-th-ng-tin-390-light-folds.png) (chỉ trên đĩa) |
| rec:itemGroup:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,194 | [ảnh](shots/rec-itemgroup-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:itemGroup:view | Nhật ký1 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,194 |  |
| rec:itemTaxTemplate:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,350,206 | [ảnh](shots/rec-itemtaxtemplate-view/view-th-ng-tin-390-light-folds.png) (chỉ trên đĩa) |
| rec:itemTaxTemplate:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:itemTaxTemplate:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:itemTaxTemplate:view | Nhật ký0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:journalEntry:approved | Chi tiết | 1780, 1440d, 1440, 768, 390d, 390 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 307,531,756,116 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-dark-folds.png) (có trong git) |
| rec:journalEntry:approved | Nhật ký8 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=collapsible]` | 307,287,1108,24 |  |
| rec:journalEntry:draft | Chi tiết | 1780, 1440d, 1440, 768, 390d, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 307,588,750,493 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-dark-folds.png) (có trong git) |
| rec:journalEntryTemplate:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 | [ảnh](shots/rec-journalentrytemplate-view/view-th-ng-tin-390-light-folds.png) (chỉ trên đĩa) |
| rec:journalEntryTemplate:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:journalEntryTemplate:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:journalEntryTemplate:view | Nhật ký1 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:language:edit | Thông tin | 1440, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 793,369,622,207 | [ảnh](shots/rec-language-edit/edit-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:language:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,160 | [ảnh](shots/rec-language-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:language:view | Nhật ký1 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,160 |  |
| rec:letterHead:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,350,206 | [ảnh](shots/rec-letterhead-view/view-th-ng-tin-390-light-folds.png) (chỉ trên đĩa) |
| rec:letterHead:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 |  |
| rec:letterHead:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 |  |
| rec:letterHead:view | Nhật ký1 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 |  |
| rec:location:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,160 | [ảnh](shots/rec-location-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:location:view | Nhật ký1 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,160 |  |
| rec:maintenanceTeam:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 | [ảnh](shots/rec-maintenanceteam-view/view-th-ng-tin-390-light-folds.png) (chỉ trên đĩa) |
| rec:maintenanceTeam:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:maintenanceTeam:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:maintenanceTeam:view | Nhật ký1 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:marketSegment:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,94 | [ảnh](shots/rec-marketsegment-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:marketSegment:view | Nhật ký0 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,94 |  |
| rec:modeOfPayment:edit | Thông tin | 1440, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 793,277,622,155 | [ảnh](shots/rec-modeofpayment-edit/edit-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:modeOfPayment:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,160 | [ảnh](shots/rec-modeofpayment-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:modeOfPayment:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 793,433,622,74 | [ảnh](shots/rec-modeofpayment-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:modeOfPayment:view | Nhật ký2 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,160 |  |
| rec:paymentEntry:approved | Chi tiết | 1780, 1440d, 1440, 768, 390d, 390 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 307,518,756,66 | [ảnh](shots/rec-paymententry-approved/view-chi-ti-t-1440-dark-folds.png) (có trong git) |
| rec:paymentTerm:edit | Thông tin | 1440, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 441,443,654,267 | [ảnh](shots/rec-paymentterm-edit/edit-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:paymentTerm:edit | Thông tin | 1440, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "ngày" [vị trí 2: div[data-slot=doc-fold]] | `input[data-slot=input-group-control]` | 777,661,100,32 | [ảnh](shots/rec-paymentterm-edit/edit-th-ng-tin-1440-light-requiredinfold.png) (chỉ trên đĩa) |
| rec:paymentTerm:edit | Tệp đính kèm0 | 1440, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "ngày" [vị trí 2: div[data-slot=doc-fold]] | `input[data-slot=input-group-control]` | 0,0,0,0 |  |
| rec:paymentTerm:edit | Bình luận0 | 1440, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "ngày" [vị trí 2: div[data-slot=doc-fold]] | `input[data-slot=input-group-control]` | 0,0,0,0 |  |
| rec:paymentTerm:edit | Nhật ký1 | 1440, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "ngày" [vị trí 2: div[data-slot=doc-fold]] | `input[data-slot=input-group-control]` | 0,0,0,0 |  |
| rec:paymentTerm:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 441,269,654,150 | [ảnh](shots/rec-paymentterm-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:paymentTerm:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,350,206 | [ảnh](shots/rec-paymentterm-view/view-th-ng-tin-390-light-folds.png) (chỉ trên đĩa) |
| rec:paymentTerm:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:paymentTerm:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:paymentTerm:view | Nhật ký1 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:paymentTermsTemplate:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,350,206 | [ảnh](shots/rec-paymenttermstemplate-view/view-th-ng-tin-390-light-folds.png) (chỉ trên đĩa) |
| rec:paymentTermsTemplate:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:paymentTermsTemplate:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:paymentTermsTemplate:view | Nhật ký3 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:priceList:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,350,252 | [ảnh](shots/rec-pricelist-view/view-th-ng-tin-390-light-folds.png) (chỉ trên đĩa) |
| rec:priceList:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,252 |  |
| rec:priceList:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,252 |  |
| rec:priceList:view | Nhật ký1 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,252 |  |
| rec:printHeading:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,160 | [ảnh](shots/rec-printheading-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:printHeading:view | Nhật ký1 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,160 |  |
| rec:project:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 | [ảnh](shots/rec-project-view/view-th-ng-tin-390-light-folds.png) (chỉ trên đĩa) |
| rec:project:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:project:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:project:view | Nhật ký1 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:purchaseTaxesAndChargesTemplate:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,350,206 | [ảnh](shots/rec-purchasetaxesandchargestemplate-view/view-th-ng-tin-390-light-folds.png) (chỉ trên đĩa) |
| rec:purchaseTaxesAndChargesTemplate:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 |  |
| rec:purchaseTaxesAndChargesTemplate:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 |  |
| rec:purchaseTaxesAndChargesTemplate:view | Nhật ký0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 |  |
| rec:salesTaxesAndChargesTemplate:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,350,206 | [ảnh](shots/rec-salestaxesandchargestemplate-view/view-th-ng-tin-390-light-folds.png) (chỉ trên đĩa) |
| rec:salesTaxesAndChargesTemplate:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 |  |
| rec:salesTaxesAndChargesTemplate:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 |  |
| rec:salesTaxesAndChargesTemplate:view | Nhật ký0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 |  |
| rec:supplier:edit | Thông tin | 1780, 1440, 768, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 781,557,648,121 | [ảnh](shots/rec-supplier-edit/edit-th-ng-tin-1780-light-folds.png) (chỉ trên đĩa) |
| rec:supplier:view | Thông tin | 768, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 257,211,494,252 | [ảnh](shots/rec-supplier-view/view-th-ng-tin-768-light-folds.png) (chỉ trên đĩa) |
| rec:supplier:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,252 |  |
| rec:supplier:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,252 |  |
| rec:supplier:view | Nhật ký1 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,252 |  |
| rec:supplierGroup:edit | Thông tin | 1440, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 793,347,622,169 | [ảnh](shots/rec-suppliergroup-edit/edit-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:supplierGroup:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,126 | [ảnh](shots/rec-suppliergroup-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:supplierGroup:view | Nhật ký0 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,126 |  |
| rec:taxCategory:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,160 | [ảnh](shots/rec-taxcategory-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:taxCategory:view | Nhật ký1 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,160 |  |
| rec:termsAndConditions:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 | [ảnh](shots/rec-termsandconditions-view/view-th-ng-tin-390-light-folds.png) (chỉ trên đĩa) |
| rec:termsAndConditions:view | Tệp đính kèm0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:termsAndConditions:view | Bình luận0 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:termsAndConditions:view | Nhật ký1 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,211,356,206 |  |
| rec:territory:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,194 | [ảnh](shots/rec-territory-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:territory:view | Nhật ký1 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,194 |  |
| rec:uom:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,194 | [ảnh](shots/rec-uom-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:uom:view | Nhật ký1 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,194 |  |
| rec:uomCategory:view | Thông tin | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,94 | [ảnh](shots/rec-uomcategory-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:uomCategory:view | Nhật ký0 | 1440, 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 793,137,622,94 |  |
| rec:warehouse:edit | Thông tin | 1440, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 307,277,788,347 | [ảnh](shots/rec-warehouse-edit/edit-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:warehouse:view | Thông tin | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 | [ảnh](shots/rec-warehouse-view/view-th-ng-tin-390-light-folds.png) (chỉ trên đĩa) |
| rec:warehouse:view | Nhật ký1 | 390 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 17,187,356,206 |  |

### Luật 25: tệp và bình luận là tab

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:accountCategory:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,89,63,40 | [ảnh](shots/rec-accountcategory-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:accountCategory:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,89,63,40 | [ảnh](shots/rec-accountcategory-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:accountCategory:edit | Nhật ký0 | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,89,63,40 |  |
| rec:accountCategory:edit | Nhật ký0 | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,89,63,40 |  |
| rec:accountCategory:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,115,63,40 | [ảnh](shots/rec-accountcategory-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:accountCategory:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,115,63,40 | [ảnh](shots/rec-accountcategory-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:accountCategory:view | Nhật ký0 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,115,63,40 |  |
| rec:accountCategory:view | Nhật ký0 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,115,63,40 |  |
| rec:assetShiftFactor:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-assetshiftfactor-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:assetShiftFactor:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-assetshiftfactor-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:assetShiftFactor:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:assetShiftFactor:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:assetShiftFactor:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-assetshiftfactor-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:assetShiftFactor:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-assetshiftfactor-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:assetShiftFactor:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:assetShiftFactor:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:bank:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-bank-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:bank:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-bank-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:bank:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:bank:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:bank:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-bank-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:bank:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-bank-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:bank:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:bank:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:bankAccountSubtype:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-bankaccountsubtype-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:bankAccountSubtype:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-bankaccountsubtype-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:bankAccountSubtype:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:bankAccountSubtype:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:bankAccountSubtype:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,89,63,40 | [ảnh](shots/rec-bankaccountsubtype-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:bankAccountSubtype:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,89,63,40 | [ảnh](shots/rec-bankaccountsubtype-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:bankAccountSubtype:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,89,63,40 |  |
| rec:bankAccountSubtype:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,89,63,40 |  |
| rec:bankAccountType:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-bankaccounttype-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:bankAccountType:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-bankaccounttype-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:bankAccountType:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:bankAccountType:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:bankAccountType:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,89,63,40 | [ảnh](shots/rec-bankaccounttype-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:bankAccountType:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,89,63,40 | [ảnh](shots/rec-bankaccounttype-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:bankAccountType:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,89,63,40 |  |
| rec:bankAccountType:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,89,63,40 |  |
| rec:costCenter:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-costcenter-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:costCenter:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-costcenter-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:costCenter:edit | Nhật ký0 | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:costCenter:edit | Nhật ký0 | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:costCenter:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-costcenter-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:costCenter:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-costcenter-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:costCenter:view | Nhật ký0 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:costCenter:view | Nhật ký0 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:currency:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-currency-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:currency:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-currency-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:currency:view | Nhật ký0 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:currency:view | Nhật ký0 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:currencyExchange:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-currencyexchange-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:currencyExchange:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-currencyexchange-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:currencyExchange:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:currencyExchange:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:currencyExchange:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-currencyexchange-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:currencyExchange:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-currencyexchange-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:currencyExchange:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,89,63,40 |  |
| rec:currencyExchange:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,89,63,40 |  |
| rec:customerGroup:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký9) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-customergroup-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:customerGroup:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký9) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-customergroup-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:customerGroup:edit | Nhật ký9 | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký9) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:customerGroup:edit | Nhật ký9 | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký9) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:customerGroup:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký9) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-customergroup-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:customerGroup:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký9) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-customergroup-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:customerGroup:view | Nhật ký9 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký9) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:customerGroup:view | Nhật ký9 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký9) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:financeBook:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-financebook-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:financeBook:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-financebook-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:financeBook:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:financeBook:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:financeBook:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-financebook-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:financeBook:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-financebook-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:financeBook:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:financeBook:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:fiscalYear:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-fiscalyear-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:fiscalYear:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-fiscalyear-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:fiscalYear:view | Nhật ký0 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:fiscalYear:view | Nhật ký0 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:industryType:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-industrytype-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:industryType:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-industrytype-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:industryType:edit | Nhật ký0 | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:industryType:edit | Nhật ký0 | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:industryType:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,89,63,40 | [ảnh](shots/rec-industrytype-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:industryType:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,89,63,40 | [ảnh](shots/rec-industrytype-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:industryType:view | Nhật ký0 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,89,63,40 |  |
| rec:industryType:view | Nhật ký0 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,89,63,40 |  |
| rec:itemGroup:edit | Thông tin | 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 9,117,63,44 | [ảnh](shots/rec-itemgroup-edit/edit-th-ng-tin-390-light-tabs.png) (chỉ trên đĩa) |
| rec:itemGroup:edit | Thông tin | 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 9,117,63,44 | [ảnh](shots/rec-itemgroup-edit/edit-th-ng-tin-390-light-tabs.png) (chỉ trên đĩa) |
| rec:itemGroup:edit | Nhật ký1 | 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 9,117,63,44 |  |
| rec:itemGroup:edit | Nhật ký1 | 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 9,117,63,44 |  |
| rec:itemGroup:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-itemgroup-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:itemGroup:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-itemgroup-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:itemGroup:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:itemGroup:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:language:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-language-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:language:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-language-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:language:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:language:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:language:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-language-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:language:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-language-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:language:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:language:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:location:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-location-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:location:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-location-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:location:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:location:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:location:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-location-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:location:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-location-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:location:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:location:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:marketSegment:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-marketsegment-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:marketSegment:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-marketsegment-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:marketSegment:edit | Nhật ký0 | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:marketSegment:edit | Nhật ký0 | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:marketSegment:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-marketsegment-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:marketSegment:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-marketsegment-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:marketSegment:view | Nhật ký0 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:marketSegment:view | Nhật ký0 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:modeOfPayment:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký2) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-modeofpayment-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:modeOfPayment:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký2) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-modeofpayment-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:modeOfPayment:edit | Nhật ký2 | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký2) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:modeOfPayment:edit | Nhật ký2 | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký2) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:modeOfPayment:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký2) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-modeofpayment-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:modeOfPayment:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký2) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-modeofpayment-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:modeOfPayment:view | Nhật ký2 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký2) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:modeOfPayment:view | Nhật ký2 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký2) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:printHeading:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-printheading-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:printHeading:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-printheading-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:printHeading:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:printHeading:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:printHeading:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-printheading-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:printHeading:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-printheading-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:printHeading:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:printHeading:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:supplierGroup:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-suppliergroup-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:supplierGroup:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-suppliergroup-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:supplierGroup:edit | Nhật ký0 | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:supplierGroup:edit | Nhật ký0 | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:supplierGroup:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-suppliergroup-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:supplierGroup:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-suppliergroup-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:supplierGroup:view | Nhật ký0 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:supplierGroup:view | Nhật ký0 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:taxCategory:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-taxcategory-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:taxCategory:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-taxcategory-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:taxCategory:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:taxCategory:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:taxCategory:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-taxcategory-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:taxCategory:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-taxcategory-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:taxCategory:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:taxCategory:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:territory:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-territory-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:territory:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-territory-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:territory:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:territory:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:territory:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-territory-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:territory:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-territory-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:territory:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:territory:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:uom:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-uom-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:uom:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-uom-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:uom:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:uom:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:uom:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-uom-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:uom:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-uom-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:uom:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:uom:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:uomCategory:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-uomcategory-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:uomCategory:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-uomcategory-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:uomCategory:edit | Nhật ký0 | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:uomCategory:edit | Nhật ký0 | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:uomCategory:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-uomcategory-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:uomCategory:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-uomcategory-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:uomCategory:view | Nhật ký0 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:uomCategory:view | Nhật ký0 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:warehouse:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 299,63,63,40 | [ảnh](shots/rec-warehouse-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:warehouse:edit | Thông tin | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 299,63,63,40 | [ảnh](shots/rec-warehouse-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:warehouse:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 299,63,63,40 |  |
| rec:warehouse:edit | Nhật ký1 | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 299,63,63,40 |  |
| rec:warehouse:view | Thông tin | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 299,63,63,40 | [ảnh](shots/rec-warehouse-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:warehouse:view | Thông tin | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 299,63,63,40 | [ảnh](shots/rec-warehouse-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:warehouse:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 299,63,63,40 |  |
| rec:warehouse:view | Nhật ký1 | 1440, 390 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 299,63,63,40 |  |

### Luật 27: không có cột trống

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:asset:approved | Thông tin | 1780, 1440 | xem | Cột phải chỉ có 1 khối, dưới trống 77% chiều cao (luật 27: trên 60%) | `div[data-slot=document-totals-slot]` | 1443,127,320,772 | [ảnh](shots/rec-asset-approved/view-th-ng-tin-1780-light-emptycolumn.png) (có trong git) |
| rec:assetMovement:approved | Thông tin | 1780, 1440 | xem | Cột phải chỉ có 1 khối, dưới trống 77% chiều cao (luật 27: trên 60%) | `div[data-slot=document-totals-slot]` | 1443,127,320,772 | [ảnh](shots/rec-assetmovement-approved/view-th-ng-tin-1780-light-emptycolumn.png) (chỉ trên đĩa) |
| rec:costCenterAllocation:draft | Thông tin | 1780, 1440 | soạn | Cột phải chỉ có 1 khối, dưới trống 75% chiều cao (luật 27: trên 60%) | `div[data-slot=document-totals-slot]` | 1443,127,320,708 | [ảnh](shots/rec-costcenterallocation-draft/edit-th-ng-tin-1780-light-emptycolumn.png) (chỉ trên đĩa) |
| rec:dunning:draft | Thông tin | 1780, 1440 | soạn | Cột phải chỉ có 1 khối, dưới trống 75% chiều cao (luật 27: trên 60%) | `div[data-slot=document-totals-slot]` | 1443,127,320,708 | [ảnh](shots/rec-dunning-draft/edit-th-ng-tin-1780-light-emptycolumn.png) (chỉ trên đĩa) |
| rec:exchangeRateRevaluation:draft | Thông tin | 1780, 1440 | soạn | Cột phải chỉ có 1 khối, dưới trống 75% chiều cao (luật 27: trên 60%) | `div[data-slot=document-totals-slot]` | 1443,127,320,708 | [ảnh](shots/rec-exchangeraterevaluation-draft/edit-th-ng-tin-1780-light-emptycolumn.png) (chỉ trên đĩa) |
| rec:journalEntry:approved | Chi tiết | 1780, 1440d, 1440 | xem | (nghi) Cột phải chỉ có 2 khối, dưới trống 64% chiều cao (luật 27: trên 60%) | `div[data-slot=document-totals-slot]` | 1103,127,320,772 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-dark-emptycolumn.png) (có trong git) |
| rec:journalEntry:draft | Chi tiết | 1780, 1440d, 1440 | soạn | (nghi) Cột phải chỉ có 2 khối, dưới trống 61% chiều cao (luật 27: trên 60%) | `div[data-slot=document-totals-slot]` | 1103,127,320,708 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-dark-emptycolumn.png) (có trong git) |
| rec:paymentEntry:approved | Chi tiết | 1780, 1440d, 1440 | xem | (nghi) Cột phải chỉ có 2 khối, dưới trống 64% chiều cao (luật 27: trên 60%) | `div[data-slot=document-totals-slot]` | 1103,127,320,772 | [ảnh](shots/rec-paymententry-approved/view-chi-ti-t-1440-dark-emptycolumn.png) (có trong git) |
| rec:processDeferredAccounting:approved | Thông tin | 1780, 1440 | xem | Cột phải chỉ có 1 khối, dưới trống 77% chiều cao (luật 27: trên 60%) | `div[data-slot=document-totals-slot]` | 1443,127,320,772 | [ảnh](shots/rec-processdeferredaccounting-approved/view-th-ng-tin-1780-light-emptycolumn.png) (chỉ trên đĩa) |
| rec:processDeferredAccounting:draft | Thông tin | 1780, 1440 | soạn | Cột phải chỉ có 1 khối, dưới trống 75% chiều cao (luật 27: trên 60%) | `div[data-slot=document-totals-slot]` | 1443,127,320,708 | [ảnh](shots/rec-processdeferredaccounting-draft/edit-th-ng-tin-1780-light-emptycolumn.png) (chỉ trên đĩa) |
| rec:processSubscription:approved | Thông tin | 1780, 1440 | xem | Cột phải chỉ có 1 khối, dưới trống 77% chiều cao (luật 27: trên 60%) | `div[data-slot=document-totals-slot]` | 1443,127,320,772 | [ảnh](shots/rec-processsubscription-approved/view-th-ng-tin-1780-light-emptycolumn.png) (chỉ trên đĩa) |
| rec:processSubscription:draft | Thông tin | 1780, 1440 | soạn | Cột phải chỉ có 1 khối, dưới trống 75% chiều cao (luật 27: trên 60%) | `div[data-slot=document-totals-slot]` | 1443,127,320,708 | [ảnh](shots/rec-processsubscription-draft/edit-th-ng-tin-1780-light-emptycolumn.png) (chỉ trên đĩa) |
| rec:repostAccountingLedger:draft | Thông tin | 1780, 1440 | soạn | Cột phải chỉ có 1 khối, dưới trống 75% chiều cao (luật 27: trên 60%) | `div[data-slot=document-totals-slot]` | 1443,127,320,708 | [ảnh](shots/rec-repostaccountingledger-draft/edit-th-ng-tin-1780-light-emptycolumn.png) (chỉ trên đĩa) |
| rec:repostPaymentLedger:draft | Thông tin | 1780, 1440 | soạn | Cột phải chỉ có 1 khối, dưới trống 75% chiều cao (luật 27: trên 60%) | `div[data-slot=document-totals-slot]` | 1443,127,320,708 | [ảnh](shots/rec-repostpaymentledger-draft/edit-th-ng-tin-1780-light-emptycolumn.png) (chỉ trên đĩa) |

### Luật 28: chế độ xem không trộn ô nhập với chữ (nghi)

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:journalEntry:approved | Chi tiết | 1780, 1440d, 1440, 768, 390d, 390 | xem | (nghi) Chế độ xem trộn ô nhập cỡ đầy với chữ chỉ đọc trong một lưới (luật 28) | `textarea[data-slot=textarea]` | 693,151,370,54 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-dark-readviewinputs.png) (có trong git) |
| rec:paymentEntry:approved | Chi tiết | 1780, 1440d, 1440, 768, 390d, 390 | xem | (nghi) Chế độ xem trộn ô nhập cỡ đầy với chữ chỉ đọc trong một lưới (luật 28) | `textarea[data-slot=textarea]` | 500,251,370,36 | [ảnh](shots/rec-paymententry-approved/view-chi-ti-t-1440-dark-readviewinputs.png) (có trong git) |

### Luật 29: không cắt chữ theo chiều dọc

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting-bank-accounts | chính | 768 | xem | Hộp cắt chữ theo chiều dọc (nội dung cao 72px, hộp 48px) | `a[data-slot=record-link]` | 144,436,141,48 | [ảnh](shots/list-accounting-bank-accounts/view-ch-nh-768-light-verticalcut.png) (chỉ trên đĩa) |
| list:accounting-payment-entries | chính | 768 | xem | Hộp cắt chữ theo chiều dọc (nội dung cao 72px, hộp 48px) (×2) | `td[data-slot=table-cell] > span.line-clamp-2` | 457,668,140,48 | [ảnh](shots/list-accounting-payment-entries/view-ch-nh-768-light-verticalcut.png) (chỉ trên đĩa) |
| list:accounting-reports-general-ledger | chính | 1780, 768 | xem | Hộp cắt chữ theo chiều dọc (nội dung cao 72px, hộp 48px) (×5) | `span[data-slot=cut-text]` | 566,526,249,48 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-1780-light-verticalcut.png) (chỉ trên đĩa) |
| list:accounting-reports-party-ledger | chính | 1440 | xem | Hộp cắt chữ theo chiều dọc (nội dung cao 96px, hộp 48px) (×8) | `span[data-slot=cut-text]` | 466,1386,316,48 | [ảnh](shots/list-accounting-reports-party-ledger/view-ch-nh-1440-light-verticalcut.png) (chỉ trên đĩa) |
| list:purchasing-purchase-invoices | chính | 768 | xem | Hộp cắt chữ theo chiều dọc (nội dung cao 72px, hộp 48px) (×6) | `td[data-slot=table-cell] > span.line-clamp-2` | 426,316,140,48 | [ảnh](shots/list-purchasing-purchase-invoices/view-ch-nh-768-light-verticalcut.png) (chỉ trên đĩa) |
| list:purchasing-suppliers | chính | 1780, 1440, 768 | xem | Hộp cắt chữ theo chiều dọc (nội dung cao 72px, hộp 48px) | `a[data-slot=record-link]` | 365,741,202,48 | [ảnh](shots/list-purchasing-suppliers/view-ch-nh-1780-light-verticalcut.png) (chỉ trên đĩa) |
| list:settings-capabilities | chính | 1780, 1440, 768, 390 | xem | Hộp cắt chữ theo chiều dọc (nội dung cao 32px, hộp 16px) (×28) | `li > a.flex > span.flex > span.line-clamp-1` | 391,311,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-verticalcut.png) (có trong git) |
| list:settings-organization | chính | 768 | xem | (nghi) Hộp cắt chữ theo chiều dọc (nội dung cao 33px, hộp 20px) (×3) | `button[data-slot=record-link]` | 197,318,121,20 | [ảnh](shots/list-settings-organization/view-ch-nh-768-light-verticalcut.png) (chỉ trên đĩa) |
| rec:priceList:edit | Thông tin | 390 | soạn | Hộp cắt chữ theo chiều dọc (nội dung cao 62px, hộp 44px) (×5) | `li[data-slot=price-line] > div.grid > button.min-h-11` | 17,462,162,44 | [ảnh](shots/rec-pricelist-edit/edit-th-ng-tin-390-light-verticalcut.png) (chỉ trên đĩa) |

### Luật 30: một căn dòng cho mỗi hàng bảng

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting-reports-balance-sheet | chính | 768 | xem | Ô cùng hàng bắt đầu dòng chữ lệch nhau 10px (luật 30: cùng một dòng đầu) | `td[data-slot=table-cell]` | 90,1877,509,64 | [ảnh](shots/list-accounting-reports-balance-sheet/view-ch-nh-768-light-rowalign.png) (chỉ trên đĩa) |
| list:accounting-reports-vat-return | chính | 1440 | xem | Ô cùng hàng bắt đầu dòng chữ lệch nhau 6px (luật 30: cùng một dòng đầu) (×7) | `tr[data-slot=vat-row] > td.border-s` | 674,441,278,75 | [ảnh](shots/list-accounting-reports-vat-return/view-ch-nh-1440-light-rowalign.png) (chỉ trên đĩa) |

### Luật 32: ô sửa được trông sửa được, ô khoá trông bị khoá

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:exchangeRateRevaluation:draft | Thông tin | 1780, 1440, 768, 390 | soạn | (nghi) Ô khoá hoặc chỉ đọc vẽ như ô nhập mà không có ổ khoá (luật 32) | `input[data-slot=input]` | 1036,181,367,32 | [ảnh](shots/rec-exchangeraterevaluation-draft/edit-th-ng-tin-1780-light-inputsurface.png) (chỉ trên đĩa) |
| rec:journalEntry:draft | Chi tiết | 1780, 1440d, 1440, 768, 390d, 390 | soạn | (nghi) Ô khoá hoặc chỉ đọc vẽ như ô nhập mà không có ổ khoá (luật 32) | `textarea[data-slot=textarea]` | 324,818,716,56 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-dark-inputsurface.png) (có trong git) |

### 35

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting-reports-aging-payable | chính | 390 | xem | Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) | `div[data-slot=age-tabs]` | 16,184,352,60 | [ảnh](shots/list-accounting-reports-aging-payable/view-ch-nh-390-light-tabstrip.png) (chỉ trên đĩa) |
| list:accounting-reports-aging-payable | chính | 390 | xem | Tab "31–60 ngày00" bị cắt nửa ở mép phải mà không có lớp mờ (luật 35) | `div[data-slot=age-tabs] > button[role=tab]` | 366,189,102,44 | [ảnh](shots/list-accounting-reports-aging-payable/view-ch-nh-390-light-tabstrip.png) (chỉ trên đĩa) |
| list:accounting-reports-aging-receivable | chính | 768, 390 | xem | Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) | `div[data-slot=age-tabs]` | 89,276,641,60 | [ảnh](shots/list-accounting-reports-aging-receivable/view-ch-nh-768-light-tabstrip.png) (chỉ trên đĩa) |
| list:accounting-reports-aging-receivable | chính | 768 | xem | Tab "91–120 ngày00" bị cắt nửa ở mép phải mà không có lớp mờ (luật 35) | `div[data-slot=age-tabs] > button[role=tab]` | 662,281,107,44 | [ảnh](shots/list-accounting-reports-aging-receivable/view-ch-nh-768-light-tabstrip.png) (chỉ trên đĩa) |
| list:accounting-reports-aging-receivable | chính | 390 | xem | Tab "0–30 ngày56118.561.0" bị cắt nửa ở mép phải mà không có lớp mờ (luật 35) | `div[data-slot=age-tabs] > button[role=tab]` | 258,189,113,44 |  |
| list:inbox | chính | 390 | xem | Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) | `div[data-slot=tabs-list]` | 16,105,352,54 | [ảnh](shots/list-inbox/view-ch-nh-390-light-tabstrip.png) (chỉ trên đĩa) |
| list:inbox | chính | 390 | xem | Tab "Đã xử lý" bị cắt nửa ở mép phải mà không có lớp mờ (luật 35) | `button[data-slot=tabs-trigger]` | 304,107,81,44 | [ảnh](shots/list-inbox/view-ch-nh-390-light-tabstrip.png) (chỉ trên đĩa) |
| list:inbox-tab-todo | chính | 390 | xem | Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) | `div[data-slot=tabs-list]` | 16,105,358,54 | [ảnh](shots/list-inbox-tab-todo/view-ch-nh-390-light-tabstrip.png) (chỉ trên đĩa) |
| list:inbox-tab-todo | chính | 390 | xem | Tab "Đã xử lý" bị cắt nửa ở mép phải mà không có lớp mờ (luật 35) | `button[data-slot=tabs-trigger]` | 304,107,81,44 | [ảnh](shots/list-inbox-tab-todo/view-ch-nh-390-light-tabstrip.png) (chỉ trên đĩa) |
| list:settings-accounting-company | chính | 768, 390 | xem | Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) | `div[data-slot=tabs] > div.min-w-0 > div.flex > div.min-w-0` | 89,176,593,45 | [ảnh](shots/list-settings-accounting-company/view-ch-nh-768-light-tabstrip.png) (chỉ trên đĩa) |
| list:settings-accounting-company | chính | 768 | xem | Tab "Hàng đợi duyệt phiếu" bị cắt nửa ở mép phải mà không có lớp mờ (luật 35) | `button[data-slot=tabs-trigger]` | 614,176,143,44 | [ảnh](shots/list-settings-accounting-company/view-ch-nh-768-light-tabstrip.png) (chỉ trên đĩa) |
| list:settings-accounting-company | chính | 390 | xem | Tab "Sơ đồ tài khoản" bị cắt nửa ở mép phải mà không có lớp mờ (luật 35) | `button[data-slot=tabs-trigger]` | 231,184,103,44 |  |

### 36

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:costCenterAllocation:draft | Thông tin | 768, 390 | soạn | Hai nút ở đầu trang đè lên nhau (luật 36) | `header[data-slot=record-header]` | 241,1,526,116 | [ảnh](shots/rec-costcenterallocation-draft/edit-th-ng-tin-768-light-narrowhead.png) (chỉ trên đĩa) |
| rec:costCenterAllocation:draft | Tệp đính kèm0 | 390 | soạn | Hai nút ở đầu trang đè lên nhau (luật 36) | `header[data-slot=record-header]` | 1,1,388,116 |  |
| rec:costCenterAllocation:draft | Bình luận0 | 390 | soạn | Hai nút ở đầu trang đè lên nhau (luật 36) | `header[data-slot=record-header]` | 1,1,388,116 |  |
| rec:costCenterAllocation:draft | Nhật ký1 | 390 | soạn | Hai nút ở đầu trang đè lên nhau (luật 36) | `header[data-slot=record-header]` | 1,1,388,116 |  |

### Bảng: không gì vượt ô, cột tên ≥ 13rem

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting-reports-dimension-balance | chính | 1440 | xem | Phần tử lấn ra ngoài ô 40px (×3) | `span[data-slot=data-table-heading]` | 805,200,109,15 | [ảnh](shots/list-accounting-reports-dimension-balance/view-ch-nh-1440-light-celloverflow.png) (chỉ trên đĩa) |
| list:accounting-reports-dimension-balance | chính | 1440 | xem | Chữ trong ô sát đường kẻ cột: cách mép phải -40px, cần ít nhất 4px (bảng danh sách) (×3) | `span[data-slot=data-table-heading]` | 805,200,109,15 | [ảnh](shots/list-accounting-reports-dimension-balance/view-ch-nh-1440-light-cellpadding.png) (chỉ trên đĩa) |
| rec:salesInvoice:draft | Dòng hàng1 | 1440d | soạn | nút cấu hình cột chồng lên chữ của tiêu đề "Còn nợ" khi cuộn ngang hết cỡ sang trái (data-table): nó phải đứng trong ô của nó, không che tiêu đề nào | `data-table > data-table-settings` | 1371,228,28,28 |  |

### Vùng chạm ≥ 44px (768, 390)

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting-accounting-dimension-filters | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,200,32,44 | [ảnh](shots/list-accounting-accounting-dimension-filters/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-accounting-periods | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,200,32,44 | [ảnh](shots/list-accounting-accounting-periods/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-asset-capitalizations | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-asset-capitalizations/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-asset-maintenances | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-asset-maintenances/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-asset-movements | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-asset-movements/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-asset-movements | chính | 768 | xem | Vùng chạm 123×43px, dưới 44px | `a[data-slot=record-link]` | 144,360,103,24 | [ảnh](shots/list-accounting-asset-movements/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-asset-repairs | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-asset-repairs/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-asset-shift-factors | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-asset-shift-factors/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-asset-shifts | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-asset-shifts/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-asset-value-adjustments | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-asset-value-adjustments/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-assets | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-assets/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-auto-reconciliations | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-auto-reconciliations/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-auto-repeats | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,200,32,44 | [ảnh](shots/list-accounting-auto-repeats/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-bank-account-balances | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-bank-account-balances/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-bank-account-subtypes | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-bank-account-subtypes/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-bank-account-types | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-bank-account-types/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-bank-accounts | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,257,32,44 | [ảnh](shots/list-accounting-bank-accounts/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-bank-guarantees | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-bank-guarantees/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-bank-transaction-rules | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-bank-transaction-rules/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-bank-transactions | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,184,32,44 | [ảnh](shots/list-accounting-bank-transactions/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-budgets | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-budgets/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-cost-center-allocations | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-cost-center-allocations/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-countries | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-countries/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-countries | chính | 768 | xem | Vùng chạm 326×43px, dưới 44px (×18) | `a[data-slot=record-link]` | 144,331,45,24 | [ảnh](shots/list-accounting-countries/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-dunning-types | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-dunning-types/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-dunnings | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-dunnings/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-exchange-rate-revaluations | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-exchange-rate-revaluations/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-finance-books | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-finance-books/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-journal-entries | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-journal-entries/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-journal-entries | chính | 768 | xem | Vùng chạm 129×43px, dưới 44px (×18) | `a[data-slot=record-link]` | 144,360,109,24 | [ảnh](shots/list-accounting-journal-entries/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-journal-entry-templates | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,200,32,44 | [ảnh](shots/list-accounting-journal-entry-templates/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-ledger-merges | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,148,32,44 | [ảnh](shots/list-accounting-ledger-merges/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-letter-heads | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-letter-heads/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-maintenance-logs | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-maintenance-logs/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-maintenance-teams | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-maintenance-teams/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-payment-entries | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-payment-entries/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-payment-entries | chính | 768 | xem | Vùng chạm 126×43px, dưới 44px (×7) | `a[data-slot=record-link]` | 144,364,103,16 | [ảnh](shots/list-accounting-payment-entries/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-payment-requests | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,189,32,44 | [ảnh](shots/list-accounting-payment-requests/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-period-closings | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-period-closings/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-print-headings | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-print-headings/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-process-deferred | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-process-deferred/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-process-deferred | chính | 768 | xem | Vùng chạm 94×43px, dưới 44px (×10) | `a[data-slot=record-link]` | 144,360,74,24 | [ảnh](shots/list-accounting-process-deferred/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-process-subscriptions | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-process-subscriptions/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-process-subscriptions | chính | 768 | xem | Vùng chạm 118×43px, dưới 44px (×16) | `a[data-slot=record-link]` | 144,362,98,24 | [ảnh](shots/list-accounting-process-subscriptions/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-reports-aging-payable | chính | 390 | xem | Vùng chạm 125×20px, dưới 44px (×6) | `a[data-slot=voucher-link]` | 29,329,125,20 | [ảnh](shots/list-accounting-reports-aging-payable/view-ch-nh-390-light-touch.png) (chỉ trên đĩa) |
| list:accounting-reports-aging-receivable | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=custom-reports]` | 349,148,32,44 | [ảnh](shots/list-accounting-reports-aging-receivable/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-reports-aging-receivable | chính | 768, 390 | xem | Vùng chạm 158×24px, dưới 44px (×61) | `a[data-slot=voucher-link]` | 345,409,158,24 | [ảnh](shots/list-accounting-reports-aging-receivable/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-reports-balance-sheet | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=custom-reports]` | 349,148,32,44 | [ảnh](shots/list-accounting-reports-balance-sheet/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-reports-balance-sheet | chính | 768 | xem | Vùng chạm 43×44px, dưới 44px | `div[data-slot=data-table-tree-cell] > div.min-w-0 > span.min-w-0 > a` | 140,903,43,44 | [ảnh](shots/list-accounting-reports-balance-sheet/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-reports-general-ledger | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=custom-reports]` | 461,148,32,44 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-reports-general-ledger | chính | 768, 390 | xem | Vùng chạm 112×16px, dưới 44px (×94) | `a[data-slot=voucher-link]` | 100,406,112,16 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-reports-party-ledger | chính | 390 | xem | Vùng chạm 115×20px, dưới 44px (×68) | `a[data-slot=voucher-link]` | 29,509,115,20 | [ảnh](shots/list-accounting-reports-party-ledger/view-ch-nh-390-light-touch.png) (chỉ trên đĩa) |
| list:accounting-reports-tax-statement | chính | 390 | xem | Vùng chạm 119×20px, dưới 44px (×61) | `a[data-slot=voucher-link]` | 29,491,119,20 | [ảnh](shots/list-accounting-reports-tax-statement/view-ch-nh-390-light-touch.png) (chỉ trên đĩa) |
| list:accounting-reports-trial-balance | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=custom-reports]` | 461,148,32,44 | [ảnh](shots/list-accounting-reports-trial-balance/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-reports-trial-balance | chính | 768 | xem | Vùng chạm 80×16px, dưới 44px (×11) | `a[data-slot=account-link]` | 132,497,80,16 | [ảnh](shots/list-accounting-reports-trial-balance/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-reports-vat-return | chính | 390 | xem | Vùng chạm 11×44px, dưới 44px (×6) | `a[data-slot=vat-drill]` | 344,1580,11,44 | [ảnh](shots/list-accounting-reports-vat-return/view-ch-nh-390-light-touch.png) (chỉ trên đĩa) |
| list:accounting-repost-accounting-ledgers | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-repost-accounting-ledgers/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-repost-payment-ledgers | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-accounting-repost-payment-ledgers/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-subscription-plans | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-subscription-plans/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-subscriptions | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,200,32,44 | [ảnh](shots/list-accounting-subscriptions/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-tax-categories | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,200,32,44 | [ảnh](shots/list-accounting-tax-categories/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-tax-rules | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,224,32,44 | [ảnh](shots/list-accounting-tax-rules/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-terms-and-conditions | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-accounting-terms-and-conditions/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-unreconcile-payments | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,189,32,44 | [ảnh](shots/list-accounting-unreconcile-payments/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:accounting-unreconcile-payments | chính | 768 | xem | Vùng chạm 130×43px, dưới 44px (×2) | `a[data-slot=record-link]` | 144,344,110,24 | [ảnh](shots/list-accounting-unreconcile-payments/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:excel | chính | 768 | xem | Vùng chạm 112×24px, dưới 44px (×20) | `td[data-slot=table-cell] > span.flex > a.truncate` | 100,241,112,24 | [ảnh](shots/list-excel/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:purchasing-purchase-invoices | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-purchasing-purchase-invoices/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:purchasing-suppliers | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,233,32,44 | [ảnh](shots/list-purchasing-suppliers/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:purchasing-suppliers | chính | 768 | xem | Vùng chạm 222×43px, dưới 44px (×2) | `a[data-slot=record-link]` | 144,956,198,24 | [ảnh](shots/list-purchasing-suppliers/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:sales-customers | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,233,32,44 | [ảnh](shots/list-sales-customers/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:sales-customers | chính | 768 | xem | Vùng chạm 237×43px, dưới 44px (×18) | `a[data-slot=record-link]` | 144,390,188,24 | [ảnh](shots/list-sales-customers/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:sales-item-groups | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 537,176,32,44 | [ảnh](shots/list-sales-item-groups/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:sales-items | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,233,32,44 | [ảnh](shots/list-sales-items/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:sales-items | chính | 768 | xem | Vùng chạm 209×43px, dưới 44px (×3) | `a[data-slot=record-link]` | 144,390,79,24 | [ảnh](shots/list-sales-items/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:sales-sales-invoices | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,205,32,44 | [ảnh](shots/list-sales-sales-invoices/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:sales-sales-invoices | chính | 768 | xem | Vùng chạm 171×43px, dưới 44px (×18) | `a[data-slot=record-link]` | 144,364,116,16 | [ảnh](shots/list-sales-sales-invoices/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:settings-capabilities | chính | 768, 390 | xem | Vùng chạm 208×32px, dưới 44px (×3) | `div.grid > section.flex > div[role=tablist] > button[role=tab]` | 93,188,208,32 | [ảnh](shots/list-settings-capabilities/view-ch-nh-768-light-touch.png) (có trong git) |
| list:settings-capabilities | chính | 768, 390 | xem | Vùng chạm 641×36px, dưới 44px | `div.grid > section.flex > label.relative > input.h-9` | 89,236,641,36 | [ảnh](shots/list-settings-capabilities/view-ch-nh-768-light-touch.png) (có trong git) |
| list:settings-excel | chính | 768 | xem | Vùng chạm 85×24px, dưới 44px (×20) | `td[data-slot=table-cell] > span.flex > a.truncate` | 100,283,85,24 | [ảnh](shots/list-settings-excel/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:settings-permissions | chính | 390d, 390 | xem | Vùng chạm 40×44px, dưới 44px | `button[data-slot=popover-trigger]` | 219,211,40,44 | [ảnh](shots/list-settings-permissions/view-ch-nh-390-dark-touch.png) (chỉ trên đĩa) |
| list:stock-items | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=saved-views]` | 409,233,32,44 | [ảnh](shots/list-stock-items/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| list:stock-items | chính | 768 | xem | Vùng chạm 209×43px, dưới 44px (×3) | `a[data-slot=record-link]` | 144,390,79,24 | [ảnh](shots/list-stock-items/view-ch-nh-768-light-touch.png) (chỉ trên đĩa) |
| rec:account:edit | Thông tin | 390 | soạn | Vùng chạm 37×44px, dưới 44px (×2) | `button[data-slot=toggle-group-item]` | 34,819,37,44 | [ảnh](shots/rec-account-edit/edit-th-ng-tin-390-light-touch.png) (chỉ trên đĩa) |
| rec:assetMovement:approved | Thông tin | 768, 390 | xem | Vùng chạm 268×43px, dưới 44px | `a[data-slot=record-link]` | 290,404,260,17 | [ảnh](shots/rec-assetmovement-approved/view-th-ng-tin-768-light-touch.png) (chỉ trên đĩa) |
| rec:currency:view | Thông tin | 390 | xem | Vùng chạm 39×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,39,44 | [ảnh](shots/rec-currency-view/view-th-ng-tin-390-light-touch.png) (chỉ trên đĩa) |
| rec:currency:view | Nhật ký0 | 390 | xem | Vùng chạm 39×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,39,44 |  |
| rec:currencyExchange:edit | Thông tin | 390 | soạn | Vùng chạm 35×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,35,44 | [ảnh](shots/rec-currencyexchange-edit/edit-th-ng-tin-390-light-touch.png) (chỉ trên đĩa) |
| rec:currencyExchange:edit | Nhật ký1 | 390 | soạn | Vùng chạm 35×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,35,44 |  |
| rec:currencyExchange:view | Thông tin | 390 | xem | Vùng chạm 35×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,35,44 | [ảnh](shots/rec-currencyexchange-view/view-th-ng-tin-390-light-touch.png) (chỉ trên đĩa) |
| rec:currencyExchange:view | Nhật ký1 | 390 | xem | Vùng chạm 35×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,35,44 |  |
| rec:industryType:edit | Thông tin | 390 | soạn | Vùng chạm 37×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,37,44 | [ảnh](shots/rec-industrytype-edit/edit-th-ng-tin-390-light-touch.png) (chỉ trên đĩa) |
| rec:industryType:edit | Nhật ký0 | 390 | soạn | Vùng chạm 37×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,37,44 |  |
| rec:industryType:view | Thông tin | 390 | xem | Vùng chạm 37×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,37,44 | [ảnh](shots/rec-industrytype-view/view-th-ng-tin-390-light-touch.png) (chỉ trên đĩa) |
| rec:industryType:view | Nhật ký0 | 390 | xem | Vùng chạm 37×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,37,44 |  |
| rec:letterHead:edit | Thông tin | 390 | soạn | Vùng chạm 42×44px, dưới 44px (×2) | `button[data-slot=toggle-group-item]` | 17,679,42,44 | [ảnh](shots/rec-letterhead-edit/edit-th-ng-tin-390-light-touch.png) (chỉ trên đĩa) |
| rec:location:edit | Thông tin | 390 | soạn | Vùng chạm 26×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,26,44 | [ảnh](shots/rec-location-edit/edit-th-ng-tin-390-light-touch.png) (chỉ trên đĩa) |
| rec:location:edit | Nhật ký1 | 390 | soạn | Vùng chạm 26×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,26,44 |  |
| rec:location:view | Thông tin | 390 | xem | Vùng chạm 26×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,26,44 | [ảnh](shots/rec-location-view/view-th-ng-tin-390-light-touch.png) (chỉ trên đĩa) |
| rec:location:view | Nhật ký1 | 390 | xem | Vùng chạm 26×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,26,44 |  |
| rec:project:edit | Thông tin | 390 | soạn | Vùng chạm 33×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,33,44 | [ảnh](shots/rec-project-edit/edit-th-ng-tin-390-light-touch.png) (chỉ trên đĩa) |
| rec:project:edit | Thông tin | 390 | soạn | Vùng chạm 43×44px, dưới 44px | `button[data-slot=toggle-group-item]` | 156,401,43,44 | [ảnh](shots/rec-project-edit/edit-th-ng-tin-390-light-touch.png) (chỉ trên đĩa) |
| rec:project:edit | Tệp đính kèm0 | 390 | soạn | Vùng chạm 33×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,33,44 |  |
| rec:project:edit | Bình luận0 | 390 | soạn | Vùng chạm 33×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,33,44 |  |
| rec:project:edit | Nhật ký1 | 390 | soạn | Vùng chạm 33×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,33,44 |  |
| rec:project:view | Thông tin | 390 | xem | Vùng chạm 33×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,33,44 | [ảnh](shots/rec-project-view/view-th-ng-tin-390-light-touch.png) (chỉ trên đĩa) |
| rec:project:view | Tệp đính kèm0 | 390 | xem | Vùng chạm 33×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,33,44 |  |
| rec:project:view | Bình luận0 | 390 | xem | Vùng chạm 33×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,33,44 |  |
| rec:project:view | Nhật ký1 | 390 | xem | Vùng chạm 33×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,33,44 |  |
| rec:warehouse:edit | Thông tin | 390 | soạn | Vùng chạm 22×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,22,44 | [ảnh](shots/rec-warehouse-edit/edit-th-ng-tin-390-light-touch.png) (chỉ trên đĩa) |
| rec:warehouse:edit | Nhật ký1 | 390 | soạn | Vùng chạm 22×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,22,44 |  |
| rec:warehouse:view | Thông tin | 390 | xem | Vùng chạm 22×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,22,44 | [ảnh](shots/rec-warehouse-view/view-th-ng-tin-390-light-touch.png) (chỉ trên đĩa) |
| rec:warehouse:view | Nhật ký1 | 390 | xem | Vùng chạm 22×44px, dưới 44px | `header[data-slot=record-header] > div.min-w-0 > p.text-xs > a` | 17,-1,22,44 |  |
