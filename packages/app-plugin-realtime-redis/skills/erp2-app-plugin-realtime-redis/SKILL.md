---
name: erp2-app-plugin-realtime-redis
description: Thông báo tức thời dùng chung qua Redis: tin mới trong Hộp thư và thanh tiến độ (Excel…) hiện ngay cho người dùng dù họ đang nối vào tiến trình server khác với nơi phát sự kiện. Chỉ cần khi app chạy từ 2 tiến trình trở lên. Use when registering the plugin, selecting `realtime.broker.adapter: redis` (Pub/Sub), choosing the namespace, or diagnosing cross-process delivery, resync after a Redis outage, or a broker that does not start. Not for declaring or authorizing topics, queues or jobs.
---

# Thông báo tức thời chạy trên Redis

## Plugin này để làm gì

Trình duyệt giữ một kết nối WebSocket tới server để nhận sự kiện tức thời: Hộp thư có tin mới, thanh tiến độ Excel nhích lên, danh sách cần đọc lại. Mặc định sự kiện chỉ đi trong một tiến trình. Khi app chạy từ 2 tiến trình trở lên, người A thao tác ở tiến trình 1 thì người B đang nối vào tiến trình 2 không nhận được gì cho tới khi tải lại trang.

Plugin này chuyển sự kiện qua Redis Pub/Sub: tiến trình nào phát thì mọi tiến trình cùng namespace đều nhận và đẩy tới trình duyệt của mình. Quyền xem sự kiện vẫn được kiểm ở tiến trình nhận.

Code nghiệp vụ không đổi: vẫn dùng `realtimeServiceToken`. Khai báo topic, viết `authorize`, hook phía client và đọc lại khi sẵn sàng thuộc skill `nocobase-realtime`.

## Khi nào dùng

Khi app chạy, hoặc sắp chạy, nhiều tiến trình server và một sự kiện phát ở tiến trình này phải tới trình duyệt đang nối vào tiến trình khác.

## Phần công khai

- `@erp2/app-plugin-realtime-redis/server`: default export là plugin Server. Provider của nó đăng ký factory `redis` vào `realtimeBrokerRegistryToken` (từ `@nocobase/app-server/realtime`) trong `register()`. Không có Token riêng.
- `@erp2/app-plugin-realtime-redis/config`: `defineRealtimeRedisConfig(defaults?)` thay cho `defineRealtimeConfig()` ở mục `realtime`, thêm kiểm tra option Redis và biến `REALTIME_REDIS_PASSWORD`; kèm `validateRealtimeRedisConfig`, `realtimeRedisBrokerIssues` và kiểu `RealtimeRedisBrokerConfig`.
- `@erp2/app-plugin-realtime-redis/broker`: `createRedisRealtimeBroker({ namespace, connection, setupTimeoutMs, maxReconnectDelayMs, onError })` cho một `createRealtimeService` đứng riêng, và `redisRealtimeChannel(namespace)`.

## Gắn vào app và bật

1. Thêm default export của `@erp2/app-plugin-realtime-redis/server` vào `server/plugins.ts` trên mọi tiến trình. Nó phải đứng sau RealtimeProvider của host (mọi Application tự thêm provider này trong constructor).
2. Tuỳ chọn: dùng `defineRealtimeRedisConfig()` trong `server/config/realtime.ts`.
3. Trong `config.yml`: đặt `realtime.namespace` một giá trị cho mỗi lần triển khai, và `realtime.broker: { adapter: redis, connection: { host, port } }`. Mật khẩu để trong `REALTIME_REDIS_PASSWORD`, không bao giờ ghi vào file được commit.
4. Chạy `pnpm nocobase config check`, khởi động lại mọi tiến trình, và kiểm lúc khởi động không báo `Realtime Redis setup timed out.`

Tiến trình chạy memory và tiến trình chạy Redis không nói chuyện được với nhau: chuyển tất cả cùng lúc, không chuyển một phần.

## Hành vi cần biết

- Sự kiện chỉ là tín hiệu "có thay đổi, hãy đọc lại", không phải dữ liệu nghiệp vụ. Phát sau khi transaction nghiệp vụ đã commit, và giữ ý nghĩa nghiệp vụ trong bản ghi của nghiệp vụ đó. Trình duyệt lỡ sự kiện sẽ đọc lại khi nhận `resync` hoặc `onReady`.
- Khi Redis mất kết nối, trạng thái chuyển `recovering` và `publish` báo lỗi. Nối lại xong, service phát `resync` để trang đọc lại. Thời gian chờ nối lại tăng dần có jitter, trần `maxReconnectDelayMs` (mặc định 2 s).
- `publish` báo lỗi khi Redis không tới được, hoặc khi hết giờ mà không rõ đã gửi hay chưa. Đừng gửi lại mù quáng, vì Redis có thể đã chuyển tin đi rồi.
- Namespace tách các lần triển khai với nhau; số `db` của Redis không tách được Pub/Sub. Cần ranh giới bảo mật thì dùng ACL theo channel của Redis.
- Phiên đăng nhập nằm trong caching service. Với driver caching memory, phiên chỉ tồn tại ở tiến trình đã đăng nhập, nên WebSocket của một trình duyệt phải luôn tới đúng tiến trình đó (sticky routing) cho tới khi phiên được dùng chung.
- Mới kiểm với Redis đơn; Sentinel và Cluster chưa kiểm.

## Kiểm tra

- `pnpm --filter @erp2/app-plugin-realtime-redis test:redis`: tự bật một Redis dùng một lần qua Docker.
- Khi đã triển khai: một trình duyệt nối vào tiến trình này, phát sự kiện từ tiến trình khác và thấy sự kiện tới; khởi động lại Redis và thấy trang đọc lại sau `resync`. `diagnostics().brokerState` trên `realtimeServiceToken` trả `ready`, `recovering` hoặc `connecting`.
