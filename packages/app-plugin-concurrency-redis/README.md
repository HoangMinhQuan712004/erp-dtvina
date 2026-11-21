# @erp2/app-plugin-concurrency-redis

Khoá đồng bộ dùng chung qua Redis cho app ERP.

## Plugin này để làm gì

Khoá đồng bộ bảo đảm một việc chỉ một nơi làm tại một thời điểm, ví dụ gọi một API bên ngoài, ghi một file, dựng lại một cache. Mặc định khoá nằm trong bộ nhớ của từng tiến trình server, nên khi app chạy từ 2 tiến trình trở lên, hai tiến trình có thể cùng "giữ khoá" một lúc. Plugin này đặt khoá trên Redis để mọi tiến trình cùng thấy một khoá; tiến trình giữ khoá mà chết thì khoá tự nhả sau một khoảng TTL.

Hiện app chưa có chỗ nào dùng khoá này: đánh số chứng từ và nhận việc đều khoá ngay trong database. Plugin là phần dự phòng cho chỗ sau này cần khoá giữa các tiến trình.

Plugin gắn adapter `redis` vào concurrency service gốc của `@nocobase/app-plugin-concurrency`. Code nghiệp vụ vẫn dùng `concurrencyServiceToken` như cũ; cấu hình quyết định dùng khoá cục bộ hay Redis.

## Cách hoạt động

- Một Redis đơn. Lấy khoá bằng `SET key token NX PX ttl`, trả khoá bằng Lua so token rồi xoá, gia hạn bằng Lua so token rồi `PEXPIRE` mỗi một phần ba TTL trong lúc giữ (cho cả Lock lẫn Executor).
- Thời hạn khoá mặc định 30 giây, tối thiểu 1 giây; tiến trình chết thì khoá tự nhả trong vòng một TTL.
- Chờ khoá, thử có ngân sách, huỷ, khoá cấp muộn và tắt app theo đúng hợp đồng gốc; người chờ trong cùng tiến trình xếp hàng theo thứ tự đến.
- Lỗi Redis làm lượt lấy khoá thất bại (`ConcurrentAcquireError`); không bao giờ coi là đang giữ khoá khi Redis chưa xác nhận.

Cấu hình, hành vi, các kiểu hỏng và cách chẩn đoán nằm trong [skill của plugin](skills/erp2-app-plugin-concurrency-redis/SKILL.md); thiết kế và lý do nằm ở `docs/design/redis-plugins.md` của app.

## Kiểm tra

Test cần một Redis tới được (`CONCURRENCY_REDIS_TEST_HOST` / `CONCURRENCY_REDIS_TEST_PORT`, mặc định 127.0.0.1:6379); test dùng namespace riêng và chỉ xoá key của chính nó. Ca khởi động lại Redis thật cần thêm `CONCURRENCY_REDIS_RESTART_CONTAINER` và `CONCURRENCY_REDIS_RESTART_PORT` trỏ tới một container dùng một lần.

```bash
pnpm --filter @erp2/app-plugin-concurrency-redis lint
pnpm --filter @erp2/app-plugin-concurrency-redis typecheck
pnpm --filter @erp2/app-plugin-concurrency-redis exec vitest run --maxWorkers=1
pnpm --filter @erp2/app-plugin-concurrency-redis build
```
