# Làm lại cụm kỹ thuật: Xác thực, API key, Tác vụ định kỳ, Việc nền, Lưu trữ tệp (bước 1, thiết kế)

Ngày 2026-12-12. Luật chung: [lam-lai-man-cai-dat-brief.md](lam-lai-man-cai-dat-brief.md). Quan hệ giữ nguyên: cả năm màn mở từ [Tình trạng hệ thống](../../.agents/rules/system-status.md) (khối "Dành cho người kỹ thuật" và nút ở từng dòng), breadcrumb "Cài đặt hệ thống › Tình trạng hệ thống › màn".

Ảnh hiện trạng: `storage/ui-workflow/lam-lai-ky-thuat/hien-trang/` (1440 và 390). Mẫu: `.../mau/`. Khung vẽ: `.../khung.html` và `khung.png`.

## 1. Kết quả trải nghiệm thật trên dev (1440 và 390)

Đã làm thật, rồi trả về như cũ: tạo một khoá hệ thống tên "thu-thiet-ke-xoa-ngay", xem chi tiết, mở hộp xác nhận Xoá rồi xoá (API `/api/systemApiKeys` trả danh sách rỗng sau đó; ảnh có khoá thật đã bị xoá khỏi thư mục). Tạm dừng "Disable idle API keys" qua công tắc (hộp xác nhận, 238 ms) rồi tiếp tục lại (565 ms); sau đó `/api/scheduler/schedules` báo `enabled: true`. Mở mọi tab của Xác thực, Tác vụ, Lưu trữ tệp; mở ngăn "Việc hỏng" của queue `erp2.approval`. Dev không có việc hỏng nào nên luồng "thấy việc hỏng rồi chạy lại" chưa bấm thật được (xem mục 9).

**Chung cho cả năm màn**

- Không màn nào mở đầu bằng câu trả lời "có ổn không". Người dùng phải tự đọc bảng để suy ra.
- Chữ kỹ thuật lộ ra chỗ người thường đọc: `emailAndPassword · username()`, `deviceAuthorization() · bearer()`, `0 3 * * * · UTC`, `scheduler sync --finalize`, `auth.passwordReset.enabled`, `s3 · chưa đặt bucket · us-east-1`, tên queue `erp2.accounting-fx-revalue`, `127.0.0.1:6479/0`, "Không gian tên erp2-dev".
- Dấu "·" ngăn thông tin xuất hiện ở cả năm màn (luật cấm).
- Chữ chưa thống nhất: plugin viết "Hủy", ứng dụng viết "Huỷ".
- Mô tả tác vụ lấy từ mã plugin nên còn tiếng Anh ("Disable idle API keys", "Reminds about and disables…").
- Chi tiết một bản ghi (tác vụ, khoá, ổ đĩa) mở thành một trang riêng hoặc trang lồng trong trang, chưa phải ngăn kéo như luật.
- Điện thoại 390 dùng được (bảng thành thẻ ở Tác vụ, Việc nền, Lưu trữ) nhưng thanh nút Huỷ/Tạo khoá của trang tạo khoá đè lên nội dung cuối.

## 2. Mẫu đã xem

ERPNext (127.0.0.1:8090, chụp thật): Scheduled Job Type, Scheduled Job Log, RQ Job, User (mục API Access), System Settings, File. ERPNext cho thấy kiểu NÊN TRÁNH: danh sách tên hàm Python (`erpnext.accounts.utils.auto_create_…`), người quản trị phải biết queue/worker là gì; chỉ lấy ý "mỗi job một dòng có trạng thái và nút Retry".

Tài liệu công khai của sản phẩm tốt (giao diện thật nằm sau đăng nhập nên chỉ chụp được trang tài liệu; những điều rút ra dưới đây là mẫu hình được mô tả trong tài liệu, không phải ảnh màn hình sản phẩm): Stripe API keys (khoá chỉ hiện một lần, sau đó chỉ thấy vài ký tự cuối, khoá giới hạn quyền, đổi khoá có hạn cho khoá cũ), GitHub personal access tokens (hạn dùng, "last used", nhắc sắp hết hạn, Regenerate và Delete tách nhau), Vercel Cron Jobs (một công tắc Disable cho cả nhóm, nhật ký từng lần chạy), Linear API (khoá cá nhân gắn người, OAuth tách riêng), Cloudflare R2 (mỗi nơi lưu hiện dung lượng đã dùng và số đối tượng), Atlassian Statuspage (mỗi thành phần một trạng thái một màu, lịch sử sự cố). Ảnh: `mau/stripe-api-keys.png`, `github-pat.png`, `vercel-cron.png`, `linear-api.png`, `cloudflare-r2.png`, `github-actions-runs.png`, `statuspage.png`, `erpnext-*.png`.

