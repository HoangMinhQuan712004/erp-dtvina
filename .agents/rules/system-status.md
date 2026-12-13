# Tình trạng hệ thống (`/settings/system-status`)

Bản 2 (biểu đồ tám dòng, thiết kế `docs/design/tinh-trang-2.md`) thay phần "Trang" bên dưới; xem mục "Bản 2" ở cuối. Sáu phép kiểm, việc 10 phút và cảnh báo giữ nguyên, thêm bốn phép.

Một trang cho người không rành kỹ thuật biết hệ thống có đang chạy không (thiết kế: `docs/design/cai-dat-gon.md`, mục 5).

## Sáu phép kiểm

Mỗi phép trả `{ level: ok | warn | down, code, params }`. Câu chữ nằm ở khoá dịch `systemStatus.details.<check>.<code>`, không bao giờ là thông báo lỗi thô, mật khẩu, chuỗi kết nối hay tên bucket.

- `backup`: tốt nếu có bản trong 36 giờ; "Cần xem" nếu chưa chép ra ngoài máy; "Hỏng" nếu cũ hơn 36 giờ hoặc lần chạy cuối lỗi.
- `email`: "Hỏng" chỉ khi có từ 3 thư trong 24 giờ và tất cả lỗi; "Cần xem" nếu chưa cấu hình hoặc có thư lỗi.
- `jobs`: "Hỏng" nếu Redis không tới được hoặc không có worker; "Cần xem" nếu có việc lỗi trong 24 giờ.
- `storage`: ghi, đọc, xoá một tệp thử; hỏng nếu bước nào lỗi.
- `ai`: "Cần xem" nếu chưa có runner; "Hỏng" nếu mọi runner im hơn 10 phút.
- `disk`: còn trống trên 15% là tốt; 5 đến 15% là "Cần xem"; dưới 5% là "Hỏng".

Mỗi phép có giới hạn 3 giây (`CHECK_TIMEOUT_MS`). Phép ném lỗi hoặc quá giờ thành `down/unreachable` (storage, jobs) hoặc `warn/checkFailed`; một phép hỏng không làm hỏng trang.

## Mã

- `server/system-status/checks.ts`: hàm thuần quyết định mức.
- `server/system-status/sources.ts`: đọc dữ liệu thật (`createChecks`).
- `server/system-status/service.ts`: `SystemStatusService`; `read({refresh})` nhớ kết quả 30 giây (`refresh=true` cách nhau tối thiểu 3 giây); `tick()` do job 10 phút gọi.
- `server/system-status/notify.ts`: thông báo vào Hộp thư.
- `server/providers/system-status.ts`: đăng ký service, handler outbox `systemStatus`, lịch `erp2.system-status` mỗi 10 phút trên hệ thống jobs sẵn có.
- `server/routes/system-status.ts`: `GET /api/systemStatus`, quyền `settings:jobs.backend` đọc (dùng chung với Việc nền, không cấp quyền mới).
- Bảng: migration `202612121000_system_status.ts` tạo `systemStatusChecks` (một dòng mỗi phép) và `systemBackupRuns` (dòng `latest` do script ghi).
- Client: `client/pages/settings/system-status/`, hook `useSystemStatusSummary(enabled)` trong `client/hooks/use-system-status.ts` trả `{ level, problems }` cho trang /settings dùng sau.

## Cảnh báo

Một phép "Hỏng" 2 lần liên tiếp (`DOWN_RUNS_TO_ALERT`) thì báo một lần cho quản trị hệ thống (`administratorRecipients`); khi hết hỏng báo một lần "đã hết". Thông báo ghi vào outbox cùng giao dịch với việc đổi trạng thái (`NoticeOutbox.write(tx, 'systemStatus', ...)`), khoá chống trùng `system-status:<check>:<event>:<version>:<userId>`. Nhiều tiến trình an toàn nhờ so sánh `version` (compare-and-set) cộng khoảng cách tối thiểu 5 phút (`MIN_GAP_MS`) và bắt xung đột khoá chính. Kiểu thông báo `erp2.systemStatus.down` / `.recovered` thuộc nhóm `system` của System settings › Thông báo. Đường thông báo là của app (`ScenarioSpec` + `gate` + `send`), không phải `notify()` của plugin, theo thông lệ các module khác.

