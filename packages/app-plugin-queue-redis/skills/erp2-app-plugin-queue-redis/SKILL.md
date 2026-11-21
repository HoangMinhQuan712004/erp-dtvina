---
name: erp2-app-plugin-queue-redis
description: Hàng đợi dùng chung qua Redis: các việc xếp hàng chờ gửi (thông báo, email…) nằm ở một hàng chung cho mọi tiến trình server, giới hạn tốc độ tính chung, việc của tiến trình chết được nhận lại. Chỉ cần khi app chạy từ 2 tiến trình trở lên. Use when registering the plugin, adding `queue.backends.<name>` with `adapter: redis` (BullMQ), pointing `queue.default` or one queue at it, or diagnosing stuck, failed or recovered Redis queue jobs. Not for @nocobase/jobs executors and schedules, realtime or locks.
---

# Hàng đợi chạy trên Redis

## Plugin này để làm gì

Hàng đợi (`@nocobase/queue`) là nơi các việc xếp hàng chờ xử lý dần, có trì hoãn, ưu tiên, chống trùng theo job ID, giới hạn tốc độ và thử lại; ví dụ các thông báo, email chờ gửi. Mặc định hàng đợi nằm trong bộ nhớ của từng tiến trình. Khi app chạy từ 2 tiến trình trở lên thì:

- mỗi tiến trình một hàng riêng, giới hạn tốc độ không tính chung;
- việc của tiến trình chết bị mất hoặc kẹt;
- tắt máy là mất các việc còn chờ.

Plugin này đưa hàng đợi lên Redis (qua BullMQ): mọi tiến trình đẩy việc vào cùng một hàng, các worker tranh nhau và mỗi việc chỉ chạy một lần, giới hạn tốc độ tính chung cho cả hệ thống, việc còn chờ sống qua lần khởi động lại.

Cách đẩy việc, nhận việc, option của job, huỷ và thử lại vẫn theo hợp đồng của `@nocobase/queue`; code nghiệp vụ vẫn dùng `queueServiceToken`.

## Khi nào dùng

Khi việc trong hàng đợi phải sống qua lần khởi động lại và được nhiều tiến trình server dùng chung. Việc nền thường và lịch định kỳ thì thuộc skill `erp2-app-plugin-jobs-redis`.

## Phần công khai

- `@erp2/app-plugin-queue-redis/server`: default export là plugin Server. Provider của nó lấy `queueServiceToken` từ `@nocobase/app-server/queue` trong `register()` rồi gọi `registerImplementation('redis', new RedisQueueImplementation())`. Không có Token riêng. Còn export `RedisQueueImplementation` (cho một `createQueueService` đứng riêng) và `redisQueueIdentity(namespace, queue)`.
- `@erp2/app-plugin-queue-redis/config`: `validateAppRedisQueueConfig` (thêm cạnh `validateAppQueueConfig` trong `server/config/queue.ts`), `redisQueuePasswordEnvironment(backend, variable?)` cho biến mật khẩu, `RedisQueueConnectionConfig`, và phần bổ sung kiểu `QueueAdapterConnections.redis`.

## Gắn vào app và bật

1. Thêm default export của `@erp2/app-plugin-queue-redis/server` vào `server/plugins.ts` trên mọi tiến trình. `QueueServiceProvider` phải được thêm trước các plugin (trong `server/app.ts` đã đúng như vậy).
2. Trong `server/config/queue.ts`: kiểm tra bằng `[validateAppQueueConfig, validateAppRedisQueueConfig]` và trải `redisQueuePasswordEnvironment('redis')` vào `env`.
3. Trong `config.yml`: thêm `queue.backends.redis: { adapter: redis, namespace: <tên lần triển khai>, connection: { host, port } }` và đặt `queue.default: redis` (hoặc chỉ định `'redis'` cho từng hàng cần). Mật khẩu để trong `QUEUE_REDIS_PASSWORD`.
4. Chạy `pnpm nocobase config check` rồi khởi động lại mọi tiến trình. Khởi động hỏng với `did not initialize within … ms` nghĩa là không tới được Redis; không có đường lùi về memory.

Việc đang chờ trong hàng memory không được chuyển sang: cho chạy hết trước khi đổi.

## Hành vi cần biết

- Hàng vật lý chỉ phụ thuộc `namespace` và tên hàng (prefix `nbq:{sha256}`, tên `q-<base64url>`). Đổi tên mục cấu hình thì việc vẫn còn; đổi namespace thì thành một hàng trống mới.
- `connection` chỉ nhận option thuần (host, port, path, username, password, db, tls, connectionName, connectTimeout, family). `keyPrefix`, client có sẵn, Sentinel và Cluster bị từ chối. `queueBackend` chỉ nhận `redis` hoặc để trống.
- Redis phải đặt `maxmemory-policy noeviction` và lưu xuống đĩa (AOF); bị đẩy khỏi bộ nhớ là mất việc.
- Giới hạn tốc độ tính chung cho cả hàng trên mọi tiến trình; concurrency tính theo từng tiến trình.
- Job ID chống trùng chừng nào BullMQ còn giữ job đó (đang chờ, đang chạy, hoặc còn trong lịch sử). Nó không phải khoá: job bị xoá rồi thì cùng ID sẽ chạy lại.
- Đẩy việc sau khi transaction nghiệp vụ đã commit; việc đẩy trong một transaction bị rollback vẫn chạy.
- Tiến trình chết giữa chừng thì mất khoá; worker khác nhận lại việc sau 30–90 giây (khoá 30 giây và lượt kiểm việc treo của BullMQ). Handler phải idempotent.
- Mới kiểm với Redis đơn; Sentinel và Cluster chưa kiểm.

## Kiểm tra

- `pnpm --filter @erp2/app-plugin-queue-redis test:redis`: tự bật một Redis dùng một lần qua Docker; `--shared` dùng 127.0.0.1:6379 và bỏ ca khởi động lại Redis.
- Khi đã triển khai: đẩy một việc ở một tiến trình và thấy nó chạy đúng một lần ở một tiến trình nào đó; `redis-cli --scan --pattern 'nbq:*'` cho thấy key của hàng.
