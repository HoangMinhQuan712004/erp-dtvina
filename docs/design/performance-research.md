# Ghi chú nghiên cứu hiệu năng

Trạng thái: ghi chú làm việc của người điều phối (2026-11-23), nguồn cho đợt thiết kế hiệu năng. Chưa phải quyết định:
mỗi mục là một hướng có nguồn, kèm chỗ nó chạm vào app và việc phải đo trước khi chọn. Tài liệu kiến trúc
(`architecture.md`, đang viết) là nền; các tài liệu hiệu năng theo tầng sẽ dẫn về đây.

Cách đọc: "Đã có" là app đã làm đúng hướng đó (kiểm trong code); "Nên xét" là hướng đáng thiết kế; "Không áp" là nguồn
nói đúng nhưng không hợp với app này, ghi lại để khỏi tìm lại.

## Database

**Phạm vi dữ liệu bằng chuỗi `|id|` và GIN trigram.** Nguồn: tài liệu GIN của Postgres; thảo luận trên pgsql-general về
chi phí recheck của `gin_trgm_ops`. GIN trigram trả về ứng viên rồi phải kiểm lại từng dòng, nên khi nhiều ứng viên bị
loại thì chậm dần. Mảng `int[]`/`text[]` với GIN `array_ops` và toán tử `&&` không cần recheck theo chuỗi con.
App hôm nay: năm cột phạm vi là chuỗi `|id1|id2|` có GIN trigram, đo dưới 7 ms ở 100.000 chứng từ
([decisions-summary.md](decisions-summary.md), mục Khung chứng từ). Lý do chọn chuỗi: plugin phân quyền từ chối toán tử
JSON trong phạm vi bản ghi. Nên xét: thử plugin có nhận toán tử mảng của Postgres không; nếu không, giữ trigram và đo ở
1 triệu chứng từ với phạm vi rộng. Không áp: cảnh báo "RLS chặn index vì toán tử không leakproof" chỉ đúng với Row Level
Security của Postgres; app lọc bằng câu WHERE do plugin dựng, không dùng RLS.

**Đếm tổng.** Nguồn: wiki Postgres "Count estimate", Cybertec. `count(*)` chính xác phải quét; ước lượng từ `pg_class` hay
`EXPLAIN (FORMAT JSON)` nhanh nhưng lệch khi có điều kiện lọc. Đã có: danh sách đếm có trần 1.000 ("1.000+"), và chủ dự
án đã bỏ số dòng ở chân bảng (table.md, mục Số liệu). Nên xét: bỏ hẳn câu đếm khi giao diện không còn hiện tổng, chỉ hỏi
"còn trang sau không" bằng cách lấy thừa một dòng.

**Phân trang.** Nguồn: Cybertec (keyset khoảng 1,4 ms so với 15 ms của OFFSET nông và tệ hơn nhiều khi sâu), hướng dẫn
phân trang của GitLab (chuyển sang keyset dễ khi giao diện không hiện tổng), tài liệu CockroachDB. Đã có: nhật ký và xuất
Excel dùng con trỏ. Nên xét: danh sách chứng từ còn dùng số trang; khi chân bảng đã bỏ tổng thì keyset hợp với "Trang N"
kiểu tiến lùi. Mỗi thứ tự sắp cần index ghép trùng thứ tự (`created_at DESC, id DESC`).

**Index phủ và index một phần.** Nguồn: tài liệu Postgres 18 "Index-Only Scans and Covering Indexes". `INCLUDE` cho phép
trả lời từ index, nhưng chỉ khi visibility map đã đánh dấu, nên bảng sửa nhiều cần autovacuum đủ dày. Nên xét: các câu
nóng như đếm việc chờ, Hộp thư, hàng chờ phân việc; kiểm bằng `EXPLAIN (ANALYZE, BUFFERS)` xem "Heap Fetches".

