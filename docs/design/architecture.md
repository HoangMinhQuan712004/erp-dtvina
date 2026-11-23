# Kiến trúc lúc chạy

Trạng thái: bản nhìn toàn cục, viết ngày 2026-11-23 theo code ở commit `c0b7bc3` và các tài liệu trong thư mục này. Làm
nền cho đợt thiết kế hiệu năng (mục tiêu: app không nghẽn khi dữ liệu và số người dùng tăng). Chỉ mô tả cái đang có,
không đề xuất thiết kế mới; hướng có nguồn để chọn nằm ở [performance-research.md](performance-research.md). Chỗ nào
ghi "chưa kiểm" hay "chưa đo" là chưa có bằng chứng, không được coi là đúng.

Luật để session làm theo khi thêm hay sửa tính năng (tầng, ranh giới module, nhiều tiến trình, cache, việc nền) nằm ở
[.agents/rules/architecture.md](../../.agents/rules/architecture.md); tài liệu này là phần mô tả và bằng chứng cho luật đó.

Đường dẫn `file:dòng` tính từ gốc repo. Số đo lấy nguyên từ tài liệu gốc, ghi rõ database và máy đo; máy đo là máy dev
8 GB dùng chung, nên số chỉ để so sánh tương đối.

## 1. Thành phần lúc chạy

```text
                    trình duyệt (SPA React, Service Worker cho web push)
                          │ HTTPS, WebSocket realtime
                          ▼
                    Caddy (TLS, nén zstd/gzip, X-Accel-Redirect gửi tệp)
                          │ HTTP 127.0.0.1                       ▲ đọc tệp trực tiếp
                          ▼                                      │
  ┌──────────────── tiến trình Node (pm2, một tiến trình) ───────┼────────────┐
  │ Hono router ─ middleware ─ route của app ─ service (server/providers/*)  │
  │ worker việc nền (BullMQ), lịch quét, kết nối WebSocket, cache trong bộ nhớ│
  │ SDK Logfire (OTel) ── trace, số đo ──────────────────────────┐           │
  └──┬──────────────┬───────────────┬──────────────┬─────────────┼───────────┘
     │ SQL (pool)   │ Redis         │ tệp          │ SMTP, HTTPS  │ OTLP 127.0.0.1:4318
     ▼              ▼               ▼              ▼              ▼
  Postgres       Redis           /srv/erp2/files  Gmail SMTP,   bộ thu OTel ── SigNoz
  (dev: SQLite)  (erp2-redis)    (ổ local)        dịch vụ push  (đọc thêm storage/logs)
```

| Thành phần          | Giữ trạng thái gì                                                                                                                                                                                                                                                                              | Nguồn                                                                                                                     |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Trình duyệt         | cache React Query (Hộp thư `staleTime` 15–30 s), bề rộng ngăn và cấu hình bảng sao lại ở bộ nhớ trình duyệt, đăng ký web push                                                                                                                                                                  | `client/pages/approval/inbox-registry.tsx:42`, `client/extensions/nocobase-inbox/registry.ts:298`, [drawer.md](drawer.md) |
| Caddy               | không giữ gì của app; TLS cho `erpc.superbai.io`, chuyển về `127.0.0.1:13100`, gửi tệp khi app trả `X-Accel-Redirect`                                                                                                                                                                          | [platform.md](platform.md), [.agents/rules/files.md](../../.agents/rules/files.md), build-decisions.md "Caddy tự gửi tệp" |
| Tiến trình Node     | các cache và trạng thái ở mục 4; kết nối WebSocket của người đang mở app; job đang chạy                                                                                                                                                                                                        | mục 4                                                                                                                     |
| Postgres            | toàn bộ dữ liệu nghiệp vụ, phiên đăng nhập (`storeSessionInDatabase`), bộ đếm số chứng từ, nhật ký, outbox nhật ký, trạng thái Delivery thông báo, task Excel, bản ghi chống gửi trùng (mutation receipts). Bản chạy thật dự kiến dùng Postgres; máy dev chạy SQLite `storage/database.sqlite` | [platform.md](platform.md), `server/config/auth.ts:34`, `config.yml` mục `database`                                       |
| Redis               | việc nền và lịch (BullMQ, namespace `erp2-dev`), queue `@nocobase/queue` (hiện chưa ai dùng), kênh Pub/Sub realtime, khoá concurrency (hiện chưa ai dùng). Container `erp2-redis` ở `127.0.0.1:6479`, AOF bật, `noeviction`                                                                    | `config.yml` (khối jobs/queue/realtime/concurrency), [redis-plugins.md](redis-plugins.md)                                 |
| Ổ tệp               | tệp đính kèm, file Excel xuất, file lỗi nhập; `/srv/erp2/files`. Tệp tạm khi upload nằm ở `os.tmpdir()` và bị xoá cuối request                                                                                                                                                                 | `config.yml` mục `drive`, `server/shared/file-transfer.ts:119`                                                            |
| SMTP                | không giữ gì; mailer `system` (Gmail SMTP 465) cho email thông báo và lời mời                                                                                                                                                                                                                  | `config.yml` mục `mailers`                                                                                                |
| Dịch vụ web push    | đăng ký thiết bị phía nhà cung cấp (FCM, Mozilla, Apple, Windows); app giữ khoá VAPID và danh sách thiết bị trong database                                                                                                                                                                     | [.agents/rules/build-and-deploy.md](../../.agents/rules/build-and-deploy.md) mục "Notifications to many people"           |
| Bộ thu OTel, SigNoz | bộ thu nhận trace, số đo từ SDK qua `127.0.0.1:4318` và đọc `storage/logs/*.log`, giữ tạm trên đĩa khi SigNoz không với tới; SigNoz giữ 7 ngày. Cảnh báo chưa nạp vào một SigNoz thật                                                                                                          | `server/telemetry/instrument.ts:49-71`, [logging.md](logging.md)                                                          |

