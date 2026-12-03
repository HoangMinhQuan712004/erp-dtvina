# Làm lại Hộp thư (inbox-redo)

Ngày 2026-12-03. Tài liệu thiết kế, chưa đổi mã, schema hay migration. Chủ app chưa nói "làm đi".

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

## 2. Tham khảo

Đã mở thật (ảnh ở `refs/`):

| Mẫu | Xem được gì | Lấy ý gì |
| --- | --- | --- |
| Linear Inbox (`01-linear-inbox.png`, tài liệu) | Ảnh minh hoạ nhỏ, mô tả đầy đủ phím tắt | `j/k`, `u` đọc/chưa đọc, Backspace xoá, Cmd+F tìm nhanh, tab "Ưu tiên" tách khỏi phần còn lại; chi tiết mở ngay trong hộp thư |
| GitHub Notifications (`02-github-notifications.png`, tài liệu) | Bảng các thao tác (Save, Done, Unsubscribe, Read, Unread), ảnh thanh chọn nhiều | Chọn nhiều thì hiện thanh "N đã chọn" kèm nút thao tác; lọc đã lưu; truy vấn dạng `is:unread` |
| Notion Inbox (`07-notion-inbox.png`, trang trợ giúp) | Lọc theo loại, nhóm theo trang, thao tác trên điện thoại | Bộ lọc được nhớ cho lần sau; vuốt phải đánh dấu đã đọc, vuốt trái lưu trữ; nhóm thông báo theo trang để gộp; nhắc rõ "lọc không tắt thông báo" |
| Dribbble, tìm "inbox notifications" (`08-dribbble-inbox.png`) | Chỉ xem được ảnh nhỏ của lưới mẫu, không mở từng ảnh; vài mẫu dạng ngăn kéo thông báo, hộp thư ba cột | Chỉ dùng để xác nhận ba bố cục phổ biến: danh sách và chi tiết, kênh bên trái, ngăn kéo. Độ tin thấp |
| Dribbble, tìm "approval inbox" (`09-dribbble-approval-mobile.png`) | Lưới ảnh nhỏ | Thẻ việc cần duyệt có nút ngay trên thẻ (hướng C). Độ tin thấp |
| ERPNext ToDo (`11-erpnext-todo.png`) | Danh sách có hàng bộ lọc ngay trên đầu (mã, trạng thái, ưu tiên, hạn, người được giao), trạng thái trống có nút Tạo | Bộ lọc nằm sẵn trên đầu, không giấu trong một ô chọn |
| ERPNext Notification Log, Workflow Action (`10-`, `12-`) | Danh sách trống (dữ liệu thử không có), cùng khuôn danh sách | Cùng một khuôn danh sách cho mọi loại; chỉ xác nhận cấu trúc, không có dữ liệu để xem cách trình bày |

Mở được nhưng không dùng: Superhuman (`04-`) chỉ là trang quảng cáo, không có hộp thư để xem. Không tải được (404): shadcn mẫu "mail" (`03-`), Front (`05-`), Slack Activity (`06-`); ảnh chỉ là trang 404. Chuông của ERPNext (`13-`) không mở được bằng bộ chọn thử, không có ảnh hữu ích. Gmail, Height, Mobbin chưa mở nên không nêu.

## 3. Ba hướng thiết kế

Cả ba dùng token màu của app, nút bo 8 px (không hình viên thuốc), thẻ không viền một bên (hàng được chọn đổi nền), không dùng dấu chấm giữa để ngăn thông tin. Điểm chung: một con số duy nhất cho "việc cần mình", gộp thông báo giống nhau, tìm kiếm, chọn nhiều.

**Hướng A: Hàng xử lý** (`mockups/inbox-redo/huong-a-hang-xu-ly.html`). Một danh sách, ba tab "Cần xử lý" (việc duyệt, việc được giao, đầu danh sách), "Chưa đọc", "Tất cả". Hàng chip lọc loại nằm ngay dưới tab, không giấu trong ô chọn. Chi tiết bên phải, thanh hành động dính đáy. Có chế độ chọn nhiều và phím tắt. Điện thoại: danh sách toàn màn, chạm vào thì mở chi tiết toàn màn.
Ưu: gần cách Linear và GitHub; ít tầng nhất; duyệt liên tiếp rất nhanh ("Duyệt và sang việc tiếp"). Nhược: danh sách trộn ba loại nên cần chip và tiêu đề nhóm để dễ phân biệt; cột trái 390 px chật ở 1024.

**Hướng B: Kênh bên trái** (`huong-b-kenh-ben-trai.html`). Ba cột: kênh (Cần xử lý, Chưa đọc, Duyệt, Phân việc, Thông báo, Đã xử lý) có số đếm, danh sách, chi tiết. Điện thoại: kênh thành dải chip cuộn ngang.
Ưu: đường tới mỗi loại ngắn, thấy cùng lúc mọi số đếm. Nhược: ba cột chật ở 1024 và 768 (phải thu cột kênh thành biểu tượng); thêm một cấp điều hướng cạnh thanh bên của app.

