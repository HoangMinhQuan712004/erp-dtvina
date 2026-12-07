# Báo cáo máy chấm giao diện, wave5b-before

Chạy trên https://erpc.superbai.io/main. 27 màn, 68 tổ hợp (màn × tab × độ rộng × giao diện × chế độ), 4 phút. 51 lỗi riêng biệt (đã gộp hàng lặp và độ rộng), 50 chắc chắn, 1 nghi.

## Tổng số lỗi theo luật

| Luật | Lỗi | Chắc chắn | Nghi | Số lần lặp cộng dồn |
| --- | ---: | ---: | ---: | ---: |
| Luật 16: đoạn dài căn trái | 1 | 0 | 1 | 11 |
| Luật 20: cỡ chữ trong thang | 17 | 17 | 0 | 217 |
| Luật 22: không cắt chữ, kích thước hàng | 10 | 10 | 0 | 22 |
| Luật 29: không cắt chữ theo chiều dọc | 2 | 2 | 0 | 17 |
| Luật 30: một căn dòng cho mỗi hàng bảng | 2 | 2 | 0 | 8 |
| 35 | 5 | 5 | 0 | 5 |
| Bảng: không gì vượt ô, cột tên ≥ 13rem | 2 | 2 | 0 | 6 |
| Vùng chạm ≥ 44px (768, 390) | 12 | 12 | 0 | 471 |

## Tổng số lỗi theo màn

| Màn | Lỗi | Chắc chắn | Luật vi phạm |
| --- | ---: | ---: | --- |
| list:accounting-reports-general-ledger | 7 | 7 | 20, 22, 29, touch |
| list:accounting-reports-party-ledger | 6 | 6 | 20, 22, 29, touch |
| list:accounting-reports-aging-receivable | 5 | 5 | 35, touch |
| list:accounting-reports-balance-sheet | 5 | 5 | 20, 30, touch |
| list:accounting-reports-trial-balance | 4 | 4 | 20, touch |
| list:accounting-reports-vat-return | 4 | 4 | 20, 30, touch |
| list:accounting-reports-cash-flow | 3 | 3 | 20, 22 |
| list:accounting-reports-dimension-balance | 3 | 2 | 16, table |
| list:accounting-reports-aging-payable | 3 | 3 | 35, touch |
| list:accounting-reports-tt99-b01 | 2 | 2 | 20, 22 |
| list:accounting-reports-tt99-b02 | 2 | 2 | 20, 22 |
| list:accounting-reports-tt99-b03 | 2 | 2 | 20, 22 |
| list:accounting-reports-gross-net | 2 | 2 | 20 |
| list:accounting-reports-profit-and-loss | 2 | 2 | 20 |
| list:accounting-reports-tax-statement | 1 | 1 | touch |

## Luật 20: nhóm cỡ chữ ngoài thang (để quyết: thêm vào thang hay sửa)

| Cỡ chữ | Thành phần (data-slot / thẻ) | Số phần tử | Số màn | Ví dụ chữ | Màn mẫu | Ảnh |
| --- | --- | ---: | ---: | --- | --- | --- |
| 17px | statement-row/span | 72 | 4 | 111 | list:accounting-reports-balance-sheet | [ảnh](shots/_font/17px-statement-row-span.png) (có trong git) |
| 17px | tt99-row/span | 43 | 3 | A - TÀI SẢN NGẮN HẠN | list:accounting-reports-tt99-b01 | [ảnh](shots/_font/17px-tt99-row-span.png) (có trong git) |
| 17px | vat-row/span | 36 | 1 | Không phát sinh hoạt động mua, bán trong | list:accounting-reports-vat-return | [ảnh](shots/_font/17px-vat-row-span.png) (có trong git) |
| 17px | account-link/span | 28 | 1 | 111 | list:accounting-reports-trial-balance | [ảnh](shots/_font/17px-account-link-span.png) (có trong git) |
| 17px | statement-row/a | 16 | 4 | Tài sản | list:accounting-reports-balance-sheet | [ảnh](shots/_font/17px-statement-row-a.png) (có trong git) |
| 17px | vat-drill/span | 11 | 1 | 77.270.000 | list:accounting-reports-vat-return | [ảnh](shots/_font/17px-vat-drill-span.png) (có trong git) |
| 17px | ledger-summary/dd | 6 | 2 | 766.154.000 | list:accounting-reports-general-ledger | [ảnh](shots/_font/17px-ledger-summary-dd.png) (có trong git) |
| 17px | trial-row/span | 5 | 1 | Tài sản | list:accounting-reports-trial-balance | [ảnh](shots/_font/17px-trial-row-span.png) (có trong git) |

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
| list:accounting-reports-dimension-balance | chính | 390 | xem | (nghi) Đoạn chữ nhiều dòng căn phải (luật: căn trái dưới nhãn) (×11) | `div[data-slot=report-card] > div.flex > span.min-w-0 > a.inline-flex` | 275,453,80,44 | [ảnh](shots/list-accounting-reports-dimension-balance/view-ch-nh-390-light-align.png) (có trong git) |