## Script sao lưu

`scripts/deploy/backup-lib.sh` có `record_backup OK BYTES OFFSITE`, ghi dòng `latest` của bảng vật lý `system_backup_runs` (cột `finished_at`, `size_bytes`, `ok`, `offsite`) bằng psql trong container db. Thiếu bảng thì bỏ qua im lặng; ghi lỗi không bao giờ làm hỏng bản sao lưu. Đổi tên cột trong migration thì phải sửa script.

## Trang

Dòng hỏng xếp trước. Nút "Kiểm lại" gọi `?refresh=true`. Mỗi dòng có nút tới màn xử lý (email: lịch sử nếu có thư lỗi, không thì kênh; jobs: Việc nền; storage: Lưu trữ tệp; ai: Runner); sao lưu và ổ đĩa không có màn nên không có nút. Bảy màn kỹ thuật (Việc nền, Tác vụ định kỳ, Lưu trữ tệp, Xác thực, API key, Cơ sở dữ liệu, Plugin) là các tab của dải trang chung `system` (`client/lib/page-tabs.ts`) cùng với Tình trạng; không còn khối "Dành cho người kỹ thuật". Dải hiện trên cả tám màn, người xem chỉ thấy tab mình được mở. Nút ở "chỗ cần xem" trỏ tới tab xử lý (Việc nền, Lưu trữ tệp) khi người xem được mở nó. Không dùng dấu "·".

Trang chưa được xếp vào `settings-arrangement` (phiên khác phụ trách); xếp xong thì thêm vào đó.

## Kiểm thử

`tests/server/system-status.test.ts` (mức từng phép, 401/403, cảnh báo sau 2 lần và chỉ một lần, báo lại khi hồi phục, hai tiến trình không báo đôi), `tests/database/system-status-migration.test.ts`, `tests/client/system-status-page.test.tsx`.

## Năm màn kỹ thuật

Các màn Xác thực, API key, Tác vụ định kỳ, Việc nền, Lưu trữ tệp đã làm lại (`technical-screens.md`). Sau mỗi lần nâng plugin chạy danh sách kiểm ở đó (test hợp đồng `tests/server/technical-contracts.test.ts`). Hai màn đọc lại `GET /api/systemStatus`: Xác thực (kiểm email) và Lưu trữ tệp (kiểm kho, ổ đĩa); đổi mã hay thang của hai phép này thì sửa `auth-model.ts` và `storage-model.ts`.

## Bản 2: biểu đồ (docs/design/tinh-trang-2.md, dựng 2026-12-12)

