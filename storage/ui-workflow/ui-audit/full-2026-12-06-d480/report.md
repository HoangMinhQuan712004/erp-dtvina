# Báo cáo máy chấm giao diện, full-2026-12-06-d480

Chạy trên https://erpc.superbai.io/main. 121 màn, 319 tổ hợp (màn × tab × độ rộng × giao diện × chế độ), 32 phút. 308 lỗi riêng biệt (đã gộp hàng lặp và độ rộng), 295 chắc chắn, 13 nghi.

## Tổng số lỗi theo luật

| Luật | Lỗi | Chắc chắn | Nghi | Số lần lặp cộng dồn |
| --- | ---: | ---: | ---: | ---: |
| Luật 17: mỗi thông tin một lần | 6 | 0 | 6 | 6 |
| Luật 18: trường vô nghĩa không vẽ | 1 | 1 | 0 | 1 |
| Luật 20: cỡ chữ trong thang | 9 | 9 | 0 | 9 |
| Luật 24: không thẻ gập ở thân, trường bắt buộc không bị gập | 129 | 129 | 0 | 129 |
| Luật 25: tệp và bình luận là tab | 148 | 148 | 0 | 148 |
| Luật 27: không có cột trống | 3 | 0 | 3 | 3 |
| Luật 28: chế độ xem không trộn ô nhập với chữ (nghi) | 2 | 0 | 2 | 2 |
| Luật 32: ô sửa được trông sửa được, ô khoá trông bị khoá | 2 | 0 | 2 | 2 |
| 35 | 8 | 8 | 0 | 8 |

## Tổng số lỗi theo màn

| Màn | Lỗi | Chắc chắn | Luật vi phạm |
| --- | ---: | ---: | --- |
| rec:bankAccountBalance:view | 8 | 8 | 24, 35 |
| rec:currency:view | 7 | 7 | 24, 25 |
| rec:customerGroup:view | 7 | 7 | 24, 25 |
| rec:modeOfPayment:view | 7 | 7 | 24, 25 |
| rec:accountCategory:view | 6 | 6 | 24, 25 |
| rec:assetShiftFactor:view | 6 | 6 | 24, 25 |
| rec:bank:view | 6 | 6 | 24, 25 |
| rec:costCenter:view | 6 | 6 | 24, 25 |
| rec:currencyExchange:view | 6 | 6 | 24, 25 |
| rec:customerGroup:edit | 6 | 6 | 24, 25 |
| rec:fiscalYear:view | 6 | 6 | 24, 25 |
| rec:industryType:view | 6 | 6 | 24, 25 |
| rec:itemGroup:view | 6 | 6 | 24, 25 |
| rec:journalEntry:approved | 6 | 4 | 20, 24, 27, 28 |
| rec:language:view | 6 | 6 | 24, 25 |
| rec:location:view | 6 | 6 | 24, 25 |
| rec:marketSegment:view | 6 | 6 | 24, 25 |
| rec:paymentEntry:approved | 6 | 3 | 17, 20, 24, 27, 28 |
| rec:supplierGroup:view | 6 | 6 | 24, 25 |
| rec:territory:view | 6 | 6 | 24, 25 |
| rec:uom:view | 6 | 6 | 24, 25 |
| rec:uomCategory:view | 6 | 6 | 24, 25 |
| rec:accountingDimension:view | 5 | 5 | 24 |
| rec:accountingPeriod:view | 5 | 4 | 17, 24 |
| rec:bankAccount:view | 5 | 5 | 24 |
| rec:item:edit | 5 | 5 | 24 |
| rec:itemGroup:edit | 5 | 5 | 24, 25 |
| rec:journalEntry:draft | 5 | 3 | 20, 24, 27, 32 |
| rec:language:edit | 5 | 5 | 24, 25 |
| rec:modeOfPayment:edit | 5 | 5 | 24, 25 |
| rec:paymentTerm:edit | 5 | 5 | 24 |
| rec:paymentTerm:view | 5 | 5 | 24 |
| rec:supplierGroup:edit | 5 | 5 | 24, 25 |
| rec:warehouse:edit | 5 | 5 | 24, 25 |
| rec:account:view | 4 | 4 | 24 |
| rec:assetCategory:view | 4 | 4 | 24 |
| rec:assetShiftFactor:edit | 4 | 4 | 25 |
| rec:bank:edit | 4 | 4 | 25 |
| rec:bankAccountBalance:edit | 4 | 4 | 35 |
| rec:bankAccountType:edit | 4 | 4 | 25 |
| rec:currencyExchange:edit | 4 | 4 | 25 |
| rec:financeBook:edit | 4 | 4 | 25 |
| rec:financialReportTemplate:view | 4 | 4 | 24 |
| rec:industryType:edit | 4 | 4 | 25 |
| rec:itemTaxTemplate:view | 4 | 4 | 24 |
| rec:journalEntryTemplate:view | 4 | 4 | 24 |
| rec:letterHead:view | 4 | 4 | 24 |
| rec:marketSegment:edit | 4 | 4 | 25 |
| rec:priceList:view | 4 | 4 | 24 |
| rec:printHeading:edit | 4 | 4 | 25 |
| rec:purchaseTaxesAndChargesTemplate:view | 4 | 4 | 24 |
| rec:supplier:view | 4 | 4 | 24 |
| rec:taxCategory:edit | 4 | 4 | 25 |
| rec:termsAndConditions:view | 4 | 4 | 24 |
| rec:territory:edit | 4 | 4 | 25 |
| rec:uom:edit | 4 | 4 | 25 |
| rec:uomCategory:edit | 4 | 4 | 25 |
| rec:warehouse:view | 4 | 4 | 25 |
| rec:asset:approved | 3 | 1 | 17, 18 |
| rec:processDeferredAccounting:approved | 3 | 2 | 17, 20 |
| rec:item:view | 2 | 2 | 20, 24 |
| rec:account:edit | 1 | 1 | 24 |
| rec:bankAccount:edit | 1 | 1 | 24 |
| rec:customer:edit | 1 | 1 | 24 |
| rec:dunning:draft | 1 | 1 | 24 |
| rec:exchangeRateRevaluation:draft | 1 | 0 | 32 |
| rec:financialReportTemplate:edit | 1 | 0 | 17 |
| rec:supplier:edit | 1 | 1 | 24 |

