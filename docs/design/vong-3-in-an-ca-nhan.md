# Vòng 3: In ấn và Cài đặt cá nhân (phác thảo, chưa dựng)

Chủ chê vòng 2 trống ([vong-3-day-dan.md](vong-3-day-dan.md)), và bỏ hẳn nguyên tắc "ít chữ" (nguyên tắc 15). Bản phác này theo nguyên tắc 9 đến 15: màn đầy bằng thông tin thật, mỗi dòng là thẻ, ngăn có đầu, thân và cột bên, màn trống dạy và mời, chữ giải thích được đưa lại. Chưa đụng mã.

Ảnh và HTML: `storage/ui-workflow/vong-3/in-an-ca-nhan/` (PNG 1440 và 390, nguồn HTML trong `html/`, mã dựng trong `dung-html/`, ảnh mẫu tham khảo trong `tham-khao/`). Token màu lấy nguyên từ `client/theme/themes/default.css`.

## Tham khảo (không đăng nhập; ảnh trong `tham-khao/`)

| Sản phẩm | Đã mở | Học được |
| --- | --- | --- |
| PandaDoc, https://www.pandadoc.com/templates/ và https://www.pandadoc.com/invoice-template/ (`pandadoc-1..3`) | thư viện, cuộn danh mục, trang một mẫu | Thẻ mẫu là ảnh trang thật, tên đậm, danh mục bên trái. Trang một mẫu: ảnh nhiều trang xếp chồng bên phải, một nút chính "Use this template" ngay dưới câu mô tả. Lấy: ngăn mẫu có xem trước lớn và nút chính cạnh nó. |
| GitHub Docs, https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/viewing-and-managing-your-sessions và `.../managing-your-personal-access-tokens` (`github-sessions-1,2`, `github-pat-2`) | phiên đăng nhập, token | Phiên liệt kê theo thiết bị, mỗi phiên có "See more" chi tiết và nút "Revoke" riêng; phiên điện thoại tách riêng. Token có phạm vi hẹp, hạn dùng, và quyền chi tiết. Lấy: dòng thiết bị có IP, giờ đăng nhập, nút đăng xuất riêng; khoá có quyền tóm tắt và hạn. |
| Stripe, https://docs.stripe.com/keys và https://docs.stripe.com/keys-best-practices (`stripe-keys-2,3`) | khoá API | Bảng loại khoá (tiền tố, dùng ở đâu, có được lộ không). Khoá hiện rút gọn (tiền tố, đuôi). Khuyên mỗi dịch vụ một khoá, đặt quyền nhỏ nhất, xem nhật ký lời gọi của khoá. Lấy: màn trống giải thích loại khoá, khoá hiện dạng rút gọn, hoạt động gọi của từng khoá. |
| Slack, https://slack.com/help/articles/201355156-Configure-your-Slack-notifications (`slack-notif-1,2`) | cấu hình thông báo | Tách máy tính và điện thoại, chọn "Tất cả" hay "Chỉ nhắc tên", có mục giờ nhận. Lấy: thông báo chia theo kênh nhận, có mô tả ngắn hậu quả của lựa chọn. |
| Linear, https://linear.app/docs/notifications và https://linear.app/docs/account-preferences (`linear-notif-1,2`, `linear-pref-1`) | thông báo, tuỳ chọn | Đầu trang là bốn thẻ kênh (Desktop, Mobile, Email, Slack) mỗi thẻ một dòng tình trạng "Enabled for assignments…"; vào trong có công tắc và nút "Send test notification". Mỗi tuỳ chọn là một dòng: tên, một câu giải thích nhỏ, điều khiển bên phải. Lấy: thẻ kênh nhận ở đầu màn Thông báo, nút gửi thử, câu giải thích dưới từng dòng. |

