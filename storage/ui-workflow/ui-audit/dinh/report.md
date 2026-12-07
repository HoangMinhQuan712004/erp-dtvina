# Báo cáo máy chấm giao diện, dinh

Chạy trên https://erpc.superbai.io/main. 4 màn, 17 tổ hợp (màn × tab × độ rộng × giao diện × chế độ), 1 phút. 17 lỗi riêng biệt (đã gộp hàng lặp và độ rộng), 6 chắc chắn, 11 nghi.

## Tổng số lỗi theo luật

| Luật | Lỗi | Chắc chắn | Nghi | Số lần lặp cộng dồn |
| --- | ---: | ---: | ---: | ---: |
| Luật 5: tab nói số đếm | 5 | 0 | 5 | 5 |
| Luật 22: không cắt chữ, kích thước hàng | 6 | 0 | 6 | 6 |
| Luật 23: ô nhập một chiều cao | 2 | 2 | 0 | 2 |
| Lỗi trang (console, 5xx) | 1 | 1 | 0 | 1 |
| Bảng: không gì vượt ô, cột tên ≥ 13rem | 3 | 3 | 0 | 3 |

## Tổng số lỗi theo màn

| Màn | Lỗi | Chắc chắn | Luật vi phạm |
| --- | ---: | ---: | --- |
| rec:salesInvoice:draft | 11 | 5 | 22, 23, table |
| rec:journalEntry:draft | 6 | 1 | 5, page |

## Luật 20: nhóm cỡ chữ ngoài thang (để quyết: thêm vào thang hay sửa)

Không có.

## Luật 33: cùng một thứ cùng một tên (thống kê theo loại màn)

| Loại màn | Thứ | Tên | Số màn | Màn mẫu | Khác nhau? |
| --- | --- | --- | ---: | --- | --- |
| draft | nút lưu | Lưu nháp | 2 | rec:journalEntry:draft, rec:salesInvoice:draft | không |
| draft | nút xác nhận | Xác nhận | 2 | rec:journalEntry:draft, rec:salesInvoice:draft | không |
| draft | tab đầu | Định khoản | 1 | rec:journalEntry:draft | CÓ (2 tên) |
| draft | tab đầu | Dòng hàng | 1 | rec:salesInvoice:draft | CÓ (2 tên) |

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
| rec:journalEntry:draft | Định khoản2 | 1440, 1024 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 427,123,55,40 | [ảnh](shots/rec-journalentry-draft/edit-nh-kho-n2-1440-light-tabs.png) (có trong git) |
| rec:journalEntry:draft | Bút toán | 1440 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 427,123,55,40 |  |
| rec:journalEntry:draft | Tệp đính kèm0 | 1440 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 427,123,55,40 |  |
| rec:journalEntry:draft | Bình luận1 | 1440 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 427,123,55,40 |  |
| rec:journalEntry:draft | Nhật ký2 | 1440 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 427,123,55,40 |  |

