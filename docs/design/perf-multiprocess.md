# Hiệu năng: nhiều tiến trình, trạng thái dùng chung, kết nối database

Trạng thái: bản thiết kế, viết ngày 2026-11-23 cho đợt [perf-program.md](perf-program.md). Chưa làm gì trong code. Bao
các chỗ nghẽn 2, 3, 13, 14 và 15 của [architecture.md](architecture.md) mục 6. Mọi kết luận ở đây đều đọc từ code đã cài
(`node_modules/@nocobase/*` ở commit `7143229`, better-auth 1.7.21) chứ không đoán; chỗ nào chưa chạy thử thì ghi "chưa
kiểm". Đường dẫn `BA/` là `node_modules/.pnpm/better-auth@1.7.21_@opentelemetry…/node_modules/better-auth/dist/`.

Mục tiêu: chạy được bậc 2 (một máy 8 vCPU, nhiều tiến trình Node) và bậc 3 (nhiều máy app, Postgres và Redis ở máy
riêng) mà người dùng không thấy khác gì so với một tiến trình, và không thao tác nào chậm đi vì có thêm tiến trình. Bậc 1
(một tiến trình) giữ nguyên như hôm nay.

## Tóm tắt quyết định

| #   | Quyết định                                                                                                                                         | Bậc  |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| D1  | Viết plugin mới `@erp2/app-plugin-caching-redis` (driver `redis` cho `@nocobase/caching`), đặt `caching.default: redis` khi chạy từ hai tiến trình | 2, 3 |
| D2  | Test hai ứng dụng trên một database: thu hồi phiên ở B rồi gọi vào A phải 401; chạy trước khi làm D1 để thấy nó hỏng                               | 2, 3 |
| D3  | `workerId` của Snowflake cấp bằng lease trên Redis, có số ưu tiên theo tiến trình; sửa mô tả sai "0 to 1023" thành 0–31                            | 2, 3 |
| D4  | Chạy nhiều tiến trình pm2 chế độ fork, mỗi tiến trình một cổng, Caddy chia tải có health check; không dùng pm2 cluster                             | 2, 3 |
| D5  | Một tiến trình riêng chỉ chạy việc nền (không nằm trong upstream của Caddy); tiến trình web không nhận job, qua công tắc trong plugin jobs-redis   | 2, 3 |
| D6  | Pool: web 10, tiến trình nền 14, chờ pool tối đa 10 s; tìm kiếm chung giới hạn số loại chạy song song                                              | 2, 3 |
| D7  | Không PgBouncer ở bậc 2; bậc 3 dùng PgBouncer chế độ transaction (đã kiểm: không có thứ gì gắn phiên ngoài `search_path` mặc định)                 | 3    |
| D8  | Kênh báo xoá cache qua Redis Pub/Sub cho mẫu số, cài đặt thông báo, tên API key; giữ hạn đọc lại làm lưới an toàn; nối lại thì xoá sạch            | 2, 3 |
| D9  | Hai bộ đếm giới hạn của app (gửi thử thông báo, lỗi trình duyệt) chuyển sang `Counter` của caching, tự dùng chung khi D1 bật                       | 2, 3 |
| D10 | Migration: chạy `pnpm nocobase db apply` một lần trước khi khởi động lại các tiến trình; `autoRun` vẫn bật làm lưới, khoá migration lo phần đua    | 2, 3 |

Plugin phải viết mới: `@erp2/app-plugin-caching-redis` (D1, D8). Plugin của app phải sửa: `@erp2/app-plugin-jobs-redis`
thêm công tắc không nhận việc (D5). Không vá plugin `@nocobase/*` nào.

## 1. Phiên Better Auth, mã xác minh và bộ đếm giới hạn

### Vấn đề và bằng chứng

Plugin Authentication 2.0.0-beta.23 đưa caching lõi cho Better Auth làm secondary storage:
`secondaryStorage: createAuthStorage(caching)` (`node_modules/@nocobase/app-plugin-authentication/dist/server/providers/authentication.js:137`),
và `createAuthStorage` chỉ là một `Cache` và một `Counter` của provider mặc định (`dist/server/auth-storage.js`). App đặt
`caching.default: memory` (`server/config/caching.ts:9-17`), nên mọi thứ dưới đây nằm trong bộ nhớ riêng của từng tiến
trình. App bật `session.storeSessionInDatabase: true` (`server/config/auth.ts:34`), nên database vẫn là nguồn thật của
phiên, còn bộ nhớ là bản chép.

Đọc `BA/db/internal-adapter.mjs` thấy ba chuyện:

- `findSession` (dòng 349) đọc secondary storage trước. Trúng thì chỉ kiểm thêm `isRevokedSession` (dòng 94), tức so
  `createdAt` của phiên với khoá `revoked-sessions-before-<userId>` cũng trong secondary storage, rồi trả phiên mà không
  hỏi database. Trượt thì đọc bảng `session` join `user`, nhưng không ghi lại vào secondary storage. Vì vậy phiên chỉ
  nằm trong bộ nhớ của tiến trình đã tạo nó (đăng nhập) hay làm mới nó (`updateSession`, dòng 442).
- `deleteUserSessions` (dòng 530) xoá dòng trong database rồi, sau transaction, ghi `revoked-sessions-before` và xoá các
  token đã biết, cũng chỉ trong secondary storage của tiến trình đang chạy lệnh (`deleteCachedUserSessions`, dòng 100).
- Mã xác minh (`createVerificationValue`, dòng 746) chỉ ghi vào secondary storage khi không bật
  `verification.storeInDatabase`; app không bật. Bộ đếm giới hạn của Better Auth dùng `secondary-storage` khi có
  secondary storage (`BA/context/create-context.mjs:175`), tức `Counter` của từng tiến trình; bật mặc định ở production,
  100 lần mỗi 10 s.

Hệ quả, kịch bản cụ thể: người dùng đăng nhập ở tiến trình A, nên phiên nằm trong bộ nhớ của A. Quản trị viên bấm "Thu
hồi phiên" ở trang người dùng, request rơi vào B: `POST /erp/users/revokeSessions` gọi `revokeSessions` của plugin
(`server/users/admin.ts:415`, `user-administration.js:217`), tức `deleteUserSessions`. B xoá dòng database và ghi dấu thu
hồi vào bộ nhớ của B. Request kế tiếp của người dùng rơi vào A: A trúng bộ nhớ, không có dấu thu hồi, chấp nhận phiên tới
khi hết hạn (mặc định 7 ngày) hay bị đẩy khỏi LRU. Chuyện tương tự xảy ra với đăng xuất ở tiến trình khác, đổi mật khẩu
có `revokeOtherSessions`, và đặt lại mật khẩu khi sau này bật. Bám tiến trình bằng cookie ở Caddy không cứu được vì quản
trị viên và người bị thu hồi là hai trình duyệt khác nhau.

