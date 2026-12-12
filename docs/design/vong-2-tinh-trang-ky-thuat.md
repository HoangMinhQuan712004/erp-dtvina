# Vòng 2: Tình trạng hệ thống và bảy màn kỹ thuật (2026-12-12)

Chủ chê cả đợt làm lại là "xấu lắm, ui/ux khá tệ". Phạm vi: tám tab của dải "Hệ thống" (Tình trạng, Việc nền, Tác vụ định kỳ, Lưu trữ tệp, Xác thực, API key, Cơ sở dữ liệu, Plugin) cùng mọi ngăn kéo, trạng thái rỗng và lỗi của chúng. AI (gồm Mức sử dụng) do phiên khác làm.

## Mẫu đã mở và nhìn (ảnh trong `storage/ui-workflow/vong-2-tinh-trang-ky-thuat/`)

| Mẫu                                                                  | Ảnh                                           | Lấy được ý gì                                                                                                                                                                                                                                                                  |
| -------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GitHub Status, https://www.githubstatus.com                          | `githubstatus.png`                            | Mỗi dịch vụ một dòng: tên, một thanh thời gian, `% uptime` ở giữa dòng, dấu tròn xanh bên phải. Thanh chỉ vẽ phần có dữ liệu; "90 days ago … Today" là hai nhãn đầu và cuối, không có trục lưới. Dải xanh lớn "All Systems Operational" là câu kết luận duy nhất.              |
| OpenAI Status, https://status.openai.com                             | `openai-status.png`                           | Banner mỏng một dòng ("We're fully operational") rồi một khung các dòng; tên nhóm kèm "14 components" nhỏ, mũi tên mở ra. Một khung, một lớp viền, rất ít chữ.                                                                                                                 |
| Better Stack status, https://status.betterstack.com                  | `betterstack-status.png`                      | Dấu tròn lớn + một câu to là cả đầu trang; dưới là dòng có chip "Operational" bo vuông nhẹ và mũi tên. Hàng con nền xám nhạt, không viền thêm.                                                                                                                                 |
| Better Stack Uptime (trang sản phẩm), https://betterstack.com/uptime | `betterstack-uptime.png`                      | Màn chi tiết một monitor: ba ô số ngắn ("Currently up for", "Last checked at", "Incidents") rồi biểu đồ có nút chọn Hour / Day / Week / Month dạng phân đoạn vuông. Chọn khoảng ngay trên biểu đồ.                                                                             |
| Dribbble "system status dashboard", "api keys settings"              | `dribbble-status.png`, `dribbble-apikeys.png` | Các mẫu quản trị: thanh uptime chia ô xanh, chip trạng thái màu tươi (Connected xanh, Importing xanh dương, Disabled xám, lỗi đỏ), biểu tượng nền nhạt đầu mỗi dòng; trang API key là một danh sách dòng có khoá che một phần, nút "Copy", ngày tạo, không có đoạn giải thích. |

Chụp nhưng chưa xem kỹ nên không dùng làm căn cứ: Vercel Status, shadcn charts và blocks, Dribbble "usage billing", Mobbin trang chủ, Clerk docs, Stripe docs. Behance trả 403 (chặn bot), Land-book trả 403: bỏ.

## Chọn cho từng màn và vì sao

**Chung.** Nội dung thẳng lề trái với dải tab, không khung giữa hẹp hơn dải (hiện lệch 35px ở 1536). Mỗi màn có tối đa một dòng kết luận mỏng (biểu tượng tròn màu + một câu, như OpenAI/Better Stack), không đoạn giải thích, không khối "Chi tiết kỹ thuật" in khoá cấu hình (người dùng không đọc mã). Mỗi nhóm/loại có biểu tượng riêng trong ô nền nhạt, trạng thái là chip màu tươi (bảng màu `docs/design/table.md` mục 4). Ngăn kéo theo khung chung `client/components/overlay/`.

