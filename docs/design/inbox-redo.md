# Làm lại Hộp thư (inbox-redo)

Ngày 2026-12-03. Tài liệu thiết kế, chưa đổi mã, schema hay migration. Chủ app chưa nói "làm đi". Đây là vòng 2: chủ app xem vòng 1 (mockup `huong-a-hang-xu-ly`, `huong-b-kenh-ben-trai`, `huong-c-the-va-ngan-keo`, commit `91eef830`) và nói "không ưng lắm, tham khảo ở những trang thiết kế nổi tiếng chưa". Mục 1 (hiện trạng) giữ nguyên; mục 2 trở đi thay bằng vòng 2. Ba mockup vòng 1 vẫn còn trong thư mục nhưng không còn là đề xuất.

Hộp thư là trang `/inbox`, nơi mỗi người nhận thông báo (xuất Excel xong, nhập xong...), việc chờ mình duyệt (approval, "duyệt" là chấp thuận hoặc từ chối một chứng từ gửi lên) và việc được giao (work item, "phân việc" là giao một bước xử lý cho người hoặc tổ). Ảnh dẫn chiếu nằm ở `storage/ui-workflow/inbox-redo/`; mockup ở `docs/design/mockups/inbox-redo/`.

## 1. Hiện trạng

Đã mở app dev bằng Playwright (một trình duyệt, đã đóng) với tài khoản thử ở 1440, 1024×768, 768×1024 và 390 cảm ứng. Tài khoản thử có 25 thông báo gần như giống hệt nhau (xuất Sổ cái chi tiết), không có việc duyệt hay việc được giao. Phần Duyệt và Phân việc vì vậy được xem bằng dữ liệu mẫu đúng hình dạng thật (`storage/ui-workflow/approval-ui/check/fixtures.json`): các lời gọi `/api/approvals`, `/api/process`, `/api/work` được trả cục bộ, không ghi gì vào server. Chưa bấm "Duyệt" hay "Từ chối" thật; chỉ xem màn và các nút. Trạng thái tải và lỗi xem bằng cách làm chậm hoặc chặn `/api/notificationInApp/messages`.

Các bước đã làm và thấy:

1. Trang chủ, bấm chuông: panel "Thông báo, 31 chưa đọc", 8 tin, "Đọc hết", "Mở hộp thư" (`now-1440-bell.png`). Tin chưa đọc có chấm hồng và nền hồng nhạt.
2. Mở `/inbox` ở bốn cỡ (`now-1440-open.png`, `now-1024-open.png`, `now-768-open.png`, `now-390-open.png`). Trang tải xong sau khoảng 7 giây trên dev. Tab "Tất cả 24", "Cần làm", ô chọn "Tất cả loại", rồi 25 thẻ xếp dọc. Tin đầu tiên được chọn sẵn, khung chi tiết hiện tiêu đề và một câu, bên dưới trống.
3. Bấm thẻ thứ ba (`now-1440-select.png`): URL đổi sau 149 ms, thẻ thành đã đọc (mất giờ, hiện "nút ba chấm" khi rê chuột), số ở tab giảm 24 thành 23.
4. Nút "Đánh dấu chưa đọc" ở chi tiết: nút chỉ đổi sang "Đánh dấu đã đọc" sau 416 ms (đo, dev), quá ngân sách 100 ms.
5. Phím `j` chọn tin kế tiếp; chưa đo thời gian chính xác.
6. "Cần làm" khi trống (`now-1440-todo.png`): "Không có việc nào đang chờ bạn".
7. Ô "Tất cả loại" mở ra: Tất cả loại, Cần quyết định, Duyệt, Phân việc (`now-1440-kind.png`). Chọn Duyệt: thêm ba tab nhỏ (Chờ tôi duyệt, Tôi đã xử lý, Tôi đã gửi), công tắc "Chỉ việc quá hạn", nút "Uỷ quyền của tôi" (`now-1440-kind-approval.png`). Chọn Phân việc: Của tôi, Hàng chờ, Đã xong (`now-1440-kind-work.png`).
8. Dữ liệu mẫu, chi tiết một việc duyệt (`now-1440-approval-detail.png`, `now-390-approval-detail.png`): đầu chi tiết, người gửi, cấp duyệt, hạn, khối Chứng từ, khối Tiến trình, ô ý kiến và hai nút Từ chối, Duyệt dính đáy. Việc được giao: nút "Lập B" và "Trả lại" (`now-1440-work-detail.png`).
9. 390: bấm thẻ vào chi tiết toàn màn hình có nút ← (`now-390-detail.png`), bấm ← về danh sách. Bấm chuông ra panel gần toàn chiều rộng (`now-390-bell.png`).
10. Trạng thái tải: bộ xương 5 thẻ (`now-1440-loading.png`). Chặn API: sau 6 giây vẫn là bộ xương, chưa thấy thông báo lỗi (`now-1440-error.png`).

Chưa kiểm: giữ vị trí cuộn của danh sách khi quay lại trên điện thoại (phép đo lần này không đủ tin cậy), bấm Duyệt/Từ chối thật, xoá thông báo.

### Các vấn đề

1. **Ba con số không khớp.** Huy hiệu trên đầu "9+", panel chuông "31 chưa đọc", trang chủ "31", tab "Tất cả 24" (đếm chưa đọc trong 25 tin đã tải). Người dùng không biết số nào đúng. (`now-1440-bell.png`, `now-1440-open.png`)
2. **Bốn tầng điều hướng để tới một việc duyệt.** Tab (Tất cả/Cần làm), ô chọn loại, tab con (Chờ tôi duyệt/Đã xử lý/Đã gửi), công tắc quá hạn. Duyệt và Phân việc nằm trong một ô chọn nên ai cũng phải mở ô đó mới thấy. (`now-1440-approval-detail.png`, `now-1440-kind.png`)
3. **Không tìm kiếm, không chọn nhiều.** Chỉ có "Đánh dấu tất cả đã đọc". Muốn xoá 7 thông báo giống nhau phải xoá từng cái. Trong tab Duyệt nút "Đánh dấu tất cả đã đọc" vẫn hiện nhưng mờ, không giải thích vì sao.
4. **Thông báo giống nhau không được gộp.** Bảy tin "Đã xuất xong: Sổ cái chi tiết" xếp liền nhau, đẩy mọi thứ khác ra khỏi màn. (`now-1440-open.png`)
5. **Chi tiết thông báo gần như trống.** Một tiêu đề và một câu; việc hữu ích duy nhất (mở tệp vừa xuất) chỉ là mũi tên nhỏ cạnh tiêu đề, không có nút "Tải về". Khoảng trắng dưới chiếm cả màn. (`now-1440-select.png`, `now-390-detail.png`)
6. **Đầu trang quá cao.** Khối tiêu đề 110 px ở 1440, 165 px ở 390 (tiêu đề, mô tả, nút "Đánh dấu tất cả đã đọc") trước khi thấy tin đầu tiên; danh sách ở 390 chỉ thấy khoảng 5 thẻ. (`now-390-open.png`)
7. **Hai kiểu báo "chưa đọc" khác nhau.** Chuông dùng chấm hồng và nền hồng; trang dùng viền xanh quanh cả thẻ. Thẻ đã đọc mất luôn giờ, chỉ hiện "nút ba chấm" khi rê chuột. (`now-1440-bell.png`, `now-1440-hover-row.png`)
8. **Cảm ứng: nút "nút ba chấm" trên thẻ bé và đè lên chữ.** Ở lần thử đầu, một lần chạm vào thẻ thứ tư lại mở menu "Đánh dấu đã đọc/Xoá" thay vì mở tin (nút "nút ba chấm" nằm đè lên giờ và nội dung).
9. **Màn duyệt còn lỗi chữ.** Tiêu đề "A A-2026-00002" (mã loại lặp), nhãn "title", "amount" bằng tiếng Anh thô, số tiền "70.000.000" không đơn vị; ô ý kiến luôn chiếm chỗ cả khi duyệt; sau khi duyệt không tự sang việc kế tiếp, không hoàn tác, không duyệt nhanh từ danh sách. (`now-1440-approval-detail.png`)
10. **Phản hồi chậm và mơ hồ.** "Đánh dấu chưa đọc" 416 ms; tải trang 7 giây trên dev (cần đo lại trên bản build); lỗi mạng vẫn hiện bộ xương 6 giây không báo; "Tải thêm" là một nút bấm tay; chuông nói 31 chưa đọc nhưng chỉ 25 tin được tải.

