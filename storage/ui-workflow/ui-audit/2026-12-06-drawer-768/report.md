# Báo cáo máy chấm giao diện, 2026-12-06-drawer-768

Chạy trên https://erpc.superbai.io/main. 6 màn, 16 tổ hợp (màn × tab × độ rộng × giao diện × chế độ), 2 phút. 140 lỗi riêng biệt (đã gộp hàng lặp và độ rộng), 107 chắc chắn, 33 nghi.

## Tổng số lỗi theo luật

| Luật | Lỗi | Chắc chắn | Nghi | Số lần lặp cộng dồn |
| --- | ---: | ---: | ---: | ---: |
| Luật 5: tab nói số đếm | 28 | 0 | 28 | 28 |
| Luật 17: mỗi thông tin một lần | 1 | 0 | 1 | 1 |
| Luật 20: cỡ chữ trong thang | 24 | 24 | 0 | 24 |
| Luật 22: không cắt chữ, kích thước hàng | 2 | 2 | 0 | 2 |
| Luật 23: ô nhập một chiều cao | 2 | 2 | 0 | 2 |
| Luật 24: không thẻ gập ở thân, trường bắt buộc không bị gập | 12 | 12 | 0 | 12 |
| Luật 25: tệp và bình luận là tab | 56 | 56 | 0 | 56 |
| Luật 27: không có cột trống | 2 | 2 | 0 | 2 |
| Luật 28: chế độ xem không trộn ô nhập với chữ (nghi) | 2 | 0 | 2 | 2 |
| Luật 30: một căn dòng cho mỗi hàng bảng | 3 | 3 | 0 | 5 |
| Luật 32: ô sửa được trông sửa được, ô khoá trông bị khoá | 8 | 6 | 2 | 16 |

## Tổng số lỗi theo màn

| Màn | Lỗi | Chắc chắn | Luật vi phạm |
| --- | ---: | ---: | --- |
| rec:salesInvoice:draft | 36 | 30 | 5, 20, 22, 23, 24, 25, 30, 32 |
| rec:salesInvoice:approved | 28 | 20 | 5, 17, 20, 22, 24, 25, 28, 30 |
| rec:journalEntry:approved | 26 | 19 | 5, 20, 24, 25, 27, 28, 30, 32 |
| rec:journalEntry:draft | 25 | 18 | 5, 20, 23, 24, 25, 27, 32 |
| rec:dunning:draft | 13 | 11 | 5, 20, 24, 25, 32 |
| rec:exchangeRateRevaluation:draft | 12 | 9 | 5, 20, 25, 32 |

## Luật 20: nhóm cỡ chữ ngoài thang (để quyết: thêm vào thang hay sửa)

| Cỡ chữ | Thành phần (data-slot / thẻ) | Số phần tử | Số màn | Ví dụ chữ | Màn mẫu | Ảnh |
| --- | --- | ---: | ---: | --- | --- | --- |
| 24px | record-header/h1 | 16 | 6 | NN-12-26-0020 | rec:dunning:draft | [ảnh](shots/_font/24px-record-header-h1.png) (có trong git) |
| 24px | doc-totals-head/span | 4 | 4 | 5.000.000 | rec:journalEntry:approved | [ảnh](shots/_font/24px-doc-totals-head-span.png) (có trong git) |
| 12.5px | doc-totals-words/p | 4 | 4 | Bằng chữ: Năm triệu đồng chẵn | rec:journalEntry:approved | [ảnh](shots/_font/12-5px-doc-totals-words-p.png) (có trong git) |

## Luật 33: cùng một thứ cùng một tên (thống kê theo loại màn)

| Loại màn | Thứ | Tên | Số màn | Màn mẫu | Khác nhau? |
| --- | --- | --- | ---: | --- | --- |
| approved | nút xác nhận | Đã duyệt | 1 | rec:journalEntry:approved | không |
| approved | tab đầu | Chi tiết | 2 | rec:journalEntry:approved, rec:salesInvoice:approved | không |
| draft | nút lưu | Lưu nháp | 3 | rec:dunning:draft, rec:exchangeRateRevaluation:draft, rec:journalEntry:draft | CÓ (2 tên) |
| draft | nút lưu | Lưu hoá đơn | 1 | rec:salesInvoice:draft | CÓ (2 tên) |
| draft | nút xác nhận | Xác nhận | 4 | rec:dunning:draft, rec:exchangeRateRevaluation:draft, rec:journalEntry:draft | không |
| draft | tab đầu | Thông tin | 2 | rec:dunning:draft, rec:exchangeRateRevaluation:draft | CÓ (2 tên) |
| draft | tab đầu | Chi tiết | 2 | rec:journalEntry:draft, rec:salesInvoice:draft | CÓ (2 tên) |