**Tình trạng hệ thống.** Giữ một khung chín dòng chung một trục (khác GitHub/OpenAI vì chủ cần so các dòng cùng thời điểm), nhưng lấy từ GitHub/Better Stack: trục chỉ bắt đầu từ mẫu đầu tiên (không vẽ ngày trống), mặc định khoảng nhỏ nhất đủ chứa dữ liệu (24 giờ lúc mới cài), câu đầu chỉ "n chỗ cần xem", chi tiết ở các dòng bên dưới, dòng chưa nối thu về một dòng không trục.

**Lưu trữ tệp.** Bỏ băng xanh và ba thẻ số: một dải tình trạng một dòng rồi bảng nơi lưu (biểu tượng theo loại kho, chip trạng thái, số tệp và dung lượng ngay trong dòng). Ngăn chi tiết dùng khung ngăn chung; giá trị thô (`local`, `fs`, `private`) đổi sang lời thường.

**Xác thực.** Bảng "Cách đăng nhập" mỗi dòng một biểu tượng màu riêng + chip bật/chưa dùng; hai nhóm thiết lập thành danh sách một cột nhãn không gãy dòng; bỏ đoạn "Trang này chỉ để xem" và khối khoá cấu hình; kết luận một dòng, chi tiết chỉ khi có điều cần làm.

**Năm màn còn lại.** Cùng tiêu chuẩn: bỏ khối kỹ thuật in giá trị thô, một dòng kết luận, bảng một lớp viền, chip không chấm, ngăn kéo theo khung chung. Chi tiết từng màn ở báo cáo bàn giao.

## Ảnh Dribbble mở cỡ đầy đủ (đã nhìn cả năm)

Mỗi ảnh là `dribbble-shot-N-*.png` cùng thư mục ảnh mẫu.

- `dribbble-shot-1-status.png` (Terafab, sức khoẻ hệ thống trên điện thoại): một vòng điểm lớn và các số thành phần ngay dưới. Lấy: câu kết luận đứng đầu và số nhỏ đi kèm từng dòng (Tình trạng).
- `dribbble-shot-2-status.png` (SaaS Admin, quản lý người dùng): bảng chỉ có cột "Hoạt động gần nhất" và nhãn trạng thái chữ nhỏ có màu, không viền dày. Lấy: cột "Dùng lần cuối" nói bằng "hôm nay, hôm qua, 4 ngày trước" (API key, Tác vụ định kỳ). Ảnh này không phải màn trạng thái, chỉ dùng cho ý đó.
- `dribbble-shot-3-apikeys.png` (API Keys Settings): khoá che, trạng thái Active là một chấm xanh kèm chữ, xoá phải gõ xác nhận. Lấy: trạng thái là chữ có màu, nút nguy hiểm tách khỏi vùng đọc (API key).
- `dribbble-shot-4-apikeys.png` (API & Webhooks): ba số nhỏ Created, Last used, Requests dưới mỗi khoá và nút Cancel/Save ở chân. Lấy: ngăn chi tiết có hàng sự thật ngắn và chân cố định (DetailSheet).
- `dribbble-shot-5-storage.png` (Cloud Storage): mỗi nơi lưu một biểu tượng màu riêng theo loại, thanh dung lượng. Lấy: biểu tượng và màu theo loại nơi lưu, còn trống ghi thành phần trăm (Lưu trữ tệp).

## Mỗi màn: việc người dùng làm, rồi mới xét cái đang có (chủ 2026-12-12)

Người dùng ở đây là quản trị hệ thống. Việc chung của cả tám màn: biết có gì hỏng không, hỏng vì sao, bấm một lần để xử lý.