**Gộp kết nối.** Nguồn: hướng dẫn pool sizing của node-postgres; Heroku và Railway về PgBouncer. Mỗi tiến trình một pool
nhỏ; khi chạy nhiều tiến trình, tổng kết nối là pool × số tiến trình, nên đặt PgBouncer chế độ transaction trước
Postgres. Chế độ transaction làm hỏng thứ gắn phiên: `pg_advisory_lock` (dùng `pg_advisory_xact_lock`), `SET` (dùng
`SET LOCAL`), `LISTEN/NOTIFY` (cần kết nối riêng), prepared statement có tên. Cần kiểm: `statement_timeout` của tìm kiếm
chung đặt bằng `SET` hay `SET LOCAL`; `@nocobase/db` có dùng prepared statement có tên không.

## Server và việc nền

**Event loop.** Nguồn: tài liệu `perf_hooks` của Node (`monitorEventLoopDelay`, `eventLoopUtilization`). Đo độ trễ vòng
lặp theo p99 và max, cộng mức bận của vòng lặp. Đã có: SDK Logfire gửi số đo event loop mỗi 15 giây
(build-decisions.md, giai đoạn 1; [architecture.md](architecture.md) mục 5). Nên xét: đặt cảnh báo trong SigNoz dựa trên
số đó; đó là cách thấy nghẽn kiểu "xuất Excel làm request khác chờ 56 giây" trước khi người dùng thấy.

**Outbox.** Nguồn: các bài về transactional outbox trên Postgres với `FOR UPDATE SKIP LOCKED`; bài của Microsoft về chi
phí WAL và tranh chấp MultiXact khi dùng Postgres làm hàng đợi ở tải cao. Đã có: `auditOutbox` cho nhật ký của plugin.
Nên xét: thông báo hàng loạt hôm nay xếp hàng trong request của người bấm (khoảng 36 giây cho 2.500 người,
decisions-summary.md); ghi một dòng outbox trong transaction rồi để việc nền tách ra từng người sẽ trả request ngay. Việc
nền đã có trên Redis (BullMQ), nên Postgres chỉ giữ dòng outbox, không làm hàng đợi.

**BullMQ.** Nguồn: hướng dẫn concurrency và rate limit của BullMQ. Concurrency mỗi worker và số worker cộng lại; rate
limit tính chung cho cả queue; bắt đầu thấp rồi nâng theo số đo. Đã có: backend `notifications` concurrency 8.
Nên xét: `addBulk` khi tách một đợt thông báo thành nhiều việc.

**Cache nhiều tiến trình.** Nguồn: tài liệu Redis về pub/sub và client-side caching (`CLIENT TRACKING`); bài của Upstash
về cache sao chép (pub/sub mất tin khi tiến trình đang khởi động lại, nên họ chuyển sang Redis Stream). Đã có: cây tổ
chức kiểm số phiên bản trong database mỗi request, cài đặt thông báo đọc lại sau 5 giây, mẫu số 30 giây. Nên xét: báo
thay đổi qua Redis để tiến trình khác bỏ cache ngay, nhưng vẫn giữ kiểm phiên bản hay hạn đọc lại làm lưới an toàn vì
pub/sub có thể mất tin.

**Realtime nhiều tiến trình.** Nguồn: tài liệu Socket.IO "Using multiple nodes". Bám tiến trình (sticky) chỉ cần khi có
long-polling. `@nocobase/realtime` dùng giao thức WebSocket riêng, không phải Socket.IO; plugin Redis của app đã phát chéo
tiến trình và phiên đăng nhập nằm trong database, nên không cần sticky (redis-plugins.md, Kiểm thật sau khi bật).

## Tệp và mạng

**Excel.** Đã có: xuất dùng `ExcelJS.stream.xlsx.WorkbookWriter` (`server/excel/service.ts`), giữ thêm khoảng 12 MB cho
100.000 dòng. Không cần đổi thư viện.

