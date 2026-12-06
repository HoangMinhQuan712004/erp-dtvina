# Báo cáo máy chấm giao diện, wave2c-final2-d480

Chạy trên https://erpc.superbai.io/main. 4 màn, 68 tổ hợp (màn × tab × độ rộng × giao diện × chế độ), 3 phút. 3 lỗi riêng biệt (đã gộp hàng lặp và độ rộng), 3 chắc chắn, 0 nghi.

## Tổng số lỗi theo luật

| Luật | Lỗi | Chắc chắn | Nghi | Số lần lặp cộng dồn |
| --- | ---: | ---: | ---: | ---: |
| Luật 22: không cắt chữ, kích thước hàng | 2 | 2 | 0 | 2 |
| Luật 23: ô nhập một chiều cao | 1 | 1 | 0 | 1 |

## Tổng số lỗi theo màn

| Màn | Lỗi | Chắc chắn | Luật vi phạm |
| --- | ---: | ---: | --- |
| rec:purchaseInvoice:draft | 1 | 1 | 23 |
| rec:salesInvoice:approved | 1 | 1 | 22 |
| rec:salesInvoice:draft | 1 | 1 | 22 |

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

### Luật 22: không cắt chữ, kích thước hàng

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:salesInvoice:approved | Bút toán2 | 1440 | xem | Hàng thấp nhất cao 56px vì một ô ngắn bị ép xuống dòng (luật 32px; bảng cuộn ngang, không ép cột) | `tr[data-slot=table-row]` | 308,186,786,56 | [ảnh](shots/rec-salesinvoice-approved/view-b-t-to-n2-1440-light-rowsize.png) (có trong git) |
| rec:salesInvoice:draft | Bút toán2 | 1440 | soạn | Hàng thấp nhất cao 56px vì một ô ngắn bị ép xuống dòng (luật 32px; bảng cuộn ngang, không ép cột) | `tr[data-slot=table-row]` | 308,304,780,56 | [ảnh](shots/rec-salesinvoice-draft/edit-b-t-to-n2-1440-light-rowsize.png) (có trong git) |

### Luật 23: ô nhập một chiều cao

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:purchaseInvoice:draft | Dòng hàng1 | 1440d, 1440, 1024 | soạn | Ô nhập trong một hàng lệch nhau: cao 32 đến 70px, tâm lệch 19px | `button[data-slot=catalog-picker]` | 379,337,205,70 | [ảnh](shots/rec-purchaseinvoice-draft/edit-d-ng-h-ng1-1440-dark-inputheights.png) (có trong git) |
