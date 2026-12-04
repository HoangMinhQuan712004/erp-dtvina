# Hiệu năng phía server: đo và sửa (2026-12-02)

Phạm vi: API, SQL, chỉ mục, in theo mẫu. Cách đo lại nằm ở `.agents/rules/architecture.md` mục 12. Số đo lấy trên cùng
một máy 8 GB đang chạy nhiều phiên khác, nên số tuyệt đối dao động; chỉ so trước và sau cùng cách đo.

## Cách đo

- Bật `PERF_SQL_TRACE=1` khi chạy server: mỗi response có `x-sql-count`, `x-sql-ms`, `x-sql-slowest-ms`, `x-sql-slowest`.
- `scripts/perf/measure-api.mjs` đo khoảng 55 API (p50, p95, số SQL); `measure-writes.mjs` đo tạo, lưu, duyệt, huỷ, xoá;
  `compare.mjs` so hai file kết quả; `log-stats.mjs`, `cpu-profile-top.mjs`, `cpu-profile-callers.mjs` đọc log và hồ sơ CPU.
- Dữ liệu lớn: `import-dev-data.mjs` chép dữ liệu dev sang một PostgreSQL riêng (Docker), `seed-scale.mjs` nhân lên
  tới mức bậc 1 của perf-program.md (685 nghìn dòng sổ cái). Không bao giờ chạy hai script này trên DB dev.

## Kết quả (p50/p95 ms, số SQL), PostgreSQL riêng ở dữ liệu lớn

| API | Trước | Sau |
| --- | --- | --- |
| documents types | 169/284, 4 | 52/72, 4 |
| page salesInvoice | 123/136, 39 | 75/93, 39 |
| activity salesInvoice | 96/102, 12 | 75/101, 12 |
| homeSummary | 172/206, 50 | 90/137, 50 |
| record salesInvoice | 49/56, 18 | 40/54, 18 |
| search (80 loại) | 776/848, 501 | 682/845, 501 |

Trên SQLite dev, tìm chung 761/826 xuống 422/467. Trang Người dùng (tóm tắt) trên dev SQLite từ khoảng 780 ms xuống
khoảng 20 ms nhờ chỉ mục mới; trên PostgreSQL riêng chưa đo lại sau migration.

## Các sửa

1. Tìm chung (B4): không quá `GLOBAL_SEARCH_PARALLEL` (mặc định 3) loại đọc cùng lúc cho cả tiến trình, đồng hồ tính từ
   lúc có kết nối, tổng 1,2 s; loại chưa kịp bắt đầu báo "chưa nạp". Trước đó mỗi kết nối chờ kết nối thứ hai trong chính
   lần đọc của nó và cả tiến trình đứng bằng hạn chờ của pool (60 s đo được). Test: `tests/server/global-search-fanout.test.ts`.
2. In theo mẫu: LibreOffice giữ nóng qua cầu UNO (`server/print/warm-converter.ts`), khởi động khi vào trang có quyền in;
   lỗi bất kỳ thì chạy `soffice --convert-to` như cũ. Cần `python3-uno`; thiếu thì tự chạy kiểu cũ. `PRINT_WARM_CONVERTER=0`
   tắt. Lần in đầu sau khi tiến trình khởi động hay sau 10 phút rảnh vẫn 3 đến 5 s. Test: `tests/server/print-warm-converter.test.ts`.
3. Bản vá `@nocobase/authorization`: `unsupported` và `composeComposite` không còn nhân bản sâu (structuredClone) cả bảng
   quyền mỗi lần kiểm; kết quả như cũ (xem `.agents/rules/database.md` mục bản vá).
4. Bản vá `@nocobase/db`: `snakeCase` nhớ kết quả (tối đa 50 000 mục).
5. Migration `202612020300_audit_actor_action_index`: chỉ mục (actorId, action, result, occurredAt) cho "chưa từng đăng
   nhập". Test up/down/up: `tests/database/audit-actor-action-index-migration.test.ts`.

## Đợt 2 (2026-12-02): ghi chứng từ, nhật ký, quyền, LibreOffice

Đo trên PostgreSQL tạm (Docker, `postgres:17-alpine`, dữ liệu của test) và SQLite; số SQL đếm bằng knex `query` trong test.

