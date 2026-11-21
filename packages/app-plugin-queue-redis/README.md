# @erp2/app-plugin-queue-redis

Hàng đợi dùng chung qua Redis cho app ERP.

## Plugin này để làm gì

Hàng đợi (`@nocobase/queue`) là nơi các việc xếp hàng chờ xử lý dần, có trì hoãn, ưu tiên, chống trùng, giới hạn tốc độ và thử lại; ví dụ thông báo, email chờ gửi. Mặc định hàng đợi nằm trong bộ nhớ của từng tiến trình server: khi app chạy từ 2 tiến trình trở lên thì mỗi tiến trình một hàng riêng, giới hạn tốc độ không tính chung, và việc của tiến trình chết bị mất hoặc kẹt.

Plugin này đưa hàng đợi lên Redis (BullMQ 6): mọi tiến trình dùng chung từng hàng, việc được lưu trên Redis, các worker tranh nhau và mỗi việc chỉ chạy một lần, giới hạn tốc độ tính cho cả hàng, việc của tiến trình chết được tiến trình khác nhận lại.

Chỉ có phần Server, không có Token riêng: code nghiệp vụ vẫn dùng `queueServiceToken`.

## Bật

1. Gắn plugin Server trong `server/plugins.ts`:

   ```ts
   import queueRedis from '@erp2/app-plugin-queue-redis/server';
   ```

2. Kiểm tra cấu hình và ánh xạ mật khẩu trong `server/config/queue.ts`:

   ```ts
   import {
     redisQueuePasswordEnvironment,
     validateAppRedisQueueConfig,
   } from '@erp2/app-plugin-queue-redis/config';

   // trong defineAppConfig({ ... })
   env: redisQueuePasswordEnvironment('redis'),
   validate: [validateAppQueueConfig, validateAppRedisQueueConfig],
   ```

3. Chọn nó trong `config.yml`:

   ```yaml
   queue:
     default: redis
     backends:
       redis:
         adapter: redis
         namespace: erp2-production
         connection:
           host: 127.0.0.1
           port: 6379
   ```

   Mật khẩu để trong `QUEUE_REDIS_PASSWORD`.

## Hành vi

- Định danh hàng vật lý: prefix `nbq:{sha256(JSON.stringify([namespace, queue]))}`, tên `q-<base64url(queue)>`, giữ nguyên như bản mã nguồn mở mà plugin dựa vào.
- Mỗi job mang phong bì `{ version: 1, payload }`; job khác dạng thì hỏng luôn, không thử lại.
- Không tới được Redis thì khởi động hỏng sau `setupTimeoutMs`; không bao giờ lùi về bộ nhớ.
- Chỉ hỗ trợ Redis đơn. `keyPrefix`, client có sẵn, Sentinel và Cluster bị từ chối.

## Kiểm tra

```bash
pnpm --filter @erp2/app-plugin-queue-redis check
pnpm --filter @erp2/app-plugin-queue-redis test:redis           # tự bật Redis dùng một lần qua Docker
pnpm --filter @erp2/app-plugin-queue-redis test:redis --shared  # dùng 127.0.0.1:6379, bỏ ca khởi động lại Redis
```