## Staging không sẵn sàng (không phải lỗi của màn, chạy lại khi staging ổn)

Không có.

## Màn không mở được hoặc không đo được

Không có.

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

### Luật 5: tab nói số đếm

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:dunning:draft | Thông tin | 1440 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 772,69,52,40 | [ảnh](shots/rec-dunning-draft/edit-th-ng-tin-1440-light-tabs.png) (có trong git) |
| rec:dunning:draft | Nhật ký | 1440 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 772,69,52,40 |  |
| rec:exchangeRateRevaluation:draft | Thông tin | 1440 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 772,69,52,40 | [ảnh](shots/rec-exchangeraterevaluation-draft/edit-th-ng-tin-1440-light-tabs.png) (có trong git) |
| rec:exchangeRateRevaluation:draft | Nhật ký | 1440 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 772,69,52,40 |  |
| rec:journalEntry:approved | Chi tiết | 1440 | xem | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-light-tabs.png) (có trong git) |
| rec:journalEntry:approved | Chi tiết | 1440 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-light-tabs.png) (có trong git) |
| rec:journalEntry:approved | Bút toán | 1440 | xem | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 |  |
| rec:journalEntry:approved | Bút toán | 1440 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 |  |
| rec:journalEntry:approved | Nhật ký | 1440 | xem | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 |  |
| rec:journalEntry:approved | Nhật ký | 1440 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 |  |
| rec:journalEntry:draft | Chi tiết | 1440 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-light-tabs.png) (có trong git) |
| rec:journalEntry:draft | Chi tiết | 1440 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-light-tabs.png) (có trong git) |
| rec:journalEntry:draft | Bút toán | 1440 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 |  |
| rec:journalEntry:draft | Bút toán | 1440 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 |  |
| rec:journalEntry:draft | Nhật ký | 1440 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 |  |
| rec:journalEntry:draft | Nhật ký | 1440 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 |  |
| rec:salesInvoice:approved | Chi tiết | 1440 | xem | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 757,95,55,40 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-light-tabs.png) (có trong git) |
| rec:salesInvoice:approved | Chi tiết | 1440 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 832,95,52,40 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-light-tabs.png) (có trong git) |
| rec:salesInvoice:approved | Bút toán | 1440 | xem | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 757,69,55,40 |  |
| rec:salesInvoice:approved | Bút toán | 1440 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 832,69,52,40 |  |
| rec:salesInvoice:approved | Nhật ký | 1440 | xem | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 757,69,55,40 |  |
| rec:salesInvoice:approved | Nhật ký | 1440 | xem | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 832,69,52,40 |  |
| rec:salesInvoice:draft | Chi tiết | 1440 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 757,69,55,40 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-light-tabs.png) (có trong git) |
| rec:salesInvoice:draft | Chi tiết | 1440 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 832,69,52,40 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-light-tabs.png) (có trong git) |
| rec:salesInvoice:draft | Bút toán | 1440 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 757,69,55,40 |  |
| rec:salesInvoice:draft | Bút toán | 1440 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 832,69,52,40 |  |
| rec:salesInvoice:draft | Nhật ký | 1440 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 757,69,55,40 |  |
| rec:salesInvoice:draft | Nhật ký | 1440 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 832,69,52,40 |  |

### Luật 17: mỗi thông tin một lần

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:salesInvoice:approved | Chi tiết | 1440 | xem | (nghi) Số/ngày "06/12/2026" in 2 lần (nghi trùng): "06/12/2026" và "06/12/2026" [vị trí 2: dl[data-slot=doc-meta] > div.min-w-0 > dd.text-sm] | `dl[data-slot=doc-meta] > div.min-w-0 > dd.text-sm` | 1061,181,166,20 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-light-printedtwice.png) (có trong git) |