Khoá tài khoản thì an toàn: `Auth.getSession` của plugin luôn đọc `disabledAt` từ bảng `user` sau khi Better Auth trả
phiên (`dist/server/auth.js:306-329`), nên người bị khoá bị chặn ở mọi tiến trình ngay. Chỗ hở chỉ là thu hồi phiên mà
không khoá. Lần chạy thử hai tiến trình ở [redis-plugins.md](redis-plugins.md) mục "Kiểm thật sau khi bật" ghi "đăng xuất
có hiệu lực ngay ở cả hai" vì phiên được tạo ở chính tiến trình đăng xuất; nó không thử chiều ngược lại.

Mã xác minh: tạo ở A thì B không thấy. Hôm nay chưa luồng nào của app dùng nó (đặt lại mật khẩu tự động đang tắt trong
`config.yml`; đăng nhập thiết bị cho CLI có bảng `deviceCode` riêng), nhưng bật đặt lại mật khẩu sau này là hỏng ngay
khi nhiều tiến trình. Bộ đếm: N tiến trình thì giới hạn thực là N × 100 lần mỗi 10 s.

Một điểm nữa ở bậc 3: caching memory giới hạn 2.000 mục mỗi namespace (`maxSize`), nên khi một tiến trình giữ hơn 2.000
phiên, LRU đẩy bớt và các request đó đọc database. Điều này không sai, chỉ làm số câu không đoán được.

### Các cách