Thứ tự middleware của mọi request (`server/app.ts:46-65`): telemetry (mã trace thành `requestId`), log request, chặn API
key đổi lấy phiên, nhật ký HTTP (ghi đăng nhập, từ chối, ghi quản trị qua plugin), chặn tự khoá tài khoản, session lõi,
i18n. Đăng nhập và kiểm quyền không nằm ở đây: mỗi route tự gắn `auth.required()` và `authz.middleware()` cho đường của
nó (`server/routes/documents.ts:319`; 19 file route làm như vậy).

Plugin đăng ký ở `server/plugins.ts:42-63`: concurrency, authentication, authorization, restriction rules, database
explorer, users, api keys, i18n, notification (in-app, providers, web push), file, scheduler, mail, foundation, và bốn
plugin Redis của app. Service của app đăng ký ở `server/providers/index.ts:19-36`.

## 2. Đường đi của một request

### Ghi: tạo một chứng từ (`POST /api/documents/:type/records`)

| Bước                                 | Làm gì                                                                                                                                                                                                                                                                                                                                      | Chi phí đã biết                                                                                                                                                                                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Phiên đăng nhập                   | `auth.required()` của plugin Authentication; Better Auth tìm phiên trong bộ nhớ (secondary storage), không có thì đọc bảng `session`                                                                                                                                                                                                        | 0 câu khi trúng bộ nhớ, 1 câu (join user) khi trượt (better-auth `db/internal-adapter.mjs:349-386`). Chưa đo thời gian                                                                                                                              |
| 2. Kiểm quyền                        | `authz.middleware()`: đọc các Permission Set của người gọi một lần mỗi request (`@nocobase/authorization` `permission-sets/plugin.js:162-165`); chủ thể "đơn vị" lấy từ cây tổ chức (`server/providers/organization.ts:106-115`)                                                                                                            | chưa đếm riêng số câu của kho quyền                                                                                                                                                                                                                 |
| 3. Phiên bản cây tổ chức             | `OrganizationService.snapshot()`: một câu `SELECT version` mỗi request, đọc lại cả cây chỉ khi phiên bản đổi (`server/organization/service.ts:236-248`)                                                                                                                                                                                     | 1 câu mỗi request (build-decisions.md:458); nạp lại cả cây là 6 câu (`server/organization/service.ts:276-310`), chưa đo thời gian ở cây lớn                                                                                                         |
| 4. Quyền theo loại và nhóm thông tin | `roleScope`, `groupLevels`: hỏi `authorize()` cho `create` và mỗi nhóm, ghi nhớ trong request (`server/documents/service.ts:404-445`)                                                                                                                                                                                                       | tính trong bộ nhớ từ quyền đã đọc ở bước 2                                                                                                                                                                                                          |
| 5. Kế hoạch đánh số                  | `numbering.plan` ngoài transaction: đọc mẫu và cài đặt của loại, cache 30 s (`server/numbering/service.ts:257-259`)                                                                                                                                                                                                                         | 0 câu khi trúng cache                                                                                                                                                                                                                               |
| 6. Chuẩn bị việc được giao           | nếu tạo từ chứng từ nguồn có việc: `workGate.prepareCreate` (`server/documents/service.ts:1680-1690`)                                                                                                                                                                                                                                       | chưa đếm                                                                                                                                                                                                                                            |
| 7. Transaction                       | khoá dòng nguồn, đọc nguồn theo phạm vi, dòng hàng, tham số quy trình, cấp số (`INSERT … ON CONFLICT … RETURNING`, khoá dòng bộ đếm tới COMMIT), ghi qua lifecycle (savepoint, lịch sử trạng thái), sổ chuỗi, tính lại phạm vi chuỗi, ghi dòng hàng, cập nhật tiến độ nguồn, ghi một dòng nhật ký (`server/documents/service.ts:1691-1889`) | đường nhập Excel trên Postgres: 14 câu, khoảng 12 ms một chứng từ (build-decisions.md:2287). Cấp số thêm 1–2 câu (build-decisions.md:1140-1148). Ghi phạm vi khoảng 1 ms một dòng (build-decisions.md:753). Đường lưu tay qua HTTP chưa đo đầu cuối |
| 8. Sau commit                        | khi bước làm ra việc hay duyệt: `tx.afterCommit` gửi thông báo, request chờ việc xếp hàng xong (`server/approval/service.ts:1755-1759`, `server/assignment/service.ts:563-567`)                                                                                                                                                             | 500 người 7,9 s, 2.500 người 36 s ở RTT 40 ms (build-decisions.md:2576-2578)                                                                                                                                                                        |
| 9. Thông báo                         | plugin Notification tạo một Delivery cho mỗi người nhận và kênh, mỗi Delivery là một job trên backend `notifications` (concurrency 8 mỗi tiến trình)                                                                                                                                                                                        | khoảng 25 câu SQL, 3 transaction, 20 ms CPU mỗi Delivery; trần khoảng 55 lần gửi mỗi giây mỗi tiến trình (build-decisions.md:2587-2589)                                                                                                             |

Gửi duyệt 4 cấp 10 người tốn không quá 15 câu dữ liệu, đo được 11 trên SQLite (build-decisions.md:1434-1437). Nhật ký
nằm trong cùng transaction nên một lỗi ghi nhật ký làm lùi cả thao tác; các thao tác quản trị đi qua plugin thì ghi một
dòng outbox trước và chốt sau (`server/audit/http-middleware.ts:277-300`), lịch `auditOutbox` dọn dòng sót mỗi phút.
Vì SQLite chỉ có một kết nối, quyền và cây tổ chức được tính trước khi mở transaction ghi (build-decisions.md:698-699).

### Đọc: danh sách chứng từ (`GET /api/documents/:type/records`)

