# Báo cáo máy chấm giao diện, trial-01030

Chạy trên https://erpc.superbai.io/main. 1 màn, 9 tổ hợp (màn × tab × độ rộng × giao diện × chế độ), 0 phút. 38 lỗi riêng biệt (đã gộp hàng lặp và độ rộng), 32 chắc chắn, 6 nghi.

## Tổng số lỗi theo luật

| Luật | Lỗi | Chắc chắn | Nghi | Số lần lặp cộng dồn |
| --- | ---: | ---: | ---: | ---: |
| Luật 5: tab nói số đếm | 6 | 0 | 6 | 6 |
| Luật 20: cỡ chữ trong thang | 6 | 6 | 0 | 6 |
| Luật 22: không cắt chữ, kích thước hàng | 1 | 1 | 0 | 1 |
| Luật 23: ô nhập một chiều cao | 1 | 1 | 0 | 1 |
| Luật 24: không thẻ gập ở thân, trường bắt buộc không bị gập | 7 | 7 | 0 | 7 |
| Luật 25: tệp và bình luận là tab | 12 | 12 | 0 | 12 |
| Lỗi trang (console, 5xx) | 2 | 2 | 0 | 2 |
| Bảng: không gì vượt ô, cột tên ≥ 13rem | 1 | 1 | 0 | 1 |
| Vùng chạm ≥ 44px (768, 390) | 2 | 2 | 0 | 2 |

## Tổng số lỗi theo màn

| Màn | Lỗi | Chắc chắn | Luật vi phạm |
| --- | ---: | ---: | --- |
| hdb-01030 | 38 | 32 | 5, 20, 22, 23, 24, 25, page, table, touch |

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

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| hdb-01030 | Chi tiết | 1780, 1440, 1024, 768, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 | [ảnh](shots/hdb-01030/edit-chi-ti-t-1780-light-tabs.png) |
| hdb-01030 | Chi tiết | 1780, 1440, 1024, 768, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 | [ảnh](shots/hdb-01030/edit-chi-ti-t-1780-light-tabs.png) |
| hdb-01030 | Bút toán | 1440, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 |  |
| hdb-01030 | Bút toán | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 |  |
| hdb-01030 | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Bút toán" không nói số đếm | `button[data-slot=tabs-trigger]` | 367,69,55,40 |  |
| hdb-01030 | Nhật ký | 1440, 390 | soạn | (nghi) Tab "Nhật ký" không nói số đếm | `button[data-slot=tabs-trigger]` | 442,69,52,40 |  |

### Luật 20: cỡ chữ trong thang

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| hdb-01030 | Chi tiết | 1780, 1440, 1024, 768 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,199,32 | [ảnh](shots/hdb-01030/edit-chi-ti-t-1780-light-font.png) |
| hdb-01030 | Chi tiết | 1780, 1440, 1024, 768, 390 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `div[data-slot=doc-totals-head] > span.text-2xl` | 1668,154,70,24 | [ảnh](shots/hdb-01030/edit-chi-ti-t-1780-light-font.png) |
| hdb-01030 | Chi tiết | 1780, 1440, 1024, 768, 390 | soạn | Cỡ chữ 12.5px nằm ngoài thang 12/13/14/15/16/20 | `p[data-slot=doc-totals-words]` | 1452,418,302,45 | [ảnh](shots/hdb-01030/edit-chi-ti-t-1780-light-font.png) |
| hdb-01030 | Bút toán | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,199,32 |  |
| hdb-01030 | Nhật ký | 1440 | soạn | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 | `header[data-slot=record-header] > div.min-w-0 > div.flex > h1.min-w-0` | 399,29,199,32 |  |
| hdb-01030 | Chi tiết | 768, 390 | soạn | Cỡ chữ 18px nằm ngoài thang 12/13/14/15/16/20 | `button[data-slot=doc-bar-total] > span.text-lg` | 82,926,53,26 | [ảnh](shots/hdb-01030/edit-chi-ti-t-768-light-font.png) |

### Luật 22: không cắt chữ, kích thước hàng

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| hdb-01030 | Chi tiết | 1440 | soạn | Chữ bị cắt ngang (rộng 184px trong ô 114px): "Chọn điều khoản thanh toán" | `button[data-slot=catalog-picker] > span.min-w-0` | 407,-737,114,20 | [ảnh](shots/hdb-01030/edit-chi-ti-t-1440-light-clip.png) |

### Luật 23: ô nhập một chiều cao

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| hdb-01030 | Chi tiết | 1440 | soạn | Ô nhập trong một hàng lệch nhau: cao 32 đến 50px, tâm lệch 0px | `button[data-slot=catalog-picker]` | 379,-1289,165,50 | [ảnh](shots/hdb-01030/edit-chi-ti-t-1440-light-inputheights.png) |

