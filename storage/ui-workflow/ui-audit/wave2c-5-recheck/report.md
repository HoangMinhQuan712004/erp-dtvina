# Báo cáo máy chấm giao diện, wave2c-5-recheck

Chạy trên https://erpc.superbai.io/main. 4 màn, 68 tổ hợp (màn × tab × độ rộng × giao diện × chế độ), 3 phút. 94 lỗi riêng biệt (đã gộp hàng lặp và độ rộng), 94 chắc chắn, 0 nghi.

## Tổng số lỗi theo luật

| Luật | Lỗi | Chắc chắn | Nghi | Số lần lặp cộng dồn |
| --- | ---: | ---: | ---: | ---: |
| Mục 10b: danh mục giữ nguyên (cấu hình cột, kéo cột, cột cuối, thanh cuộn) | 1 | 1 | 0 | 1 |
| Luật 22: không cắt chữ, kích thước hàng | 92 | 92 | 0 | 92 |
| Luật 23: ô nhập một chiều cao | 1 | 1 | 0 | 1 |

## Tổng số lỗi theo màn

| Màn | Lỗi | Chắc chắn | Luật vi phạm |
| --- | ---: | ---: | --- |
| rec:salesInvoice:approved | 43 | 43 | 22 |
| rec:salesInvoice:draft | 29 | 29 | 22 |
| rec:purchaseInvoice:approved | 11 | 11 | 10b, 22 |
| rec:purchaseInvoice:draft | 11 | 11 | 22, 23 |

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

### Mục 10b: danh mục giữ nguyên (cấu hình cột, kéo cột, cột cuối, thanh cuộn)

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:purchaseInvoice:approved | Dòng hàng1 | 1440, 1024 | xem | Thanh cuộn ngang thừa: chỉ tràn 2px | `div[data-slot=doc-lines]` | 696,412,713,93 | [ảnh](shots/rec-purchaseinvoice-approved/view-d-ng-h-ng1-1440-light-keeplist.png) (có trong git) |