Điều rút ra chung: (1) đầu trang là một câu kết luận có màu; (2) danh sách có cột "dùng lần cuối" và "hết hạn" vì đó là thứ người giữ hệ thống cần; (3) hành động nguy hiểm tách khỏi hành động thường và có hộp xác nhận nói rõ hậu quả; (4) tên kỹ thuật nằm trong chi tiết.

## 3. Cách làm chung (áp cho cả năm màn)

**Dải kết luận ở đầu màn** (một dải màu, hai dòng): dòng 1 là kết luận ("Mọi thứ ổn" / "Cần xem" / "Hỏng"), dòng 2 là việc cần làm kèm nút. Màu theo bảng ở `table.md` mục 4 và cùng ba mức với Tình trạng hệ thống (ok, warn, down). Dải tính hoàn toàn ở trình duyệt từ dữ liệu màn đã tải, không thêm endpoint và không thêm phép kiểm mới.

**Chi tiết kỹ thuật** (tên cấu hình, nguồn giá trị, đường dẫn, queue gốc) nằm trong ngăn kéo bên phải của dòng, mục "Chi tiết kỹ thuật" gập sẵn, không nằm trong bảng.

**Chữ**: tiếng Việt thường ngày, giữ nguyên agent, runner, Skill, API key, token, prompt, plugin, model, webhook, Redis, queue, worker. Mỗi thuật ngữ khó có nghĩa ngắn (ví dụ "Queue (hàng đợi việc chờ xử lý)"). Chữ "Huỷ" thống nhất.

**Bỏ "·"**: dùng dấu phẩy, xuống dòng hoặc cột riêng.

## 4. Cơ chế cho từng màn và giá khi nâng cấp plugin

Điểm chung: `routeComponentOverrides` trong `client/runtime.ts` (`defineAppRuntime()`), id dạng `<gói plugin>:<tên route>`, component lazy. Hiện ứng dụng chưa dùng override nào (grep không thấy), nên bước dựng đầu tiên phải mở `client/runtime.ts` và xác nhận chỗ truyền. CẤM sửa `node_modules`. Lời dịch plugin sửa bằng khối `overrides` theo tên gói trong `client/locales/vi-VN.ts` (đã có `'@nocobase/app-plugin-api-keys': pluginsVi.apiKeys`).