## Luật 20: nhóm cỡ chữ ngoài thang (để quyết: thêm vào thang hay sửa)

| Cỡ chữ | Thành phần (data-slot / thẻ) | Số phần tử | Số màn | Ví dụ chữ | Màn mẫu | Ảnh |
| --- | --- | ---: | ---: | --- | --- | --- |
| 24px | doc-totals-head/span | 3 | 3 | 5.000.000 | rec:journalEntry:approved | [ảnh](shots/_font/24px-doc-totals-head-span.png) (có trong git) |
| 12.5px | doc-totals-words/p | 3 | 3 | Bằng chữ: Năm triệu đồng chẵn | rec:journalEntry:approved | [ảnh](shots/_font/12-5px-doc-totals-words-p.png) (có trong git) |
| 12.5px | catalog-view-defaults/p | 1 | 1 | 1 ô để trống, dùng mặc định của công ty. | rec:item:view | [ảnh](shots/_font/12-5px-catalog-view-defaults-p.png) (có trong git) |
| 17px | deferred-run-bookings/h3 | 1 | 1 | Các kỳ đã ghi | rec:processDeferredAccounting:approved | [ảnh](shots/_font/17px-deferred-run-bookings-h3.png) (có trong git) |
| 17px | empty-title/div | 1 | 1 | Chưa ghi kỳ nào | rec:processDeferredAccounting:approved | [ảnh](shots/_font/17px-empty-title-div.png) (có trong git) |

## Luật 33: cùng một thứ cùng một tên (thống kê theo loại màn)

| Loại màn | Thứ | Tên | Số màn | Màn mẫu | Khác nhau? |
| --- | --- | --- | ---: | --- | --- |
| approved | nút xác nhận | Đã duyệt | 7 | rec:asset:approved, rec:assetMovement:approved, rec:journalEntry:approved | không |
| approved | tab đầu | Thông tin | 4 | rec:asset:approved, rec:assetMovement:approved, rec:processDeferredAccounting:approved | CÓ (3 tên) |
| approved | tab đầu | Chi tiết | 3 | rec:journalEntry:approved, rec:paymentEntry:approved, rec:unreconcilePayment:approved | CÓ (3 tên) |
| approved | tab đầu | Dòng hàng | 2 | rec:purchaseInvoice:approved, rec:salesInvoice:approved | CÓ (3 tên) |
| draft | nút lưu | Lưu nháp | 7 | rec:dunning:draft, rec:exchangeRateRevaluation:draft, rec:journalEntry:draft | CÓ (2 tên) |
| draft | nút lưu | Lưu | 3 | rec:costCenterAllocation:draft, rec:repostAccountingLedger:draft, rec:repostPaymentLedger:draft | CÓ (2 tên) |
| draft | nút xác nhận | Xác nhận | 10 | rec:costCenterAllocation:draft, rec:dunning:draft, rec:exchangeRateRevaluation:draft | không |
| draft | tab đầu | Thông tin | 7 | rec:costCenterAllocation:draft, rec:dunning:draft, rec:exchangeRateRevaluation:draft | CÓ (3 tên) |
| draft | tab đầu | Dòng hàng | 2 | rec:purchaseInvoice:draft, rec:salesInvoice:draft | CÓ (3 tên) |
| draft | tab đầu | Chi tiết | 1 | rec:journalEntry:draft | CÓ (3 tên) |
| khác | nút lưu | Lưu | 38 | rec:account:edit, rec:accountingPeriod:edit, rec:assetCategory:edit | không |
| khác | tab đầu | Thông tin | 76 | rec:account:edit, rec:account:view, rec:accountCategory:view | không |

## Staging không sẵn sàng (không phải lỗi của màn, chạy lại khi staging ổn)

Không có.

## Màn không mở được hoặc không đo được

- rec:accountCategory:edit (light-desktop): locator.dblclick: Timeout 30000ms exceeded.
Call log:
  - waiting for locator('[data-slot=drawer-resize-handle]').last()
    - locator resolved to <div tabindex="0" role="separator" aria-valuemin="480" aria-valuenow="480" aria-valuemax="1200" aria-orientation="vertical" aria-label="Đổi bề rộng ngăn"
- rec:accountingDimension:edit (light-desktop): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:bankAccountSubtype:edit (light-desktop): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:bankAccountSubtype:view (light-desktop): locator.dblclick: Timeout 30000ms exceeded.
Call log:
  - waiting for locator('[data-slot=drawer-resize-handle]').last()
    - locator resolved to <div tabindex="0" role="separator" aria-valuemin="480" aria-valuenow="480" aria-valuemax="1200" aria-orientation="vertical" aria-label="Đổi bề rộng ngăn"
- rec:bankAccountType:view (light-desktop): locator.dblclick: Timeout 30000ms exceeded.
Call log:
  - waiting for locator('[data-slot=drawer-resize-handle]').last()
    - locator resolved to <div tabindex="0" role="separator" aria-valuemin="480" aria-valuenow="480" aria-valuemax="1200" aria-orientation="vertical" aria-label="Đổi bề rộng ngăn"
- rec:bankTransaction:any (light-desktop): không thấy khung bản ghi sau khi mở
- rec:bankTransaction:draft (light-desktop): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:costCenter:edit (light-desktop): locator.dblclick: Timeout 30000ms exceeded.
Call log:
  - waiting for locator('[data-slot=drawer-resize-handle]').last()
    - locator resolved to <div tabindex="0" role="separator" aria-valuemin="480" aria-valuenow="480" aria-valuemax="1200" aria-orientation="vertical" aria-label="Đổi bề rộng ngăn"