### Luật 22: không cắt chữ, kích thước hàng

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:purchaseInvoice:approved | Dòng hàng1 | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Chữ bị cắt ngang (rộng 155px trong ô 128px): "Tài khoản chi phí đối ứng" | `div[data-slot=doc-field] > div.truncate` | 696,594,128,19 | [ảnh](shots/rec-purchaseinvoice-approved/view-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:purchaseInvoice:approved | Dòng hàng1 | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Chữ bị cắt ngang (rộng 216px trong ô 128px): "Tài khoản tiền mặt hoặc ngân hàng" | `div[data-slot=doc-field] > div` | 696,663,128,19 | [ảnh](shots/rec-purchaseinvoice-approved/view-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:purchaseInvoice:approved | Dòng hàng1 | 390d, 390 | xem | Chữ bị cắt ngang (rộng 251px trong ô 192px): "Chọn tài khoản tiền mặt hoặc ngân hàng" | `button[data-slot=allow-empty] > span.min-w-0` | 164,288,192,19 | [ảnh](shots/rec-purchaseinvoice-approved/view-d-ng-h-ng1-390-dark-clip.png) (có trong git) |
| rec:purchaseInvoice:approved | Thanh toán0 | 1440, 390 | xem | Chữ bị cắt ngang (rộng 155px trong ô 128px): "Tài khoản chi phí đối ứng" | `div[data-slot=doc-field] > div.truncate` | 696,515,128,19 |  |
| rec:purchaseInvoice:approved | Thanh toán0 | 1440, 390 | xem | Chữ bị cắt ngang (rộng 216px trong ô 128px): "Tài khoản tiền mặt hoặc ngân hàng" | `div[data-slot=doc-field] > div` | 696,584,128,19 |  |
| rec:purchaseInvoice:approved | Bút toán2 | 1440, 390 | xem | Chữ bị cắt ngang (rộng 155px trong ô 128px): "Tài khoản chi phí đối ứng" | `div[data-slot=doc-field] > div.truncate` | 696,710,128,19 |  |
| rec:purchaseInvoice:approved | Bút toán2 | 1440, 390 | xem | Chữ bị cắt ngang (rộng 216px trong ô 128px): "Tài khoản tiền mặt hoặc ngân hàng" | `div[data-slot=doc-field] > div` | 696,779,128,19 |  |
| rec:purchaseInvoice:approved | Bút toán2 | 1440 | xem | Hàng thấp nhất của bảng cao 57px, luật 32px | `tr[data-slot=table-row]` | 697,447,711,80 | [ảnh](shots/rec-purchaseinvoice-approved/view-b-t-to-n2-1440-light-rowsize.png) (có trong git) |
| rec:purchaseInvoice:approved | Thanh toán0 | 390 | xem | Chữ bị cắt ngang (rộng 251px trong ô 192px): "Chọn tài khoản tiền mặt hoặc ngân hàng" | `button[data-slot=allow-empty] > span.min-w-0` | 164,683,192,19 |  |
| rec:purchaseInvoice:approved | Bút toán2 | 390 | xem | Chữ bị cắt ngang (rộng 251px trong ô 192px): "Chọn tài khoản tiền mặt hoặc ngân hàng" | `button[data-slot=allow-empty] > span.min-w-0` | 164,992,192,19 |  |
| rec:purchaseInvoice:draft | Dòng hàng1 | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Chữ bị cắt ngang (rộng 170px trong ô 128px): "Mẫu điều khoản thanh toán" | `div[data-slot=doc-field] > div.flex` | 696,-22,128,20 | [ảnh](shots/rec-purchaseinvoice-draft/edit-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:purchaseInvoice:draft | Dòng hàng1 | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Chữ bị cắt ngang (rộng 155px trong ô 128px): "Tài khoản chi phí đối ứng" | `div[data-slot=doc-field] > div.flex` | 696,258,128,20 | [ảnh](shots/rec-purchaseinvoice-draft/edit-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:purchaseInvoice:draft | Dòng hàng1 | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Chữ bị cắt ngang (rộng 150px trong ô 128px): "Điều khoản và điều kiện" | `div[data-slot=doc-field] > div.flex` | 696,592,128,20 | [ảnh](shots/rec-purchaseinvoice-draft/edit-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:purchaseInvoice:draft | Thanh toán0 | 1440, 390 | soạn | Chữ bị cắt ngang (rộng 170px trong ô 128px): "Mẫu điều khoản thanh toán" | `div[data-slot=doc-field] > div.flex` | 696,1040,128,20 |  |
| rec:purchaseInvoice:draft | Thanh toán0 | 1440, 390 | soạn | Chữ bị cắt ngang (rộng 155px trong ô 128px): "Tài khoản chi phí đối ứng" | `div[data-slot=doc-field] > div.flex` | 696,1320,128,20 |  |
| rec:purchaseInvoice:draft | Thanh toán0 | 1440, 390 | soạn | Chữ bị cắt ngang (rộng 150px trong ô 128px): "Điều khoản và điều kiện" | `div[data-slot=doc-field] > div.flex` | 696,1654,128,20 |  |
| rec:purchaseInvoice:draft | Bút toán2 | 1440, 390 | soạn | Chữ bị cắt ngang (rộng 170px trong ô 128px): "Mẫu điều khoản thanh toán" | `div[data-slot=doc-field] > div.flex` | 696,1053,128,20 |  |
| rec:purchaseInvoice:draft | Bút toán2 | 1440, 390 | soạn | Chữ bị cắt ngang (rộng 155px trong ô 128px): "Tài khoản chi phí đối ứng" | `div[data-slot=doc-field] > div.flex` | 696,1333,128,20 |  |
| rec:purchaseInvoice:draft | Bút toán2 | 1440, 390 | soạn | Chữ bị cắt ngang (rộng 150px trong ô 128px): "Điều khoản và điều kiện" | `div[data-slot=doc-field] > div.flex` | 696,1667,128,20 |  |
| rec:purchaseInvoice:draft | Bút toán2 | 1440 | soạn | Hàng thấp nhất của bảng cao 57px, luật 32px | `tr[data-slot=table-row]` | 697,771,711,80 | [ảnh](shots/rec-purchaseinvoice-draft/edit-b-t-to-n2-1440-light-rowsize.png) (có trong git) |
| rec:salesInvoice:approved | Dòng hàng1 | 1780, 1440d, 1440 | xem | Chữ bị cắt ngang (rộng 150px trong ô 145px): "Phải thu của khách hàng" | `div[data-slot=read-value]` | 1272,389,145,19 | [ảnh](shots/rec-salesinvoice-approved/view-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:salesInvoice:approved | Dòng hàng1 | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Chữ bị cắt ngang (rộng 177px trong ô 128px): "Tài khoản doanh thu đối ứng" | `div[data-slot=doc-field] > div.truncate` | 1136,414,128,19 | [ảnh](shots/rec-salesinvoice-approved/view-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:salesInvoice:approved | Dòng hàng1 | 1780, 1440d, 1440, 390d, 390 | xem | Chữ bị cắt ngang (rộng 249px trong ô 145px): "Doanh thu bán hàng và cung cấp dịch vụ" | `div[data-slot=read-value]` | 1272,414,145,19 | [ảnh](shots/rec-salesinvoice-approved/view-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:salesInvoice:approved | Dòng hàng1 | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Chữ bị cắt ngang (rộng 162px trong ô 128px): "Tài khoản chiết khấu thêm" | `div[data-slot=doc-field] > div` | 1136,483,128,19 | [ảnh](shots/rec-salesinvoice-approved/view-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:salesInvoice:approved | Dòng hàng1 | 1780, 1440d, 1440, 390d, 390 | xem | Chữ bị cắt ngang (rộng 197px trong ô 123px): "Chọn tài khoản chiết khấu thêm" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,483,123,19 | [ảnh](shots/rec-salesinvoice-approved/view-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:salesInvoice:approved | Dòng hàng1 | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Chữ bị cắt ngang (rộng 143px trong ô 128px): "Số đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,648,128,19 | [ảnh](shots/rec-salesinvoice-approved/view-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:salesInvoice:approved | Dòng hàng1 | 1780, 1440d, 1440, 1024, 768, 390d, 390 | xem | Chữ bị cắt ngang (rộng 159px trong ô 128px): "Ngày đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,686,128,19 | [ảnh](shots/rec-salesinvoice-approved/view-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:salesInvoice:approved | Thanh toán0 | 1440 | xem | Chữ bị cắt ngang (rộng 150px trong ô 145px): "Phải thu của khách hàng" | `div[data-slot=read-value]` | 1272,389,145,19 |  |
| rec:salesInvoice:approved | Thanh toán0 | 1440, 390 | xem | Chữ bị cắt ngang (rộng 177px trong ô 128px): "Tài khoản doanh thu đối ứng" | `div[data-slot=doc-field] > div.truncate` | 1136,414,128,19 |  |
| rec:salesInvoice:approved | Thanh toán0 | 1440, 390 | xem | Chữ bị cắt ngang (rộng 249px trong ô 145px): "Doanh thu bán hàng và cung cấp dịch vụ" | `div[data-slot=read-value]` | 1272,414,145,19 |  |
| rec:salesInvoice:approved | Thanh toán0 | 1440, 390 | xem | Chữ bị cắt ngang (rộng 162px trong ô 128px): "Tài khoản chiết khấu thêm" | `div[data-slot=doc-field] > div` | 1136,483,128,19 |  |
| rec:salesInvoice:approved | Thanh toán0 | 1440, 390 | xem | Chữ bị cắt ngang (rộng 197px trong ô 123px): "Chọn tài khoản chiết khấu thêm" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,483,123,19 |  |
| rec:salesInvoice:approved | Thanh toán0 | 1440, 390 | xem | Chữ bị cắt ngang (rộng 143px trong ô 128px): "Số đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,648,128,19 |  |
| rec:salesInvoice:approved | Thanh toán0 | 1440, 390 | xem | Chữ bị cắt ngang (rộng 159px trong ô 128px): "Ngày đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,686,128,19 |  |
| rec:salesInvoice:approved | Bút toán2 | 1440 | xem | Chữ bị cắt ngang (rộng 150px trong ô 145px): "Phải thu của khách hàng" | `div[data-slot=read-value]` | 1272,389,145,19 |  |
| rec:salesInvoice:approved | Bút toán2 | 1440, 390 | xem | Chữ bị cắt ngang (rộng 177px trong ô 128px): "Tài khoản doanh thu đối ứng" | `div[data-slot=doc-field] > div.truncate` | 1136,414,128,19 |  |
| rec:salesInvoice:approved | Bút toán2 | 1440, 390 | xem | Chữ bị cắt ngang (rộng 249px trong ô 145px): "Doanh thu bán hàng và cung cấp dịch vụ" | `div[data-slot=read-value]` | 1272,414,145,19 |  |
| rec:salesInvoice:approved | Bút toán2 | 1440, 390 | xem | Chữ bị cắt ngang (rộng 162px trong ô 128px): "Tài khoản chiết khấu thêm" | `div[data-slot=doc-field] > div` | 1136,483,128,19 |  |
| rec:salesInvoice:approved | Bút toán2 | 1440, 390 | xem | Chữ bị cắt ngang (rộng 197px trong ô 123px): "Chọn tài khoản chiết khấu thêm" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,483,123,19 |  |
| rec:salesInvoice:approved | Bút toán2 | 1440, 390 | xem | Chữ bị cắt ngang (rộng 143px trong ô 128px): "Số đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,648,128,19 |  |
| rec:salesInvoice:approved | Bút toán2 | 1440, 390 | xem | Chữ bị cắt ngang (rộng 159px trong ô 128px): "Ngày đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,686,128,19 |  |
| rec:salesInvoice:approved | Bút toán2 | 1440 | xem | Hàng thấp nhất của bảng cao 56px, luật 32px | `tr[data-slot=table-row]` | 266,186,828,56 | [ảnh](shots/rec-salesinvoice-approved/view-b-t-to-n2-1440-light-rowsize.png) (có trong git) |
| rec:salesInvoice:approved | Tệp đính kèm0 | 1440 | xem | Chữ bị cắt ngang (rộng 150px trong ô 145px): "Phải thu của khách hàng" | `div[data-slot=read-value]` | 1272,389,145,19 |  |
| rec:salesInvoice:approved | Tệp đính kèm0 | 1440 | xem | Chữ bị cắt ngang (rộng 177px trong ô 128px): "Tài khoản doanh thu đối ứng" | `div[data-slot=doc-field] > div.truncate` | 1136,414,128,19 |  |
| rec:salesInvoice:approved | Tệp đính kèm0 | 1440 | xem | Chữ bị cắt ngang (rộng 249px trong ô 145px): "Doanh thu bán hàng và cung cấp dịch vụ" | `div[data-slot=read-value]` | 1272,414,145,19 |  |
| rec:salesInvoice:approved | Tệp đính kèm0 | 1440 | xem | Chữ bị cắt ngang (rộng 162px trong ô 128px): "Tài khoản chiết khấu thêm" | `div[data-slot=doc-field] > div` | 1136,483,128,19 |  |
| rec:salesInvoice:approved | Tệp đính kèm0 | 1440 | xem | Chữ bị cắt ngang (rộng 197px trong ô 123px): "Chọn tài khoản chiết khấu thêm" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,483,123,19 |  |
| rec:salesInvoice:approved | Tệp đính kèm0 | 1440 | xem | Chữ bị cắt ngang (rộng 143px trong ô 128px): "Số đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,648,128,19 |  |
| rec:salesInvoice:approved | Tệp đính kèm0 | 1440 | xem | Chữ bị cắt ngang (rộng 159px trong ô 128px): "Ngày đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,686,128,19 |  |
| rec:salesInvoice:approved | Bình luận0 | 1440 | xem | Chữ bị cắt ngang (rộng 150px trong ô 145px): "Phải thu của khách hàng" | `div[data-slot=read-value]` | 1272,389,145,19 |  |
| rec:salesInvoice:approved | Bình luận0 | 1440 | xem | Chữ bị cắt ngang (rộng 177px trong ô 128px): "Tài khoản doanh thu đối ứng" | `div[data-slot=doc-field] > div.truncate` | 1136,414,128,19 |  |
| rec:salesInvoice:approved | Bình luận0 | 1440 | xem | Chữ bị cắt ngang (rộng 249px trong ô 145px): "Doanh thu bán hàng và cung cấp dịch vụ" | `div[data-slot=read-value]` | 1272,414,145,19 |  |
| rec:salesInvoice:approved | Bình luận0 | 1440 | xem | Chữ bị cắt ngang (rộng 162px trong ô 128px): "Tài khoản chiết khấu thêm" | `div[data-slot=doc-field] > div` | 1136,483,128,19 |  |
| rec:salesInvoice:approved | Bình luận0 | 1440 | xem | Chữ bị cắt ngang (rộng 197px trong ô 123px): "Chọn tài khoản chiết khấu thêm" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,483,123,19 |  |
| rec:salesInvoice:approved | Bình luận0 | 1440 | xem | Chữ bị cắt ngang (rộng 143px trong ô 128px): "Số đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,648,128,19 |  |
| rec:salesInvoice:approved | Bình luận0 | 1440 | xem | Chữ bị cắt ngang (rộng 159px trong ô 128px): "Ngày đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,686,128,19 |  |
| rec:salesInvoice:approved | Nhật ký3 | 1440 | xem | Chữ bị cắt ngang (rộng 150px trong ô 145px): "Phải thu của khách hàng" | `div[data-slot=read-value]` | 1272,389,145,19 |  |
| rec:salesInvoice:approved | Nhật ký3 | 1440 | xem | Chữ bị cắt ngang (rộng 177px trong ô 128px): "Tài khoản doanh thu đối ứng" | `div[data-slot=doc-field] > div.truncate` | 1136,414,128,19 |  |
| rec:salesInvoice:approved | Nhật ký3 | 1440 | xem | Chữ bị cắt ngang (rộng 249px trong ô 145px): "Doanh thu bán hàng và cung cấp dịch vụ" | `div[data-slot=read-value]` | 1272,414,145,19 |  |
| rec:salesInvoice:approved | Nhật ký3 | 1440 | xem | Chữ bị cắt ngang (rộng 162px trong ô 128px): "Tài khoản chiết khấu thêm" | `div[data-slot=doc-field] > div` | 1136,483,128,19 |  |
| rec:salesInvoice:approved | Nhật ký3 | 1440 | xem | Chữ bị cắt ngang (rộng 197px trong ô 123px): "Chọn tài khoản chiết khấu thêm" | `button[data-slot=allow-empty] > span.min-w-0` | 1283,483,123,19 |  |
| rec:salesInvoice:approved | Nhật ký3 | 1440 | xem | Chữ bị cắt ngang (rộng 143px trong ô 128px): "Số đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,648,128,19 |  |
| rec:salesInvoice:approved | Nhật ký3 | 1440 | xem | Chữ bị cắt ngang (rộng 159px trong ô 128px): "Ngày đơn đặt hàng khách" | `div[data-slot=doc-field] > div` | 1136,686,128,19 |  |
| rec:salesInvoice:draft | Dòng hàng1 | 1780, 1440d, 1440 | soạn | Chữ bị cắt ngang (rộng 138px trong ô 103px): "VND, Đồng Việt Nam" | `span[data-slot=select-value]` | 1277,265,103,20 | [ảnh](shots/rec-salesinvoice-draft/edit-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:salesInvoice:draft | Dòng hàng1 | 1780, 1440d, 1440 | soạn | Chữ bị cắt ngang (rộng 82px trong ô 79px): "06/12/2026" | `button[data-slot=popover-trigger] > span.truncate` | 1299,592,79,20 | [ảnh](shots/rec-salesinvoice-draft/edit-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:salesInvoice:draft | Dòng hàng1 | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Chữ bị cắt ngang (rộng 170px trong ô 128px): "Mẫu điều khoản thanh toán" | `div[data-slot=doc-field] > div.flex` | 1130,630,128,20 | [ảnh](shots/rec-salesinvoice-draft/edit-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:salesInvoice:draft | Dòng hàng1 | 1780, 1440d, 1440, 1024, 768, 390d, 390 | soạn | Chữ bị cắt ngang (rộng 177px trong ô 128px): "Tài khoản doanh thu đối ứng" | `div[data-slot=doc-field] > div.flex` | 1130,883,128,20 | [ảnh](shots/rec-salesinvoice-draft/edit-d-ng-h-ng1-1440-dark-clip.png) (có trong git) |
| rec:salesInvoice:draft | Dòng hàng1 | 768, 390d, 390 | soạn | Chữ bị cắt ngang (rộng 150px trong ô 128px): "Điều khoản và điều kiện" | `div[data-slot=doc-field] > div.flex` | 17,612,128,20 | [ảnh](shots/rec-salesinvoice-draft/edit-d-ng-h-ng1-390-dark-clip.png) (có trong git) |
| rec:salesInvoice:draft | Thanh toán0 | 1440 | soạn | Chữ bị cắt ngang (rộng 138px trong ô 103px): "VND, Đồng Việt Nam" | `span[data-slot=select-value]` | 1277,265,103,20 |  |
| rec:salesInvoice:draft | Thanh toán0 | 1440 | soạn | Chữ bị cắt ngang (rộng 82px trong ô 79px): "06/12/2026" | `button[data-slot=popover-trigger] > span.truncate` | 1299,592,79,20 |  |
| rec:salesInvoice:draft | Thanh toán0 | 1440, 390 | soạn | Chữ bị cắt ngang (rộng 170px trong ô 128px): "Mẫu điều khoản thanh toán" | `div[data-slot=doc-field] > div.flex` | 1130,630,128,20 |  |
| rec:salesInvoice:draft | Thanh toán0 | 1440, 390 | soạn | Chữ bị cắt ngang (rộng 177px trong ô 128px): "Tài khoản doanh thu đối ứng" | `div[data-slot=doc-field] > div.flex` | 1130,883,128,20 |  |
| rec:salesInvoice:draft | Bút toán2 | 1440 | soạn | Chữ bị cắt ngang (rộng 138px trong ô 103px): "VND, Đồng Việt Nam" | `span[data-slot=select-value]` | 1277,265,103,20 |  |
| rec:salesInvoice:draft | Bút toán2 | 1440 | soạn | Chữ bị cắt ngang (rộng 82px trong ô 79px): "06/12/2026" | `button[data-slot=popover-trigger] > span.truncate` | 1299,592,79,20 |  |
| rec:salesInvoice:draft | Bút toán2 | 1440, 390 | soạn | Chữ bị cắt ngang (rộng 170px trong ô 128px): "Mẫu điều khoản thanh toán" | `div[data-slot=doc-field] > div.flex` | 1130,630,128,20 |  |
| rec:salesInvoice:draft | Bút toán2 | 1440, 390 | soạn | Chữ bị cắt ngang (rộng 177px trong ô 128px): "Tài khoản doanh thu đối ứng" | `div[data-slot=doc-field] > div.flex` | 1130,883,128,20 |  |
| rec:salesInvoice:draft | Bút toán2 | 1440 | soạn | Hàng thấp nhất của bảng cao 56px, luật 32px | `tr[data-slot=table-row]` | 266,304,822,56 | [ảnh](shots/rec-salesinvoice-draft/edit-b-t-to-n2-1440-light-rowsize.png) (có trong git) |
| rec:salesInvoice:draft | Tệp đính kèm1 | 1440 | soạn | Chữ bị cắt ngang (rộng 138px trong ô 103px): "VND, Đồng Việt Nam" | `span[data-slot=select-value]` | 1277,265,103,20 |  |
| rec:salesInvoice:draft | Tệp đính kèm1 | 1440 | soạn | Chữ bị cắt ngang (rộng 82px trong ô 79px): "06/12/2026" | `button[data-slot=popover-trigger] > span.truncate` | 1299,592,79,20 |  |
| rec:salesInvoice:draft | Tệp đính kèm1 | 1440 | soạn | Chữ bị cắt ngang (rộng 170px trong ô 128px): "Mẫu điều khoản thanh toán" | `div[data-slot=doc-field] > div.flex` | 1130,630,128,20 |  |
| rec:salesInvoice:draft | Tệp đính kèm1 | 1440 | soạn | Chữ bị cắt ngang (rộng 177px trong ô 128px): "Tài khoản doanh thu đối ứng" | `div[data-slot=doc-field] > div.flex` | 1130,883,128,20 |  |
| rec:salesInvoice:draft | Bình luận0 | 1440 | soạn | Chữ bị cắt ngang (rộng 138px trong ô 103px): "VND, Đồng Việt Nam" | `span[data-slot=select-value]` | 1277,265,103,20 |  |
| rec:salesInvoice:draft | Bình luận0 | 1440 | soạn | Chữ bị cắt ngang (rộng 82px trong ô 79px): "06/12/2026" | `button[data-slot=popover-trigger] > span.truncate` | 1299,592,79,20 |  |
| rec:salesInvoice:draft | Bình luận0 | 1440 | soạn | Chữ bị cắt ngang (rộng 170px trong ô 128px): "Mẫu điều khoản thanh toán" | `div[data-slot=doc-field] > div.flex` | 1130,630,128,20 |  |
| rec:salesInvoice:draft | Bình luận0 | 1440 | soạn | Chữ bị cắt ngang (rộng 177px trong ô 128px): "Tài khoản doanh thu đối ứng" | `div[data-slot=doc-field] > div.flex` | 1130,883,128,20 |  |
| rec:salesInvoice:draft | Nhật ký2 | 1440 | soạn | Chữ bị cắt ngang (rộng 138px trong ô 103px): "VND, Đồng Việt Nam" | `span[data-slot=select-value]` | 1277,265,103,20 |  |
| rec:salesInvoice:draft | Nhật ký2 | 1440 | soạn | Chữ bị cắt ngang (rộng 82px trong ô 79px): "06/12/2026" | `button[data-slot=popover-trigger] > span.truncate` | 1299,592,79,20 |  |
| rec:salesInvoice:draft | Nhật ký2 | 1440 | soạn | Chữ bị cắt ngang (rộng 170px trong ô 128px): "Mẫu điều khoản thanh toán" | `div[data-slot=doc-field] > div.flex` | 1130,630,128,20 |  |
| rec:salesInvoice:draft | Nhật ký2 | 1440 | soạn | Chữ bị cắt ngang (rộng 177px trong ô 128px): "Tài khoản doanh thu đối ứng" | `div[data-slot=doc-field] > div.flex` | 1130,883,128,20 |  |
| rec:salesInvoice:draft | Dòng hàng1 | 768 | soạn | Chữ bị cắt ngang (rộng 78px trong ô 65px): "[smoke] Cái" | `button[data-slot=catalog-picker] > span.grid > span.min-w-0` | 359,-352,65,20 | [ảnh](shots/rec-salesinvoice-draft/edit-d-ng-h-ng1-768-light-clip.png) (có trong git) |
| rec:salesInvoice:draft | Thanh toán0 | 390 | soạn | Chữ bị cắt ngang (rộng 150px trong ô 128px): "Điều khoản và điều kiện" | `div[data-slot=doc-field] > div.flex` | 17,1653,128,20 |  |
| rec:salesInvoice:draft | Bút toán2 | 390 | soạn | Chữ bị cắt ngang (rộng 150px trong ô 128px): "Điều khoản và điều kiện" | `div[data-slot=doc-field] > div.flex` | 17,1641,128,20 |  |

### Luật 23: ô nhập một chiều cao

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rec:purchaseInvoice:draft | Thanh toán0 | 1440 | soạn | Ô nhập trong một hàng lệch nhau: cao 32 đến 50px, tâm lệch 0px | `button[data-slot=catalog-picker]` | 768,750,165,50 | [ảnh](shots/rec-purchaseinvoice-draft/edit-thanh-to-n0-1440-light-inputheights.png) (có trong git) |
