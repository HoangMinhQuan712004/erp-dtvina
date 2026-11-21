# @erp2/app-plugin-jobs-redis

Việc nền dùng chung qua Redis cho app ERP.

## Plugin này để làm gì

Xuất và nhập Excel, quét duyệt quá hạn, quét phân việc, gửi thông báo và các lịch định kỳ đều là việc nền. Mặc định mỗi việc chỉ nằm trong bộ nhớ của tiến trình server đã nhận nó: tiến trình chết là mất việc, và khi chạy từ 2 tiến trình trở lên thì một lịch định kỳ có thể chạy trùng ở mỗi tiến trình.

Plugin này đưa việc nền lên Redis (BullMQ 6): mọi tiến trình lấy việc từ cùng một hàng, mỗi việc chỉ một tiến trình chạy, tiến trình chết thì tiến trình khác chạy lại, mỗi kỳ của lịch chỉ bắn một lần. Plugin còn có một service xem tình trạng (inspector) để làm trang quản trị: hàng chờ, worker, lịch, việc hỏng và nút chạy lại việc hỏng.

Plugin gắn adapter `redis` vào jobs service của app. Code nghiệp vụ không đổi; cấu hình quyết định chạy trong bộ nhớ hay trên Redis.

Mã nguồn dựa trên phần Redis mã nguồn mở mà `@nocobase/jobs` từng có trước commit `a0b45681ee` của nocobase/nocobase (2026-10-29); mỗi file dẫn xuất ghi rõ nguồn. Đã chỉnh cho khớp hợp đồng `JobsImplementation`, `JobBackend` và `ScheduleBackend` đang cài. Không dùng bản thương mại `@nocobase/app-plugin-jobs-redis`.

## Phần công khai

- `./server`: plugin Server (default), `JobsRedisProvider`, `jobsRedisInspectorToken` cùng các kiểu của nó, `createRedisJobsImplementation()` và các kiểu factory BullMQ mà test dùng.
- `./config`: `RedisJobsAdapterConfig`, `JobsRedisConnectionOptions`, `JobsRetentionPolicy`, `RedisJobsWorkerOptions`, `ResolvedRedisJobsConfig` và hàm thuần `resolveRedisJobsConfig()`.

## Cấu hình

Plugin không có mục cấu hình riêng; nó đọc các mục `jobs.backends.<name>` có `adapter: redis`. Ngoài các option chung `namespace`, `concurrency` và `attempts`:

| Option                                                                    | Ý nghĩa                                                                                                                                                              |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `connection`                                                              | Option của ioredis, hoặc `url` (`redis://`, `rediss://`) được tách thành các option đó. Bắt buộc.                                                                    |
| `removeOnComplete` / `removeOnFail`                                       | Giữ lịch sử của BullMQ: `true`, `false`, một số lượng, hoặc `{ count, age }` (giây). Mặc định `{ count: 1000 }` và `{ age: 604800 }`; áp cho cả việc và lần bắn lịch. |
| `worker.lockDuration`, `worker.stalledInterval`, `worker.maxStalledCount` | Thời gian của worker BullMQ; đặt ngắn hơn thì việc của tiến trình chết được nhận lại sớm hơn.                                                                        |

Đổi cách giữ lịch sử hoặc `attempts` thì lần khởi động sau sẽ ghi lại các luật lịch đã lưu, vì executor so sánh chúng.

## Key trên Redis

Key của BullMQ nằm dưới `<namespace>:<queue>:…`. Plugin thêm hai hash cùng prefix, đoạn giữa có dấu cách để không trùng với scope nào: `<namespace>:erp2 jobs-redis:queues` (các hàng mà tiến trình nào đó đã mở) và `<namespace>:erp2 jobs-redis:last-run:<scope>` (kết quả lần chạy gần nhất của mỗi luật lịch).

## Kiểm tra

```bash
pnpm --filter @erp2/app-plugin-jobs-redis lint
pnpm --filter @erp2/app-plugin-jobs-redis typecheck
pnpm --filter @erp2/app-plugin-jobs-redis test
pnpm --filter @erp2/app-plugin-jobs-redis test:integration   # cần Redis ở REDIS_HOST/REDIS_PORT
pnpm --filter @erp2/app-plugin-jobs-redis build
```

Test tích hợp dùng namespace bắt đầu bằng `erp2-jobs-redis-test-` và chỉ xoá key của chính nó.