| Việc | Trước | Sau | Nguyên nhân và cách sửa |
| --- | --- | --- | --- |
| Tạo hoá đơn bán, 2 dòng, PostgreSQL | 76 câu | 49 | `getPhysical` soi lại bảng (2 câu) mỗi lần khoá `for share` cho 6 danh mục; vá `@nocobase/db` cho nó đọc từ resolution đã nhớ. Thêm nhớ mặc định mặt hàng, thuế mặt hàng, công ty theo từng lần kiểm (`Memo` trong `invoice-rules.ts`) |
| Lưu (sửa) | 87 | 62 | như trên |
| Duyệt | 97 | 90 | nhớ mặc định mặt hàng theo mặt hàng |
| Huỷ | 63 | 63 | không đổi |
| `GET /documents` (CPU mỗi lần, 30 lần) | khoảng 54 ms | khoảng 37 ms | vá `@nocobase/app-plugin-authorization`: `describeCollection` làm một lần cho mỗi định nghĩa (đứng đầu hồ sơ CPU, 12 ms mỗi lần) |
| Nhật ký, trang đầu, 300 000 dòng, PostgreSQL | 539 ms (câu trang), 605 ms cả request | 0,2 ms, 91 ms lần đầu rồi 13 đến 20 ms | `ORDER BY "occurred_at"` không có tên bảng bị PostgreSQL gắn vào cột đầu ra (chuỗi giờ), nên sắp cả bảng; thêm tên bảng thì dùng chỉ mục (`ix_audit_events_time`, `_sort_actor`, `_module`...) |

Số câu SQL của ghi không còn tăng theo số dòng khi các dòng cùng một mặt hàng: `tests/server/documents-write-queries.test.ts`
(2 dòng bằng 10 dòng, và không câu nào soi cấu trúc bảng; chạy trên SQLite và PostgreSQL).

Các API gọi mỗi lần tải app (PostgreSQL, p50 của 5 lần): `auth/get-session` 5,7 ms 0 SQL; `authorization/permissions` 8,2 ms 4;
`users/me/preferences` 5,2 ms 2; `me/tableSettings/:id` 5,1 ms 2; `print/access` 8,3 ms 4; `unreadCount` 5,5 ms 2. Bốn câu
của quyền (người dùng, `org_state`, gán quyền, bộ quyền) là mức tối thiểu hiện tại; đã rẻ, không sửa.

LibreOffice giữ nóng: mỗi tiến trình server một bản (tên pipe và hồ sơ theo pid), đo khi rảnh khoảng 38 MB (`soffice.bin`)
cộng 4 MB (`oosplash`) cộng khoảng 60 MB (cầu Python), tổng khoảng 100 MB; lúc đang chuyển khoảng 150 MB. Tắt sau 10 phút
rảnh, đổi bằng `PRINT_WARM_IDLE_MINUTES`; `PRINT_WARM_CONVERTER=0` tắt hẳn. Tìm thấy rò rỉ: tiến trình chủ bị giết (SIGKILL,
test bị ngắt) thì đồng hồ rảnh chết theo và `soffice` mồ côi ở lại mãi (đã gặp 8 bản, mỗi bản khoảng 40 MB). Cầu Python nay
tắt LibreOffice khi stdin đóng; test `print-warm-converter.test.ts` giết chủ bằng SIGKILL và kiểm không còn tiến trình.
Lần in đầu 3 đến 5 s là thời gian khởi động LibreOffice; không rút ngắn được mà không giữ RAM khi rảnh.

## Còn chậm và vì sao

- Báo cáo kế toán ở 685 nghìn dòng sổ cái: sổ cái chung 367 đến 450 ms, bảng cân đối thử 280 đến 330 ms. Theo ERPNext, không
  chặn trần (chủ 2026-12-01).
- Tìm chung ở 80 loại vẫn 0,7 đến 0,9 s với 501 câu SQL.
- Ghi (duyệt): 90 câu SQL; công ty được đọc lại 6 lần trong một lần duyệt (khoảng 20 chỗ gọi `readCompany` rải rác, không có
  chỗ nào biết mình đang ở giao dịch để nhớ an toàn), hoá đơn được nạp lại 6 lần. Chưa gộp.