## 2. Tham khảo (vòng 2, 2026-12-03)

Vòng 1 chỉ đọc trang trợ giúp và xem ảnh lưới nhỏ nên mockup nhạt. Vòng này mở từng shot và từng trang ở cỡ đầy đủ bằng Playwright (một trình duyệt, đã đóng), ảnh lưu ở `storage/ui-workflow/inbox-redo/refs2/` (bản chọn lọc ở `refs2/chon/`). Trang tổng hợp ảnh, nguồn và ý lấy về: [`mockups/inbox-redo/tham-khao.html`](mockups/inbox-redo/tham-khao.html). Đã dùng 10 mẫu: tám shot Dribbble (Approvly, Workel, Untitled UI, Acme, Searcheye, Forma, Strapp, Flowrite, mỗi cái mở trang riêng `dribbble.com/shots/...`) và hai trang sản phẩm thật (Missive, Superhuman, chỉ phần màn hình sản phẩm trên trang chủ). Không vào được hoặc bị chặn: Mobbin, Refero, Nicelydone (bắt đăng ký, không tạo tài khoản), SaaSFrame (429), Land-book (403), Height (kết nối bị đóng), shadcn mẫu mail (404), Tailwind Plus (đăng nhập), Behance (400). Slack, Attio, Plane, Untitled UI, Page Flows, Godly: tải được trang chủ nhưng là trang quảng cáo, không xem kỹ nên không nêu mẫu.

### Điều làm các mẫu đẹp và dễ dùng

- **Màu nằm ở ô icon, không ở cả hàng.** Mọi mẫu sinh động đều có một ô icon vuông bo góc, tông theo loại tin (Acme theo dự án, Approvly theo loại chi phí, Workel theo loại sự kiện). Chữ vẫn đen và xám, nên màu không gây nhiễu. Đây chính là lớp "nhận diện" `--tone-*` mà app đã có sẵn, hiện hộp thư chưa dùng.
- **Ảnh người gửi kèm huy hiệu loại ở góc** (Workel, Acme): biết ai gửi và loại gì chỉ bằng một cái liếc.
- **Chưa đọc là một chấm xanh nhỏ cộng chữ đậm hơn** (Untitled UI, Acme, Missive). Hàng đã đọc chữ nhạt hơn, vẫn giữ giờ. Không dùng viền quanh cả thẻ.
- **Nhóm theo ngày bằng tiêu đề nhỏ có biểu tượng lịch** (Acme: Ghim, Hôm nay, Hôm qua), và gộp thông báo giống nhau.
- **Nhịp khoảng trắng.** Hàng cao 64 đến 80 px, cách lề trái 24 px, dòng chính cỡ 15 px, dòng phụ 13 px màu xám; số tiền, hạn, người gửi đi thành chip hoặc cột chứ không nhét vào câu.
- **Hành động nằm ngay trên hàng hoặc trong tin** (Approvly "Xem", Workel "Từ chối, Chấp nhận", Untitled UI "Tải"). Nút chính xanh đặc, nút phụ viền; không có hơn hai nút một hàng.
- **Duyệt nhanh có hình dạng riêng**: duyệt nhiều thì thanh dưới ghi "N đã chọn" cùng tổng tiền (Approvly), hoặc thanh trên đầu bảng (Forma); duyệt xong tự sang việc kế.
- **Chi tiết là ngăn kéo có nền mờ** (Forma) hoặc cột thứ ba (Acme, Flowrite); cả hai có nút ← → chuyển tin (Acme). Dải cảnh báo quá hạn màu đỏ nhạt trong chi tiết (Forma).
- **Tab có số đếm nhạt đứng cạnh chữ** (Superhuman, Workel, Strapp); thẻ tổng quan là bộ lọc (Strapp).
- **Điện thoại**: danh sách một cột, thẻ có nút to ở đáy thẻ (nút cao 44 px), chip lọc cuộn ngang; thông tin phụ rút còn một dòng.

## 3. Ba hướng thiết kế mới

Cả ba dùng token của app (`--primary`, các tông `--tone-*` pha 14% với nền trắng, chữ đạt 6:1), nút bo 8 px (không hình viên thuốc; viên thuốc chỉ cho nhãn trạng thái và số đếm), thẻ bốn phía đều (không viền một bên), không dùng dấu chấm giữa, màu trạng thái tươi mỗi trạng thái một màu (Chờ duyệt vàng, Quá hạn đỏ, Mới giao xanh dương, Sắp hạn cam, Hoàn tất xanh lá, Có lỗi tím hồng). Mỗi loại tin một tông và một icon cố định: Duyệt vàng hổ phách, Việc được giao xanh dương, Nhắc hạn hồng, Excel xanh ngọc, Hệ thống tím. Chi tiết luôn mở trong ngăn kéo (drawer, chủ app đã chốt) rộng 520 đến 560 px có nền mờ; điện thoại thì chi tiết toàn màn. Điểm chung đã sửa so với hiện trạng: một con số duy nhất "5 việc cần bạn", gộp thông báo giống nhau, tìm kiếm, chọn nhiều, hoàn tác 5 giây. Mỗi hướng có bản 1440 và 390, các trạng thái chưa đọc, đã đọc, đã chọn, trống, ngăn kéo mở; ảnh chụp ở `storage/ui-workflow/inbox-redo/v2-*.png`.