**Hướng C: Thẻ việc cần quyết và ngăn kéo** (`huong-c-the-va-ngan-keo.html`). Đầu trang là hàng thẻ việc cần quyết có nút Duyệt, Từ chối ngay trên thẻ; bên dưới danh sách thông báo chiều ngang đủ, theo ngày; bấm một dòng mở ngăn kéo chi tiết (chủ app đã chốt thích chi tiết mở trong ngăn kéo). Điện thoại: thẻ cuộn ngang, danh sách dưới.
Ưu: duyệt một chạm không cần mở chi tiết; hợp máy tính bảng. Nhược: duyệt không xem chi tiết dễ nhầm (cần xác nhận hoặc hoàn tác); hàng thẻ chứa được 2 đến 3 việc, nhiều hơn phải có thêm danh sách đầy đủ; mất khả năng đọc nhanh chi tiết song song với danh sách bằng `j/k`.

### Đề xuất: Hướng A

Vì (1) sửa ít nhất so với mã hiện có, vẫn là danh sách và chi tiết như `inbox-page.tsx` đang làm, (2) gỡ được các vấn đề 2, 3, 4, 6, 7 mà không thêm một cấp điều hướng như B, (3) duyệt nhanh nhờ phím `E` và "Duyệt và sang việc tiếp" mà không phải duyệt khi chưa xem như C, (4) chi tiết vẫn bên phải ở máy tính và toàn màn ở điện thoại, đúng chỗ người dùng đã quen. Nút Duyệt ngay trên hàng của C có thể thêm sau như một lớp.

## 4. Luồng chính của hướng A

Quy ước chung: bấm hoặc phím phải đổi giao diện trong 100 ms (đổi cục bộ trước, ghi server sau, sai thì hoàn lại kèm thông báo).

**Mở hộp thư.** Từ chuông, thanh bên hoặc điện thoại, vào tab "Cần xử lý" nếu có việc, ngược lại "Tất cả". Đầu trang chỉ còn một dòng (tiêu đề, ô tìm, "Đọc hết"), bỏ khối tiêu đề 110 px. Tin đầu tiên được chọn nhưng chỉ coi là đã đọc sau khi người dùng dừng 1 giây hoặc bấm. Trống: "Không có việc nào đang chờ bạn" kèm nút chuyển sang "Tất cả". Đang tải: bộ xương đúng hình dạng hàng. Lỗi: dải thông báo trong danh sách với nút "Thử lại" hiện sau tối đa 3 giây (hiện kẹt bộ xương 6 giây). Một con số duy nhất cho chuông, thanh bên và trang chủ: chưa đọc cộng việc chờ, có chú thích nếu hai phần khác nhau.

**Xử lý một tin.** Bấm hoặc `j/k` chọn, chi tiết đổi ngay. Thông báo có nút hành động rõ ("Tải tệp", "Mở sổ cái") thay vì mũi tên nhỏ. `U` đổi đọc/chưa đọc, nút đổi ngay (lạc quan). Xoá bằng Backspace, hiện "Đã xoá, Hoàn tác" 5 giây. Điện thoại: ← về danh sách và phải đứng đúng vị trí cuộn cũ.

**Duyệt nhanh.** Chọn việc duyệt, xem tóm tắt (người gửi, số tiền có đơn vị, hạn), `E` hoặc nút Duyệt: hàng đổi trạng thái, hiện "Đã duyệt, Hoàn tác" 5 giây, chi tiết nhảy sang việc kế tiếp ("Duyệt và sang việc tiếp", `Shift+Enter`). Yêu cầu gửi server chỉ chạy khi hết 5 giây hoặc khi rời trang (gửi bằng `keepalive`), nên hoàn tác là huỷ yêu cầu chưa gửi. Từ chối luôn mở ô ý kiến bắt buộc, không có hoàn tác. Trống: "Hết việc chờ bạn duyệt". Lỗi: hàng quay về chờ duyệt kèm lý do ngắn. Thành công: số đếm giảm cùng lúc.

**Hàng loạt.** `X` hoặc ô tích từng hàng, hiện thanh "N đã chọn" thay cho thanh tab: "Duyệt N việc" (chỉ khi mọi việc đã chọn là việc duyệt), "Đánh dấu đã đọc", "Xoá", "Bỏ chọn". Duyệt hàng loạt có hộp xác nhận một lần liệt kê số chứng từ. Thành công: toast "Đã duyệt N việc, Hoàn tác". Lỗi một phần: nói rõ "Duyệt 4 trên 5, 1 việc lỗi" và giữ việc lỗi đang chọn.

**Tìm và lọc.** `/` tìm theo tiêu đề, người gửi, số chứng từ trên những gì đã tải, kết quả thu hẹp tức thì; nếu còn trang chưa tải thì nói "Đang tìm thêm" và tải tiếp theo trang. Chip loại và tab ghi vào URL, nhớ cho lần mở sau (như Notion). Trống: "Không có tin khớp 'từ khoá'" với nút "Xoá bộ lọc". Đang tải: bộ xương. Lỗi: dải lỗi, giữ từ khoá.

