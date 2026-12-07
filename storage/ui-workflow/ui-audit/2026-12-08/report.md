# Báo cáo máy chấm giao diện, 2026-12-08

Chạy trên https://erpc.superbai.io/main. 2 màn, 30 tổ hợp (màn × tab × độ rộng × giao diện × chế độ), 3 phút. 6 lỗi riêng biệt (đã gộp hàng lặp và độ rộng), 1 chắc chắn, 5 nghi.

## Tổng số lỗi theo luật

| Luật | Lỗi | Chắc chắn | Nghi | Số lần lặp cộng dồn |
| --- | ---: | ---: | ---: | ---: |
| Luật 5: tab nói số đếm | 5 | 0 | 5 | 5 |
| Lỗi trang (console, 5xx) | 1 | 1 | 0 | 1 |

## Tổng số lỗi theo màn

| Màn | Lỗi | Chắc chắn | Luật vi phạm |
| --- | ---: | ---: | --- |
| rec:journalEntry:draft | 6 | 1 | 5, page |

## Luật 20: nhóm cỡ chữ ngoài thang (để quyết: thêm vào thang hay sửa)

Không có.

## Luật 33: cùng một thứ cùng một tên (thống kê theo loại màn)

| Loại màn | Thứ | Tên | Số màn | Màn mẫu | Khác nhau? |
| --- | --- | --- | ---: | --- | --- |
| draft | nút lưu | Lưu nháp | 2 | rec:journalEntry:draft, rec:paymentEntry:draft | không |
| draft | nút xác nhận | Xác nhận | 2 | rec:journalEntry:draft, rec:paymentEntry:draft | không |
| draft | tab đầu | Định khoản | 1 | rec:journalEntry:draft | CÓ (2 tên) |
| draft | tab đầu | Phân bổ | 1 | rec:paymentEntry:draft | CÓ (2 tên) |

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
| rec:journalEntry:draft | Định khoản2 | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 419,153,55,40 | [ảnh](shots/rec-journalentry-draft/edit-nh-kho-n2-1440-dark-tabs.png) (có trong git) |
| rec:journalEntry:draft | Bút toán | 1440, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 419,153,55,40 |  |
| rec:journalEntry:draft | Tệp đính kèm0 | 1440, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 419,153,55,40 |  |
| rec:journalEntry:draft | Bình luận1 | 1440, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 419,153,55,40 |  |
| rec:journalEntry:draft | Nhật ký2 | 1440, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 419,153,55,40 |  |

### Lỗi trang (console, 5xx)

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:journalEntry:draft | Định khoản2 | 1780, 1440d, 768, 390d | soạn | Lỗi console: Failed to load resource: the server responded with a status of 400 () | `-` | 0,0,0,0 |  |