Bước 1–4 như trên, rồi `DocumentService.list` (`server/documents/service.ts:894-1090`): dựng bộ lọc phạm vi (cột chuỗi
`|id|` của chính bảng) cộng điều kiện lọc và từ tìm, đọc một trang (`limit/offset`, mặc định 20), rồi đếm có trần bằng
cách đọc tối đa 1.001 mã (`:1076`), đọc tên người và đơn vị cho trang (`refsOf`, tên đơn vị lấy từ cây trong bộ nhớ),
thêm một câu khi có nhóm thông tin bị ẩn để người duyệt thấy đủ (build-decisions.md:703-704). Trang và đếm chạy lần
lượt.

Số câu không đổi theo số dòng: cả request khoảng 7 câu khi cache đã nóng, 16 câu lần đầu (SQLite, test
`tests/server/documents.test.ts:553`; build-decisions.md:896-897). Phần SQL trên Postgres 17 với 100.000 chứng từ, trang
20 dòng, p95: phạm vi Cá nhân 6 ms, Cùng đơn vị 2–3 ms, lọc trạng thái 0,95 ms, "chứa" 1,3 ms, dòng hàng `EXISTS`
2,1 ms, tìm một từ 1 ms, từ dưới 3 ký tự hiếm 42 ms; đếm có trần tối đa 13–24 ms (build-decisions.md:734-753, 885-887,
930-933). Thời gian HTTP đầu cuối của danh sách chứng từ chưa đo; số HTTP duy nhất là `GET /api/users` 20 dòng p50
11,2 ms, p95 14,9 ms, 132 request/giây với 10 đồng thời (Postgres, build-plan.md:24-25).

## 3. Luồng nền

Mọi lịch và việc nền đi qua `@nocobase/jobs`; với `jobs.default: redis` mỗi lịch là một BullMQ job scheduler, mỗi tick
chỉ một tiến trình nhận, việc của tiến trình chết được tiến trình khác chạy lại sau khoảng 30–90 giây
([redis-plugins.md](redis-plugins.md) mục Jobs; đo 77 giây ở mục "Kiểm thật sau khi bật"). Concurrency mặc định của một
backend là 1 (`node_modules/@nocobase/jobs/dist/config.js:36`), tính theo từng tiến trình.

| Việc                                                                     | Lịch hay hàng                                                           | Nhịp         | Ở đâu chạy khi nhiều tiến trình            | Nguồn                                                                                                |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------- | ------------ | ------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Quét duyệt (nhắc, quá hạn, gửi lại thông báo chưa gửi, bắt đầu uỷ quyền) | lịch `erp2.approval`, tối đa 500 việc mỗi loại một lượt                 | 60 s         | một tiến trình mỗi tick (Redis)            | `server/providers/approval.ts:33,171-174`                                                            |
| Quét phân việc (hạn, người nghỉ)                                         | lịch `erp2.assignment`                                                  | 60 s         | như trên                                   | `server/providers/assignment.ts:33,153-156`                                                          |
| Việc kéo theo của quy trình, dọn lần chạy                                | job và lịch `erp2.process`, thử 3 lần, cách 30 s gấp đôi                | 60 s         | như trên                                   | `server/providers/process.ts:33,61-64`, `server/process/lifecycle.ts:110`                            |
| Outbox nhật ký                                                           | lịch `erp2.audit-outbox`                                                | 60 s         | như trên                                   | `server/providers/audit.ts:39,108-111`                                                               |
| Xoá nhật ký quá hạn                                                      | lịch `erp2.audit-retention`, lô 1.000 dòng, nghỉ 50 ms                  | 1 ngày       | như trên                                   | `server/providers/audit.ts:95-98`, build-decisions.md:162                                            |
| Dọn bản xem trước và file Excel cũ                                       | lịch `erp2.excel`                                                       | 1 giờ        | như trên                                   | `server/providers/excel.ts:41,212-215`                                                               |
| Dọn mutation receipts                                                    | lịch `app.mutation-receipts`                                            | 1 giờ        | như trên                                   | `server/providers/submission.ts:47-50`                                                               |
| Xuất, nhập, hoàn tác Excel                                               | job `erp2.excel` trên backend mặc định, concurrency 1                   | theo yêu cầu | tiến trình nào rảnh nhận                   | `server/providers/excel.ts:143-148,208-211`                                                          |
| Delivery thông báo                                                       | job của plugin Notification trên backend `notifications`, concurrency 8 | theo yêu cầu | chia cho mọi tiến trình, 8 × số tiến trình | `config.yml:146-148,290-296`, [.agents/rules/notifications.md](../../.agents/rules/notifications.md) |
| Lịch của plugin Scheduler                                                | lịch theo `scheduler.jobs` hay `jobs.default`                           | theo lịch    | một tiến trình mỗi tick                    | `server/config/scheduler.ts`                                                                         |

Có bốn vòng hẹn giờ chạy riêng ở mỗi tiến trình, không qua jobs: plugin Notification soát Delivery mỗi 30 giây (cố ý
chạy ở mọi tiến trình, lease của Delivery chặn trùng; `node_modules/@nocobase/app-plugin-notification/dist/server/notification-reconcile-job.js:9-16`,
`manager.js:85`); plugin Scheduler soát lượt bắn mỗi 60 giây (`app-plugin-scheduler/dist/server/providers/scheduler.js:59`);
plugin Mail kích hàng chuyển thư mỗi 1 giây và đồng bộ hộp thư mỗi 60 giây (`app-plugin-mail/dist/server/runtime.js:111-113`;
`mail.providers` đang rỗng, chưa kiểm vòng này có truy vấn database hay không); realtime kiểm lại phiên của từng kết nối
WebSocket mỗi 30 giây (`@nocobase/realtime/dist/server/service.js:97`, mặc định `sessionCheckIntervalMs` 30000 theo
`config.yml`).