Ghi thật: Stripe và Slack mỗi nơi tôi đã xem hai đến ba ảnh cuộn khác nhau của cùng một trang tài liệu (không có bảng quản trị thật vì cần đăng nhập). Canva chặn trình duyệt tự động từ vòng 2 nên không dùng lại. Các ảnh tham khảo là tài liệu công khai, không phải màn quản trị trực tiếp của họ.

## Việc người dùng làm ở đây

**Mẫu in.** Kế toán đến để: (1) xem chứng từ in ra trông thế nào, (2) thay bằng mẫu Word hoặc Excel của công ty, (3) chọn mẫu mặc định cho loại chứng từ, (4) tìm một loại. Người quản lý còn muốn biết mẫu nào đang được dùng nhiều, ai in gần nhất.

**Đầu thư, Điều khoản, Tiêu đề in.** Thêm một mục, sửa chữ, ngừng dùng; biết mục nào đang gắn vào loại chứng từ nào và có đang được in không.

**Thẻ dữ liệu.** Tìm đúng thẻ để dán vào mẫu Word, chép, biết khi in nó thành gì.

**Nhật ký in.** Tìm ai đã in một chứng từ, ai đã đổi hay xoá một mẫu, và lúc nào.

**Tài khoản và bảo mật.** Đổi mật khẩu; nhận ra thiết bị lạ và đăng xuất nó; xem mình đang đăng nhập bằng tài khoản nào.

**Thông báo.** Với từng loại, chọn nhận ở trong ứng dụng, trình duyệt hay email; biết nó trông thế nào và email đi đâu.

**Agent.** Chọn agent và mức suy luận cho cuộc trò chuyện mới; mở lại cuộc trò chuyện gần đây.

**Thông báo trình duyệt.** Bật cho máy này, gửi thử, tạm dừng hoặc gỡ một máy.

**API key.** Cấp khoá cho một công cụ (tên, hạn, quyền); biết khoá nào đang dùng, sắp hết hạn, lâu không dùng; cấp lại hoặc thu hồi; xem một khoá làm được gì.

## Từng màn: giữ, chuyển, bỏ

Ảnh nằm cùng thư mục, tên `<màn>-1440.png` và `-390.png`. Mọi chức năng đang có đều giữ.

**Mẫu in, lưới** (`in-mau-luoi`). Thêm: câu mô tả dưới tiêu đề; dải 4 số (lượt in 30 ngày, số loại dùng mẫu riêng, số người đã in, lần in gần nhất); mỗi thẻ có chip Mẫu chuẩn (xanh dương) / Mẫu riêng (tím) / Mặc định (xanh lá) / "2 mẫu" (cam), số lượt in 30 ngày, lần in gần nhất và ai in; mỗi nhóm Chứng từ và Báo cáo có một câu nói nhóm đó là gì. Giữ: ảnh trang đầu của mẫu (đã có `GET print/templates/:id/thumbnail`), ô tìm, ô lọc, Lưới/Danh sách, Tải mẫu mới, bấm thẻ mở ngăn. Ở 390 là hai cột thẻ, ô tìm một hàng.

**Ngăn mẫu** (`in-ngan-mau`). Đầu: biểu tượng, tên, chip, 4 số (lượt in, số người in, lần in gần nhất, lần cập nhật và ai). Thân: xem trước PDF lớn có thanh phóng to (đã có), dưới là In thử, Tải về, Thay tệp, Xoá mẫu, kèm một câu nói hậu quả của Thay tệp. Cột bên (xuống dưới ở 1024 trở xuống): "Dùng cho loại nào" (loại, điều kiện Khi…, công tắc mặc định có câu giải thích), "Lần in gần nhất" (5 dòng có ảnh đại diện), "Các bản của tệp" (bản đang dùng, nút Khôi phục bản cũ). Bỏ: danh sách "Các mẫu của loại này" đứng dưới nút (chuyển thành "Dùng cho loại nào" ở cột bên). Ở 390 là một cột, nút In thử/Tải về/Thay tệp cao 44px.