- **Mười phép kiểm** (`CHECK_KEYS`): sáu phép cũ cộng `ram`, `cpu`, `database`, `errors`. Ngưỡng nằm trong `server/system-status/checks.ts` (hàm thuần, có hằng số), đúng bảng mục 2 của tài liệu: RAM trên 85% / 95% suốt 15 phút, CPU trung bình 1 giờ trên 80% / 95%, kết nối CSDL trên 80% (không kết nối được là Hỏng), lỗi 5xx có trong 24 giờ / từ 10 trong 10 phút. "Suốt bao lâu" đọc từ các dòng của việc 5 phút; dưới 3 số đo thì chưa kết luận (Tốt).
- **Tám dòng của trang** (hai nhóm Máy chủ và Ứng dụng) (`client/pages/settings/system-status/rows.ts`) ghép với phép kiểm: disk, ram, cpu, database, errors, jobs, backup, email. `storage` và `ai` không có dòng nhưng vẫn tính vào câu kết luận và hiện ở danh sách "cần xem".
- **Bảng `systemStatusSamples`** (migration `202612121300`): khoá `(series, sampledAt)`, `value`. Việc `system-status-samples` (5 phút, lịch `erp2.system-status`, chạy một nơi) ghi một số đo mỗi dòng (`SampleRecorder`, `recorder.ts`); số đo của một lát 5 phút đóng ở cuối lát (`sampledAt` = cuối lát). Số không đọc được thì bỏ trống (khoảng trống trên biểu đồ), không ghi 0. Khoá chính làm hai tiến trình ghi cùng một lát là không đổi gì. Mỗi giờ (lát đầu giờ) `SampleStore.compact` gộp dòng cũ hơn 7 ngày thành mỗi giờ một dòng (trung bình với số đo mức, cộng với số đếm) và xoá dòng cũ hơn 90 ngày; chạy lại không đổi gì. Dòng `backup` không bao giờ gộp (mỗi đêm một dòng, -1 là lần lỗi). Đổi tên series thì sửa `series.ts` và `rows.ts` cùng lúc.
- **Đếm lỗi 5xx**: middleware `serverErrorCountMiddleware` (đăng ký đầu tiên trong `server/app.ts`) tăng bộ đếm theo phút trong Redis của backend `jobs` mặc định (`<namespace>:system-status:errors:<phút>`, giữ 2 giờ), cộng dồn từ mọi tiến trình; không có Redis thì mỗi tiến trình đếm riêng. Redis lỗi thì mất số đếm chứ không làm chậm hay hỏng phản hồi. Gói `ioredis` được khai ở `dependencies` của app vì mã server của app dùng thẳng.
- **API** `GET /api/systemStatus/series?range=24h|7d|30d|90d` (mặc định 7d; cùng quyền `settings:jobs.backend` đọc): `{ range, from, to, stepMs, series, episodes }`, mỗi dòng tối đa 200 điểm `[đầu khoảng (ms), số]` (bước 10 phút / 1 giờ / 4 giờ / 12 giờ), khoảng trống không có điểm; `episodes` là các lần Cần xem hoặc Hỏng tính từng điểm (`pointLevel`). Kết quả nhớ 20 giây trong tiến trình. `GET /api/systemStatus` thêm `since` (từ lúc mức hiện tại, đọc từ bảng `systemStatusChecks`, chỉ khi việc 10 phút đã thấy).
- **Canh app từ bên ngoài**: không nằm trong app (chủ chốt 2026-12-12). Dịch vụ trên mạng (UptimeRobot) canh địa chỉ app và báo cho chủ; app không đọc Uptime Kuma hay dịch vụ nào, trang không có dòng "App mở được" lẫn nhóm "Từ bên ngoài". Số đo cũ của dòng `uptime` còn trong `systemStatusSamples` (nếu có) không ai đọc, tự hết sau 90 ngày theo giữ số liệu.
- **Trang**: khung chung `SettingsModulePage` ở chế độ `bare` (không khối đầu trang); câu kết luận ở đầu hàng công cụ, bộ chọn khoảng (nhớ theo người xem trong `localStorage`) và nút Kiểm lại bên phải; danh sách chỗ cần xem (lý do, từ lúc nào, nút tới màn xử lý); khung tám dòng chung trục thời gian. Đường dọc theo con trỏ ghi thẳng vào `style` của phần tử, các dòng chỉ vẽ lại số khi con trỏ sang lát khác; biểu đồ `memo`. Chạm giữ 350 ms thì rê bằng ngón tay (và chặn cuộn), nhấc tay không mở dòng. Bấm dòng mở `FormDrawer` (`detail.tsx`). Ở 390 mỗi dòng hai tầng, trục thời gian ghi mọi mốc nhưng chỉ vừa chỗ cho đủ dùng. Màu chỉ qua token (`tone-green/amber/rose`, `chart-1`). Vòng 3 (2026-12-12): mỗi chỗ cần xem có một dòng "Nên làm" (khoá `systemStatus.advice.*`); bên phải khung tám dòng là cột "Sự kiện gần đây" (`events.ts`, các đoạn cần xem hoặc hỏng trong khoảng đang chọn, mới nhất trước, tối đa 6); không có hàng ô số và không có dòng mô tả (nguyên tắc 15-16 trong `docs/design/vong-3-day-dan.md`).
- **Cảnh báo Hộp thư**: mười phép; RAM, CPU, Dung lượng CSDL (không kết nối được) và Lỗi máy chủ dùng chung cách cũ (Hỏng hai lần liền thì báo). Lời báo ở `systemStatus.alerts.*`.
- **Kiểm thử**: `tests/server/system-status-series.test.ts` (ngưỡng từng dòng, đọc `/proc`, gộp 5 phút thành 1 giờ, 401/403/200 và số điểm, đếm lỗi hai tiến trình kể cả Redis thật khi có), `tests/database/system-status-samples-migration.test.ts`, `tests/client/system-status-page.test.tsx`, `tests/client/system-status-rows.test.ts`.

