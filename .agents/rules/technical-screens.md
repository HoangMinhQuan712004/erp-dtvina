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