### Luật 20: cỡ chữ trong thang

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:dunning:draft | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (record-header/h1) | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 789,29,180,32 | [ảnh](shots/_font/24px-record-header-h1.png) (có trong git) |
| rec:dunning:draft | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (record-header/h1) | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 789,29,180,32 | [ảnh](shots/_font/24px-record-header-h1.png) (có trong git) |
| rec:exchangeRateRevaluation:draft | Thông tin | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (record-header/h1) | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 789,29,195,32 | [ảnh](shots/_font/24px-record-header-h1.png) (có trong git) |
| rec:exchangeRateRevaluation:draft | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (record-header/h1) | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 789,29,195,32 | [ảnh](shots/_font/24px-record-header-h1.png) (có trong git) |
| rec:journalEntry:approved | Chi tiết | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (record-header/h1) | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,200,32 | [ảnh](shots/_font/24px-record-header-h1.png) (có trong git) |
| rec:journalEntry:approved | Chi tiết | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-head/span) | `div[data-slot=doc-totals-head] > span.text-2xl` | 1274,154,124,24 | [ảnh](shots/_font/24px-doc-totals-head-span.png) (có trong git) |
| rec:journalEntry:approved | Chi tiết | 1440 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-words/p) | `p[data-slot=doc-totals-words]` | 1112,193,302,45 | [ảnh](shots/_font/12-5px-doc-totals-words-p.png) (có trong git) |
| rec:journalEntry:approved | Bút toán | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (record-header/h1) | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,200,32 | [ảnh](shots/_font/24px-record-header-h1.png) (có trong git) |
| rec:journalEntry:approved | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (record-header/h1) | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,200,32 | [ảnh](shots/_font/24px-record-header-h1.png) (có trong git) |
| rec:journalEntry:draft | Chi tiết | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (record-header/h1) | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,198,32 | [ảnh](shots/_font/24px-record-header-h1.png) (có trong git) |
| rec:journalEntry:draft | Chi tiết | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-head/span) | `div[data-slot=doc-totals-head] > span.text-2xl` | 1366,154,32,24 | [ảnh](shots/_font/24px-doc-totals-head-span.png) (có trong git) |
| rec:journalEntry:draft | Chi tiết | 1440 | soạn | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-words/p) | `p[data-slot=doc-totals-words]` | 1112,193,302,45 | [ảnh](shots/_font/12-5px-doc-totals-words-p.png) (có trong git) |
| rec:journalEntry:draft | Bút toán | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (record-header/h1) | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,198,32 | [ảnh](shots/_font/24px-record-header-h1.png) (có trong git) |
| rec:journalEntry:draft | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (record-header/h1) | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,198,32 | [ảnh](shots/_font/24px-record-header-h1.png) (có trong git) |
| rec:salesInvoice:approved | Chi tiết | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (record-header/h1) | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 789,29,198,32 | [ảnh](shots/_font/24px-record-header-h1.png) (có trong git) |
| rec:salesInvoice:approved | Chi tiết | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-head/span) | `div[data-slot=doc-totals-head] > span.text-2xl` | 1268,521,124,24 | [ảnh](shots/_font/24px-doc-totals-head-span.png) (có trong git) |
| rec:salesInvoice:approved | Chi tiết | 1440 | xem | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-words/p) | `p[data-slot=doc-totals-words]` | 698,560,710,45 | [ảnh](shots/_font/12-5px-doc-totals-words-p.png) (có trong git) |
| rec:salesInvoice:approved | Bút toán | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (record-header/h1) | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 789,29,198,32 | [ảnh](shots/_font/24px-record-header-h1.png) (có trong git) |
| rec:salesInvoice:approved | Nhật ký | 1440 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (record-header/h1) | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 789,29,198,32 | [ảnh](shots/_font/24px-record-header-h1.png) (có trong git) |
| rec:salesInvoice:draft | Chi tiết | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (record-header/h1) | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 789,29,199,32 | [ảnh](shots/_font/24px-record-header-h1.png) (có trong git) |
| rec:salesInvoice:draft | Chi tiết | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-head/span) | `div[data-slot=doc-totals-head] > span.text-2xl` | 1322,629,70,24 | [ảnh](shots/_font/24px-doc-totals-head-span.png) (có trong git) |
| rec:salesInvoice:draft | Chi tiết | 1440 | soạn | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 (doc-totals-words/p) | `p[data-slot=doc-totals-words]` | 698,893,710,45 | [ảnh](shots/_font/12-5px-doc-totals-words-p.png) (có trong git) |
| rec:salesInvoice:draft | Bút toán | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (record-header/h1) | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 789,29,199,32 | [ảnh](shots/_font/24px-record-header-h1.png) (có trong git) |
| rec:salesInvoice:draft | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (record-header/h1) | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 789,29,199,32 | [ảnh](shots/_font/24px-record-header-h1.png) (có trong git) |