Tài liệu của chính plugin nói thẳng: nhiều instance cần một cache provider dùng chung như Redis, nếu không bộ đếm, mã một
lần và cache phiên sẽ lệch nhau (`node_modules/@nocobase/app-plugin-authentication/skills/nocobase-app-plugin-authentication/references/user-lifecycle-and-deployment.md:131-135`).
Tài liệu Better Auth về [database](https://better-auth.com/docs/concepts/database) mô tả secondary storage giữ phiên, mã
xác minh và bộ đếm, và có gói chính thức `@better-auth/redis-storage` dựng trên ioredis
([README](https://cdn.jsdelivr.net/npm/@better-auth/redis-storage@1.6.11/README.md)).

**A. Driver `redis` cho `@nocobase/caching`** (chọn). `@nocobase/caching` 1.0.0-beta.4 cho đăng ký driver lên đúng
instance caching của app (`caching.registerDriver`, `dist/caching.js:15`; README mục "Driver migration"); driver được
chọn lười ở lần lấy capability đầu tiên. Plugin mới đăng ký driver trong `register()`, rồi `caching.default: redis` làm
`createAuthStorage` tự dùng Redis mà không đổi một dòng nào của plugin Authentication. Mỗi request đã đăng nhập tốn hai
lệnh `GET` tới Redis (token, rồi dấu thu hồi) cộng câu `disabledAt` vốn có; không thêm câu SQL nào. Thu hồi, mã xác minh và
bộ đếm dùng chung ngay. Giá: một plugin mới phải giữ, và đường đăng nhập phụ thuộc Redis.

**B. Tắt secondary storage.** Khi không có secondary storage, `findSession` đọc database mỗi lần, mã xác minh vào bảng
`verification` (đã có), bộ đếm của Better Auth thành `memory` riêng từng tiến trình (hoặc `database`, cần thêm bảng
`rateLimit`). Đúng ở mọi bậc và không phụ thuộc Redis, nhưng mỗi request thêm một câu SQL join `session` với `user`, và
bộ đếm vẫn lệch. Muốn tắt phải ghi đè `secondaryStorage` từ `server/config/auth.ts`: provider rải `...authConfig` sau
`secondaryStorage` nên về lý thuyết ghi đè được, nhưng chưa kiểm cấu hình có giữ một khoá mang giá trị `undefined` qua
bước gộp và kiểm tra của `defineAuthConfig` hay không; không được thì phải vá plugin.

**C. `preserveSessionInDatabase`** (loại). Đọc code: khi cờ này bật, `findSession` trượt secondary storage thì trả `null`
luôn, không đọc database (`internal-adapter.mjs:352`, và `databaseSessionFallbackEnabled` dòng 24). Cờ này để giữ lịch sử
phiên, và làm cookie chỉ dùng được ở tiến trình có bản chép: tệ hơn hôm nay.

**D. Bám tiến trình ở Caddy** (loại): không chữa kịch bản quản trị viên ở tiến trình khác, như đã nói.

**E. Vá Better Auth để phát tin thu hồi qua Pub/Sub** (loại): vá sâu vào thư viện, mất tin thì vẫn hở.

Chi phí mỗi request so sánh, phần chưa đo: A là hai vòng Redis trên loopback (bậc 2) hay mạng nội bộ (bậc 3); B là một câu
Postgres có index trên `session.token` cộng join. Theo hiểu biết chung chưa đo trên máy này, một `GET` Redis qua loopback
cỡ dưới 0,2 ms và một câu SELECT theo khoá chính trên Postgres cỡ 0,3–1 ms kể cả vòng mạng, nên khác biệt mỗi request nhỏ;
khác biệt lớn hơn nằm ở chỗ B lấy thêm một kết nối pool mỗi request. Mục 6 có phép đo để chốt.

### Chọn

A cho bậc 2 và 3, vì đúng hướng nhà cung cấp chỉ, không vá gì, và giữ bộ đếm cùng mã xác minh dùng chung. B là đường lùi
nếu chủ dự án không muốn đăng nhập phụ thuộc Redis (câu hỏi mở 1). Bậc 1 giữ `memory`.

### Thiết kế plugin `@erp2/app-plugin-caching-redis`

Theo khuôn bốn plugin Redis đã có ([redis-plugins.md](redis-plugins.md), [.agents/rules/redis-plugins.md](../../.agents/rules/redis-plugins.md)):
Server-only, đăng ký sau `CachingProvider` (provider lõi, nằm trong `server/app.ts`), không khai Token cho caching (dùng
`cachingToken` gốc), có Token riêng cho kênh báo xoá ở D8. Cấu hình:

```yaml
caching:
  default: redis
  providers:
    memory:
      driver: memory
    redis:
      driver: redis
      namespace: erp2-production
      connection:
        host: 127.0.0.1
        port: 6379
```

Mật khẩu qua `CACHING_REDIS_PASSWORD` trong `server/config/caching.ts`, như các plugin kia.

Hợp đồng `Cache`, `Counter`, `BloomFilter` lấy từ `node_modules/@nocobase/caching/dist/types.d.ts`. Khoá Redis là
`<namespace>:cache:<cacheNamespace>:<key>`. Giá trị lưu JSON (Better Auth tự chuỗi hoá phiên). `set` dùng `SET … PX ttl`;
`take` dùng `GETDEL` (Redis 6.2 trở lên); `Counter.increment` dùng một script Lua `INCRBY` rồi `PEXPIRE` chỉ khi kết quả
bằng đúng `amount`, đúng nghĩa "TTL chỉ áp khi tạo mới" của interface; `wrap` gộp các lần nạp đồng thời trong tiến trình
như driver memory, không khoá giữa tiến trình. `BloomFilter` hiện không ai dùng (chỉ plugin Authentication và Foundation
lấy `cachingToken`, grep trong `node_modules/@nocobase`): trả lỗi rõ "chưa hỗ trợ" thay vì làm nửa vời. Redis bắt buộc
`noeviction` và AOF như ba plugin kia; với `noeviction`, Redis đầy thì đăng nhập báo lỗi chứ không mất phiên âm thầm.

Hỏng Redis. Lỗi đọc hay ghi trả lỗi lên trên (không lùi về memory), nên trong lúc mất Redis các request đã đăng nhập trả
lỗi 5xx; đây là cùng mức "Redis là phụ thuộc bắt buộc" như việc nền và realtime, nhưng nặng hơn vì chạm mọi request (câu
hỏi mở 1). Có một chỗ phải xử lý riêng: Better Auth xoá token khỏi secondary storage sau transaction và chỉ ghi log khi lỗi
(`queueCachedUserSessionDeletion`, `onError` chỉ `logger.error`). Nếu thu hồi xảy ra đúng lúc Redis mất, dòng database đã
xoá nhưng bản chép trong Redis còn, và khi Redis trở lại bản chép đó được chấp nhận. Cách chặn: mỗi khi client Redis của
plugin nối lại sau một lần mất kết nối, trước khi cho đọc lại, plugin xoá mọi khoá của namespace `nocobase-auth` trừ các
khoá `verification:*` (quét bằng `SCAN` rồi `UNLINK`). Phiên sau đó đọc từ database, vốn đúng. Giá: sau mỗi lần Redis
chập chờn, các phiên đang mở đi đường database cho tới khi được làm mới (Better Auth không ghi lại bản chép khi đọc từ
database), tức tạm thời giống cách B.

Danh sách `active-sessions-<userId>` được Better Auth đọc rồi ghi lại không nguyên tử, nên hai tiến trình ghi cùng lúc có
thể làm rơi một token khỏi danh sách. Không hở: `revoked-sessions-before` vẫn chặn mọi phiên tạo trước lúc thu hồi.

### Vì sao chức năng không đổi

Đăng nhập, đăng xuất, thu hồi, khoá tài khoản, quyền và nhật ký giữ nguyên hành vi một tiến trình: cùng thư viện, cùng
khoá, chỉ chỗ chứa chung. Thứ duy nhất đổi là bộ đếm giới hạn của Better Auth tính chung cho cả app thay vì nhân N, tức
trở lại đúng con số 100 lần mỗi 10 s như khi chạy một tiến trình. Phiên đang có trong bộ nhớ lúc chuyển sang Redis không
mất: lần đầu trượt Redis thì đọc database (đúng `storeSessionInDatabase`).

### Test chứng minh (D2)

Viết trước khi làm D1, để thấy nó đỏ với `memory` và xanh với `redis`. Một file `tests/server/multiprocess-auth.test.ts`
dựng hai ứng dụng thật bằng `createAppTest` trên cùng một database và cùng namespace Redis thử, mỗi ứng dụng có container
và caching riêng như hai tiến trình (chưa kiểm `createAppTest` cho hai app chung database; không được thì dùng fixture chạy
như `pnpm start` mà plugin queue-redis đã có). Các case:

1. Đăng nhập ở A, gọi một route có `auth.required()` ở A được 200. Quản trị viên thu hồi phiên người đó ở B. Gọi lại ở A
   phải 401. Với `memory` case này phải đỏ.
2. Như trên nhưng người dùng tự đăng xuất bằng chính cookie đó ở B; gọi ở A phải 401.
3. Đối chứng: khoá tài khoản ở B, gọi ở A là 401 (đã đúng hôm nay, giữ để không lùi).
4. Gọi sai mật khẩu xen kẽ A và B quá giới hạn; lần vượt bị 429 bất kể tiến trình nào (chạy với `rateLimit.enabled`).
5. Mã xác minh tạo ở A (gọi `internalAdapter.createVerificationValue`) đọc được ở B.
6. Mất Redis giữa chừng rồi trở lại: thu hồi lúc mất, sau khi nối lại phiên bị thu hồi không vào được.

### Ngân sách, đo, rủi ro

Ngân sách: phần xác thực mỗi request không quá 1 ms p95 phía server ở bậc 2, không thêm câu SQL so với hôm nay. Đo: mục 6,
phép đo M1. Rủi ro: Redis thành phụ thuộc của mọi request; thời gian sống phiên trong Redis bằng hạn phiên (7 ngày), bộ nhớ
Redis cỡ vài KB mỗi phiên. Lùi lại: đặt `caching.default: memory` và khởi động lại; phiên vẫn ở database nên người dùng
không bị đăng xuất.

## 2. Snowflake `workerId`

### Vấn đề và bằng chứng

`server/config/snowflake.ts:11` mặc định `workerId: 0`, `config.yml:202` ghi cứng 0. `@nocobase/snowflake` 1.0.0-beta.4
(`dist/snowflake.js`) dựng mã 53 bit gồm giây, 5 bit worker và 16 bit thứ tự: `workerId` chỉ từ 0 tới 31, không phải 0
tới 1023 như mô tả biến môi trường trong `server/config/snowflake.ts` (mô tả sai, cần sửa). Thứ tự quay về 0 mỗi giây
mới, nên hai tiến trình cùng worker 0 sinh mã đầu tiên của mỗi giây trùng nhau gần như chắc chắn khi cả hai cùng ghi.

Mã snowflake dùng ở đâu: khoá chính của dòng nhật ký (`server/providers/audit.ts:47-49`) và mọi mã Better Auth tạo (user,
session, account, verification, API key, device code), vì provider đặt `generateId` bằng `idGenerator.generateString()`
(`providers/authentication.js:176`). Trùng khoá chính thì INSERT lỗi. Nhật ký nằm trong cùng transaction với thao tác nghiệp
vụ, nên hậu quả là thao tác của người dùng thất bại ngẫu nhiên, và đăng nhập thất bại ngẫu nhiên. Không mất dữ liệu âm
thầm, nhưng là lỗi người dùng thấy.

Lõi có chỗ cắm sẵn: `idGeneratorImplementationToken` của `@nocobase/app-server/id-generator`, một implementation đồng bộ
có `initialize()` bất đồng bộ được gọi trước khi consumer boot (`dist/id-generator/token.d.ts`, `provider.js`).

### Các cách

Twitter khi công bố Snowflake chọn worker lúc khởi động qua ZooKeeper, cho phép ghi đè bằng file cấu hình
([Announcing Snowflake](https://blog.x.com/engineering/en_us/a/2010/announcing-snowflake)). Ba cách cho app này:

- **Số cố định theo tiến trình.** pm2 cấp `NODE_APP_INSTANCE` (đổi tên được bằng `instance_var`), duy nhất và giữ nguyên
  qua restart và scale ([pm2 Environment](https://pm2.keymetrics.io/docs/usage/environment)). Đơn giản, nhưng nhiều máy thì
  mỗi máy lại đánh từ 0, và lệnh CLI mở app (`pnpm nocobase …` chạy seed, tạo người dùng) cũng sinh mã với worker 0.
- **Lease trên Redis.** Lúc `initialize()`, giữ khoá `<namespace>:snowflake:worker:<id>` bằng `SET NX PX`, gia hạn định kỳ;
  không giữ được thì không sinh mã. Tự xử lý mọi dạng chạy, kể cả CLI.
- **Lease trong Postgres** (bảng có hạn). Không phụ thuộc Redis, nhưng `initialize()` có thể bị gọi từ hook của migration
  và seed trước khi bảng lease tồn tại; vướng thứ tự khởi động.

### Chọn

Lease trên Redis có số ưu tiên, một cơ chế cho cả hai bậc. Tiến trình có `SNOWFLAKE_WORKER_ID` thì chỉ giữ đúng số đó;
số đó đang bị giữ thì từ chối khởi động với lỗi nói rõ ai giữ (bắt được cấu hình trùng ngay khi deploy, không đợi INSERT
lỗi). Tiến trình không đặt số (lệnh CLI) thì lấy số trống đầu tiên trong dải 24–31. Dải gợi ý: bậc 2 dùng 0–7 cho tiến
trình server; bậc 3 mỗi máy một dải tám số (máy 1 là 0–7, máy 2 là 8–15, máy 3 là 16–23), đặt trong ecosystem của từng
máy. Bậc 1 không cần lease (một tiến trình), giữ cấu hình hiện tại.

Chi tiết an toàn: TTL 30 s, gia hạn mỗi 10 s. Trước mỗi lần sinh mã, implementation so đồng hồ đơn điệu với mốc gia hạn
thành công gần nhất (tính từ lúc gửi lệnh, nên thận trọng); quá 25 s mà chưa gia hạn được thì `generate()` ném lỗi cho
tới khi giữ lại được số. Vậy hai tiến trình không bao giờ cùng giữ một số, kể cả khi event loop bị giữ lâu hay Redis mất,
đổi lại trong lúc mất Redis quá 25 s thì thao tác cần mã mới (ghi nhật ký, đăng nhập) lỗi. Lúc tắt thì xoá khoá có so
giá trị. Đồng hồ lùi: thư viện đã ném lỗi khi giây lùi; cần NTP chạy chế độ slew (hiểu biết chung, chưa kiểm cấu hình
máy).

Đặt ở đâu: một provider của app đăng ký `idGeneratorImplementationToken` trong `register()`, dùng cùng kết nối Redis đã cấu
hình cho concurrency (cùng server, cùng namespace). Nó là logic của app, không cần plugin riêng.

### Chức năng không đổi, test, lùi

Định dạng mã không đổi (vẫn cùng bố cục, chỉ bit worker khác), nên mã cũ và mới sắp theo thời gian như trước. Test: hai
implementation trên một Redis thử, cùng số ưu tiên thì cái sau từ chối; giết cái đầu (không gọi tắt) thì sau 30 s cái sau
giữ được; mô phỏng mất gia hạn thì `generate()` ném lỗi; sinh 100.000 mã trên bốn instance khác số không trùng. Lùi lại:
bỏ provider, quay về số cố định qua `SNOWFLAKE_WORKER_ID` cho từng tiến trình (cần kiểm biến môi trường thắng giá trị ghi
trong `config.yml`, vì `config.yml` đang ghi `workerId: 0`).

## 3. Pool database và PgBouncer

### Vấn đề và bằng chứng

`server/config/database.ts` không đặt `pool`, nên knex dùng mặc định `min: 2, max: 10`
(`knex/lib/client.js:230`) và chờ lấy kết nối tối đa 60 s (`DEFAULT_ACQUIRE_TIMEOUT`, `client.js:253`). Cùng 10 kết nối
đó phục vụ request, Delivery thông báo (8 cùng lúc mỗi tiến trình), Excel (1), việc kéo theo của quy trình (1), các lượt
quét, và tìm kiếm chung mở một transaction riêng cho mỗi loại chứng từ, chạy song song hết
(`server/documents/global-search.ts:115-128,166-171`). Thêm một nguồn chưa ai nhắc: realtime kiểm lại phiên của từng
WebSocket mỗi 15–30 s (có jitter), gom tất cả kết nối tới hạn trong một `Promise.all` mỗi giây
(`node_modules/@nocobase/realtime/dist/server/service.js:97-99,536-560`), mỗi lần là một `getSession` đầy đủ gồm câu
`disabledAt` (`providers/authentication.js:52-66`). Với 5.000 kết nối chia bốn tiến trình web, mỗi tiến trình mỗi giây bắn
khoảng 55 câu cùng lúc vào pool 10 (phép chia, chưa đo).

Cấu hình `pool` đi được tới knex: `pool?: Knex.PoolConfig` có trong cấu hình kết nối (`@nocobase/db/dist/src/database/config.d.ts:189`)
và `createKnexClient` truyền nó vào (`database/internal/knex/client.js:8`).

Kiểm thứ gắn phiên, để biết PgBouncer chế độ transaction có dùng được không. PgBouncer ở chế độ này chỉ giao kết nối
server trong một transaction, nên `SET` cấp phiên, advisory lock cấp phiên, `LISTEN` và `PREPARE` bằng SQL không dùng
được; prepared statement cấp giao thức chạy được từ 1.21 khi `max_prepared_statements` khác 0
([PgBouncer features](https://www.pgbouncer.org/features.html), [Crunchy Data](https://www.crunchydata.com/blog/prepared-statements-in-transaction-mode-for-pgbouncer)).
Kết quả kiểm trong code đã cài:

- Prepared statement có tên: không. knex gửi `{ text, values }` không có `name` (`knex/lib/dialects/postgres/index.js:266-279`),
  và không chỗ nào trong `@nocobase/db`, `@nocobase/db-postgres` hay `server/` gọi `.options({ name })`.
- Advisory lock: không có trong `@nocobase/db`, `@nocobase/jobs`, plugin của app hay `server/`. Khoá migration và seed là
  một dòng trong bảng `__nocobase_migration_lock` có nhịp tim 5 s, hết hạn 30 s
  (`@nocobase/db/dist/src/migration/internal/lock.js:9-19`), không gắn phiên. (Plugin Knowledge có `pg_advisory_xact_lock`,
  loại cấp transaction, và app không đăng ký plugin đó.)
- `SET`: tìm kiếm chung dùng `SET LOCAL statement_timeout` (`global-search.ts:127`), hợp lệ. Có một `SET` cấp phiên: knex
  chạy `set search_path to "public"` mỗi khi mở kết nối mới (`knex/…/postgres/index.js:112,218`), vì
  `@nocobase/db-postgres` mặc định `schema: ['public']` (`dist/src/index.js:144`). Mọi client đặt cùng một giá trị và cũng
  là mặc định của Postgres, nên vô hại sau PgBouncer; chỉ hỏng nếu sau này có kết nối đặt schema khác.
- `LISTEN/NOTIFY`: không ai dùng; realtime và việc nền đi qua Redis.
- Đọc theo luồng: `@nocobase/db-postgres` có `pg-query-stream` (cursor). Cursor chạy trong một câu (giao thức mở rộng, giữ
  kết nối tới khi xong) nên theo lý thuyết qua được chế độ transaction; chưa kiểm thực tế, và chưa kiểm app có đường nào
  gọi `Repository.stream` không (grep `server/` không thấy).

### Các cách và chọn

Kích thước pool. Wiki Postgres và các thảo luận trên pgsql-general cho điểm khởi đầu: số kết nối đang làm việc tốt nhất
quanh `số lõi × 2 + số đĩa hiệu dụng`, chỉ đếm kết nối bận, rồi thử quanh con số đó
([Number Of Database Connections](https://wiki.postgresql.org/wiki/Number_Of_Database_Connections); HikariCP
[About Pool Sizing](https://github.com/brettwooldridge/HikariCP/wiki/About-Pool-Sizing) nhắc lại cùng công thức). Tổng
kết nối là pool × số tiến trình ([node-postgres: Pool sizing](https://node-postgres.com/guides/pool-sizing)).

Tách pool cho việc nền. Plugin Notification và các consumer khác lấy kết nối từ `database.connection()` mặc định; muốn
chúng dùng pool khác trong cùng tiến trình thì phải vá. Cách sạch là tách tiến trình: tiến trình nền (D5) có pool riêng của
nó, tiến trình web không chạy Delivery nên pool web chỉ phục vụ request.

Chọn (D6):

- Tiến trình web: `max: 10`, `acquireTimeoutMillis: 10000`. Request chờ pool quá 10 s thì lỗi rõ thay vì treo 60 s; ở tải
  bình thường không request nào chạm ngưỡng này nên hành vi không đổi. Giới hạn song song của tìm kiếm chung theo B4 của
  [perf-background.md](perf-background.md) (người điều phối chốt khi nghiệm thu, 2026-11-23): K đọc từ cấu hình, 3 khi
  pool 10, đồng hồ mỗi loại tính từ lúc có kết nối, cả request hạn 1,2 s. Bản trước của mục này đề xuất 4 loại; K phải đo
  lại (M3).
- Tiến trình nền: `max: 14` = 8 Delivery + 1 Excel + 1 quy trình + 4 cho quét và lịch. Nâng concurrency của Delivery thì
  nâng pool cùng lúc, như [.agents/rules/notifications.md](../../.agents/rules/notifications.md) đã dặn.
- Bậc 2, máy 8 vCPU chung Postgres: ba tiến trình web và một tiến trình nền là 3 × 10 + 14 = 44 kết nối, dưới
  `max_connections` mặc định 100, cộng phần cho CLI và giám sát. Không cần PgBouncer (D7). Số kết nối bận thực tế sẽ thấp
  hơn nhiều; pool chỉ là trần.
- Bậc 3: hai máy app, mỗi máy bốn web và một nền là 2 × (40 + 14) = 108, vượt 100. Đặt PgBouncer chế độ transaction trên
  máy Postgres, `default_pool_size` khởi đầu bằng 2–3 × số lõi của máy Postgres, `max_client_conn` đủ cho tổng pool của các
  máy app ([PgBouncer config](https://www.pgbouncer.org/config.html); [Heroku: PgBouncer best practices](https://devcenter.heroku.com/articles/best-practices-pgbouncer-configuration)).
  Khoá migration bằng dòng bảng và `SET LOCAL` chạy được qua đó như đã kiểm. Migration có DDL dài nên chạy thẳng vào
  Postgres (cổng riêng) chứ không qua PgBouncer, để `statement_timeout` của pool không cắt ngang (hiểu biết chung).

Kiểm phiên WebSocket: không vá realtime. Đo M4 trước; nếu đợt kiểm phiên làm request chờ pool, nâng
`realtime.sessionCheckIntervalMs` (đã có trong `config.yml`) lên 60 s. Đổi này làm phiên bị thu hồi bị cắt WebSocket chậm
hơn tối đa 60 s, còn mọi request HTTP vẫn bị chặn ngay; phải được chủ dự án đồng ý vì là thay đổi người dùng thấy.

### Chức năng không đổi, đo, rủi ro

Kích thước pool và tiến trình nền không đổi kết quả của thao tác nào; thứ tự thông báo vẫn do BullMQ và plugin quyết. Giới
hạn tìm kiếm chung chỉ đổi lúc các loại bắt đầu chạy. Rủi ro: tiến trình nền thiếu pool khi Delivery cộng Excel cộng quét
cùng lúc; đo M2 và theo dõi số chờ pool. Lùi: bỏ `pool` khỏi cấu hình là về mặc định.

## 4. Cache trong bộ nhớ của từng tiến trình

Lưới an toàn chung: Redis Pub/Sub chỉ giao tối đa một lần, tiến trình đang mất kết nối hay đang khởi động lại thì mất tin
([Redis Pub/Sub](https://redis.io/docs/latest/develop/pubsub/)); Upstash gặp đúng chuyện này với cache sao chép
([Upstash](https://upstash.com/blog/replicated-cache-backed-by-redis)). Nên mỗi cache được báo xoá vẫn giữ hạn đọc lại
hay kiểm phiên bản của nó, và tiến trình nào nối lại kênh sau một lần mất thì xoá sạch mọi cache đã đăng ký với kênh. Client-side
caching của Redis (`CLIENT TRACKING`) không hợp vì các cache này giữ dữ liệu Postgres, không phải khoá Redis
([Redis client-side caching](https://redis.io/docs/latest/develop/reference/client-side-caching/)).

Kênh báo xoá (D8): Token `cacheInvalidationToken` của plugin caching-redis, `publish(cache, key?)` và
`subscribe(cache, onKey, onReset)`. Kênh `<namespace>:cache-invalidate`, một kết nối subscriber riêng mỗi tiến trình. Phát
sau khi transaction commit; phát lỗi thì ghi log, lưới hạn đọc lại lo phần còn lại. Khi caching là `memory` (bậc 1), Token
vẫn có và chỉ gọi listener trong tiến trình, nên code của app không rẽ nhánh theo bậc.

| Cache (architecture.md mục 4)                          | Quyết định                            | Vì sao                                                                                                                                                        |
| ------------------------------------------------------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cây tổ chức (`server/organization/service.ts:225-248`) | giữ nguyên                            | đã đúng ngay nhờ câu `SELECT version` mỗi request; báo xoá chỉ bớt được câu đó (perf-database xét)                                                            |
| Mẫu số và cài đặt đánh số, 30 s                        | báo xoá theo loại, giữ 30 s làm lưới  | quản trị viên sửa mẫu ở B rồi tạo chứng từ ở A trong 30 s thì A dùng mẫu cũ: một tiến trình không có hiện tượng này, nên là thay đổi người dùng thấy          |
| Cài đặt thông báo, 5 s                                 | báo xoá, giữ 5 s                      | tắt một kênh ở B thì A vẫn gửi tối đa 5 s; Delivery đọc cài đặt mỗi lần nên thêm câu kiểm phiên bản là thêm vào mỗi Delivery                                  |
| Giới hạn gửi thử thông báo, 10 lần mỗi 10 phút         | chuyển sang `caching.getCounter` (D9) | N tiến trình thì giới hạn thành N × 10; Counter tự dùng Redis khi D1 bật. Cửa sổ trượt thành cửa sổ cố định 10 phút, ngưỡng không đổi                         |
| Chỉ mục người (`server/users/directory.ts`)            | giữ nguyên                            | đã đúng ngay nhờ câu dấu; chi phí bộ nhớ là việc của perf-database                                                                                            |
| Tên API key trong nhật ký, 5 phút                      | báo xoá khi đổi tên key, giữ 5 phút   | rẻ, và bỏ được chuyện tên cũ hiện 5 phút ở tiến trình khác                                                                                                    |
| Danh sách module của bộ lọc Nhật ký, 60 s              | giữ nguyên                            | module mới chỉ xuất hiện khi deploy, lúc đó mọi tiến trình khởi động lại                                                                                      |
| Phiên bản luồng duyệt, tham số quy trình               | giữ nguyên                            | dữ liệu bất biến                                                                                                                                              |
| Giới hạn `/api/clientErrors`                           | chuyển sang `caching.getCounter` (D9) | cùng lý do với gửi thử; đây là chống spam nên lệch N lần cũng chịu được, nhưng chuyển thì không tốn gì thêm                                                   |
| Sổ đăng ký loại, kiểu nhật ký, kịch bản                | giữ nguyên                            | dựng từ code, giống nhau ở mọi tiến trình cùng bản build                                                                                                      |
| Ghi nhớ theo request                                   | giữ nguyên                            | sống trong một request                                                                                                                                        |
| Caching lõi, phiên, mã xác minh, bộ đếm Better Auth    | sang Redis (D1)                       | mục 1                                                                                                                                                         |
| Session lõi (`session.default: memory`)                | giữ nguyên                            | i18n chỉ đọc (`@nocobase/i18n/dist/server/middleware.js:8-20`), không thấy ai ghi; khi có người ghi thì đổi sang store `redis` có sẵn của `@nocobase/session` |
| Bộ phân giải collection dùng chung (bản vá db)         | giữ nguyên                            | builder và metadata đổi đã an toàn qua phiên bản metadata; DDL thô từ tiến trình khác xử lý bằng cách deploy ở mục 5                                          |
| Kết nối WebSocket                                      | giữ nguyên                            | broker Redis lo phát chéo                                                                                                                                     |

Chức năng không đổi: với báo xoá, mọi tiến trình thấy thay đổi gần như ngay, đúng như một tiến trình; khi mất tin thì
chậm tối đa bằng hạn cũ, tức không tệ hơn hôm nay. Test: hai ứng dụng, sửa mẫu số ở B rồi lập số ở A ngay phải ra mẫu mới;
ngắt subscriber của A, sửa ở B, nối lại thì A đọc lại (case reset).

## 5. Cách chạy nhiều tiến trình

### pm2 fork nhiều cổng sau Caddy (D4)

Node cluster (thứ pm2 cluster dùng) chia kết nối theo vòng tròn từ tiến trình chủ ([Node.js cluster](https://nodejs.org/api/cluster.html);
[pm2 Cluster Mode](https://pm2.keymetrics.io/docs/usage/cluster-mode/)). Với app này nó vướng ba chỗ. Thứ nhất,
`ecosystem.config.js` cố ý chạy `script: 'node'` với `interpreter: 'none'` vì wrapper của pm2 làm `import.meta.main` sai
và `standalone.js` không khởi động (`server/standalone.ts` dòng cuối); chế độ cluster cũng nạp script qua wrapper, nên phải
đổi điểm vào. Thứ hai, telemetry nạp bằng `--import` trước ESM. Thứ ba, mọi worker cluster chung môi trường, nên vai trò
web hay nền và số snowflake phải suy từ `NODE_APP_INSTANCE`.

Chọn: mỗi tiến trình là một mục riêng trong `ecosystem.config.js` chế độ fork, mỗi mục có `APP_SERVER_PORT`,
`SNOWFLAKE_WORKER_ID` và vai trò riêng. Caddy chia tải với health check, như lần chạy thử hai tiến trình đã làm:

```text
reverse_proxy 127.0.0.1:13101 127.0.0.1:13102 127.0.0.1:13103 {
  lb_policy least_conn
  lb_try_duration 5s
  health_uri /main/api/healthz
  health_interval 5s
}
```

([Caddy reverse_proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)). Bám tiến trình không cần cho
phiên (phiên ở database và Redis) và không cần cho realtime (broker Redis, giao thức WebSocket riêng không có long-polling;
[Socket.IO: multiple nodes](https://socket.io/docs/v4/using-multiple-nodes) chỉ cần sticky vì long-polling). `least_conn`
hợp với WebSocket sống lâu; muốn giảm nối lại khi một tiến trình khởi động lại thì dùng `lb_policy cookie` như
[redis-plugins.md](redis-plugins.md) đã thử.

Khởi động lại từng tiến trình một: với fork, `pm2 reload` chỉ là restart, nên deploy lần lượt từng mục; Caddy thử tiến
trình khác trong `lb_try_duration` khi một cổng chưa sẵn sàng. `kill_timeout` của pm2 mặc định 1,6 s, quá ngắn để BullMQ
trả job đang chạy và realtime đóng socket; đặt khoảng 30 s cho tiến trình nền và 10 s cho tiến trình web (giá trị khởi đầu,
đo lúc thử). Mỗi tiến trình cần một `service.instance.id` riêng trong telemetry để SigNoz tách được số đo theo tiến trình
(chưa kiểm SDK hiện đặt gì).

### Tiến trình chỉ chạy việc nền (D5)

`@nocobase/jobs` cho từng executor chọn `setup({ consume: false })`: producer không chạy task
(`node_modules/@nocobase/jobs/README.md:158,226`). Nhưng đó là lựa chọn của từng consumer: provider của app gọi `setup()`
không tham số (`server/providers/excel.ts:211,221`, `approval.ts:180`, `assignment.ts:162`, `audit.ts:104,117`,
`submission.ts:56`), plugin Notification cũng vậy (`app-plugin-notification/dist/server/manager.js:104`), plugin Mail cũng
vậy (`app-plugin-mail/dist/server/runtime.js:111`). Plugin Scheduler có cờ `consume` nhưng chỉ lấy từ chế độ khởi động
`sync-only` (`app-plugin-scheduler/dist/server/providers/scheduler.js:38-39`). Không có công tắc chung theo tiến trình.

Chọn: thêm công tắc ở tầng adapter, trong plugin của chính app `@erp2/app-plugin-jobs-redis`. Một khoá cấu hình cấp tiến
trình, `JOBS_REDIS_CONSUME=false` (ánh xạ trong `server/config/jobs.ts`), làm `consume()` của backend job
(`packages/app-plugin-jobs-redis/server/job/backend.ts:203`) và backend lịch (`schedule/backend.ts:230`) không tạo BullMQ
Worker. Queue vẫn mở để tiến trình web xếp việc; job scheduler vẫn được ghi (upsert, ghi trùng vô hại). Một chỗ sửa phủ cả
app, Notification, Scheduler và Mail, không vá plugin `@nocobase/*`. Mọi tiến trình vẫn đăng ký đủ handler như README của
jobs yêu cầu, nên tiến trình nào bật nhận cũng chạy được mọi việc.

Cần kiểm khi làm: sự kiện `ScheduleStart/End` và lịch sử lượt chạy của Scheduler chỉ ghi ở tiến trình chạy việc (đúng ý);
huỷ một task Excel đi tới đúng tiến trình đang chạy nó; trang "Việc nền" vẫn liệt kê worker đúng.

Vai trò bậc 2: ba tiến trình web (`JOBS_REDIS_CONSUME=false`, nằm trong upstream Caddy) và một tiến trình nền (nhận việc,
không nằm trong upstream, vẫn nghe một cổng riêng để pm2 và health check theo dõi). Muốn bền hơn thì chạy hai tiến trình
nền: tiến trình chết thì việc của nó được tiến trình kia chạy lại sau 30–90 s như đã đo. Bậc 3: mỗi máy app một tiến trình
nền. Excel vẫn concurrency 1 mỗi tiến trình nền; tăng hay không là việc của [perf-background.md](perf-background.md).

### Vòng hẹn giờ ở mỗi tiến trình

Plugin Notification soát Delivery mỗi 30 s, cố ý ở mọi tiến trình, lease của Delivery chặn trùng
(`notification-reconcile-job.js:9-16`). Plugin Mail kích relay mỗi 1 s và quét đồng bộ mỗi 60 s ngay sau `setup()`
(`runtime.js:111-115`), relay gồm quét gỡ tài khoản và đẩy outbox (`runtime.js:277-292`). Scheduler soát lượt bắn mỗi 60 s
khi `consume` đúng (`scheduler.js:59`). Realtime kiểm phiên WebSocket như mục 3. Tất cả chạy nhân theo số tiến trình,
trừ realtime (theo số kết nối, nằm ở tiến trình web).

Không vá plugin nào cho các vòng này: đều đã an toàn khi chạy song song (lease, relay idempotent), và chi phí là vài câu
mỗi giây mỗi tiến trình. Phải đo M5 để biết vòng Mail 1 s tốn bao nhiêu câu khi `mail.providers` rỗng; nếu đáng kể và app
không dùng Mail thì gỡ đăng ký plugin Mail là cách rẻ nhất (quyết định của chủ dự án, vì Mail đang được đăng ký).

### Migration khi nhiều tiến trình khởi động cùng lúc (D10)

Khoá migration của `@nocobase/db` là một dòng bảng có nhịp tim; tiến trình thứ hai chờ tối đa 30 s rồi báo
`TaskLockBusyError` (`lock.js:9-19`). Seed có khoá riêng cùng kiểu (`seed/seeder.js:49`). Nên hai tiến trình khởi động
cùng lúc không chạy migration hai lần; nhưng migration dài hơn 30 s làm các tiến trình còn lại thất bại khởi động và pm2
khởi động lại chúng. Thêm nữa, DDL thô do tiến trình khác chạy buộc phải khởi động lại server
([.agents/rules/database.md](../../.agents/rules/database.md) mục "What it does not cover").

Chọn: quy trình deploy chạy `pnpm nocobase db apply` một lần (thẳng vào Postgres) trước, rồi khởi động lại các tiến trình
lần lượt. `autoRun` vẫn bật: khi deploy đúng quy trình nó không còn gì để chạy, khi ai đó quên bước đầu thì khoá vẫn giữ
an toàn. Vì các tiến trình cũ còn chạy trong lúc migration áp vào, migration phải tương thích ngược với bản code đang chạy
(thêm trước, bỏ sau); bản nào không làm được thì dừng hết tiến trình trước khi apply. Điều này nên được ghi vào
`.agents/skills`/rules khi làm, không phải ở đây.

## 6. Các phép đo cần làm

Làm trên máy riêng (không phải máy dev 8 GB dùng chung), Postgres 17, Redis cùng bản đang dùng, dữ liệu 100.000 chứng từ
của build-decisions.md, chạy bản build. Mỗi phép đo ghi p50, p95, số câu SQL và số lệnh Redis.

- M1, chi phí xác thực mỗi request: `GET` một route nhẹ có `auth.required()` 10.000 lần ở 10 và 50 đồng thời, ba cấu hình:
  caching memory, caching redis (D1), không secondary storage (B). Trên bậc 3 lặp lại với Redis và Postgres ở máy khác.
- M2, chờ pool khi có đợt thông báo: gửi 2.500 Delivery trong lúc 50 người giả lập mở danh sách chứng từ; đo thời gian
  chờ lấy kết nối (bọc `acquire` của tarn hoặc đọc `numPendingAcquires`) ở hai cách chạy: một tiến trình làm hết, và web
  tách nền.
- M3, tìm kiếm chung: 5, 10, 20 loại, giới hạn song song 2, 4, 8, cùng lúc 20 người gõ; đo số loại báo hết giờ và độ trễ
  request khác.
- M4, kiểm phiên WebSocket: 1.000 và 5.000 kết nối giả lập trên ba tiến trình web; đo độ trễ request thường trong giây có
  đợt kiểm và độ trễ event loop.
- M5, vòng hẹn giờ khi rảnh: bật `log_statement = 'all'` trên Postgres thử, để app rảnh 5 phút với bốn tiến trình, đếm câu
  theo nguồn (Mail, Notification, Scheduler).
- M6, migration đua: khởi động bốn tiến trình cùng lúc trên database cần một migration giả kéo dài 45 s; xác nhận chỉ một
  lần chạy và các tiến trình còn lại lên được sau khi pm2 khởi động lại.
- M7, Snowflake: bốn tiến trình cùng ghi nhật ký liên tục 10 phút, không có lỗi trùng khoá; giết một tiến trình rồi khởi
  động lại ngay với cùng số.

## 7. Câu hỏi còn mở

1. Chủ dự án chấp nhận đăng nhập phụ thuộc Redis không (D1)? Nếu không, dùng cách B: mỗi request thêm một câu SQL và bộ
   đếm của Better Auth lệch theo số tiến trình; còn phải kiểm có tắt được secondary storage từ `server/config/auth.ts`
   không hay phải vá plugin.
2. NocoBase có bản thương mại của driver caching Redis không (như `@nocobase/app-plugin-jobs-redis` thương mại mà
   `config.yml` nhắc)? Có thì cân nhắc dùng thay vì viết mới; chưa tìm thấy trong `node_modules`.
3. Nâng `realtime.sessionCheckIntervalMs` nếu M4 cho thấy nghẽn: chấp nhận WebSocket của phiên bị thu hồi bị cắt chậm hơn
   không?
4. App có dùng plugin Mail không? Không thì gỡ đăng ký bớt vòng 1 s ở mọi tiến trình.
5. Bậc 3 có cần nhiều hơn 24 tiến trình server không? Bố cục Snowflake của NocoBase chỉ có 32 worker; vượt thì phải đổi
   implementation (chỗ cắm `idGeneratorImplementationToken` cho phép, nhưng bố cục mã sẽ khác).
6. Redis vẫn là một máy, không Sentinel hay Cluster (chỗ nghẽn 13). D1 và D3 làm Redis quan trọng hơn; có cần thiết kế dự
   phòng Redis ở bậc 3 không là việc vận hành, chưa thuộc tài liệu này.

## Nguồn

- [Better Auth: Database, secondary storage](https://better-auth.com/docs/concepts/database)
- [Better Auth: Session management](https://better-auth.com/docs/concepts/session-management)
- [`@better-auth/redis-storage` README](https://cdn.jsdelivr.net/npm/@better-auth/redis-storage@1.6.11/README.md)
- [Twitter: Announcing Snowflake](https://blog.x.com/engineering/en_us/a/2010/announcing-snowflake)
- [pm2: Environment variables, `instance_var`](https://pm2.keymetrics.io/docs/usage/environment)
- [pm2: Cluster mode](https://pm2.keymetrics.io/docs/usage/cluster-mode/)
- [Node.js: cluster](https://nodejs.org/api/cluster.html)
- [Caddy: reverse_proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)
- [PgBouncer: features](https://www.pgbouncer.org/features.html)
- [PgBouncer: configuration](https://www.pgbouncer.org/config.html)
- [Crunchy Data: Prepared statements in transaction mode for PgBouncer](https://www.crunchydata.com/blog/prepared-statements-in-transaction-mode-for-pgbouncer)
- [Heroku: PgBouncer best practices](https://devcenter.heroku.com/articles/best-practices-pgbouncer-configuration)
- [PostgreSQL wiki: Number of database connections](https://wiki.postgresql.org/wiki/Number_Of_Database_Connections)
- [HikariCP: About pool sizing](https://github.com/brettwooldridge/HikariCP/wiki/About-Pool-Sizing)
- [node-postgres: Pool sizing](https://node-postgres.com/guides/pool-sizing)
- [Redis: Pub/Sub](https://redis.io/docs/latest/develop/pubsub/)
- [Redis: Client-side caching](https://redis.io/docs/latest/develop/reference/client-side-caching/)
- [Upstash: Local replicated cache with Redis](https://upstash.com/blog/replicated-cache-backed-by-redis)
- [Socket.IO: Using multiple nodes](https://socket.io/docs/v4/using-multiple-nodes)