**Nén và cache tài nguyên tĩnh.** Nguồn: tài liệu Caddy `encode` (zstd và gzip mặc định), `file_server precompressed`.
Nên xét: Caddy nén phản hồi API JSON; tài nguyên có hash của Vite trả `Cache-Control: public, max-age=31536000,
immutable`, còn `index.html` không cache. Hai dòng này là hiểu biết chung, phải kiểm lại với tài liệu Caddy và Vite trước
khi ghi vào thiết kế.

## Giao diện

**Bảng lớn.** Nguồn: tài liệu TanStack Table (React Compiler, Virtualization). Ảo hoá dòng bằng TanStack Virtual, giữ ô
nhẹ, đo trên bản build vì bản dev chậm hơn nhiều. TanStack tự đo React Compiler chỉ được khoảng 6% cho bảng nên không
đáng bật chỉ vì bảng. Một bài đo bên ngoài (50.000 dòng): bảng thường vẽ lại mọi dòng 267 ms, có memo 23 ms, ảo hoá dưới
1 ms; số này chỉ tham khảo. App hôm nay: Nhật ký vẽ lại cả bảng khi mở ngăn (2.491 lần, drawer.md); bảng chia trang nên
mỗi trang ít dòng. Nên xét: memo từng dòng trước, ảo hoá chỉ khi cỡ trang lớn.

## Nguồn

- [PostgreSQL: GIN indexes](https://www.postgresql.org/docs/17/gin.html)
- [pgsql-general: GIN và pg_trgm](https://postgresql.org/message-id/89c58efe-4892-5f2b-5a9c-4d876955a6f1%40enterprisedb.com)
- [pgsql-hackers: RLS và index GIN](https://www.postgresql.org/message-id/CAGrP7a3PwDYJhPe53yE6pBPPNxk2Ve4n%2BdPQMS1HcBU6swXYfA%40mail.gmail.com)
- [Tiger Data: GIN cho mảng](https://www.tigerdata.com/learn/optimizing-array-queries-with-gin-indexes-in-postgresql)
- [PostgreSQL wiki: Count estimate](https://wiki.postgresql.org/wiki/Count_estimate)
- [GitLab: Pagination guidelines](https://docs.gitlab.com/development/database/pagination_guidelines/)
- [CockroachDB: Pagination](https://www.cockroachlabs.com/docs/stable/pagination.md)
- [PostgreSQL 18: Index-Only Scans and Covering Indexes](https://www.postgresql.org/docs/18/indexes-index-only-scans.html)
- [node-postgres: Pool sizing](https://node-postgres.com/guides/pool-sizing)
- [Heroku: PgBouncer best practices](https://devcenter.heroku.com/articles/best-practices-pgbouncer-configuration)
- [Railway: Connection pooling with PgBouncer](https://docs.railway.com/guides/connection-pooling-pgbouncer)
- [Node.js 22: perf_hooks](https://nodejs.org/download/release/v22.13.1/docs/api/perf_hooks.html)
- [Microsoft: Postgres làm hàng đợi](https://techcommunity.microsoft.com/blog/adforpostgresql/potential-consequences-of-using-postgres-as-a-job-queue/4514332)
- [BullMQ](https://bullmq.io/)
- [Redis: pub/sub với node-redis](https://redis.io/docs/latest/develop/use-cases/pub-sub/nodejs/)
- [Upstash: Local replicated cache with Redis](https://upstash.com/blog/replicated-cache-backed-by-redis)
- [Socket.IO: Using multiple nodes](https://socket.io/docs/v4/using-multiple-nodes)
- [Caddy: encode](https://caddyserver.com/docs/caddyfile/directives/encode)
- [TanStack Table: React Compiler](https://tanstack.com/table/latest/docs/framework/react/guide/react-compiler)
- [TanStack Table: Virtualization](https://tanstack.com/table/latest/docs/framework/react/guide/virtualization)