Realtime: app không tự phát sự kiện; plugin in-app inbox, authentication và mail phát. Với broker Redis, sự kiện phát ở
tiến trình này tới được trình duyệt nối vào tiến trình kia; mất Redis thì `publish` bị từ chối và nối lại thì trình
duyệt nhận `resync` để đọc lại ([redis-plugins.md](redis-plugins.md) mục Realtime). Tiến độ Excel không qua realtime:
trang hỏi lại mỗi 1 giây khi task còn chạy (`client/components/excel/model.ts:139`), trang lịch sử mỗi 2 giây
(`client/pages/excel/history.tsx:233`).

Excel: task chạy với danh tính người bấm và đi qua `DocumentService` như thao tác tay; mỗi bản ghi nhập là một
transaction; xuất đọc mọi mã theo thứ tự một lần rồi đọc theo lô 200 mã, ghi file từng dòng, nhường event loop sau mỗi
trang (build-decisions.md:2150-2196, 2243-2290). Thông báo: queue `@nocobase/queue` trên Redis đã cấu hình nhưng chưa có
producer nào; chỉ `app-plugin-foundation` đọc nó để hiện trạng thái (grep `queueServiceToken` trong `node_modules/@nocobase`).

## 4. Trạng thái nằm ở đâu

Tìm bằng grep `new Map`, `cache`, `TTL`, `Date.now() -`, `setInterval` trong `server/` và đọc các plugin liên quan. Cột
"Nhiều tiến trình" nói chuyện gì xảy ra khi chạy từ hai tiến trình trở lên.

| Trạng thái                                                                    | Làm mới                                                                                         | Nhiều tiến trình                                                                                                                                                                                                                                                             | Nguồn                                                                                                                                                                          |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Cây tổ chức (cả cây, mọi thành viên)                                          | đọc `version` mỗi request, nạp lại khi số đổi; mọi lần ghi tăng số trong transaction            | đúng ngay ở request kế tiếp; mỗi tiến trình giữ một bản và tự nạp lại. Ngoài request (việc nền) không có ghi nhớ, mỗi lần gọi đọc `version`                                                                                                                                  | `server/organization/service.ts:225-248`                                                                                                                                       |
| Cây tổ chức đọc trong transaction                                             | không cache: đọc cả cây qua transaction mỗi lần                                                 | không ảnh hưởng                                                                                                                                                                                                                                                              | `server/organization/service.ts:256-258`, `server/assignment/service.ts:1007,1172,1266`                                                                                        |
| Mẫu số và cài đặt đánh số của từng loại                                       | 30 s; tiến trình tự sửa thì xoá ngay; gặp trùng số thì xoá                                      | tiến trình khác chậm tối đa 30 s; không sinh trùng số vì bộ đếm ở database và ràng buộc unique (build-decisions.md:1149-1155)                                                                                                                                                | `server/numbering/service.ts:69,232,257-259`                                                                                                                                   |
| Cài đặt thông báo (bật, tắt kênh, nội dung sửa)                               | 5 s; tiến trình tự sửa thì xoá ngay                                                             | tiến trình khác chậm tối đa 5 s                                                                                                                                                                                                                                              | `server/notification-settings/service.ts:71,329-340`                                                                                                                           |
| Giới hạn gửi thử thông báo (10 lần mỗi 10 phút)                               | cửa sổ trượt trong bộ nhớ                                                                       | mỗi tiến trình đếm riêng                                                                                                                                                                                                                                                     | `server/notification-settings/service.ts:72,278,929-945`                                                                                                                       |
| Chỉ mục người (cả bảng user, đã bỏ dấu)                                       | một câu "dấu" (đếm và mốc lớn nhất) mỗi request có dùng, nạp lại khi dấu đổi                    | đúng ngay; mỗi tiến trình giữ một bản                                                                                                                                                                                                                                        | `server/users/directory.ts:50-131`                                                                                                                                             |
| Tên API key trong nhật ký                                                     | 5 phút                                                                                          | đổi tên key hiện chậm tối đa 5 phút                                                                                                                                                                                                                                          | `server/audit/service.ts:290,421-424,746-757`                                                                                                                                  |
| Danh sách module của bộ lọc Nhật ký                                           | 60 s                                                                                            | module mới hiện chậm tối đa 60 s                                                                                                                                                                                                                                             | `server/routes/audit.ts:175,209-236`                                                                                                                                           |
| Phiên bản luồng duyệt, phiên bản tham số quy trình                            | không hết hạn, không giới hạn số mục; dòng phiên bản không bao giờ đổi                          | an toàn vì dữ liệu bất biến; bộ nhớ tăng theo số phiên bản (nhỏ)                                                                                                                                                                                                             | `server/approval/service.ts:309,350-372`, `server/process/parameters.ts:76,113-127`                                                                                            |
| Giới hạn gửi lỗi trình duyệt (`/api/clientErrors`)                            | cửa sổ theo người, dọn khi quá 10.000 mục                                                       | mỗi tiến trình đếm riêng                                                                                                                                                                                                                                                     | `server/routes/client-errors.ts:42-60`                                                                                                                                         |
| Sổ đăng ký loại chứng từ, kiểu đối tượng nhật ký, kịch bản thông báo          | dựng lúc khởi động từ code                                                                      | giống nhau ở mọi tiến trình cùng bản build                                                                                                                                                                                                                                   | `server/documents/registry.ts:509-514`, `server/audit/service.ts:405`, `server/notification-settings/service.ts:270-272`                                                       |
| Ghi nhớ theo request (cây, quyền theo loại, chỉ mục người)                    | sống trong một request (`AsyncLocalStorage`)                                                    | không ảnh hưởng                                                                                                                                                                                                                                                              | `server/telemetry/request-store.ts:23-36`                                                                                                                                      |
| Caching lõi (`memory`, 2.000 mục, TTL mặc định 5 phút)                        | LRU                                                                                             | mỗi tiến trình một bản; `@nocobase/caching` chỉ có driver memory ([redis-plugins.md](redis-plugins.md):301-304)                                                                                                                                                              | `server/config/caching.ts:9-17`                                                                                                                                                |
| Phiên Better Auth trong caching lõi                                           | ghi khi đăng nhập hay làm mới phiên ở tiến trình đó, TTL theo hạn phiên; trượt thì đọc database | đăng xuất hay thu hồi phiên ở tiến trình B xoá database và bộ nhớ của B, còn bản trong bộ nhớ của A vẫn được chấp nhận tới khi hết hạn hay bị đẩy khỏi LRU. Đọc code, chưa kiểm thực tế; lần thử ở redis-plugins.md chỉ thử chiều đăng nhập và đăng xuất cùng một tiến trình | `node_modules/@nocobase/app-plugin-authentication/dist/server/auth-storage.js`, `providers/authentication.js:137`; better-auth 1.7.21 `db/internal-adapter.mjs:94-106,349-370` |
| Mã xác minh của Better Auth (mã đăng nhập thiết bị cho CLI, đặt lại mật khẩu) | chỉ trong caching lõi khi không bật `verification.storeInDatabase` (app không bật)              | tạo ở tiến trình này thì tiến trình kia không thấy. Chưa kiểm plugin nào trong app thực sự dùng bảng xác minh                                                                                                                                                                | better-auth `db/internal-adapter.mjs:746-779`, `server/config/auth.ts`                                                                                                         |
| Giới hạn số lần gọi của Better Auth (bật khi production, 100 lần mỗi 10 s)    | bộ đếm trong caching lõi                                                                        | mỗi tiến trình đếm riêng                                                                                                                                                                                                                                                     | better-auth `context/create-context.mjs:170-175`                                                                                                                               |
| Giới hạn `/api` của lõi (`api.rateLimit`)                                     | đang tắt                                                                                        | nếu bật thì mỗi tiến trình đếm riêng (chú thích trong `config.yml`)                                                                                                                                                                                                          | `server/config/api.ts`, `config.yml` mục `api`                                                                                                                                 |
| Session lõi (`session.default: memory`)                                       | theo cookie                                                                                     | chưa thấy code của app hay plugin nào đọc; chưa kiểm sâu                                                                                                                                                                                                                     | `server/config/session.ts:23`                                                                                                                                                  |
| Bộ phân giải collection dùng chung (bản vá `@nocobase/db`)                    | bỏ khi metadata đổi, migration, DDL qua adapter                                                 | mỗi tiến trình một bộ; DDL thô do tiến trình khác chạy thì phải khởi động lại server                                                                                                                                                                                         | [.agents/rules/database.md](../../.agents/rules/database.md)                                                                                                                   |
| Snowflake `workerId`                                                          | cấu hình                                                                                        | mặc định 0 cho mọi tiến trình; hai tiến trình cùng 0 có thể sinh trùng mã (nhật ký dùng mã snowflake). Phải đặt `SNOWFLAKE_WORKER_ID` khác nhau                                                                                                                              | `server/config/snowflake.ts:11-16`, `config.yml:202`, `server/providers/audit.ts:47`                                                                                           |
| Kết nối WebSocket và hàng chờ tin của từng kết nối                            | theo kết nối                                                                                    | gắn với tiến trình đang giữ socket; broker Redis lo phần phát chéo                                                                                                                                                                                                           | [redis-plugins.md](redis-plugins.md) mục Realtime                                                                                                                              |
| Backend memory của jobs và queue (`storage/jobs`, `storage/queue`)            | đọc lúc khởi động, ghi lúc dừng                                                                 | chỉ dùng khi không chọn Redis; khi đó mỗi tiến trình chạy bản lịch riêng                                                                                                                                                                                                     | `server/config/jobs.ts`, `server/config/queue.ts`, `config.yml` chú thích mục jobs                                                                                             |