| Màn                            | Plugin cho phép                                                                                                                                                                      | Chọn                                                    | Giá khi nâng cấp                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Xác thực                       | `authentication({ settingsComponentLoader })` hoặc override `AUTHENTICATION_SETTINGS_ROUTE_ID`; các trang hướng dẫn SSO, hai yếu tố, khoá truy cập giữ của plugin                    | Thay trang, đọc cùng `GET /api/authentication/settings` | Phải theo dõi hình dạng JSON của endpoint đó (`issues`, `app`, `methods[]`, `status`, `origin`). Trang mới chỉ đọc các trường đã liệt kê trong test; trường lạ bỏ qua. Mỗi lần nâng `@nocobase/app-plugin-authentication`, chạy test hợp đồng (mục 8). Nếu plugin thêm cách đăng nhập mới, nó hiện trong danh sách vì danh sách đọc từ `methods[]`. |
| API key: danh sách và chi tiết | Override `@nocobase/app-plugin-api-keys:apiKeysSystem` và `:apiKeysSystemDetail`; đọc `GET /api/systemApiKeys`, thao tác `POST /api/apiKeys` và các route đã ghi trong README plugin | Thay hai trang này                                      | Phải theo dõi các route `systemApiKeys`, `apiKeys`; endpoint đã ghi trong tài liệu plugin nên ổn định hơn UI, nhưng README tự nói thang quyền đang đổi (scope bị đánh dấu deprecated, quyền định dạng 2). Test hợp đồng bắt khi vỡ. Trang Quy tắc khoá và Khoá của thành viên giữ nguyên của plugin.                                                |
| API key: tạo khoá              | Không thay được trọn vẹn: bộ chọn quyền `KeyPermissionEditor` của plugin phân quyền không có trong d.ts công khai (đã grep), tự dựng lại là chép nội tạng plugin                     | Giữ trang tạo của plugin; chỉ sửa lời dịch              | Không tốn gì. Hai lỗi của trang này ghi để báo cho plugin, không sửa được ở ứng dụng: "Người phụ trách" hiện UUID thay vì tên, và cho tạo khoá 0 quyền không cảnh báo. Ta bù ở danh sách/chi tiết: khoá 0 quyền có dải "chưa làm được gì".                                                                                                          |
| Tác vụ định kỳ                 | Chỉ có override cả trang `@nocobase/app-plugin-scheduler:schedules` (không có tuỳ chọn nhỏ hơn); API đọc/bật/tắt đã ghi trong plugin                                                 | Thay trang                                              | Theo dõi `GET /api/scheduler/schedules`, `/occurrences`, `POST …/enable                                                                                                                                                                                                                                                                             | disable`. Plugin nêu rõ tên operationId trong swagger nên kiểm hợp đồng dễ. |
| Lưu trữ tệp                    | Override route `fileStorage` (một mục)                                                                                                                                               | Thay trang                                              | Theo dõi `GET /api/file/storage` và `POST /api/file/disks/{disk}/check`. Hai grant `page:file-storage/access` và `settings:file-storage/check` giữ nguyên.                                                                                                                                                                                          |
| Việc nền                       | Của ứng dụng (`client/pages/settings/background-jobs`)                                                                                                                               | Sửa thẳng                                               | Không có giá plugin. Server giữ nguyên.                                                                                                                                                                                                                                                                                                             |

Phương án rẻ hơn mỗi màn (chỉ đổi lời dịch qua `overrides`): rẻ hơn khi nâng cấp nhưng KHÔNG xử lý được các vấn đề cốt lõi ở mục 1 vì chúng nằm trong dữ liệu và bố cục (chuỗi `emailAndPassword · username()` là dữ liệu từ server; tiêu đề tác vụ tiếng Anh là dữ liệu; chi tiết mở trang riêng là bố cục). Vì vậy đề xuất thay trang cho 4 màn, và để chủ chọn lại nếu ngại chi phí theo dõi.

Rủi ro đã biết cần thử ngay ở bước dựng: component override của một route plugin có hiển thị được như ngăn kéo phủ lên danh sách hay chỉ là một trang. Nếu chỉ là trang, chi tiết khoá và chi tiết tác vụ phải đi một trong hai đường: (a) ngăn kéo tự quản trong cùng component (đổi `?key=` trên URL, bấm Esc đóng), không phụ thuộc cấu hình route; (b) giữ trang chi tiết. Chọn (a), nên không còn rủi ro chặn.

## 5. Xác thực (`/settings/authentication`)

**Hiện trạng** (`hien-trang/xac-thuc-*`): bốn tab (Cách đăng nhập, Đăng ký, Mật khẩu và khôi phục, Phiên và bảo mật). Dải cảnh báo "Khôi phục mật khẩu đang tắt…" có nút "Xem". Bảng cột "Cấu hình" là chuỗi mã. Nguồn giá trị ("config.yml", "Mã nguồn") và "Cách bật" nói theo ngôn ngữ lập trình viên.

**Vấn đề**: người giữ hệ thống không biết vì sao nhân viên không tự lấy lại mật khẩu: lý do (3 điều kiện) chôn ở tab thứ ba; "Cách đổi" là đoạn mã. Chữ mã trong bảng. Dấu "·" trong chuỗi cấu hình và ở "Chỉ HTTPS · SameSite=Lax · HttpOnly".

**Thiết kế mới** (khung 1 trong `khung.png`):

