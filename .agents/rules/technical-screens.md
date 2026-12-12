# Năm màn kỹ thuật của System settings

Xác thực, API key, Tác vụ định kỳ, Việc nền, Lưu trữ tệp: mở từ Tình trạng hệ thống (`system-status.md`). Thiết kế: `docs/design/lam-lai-ky-thuat.md`. Mỗi màn: một câu kết luận ở đầu (`technical/verdict.tsx`), bảng hoặc thẻ, chi tiết trong ngăn kéo tự quản (`technical/detail-sheet.tsx`, mục "Chi tiết kỹ thuật" gập sẵn). Không thêm nút hay luồng mà phần mềm không làm thật.

## Màn nào thay cái gì

| Màn            | Đường                            | Cách thay                                                      | Đọc từ                                                                                     |
| -------------- | -------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Xác thực       | `/settings/authentication`       | `routeComponentOverrides` (`AUTHENTICATION_SETTINGS_ROUTE_ID`) | `GET /api/authentication/settings`, `GET /api/systemStatus` (kiểm email)                   |
| API key        | `/settings/api-keys`             | override `@nocobase/app-plugin-api-keys:apiKeysSystem`         | `GET /api/systemApiKeys`, `POST /systemApiKeys/:identityId/{rotate,disable,enable,revoke}` |
| Tác vụ định kỳ | `/settings/automation/schedules` | override `@nocobase/app-plugin-scheduler:schedules`            | `GET /api/scheduler/schedules`, `/scheduler/occurrences`                                   |
| Lưu trữ tệp    | `/settings/file-storage`         | override `@nocobase/app-plugin-file:fileStorage`               | `GET /api/file/storage`, `POST` kiểm đĩa, `GET /api/systemStatus`                          |
| Việc nền       | `/settings/background-jobs`      | trang của app, sửa tại chỗ                                     | `/api/backgroundJobs/...`                                                                  |

Override khai ở `client/route-overrides.ts`, nối ở `client/runtime.ts`. Trang chi tiết, tạo mới, quy tắc và "key của thành viên" của API key vẫn là của plugin (cố ý không thay); ngăn kéo chỉ cho xoay, tắt, bật, thu hồi và có liên kết sang trang chi tiết của plugin.

## Ngoại lệ so với luật drawer

Các màn này tự quản ngăn kéo bằng query (`?key=`, `?task=`, `?disk=`, `?method=`), không dùng RouteDrawer con, vì trang gốc do plugin khai và không thêm được route con. Vẫn là ngăn kéo bên phải, Esc và nút đóng hoạt động.

## Luật nói thật

Mọi dòng lấy từ dữ liệu thật. Bộ gửi thư (Xác thực): cờ của plugin chỉ nói "đã ghi tên"; chỉ hiện "Có" khi kiểm email của Tình trạng hệ thống cũng không báo `notConfigured` hay `allFailed` (`auth-model.ts` `conditionsOf`). Lưu trữ tệp: nói đúng loại kho đang dùng (đĩa máy chủ hay kho riêng), dung lượng trống chỉ khi kho mặc định là đĩa máy chủ. Sai thì sửa ở nơi tính, không che ở trang.

## Danh sách kiểm sau mỗi lần nâng plugin

Chạy lần lượt (máy 8 GB):

1. `pnpm exec vitest run tests/server/technical-contracts.test.ts tests/client/technical-contracts.test.ts --maxWorkers=1`. Hỏng ở bốn endpoint: trường nào đổi tên hoặc mất, sửa `technical/*-model.ts` rồi sửa test.
2. Id route của bốn plugin còn đúng không (`client/route-overrides.ts`); id đổi thì override im lặng không còn ăn và người dùng thấy trang gốc của plugin.
3. Mở 5 màn ở 1440 và 390: có câu kết luận, bảng, ngăn kéo; thử xoay/tắt/bật rồi thu hồi một key thử, tạm dừng rồi bật lại một tác vụ, bấm "Kiểm tra" một kho.
4. `tests/client/page-permission-titles.test.ts` và `tests/client/app-locale-coverage.test.ts` (không để khoá `technical.*` thiếu en/vi/zh).
5. Plugin thêm phương thức đăng nhập mới: thêm đường hướng dẫn vào `GUIDE_PATHS` (`auth-model.ts`) nếu có trang.

Trang Việc nền: việc hỏng thử chỉ tạo trong không gian tên test hoặc dev rồi dọn; không thử trên dữ liệu thật.

## Dải tab Tình trạng hệ thống và các quy tắc chủ (2026-12-12)

Bảy màn kỹ thuật là tab của dải `system` (`client/lib/page-tabs.ts`, `headless`): không có khối tiêu đề, câu mô tả hay đoạn giải thích riêng. Nhãn trạng thái ở các màn này dùng `StatusBadge dot={false}` (không chấm). Dòng phụ dưới tên chỉ giữ khi mang thông tin riêng của dòng. Màn Plugin là trang của plugin Foundation, bọc trong `client/pages/settings/technical/plugins.tsx` (không chép): ẩn đầu trang, nút lọc vuông, vạch cột bằng biến thể Tailwind; sau khi nâng phiên bản plugin phải mở lại màn này xem các biến thể còn khớp.

## Vòng 2 (2026-12-12): một khung cho cả tám màn