**Tải mẫu mới** (`in-tai-mau-moi`). Hai cột: form (In cho loại nào, Tệp mẫu kéo thả, Tên mẫu tự điền từ tên tệp, Mô tả, công tắc đặt làm mặc định, mỗi ô có dòng gợi ý) và "Kết quả" sống: kết quả kiểm tệp (đúng định dạng, đọc được n thẻ, thẻ không có ở loại này) và bản in thử với dữ liệu mẫu. Giữ liên kết "Xem danh sách thẻ dữ liệu".

**Đầu thư, Điều khoản, Tiêu đề in** (`in-dau-thu`, `in-dieu-khoan`, `in-tieu-de`). Giữ trang danh mục chung với đủ tìm, Lọc, Ngừng dùng, Bộ lọc đã lưu, Xuất Excel, chọn nhiều dòng, cột tuỳ chỉnh (đây là chức năng của DataTable). Thêm cho riêng ba danh mục in: câu mô tả, dải 4 số, và chế độ Thẻ/Bảng, mặc định Thẻ. Thẻ có phần xem trước (đầu thư vẽ lại, đoạn điều khoản rút gọn, tiêu đề in chữ lớn), chip Mặc định, loại chứng từ gắn vào, số lượt in 30 ngày, lần sửa gần nhất. Chế độ Bảng là DataTable hiện nay, không mất gì.

**Thẻ dữ liệu** (`in-the-du-lieu`). Cột trái nhóm thẻ có biểu tượng màu và số đếm; giữa là thẻ hai cột (mã, tên thường, ví dụ, nút Chép có chữ); bên phải hướng dẫn ba bước và ví dụ "gõ thế này, in ra thế này". Thêm ô tìm thẻ. Ở 390 nhóm thẻ thành danh sách thẻ bấm để chép.

**Nhật ký in** (`in-nhat-ky`). Câu mô tả; lọc theo việc, người, khoảng 7/30/90 ngày; bảng gom theo ngày (Hôm nay, Hôm qua, số việc), chip việc mỗi loại một màu (In xanh lá, Tải lên xanh dương, Thay tệp cam, Đặt mặc định tím, Xoá đỏ), cột chi tiết nói nội dung ("3 chứng từ gộp một tệp PDF", "Tạo bản 3, ghi chú…"). Cột bên: ai in nhiều nhất và mẫu in nhiều nhất 30 ngày. Giữ Xuất Excel. Ở 390 mỗi dòng là một thẻ.

**Tài khoản và bảo mật** (`me-tai-khoan-bao-mat`). Thẻ người dùng đầu trang (ảnh đại diện, tên, chức danh, đơn vị, tài khoản, email, ngày tham gia); khối Mật khẩu có ngày đổi cuối và lời khuyên; Thiết bị đang đăng nhập: mỗi dòng có biểu tượng theo loại máy, tên trình duyệt và hệ điều hành, địa chỉ IP (che số cuối), giờ đăng nhập, hoạt động lần cuối, chip "Thiết bị này", nút Đăng xuất. Giữ: Đăng xuất thiết bị khác, Xem thêm (nay bỏ giới hạn 4 dòng vì danh sách đã gọn; vẫn có "Xem thêm" khi hơn 8 phiên), liên kết tài khoản. Cột bên: hoạt động bảo mật gần đây của riêng người dùng. Bỏ: dòng phụ "Cài đặt cá nhân" lặp trong thẻ người dùng đã bỏ từ vòng 2; "Chrome Linux" không còn lặp 100 lần (gom phiên trùng thiết bị).

**Thông báo** (`me-thong-bao`). Ba thẻ kênh ở đầu (Trong ứng dụng luôn bật kèm số chưa đọc; Trình duyệt kèm số máy và nút Quản lý máy; Email kèm địa chỉ và nút Gửi thử). Nhóm theo việc, mỗi nhóm có biểu tượng màu, một câu nói nhóm, "n trên m loại đang bật", nút Tắt hết; hàng tiêu đề cột Trong ứng dụng, Trình duyệt, Email, mỗi loại một dòng có chữ giải thích. Cột bên: "Thông báo trông thế nào" (ba dạng của cùng một thông báo mẫu) và ghi chú về loại bắt buộc. Ở 390 mỗi loại là một thẻ, ba công tắc có nhãn chữ xếp dọc.

