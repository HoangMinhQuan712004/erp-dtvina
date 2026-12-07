# Báo cáo máy chấm giao diện, line-popup-after

Chạy trên https://erpc.superbai.io/main. 9 màn, 115 tổ hợp (màn × tab × độ rộng × giao diện × chế độ), 5 phút. 18 lỗi riêng biệt (đã gộp hàng lặp và độ rộng), 9 chắc chắn, 9 nghi.

## Tổng số lỗi theo luật

| Luật | Lỗi | Chắc chắn | Nghi | Số lần lặp cộng dồn |
| --- | ---: | ---: | ---: | ---: |
| Luật 5: tab nói số đếm | 5 | 0 | 5 | 5 |
| Luật 16: đoạn dài căn trái | 1 | 0 | 1 | 1 |
| Luật 17: mỗi thông tin một lần | 3 | 0 | 3 | 3 |
| Luật 23: ô nhập một chiều cao | 1 | 1 | 0 | 1 |
| 37 | 6 | 6 | 0 | 6 |
| Lỗi trang (console, 5xx) | 1 | 1 | 0 | 1 |
| Vùng chạm ≥ 44px (768, 390) | 1 | 1 | 0 | 1 |

## Tổng số lỗi theo màn

| Màn | Lỗi | Chắc chắn | Luật vi phạm |
| --- | ---: | ---: | --- |
| rec:salesInvoice:draft | 7 | 7 | 23, 37 |
| rec:journalEntry:draft | 6 | 1 | 5, page |
| rec:paymentEntry:approved | 2 | 0 | 17 |
| rec:priceList:edit | 1 | 0 | 16 |
| rec:journalEntry:approved | 1 | 0 | 17 |
| rec:salesInvoice:approved | 1 | 1 | touch |

## Luật 20: nhóm cỡ chữ ngoài thang (để quyết: thêm vào thang hay sửa)

Không có.

## Luật 33: cùng một thứ cùng một tên (thống kê theo loại màn)

| Loại màn | Thứ | Tên | Số màn | Màn mẫu | Khác nhau? |
| --- | --- | --- | ---: | --- | --- |
| approved | nút xác nhận | Đã duyệt | 2 | rec:journalEntry:approved, rec:paymentEntry:approved | không |
| approved | tab đầu | Định khoản | 1 | rec:journalEntry:approved | CÓ (3 tên) |
| approved | tab đầu | Phân bổ | 1 | rec:paymentEntry:approved | CÓ (3 tên) |
| approved | tab đầu | Dòng hàng | 1 | rec:salesInvoice:approved | CÓ (3 tên) |
| draft | nút lưu | Lưu nháp | 3 | rec:journalEntry:draft, rec:paymentEntry:draft, rec:salesInvoice:draft | không |
| draft | nút xác nhận | Xác nhận | 3 | rec:journalEntry:draft, rec:paymentEntry:draft, rec:salesInvoice:draft | không |
| draft | tab đầu | Định khoản | 1 | rec:journalEntry:draft | CÓ (3 tên) |
| draft | tab đầu | Phân bổ | 1 | rec:paymentEntry:draft | CÓ (3 tên) |
| draft | tab đầu | Dòng hàng | 1 | rec:salesInvoice:draft | CÓ (3 tên) |
| khác | nút lưu | Lưu | 1 | rec:priceList:edit | không |
| khác | tab đầu | Thông tin | 1 | rec:paymentTermsTemplate:view | CÓ (2 tên) |
| khác | tab đầu | Giá | 1 | rec:priceList:edit | CÓ (2 tên) |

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
| rec:journalEntry:draft | Định khoản2 | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 419,123,55,40 | [ảnh](shots/rec-journalentry-draft/edit-nh-kho-n2-1440-dark-tabs.png) (có trong git) |
| rec:journalEntry:draft | Bút toán | 1440, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 419,123,55,40 |  |
| rec:journalEntry:draft | Tệp đính kèm0 | 1440, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 419,123,55,40 |  |
| rec:journalEntry:draft | Bình luận1 | 1440, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 419,123,55,40 |  |
| rec:journalEntry:draft | Nhật ký2 | 1440, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 419,123,55,40 |  |

### Luật 16: đoạn dài căn trái

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:priceList:edit | Giá38 | 1440 | soạn | (nghi) Đoạn chữ nhiều dòng căn phải (luật: căn trái dưới nhãn) | `section[data-slot=lines-editor] > div.min-w-0 > div.grid > span.relative` | 1028,277,280,28 | [ảnh](shots/rec-pricelist-edit/edit-gi-38-1440-light-align.png) (có trong git) |