### Luật 24: không thẻ gập ở thân, trường bắt buộc không bị gập

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| hdb-01030 | Chi tiết | 1780, 1440, 1024, 768, 390 | soạn | Thẻ gập trong thân màn hình | `div[data-slot=doc-fold]` | 307,-786,1090,231 | [ảnh](shots/hdb-01030/edit-chi-ti-t-1780-light-folds.png) |
| hdb-01030 | Chi tiết | 1780, 1440, 1024, 768, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "Tài khoản phải thu*Bắt buộc131Phải thu c" [vị trí 2: div[data-slot=doc-fold]] | `div[data-slot=doc-field]` | 324,-68,520,58 | [ảnh](shots/hdb-01030/edit-chi-ti-t-1780-light-requiredinfold.png) |
| hdb-01030 | Chi tiết | 1780, 1440, 1024, 768, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "Bảng giá*Bắt buộcChọn bảng giá" [vị trí 2: div[data-slot=doc-fold]] | `div[data-slot=doc-field]` | 860,321,520,58 | [ảnh](shots/hdb-01030/edit-chi-ti-t-1780-light-requiredinfold.png) |
| hdb-01030 | Bút toán | 1440, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "Tài khoản phải thu*Bắt buộc131Phải thu c" [vị trí 2: div[data-slot=doc-fold]] | `div[data-slot=doc-field]` | 0,0,0,0 |  |
| hdb-01030 | Bút toán | 1440, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "Bảng giá*Bắt buộcChọn bảng giá" [vị trí 2: div[data-slot=doc-fold]] | `div[data-slot=doc-field]` | 0,0,0,0 |  |
| hdb-01030 | Nhật ký | 1440, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "Tài khoản phải thu*Bắt buộc131Phải thu c" [vị trí 2: div[data-slot=doc-fold]] | `div[data-slot=doc-field]` | 0,0,0,0 |  |
| hdb-01030 | Nhật ký | 1440, 390 | soạn | Trường bắt buộc nằm trong thẻ gập (đang mở): "Bảng giá*Bắt buộcChọn bảng giá" [vị trí 2: div[data-slot=doc-fold]] | `div[data-slot=doc-field]` | 0,0,0,0 |  |

### Luật 25: tệp và bình luận là tab

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| hdb-01030 | Chi tiết | 1780, 1440, 1024, 768, 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 307,947,1090,101 | [ảnh](shots/hdb-01030/edit-chi-ti-t-1780-light-files.png) |
| hdb-01030 | Chi tiết | 1780, 1440, 1024, 768, 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 307,1072,1090,123 | [ảnh](shots/hdb-01030/edit-chi-ti-t-1780-light-files.png) |
| hdb-01030 | Chi tiết | 1780, 1440, 1024, 768, 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 307,835,1090,88 | [ảnh](shots/hdb-01030/edit-chi-ti-t-1780-light-files.png) |
| hdb-01030 | Chi tiết | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 | [ảnh](shots/hdb-01030/edit-chi-ti-t-1780-light-tabs.png) |
| hdb-01030 | Chi tiết | 1780, 1440, 1024, 768, 390 | soạn | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 | [ảnh](shots/hdb-01030/edit-chi-ti-t-1780-light-tabs.png) |
| hdb-01030 | Bút toán | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| hdb-01030 | Bút toán | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| hdb-01030 | Nhật ký | 1440, 390 | soạn | Thiếu tab "Tệp đính kèm" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| hdb-01030 | Nhật ký | 1440, 390 | soạn | Thiếu tab "Bình luận" (các tab: Chi tiết, Bút toán, Nhật ký) | `button[data-slot=tabs-trigger]` | 299,69,48,40 |  |
| hdb-01030 | Bút toán | 390 | soạn | Khối "Tệp đính kèm" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-attachments]` | 13,708,358,125 |  |
| hdb-01030 | Bút toán | 390 | soạn | Khối "Bình luận" nằm ngoài tab của nó (ở thân) | `section[data-slot=record-comments]` | 13,857,358,131 |  |
| hdb-01030 | Bút toán | 390 | soạn | Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải | `section[data-slot=record-assignments]` | 13,580,358,104 |  |

### Lỗi trang (console, 5xx)

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| hdb-01030 | Chi tiết | 1780 | soạn | Lỗi console: Failed to load resource: the server responded with a status of 502 () | `-` | 0,0,0,0 |  |
| hdb-01030 | Chi tiết | 1780 | soạn | Phản hồi 5xx: 502 /api/documents/salesInvoice/records/923ff877-a2d3-4286-be7a-e91d36b7fa88/attachments | `-` | 0,0,0,0 |  |

### Bảng: không gì vượt ô, cột tên ≥ 13rem

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| hdb-01030 | Chi tiết | 1440 | soạn | Phần tử lấn ra ngoài ô 5px | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 638,-1274,78,20 | [ảnh](shots/hdb-01030/edit-chi-ti-t-1440-light-celloverflow.png) |

### Vùng chạm ≥ 44px (768, 390)

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh |
| --- | --- | --- | --- | --- | --- | --- | --- |
| hdb-01030 | Chi tiết | 768, 390 | soạn | Vùng chạm 603×36px, dưới 44px | `section[data-slot=record-attachments] > ul.flex > li.flex > button.flex` | 82,1175,603,36 | [ảnh](shots/hdb-01030/edit-chi-ti-t-768-light-touch.png) |
| hdb-01030 | Bút toán | 390 | soạn | Vùng chạm 306×36px, dưới 44px | `section[data-slot=record-attachments] > ul.flex > li.flex > button.flex` | 13,777,306,36 |  |