### Luật 22: không cắt chữ, kích thước hàng

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:salesInvoice:approved | Bút toán | 1440 | xem | Hàng thấp nhất của bảng cao 46px, luật 32px | `tr[data-slot=table-row]` | 698,174,716,46 | [ảnh](shots/rec-salesinvoice-approved/view-b-t-to-n-1440-light-rowsize.png) (có trong git) |
| rec:salesInvoice:draft | Bút toán | 1440 | soạn | Hàng thấp nhất của bảng cao 46px, luật 32px | `tr[data-slot=table-row]` | 698,206,716,46 | [ảnh](shots/rec-salesinvoice-draft/edit-b-t-to-n-1440-light-rowsize.png) (có trong git) |

### Luật 23: ô nhập một chiều cao

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:journalEntry:draft | Chi tiết | 1440 | soạn | Ô nhập trong một hàng lệch nhau: cao 32 đến 50px, tâm lệch 0px | `button[data-slot=catalog-picker]` | 379,470,260,50 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-light-inputheights.png) (có trong git) |
| rec:salesInvoice:draft | Chi tiết | 1440 | soạn | Ô nhập trong một hàng lệch nhau: cao 32 đến 50px, tâm lệch 0px | `button[data-slot=catalog-picker]` | 786,1344,165,50 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-light-inputheights.png) (có trong git) |

### Luật 24: không thẻ gập ở thân, trường bắt buộc không bị gập

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:dunning:draft | Thông tin | 1440 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 697,481,712,273 | [ảnh](shots/rec-dunning-draft/edit-th-ng-tin-1440-light-folds.png) (có trong git) |
| rec:journalEntry:approved | Chi tiết | 1440 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 307,535,750,116 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-light-folds.png) (có trong git) |
| rec:journalEntry:approved | Nhật ký | 1440 | xem | Thẻ gập trong thân màn hình | `div[data-slot=collapsible]` | 307,291,1108,24 |  |
| rec:journalEntry:draft | Chi tiết | 1440 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 307,593,750,493 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-light-folds.png) (có trong git) |
| rec:salesInvoice:approved | Chi tiết | 1440 | xem | Thẻ gập trong thân màn hình | `section[data-slot=doc-fold]` | 697,628,712,86 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-light-folds.png) (có trong git) |
| rec:salesInvoice:draft | Chi tiết | 1440 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 697,961,712,193 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-light-folds.png) (có trong git) |
| rec:salesInvoice:draft | Chi tiết | 1440 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "Tài khoản phải thu*Bắt buộc131Phải thu c" [vị trí 2: div[data-slot=doc-fold]] | `div[data-slot=doc-field]` | 714,1661,331,58 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-light-requiredinfold.png) (có trong git) |
| rec:salesInvoice:draft | Chi tiết | 1440 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "Bảng giá*Bắt buộcChọn bảng giá" [vị trí 2: div[data-slot=doc-fold]] | `div[data-slot=doc-field]` | 1061,2050,331,58 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-light-requiredinfold.png) (có trong git) |
| rec:salesInvoice:draft | Bút toán | 1440 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "Tài khoản phải thu*Bắt buộc131Phải thu c" [vị trí 2: div[data-slot=doc-fold]] | `div[data-slot=doc-field]` | 0,0,0,0 |  |
| rec:salesInvoice:draft | Bút toán | 1440 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "Bảng giá*Bắt buộcChọn bảng giá" [vị trí 2: div[data-slot=doc-fold]] | `div[data-slot=doc-field]` | 0,0,0,0 |  |
| rec:salesInvoice:draft | Nhật ký | 1440 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "Tài khoản phải thu*Bắt buộc131Phải thu c" [vị trí 2: div[data-slot=doc-fold]] | `div[data-slot=doc-field]` | 0,0,0,0 |  |
| rec:salesInvoice:draft | Nhật ký | 1440 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "Bảng giá*Bắt buộcChọn bảng giá" [vị trí 2: div[data-slot=doc-fold]] | `div[data-slot=doc-field]` | 0,0,0,0 |  |