| Màn            | Việc hay làm nhất                                                                                       | Giữ / chuyển / bỏ                                                                                                                                                                                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tình trạng     | 1 Biết ngay hệ thống ổn không. 2 Thấy lúc nào bắt đầu hỏng. 3 Đến màn xử lý.                            | Giữ câu kết luận, danh sách "cần xem" có nút tới màn xử lý, biểu đồ. Bỏ hẳn dòng "App mở được" và nhóm "Từ bên ngoài" (chủ chốt: canh từ ngoài là UptimeRobot, không nối vào app), bỏ dải đỏ "app không mở được". Chuyển: trục bắt đầu ở số đo đầu, khoảng mặc định theo dữ liệu. |
| Việc nền       | 1 Có việc nào hỏng không. 2 Vì sao. 3 Chạy lại.                                                         | Giữ: câu kết luận, danh sách hàng đợi hỏng nằm trên cùng kèm "Chạy lại". Bỏ khối địa chỉ Redis (của người cài đặt). Chuyển hàng đợi, lịch, người làm thành ba lựa chọn vuông.                                                                                                     |
| Tác vụ định kỳ | 1 Tác vụ nào lần chạy cuối lỗi. 2 Bao giờ chạy tiếp. 3 Tạm dừng, bật lại.                               | Giữ bảng tác vụ và lần chạy; bỏ phần cấu hình Redis và đoạn mô tả; câu kết luận nêu tác vụ lỗi đầu tiên.                                                                                                                                                                          |
| Lưu trữ tệp    | 1 Nơi lưu còn chạy không. 2 Còn trống bao nhiêu. 3 Kiểm tra lại.                                        | Giữ: một bảng, mỗi nơi một dòng, "Kiểm tra ngay" trong ngăn. Bỏ dải xanh và ba thẻ số (lặp lại bảng). Thông tin kỹ thuật chuyển vào mục "Thông tin" của ngăn, viết bằng lời thường.                                                                                               |
| Xác thực       | 1 Đang bật cách đăng nhập nào. 2 Có cách nào đáng lo (mật khẩu yếu, không email). 3 Bật cách mới ở đâu. | Giữ bảng phương thức và hai khối mật khẩu/phiên. Bỏ câu "Trang này chỉ để xem" và khối khoá cấu hình. Chưa làm: "ai đăng nhập bằng gì" cần đếm sự kiện đăng nhập theo phương thức, app chưa lưu số này (xem mục chưa làm).                                                        |
| API key        | 1 Khoá nào hết hạn hoặc lâu không dùng. 2 Xoay hoặc thu hồi. 3 Tạo khoá.                                | Giữ bảng và ngăn. Mới: khoá cần xem (hết hạn, sắp hết, không có quyền, một tháng không dùng) xếp lên đầu bảng. Nút xoay, tạm dừng, thu hồi chuyển xuống chân ngăn.                                                                                                                |
| Cơ sở dữ liệu  | 1 Tìm một bảng. 2 Xem cột của bảng.                                                                     | Giữ cây bảng và cột; bỏ biểu tượng bảng lặp ở mọi dòng và đoạn mô tả khung trống.                                                                                                                                                                                                 |
| Plugin         | 1 Plugin nào đang bật, bản bao nhiêu. 2 Bật hoặc tắt (qua lệnh).                                        | Giữ danh sách. Chưa làm: chữ mô tả plugin còn tiếng Anh và nút "Lệnh" lặp trên mọi dòng (xem mục chưa làm).                                                                                                                                                                       |

## Gỡ Uptime Kuma (chủ 2026-12-12)

Đã bỏ: `server/config/uptime-kuma.ts` (nội dung không còn ai nạp, xem mục chưa làm), chỗ đăng ký trong `server/config/index.ts`, nguồn Kuma trong `server/system-status/sources.ts` (phép `uptime`), `server/system-status/metrics.ts` (`readKuma`, `parseKumaMetrics`, `kumaConfigured`), `server/providers/system-status.ts` (bộ đọc Kuma và hai dòng số đo), `server/system-status/series.ts` (chuỗi `uptime`, `uptimeMs`), `server/system-status/checks.ts` (`uptimeFinding`, `UPTIME_*`, khoá `uptime`), khoá chữ `uptime`, `groups.outside`, `notConnected`, `milliseconds`, `up/partial/down` trong `client/locales/system-status/{vi-VN,en-US,zh-CN}.ts`, dòng và nhóm trên trang, dải đỏ trong biểu đồ. Bảng `systemStatusSamples` khoá theo `(series, sampledAt)`, không có cột riêng cho Kuma nên không viết migration: hàng cũ của hai chuỗi này (nếu có) không ai đọc và tự hết sau 90 ngày.

