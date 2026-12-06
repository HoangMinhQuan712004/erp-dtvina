# Phán quyết luật 22 trên bốn hoá đơn (staging c6dbf958)

Máy đã sửa: chữ cắt bằng CutText có "…" và tooltip không còn bị báo. Còn lại là các chỗ không phải CutText.

| Bộ chọn | Chữ | Lần | Kết luận |
| --- | --- | ---: | --- |
| `div[data-slot=doc-field] > div.flex > label` | Mẫu điều khoản thanh toán, Tài khoản chi phí đối ứng, Tài khoản doanh thu đối ứng, Điều khoản và điều kiện | 66 | Màn sai: nhãn nhóm thuộc tính có "…" nhưng không có tooltip |
| `div[data-slot=doc-field] > div` | Tài khoản tiền mặt hoặc ngân hàng, Tài khoản chiết khấu thêm, Số đơn đặt hàng khách, Ngày đơn đặt hàng khách | 56 | Màn sai: như trên (nhãn hoặc gợi ý không có tooltip) |
| `span[data-slot=select-value]` | VND, Đồng Việt Nam | 16 | Màn sai: tên trong ô chọn Tiền tệ cắt bằng line-clamp, không có tooltip |
| `button[data-slot=popover-trigger] > span.truncate` | 06/12/2026, 10/01/2027 (Hạn thanh toán) | 14 | Màn sai: ngày bị cắt, không thuộc bốn chỗ được phép |
| `button[data-slot=catalog-picker] > span.grid > span.min-w-0`, `button[data-slot=allow-empty] > span.min-w-0` | Phải thu của khách hàng, Công nợ 45 ngày, Bảng giá mua, Chọn tài khoản... | 70 | Nghi: có "…" và chỉ có `title`, không hiện khi chạm; nên dùng CutText |
