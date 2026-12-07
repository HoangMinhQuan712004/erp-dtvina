# Báo cáo máy chấm giao diện, wave5a

Chạy trên https://erpc.superbai.io/main. 45 màn, 371 tổ hợp (màn × tab × độ rộng × giao diện × chế độ), 13 phút. 4 lỗi riêng biệt (đã gộp hàng lặp và độ rộng), 0 chắc chắn, 4 nghi.

## Tổng số lỗi theo luật

| Luật | Lỗi | Chắc chắn | Nghi | Số lần lặp cộng dồn |
| --- | ---: | ---: | ---: | ---: |
| Luật 16: đoạn dài căn trái | 1 | 0 | 1 | 1 |
| Luật 17: mỗi thông tin một lần | 3 | 0 | 3 | 3 |

## Tổng số lỗi theo màn

| Màn | Lỗi | Chắc chắn | Luật vi phạm |
| --- | ---: | ---: | --- |
| rec:subscription:view | 2 | 0 | 17 |
| rec:subscription:edit | 1 | 0 | 16 |
| rec:autoRepeat:view | 1 | 0 | 17 |

## Luật 20: nhóm cỡ chữ ngoài thang (để quyết: thêm vào thang hay sửa)

Không có.

## Luật 33: cùng một thứ cùng một tên (thống kê theo loại màn)

| Loại màn | Thứ | Tên | Số màn | Màn mẫu | Khác nhau? |
| --- | --- | --- | ---: | --- | --- |
| approved | nút xác nhận | Đã duyệt | 5 | rec:asset:approved, rec:assetMovement:approved, rec:processDeferredAccounting:approved | không |
| approved | tab đầu | Thông tin | 3 | rec:asset:approved, rec:processDeferredAccounting:approved, rec:processSubscription:approved | CÓ (3 tên) |
| approved | tab đầu | Tài sản chuyển | 1 | rec:assetMovement:approved | CÓ (3 tên) |
| approved | tab đầu | Khoản đã bỏ đối chiếu | 1 | rec:unreconcilePayment:approved | CÓ (3 tên) |
| draft | nút lưu | Lưu nháp | 8 | rec:asset:draft, rec:bankGuarantee:draft, rec:budget:draft | CÓ (2 tên) |
| draft | nút lưu | Lưu | 6 | rec:assetCapitalization:draft, rec:assetMaintenanceLog:draft, rec:assetRepair:draft | CÓ (2 tên) |
| draft | nút xác nhận | Xác nhận | 14 | rec:asset:draft, rec:assetCapitalization:draft, rec:assetMaintenanceLog:draft | không |
| draft | tab đầu | Thông tin | 7 | rec:asset:draft, rec:assetMaintenanceLog:draft, rec:assetValueAdjustment:draft | CÓ (7 tên) |
| draft | tab đầu | Chứng từ | 2 | rec:repostAccountingLedger:draft, rec:repostPaymentLedger:draft | CÓ (7 tên) |
| draft | tab đầu | Tài sản và dịch vụ | 1 | rec:assetCapitalization:draft | CÓ (7 tên) |
| draft | tab đầu | Hoá đơn sửa chữa | 1 | rec:assetRepair:draft | CÓ (7 tên) |
| draft | tab đầu | Khoản quá hạn | 1 | rec:dunning:draft | CÓ (7 tên) |
| draft | tab đầu | Số dư ngoại tệ | 1 | rec:exchangeRateRevaluation:draft | CÓ (7 tên) |
| draft | tab đầu | Lịch thanh toán | 1 | rec:paymentRequest:draft | CÓ (7 tên) |
| khác | nút lưu | Lưu | 7 | rec:accountingDimensionFilter:edit, rec:assetMaintenance:edit, rec:autoRepeat:edit | không |
| khác | tab đầu | Thông tin | 14 | rec:accountingDimensionFilter:edit, rec:accountingDimensionFilter:view, rec:assetMaintenance:edit | CÓ (2 tên) |
| khác | tab đầu | Tài khoản gộp vào | 1 | rec:ledgerMerge:view | CÓ (2 tên) |