**Hướng A: Dòng việc theo ngày** ([`v2-a-dong-viec.html`](mockups/inbox-redo/v2-a-dong-viec.html)). Một dòng duy nhất nhóm theo Hôm nay, Hôm qua, ngày cũ. Dưới đầu trang là tab có số đếm (Tất cả, Cần xử lý, Chưa đọc, Đã xử lý; chủ app 2026-12-03: "Tất cả" đứng đầu) rồi hàng chip loại có ô icon màu. Hàng 72 px: ô chọn, chấm chưa đọc, ô icon loại 44 px có ảnh người gửi ở góc, tiêu đề, dòng phụ kèm chip số tiền và chip hạn, giờ và nút ngay trên hàng (Xem, Duyệt; Nhận việc; Tải tệp). Bảy lần xuất Sổ cái gộp thành một hàng "7 lần". Lấy ý từ Acme (nhóm theo ngày, nút lên xuống), Workel (huy hiệu loại, nút trong tin), Untitled UI (chấm chưa đọc, nút tải tệp), Missive (hàng đang chọn đổi nền), Superhuman (tab đếm nhạt), Forma (ngăn kéo có nền mờ).
Ưu: ít tầng nhất, mật độ cao (6 tin một màn ở 1440 kể cả tiêu đề ngày), duyệt từ hàng một chạm, hợp cả ba loại tin; thay đổi mã vừa phải so với `inbox-list.tsx` hiện có. Nhược: mỗi hàng có nút nên dễ bấm nhầm Duyệt khi chưa xem (bù bằng hoàn tác 5 giây); hàng thông báo không có nút thì khác hàng duyệt.

**Hướng B: Bàn quyết định** ([`v2-b-ban-quyet-dinh.html`](mockups/inbox-redo/v2-b-ban-quyet-dinh.html)). Đầu trang bốn thẻ tổng quan mỗi thẻ một tông (Chờ bạn duyệt: 3 đơn, tổng 238.650.000 ₫, 1 quá hạn; Việc được giao; Nhắc hạn; Tệp mới xuất), bấm thẻ để lọc. Phần "Cần quyết định" là bảng cột Chứng từ, Người gửi, Trạng thái, Hạn, Số tiền căn phải, nút Duyệt trên hàng. Chọn nhiều thì thanh dưới ghi "2 đã chọn 229.300.000 ₫" và nút "Duyệt 2 đơn" (có hộp xác nhận liệt kê từng đơn). "Thông tin gần đây" bên dưới là danh sách mỏng 52 px. Lấy ý từ Approvly (bảng duyệt, thanh chọn kèm tổng tiền), Strapp (bốn thẻ tổng số), Forma (ngăn kéo, chọn nhiều), Superhuman (tab đếm).
Ưu: người duyệt nhiều đơn mỗi ngày thấy ngay tổng tiền và so sánh được các đơn; duyệt hàng loạt là hạng nhất. Nhược: là một bảng, hợp việc duyệt nhưng thông báo, nhắc hạn bị đẩy xuống phần phụ; ở 390 phải chuyển thành thẻ nên hai giao diện khác hẳn nhau; thẻ tổng quan chiếm 140 px trên đầu, đi ngược vấn đề "đầu trang quá cao" nếu không thu gọn được.

**Hướng C: Thẻ giàu nội dung và cột Hôm nay** ([`v2-c-the-giau-noi-dung.html`](mockups/inbox-redo/v2-c-the-giau-noi-dung.html)). Mỗi tin là một thẻ có ảnh người gửi kèm huy hiệu loại, câu mô tả đậm tên người ("**Nguyễn Thị Mai** gửi đơn mua hàng cho bạn duyệt"), và nội dung nhúng trong khung lồng: đơn mua hàng có số tiền và nút Duyệt, việc có ô tích và Nhận việc, nhắc hạn có số ngày đếm ngược nền hồng, thông báo xuất có thẻ tệp XLSX kèm nút Tải. Cột phải "Hôm nay": thanh tiến độ "4 trên 9 việc đã xong", danh sách sắp tới hạn, phím tắt. Lấy ý từ Workel (thẻ lồng nội dung, nút trong tin), Untitled UI (thẻ tệp), Searcheye (câu có tên đậm, chip ngữ cảnh), Strapp (tiến độ).
Ưu: đẹp và dễ đọc nhất, mỗi tin tự nói đủ ý không cần mở; cột Hôm nay cho cảm giác "xong việc". Nhược: ít tin nhất trên một màn (khoảng 3 thẻ ở 1440), lướt qua 30 tin mệt; thẻ cao nên chậm hơn trên danh sách dài (cần ảo hoá sớm); cột phải mất ở máy tính bảng.

### Đề xuất: Hướng A, mượn hai ý từ B và C

Vì (1) là hướng duy nhất xử lý tốt cả ba loại tin trên cùng một dòng mà vẫn đủ dày để lướt; (2) 390 và 1440 cùng một cấu trúc, chỉ khác bề ngang, nên mã dùng chung; (3) gần `inbox-list.tsx` hiện có nhất nên đổi ít mã và ít rủi ro; (4) gỡ được các vấn đề 2 đến 7 của hiện trạng. Mượn từ B thanh chọn nhiều ghi tổng tiền và hộp xác nhận "Duyệt N đơn" (vấn đề 3); mượn từ C thẻ tệp có nút "Tải tệp" trong ngăn kéo của thông báo xuất (vấn đề 5). Hướng B nên cân nhắc riêng như một màn "Duyệt" nếu sau này người duyệt xử lý hàng chục đơn mỗi ngày; hướng C hợp làm bảng thông báo ở chuông hơn là trang hộp thư.

## 4. Luồng chính của hướng A

Quy ước chung: bấm hoặc phím phải đổi giao diện trong 100 ms (đổi cục bộ trước, ghi server sau, sai thì hoàn lại kèm thông báo).

**Mở hộp thư.** Từ chuông, thanh bên hoặc thanh dưới điện thoại, vào tab "Cần xử lý" nếu có việc, ngược lại "Tất cả". Đầu trang chỉ còn một dòng: tiêu đề "Hộp thư", nhãn "5 việc cần bạn" (một con số duy nhất cho chuông, thanh bên và trang chủ), ô tìm, "Đọc hết". Tin đầu tiên được chọn nhưng chỉ coi là đã đọc sau khi người dùng dừng 1 giây hoặc bấm. Trống: "Hết việc chờ bạn xử lý" kèm nút "Xem tất cả thông báo". Đang tải: bộ xương đúng hình dạng hàng (ô icon, hai dòng, nút). Lỗi: dải thông báo trong danh sách với nút "Thử lại" hiện sau tối đa 3 giây.

**Đọc một tin.** Bấm hàng (hoặc `j/k` rồi Enter) mở ngăn kéo bên phải trong 100 ms, dữ liệu đã có sẵn trong danh sách nên không chờ mạng. Hàng chuyển sang đã đọc ngay. Ngăn kéo có nút lên xuống chuyển tin, `Esc` đóng. Thông báo xuất có thẻ tệp và nút "Tải tệp" (mượn từ C). `U` đổi đọc hay chưa đọc, nút đổi ngay. Xoá bằng Backspace, hiện "Đã xoá, Hoàn tác" 5 giây. Điện thoại: chạm hàng mở chi tiết toàn màn có ← và nút lên xuống; ← về danh sách đúng vị trí cuộn cũ.