Ngoài các mục trên, mỗi tiến trình còn giữ pool kết nối database của riêng nó: knex với Postgres mặc định tối đa 10 kết
nối (`server/config/database.ts` không đặt `pool`; con số 10 theo [.agents/rules/notifications.md](../../.agents/rules/notifications.md):54).

## 5. Bản đồ hiệu năng theo tầng

Ngân sách gốc ở build-plan.md:27-43; số đo ở build-decisions.md và các tài liệu dẫn kèm. "Đạt" nghĩa là đo được dưới
ngân sách ở quy mô ghi trong cột số đo, không phải mọi quy mô.

| Tầng      | Chỗ                                 | Ngân sách                           | Số đo (nguồn)                                                                                                                        | Tình trạng                       |
| --------- | ----------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| Database  | Phạm vi Cá nhân, Cùng đơn vị        | p95 < 50 ms, 100.000 chứng từ       | trang 20 dòng dưới 7 ms với GIN trigram năm cột; không index 65–95 ms (build-decisions.md:734-753)                                   | đạt; 1 triệu chưa đo             |
| Database  | Lọc và tìm trong danh sách          | p95 < 50 ms, 100.000                | 0,9–2,9 ms; từ ngắn hiếm 42 ms, tăng theo số bản ghi (build-decisions.md:885-887, 930-933)                                           | đạt, sát ngưỡng ở từ ngắn        |
| Database  | Đếm tổng                            | không có ngân sách riêng            | đếm hết phạm vi rộng 198 ms, đếm có trần 1.000 tối đa 13 ms (build-decisions.md:752)                                                 | đã có trần                       |
| Database  | Nhật ký 1 triệu dòng, trang 50 dòng | < 100 ms                            | trang đầu 3,6 ms, lọc module 11 ms, trang sâu 2,1 ms, từ hiếm 50 ms cộng đếm 55 ms nên chạy song song (build-decisions.md:1026-1031) | đạt                              |
| Database  | Ghi nhật ký                         | một INSERT trong transaction sẵn có | 7 ms một dòng trên bảng 1 triệu (build-decisions.md:219)                                                                             | đạt                              |
| Database  | Cấp số                              | thêm tối đa 2 câu                   | 1–2 câu qua knex trực tiếp (build-decisions.md:1140-1148)                                                                            | đạt                              |
| Database  | Gửi duyệt 4 cấp 10 người            | tối đa 15 câu                       | 11 câu trên SQLite (build-decisions.md:1434-1437)                                                                                    | đạt; thời gian chưa đo           |
| Database  | Một chứng từ khi nhập (Postgres)    | không có                            | 14 câu, khoảng 12 ms (build-decisions.md:2287)                                                                                       | ghi lại                          |
| Server    | Mỗi request có kiểm quyền           | thêm tối đa 2 câu cho tổ chức       | 1 câu `SELECT version` (build-decisions.md:458)                                                                                      | đạt                              |
| Server    | Danh sách chứng từ                  | số câu cố định                      | khoảng 7 câu khi nóng, như nhau ở 10 và 1.000 dòng (build-decisions.md:896)                                                          | đạt; thời gian HTTP chưa đo      |
| Server    | Request rỗng và danh sách người     | không có                            | `/api/healthz` p95 1,37 ms; `/api/users` 20 dòng p95 15,9 ms, 127 request/s với 10 đồng thời, có SDK (logging.md:181-189)            | gốc so sánh                      |
| Server    | Log kỹ thuật                        | thêm khoảng 1 ms p95                | +0,3 ms request rỗng, +1 ms tuần tự, +6 ms ở 10 đồng thời, giảm 4% thông lượng (logging.md:187-189)                                  | đạt                              |
| Server    | Tìm kiếm chung                      | < 1 s dù một loại chậm              | 548 ms trên SQLite với 5 loại giả, một loại làm chậm 900 ms (build-decisions.md:1056-1059)                                           | đạt với 5 loại; >10 loại chưa đo |
| Server    | Chỉ mục người, 10.000 người         | không có                            | nạp và tìm 130 ms, tìm lại 11 ms, `GET /erp/users?q=` 152 ms, sắp theo lần đăng nhập 218 ms (Postgres, build-decisions.md:1616-1624) | ghi lại                          |
| Việc nền  | Quét hạn duyệt và hạn việc          | mỗi phút, tối đa 500 việc mỗi lần   | 520 việc tới giờ nhắc chia 500 rồi 20 (build-decisions.md:1437)                                                                      | đạt                              |
| Việc nền  | Xuất Excel 100.000 dòng             | bộ nhớ không tăng theo số dòng      | 16,3 s, giữ thêm 11,5 MB, event loop giữ lâu nhất 0,28 s (Postgres, build-decisions.md:2275-2283)                                    | đạt                              |
| Việc nền  | Nhập Excel 5.000 dòng               | < 2 phút                            | danh mục 29,3 s, 5.000 chứng từ A với 10.000 dòng hàng 59,2 s (Postgres, build-decisions.md:2275-2283)                               | đạt                              |
| Việc nền  | Web push                            | không có                            | 1.000 thiết bị 19,9 s, 5.000 thiết bị 89 s ở RTT 40 ms; khoảng 55 lần gửi/s mỗi tiến trình (build-decisions.md:2559-2589)            | ghi lại; người gọi chờ xếp hàng  |
| Việc nền  | Thu hồi việc của tiến trình chết    | không có                            | khoảng 77 s với export, 30–90 s với queue (redis-plugins.md:376-377, 425-428)                                                        | ghi lại                          |
| Tệp       | Upload                              | không có                            | 100 MB giữ 29–41 MB bộ nhớ, event loop chặn tối đa 16 ms đo riêng (build-decisions.md:2481-2493)                                     | ghi lại; qua internet chưa đo    |
| Tệp       | Download qua Caddy                  | không có                            | tệp 200 MB khoảng 1,1 GB/s, tiến trình app gần như không tốn CPU (build-decisions.md:2659-2665)                                      | ghi lại; qua tên miền chưa đo    |
| Giao diện | Mở ngăn bên phải                    | không có                            | Loại thông báo mở 57–76 ms; Nhật ký mở 121 ms, vẫn vẽ lại cả bảng 2.491 lần (drawer.md:130-143)                                      | ghi lại; bản build chưa đo       |
| Giao diện | Gõ tìm, lọc, cấu hình bảng          | không gọi thừa                      | ô tìm chờ 300 ms, tìm chung 200 ms từ 2 ký tự, cấu hình bảng gộp 500 ms (build-plan.md:155-156, 364, 471)                            | đúng thiết kế                    |

