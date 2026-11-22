# Plugin Redis của ứng dụng

Chủ dự án muốn có plugin riêng tương đương các gói Redis thương mại của NocoBase. Mỗi plugin là một package dưới
`packages/`, mỗi phiên làm một mục riêng ở file này; mục nào cũng tự đủ để đọc riêng. Quy tắc dùng chung ở
[.agents/rules/redis-plugins.md](../../.agents/rules/redis-plugins.md).

## Jobs trên Redis (`@erp2/app-plugin-jobs-redis`)

Package `packages/app-plugin-jobs-redis/`, chỉ có phần Server. Nó đăng ký adapter `redis` vào dịch vụ
`@nocobase/jobs` qua điểm mở công khai: provider lấy `jobExecutorServiceToken` trong `register()` rồi gọi
`registerImplementation('redis', …)` với `resolve`, `createJobExecutor`, `createScheduleExecutor`. Phần dùng chung
(`BackendJobExecutor`, `BackendScheduleExecutor`) vẫn của `@nocobase/jobs`; plugin chỉ viết hai `JobBackend` và
`ScheduleBackend` trên BullMQ. Không ai trong ứng dụng phải đổi code: mọi consumer (sweep duyệt và giao việc, Excel,
thông báo, Scheduler, audit outbox, mutation receipts) vẫn gọi `getJobExecutor` / `getScheduleExecutor` như cũ.

### Nguồn tham khảo

- Hợp đồng và mã gốc: mã Redis mã nguồn mở của `@nocobase/jobs` trước commit `a0b45681ee` (2026-10-29), các file
  `packages/libs/jobs/src/job/redis/backend.ts`, `src/schedule/redis/backend.ts`, `src/config.ts` và bộ test cùng
  tên. Mỗi file dẫn xuất ghi lại commit và đường dẫn. Không lấy hay bắt chước gói thương mại.
- Hợp đồng hiện tại: `@nocobase/jobs` 1.0.0-beta.6 đã cài (`JobsImplementation`, `JobBackend`, `ScheduleBackend`,
  cấu hình `jobs.default` + `jobs.backends`). Mã tham khảo được chuyển sang hợp đồng này.
- Thiết kế vận hành: Frappe (MIT) `frappe/utils/background_jobs.py`, `frappe/utils/scheduler.py` và bốn doctype
  `RQ Job`, `RQ Worker`, `Scheduled Job Type`, `Scheduled Job Log`. Chỉ lấy ý tưởng, viết lại bằng TypeScript.

### Ngữ nghĩa giữ nguyên theo README của `@nocobase/jobs`

- Định danh vật lý: kết nối Redis, BullMQ `prefix` = `namespace` (mặc định tên ứng dụng), queue việc thường
  `jobs/<base64url(JSON.stringify([scope]))>`, queue lịch là chính `scope`. Tên cấu hình không nằm trong key, nên đổi
  tên backend hay đổi `jobs.default` không bỏ rơi việc đang chờ.
- Việc thường: mỗi `addJob` là một job BullMQ id ngẫu nhiên, `attempts` lấy từ cấu hình. Thiếu handler thì hỏng một
  lần không thử lại (`UnrecoverableError`). Tiến độ ghi vào BullMQ progress rồi mới phát `JobProgress`.
- Ngắt quãng: handler ném `JobInterruptedError` (hay `signal.throwIfAborted()`) khi signal đã huỷ thì job được trả về
  hàng chờ bằng `moveToWait(token)` mà không tốn lượt thử; process khác hoặc lần khởi động sau chạy lại. Process chết
  đột ngột thì BullMQ tự thu hồi khi khoá hết hạn (stalled check). Cả hai đường đều có thể chạy lại việc đã có tác dụng,
  nên handler vẫn phải idempotent theo `jobId`.
- Lịch: mỗi rule là một BullMQ job scheduler; mỗi lượt bắn chỉ một worker nhận, nên nhiều process chung một lịch vẫn
  bắn đúng một lần mỗi tick. Rule không đổi thì không ghi lại (phần so sánh nằm ở executor dùng chung).
- Retention: `removeOnComplete` mặc định `{ count: 1000 }`, `removeOnFail` mặc định `{ age: 604800 }` (7 ngày),
  áp cho cả việc thường lẫn lượt bắn lịch.
- Shutdown: dừng nhận việc, huỷ signal, chờ handler đang chạy và chờ BullMQ ghi trạng thái cuối, rồi mới đóng kết nối.

### Lấy gì từ Frappe và vì sao

- Trang quản trị đọc được trạng thái hàng đợi. Frappe có `RQ Job` (queue, trạng thái, lỗi, thời gian), `RQ Worker`
  (worker còn sống, việc đang chạy) và `Scheduled Job Type` (lịch, lần chạy cuối, lần chạy tới). Ứng dụng này đang chạy
  việc nền mà quản trị viên không nhìn thấy gì; khi chuyển sang Redis nhiều process thì càng cần. Lấy: một mục
  System settings "Việc nền" chỉ đọc, gồm hàng đợi với số đang chờ / đang chạy / bị trễ / hỏng, danh sách việc hỏng kèm
  lỗi và nút chạy lại, lịch kèm lần chạy cuối và lần tới, worker đang kết nối.