**Agent** (`me-agent`). Dải 4 số (số cuộc trò chuyện, lượt hỏi, agent dùng nhiều nhất, lần hỏi gần nhất); agent mặc định là các thẻ chọn (biểu tượng, tên, mô tả một câu); mức suy luận là nút phân đoạn Nhanh/Cân bằng/Kỹ kèm câu giải thích; cột bên cuộc trò chuyện gần đây. Giữ bộ chọn agent mặc định của plugin (`DefaultAgentPreference`) dưới dạng thẻ nếu plugin cho vẽ lại, nếu không thì bọc nó trong khối này và ghi giới hạn.

**Thông báo trình duyệt** (`me-thong-bao-trinh-duyet`). Khối mời bật trên máy này (nói rõ trình duyệt sẽ hỏi quyền, chọn Cho phép) với nút chính; mỗi máy là một thẻ (biểu tượng, tên, chip Đang nhận xanh lá hoặc Tạm dừng cam, ngày thêm, lần gửi gần nhất, số thông báo 30 ngày) cùng Gửi thử, Tạm dừng/Tiếp tục, Gỡ máy; bên phải ảnh một thông báo mẫu. Giữ các bước của plugin (xin quyền ngay lúc bấm, hạn 20 giây, quy tắc iOS).

**Tuỳ chọn.** Không vẽ lại: giữ ba nhóm tấm có hình xem trước của vòng 2. Thêm vào dưới mỗi nhóm một câu nói hậu quả ("Gọn xếp nhiều dòng hơn mỗi màn"), và hiển thị tên ngôn ngữ đầy đủ cạnh mã EN, VI, 中.

**API key, màn trống** (`me-api-key-trong`). Khối lớn có ô biểu tượng 96px, câu "Bạn chưa có khoá nào", đoạn nói ích lợi, nút "Tạo khoá đầu tiên" và "Xem cách gọi API" nằm ngay trong khối. Dưới: ví dụ một khoá điền sẵn (viền nét đứt), ví dụ lệnh curl, ba thẻ nói ba điều khoá làm được (chỉ cấp quyền cần thiết, tự hết hạn, thu hồi một cú bấm).

**API key, có khoá** (`me-api-key-co-khoa`). Dải 4 số (số khoá, lượt gọi 7 ngày, sắp hết hạn, lâu không dùng); mỗi khoá là một thẻ: biểu tượng theo trạng thái, tên, chip trạng thái (Đang dùng xanh lá, Sắp hết hạn cam, Lâu không dùng xám, Đã hết hạn đỏ), đuôi khoá, quyền tóm tắt, dùng gần nhất, hạn và số ngày còn lại, số lượt gọi 7 ngày, nút Chi tiết, Cấp lại, Thu hồi. Cột bên: hoạt động gần đây của mọi khoá và cảnh báo khoá sắp hết hạn có hướng dẫn việc kế tiếp. Nút "Khoá mới" đứng cạnh tiêu đề.

**API key, tạo khoá** (`me-api-key-tao`). Hai cột: form (tên, hết hạn dạng nút phân đoạn kèm câu nói rủi ro khi không hết hạn, ghi chú) rồi bảng quyền Xem/Thêm sửa/Xoá theo mục dữ liệu với ba mẫu (Chỉ xem, Giống tôi, Tự chọn); cột phải dính trên "Khoá này sẽ làm được gì" cập nhật theo lựa chọn (đọc bao nhiêu mục, có sửa không, ngày hết hạn tính ra) và ví dụ một lời lời gọi được phép và một lời gọi bị từ chối. Ở 390 một cột, nút Tạo khoá cuối trang. Bộ chọn quyền thật là `KeyPermissionEditor` của plugin phân quyền; bảng trong ảnh là hình dạng mong muốn, nếu plugin không cho đổi thì chỉ bọc nó trong cùng khung và dùng cột "Kết quả" bên phải (kết quả tính từ giá trị `KeyPermissionEditor` trả ra).