**Duyệt nhanh.** Có hai đường. Một: bấm "Duyệt" ngay trên hàng (không mở chi tiết) khi người dùng đã biết đơn. Hai: mở ngăn kéo, xem người gửi, số tiền có đơn vị, mặt hàng, các cấp duyệt, rồi "Duyệt và sang việc tiếp" (`Shift+Enter`): ngăn kéo nhảy sang việc kế mà không đóng. Cả hai: hàng đổi sang "Đã duyệt" ngay, hiện toast "Đã duyệt PO-2026-00418, Hoàn tác 5 giây"; yêu cầu gửi server chỉ chạy khi hết 5 giây hoặc khi rời trang (gửi bằng `keepalive`), nên hoàn tác là huỷ yêu cầu chưa gửi. Từ chối luôn mở ô ý kiến bắt buộc và không có hoàn tác. Trống: "Hết việc chờ bạn duyệt". Lỗi: hàng quay về "Chờ duyệt" kèm lý do ngắn. Thành công: số "5 việc cần bạn" và số trên tab giảm cùng lúc.

**Duyệt hàng loạt có xác nhận.** `X` hoặc ô tích từng hàng; thanh tab đổi thành thanh "N đã chọn, tổng tiền" (mượn từ B) với "Duyệt N đơn" (chỉ hiện khi mọi việc chọn đều là việc duyệt), "Đánh dấu đã đọc", "Xoá", "Bỏ chọn". "Duyệt N đơn" mở hộp xác nhận một lần liệt kê số chứng từ và số tiền từng đơn. Thành công: toast "Đã duyệt N đơn, Hoàn tác 5 giây". Lỗi một phần: "Duyệt 4 trên 5, 1 đơn lỗi" và giữ đơn lỗi đang chọn. Từ chối không có trong hàng loạt.

**Tìm và lọc.** `/` tìm theo tiêu đề, người gửi, số chứng từ trên những gì đã tải, kết quả thu hẹp tức thì; còn trang chưa tải thì nói "Đang tìm thêm" và tải tiếp. Chip loại và tab ghi vào URL và nhớ cho lần mở sau (như Notion). Trống: "Không có tin khớp 'từ khoá'" với nút "Xoá bộ lọc". Đang tải: bộ xương. Lỗi: dải lỗi, giữ từ khoá.

**Phím tắt.** `j/k` chuyển tin, Enter mở, `x` chọn, `u` đọc hay chưa đọc, `e` duyệt, `/` tìm, Backspace xoá, `Esc` đóng ngăn kéo. Dải gợi ý phím ở đáy danh sách; vô hiệu khi đang gõ hoặc có hộp thoại mở.

**Điện thoại 390.** Danh sách toàn màn, tab và chip cuộn ngang, hàng cao tối thiểu 72 px (hai dòng tiêu đề), mọi nút cao 44 px. Hàng không có nút Duyệt trên điện thoại (tránh bấm nhầm): chạm hàng mở chi tiết, nút "Từ chối" và "Duyệt và sang việc tiếp" dính đáy. Thành công, lỗi và hoàn tác là toast trên thanh dưới. Không có vuốt ở đợt đầu.

## 5. Hiệu năng

- **Danh sách dài.** Hàng chỉ đổi `background` khi rê chuột, không `transition` (luật ở `components.md`). Hàng A cao cố định 72 px nên ảo hoá cửa sổ dễ: dưới 200 hàng dùng `content-visibility: auto`, từ 200 hàng trở lên ảo hoá. "Tải thêm" đổi thành tải tự động khi cuộn gần đáy, vẫn giữ nút làm dự phòng.
- **Realtime.** Tin mới chèn vào đầu không làm danh sách nhảy: nếu người dùng đã cuộn xuống, hiện dải "2 tin mới". Chuông, thanh bên và trang chủ đọc cùng một nguồn số đếm.
- **Ngân sách 100 ms.** Chọn hàng, đổi tab, chip, đổi đọc hay chưa đọc, hiện thanh chọn nhiều, mở ngăn kéo: cập nhật lạc quan cục bộ. Hiện đo được 416 ms ở "Đánh dấu chưa đọc" trên dev; mục tiêu dưới 100 ms trên bản build. Đo bằng `scripts/perf/measure-interactions.mjs` trên bản build (và CPU x4) trước và sau, ghi kết quả vào `performance.md`.
- Không `:has()` trên hàng; ảnh người gửi là ô chữ cái tính từ id (không tải ảnh), nên không thêm yêu cầu mạng; nhóm thông báo giống nhau tính một lần khi dữ liệu đổi.
- Ô icon loại và màu dùng lại `--tone-*` có sẵn, không thêm token mới; chưa đọc dùng `--primary`.

## 6. Phạm vi đổi mã dự kiến

Đổi: `client/extensions/nocobase-inbox/inbox-page.tsx` (đầu trang một dòng, tab, thanh chọn nhiều ghi tổng tiền, tìm), `inbox-list.tsx` (chip loại có ô icon, nhóm theo ngày, gộp tin giống nhau, tải tự động), `inbox-item.tsx` (hàng 72 px: ô chọn, chấm chưa đọc, ô icon loại có ảnh người gửi, chip số tiền và hạn, nút trên hàng; bỏ "nút ba chấm" đè nội dung), `inbox-detail.tsx` (thành ngăn kéo có nền mờ, nút lên xuống, thẻ tệp, thanh hành động), `decision-actions-bar.tsx` (duyệt và sang việc tiếp, hoàn tác 5 giây), `model.ts` (gộp, tìm, đếm, tông theo loại), `registry.ts` (mỗi loại tin khai báo tông, icon, hành động chính như "Tải tệp"), `client/pages/inbox.tsx`, `client/pages/approval/inbox-registry.tsx` và `client/pages/assignment/inbox-registry.tsx` (đưa tab con vào cùng hàng lọc, bỏ mã loại lặp trong tiêu đề, nhãn "title/amount" thô, thêm đơn vị tiền), `client/layouts/components/notification-bell.tsx`, `header-actions.tsx`, `phone-navigation.tsx` và trang chủ (một con số), `client/locales/*` (đủ en-US, vi-VN, zh-CN), tests ở `tests/client/` và `tests/playwright/`, cùng `.agents/rules/` (`approval.md`, `assignment.md`, `components.md`, `performance.md`).

Giữ nguyên: mọi API (`/api/notificationInApp/messages`, `/api/approvals/*`, `/api/work/*`), quyền và `authz` của trang, dữ liệu, schema, migration, các tham số URL hiện có (`?item=`, `?approvalTask=`, `?workItem=`, `?kind=`, `?view=`) để liên kết cũ vẫn mở đúng. Không đổi vai hay quyền nào.