## Ảnh trước và sau

Thư mục `storage/ui-workflow/vong-2-tinh-trang-ky-thuat/truoc-sau/`: `truoc-<màn>-1536.png` là bản gốc, `sau-<màn>-1536.png` và `sau-<màn>-390.png` là bản mới, cho tám màn (status, jobs, schedules, storage, auth, keys, db, plugins).

## Đối chiếu quy tắc

Đã đối chiếu `record-layout.md`, `components.md` (Owner's review, Control shape and touch size, Surfaces, Responsive check), `i18n-vi.md`, `table.md` mục 4.

- Không dùng "·" để ngăn chữ: đạt (đã tìm trong tám màn và test trang Tình trạng kiểm `·` không có).
- Thẻ không có viền một cạnh: đạt, `StatusLine` và khối Xác thực dùng viền đủ bốn cạnh.
- Không nút viên thuốc: đã sửa. Hai dải tab thứ hai của Việc nền và Tác vụ định kỳ thành `SegmentedButtons` vuông. Còn: ba nhãn lọc "Tất cả / Đã bật / Chưa bật" của màn Plugin là của plugin Foundation, chưa đổi được từ phía app.
- Bảng có đường dọc mảnh giữa cột: đạt, dùng `DataTable` chung, không tự vẽ.
- Ô bảng căn giữa theo chiều dọc: đạt, không thêm `align-top`, không sửa dòng CSS toàn cục.
- Mỗi trạng thái một màu tươi: đạt, mức Tốt/Cần xem/Hỏng dùng `LEVEL_TEXT`; mỗi phương thức Xác thực và mỗi loại nơi lưu có màu riêng (`IconTile`).
- Đầu bảng dính không đè hàng: đã xem ở 1280×520 sau khi cuộn Xác thực (`v4-authscroll2-1280.png`), hàng bị cắt gọn ở mép dưới đầu bảng, chữ không chồng lên nhau. Việc nền có hàng công cụ dính phía trên đầu bảng, khoảng hở khoảng 13 px: chưa sửa (xem mục chưa làm).
- Nội dung thẳng lề trái với dải tab: đã sửa, bỏ `layout='form'` ở Tình trạng, Lưu trữ tệp, Xác thực, API key, Tác vụ định kỳ.
- Chữ không tràn, không gãy giữa chữ: đạt ở 1536, 1280 và 390 trên ảnh đã xem; nhãn của `Facts` không xuống dòng.
- Tiếng Việt: thuật ngữ giữ tiếng Anh theo `i18n-vi.md` (API key, Redis, plugin); khoá chữ có đủ vi-VN, en-US, zh-CN, các test `locale-key-parity`, `app-locale-coverage` đạt.
- Cảm ứng: ở 390 nút và hàng bấm của các màn đã sửa cao từ 36 px; chưa thử bằng thiết bị cảm ứng thật, chỉ khung hình 390.
- Nhóm cá nhân /me "bạn làm tiếp": không thuộc tám màn này, tôi không sửa gì ở đó.

## Chưa làm (nói thật)

- Xoá file `server/config/uptime-kuma.ts`: lệnh `rm` bị hệ thống chặn nên file vẫn còn trên đĩa, nhưng không còn import ở đâu. Cần chủ cho phép xoá, hoặc tự xoá.
- "Ai đăng nhập bằng gì" cho Xác thực: app không lưu sự kiện đăng nhập theo phương thức, cần thiết kế bảng đếm riêng.
- Plugin: chữ mô tả tiếng Anh của plugin (cần khối `overrides` theo tên gói) và nút "Lệnh" lặp ở mọi dòng.
- Khoảng hở giữa hàng công cụ dính và đầu bảng dính ở Việc nền.
- Bốn khoá chữ `technical.*` không còn dùng (gợi ý kiểm tra lưu trữ, một số khoá `auth`) chưa dọn khỏi cả ba ngôn ngữ.
- Chưa chụp biến thể sidebar đóng và chưa mở lại ngăn chi tiết sau lần sửa cuối.