**API key, chi tiết** (`me-api-key-chi-tiet`). Đầu: biểu tượng, tên, chip, ghi chú, đuôi khoá, nút Sửa/Cấp lại/Thu hồi; 4 số (lượt gọi 7 ngày, dùng gần nhất, hạn, ngày tạo); thân là danh sách quyền và ví dụ gọi; cột bên là hoạt động của khoá, kể cả lời gọi bị từ chối 403.

## Dữ liệu server cần thêm

1. In ấn: số lượt in theo mẫu và theo loại trong 30 ngày, lần in gần nhất và người in. `printRuns` có `templateId`, `targetKey`, `userName`, `createdAt` nhưng cần kiểm một lần in một chứng từ có ghi `printRuns` hay chỉ ghi nhật ký; nếu chỉ ghi nhật ký thì đếm từ nhật ký in. Cần chỉ mục `(templateId, createdAt)`. Một endpoint `GET print/templates/summary` trả số liệu cho cả lưới (một lượt), `GET print/templates/:id/activity` cho cột bên của ngăn.
2. Nhật ký in: tổng theo người và theo mẫu 30 ngày, nhóm theo ngày.
3. Phiên đăng nhập: IP và thời điểm hoạt động lần cuối đã nằm trong bảng phiên của Better Auth (`ipAddress`, `updatedAt`); chỉ che số cuối ở client hoặc server. Hoạt động bảo mật gần đây của riêng người dùng cần đọc từ Nhật ký hệ thống lọc theo người làm, nhóm đăng nhập, đổi mật khẩu, đăng xuất. Không tra vị trí địa lý (không có dịch vụ, không thêm).
4. Thông báo: số chưa đọc, số máy trình duyệt đang nhận và email đích đã có ở các API hiện có; thông báo mẫu là chuỗi dịch của từng loại.
5. Agent: số cuộc trò chuyện, lượt hỏi, agent dùng nhiều nhất của riêng người dùng 30 ngày, danh sách cuộc trò chuyện gần đây; kiểm plugin Agents có API này không, nếu không thì thêm API đọc của app.
6. Thông báo trình duyệt: lần gửi gần nhất và số thông báo 30 ngày của mỗi máy (cần đếm khi gửi).
7. API key: số lượt gọi 7 ngày và nhật ký lời gọi của từng khoá (kể cả bị từ chối), cần ghi mỗi lời gọi vào một bộ đếm theo ngày (không lưu nội dung); IP dùng gần nhất. Hiện plugin chỉ có `lastUsedAt`. Nếu không muốn thêm bộ đếm thì ba mục này bỏ khỏi thẻ khoá và dải số, phần còn lại của màn vẫn đầy.

Mỗi endpoint thêm phải có test xác thực, chưa đăng nhập, không đủ quyền (theo AGENTS.md), và chỉ trả dữ liệu của chính người gọi ở các màn /me.

## Ghi chú trung thực về bản phác

Dữ liệu trong ảnh là dữ liệu giả cho hợp lý (tên người, số lượt in); sơ đồ trang giấy là hình vẽ, bản dựng dùng ảnh thật từ `thumbnail`. Chưa kiểm chế độ tối. Chưa chụp 768 và 1024: HTML đã có điểm gãy ở 900px (cột bên xuống dưới) và 44px cho nút cảm ứng, sẽ kiểm lúc dựng. Ảnh `in-nhat-ky-390.png` rộng hơn khổ 390 khoảng 5px (bảng nhật ký tràn nhẹ ở bản phác); lúc dựng bảng chuyển thành thẻ ở dưới 768 nên không còn tràn.

