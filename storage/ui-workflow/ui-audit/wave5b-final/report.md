# Báo cáo máy chấm giao diện, wave5b-final

Chạy trên https://erpc.superbai.io/main. 28 màn, 189 tổ hợp (màn × tab × độ rộng × giao diện × chế độ), 23 phút. 3 lỗi riêng biệt (đã gộp hàng lặp và độ rộng), 2 chắc chắn, 1 nghi.

## Tổng số lỗi theo luật

| Luật | Lỗi | Chắc chắn | Nghi | Số lần lặp cộng dồn |
| --- | ---: | ---: | ---: | ---: |
| Luật 16: đoạn dài căn trái | 1 | 0 | 1 | 11 |
| Luật 30: một căn dòng cho mỗi hàng bảng | 2 | 2 | 0 | 18 |

## Tổng số lỗi theo màn

| Màn | Lỗi | Chắc chắn | Luật vi phạm |
| --- | ---: | ---: | --- |
| list:accounting-reports-dimension-balance | 1 | 0 | 16 |
| list:accounting-reports-party-ledger | 1 | 1 | 30 |
| list:accounting-reports-vat-return | 1 | 1 | 30 |

## Luật 20: nhóm cỡ chữ ngoài thang (để quyết: thêm vào thang hay sửa)

Không có.

## Luật 33: cùng một thứ cùng một tên (thống kê theo loại màn)

Không có số liệu.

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
| list:accounting-reports-dimension-balance | chính | 390d, 390 | xem | (nghi) Đoạn chữ nhiều dòng căn phải (luật: căn trái dưới nhãn) (×11) | `div[data-slot=report-card] > div.flex > span.min-w-0 > a.inline-flex` | 275,449,80,44 | [ảnh](shots/list-accounting-reports-dimension-balance/view-ch-nh-390-dark-align.png) (có trong git) |

### Luật 30: một căn dòng cho mỗi hàng bảng

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting-reports-party-ledger | chính | 768 | xem | Ô cùng hàng bắt đầu dòng chữ lệch nhau 6px (luật 30: cùng một dòng đầu) (×3) | `td[data-slot=table-cell]` | 90,382,331,56 | [ảnh](shots/list-accounting-reports-party-ledger/view-ch-nh-768-light-rowalign.png) (có trong git) |
| list:accounting-reports-vat-return | chính | 768 | xem | Ô cùng hàng bắt đầu dòng chữ lệch nhau 5px (luật 30: cùng một dòng đầu) (×15) | `tr[data-slot=vat-row] > td.border-s` | 168,708,197,197 | [ảnh](shots/list-accounting-reports-vat-return/view-ch-nh-768-light-rowalign.png) (có trong git) |