Chưa đo ở tầng nào: thời gian HTTP đầu cuối của danh sách và lưu chứng từ trên Postgres ở 100.000 và 1 triệu chứng từ
có nhiều người cùng lúc; số câu và thời gian của kho quyền mỗi request; kích thước và thời gian nạp cây tổ chức ở cây
lớn; số request đồng thời một tiến trình chịu được trước khi p95 vượt 1 giây (mốc cảnh báo của logging.md:114-116); kích
thước bundle và thời gian tải trang đầu của giao diện; độ trễ event loop khi chạy thật (SDK có gửi số đo event loop mỗi
15 giây theo build-decisions.md:60, nhưng chưa có cảnh báo nào dựa trên nó).

## 6. Chỗ nghẽn và giới hạn đã biết

Xếp từ nặng tới nhẹ theo hai tiêu chí: làm người dùng chờ lâu ở quy mô vừa, hoặc chặn việc chạy nhiều tiến trình.

**Nặng**

1. **Thông báo hàng loạt xếp hàng trong request của người bấm.** Duyệt hay phân việc gửi thông báo trong
   `tx.afterCommit` và request chờ phần xếp hàng xong: 2.500 người mất 36 s (`server/approval/service.ts:1755-1759`,
   `server/assignment/service.ts:563-567`; build-decisions.md:2576-2578). Mỗi Delivery tốn khoảng 25 câu SQL và 3
   transaction, nằm ở plugin Notification và tầng query, nên một tiến trình gửi tối đa khoảng 55 lần mỗi giây
   (build-decisions.md:2587-2589). Đề xuất có sẵn: tách phần xếp hàng thành job (build-decisions.md:2607-2611).