1. Dải kết luận: nếu `issues` có `auth.passwordReset.enabled` thì "Người dùng chưa tự lấy lại mật khẩu được". Dưới dải, ba dòng điều kiện, mỗi dòng "Có" (xanh) hoặc "Thiếu" (đỏ) bằng tiếng thường: "Cho phép khôi phục mật khẩu", "Bộ gửi thư", "Địa chỉ công khai của phần mềm". Nút "Sao chép lời nhắn gửi người cài đặt" (nội dung: thiết lập `auth.passwordReset.enabled` và, nếu thiếu, bộ gửi thư; lấy đúng đoạn hướng dẫn sẵn có của plugin), nút "Mở Người dùng" (nơi quản trị viên đặt lại mật khẩu cho từng người, đây là cách làm tạm). Không thêm nút bật/tắt: đây là cấu hình khi triển khai, trang không lưu gì, và phải nói thẳng điều đó ở dòng mô tả.
2. Bỏ tab. Một trang cuộn, ba khối: "Cách đăng nhập" (bảng: tên, trạng thái, ý nghĩa một câu, nút Chi tiết), "Mật khẩu và đăng ký" (các dòng đọc: độ dài tối thiểu, ai được tự đăng ký), "Phiên đăng nhập" (giữ đăng nhập bao lâu, thiết bị khác bị đăng xuất khi đổi mật khẩu). Giữ đủ mọi mục hiện có.
3. Bấm Chi tiết hoặc "Cách bật" mở ngăn kéo phải: tên cấu hình, nguồn giá trị, link tới trang hướng dẫn của plugin (`/settings/authentication/sso`, `/two-factor`, `/passkey`; các route này giữ nguyên) và đoạn lời nhắc cho người cài đặt.
4. Trạng thái dùng màu: Đang bật (xanh), Chưa dùng (xám), Cần xem (cam).

Luồng "vì sao không lấy lại mật khẩu": mở trang, thấy ngay dải cam và ba dòng; bấm "Sao chép lời nhắn", gửi cho người cài đặt; trong lúc chờ bấm "Mở Người dùng". Hai bước bấm, dưới 5 giây đọc.

**Trống, lỗi, tải**: đang tải dùng khung xương hai dải; lỗi 403 dùng thông báo "Bạn chưa được cấp quyền xem trang này" (đã có ở plugin, đổi chữ); endpoint lỗi 5xx hiện "Chưa đọc được cấu hình, thử lại" và nút Thử lại.

**Máy tính bảng và điện thoại**: bảng chuyển thành thẻ dưới 768, nút Chi tiết thành cả thẻ có thể chạm; ngăn kéo thành bảng trượt từ dưới lên ở 390.

**Giữ nguyên**: các trang hướng dẫn SSO, hai yếu tố, khoá truy cập; quyền `authentication.settings` read; "Tài khoản và bảo mật" của từng người ở `/me/security` (không thuộc cụm này).

**Một điều cần kiểm ở bước dựng**: dòng "Bộ gửi thư: Dùng bộ gửi system" đang có dấu tích, trong khi `config.yml` đang để phần `mailers` ở dạng chú thích. Cần xác nhận phép kiểm của plugin có phản ánh đúng (kênh email của ứng dụng cấu hình ở chỗ khác) trước khi trang mới nói "Có".

## 6. API key (`/settings/api-keys`)

**Hiện trạng**: danh sách khoá hệ thống (rỗng: "Chưa có khoá hệ thống nào."), nút "Khoá hệ thống mới", menu "…" (khoá của thành viên, quy tắc). Trang tạo: Tên, Mô tả, Người phụ trách (hiện UUID), Hết hạn sau, rồi bảng quyền rất dài với thanh nút đè nội dung ở 390. Sau khi tạo: khoá hiện một lần kèm lệnh `curl`, nút "Tôi đã lưu lại". Chi tiết khoá là trang riêng với nút Kiểm tra quyền, Sửa, Đổi giá trị, Tắt, Xoá. Hộp xác nhận Xoá nói rõ hậu quả (tốt, giữ ý).

**Vấn đề**: "Xoá" và "Tắt" không nói là thu hồi; khoá 0 quyền tạo được không báo; UUID ở người phụ trách; không có dải kết luận; chi tiết là trang riêng; không thấy ngay khoá nào sắp hết hạn hoặc lâu không dùng.

**Thiết kế mới** (khung 2):