- `GET /documents`: còn khoảng 37 ms CPU cho khoảng 640 lần `authorize` (mỗi lần dùng `composeComposite`); gom cần đổi hợp đồng của thư viện quyền.
- Tìm chung ở 80 loại: mỗi loại tối thiểu 6 câu (BEGIN, SET LOCAL, phiên bản metadata, danh sách, đếm, COMMIT) nên 501 câu; bớt
  một câu nào cũng đổi cách `statement_timeout` hay `list`; chưa làm.

## Chưa kiểm chứng

Redis và nhiều tiến trình không được thử; PostgreSQL chạy trên máy đang tải; trang Người dùng chưa đo lại trên PostgreSQL riêng
sau migration chỉ mục (không dựng lại được bản dữ liệu lớn trong đợt này); số đo ghi dùng test trong tiến trình, chưa đo qua
HTTP bằng `measure-writes.mjs` trên PostgreSQL riêng.

## Đợt 3 (2026-12-04): mạng, Duyệt, lần in đầu, tìm chung

Mọi số đo ở đợt này lấy trên bản build (`pnpm build`, `pnpm start` cổng 13220, bản chép database dev SQLite, `NODE_ENV=production`,
`PERF_SQL_TRACE=1`), máy 8 GB đang chạy nhiều phiên (load 1,2 đến 2,2, RAM trống 2,5 đến 3,2 GB). Script mới:
`scripts/perf/measure-waterfall.mjs` (số request, byte, số "vòng chờ" = độ sâu chuỗi request chờ nhau, ở RTT thêm vào bằng CDP) và
`scripts/perf/measure-first-print.mjs` (lần in đầu và các lần sau).

### Lần in đầu sau khi khởi động (commit trong đợt này)

Bản build (production) khởi động LibreOffice cùng app và giữ luôn, không tắt khi rảnh (`printWarmAlways` trong
`server/print/renderer.ts`, `keepWarm` trong `warm-converter.ts`, gọi `prime()` ở `PrintProvider.start`). Tắt bằng `PRINT_WARM_ALWAYS=0`
(về cách cũ: khởi động lúc cần, tắt sau `PRINT_WARM_IDLE_MINUTES`), `PRINT_WARM_CONVERTER=0` tắt hẳn bộ chuyển. Bản dev giữ cách cũ.
Mỗi tiến trình app có LibreOffice riêng (pipe và hồ sơ đặt tên theo pid) nên hai tiến trình không tranh nhau; khoảng 100 MB mỗi tiến trình.

| Lần in hoá đơn, bản build, 20 giây sau khi app lên | Trước (`PRINT_WARM_ALWAYS=0`) | Sau (mặc định production) |
| --- | --- | --- |
| lần 1 | 4 015 ms | 706 ms |
| lần 2, 3, 4 | 222, 214, 227 ms | 281, 247, 209 ms |

Kiểm: sau khi dừng app (SIGTERM rồi SIGKILL) không còn `soffice.bin` nào của app (còn một `soffice.bin` 14 ngày tuổi của cách in cũ,
không phải của app này). Thư mục `erp2-warm-<pid>` trong `/tmp` trước đây ở lại mãi (khoảng 0,5 MB mỗi lần khởi động, 49 MB
đã tích); nay được xoá khi tiến trình thoát. Test: `tests/server/print-warm-converter.test.ts` (giữ nóng qua thời gian rảnh, không giữ khi
không bật, quy tắc bật theo môi trường). Biến môi trường ghi ở `deploy/env.example` và `.agents/rules/build-and-deploy.md`.

### Duyệt và Huỷ: hàng công ty đọc một lần mỗi request

Nguyên nhân: `readCompanyRow` được gọi từ khoảng 20 chỗ trong một lần Duyệt (6 lần chạy thật, mỗi lần một câu `select` cả hàng).
Cách sửa: `memoizePerRequest` (đã có cho ảnh chụp tổ chức) trong `server/accounting/records.ts`; ngoài request (việc nền) vẫn đọc
mỗi lần; ghi vào hàng công ty (`updateCompany`, hai chỗ của `chart-load`, `account-merge`) gọi `forgetCompanyRow`, và nếu giao dịch ghi
bị huỷ thì quên lần nữa. Không nhớ giữa các request nên đúng với nhiều tiến trình.