- Một câu kết luận là `StatusLine` (`technical/status-line.tsx`): một hàng nền nhạt, biểu tượng và chữ của mức, tối đa một dòng chi tiết và nút bên phải. Không dựng khối kết luận lớn, không ba thẻ số. `Verdict` cũ (`technical/verdict.tsx`) chỉ còn màn AI dùng; màn kỹ thuật không import nó.
- Trang không khai `layout='form'`: nội dung chạy sát lề trái của dải tab (khung 70rem căn giữa làm lệch ~35 px ở 1536).
- Ngăn kéo chi tiết là `DetailSheet` (`technical/detail-sheet.tsx`), dựng trên `FormDrawer`: đầu có tên và nhãn trạng thái, thân cuộn, chân có "Đóng" cùng nút hành động của bản ghi. Nút xoay, tạm dừng, thu hồi nằm ở chân, không rải trong thân. `Facts` có nhãn bên trái không xuống dòng.
- Người dùng không đọc địa chỉ Redis, khoá cấu hình, tên biến môi trường, đường dẫn tệp hay câu giải thích dài. Cái đó là của người cài đặt, nằm ở tài liệu triển khai. Mỗi màn đã bỏ khối "Chi tiết kỹ thuật"; nếu cần chỉ một dòng nói việc phải làm.
- Hai chế độ xem trong một màn (hàng đợi/lịch/người làm, tác vụ/lần chạy) dùng `SegmentedButtons` vuông, không dựng dải tab thứ hai dưới dải tab của module.
- Chip loại ("Theo giờ"...) chỉ hiện khi danh sách có lẫn nhiều loại; một loại duy nhất thì chip chỉ lặp lại.
- Màn Lưu trữ tệp: bảng một dòng mỗi nơi lưu (biểu tượng theo loại: máy chủ, đám mây riêng, khác), cột Trạng thái, Đang lưu, Kiểm tra lần cuối, Dùng cho; không có dải xanh hay thẻ số.
- Màn Xác thực: bảng phương thức có biểu tượng và màu riêng mỗi loại (`METHOD_LOOK`), hai cột Mật khẩu và đăng ký / Phiên đăng nhập bằng `Facts`; không có câu "Trang này chỉ để xem" và không có khối khoá cấu hình.

## Cài đặt cá nhân /me (2026-12-12, docs/design/vong-2-ca-nhan.md)

Sáu màn của `/me` là route override (`client/route-overrides.ts`), cùng đường dẫn và quyền với trang plugin, đọc đúng các API của plugin; không sửa plugin.

| Màn                                | Route id bị thay                                                      | Tệp                                 | Dùng lại của plugin                                                                                        |
| ---------------------------------- | --------------------------------------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Tài khoản và bảo mật               | `ACCOUNT_SECURITY_ROUTE_ID` (authentication)                          | `client/pages/me/security.tsx`      | Better Auth client của `useAuthentication`                                                                 |
| Thông báo                          | `NOTIFICATION_ROUTE_IDS.preferences`                                  | `client/pages/me/notifications.tsx` | `notificationSettingsApi`                                                                                  |
| Agent                              | `@nocobase/app-plugin-agents:agentPreferences`                        | `client/pages/me/agent.tsx`         | `DefaultAgentPreference`, `useAgentsApi`, `PREFERRED_EFFORTS`                                              |
| API key (danh sách, tạo, chi tiết) | `@nocobase/app-plugin-api-keys:apiKeysPersonal`, `…Create`, `…Detail` | `client/pages/me/api-keys/*.tsx`    | `loadKeyPermissionEditor` (`@nocobase/app-plugin-authorization/client/settings`), các route `/api/apiKeys` |
| Thông báo trình duyệt              | không phải override (trang của app ở `client/pages/me/routes.ts`)     | `client/pages/me/push-devices.tsx`  | `browser.js` của plugin web-push và `/api/webPush`                                                         |

- Bản vẽ lại của web-push mang theo các bước của khối plugin đã vá: xin quyền ngay trong lúc bấm (iOS), hạn 20 giây cho `pushManager.subscribe()`, luật iOS phải thêm vào Màn hình chính. Sau khi nâng web-push, đọc lại `components/preferences.js` của plugin và so với hàm `subscribe` trong trang.
- Danh sách API key là route cha của hai trang con: khi có `useOutlet()` thì danh sách chỉ trả `<Outlet>` (trang tạo/chi tiết thay chỗ danh sách, đúng cách shell hiện `child-page`). Trang tạo gọi `outlet.reload` khi đóng.
- Chưa có bộ chọn bản ghi cho khóa (`RecordPicker` không xuất). Khi `grantable.objectSources` có phần tử, phải thêm.
- Một màn có phần chỉ-hiện-khi-có (Agent: máy của tôi, lượt dùng 30 ngày) thì ẩn hẳn khi trống, không vẽ khung rỗng.
- Ba loại hộp hỏi dùng chung của app (`ConfirmDialog` ở `#components/overlay`): thu hồi, cấp lại, gỡ máy; hộp hiện khóa một lần là `ConfirmDialog` `informational`.

- Tạo khoá API (`/me/api-keys/create`) mở ra với 0 quyền được chọn; "Chọn tất cả" (không gồm hành động rủi ro) và "Chỉ xem" là một bấm. Ba nút đó dùng cỡ mặc định, không `size='sm'` (28 px cao với góc 8 px trông như viên thuốc).
- Ba route `legacyFoundation`, `legacyCapabilities`, `legacyCapabilityDetail` của plugin foundation chỉ chuyển hướng về Plugin; `client/pages/settings/permission-catalog.ts` bỏ chúng khỏi danh mục để bộ chọn quyền không liệt kê theo tên route. Câu "Khoá mở được trong Cài đặt hệ thống: …" được rút thành một câu ngắn bằng `overrides` của `@nocobase/app-plugin-authorization` (`settings.keyPermissions.settingsVisible`).