**Phím tắt.** `j/k` di chuyển, Enter mở nguồn, `x` chọn, `u` đọc/chưa đọc, `e` duyệt, `/` tìm, Backspace xoá. Dải gợi ý phím ở đáy danh sách như hiện nay; vô hiệu khi đang gõ hoặc có hộp thoại mở.

**Điện thoại 390.** Danh sách toàn màn, chip cuộn ngang, hàng cao tối thiểu 56 px, mọi nút có vùng bấm 44 px. Chạm vào hàng mở chi tiết toàn màn có ← và nút Duyệt, Từ chối cao 44 px dính đáy. Không có vuốt ở đợt đầu. Thành công, lỗi và hoàn tác hiện bằng toast phía trên thanh dưới. Menu "nút ba chấm" không còn đè lên nội dung: chuyển vào hàng thao tác của chi tiết.

## 5. Hiệu năng

- **Danh sách dài.** Hàng chỉ đổi `background` khi rê chuột, không `transition` (luật ở `components.md`). Dưới 200 hàng dùng `content-visibility: auto`; từ 200 hàng trở lên ảo hoá cửa sổ. "Tải thêm" đổi thành tải tự động khi cuộn gần đáy, vẫn giữ nút làm dự phòng.
- **Realtime.** Tin mới chèn vào đầu không làm danh sách nhảy: nếu người dùng đã cuộn xuống, hiện dải "2 tin mới" thay vì chèn. Chuông, thanh bên và trang chủ đọc cùng một nguồn số đếm.
- **Ngân sách 100 ms.** Chọn hàng, đổi tab, chip, đổi đọc/chưa đọc, hiện thanh chọn nhiều: cập nhật lạc quan cục bộ. Hiện đo được 416 ms ở "Đánh dấu chưa đọc" trên dev; mục tiêu dưới 100 ms trên bản build. Đo bằng `scripts/perf/measure-interactions.mjs` trên bản build (và CPU x4) trước và sau, ghi kết quả vào `performance.md`.
- Không `:has()` trên hàng; nhóm thông báo giống nhau tính một lần khi dữ liệu đổi, không tính trong từng hàng.

## 6. Phạm vi đổi mã dự kiến

Đổi: `client/extensions/nocobase-inbox/inbox-page.tsx` (đầu trang, tab, thanh chọn nhiều, tìm), `inbox-list.tsx` (chip loại, nhóm theo ngày, gộp tin giống nhau, tải tự động), `inbox-item.tsx` (hàng 56 px, ô tích chọn, kiểu "chưa đọc" thống nhất, bỏ "nút ba chấm" đè nội dung), `inbox-detail.tsx` (nút hành động theo loại tin, thanh hành động), `decision-actions-bar.tsx` (duyệt và sang việc tiếp, hoàn tác 5 giây), `model.ts` (gộp, tìm, đếm), `registry.ts` (nhận thêm hành động chính của tin, vd "Tải tệp"), `client/pages/inbox.tsx`, `client/pages/approval/inbox-registry.tsx` và `client/pages/assignment/inbox-registry.tsx` (đưa tab con và chip vào cùng một hàng lọc, bỏ mã loại lặp trong tiêu đề, nhãn "title/amount" thô, thêm đơn vị tiền), `client/layouts/components/notification-bell.tsx`, `header-actions.tsx`, `phone-navigation.tsx` và trang chủ (một con số), `client/locales/*` (đủ en-US, vi-VN, zh-CN), tests ở `tests/client/` và `tests/playwright/`, cùng `.agents/rules/` (`approval.md`, `assignment.md`, `components.md`, `performance.md`).

Giữ nguyên: mọi API (`/api/notificationInApp/messages`, `/api/approvals/*`, `/api/work/*`), quyền và `authz` của trang, dữ liệu, schema, migration, các tham số URL hiện có (`?item=`, `?approvalTask=`, `?workItem=`, `?kind=`, `?view=`) để liên kết cũ vẫn mở đúng. Không đổi vai hay quyền nào.

Giới hạn: tìm kiếm trên toàn bộ tin (không chỉ phần đã tải) cần API mới, không nằm trong phạm vi này. Số "chưa đọc" của chuông đến từ một truy vấn đếm riêng, nên cần quy định một nguồn duy nhất khi làm.

## 7. Câu hỏi cho chủ app

1. Duyệt qua hoãn 5 giây rồi mới gửi (hoàn tác bằng cách huỷ yêu cầu chưa gửi) có chấp nhận không? Nếu không, bỏ hoàn tác và dùng hộp xác nhận ngắn.
2. Có cho "Duyệt N việc" hàng loạt không (chỉ việc duyệt, xác nhận một lần)? Đề xuất: có, còn từ chối thì luôn từng việc.

Các điểm khác tôi tự chốt: không có vuốt trên điện thoại ở đợt đầu, có nhớ bộ lọc, có tải tự động kèm nút dự phòng.