- rec:costCenterAllocation:any (light-desktop): bản ghi mở thẳng ở chế độ soạn
- rec:country:edit (light-desktop): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:country:view (light-desktop): không thấy khung bản ghi sau khi mở
- rec:currency:edit (light-desktop): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:dunning:any (light-desktop): bản ghi mở thẳng ở chế độ soạn
- rec:dunningType:view (light-desktop): locator.dblclick: Timeout 30000ms exceeded.
Call log:
  - waiting for locator('[data-slot=drawer-resize-handle]').last()
    - locator resolved to <div tabindex="0" role="separator" aria-valuemin="480" aria-valuenow="480" aria-valuemax="1200" aria-orientation="vertical" aria-label="Đổi bề rộng ngăn"
- rec:exchangeRateRevaluation:any (light-desktop): bản ghi mở thẳng ở chế độ soạn
- rec:financeBook:view (light-desktop): locator.dblclick: Timeout 30000ms exceeded.
Call log:
  - waiting for locator('[data-slot=drawer-resize-handle]').last()
    - locator resolved to <div tabindex="0" role="separator" aria-valuemin="480" aria-valuenow="480" aria-valuemax="1200" aria-orientation="vertical" aria-label="Đổi bề rộng ngăn"
- rec:fiscalYear:edit (light-desktop): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:location:edit (light-desktop): locator.dblclick: Timeout 30000ms exceeded.
Call log:
  - waiting for locator('[data-slot=drawer-resize-handle]').last()
    - locator resolved to <div tabindex="0" role="separator" aria-valuemin="480" aria-valuenow="480" aria-valuemax="1200" aria-orientation="vertical" aria-label="Đổi bề rộng ngăn"
- rec:maintenanceTeam:edit (light-desktop): locator.dblclick: Timeout 30000ms exceeded.
Call log:
  - waiting for locator('[data-slot=drawer-resize-handle]').last()
    - locator resolved to <div tabindex="0" role="separator" aria-valuemin="480" aria-valuenow="480" aria-valuemax="1200" aria-orientation="vertical" aria-label="Đổi bề rộng ngăn"
- rec:maintenanceTeam:view (light-desktop): locator.dblclick: Timeout 30000ms exceeded.
Call log:
  - waiting for locator('[data-slot=drawer-resize-handle]').last()
    - locator resolved to <div tabindex="0" role="separator" aria-valuemin="480" aria-valuenow="480" aria-valuemax="1200" aria-orientation="vertical" aria-label="Đổi bề rộng ngăn"
- rec:printHeading:view (light-desktop): locator.dblclick: Timeout 30000ms exceeded.
Call log:
  - waiting for locator('[data-slot=drawer-resize-handle]').last()
    - locator resolved to <div tabindex="0" role="separator" aria-valuemin="480" aria-valuenow="480" aria-valuemax="1200" aria-orientation="vertical" aria-label="Đổi bề rộng ngăn"
- rec:project:view (light-desktop): locator.dblclick: Timeout 30000ms exceeded.
Call log:
  - waiting for locator('[data-slot=drawer-resize-handle]').last()
    - locator resolved to <div tabindex="0" role="separator" aria-valuemin="480" aria-valuenow="480" aria-valuemax="1200" aria-orientation="vertical" aria-label="Đổi bề rộng ngăn"
- rec:repostAccountingLedger:any (light-desktop): bản ghi mở thẳng ở chế độ soạn
- rec:repostPaymentLedger:any (light-desktop): bản ghi mở thẳng ở chế độ soạn
- rec:taxCategory:view (light-desktop): locator.dblclick: Timeout 30000ms exceeded.
Call log:
  - waiting for locator('[data-slot=drawer-resize-handle]').last()
    - locator resolved to <div tabindex="0" role="separator" aria-valuemin="480" aria-valuenow="480" aria-valuemax="1200" aria-orientation="vertical" aria-label="Đổi bề rộng ngăn"
- rec:unreconcilePayment:draft (light-desktop): không mở được chế độ soạn (không phải nháp và không có nút Sửa)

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

### Luật 17: mỗi thông tin một lần

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:accountingPeriod:view | Thông tin | 1440 | xem | (nghi) Số/ngày "05/12/2026" in 2 lần (nghi trùng): "05/12/2026" và "05/12/2026" [vị trí 2: div[data-slot=catalog-grid] > dl.flex > dd.min-w-0 > span.tabular-nums] | `div[data-slot=catalog-grid] > dl.flex > dd.min-w-0 > span.tabular-nums` | 977,318,82,17 | [ảnh](shots/rec-accountingperiod-view/view-th-ng-tin-1440-light-printedtwice.png) (chỉ trên đĩa) |
| rec:asset:approved | Thông tin | 1440 | xem | (nghi) Số/ngày "02/12/2026" in 3 lần (nghi trùng): "02/12/2026" và "02/12/2026" [vị trí 2: div[data-slot=doc-field] > p.min-h-8] | `div[data-slot=doc-field] > p.min-h-8` | 973,767,216,32 | [ảnh](shots/rec-asset-approved/view-th-ng-tin-1440-light-printedtwice.png) (có trong git) |
| rec:asset:approved | Thông tin | 1440 | xem | (nghi) Số/ngày "10.000.000" in 3 lần (nghi trùng): "10.000.000" và "10.000.000" [vị trí 2: div[data-slot=doc-field] > p.min-h-8] | `div[data-slot=doc-field] > p.min-h-8` | 973,839,448,32 | [ảnh](shots/rec-asset-approved/view-th-ng-tin-1440-light-printedtwice.png) (có trong git) |
| rec:financialReportTemplate:edit | Thông tin | 1440 | soạn | (nghi) Số/ngày "1.000" in 2 lần (nghi trùng): "-1.000" và "(1.000)" [vị trí 2: button[data-slot=toggle-group-item]] | `button[data-slot=toggle-group-item]` | 977,501,61,32 | [ảnh](shots/rec-financialreporttemplate-edit/edit-th-ng-tin-1440-light-printedtwice.png) (chỉ trên đĩa) |
| rec:paymentEntry:approved | Chi tiết | 1440 | xem | (nghi) Số/ngày "06/12/2026" in 2 lần (nghi trùng): "06/12/2026" và "[e2e] REF-1, ngày 06/12/2026" [vị trí 2: dl[data-slot=doc-meta] > div.min-w-0 > dd.text-sm] | `dl[data-slot=doc-meta] > div.min-w-0 > dd.text-sm` | 693,151,177,20 | [ảnh](shots/rec-paymententry-approved/view-chi-ti-t-1440-light-printedtwice.png) (có trong git) |
| rec:processDeferredAccounting:approved | Thông tin | 1440 | xem | (nghi) Số/ngày "04/12/2026" in 2 lần (nghi trùng): "04/12/2026" và "04/12/2026" [vị trí 2: div[data-slot=doc-field] > p.min-h-8] | `div[data-slot=doc-field] > p.min-h-8` | 973,265,448,32 | [ảnh](shots/rec-processdeferredaccounting-approved/view-th-ng-tin-1440-light-printedtwice.png) (chỉ trên đĩa) |