Giới hạn: tìm kiếm trên toàn bộ tin (không chỉ phần đã tải) cần API mới, không nằm trong phạm vi này. Số "chưa đọc" của chuông đến từ một truy vấn đếm riêng, nên cần quy định một nguồn duy nhất khi làm. Ảnh người gửi trong mockup là ô chữ cái, app chưa có ảnh đại diện thật.

## 7. Câu hỏi cho chủ app

1. Chọn hướng nào: A (đề xuất), B hay C? Nếu chưa chắc, có thể làm A trước rồi xem B như màn "Duyệt" riêng.
2. Duyệt qua hoãn 5 giây rồi mới gửi (hoàn tác bằng cách huỷ yêu cầu chưa gửi) có chấp nhận không? Nếu không, bỏ hoàn tác và dùng hộp xác nhận ngắn.
3. Có cho nút "Duyệt" ngay trên hàng ở máy tính không? Đề xuất: có (có hoàn tác); điện thoại không.

Các điểm khác tôi tự chốt: duyệt hàng loạt chỉ cho việc duyệt và có xác nhận một lần, từ chối luôn từng việc; không có vuốt trên điện thoại ở đợt đầu; có nhớ bộ lọc; có tải tự động kèm nút dự phòng.

## 8. Đã làm (2026-12-03, hướng A mượn hai ý)

Mã nằm ở `client/extensions/nocobase-inbox/` (trang, dòng, ngăn kéo, duyệt hoãn 5 giây, mô hình `rows.ts`), `server/routes/inbox.ts`
(tìm trong mọi tin) và `server/approval/money.ts` (số tiền của đơn trên dòng). Quy tắc để người sau đọc: `.agents/rules/inbox.md`.

- Một danh sách dòng cho mọi thứ tới người dùng (duyệt, việc được giao, hàng chờ, thông báo, "Tôi đã gửi"), chia theo ngày; tab
  Tất cả / Cần xử lý / Chưa đọc / Đã xử lý có số đếm; chip loại và Quá hạn; ô tìm tức thì trên tin đã tải, sau 250 ms hỏi máy chủ
  tìm trong mọi tin. Bộ lọc nhớ trong trình duyệt; địa chỉ cũ (`?approvalTask=`, `?workItem=`, `?item=`, `?view=todo`…) vẫn mở đúng.
- Bấm dòng mở ngăn kéo bên phải (có ‹ › lên xuống, Đọc/Chưa đọc, Xoá). Đơn duyệt có "Duyệt", "Từ chối" (ý kiến bắt buộc) và
  "Duyệt và sang việc kế tiếp"; việc có panel Phân việc; thông báo xuất Excel có thẻ tệp với nút "Tải tệp".
- Duyệt (trên dòng, trong ngăn kéo, hàng loạt) hoãn 5 giây, hiện "Đã duyệt" ngay và hộp "Hoàn tác"; rời trang thì gửi ngay (`keepalive`);
  gửi lỗi thì dòng trở lại và báo. Chọn nhiều dòng: thanh chọn ghi tổng tiền và hộp "Duyệt N đơn" liệt kê từng đơn (chỉ khi mọi dòng
  chọn đều là đơn duyệt được). Từ chối luôn từng đơn. Điện thoại: dòng chỉ mở chi tiết, nút nằm trong ngăn kéo; chưa có vuốt.
- Một con số chưa đọc cho chuông, bảng chuông, thanh bên/điện thoại, Trang chủ và tab (`useInboxCounts`, trần "99+").
- Sửa lỗi chữ: "A A-2026-…" lặp mã loại, nhãn thô "title"/"amount", tiền không đơn vị; tin giống hệt trong một ngày gộp "7 lần".
- Bỏ: sổ đăng ký feed/category cũ, bảng chia việc hàng loạt của hàng chờ (thay bằng dòng hàng chờ + thao tác trong ngăn kéo), mã chết của
  `pages/approval/inbox.tsx` và `pages/assignment/inbox.tsx`.
- Chưa làm: ảo hoá danh sách từ 200 dòng (hiện vẽ từng 60 dòng theo cuộn), biểu ngữ "N tin mới" khi có tin tới.

Kiểm bằng thao tác thật ở 1440, 1024×768, 768×1024 và 390 (cảm ứng): `storage/ui-workflow/inbox-build/check.mjs`, ảnh ở
`storage/ui-workflow/inbox-build/shots/`, nhật ký từng bước ở `*-log.txt` cùng thư mục. Tin nhắn là thật; đơn duyệt và việc được giao là
dữ liệu giả có hình dạng thật (dev chưa có loại chứng từ nào gửi duyệt dễ dàng), nên "Duyệt/Từ chối/Nhận việc" được bấm thật nhưng ghi vào
bản giả, không vào database.

### Số đo hiệu năng

Đo trên bản build (cổng 13210, bản chép database, Chromium headless, rộng 1440, 150 dòng duyệt giả hình dạng thật + tin thật, ba lần mỗi
thao tác, máy 8 GB dùng chung load 1,4 đến 2,0) bằng `scripts/perf/measure-inbox.mjs`. Số là "sự kiện dài nhất" (từ lúc bấm tới khung hình kế),
ba lần, đơn vị ms. Hộp thư cũ không có ô chọn, tìm trong mọi tin hay ngăn kéo nên không có "trước" cùng thao tác (bản build của commit cũ không
dựng được ngoài cây làm việc: các gói `packages/*` cần `node_modules` riêng). "Vòng 1" là trang mới trước khi tối ưu: mọi dòng vẽ lại ở mỗi
lần bấm vì `select` của truy vấn là hàm mới mỗi lần vẽ, nên `rows` và mọi dòng là đối tượng mới, và các hàm gán cho dòng là hàm inline.

| Thao tác | Vòng 1 ×1 | Sau ×1 | Sau ×4 |
| --- | --- | --- | --- |
| Chọn một dòng (hộp chọn) | 168/160/144 | 88/88/32 | 152/112/144 |
| Chọn thêm dòng thứ 5 | 128/120/120 | 48/40/40 | 128/96/96 |
| Mở ngăn kéo | 136/184/128 | 24/24/24 | 240/120/192 |
| Gõ 8 chữ vào ô tìm | 216/232/128 | 64/64/64 | 328/368/400 |
| Đổi tab | 16/0/16 | 16/0/16 | 88/40/72 |
| Bấm chip Duyệt | 16/16/16 | 16/16/16 | 64/48/56 |
| Cuộn 1200px | 256 | 40 | 832 (lần đầu) |

Mọi thao tác dưới 100 ms ở CPU ×1. Ở ×4 (máy chậm gấp 4) chọn dòng, mở ngăn kéo, gõ tìm và cuộn lần đầu vượt 100 ms (đọc xu hướng, số ×4 dao
động mạnh); khối chặn sau đổi tab còn 105 đến 157 ms ở ×1 (trước đó 217 đến 283 ms) nhờ chỉ vẽ 60 dòng đầu.
Ba sửa tạo ra mức này, đều ghi trong `.agents/rules/inbox.md`: selector truy vấn ổn định và `useMemo` cho dữ liệu của `useInboxData`; hàm gán cho
dòng ổn định (`useCallback`) và ô chọn ẩn/hiện bằng `data-picking` trên danh sách thay vì prop; vẽ 60 dòng đầu rồi thêm khi cuộn (`ROW_CHUNK`),
và `useDeferredValue` cho từ khoá lọc.