- Dải kết luận: "Có N khoá đang dùng, không khoá nào sắp hết hạn" (xanh); cam nếu có khoá còn dưới 14 ngày, khoá chưa dùng quá 30 ngày hoặc khoá 0 quyền, kèm tên khoá đầu tiên và nút xem.
- Bảng có đường kẻ dọc, cột: Tên (dòng phụ "Người phụ trách: tên"), Làm được gì ("12 quyền trên 3 đối tượng", hoặc "Chưa có quyền nào"), Trạng thái (Đang bật xanh, Sắp hết hạn cam, Hết hạn đỏ, Đã tắt xám), Dùng lần cuối, Hết hạn. Giữ ô tìm, giữ "Khoá của tôi", giữ menu "…" (khoá của thành viên, quy tắc), cài đặt cột, kéo rộng cột.
- Bấm dòng mở ngăn kéo phải (địa chỉ `?key=<id>`): đầu ngăn là tên và trạng thái; nút "Đổi giá trị" (cấp khoá mới, khoá cũ ngừng ngay), "Tắt" (tạm khoá lại, bật lại được), "Thu hồi" (đỏ, đúng chức năng Xoá hiện nay). Dưới là Khoá (4 ký tự đầu), Người phụ trách, Hết hạn, Dùng lần cuối, tab Quyền (đọc, có "Kiểm tra quyền" và "Sửa" như cũ) và tab Nhật ký (hoạt động đang có). Không thêm tính năng mới: "Thu hồi" chỉ đổi tên chữ của Xoá để người thường hiểu, hộp xác nhận giữ nguyên câu hiện tại.
- "Khoá hệ thống mới" đổi thành "Tạo API key" nhưng vẫn mở trang tạo của plugin; sau khi tạo xong, quay lại danh sách có dòng mới đang sáng 3 giây.

Luồng "tạo một khoá cho phần mềm khác rồi thu hồi": (1) Tạo API key; (2) nhập Tên, chọn hết hạn, chọn quyền, Tạo khoá; (3) trang hiện khoá một lần, bấm Sao chép rồi "Tôi đã lưu lại"; (4) về danh sách, bấm dòng; (5) Thu hồi, xác nhận. Cần 5 thao tác chính, không đổi so với hôm nay ngoài bước 4 mở ngăn kéo thay vì trang.

**Trống**: "Chưa có API key nào. Bình thường nếu chưa nối phần mềm nào." kèm nút Tạo API key. **Lỗi**: 403 chữ "Bạn chưa được cấp quyền quản lý API key" (trang mới tự bắt mã 403 và hiện câu này). **Tải**: khung xương ba dòng.

**Máy tính bảng và điện thoại**: dưới 768 thẻ (tên, trạng thái, một dòng "12 quyền, dùng 2 giờ trước, còn 120 ngày"); ngăn kéo thành bảng trượt. Với trang tạo của plugin ở 390: nút Huỷ/Tạo khoá đè nội dung là lỗi của plugin, báo lên plugin; ứng dụng chỉ thêm khoảng đệm nếu CSS cho phép mà không chép trang.

**Giữ nguyên**: trang tạo, Quy tắc khoá, Khoá của thành viên, Khoá của tôi (`/me/api-keys`), quyền `settings:apiKeys` read/manage, mọi route `apiKeys`.

## 7. Tác vụ định kỳ (`/settings/automation/schedules`)

**Hiện trạng**: ba tab Tác vụ, Lần chạy, Cấu hình; bốn thẻ số (1 tác vụ, 1 đang hoạt động, 0 cần chú ý, "10:00 Lần chạy tiếp theo · Disable idle API keys"); bảng; năm dòng ghi chú gạch đầu dòng. Bấm dòng thì mở một trang lồng trong trang (nút "← Tác vụ định kỳ").

**Vấn đề**: giờ lẫn lộn, cột "Quy tắc" ghi `0 3 * * * · UTC` còn cột lần chạy ghi 10:00 (giờ máy, múi +7); tên và mô tả tiếng Anh; "Đang hoạt động" nghĩa kỹ thuật phải dùng ghi chú dài để giải thích; ghi chú nói `scheduler sync --finalize`; thẻ số chiếm chỗ mà không trả lời "có lỗi không"; chi tiết không phải ngăn kéo.

**Thiết kế mới** (khung 3):