### Luật 25: tệp và bình luận là tab

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:dunning:draft | Thông tin | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 697,1084,712,77 | [ảnh](shots/rec-dunning-draft/edit-th-ng-tin-1440-light-files.png) (có trong git) |
| rec:dunning:draft | Thông tin | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 697,1185,712,123 | [ảnh](shots/rec-dunning-draft/edit-th-ng-tin-1440-light-files.png) (có trong git) |
| rec:dunning:draft | Thông tin | 1440 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 697,972,712,88 | [ảnh](shots/rec-dunning-draft/edit-th-ng-tin-1440-light-files.png) (có trong git) |
| rec:dunning:draft | Thông tin | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 689,69,63,40 | [ảnh](shots/rec-dunning-draft/edit-th-ng-tin-1440-light-tabs.png) (có trong git) |
| rec:dunning:draft | Thông tin | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 689,69,63,40 | [ảnh](shots/rec-dunning-draft/edit-th-ng-tin-1440-light-tabs.png) (có trong git) |
| rec:dunning:draft | Nhật ký | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 689,69,63,40 |  |
| rec:dunning:draft | Nhật ký | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 689,69,63,40 |  |
| rec:exchangeRateRevaluation:draft | Thông tin | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 697,483,718,77 | [ảnh](shots/rec-exchangeraterevaluation-draft/edit-th-ng-tin-1440-light-files.png) (có trong git) |
| rec:exchangeRateRevaluation:draft | Thông tin | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 697,584,718,123 | [ảnh](shots/rec-exchangeraterevaluation-draft/edit-th-ng-tin-1440-light-files.png) (có trong git) |
| rec:exchangeRateRevaluation:draft | Thông tin | 1440 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 697,371,718,88 | [ảnh](shots/rec-exchangeraterevaluation-draft/edit-th-ng-tin-1440-light-files.png) (có trong git) |
| rec:exchangeRateRevaluation:draft | Thông tin | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 689,69,63,40 | [ảnh](shots/rec-exchangeraterevaluation-draft/edit-th-ng-tin-1440-light-tabs.png) (có trong git) |
| rec:exchangeRateRevaluation:draft | Thông tin | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 689,69,63,40 | [ảnh](shots/rec-exchangeraterevaluation-draft/edit-th-ng-tin-1440-light-tabs.png) (có trong git) |
| rec:exchangeRateRevaluation:draft | Nhật ký | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 689,69,63,40 |  |
| rec:exchangeRateRevaluation:draft | Nhật ký | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Thông tin, Nhật ký) | `button[data-slot=tabs-trigger]` | 689,69,63,40 |  |
| rec:journalEntry:approved | Chi tiết | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 307,785,750,77 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-light-files.png) (có trong git) |
| rec:journalEntry:approved | Chi tiết | 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 307,886,750,123 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-light-files.png) (có trong git) |
| rec:journalEntry:approved | Chi tiết | 1440 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 307,673,750,88 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-light-files.png) (có trong git) |
| rec:journalEntry:approved | Chi tiết | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-light-tabs.png) (có trong git) |
| rec:journalEntry:approved | Chi tiết | 1440 | xem | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-light-tabs.png) (có trong git) |
| rec:journalEntry:approved | Bút toán | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:journalEntry:approved | Bút toán | 1440 | xem | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:journalEntry:approved | Nhật ký | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:journalEntry:approved | Nhật ký | 1440 | xem | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:journalEntry:draft | Chi tiết | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 307,1220,750,77 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-light-files.png) (có trong git) |
| rec:journalEntry:draft | Chi tiết | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 307,1321,750,123 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-light-files.png) (có trong git) |
| rec:journalEntry:draft | Chi tiết | 1440 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 307,1108,750,88 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-light-files.png) (có trong git) |
| rec:journalEntry:draft | Chi tiết | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-light-tabs.png) (có trong git) |
| rec:journalEntry:draft | Chi tiết | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-light-tabs.png) (có trong git) |
| rec:journalEntry:draft | Bút toán | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:journalEntry:draft | Bút toán | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:journalEntry:draft | Nhật ký | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:journalEntry:draft | Nhật ký | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| rec:salesInvoice:approved | Chi tiết | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 697,940,712,77 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-light-files.png) (có trong git) |
| rec:salesInvoice:approved | Chi tiết | 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 697,1041,712,123 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-light-files.png) (có trong git) |
| rec:salesInvoice:approved | Chi tiết | 1440 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 697,828,712,88 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-light-files.png) (có trong git) |
| rec:salesInvoice:approved | Chi tiết | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 689,95,48,40 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-light-tabs.png) (có trong git) |
| rec:salesInvoice:approved | Chi tiết | 1440 | xem | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 689,95,48,40 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-light-tabs.png) (có trong git) |
| rec:salesInvoice:approved | Bút toán | 1440 | xem | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 697,447,718,77 |  |
| rec:salesInvoice:approved | Bút toán | 1440 | xem | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 697,548,718,123 |  |
| rec:salesInvoice:approved | Bút toán | 1440 | xem | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 697,335,718,88 |  |
| rec:salesInvoice:approved | Bút toán | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 689,69,48,40 |  |
| rec:salesInvoice:approved | Bút toán | 1440 | xem | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 689,69,48,40 |  |
| rec:salesInvoice:approved | Nhật ký | 1440 | xem | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 689,69,48,40 |  |
| rec:salesInvoice:approved | Nhật ký | 1440 | xem | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 689,69,48,40 |  |
| rec:salesInvoice:draft | Chi tiết | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 697,2754,712,101 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-light-files.png) (có trong git) |
| rec:salesInvoice:draft | Chi tiết | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 697,2879,712,123 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-light-files.png) (có trong git) |
| rec:salesInvoice:draft | Chi tiết | 1440 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 697,2642,712,88 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-light-files.png) (có trong git) |
| rec:salesInvoice:draft | Chi tiết | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 689,69,48,40 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-light-tabs.png) (có trong git) |
| rec:salesInvoice:draft | Chi tiết | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 689,69,48,40 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-light-tabs.png) (có trong git) |
| rec:salesInvoice:draft | Bút toán | 1440 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 697,479,718,101 |  |
| rec:salesInvoice:draft | Bút toán | 1440 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 697,604,718,123 |  |
| rec:salesInvoice:draft | Bút toán | 1440 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 697,367,718,88 |  |
| rec:salesInvoice:draft | Bút toán | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 689,69,48,40 |  |
| rec:salesInvoice:draft | Bút toán | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 689,69,48,40 |  |
| rec:salesInvoice:draft | Nhật ký | 1440 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 689,69,48,40 |  |
| rec:salesInvoice:draft | Nhật ký | 1440 | soạn | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 689,69,48,40 |  |