#### Đo lại sau bản sửa lỗi (2026-12-03, ngăn kéo duyệt mới, ô tìm tách riêng, cửa sổ hoá từ 200 dòng)

Cùng cách đo (bản build, cổng 13210, 150 dòng duyệt giả, 3 lần, load 1,4 đến 2,0). Sự kiện dài nhất, ms:

| Thao tác | ×1 | ×4 |
| --- | --- | --- |
| Chọn một dòng | 48/40/24 | 144/120/88 |
| Chọn thêm dòng thứ 5 | 40/24/32 | 128/80/96 |
| Mở ngăn kéo | 24/32/24 | 248/208/112 |
| Gõ 8 chữ vào ô tìm | 24/24/16 | 56/40/24 |
| Đổi tab | 16/16/16 | 56/80/48 |
| Bấm chip Duyệt | 16/16/16 | 48/32/24 |
| Cuộn 1200px | 16 | 40 |

Gõ tìm ở ×4 giảm từ 328/368/400 xuống 56/40/24 vì ô gõ nằm trong `SearchBox` riêng (chỉ nó vẽ lại theo từng phím; trang chỉ lọc
sau 250 ms ngừng gõ). Ở ×1 mọi thao tác dưới 50 ms. Ở ×4 chọn dòng còn 88 đến 144 ms và mở ngăn kéo lần đầu 248 ms (ngăn kéo mới
vẽ bảng dòng hàng, các cấp duyệt, nhiều khối hơn bản trước); chưa dưới 100 ms ở ×4, còn ghi nợ.


## 9. Mở bản ghi ngay từ dòng (2026-12-04)

Chủ app: "phải vào mãi bên trong để mở được bản ghi thì bất tiện, nhiều cái phải thao tác 2 lần mới mở được bản ghi tương ứng".
Luật mới trong `.agents/rules/inbox.md` (mục 12 đến 15): **bản ghi tương ứng của một dòng luôn cách một thao tác.**

Từng loại dòng, số bước tới bản ghi/chứng từ/file:

| Loại dòng | Trước | Sau |
| --- | --- | --- |
| Nhắc đến trong bình luận | 3 (bấm dòng, ngăn kéo gần trống, nút "Mở" nhỏ) | **1**: cả dòng là liên kết thật, thêm nút "Mở" và mũi tên xem nội dung; Ctrl-click, chuột giữa mở tab mới |
| Thông báo khác có trang riêng (cài đặt, chứng từ trả lại…) | 3 | **1** như trên |
| Thông báo không có trang | 1 (ngăn kéo là nội dung) | giữ 1 |
| Excel | 2 (ngăn kéo rồi Tải tệp) hoặc 1 bằng nút Tải tệp trên dòng | giữ: nút Tải tệp trên dòng là 1 bước; bấm thân dòng mở thẻ tệp |
| Duyệt (đang chờ, đã xử lý) | 2 (ngăn kéo rồi mở chứng từ), không có nút mở | **1**: mã/tên chứng từ trên dòng là liên kết thật; ngăn kéo vẫn là nơi quyết định, có nút "Mở chứng từ" ở đầu |
| Việc được giao, hàng chờ, đã xong | 2 | **1** tới chứng từ nguồn qua tiêu đề; ngăn kéo giữ Lập B/Nhận việc |
| Tôi đã gửi | 2 | **1** tiêu đề là liên kết tới chứng từ |
| Tin đã gộp "N lần" | như loại của nó | như loại của nó (đánh dấu đọc cả N tin) |
| Bảng chuông | 2 (vào Hộp thư rồi bấm tiếp) | **1** tin có trang mở thẳng trang; tin duyệt/việc mở ngăn kéo Hộp thư |

Lựa chọn và lý do:

- Tin có đích: dòng là `<a href>`; Enter đi theo liên kết, Shift+Enter mở ngăn kéo. Nút xem nội dung là mũi tên cạnh "Mở" (1 bước,
  không bắt học phím), phím cho người dùng bàn phím.
- Duyệt và việc được giao **không** mở thẳng trang chứng từ khi bấm dòng: thanh quyết định của trang bản ghi chưa có cửa sổ hoàn tác 5
  giây, duyệt hàng loạt, "Duyệt và sang việc kế tiếp", cấp duyệt và dòng hàng như ngăn kéo; bấm dòng vẫn tới nơi quyết định, còn
  chứng từ cách một thao tác qua tiêu đề và nút ở đầu ngăn kéo.
- "Nhắc đến" thành loại riêng (icon @, tông magenta, chip có số). Đoạn trích bình luận **chưa có**: máy chủ cố ý không đưa nội dung bình
  luận vào thông báo (`server/record-page/notify.ts`), nên dòng hiện câu thông báo.
- Chip hoặc tab chưa có dòng nào trong số trang đã tải thì tải tiếp trang cũ thay vì báo "không có tin" (tin nhắc đến nằm sau 30 tin đầu).
- Mỗi ngày là một `<section>`; đầu nhóm dính đã bị bỏ ở mục 10.

Đo: bấm dòng tới đổi địa chỉ 79 đến 92 ms ở 1440, 1024, 768 và 390 (cảm ứng); trang đích mở theo cách app đang mở bản ghi đó (ngăn kéo).
Script: `storage/ui-workflow/inbox-open/`; ảnh trong `storage/ui-workflow/inbox-open/shots/`.

## 10. Điện thoại gọn hơn (2026-12-04)

Chủ app (ảnh iPhone): "không thích cái này bị ghim lên đầu, rồi làm như nào để vào xem chi tiết 1 cái hộp thư" và "nhiều diện tích trống quá".
Luật: `.agents/rules/inbox.md` mục 15, 17, 18.

- **Bỏ đầu nhóm ngày dính ở mọi cỡ**: trong ảnh đầu nhóm "Thứ Năm 26/11" đè mất dòng duy nhất của ngày đó. Đầu nhóm giờ cuộn như một khối thường.
- **Phần ghim trên đầu**: trước là đầu trang (tiêu đề, dòng phụ, nút tìm, "Đọc hết", "…" rơi dòng) + tab + chip, khoảng 217 px ở 390, chỉ thấy khoảng 2 dòng tin đầy đủ. Sau: đầu trang một dòng, tab và chip nằm trong vùng cuộn và cuộn đi; chỉ hàng tab còn dính, cao 48 px. Ở 390×844 thấy đủ 7 dòng tin khi mở trang (360×780: 5, 430×932: 8). Tiêu đề lớn chỉ còn cho trình đọc màn hình vì thanh trên cùng đã ghi "Hộp thư".
- **Nút tìm giữ lại** ở đầu trang: nút tìm ở thanh trên cùng là tìm toàn app, không tìm trong tin Hộp thư.
- **Xem nội dung một tin trên điện thoại**: bấm dòng vẫn mở thẳng bản ghi; cuối dòng có nút ⓘ 44×44 "Xem nội dung" mở ngăn kéo (toàn bề ngang trên điện thoại, như mọi ngăn bản ghi, không làm thêm kiểu sheet từ dưới) với nội dung và nút "Mở bản ghi được nhắc" to. Dòng không có đích: bấm dòng mở ngăn kéo. Máy tính dùng cùng biểu tượng và cùng hành vi.
- Đo (cảm ứng): chạm nút ⓘ tới ngăn hiện 230 đến 310 ms (có tải lớp ngăn lần đầu), chạm thân dòng tới đổi địa chỉ 80 ms. Back từ bản ghi về đúng Hộp thư và ngăn đang mở; Back thêm một lần đóng ngăn.
- Script và ảnh: `storage/ui-workflow/inbox-phone/`.