- Lần chạy cuối của lịch (giống `Scheduled Job Log`): BullMQ không giữ "lần chạy cuối" của một scheduler, nên plugin tự
  ghi một hash nhỏ dưới namespace sau mỗi lượt bắn (thời điểm, kết quả, lỗi rút gọn). Không giữ lịch sử từng lượt;
  lịch sử dài đã có retention của BullMQ.
- Worker còn sống (giống heartbeat của `RQ Worker`): dùng `Queue.getWorkers()` của BullMQ (danh sách client đang nối),
  đặt tên worker theo `hostname:pid` để biết process nào. Không thêm heartbeat riêng.
- Giới hạn việc hỏng (Frappe giữ 1000 việc hỏng, 7 ngày): trùng với retention mặc định ở trên, giữ nguyên.
- Thời gian thu hồi khi process chết: Frappe đặt TTL heartbeat theo timeout của job. Ở đây cho cấu hình
  `worker.lockDuration`, `worker.stalledInterval`, `worker.maxStalledCount` của BullMQ trên từng backend.
- Hàng đợi có tên với timeout riêng (short/default/long): không thêm khái niệm mới. Tương đương sẵn có là nhiều
  `jobs.backends` (mỗi backend có `concurrency`, `attempts`, retention, worker riêng) và consumer chọn theo tên
  (`scheduler.jobs`, `notification` …). Hợp đồng `JobExecutor` không có timeout; việc dài tự kiểm `signal`.
- Không lấy: `job_id` khử trùng (README của jobs nói `jobName` không phải khoá khử trùng; việc cần khử trùng dùng
  `@nocobase/queue`), giới hạn số việc chờ `MAX_QUEUED_JOBS` (sẽ làm `addJob` thất bại, trái hợp đồng), dừng job đang
  chạy từ trang quản trị (BullMQ chỉ huỷ được trong process đang chạy nó), tắt lịch toàn cục (lịch thuộc consumer;
  Scheduler plugin đã có bật/tắt riêng).

### Ranh giới

- Plugin sở hữu backend, cấu hình `./config` và một service đọc trạng thái (`jobsRedisInspectorToken`). Nó không có
  route HTTP hay quyền: quyền trong ứng dụng này là settings resource của ứng dụng.
- Ứng dụng sở hữu route `/api/backgroundJobs/*` (quyền `settings:jobs.backend`, `read` và `retry`) và trang
  System settings › Việc nền. Trang chỉ hiện khi backend `redis` được dùng; trên memory nó báo rằng việc nền chạy trong
  một process và không có gì để xem.
- Route gồm `GET /backgroundJobs` (backend đang chọn, adapter, các backend redis, không bao giờ trả thông tin đăng
  nhập), `GET /backgroundJobs/backends/{backend}` (queue, số theo trạng thái, worker, lịch), `GET …/failedJobs?queue=`
  (việc hỏng mới nhất trước, lỗi và vài dòng stack, không payload vì payload có thể chứa dữ liệu nhạy cảm) và
  `POST …/failedJobs/{jobId}/retry`. Lỗi của inspector thành `404 NOT_FOUND` (backend, queue, job),
  `400 FAILED_PRECONDITION` với reason `JOB_NOT_FAILED` (job không còn hỏng) và `503 UNAVAILABLE` (Redis không nối
  được).
- Mỗi lần chạy lại ghi vào audit: action `jobs.retry`, object type `jobs.backend`, module audit mới `jobs` trong System
  settings.
