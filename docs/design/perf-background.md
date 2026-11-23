# Hiệu năng: thông báo và việc nền

Trạng thái: đề xuất thiết kế, viết ngày 2026-11-23 theo code ở commit `7143229`. Chủ dự án nói "làm đi" cùng ngày; B1
và B1a đã làm ngày 2026-11-23 (xem "Đã làm" cuối mục B1). Các mục khác vẫn ở mức thiết kế. Thuộc đợt thiết kế hiệu năng
([perf-program.md](perf-program.md)), mảng "Thông báo và việc nền", chỗ nghẽn 1, 4, 5, 6 của
[architecture.md](architecture.md) mục 6. Bậc 1, 2, 3 là ba quy mô giả định trong perf-program.md.

Đường dẫn `file:dòng` tính từ gốc repo; plugin đọc ở `node_modules/@nocobase/<plugin>/dist/...` với đúng bản đang cài
(`app-plugin-notification` 2.0.0-beta.9, `app-plugin-notification-web-push` 0.1.0-beta.9 đã vá, `app-plugin-mail`
1.0.0-beta.26, `app-plugin-scheduler` 1.0.0-beta.25, `@nocobase/db` 1.0.0-beta.29 đã vá, BullMQ 6.3.6). Chỗ ghi "ước
tính" là phép tính từ số đo có sẵn, chưa đo; chỗ ghi "hiểu biết chung" là chưa kiểm bằng nguồn hay code.

Chức năng giữ nguyên trong mọi đề xuất: cùng người nhận, cùng nội dung, cùng kênh, cùng công tắc ở Cài đặt hệ thống ›
Thông báo, cùng nhật ký gửi (`notificationDispatches`, `notificationDeliveries`), cùng khoá chống gửi trùng
(idempotency key của từng notice).

## Tóm tắt quyết định đề xuất

| #   | Quyết định                                                                                                         | Bậc cần                      |
| --- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------- |
| B1  | Đã làm: notice ghi vào outbox trong chính transaction nghiệp vụ; job tách người nhận theo lô 200; request trả ngay | 1                            |
| B1a | Đã làm: notifier coi lỗi `IDEMPOTENCY_KEY_CONFLICT` là "đã xếp hàng" (sửa lỗi vòng gửi lại vô tận)                 | 1                            |
| B2  | Vá `app-plugin-notification`: claim và mở attempt bằng một câu, bỏ các câu đọc lại; từ khoảng 15–17 xuống 8 câu    | 2                            |
| B2a | Notifier đọc thiết bị web push theo lô thay vì mỗi người một câu                                                   | 2                            |
| B3  | Excel: backend riêng, hai hàng "nhỏ" và "lớn", mỗi người một việc lớn chạy cùng lúc                                | 1 (hai hàng), 2 (theo người) |
| B3a | Tách tiến trình chỉ chạy việc nền, theo D5 của perf-multiprocess.md (công tắc `JOBS_REDIS_CONSUME`)                | 2                            |
| B4  | Tìm kiếm chung: giới hạn số kết nối dùng cùng lúc, đồng hồ tính từ lúc có kết nối, hạn tổng của cả request         | 1 khi quá 6 loại             |
| B4a | Chỉ mục tìm chung dùng chung chỉ xét khi đo thấy B4 không đủ ở trên 30 loại                                        | 3, có điều kiện              |
| B5  | Quét duyệt và phân việc chạy hết hàng tới trong một lượt (có hạn giờ), notice đi qua outbox; index một phần        | 2                            |
| B5a | Vòng 1 giây của plugin Mail: chủ dự án chọn bỏ đăng ký plugin hay giữ                                              | 3                            |
| B6  | Danh sách số đo phải làm lại trên Postgres                                                                         | trước mọi bậc                |

## B1. Thông báo hàng loạt ra khỏi request của người bấm

### Vấn đề