### Luật 20: cỡ chữ trong thang

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting-reports-balance-sheet | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (statement-row/a) (×4) | `div.flex > div.flex > span.min-w-0 > a.inline-flex` | 73,723,57,44 | [ảnh](shots/_font/17px-statement-row-a.png) (có trong git) |
| list:accounting-reports-balance-sheet | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (statement-row/span) (×36) | `span.min-w-0 > a.inline-flex > span.min-w-0 > span.tabular-nums` | 41,835,33,20 | [ảnh](shots/_font/17px-statement-row-span.png) (có trong git) |
| list:accounting-reports-cash-flow | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (statement-row/span) (×7) | `div[data-slot=statement-row] > div.flex > div.flex > span.min-w-0` | 29,747,326,25 | [ảnh](shots/_font/17px-statement-row-span.png) (có trong git) |
| list:accounting-reports-cash-flow | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (statement-row/a) (×8) | `div.flex > div.flex > span.min-w-0 > a.inline-flex` | 29,824,128,44 | [ảnh](shots/_font/17px-statement-row-a.png) (có trong git) |
| list:accounting-reports-general-ledger | chính | 1780, 1440, 1024, 768 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (ledger-summary/dd) (×2) | `dl[data-slot=ledger-summary] > div.flex > dd.truncate` | 327,217,689,25 | [ảnh](shots/_font/17px-ledger-summary-dd.png) (có trong git) |
| list:accounting-reports-gross-net | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (statement-row/span) (×14) | `div[data-slot=statement-row] > div.flex > div.flex > span.min-w-0` | 29,335,326,25 | [ảnh](shots/_font/17px-statement-row-span.png) (có trong git) |
| list:accounting-reports-gross-net | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (statement-row/a) (×2) | `div.flex > div.flex > span.min-w-0 > a.inline-flex` | 73,412,225,44 | [ảnh](shots/_font/17px-statement-row-a.png) (có trong git) |
| list:accounting-reports-party-ledger | chính | 1440 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (ledger-summary/dd) (×4) | `dl[data-slot=ledger-summary] > div.flex > dd.truncate` | 327,221,248,25 | [ảnh](shots/_font/17px-ledger-summary-dd.png) (có trong git) |
| list:accounting-reports-profit-and-loss | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (statement-row/a) (×2) | `div.flex > div.flex > span.min-w-0 > a.inline-flex` | 73,723,225,44 | [ảnh](shots/_font/17px-statement-row-a.png) (có trong git) |
| list:accounting-reports-profit-and-loss | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (statement-row/span) (×15) | `span.min-w-0 > a.inline-flex > span.min-w-0 > span.tabular-nums` | 41,825,33,20 | [ảnh](shots/_font/17px-statement-row-span.png) (có trong git) |
| list:accounting-reports-trial-balance | chính | 390d, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (trial-row/span) (×5) | `div[data-slot=trial-row] > span.flex > span.min-w-0 > span.font-semibold` | 77,255,57,20 | [ảnh](shots/_font/17px-trial-row-span.png) (có trong git) |
| list:accounting-reports-trial-balance | chính | 390d, 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (account-link/span) (×28) | `a[data-slot=account-link] > span.tabular-nums` | 89,392,33,20 | [ảnh](shots/_font/17px-account-link-span.png) (có trong git) |
| list:accounting-reports-tt99-b01 | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (tt99-row/span) (×22) | `div[data-slot=tt99-row] > span.flex > span.min-w-0` | 29,303,192,25 | [ảnh](shots/_font/17px-tt99-row-span.png) (có trong git) |
| list:accounting-reports-tt99-b02 | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (tt99-row/span) (×10) | `div[data-slot=tt99-row] > span.flex > span.min-w-0` | 29,381,277,50 | [ảnh](shots/_font/17px-tt99-row-span.png) (có trong git) |
| list:accounting-reports-tt99-b03 | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (tt99-row/span) (×11) | `div[data-slot=tt99-row] > span.flex > span.min-w-0` | 29,381,186,25 | [ảnh](shots/_font/17px-tt99-row-span.png) (có trong git) |
| list:accounting-reports-vat-return | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (vat-row/span) (×36) | `div[data-slot=vat-row] > span.flex > span.break-words` | 29,531,326,50 | [ảnh](shots/_font/17px-vat-row-span.png) (có trong git) |
| list:accounting-reports-vat-return | chính | 390 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (vat-drill/span) (×11) | `a[data-slot=vat-drill] > span.tabular-nums` | 257,1009,98,25 | [ảnh](shots/_font/17px-vat-drill-span.png) (có trong git) |