- Dải kết luận: xanh "Mọi tác vụ chạy tốt" khi lần chạy cuối của mọi tác vụ thành công; đỏ "N tác vụ lần chạy cuối bị lỗi" (tên tác vụ đầu tiên, nút Xem); cam "N tác vụ đang tạm dừng" hoặc "đã gỡ khỏi mã".
- Một tab "Tác vụ" và một tab "Lịch sử chạy" (gộp "Lần chạy"); "Cấu hình" (cấu hình jobs đang dùng) chuyển thành mục "Chi tiết kỹ thuật" ở cuối trang, gập sẵn. Bỏ bốn thẻ số, giữ một dòng đếm nhỏ trên bảng. Bỏ năm ghi chú; hai ý quan trọng (tạm dừng không huỷ lần chạy đã bắt đầu; không bù lần lỡ) nằm trong hộp xác nhận Tạm dừng như hôm nay.
- Bảng có kẻ dọc: Tác vụ (tên Việt, dòng phụ là mô tả một câu), Chạy khi nào ("Hằng ngày lúc 10:00, giờ Việt Nam"; mọi giờ đổi sang giờ của máy người xem và ghi rõ múi giờ một lần), Lần chạy gần nhất (kết quả có màu và "10:03 hôm qua"), Lần tới, Bật (công tắc). Tên Việt lấy từ bảng ánh xạ khoá `key` sang chữ Việt trong locale của ứng dụng; tác vụ lạ (plugin mới thêm) hiện tiêu đề gốc của plugin. Tên kỹ thuật (`api-keys.idle`, biểu thức cron) nằm trong ngăn kéo.
- Bấm dòng mở ngăn kéo (`?task=<id>`): kết quả lần chạy cuối, ba lần chạy tới, danh sách các lần chạy gần đây (thời điểm, kết quả có màu, thời lượng, tóm tắt), công tắc Bật/Tạm dừng. Mục "Chi tiết kỹ thuật" gập: khoá, cron, múi giờ UTC, nơi định nghĩa.
- Công tắc: giữ hộp xác nhận hiện có (Tạm dừng, Huỷ), đo thật 238 ms khi tạm dừng và 565 ms khi tiếp tục: cập nhật lạc quan, quay lại nếu lỗi.

Luồng "xem lần chạy cuối rồi tạm dừng": mở trang, nhìn cột "Lần chạy gần nhất" ngay trong bảng (không cần mở chi tiết); muốn nhiều hơn thì bấm dòng; tạm dừng bằng công tắc, xác nhận. Một đến ba thao tác.

**Trống**: "Chưa có tác vụ định kỳ nào." **Lỗi**: dải đỏ và nút Thử lại. **Máy tính bảng và điện thoại**: thẻ (tên, công tắc, kết quả cuối, "Hằng ngày 10:00, lần tới 10:00 hôm nay"), ngăn kéo thành bảng trượt. **Giữ nguyên**: quyền `scheduler.schedules` read/manage; không có nút "chạy ngay" vì plugin không có route đó (không thêm).

## 8. Việc nền (`/settings/background-jobs`, của ứng dụng)

**Hiện trạng**: đầu trang một hàng thông tin (Đã nối Redis, Máy chủ `127.0.0.1:6479/0`, Không gian tên `erp2-dev`, Số việc chạy đồng thời, Số lần thử), ô chọn backend, "Làm mới"; rồi bảng Queue 32 dòng, bảng Lịch 32 dòng, bảng Worker. Ngăn "Việc hỏng" của từng queue mở từ menu dòng (hiện có nút Chạy lại, lần thử, lỗi và stack).

**Vấn đề**: câu hỏi "có việc nào hỏng không" bị chôn: phải quét cột "Hỏng" trong 32 dòng tên kỹ thuật (hôm nay không có cột nào ≠ 0 nhưng người dùng phải tự nhìn). Tên queue kiểu mã. Thông tin máy chủ và không gian tên chiếm chỗ đầu trang.

**Thiết kế mới**:

- Dải kết luận dùng đúng mức của phép kiểm `jobs` ở Tình trạng: đỏ "Việc nền đang dừng" (Redis không tới được hoặc không có worker), cam "N việc hỏng cần xem" (nút Xem), xanh "Việc nền đang chạy tốt: 32 hàng đợi, 1 worker".
- Khối đầu "Việc hỏng": chỉ gồm các queue có số hỏng lớn hơn 0 (từ `queues[].failed` đã có), mỗi dòng: tên Việt của queue, số việc hỏng, hỏng lần gần nhất, nút "Xem và chạy lại" mở ngăn kéo "Việc hỏng" hiện có. Khi không có: "Không có việc hỏng" (xanh), không chiếm chỗ.
- Bên dưới bảng "Mọi hàng đợi" (queue: hàng chứa việc chờ xử lý). Cột: tên Việt (dòng phụ là tên gốc), Loại ("Theo giờ" thay "Lịch", "Khi có việc" thay "Việc"), Đang chờ, Đang chạy, Hẹn giờ, Hỏng, Xong, Worker. Giữ đủ cột hiện có, bộ lọc, cài đặt cột, kéo rộng cột. Tên Việt lấy từ bảng ánh xạ id queue sang chữ Việt (khoảng 32 mục, queue lạ hiện id gốc). Bảng Lịch và Worker giữ nguyên nội dung, chuyển thành tab "Lịch" và "Worker" cạnh tab "Hàng đợi".
- "Thông tin kỹ thuật" (máy chủ, không gian tên, số việc chạy đồng thời, số lần thử, ô chọn backend) gập vào một ngăn ở đầu trang, mở bằng nút "Chi tiết kỹ thuật". Không còn hiện địa chỉ máy chủ mặc định.
- Ngăn "Việc hỏng": giữ nguyên chức năng; sửa chữ ("Chạy lại" kèm câu "Việc sẽ được xếp hàng chờ chạy lại"), lỗi rút gọn một dòng và "Xem chi tiết lỗi" mở phần stack. Khi chạy lại xong: thông báo "Đã xếp lại để chạy: <tên>" như hiện có.

Luồng "thấy việc hỏng và chạy lại": mở trang, dải cam nói "1 việc hỏng"; bấm "Xem" hoặc "Xem và chạy lại" ở khối đầu; ngăn kéo hiện việc hỏng; bấm "Chạy lại"; thấy thông báo, số hỏng giảm sau lần làm mới. Ba thao tác.

**Trống, lỗi**: không có Redis: giữ dải "Không đọc được backend" hiện có, đổi chữ ngắn gọn. **Máy tính bảng và điện thoại**: hôm nay bảng Queue đã thành thẻ ở 390, giữ; khối "Việc hỏng" lên đầu và là thẻ lớn dễ chạm. **Giữ nguyên**: quyền `jobs.backend` read/retry, API, chế độ memory và "Không kiểm tra được", mọi chữ trạng thái; ghi nhật ký kiểm toán khi chạy lại.

## 9. Lưu trữ tệp (`/settings/file-storage`)

**Hiện trạng**: dải cam về ổ `s3` chưa cấu hình (nói chính ổ không dùng thì không ảnh hưởng); hai tab Lưu trữ và Tính năng; bảng ổ đĩa (local, s3) với "Ngoài thư mục ứng dụng", "`s3` · chưa đặt bucket · us-east-1", "Cấu hình chưa đầy đủ, bucket đang trống". Bấm ổ mở trang chi tiết (`?disk=local`) với bảng thiết lập, nút Kiểm tra, các tính năng dùng ổ.

**Vấn đề**: không trả lời được "còn chỗ không" (phép kiểm ổ đĩa của Tình trạng đã biết: còn 12%, 9,7 GB; trang này không hiện); cảnh báo cam về một ổ không dùng khiến người thường tưởng hỏng; tên bucket, vùng `us-east-1`, "stream", "Ngoài thư mục ứng dụng" là chữ kỹ thuật. Chưa chạy kiểm tra lần nào nên trạng thái luôn "Chưa kiểm tra".

**Thiết kế mới** (khung 4):