### Luật 22: không cắt chữ, kích thước hàng

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:salesInvoice:draft | Dòng hàng1 | 1440 | soạn | (nghi) Cắt có CutText nhưng không ở chỗ được phép (ô chọn, tab, nhãn nhóm thuộc tính, thẻ) (rộng 363px trong ô 208px): "MST 0852085155. Số 1 Đại lộ Bình Dương, " | `span[data-slot=cut-text]` | 617,65,208,20 | [ảnh](shots/rec-salesinvoice-draft/edit-d-ng-h-ng1-1440-light-clip.png) (có trong git) |
| rec:salesInvoice:draft | Thanh toán0 | 1440 | soạn | (nghi) Cắt có CutText nhưng không ở chỗ được phép (ô chọn, tab, nhãn nhóm thuộc tính, thẻ) (rộng 363px trong ô 208px): "MST 0852085155. Số 1 Đại lộ Bình Dương, " | `span[data-slot=cut-text]` | 617,65,208,20 |  |
| rec:salesInvoice:draft | Bút toán3 | 1440 | soạn | (nghi) Cắt có CutText nhưng không ở chỗ được phép (ô chọn, tab, nhãn nhóm thuộc tính, thẻ) (rộng 363px trong ô 208px): "MST 0852085155. Số 1 Đại lộ Bình Dương, " | `span[data-slot=cut-text]` | 617,65,208,20 |  |
| rec:salesInvoice:draft | Tệp đính kèm0 | 1440 | soạn | (nghi) Cắt có CutText nhưng không ở chỗ được phép (ô chọn, tab, nhãn nhóm thuộc tính, thẻ) (rộng 363px trong ô 208px): "MST 0852085155. Số 1 Đại lộ Bình Dương, " | `span[data-slot=cut-text]` | 617,65,208,20 |  |
| rec:salesInvoice:draft | Bình luận0 | 1440 | soạn | (nghi) Cắt có CutText nhưng không ở chỗ được phép (ô chọn, tab, nhãn nhóm thuộc tính, thẻ) (rộng 363px trong ô 208px): "MST 0852085155. Số 1 Đại lộ Bình Dương, " | `span[data-slot=cut-text]` | 617,65,208,20 |  |
| rec:salesInvoice:draft | Nhật ký1 | 1440 | soạn | (nghi) Cắt có CutText nhưng không ở chỗ được phép (ô chọn, tab, nhãn nhóm thuộc tính, thẻ) (rộng 363px trong ô 208px): "MST 0852085155. Số 1 Đại lộ Bình Dương, " | `span[data-slot=cut-text]` | 617,65,208,20 |  |

### Luật 23: ô nhập một chiều cao

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:salesInvoice:draft | Dòng hàng1 | 1440 | soạn | Ô nhập trong một hàng lệch nhau: cao 32 đến 50px, tâm lệch 9px | `button[data-slot=catalog-picker]` | 738,289,153,50 | [ảnh](shots/rec-salesinvoice-draft/edit-d-ng-h-ng1-1440-light-inputheights.png) (có trong git) |
| rec:salesInvoice:draft | Dòng hàng1 | 1024 | soạn | Ô nhập trong một hàng lệch nhau: cao 32 đến 50px, tâm lệch 9px | `div[data-slot=doc-lines] > div.rounded-xl` | 281,817,712,181 |  |

### Lỗi trang (console, 5xx)

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:journalEntry:draft | Định khoản2 | 1440 | soạn | Lỗi console: Failed to load resource: the server responded with a status of 400 () | `-` | 0,0,0,0 |  |

### Bảng: không gì vượt ô, cột tên ≥ 13rem

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:salesInvoice:draft | Dòng hàng1 | 1440, 1024 | soạn | Chữ trong ô sát đường kẻ cột: cách mép trái -1px, cần ít nhất 4px (bảng dòng chứng từ) | `div[data-slot=doc-lines-grid] > div[role=row] > div[role=columnheader]` | 350,635,72,36 | [ảnh](shots/rec-salesinvoice-draft/edit-d-ng-h-ng1-1440-light-cellpadding.png) (có trong git) |
| rec:salesInvoice:draft | Dòng hàng1 | 1440, 1024 | soạn | Chữ trong ô sát đường kẻ cột: cách mép trái 2px, cần ít nhất 4px (bảng dòng chứng từ) | `div[data-slot=doc-lines-grid] > div[role=row] > div[role=columnheader]` | 422,635,72,36 | [ảnh](shots/rec-salesinvoice-draft/edit-d-ng-h-ng1-1440-light-cellpadding.png) (có trong git) |
| rec:salesInvoice:draft | Dòng hàng1 | 1440 | soạn | Cột tên rộng 163px (10.2rem), dưới 13rem khi bảng rộng 49rem | `div[data-slot=doc-lines-grid] > div[role=row] > div[role=columnheader]` | 350,449,163,36 | [ảnh](shots/rec-salesinvoice-draft/edit-d-ng-h-ng1-1440-light-namecolumn.png) (có trong git) |
