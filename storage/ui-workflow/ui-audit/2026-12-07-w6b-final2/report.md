# Báo cáo máy chấm giao diện, 2026-12-07-w6b-final2

Chạy trên https://erpc.superbai.io/main. 21 màn, 111 tổ hợp (màn × tab × độ rộng × giao diện × chế độ), 4 phút. 41 lỗi riêng biệt (đã gộp hàng lặp và độ rộng), 40 chắc chắn, 1 nghi.

## Tổng số lỗi theo luật

| Luật | Lỗi | Chắc chắn | Nghi | Số lần lặp cộng dồn |
| --- | ---: | ---: | ---: | ---: |
| Luật 20: cỡ chữ trong thang | 5 | 5 | 0 | 35 |
| Luật 22: không cắt chữ, kích thước hàng | 33 | 32 | 1 | 34 |
| Luật 29: không cắt chữ theo chiều dọc | 1 | 1 | 0 | 28 |
| Vùng chạm ≥ 44px (768, 390) | 2 | 2 | 0 | 4 |

## Tổng số lỗi theo màn

| Màn | Lỗi | Chắc chắn | Luật vi phạm |
| --- | ---: | ---: | --- |
| list:settings-capabilities | 36 | 36 | 20, 22, 29, touch |
| list:settings-notifications-types | 3 | 3 | 22 |
| list:inbox | 1 | 0 | 22 |
| list:settings-background-jobs | 1 | 1 | 22 |

## Luật 20: nhóm cỡ chữ ngoài thang (để quyết: thêm vào thang hay sửa)

| Cỡ chữ | Thành phần (data-slot / thẻ) | Số phần tử | Số màn | Ví dụ chữ | Màn mẫu | Ảnh |
| --- | --- | ---: | ---: | --- | --- | --- |
| 11.2px | sidebar-wrapper/span | 30 | 1 | Plugin | list:settings-capabilities | [ảnh](shots/_font/11-2px-sidebar-wrapper-span.png) (có trong git) |
| 17px | sidebar-wrapper/h3 | 2 | 1 | Ứng dụng này | list:settings-capabilities | [ảnh](shots/_font/17px-sidebar-wrapper-h3.png) (có trong git) |
| 24px | sidebar-wrapper/h1 | 1 | 1 | Tính năng và tiện ích mở rộng | list:settings-capabilities | [ảnh](shots/_font/24px-sidebar-wrapper-h1.png) (có trong git) |
| 17px | sidebar-wrapper/p | 1 | 1 | Đưa trợ lý AI vào công việc nghiệp vụ để | list:settings-capabilities | [ảnh](shots/_font/17px-sidebar-wrapper-p.png) (có trong git) |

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

### Luật 20: cỡ chữ trong thang

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:settings-capabilities | chính | 1780, 1440, 1024 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/h1) | `div.h-full > div.flex > header.flex-col > h1.font-heading` | 314,80,1428,32 | [ảnh](shots/_font/24px-sidebar-wrapper-h1.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | Cỡ chữ 11.2px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/span) (×30) | `span.flex > span.flex > span.flex > span.inline-flex` | 475,272,48,17 | [ảnh](shots/_font/11-2px-sidebar-wrapper-span.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/p) | `div.min-w-0 > article.flex > header.flex > p.max-w-3xl` | 754,192,768,56 | [ảnh](shots/_font/17px-sidebar-wrapper-p.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024 | xem | Cỡ chữ 17px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/h3) (×2) | `div.flex > section.overflow-hidden > div.border-b > h3.text-base` | 775,333,946,25 | [ảnh](shots/_font/17px-sidebar-wrapper-h3.png) (có trong git) |
| list:settings-capabilities | chính | 768, 390 | xem | Cỡ chữ 24px nằm ngoài thang 12/13/14/15/16/20 (sidebar-wrapper/h1) | `div.h-full > div.flex > header.flex > h1.font-heading` | 89,80,641,32 | [ảnh](shots/_font/24px-sidebar-wrapper-h1.png) (có trong git) |