| SQLite, hoá đơn 2 dòng, số câu `query` | Trước | Sau |
| --- | --- | --- |
| Tạo | 49 | 49 |
| Duyệt | 89 | 85 |
| Huỷ | 63 | 61 |

Số câu "công ty" trong một lần Duyệt: 6 xuống 1 (test `documents-write-queries.test.ts`, "the company row is read once..."). Còn lặp
trong Duyệt (chưa gộp, mỗi cái 1 đến 2 câu): hoá đơn được nạp lại 5 lần, mặc định mặt hàng 2 lần, năm tài chính 2 lần, tài khoản 2 lần,
chiều kế toán 2 lần.

### Mạng: số vòng chờ (RTT 100 ms, bản build, trang tải lần đầu, cache trống)

"Vòng" = độ sâu chuỗi request chờ nhau (đếm cả tệp tĩnh). Số liệu thô của cả RTT 0, 50, 100, 200 chạy trong cùng lần đo; ở đây các
trang chính. Đường tới Caddy (HTTP/2, `encode zstd gzip`, h3 quảng bá) đã có; bản build trả `index.html` `no-cache` và tệp có hash
`public, max-age=31536000, immutable`; cả hai đúng, không cần đổi.

| Trang | request | API | vòng (tất cả / API) | thời gian tới mạng yên, RTT 0 | RTT 100 | RTT 200 |
| --- | --- | --- | --- | --- | --- | --- |
| Trang chủ `/` | 47 | 10 | 6 / 4 | 1,0 s | 1,9 s | 3,1 s |
| Danh sách hoá đơn bán `/sales/sales-invoices` | 66 | 10 | 8 / 5 | (chưa đo) | 3,2 s | (chưa đo) |
| Mở một hoá đơn (ngăn bên) | 129 | 23 | 10 / 7 | (chưa đo) | 3,8 s | (chưa đo) |
| Form tạo hoá đơn | 96 | 22 | 9 / 6 | (chưa đo) | 3,0 s | (chưa đo) |
| Người dùng `/settings/users` | 79 | 11 | 7 / 4 | (chưa đo) | 2,8 s | (chưa đo) |
| Nhật ký `/settings/audit/events` | 65 | 9 | 8 / 4 | (chưa đo) | 2,8 s | (chưa đo) |
| Sổ cái chung | 71 | 12 | 8 / 5 | 2,0 s | 3,4 s | 4,1 s |

(Lần đo đầu dùng đường dẫn sai cho một số trang nên chúng quay về trang chủ; bảng ghi số của lần đo đúng đường dẫn. Cache ấm: 20 đến 190 KB,
cùng số vòng nhưng nhanh hơn 35 đến 45%.)

Chuỗi chờ của mọi trang (RTT 100): `index.html` + `index.js` + css (vòng 1) → các tệp chuỗi ngôn ngữ của plugin, 26 tệp (vòng 2) → khoảng
450 ms chạy bundle 1,8 MB → `GET /api/auth/get-session` (vòng 3) → `users/me/preferences` và `PUT i18n/locale` (vòng 4, chờ mã người dùng) →
`authorization/permissions` và `unreadCount` (vòng 5) → các chunk của trang (vòng 6, chờ quyền) → các API của trang (vòng 7: `documents/<type>`
là siêu dữ liệu 36 KB, `print/access`, `excel/types`) → vòng 8: danh sách bản ghi và `tableSettings` (chờ siêu dữ liệu loại chứng từ).
Mở một hoá đơn thêm vòng 9 (`page`, `comments`, `activity`) và vòng 10 (sổ cái, quy trình, tệp đính kèm).