### Luật 27: không có cột trống

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:journalEntry:approved | Chi tiết | 1440 | xem | Cột phải chỉ có 1 khối, dưới trống 86% chiều cao (luật 27: trên 60%) | `div[data-slot=document-totals-slot]` | 1103,131,320,768 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-light-emptycolumn.png) (có trong git) |
| rec:journalEntry:draft | Chi tiết | 1440 | soạn | Cột phải chỉ có 1 khối, dưới trống 85% chiều cao (luật 27: trên 60%) | `div[data-slot=document-totals-slot]` | 1103,131,320,704 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-light-emptycolumn.png) (có trong git) |

### Luật 28: chế độ xem không trộn ô nhập với chữ (nghi)

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:journalEntry:approved | Chi tiết | 1440 | xem | (nghi) Chế độ xem trộn ô nhập cỡ đầy với chữ chỉ đọc trong một lưới (luật 28) | `textarea[data-slot=textarea]` | 690,155,367,54 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-light-readviewinputs.png) (có trong git) |
| rec:salesInvoice:approved | Chi tiết | 1440 | xem | (nghi) Chế độ xem trộn ô nhập cỡ đầy với chữ chỉ đọc trong một lưới (luật 28) | `textarea[data-slot=textarea]` | 1061,231,348,36 | [ảnh](shots/rec-salesinvoice-approved/view-chi-ti-t-1440-light-readviewinputs.png) (có trong git) |