### Luật 22: không cắt chữ, kích thước hàng

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting-reports-cash-flow | chính | 1440 | xem | Hàng thấp nhất của bảng cao 36px mà không có chữ xuống dòng, luật 32px | `tr[data-slot=table-row]` | 315,707,1086,36 | [ảnh](shots/list-accounting-reports-cash-flow/view-ch-nh-1440-light-rowsize.png) (có trong git) |
| list:accounting-reports-general-ledger | chính | 1780, 1024 | xem | Tên ở cột tên của bảng bị cắt, phải xuống dòng hoặc đủ chỗ (cao 72px trong ô 48px): "Hoá đơn mua mẫu 02: trả ngay bằng tiền m" (×4) | `span[data-slot=cut-text]` | 566,526,249,48 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting-reports-general-ledger | chính | 1780, 1024 | xem | Tên ở cột tên của bảng bị cắt, phải xuống dòng hoặc đủ chỗ (cao 72px trong ô 48px): "Phiếu chi mẫu 01: trả một phần hoá đơn m" | `span[data-slot=cut-text]` | 566,1174,249,48 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:accounting-reports-general-ledger | chính | 768 | xem | Tên ở cột tên của bảng bị cắt, phải xuống dòng hoặc đủ chỗ (cao 72px trong ô 48px): "Thuế GTGT được khấu trừ của hàng hóa, dị" | `span[data-slot=cut-text]` | 287,1138,138,48 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-768-light-clip.png) (có trong git) |
| list:accounting-reports-party-ledger | chính | 1440 | xem | Tên ở cột tên của bảng bị cắt, phải xuống dòng hoặc đủ chỗ (cao 96px trong ô 48px): "Amount VND 800000 received from [e2e] Kh" (×10) | `span[data-slot=cut-text]` | 466,1994,316,48 | [ảnh](shots/list-accounting-reports-party-ledger/view-ch-nh-1440-light-clip.png) (có trong git) |
| list:accounting-reports-party-ledger | chính | 1440 | xem | Tên ở cột tên của bảng bị cắt, phải xuống dòng hoặc đủ chỗ (cao 120px trong ô 48px): "Thu VND 800.000 từ [e2e] wave4b baseline" | `span[data-slot=cut-text]` | 466,2922,316,48 | [ảnh](shots/list-accounting-reports-party-ledger/view-ch-nh-1440-light-clip.png) (có trong git) |
| list:accounting-reports-party-ledger | chính | 1440 | xem | Tên ở cột tên của bảng bị cắt, phải xuống dòng hoặc đủ chỗ (cao 96px trong ô 48px): "Thu VND 800.000 từ [e2e] wave4b Khách hà" | `span[data-slot=cut-text]` | 466,3418,316,48 | [ảnh](shots/list-accounting-reports-party-ledger/view-ch-nh-1440-light-clip.png) (có trong git) |
| list:accounting-reports-tt99-b01 | chính | 1440 | xem | Hàng tiêu đề cao 45px, luật 30px cho 1 dòng (30px cho một dòng) | `tr[data-slot=table-row]` | 315,283,1086,45 | [ảnh](shots/list-accounting-reports-tt99-b01/view-ch-nh-1440-light-rowsize.png) (có trong git) |
| list:accounting-reports-tt99-b02 | chính | 1440 | xem | Hàng tiêu đề cao 45px, luật 30px cho 1 dòng (30px cho một dòng) | `tr[data-slot=table-row]` | 315,283,1092,45 | [ảnh](shots/list-accounting-reports-tt99-b02/view-ch-nh-1440-light-rowsize.png) (chỉ trên đĩa) |
| list:accounting-reports-tt99-b03 | chính | 1440 | xem | Hàng tiêu đề cao 45px, luật 30px cho 1 dòng (30px cho một dòng) | `tr[data-slot=table-row]` | 315,287,1092,45 | [ảnh](shots/list-accounting-reports-tt99-b03/view-ch-nh-1440-light-rowsize.png) (chỉ trên đĩa) |