## 11. Hai cột trên laptop (2026-12-04)

Chủ app: "ui/ux mới làm không ưng, trên laptop cái mà đọc chi tiết". Ảnh chụp lại: ngăn kéo chiếm gần nửa màn, làm mờ và che danh sách (cả giờ và nút cuối dòng); tin nhắc đến chỉ có 2 dòng chữ trong khung lớn, không thấy bình luận; phải bấm ⓘ nhỏ mới đọc được. Chủ app chọn kiểu đọc thư Gmail/Outlook. Luật: `.agents/rules/inbox.md` mục 19, 20; ngoại lệ có chủ ý so với luật ngăn kéo, ghi ở `components.md`.

- **Ngưỡng 1024 px** (`lg`, nơi thanh bên của app nằm cạnh nội dung). Từ đó: cột danh sách `clamp(22rem, 40%, 34rem)` (387 px ở 1024, 489 ở 1280, 544 từ 1440 lên) và khung đọc luôn hiện, không lớp mờ, không che. Dưới 1024 (tablet dọc, điện thoại) giữ nguyên ngăn kéo của commit `64e6618c`. Không làm kéo độ rộng: tỉ lệ cố định đủ cho 1024 đến 1920.
- **Bấm dòng = hiện ngay ở khung đọc** (đánh dấu đã đọc, tô dòng). J/K đổi dòng, khung đổi theo. Địa chỉ giữ `?item=`/`?approvalTask=`/`?workItem=` nhưng **chọn dòng luôn `replace`**: Back ra khỏi Hộp thư một lần, J/K không đẻ lịch sử. Đi tới bản ghi: thay mục lịch sử bằng dòng vừa bấm rồi mới đẩy bản ghi, nên ×/Esc/Back về đúng dòng đó.
- **Bản ghi vẫn một thao tác**: nút "Mở" cuối dòng (nay nằm dưới dòng vì cột hẹp), tiêu đề khung đọc là liên kết thật, nút lớn "Mở khách hàng …" cho tin nhắc đến, Enter; Ctrl/Cmd-click mở tab mới. Bỏ nút ⓘ ở màn rộng.
- **Khung đọc có nội dung thật**: tin nhắc đến hiện đoạn bình luận (người viết, giờ, nội dung, tô viền) đọc lúc mở từ API bình luận của bản ghi (kiểm quyền như khi mở bản ghi) cùng tóm tắt bản ghi (loại, mã, tên, trạng thái; API trang bản ghi không có nhãn trường nên không lấy thêm trường khác); không quyền hoặc bình luận đã xoá thì nói rõ và nút mở vẫn còn. Duyệt, việc được giao, Excel, đã gửi: đúng nội dung ngăn kéo. Chưa chọn: tóm tắt việc chờ, chưa đọc và phím.
- **Hiệu năng**: chọn dòng chỉ vẽ lại hai dòng (dòng không đọc địa chỉ, mọi hàm đưa cho dòng có danh tính cố định). Đo trên `pnpm dev` ở 1440, CPU x1, từ lúc bấm tới khi dòng được tô và đầu khung đọc có: lần đầu 28 ms, các lần sau 99 đến 174 ms (`storage/ui-workflow/inbox-pane/measure.mjs`). **Chưa đo trên bản build** (cần build cả cây đang có sửa dở của phiên khác và một database chép); bản dev chậm 2 đến 3 lần nên chưa kết luận được là dưới 100 ms. Bình luận và tóm tắt tải riêng, không chặn phần đầu khung.
- Script và ảnh: `storage/ui-workflow/inbox-pane/` (1024, 1280, 1440, 1920 hai cột; 768 và 390 cảm ứng vẫn ngăn kéo).

## 12. Bản v3 trên laptop (2026-12-04)

Chủ app chê bản hai cột ("ui/ux thấy khó chịu ghê ta") vì: mỗi dòng có nút "Tải tệp"/"Mở" thường trực nên dòng cao khoảng 120 px và chỉ thấy 6 tin; 6 đến 7 tin "Đã xuất xong: Sổ cái chi tiết" không gộp; tin đang mở ở khung đọc không được tô và không thấy trong danh sách; khung đọc gần như trống, nút "Mở nơi thông báo nhắc tới" khó hiểu; đầu cột trái 3 hàng nặng, hàng chip bị cắt; thanh phím tắt thường trực ở đáy. Bản phác `docs/design/mockups/inbox-redo/v3-laptop.html` được duyệt ("ổn rồi đó làm đi"). Luật: `.agents/rules/inbox.md` mục 21 đến 23; luật dùng chung: `components.md`, "Dense list rows".