### Luật 30: một căn dòng cho mỗi hàng bảng

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:journalEntry:approved | Bút toán | 1440 | xem | Ô cùng hàng bắt đầu dòng chữ lệch nhau 28px (luật 30: cùng một dòng đầu) | `td[data-slot=table-cell]` | 308,206,267,84 | [ảnh](shots/rec-journalentry-approved/view-b-t-to-n-1440-light-rowalign.png) (có trong git) |
| rec:salesInvoice:approved | Bút toán | 1440 | xem | Ô cùng hàng bắt đầu dòng chữ lệch nhau 9px (luật 30: cùng một dòng đầu) (×2) | `td[data-slot=table-cell]` | 698,174,197,46 | [ảnh](shots/rec-salesinvoice-approved/view-b-t-to-n-1440-light-rowalign.png) (có trong git) |
| rec:salesInvoice:draft | Bút toán | 1440 | soạn | Ô cùng hàng bắt đầu dòng chữ lệch nhau 9px (luật 30: cùng một dòng đầu) (×2) | `td[data-slot=table-cell]` | 698,206,211,46 | [ảnh](shots/rec-salesinvoice-draft/edit-b-t-to-n-1440-light-rowalign.png) (có trong git) |

### Luật 32: ô sửa được trông sửa được, ô khoá trông bị khoá

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:dunning:draft | Thông tin | 1440 | soạn | Ô sửa được đã có giá trị mà chữ mờ như placeholder (luật 32: chữ đậm) (×2) | `input[data-slot=input-group-control]` | 1062,285,125,32 | [ảnh](shots/rec-dunning-draft/edit-th-ng-tin-1440-light-inputsurface.png) (có trong git) |
| rec:exchangeRateRevaluation:draft | Thông tin | 1440 | soạn | (nghi) Ô khoá hoặc chỉ đọc vẽ như ô nhập mà không có ổ khoá (luật 32) | `input[data-slot=input]` | 1064,185,351,32 | [ảnh](shots/rec-exchangeraterevaluation-draft/edit-th-ng-tin-1440-light-inputsurface.png) (có trong git) |
| rec:journalEntry:approved | Chi tiết | 1440 | xem | Ô sửa được đã có giá trị mà chữ mờ như placeholder (luật 32: chữ đậm) (×2) | `textarea[data-slot=textarea]` | 690,155,367,54 | [ảnh](shots/rec-journalentry-approved/view-chi-ti-t-1440-light-inputsurface.png) (có trong git) |
| rec:journalEntry:draft | Chi tiết | 1440 | soạn | Ô sửa được đã có giá trị mà chữ mờ như placeholder (luật 32: chữ đậm) (×2) | `input[data-slot=input-group-control]` | 1059,427,116,32 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-light-inputsurface.png) (có trong git) |
| rec:journalEntry:draft | Chi tiết | 1440 | soạn | (nghi) Ô khoá hoặc chỉ đọc vẽ như ô nhập mà không có ổ khoá (luật 32) | `textarea[data-slot=textarea]` | 324,823,716,56 | [ảnh](shots/rec-journalentry-draft/edit-chi-ti-t-1440-light-inputsurface.png) (có trong git) |
| rec:salesInvoice:draft | Chi tiết | 1440 | soạn | Ô sửa được đã có giá trị mà chữ mờ như placeholder (luật 32: chữ đậm) | `input[data-slot=input]` | 710,454,80,32 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-light-inputsurface.png) (có trong git) |
| rec:salesInvoice:draft | Chi tiết | 1440 | soạn | Ô sửa được đã có giá trị mà chữ mờ như placeholder (luật 32: chữ đậm) (×6) | `input[data-slot=input-group-control]` | 982,454,261,32 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-light-inputsurface.png) (có trong git) |
| rec:salesInvoice:draft | Chi tiết | 1440 | soạn | Ô sửa được đã có giá trị mà chữ mờ như placeholder (luật 32: chữ đậm) | `textarea[data-slot=textarea]` | 714,1759,331,56 | [ảnh](shots/rec-salesinvoice-draft/edit-chi-ti-t-1440-light-inputsurface.png) (có trong git) |
