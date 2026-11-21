# @erp2/app-plugin-realtime-redis

Thông báo tức thời dùng chung qua Redis cho app ERP.

## Plugin này để làm gì

Trình duyệt nhận sự kiện tức thời qua WebSocket: Hộp thư có tin mới, thanh tiến độ Excel nhích lên, danh sách cần đọc lại. Mặc định sự kiện chỉ đi trong một tiến trình server, nên khi app chạy từ 2 tiến trình trở lên, người đang nối vào tiến trình này không thấy thay đổi phát ra ở tiến trình kia cho tới khi tải lại trang.

Plugin này là broker Redis Pub/Sub cho realtime service của app (`@nocobase/realtime`, do `@nocobase/app-server/realtime` quản lý). Mọi tiến trình dùng cùng Redis và cùng `realtime.namespace` đều nhận sự kiện của nhau, nên trình duyệt nối vào tiến trình nào cũng thấy thay đổi đã commit ở tiến trình khác.

Plugin là bản riêng của app, tương đương bản thương mại `@nocobase/app-plugin-realtime-redis`, dựa trên broker mã nguồn mở mà NocoBase đã gỡ ở commit `f28f1e85f8`. Channel `nocobase:realtime:<namespace>` và dạng phong bì của sự kiện, lệnh điều khiển giữ nguyên.

## Plugin thêm gì và không thêm gì

Provider của plugin Server đăng ký factory `redis` vào broker registry của host trong `register()`. Đăng ký chưa nối gì cả. Chỉ khi `realtime.broker.adapter` là `redis` thì host mới tạo broker, bật nó trong `start()` và đóng trong `shutdown()`; plugin không giữ tài nguyên nào của riêng mình. Topic, phân quyền, giới hạn payload, chống trùng và WebSocket giữ nguyên như host cung cấp: mỗi tiến trình nhận tự kiểm quyền người đăng ký của mình trước mỗi lần chuyển tin.

Sự kiện vẫn chỉ là tín hiệu thoáng qua. `publish` thành công nghĩa là Redis đã nhận, không phải trình duyệt đã nhận. Không bao giờ tự gửi lại: hết giờ vẫn có thể là Redis đã chạy lệnh rồi. Không có phát lại, không bảo đảm tới nơi, không bảo đảm đúng một lần, không có thứ tự toàn cục. Redis hồi phục thì mọi trình duyệt đang mở nhận `resync`, đăng ký lại, được kiểm quyền lại và đọc lại qua API (`onReady`). Trong lúc Redis sập, `publish` báo lỗi ngay thay vì xếp hàng; đã chọn broker Redis thì không bao giờ lùi về bộ nhớ.

## Bật

Gắn plugin Server trong `server/plugins.ts` trên mọi tiến trình:

```ts
import realtimeRedis from '@erp2/app-plugin-realtime-redis/server';
```

Tuỳ chọn: thay `defineRealtimeConfig()` trong `server/config/realtime.ts` bằng `defineRealtimeRedisConfig()` từ `@erp2/app-plugin-realtime-redis/config`, để `pnpm nocobase config check` kiểm option Redis và `REALTIME_REDIS_PASSWORD` đặt mật khẩu. Sau đó chọn broker:

```yaml
realtime:
  namespace: erp2-production # mọi tiến trình của một lần triển khai; các lần triển khai khác nhau dùng tên khác nhau
  broker:
    adapter: redis
    setupTimeoutMs: 5000 # app không khởi động nếu không tới được Redis trong khoảng này
    maxReconnectDelayMs: 2000 # trần của thời gian chờ nối lại (có jitter)
    connection:
      host: 127.0.0.1
      port: 6379
      # username, password (hoặc REALTIME_REDIS_PASSWORD), db, tls, connectionName, commandTimeout (5000),
      # connectTimeout, family, hoặc path cho Unix socket
```

`namespace` nằm ở `realtime.namespace`, không nằm dưới `broker`; mặc định là tên app. Option lạ bị từ chối. `db` không tách được Pub/Sub: channel là chung cho cả Redis server, nên namespace mới là thứ tách các lần triển khai, còn ACL theo channel của Redis mới chặn được lần triển khai này dùng thông tin đăng nhập của lần khác.

## Dùng riêng ngoài app

```ts
import { createRealtimeService } from '@nocobase/realtime/server';
import { createRedisRealtimeBroker } from '@erp2/app-plugin-realtime-redis/broker';

const namespace = 'orders-production';
const realtime = createRealtimeService({
  namespace,
  broker: createRedisRealtimeBroker({
    namespace,
    connection: { host: '127.0.0.1', port: 6379 },
  }),
});
```

## Kiểm tra

```bash
pnpm --filter @erp2/app-plugin-realtime-redis lint
pnpm --filter @erp2/app-plugin-realtime-redis typecheck
pnpm --filter @erp2/app-plugin-realtime-redis test        # không cần Redis
pnpm --filter @erp2/app-plugin-realtime-redis test:redis  # tự bật container redis:7-alpine dùng một lần qua Docker
pnpm --filter @erp2/app-plugin-realtime-redis build
```

`test:redis` không chạy nếu thiếu Redis và tự bật container dùng một lần, vì có ca phải tạm dừng, giết hoặc khởi động lại Redis. `test:redis --shared` chạy thêm các ca không phá huỷ trên `127.0.0.1:6379` và bỏ các ca phá huỷ, nên chỉ là bằng chứng thêm chứ không thay được lần chạy nghiệm thu. Test dùng namespace ngẫu nhiên riêng và không tạo key nào.