Chưa sửa (nằm ở phía trình duyệt hoặc lõi khởi động, thuộc phiên tối ưu trình duyệt; mỗi vòng mất đúng một RTT):
1. Bắt đầu `get-session` và `permissions` ngay trong `index.html` (`<link rel=preload as=fetch crossorigin>`), hoặc cho bộ khởi động
   chạy song song với nạp chuỗi ngôn ngữ: bỏ được 2 vòng (khoảng 2 RTT ở mọi trang). Chưa thử: cần biết client dùng `fetch` hay XHR (preload
   chỉ khớp với `fetch`) và đường dẫn nền được viết vào `index.html` lúc build.
2. `GET /api/documents/<type>` (36 KB, danh sách loại chứng từ) chặn danh sách bản ghi: đặt `records` chạy cạnh nó (1 vòng ở mọi danh sách và form).
3. `approvals/tasks/count`, `work/count`, `erp/users?pageSize=1`, `org/units` của trang chủ chờ `permissions` (vòng 6 thay vì 5).
4. 26 tệp chuỗi ngôn ngữ (cả vi-VN và en-US) cho một trang: gộp thành một tệp theo ngôn ngữ giảm 50 request ở lần tải đầu (không đổi số vòng).

Đề xuất Caddy: không có gì bắt buộc. Tuỳ chọn: thêm `br` vào `encode` chỉ khi Caddy có mô-đun brotli (bản 2.11.9 hiện chạy không có), nên giữ
`zstd gzip`.

### Tìm chung ở 80 loại

Bản build, SQLite dev (dữ liệu dev, một người): `GET /api/search?q=khach` p50 470 ms, p95 536 ms, 340 câu SQL (118 ms trong database).
Trên PostgreSQL ở dữ liệu lớn đo hôm 12-02: 682 ms p50, 501 câu. Cả hai trên 300 ms nên theo bản giao việc không dựng chỉ mục tìm kiếm
ở đây; không tìm được cách rẻ an toàn: mỗi loại cần tối thiểu 6 câu (BEGIN, `SET LOCAL statement_timeout`, phiên bản metadata, danh sách, đếm,
COMMIT) và gộp `UNION ALL` giữa các loại đi ngược quy tắc "dùng đúng đường đọc danh sách của từng loại để phạm vi dữ liệu và nhóm ẩn đúng
như trong danh sách".

**Thiết kế đề xuất (chờ chủ app quyết):** bảng `search_entries(type, record_id, text, number, label, status, created_at)` với khoá
(type, record_id); `text` là các cột `searchFields` nối lại và bỏ dấu tiếng Việt, thường hoá. PostgreSQL: chỉ mục GIN `gin_trgm_ops` trên
`text` (extension `pg_trgm` đã dùng cho sáu cột lọc, commit `0d205e54`); SQLite: bảng ảo FTS5 trigram. Giữ đồng bộ: ghi trong **cùng giao dịch** với
bản ghi (một `upsert` mỗi lần tạo, sửa, đổi trạng thái; một `delete` khi xoá), qua cùng điểm móc ghi của dịch vụ chứng từ, nên đúng với nhiều tiến
trình mà không cần cache hay thông báo giữa tiến trình; một việc nền `reindex` dựng lại từ đầu (migration chỉ tạo bảng; dựng lại chạy một lần
khi cài và là lệnh `pnpm nocobase search reindex`). Quyền: chỉ mục chỉ **tìm ứng viên** (một câu: top 200 theo loại và độ khớp, bỏ các loại người
dùng không có quyền xem); mỗi loại có ứng viên rồi đọc lại bằng đường danh sách hiện có theo danh sách `id` (một giao dịch, phạm vi dữ liệu và
nhóm ẩn áp như cũ), nên không chỉ mục nào lộ bản ghi người dùng không được xem. Chi phí: khoảng 200 byte mỗi bản ghi cộng chỉ mục GIN khoảng 2 lần
(2 triệu chứng từ: khoảng 1,2 GB), thêm một câu SQL mỗi lần ghi (1 đến 2 ms), dựng lại lần đầu vài phút. Kết quả mong đợi: 1 câu tìm ứng viên
(vài chục ms) và 1 đọc lại cho mỗi loại có kết quả (thường dưới 6 loại): khoảng 15 đến 40 câu SQL, dưới 100 ms. Rủi ro: một chỗ ghi quên gọi móc
thì chỉ mục lệch (cần test "mọi loại chứng từ ghi đều cập nhật chỉ mục" chạy qua bộ đăng ký loại) và chỉ mục chứa nội dung của mọi loại
nên cần cùng bảo vệ như bảng gốc (sao lưu, xoá khi xoá bản ghi).