- **Cột trái**: bỏ tiêu đề và dòng "Không có việc nào chờ bạn"; một hàng tab chữ có số đếm nhỏ + nút icon "Đọc hết" + "⋯"; ô tìm; chip cao 26 px có chấm màu, xuống dòng khi thiếu chỗ. Phím tắt xem qua "⋯" hoặc phím `?`.
- **Dòng tin** cao 56 px, hai dòng chữ (chip số tiền và hạn nằm trong dòng trích); nút icon chỉ hiện khi rê chuột, khi dòng được chọn, hoặc khi focus bàn phím; ô chọn thế chỗ ô icon loại khi rê chuột hoặc đang chọn (kiểu Gmail). Cả dòng là liên kết thật: bấm = hiện ở khung đọc, Ctrl/Cmd-click = mở bản ghi tab mới, ↗ = mở bản ghi.
- **Gộp tin** cùng loại, cùng tiêu đề, cùng nguồn trong một ngày, kể cả khác tệp: một dòng "N lần"; khung đọc liệt kê từng tệp (giờ, số dòng, nút Tải), nút chính tải tệp mới nhất; đọc/xoá áp cho cả N tin.
- **Tin đang mở** luôn được tô (kể cả dòng gộp mà địa chỉ chỉ tên một tin cũ trong đó) và tự cuộn vào tầm nhìn; tin chưa nằm trong các trang đã tải thì tải thêm trang (tối đa 20); tin bị tab/chip/ô tìm ẩn thì bộ lọc nhường chỗ một lần.
- **Khung đọc**: nền `muted` nhạt, cột tối đa 760 px; loại tin + giờ, tiêu đề lớn, dòng người gửi, hàng nút (nút chính ghi rõ đích), các thẻ nội dung thật. Tin duyệt xong / bị trả lại tách thành biểu tượng riêng (↩ tông rose, ✓ tông green) nhưng vẫn nằm dưới chip "Hệ thống"; thẻ "Lý do" lấy ý kiến của người trả lại từ tiến trình duyệt, thẻ "Chứng từ" đọc lúc mở bằng quyền của người xem. Máy chủ thêm `&result=returned|approved` vào địa chỉ của tin kết thúc vòng duyệt.
- **Khác bản phác**: cột danh sách rộng 544 px ở 1440 (luật 19: `clamp(22rem, 40%, 34rem)`, bản phác 480); chip giữ tên đang dùng ("Việc được giao", không phải "Việc giao") và thêm "Quá hạn"; không có nút "Đọc nhóm này" ở đầu nhóm ngày (đã có "Đọc hết"); thẻ "Chứng từ" chỉ hiện trường bản ghi có (loại, số, trạng thái, số tiền, người lập), khách hàng không có trạng thái hay số tiền nên bỏ dòng đó; tooltip của nút dòng là thuộc tính `title` (một Tooltip cho mỗi dòng của danh sách dài quá nặng).
- **Đo**: chọn dòng tới khi dòng được tô và đầu khung đọc có, trên `pnpm dev` ở 1440, CPU x1, 3 lần: lần đầu 16 đến 20 ms, các lần sau 86 đến 181 ms (giữa 100 và 120 ms thường gặp), tương đương bản trước (99 đến 174 ms). **Chưa đo trên bản build** (cả cây còn sửa dở của phiên khác, không dựng được build sạch); bản dev chậm 2 đến 3 lần nên chưa kết luận được là dưới 100 ms. Rê chuột chỉ đổi nền, không `:has()`.
- Script và ảnh: `storage/ui-workflow/inbox-v3/` (`check.mjs` dữ liệu thật; `returned.mjs` tin trả lại bằng dữ liệu giả vì dev không có vòng duyệt bị trả lại thật; `compose.mjs` ghép ảnh bản phác với bản làm).

### 12b. Làm nốt bản v3 (2026-12-04)

- **Số đo trên bản build** (cổng 13230, bản chép database, `scripts/perf/measure-inbox-v3.mjs`, 1440 px, 150 dòng duyệt giả + tin thật + 6 tin xuất Excel giống nhau gộp thành "6 lần", 5 lần mỗi thao tác, load 1,8 đến 2,3). Sự kiện dài nhất, ms, tệ nhất trong 5 lần:

  | Thao tác | CPU x1 | CPU x4 |
  | --- | --- | --- |
  | bấm chọn một dòng | 40 (24 từ lần hai) | 176 (88 đến 104 từ lần ba) |
  | J / K | 16 / 16 | 96 / 72 |
  | mở dòng gộp "N lần" | 32 | 112 |
  | rê chuột qua 8 dòng | 32 | 176 lần đầu, 56 đến 72 sau đó |

  Mốc dưới 100 ms ở CPU x1 đạt với mọi thao tác, không cần trace. Ở x4 lần chạm đầu của mỗi thao tác chậm hơn các lần sau (mã và kiểu chưa nóng); mốc x4 chỉ để tham khảo máy yếu. Trước đó chưa có số đo trên bản build (bản v3 đo trên `pnpm dev`: 86 đến 181 ms).
- **Tin "bị trả lại" / "đã duyệt" thật**: dev chỉ có luồng mặc định không có cấp duyệt của hoá đơn mua (296 vòng tự duyệt). Đã thử thêm một luồng tạm chỉ khớp một hoá đơn nháp (điều kiện số hoá đơn nhà cung cấp) với chính tài khoản thử là người duyệt: server từ chối gửi duyệt (`APPROVERS_NOT_FOUND`, người gửi không được tự duyệt), mà không có tài khoản thứ hai để đăng nhập và chủ app chưa cho tạo tài khoản. Luồng tạm đã xoá, hoá đơn vẫn nháp. Thay bằng test server chạy hai vòng thật (một trả lại, một duyệt) rồi kiểm tin sinh ra (người nhận, đường dẫn có `result=`) và đúng dữ liệu khung đọc đọc (`progress`: người, cấp, ý kiến; `…/page`: trạng thái, số tiền): `tests/server/approval.test.ts`, "the end of a round". Ảnh trình duyệt dùng tin giả chèn vào danh sách với dữ liệu giả cùng hình dạng.
- **Gộp loại tin vào chip**: bảng ở `.agents/rules/inbox.md` mục 24. Chỉ thêm một chip, "Kế toán"; kết quả duyệt vào "Duyệt", giao tay (Assign To) vào "Việc được giao"; "Hệ thống" chỉ còn tin thử của cài đặt thông báo.
- **Nhỏ**: bỏ nhánh khung đọc trong `DrawerBody`; bảng lệnh mở bản ghi mang `originState`; tiêu đề ngăn kéo xuống dòng tối đa 3 dòng; dòng dưới tiêu đề nhóm ngày chỉ ghi giờ.
- Ảnh và script: `storage/ui-workflow/inbox-v3b/` (`check.mjs` kiểm trình duyệt, `real-approval.mjs` lần thử vòng duyệt thật).

### 12c. Ngăn kéo dưới 1024 px dùng chung thân tin với khung đọc (2026-12-04)

Trước đây ngăn kéo (768, điện thoại) là bản cũ: năm nút icon cùng hàng với tiêu đề nên tiêu đề bị ép vào cột khoảng 140 px, xuống 3 dòng rồi bị cắt; không có thẻ lý do, thẻ chứng từ, danh sách tệp gộp; nút chính không ghi đích. Nay `DrawerBody` chỉ còn dựng một hàng mỏng rồi giao cho `PaneBody` (cùng thân với khung đọc laptop), nên hai nơi không thể lệch nhau nữa.

- Hàng mỏng đầu ngăn kéo (`data-slot=inbox-drawer-bar`) chỉ có nút icon: nút mở rộng (nếu có), ‹ › bên trái, "1 trên N" và × bên phải. Nó nằm trong vùng cuộn, nên trôi đi cùng nội dung, không ghim. Nút chạm 44 px.
- Tiêu đề nằm dưới hàng đó, chiếm hết bề ngang, xuống dòng tự do (không `line-clamp`, không `truncate`).
- Nút chính ("Mở PDN-2026-00042", "Tải tệp") chiếm hết một dòng trên điện thoại và được xuống chữ; "Đánh dấu chưa đọc" và "Xoá" chia đều dòng kế. Thẻ chứng từ chuyển nhãn và giá trị thành hai dòng dưới 640 px.
- Từ 1024 px không đổi: mọi lớp mới đều là `max-sm:` hoặc `max-lg:`.
