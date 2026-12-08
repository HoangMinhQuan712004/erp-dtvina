# Báo cáo máy chấm giao diện, 2026-12-08

Chạy trên https://erpc.superbai.io/main. 1 màn, 5 tổ hợp (màn × tab × độ rộng × giao diện × chế độ), 35 phút. 2 lỗi riêng biệt (đã gộp hàng lặp và độ rộng), 1 chắc chắn, 1 nghi.

## Tổng số lỗi theo luật

| Luật | Lỗi | Chắc chắn | Nghi | Số lần lặp cộng dồn |
| --- | ---: | ---: | ---: | ---: |
| Luật 16: đoạn dài căn trái | 1 | 0 | 1 | 5 |
| Bảng: không gì vượt ô, cột tên ≥ 13rem | 1 | 1 | 0 | 1 |

## Tổng số lỗi theo màn

| Màn | Lỗi | Chắc chắn | Luật vi phạm |
| --- | ---: | ---: | --- |
| rec:assetCapitalization:draft | 2 | 1 | 16, table |

## Luật 20: nhóm cỡ chữ ngoài thang (để quyết: thêm vào thang hay sửa)

Không có.

## Luật 33: cùng một thứ cùng một tên (thống kê theo loại màn)

| Loại màn | Thứ | Tên | Số màn | Màn mẫu | Khác nhau? |
| --- | --- | --- | ---: | --- | --- |
| draft | nút lưu | Lưu | 1 | rec:assetCapitalization:draft | không |
| draft | nút xác nhận | Xác nhận | 1 | rec:assetCapitalization:draft | không |
| draft | tab đầu | Tài sản và dịch vụ | 1 | rec:assetCapitalization:draft | không |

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

### Luật 16: đoạn dài căn trái

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:assetCapitalization:draft | Tài sản và dịch vụ1 | 1440 | soạn | (nghi) Đoạn chữ nhiều dòng căn phải (luật: căn trái dưới nhãn) (×5) | `div[data-slot=doc-lines-head-grid] > div[role=columnheader]` | 779,256,136,36 | [ảnh](shots/rec-assetcapitalization-draft/edit-t-i-s-n-v-d-ch-v-1-1440-light-align.png) (có trong git) |

### Bảng: không gì vượt ô, cột tên ≥ 13rem

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:assetCapitalization:draft | Tài sản và dịch vụ1 | 1440 | soạn | Chữ trong ô sát đường kẻ cột: cách mép phải -24px, cần ít nhất 4px (bảng bảng khác) | `div[data-slot=doc-lines-head-grid] > div[role=columnheader]` | 651,256,128,36 | [ảnh](shots/rec-assetcapitalization-draft/edit-t-i-s-n-v-d-ch-v-1-1440-light-cellpadding.png) (có trong git) |