### Luật 18: trường vô nghĩa không vẽ

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:asset:approved | Thông tin | 1440 | xem | Công tắc đang tắt vẫn được vẽ ở màn xem | `span[data-slot=switch]` | 973,582,32,18 | [ảnh](shots/rec-asset-approved/view-th-ng-tin-1440-light-switchoff.png) (có trong git) |

### Luật 20: cỡ chữ trong thang

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:item:view | Thông tin | 1440 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (catalog-view-defaults/p) | `p[data-slot=catalog-view-defaults]` | 307,445,788,18 | [ảnh](shots/_font/12-5px-catalog-view-defaults-p.png) (có trong git) |
| rec:journalEntry:approved | Chi tiết | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-head/span) | `div[data-slot=doc-totals-head] > span.text-2xl` | 1274,150,124,24 | [ảnh](shots/_font/24px-doc-totals-head-span.png) (có trong git) |
| rec:journalEntry:approved | Chi tiết | 1440 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-words/p) | `p[data-slot=doc-totals-words]` | 1112,189,302,45 | [ảnh](shots/_font/12-5px-doc-totals-words-p.png) (có trong git) |
| rec:journalEntry:draft | Chi tiết | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-head/span) | `div[data-slot=doc-totals-head] > span.text-2xl` | 1366,150,32,24 | [ảnh](shots/_font/24px-doc-totals-head-span.png) (có trong git) |
| rec:journalEntry:draft | Chi tiết | 1440 | soạn | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-words/p) | `p[data-slot=doc-totals-words]` | 1112,189,302,45 | [ảnh](shots/_font/12-5px-doc-totals-words-p.png) (có trong git) |
| rec:paymentEntry:approved | Chi tiết | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-head/span) | `div[data-slot=doc-totals-head] > span.text-2xl` | 1296,150,102,24 | [ảnh](shots/_font/24px-doc-totals-head-span.png) (có trong git) |
| rec:paymentEntry:approved | Chi tiết | 1440 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-words/p) | `p[data-slot=doc-totals-words]` | 1112,189,302,45 | [ảnh](shots/_font/12-5px-doc-totals-words-p.png) (có trong git) |
| rec:processDeferredAccounting:approved | Thông tin | 1440 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (deferred-run-bookings/h3) | `section[data-slot=deferred-run-bookings] > h3.text-base` | 973,465,448,25 | [ảnh](shots/_font/17px-deferred-run-bookings-h3.png) (có trong git) |
| rec:processDeferredAccounting:approved | Thông tin | 1440 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (empty-title/div) | `div[data-slot=empty-title]` | 1135,602,125,25 | [ảnh](shots/_font/17px-empty-title-div.png) (có trong git) |