### Luật 29: không cắt chữ theo chiều dọc

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting-reports-general-ledger | chính | 1780, 1024, 768 | xem | Hộp cắt chữ theo chiều dọc (nội dung cao 72px, hộp 48px) (×5) | `span[data-slot=cut-text]` | 566,526,249,48 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-1780-light-verticalcut.png) (có trong git) |
| list:accounting-reports-party-ledger | chính | 1440 | xem | Hộp cắt chữ theo chiều dọc (nội dung cao 96px, hộp 48px) (×12) | `span[data-slot=cut-text]` | 466,1994,316,48 | [ảnh](shots/list-accounting-reports-party-ledger/view-ch-nh-1440-light-verticalcut.png) (có trong git) |

### Luật 30: một căn dòng cho mỗi hàng bảng

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting-reports-balance-sheet | chính | 768 | xem | Ô cùng hàng bắt đầu dòng chữ lệch nhau 10px (luật 30: cùng một dòng đầu) | `td[data-slot=table-cell]` | 90,2241,489,64 | [ảnh](shots/list-accounting-reports-balance-sheet/view-ch-nh-768-light-rowalign.png) (có trong git) |
| list:accounting-reports-vat-return | chính | 1440 | xem | Ô cùng hàng bắt đầu dòng chữ lệch nhau 6px (luật 30: cùng một dòng đầu) (×7) | `tr[data-slot=vat-row] > td.border-s` | 674,441,278,75 | [ảnh](shots/list-accounting-reports-vat-return/view-ch-nh-1440-light-rowalign.png) (có trong git) |

### 35

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting-reports-aging-payable | chính | 390 | xem | Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) | `div[data-slot=age-tabs]` | 16,184,352,60 | [ảnh](shots/list-accounting-reports-aging-payable/view-ch-nh-390-light-tabstrip.png) (có trong git) |
| list:accounting-reports-aging-payable | chính | 390 | xem | Tab "31–60 ngày00" bị cắt nửa ở mép phải mà không có lớp mờ (luật 35) | `div[data-slot=age-tabs] > button[role=tab]` | 366,189,102,44 | [ảnh](shots/list-accounting-reports-aging-payable/view-ch-nh-390-light-tabstrip.png) (có trong git) |
| list:accounting-reports-aging-receivable | chính | 768, 390 | xem | Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35) | `div[data-slot=age-tabs]` | 89,276,641,60 | [ảnh](shots/list-accounting-reports-aging-receivable/view-ch-nh-768-light-tabstrip.png) (có trong git) |
| list:accounting-reports-aging-receivable | chính | 768 | xem | Tab "91–120 ngày00" bị cắt nửa ở mép phải mà không có lớp mờ (luật 35) | `div[data-slot=age-tabs] > button[role=tab]` | 663,281,107,44 | [ảnh](shots/list-accounting-reports-aging-receivable/view-ch-nh-768-light-tabstrip.png) (có trong git) |
| list:accounting-reports-aging-receivable | chính | 390 | xem | Tab "0–30 ngày122283.661." bị cắt nửa ở mép phải mà không có lớp mờ (luật 35) | `div[data-slot=age-tabs] > button[role=tab]` | 258,189,114,44 |  |