### Đo lại API (bản build, SQLite dev, p50/p95 ms, số SQL; 10 lần mỗi API)

danh sách hoá đơn bán 29/40 (17); mở bản ghi 25/27 (18); `/page` 51/56 (39); `/activity` 78/98 (12); `/comments` 25/27 (13); `documents types` 26/38 (4);
`homeSummary` 79/100 (44); sổ cái chung 33/38 (20); bảng cân đối thử 23/29 (17); aging 9 (9); nhật ký 9/11 (6); người dùng 11/12 (10).
Các API mỗi lần tải app (session, permissions, preferences, tableSettings, print access, unreadCount, locale) 3 đến 8 ms. Không có API đọc
nào trên 100 ms trừ tìm chung. Chưa đo lại tạo/sửa/duyệt/huỷ qua HTTP (`measure-writes.mjs`) trên bản build: đo bằng test trong tiến trình ở trên.

## Đợt 4 (2026-12-04): bớt vòng chờ lúc mở trang, gộp đọc lặp khi ghi

### Vòng chờ khi mở trang

Đo bằng `scripts/perf/measure-waterfall.mjs` qua Caddy riêng (h2, `tls internal`) vì HTTP/1.1 trực tiếp chia nhiều tệp song song thành từng
đợt và làm số vòng ảo. Trước = HEAD (git worktree), sau = HEAD + sửa, cùng máy, cùng dữ liệu, 3 lần mỗi ô, lấy trung vị; máy đang bị các phiên
khác dùng chung nên **thời gian tới lúc yên nhiễu** (±30%), số vòng ổn định hơn. `node scripts/perf/summarize-waterfall.mjs trước.txt sau.txt`.

Chuỗi chờ trước: html, js/css, 26 tệp chuỗi ngôn ngữ, `get-session`, `preferences`, `permissions`, chunk trang, API trang, danh sách bản ghi.
Đã làm:

1. **`get-session` bắt đầu cùng bản js** (`index.html`: `link rel=preload as=fetch crossorigin=use-credentials` tới `<api.baseURL>/auth/get-session`).
   Bớt 1 vòng ở mọi trang.
2. **Chuỗi ngôn ngữ khởi động được `modulepreload`** (`vite.config.ts`, plugin `preloadStartupLocales`, chỉ khi build): vi-VN/en-US và các
   chunk tĩnh của chúng nằm trong html nên tải cùng js. Bớt 1 vòng. Không gộp 26 tệp: `language-switcher.tsx` đang do phiên khác giữ.
3. **Chunk trang tải song song với `permissions`** (`client/routing/route-modules.ts`, `client-route.tsx`, `app-router.tsx`): sau khi có
   session, nạp trước chunk của trang khớp đường dẫn và các trang cha; `ClientRoute` dùng lại cùng lời hứa (cache theo `componentLoader`). Quyền
   vẫn kiểm trước khi hiển thị, chunk chỉ là mã (không dữ liệu). Bớt 1 vòng.
4. **Danh sách bản ghi không chờ `GET /api/documents/<type>`** (`document-list.tsx`, `use-table-settings.ts`): trang đầu theo sắp xếp mặc định
   và cài đặt bảng chạy song song với mô tả loại. Bớt 1 vòng ở danh sách.

Không đổi (và lý do): `permissions` vẫn chờ realtime xác nhận đăng ký (đúng đắn của snapshot; muốn bỏ phải vá plugin); `preferences`/đổi ngôn ngữ
vẫn chờ id người dùng từ session; số đếm trang chủ chờ trang gắn vào nhưng chunk đã có sẵn nên chạy song song với `permissions`.

Thay đổi khung (client/routing, index.html, vite.config.ts) ghi ở `.agents/rules/shell.md` mục "Mở trang".

### Trước / sau ở RTT 100 ms và 200 ms (thời gian tới lúc yên ms / vòng)