### Luật 17: mỗi thông tin một lần

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:journalEntry:approved | Bút toán2 | 390 | xem | (nghi) Số/ngày "41111" in 2 lần (nghi trùng): "41111 Cổ phiếu phổ thông có quyền biểu quyết" và "41111 Cổ phiếu phổ thông có quyền biểu quyết" [vị trí 2: button[data-slot=allow-value] > span.min-w-0] | `div[data-slot=ledger-lines] > ul.flex > li.flex > span.font-medium` | 30,462,324,20 | [ảnh](shots/rec-journalentry-approved/view-b-t-to-n2-390-light-printedtwice.png) (có trong git) |
| rec:paymentEntry:approved | Bút toán2 | 390 | xem | (nghi) Số/ngày "06/12/2026" in 3 lần (nghi trùng): "Thu VND 800.000 từ [e2e] wave4b baseline Khách hàn" và "Thu VND 800.000 từ [e2e] wave4b baseline Khách hàn" [vị trí 2: div[data-slot=ledger-lines] > ul.flex > li.flex > span.break-words] | `div[data-slot=ledger-lines] > ul.flex > li.flex > span.break-words` | 30,691,324,100 | [ảnh](shots/rec-paymententry-approved/view-b-t-to-n2-390-light-printedtwice.png) (có trong git) |
| rec:paymentEntry:approved | Bút toán2 | 390 | xem | (nghi) Số/ngày "1121" in 2 lần (nghi trùng): "1121 Tiền gửi ngân hàng Vietcombank" và "1121" [vị trí 2: div[data-slot=read-value] > b.font-semibold] | `div[data-slot=ledger-lines] > ul.flex > li.flex > span.font-medium` | 30,825,324,20 | [ảnh](shots/rec-paymententry-approved/view-b-t-to-n2-390-light-printedtwice.png) (có trong git) |

### Luật 23: ô nhập một chiều cao

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:salesInvoice:draft | Dòng hàng1 | 768 | soạn | Ô nhập trong một hàng lệch nhau: cao 44 đến 62px, tâm lệch 8px | `div[data-slot=doc-lines] > div.rounded-xl` | 253,-563,496,221 | [ảnh](shots/rec-salesinvoice-draft/edit-d-ng-h-ng1-768-light-inputheights.png) (có trong git) |

### 37

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:salesInvoice:draft | Dòng hàng1 | 1780, 1440d, 1440 | soạn | Dải trên tab cao 102px với 1 hàng ô, tối đa 80px (luật 37) | `div[data-slot=tabs-list]` | 305,167,1112,41 | [ảnh](shots/rec-salesinvoice-draft/edit-d-ng-h-ng1-1440-dark-bandheight.png) (có trong git) |
| rec:salesInvoice:draft | Thanh toán0 | 1440 | soạn | Dải trên tab cao 102px với 1 hàng ô, tối đa 80px (luật 37) | `div[data-slot=tabs-list]` | 305,167,1112,41 |  |
| rec:salesInvoice:draft | Bút toán2 | 1440 | soạn | Dải trên tab cao 102px với 1 hàng ô, tối đa 80px (luật 37) | `div[data-slot=tabs-list]` | 305,167,1112,41 |  |
| rec:salesInvoice:draft | Tệp đính kèm1 | 1440 | soạn | Dải trên tab cao 102px với 1 hàng ô, tối đa 80px (luật 37) | `div[data-slot=tabs-list]` | 305,167,1112,41 |  |
| rec:salesInvoice:draft | Bình luận0 | 1440 | soạn | Dải trên tab cao 102px với 1 hàng ô, tối đa 80px (luật 37) | `div[data-slot=tabs-list]` | 305,167,1112,41 |  |
| rec:salesInvoice:draft | Nhật ký2 | 1440 | soạn | Dải trên tab cao 102px với 1 hàng ô, tối đa 80px (luật 37) | `div[data-slot=tabs-list]` | 305,167,1112,41 |  |

### Lỗi trang (console, 5xx)

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:journalEntry:draft | Định khoản2 | 1780, 1440d, 768, 390d | soạn | Lỗi console: Failed to load resource: the server responded with a status of 400 () | `-` | 0,0,0,0 |  |

### Vùng chạm ≥ 44px (768, 390)

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:salesInvoice:approved | Thanh toán1 | 390 | xem | Vùng chạm 97×19px, dưới 44px | `section[data-slot=doc-section] > ul.divide-y > li.flex > a.font-medium` | 30,527,97,19 | [ảnh](shots/rec-salesinvoice-approved/view-thanh-to-n1-390-light-touch.png) (có trong git) |
