# Báo cáo máy chấm giao diện, 2026-12-07

Chạy trên https://erpc.superbai.io/main. 5 màn, 49 tổ hợp (màn × tab × độ rộng × giao diện × chế độ), 2 phút. 2 lỗi riêng biệt (đã gộp hàng lặp và độ rộng), 0 chắc chắn, 2 nghi.

## Tổng số lỗi theo luật

| Luật | Lỗi | Chắc chắn | Nghi | Số lần lặp cộng dồn |
| --- | ---: | ---: | ---: | ---: |
| Luật 17: mỗi thông tin một lần | 2 | 0 | 2 | 2 |

## Tổng số lỗi theo màn

| Màn | Lỗi | Chắc chắn | Luật vi phạm |
| --- | ---: | ---: | --- |
| rec:paymentEntry:approved | 2 | 0 | 17 |

## Luật 20: nhóm cỡ chữ ngoài thang (để quyết: thêm vào thang hay sửa)

Không có.

## Luật 33: cùng một thứ cùng một tên (thống kê theo loại màn)

| Loại màn | Thứ | Tên | Số màn | Màn mẫu | Khác nhau? |
| --- | --- | --- | ---: | --- | --- |
| approved | nút xác nhận | Đã duyệt | 1 | rec:paymentEntry:approved | không |
| approved | tab đầu | Phân bổ | 1 | rec:paymentEntry:approved | không |
| draft | nút lưu | Lưu nháp | 1 | rec:paymentEntry:draft | không |
| draft | nút xác nhận | Xác nhận | 1 | rec:paymentEntry:draft | không |
| draft | tab đầu | Phân bổ | 1 | rec:paymentEntry:draft | không |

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

### Luật 17: mỗi thông tin một lần

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:paymentEntry:approved | Bút toán2 | 390 | xem | (nghi) Số/ngày "06/12/2026" in 3 lần (nghi trùng): "Thu VND 800.000 từ [e2e] wave4b baseline Khách hàn" và "Thu VND 800.000 từ [e2e] wave4b baseline Khách hàn" [vị trí 2: div[data-slot=ledger-lines] > ul.flex > li.flex > span.break-words] | `div[data-slot=ledger-lines] > ul.flex > li.flex > span.break-words` | 30,691,324,100 | [ảnh](shots/rec-paymententry-approved/view-b-t-to-n2-390-light-printedtwice.png) (có trong git) |
| rec:paymentEntry:approved | Bút toán2 | 390 | xem | (nghi) Số/ngày "1121" in 2 lần (nghi trùng): "1121 Tiền gửi ngân hàng Vietcombank" và "1121" [vị trí 2: div[data-slot=read-value] > b.font-semibold] | `div[data-slot=ledger-lines] > ul.flex > li.flex > span.font-medium` | 30,825,324,20 | [ảnh](shots/rec-paymententry-approved/view-b-t-to-n2-390-light-printedtwice.png) (có trong git) |
