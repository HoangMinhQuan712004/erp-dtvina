# Vòng 2: Cài đặt cá nhân (/me) (2026-12-12)

Phạm vi chủ giao: Tài khoản và bảo mật, Tuỳ chọn, Thông báo trình duyệt, Agent, Thông báo, API key (danh sách, trang tạo, trang chi tiết, hộp cấp lại và thu hồi) và trang chủ/menu của nhóm. Cả sáu màn đã làm lại (xem "Đã làm").

## Mẫu đã mở và nhìn (ảnh trong `storage/ui-workflow/vong-2-ca-nhan/`)

| Ảnh                              | Mẫu                                   | Lấy ý gì                                                                                                                                                                                                          |
| -------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dribbble-shot-1-security.png`   | Closr, CRM Security Settings (Filllo) | Bảo mật gom mật khẩu, ngày đổi lần cuối và hành động ngay dưới một tiêu đề; mỗi việc một khối có đường kẻ. Lấy: "Mật khẩu" một dòng, ghi ngày đổi lần cuối, nút ở cùng hàng.                                      |
| `dribbble-shot-2-notify.png`     | SnowUI, Notification preferences      | Mỗi loại thông báo một dòng, công tắc bên phải, nhãn ngắn. Chưa dùng (màn Thông báo chưa làm).                                                                                                                    |
| `dribbble-shot-3-tokens.png`     | Radian os, User Profile Modal         | Đầu menu là người dùng (ảnh, tên, email), dưới là danh sách ngắn có biểu tượng. Ảnh này không phải màn token, chỉ gợi ý cho đầu trang. Lấy: ô "Bạn là ai" với ảnh đại diện lớn, tên, tài khoản, email.            |
| `dribbble-shot-4-appearance.png` | Untitled UI, Appearance settings      | Chọn giao diện bằng các tấm ảnh nhỏ có chữ dưới, ô chọn được viền màu. Lấy cho Tuỳ chọn: mỗi lựa chọn là một tấm có hình xem trước.                                                                               |
| `dribbble-shot-6-sessions.png`   | Adjective, Password Settings          | Hai cột: đổi mật khẩu, và "Where you're logged in" với biểu tượng máy tính hoặc điện thoại, thiết bị, thời điểm, nhãn "Active now". Lấy: danh sách thiết bị biểu tượng theo loại, nhãn "Thiết bị này", thời điểm. |

Ảnh Dribbble khác: `dribbble-grid-*.png` (kết quả tìm, đã xem chỉ để chọn) và `dribbble-shot-5-tokens.png` (ví tiền mã hoá, mở nhưng không dùng). `dribbble-grid-account.png` là trang tìm "account settings profile" không có shot nào, nên không có mẫu cho chủ đề này từ đó. Behance và Land-book không mở lần này. Mobbin: mở được trang công khai `mobbin.com/explore/web/screens?q=account settings` (ảnh `mobbin-explore-account-public.png`), chỉ có ba ảnh bìa nhỏ "Account Page / Admin Dashboard / Admin UI", không đủ rõ để lấy mẫu; tìm "api tokens" bị chuyển sang trang đăng nhập. Chưa đăng nhập Mobbin nên không có mẫu thật từ đó; ba màn mới lấy mẫu từ Dribbble đã nhìn (shot-2 cho công tắc thông báo, shot-6 cho danh sách dòng có nút ở phải) và từ chính màn Tài khoản đã làm.

## Việc người dùng làm ở đây, rồi xét cái đang có

- Tài khoản và bảo mật: 1 Đổi mật khẩu. 2 Xem có thiết bị lạ nào đang đăng nhập, đăng xuất nó. 3 Xem mình đang đăng nhập bằng tên nào. Trang cũ có ô đọc-chỉ dài, câu "hãy nhờ quản trị viên", và liệt kê 100 thiết bị giống nhau. Giữ: đổi mật khẩu, đăng xuất từng thiết bị, đăng xuất thiết bị khác, liên kết tài khoản (chỉ hiện khi quản trị bật nhà cung cấp). Bỏ: đoạn mô tả đầu trang, câu nhắc nhờ quản trị, lời chú cuối danh sách. Chuyển: danh sách chỉ 4 thiết bị đầu, phần còn lại nằm sau "Xem thêm n thiết bị"; nút "Đăng xuất thiết bị khác" lên đầu khối.
- Tuỳ chọn: 1 Đổi sáng/tối. 2 Đổi gọn/thoáng. 3 Đổi ngôn ngữ. Bỏ đoạn mô tả. Ba nhóm radio chữ thành ba nhóm tấm có hình xem trước, mỗi nhóm một biểu tượng màu.
- Thông báo trình duyệt: 1 Bật thông báo trên máy này. 2 Gửi thử. 3 Tạm dừng hoặc gỡ một máy. Khối của plugin có nút bo tròn riêng, đoạn mô tả, ô nhập tên máy và tên mặc định có "·"; trang vẽ lại danh sách, giữ các bước của plugin (xin quyền ngay lúc bấm, hạn 20 giây, quy tắc iOS).
- Thông báo: 1 Với mỗi loại thông báo, chọn nhận ở đâu (trong ứng dụng, trình duyệt, email). 2 Biết email gửi tới đâu. 3 Sang màn trình duyệt để bật máy này. Bỏ: khối "Thông báo đẩy" của plugin (đã có màn Thông báo trình duyệt, chỉ để một nơi), đoạn mô tả, ba câu chú thích cuối bảng. Chuyển: bảng ma trận thành từng dòng, công tắc có nhãn chữ bên cạnh (điện thoại không phải kéo ngang). Khi chưa có loại thông báo nào: một dòng và liên kết sang màn trình duyệt.
- Agent: 1 Chọn agent cho cuộc trò chuyện mới. 2 Chọn mức suy luận. 3 Chỉ khi có: xem máy mình đã thêm, và lượt dùng 30 ngày. Giữ: bộ chọn agent mặc định của plugin (`DefaultAgentPreference`, xuất sẵn), mức suy luận. Bỏ: bốn khung có tiêu đề và mô tả dài. Máy của tôi và lượt dùng ẩn hẳn khi không có gì để xem, thay vì hiện khung rỗng.
- API key: 1 Cấp key cho một công cụ (tên, hết hạn, quyền). 2 Xem key nào cần để mắt (sắp hết hạn, đã hết hạn, lâu không dùng) và thu hồi. 3 Cấp lại key. 4 Xem một key làm được gì. Bỏ: đoạn mô tả, bảng cột rỗng, các hộp cảnh báo vàng đứng dưới bảng (đưa thành chữ màu trong chính dòng), ô chọn hết hạn dạng dải nút. Giữ: bộ chọn quyền (`KeyPermissionEditor` của plugin phân quyền, xuất sẵn), hết hạn, mẫu "Chỉ xem", chọn tất cả/bỏ chọn, xác nhận khi áp mẫu có quyền nguy hiểm, cấp lại, thu hồi, sao chép khóa một lần, "Giống tôi" (chỉ hiện khi quản trị cho phép).

## Đã làm, màn nào, lấy từ đâu

- Tuỳ chọn (`client/pages/me/appearance.tsx`): dribbble-shot-4. Mỗi chế độ màu là tấm có nửa sáng/nửa tối cho "Theo hệ thống", gọn/thoáng vẽ các dòng sát hay thưa, ngôn ngữ là tấm có mã EN, VI, 中. Ô chọn là radio gốc nằm trong nhãn (bàn phím và đọc màn hình dùng được), vùng bấm cả tấm.
- Tài khoản và bảo mật (`client/pages/me/security.tsx`, thay trang plugin ở `ACCOUNT_SECURITY_ROUTE_ID` trong `client/route-overrides.ts`, gọi cùng các yêu cầu Better Auth): dribbble-shot-1, 3, 6. Hộp thoại đổi mật khẩu dùng khung `FormDialog`/`OverlayFooter` chung của app (Ctrl+Enter, hỏi trước khi bỏ).
- Thông báo trình duyệt (`client/pages/me/push-devices.tsx`): dựng lại danh sách bằng `browser.js` của plugin (`registerWorker`, `rememberDevice`, `unsubscribeDevice`) và `/api/webPush`. Một dòng một máy: biểu tượng, tên (bỏ "·" ở tên cũ khi hiện), nhãn "Trình duyệt này", "Đang nhận"/"Tạm dừng" bằng chữ màu, ba nút Gửi thử, Tạm dừng, Gỡ bỏ. Lý do không chặn được nút bật hiện thành một dải vàng ngay trên danh sách. Mẫu: shot-6 (danh sách thiết bị).
- Thông báo (`client/pages/me/notifications.tsx`, thay trang plugin ở `NOTIFICATION_ROUTE_IDS.preferences`, dùng `notificationSettingsApi` xuất sẵn): shot-2. Nhóm theo danh mục, mỗi loại một dòng, các công tắc kèm tên kênh; kênh bắt buộc là ổ khoá. Không còn khối trình duyệt.
- Agent (`client/pages/me/agent.tsx`, thay trang `agentPreferences`): một khung "Khi tôi trò chuyện" hai cột (agent mặc định, mức suy luận); máy và lượt dùng chỉ hiện khi có.
- API key (`client/pages/me/api-keys/{list,create,detail,shared,rotated-dialog}.tsx`, thay ba trang `apiKeysPersonal`, `…Create`, `…Detail`, gọi cùng `/api/apiKeys`): shot-6. Danh sách là các dòng, key cần chú ý lên đầu; trang tạo hai khung (tên, hết hạn, ghi chú; rồi quyền); sau khi tạo hiện khóa một lần với nút Sao chép và lệnh thử; cấp lại hiện khóa mới trong hộp thoại; thu hồi hỏi trước bằng `ConfirmDialog`.
- Trang chủ `/me` (chuyển sang trang đầu): giữ nguyên, không có gì để vẽ. Menu trái (xem `.agents/rules/shell.md`): dòng phụ của thẻ người dùng đổi từ "Cài đặt cá nhân" (lặp tiêu đề ngay trên) thành email, và "Thông báo trình duyệt" xếp ngay sau "Thông báo" (order 420) thay vì ở giữa.
- Từ ngữ mới ở `client/locales/personal/{vi-VN,en-US,zh-CN}.ts`, gộp dưới khoá `personal`.

## Chưa làm (nói thật)

- Bộ chọn quyền trong trang tạo và chi tiết là của plugin phân quyền, giữ nguyên: nó có đoạn "Khoá mở được trong Cài đặt hệ thống: ..." dài và các tên mục kỹ thuật (legacyFoundation...). Trang không sửa được chữ này mà không sửa plugin.
- Chọn bản ghi cụ thể cho một khóa (`RecordPicker` của plugin API key) không có trong trang tạo: plugin này không xuất nó, và hiện `objectSources` của app trống nên chưa có nghiệp vụ nào cần. Khi một nghiệp vụ khai báo nguồn bản ghi, trang tạo phải thêm bộ chọn đó (ghi ở `.agents/rules/technical-screens.md`).
- Mobbin: không có mẫu thật vì cần đăng nhập (xem trên).
- Chưa chụp được thông báo theo từng loại với dữ liệu thật: app chưa đăng ký loại thông báo nào (`notifications/kinds` trống), bảng được thử bằng dữ liệu giả trong test chứ không có ảnh.
- Biến thể sidebar đóng: xem báo cáo (chụp bằng nút thu gọn trong trang).

## Đối chiếu quy tắc

- Không "·": đã bỏ ở danh sách thiết bị ("Chrome · Linux" thành "Chrome Linux"); `appearance.tsx`, `security.tsx` không dùng. Màn Thông báo trình duyệt đã vẽ lại, không còn "·" của khối plugin; tên máy lưu từ trước có " · " được đổi thành khoảng trắng khi hiện.
- Thẻ không viền một cạnh: đạt (viền đủ bốn cạnh).
- Không nút viên thuốc: nút và tấm chọn vuông bo nhẹ; đạt cho Thông báo, Agent, API key và Thông báo trình duyệt (đều vẽ lại). Ngoại lệ: các nút trong bộ chọn quyền của plugin phân quyền.
- Nhãn không chấm: nhãn "Thiết bị này" là chữ có màu, không chấm.
- Chạm: nút trong trang đã sửa cao 44 px ở màn cảm ứng (`pointer-coarse:min-h-11`); đã chụp 390 chưa thử cảm ứng thật.
- Chữ không gãy/tràn: đã sửa tiêu đề "Thiết bị đang đăng nhập" bị gãy ở 390 (nút xuống hàng riêng).

## Ảnh trước và sau của sáu màn còn lại

Trong `storage/ui-workflow/vong-2-ca-nhan/truoc-sau/`: `truoc-c-*` (Agent, Thông báo, Thông báo trình duyệt, API key, trang tạo khoá) và `sau-c-*` (cùng màn ở 1536 và 390, thêm `sau-c-keys-1536-dong.png` với thanh bên đã đóng bằng nút thu gọn trong trang, và các ảnh luồng khoá: `sau-c-key-da-tao`, `-danh-sach`, `-chi-tiet`, `-cap-lai`, `-thu-hoi`).