Khi một bước duyệt hay phân việc làm ra notice, service đăng ký một `afterCommit` gọi notifier
(`server/approval/service.ts:1755-1759`, `server/assignment/service.ts:557-567`). `transaction()` của `@nocobase/db`
chỉ trả về sau khi chạy xong mọi callback sau commit (`node_modules/@nocobase/db/dist/src/database/internal/knex/connection.js:337-340`,
`transaction-callbacks.js` hàm `commit` chờ lần lượt từng callback), nên request của người bấm chờ notifier xếp hàng
xong cho mọi người nhận. Notifier làm tuần tự từng người (`server/approval/notify.ts`, hàm `deliver`): đọc thiết bị web
push của người đó (một câu qua repository), rồi `notificationService.send` (khoảng 9–10 câu, xem B2), khoảng 15 ms CPU
mỗi người trên Postgres. Đo được: 500 người 7,9 s, 2.500 người 36 s ở RTT 40 ms (build-decisions.md, "Gửi thông báo
đẩy hàng loạt"). Ở bậc 1 (500 người) đã vượt ngân sách "không thao tác nào bắt người bấm chờ việc của người khác".

Đọc code còn thấy ba lỗ hổng độ tin cậy, có sẵn từ trước, cần sửa cùng lúc vì cùng một đường:

1. **Notice phân việc và notice nhắc tên trong bình luận mất khi tiến trình chết** giữa COMMIT và lúc xếp hàng xong.
   Duyệt có lưới an toàn (`notifiedAt` trên việc duyệt và vòng duyệt, lịch quét gửi lại sau `RESEND_AFTER_MS` 60 s,
   `server/approval/service.ts:77,2707-2763`), còn phân việc bỏ qua kết quả `deliver` (`server/assignment/service.ts:566`)
   và bình luận gọi notifier sau transaction trong request (`server/record-page/comments.ts:255-256,360`); không có cột
   hay lịch nào gửi lại.
2. **Vòng gửi lại vô tận khi nội dung đổi.** Plugin tính dấu vân tay của cả yêu cầu, gồm danh sách thiết bị và nội dung
   đã dựng (`app-plugin-notification/dist/server/manager.js:228-236`). Nếu lần đầu đã ghi Delivery nhưng tiến trình
   chết trước khi ghi `notifiedAt`, rồi người nhận thêm một thiết bị hay quản trị viên sửa lời, lần gửi lại có dấu khác
   và plugin ném `NotificationIdempotencyConflictError`. Notifier bắt lỗi, không đưa khoá vào danh sách đã gửi
   (`server/approval/notify.ts`, nhánh `catch`), nên `notifiedAt` không bao giờ được ghi và lượt quét nào cũng thử lại;
   các dòng này còn chiếm chỗ trong lô 500 mỗi lượt và có thể đẩy notice thật sự chưa gửi ra sau.
3. **Lượt quét gửi lại chạy song song với đợt đang gửi.** Ở bậc 3 (10.000 người, khoảng 150 s chỉ riêng phần xếp hàng),
   lượt quét một phút sau thấy các việc chưa có `notifiedAt` và gửi lại cùng lúc. Khoá idempotency chặn gửi trùng
   nhưng CPU xếp hàng tốn gấp đôi.

### Các cách làm

**Job ngay sau commit.** `afterCommit` chỉ thêm một job mang danh sách notice; job làm phần xếp hàng. Request trả ngay.
Nhưng tiến trình chết giữa COMMIT và lúc Redis nhận job thì job mất; với duyệt còn lưới `notifiedAt`, với phân việc và
bình luận thì mất hẳn. Brandur Leach (Stripe, Heroku) mô tả đúng khe hở này và lý do xếp việc trong transaction
([brandur.org/river](https://www.brandur.org/river), [Postgres queues](https://brandur.org/postgres-queues)).

**Outbox trong transaction rồi job tách người nhận.** Ghi notice vào một bảng outbox trong chính transaction nghiệp vụ:
có COMMIT là có outbox, rollback là không có gì. Sau commit thêm job để gửi ngay (đường nhanh); một lịch quét nhặt dòng
outbox chưa xong (đường an toàn). Nhiều bên chạy song song không tranh dòng nhờ khoá dòng hay lease
([Encore: transactional outbox](https://encore.dev/articles/transactional-outbox-pattern),
[outbox với `FOR UPDATE SKIP LOCKED`](https://dev.to/gabrielanhaia/outbox-pattern-in-postgres-end-to-end-producer-relayer-consumer-2k75)).
Giao ít nhất một lần, nên bên nhận phải idempotent; ở đây khoá idempotency của plugin Notification đã làm việc đó.
Bài của Microsoft cảnh báo dùng Postgres làm hàng đợi ở tải cao tốn WAL và tranh chấp MultiXact
([Microsoft Tech Community](https://techcommunity.microsoft.com/blog/adforpostgresql/potential-consequences-of-using-postgres-as-a-job-queue/4514332));
thiết kế dưới đây chỉ dùng Postgres để giữ dòng outbox (ít dòng, mỗi dòng 200 notice), còn hàng đợi thật là BullMQ.

**Chia nhiều người cùng lúc trong request.** Đã thử và bỏ: việc xếp hàng là CPU của chính tiến trình nên không nhanh hơn
(build-decisions.md, cùng mục).

### Cách chọn: outbox, mỗi dòng một lô 200 notice

Bảng mới `noticeOutbox` của app (migration riêng, có `down`): `id`, `source` (`approval`, `assignment`, `comment`),
`scope` (ví dụ `approval:run:<id>`, `work:<item>`, `comment:<id>`), `notices` (JSON, tối đa 200 `NoticeSpec`: chỉ mã
người, mã việc, loại, khoá; không có chữ đã dựng), `status` (`pending`, `done`), `attempts`, `leaseUntil`, `createdAt`,
`doneAt`. Index `(status, createdAt)` và index một phần trên `scope` với `status <> 'done'`. Dòng `done` xoá sau 7 ngày
trong lịch dọn sẵn có.

Đường đi:

1. Trong transaction nghiệp vụ, thay cho `afterCommit(deliver)`: một câu `INSERT` nhiều dòng (2.500 người là 13 dòng,
   10.000 người là 50 dòng). Ước tính thêm 1–3 ms vào transaction.
2. `afterCommit` chỉ thêm job `erp2/notice-fanout` cho từng dòng (mỗi dòng một job để chia cho mọi tiến trình). Ước tính
   dưới 25 ms cho 50 dòng với Redis cùng máy; lỗi Redis chỉ ghi log, lịch quét nhặt lại.
3. Job (executor `erp2.notices` trên backend `notifications`) lấy dòng bằng lease: `UPDATE … SET leaseUntil = now() +
2 phút, attempts = attempts + 1 WHERE id = ? AND status = 'pending' AND (leaseUntil IS NULL OR leaseUntil < now())
RETURNING notices`. Không lấy được thì dừng (tiến trình khác đang làm).
4. Job gọi đúng hàm hôm nay: với duyệt là `ApprovalService.deliver` (dựng tên, tiêu đề loại, ghi `notifiedAt`), với
   phân việc và bình luận là `notifier.deliver`. Công tắc (`gate`) và lời sửa vẫn được hỏi ngay trước khi dựng.
5. Xong lô thì `status = 'done'`. Lô có notice không xếp được (lỗi khác conflict) giữ `pending` để lượt sau thử lại;
   những notice đã xếp được không gửi lại nhờ khoá idempotency.
6. Lịch quét mỗi phút (thêm vào lịch `erp2.approval` sẵn có hoặc một lịch `erp2.notices`) nhặt dòng `pending` cũ hơn
   3 phút (bản đầu ghi 30 s; xem "Đã làm") mà lease đã hết và thêm job lại.

Lượt gửi lại theo `notifiedAt` của duyệt giữ nguyên làm lưới thứ hai cho dữ liệu cũ, thêm điều kiện bỏ qua vòng duyệt
còn dòng outbox chưa xong (`NOT EXISTS` trên index `scope`), nên không chạy song song với đợt đang gửi.

**B1a.** Notifier coi `NotificationIdempotencyConflictError` (`code === 'IDEMPOTENCY_KEY_CONFLICT'`) là notice đã có
trong nhật ký gửi: đưa khoá vào danh sách đã gửi, ghi log mức info. Đúng với ý nghĩa của khoá ("mỗi notice có hiệu lực
một lần"), và chặn vòng thử lại vô tận ở mục Vấn đề. Sửa nhỏ, nên làm ngay ở bậc 1 kể cả khi chưa làm outbox.

Bậc cần: 1. Ở bậc 1 một tiến trình, phần xếp hàng 500 người chuyển từ request sang job (khoảng 7–8 s chạy nền).

### Vì sao chức năng không đổi

Người nhận, kênh, nội dung và khoá do chính notifier hôm nay dựng, chỉ chạy muộn hơn vài giây và ở job. Công tắc vẫn
hỏi "ngay trước khi dựng", tức lúc job gửi: tin còn trong outbox lúc công tắc tắt thì không đi kênh đó, tin đã giao
cho plugin trước lúc tắt vẫn đi; cài đặt vốn
đã được đọc lại sau tối đa 5 s ở tiến trình khác. Nhật ký gửi của plugin không đổi. Nhật ký nghiệp vụ không đổi (notice
chưa bao giờ ghi nhật ký). Thứ tự: trong một lô giữ đúng thứ tự hôm nay; giữa các lô của cùng một sự kiện có thể xen
nhau, mỗi người vẫn nhận đúng một notice cho mỗi sự kiện; giữa hai sự kiện khác request vốn chưa bao giờ có thứ tự bảo
đảm. Hộp thư của người nhận đầu có thể tới sau vài giây thay vì ngay khi request trả; người bấm thì không còn chờ.
Notice phân việc và bình luận nay không mất khi tiến trình chết: đó là sửa lỗi, không đổi hành vi thấy được.

### Ngân sách và cách đo

Request duyệt hay phân việc có 2.500 người nhận: phần thêm vào request dưới 30 ms p95 so với cùng thao tác 1 người nhận.
Hộp thư của người nhận cuối: 2.500 người dưới 60 s ở bậc 2 (một tiến trình), 10.000 người dưới 2 phút ở bậc 3 với hai
tiến trình việc nền; con số này phụ thuộc B2. Đo bằng `tests/server/web-push-performance.test.ts` thêm cờ chạy qua
outbox: ghi thời gian request trả về, thời gian dòng Hộp thư cuối xuất hiện, số job; thêm một ca giết tiến trình giữa
COMMIT và lúc xếp hàng (tắt job trước khi chạy) để kiểm lịch quét nhặt lại, và một ca giết giữa lô để kiểm không có
Delivery trùng (đếm `notificationDispatches` theo khoá). Postgres, máy riêng hoặc dưới khoá `flock /tmp/erp2-heavy.lock`.

### Rủi ro và cách lùi

Outbox thêm một bảng và một job phải theo dõi; job hỏng lâu thì notice trễ, không mất (dòng còn `pending`). Cảnh báo
SigNoz khi có dòng `pending` cũ hơn 5 phút. Lùi lại: một cờ cấu hình chọn lại đường `afterCommit(deliver)` cũ; bảng để
nguyên. Nếu Redis không vào được, request vẫn trả (job thêm sau commit, lỗi chỉ ghi log) và lịch quét gửi sau khi Redis
về; hôm nay request cũng không lỗi trong trường hợp đó nhưng notice phân việc mất.

### Đã làm (2026-11-23)

Bảng `noticeOutbox` (migration `202611231100_create_notice_outbox`, có `down`) và `NoticeOutbox` trong
`server/approval/outbox.ts`; luật dùng ở `.agents/rules/notifications.md`, mục "The outbox". Khác bản thiết kế ở vài
chỗ nhỏ:

- Cột thêm `leaseToken` (kiểm khi đánh dấu xong, để tiến trình mất lease không ghi đè), `abandoned` (số lần claim mà
  tiến trình chết giữa chừng; 3 lần thì `failed`) và trạng thái `failed` sau 20 lần thử; lần thử sau chờ 1, 2 … 30
  phút. Lease gia hạn sau mỗi 50 notice. Index `(status, createdAt)`, `(status, doneAt)` cho dọn dẹp (xoá theo lô 500,
  tối đa 10 s mỗi lượt) và `(scope, status)`, không dùng index một phần.
- Job chạy trên backend riêng `noticeOutbox`, concurrency 2 (khoá `notification.outboxJobs`; không có thì lùi về
  `notification.jobs`), để 2 dòng cộng 8 Delivery còn chỗ cho request trong pool 10. Lượt quét nhặt dòng `pending` cũ
  hơn 3 phút (không phải 30 s), để dòng đang xếp hàng sau dòng khác không bị thêm job thừa.
- Lease lấy bằng câu `UPDATE` có điều kiện trên `attempts` cũ, không dùng `RETURNING`, để chạy giống nhau trên SQLite.
- Notice phân việc giữ nguyên chữ đã dựng lúc ghi (tên loại, đơn vị, hạn, người làm), vì hôm nay chúng được dựng trong
  transaction; notice duyệt và nhắc tên chỉ mang mã như thiết kế. Công tắc và lời sửa vẫn hỏi lúc dựng trong job.
- Bình luận: người được nhắc có quyền xem hay không được xét trước transaction của bình luận (trước đây xét sau commit),
  rồi notice ghi vào outbox cùng bình luận. Lượt lặp lại cùng khoá tìm thấy receipt trước và không xét ai.
- Nhắc hạn duyệt trong lượt quét cũng đi qua outbox, cùng transaction ghi `remindedAt`; notice uỷ quyền đi qua outbox
  cùng transaction ghi `startedAt`. Lượt gửi lại theo `notifiedAt` vẫn gọi notifier thẳng (đã ở trong job) và bỏ qua
  vòng duyệt còn dòng outbox `pending`.
- Chưa làm cờ cấu hình lùi về đường `afterCommit`: không có jobs service thì service tự gửi sau commit như cũ.

Số đo trên máy dev, Postgres 17 cùng máy (RTT gần 0), Gửi duyệt và notice "được duyệt" chỉ kênh Hộp thư, trung vị 3
lần:

| Phép đo                                       | Trước (trong request) | Sau (trong request) |
| --------------------------------------------- | --------------------- | ------------------- |
| Gửi duyệt một cấp 33 người, thời gian request | 506 ms                | 73 ms               |
| 500 notice: phần request phải chờ             | 6,1 s                 | 4,6 ms (ghi outbox) |
| 2.500 notice: phần request phải chờ           | 47,7 s                | 16 ms (ghi outbox)  |

Phần gửi (6,1 s và 47,7 s ở trên) nay chạy trong job. Test: `tests/server/approval.test.ts` và
`tests/server/assignment.test.ts`, các ca "perf B1" và "perf B1a", chạy trên SQLite và Postgres.

## B2. Bớt câu SQL của mỗi Delivery trong plugin Notification

### Vấn đề, đếm từng câu

Số đo cũ: khoảng 25 câu SQL, 3 transaction, 20 ms CPU mỗi Delivery, trần khoảng 55 lần gửi mỗi giây mỗi tiến trình,
gần hết ở tầng query của `@nocobase/db` và knex (build-decisions.md:2585-2589). Đọc code bản 2.0.0-beta.9 cho bảng
dưới; số câu có thể lệch 1 mỗi transaction vì bản vá `@nocobase/db` có thể đọc phiên bản metadata khi transaction chạm
collection lần đầu (thấy ở đường nhập Excel). Cần đối chiếu bằng bộ đếm `query` của knex (B6).

Phía xếp hàng, mỗi lần `send` (một người, mọi kênh của người đó):

| Câu                                                                          | Chỗ (`dist/server/`)                                                        |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `SELECT` dispatch theo khoá idempotency                                      | `manager.js:230` → `store.js:63-71`                                         |
| BEGIN, `INSERT` dispatch, `INSERT` mọi Delivery (một câu nhiều dòng), COMMIT | `manager.js:298` → `store.js:24-53`                                         |
| `SELECT` dispatch, `SELECT` Delivery, `SELECT` Delivery lần nữa              | `manager.js:322` `getNotification` → `store.js:54-61`, `manager.js:487-488` |

Cộng 9–10 câu. App thêm một `SELECT` thiết bị web push mỗi người (`subscriptions.forUser`, qua repository) và một trang
người dùng cho mỗi 100 người.

Phía job, mỗi Delivery (`channel-manager.js:82-120`, `submit` ở `:171-245`):

| Câu                                                                              | Chỗ                                                                                                                  |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `SELECT` Delivery để xem còn chạy được không                                     | `channel-manager.js:83` → `store.js:91-99`                                                                           |
| `UPDATE` claim sang `preparing`, rồi `SELECT` lại Delivery                       | `channel-manager.js:102` → `store.js:147-171`                                                                        |
| BEGIN, `UPDATE` sang `submitting`, `INSERT` attempt, `SELECT` lại, COMMIT        | `channel-manager.js:196` → `store.js:172-207`                                                                        |
| Kênh in-app: `SELECT` người nhận còn tồn tại, `INSERT` dòng Hộp thư              | `app-plugin-notification-in-app/dist/server/definition.js:82`, `user-administration.js:94`, in-app `store.js:76-106` |
| Kênh web push: `SELECT` thiết bị (repository), hook kiểm việc còn của người nhận | `web-push/dist/server/service.js:116-132`, `server/providers/approval.ts:122-131`                                    |
| BEGIN, `UPDATE` attempt, `UPDATE` Delivery, COMMIT, rồi `SELECT` lại             | `channel-manager.js:205-244` → `store.js:208-257`                                                                    |

Cộng 15–17 câu cho in-app và web push, 13–15 cho email. Một người có Hộp thư, hai thiết bị và email là bốn Delivery,
khoảng 70 câu tính cả phía xếp hàng, tức khoảng 17–18 câu mỗi Delivery. Không có câu nào phát trạng thái: không ai đăng
ký `onStatusChanged` nên `emitStatusChanged` dừng ngay (`manager.js:529`). Heartbeat gia hạn lease 10 s một lần chỉ
chạy khi một lần gửi dài hơn 10 s.

Thêm một chi phí khi có đợt lớn: vòng soát 30 s ở mọi tiến trình lấy 100 Delivery `pending` cũ nhất và thêm job cho
chúng (`manager.js:472-478`, `store.js:109-125`), kể cả khi chúng đang nằm chờ trong BullMQ. Trong một đợt kéo dài vài
phút, mỗi tiến trình thêm 100 job thừa mỗi 30 s; mỗi job thừa tốn một `SELECT` và một `UPDATE` không trúng. Ước tính dưới
4 job thừa mỗi giây mỗi tiến trình, nhỏ so với đợt, ghi lại để biết.

### Các cách làm

Gộp nhiều câu thành một: Postgres cho câu sửa dữ liệu trả lại dòng (`UPDATE … RETURNING`) và cho các câu sửa dữ liệu nằm
trong `WITH`, chạy như một câu, cùng snapshot, câu sau đọc được `RETURNING` của câu trước
([PostgreSQL 18: Data-Modifying Statements in WITH](https://www.postgresql.org/docs/18/queries-with.html#QUERIES-WITH-MODIFYING)).
Một câu là một transaction ngầm nên không cần BEGIN, COMMIT. Gộp dòng: tài liệu Postgres khuyên gom nhiều dòng vào một
câu hay một transaction thay vì mỗi dòng một lần commit
([PostgreSQL 18: Populating a Database](https://www.postgresql.org/docs/18/populate.html)); plugin đã chèn mọi
Delivery của một lần gửi bằng một câu. Bỏ đọc lặp: dòng vừa ghi đã có trong bộ nhớ, đọc lại chỉ để dựng kết quả trả về.

Không vá plugin thì app chỉ bớt được phần của mình (B2a); 15–17 câu phía job là của plugin.

### Cách chọn: bản vá `patches/@nocobase__app-plugin-notification@2.0.0-beta.9.patch`

Theo khuôn bản vá đã có (sửa thẳng `dist/`, mỗi chỗ có chú thích `ERP patch:` nói lý do; khai trong `patchedDependencies`
của `pnpm-workspace.yaml`; `pnpm install` dừng khi bản vá không áp được). Chỉ vá đường Postgres; SQLite và MySQL giữ
đường cũ (kiểm `connection.dialect`), vì builder của `@nocobase/db` không có `returning` nên câu mới viết bằng knex
trên `await connection.client()`, như cấp số chứng từ đang làm (`server/numbering/service.ts:387`).

1. `ChannelManager.send` claim trước, đọc sau: một câu `UPDATE notificationDeliveries SET status = 'preparing', … WHERE
id = ? AND (status = 'pending' OR (status = 'retrying' AND "nextRunAt" <= ?)) RETURNING *`. Bỏ `SELECT` đầu và `SELECT`
   sau claim. Kiểm kênh còn bật, kiểu kênh và provider làm trên dòng trả về; không hợp thì `finishDelivery(failed)` như
   hôm nay (hôm nay cũng claim rồi mới ghi thất bại, `channel-manager.js:102-110`). Giảm 2 câu.
2. `startAttempt` thành một câu: `WITH d AS (UPDATE notificationDeliveries SET attemptCount = ?, status = 'submitting',
… WHERE id = ? AND status IN ('preparing','submitting') AND "leaseToken" = ? AND "attemptCount" = ? RETURNING *)
INSERT INTO notificationDeliveryAttempts (…) SELECT … FROM d RETURNING (SELECT row_to_json(d) FROM d)`. Attempt chỉ
   được chèn khi Delivery đổi được, nên điều kiện "cả hai hoặc không gì" giữ nguyên mà không cần transaction. Giảm 4–5
   câu.
3. `finishAttemptAndDelivery` giữ transaction (hai bảng, cần lùi cả hai khi lease đã mất) nhưng đổi thứ tự và bỏ đọc
   lại: BEGIN, `UPDATE` Delivery có điều kiện lease `RETURNING *` (khoá dòng trước), `UPDATE` attempt, COMMIT; attempt
   không đổi được thì ném lỗi để lùi. Dòng kết quả lấy từ `RETURNING`. Giảm 1–2 câu.
4. `sendInternal` bỏ `SELECT` theo khoá trước khi ghi: `createOrGetByIdempotency` vốn đã bắt vi phạm unique và trả
   `existing` hay `conflict` (`store.js:42-52`), và nhánh `existing` của `sendExpanded` làm đúng việc của nhánh đọc
   trước (thêm job cho Delivery còn `pending`, trả trạng thái). Trên Postgres câu chèn dispatch dùng `ON CONFLICT
("idempotencyKey") DO NOTHING RETURNING id` để khỏi làm hỏng transaction. Giảm 1 câu mỗi lần gửi.
5. Kết quả của `send` dựng từ bundle vừa ghi khi `outcome === 'created'` thay vì `getNotification` (3 câu); nhánh
   `existing` vẫn đọc. `statusSnapshot` nhận danh sách Delivery đã đọc thay vì đọc lại. Giảm 3 câu mỗi lần gửi.
6. Tuỳ chọn, ưu tiên thấp: `listReady` của vòng soát chỉ lấy Delivery `pending` có `updatedAt` cũ hơn 60 s, vì job của
   Delivery mới còn trong BullMQ (BullMQ tự nhận lại job của worker chết). Không đổi hành vi: Delivery xếp hàng hỏng vẫn
   được soát sau tối đa 90 s thay vì 30 s. Chỉ làm nếu đo thấy job thừa đáng kể.

Sau vá, phía job còn 6 câu cộng phần của kênh (in-app 2, web push 1–2): khoảng 8 câu, một transaction tường minh thay
vì hai. Phía xếp hàng còn 4 câu mỗi lần gửi. Ước tính CPU mỗi Delivery giảm từ 20 ms về khoảng 10 ms vì CPU chủ yếu ở
tầng query, tức khoảng 100 lần gửi mỗi giây mỗi tiến trình; phải đo, không được coi là đúng.

Vá thêm trong bản vá web push sẵn có (cùng file `service.js`, `subscriptions.js`): `subscriptions.get` đọc bằng builder
thay vì `repository().findOne` (cùng câu SQL, bớt CPU dựng bộ lọc của repository). Ghi riêng vì đó là bản vá đã có.

**B2a, phía app, không vá.** Notifier đọc thiết bị web push cho cả lô người nhận bằng một câu mỗi 100 người
(`webPushSubscriptions` theo `userId IN …` và `enabled`), đọc thẳng bảng của plugin ở chế độ chỉ đọc như
`server/notification-settings/history.ts` đang đọc bảng nhật ký gửi. Giảm 1 câu mỗi người.

Bậc cần: 2. Ở bậc 1, 500 người nhận với bốn Delivery mỗi người là khoảng 2.000 Delivery, khoảng 36 s ở 55 lần/s chạy
nền, chấp nhận được khi B1 đã đưa nó ra khỏi request. Ở bậc 2 (2.500 người, 10.000 Delivery) là khoảng 3 phút một tiến
trình, nên cần B2 hoặc thêm tiến trình.

### Vì sao chức năng không đổi

Trạng thái và chuyển trạng thái của Delivery giữ nguyên (`pending`, `preparing`, `submitting`, `accepted`, `retrying`,
`failed`, `unknown`), cùng điều kiện lease, cùng số lần thử và khoảng cách thử lại, cùng các dòng attempt; nhật ký gửi và
trang Lịch sử gửi đọc đúng các bảng đó. Khoá idempotency và dấu vân tay giữ nguyên, kể cả lỗi conflict. Chỉ bỏ những lần
đọc lại dòng vừa ghi và gộp câu, trong cùng điều kiện nguyên tử. Thứ tự gửi do BullMQ quyết định như hôm nay.

### Giá phải trả mỗi lần nâng cấp

Plugin đang ở beta và đổi thường xuyên. Mỗi lần nâng `app-plugin-notification`: `pnpm install` dừng nếu bản vá không áp
được; người nâng đọc lại `store.js`, `channel-manager.js`, `manager.js` của bản mới (khoảng 1.700 dòng), làm lại khoảng
150 dòng vá hoặc bỏ nếu upstream đã gộp câu, rồi chạy test vá (dưới) trên Postgres và SQLite cùng test hiệu năng web
push. Ước tính nửa ngày mỗi lần. Kèm một bản nháp issue gửi upstream (ghi trong `.agents/rules/notifications.md` khi làm)
để bỏ được bản vá.

### Ngân sách và cách đo

Phía job dưới 9 câu mỗi Delivery in-app, phía xếp hàng dưới 5 câu mỗi lần gửi, CPU mỗi Delivery dưới 12 ms trên Postgres.
Test mới `tests/server/notification-store-patch.test.ts`: claim không trúng khi Delivery đã bị lấy; lease mất giữa chừng
thì attempt và Delivery cùng không đổi; tiến trình chết sau `submitting` thì vòng soát đổi sang `unknown`; gửi lại cùng
khoá trả `deduplicated`; gửi lại khác nội dung ném conflict; đếm câu bằng sự kiện `query` của knex. Đo trước và sau bằng
`web-push-performance.test.ts` ở RTT 0 (giới hạn CPU) với 1.000 và 5.000 thiết bị.

### Rủi ro và cách lùi

Câu viết tay bằng knex có thể lệch kiểu cột (tên cột camelCase cần nháy kép, JSON là text). Lỗi chỉ ở Postgres nên test
phải chạy trên Postgres. Lùi lại: bỏ dòng bản vá khỏi `patchedDependencies` và cài lại; dữ liệu không đổi định dạng.

## B3. Excel không bắt người sau chờ người trước

### Vấn đề

Mọi xuất, nhập và hoàn tác là job `erp2/excel-task` của executor `erp2.excel` trên backend mặc định
(`server/providers/excel.ts:197-201`), concurrency mặc định 1 (`node_modules/@nocobase/jobs/dist/config.js:36`). Mỗi
scope có một queue BullMQ và mỗi tiến trình một worker với concurrency của backend
(`packages/app-plugin-jobs-redis/server/job/backend.ts:112-140`), nên cả app chạy đúng số tiến trình task một lúc. Nhập
5.000 chứng từ 59 s trên Postgres, nên một lần xuất 20 dòng của người khác chờ cả phút. Nhập chủ yếu chờ database (14
câu lần lượt, khoảng 12 ms một chứng từ), không chủ yếu là CPU (build-decisions.md, "Đợt tối ưu nhập và xuất cho
Postgres").

Bộ nhớ: xuất 100.000 dòng giữ thêm 11–19 MB (exceljs giữ cả sheet tới `commit()`); event loop bị giữ lâu nhất 0,28 s
khi đọc mọi id (cùng mục). Bộ nhớ khi nhập chưa đo riêng.

### Các cách làm

Concurrency của worker BullMQ là số job một worker chạy cùng lúc trong event loop, hợp với việc chờ I/O; giới hạn chung
cho cả queue đặt bằng `setGlobalConcurrency`
([BullMQ: Concurrency](https://docs.bullmq.io/guide/workers/concurrency),
[BullMQ: Global concurrency](https://docs.bullmq.io/guide/queues/global-concurrency)). Ưu tiên việc nhỏ: BullMQ có
`priority` (số nhỏ chạy trước, thêm job có ưu tiên tốn O(log n))
([BullMQ: Prioritized](https://docs.bullmq.io/guide/jobs/prioritized)), nhưng interface `JobExecutor` của
`@nocobase/jobs` không có tham số ưu tiên (`node_modules/@nocobase/jobs/dist/job/types.d.ts`) và backend của app không
truyền (`backend.ts:170-195`); thêm vào nghĩa là đổi interface của framework. Hàng riêng theo người: BullMQ Pro có
"groups", bản mã nguồn mở không có. Việc CPU nặng có thể sang `worker_threads`
([Node.js: Worker threads](https://nodejs.org/api/worker_threads.html), dùng cho JavaScript tốn CPU, không cho I/O), nhưng
task Excel chạy qua `DocumentService` với danh tính người bấm, chuyển sang thread là viết lại cả đường; không đáng khi
event loop chỉ bị giữ 0,28 s.

### Cách chọn

**Hai hàng, backend riêng (bậc 1).** Backend jobs `excel` cùng adapter với mặc định. Executor `erp2.excel.small` cho
xuất có tổng biết trước tới 1.000 dòng (xuất trang, xuất dòng đã chọn, xuất tất cả khi `probe.total` chưa chạm trần):
concurrency 2. Executor `erp2.excel` giữ nguyên tên cho xuất lớn, mọi lần nhập và hoàn tác: concurrency 1. `startExport`
đã biết tổng trước khi xếp hàng (`server/excel/service.ts:771-795`), nên chọn hàng không tốn thêm câu nào. Một tiến
trình chạy tối đa ba task: một lớn (tối đa khoảng 20 MB như đo) và hai nhỏ (mỗi cái dưới 1 MB, ước tính theo tỉ lệ
dòng). Pool database: mỗi task giữ một kết nối tại một thời điểm, cộng tối đa ba kết nối; con số tổng phải khớp với kích
thước pool do [perf-multiprocess.md](perf-multiprocess.md) chốt.

**Mỗi người một việc lớn chạy cùng lúc (bậc 2).** Khi xếp một task lớn mà người đó còn task lớn khác `queued` hoặc
`running` xếp trước, task mới để `queued` và chưa thêm job (cột mới `dispatchedAt` null). Task lớn của một người kết
thúc (xong, lỗi, hoàn tác xong) thì thêm job cho task kế tiếp của người đó. Lịch dọn mỗi giờ thêm một lịch mỗi phút
nhặt task lớn `queued` chưa có job mà người đó không còn task nào chạy (lưới cho tiến trình chết giữa hai bước). Như
vậy một người bấm nhập ba file không chiếm hết worker của mọi người. Task đang chạy dở khi tiến trình chết vẫn do BullMQ
nhận lại và `run()` chạy tiếp an toàn như hôm nay (`server/excel/service.ts:858`).

**B3a. Tách tiến trình chỉ chạy việc nền.** Người điều phối chốt khi nghiệm thu (2026-11-23): làm theo D5 của
[perf-multiprocess.md](perf-multiprocess.md), một công tắc cấp tiến trình `JOBS_REDIS_CONSUME=false` phủ cả backend job
lẫn backend lịch, nên lịch cũng chỉ chạy ở tiến trình nền; dùng từ bậc 2 khi chạy từ hai tiến trình. Đoạn dưới là phân
tích ban đầu của mục này, giữ để thấy vì sao cần công tắc ở tầng adapter. `@nocobase/jobs` đã có `setup({ consume: false })` để mở chỉ phía
thêm job (`job/types.d.ts`, `JobSetupOptions`; `job/executor.js:88-105`), nhưng do từng bên gọi quyết định: plugin
Notification gọi `setup()` không tham số (`manager.js:106`). Vì backend Redis là plugin của chính app, thêm một tuỳ chọn
`consume` cho backend (mặc định `true`) trong `packages/app-plugin-jobs-redis`: khi `false`, `consume()` không tạo
Worker. Áp cho mọi bên dùng backend đó kể cả plugin Notification, không vá plugin nào. Tiến trình nhận request đặt
`consume: false` cho `excel` và `notifications`; một hay hai tiến trình pm2 riêng đặt `true`, có `--max-old-space-size`
riêng. Lịch (schedule) để nguyên ở mọi tiến trình vì mỗi tick chỉ một tiến trình nhận. Điều kiện bắt buộc: luôn có ít
nhất một tiến trình nhận việc; inspector của plugin jobs Redis cho thấy hàng đang chờ.

### Vì sao chức năng không đổi

Task vẫn chạy với danh tính người bấm, qua cùng đường, cùng quyền đọc lại khi chạy, cùng nhật ký, cùng notice báo xong.
Trạng thái người dùng thấy vẫn là "đang chờ", "đang chạy", "xong". Chỉ đổi thứ tự lên lịch giữa các người: việc nhỏ không
còn đứng sau việc lớn của người khác, và việc lớn thứ hai của cùng một người chờ việc thứ nhất (hôm nay với một tiến
trình nó cũng chờ, sau mọi việc của mọi người).

### Ngân sách và cách đo

Một lần xuất tới 1.000 dòng bắt đầu chạy dưới 5 s sau khi bấm, kể cả khi đang có một lần nhập 5.000 chứng từ chạy (bậc 1,
một tiến trình). Heap giữ thêm của tiến trình khi ba task chạy cùng lúc dưới 100 MB; event loop giữ lâu nhất dưới 0,5 s.
Đo bằng `tests/server/excel-performance.test.ts` thêm ca "nhập 5.000 chứng từ, trong lúc đó 10 lần xuất trang": thời
gian chờ của lần xuất, heap sau gc cưỡng bức, `monitorEventLoopDelay`, số kết nối pool bận. Postgres.

### Rủi ro và cách lùi

Hai task cùng ghi vào cùng loại chứng từ tranh khoá dòng (bộ đếm số, dòng nguồn) lâu hơn; mỗi bản ghi một transaction
ngắn nên chỉ chậm, không kẹt, nhưng phải đo. Lùi lại: đặt cả hai hàng về concurrency 1 và gộp về một executor bằng cấu
hình.

## B4. Tìm kiếm chung khi có nhiều loại chứng từ

### Vấn đề

`GlobalSearch.search` chạy mọi loại cùng lúc bằng `Promise.all` trên Postgres
(`server/documents/global-search.ts:166-178`). Mỗi loại mở một transaction riêng (giữ một kết nối của pool), đặt `SET
LOCAL statement_timeout`, rồi chạy cả `DocumentService.list`: trang 5 dòng, đếm có trần (đọc tối đa 1.001 mã), tên người
(`:115-128`). Đồng hồ 500 ms bắt đầu trước khi xin kết nối (`:112-114`), nên khi số loại vượt pool (10 mỗi tiến trình)
các loại sau chờ kết nối rồi báo "hết giờ" dù câu SQL nhanh, và mọi request khác của tiến trình cùng chờ pool. Gọi sau
mỗi lần gõ dừng 200 ms từ 2 ký tự. Số đo duy nhất là 548 ms trên SQLite với 5 loại chạy lần lượt (build-decisions.md:1056-1059),
không nói gì về Postgres chạy song song.

### Các cách làm

**Giới hạn song song.** Một semaphore cho phép tối đa K loại đang giữ kết nối cùng lúc, chung cho cả tiến trình, và đồng
hồ của từng loại tính từ lúc có kết nối; thêm một hạn tổng cho cả request, loại chưa bắt đầu khi hết hạn tổng báo "chưa
tải" như hôm nay. Hướng dẫn pool của node-postgres: mỗi tiến trình một pool nhỏ, tổng kết nối là pool nhân số tiến trình
([node-postgres: Pool sizing](https://node-postgres.com/guides/pool-sizing)); giới hạn này giữ phần tìm kiếm trong một
phần cố định của pool. Rẻ, không đổi câu SQL.

**Một câu `UNION ALL`.** Mỗi nhánh là câu danh sách của một loại kèm điều kiện phạm vi, `LIMIT 5` trong ngoặc; một kết
nối, một vòng mạng. Nhưng `statement_timeout` tính cho cả câu: một loại chậm làm hỏng cả kết quả, mất tính chất đã chốt
"dưới 1 s dù một loại chậm" (architecture.md mục 5); điều kiện phạm vi do plugin phân quyền dựng cho từng loại, ghép
thành SQL thô là viết lại đường đọc. Không chọn.

**Chỉ mục tìm chung.** Một bảng mỗi bản ghi một dòng (loại, mã, số, nhãn, văn bản tìm, các cột phạm vi) cập nhật trong
transaction ghi, giống `docRegistry` hôm nay giữ số chứng từ (`database/main/migrations/202611211300_create_document_framework.ts:25-39`),
với GIN trigram hoặc `tsvector`
([PostgreSQL: Text search indexes](https://www.postgresql.org/docs/18/textsearch-tables.html)). Một câu cho mọi loại.
Nhưng nhóm thông tin bị ẩn và nguồn tự động khác nhau theo loại và người: văn bản tìm phải tách theo nhóm, và chính chú
thích của module nói nó cố ý không có chỉ mục chung để khỏi lệch với quyền (`global-search.ts:17-24`). Tốn ghi ở mọi lưu.

### Cách chọn

Giới hạn song song (B4), cho bậc 1 ngay khi số loại vượt khoảng 6 (hơn nửa pool 10). K = 3 khi pool 10; K đọc từ cấu hình
và đổi cùng kích thước pool do [perf-multiprocess.md](perf-multiprocess.md) chốt. Hạn mỗi loại giữ 500 ms tính từ lúc có
kết nối; hạn tổng 1,2 s cho cả request (ngân sách cũ là dưới 1 s khi một loại chậm, nay thêm phần chờ lượt; chủ dự án có
thể đổi). Thêm: request tìm kiếm bị huỷ (người gõ tiếp, client bỏ request cũ) thì không xin kết nối cho các loại chưa
bắt đầu; cần kiểm Hono có báo request bị huỷ cho handler không (chưa kiểm).

Chỉ mục tìm chung (B4a) chỉ thiết kế khi đo ở 30 loại trở lên thấy B4 vượt hạn tổng ở p95; khi đó là đề xuất riêng.

### Vì sao chức năng không đổi

Mỗi loại vẫn đi qua `DocumentService.list` với phạm vi, nhóm thông tin bị ẩn và nguồn tự động như danh sách; nhóm không
kịp vẫn hiện "chưa tải, mở danh sách để tìm". Thứ tự nhóm trả về giữ theo thứ tự đăng ký loại. Khác duy nhất: ở rất nhiều
loại, loại cuối có thể báo "chưa tải" vì hết hạn tổng thay vì vì chờ kết nối; hôm nay nó cũng báo vậy nhưng kéo theo cả
request khác chờ.

Một cách bớt thêm 1 câu mỗi loại là bỏ đếm (chỉ hỏi "có kết quả không") hay hạ trần đếm của tìm chung xuống 100. Việc này
đổi con số người dùng thấy trên mỗi tab ("1.000+" thành "100+") nên cần chủ dự án quyết; không nằm trong đề xuất.

### Ngân sách và cách đo

Tìm chung p95 dưới 1,2 s với 10, 20 và 30 loại, 1 triệu chứng từ, 20 người gõ cùng lúc; trong lúc đó `GET /api/users`
p95 không tăng quá 50 ms; không quá K kết nối dùng cho tìm kiếm mỗi tiến trình. Script đo: sinh N loại giả như
`tests/server/global-search*.test.ts` đang làm cho 5 loại, nạp dữ liệu Postgres, bắn request song song, ghi p95, số loại
báo hết giờ, thời gian chờ pool (knex `acquire`).

### Rủi ro và cách lùi

K quá nhỏ làm nhiều loại báo "chưa tải" ở giờ cao điểm. Lùi lại: đặt K bằng số loại (như hôm nay) trong cấu hình.

## B5. Lịch quét và vòng hẹn giờ ở bậc 3

### Hiện trạng và chi phí

Lịch của app đi qua BullMQ job scheduler: mỗi tick chỉ một tiến trình nhận, nên chi phí lúc rảnh không tăng theo số tiến
trình. BullMQ tạo job của tick sau khi job trước bắt đầu chạy, nên một lượt dài không chồng lên lượt sau, chỉ làm tick
thưa đi ([BullMQ: Job schedulers](https://docs.bullmq.io/guide/job-schedulers/); câu "tạo khi job trước bắt đầu" có
trong tài liệu repeatable cũ, với job scheduler cần đọc mã BullMQ 6.3.6 để chắc). Vòng hẹn giờ của plugin chạy ở mọi
tiến trình.

| Việc                                      | Nhịp          | Câu SQL lúc rảnh                                                             | Ở 8 tiến trình (bậc 3)                 | Nguồn                                                                                                          |
| ----------------------------------------- | ------------- | ---------------------------------------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Quét duyệt                                | 60 s, một nơi | 5 `SELECT` (nhắc, quá hạn, chưa gửi, vòng đã xong, uỷ quyền)                 | như một tiến trình                     | `server/approval/service.ts:2630-2775`                                                                         |
| Quét phân việc, quy trình, outbox nhật ký | 60 s, một nơi | vài `SELECT` mỗi lịch                                                        | như một tiến trình                     | architecture.md mục 3                                                                                          |
| Soát Delivery của Notification            | 30 s, mỗi nơi | 2 `SELECT` (lease hết hạn, Delivery sẵn sàng) cộng job thừa khi có đợt       | 0,5 câu/s                              | `app-plugin-notification/dist/server/manager.js:472-478`                                                       |
| Mail: kích hàng chuyển thư                | 1 s, mỗi nơi  | 2 `SELECT` (`mailAccountRemovals`, `mailOutbox`)                             | 16 câu/s, khoảng 58.000/giờ            | `app-plugin-mail/dist/server/runtime.js:111,277-312`, `store/outbox.js:7-22`, `store/account-removals.js:8-24` |
| Mail: đồng bộ tự động                     | 60 s, mỗi nơi | dọn và đọc mọi tài khoản                                                     | nhỏ                                    | `runtime.js:113,117-140`                                                                                       |
| Scheduler: soát lượt bắn                  | 60 s, mỗi nơi | 1 `SELECT` `schedule_occurrences` (100 dòng)                                 | nhỏ                                    | `app-plugin-scheduler/dist/server/providers/scheduler.js:59-64`, `occurrences.js:174-184`                      |
| Worker BullMQ                             | liên tục      | không có SQL; mỗi scope một kết nối Redis chặn và một vòng soát stalled 30 s | khoảng 12 scope × 8 = 96 kết nối Redis | `packages/app-plugin-jobs-redis/server/job/backend.ts`, `schedule/backend.ts:100`                              |

Lúc rảnh, tất cả cộng lại dưới 20 câu mỗi giây ở bậc 3, phần lớn là vòng 1 giây của Mail, trong khi `mail.providers`
đang rỗng nên plugin không có hộp thư nào để làm. Không phải chỗ nghẽn, nhưng là tải nền vô ích trên Postgres ở máy
riêng. Kiểm phiên WebSocket mỗi 30 s thuộc [perf-multiprocess.md](perf-multiprocess.md).

Chỗ đáng lo ở bậc 3 là lúc có việc dồn, không phải lúc rảnh:

1. **Quét chỉ làm 500 việc mỗi loại mỗi phút** (`SWEEP_BATCH`, `server/approval/service.ts:74`; phân việc tương tự,
   `.agents/rules/assignment.md`). 10.000 việc tới giờ nhắc cùng lúc cần 20 lượt, người cuối nhận nhắc trễ 20 phút. Mỗi
   lượt còn xếp hàng notice ngay trong job quét (500 người khoảng 7,5 s), nên lượt dài và tick thưa.
2. **Index của câu quét quá hạn và nhắc quét cả dòng đã xử lý.** Câu `status = 'pending' AND dueAt <= now AND
overdueHandledAt IS NULL` dùng index `(status, dueAt)` (`database/main/migrations/202611211900_create_approval.ts:115-116`):
   việc quá hạn đã xử lý mà vẫn chờ (kiểu xử lý "không làm gì") nằm trong khoảng quét ở mọi lượt và bị lọc sau. Số dòng
   này tăng dần theo thời gian. Tương tự `remindAt`/`remindedAt`. Đọc code, chưa `EXPLAIN`.

### Cách chọn

**Quét chạy tới khi hết việc tới hạn (bậc 2).** Mỗi lượt lặp lô 500 cho tới khi lô trả về ít hơn 500 hoặc hết 40 s, rồi
dừng; tick sau làm tiếp. Notice của lượt quét đi qua outbox (B1) thay vì xếp hàng trong job quét, nên mỗi lô chỉ còn
phần ghi database. Ước tính 10.000 nhắc xong trong một hai phút thay vì 20 phút.

**Index một phần (bậc 2, giao [perf-database.md](perf-database.md) chốt).** `(dueAt) WHERE status = 'pending' AND
overdueHandledAt IS NULL` và `(remindAt) WHERE status = 'pending' AND remindedAt IS NULL` trên `approvalTasks`, tương tự
cho việc phân việc; migration mới, không sửa migration cũ. Kiểm bằng `EXPLAIN (ANALYZE, BUFFERS)` với 100.000 việc đã xử
lý.

**B5a. Vòng Mail (bậc 3).** Plugin không cho đổi nhịp: `relayIntervalMs` có trong kiểu nhưng provider không truyền từ
cấu hình (`providers/mail-core.js:52-68`). Hai cách: bỏ đăng ký plugin Mail khỏi `server/plugins.ts` nếu app không định
có hộp thư (đổi chức năng sẵn có, nên chủ dự án quyết), hoặc vá plugin để đọc nhịp từ cấu hình (thêm một bản vá phải làm
lại mỗi lần nâng cấp, đổi 16 câu/s lấy công nâng cấp). Đề xuất mặc định: giữ nguyên tới bậc 3, hỏi chủ dự án.

**Soát Delivery** giữ nguyên (lưới an toàn của Notification); mục 6 của bản vá B2 là tuỳ chọn.

### Vì sao chức năng không đổi

Quét vẫn làm đúng việc đó theo đúng điều kiện tới hạn, mỗi việc một transaction, cùng nhật ký với người làm là hệ thống;
chỉ làm nhiều lô hơn trong một lượt. Notice nhắc và quá hạn giữ khoá như cũ (`approval:task:<id>:remind`…). Index một
phần không đổi kết quả câu nào.

### Ngân sách và cách đo

10.000 việc tới giờ nhắc cùng phút: notice cuối vào outbox trong 2 phút, Hộp thư cuối trong 5 phút (bậc 3, hai tiến trình
việc nền). Câu quét quá hạn dưới 5 ms khi có 100.000 việc đã xử lý. Đo bằng một ca thêm vào test quét của
`tests/server/approval.test.ts` chạy riêng trên Postgres với dữ liệu sinh sẵn, và `EXPLAIN` trước và sau index.

### Rủi ro và cách lùi

Lượt quét dài giữ một worker của scope `erp2.approval` lâu hơn; hạn 40 s giữ nó dưới một tick. Lùi lại: hằng số lô và hạn
giờ về như cũ.

## Web push ở quy mô lớn: giới hạn của dịch vụ push

Không phải chỗ nghẽn của app nhưng sẽ chạm ở bậc 3, ghi lại để B1, B2 không bị hiểu là "gửi càng nhanh càng tốt".
Chrome từ tháng 1/2026 giới hạn Push API với site gửi nhiều mà người dùng ít tương tác: tối thiểu 1.000 tin mỗi phút, vượt
thì nhận HTTP 429, thời gian phạt tăng dần 1, 7, 14 ngày; trang không nói có `Retry-After`
([Chrome: web push rate limits](https://developer.chrome.com/blog/web-push-rate-limits)). Apple trả 429 khi gửi quá nhiều
yêu cầu tới cùng một đích
([Apple: Sending web push notifications](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers)).
FCM ghi quota theo dự án và theo thiết bị cho Android
([FCM: Throttling and quotas](https://firebase.google.com/docs/cloud-messaging/throttling-and-quotas)); con số cho web
push không thấy công bố. RFC 8030 cho bên gửi `TTL`, `Urgency` và `Topic` (tin cùng topic thay tin cũ còn chờ)
([RFC 8030](https://www.rfc-editor.org/rfc/rfc8030)); transport của plugin đặt `TTL: 300`, `urgency: normal`, không dùng
`Topic` (`web-push/dist/server/transport.js:50-51`).

10.000 người, mỗi người hai thiết bị, chủ yếu Chrome, là 20.000 lần đẩy. Sau B2 với hai tiến trình (ước tính 200 lần/s)
là khoảng 12.000 mỗi phút, vượt ngưỡng 1.000 mỗi phút nếu Chrome gắn cờ app là ít tương tác. Retry của app (3 lần, theo
`Retry-After` hoặc 15 s) không đủ cho một lần phạt kéo dài. Đề xuất cho bậc 3, cần chủ dự án quyết vì chạm cách gửi: đặt
`limiter` của BullMQ cho riêng job Delivery web push hoặc tách kênh web push sang backend riêng có giới hạn tốc độ chung
(BullMQ có rate limit tính chung cho queue,
[BullMQ: Rate limiting](https://docs.bullmq.io/guide/rate-limiting)); Hộp thư và email không bị giới hạn này. Trước đó cần
đo tỉ lệ 429 thật trên app đang chạy.

## B6. Số đo làm trên SQLite phải đo lại trên Postgres

Máy dev chạy SQLite với driver đồng bộ (better-sqlite3): task chỉ `await` truy vấn không nhường event loop, một kết nối,
mỗi COMMIT một lần fsync. Số đo trên SQLite không dùng để đặt ngân sách bản chạy thật. Các số trong mảng này cần đo lại:

| Số đo đang có                                             | Nguồn                                | Vì sao phải đo lại                                                                              |
| --------------------------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Tìm chung 548 ms, 5 loại                                  | build-decisions.md:1056-1059         | SQLite chạy lần lượt; Postgres chạy song song và tranh pool (B4)                                |
| Gửi duyệt 4 cấp 10 người: 11 câu                          | build-decisions.md:1434-1437         | số câu có thể khác (savepoint, `FOR UPDATE` bị bỏ trên SQLite); chưa có thời gian               |
| Xếp hàng 500 thông báo giữ event loop 5,5 s               | build-decisions.md:2590-2591         | chỉ đúng với driver đồng bộ; trên Postgres cần đo lại cho B1                                    |
| Web push chạy song song không nhanh hơn (46 s thành 41 s) | build-decisions.md:2590-2591         | do driver đồng bộ; con số Postgres đã có ở cùng bảng                                            |
| Danh sách chứng từ 7 câu nóng, 16 câu lần đầu             | `tests/server/documents.test.ts:553` | test chạy SQLite; số câu trên Postgres chưa đếm                                                 |
| Mọi số "trước" của Excel ở cột SQLite                     | build-decisions.md, Giai đoạn 12     | đã có cột Postgres; dùng cột Postgres                                                           |
| "Khoảng 25 câu mỗi Delivery"                              | build-decisions.md:2585-2589         | đo trên Postgres nhưng lệch với đếm từ code (17–18); đếm lại bằng knex `query` trước khi làm B2 |

Các phép đo mới của tài liệu này (B1 tới B5) đều làm trên Postgres 17, chạy riêng dưới khoá
`flock /tmp/erp2-heavy.lock`, `--maxWorkers=1`, ghi số ra file bằng biến môi trường như `EXCEL_PERF_OUT`, mỗi ca chạy ba
lần lấy trung vị vì máy dùng chung dao động khoảng 20%. Số để đặt ngân sách bậc 2 và 3 phải đo lại trên máy có cấu hình
của bậc đó.

## Chỗ chạm sang mảng khác

Kích thước pool và PgBouncer ([perf-multiprocess.md](perf-multiprocess.md)) quyết định concurrency của Delivery (8), số
task Excel cùng lúc (B3) và K của tìm chung (B4); ba con số này phải cộng lại dưới pool trừ phần cho request. Index một
phần của lịch quét (B5) do [perf-database.md](perf-database.md) chốt. Tách tiến trình việc nền (B3a) cần cách triển khai
pm2 do perf-multiprocess.md viết.

## Còn mở

Cần chủ dự án quyết:

- Đồng ý vá `app-plugin-notification` (B2) với giá khoảng nửa ngày mỗi lần nâng cấp plugin, hay chờ upstream và thêm tiến
  trình.
- App có định dùng hộp thư (plugin Mail) không; không thì bỏ đăng ký để bỏ vòng 1 giây (B5a).
- Hạ trần đếm trong tìm chung (đổi con số trên tab) có chấp nhận không (B4).
- Một người chỉ một việc Excel lớn chạy cùng lúc (B3) có chấp nhận không.
- Có giới hạn tốc độ đẩy web push ở bậc 3 không, sau khi đo tỉ lệ 429 thật.
- Số thiết bị trung bình mỗi người và tỉ lệ Chrome, để tính lại số Delivery của bậc 2 và 3.

Cần người điều phối giao hoặc đo:

- Đếm câu thật mỗi Delivery bằng knex trên Postgres trước khi viết bản vá B2.
- Kiểm thời điểm BullMQ 6.3.6 tạo job của tick sau với job scheduler (đọc mã), vì B5 dựa vào việc các lượt không chồng.
- Kiểm Hono có báo request bị huỷ cho handler không (B4).
- Bộ nhớ của một lần nhập 5.000 chứng từ, để chốt số task lớn mỗi tiến trình (B3).
