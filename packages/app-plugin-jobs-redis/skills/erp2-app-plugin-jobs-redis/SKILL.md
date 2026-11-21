---
name: erp2-app-plugin-jobs-redis
description: Việc nền dùng chung qua Redis: xuất/nhập Excel, quét duyệt quá hạn, gửi thông báo và các lịch chạy định kỳ được chia cho mọi tiến trình server; tiến trình chết thì việc được tiến trình khác chạy lại, lịch định kỳ không chạy trùng. Chỉ cần khi app chạy từ 2 tiến trình trở lên. Use when configuring `jobs.backends.<name>.adapter: redis` (BullMQ), reading queue, worker, schedule and failed-job state through the inspector, retrying failed jobs, or diagnosing Redis jobs. Not for @nocobase/queue channels, realtime or concurrency locks.
---

# Việc nền chạy trên Redis

## Plugin này để làm gì

App có nhiều việc chạy nền: xuất và nhập Excel, quét duyệt quá hạn, quét phân việc, đẩy nhật ký từ outbox, gửi thông báo, các lịch định kỳ. Mặc định (`adapter: memory`) mỗi việc chỉ nằm trong bộ nhớ của tiến trình đã nhận nó. Khi app chỉ có một tiến trình thì vậy là đủ. Khi chạy từ 2 tiến trình trở lên thì có ba vấn đề:

- tiến trình chết đột ngột thì việc đang chờ hoặc đang chạy của nó mất theo;
- mỗi tiến trình tự bắn lịch định kỳ của mình, nên một lịch có thể chạy trùng nhiều lần;
- không có chỗ nào nhìn chung được hàng chờ, việc hỏng, lịch chạy của cả hệ thống.

Plugin này đưa việc nền lên Redis (qua BullMQ): mọi tiến trình lấy việc từ cùng một hàng, mỗi việc chỉ một tiến trình chạy, tiến trình chết thì tiến trình khác chạy lại, mỗi kỳ của lịch chỉ bắn một lần. Plugin cũng có một service xem tình trạng (inspector) để làm trang quản trị.

Code nghiệp vụ không đổi: vẫn gọi `getJobExecutor(scope, name?)` và `getScheduleExecutor(scope, name?)` trên `jobExecutorServiceToken`. Chỉ cấu hình quyết định chạy memory hay Redis.

## Khi nào dùng, khi nào không

Dùng khi:
- việc nền phải sống qua một lần tiến trình chết không kịp tắt êm, hoặc app chạy nhiều tiến trình;
- cần cấu hình một mục `jobs.backends` có `adapter: redis` (kết nối, giữ lịch sử, thời gian của worker);
- cần trang quản trị xem số việc theo hàng, worker đang nối, lịch với lần chạy trước và lần tới, việc hỏng và nút chạy lại.

Không dùng cho trì hoãn, ưu tiên, chống trùng hay phát tán việc: đó là `@nocobase/queue` (skill `erp2-app-plugin-queue-redis`).

## Gắn vào app và bật

Package nằm trong app (`packages/app-plugin-jobs-redis`, `workspace:*`). Gắn bản Server `@erp2/app-plugin-jobs-redis/server` vào `server/plugins.ts` trên mọi tiến trình. Provider của nó gọi `registerImplementation('redis', …)` trên jobs service trong `register()`. Chưa kết nối Redis cho tới khi một executor gọi `setup()`.

Gắn vào chưa có nghĩa là bật. Bật trong `config.yml`:

```yaml
jobs:
  default: redis
  backends:
    redis:
      adapter: redis
      connection:
        host: 127.0.0.1
        port: 6379
      # namespace: erp2          # mặc định là tên app; dùng làm BullMQ prefix
      # concurrency: 1           # số việc song song của mỗi worker, không phải toàn hệ thống
      # attempts: 1              # số lần được hỏng; bị ngắt quãng thì không tính
      # removeOnComplete: { count: 1000 }
      # removeOnFail: { age: 604800 }
      # worker: { lockDuration: 30000, stalledInterval: 30000, maxStalledCount: 1 }
```

`connection` nhận option của ioredis hoặc `url: redis://user:pass@host:port/db` (`rediss://` để bật TLS). Không bao giờ in thông tin đăng nhập ra log hay báo cáo. Redis phải lưu xuống đĩa (AOF hoặc RDB) và đặt `maxmemory-policy noeviction`. Option lạ bị từ chối khi xin executor. Đã chọn redis mà chưa gắn plugin thì báo `JobsBackendNotRegisteredError`; không có đường lùi về memory.

## Hành vi cần biết

- Tên hàng việc thường: `jobs/<base64url(JSON.stringify([scope]))>`; hàng của lịch: chính scope; BullMQ prefix: namespace. Tên mục cấu hình không nằm trong key nào.
- Mỗi việc và mỗi lần bắn lịch chỉ một worker nhận. Việc bị ngắt (`JobInterruptedError`, hoặc `signal.throwIfAborted()` sau khi signal bị huỷ) quay lại hàng chờ. Việc của tiến trình chết quay lại sau khi khoá hết hạn (`worker.lockDuration` cộng `stalledInterval`). Cả hai trường hợp có thể làm lại tác dụng của việc, nên handler phải idempotent theo `jobId`.
- `reportProgress` được lưu thành progress của BullMQ trước khi phát `JobProgress`.
- Khi tắt: huỷ signal, chờ các handler đang chạy và bước lưu kết quả cuối, rồi mới đóng kết nối.

## Service xem tình trạng (inspector)

Lấy `jobsRedisInspectorToken` từ `@erp2/app-plugin-jobs-redis/server` trong một route tự lo xác thực và phân quyền; plugin không có route HTTP hay quyền riêng.

- `listBackends()`: các mục redis, không kèm thông tin đăng nhập.
- `getBackend(name)`: các hàng với số việc theo trạng thái, worker đang nối (`host:pid`), lịch với `nextRunAt` và `lastRun`.
- `listFailedJobs(name, queue, { offset, limit })`: việc hỏng, không trả payload.
- `retryFailedJob(name, queue, jobId)`: đưa một việc hỏng về hàng chờ.

Lỗi là `JobsRedisInspectorError` với `reason`: `backend-not-found`, `queue-not-found`, `job-not-found`, `job-not-failed` hoặc `redis-unavailable`. Một hàng chỉ hiện sau khi có executor mở nó; plugin ghi danh sách hàng ở `<namespace>:erp2 jobs-redis:queues` và kết quả mỗi lần bắn lịch ở `<namespace>:erp2 jobs-redis:last-run:<scope>`.

## Kiểm tra

- `pnpm --filter @erp2/app-plugin-jobs-redis test`: không cần Redis.
- `pnpm --filter @erp2/app-plugin-jobs-redis test:integration`: cần Redis ở `REDIS_HOST`/`REDIS_PORT` (mặc định `127.0.0.1:6379`). Test dùng namespace bắt đầu bằng `erp2-jobs-redis-test-` và chỉ xoá key của chính nó.
- Trong app: khởi động với `jobs.default: redis` rồi kiểm tác dụng thật của một việc (ví dụ một lần xuất Excel tải được file), không chỉ kiểm executor tạo được.