- `config.yml` không đổi trong phiên làm plugin; phiên chính bật Redis sau khi rà soát (app dev chạy trên Redis từ
  2026-11-22, xem [Kiểm thật sau khi bật](#kiểm-thật-sau-khi-bật-2026-11-22)). Khối cấu hình ở
  [.agents/rules/redis-plugins.md](../../.agents/rules/redis-plugins.md).

### Kiểm thử

- Unit (không cần Redis): bộ test port từ mã tham khảo cho job và schedule backend, cộng phần giải cấu hình (URL,
  retention, worker, từ chối tuỳ chọn lạ) và provider đăng ký adapter.
- Integration trên Redis thật, mỗi test một namespace `erp2-jobs-redis-test-…`, chỉ xoá key của mình: bộ test port từ
  mã tham khảo; process con bị `SIGKILL` giữa chừng và executor khác chạy lại việc đó ở lượt thử 2; 40 việc qua hai
  executor cạnh tranh, mỗi việc chạy đúng một lần; lịch `every` với hai process, mỗi tick bắn đúng một lần; tiến độ và
  ngắt quãng; shutdown chờ handler đang chạy xong và không chạy lại; retention; inspector (số đếm, worker
  `hostname:pid`, lịch có lần chạy cuối và lần tới, việc hỏng không payload, chạy lại, từng lý do lỗi, Redis không nối
  được).
- Ứng dụng thật với `jobs.default: redis` (`tests/server/jobs-redis.test.ts`): sweep duyệt, giao việc và audit outbox
  bắn và hoàn thành trên Redis; một lần xuất Excel chạy thành task Redis và tải được file; một thông báo Inbox được giao
  qua plugin notification trên Redis.
- Route quản trị: 401 khi chưa đăng nhập, 403 khi không có settings item, chỉ `read` thì xem được mà không chạy lại
  được, chạy lại thành công rồi lần sau 400, 404, dòng audit, và tài liệu API không có route chưa khai báo hay lỗi
  schema.

### Trang System settings › Việc nền

Code ở `client/pages/settings/background-jobs/`; quyền là settings item `jobs.backend`: `read` để xem, `retry` để
chạy lại. Nguồn tham khảo đã xem trước khi vẽ:

- Frappe (đọc source, không đăng nhập ERPNext): RQ Job, RQ Worker, Scheduled Job Type. Lấy cách đặt queue với trạng
  thái cạnh nhau, chỉ báo scheduler còn sống, đọc lại mỗi 15 giây, mỗi dòng worker là một process, lịch có lần chạy
  cuối và lần tới, lỗi kèm stack của việc hỏng.
- Sidekiq Web và Laravel Horizon (đọc tài liệu trên web): dải số liệu trên đầu (chờ, đang chạy, hỏng, worker) và
  danh sách việc hỏng có nút chạy lại.
- Bull Board, Hangfire, Trigger.dev: theo hiểu biết về sản phẩm, đợt này không mở lại. Lấy pill trạng thái màu sáng,
  thời gian tương đối có giờ đầy đủ khi rê chuột, và trang lịch định kỳ (cron, lần tới, lần cuối).

Bố cục: một hàng facts (trạng thái nối Redis, máy chủ, namespace, concurrency, số lần thử, giờ cập nhật, nút Làm
mới), bốn ô số liệu, rồi ba bảng Queue, Lịch, Worker. Bấm ô Hỏng thì lọc bảng Queue còn những queue có việc hỏng. Việc
hỏng mở trong drawer `failed?backend=&queue=`: từng việc là một thẻ có lỗi, stack thu gọn được và nút Chạy lại; payload
không bao giờ hiện. Trên điện thoại, bảng thành thẻ và bốn ô số liệu xếp hai cột. Tab bị ẩn thì không đọc lại.

Ba trạng thái không có dữ liệu: backend memory hiện một empty state nói rõ việc chạy trong một process, không có queue,
worker hay việc hỏng để chạy lại, kèm cách chọn redis (`jobs.default: redis`); backend khác không có inspector hiện
"không xem được"; Redis không nối được (503) hiện cảnh báo đỏ với nút Làm mới.

### Trạng thái giao (2026-11-21)

Plugin xong và đã đăng ký trong `server/plugins.ts`. Trang client ở `client/pages/settings/background-jobs/`, chuỗi
dịch trong `client/locales/` (en-US, zh-CN, vi-VN). Lúc giao, route và provider server còn để ở
`storage/ui-workflow/redis-plugins/jobs/app-staging/`; phiên chính đã chuyển vào (`server/routes/background-jobs.ts`,
`server/providers/background-jobs.ts`, commit `cc71a65`, 2026-11-22) và bật backend `redis` trong `config.yml`.

## Concurrency trên Redis (`@erp2/app-plugin-concurrency-redis`)

Package `packages/app-plugin-concurrency-redis/`, chỉ có phần Server. Provider gọi `registerImplementation('redis', …)`
trên dịch vụ gốc `concurrencyServiceToken` của `@nocobase/app-plugin-concurrency` ngay trong `register()`, trước khi
dịch vụ đó boot. Plugin không khai báo Token hay service riêng: code nghiệp vụ vẫn `getManager()`, `createLock()`,
`createSynchronous()` như với Mutex local. Đổi backend chỉ là đổi cấu hình. Phần dùng chung (`ManagedLeaseRegistry`,
`startAcquire`, `createSynchronousExecutor`, `encodeResourceKey`) lấy từ `/server` của plugin gốc, không chép lại.

### Nguồn tham khảo

- Hợp đồng: `@nocobase/app-plugin-concurrency` 0.1.0-beta.3 đã cài (declaration và dist), Skill
  `nocobase-app-plugin-concurrency`, mã OSS ở `/root/jobs/nocobase/packages/libs/concurrency` và
  `packages/plugins/app-plugin-concurrency` cùng bộ test và lịch sử commit (`7ab80a08bf` lõi fixed-TTL và backend local,
  `e4ff32adcc` cấu hình thuộc ứng dụng, `5e32117129` instance native thuộc ứng dụng). OSS chưa từng có lock Redis, nên
  thiết kế viết từ hợp đồng. Không lấy hay bắt chước gói thương mại `@nocobase/app-plugin-concurrency-redis`.
- Thiết kế vận hành: Frappe (MIT) `frappe/utils/synchronization.py`, `frappe/utils/file_lock.py`,
  `frappe/model/document.py` (lock/unlock/is_locked), `frappe/model/naming.py`, `frappe/utils/scheduler.py`,
  `frappe/utils/redis_wrapper.py`, `frappe/rate_limiter.py`. ERPNext chỉ đọc ý tưởng (GPL-3). Chỉ lấy ý tưởng, viết
  lại bằng TypeScript.

### Thiết kế

- Key `encodeResourceKey(namespace, name)` = `nb-concurrency:v2:<base64url(JSON [namespace, name])>`, giống hệt cách
  plugin gốc mã hoá. Tên backend không nằm trong key, theo `backends-configuration.md`: mọi process cùng server, cùng
  `db`, cùng `namespace` tranh cùng một tên, bất kể entry tên gì. Value là token ngẫu nhiên 128 bit cho mỗi lần lấy.
- Lấy: `SET key token NX PX ttl`. Trả: Lua so token rồi `DEL`. Gia hạn: Lua so token rồi `PEXPIRE`, chạy mỗi
  ttl/3 trong lúc còn giữ, cho cả Lock lẫn Executor (Skill gốc yêu cầu Redis "native automatic renewal", không để
  Executor tự gia hạn). Gia hạn không bao giờ tạo lại key đã mất. Chỉ khi Redis trả "không phải token của mình" mới coi
  là mất lease; lệnh gia hạn lỗi thì thử lại ở nhịp sau, vì gia hạn khi token còn khớp luôn an toàn.
- TTL: mặc định 30000 ms khi cả entry lẫn tài nguyên không đặt. Hợp đồng nhận 1–2147483647 nên plugin nhận mọi giá
  trị, nhưng gửi Redis tối thiểu 1000 ms: dưới mức đó một vòng gia hạn qua mạng hay event loop bận cũng đủ làm mất lease
  đang sống. Hệ quả duy nhất là lock của process chết tồn tại lâu hơn một chút.
- Chờ: `lock()` chờ không hạn tới khi được, bị huỷ hoặc lỗi; `tryLock()` không ngân sách thử đúng một lần; ngân sách
  dương thì thử lại tới hết ngân sách rồi báo bận. "Bận" chỉ đến từ Redis trả "đã có người giữ". Trong một process,
  người chờ xếp hàng qua một cổng FIFO cục bộ theo tên, nên thứ tự giống Mutex local, mỗi process chỉ một người hỏi Redis
  cho mỗi tên, và trả lock xong thì người kế tiếp lấy ngay. Giữa các process thì hỏi lại với backoff jitter 5–100 ms,
  không công bằng giữa process.
- Lỗi: mọi lỗi lệnh Redis khi lấy lock thành `ConcurrentAcquireError`, không bao giờ thành "bận" hay thành lease. Lệnh
  SET lỗi giữa chừng (không biết đã chạy chưa) thì gửi kèm một lệnh so-token-rồi-xoá để khỏi để lại key mồ côi.
- Client ioredis 5.11.1 (ghim đúng bản, nằm ở `dependencies` vì là import runtime phía server): `lazyConnect` (tạo
  instance không I/O), `commandTimeout` mặc định 5000 ms giới hạn cả lệnh nằm trong offline queue lúc reconnect,
  `maxRetriesPerRequest: null`, `autoResendUnfulfilledCommands: false` (lệnh đang bay khi rớt kết nối thì báo lỗi chứ
  không âm thầm chạy lại sau và cấp một lock không ai chờ). Script chạy EVALSHA, NOSCRIPT sau khi Redis khởi động lại thì
  ioredis tự chuyển EVAL.
- Vòng đời: `create()` đồng bộ, không mạng. `start()` kết nối; Redis đã chọn mà không vào được thì app không khởi động
  (`Concurrency initialization failed`), không lùi về Mutex. Entry có tên khởi động lười ở `getManager(name)` đầu tiên.
  `shutdown()` huỷ mọi lượt chờ, chờ lệnh đang bay (mỗi lệnh có hạn `commandTimeout`), xoá key của lease còn giữ, rồi
  `QUIT` (quá hạn thì `disconnect`). Không chờ runner chạy xong, đúng hợp đồng.
- Chẩn đoán qua logger `concurrency`, module `concurrency-redis`, trường `kind`: `lease-lost`, `renew-failed`,
  `release-not-owned`, `acquire-uncertain`, `connection-error`. Không ghi mật khẩu.

### Vì sao không Redlock

Chỉ có một Redis. Redlock cần từ ba master độc lập trở lên, thêm độ trễ mỗi lần lấy lock, và vẫn dựa vào giả định về
đồng hồ và thời gian dừng của process; không có fencing token thì không lock phân tán nào chặn được tuyệt đối người giữ
đã hết hạn mà vẫn ghi. Hợp đồng `Lease` của NocoBase cũng không có chỗ cho fencing token. Vì vậy chọn một Redis cho
đơn giản, nói rõ giới hạn, và để bất biến dữ liệu nằm ở database.

### Các kiểu hỏng và hợp đồng hứa gì

- Process giữ lock chết: key hết hạn sau tối đa một TTL (test giết process thật bằng SIGKILL).
- Việc dài: không bị mất lock vì TTL, gia hạn chạy suốt. Hợp đồng nói TTL "không phải timeout của runner và không phải
  bảo đảm hiệu lực".
- Gia hạn không tới được Redis suốt một TTL (mất mạng, event loop bị chặn đồng bộ, Redis dừng lâu): process khác có thể
  lấy lock trong khi việc cũ vẫn chạy. Plugin ghi `lease-lost`, ngừng gia hạn, và lần trả sau đó không đụng tới key của
  chủ mới; nó không dừng được việc đang chạy. Việc nào tuyệt đối không được chạy hai lần thì phải có transaction, ràng
  buộc unique hoặc khoá idempotency.
- Redis khởi động lại: AOF `appendfsync everysec` có thể mất tối đa khoảng một giây ghi cuối, tức có thể mất một key lock
  vừa lấy, và người khác lấy được. Cần chặt hơn thì `appendfsync always`. `maxmemory-policy` phải là `noeviction`; key
  lock bị evict là lock bị mất.
- Redis rớt ngắn hơn `commandTimeout`: lệnh nằm chờ rồi chạy khi nối lại, người chờ và người giữ không nhận ra. Rớt lâu
  hơn: lượt chờ và lượt thử báo `ConcurrentAcquireError`; người giữ giữ được lock nếu nối lại trước khi hết TTL.
- Trả lock lỗi (Redis không tới được): gia hạn đã dừng nên key tự hết sau tối đa một TTL; gọi `release()` lại được.

### Lấy gì từ Frappe và vì sao

- Bất biến dữ liệu là khoá dòng database, không phải khoá Redis. `naming.py` tăng số chứng từ bằng
  `INSERT … ON CONFLICT … RETURNING` hoặc `SELECT … FOR UPDATE` trên bảng `Series`, không bao giờ qua Redis; ERPNext có
  khoảng 50 file dùng `for_update` để khoá dòng trước khi cập nhật. Ứng dụng này đã làm y như vậy: đánh số (`server/numbering/service.ts`)
  và nhận việc (`server/assignment/service.ts`) khoá dòng trong transaction, và cả ứng dụng lẫn các plugin đã cài hiện
  chưa nơi nào gọi `concurrencyServiceToken`. Giữ nguyên: lock Redis dành cho việc nằm ngoài một transaction (gọi API
  ngoài, file, dựng lại cache, việc nền chạy một-lúc-một).
- Lock tự hết hạn khi người giữ chết. Frappe dùng file lock của hệ điều hành cho thao tác cả site (migrate, cài app,
  setup wizard): kernel tự nhả khi process chết. Lock tài liệu (`Document.lock`) chỉ là file, nên phải hết hạn cứng sau 3
  giờ và có thể hết hạn khi người giữ còn sống. Ở đây TTL + gia hạn cho cả hai: người giữ còn sống không mất lock, người
  chết nhả sau một TTL. Không lấy mốc 3 giờ.
- Chờ có hạn và báo lỗi rõ. `filelock()` mặc định chờ 30 giây, các thao tác quản trị chỉ chờ 0,5–1 giây rồi báo
  `LockTimeoutError` "lock may be held by another process". Tương đương ở đây là `tryLock(ms)` / `tryRun(…, ms)` của
  hợp đồng, kết quả `{ acquired: false }` để route trả 409 có nghĩa. Không đổi `lock()` thành có hạn, vì hợp đồng nói chờ
  không hạn.
- Heartbeat hỏng thì ghi cảnh báo, không làm sập. Scheduler của Frappe ghi heartbeat vào Redis có TTL và chỉ ghi
  warning khi `RedisError`. Ở đây gia hạn lỗi ghi `renew-failed` một lần mỗi đợt và thử tiếp.
- Tách site bằng tiền tố key (`make_key` gắn `db_name`). Ở đây là `namespace`, mặc định tên ứng dụng.
- Không lấy: file lock (không chạy giữa nhiều máy), lock tài liệu kiểu "đang được xử lý nền" (ứng dụng có trạng thái
  nghiệp vụ riêng), rate limiter (không thuộc concurrency).

### Kiểm thử

- `packages/app-plugin-concurrency-redis/tests/server/contract.test.ts`: phần hợp đồng không phụ thuộc backend (theo các
  ca C… của bộ test gốc: tranh cùng tên, ngân sách thử, FIFO, signal, TTL, Executor, release, tên chặt, shutdown) chạy y nguyên trên Mutex và trên Redis qua dịch vụ thật đã phát hành. Bộ test gốc không dùng
  lại trực tiếp được vì import module riêng và điều khiển Mutex bằng fake timer.
- `tests/server/redis.test.ts` cùng package: kiểm cấu hình lúc boot không I/O, layout key và token, gia hạn, TTL mặc
  định và mức sàn, hai instance tranh dưới tải, ba process hệ điều hành tranh một tên, người giữ bị SIGKILL, trả và gia
  hạn khi key thuộc token khác, huỷ người chờ ở instance khác, entry có tên tách biệt, Redis rớt ngắn / dài / lâu hơn
  TTL (qua relay TCP), Redis khởi động lại thật (container dùng một lần, AOF), shutdown chen giữa start.
- Ứng dụng: `tests/server/concurrency-redis.test.ts` (bật bằng `CONCURRENCY_REDIS_TEST=1`) khởi động ứng dụng thật với
  `concurrency.default: redis`; `tests/fixtures/concurrency-redis/vitest.config.ts` chạy lại nguyên vẹn
  `numbering.test.ts` và `assignment.test.ts` với Redis đã chọn, và kiểm từng app test khoá thật trong Redis.

### Ranh giới

- Plugin sở hữu adapter, kiểm cấu hình, Skill `erp2-app-plugin-concurrency-redis`. Không có route, trang hay quyền.
- `config.yml` không đổi trong phiên làm plugin; phiên chính bật Redis ngày 2026-11-22. Khối cấu hình ở
  [.agents/rules/redis-plugins.md](../../.agents/rules/redis-plugins.md).

## Realtime trên Redis (`@erp2/app-plugin-realtime-redis`)

Package `packages/app-plugin-realtime-redis/`, chỉ có phần Server. Provider của nó đăng ký factory `redis` vào
`realtimeBrokerRegistryToken` trong `register()`; registry do `RealtimeProvider` của host tạo sẵn trong constructor của
`Application`, nên luôn có trước provider của plugin. Plugin không có Token riêng: business code vẫn dùng
`realtimeServiceToken`, topic và `authorize` vẫn khai báo như cũ. Đăng ký plugin không chọn gì; chỉ khi
`realtime.broker.adapter: redis` thì mới kết nối.

### Nguồn tham khảo

- Hợp đồng và mã gốc: broker Redis mã nguồn mở của `@nocobase/realtime` trước commit `f28f1e85f8`
  (`packages/libs/realtime/src/server/redis-broker.ts` và `tests/redis.test.ts`). File dẫn xuất ghi commit và đường
  dẫn. Không lấy hay bắt chước gói thương mại.
- Hợp đồng hiện tại: `@nocobase/realtime` 1.0.0-beta.2 (`RealtimeBroker`: `setup`, `publish`, `publishControl`,
  `shutdown`; trạng thái `connecting`, `ready`, `recovering`, `closed`; service gửi `{ type: 'resync' }` khi broker báo
  `onRecovery`).
- Thiết kế vận hành: Frappe (MIT) `frappe/realtime.py`, `realtime/` (Socket.IO), `frappe/utils/redis_queue.py`.

### Thiết kế

- Một channel Pub/Sub cho mỗi namespace: `nocobase:realtime:<namespace>`, envelope `{ type: 'event', event }` hoặc
  `{ type: 'control', control }`, giống hệt bản gốc để vẫn nói chuyện được với process chạy bản đó.
- Hai kết nối ioredis (publisher, subscriber) với `lazyConnect`, `enableOfflineQueue: false`,
  `maxRetriesPerRequest: 0`, `autoResubscribe: false`, `autoResendUnfulfilledCommands: false`, `commandTimeout` 5 s.
  Publish không bao giờ tự gửi lại: Redis có thể đã giao rồi mới timeout.
- Mất kết nối: trạng thái `recovering`, `publish` bị từ chối ("not ready"); nối lại thì SUBSCRIBE lại, báo
  `onRecovery`, service phát `resync` để trình duyệt đọc lại. Thế hệ (generation) chặn sự kiện của kết nối cũ.
- Khác bản gốc: delay nối lại là exponential có full jitter, trần `maxReconnectDelayMs` (mặc định 2 s, tối thiểu 10 ms),
  để nhiều replica không cùng đập vào Redis vừa khởi động lại; mỗi lần mất kết nối chỉ ghi một lỗi vào log (cờ reset
  khi `ready`). Cấu hình `realtime.broker` được validate riêng (không nhận field lạ, `path` không đi cùng `host`, thông
  báo lỗi không lặp lại giá trị nên mật khẩu không lọt vào log), `defineRealtimeRedisConfig()` thêm biến
  `REALTIME_REDIS_PASSWORD`.
- Envelope sai dạng hay vượt 2 × `REALTIME_MAX_MESSAGE_BYTES` bị bỏ qua, không làm sập subscriber.

### Lấy gì từ Frappe và vì sao

- Phát sau commit. Frappe `publish_realtime(after_commit=True)` gom sự kiện vào `frappe.local._realtime_log`, bỏ trùng
  sự kiện giống hệt, xả khi commit, xoá khi rollback. Lấy làm quy tắc ở ranh giới nghiệp vụ, không đưa vào broker: broker
  không biết transaction, nên service nghiệp vụ phải gọi `publish` sau khi transaction commit (ghi trong Skill và rules).
  Sự kiện chỉ là tín hiệu "đọc lại"; dữ liệu thật nằm trong bản ghi của nghiệp vụ.
- Cô lập theo site. Frappe cho mọi site dùng chung một channel `events` và gắn `namespace` = site vào từng tin, mỗi
  process lọc. Ở đây giữ channel riêng cho từng namespace như bản gốc: process không nhận tin của deployment khác, và
  Redis ACL có thể giới hạn theo channel (`&nocobase:realtime:<namespace>`). Một namespace cho mỗi deployment; số `db`
  của Redis không cô lập Pub/Sub.
- Nối lại. Bridge Python của Frappe nối lại sau 1 s cố định, sự kiện trong lúc mất là mất hẳn, tin hỏng thì bỏ qua.
  Lấy: bỏ qua tin hỏng. Không lấy delay cố định (dùng jitter có trần như trên) và không chấp nhận mất im lặng: sau khi
  nối lại luôn có `resync`.
- Lỗi khi phát. `emit_via_redis` của Frappe nuốt `ConnectionError`. Ở đây `publish` reject để caller biết; caller không
  được thử lại mù (xem trên).
- Room và quyền. Frappe kiểm quyền khi join room doc qua `has_permission`. Ở đây quyền nằm ở topic `authorize` và audience
  của `@nocobase/realtime`, chạy trên replica nhận; plugin không đụng vào. Test xác nhận replica B vẫn từ chối người
  không có quyền và thu hồi quyền khi giao.

### Ranh giới

- Lúc làm plugin, session đăng nhập nằm trong caching service (`createAuthStorage` của plugin authentication), mà
  `@nocobase/caching` chỉ có driver memory, nên nhiều replica cần sticky routing. Nay app đặt
  `auth.session.storeSessionInDatabase: true`, phiên nằm trong database và không cần sticky cho phiên nữa (xem
  [Kiểm thật sau khi bật](#kiểm-thật-sau-khi-bật-2026-11-22)).
- Chỉ test Redis standalone; Sentinel và Cluster chưa kiểm.
- Bật: đăng ký plugin trong `server/plugins.ts` (mọi replica), có thể đổi `server/config/realtime.ts` sang
  `defineRealtimeRedisConfig()`, rồi trong `config.yml`:

  ```yaml
  realtime:
    namespace: erp2-production
    broker:
      adapter: redis
      setupTimeoutMs: 5000
      maxReconnectDelayMs: 2000
      connection:
        host: 127.0.0.1
        port: 6379
  ```

  Mọi replica phải cùng chuyển; replica memory và replica Redis không thấy nhau.

### Kiểm thử

`pnpm --filter @erp2/app-plugin-realtime-redis test` (không cần Redis, 9 test: khai báo plugin, đăng ký không kết nối,
cấu hình sai báo đường dẫn mà không lộ giá trị, Redis không tới được thì không fallback). `test:redis` dựng một Redis
docker dùng một lần (cổng cố định, không `--rm`, để stop/start giữ địa chỉ) rồi chạy 10 test: fanout, cô lập namespace,
bỏ trùng, thu hồi từ xa, resync sau khi kill kết nối, publish timeout mơ hồ (`CLIENT PAUSE`), Redis khởi động lại,
setup timeout, envelope hỏng; hai instance qua provider thật (giao chéo, cô lập, quyền ở instance nhận); hai ứng dụng
thật chạy như `pnpm start` với đăng nhập thật và WebSocket thật. `--shared` chạy trên Redis dev, bỏ hai case phá huỷ.

## Queue trên Redis (`@erp2/app-plugin-queue-redis`)

Package `packages/app-plugin-queue-redis/`, chỉ có phần Server. Provider lấy `queueServiceToken` trong `register()` rồi
gọi `registerImplementation('redis', new RedisQueueImplementation())` (`validateConfig` kiểm option không kết nối,
`createRuntime` tạo runtime BullMQ cho từng queue logic). Plugin không có Token riêng; producer, consumer, manager vẫn
lấy từ `queueServiceToken`. Khác `@erp2/app-plugin-jobs-redis`: plugin đó cho `@nocobase/jobs` (executor, lịch), plugin
này cho `@nocobase/queue` (channel, khử trùng theo job ID, cancel, rate limit).

### Nguồn tham khảo

- Mã gốc: runtime BullMQ mã nguồn mở của `@nocobase/queue` trước commit `5ce4a7c307`
  (`packages/libs/queue/src/redis/{index,runtime}.ts`, `src/naming.ts`, `tests/integration/redis.test.ts`) và bộ
  contract `tests/contract/queue-contract.ts`. File dẫn xuất ghi commit và đường dẫn.
- Hợp đồng hiện tại: `@nocobase/queue` 1.0.0-beta.11 (`QueueImplementation`, `QueueRuntime`, cấu hình
  `queue.default` + `queue.backends`).
- Thiết kế vận hành: Frappe (MIT) `frappe/utils/background_jobs.py`.

### Thiết kế

- Định danh vật lý giữ nguyên bản gốc: prefix `nbq:{sha256(JSON.stringify([namespace, queue]))}` (hash tag giữ mọi key
  một queue trong một slot), tên `q-<base64url(queue)>`. Tên backend không vào key, nên đổi tên entry giữ nguyên job;
  đổi namespace là queue mới rỗng. `queueIdentity` không được export ở gói hiện tại nên viết lại cục bộ, cùng công thức.
- Job lưu envelope `{ version: 1, payload }`; job không có envelope thì hỏng ngay bằng `UnrecoverableError`, không thử lại.
- Outcome của dispatcher: `completed`; `failed` ném lỗi để BullMQ thử lại theo `attempts`/`backoff`; `cancelled` ném
  `UnrecoverableError`; `requeue` (shutdown) gọi `moveToWait(token)` rồi ném `WaitingError`, không tốn lượt thử.
- Rate limit dùng `setGlobalRateLimit` / `removeGlobalRateLimit`, nên áp cho cả queue trên mọi replica; concurrency là
  của từng process. Một job thì `add`, nhiều job thì `addBulk`.
- Khác bản gốc: Queue và Worker được tạo với `createRedisBackend` truyền tường minh (BullMQ 6 có `BackendFactory`), không
  dựa vào factory mặc định toàn process; `queueBackend` chỉ nhận `redis` hoặc bỏ trống. `connection` chỉ nhận option thuần
  (host, port, path, username, password, db, tls, connectionName, connectTimeout, family); `keyPrefix`, client có sẵn,
  Sentinel, Cluster bị từ chối với đường dẫn lỗi mà không lặp lại giá trị. `validateAppRedisQueueConfig` kiểm mọi entry
  `adapter: redis` lúc `config check`; `redisQueuePasswordEnvironment()` ánh xạ `QUEUE_REDIS_PASSWORD`.

### Lấy gì từ Frappe và vì sao

- Enqueue sau commit. Frappe có `enqueue_after_commit` và huỷ job đã hoãn khi có exception. Queue không biết transaction,
  nên lấy làm quy tắc ở ranh giới nghiệp vụ: publish sau khi commit (job publish trong transaction bị rollback vẫn chạy).
- Khử trùng. Frappe `enqueue(job_id=…, deduplicate=True)` chỉ chặn khi job cùng id đang chờ hoặc đang chạy. BullMQ chặn
  lâu hơn: suốt thời gian job còn được giữ (kể cả lịch sử theo `removeOnComplete`/`removeOnFail`). Giữ ngữ nghĩa của
  BullMQ vì đó là hợp đồng `@nocobase/queue` (contract test "skips existing IDs"); ghi rõ rằng job ID không phải khoá:
  job bị xoá rồi thì cùng ID chạy lại.
- Cô lập theo site. Frappe gắn site vào job id (`site||id`, thay `:` bằng `|`). Ở đây namespace nằm trong hash của
  prefix, nên cùng job ID ở hai namespace là hai job (có test), và Redis ACL có thể giới hạn theo key pattern
  `nbq:{…}:*`.
- Process chết giữa chừng. Frappe dựa vào heartbeat/timeout của RQ. Ở đây BullMQ khoá job 30 s và stalled check mỗi 30 s
  trả job về hàng chờ; đo được 60 s sau khi `SIGKILL` (khoảng 30 tới 90 s). Không mở cấu hình lockDuration vì hợp đồng
  `QueueRuntime` không có; handler phải idempotent.
- Không lấy: queue có tên với timeout riêng (short/default/long) vì hợp đồng không có timeout, việc dài tự kiểm `signal`
  và cancel đã có; `at_front_when_starved` vì priority của BullMQ đã thay; giới hạn số job chờ vì sẽ làm `publish` thất
  bại trái hợp đồng.

### Ranh giới

- Job đang chờ trong backend memory không được chuyển sang Redis; chạy hết hoặc drain trước khi đổi.
- Redis cần `maxmemory-policy noeviction` và AOF; eviction làm mất job.
- Chỉ test Redis standalone.
- Bật: đăng ký plugin trong `server/plugins.ts` (mọi replica); trong `server/config/queue.ts` dùng
  `validate: [validateAppQueueConfig, validateAppRedisQueueConfig]` và `env: redisQueuePasswordEnvironment('redis')`;
  rồi trong `config.yml`:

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

### Kiểm thử

`pnpm --filter @erp2/app-plugin-queue-redis test` (không cần Redis, 7 test: provider đăng ký đúng một lần, thiếu queue
service thì từ chối, option sai báo lúc setup mà không lộ giá trị, `queueBackend` lạ bị từ chối). `test:redis` trên
Redis docker dùng một lần chạy 28 test: toàn bộ contract của `@nocobase/queue` (15 case, chuyển sang cấu hình
`backends`), 5 case port từ bản gốc (định danh và envelope, hai instance tranh việc mỗi job một lần, envelope lạ hỏng
không thử lại, rate limit ghi vào meta rồi xoá, Redis không tới được thì không fallback), thêm rate limit chung hai
instance, khử trùng khi hai instance publish cùng lúc, delay và priority giữa hai instance, cancel chỉ ở instance đang
chạy, phục hồi sau khi process con bị `SIGKILL`, Redis khởi động lại vẫn giữ job chờ và job hẹn giờ, cùng job ID ở hai
namespace, và hai ứng dụng thật (fixture chạy như `pnpm start`) chia nhau 30 job mỗi job một lần. `--shared` chạy trên
Redis dev, bỏ case khởi động lại, không để lại key `nbq:*`.

## Kiểm thật sau khi bật (2026-11-22)

App dev chạy cả bốn plugin trên `erp2-redis`. Script và log ở `storage/ui-workflow/redis-plugins/{live,multi,auth-tls}/`.

- Việc hỏng và chạy lại: lỗi nhập Excel không thành việc hỏng (`ExcelService.run` bắt lỗi và đánh dấu task), nên việc
  hỏng được tạo qua adapter thật trong queue riêng `erp2.livecheck`. Trên trang, Chạy lại hiện toast, số Hỏng giảm
  2 → 1 → 0, có dòng audit `jobs.retry`; một consumer sau đó chạy xong cả hai việc.
- Vai trò chỉ có `jobs.backend` › read, gán qua màn Phân quyền và Người dùng: thấy trang, drawer không có Chạy lại,
  POST retry gọi từ trang bị 403 `AUTHORIZATION_DENIED`.
- Hai process (bản sao database, namespace riêng): mỗi kỳ của bốn lịch quét 60 giây chạy đúng một lần, kể cả lúc một
  process chết; một export chạy một lần ở một process; process đang chạy export bị `SIGKILL` thì process kia chạy lại
  sau khoảng 77 giây (lock 30 giây cộng chu kỳ kiểm stalled) và file tải được; sự kiện Hộp thư phát ở process này tới
  socket của trình duyệt nối vào process kia.
- Phiên đăng nhập nằm trong database (`auth.session.storeSessionInDatabase: true`): cookie tạo ở process này dùng được
  ở process kia, đăng xuất có hiệu lực ngay ở cả hai. Không cần sticky cho phiên; nếu muốn mỗi trình duyệt bám một
  process (giảm reconnect WebSocket khi cân tải lại), Caddy dùng
  `reverse_proxy 127.0.0.1:13101 127.0.0.1:13102 { lb_policy cookie erp2_lb; health_uri /main/api/healthz }`.
- Redis có `requirepass` và TLS (container dùng một lần, CA riêng): test tích hợp của bốn plugin qua hết cả hai lượt.
  Sentinel và Cluster chưa hỗ trợ.
