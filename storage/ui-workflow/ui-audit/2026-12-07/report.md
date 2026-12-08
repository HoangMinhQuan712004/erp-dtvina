# Báo cáo máy chấm giao diện, 2026-12-07

Chạy trên https://erpc.superbai.io/main. 4 màn, 68 tổ hợp (màn × tab × độ rộng × giao diện × chế độ), 5 phút. 2 lỗi riêng biệt (đã gộp hàng lặp và độ rộng), 2 chắc chắn, 0 nghi.

## Tổng số lỗi theo luật

| Luật | Lỗi | Chắc chắn | Nghi | Số lần lặp cộng dồn |
| --- | ---: | ---: | ---: | ---: |
| Luật 23: ô nhập một chiều cao | 1 | 1 | 0 | 1 |
| Vùng chạm ≥ 44px (768, 390) | 1 | 1 | 0 | 1 |

## Tổng số lỗi theo màn

| Màn | Lỗi | Chắc chắn | Luật vi phạm |
| --- | ---: | ---: | --- |
| rec:salesInvoice:approved | 1 | 1 | touch |
| rec:salesInvoice:draft | 1 | 1 | 23 |

## Luật 20: nhóm cỡ chữ ngoài thang (để quyết: thêm vào thang hay sửa)

Không có.

## Luật 33: cùng một thứ cùng một tên (thống kê theo loại màn)

| Loại màn | Thứ | Tên | Số màn | Màn mẫu | Khác nhau? |
| --- | --- | --- | ---: | --- | --- |
| approved | tab đầu | Dòng hàng | 2 | rec:purchaseInvoice:approved, rec:salesInvoice:approved | không |
| draft | nút lưu | Lưu nháp | 2 | rec:purchaseInvoice:draft, rec:salesInvoice:draft | không |
| draft | nút xác nhận | Xác nhận | 2 | rec:purchaseInvoice:draft, rec:salesInvoice:draft | không |
| draft | tab đầu | Dòng hàng | 2 | rec:purchaseInvoice:draft, rec:salesInvoice:draft | không |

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

### Luật 23: ô nhập một chiều cao

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:salesInvoice:draft | Dòng hàng1 | 768 | soạn | Ô nhập trong một hàng lệch nhau: cao 44 đến 62px, tâm lệch 8px | `div[data-slot=doc-lines] > div.rounded-xl` | 253,-563,496,221 | [ảnh](shots/rec-salesinvoice-draft/edit-d-ng-h-ng1-768-light-inputheights.png) (có trong git) |

### Vùng chạm ≥ 44px (768, 390)

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:salesInvoice:approved | Thanh toán1 | 390 | xem | Vùng chạm 97×19px, dưới 44px | `section[data-slot=doc-section] > ul.divide-y > li.flex > a.font-medium` | 30,527,97,19 | [ảnh](shots/rec-salesinvoice-approved/view-thanh-to-n1-390-light-touch.png) (có trong git) |