2. **Phiên đăng nhập và mã snowflake chưa an toàn khi chạy nhiều tiến trình.** Better Auth giữ phiên, mã xác minh và bộ
   đếm giới hạn trong caching memory của từng tiến trình (mục 4). Thu hồi phiên hay đăng xuất ở tiến trình này không xoá
   bản trong bộ nhớ của tiến trình kia, kể cả khi Caddy bám tiến trình theo cookie (người bị thu hồi và quản trị viên có
   thể ở hai tiến trình khác nhau). `workerId` mặc định 0 ở mọi tiến trình (`server/config/snowflake.ts:11`). Cả hai
   đọc từ code, chưa kiểm thực tế; lần chạy thử hai tiến trình ở redis-plugins.md:416-434 không thử hai chỗ này.
3. **Pool database 10 kết nối mỗi tiến trình dùng chung cho mọi thứ.** Delivery thông báo chạy 8 cùng lúc, Excel 1,
   việc kéo theo của quy trình 1, các lượt quét, và mỗi loại của tìm kiếm chung giữ một kết nối trong transaction riêng
   ([.agents/rules/notifications.md](../../.agents/rules/notifications.md):53-55; `server/documents/global-search.ts:120-128,166-171`).
   Một đợt thông báo lớn chỉ chừa khoảng 2 kết nối cho request. Chưa đo request chờ pool lâu bao nhiêu.
4. **Excel chạy từng task một mỗi tiến trình.** Job `erp2.excel` ở backend mặc định, concurrency 1
   (`server/providers/excel.ts:208-211`, `node_modules/@nocobase/jobs/dist/config.js:36`). Nhập 5.000 chứng từ mất
   59 s trên Postgres, nên task của người sau chờ cả phút; thêm tiến trình thì chia được.

**Vừa**

5. **Tìm kiếm chung chạy song song theo số loại.** Trên Postgres mỗi loại một transaction và một kết nối, đồng hồ 500 ms
   tính cả lúc chờ kết nối, nên khi số loại vượt kích thước pool các loại sau dễ báo hết giờ và request khác cùng chờ
   (`server/documents/global-search.ts:115-128,166-171`; build-decisions.md:1046-1049). Gọi mỗi lần gõ sau 200 ms.
   `statement_timeout` đặt bằng `SET LOCAL` (`:127`), nên dùng được sau PgBouncer chế độ transaction.
6. **Driver SQLite chạy đồng bộ.** Task nào chỉ `await` truy vấn thì không nhường event loop; xuất 20.000 dòng từng giữ
   event loop 2,7 s, đợt xếp hàng 500 thông báo giữ 5,5 s (build-decisions.md:2182-2188, 2590-2591). Đã chèn chỗ nhường
   ở Excel. Chỉ máy dev dùng SQLite, nhưng mọi số đo làm trên SQLite đều không đại diện cho bản chạy thật.
7. **Cả cây tổ chức đọc lại trong transaction.** Mỗi bước quy trình làm ra việc, mỗi chứng từ tạo từ việc được giao và
   mỗi lần ghi tổ chức đọc 6 câu cả cây qua transaction, không dùng cache (`server/assignment/service.ts:1007,1172,1266`,
   `server/organization/service.ts:256-258,276-310`). Mỗi tiến trình cũng giữ cả cây trong bộ nhớ. Chưa đo ở cây lớn.
8. **Chỉ mục người giữ cả bảng user trong bộ nhớ** và mỗi request có dùng chạy một câu đếm và lấy mốc lớn nhất trên cả
   bảng (`server/users/directory.ts:57-77,116-131`). 10.000 người: nạp 130 ms, sắp theo lần đăng nhập 218 ms trên
   Postgres (build-decisions.md:1616-1624).
9. **Xuất đọc mọi mã khớp vào bộ nhớ một lần** (`server/documents/service.ts:986-1022`). Ở 100.000 dòng event loop bị
   giữ lâu nhất 0,28 s trên Postgres và đó là phần giữ lâu nhất còn lại (build-decisions.md:2211, 2281). 1 triệu
   dòng chưa đo.
10. **DataTable vẽ lại cả bảng khi mở ngăn ở trang Nhật ký** (2.491 lần, khối chặn khoảng 120 ms; drawer.md:142-144).
    Bỏ hẳn cần memo từng dòng trong `DataTable`.
11. **Tìm theo từ ngắn và từ hiếm tăng theo số bản ghi.** Trigram không thu hẹp được từ dưới 3 ký tự: 42 ms ở 100.000
    chứng từ (build-decisions.md:930-933); nhật ký từ hiếm 50 ms cộng đếm 55 ms ở 1 triệu dòng (build-decisions.md:1026-1029).

**Nhẹ hoặc thuộc vận hành**

12. **Bản vá thư viện phải làm lại mỗi lần nâng cấp.** `@nocobase/db` (phân giải collection dùng chung; thiếu nó nhập
    5.000 dòng mất 218 s), web push (giữ kết nối, ký VAPID một lần) và foundation (chữ tiếng Việt). `pnpm install` dừng
    khi bản vá không còn áp được ([.agents/rules/database.md](../../.agents/rules/database.md) mục Upgrading,
    [.agents/rules/notifications.md](../../.agents/rules/notifications.md), `patches/`).
13. **Một Redis duy nhất.** Không hỗ trợ Sentinel hay Cluster; Redis đã chọn mà không vào được thì app không khởi động,
    đang chạy mà mất Redis thì realtime từ chối phát và việc nền không xếp được ([redis-plugins.md](redis-plugins.md)).
14. **Vòng hẹn giờ ở mỗi tiến trình.** Kiểm phiên của mọi kết nối WebSocket mỗi 30 s, Mail kích mỗi 1 s, Notification
    soát mỗi 30 s (mục 3). Chưa đo chi phí; với 5.000 kết nối, phần kiểm phiên là khoảng 170 lần mỗi giây mỗi tiến trình
    theo phép chia, phần lớn trúng bộ nhớ.