### Luật 24: không thẻ gập ở thân, trường bắt buộc không bị gập

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:account:edit | Thông tin | 1440 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 977,585,446,181 | [ảnh](shots/rec-account-edit/edit-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:account:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 | [ảnh](shots/rec-account-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:account:view | Tệp đính kèm0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:account:view | Bình luận0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:account:view | Nhật ký1 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:accountCategory:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,221,446,94 | [ảnh](shots/rec-accountcategory-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:accountCategory:view | Nhật ký0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,221,446,94 |  |
| rec:accountingDimension:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 | [ảnh](shots/rec-accountingdimension-view/view-th-ng-tin-1440-light-folds.png) (có trong git) |
| rec:accountingDimension:view | Tệp đính kèm0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:accountingDimension:view | Bình luận0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:accountingDimension:view | Nhật ký20 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,440,46 |  |
| rec:accountingDimension:view | Nhật ký20 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=collapsible]` | 977,327,440,24 |  |
| rec:accountingPeriod:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,440,46 | [ảnh](shots/rec-accountingperiod-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:accountingPeriod:view | Tệp đính kèm0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:accountingPeriod:view | Bình luận0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:accountingPeriod:view | Nhật ký1 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:assetCategory:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 | [ảnh](shots/rec-assetcategory-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:assetCategory:view | Tệp đính kèm0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:assetCategory:view | Bình luận0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:assetCategory:view | Nhật ký1 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:assetShiftFactor:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,160 | [ảnh](shots/rec-assetshiftfactor-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:assetShiftFactor:view | Nhật ký1 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,160 |  |
| rec:bank:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,160 | [ảnh](shots/rec-bank-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:bank:view | Nhật ký1 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,160 |  |
| rec:bankAccount:edit | Thông tin | 1440 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 977,713,440,137 | [ảnh](shots/rec-bankaccount-edit/edit-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:bankAccount:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,446,46 | [ảnh](shots/rec-bankaccount-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:bankAccount:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 977,545,446,74 | [ảnh](shots/rec-bankaccount-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:bankAccount:view | Tệp đính kèm0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,446,46 |  |
| rec:bankAccount:view | Bình luận0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,446,46 |  |
| rec:bankAccount:view | Nhật ký2 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,446,46 |  |
| rec:bankAccountBalance:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 | [ảnh](shots/rec-bankaccountbalance-view/view-th-ng-tin-1440-light-folds.png) (có trong git) |
| rec:bankAccountBalance:view | Tệp đính kèm0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:bankAccountBalance:view | Bình luận0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:bankAccountBalance:view | Nhật ký1 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:costCenter:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,160 | [ảnh](shots/rec-costcenter-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:costCenter:view | Nhật ký0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,160 |  |
| rec:currency:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,94 | [ảnh](shots/rec-currency-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:currency:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 977,455,446,130 | [ảnh](shots/rec-currency-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:currency:view | Nhật ký0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,94 |  |
| rec:currencyExchange:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,160 | [ảnh](shots/rec-currencyexchange-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:currencyExchange:view | Nhật ký1 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,160 |  |
| rec:customer:edit | Thông tin | 1440 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 307,63,782,283 | [ảnh](shots/rec-customer-edit/edit-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:customerGroup:edit | Thông tin | 1440 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 977,493,446,169 | [ảnh](shots/rec-customergroup-edit/edit-th-ng-tin-1440-light-folds.png) (có trong git) |
| rec:customerGroup:edit | Nhật ký9 | 1440 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=collapsible]` | 977,257,446,24 |  |
| rec:customerGroup:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,194 | [ảnh](shots/rec-customergroup-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:customerGroup:view | Nhật ký9 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,194 |  |
| rec:customerGroup:view | Nhật ký9 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=collapsible]` | 977,475,446,24 |  |
| rec:dunning:draft | Thông tin | 1440 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 973,725,448,273 | [ảnh](shots/rec-dunning-draft/edit-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:financialReportTemplate:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,440,46 | [ảnh](shots/rec-financialreporttemplate-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:financialReportTemplate:view | Tệp đính kèm0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,446,46 |  |
| rec:financialReportTemplate:view | Bình luận0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,446,46 |  |
| rec:financialReportTemplate:view | Nhật ký0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,446,46 |  |
| rec:fiscalYear:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,94 | [ảnh](shots/rec-fiscalyear-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:fiscalYear:view | Nhật ký0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,94 |  |
| rec:industryType:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,446,94 | [ảnh](shots/rec-industrytype-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:industryType:view | Nhật ký0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,446,94 |  |
| rec:item:edit | Thông tin | 1440 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 307,109,782,121 | [ảnh](shots/rec-item-edit/edit-th-ng-tin-1440-light-folds.png) (có trong git) |
| rec:item:edit | Thông tin | 1440 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "[e2e] TSCĐ UB20-2 7mdw nhóm" [vị trí 2: div[data-slot=doc-fold]] | `button[data-slot=catalog-picker]` | 515,330,366,32 | [ảnh](shots/rec-item-edit/edit-th-ng-tin-1440-light-requiredinfold.png) (có trong git) |
| rec:item:edit | Tệp đính kèm0 | 1440 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "[e2e] TSCĐ UB20-2 7mdw nhóm" [vị trí 2: div[data-slot=doc-fold]] | `button[data-slot=catalog-picker]` | 0,0,0,0 |  |
| rec:item:edit | Bình luận0 | 1440 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "[e2e] TSCĐ UB20-2 7mdw nhóm" [vị trí 2: div[data-slot=doc-fold]] | `button[data-slot=catalog-picker]` | 0,0,0,0 |  |
| rec:item:edit | Nhật ký1 | 1440 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "[e2e] TSCĐ UB20-2 7mdw nhóm" [vị trí 2: div[data-slot=doc-fold]] | `button[data-slot=catalog-picker]` | 0,0,0,0 |  |
| rec:item:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 307,305,788,158 | [ảnh](shots/rec-item-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:itemGroup:edit | Thông tin | 1440 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 977,353,440,777 | [ảnh](shots/rec-itemgroup-edit/edit-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:itemGroup:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,194 | [ảnh](shots/rec-itemgroup-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:itemGroup:view | Nhật ký1 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,194 |  |
| rec:itemTaxTemplate:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,440,46 | [ảnh](shots/rec-itemtaxtemplate-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:itemTaxTemplate:view | Tệp đính kèm0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:itemTaxTemplate:view | Bình luận0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:itemTaxTemplate:view | Nhật ký0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:journalEntry:approved | Chi tiết | 1440 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 307,531,756,116 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-light-folds.png) (có trong git) |
| rec:journalEntry:approved | Nhật ký8 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=collapsible]` | 307,287,1108,24 |  |
| rec:journalEntry:draft | Chi tiết | 1440 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 307,588,750,493 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-light-folds.png) (có trong git) |
| rec:journalEntryTemplate:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,446,46 | [ảnh](shots/rec-journalentrytemplate-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:journalEntryTemplate:view | Tệp đính kèm0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,446,46 |  |
| rec:journalEntryTemplate:view | Bình luận0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,446,46 |  |
| rec:journalEntryTemplate:view | Nhật ký1 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,446,46 |  |
| rec:language:edit | Thông tin | 1440 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 977,471,440,347 | [ảnh](shots/rec-language-edit/edit-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:language:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,160 | [ảnh](shots/rec-language-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:language:view | Nhật ký1 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,160 |  |
| rec:letterHead:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 | [ảnh](shots/rec-letterhead-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:letterHead:view | Tệp đính kèm0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:letterHead:view | Bình luận0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:letterHead:view | Nhật ký1 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:location:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,160 | [ảnh](shots/rec-location-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:location:view | Nhật ký1 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,160 |  |
| rec:marketSegment:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,94 | [ảnh](shots/rec-marketsegment-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:marketSegment:view | Nhật ký0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,94 |  |
| rec:modeOfPayment:edit | Thông tin | 1440 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 977,309,446,137 | [ảnh](shots/rec-modeofpayment-edit/edit-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:modeOfPayment:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,160 | [ảnh](shots/rec-modeofpayment-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:modeOfPayment:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 977,465,446,74 | [ảnh](shots/rec-modeofpayment-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:modeOfPayment:view | Nhật ký2 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,160 |  |
| rec:paymentEntry:approved | Chi tiết | 1440 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 307,518,756,66 | [ảnh](shots/rec-paymententry-approved/view-chi-ti-t-1440-light-folds.png) (có trong git) |
| rec:paymentTerm:edit | Thông tin | 1440 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 977,621,440,367 | [ảnh](shots/rec-paymentterm-edit/edit-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:paymentTerm:edit | Thông tin | 1440 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "ngày" [vị trí 2: div[data-slot=doc-fold]] | `input[data-slot=input-group-control]` | 995,939,152,32 | [ảnh](shots/rec-paymentterm-edit/edit-th-ng-tin-1440-light-requiredinfold.png) (chỉ trên đĩa) |
| rec:paymentTerm:edit | Tệp đính kèm0 | 1440 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "ngày" [vị trí 2: div[data-slot=doc-fold]] | `input[data-slot=input-group-control]` | 0,0,0,0 |  |
| rec:paymentTerm:edit | Bình luận0 | 1440 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "ngày" [vị trí 2: div[data-slot=doc-fold]] | `input[data-slot=input-group-control]` | 0,0,0,0 |  |
| rec:paymentTerm:edit | Nhật ký1 | 1440 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "ngày" [vị trí 2: div[data-slot=doc-fold]] | `input[data-slot=input-group-control]` | 0,0,0,0 |  |
| rec:paymentTerm:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,446,46 | [ảnh](shots/rec-paymentterm-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:paymentTerm:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 977,489,446,262 | [ảnh](shots/rec-paymentterm-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:paymentTerm:view | Tệp đính kèm0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,446,46 |  |
| rec:paymentTerm:view | Bình luận0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,446,46 |  |
| rec:paymentTerm:view | Nhật ký1 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,446,46 |  |
| rec:priceList:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,440,56 | [ảnh](shots/rec-pricelist-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:priceList:view | Tệp đính kèm0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,56 |  |
| rec:priceList:view | Bình luận0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,56 |  |
| rec:priceList:view | Nhật ký1 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,56 |  |
| rec:purchaseTaxesAndChargesTemplate:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 | [ảnh](shots/rec-purchasetaxesandchargestemplate-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:purchaseTaxesAndChargesTemplate:view | Tệp đính kèm0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:purchaseTaxesAndChargesTemplate:view | Bình luận0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:purchaseTaxesAndChargesTemplate:view | Nhật ký0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:supplier:edit | Thông tin | 1440 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 977,965,440,111 | [ảnh](shots/rec-supplier-edit/edit-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:supplier:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,446,56 | [ảnh](shots/rec-supplier-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:supplier:view | Tệp đính kèm0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,446,56 |  |
| rec:supplier:view | Bình luận0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,446,56 |  |
| rec:supplier:view | Nhật ký1 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,195,446,56 |  |
| rec:supplierGroup:edit | Thông tin | 1440 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 977,423,446,169 | [ảnh](shots/rec-suppliergroup-edit/edit-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:supplierGroup:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,126 | [ảnh](shots/rec-suppliergroup-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:supplierGroup:view | Nhật ký0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,126 |  |
| rec:termsAndConditions:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 | [ảnh](shots/rec-termsandconditions-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:termsAndConditions:view | Tệp đính kèm0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:termsAndConditions:view | Bình luận0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:termsAndConditions:view | Nhật ký1 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,46 |  |
| rec:territory:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,194 | [ảnh](shots/rec-territory-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:territory:view | Nhật ký1 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,194 |  |
| rec:uom:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,194 | [ảnh](shots/rec-uom-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:uom:view | Nhật ký1 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,194 |  |
| rec:uomCategory:view | Thông tin | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,94 | [ảnh](shots/rec-uomcategory-view/view-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |
| rec:uomCategory:view | Nhật ký0 | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=record-summary-fold]` | 977,169,446,94 |  |
| rec:warehouse:edit | Thông tin | 1440 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 307,277,788,347 | [ảnh](shots/rec-warehouse-edit/edit-th-ng-tin-1440-light-folds.png) (chỉ trên đĩa) |

### Luật 25: tệp và bình luận là tab

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:accountCategory:view | Thông tin | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,155,63,40 | [ảnh](shots/rec-accountcategory-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:accountCategory:view | Thông tin | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,155,63,40 | [ảnh](shots/rec-accountcategory-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:accountCategory:view | Nhật ký0 | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,155,63,40 |  |
| rec:accountCategory:view | Nhật ký0 | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,155,63,40 |  |
| rec:assetShiftFactor:edit | Thông tin | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-assetshiftfactor-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:assetShiftFactor:edit | Thông tin | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-assetshiftfactor-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:assetShiftFactor:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:assetShiftFactor:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:assetShiftFactor:view | Thông tin | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-assetshiftfactor-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:assetShiftFactor:view | Thông tin | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-assetshiftfactor-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:assetShiftFactor:view | Nhật ký1 | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:assetShiftFactor:view | Nhật ký1 | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:bank:edit | Thông tin | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-bank-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:bank:edit | Thông tin | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-bank-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:bank:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:bank:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:bank:view | Thông tin | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-bank-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:bank:view | Thông tin | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-bank-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:bank:view | Nhật ký1 | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:bank:view | Nhật ký1 | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:bankAccountType:edit | Thông tin | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-bankaccounttype-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:bankAccountType:edit | Thông tin | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-bankaccounttype-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:bankAccountType:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:bankAccountType:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:costCenter:view | Thông tin | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-costcenter-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:costCenter:view | Thông tin | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-costcenter-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:costCenter:view | Nhật ký0 | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:costCenter:view | Nhật ký0 | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:currency:view | Thông tin | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-currency-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:currency:view | Thông tin | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-currency-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:currency:view | Nhật ký0 | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:currency:view | Nhật ký0 | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:currencyExchange:edit | Thông tin | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-currencyexchange-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:currencyExchange:edit | Thông tin | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-currencyexchange-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:currencyExchange:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:currencyExchange:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:currencyExchange:view | Thông tin | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-currencyexchange-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:currencyExchange:view | Thông tin | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-currencyexchange-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:currencyExchange:view | Nhật ký1 | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:currencyExchange:view | Nhật ký1 | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:customerGroup:edit | Thông tin | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký9) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-customergroup-edit/edit-th-ng-tin-1440-light-tabs.png) (có trong git) |
| rec:customerGroup:edit | Thông tin | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký9) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-customergroup-edit/edit-th-ng-tin-1440-light-tabs.png) (có trong git) |
| rec:customerGroup:edit | Nhật ký9 | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký9) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:customerGroup:edit | Nhật ký9 | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký9) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:customerGroup:view | Thông tin | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký9) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-customergroup-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:customerGroup:view | Thông tin | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký9) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-customergroup-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:customerGroup:view | Nhật ký9 | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký9) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:customerGroup:view | Nhật ký9 | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký9) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:financeBook:edit | Thông tin | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-financebook-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:financeBook:edit | Thông tin | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-financebook-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:financeBook:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:financeBook:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:fiscalYear:view | Thông tin | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-fiscalyear-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:fiscalYear:view | Thông tin | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-fiscalyear-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:fiscalYear:view | Nhật ký0 | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:fiscalYear:view | Nhật ký0 | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:industryType:edit | Thông tin | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,129,63,40 | [ảnh](shots/rec-industrytype-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:industryType:edit | Thông tin | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,129,63,40 | [ảnh](shots/rec-industrytype-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:industryType:edit | Nhật ký0 | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,129,63,40 |  |
| rec:industryType:edit | Nhật ký0 | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,129,63,40 |  |
| rec:industryType:view | Thông tin | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,129,63,40 | [ảnh](shots/rec-industrytype-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:industryType:view | Thông tin | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,129,63,40 | [ảnh](shots/rec-industrytype-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:industryType:view | Nhật ký0 | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,129,63,40 |  |
| rec:industryType:view | Nhật ký0 | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,129,63,40 |  |
| rec:itemGroup:edit | Thông tin | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-itemgroup-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:itemGroup:edit | Thông tin | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-itemgroup-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:itemGroup:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:itemGroup:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:itemGroup:view | Thông tin | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-itemgroup-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:itemGroup:view | Thông tin | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-itemgroup-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:itemGroup:view | Nhật ký1 | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:itemGroup:view | Nhật ký1 | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:language:edit | Thông tin | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-language-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:language:edit | Thông tin | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-language-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:language:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:language:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:language:view | Thông tin | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-language-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:language:view | Thông tin | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-language-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:language:view | Nhật ký1 | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:language:view | Nhật ký1 | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:location:view | Thông tin | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-location-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:location:view | Thông tin | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-location-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:location:view | Nhật ký1 | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:location:view | Nhật ký1 | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:marketSegment:edit | Thông tin | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-marketsegment-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:marketSegment:edit | Thông tin | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-marketsegment-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:marketSegment:edit | Nhật ký0 | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:marketSegment:edit | Nhật ký0 | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:marketSegment:view | Thông tin | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-marketsegment-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:marketSegment:view | Thông tin | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-marketsegment-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:marketSegment:view | Nhật ký0 | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:marketSegment:view | Nhật ký0 | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:modeOfPayment:edit | Thông tin | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký2) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-modeofpayment-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:modeOfPayment:edit | Thông tin | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký2) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-modeofpayment-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:modeOfPayment:edit | Nhật ký2 | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký2) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:modeOfPayment:edit | Nhật ký2 | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký2) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:modeOfPayment:view | Thông tin | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký2) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-modeofpayment-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:modeOfPayment:view | Thông tin | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký2) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-modeofpayment-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:modeOfPayment:view | Nhật ký2 | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký2) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:modeOfPayment:view | Nhật ký2 | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký2) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:printHeading:edit | Thông tin | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-printheading-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:printHeading:edit | Thông tin | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-printheading-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:printHeading:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:printHeading:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:supplierGroup:edit | Thông tin | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-suppliergroup-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:supplierGroup:edit | Thông tin | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-suppliergroup-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:supplierGroup:edit | Nhật ký0 | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:supplierGroup:edit | Nhật ký0 | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:supplierGroup:view | Thông tin | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-suppliergroup-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:supplierGroup:view | Thông tin | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-suppliergroup-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:supplierGroup:view | Nhật ký0 | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:supplierGroup:view | Nhật ký0 | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:taxCategory:edit | Thông tin | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-taxcategory-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:taxCategory:edit | Thông tin | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-taxcategory-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:taxCategory:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:taxCategory:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:territory:edit | Thông tin | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-territory-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:territory:edit | Thông tin | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 | [ảnh](shots/rec-territory-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:territory:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:territory:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 785,63,63,40 |  |
| rec:territory:view | Thông tin | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-territory-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:territory:view | Thông tin | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-territory-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:territory:view | Nhật ký1 | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:territory:view | Nhật ký1 | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:uom:edit | Thông tin | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-uom-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:uom:edit | Thông tin | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-uom-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:uom:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:uom:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:uom:view | Thông tin | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-uom-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:uom:view | Thông tin | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-uom-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:uom:view | Nhật ký1 | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:uom:view | Nhật ký1 | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:uomCategory:edit | Thông tin | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-uomcategory-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:uomCategory:edit | Thông tin | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-uomcategory-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:uomCategory:edit | Nhật ký0 | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:uomCategory:edit | Nhật ký0 | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:uomCategory:view | Thông tin | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-uomcategory-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:uomCategory:view | Thông tin | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 | [ảnh](shots/rec-uomcategory-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:uomCategory:view | Nhật ký0 | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:uomCategory:view | Nhật ký0 | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký0) | `button[data-slot=tabs-trigger]` | 969,103,63,40 |  |
| rec:warehouse:edit | Thông tin | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 299,63,63,40 | [ảnh](shots/rec-warehouse-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:warehouse:edit | Thông tin | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 299,63,63,40 | [ảnh](shots/rec-warehouse-edit/edit-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:warehouse:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 299,63,63,40 |  |
| rec:warehouse:edit | Nhật ký1 | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 299,63,63,40 |  |
| rec:warehouse:view | Thông tin | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 299,63,63,40 | [ảnh](shots/rec-warehouse-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:warehouse:view | Thông tin | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 299,63,63,40 | [ảnh](shots/rec-warehouse-view/view-th-ng-tin-1440-light-tabs.png) (chỉ trên đĩa) |
| rec:warehouse:view | Nhật ký1 | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 299,63,63,40 |  |
| rec:warehouse:view | Nhật ký1 | 1440 | xem | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký1) | `button[data-slot=tabs-trigger]` | 299,63,63,40 |  |

### Luật 27: không có cột trống

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:journalEntry:approved | Chi tiết | 1440 | xem | (nghi) Cột phải chỉ có 2 khối, dưới trống 64% chiều cao (luật 27: trên 60%) | `div[data-slot=document-totals-slot]` | 1103,127,320,772 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-light-emptycolumn.png) (có trong git) |
| rec:journalEntry:draft | Chi tiết | 1440 | soạn | (nghi) Cột phải chỉ có 2 khối, dưới trống 61% chiều cao (luật 27: trên 60%) | `div[data-slot=document-totals-slot]` | 1103,127,320,708 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-light-emptycolumn.png) (có trong git) |
| rec:paymentEntry:approved | Chi tiết | 1440 | xem | (nghi) Cột phải chỉ có 2 khối, dưới trống 64% chiều cao (luật 27: trên 60%) | `div[data-slot=document-totals-slot]` | 1103,127,320,772 | [ảnh](shots/rec-paymententry-approved/view-chi-ti-t-1440-light-emptycolumn.png) (có trong git) |

### Luật 28: chế độ xem không trộn ô nhập với chữ (nghi)

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:journalEntry:approved | Chi tiết | 1440 | xem | (nghi) Chế độ xem trộn ô nhập cỡ đầy với chữ chỉ đọc trong một lưới (luật 28) | `textarea[data-slot=textarea]` | 693,151,370,54 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-light-readviewinputs.png) (có trong git) |
| rec:paymentEntry:approved | Chi tiết | 1440 | xem | (nghi) Chế độ xem trộn ô nhập cỡ đầy với chữ chỉ đọc trong một lưới (luật 28) | `textarea[data-slot=textarea]` | 500,251,370,36 | [ảnh](shots/rec-paymententry-approved/view-chi-ti-t-1440-light-readviewinputs.png) (có trong git) |

### Luật 32: ô sửa được trông sửa được, ô khoá trông bị khoá

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:exchangeRateRevaluation:draft | Thông tin | 1440 | soạn | (nghi) Ô khoá hoặc chỉ đọc vẽ như ô nhập mà không có ổ khoá (luật 32) | `input[data-slot=input]` | 973,285,454,32 | [ảnh](shots/rec-exchangeraterevaluation-draft/edit-th-ng-tin-1440-light-inputsurface.png) (chỉ trên đĩa) |
| rec:journalEntry:draft | Chi tiết | 1440 | soạn | (nghi) Ô khoá hoặc chỉ đọc vẽ như ô nhập mà không có ổ khoá (luật 32) | `textarea[data-slot=textarea]` | 324,818,716,56 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-light-inputsurface.png) (có trong git) |

### 35

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:bankAccountBalance:edit | Thông tin | 1440 | soạn | Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) | `div[data-slot=route-overlay-body]` | 961,1,478,898 | [ảnh](shots/rec-bankaccountbalance-edit/edit-th-ng-tin-1440-light-tabstrip.png) (chỉ trên đĩa) |
| rec:bankAccountBalance:edit | Tệp đính kèm0 | 1440 | soạn | Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) | `div[data-slot=route-overlay-body]` | 961,1,478,898 |  |
| rec:bankAccountBalance:edit | Bình luận0 | 1440 | soạn | Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) | `div[data-slot=route-overlay-body]` | 961,1,478,898 |  |
| rec:bankAccountBalance:edit | Nhật ký1 | 1440 | soạn | Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) | `div[data-slot=route-overlay-body]` | 961,1,478,898 |  |
| rec:bankAccountBalance:view | Thông tin | 1440 | xem | Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) | `div[data-slot=route-overlay-body]` | 961,1,478,898 | [ảnh](shots/rec-bankaccountbalance-view/view-th-ng-tin-1440-light-tabstrip.png) (có trong git) |
| rec:bankAccountBalance:view | Tệp đính kèm0 | 1440 | xem | Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) | `div[data-slot=route-overlay-body]` | 961,1,478,898 |  |
| rec:bankAccountBalance:view | Bình luận0 | 1440 | xem | Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) | `div[data-slot=route-overlay-body]` | 961,1,478,898 |  |
| rec:bankAccountBalance:view | Nhật ký1 | 1440 | xem | Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) | `div[data-slot=route-overlay-body]` | 961,1,478,898 |  |
