# Báo cáo máy chấm giao diện, wave2c-recheck2

Chạy trên https://erpc.superbai.io/main. 4 màn, 68 tổ hợp (màn × tab × độ rộng × giao diện × chế độ), 3 phút. 129 lỗi riêng biệt (đã gộp hàng lặp và độ rộng), 87 chắc chắn, 42 nghi.

## Tổng số lỗi theo luật

| Luật | Lỗi | Chắc chắn | Nghi | Số lần lặp cộng dồn |
| --- | ---: | ---: | ---: | ---: |
| Luật 22: không cắt chữ, kích thước hàng | 126 | 84 | 42 | 126 |
| Luật 23: ô nhập một chiều cao | 1 | 1 | 0 | 1 |
| Vùng chạm ≥ 44px (768, 390) | 2 | 2 | 0 | 2 |

## Tổng số lỗi theo màn

| Màn | Lỗi | Chắc chắn | Luật vi phạm |
| --- | ---: | ---: | --- |
| rec:purchaseInvoice:draft | 47 | 29 | 22, 23 |
| rec:salesInvoice:draft | 35 | 29 | 22 |
| rec:salesInvoice:approved | 27 | 21 | 22, touch |
| rec:purchaseInvoice:approved | 20 | 8 | 22, touch |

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
| rec:purchaseInvoice:approved | Dòng hàng1 | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | "…" không có tooltip hiện đủ chữ (rộng 216px trong ô 128px): "Tài khoản tiền mặt hoặc ngân hàng" | `div[data-slot=doc-field] > div` | 1136,503,128,19 | [ảnh](shots/rec-purchaseinvoice-approved/view-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:purchaseInvoice:approved | Dòng hàng1 | 1780, 1440d, 1440, 390d, 390 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 251px trong ô 123px): "Chọn tài khoản tiền mặt hoặc ngân hàng" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,503,123,19 | [ảnh](shots/rec-purchaseinvoice-approved/view-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:purchaseInvoice:approved | Dòng hàng1 | 1440d, 1440 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 140px trong ô 123px): "Chọn tài khoản xoá nợ" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,541,123,19 | [ảnh](shots/rec-purchaseinvoice-approved/view-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:purchaseInvoice:approved | Thanh toán0 | 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (rộng 216px trong ô 128px): "Tài khoản tiền mặt hoặc ngân hàng" | `div[data-slot=doc-field] > div` | 1136,503,128,19 |  |
| rec:purchaseInvoice:approved | Thanh toán0 | 1440, 390 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 251px trong ô 123px): "Chọn tài khoản tiền mặt hoặc ngân hàng" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,503,123,19 |  |
| rec:purchaseInvoice:approved | Thanh toán0 | 1440 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 140px trong ô 123px): "Chọn tài khoản xoá nợ" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,541,123,19 |  |
| rec:purchaseInvoice:approved | Bút toán2 | 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (rộng 216px trong ô 128px): "Tài khoản tiền mặt hoặc ngân hàng" | `div[data-slot=doc-field] > div` | 1136,503,128,19 |  |
| rec:purchaseInvoice:approved | Bút toán2 | 1440, 390 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 251px trong ô 123px): "Chọn tài khoản tiền mặt hoặc ngân hàng" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,503,123,19 |  |
| rec:purchaseInvoice:approved | Bút toán2 | 1440 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 140px trong ô 123px): "Chọn tài khoản xoá nợ" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,541,123,19 |  |
| rec:purchaseInvoice:approved | Bút toán2 | 1440 | xem | Hàng tiêu đề cao 33px, luật 30px | `tr[data-slot=table-row]` | 308,156,786,33 | [ảnh](shots/rec-purchaseinvoice-approved/view-b-t-to-n2-1440-light-rowsize.png) (có trong git) |
| rec:purchaseInvoice:approved | Tệp đính kèm0 | 1440 | xem | "…" không có tooltip hiện đủ chữ (rộng 216px trong ô 128px): "Tài khoản tiền mặt hoặc ngân hàng" | `div[data-slot=doc-field] > div` | 1136,503,128,19 |  |
| rec:purchaseInvoice:approved | Tệp đính kèm0 | 1440 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 251px trong ô 123px): "Chọn tài khoản tiền mặt hoặc ngân hàng" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,503,123,19 |  |
| rec:purchaseInvoice:approved | Tệp đính kèm0 | 1440 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 140px trong ô 123px): "Chọn tài khoản xoá nợ" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,541,123,19 |  |
| rec:purchaseInvoice:approved | Bình luận0 | 1440 | xem | "…" không có tooltip hiện đủ chữ (rộng 216px trong ô 128px): "Tài khoản tiền mặt hoặc ngân hàng" | `div[data-slot=doc-field] > div` | 1136,503,128,19 |  |
| rec:purchaseInvoice:approved | Bình luận0 | 1440 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 251px trong ô 123px): "Chọn tài khoản tiền mặt hoặc ngân hàng" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,503,123,19 |  |
| rec:purchaseInvoice:approved | Bình luận0 | 1440 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 140px trong ô 123px): "Chọn tài khoản xoá nợ" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,541,123,19 |  |
| rec:purchaseInvoice:approved | Nhật ký2 | 1440 | xem | "…" không có tooltip hiện đủ chữ (rộng 216px trong ô 128px): "Tài khoản tiền mặt hoặc ngân hàng" | `div[data-slot=doc-field] > div` | 1136,503,128,19 |  |
| rec:purchaseInvoice:approved | Nhật ký2 | 1440 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 251px trong ô 123px): "Chọn tài khoản tiền mặt hoặc ngân hàng" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,503,123,19 |  |
| rec:purchaseInvoice:approved | Nhật ký2 | 1440 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 140px trong ô 123px): "Chọn tài khoản xoá nợ" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,541,123,19 |  |
| rec:purchaseInvoice:draft | Dòng hàng1 | 1780, 1440d, 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 138px trong ô 103px): "VND, Đồng Việt Nam" | `span[data-slot=select-value]` | 1277,287,103,20 | [ảnh](shots/rec-purchaseinvoice-draft/edit-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:purchaseInvoice:draft | Dòng hàng1 | 1440d, 1440 | soạn | Số tiền, mã chứng từ hoặc ngày bị cắt (rộng 82px trong ô 79px): "10/01/2027" | `button[data-slot=popover-trigger] > span.truncate` | 1299,614,79,20 | [ảnh](shots/rec-purchaseinvoice-draft/edit-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:purchaseInvoice:draft | Dòng hàng1 | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | "…" không có tooltip hiện đủ chữ (rộng 170px trong ô 128px): "Mẫu điều khoản thanh toán" | `div[data-slot=doc-field] > div.flex > label` | 1130,652,128,20 | [ảnh](shots/rec-purchaseinvoice-draft/edit-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:purchaseInvoice:draft | Dòng hàng1 | 1780, 1440d, 1440 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 113px trong ô 73px): "Công nợ 45 ngày" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1277,652,73,20 | [ảnh](shots/rec-purchaseinvoice-draft/edit-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:purchaseInvoice:draft | Dòng hàng1 | 1780, 1440d, 1440, 390d, 390 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 148px trong ô 51px): "Phải trả cho người bán" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1323,844,51,20 | [ảnh](shots/rec-purchaseinvoice-draft/edit-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:purchaseInvoice:draft | Dòng hàng1 | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | "…" không có tooltip hiện đủ chữ (rộng 155px trong ô 128px): "Tài khoản chi phí đối ứng" | `div[data-slot=doc-field] > div.flex > label` | 1130,933,128,20 | [ảnh](shots/rec-purchaseinvoice-draft/edit-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:purchaseInvoice:draft | Dòng hàng1 | 1440d, 1440 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 90px trong ô 73px): "Bảng giá mua" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1277,1194,73,20 | [ảnh](shots/rec-purchaseinvoice-draft/edit-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:purchaseInvoice:draft | Dòng hàng1 | 768, 390d, 390 | soạn | "…" không có tooltip hiện đủ chữ (rộng 150px trong ô 128px): "Điều khoản và điều kiện" | `div[data-slot=doc-field] > div.flex > label` | 17,612,128,20 | [ảnh](shots/rec-purchaseinvoice-draft/edit-d-ng-h-ng1-390-dark-clip.png) (có trong git) |
| rec:purchaseInvoice:draft | Thanh toán0 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 138px trong ô 103px): "VND, Đồng Việt Nam" | `span[data-slot=select-value]` | 1277,287,103,20 |  |
| rec:purchaseInvoice:draft | Thanh toán0 | 1440 | soạn | Số tiền, mã chứng từ hoặc ngày bị cắt (rộng 82px trong ô 79px): "10/01/2027" | `button[data-slot=popover-trigger] > span.truncate` | 1299,614,79,20 |  |
| rec:purchaseInvoice:draft | Thanh toán0 | 1440, 390 | soạn | "…" không có tooltip hiện đủ chữ (rộng 170px trong ô 128px): "Mẫu điều khoản thanh toán" | `div[data-slot=doc-field] > div.flex > label` | 1130,652,128,20 |  |
| rec:purchaseInvoice:draft | Thanh toán0 | 1440 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 113px trong ô 73px): "Công nợ 45 ngày" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1277,652,73,20 |  |
| rec:purchaseInvoice:draft | Thanh toán0 | 1440, 390 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 148px trong ô 51px): "Phải trả cho người bán" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1323,844,51,20 |  |
| rec:purchaseInvoice:draft | Thanh toán0 | 1440, 390 | soạn | "…" không có tooltip hiện đủ chữ (rộng 155px trong ô 128px): "Tài khoản chi phí đối ứng" | `div[data-slot=doc-field] > div.flex > label` | 1130,933,128,20 |  |
| rec:purchaseInvoice:draft | Thanh toán0 | 1440 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 90px trong ô 73px): "Bảng giá mua" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1277,1194,73,20 |  |
| rec:purchaseInvoice:draft | Bút toán2 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 138px trong ô 103px): "VND, Đồng Việt Nam" | `span[data-slot=select-value]` | 1277,287,103,20 |  |
| rec:purchaseInvoice:draft | Bút toán2 | 1440 | soạn | Số tiền, mã chứng từ hoặc ngày bị cắt (rộng 82px trong ô 79px): "10/01/2027" | `button[data-slot=popover-trigger] > span.truncate` | 1299,614,79,20 |  |
| rec:purchaseInvoice:draft | Bút toán2 | 1440, 390 | soạn | "…" không có tooltip hiện đủ chữ (rộng 170px trong ô 128px): "Mẫu điều khoản thanh toán" | `div[data-slot=doc-field] > div.flex > label` | 1130,652,128,20 |  |
| rec:purchaseInvoice:draft | Bút toán2 | 1440 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 113px trong ô 73px): "Công nợ 45 ngày" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1277,652,73,20 |  |
| rec:purchaseInvoice:draft | Bút toán2 | 1440, 390 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 148px trong ô 51px): "Phải trả cho người bán" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1323,844,51,20 |  |
| rec:purchaseInvoice:draft | Bút toán2 | 1440, 390 | soạn | "…" không có tooltip hiện đủ chữ (rộng 155px trong ô 128px): "Tài khoản chi phí đối ứng" | `div[data-slot=doc-field] > div.flex > label` | 1130,933,128,20 |  |
| rec:purchaseInvoice:draft | Bút toán2 | 1440 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 90px trong ô 73px): "Bảng giá mua" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1277,1194,73,20 |  |
| rec:purchaseInvoice:draft | Bút toán2 | 1440 | soạn | Hàng tiêu đề cao 33px, luật 30px | `tr[data-slot=table-row]` | 308,296,780,33 | [ảnh](shots/rec-purchaseinvoice-draft/edit-b-t-to-n2-1440-light-rowsize.png) (có trong git) |
| rec:purchaseInvoice:draft | Tệp đính kèm0 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 138px trong ô 103px): "VND, Đồng Việt Nam" | `span[data-slot=select-value]` | 1277,287,103,20 |  |
| rec:purchaseInvoice:draft | Tệp đính kèm0 | 1440 | soạn | Số tiền, mã chứng từ hoặc ngày bị cắt (rộng 82px trong ô 79px): "10/01/2027" | `button[data-slot=popover-trigger] > span.truncate` | 1299,614,79,20 |  |
| rec:purchaseInvoice:draft | Tệp đính kèm0 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 170px trong ô 128px): "Mẫu điều khoản thanh toán" | `div[data-slot=doc-field] > div.flex > label` | 1130,652,128,20 |  |
| rec:purchaseInvoice:draft | Tệp đính kèm0 | 1440 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 113px trong ô 73px): "Công nợ 45 ngày" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1277,652,73,20 |  |
| rec:purchaseInvoice:draft | Tệp đính kèm0 | 1440 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 148px trong ô 51px): "Phải trả cho người bán" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1323,844,51,20 |  |
| rec:purchaseInvoice:draft | Tệp đính kèm0 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 155px trong ô 128px): "Tài khoản chi phí đối ứng" | `div[data-slot=doc-field] > div.flex > label` | 1130,933,128,20 |  |
| rec:purchaseInvoice:draft | Tệp đính kèm0 | 1440 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 90px trong ô 73px): "Bảng giá mua" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1277,1194,73,20 |  |
| rec:purchaseInvoice:draft | Bình luận0 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 138px trong ô 103px): "VND, Đồng Việt Nam" | `span[data-slot=select-value]` | 1277,287,103,20 |  |
| rec:purchaseInvoice:draft | Bình luận0 | 1440 | soạn | Số tiền, mã chứng từ hoặc ngày bị cắt (rộng 82px trong ô 79px): "10/01/2027" | `button[data-slot=popover-trigger] > span.truncate` | 1299,614,79,20 |  |
| rec:purchaseInvoice:draft | Bình luận0 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 170px trong ô 128px): "Mẫu điều khoản thanh toán" | `div[data-slot=doc-field] > div.flex > label` | 1130,652,128,20 |  |
| rec:purchaseInvoice:draft | Bình luận0 | 1440 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 113px trong ô 73px): "Công nợ 45 ngày" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1277,652,73,20 |  |
| rec:purchaseInvoice:draft | Bình luận0 | 1440 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 148px trong ô 51px): "Phải trả cho người bán" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1323,844,51,20 |  |
| rec:purchaseInvoice:draft | Bình luận0 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 155px trong ô 128px): "Tài khoản chi phí đối ứng" | `div[data-slot=doc-field] > div.flex > label` | 1130,933,128,20 |  |
| rec:purchaseInvoice:draft | Bình luận0 | 1440 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 90px trong ô 73px): "Bảng giá mua" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1277,1194,73,20 |  |
| rec:purchaseInvoice:draft | Nhật ký3 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 138px trong ô 103px): "VND, Đồng Việt Nam" | `span[data-slot=select-value]` | 1277,287,103,20 |  |
| rec:purchaseInvoice:draft | Nhật ký3 | 1440 | soạn | Số tiền, mã chứng từ hoặc ngày bị cắt (rộng 82px trong ô 79px): "10/01/2027" | `button[data-slot=popover-trigger] > span.truncate` | 1299,614,79,20 |  |
| rec:purchaseInvoice:draft | Nhật ký3 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 170px trong ô 128px): "Mẫu điều khoản thanh toán" | `div[data-slot=doc-field] > div.flex > label` | 1130,652,128,20 |  |
| rec:purchaseInvoice:draft | Nhật ký3 | 1440 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 113px trong ô 73px): "Công nợ 45 ngày" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1277,652,73,20 |  |
| rec:purchaseInvoice:draft | Nhật ký3 | 1440 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 148px trong ô 51px): "Phải trả cho người bán" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1323,844,51,20 |  |
| rec:purchaseInvoice:draft | Nhật ký3 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 155px trong ô 128px): "Tài khoản chi phí đối ứng" | `div[data-slot=doc-field] > div.flex > label` | 1130,933,128,20 |  |
| rec:purchaseInvoice:draft | Nhật ký3 | 1440 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 90px trong ô 73px): "Bảng giá mua" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1277,1194,73,20 |  |
| rec:purchaseInvoice:draft | Thanh toán0 | 390 | soạn | "…" không có tooltip hiện đủ chữ (rộng 150px trong ô 128px): "Điều khoản và điều kiện" | `div[data-slot=doc-field] > div.flex > label` | 17,1771,128,20 |  |
| rec:purchaseInvoice:draft | Bút toán2 | 390 | soạn | "…" không có tooltip hiện đủ chữ (rộng 150px trong ô 128px): "Điều khoản và điều kiện" | `div[data-slot=doc-field] > div.flex > label` | 17,1809,128,20 |  |
| rec:salesInvoice:approved | Dòng hàng1 | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | "…" không có tooltip hiện đủ chữ (rộng 162px trong ô 128px): "Tài khoản chiết khấu thêm" | `div[data-slot=doc-field] > div` | 1136,528,128,19 | [ảnh](shots/rec-salesinvoice-approved/view-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:salesInvoice:approved | Dòng hàng1 | 1780, 1440d, 1440, 390d, 390 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 197px trong ô 123px): "Chọn tài khoản chiết khấu thêm" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,528,123,19 | [ảnh](shots/rec-salesinvoice-approved/view-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:salesInvoice:approved | Dòng hàng1 | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | "…" không có tooltip hiện đủ chữ (rộng 143px trong ô 128px): "Số đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,693,128,19 | [ảnh](shots/rec-salesinvoice-approved/view-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:salesInvoice:approved | Dòng hàng1 | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | "…" không có tooltip hiện đủ chữ (rộng 159px trong ô 128px): "Ngày đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,731,128,19 | [ảnh](shots/rec-salesinvoice-approved/view-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:salesInvoice:approved | Thanh toán0 | 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (rộng 162px trong ô 128px): "Tài khoản chiết khấu thêm" | `div[data-slot=doc-field] > div` | 1136,528,128,19 |  |
| rec:salesInvoice:approved | Thanh toán0 | 1440, 390 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 197px trong ô 123px): "Chọn tài khoản chiết khấu thêm" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,528,123,19 |  |
| rec:salesInvoice:approved | Thanh toán0 | 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (rộng 143px trong ô 128px): "Số đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,693,128,19 |  |
| rec:salesInvoice:approved | Thanh toán0 | 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (rộng 159px trong ô 128px): "Ngày đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,731,128,19 |  |
| rec:salesInvoice:approved | Bút toán2 | 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (rộng 162px trong ô 128px): "Tài khoản chiết khấu thêm" | `div[data-slot=doc-field] > div` | 1136,528,128,19 |  |
| rec:salesInvoice:approved | Bút toán2 | 1440, 390 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 197px trong ô 123px): "Chọn tài khoản chiết khấu thêm" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,528,123,19 |  |
| rec:salesInvoice:approved | Bút toán2 | 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (rộng 143px trong ô 128px): "Số đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,693,128,19 |  |
| rec:salesInvoice:approved | Bút toán2 | 1440, 390 | xem | "…" không có tooltip hiện đủ chữ (rộng 159px trong ô 128px): "Ngày đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,731,128,19 |  |
| rec:salesInvoice:approved | Bút toán2 | 1440 | xem | Hàng thấp nhất của bảng cao 56px, luật 32px | `tr[data-slot=table-row]` | 308,189,786,56 | [ảnh](shots/rec-salesinvoice-approved/view-b-t-to-n2-1440-light-rowsize.png) (có trong git) |
| rec:salesInvoice:approved | Bút toán2 | 1440 | xem | Hàng tiêu đề cao 33px, luật 30px | `tr[data-slot=table-row]` | 308,156,786,33 | [ảnh](shots/rec-salesinvoice-approved/view-b-t-to-n2-1440-light-rowsize.png) (có trong git) |
| rec:salesInvoice:approved | Tệp đính kèm0 | 1440 | xem | "…" không có tooltip hiện đủ chữ (rộng 162px trong ô 128px): "Tài khoản chiết khấu thêm" | `div[data-slot=doc-field] > div` | 1136,528,128,19 |  |
| rec:salesInvoice:approved | Tệp đính kèm0 | 1440 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 197px trong ô 123px): "Chọn tài khoản chiết khấu thêm" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,528,123,19 |  |
| rec:salesInvoice:approved | Tệp đính kèm0 | 1440 | xem | "…" không có tooltip hiện đủ chữ (rộng 143px trong ô 128px): "Số đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,693,128,19 |  |
| rec:salesInvoice:approved | Tệp đính kèm0 | 1440 | xem | "…" không có tooltip hiện đủ chữ (rộng 159px trong ô 128px): "Ngày đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,731,128,19 |  |
| rec:salesInvoice:approved | Bình luận0 | 1440 | xem | "…" không có tooltip hiện đủ chữ (rộng 162px trong ô 128px): "Tài khoản chiết khấu thêm" | `div[data-slot=doc-field] > div` | 1136,528,128,19 |  |
| rec:salesInvoice:approved | Bình luận0 | 1440 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 197px trong ô 123px): "Chọn tài khoản chiết khấu thêm" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,528,123,19 |  |
| rec:salesInvoice:approved | Bình luận0 | 1440 | xem | "…" không có tooltip hiện đủ chữ (rộng 143px trong ô 128px): "Số đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,693,128,19 |  |
| rec:salesInvoice:approved | Bình luận0 | 1440 | xem | "…" không có tooltip hiện đủ chữ (rộng 159px trong ô 128px): "Ngày đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,731,128,19 |  |
| rec:salesInvoice:approved | Nhật ký3 | 1440 | xem | "…" không có tooltip hiện đủ chữ (rộng 162px trong ô 128px): "Tài khoản chiết khấu thêm" | `div[data-slot=doc-field] > div` | 1136,528,128,19 |  |
| rec:salesInvoice:approved | Nhật ký3 | 1440 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 197px trong ô 123px): "Chọn tài khoản chiết khấu thêm" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,528,123,19 |  |
| rec:salesInvoice:approved | Nhật ký3 | 1440 | xem | "…" không có tooltip hiện đủ chữ (rộng 143px trong ô 128px): "Số đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,693,128,19 |  |
| rec:salesInvoice:approved | Nhật ký3 | 1440 | xem | "…" không có tooltip hiện đủ chữ (rộng 159px trong ô 128px): "Ngày đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,731,128,19 |  |
| rec:salesInvoice:draft | Dòng hàng1 | 1780, 1440d, 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 138px trong ô 103px): "VND, Đồng Việt Nam" | `span[data-slot=select-value]` | 1277,265,103,20 | [ảnh](shots/rec-salesinvoice-draft/edit-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:salesInvoice:draft | Dòng hàng1 | 1440d, 1440 | soạn | Số tiền, mã chứng từ hoặc ngày bị cắt (rộng 82px trong ô 79px): "06/12/2026" | `button[data-slot=popover-trigger] > span.truncate` | 1299,592,79,20 | [ảnh](shots/rec-salesinvoice-draft/edit-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:salesInvoice:draft | Dòng hàng1 | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | "…" không có tooltip hiện đủ chữ (rộng 170px trong ô 128px): "Mẫu điều khoản thanh toán" | `div[data-slot=doc-field] > div.flex > label` | 1130,630,128,20 | [ảnh](shots/rec-salesinvoice-draft/edit-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:salesInvoice:draft | Dòng hàng1 | 1780, 1440d, 1440, 390d, 390 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 162px trong ô 51px): "Phải thu của khách hàng" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1323,784,51,20 | [ảnh](shots/rec-salesinvoice-draft/edit-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:salesInvoice:draft | Dòng hàng1 | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | "…" không có tooltip hiện đủ chữ (rộng 177px trong ô 128px): "Tài khoản doanh thu đối ứng" | `div[data-slot=doc-field] > div.flex > label` | 1130,883,128,20 | [ảnh](shots/rec-salesinvoice-draft/edit-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:salesInvoice:draft | Dòng hàng1 | 768, 390d, 390 | soạn | "…" không có tooltip hiện đủ chữ (rộng 150px trong ô 128px): "Điều khoản và điều kiện" | `div[data-slot=doc-field] > div.flex > label` | 17,612,128,20 | [ảnh](shots/rec-salesinvoice-draft/edit-d-ng-h-ng1-390-dark-clip.png) (có trong git) |
| rec:salesInvoice:draft | Thanh toán0 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 138px trong ô 103px): "VND, Đồng Việt Nam" | `span[data-slot=select-value]` | 1277,265,103,20 |  |
| rec:salesInvoice:draft | Thanh toán0 | 1440 | soạn | Số tiền, mã chứng từ hoặc ngày bị cắt (rộng 82px trong ô 79px): "06/12/2026" | `button[data-slot=popover-trigger] > span.truncate` | 1299,592,79,20 |  |
| rec:salesInvoice:draft | Thanh toán0 | 1440, 390 | soạn | "…" không có tooltip hiện đủ chữ (rộng 170px trong ô 128px): "Mẫu điều khoản thanh toán" | `div[data-slot=doc-field] > div.flex > label` | 1130,630,128,20 |  |
| rec:salesInvoice:draft | Thanh toán0 | 1440, 390 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 162px trong ô 51px): "Phải thu của khách hàng" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1323,784,51,20 |  |
| rec:salesInvoice:draft | Thanh toán0 | 1440, 390 | soạn | "…" không có tooltip hiện đủ chữ (rộng 177px trong ô 128px): "Tài khoản doanh thu đối ứng" | `div[data-slot=doc-field] > div.flex > label` | 1130,883,128,20 |  |
| rec:salesInvoice:draft | Bút toán2 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 138px trong ô 103px): "VND, Đồng Việt Nam" | `span[data-slot=select-value]` | 1277,265,103,20 |  |
| rec:salesInvoice:draft | Bút toán2 | 1440 | soạn | Số tiền, mã chứng từ hoặc ngày bị cắt (rộng 82px trong ô 79px): "06/12/2026" | `button[data-slot=popover-trigger] > span.truncate` | 1299,592,79,20 |  |
| rec:salesInvoice:draft | Bút toán2 | 1440, 390 | soạn | "…" không có tooltip hiện đủ chữ (rộng 170px trong ô 128px): "Mẫu điều khoản thanh toán" | `div[data-slot=doc-field] > div.flex > label` | 1130,630,128,20 |  |
| rec:salesInvoice:draft | Bút toán2 | 1440, 390 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 162px trong ô 51px): "Phải thu của khách hàng" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1323,784,51,20 |  |
| rec:salesInvoice:draft | Bút toán2 | 1440, 390 | soạn | "…" không có tooltip hiện đủ chữ (rộng 177px trong ô 128px): "Tài khoản doanh thu đối ứng" | `div[data-slot=doc-field] > div.flex > label` | 1130,883,128,20 |  |
| rec:salesInvoice:draft | Bút toán2 | 1440 | soạn | Hàng thấp nhất của bảng cao 56px, luật 32px | `tr[data-slot=table-row]` | 308,307,780,56 | [ảnh](shots/rec-salesinvoice-draft/edit-b-t-to-n2-1440-light-rowsize.png) (có trong git) |
| rec:salesInvoice:draft | Bút toán2 | 1440 | soạn | Hàng tiêu đề cao 33px, luật 30px | `tr[data-slot=table-row]` | 308,274,780,33 | [ảnh](shots/rec-salesinvoice-draft/edit-b-t-to-n2-1440-light-rowsize.png) (có trong git) |
| rec:salesInvoice:draft | Tệp đính kèm1 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 138px trong ô 103px): "VND, Đồng Việt Nam" | `span[data-slot=select-value]` | 1277,265,103,20 |  |
| rec:salesInvoice:draft | Tệp đính kèm1 | 1440 | soạn | Số tiền, mã chứng từ hoặc ngày bị cắt (rộng 82px trong ô 79px): "06/12/2026" | `button[data-slot=popover-trigger] > span.truncate` | 1299,592,79,20 |  |
| rec:salesInvoice:draft | Tệp đính kèm1 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 170px trong ô 128px): "Mẫu điều khoản thanh toán" | `div[data-slot=doc-field] > div.flex > label` | 1130,630,128,20 |  |
| rec:salesInvoice:draft | Tệp đính kèm1 | 1440 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 162px trong ô 51px): "Phải thu của khách hàng" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1323,784,51,20 |  |
| rec:salesInvoice:draft | Tệp đính kèm1 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 177px trong ô 128px): "Tài khoản doanh thu đối ứng" | `div[data-slot=doc-field] > div.flex > label` | 1130,883,128,20 |  |
| rec:salesInvoice:draft | Bình luận0 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 138px trong ô 103px): "VND, Đồng Việt Nam" | `span[data-slot=select-value]` | 1277,265,103,20 |  |
| rec:salesInvoice:draft | Bình luận0 | 1440 | soạn | Số tiền, mã chứng từ hoặc ngày bị cắt (rộng 82px trong ô 79px): "06/12/2026" | `button[data-slot=popover-trigger] > span.truncate` | 1299,592,79,20 |  |
| rec:salesInvoice:draft | Bình luận0 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 170px trong ô 128px): "Mẫu điều khoản thanh toán" | `div[data-slot=doc-field] > div.flex > label` | 1130,630,128,20 |  |
| rec:salesInvoice:draft | Bình luận0 | 1440 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 162px trong ô 51px): "Phải thu của khách hàng" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1323,784,51,20 |  |
| rec:salesInvoice:draft | Bình luận0 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 177px trong ô 128px): "Tài khoản doanh thu đối ứng" | `div[data-slot=doc-field] > div.flex > label` | 1130,883,128,20 |  |
| rec:salesInvoice:draft | Nhật ký2 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 138px trong ô 103px): "VND, Đồng Việt Nam" | `span[data-slot=select-value]` | 1277,265,103,20 |  |
| rec:salesInvoice:draft | Nhật ký2 | 1440 | soạn | Số tiền, mã chứng từ hoặc ngày bị cắt (rộng 82px trong ô 79px): "06/12/2026" | `button[data-slot=popover-trigger] > span.truncate` | 1299,592,79,20 |  |
| rec:salesInvoice:draft | Nhật ký2 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 170px trong ô 128px): "Mẫu điều khoản thanh toán" | `div[data-slot=doc-field] > div.flex > label` | 1130,630,128,20 |  |
| rec:salesInvoice:draft | Nhật ký2 | 1440 | soạn | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 162px trong ô 51px): "Phải thu của khách hàng" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 1323,784,51,20 |  |
| rec:salesInvoice:draft | Nhật ký2 | 1440 | soạn | "…" không có tooltip hiện đủ chữ (rộng 177px trong ô 128px): "Tài khoản doanh thu đối ứng" | `div[data-slot=doc-field] > div.flex > label` | 1130,883,128,20 |  |
| rec:salesInvoice:draft | Thanh toán0 | 390 | soạn | "…" không có tooltip hiện đủ chữ (rộng 150px trong ô 128px): "Điều khoản và điều kiện" | `div[data-slot=doc-field] > div.flex > label` | 17,1653,128,20 |  |
| rec:salesInvoice:draft | Bút toán2 | 390 | soạn | "…" không có tooltip hiện đủ chữ (rộng 150px trong ô 128px): "Điều khoản và điều kiện" | `div[data-slot=doc-field] > div.flex > label` | 17,1641,128,20 |  |

### Luật 23: ô nhập một chiều cao

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:purchaseInvoice:draft | Dòng hàng1 | 1440d, 1440, 1024 | soạn | Ô nhập trong một hàng lệch nhau: cao 32 đến 70px, tâm lệch 0px | `button[data-slot=catalog-picker]` | 379,337,208,70 | [ảnh](shots/rec-purchaseinvoice-draft/edit-d-ng-h-ng1-1440-dark-inputheights.png) (có trong git) |

### Vùng chạm ≥ 44px (768, 390)

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:purchaseInvoice:approved | Dòng hàng1 | 768 | xem | Vùng chạm 20×44px, dưới 44px | `div[data-slot=doc-lines] > div[role=row] > div[role=cell] > button.flex` | 91,528,20,44 | [ảnh](shots/rec-purchaseinvoice-approved/view-d-ng-h-ng1-768-light-touch.png) (có trong git) |
| rec:salesInvoice:approved | Dòng hàng1 | 768 | xem | Vùng chạm 20×44px, dưới 44px | `div[data-slot=doc-lines] > div[role=row] > div[role=cell] > button.flex` | 91,483,20,44 | [ảnh](shots/rec-salesinvoice-approved/view-d-ng-h-ng1-768-light-touch.png) (có trong git) |