- Dải kết luận: xanh "Tệp đang được cất ở ổ trên máy chủ, ghi và đọc được" (theo kết quả kiểm gần nhất); cam khi ổ còn dưới 15% hoặc chưa từng kiểm tra ("Chưa kiểm tra lần nào, bấm Kiểm tra"); đỏ khi lần kiểm gần nhất lỗi. Ổ `s3` chưa cài đặt chỉ là hàng "Chưa cài đặt" màu xám, không thành cảnh báo.
- Ba thẻ số: "Nơi cất tệp" (Ổ trên máy chủ), "Chỗ trống" (12%, còn 9,7 GB, lấy từ cùng nguồn phép kiểm `disk` của Tình trạng hệ thống; role không có quyền `jobs.backend` thì thẻ ẩn, không báo lỗi), "Tệp đang lưu" (tổng số tệp và dung lượng từ `usages[].stats`).
- Bảng nơi lưu (gộp hai tab): Nơi lưu (tên Việt: "Ổ trên máy chủ", "Kho tương thích S3"; dòng phụ chỉ nói "mặc định" nếu có), Trạng thái, Kiểm tra lần cuối, Dùng cho. Bấm dòng mở ngăn kéo: kiểm tra (bước ghi, đọc, xoá; nút "Kiểm tra" giữ nguyên), danh sách tính năng dùng ổ (tên, số tệp, dung lượng). "Chi tiết kỹ thuật" gập: loại ổ, đường dẫn tương đối, bucket, vùng, giới hạn 20 MB, liên kết tải xuống, nguồn giá trị.
- Câu cuối bảng "Việc đổi ổ đĩa mặc định chỉ ảnh hưởng đến các tệp tải lên sau đó" giữ nhưng viết thường ngày.

Luồng "biết tệp ở đâu và còn chỗ không": mở trang, đọc ngay dải và thẻ "Chỗ trống"; không cần bấm. Muốn chắc: bấm dòng, bấm Kiểm tra, thấy ba bước xanh.

**Trống/lỗi**: không có tính năng nào dùng ổ: "Chưa có tính năng nào lưu tệp ở đây". Kiểm tra lỗi: hiện bước hỏng bằng chữ thường (lý do cố định của plugin: `WRITE_FAILED` đổi thành "Không ghi được tệp thử"), tên lỗi để trong chi tiết. **Máy tính bảng và điện thoại**: thẻ số xếp dọc, bảng thành thẻ, ngăn kéo từ dưới lên. **Giữ nguyên**: hai grant, route kiểm, mọi dữ liệu; không thêm trình duyệt tệp (plugin không có).

## 10. Dựng (sau khi duyệt) và kiểm

Thứ tự gợi ý, mỗi cái một commit: (1) chuẩn bị chung: khối dải kết luận, ngăn kéo `?mục=` dùng chung cho các màn, bảng ánh xạ tên Việt; (2) Việc nền; (3) Lưu trữ tệp; (4) Tác vụ định kỳ; (5) API key; (6) Xác thực. Mỗi màn: `routeComponentOverrides` lazy, chuỗi ở `client/locales/{en-US,vi-VN,zh-CN}.ts` (không đụng `locales/system/`), test trang `tests/client/*` theo `page-harness`, kiểm 1440, 1024, 768, 390 có chạm, đo thao tác dưới 100 ms bằng công cụ có sẵn ở `scripts/ui-audit`. Test hợp đồng cho mỗi endpoint của plugin mà trang mới đọc (đọc swagger hoặc gọi thật trên cơ sở dữ liệu thử), để nâng cấp plugin bị chặn nếu đổi hình dạng. Lệnh nặng dưới `flock`, tuần tự.

Luồng cần bấm thật ở bước dựng, kèm dọn lại: tạo rồi thu hồi khoá; tạm dừng rồi tiếp tục tác vụ; việc hỏng rồi chạy lại: tạo một queue thử trong không gian tên riêng của test với một việc cố tình lỗi, chạy lại, rồi xoá queue (dev hiện không có việc hỏng nào nên chưa kiểm được thật).

Chưa làm, để chủ quyết nếu muốn: một dòng trạng thái ngắn của từng màn ngay trên khối "Dành cho người kỹ thuật" của Tình trạng hệ thống (hôm nay chỉ có nút đi tới); cần thêm đọc dữ liệu ở trang đó nên đề xuất để bước sau.

## Quyết định khi dựng (2026-12-12)

- Trang chi tiết API key vẫn là của plugin; ngăn kéo mới chỉ xoay, tắt, bật, thu hồi và dẫn sang trang đó. Chỗ nào bản thiết kế ghi "thay trang chi tiết" thì đọc theo dòng này.
- Ngăn kéo là loại tự quản bằng query (đường a), không dùng RouteDrawer.
- Dòng "Bộ gửi thư" kiểm với phép email của Tình trạng hệ thống trước khi nói Có; kho tệp nói đúng loại kho đang dùng.
- Quy tắc kiểm sau nâng plugin: `.agents/rules/technical-screens.md`.