Lần đo sau chạy khi máy yên hơn lần đầu (số trong ngoặc là RTT 200).

| Trang | Trước | Sau |
|---|---|---|
| Trang chủ | 1554 / 8 (2290 / 7) | 1318 / 6 (1798 / 5) |
| Danh sách hoá đơn | 1882 / 9 (2984 / 8) | 1657 / 6 (2050 / 5) |
| Mở một hoá đơn | 2033 / 9 (2982 / 9) | 1731 / 6 (2185 / 6) |
| Form hoá đơn mới | 2423 / 10 (3490 / 10) | 1858 / 7 (2657 / 6) |
| Người dùng | 1812 / 8 (2597 / 7) | 1617 / 6 (1987 / 5) |
| Nhật ký | 1962 / 10 (2869 / 8) | 1641 / 8 (2284 / 6) |
| Sổ cái chung | 1804 / 8 (2573 / 8) | 1603 / 6 (1937 / 5) |

Ở RTT 0 và 50 số vòng cũng giảm 1 đến 3 ở mọi trang nhưng thời gian nhiễu theo tải chung của máy (ở RTT 0 vài ô còn chậm hơn trước), nên chỉ
số vòng đáng tin ở mức này. Số request không đổi, trừ form mới thêm 0 đến 1.

### Đo lại đủ (bản build)

- **Tạo, sửa, duyệt, huỷ qua HTTP** (bản build, SQLite dev, 6 vòng, p50/p95 ms): tạo 64/106, sửa 75/95, duyệt 157/348, huỷ 121/130, tạo nháp 67/80,
  xoá 49/59. Số câu SQL của từng thao tác ở bảng bên dưới (đếm bằng test, vì bản build không bật vết SQL).
- **PostgreSQL 17 (container tạm 127.0.0.1:55434, đã xoá)**, dữ liệu dev nhập vào, nhật ký nhân lên 34 878 dòng: danh sách nhật ký p50 14 ms / p95 17
  (6 câu SQL); danh sách người dùng p50 15 / 18 (10 câu); tóm tắt người dùng 17 / 22; danh sách hoá đơn 49 / 62 (14 câu); mở bản ghi 33 / 38 (18).
- **Hai tiến trình app thật cùng in** (cổng 13220 và 13222, một database): mỗi app khởi động đúng một LibreOffice của riêng nó (2 `soffice.bin`
  mới); lần in đầu 1020 ms và 579 ms, các lần sau 240 đến 275 ms, HTTP 200, cùng 64 997 byte. Ngay sau khi dừng cả hai, kiểm còn 2 `soffice.bin` mới so với trước khi chạy; kiểm lại sau đó thì cả hai
  đã tự thoát (không còn tiến trình nào), nên chúng thoát chậm vài giây sau app (máy dùng chung có phiên khác cũng khởi LibreOffice, nên không
  phân biệt chắc chắn là của app nào).
- **Playwright** (3 tệp đã đụng: `accounting-journal-flows`, `accounting-read-screens`, `catalog-list-fit`): 19 qua, 1 bỏ qua, 0 lỗi.
- **Test client** `route-modules`, `document-list`: 21 qua.

### Gộp đọc lặp khi ghi (một request, không cache giữa các request)

Chiều kế toán, năm tài chính, tài khoản và mặc định mặt hàng đọc một lần mỗi request qua kho theo request (`memoizePerRequest`, `readDimensionsInRequest`,
`memoStore()` trong `invoice-rules.ts`). Hoá đơn nạp lại nhiều lần khi Duyệt do các bản ghi sau-ghi nằm ở các hook khác nhau nên đọc lại là
đúng đắn (đọc sau khi ghi) và để nguyên.

Số câu SQL (test `tests/server/documents-write-queries.test.ts`, `SQL_COUNTS_OUT`), trước → sau, SQLite và PostgreSQL cùng số:

| Thao tác | Trước | Sau |
|---|---|---|
| Tạo | 49 | 48 |
| Sửa | 59 | 58 |
| Duyệt | 85 | 83 |
| Huỷ | 61 | 61 |

Test mới khoá: chiều kế toán và năm tài chính mỗi thứ đọc đúng một lần trong một lần Duyệt.