15. **DDL thô từ tiến trình khác** (một migration chạy bằng CLI riêng khi server đang chạy) cần khởi động lại server
    ([.agents/rules/database.md](../../.agents/rules/database.md) mục "What it does not cover").

## 7. Triển khai và mở rộng

Hiện tại: `ecosystem.config.js` khai một tiến trình pm2 chế độ fork chạy `node --import ./dist/server/telemetry/instrument.js
./dist/server/standalone.js`; cấu hình nằm ở `config.yml` cạnh bản build, mật khẩu ở biến môi trường. Máy dev là một máy
8 GB chạy cùng lúc Node, SQLite, container `erp2-redis`, Caddy và các phiên làm việc khác; SigNoz cần tối thiểu 4 GB
riêng ([logging.md](logging.md):109-112). Migration và seed tự chạy lúc khởi động (`config.yml` mục
`database.connections.main.migrations.autoRun: true`). Dev đã chạy thử hai tiến trình trên bản sao database với Redis
và phiên trong database ([redis-plugins.md](redis-plugins.md):416-434).

Để chạy nhiều tiến trình trên một máy, cần đủ các điều kiện sau; ba điều đầu đã có ở dev:

- Postgres. SQLite một người ghi và driver đồng bộ, không chia được giữa tiến trình.
- Bốn backend Redis cùng server, cùng `db`, cùng `namespace` ở mọi tiến trình; đặt `namespace` riêng cho bản chạy thật
  (`.agents/rules/redis-plugins.md`). Jobs, queue và realtime đổi cùng lúc ở mọi tiến trình.
- Phiên Better Auth lưu trong database (`server/config/auth.ts:34`) để cookie dùng được ở mọi tiến trình.
- `SNOWFLAKE_WORKER_ID` khác nhau cho mỗi tiến trình (mục 4). Chưa làm.
- Xử lý bản phiên, mã xác minh và bộ đếm của Better Auth nằm trong bộ nhớ từng tiến trình (mục 6, chỗ 2). Chưa có cách
  và chưa kiểm; xem Còn mở.
- Tổng kết nối database là 10 × số tiến trình; vượt `max_connections` của Postgres thì cần PgBouncer chế độ
  transaction. Chưa kiểm `@nocobase/db` có dùng prepared statement có tên hay không (thứ PgBouncer chế độ này không
  chịu).
- Caddy chia request cho các tiến trình với `health_uri /main/api/healthz`; bám tiến trình bằng cookie là tuỳ chọn để
  bớt nối lại WebSocket ([redis-plugins.md](redis-plugins.md):431-432).
- Hai tiến trình khởi động cùng lúc đều chạy migration; `@nocobase/db` có khoá migration
  (`node_modules/@nocobase/db/dist/src/migration/internal/lock.js`), chưa kiểm hai tiến trình khởi động cùng lúc.

Khi tách sang nhiều máy thì thêm: ổ tệp dùng chung (ổ `local` ở `/srv/erp2/files` chỉ thấy được trên một máy; cần S3
hoặc ổ mạng, và Caddy chỉ gửi tệp thay Node được với ổ `fs`; build-decisions.md:2522-2524), Redis và Postgres nghe trên
mạng nội bộ có TLS và mật khẩu (đã thử TLS và `requirepass` ở redis-plugins.md:433-434), và bộ thu OTel trên từng máy
app.

Khi nào tách thành phần ra máy riêng: chưa có số đo tải để đặt ngưỡng. Những gì đã biết: Postgres và Node tranh CPU trên
cùng máy (mỗi Delivery 20 ms CPU, xuất Excel một phần ba thời gian chờ database); SigNoz cần 4–8 GB RAM và 4 CPU khi
chạy thật nên trên máy 8 GB là thành phần đầu tiên nên rời ra (logging.md:109-112); Redis nhẹ (chỉ giữ việc chờ, lịch và
khoá) nên có thể ở cùng máy database. Tách riêng tiến trình chỉ chạy việc nền (không nhận request) hiện chưa có cấu hình
trong app; plugin Scheduler có cờ `consume` (`scheduler.js:50-58`) nhưng chưa kiểm `@nocobase/jobs` có tắt nhận việc
theo tiến trình được không.

## 8. Còn mở

Cần chủ dự án quyết:

- Quy mô đích để đặt ngân sách: số người dùng cùng lúc, số chứng từ mỗi năm, số người nhận lớn nhất của một thông báo,
  số loại chứng từ dự kiến (tìm kiếm chung cần đo lại khi vượt khoảng 10 loại).
- Phần cứng bản chạy thật: Postgres và SigNoz chung máy với app hay máy riêng.

Cần người điều phối quyết hoặc giao đo:

- Cách xử lý phiên, mã xác minh và bộ đếm của Better Auth khi nhiều tiến trình: driver caching dùng chung (lõi chưa có),
  tắt secondary storage, hay cách khác; trước đó cần một test thu hồi phiên ở tiến trình B rồi gọi vào tiến trình A.
- Tách phần xếp hàng thông báo khỏi request (outbox hoặc job) và có giảm 25 câu SQL mỗi Delivery được không mà không vá
  plugin.
- Kích thước pool database mỗi tiến trình và có cần PgBouncer; cần đo request chờ pool khi có đợt thông báo hoặc tìm
  kiếm chung nhiều loại.
- Concurrency của Excel (1 mỗi tiến trình) có giữ không.
- Có tách tiến trình chỉ chạy việc nền không.
- Các phép đo còn thiếu ở mục 5: HTTP đầu cuối của danh sách và lưu chứng từ trên Postgres ở 100.000 và 1 triệu chứng
  từ với nhiều người cùng lúc; số câu của kho quyền mỗi request; nạp cây tổ chức ở cây lớn; bundle và tải trang đầu;
  chi phí vòng Mail 1 s khi chưa có hộp thư; cảnh báo dựa trên độ trễ event loop.