## Khoảng thời gian và trục (2026-12-12)

- Khoảng mặc định là khoảng nhỏ nhất chứa số liệu (`rangeCovering(firstAt)`: 24 giờ, 7, 30, 90 ngày); lựa chọn của người xem (`localStorage`) luôn thắng. Lần đọc đầu hỏi 24 giờ, khi `firstAt` về thì trang chuyển sang khoảng chứa dữ liệu.
- Trục bắt đầu ở số đo đầu tiên (`spanOf`, không ngắn hơn 3 giờ), vạch theo độ dài trục (`axisTicks(from, to)`: 1, 2, 4 giờ hoặc 1, 5, 15 ngày). Cột đếm rộng tối đa `MAX_BAR`, không kéo thành cột khổng lồ khi ít dữ liệu.
- Câu đầu trang chỉ nói "n chỗ cần xem" (hoặc mọi thứ chạy tốt); lý do nằm ở danh sách bên dưới. Trang không khai `layout='form'`.

## Bản phác v3 (vòng 3, 2026-12-12): số liệu bên cạnh các dòng

Trang đọc thêm hai route cùng quyền `settings:jobs.backend` đọc: `GET /api/systemStatus/overview` (`server/system-status/overview.ts`) và `GET /api/systemStatus/errors`. Mỗi phần không đọc được thì bỏ trống, không bịa.

- `overview.figures`: thư đã gửi và lỗi 24 giờ, kích thước và số kết nối CSDL, việc xong và lỗi, và (v3) `ramUsedBytes`/`ramTotalBytes` (từ `/proc/meminfo`, hàm `parseMemoryBytes`) cùng `diskFreeBytes`/`diskTotalBytes` (`statfs` trên thư mục lưu tệp). Dòng RAM ghi "4,8 / 7,8 GB", dòng Đĩa ghi "Còn trống … GB".
- `overview.server.uptimeSeconds` là `process.uptime()` của tiến trình đang trả lời: máy dev khởi động lại mỗi lần sửa file server nên số này nhỏ; dưới một phút ghi "Vừa khởi động".
- `overview.alerts`: người nhận (quản trị hệ thống) và lần báo gần nhất, đọc từ cột `systemStatusChecks.lastAlertedAt` (migration `202612121700_system_status_last_alert`, chỉ được đặt, không bao giờ xoá).
- **Lỗi máy chủ theo chức năng**: bộ đếm lỗi lưu theo mẫu route (Redis, giữ 25 giờ, tối đa 200 route mỗi giờ). Người dùng không đọc mẫu route: `client/pages/settings/system-status/error-features.ts` (`featureKeyOf`, `topFeature`) đổi nó thành tên chức năng (`systemStatus.v3.features.*`, dạng "Kế toán › Báo cáo tài chính"). Câu của dòng nói chức năng lỗi nhiều nhất, cộng số của mọi route cùng chức năng, so với tổng "n yêu cầu lỗi" của dòng; ngăn "Xem các lỗi" ghi tên chức năng và, mờ hơn, mẫu route. Route mới thêm vào bảng luật ở `error-features.ts`; không khớp luật nào thì thành "Các yêu cầu chung của máy chủ".
- Kiểm thử: `tests/server/system-status-machine.test.ts`, `tests/client/system-status-error-features.test.ts`, `tests/database/system-status-migration.test.ts` (cả `202612121700`), `tests/server/system-status-overview.test.ts`.