## Staging không sẵn sàng (không phải lỗi của màn, chạy lại khi staging ổn)

Không có.

## Màn không mở được hoặc không đo được

- rec:assetCapitalization:any (light-desktop): bản ghi mở thẳng ở chế độ soạn
- rec:assetMaintenanceLog:any (light-desktop): bản ghi mở thẳng ở chế độ soạn
- rec:assetRepair:any (light-desktop): bản ghi mở thẳng ở chế độ soạn
- rec:assetValueAdjustment:any (light-desktop): bản ghi mở thẳng ở chế độ soạn
- rec:bankGuarantee:any (light-desktop): bản ghi mở thẳng ở chế độ soạn
- rec:budget:any (light-desktop): bản ghi mở thẳng ở chế độ soạn
- rec:exchangeRateRevaluation:any (light-desktop): bản ghi mở thẳng ở chế độ soạn
- rec:ledgerMerge:edit (light-desktop): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:repostAccountingLedger:any (light-desktop): bản ghi mở thẳng ở chế độ soạn
- rec:repostPaymentLedger:any (light-desktop): bản ghi mở thẳng ở chế độ soạn
- rec:unreconcilePayment:draft (light-desktop): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
- rec:assetCapitalization:any (light-touch): bản ghi mở thẳng ở chế độ soạn
- rec:assetMaintenanceLog:any (light-touch): bản ghi mở thẳng ở chế độ soạn
- rec:assetRepair:any (light-touch): bản ghi mở thẳng ở chế độ soạn
- rec:assetValueAdjustment:any (light-touch): bản ghi mở thẳng ở chế độ soạn
- rec:bankGuarantee:any (light-touch): bản ghi mở thẳng ở chế độ soạn
- rec:budget:any (light-touch): bản ghi mở thẳng ở chế độ soạn
- rec:exchangeRateRevaluation:any (light-touch): bản ghi mở thẳng ở chế độ soạn
- rec:ledgerMerge:edit (light-touch): không mở được chế độ soạn (không phải nháp và không có nút Sửa)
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
| rec:subscription:edit | Thông tin | 1780, 1440, 1024 | soạn | (nghi) Đoạn chữ nhiều dòng căn phải (luật: căn trái dưới nhãn) | `section[data-slot=lines-editor] > div.min-w-0 > div.grid > span.relative` | 1244,861,128,28 | [ảnh](shots/rec-subscription-edit/edit-th-ng-tin-1780-light-align.png) (chỉ trên đĩa) |

### Luật 17: mỗi thông tin một lần

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:autoRepeat:view | Lịch dự kiến | 390 | xem | (nghi) Số/ngày "07/01/2027" in 2 lần (nghi trùng): "07/01/2027" và "Thứ Năm, 07/01/2027" [vị trí 2: ul.flex > li.flex > span.min-w-0 > span] | `section[data-slot=record-block] > dl.grid > dd.flex > span.tabular-nums` | 149,187,82,20 | [ảnh](shots/rec-autorepeat-view/view-l-ch-d-ki-n-390-light-printedtwice.png) (chỉ trên đĩa) |
| rec:subscription:view | Thông tin | 1780, 1440 | xem | (nghi) Số/ngày "07/12/2026" in 2 lần (nghi trùng): "07/12/2026" và "07/12/2026 đến 06/01/2027" [vị trí 2: section[data-slot=record-block] > dl.grid > dd.flex > span.tabular-nums] | `div[data-slot=catalog-grid] > dl.flex > dd.min-w-0 > span.tabular-nums` | 1327,138,82,17 | [ảnh](shots/rec-subscription-view/view-th-ng-tin-1780-light-printedtwice.png) (chỉ trên đĩa) |
| rec:subscription:view | Thông tin | 1024, 768, 390 | xem | (nghi) Số/ngày "07/12/2026" in 2 lần (nghi trùng): "07/12/2026 đến 06/01/2027" và "07/12/2026" [vị trí 2: div[data-slot=catalog-grid] > dl.flex > dd.min-w-0 > span.tabular-nums] | `section[data-slot=record-block] > dl.grid > dd.flex > span.tabular-nums` | 413,187,197,20 |  |