### Luật 22: không cắt chữ, kích thước hàng

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:inbox | chính | 1024 | xem | (nghi) Chỉ có title, không hiện khi chạm; dùng CutText (rộng 307px trong ô 229px): "Bạn đọc được tin này nghĩa là kênh Hộp t" (×2) | `a[data-slot=row-link] > span.flex > span.min-w-0` | 132,298,229,18 | [ảnh](shots/list-inbox/view-ch-nh-1024-light-clip.png) (có trong git) |
| list:settings-background-jobs | chính | 768 | xem | Hàng thấp nhất cao 76px vì một ô ngắn bị ép xuống dòng (luật 44px; bảng cuộn ngang, không ép cột) | `tr[data-slot=table-row]` | 90,2786,639,76 | [ảnh](shots/list-settings-background-jobs/view-ch-nh-768-light-rowsize.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Đưa trợ lý AI vào công việc nghiệp vụ để" | `li > a.flex > span.flex > span.line-clamp-1` | 391,311,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Cho phép các hệ thống bên ngoài đã được " | `li > a.flex > span.flex > span.line-clamp-1` | 391,388,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Cho người dùng đăng nhập bằng danh tính " | `li > a.flex > span.flex > span.line-clamp-1` | 391,465,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Kiểm soát trang, thao tác và dữ liệu mà " | `li > a.flex > span.flex > span.line-clamp-1` | 391,542,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Thu hẹp thêm quyền truy cập dữ liệu của " | `li > a.flex > span.flex > span.line-clamp-1` | 391,619,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 48px trong ô 16px): "Điều phối các thao tác diễn ra cùng lúc " | `li > a.flex > span.flex > span.line-clamp-1` | 391,696,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Duyệt các kết nối cơ sở dữ liệu, collect" | `li > a.flex > span.flex > span.line-clamp-1` | 391,773,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Đính kèm tệp vào bản ghi nghiệp vụ với c" | `li > a.flex > span.flex > span.line-clamp-1` | 391,850,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 48px trong ô 16px): "Khám phá các tính năng sẵn có, tình huốn" | `li > a.flex > span.flex > span.line-clamp-1` | 391,927,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Cho người dùng chuyển ngôn ngữ ứng dụng " | `li > a.flex > span.flex > span.line-clamp-1` | 391,1004,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Sắp xếp tri thức để các nhóm tìm và dùng" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1081,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Kết nối tài khoản email, gửi, nhận và đồ" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1158,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Thông báo cho đúng người khi sự kiện ngh" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1235,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Gom thông báo cá nhân vào trong ứng dụng" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1312,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Gửi thông báo nghiệp vụ qua email, Feish" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1389,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Gửi thông báo tới trình duyệt và điện th" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1466,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Chạy công việc định kỳ vào thời điểm chỉ" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1543,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Cung cấp cho Agent hướng dẫn xây dựng tà" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1620,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Quản lý thành viên ứng dụng, trạng thái " | `li > a.flex > span.flex > span.line-clamp-1` | 391,1697,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Kết nối cơ sở dữ liệu và xem các kết nối" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1774,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Dùng chung khoá giữa các tiến trình máy " | `li > a.flex > span.flex > span.line-clamp-1` | 391,1851,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 48px trong ô 16px): "Chia việc nền và lịch chạy định kỳ cho m" | `li > a.flex > span.flex > span.line-clamp-1` | 391,1928,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 48px trong ô 16px): "Giữ việc chờ gửi như thông báo và email " | `li > a.flex > span.flex > span.line-clamp-1` | 391,2005,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 48px trong ô 16px): "Truyền cập nhật trực tiếp qua Redis, để " | `li > a.flex > span.flex > span.line-clamp-1` | 391,2082,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Chạy công việc dài ở chế độ nền trong kh" | `li > a.flex > span.flex > span.line-clamp-1` | 391,2159,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 48px trong ô 16px): "Định nghĩa trạng thái bản ghi nghiệp vụ," | `li > a.flex > span.flex > span.line-clamp-1` | 391,2236,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 1780, 1440, 1024, 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Xử lý các đợt công việc dồn dập qua queu" | `li > a.flex > span.flex > span.line-clamp-1` | 391,2313,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-clip.png) (có trong git) |
| list:settings-capabilities | chính | 390 | xem | "…" không có tooltip hiện đủ chữ (cao 32px trong ô 16px): "Giữ trang luôn mới khi thông tin nghiệp " | `li > a.flex > span.flex > span.line-clamp-1` | 93,2551,262,16 |  |
| list:settings-notifications-types | chính | 1780, 1440, 1024 | xem | Hàng thấp nhất của bảng cao 40px mà không có chữ xuống dòng, luật 32px | `tr[data-slot=table-row]` | 314,296,1428,40 | [ảnh](shots/list-settings-notifications-types/view-ch-nh-1780-light-rowsize.png) (có trong git) |
| list:settings-notifications-types | chính | 1780, 1440, 1024 | xem | Hàng tiêu đề cao 38px, luật 30px cho 1 dòng (30px cho một dòng) | `tr[data-slot=table-row]` | 314,258,1428,38 | [ảnh](shots/list-settings-notifications-types/view-ch-nh-1780-light-rowsize.png) (có trong git) |
| list:settings-notifications-types | chính | 768 | xem | Hàng thấp nhất của bảng cao 40px, luật 44px | `tr[data-slot=table-row]` | 89,352,641,40 | [ảnh](shots/list-settings-notifications-types/view-ch-nh-768-light-rowsize.png) (có trong git) |

### Luật 29: không cắt chữ theo chiều dọc

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:settings-capabilities | chính | 1780, 1440, 1024, 768, 390 | xem | Hộp cắt chữ theo chiều dọc (nội dung cao 32px, hộp 16px) (×28) | `li > a.flex > span.flex > span.line-clamp-1` | 391,311,320,16 | [ảnh](shots/list-settings-capabilities/view-ch-nh-1780-light-verticalcut.png) (có trong git) |

### Vùng chạm ≥ 44px (768, 390)

| Màn | Tab | Độ rộng (d = tối) | Chế độ | Lỗi | Bộ chọn | Khung (x,y,w,h) | Ảnh (git hay đĩa) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| list:settings-capabilities | chính | 768, 390 | xem | Vùng chạm 208×32px, dưới 44px (×3) | `div.grid > section.flex > div[role=tablist] > button[role=tab]` | 93,188,208,32 | [ảnh](shots/list-settings-capabilities/view-ch-nh-768-light-touch.png) (có trong git) |
| list:settings-capabilities | chính | 768, 390 | xem | Vùng chạm 641×36px, dưới 44px | `div.grid > section.flex > label.relative > input.h-9` | 89,236,641,36 | [ảnh](shots/list-settings-capabilities/view-ch-nh-768-light-touch.png) (có trong git) |
