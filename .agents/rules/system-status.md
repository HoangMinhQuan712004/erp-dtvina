# Tình trạng hệ thống (`/settings/system-status`)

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

Dòng hỏng xếp trước. Nút "Kiểm lại" gọi `?refresh=true`. Mỗi dòng có nút tới màn xử lý (email: lịch sử nếu có thư lỗi, không thì kênh; jobs: Việc nền; storage: Lưu trữ tệp; ai: Runner); sao lưu và ổ đĩa không có màn nên không có nút. Khối "Dành cho người kỹ thuật" liệt kê bảy màn cũ, chỉ hiện màn người xem được mở. Không dùng dấu "·".

Trang chưa được xếp vào `settings-arrangement` (phiên khác phụ trách); xếp xong thì thêm vào đó.

## Kiểm thử

`tests/server/system-status.test.ts` (mức từng phép, 401/403, cảnh báo sau 2 lần và chỉ một lần, báo lại khi hồi phục, hai tiến trình không báo đôi), `tests/database/system-status-migration.test.ts`, `tests/client/system-status-page.test.tsx`.

## Năm màn kỹ thuật

Các màn Xác thực, API key, Tác vụ định kỳ, Việc nền, Lưu trữ tệp đã làm lại (`technical-screens.md`). Sau mỗi lần nâng plugin chạy danh sách kiểm ở đó (test hợp đồng `tests/server/technical-contracts.test.ts`). Hai màn đọc lại `GET /api/systemStatus`: Xác thực (kiểm email) và Lưu trữ tệp (kiểm kho, ổ đĩa); đổi mã hay thang của hai phép này thì sửa `auth-model.ts` và `storage-model.ts`.