## Đối chiếu quy tắc

| Quy tắc | Cách giữ |
| --- | --- |
| Nguyên tắc 9, đầy bằng thông tin | Mọi màn có dải số, thẻ có sự thật (ai, bao nhiêu, khi nào), cột bên là hoạt động hoặc xem trước. Ở 1440 không màn nào để trống quá một phần ba. |
| Nguyên tắc 10, dòng là thẻ | Mẫu in, đầu thư, thiết bị, khoá, máy trình duyệt, cuộc trò chuyện đều là thẻ có ô biểu tượng, chip trạng thái, 1 đến 2 sự thật. |
| Nguyên tắc 11, ngăn có đầu, thân, cột bên | Ngăn mẫu: đầu 4 số, thân xem trước, cột bên dùng cho loại nào, lần in, các bản; dưới 900px cột bên xuống dưới. |
| Nguyên tắc 12, màn trống dạy và mời | API key trống: ô lớn, lợi ích, ví dụ, nút chính trong khối. Thông báo trình duyệt chưa bật: khối mời có nút. Thiếu loại thông báo nào thì dòng nói bước kế tiếp. |
| Nguyên tắc 13, kết quả sống | Tải mẫu mới có kết quả kiểm tệp và bản in thử; tạo khoá có "Khoá này sẽ làm được gì"; thông báo có "trông thế nào". |
| Nguyên tắc 14, ít lớp khung | Trong ngăn và trong thẻ chỉ một lớp viền; nhóm bên trong tách bằng tiêu đề nhỏ và đường kẻ (hàng trong thẻ Thông báo, Thiết bị). |
| Nguyên tắc 15, chữ giúp hiểu | Có câu mô tả dưới tiêu đề mọi màn, dòng gợi ý dưới ô, nhãn đầy đủ (Trong ứng dụng, Trình duyệt, Email), nút có chữ, màn trống nói bước tiếp theo. Không cắt lại chữ. |
| Không nút viên thuốc; phân đoạn bo hai đầu 8px | Nút và chip dùng `--radius-control` 8px và 6px; `.seg` bo 8px hai đầu ngoài, chỗ nối thẳng. |
| Không dấu "·" | Không dùng; ngăn thông tin bằng dấu phẩy, khoảng cách và icon. Đã quét mã dựng. |
| Thẻ không viền một phía | Mọi thẻ viền đủ bốn cạnh (khung ghi chú cũng vậy). |
| Không gập "n mục ›" | Không có; "Xem thêm" chỉ còn khi hơn 8 phiên đăng nhập. |
| Bảng có đường kẻ cột mảnh, ô căn giữa chiều cao | Bảng Nhật ký in dùng `--table-column-line` và `vertical-align: middle`. |
| Màu trạng thái tươi, mỗi trạng thái một màu | Chip lấy tone: Đang nhận xanh lá, Tạm dừng cam, Sắp hết hạn cam, Đã hết hạn đỏ, Lâu không dùng xám, Mẫu riêng tím, Mẫu chuẩn xanh dương. Không chấm tròn trước chip. |
| Máy tính bảng và điện thoại ngang hàng, chạm 44px | Từ 900px xuống: nút, ô, nút phân đoạn cao tối thiểu 44px; công tắc có nhãn chữ; thẻ thay bảng. Chưa chụp 768 và 1024. |
| Màu chỉ qua token | Mọi màu là `var(--tone-*)`, `var(--card)`, `var(--border)`… từ `default.css`; ngoại lệ duy nhất là nền trắng giả trang giấy in trong ảnh xem trước (nội dung giấy, không phải giao diện). |
| Hiệu năng (performance.md) | Các số liệu gộp trong một yêu cầu cho cả màn (không gọi từng thẻ); ảnh thu nhỏ tải lười như hiện nay; mọi danh sách có phân trang. |
