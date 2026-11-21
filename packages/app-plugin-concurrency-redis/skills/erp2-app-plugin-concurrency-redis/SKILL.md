---
name: erp2-app-plugin-concurrency-redis
description: Khoá đồng bộ dùng chung qua Redis: bảo đảm một việc chỉ một tiến trình server làm tại một thời điểm khi app chạy từ 2 tiến trình trở lên. Hiện app chưa dùng (đánh số chứng từ và nhận việc khoá ngay trong database); chỉ cần khi sau này có chỗ phải khoá giữa các tiến trình. Use when configuring `concurrency.backends.<name>.adapter: redis` (connection, ttl), or diagnosing Redis lock renewal, expiry, outage or lease-lost warnings. Not for jobs, queue or realtime, and not a replacement for database row locks.
---

# Khoá đồng bộ chạy trên Redis

## Plugin này để làm gì

Khoá đồng bộ (`@nocobase/app-plugin-concurrency`) bảo đảm một việc chỉ một nơi làm tại một thời điểm: gọi một API bên ngoài, ghi một file, dựng lại một cache, một việc nền chỉ được chạy một bản. Mặc định khoá là Mutex trong bộ nhớ, chỉ có tác dụng trong một tiến trình. Khi app chạy từ 2 tiến trình trở lên, hai tiến trình có thể cùng "giữ khoá" một lúc.

Plugin này đặt khoá trên Redis để mọi tiến trình cùng thấy một khoá. Tiến trình giữ khoá mà chết thì khoá tự nhả sau một khoảng TTL.

Hiện app chưa có chỗ nào gọi khoá này: đánh số chứng từ dùng `INSERT … ON CONFLICT … RETURNING` và nhận việc dùng `SELECT … FOR UPDATE`, đều khoá ngay trong database. Bật Redis lúc này chỉ làm mất cảnh báo "khoá chỉ có tác dụng trong một tiến trình" lúc khởi động; plugin là phần dự phòng cho chỗ sau này cần khoá giữa các tiến trình.

Plugin không có Token hay service riêng: code nghiệp vụ vẫn lấy `concurrencyServiceToken` từ `@nocobase/app-plugin-concurrency/server` và gọi `getManager()`, `createLock()`, `createSynchronous()` y như với Mutex (hợp đồng nằm ở skill `nocobase-app-plugin-concurrency`). Chọn Redis trong cấu hình là thay đổi duy nhất.

## Khi nào dùng, khi nào không

Dùng khi:
- app chạy, hoặc sắp chạy, nhiều tiến trình (PM2 cluster, nhiều container) và log khởi động cảnh báo "Concurrency locks are local to this application process";
- cần cấu hình, xem lại hay chẩn đoán một mục `concurrency.backends.<name>` có `adapter: redis`.

Không dùng để giữ đúng một bộ đếm, một lượt nhận việc hay bất kỳ ràng buộc dữ liệu nào trong database. Những thứ đó vẫn khoá dòng trong database (`INSERT … ON CONFLICT … RETURNING`, `SELECT … FOR UPDATE`, update có điều kiện). Khoá Redis dành cho việc nằm ngoài một transaction database.

## Điều kiện

1. Package là workspace dependency của app và được gắn trong `server/plugins.ts` **sau** `@nocobase/app-plugin-concurrency/server` (Provider của nó đăng ký adapter trong `register`, trước khi concurrency khởi động). `pnpm nocobase plugin register @erp2/app-plugin-concurrency-redis --no-install --json` làm việc này.
2. Một Redis mà mọi tiến trình tới được, đặt `maxmemory-policy noeviction` (key khoá bị đẩy khỏi bộ nhớ là mất khoá) và bật AOF (`appendonly yes`; `appendfsync always` nếu khoá phải sống qua một lần Redis sập mà không mất gì).
3. Gắn vào chưa có nghĩa là bật. `server/config/concurrency.ts` giữ `defineConcurrencyConfig()`; việc chọn nằm ở `config.yml` hoặc `CONCURRENCY_DEFAULT`.

## Cấu hình

```yaml
concurrency:
  default: redis # hoặc CONCURRENCY_DEFAULT=redis
  backends:
    memory:
      adapter: mutex
    redis:
      adapter: redis
      # namespace: erp2   # mặc định là tên app; mọi tiến trình của một app phải dùng cùng giá trị
      # ttl: 30000        # thời hạn khoá tính bằng ms; mặc định 30000, dưới 1000 thì gửi 1000
      connection:
        host: 127.0.0.1 # bắt buộc
        port: 6379
        # db: 0
        # username: default
        # password: lấy từ biến môi trường, không ghi vào config.yml (xem dưới)
        # tls: false
        # connectTimeout: 5000
        # commandTimeout: 5000
```

Trường lạ, thiếu `connection` hoặc `host`, sai kiểu: báo lỗi lúc khởi động, kể cả với mục không được chọn, mà không cần nối mạng. Đã chọn Redis mà không tới được thì app không khởi động (`Concurrency initialization failed`); không bao giờ lùi về khoá cục bộ. Các mục có tên khởi động lười, ở lần `getManager(name)` đầu tiên.