### Bảng: không gì vượt ô, cột tên ≥ 13rem

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting-reports-dimension-balance | chính | 1440 | xem | Phần tử lấn ra ngoài ô 40px (×3) | `span[data-slot=data-table-heading]` | 805,200,109,15 | [ảnh](shots/list-accounting-reports-dimension-balance/view-ch-nh-1440-light-celloverflow.png) (có trong git) |
| list:accounting-reports-dimension-balance | chính | 1440 | xem | Chữ trong ô sát đường kẻ cột: cách mép phải -40px, cần ít nhất 4px (bảng danh sách) (×3) | `span[data-slot=data-table-heading]` | 805,200,109,15 | [ảnh](shots/list-accounting-reports-dimension-balance/view-ch-nh-1440-light-cellpadding.png) (có trong git) |

### Vùng chạm ≥ 44px (768, 390)

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:accounting-reports-aging-payable | chính | 390 | xem | Vùng chạm 125×20px, dưới 44px (×6) | `a[data-slot=voucher-link]` | 29,329,125,20 | [ảnh](shots/list-accounting-reports-aging-payable/view-ch-nh-390-light-touch.png) (có trong git) |
| list:accounting-reports-aging-receivable | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=custom-reports]` | 349,148,32,44 | [ảnh](shots/list-accounting-reports-aging-receivable/view-ch-nh-768-light-touch.png) (có trong git) |
| list:accounting-reports-aging-receivable | chính | 768, 390 | xem | Vùng chạm 158×24px, dưới 44px (×128) | `a[data-slot=voucher-link]` | 345,473,158,24 | [ảnh](shots/list-accounting-reports-aging-receivable/view-ch-nh-768-light-touch.png) (có trong git) |
| list:accounting-reports-balance-sheet | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=custom-reports]` | 349,148,32,44 | [ảnh](shots/list-accounting-reports-balance-sheet/view-ch-nh-768-light-touch.png) (có trong git) |
| list:accounting-reports-balance-sheet | chính | 768 | xem | Vùng chạm 43×44px, dưới 44px | `div[data-slot=data-table-tree-cell] > div.min-w-0 > span.min-w-0 > a` | 140,903,43,44 | [ảnh](shots/list-accounting-reports-balance-sheet/view-ch-nh-768-light-touch.png) (có trong git) |
| list:accounting-reports-general-ledger | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=custom-reports]` | 461,148,32,44 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-768-light-touch.png) (có trong git) |
| list:accounting-reports-general-ledger | chính | 768, 390 | xem | Vùng chạm 112×16px, dưới 44px (×94) | `a[data-slot=voucher-link]` | 100,406,112,16 | [ảnh](shots/list-accounting-reports-general-ledger/view-ch-nh-768-light-touch.png) (có trong git) |
| list:accounting-reports-party-ledger | chính | 390 | xem | Vùng chạm 115×20px, dưới 44px (×88) | `a[data-slot=voucher-link]` | 29,509,115,20 | [ảnh](shots/list-accounting-reports-party-ledger/view-ch-nh-390-light-touch.png) (có trong git) |
| list:accounting-reports-tax-statement | chính | 390 | xem | Vùng chạm 119×20px, dưới 44px (×131) | `a[data-slot=voucher-link]` | 29,491,119,20 | [ảnh](shots/list-accounting-reports-tax-statement/view-ch-nh-390-light-touch.png) (chỉ trên đĩa) |
| list:accounting-reports-trial-balance | chính | 768 | xem | Vùng chạm 32×44px, dưới 44px | `button[data-slot=custom-reports]` | 461,148,32,44 | [ảnh](shots/list-accounting-reports-trial-balance/view-ch-nh-768-light-touch.png) (có trong git) |
| list:accounting-reports-trial-balance | chính | 768 | xem | Vùng chạm 80×16px, dưới 44px (×13) | `a[data-slot=account-link]` | 132,497,80,16 | [ảnh](shots/list-accounting-reports-trial-balance/view-ch-nh-768-light-touch.png) (có trong git) |
| list:accounting-reports-vat-return | chính | 390 | xem | Vùng chạm 11×44px, dưới 44px (×6) | `a[data-slot=vat-drill]` | 344,1580,11,44 | [ảnh](shots/list-accounting-reports-vat-return/view-ch-nh-390-light-touch.png) (có trong git) |