Để mật khẩu ngoài `config.yml`, ánh xạ biến môi trường trong `server/config/concurrency.ts` của app: `defineConcurrencyConfig({ env: { CONCURRENCY_REDIS_PASSWORD: envString('backends.redis.connection.password') } })`, với `envString` từ `@nocobase/app-server/config`. Đường dẫn tính từ mục `concurrency`; đường dẫn kết thúc bằng `password` được coi là bí mật. `host` hay `port` (`envInteger`) ánh xạ theo cùng cách.

Key có dạng `nb-concurrency:v2:<base64url(JSON [namespace, name]))>`; giá trị là một token ngẫu nhiên 128 bit cho mỗi lần lấy khoá. Hai mục, hay hai tiến trình, cùng server, cùng `db` và cùng `namespace` thì chung một miền khoá dù mục tên gì; khác namespace hoặc `db` là miền khác.

## Hành vi cần biết

- Lấy khoá là `SET key token NX PX ttl`; trả khoá là Lua so token rồi xoá; gia hạn là Lua so token rồi `PEXPIRE`, chạy mỗi một phần ba TTL khi đang giữ, cho cả Lock lẫn Executor. Người giữ còn sống thì giữ khoá chừng nào việc còn chạy; tiến trình chết thì khoá tự nhả trong vòng một TTL.
- `lock()` chờ tới khi lấy được, bị huỷ hoặc lỗi. `tryLock()` / `tryRun()` không có ngân sách thì thử đúng một lần; có ngân sách dương thì thử tới hết ngân sách rồi báo bận. "Bận" chỉ có nghĩa là Redis trả lời khoá đã có người giữ. Trong một tiến trình, người chờ xếp hàng theo thứ tự đến; giữa các tiến trình, mỗi bên thử lại với độ trễ ngẫu nhiên 5–100 ms, không bảo đảm công bằng.
- Lỗi Redis khi lấy khoá trả `ConcurrentAcquireError`. Mỗi lệnh bị giới hạn bởi `commandTimeout`; mất kết nối ngắn hơn mức đó thì không thấy gì, lâu hơn thì các lượt chờ và lượt thử báo lỗi thay vì treo. Không bao giờ coi là đang giữ khoá khi Redis chưa xác nhận.
- Huỷ, tắt app và khoá được cấp muộn theo đúng hợp đồng đã công bố: khi tắt, các lượt chờ bị ngắt, key của các khoá còn giữ bị xoá, rồi đóng kết nối; không chờ việc đang chạy.
- **TTL không phải bảo đảm.** Nếu lượt gia hạn không tới được Redis trong suốt một TTL (đứt mạng, event loop bị chặn, Redis sập mất key), tiến trình khác có thể lấy khoá trong khi việc cũ vẫn chạy. Plugin ghi log `lease-lost`, ngừng gia hạn, và lần trả khoá sau không đụng vào key của chủ mới; nhưng nó không dừng được việc đang chạy. Việc gì tuyệt đối không được chạy hai lần thì cần thêm transaction, ràng buộc unique hoặc idempotency key.
- Không dùng Redlock: chỉ có một Redis, còn Redlock cần nhiều master độc lập mà vẫn dựa vào giả định thời gian, không có fencing token.

## Chẩn đoán

Cảnh báo ghi vào logger `concurrency`, module `concurrency-redis`, kèm `kind`:
- `lease-lost`: có thể đã mất tính loại trừ;
- `renew-failed`: tạm thời; tự hết nếu lượt gia hạn sau tới kịp trước khi hết TTL;
- `release-not-owned`: khoá đã hết hạn hoặc đã đổi chủ trước khi trả;
- `acquire-uncertain`: lệnh lấy khoá lỗi; key nếu đã đặt thì bị xoá;
- `connection-error`.

Các trường log có tên cấu hình, namespace và tên tài nguyên, không bao giờ có mật khẩu.

## Kiểm tra

- `pnpm --filter @erp2/app-plugin-concurrency-redis test` với một Redis tới được (`CONCURRENCY_REDIS_TEST_HOST` / `_PORT`, mặc định 127.0.0.1:6379). Test dùng namespace bắt đầu bằng `nb-test-concurrency-redis:` và chỉ xoá key của chính nó. Ca khởi động lại Redis thật chỉ chạy khi có `CONCURRENCY_REDIS_RESTART_CONTAINER` và `CONCURRENCY_REDIS_RESTART_PORT` trỏ tới một container Redis dùng một lần được phép khởi động lại.
- Trong app: `CONCURRENCY_REDIS_TEST=1 pnpm exec vitest run tests/server/concurrency-redis.test.ts` chạy app thật trên Redis; `pnpm exec vitest run --config tests/fixtures/concurrency-redis/vitest.config.ts` chạy lại bộ test đánh số và phân việc với Redis được chọn.
- Sau khi chuyển một hệ thống đang chạy: cảnh báo khoá cục bộ lúc khởi động biến mất, và `redis-cli --scan --pattern 'nb-concurrency:v2:*'` chỉ thấy key trong lúc có việc đang giữ khoá.
