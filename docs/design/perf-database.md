# Đường dữ liệu và database

Trạng thái: bản thiết kế, viết ngày 2026-11-23 theo code ở commit `7143229`. Chủ dự án nói "làm đi" cùng ngày; 3a, 1a, 1c, 4 (dấu),
6 (nhật ký) và 8 đã làm ngày 2026-11-23 (xem phần "Đã làm" cuối mỗi mục). Chủ dự án quyết không gửi issue lên NocoBase
(bước 5 của mục 8). Các mục khác chưa làm. Thuộc đợt thiết kế hiệu năng ([perf-program.md](perf-program.md)), mảng "Đường dữ liệu
và database", chỗ nghẽn 7, 8, 9, 11 của [architecture.md](architecture.md) mục 6 cộng các phép đo còn thiếu.

Luật của tài liệu này: chức năng không đổi. Cùng tập bản ghi, cùng phạm vi dữ liệu, cùng nhóm thông tin bị ẩn, cùng thứ
tự sắp, cùng API cho người gọi hiện có. Chỗ nào có khác biệt nhỏ thì ghi rõ và đưa vào mục Còn mở để chủ dự án quyết.
Số "đo" lấy từ build-decisions.md hay architecture.md kèm nguồn; số "ước lượng" là suy luận chưa đo, phải đo ở mục 9
trước khi dựa vào. Đường dẫn `file:dòng` tính từ gốc repo; `node_modules/...` là bản đã cài (`@nocobase/db`
1.0.0-beta.29, `@nocobase/authorization` 1.0.0-beta.16, `@nocobase/app-plugin-authorization` 1.0.0-beta.38).

## Tóm tắt quyết định

| #   | Quyết định đề xuất                                                                                                                                          | Bậc cần                | Vá thư viện                                                        |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------ |
| 1a  | Đã làm: danh sách chứng từ lấy thừa một dòng để biết còn trang sau; đếm có trần chỉ chạy ở trang đầu và chạy song song                                      | 1                      | không                                                              |
| 1b  | Phân trang con trỏ bằng `cursor` có sẵn của Repository cho thứ tự sắp trên cột không rỗng; giữ offset cho phần còn lại                                      | 2                      | không                                                              |
| 1c  | Đã làm: index `(created_at, id)` bắt buộc trong migration của mỗi loại, test index kiểm                                                                     | 1                      | không                                                              |
| 2a  | Giữ năm cột chuỗi `\|id\|` với GIN trigram ở bậc 1; đo lại với mã thật (UUID, mã đơn vị) và phạm vi nhiều đơn vị                                            | 1 (đo)                 | không                                                              |
| 2b  | Nếu đo vượt ngân sách: chuyển năm cột sang `jsonb` mảng, GIN `jsonb_path_ops`, phạm vi dùng `$jsonHas`/`$jsonHasSome`                                       | 2 (nếu vượt), 3        | `@nocobase/db` và `app-plugin-authorization`, mỗi gói một hunk nhỏ |
| 3a  | Đã làm: đọc cây trong transaction: đọc phiên bản qua transaction, trùng phiên bản đang giữ thì dùng lại bản trong bộ nhớ                                    | 1                      | không                                                              |
| 3b  | Không dùng closure table hay ltree cho đơn vị; tách thành viên ra khỏi bản chụp khi đo thấy nạp quá ngân sách                                               | 3 (nếu vượt)           | không                                                              |
| 4   | Chỉ mục người: dấu đổi bằng bộ đếm do trigger giữ (đã làm); từ 30.000 người tìm bằng GIN trigram trên biểu thức bỏ dấu trong Postgres                       | 1 (dấu), 2 (tìm)       | không                                                              |
| 5   | Xuất Excel đọc mã theo stream của Repository (pg-query-stream) thay cho đọc hết vào bộ nhớ, trên Postgres                                                   | 2                      | không                                                              |
| 6   | Từ ngắn hiếm: đo plan trước; bậc 2 giao diện chờ Enter khi mọi từ dưới 3 ký tự; bậc 3 xét `pg_bigm`. Nhật ký: bỏ đếm ở trang sau (đã làm), soi plan từ hiếm | 1 (nhật ký), 2, 3      | không                                                              |
| 7   | Kiểm quyền: 4 câu mỗi request; gom mọi "dấu phiên bản" vào một câu; cache Permission Set theo dấu do trigger giữ                                            | 3 (cache), 2 (gom dấu) | `app-plugin-authorization` một hunk (nhận store bọc ngoài)         |
| 8   | Đã làm: bản vá `@nocobase/db` dời logic sang file mới, giữ khoá theo bản chính xác, script kiểm khi nâng cấp; không gửi issue (chủ dự án quyết)             | 1                      | sửa cách tổ chức bản vá đang có                                    |
| 9   | Bộ đo HTTP đầu cuối bằng k6 trên container Postgres riêng, dữ liệu sinh bằng SQL, chạy tuần tự dưới flock                                                   | trước bậc 2            | không                                                              |

## 1. Danh sách chứng từ

### Vấn đề

`DocumentService.list` (`server/documents/service.ts:894-1091`) đọc một trang bằng `limit/offset` (`:980-984`,
`:1028-1044`), rồi đếm có trần bằng cách đọc tối đa 1.001 mã (`:1059-1077`), chạy lần lượt sau câu trang. Tìm có xếp
hạng (`rankedPage`, `:840-891`) còn đọc lại `skip` dòng của từng phần đứng trước trang (`:886-888`), nên trang sâu tốn
theo độ sâu. Đo trên Postgres 100.000 chứng từ: trang 20 dòng 1–7 ms, đếm có trần 13–24 ms p95
(build-decisions.md:734-753, 885-887), tức đếm tốn hơn chính trang.

Giao diện đã bỏ tổng số (table.md, mục "Số liệu trên trang danh sách"), nhưng `total` vẫn được dùng: chân bảng hiện
"Trang N / M" và nút trang cuối khi tổng chưa chạm trần, bảng tự lùi về trang cuối khi bộ lọc làm danh sách ngắn lại
(`client/components/document-list.tsx:291-294`, `:552`), và menu xuất cần số dòng (`:608`). Bỏ hẳn câu đếm sẽ mất
"/ M" và nút trang cuối ở danh sách ngắn, tức đổi chức năng.

Thêm một chỗ ít người để ý: Repository sắp cột có thể rỗng bằng `ORDER BY CASE WHEN col IS NULL THEN 1 ELSE 0 END, col`
(`node_modules/@nocobase/db/dist/src/repository/internal/knex-execution-adapter.js:2522-2531`). Biểu thức này khiến
index thường trên cột đó không cho sẵn thứ tự, nên sắp theo cột rỗng được luôn phải sắp mọi dòng khớp rồi mới cắt
trang. Cột `NOT NULL` (id, createdAt, status) thì không bị.

### Các cách làm

Offset bắt database đọc `trang × cỡ trang` dòng rồi bỏ đi, và trang trôi khi có dòng mới chen vào; keyset (seek) đọc
đúng một trang theo index ở mọi độ sâu ([Use The Index, Luke: No offset](https://use-the-index-luke.com/no-offset)).
Cybertec đo keyset khoảng 1,4 ms và 30 buffer so với 15 ms và 1.915 buffer của offset
([Cybertec](https://www.cybertec-postgresql.com/en/?p=43728)). Hướng dẫn của GitLab khuyên keyset cho bảng lớn, tránh
trả tổng mà dùng đếm có trần, thêm khoá chính vào thứ tự sắp cho duy nhất, giữ cả hai kiểu khi đổi một API đang có
(bỏ offset là thay đổi phá vỡ), và lưu ý điều kiện OR khó tối ưu trong Postgres
([GitLab: Pagination guidelines](https://docs.gitlab.com/development/database/pagination_guidelines/),
[GitLab: Keyset pagination](https://docs.gitlab.com/development/database/keyset_pagination)).

Đọc code thấy `@nocobase/db` đã có keyset: `findMany({ sort, cursor, direction })`
(`node_modules/@nocobase/db/dist/src/repository/types.d.ts:18-19`). Giới hạn của bản V1: chỉ sắp theo cột vô hướng
trực tiếp, mọi cột trong thứ tự sắp phải `NOT NULL`, không dùng chung với offset
(`repository/repository.js:3006-3070`); điều kiện sinh ra là OR của các nhánh AND, theo đúng chiều từng cột
(`knex-execution-adapter.js:2643-2656`); chiều `backward` đảo thứ tự rồi tự đảo kết quả lại
(`knex-execution-adapter.js:55-56`). App không phải tự dựng câu SQL hay vá thư viện cho phần lớn trường hợp.

Nhật ký đã chạy keyset (`server/audit/service.ts:888-1043`): con trỏ mang thứ tự sắp, chiều và dấu vân tay bộ lọc, có
điều kiện chặn đầu `col >= v` để giữ một dải index trước nhánh OR, đếm có trần chạy song song với trang. Chân bảng đã có
`pageBounds` cho danh sách con trỏ (`client/components/data-table/pagination.tsx:22-31`).

### Chọn

**1a, bậc 1.** Trang đọc `limit + 1` dòng để biết còn trang sau. Câu đếm có trần chỉ chạy khi request xin
(`count=true`): client xin ở trang đầu, khi đổi bộ lọc, chữ tìm hay thứ tự sắp, rồi giữ `total` đó khi chuyển trang.
Trên Postgres câu đếm chạy song song với câu trang như nhật ký; trên SQLite chạy lần lượt (một kết nối). Lật trang sau
không còn câu đếm, nên chi phí lật trang giảm khoảng một nửa theo số đo trên. Tìm kiếm chung (`server/documents/global-search.ts`)
vẫn xin đếm vì nó hiện `totalCapped`.

**1b, bậc 2.** API danh sách nhận thêm `cursor` và `direction` (`next`, `prev`, `last`), trả `nextCursor`, `prevCursor`.
`offset` vẫn nhận như cũ cho người gọi API hiện có; giao diện thôi dùng nó.

Con trỏ là base64url của `{v: 1, sort, chiều, dấu vân tay của filter và q, phần, giá trị các cột sắp, id}`. Con trỏ
dùng dưới thứ tự sắp hay bộ lọc khác trả 400 `DOC_CURSOR_MISMATCH` và trang quay về trang đầu, như nhật ký.

- Thứ tự sắp mà mọi cột đều `NOT NULL` (mặc định `-createdAt`, cùng `createdAt`, `updatedAt`, `status`, các cột tiến độ
  khai báo không rỗng) dùng `cursor` của Repository với `sort` y như hôm nay (các cột đã chọn rồi `id` cùng chiều cột đầu). App
  thêm vào `filter` một điều kiện chặn đầu trên cột thứ nhất khi kiểu của nó so sánh được (ngày giờ, số), ví dụ
  `createdAt <= v` khi giảm dần, để Postgres quét một dải index rồi mới xét nhánh OR. Điều kiện này không đổi tập kết
  quả vì mọi dòng sau con trỏ đều thoả nó.
- `prev` dùng `direction: 'backward'`; `last` đảo chiều mọi cột sắp, đọc `limit + 1` dòng rồi đảo lại, chỉ cho phép khi
  `total` chưa chạm trần (như nhật ký, `client/pages/settings/audit/events.tsx:470-490`).
- Tìm có xếp hạng (có `q`, chưa chọn sắp): con trỏ ghi thêm phần (đúng số, bắt đầu bằng, còn lại). Phần đúng số tối đa
  50 dòng đọc trọn; hai phần sau đi keyset trên `(createdAt giảm, id giảm)` y như phân trang hôm nay đi qua các phần.
- Thứ tự sắp có cột rỗng được (đa số trường nghiệp vụ, `number` khi còn nháp): Repository từ chối con trỏ trên cột đó,
  và bộ lọc của cột chữ không có phép lớn hơn, nhỏ hơn (`repository.js:733-790`), nên giữ offset kèm 1a. Trang sâu ở các
  thứ tự này vẫn tốn theo độ sâu; đo ở mục 9 rồi mới quyết có vá thêm hay không (Còn mở).

Giao diện giữ "Trang N" tiến lùi như nhật ký: URL mang `page`, `cursor`, `direction`; đổi bộ lọc hay sắp thì bỏ vị trí.
Khi `total` chưa chạm trần thì vẫn "Trang N / M" và nút trang cuối; chạm trần thì "Trang N" (đã có `countCapped`).

**1c, bậc 1.** Quy tắc index trong `.agents/rules/documents.md` đã bắt mỗi cột lọc được có index dẫn đầu bằng cột đó.
Thêm: mỗi bảng chứng từ có index `(created_at, id)` cho thứ tự mặc định, và `tests/server/documents-indexes.test.ts`
kiểm. Với cột lọc được khác, index một cột vẫn phục vụ `ORDER BY col, id` nhờ incremental sort (Postgres 13 trở lên,
mặc định bật): Postgres đọc theo thứ tự của `col` rồi chỉ sắp `id` trong từng nhóm bằng nhau
([CYBERTEC pgconfigurator: Incremental Sort](https://pgconfigurator.cybertec-postgresql.com/docs/plan-nodes/incremental-sort)).
Phải kiểm bằng `EXPLAIN` có dòng `Presorted Key`.

### Vì sao chức năng không đổi

Cùng Repository với cùng `withPolicy` (phạm vi và cột đọc được), cùng bộ lọc, cùng thứ tự sắp (cột đã chọn, rồi `id`
cùng chiều cột đầu; NULL cuối như Repository vẫn làm). Con trỏ chỉ chứa giá trị cột sắp của dòng cuối, mà cột sắp đã phải đọc được
(`assertReadable`, sắp theo trường của nhóm bị ẩn vẫn 400), nên không lộ gì người đó chưa thấy. Khác biệt duy nhất người
dùng có thể thấy: khi có chứng từ mới chen vào giữa hai lần lật, offset lặp lại một dòng của trang trước, keyset thì
không. Đây là sửa một lỗi trôi trang của offset, ghi lại để chủ dự án biết. `total` giữ từ trang đầu nên có thể cũ vài
giây khi người khác đang tạo chứng từ; hôm nay nó được đếm lại mỗi trang.

### Ngân sách và đo lại

Câu trang p95 dưới 10 ms ở mọi độ sâu với thứ tự mặc định, 1 triệu chứng từ; HTTP danh sách p95 dưới 300 ms ở 300
người cùng lúc. Đo bằng kịch bản S1, S2 của mục 9, so offset trang 50 với con trỏ trang 50.

### Rủi ro và lùi lại

Nhánh OR của con trỏ có thể khiến Postgres bỏ index; điều kiện chặn đầu và `EXPLAIN` ở mục 9 là chỗ kiểm. Lùi lại:
giao diện có một cờ quay về offset; API vẫn nhận offset nên không cần lùi server.

### Đã làm (2026-11-23): 1a và 1c

**1a.** `DocumentService.list` (`server/documents/service.ts`) đọc `limit + 1` bản ghi và trả `hasMore`; câu đếm có trần
chỉ chạy khi `count: true`, song song với câu trang trên Postgres khi người gọi không truyền `connection`, lần lượt trên
SQLite. `GET /api/documents/:type/records` nhận `count=true|false`; không truyền thì chỉ đếm khi `offset` bằng 0.
`total` và `totalCapped` thành tuỳ chọn trong phản hồi. Người gọi trên server cần tổng thì xin rõ: tìm kiếm chung,
bước dò của xuất Excel, lịch sử chạy quy trình (`server/routes/process.ts`). Client: hook mới
`client/hooks/use-kept-count.ts` giữ tổng của bộ lọc, chữ tìm và thứ tự sắp khi lật trang; danh sách
(`client/components/document-list.tsx`) và tab loại của trang Tìm kiếm (`client/pages/search/type-results.tsx`) bật nút
trang sau theo `hasMore`. Link mở thẳng một trang sau thì xin `count=true` đúng một lần cho vị trí đó.

Sửa sau review cùng ngày:

- Tab Tìm kiếm ban đầu không xin `count`, nên từ trang 2 hiện "Trang 2/1" và tắt nút trang sau. Giờ nó dùng chung hook
  với danh sách. Không chọn gửi `count=true` mọi trang, vì như vậy mỗi lần lật trang lại đếm, đúng thứ 1a bỏ đi.
- Tổng giữ lại bị cũ thì hỏng chuyển trang. Có bản ghi mới thì không tới được trang cuối mới: hàm sửa trang của
  `use-table-url-state.ts` cứ đẩy về trang cuối theo tổng cũ. Có bản ghi bị xoá thì đứng ở một trang rỗng. Giờ mỗi
  trang đọc về được đối chiếu với tổng giữ lại (`useShownCount`). Trang không còn trang sau và có dòng thì tổng chính
  là `offset + số dòng`, và nhớ số đó. Trang còn trang sau mà tổng giữ lại kết thúc trên hay trước dòng cuối của nó,
  hoặc trang rỗng ở `offset > 0`, thì coi như chưa biết tổng: không chạy hàm sửa trang, và đọc lại vị trí đó với
  `count=true`, mỗi vị trí một lần. Nhật ký dùng cùng cách, lấy số dòng trước một trang theo số trang.

Khác biệt người dùng thấy, đã chấp nhận ở trên: `total` giữ từ trang đầu nên có thể cũ khi người khác đang tạo, cho tới
khi một trang đọc về cho thấy nó sai; khi
đếm chạm trần, nút trang sau giờ đi tiếp được quá trang 50 (trước đó bị chặn vì trang cuối tính từ trần 1.000). Trên
Postgres trang đầu giữ hai kết nối pool trong lúc chạy hai câu.

Số câu SQL mỗi request (`tests/server/request-query-counts.test.ts`, đếm sự kiện `query` của knex, lấy ít nhất trong ba
lần; bốn câu đầu là phiên, phiên bản cây và hai câu quyền của mục 7):

| Request                     | Trước, SQLite và Postgres | Sau, SQLite và Postgres |
| --------------------------- | ------------------------- | ----------------------- |
| Danh sách chứng từ, trang 1 | 6                         | 6                       |
| Danh sách chứng từ, trang 2 | 6                         | 5 (không còn câu đếm)   |

**1c.** Luật trong `.agents/rules/documents.md`: mọi bảng chứng từ và danh mục có index đúng hai cột
`(created_at, id)`, tên `ix_<bảng>_created`. `tests/server/documents-indexes.test.ts` kiểm từng loại đã đăng ký, có ca
âm (chỉ có index `created_at` một cột thì báo thiếu); fixture `tests/server/documents-fixture.ts` đã thêm index. App
chưa có loại chứng từ thật nên chưa có migration nào phải sửa. Khoá phụ `id` của thứ tự sắp giờ chạy cùng chiều cột sắp
đầu (`server/documents/service.ts`): thứ tự mặc định là `created_at` giảm rồi `id` giảm, đúng chiều đọc ngược index, nên
Postgres không phải sắp thêm (trước đó là `id` tăng, index chỉ phục vụ được cột đầu). Thứ tự giữa các bản ghi trùng
`created_at` đổi theo, nhưng không ai dựa vào nó; danh sách, xuất Excel và tìm có xếp hạng dùng chung một thứ tự.

## 2. Phạm vi dữ liệu ở 1 triệu và 10 triệu chứng từ

### Vấn đề

Ba phạm vi đăng ký ở `server/documents/access.ts:78-134`: Cá nhân là `scopeUsers LIKE '%|<người>|%'`; Cùng đơn vị là
OR của `scopeUnits LIKE '%|<đơn vị>|%'` trên **mọi** đơn vị người đó thuộc, làm trưởng, phó, cộng cấp dưới
(`scopeUnits` của `server/organization/tree.ts`); nguồn tự động OR thêm `approverUsers`, `viewerUsers` và `workUnits`
trên từng đơn vị điều phối (`server/documents/service.ts:449-468`). Mỗi cột có GIN `gin_trgm_ops`. Đo ở 100.000 chứng
từ: mọi trường hợp dưới 7 ms, đếm hết phạm vi 25 đơn vị 198 ms (build-decisions.md:731-753).

Ba chỗ làm số đó chưa đại diện cho bậc 2 và 3:

1. **Mã trong phép đo khác mã thật.** `scripts/bench/scope.mjs:80-81` dùng `u17`, `p12`. Mã người thật là UUID do Better
   Auth sinh (`crypto.randomUUID()`, `node_modules/@nocobase/app-plugin-authentication/dist/server/auth.js:278`;
   `server/config/auth.ts` không đổi), mã đơn vị là mã quản trị chọn, tối đa 64 ký tự (`server/shared/codes.ts`).
   pg_trgm bỏ ký tự không phải chữ số khi tách trigram, nên một UUID thành năm "từ" hex, khoảng 40 trigram, mỗi trigram
   hex xuất hiện ở một phần đáng kể số dòng. GIN phải đọc và giao các danh sách dài đó, chi phí tăng theo số dòng
   ([pg_trgm](https://www.postgresql.org/docs/current/pgtrgm.html); [pgsql-general về recheck của gin_trgm_ops](https://postgresql.org/message-id/89c58efe-4892-5f2b-5a9c-4d876955a6f1%40enterprisedb.com)).
   Ước lượng, chưa đo.
2. **Số nhánh OR của Cùng đơn vị bằng số đơn vị trong phạm vi.** Trưởng một khối 40 đơn vị sinh 40 lần quét GIN gộp
   bằng BitmapOr; trưởng đơn vị gốc của cây 500 đơn vị sinh 500 lần. Phép đo dừng ở 25.
3. **Phạm vi rộng làm planner chọn sai.** Với `ORDER BY created_at DESC LIMIT 21` và điều kiện `LIKE` mà Postgres không
   ước lượng tốt, planner có thể quét index `created_at` rồi lọc từng dòng (chậm khi phạm vi hẹp mà nằm sâu), hoặc quét
   bitmap cả triệu dòng rồi sắp (chậm khi phạm vi rộng). Đây là lỗi đã biết của tổ hợp ORDER BY và LIMIT
   ([pganalyze](https://pganalyze.com/blog/5mins-postgres-planner-order-by-limit),
   [pgsql-bugs #18834](https://www.postgresql.org/message-id/18834-ec88fdda949458d0%40postgresql.org)).

Phía ghi: mỗi chứng từ có ít nhất sáu GIN trigram (năm cột phạm vi và `search_text`) cộng một GIN trên `lower(col)`
cho mỗi trường chữ lọc "chứa"; `chain.recompute` ghi lại danh sách phạm vi của cả chuỗi. GIN mặc định gom vào pending
list rồi dọn một lần, làm một lần ghi ngẫu nhiên chịu chờ dọn và làm chậm đọc khi danh sách dài
([PostgreSQL: GIN tips](https://www.postgresql.org/docs/16/gin-tips.html),
[Microsoft về gin_pending_list_limit](https://techcommunity.microsoft.com/t5/microsoft-blog-for-postgresql/mastering-gin-pending-list-limit-how-this-parameter-shapes-gin/ba-p/4494203)).
Chưa đo p99 của lần lưu.

### Plugin có nhận toán tử mảng không

Đọc code: không, và chặn ở hai tầng.

- `@nocobase/db` không có kiểu mảng: kiểu vật lý chỉ gồm số, chữ, ngày giờ, `json`, blob, uuid, native
  (`node_modules/@nocobase/db/dist/src/schema/inspector/types.d.ts:36`), không có toán tử `&&` hay `@>` cho mảng.
- `@nocobase/db` có toán tử JSON `$jsonHas`, `$jsonHasSome` (`repository/json-filter.js:3-14`), và bản Postgres dịch
  chúng thành `jsonb_typeof(col::jsonb) = 'array' AND col::jsonb @> '["x"]'::jsonb`, nhiều giá trị thì OR các vế
  (`node_modules/@nocobase/db-postgres/dist/src/json.js:25-34`). `@>` dùng được GIN `jsonb_path_ops`.
- Nhưng scope của Policy từ chối mọi toán tử bắt đầu bằng `$json` (`repository/policy/normalize.js:98-103`), và plugin
  phân quyền chỉ nhận một danh sách toán tử cố định không có JSON (`node_modules/@nocobase/app-plugin-authorization/dist/server/database/scope.js:60-82`,
  từ chối ở `:121`). Cả hai cũng cấm đi qua quan hệ (`normalize.js:85-87`, `scope.js:110-112`), nên bảng nối không viết
  thành phạm vi được.

### Các cách làm

A. **Giữ chuỗi và trigram, chỉnh cho đúng.** Đo lại với mã thật và K lớn; xét `fastupdate = off` hoặc
`gin_pending_list_limit` riêng cho năm index phạm vi nếu p99 lưu xấu. Không vá gì.

B. **`jsonb` mảng với GIN `jsonb_path_ops`.** Năm cột thành mảng JSON mã đã sắp, không trùng; phạm vi viết
`f.json('scopeUnits').hasSome([...])`. `jsonb_path_ops` băm cả đường dẫn và giá trị, mỗi vế `@>` là một lần tra một khoá,
không có ứng viên sai kiểu chuỗi con như trigram, index nhỏ hơn `jsonb_ops`
([PostgreSQL: GIN built-in operator classes](https://www.postgresql.org/docs/16/gin-builtin-opclasses.html),
[PostgreSQL: GIN](https://www.postgresql.org/docs/17/gin.html)). Cần vá hai chỗ nhỏ (mục "Bản vá đề xuất"). Trên cột
`jsonb`, phép ép `col::jsonb` là ép cùng kiểu nên planner vẫn khớp index trên cột; điều này là hiểu biết chung, phải
xác nhận bằng `EXPLAIN` trước khi chốt.

C. **`text[]` hay `int[]` với `&&`.** Một lần quét cho cả danh sách đơn vị
([Tiger Data: GIN cho mảng](https://www.tigerdata.com/learn/optimizing-array-queries-with-gin-indexes-in-postgresql)).
Phải thêm kiểu mảng, toán tử và phần dịch cho từng dialect vào `@nocobase/db`: bản vá lớn, giá nâng cấp cao. Không chọn.

D. **Bảng nối** `(loại, mã chứng từ, loại chủ thể, mã chủ thể)`. Index btree, ghi ít khi đổi chuỗi. Nhưng phạm vi không
được đi qua quan hệ, nên app phải tự áp phạm vi ngoài Policy, tức viết lại phần lõi của phân quyền. Rủi ro làm lệch
"cùng phạm vi" quá lớn. Không chọn.

E. **Giảm K bằng cách ghi cả tổ tiên vào `scopeUnits`.** Trưởng đơn vị gốc chỉ còn một vế. Nhưng mỗi lần chuyển một đơn
vị trong cây phải ghi lại danh sách của mọi chứng từ dưới nó, và giữa lúc chuyển với lúc ghi xong thì phạm vi sai. Không
chọn lúc này; xét lại nếu B vẫn vượt ở bậc 3.

### Chọn

**2a, bậc 1:** giữ A, không đổi gì. Trước khi lên bậc 2 phải chạy phép đo phạm vi của mục 9 với UUID, mã đơn vị thật,
K = 1, 40, 500 và tổ hợp Cá nhân hoặc tự động, ở 1 triệu chứng từ, ghi plan của từng trường hợp.

**2b, bậc 2 nếu có trường hợp nào vượt 50 ms p95 phần SQL, bắt buộc ở bậc 3 (ước lượng):** làm B.

- Migration theo mẫu bảng lớn của nhật ký (`database/main/migrations/202611211500_audit_v2.ts`, `transaction: false`):
  thêm năm cột `jsonb`, điền lại theo lô 1.000 dòng theo khoá chính từ cột chuỗi, dựng index, rồi một bản phát hành sau
  mới xoá cột chuỗi. Chạy lại được khi dừng giữa chừng.
- Code: `toTokens`, `fromTokens`, `token` (`server/documents/registry.ts:628-638`) và mọi chỗ ghi danh sách (chuỗi,
  duyệt, phân việc) chuyển sang mảng; phạm vi ở `access.ts` và `automaticScope` dùng `hasSome`.
- `.agents/rules/documents.md` đổi đoạn index phạm vi sang `USING gin (<cột> jsonb_path_ops)`.

### Vì sao chức năng không đổi

Hôm nay phạm vi là "chuỗi `|a|b|` chứa `|x|`"; danh sách luôn sắp, không trùng, và mã không thể chứa `|` (mã đơn vị chỉ
có chữ, số, `.`, `-`, `_`; mã người là UUID). Vì vậy "mảng chứa x" khớp đúng cùng tập dòng trên Postgres. Trên SQLite
và MySQL `LIKE` không phân biệt hoa thường, còn so JSON thì phân biệt; nhưng dịch vụ Tổ chức đã cấm hai mã chỉ khác
hoa thường (`UNIT_EXISTS`), nên tập dòng vẫn như cũ. Hai hunk vá chỉ thêm hai toán tử vào danh sách cho phép; phạm vi
cũ không đổi nghĩa. Phải rà mọi nơi plugin hay app tự đánh giá một scope trong bộ nhớ (ví dụ `check` của
`server/permissions/`) để chắc chúng đi qua Repository; chưa rà xong (Còn mở).

### Ngân sách, rủi ro, lùi lại

Phần SQL p95 dưới 50 ms cho trang 20 dòng ở mọi phạm vi, 1 triệu chứng từ (build-plan.md:31). Rủi ro: plan sai ở phạm
vi rộng vẫn còn với cả B; đo theo từng K và giữ cách đọc plan trong script. Lùi lại: giữ cột chuỗi tới khi cột mới đã
chạy ổn một bản phát hành, đổi phạm vi về `$includes` là xong.

## 3. Cây tổ chức

### Vấn đề

`OrganizationService.snapshot()` đọc một câu `SELECT version` mỗi request rồi chỉ nạp lại khi số đổi
(`server/organization/service.ts:236-248`). Nhưng `snapshotIn(connection)` (`:258-260`) luôn đọc cả cây qua transaction:
một câu phiên bản cộng năm bảng đơn vị, phó, thành viên, người nhận việc, người được chia (`:271-310`), không cache.
Nó chạy ở mỗi bước quy trình có thể làm ra việc (`server/assignment/service.ts:1007`), mỗi lần xoá chứng từ đang mở việc
(`:1172`), mỗi chứng từ tạo từ việc được giao (`:1266`), trong `filterActive` của chủ thể "đơn vị" khi kiểm gán có
transaction (`server/providers/organization.ts:117-121`) và trong mọi lần ghi tổ chức (`service.ts:495` trở đi). Bảng
thành viên lớn bằng cỡ số người: 100.000 người là ít nhất 100.000 dòng đọc lại ở mỗi bước như vậy. Mỗi tiến trình còn
giữ cả cây trong bộ nhớ, thành viên được giữ hai lần (theo đơn vị và theo người, `server/organization/tree.ts:106-111`).
Ước lượng 100.000 thành viên: vài chục MB mỗi tiến trình và vài trăm ms mỗi lần nạp. Chưa đo.

Lý do đọc qua transaction là đúng: trên SQLite chỉ có một kết nối, đọc qua kết nối gốc trong lúc transaction đang giữ nó
sẽ treo (`.agents/rules/organization.md`, "Reading the tree").

### Các cách làm

ltree lưu đường dẫn và có GiST cho "là tổ tiên", "là con cháu"
([PostgreSQL: ltree](https://postgresql.org/docs/current/ltree.html)); closure table lưu mọi cặp tổ tiên con cháu. Cả
hai giúp khi phải hỏi cây **trong SQL** (lọc theo cây con ngay trong câu truy vấn). App không hỏi như vậy: mọi luật cây
là hàm thuần trên bản chụp (`server/organization/tree.ts`), lọc "gồm cấp dưới" mở rộng trong bộ nhớ thành tối đa vài
trăm mã. Số đơn vị nhỏ (hàng trăm, ít khi tới vài nghìn); phần lớn là thành viên, không phải cây.

### Chọn

**3a, bậc 1.** Thêm `snapshotFor(tx)` cho các chỗ chỉ đọc: đọc phiên bản qua `tx`; nếu bằng phiên bản của bản đang giữ
trong bộ nhớ thì trả bản đó, không thì nạp qua `tx` như `snapshotIn` (không ghi vào cache, vì `tx` có thể chưa commit).
Dùng cho ba chỗ của assignment và `filterActive`. Các lần ghi tổ chức giữ `snapshotIn` (chúng cần thấy chính phần mình
vừa ghi trước khi phiên bản được tăng, và ghi tổ chức hiếm). Từ sáu câu còn một câu mỗi bước.

**3b, bậc 3 nếu đo vượt.** Đo nạp bản chụp ở 20.000 và 100.000 thành viên (mục 9). Nếu nạp quá 300 ms hay quá 100 MB
mỗi tiến trình: tách thành viên khỏi bản chụp. Phần cây (đơn vị, trưởng, phó, người nhận việc) vẫn nằm trong bộ nhớ;
`membershipsOf(user)` và `members(unit)` thành hàm bất đồng bộ đọc theo index (`ix_org_memberships_user`, khoá chính
`(unitId, userId)`), ghi nhớ trong request. Đây là đổi chữ ký ở khoảng 30 chỗ gọi (grep `.members`, `membershipsOf`
trong `server/`), nên chỉ làm khi số đo đòi. Không dùng ltree hay closure table; xét lại nếu số đơn vị vượt 10.000 hoặc
có báo cáo cần lọc theo cây trong SQL.

Phiên bản mỗi request: gom với các dấu khác vào một câu (mục 7); Redis báo đổi có thể bớt nốt câu đó (mục "Giao diện cần
từ mảng nhiều tiến trình").

### Vì sao chức năng không đổi

Mọi lần ghi tổ chức tăng `orgState.version` trong cùng transaction (`.agents/rules/organization.md`, "Writing"). Đọc
phiên bản qua `tx` thấy phiên bản đã commit mới nhất (hoặc của chính `tx`); trùng số nghĩa là cây đã commit ở số đó
chính là bản đang giữ. Hôm nay năm câu nạp cũng chạy lần lượt dưới READ COMMITTED, nên không chặt hơn cách mới.

### Rủi ro và lùi lại

Bản trong bộ nhớ được nạp ngoài transaction: nếu một lần ghi commit giữa câu phiên bản và các câu bảng, bản đó mang số
cũ với dữ liệu mới. Request kế tiếp thấy số mới và nạp lại, nên sai lệch chỉ kéo dài một request, như hôm nay. Lùi lại:
`snapshotFor` gọi thẳng `snapshotIn`.

### Đã làm (2026-11-23)

`OrganizationService.snapshotFor(tx)` trong `server/organization/service.ts`, dùng ở ba chỗ của
`server/assignment/service.ts` (bước quy trình làm ra việc, xoá chứng từ đang mở việc, chứng từ tạo từ việc) và
`filterActive` của chủ thể "đơn vị" trong `server/providers/organization.ts`. Các lần ghi tổ chức và `unitDeletions`
có transaction giữ `snapshotIn`. Đếm bằng sự kiện `query` của knex trong `tests/server/organization.test.ts` (ca
"perf 3a"): `snapshotIn(tx)` 6 câu, `snapshotFor(tx)` 1 câu khi cây không đổi; sau một lần ghi tổ chức đã commit thì
6 câu, thấy dữ liệu mới và không ghi vào cache; transaction tự tăng phiên bản thì thấy chính dòng mình ghi. Chạy trên
SQLite và Postgres.

## 4. Chỉ mục người

### Vấn đề

`server/users/directory.ts` giữ mọi người (id, tên, tên đăng nhập, email, trạng thái, chuỗi đã bỏ dấu) trong bộ nhớ mỗi
tiến trình, và mỗi request có dùng chạy một câu "dấu" gồm `count(*)`, hai `count` và ba `max` trên cả bảng `user`
(`:57-87`, `:116-131`). Câu này quét cả bảng mỗi lần. Tìm là lọc trong bộ nhớ rồi sắp bằng collator tiếng Việt
(`:136-157`); ô chọn không có chữ tìm còn sắp cả danh sách mỗi lần (`:158-178`). Đo ở 10.000 người trên Postgres: nạp
và tìm 130 ms, tìm lại 11 ms, `GET /erp/users?q=` 152 ms, nạp lại 160 ms (build-decisions.md:1610-1624). Theo tỉ lệ,
100.000 người là khoảng 1,3 s mỗi lần nạp lại và cỡ 100 ms giữ event loop mỗi lần tìm. Ước lượng, chưa đo.

### Các cách làm

Postgres tự tìm không dấu: `unaccent` bỏ dấu theo tệp luật, nhưng hàm được đánh dấu STABLE nên không dựng index trực
tiếp được; cách thường làm là bọc trong một hàm SQL IMMUTABLE gọi `unaccent` với từ điển ghi rõ schema, rồi dựng GIN
`gin_trgm_ops` trên biểu thức ([PostgreSQL: unaccent](https://www.postgresql.org/docs/18/unaccent.html),
[Neon: unaccent](https://neon.com/docs/extensions/unaccent),
[pgsql-hackers về vì sao unaccent là STABLE](https://www.postgresql.org/message-id/20120826134701.GM10814%40momjian.us)).
Hàm bọc là lời hứa của người viết: đổi tệp luật thì phải dựng lại index. Thứ tự theo tên dùng collation ICU
`vi-x-icu`; bản ICU của Postgres và của Node có thể khác nhau, và nâng ICU cần dựng lại index có collation đó
([PostgreSQL wiki: Collations](https://wiki.postgresql.org/wiki/Collations)).

### Chọn

**Dấu đổi, bậc 1.** Thay câu dấu quét cả bảng bằng một bộ đếm: bảng app `erpCacheStamps(key, version)` và trigger trên
bảng `user` tăng `version` của khoá `users` sau mỗi INSERT, UPDATE, DELETE. Câu dấu thành đọc một dòng theo khoá chính,
gom chung với các dấu khác (mục 7). Trigger viết riêng cho Postgres và SQLite trong migration; MySQL đo lại khi dùng.

**Tìm, bậc 2 (từ khoảng 30.000 người, theo tỉ lệ của số đo 10.000).** Trên Postgres:

- Migration tạo `erp_search_norm(text)`: `translate(lower(unaccent('<schema>.unaccent', $1)), 'đ', 'd')` cộng thay `|`
  và chuỗi khoảng trắng như `normalizeSearch`, khai báo IMMUTABLE; tạo GIN `gin_trgm_ops` trên
  `erp_search_norm(name || ' ' || coalesce(username, '') || ' ' || email)` của bảng `user`.
- `match()` đọc id khớp bằng mỗi từ một điều kiện `LIKE '%từ%'` trên biểu thức đó, kèm trạng thái và loại người; sắp
  theo `name COLLATE "vi-x-icu", id`, phân trang trong SQL; ô chọn không chữ tìm cũng sắp và phân trang trong SQL.
- SQLite giữ chỉ mục trong bộ nhớ như hôm nay.

### Vì sao chức năng không đổi

Hai điều phải chứng minh bằng test trước khi bật, không giả định: hàm SQL cho đúng chuỗi như `normalizeSearch`
(`server/documents/search.ts`) trên một bộ tên có đủ mọi chữ cái tiếng Việt hoa và thường cùng vài tên nước ngoài; và
thứ tự `vi-x-icu` trùng `collator` của Node (`server/users/sorted-list.ts`) trên cùng bộ đó. Nếu thứ tự lệch, giữ phần
sắp ở Node cho tập khớp tới 2.000 người và chỉ dùng SQL để lọc (Còn mở). Index nằm trên bảng của plugin Authentication;
các cột `name`, `username`, `email`, `kind`, `disabledAt`, `deletedAt` đã nằm trong danh sách "phải canh khi nâng cấp
plugin" của `directory.ts`, và test `tests/server/users-sorting.test.ts` hỏng khi chúng đổi.

### Rủi ro và lùi lại

Plugin nâng cấp mà dựng lại bảng `user` thì mất index và trigger; test canh phát hiện. Lùi lại: `match()` quay về chỉ
mục trong bộ nhớ, migration `down` xoá index, hàm và trigger.

### Đã làm (2026-11-23): dấu đổi

Migration `database/main/migrations/202611231200_create_cache_stamps.ts` tạo `erpCacheStamps(key, version)` và dòng
`users`. Chỉ các cột chỉ mục dùng mới làm tăng số (`id`, `name`, `username`, `email`, `kind`, `disabled_at`,
`deleted_at`), nên đăng nhập hay sửa mô tả không làm nạp lại. Dialect khác chỉ có bảng, không dòng:
`UserDirectory.stampOf` (`server/users/directory.ts`) thấy thiếu dòng thì dùng câu tổng hợp cũ. App không có bảng `user`
thì migration chỉ tạo bảng. `down` xoá trigger, hàm và bảng.

Postgres, làm lại sau review cùng ngày (migration chưa chạy ở môi trường thật nên sửa thẳng). Bản đầu dùng một trigger
cấp câu lệnh `AFTER INSERT OR UPDATE OF <cột> OR DELETE OR TRUNCATE` cập nhật dòng đếm ngay trong câu ghi. Review chỉ ra
hai rủi ro, cả hai đã dựng lại được trên Postgres 17:

- `UPDATE OF <cột>` ghi phụ thuộc vào từng cột: `ALTER COLUMN name TYPE` báo "cannot alter type of a column used in a
  trigger definition", `DROP COLUMN` bị chặn. Migration sau này của plugin Authentication sẽ hỏng.
- Dòng đếm bị khoá từ lần ghi người đầu tiên tới hết transaction. Hai transaction sửa người theo thứ tự ngược nhau
  (T1 sửa A, T2 sửa B, T1 sửa B) báo "deadlock detected", vì T2 chờ dòng đếm T1 đang giữ còn T1 chờ dòng B của T2.

Review gợi ý dùng SEQUENCE. Không chọn vì `nextval` không theo transaction: thử với một transaction sửa tên rồi chờ 3
giây, phiên khác thấy dấu đã là 2 trong khi tên vẫn là bản cũ. Một request đọc đúng lúc đó sẽ nạp bản cũ và giữ nó dưới
dấu mới; sau commit dấu không đổi nữa nên bản cũ ở lại tới lần đổi sau. Cách đã làm:

- Trigger ràng buộc cấp dòng `DEFERRABLE INITIALLY DEFERRED`, nên hàm chạy lúc COMMIT. Dòng đếm chỉ bị khoá trong lúc
  commit, nên không còn hàng chờ sau một transaction dài. Kịch bản deadlock ở trên chạy xong cả hai: T1 chờ T2 commit
  rồi đi tiếp. Số mới vẫn hiện ra đúng lúc dữ liệu mới hiện ra.
- Hàm so các cột cần theo dõi bằng `to_jsonb(OLD) -> 'cột'` với `to_jsonb(NEW) -> 'cột'` và không khai báo cột nào, nên
  không có phụ thuộc. Cột bị xoá thì vắng ở cả hai phía.
- Mỗi transaction chỉ tăng một lần, đánh dấu bằng setting cục bộ `erp.users_stamped`. Thêm 100 người trong một câu chỉ
  tăng 1.
- Một trigger cấp câu lệnh riêng cho TRUNCATE, vì trigger cấp dòng không thấy nó.
- Hàm nằm trong schema của bảng `erp_cache_stamps` và gọi bảng đó kèm schema. Trigger gọi hàm kèm schema. Hàm ghim
  `search_path = pg_catalog, pg_temp`, nên một phiên có search path khác (schema test riêng, migration của plugin) vẫn
  tăng đúng dòng đếm. Schema của bảng `user` và của bảng đếm được tra riêng, không giả định là một.

SQLite giữ ba trigger cấp dòng có `UPDATE OF`: chỉ có một người ghi nên không có chờ hay deadlock. Khi SQLite dựng lại
bảng để đổi cột thì trigger mất, không báo lỗi; `tests/server/user-search.test.ts` bắt chuyện đó.

Số đo (`tests/server/request-query-counts.test.ts`, `tests/server/user-search.test.ts`, 10.000 người):

| Đo                               | Trước SQLite | Trước Postgres | Sau SQLite | Sau Postgres |
| -------------------------------- | ------------ | -------------- | ---------- | ------------ |
| Câu SQL của `GET /erp/users?q=`  | 10           | 10             | 10         | 10           |
| Trong đó câu quét cả bảng `user` | 1            | 1              | 0          | 0            |
| Thời gian câu dấu                | 6,82 ms      | 6,23 ms        | 0,35 ms    | 0,59 ms      |

Số câu không đổi vì câu dấu vẫn là một câu, chỉ thành đọc theo khoá chính; câu này chưa gom với các dấu khác (đó là
phần gom dấu của mục 7, bậc 2). `tests/database/cache-stamps-migration.test.ts` chạy migration thật trên SQLite và
Postgres: số tăng khi thêm, đổi tên, khoá, xoá mềm, xoá; không tăng khi chỉ đổi `updated_at` hay mô tả, và khi
transaction rollback; sau `down` mọi thao tác trên `user` vẫn chạy. Riêng Postgres: hai lần sửa trong một transaction
tăng một lần và chỉ hiện ra sau commit; kịch bản sửa ngược thứ tự chạy xong không deadlock; đổi kiểu `name`, xoá
`username` rồi sửa người vẫn tăng; TRUNCATE tăng. Bỏ `DEFERRABLE INITIALLY DEFERRED` thì test hỏng.

## 5. Xuất Excel đọc theo con trỏ

### Vấn đề

Xuất "toàn bộ kết quả" đọc mọi mã khớp, theo thứ tự danh sách, vào bộ nhớ trong một câu (`idsOnly`,
`server/documents/service.ts:986-1023`; gọi ở `server/excel/service.ts:1244-1252`), rồi đọc bản ghi theo lô 200 mã
(`:1204-1224`). 100.000 dòng: event loop bị giữ lâu nhất 0,28 s, phần giữ lâu nhất còn lại (build-decisions.md:2211,
2281). 1 triệu dòng chưa đo; ước lượng vài trăm MB cho mảng mã và các đối tượng dòng tạm, và cỡ 3 s giữ event loop.

### Các cách làm

Con trỏ phía server của Postgres trả dòng theo lô (node-postgres `pg-cursor`, `pg-query-stream`)
([node-postgres: Cursor](https://node-postgres.com/apis/cursor)). Repository của `@nocobase/db` đã có đường stream:
`for await` trên `findMany` chạy `executeStream` (`node_modules/@nocobase/db/dist/src/repository/query.js:21-27`,
`repository.js:66`), dựa trên `knex.stream` (`knex-execution-adapter.js:62-150`), và gói `pg-query-stream` 4.17.1 đã
nằm trong cây phụ thuộc của knex. Keyset theo trang (mục 1b) cũng làm được, nhưng đổi ngữ nghĩa với dòng bị sửa trong
lúc xuất (dòng đổi giá trị cột sắp có thể bị bỏ sót hay lặp).

### Chọn

**Bậc 2.** Trên Postgres, `idsOnly` thành một async iterator: câu đọc mã giữ nguyên (cùng policy, bộ lọc, thứ tự sắp)
nhưng được tiêu thụ bằng `for await`; Excel gom 200 mã thì gọi `byIds` như hôm nay, ghi xong mới đọc tiếp, nên stream tự
dừng chờ (backpressure). Bộ nhớ không tăng theo số dòng. Trên SQLite giữ cách cũ: chỉ có một kết nối, stream giữ nó
trong lúc `byIds` cần nó sẽ treo. Tìm có xếp hạng vẫn đọc theo offset như hôm nay (`excel/service.ts:1233-1243`); khi có
1b thì đổi sang con trỏ của danh sách.

### Vì sao chức năng không đổi

Tập mã và thứ tự vẫn lấy từ đúng một câu như hôm nay, bản ghi vẫn đọc lại theo lô qua `list(..., { scan: true })` với
cùng phạm vi, nhóm thông tin và `refs`. Kết quả từng ô giống hệt.

### Rủi ro, ngân sách, lùi lại

Câu stream giữ một kết nối của pool và một snapshot suốt lúc xuất (1 triệu dòng khoảng 160 s theo tốc độ 100.000 dòng
16,3 s), làm autovacuum không dọn được dòng chết mới hơn snapshot đó. Chấp nhận được ở bậc 2 với Excel concurrency 1 mỗi
tiến trình; ở bậc 3 phải đặt trần thời gian hay chuyển sang keyset với sự đồng ý của chủ dự án (Còn mở). Ngân sách: bộ
nhớ giữ thêm dưới 100 MB và event loop không bị giữ quá 100 ms khi xuất 1 triệu dòng, đo bằng
`tests/server/excel-performance.test.ts` mở rộng lên 1 triệu trên container của mục 9. Lùi lại: một cờ quay về `idsOnly`
dạng mảng.

## 6. Tìm theo từ ngắn, từ hiếm, và nhật ký

### Vấn đề

`searchText` có GIN trigram; tìm một từ 1 ms, nhưng từ dưới 3 ký tự mà hiếm thì 42 ms ở 100.000 chứng từ và tăng theo
số bản ghi (build-decisions.md:930-933). Lý do có trong tài liệu pg_trgm: mẫu không tách được trigram nào thì quét toàn
index ([pg_trgm](https://www.postgresql.org/docs/current/pgtrgm.html)); `LIKE '%ab%'` không đủ ba ký tự liền nhau đã
biết. Từ phổ biến vẫn nhanh vì trang đầy sớm. Theo tỉ lệ tuyến tính, 1 triệu chứng từ một loại là khoảng 420 ms, 10
triệu khoảng 4 s (ước lượng). Phần "đúng số" không bị: `|12|%` có biên từ ở cả hai đầu nên pg_trgm tách được trigram có
đệm.

Nhật ký 1 triệu dòng: từ hiếm 50 ms cộng đếm 55 ms, đã chạy song song (build-decisions.md:1026-1031). Từ hiếm chậm hơn
từ phổ biến (17 ms) là dấu hiệu planner quét index thời gian rồi lọc từng dòng, đúng kiểu lỗi ORDER BY LIMIT ở mục 2;
chưa có plan để khẳng định.

### Các cách làm

`pg_bigm` dựng index bigram, tìm được chuỗi 2 ký tự bằng index, có trên Amazon RDS và Aurora
([AWS: RDS hỗ trợ pg_bigm](https://aws.amazon.com/about-aws/whats-new/2021/04/amazon-rds-for-postgresql-supports-pg-bigm-extension-for-faster-full-text-search),
[AWS: danh sách extension của RDS](https://docs.aws.amazon.com/AmazonRDS/latest/PostgreSQLReleaseNotes/postgresql-extensions.html));
không nằm trong contrib, máy tự cài phải tự build. Hành vi với chuỗi 1 ký tự chưa kiểm. Tìm theo đầu từ bằng `tsvector`
nhanh nhưng đổi nghĩa "chứa" thành "bắt đầu bằng", nên không dùng. Giới hạn ở giao diện (chỉ gửi khi có từ từ 3 ký tự
hoặc khi nhấn Enter) đã được đề xuất ở 6h (build-decisions.md:930-935) nhưng chưa áp vì lúc đó còn trong ngân sách.

### Chọn

**Nhật ký, bậc 1:** áp 1a cho `GET /api/audit/events` (đếm chỉ khi xin), nên từ hiếm ở các trang sau chỉ còn câu trang.
Thêm `EXPLAIN (ANALYZE, BUFFERS)` cho trường hợp từ hiếm vào `scripts/bench/audit-v2.mjs`. Nếu plan là quét index thời
gian rồi lọc: thêm bước dò, đọc tối đa 5.001 mã khớp bằng GIN; ít hơn 5.001 thì đọc trang theo các mã đó đã sắp, nhiều
hơn thì đi index thời gian như cũ. Cùng tập dòng, cùng thứ tự, chỉ khác đường đọc. Nhật ký 10 triệu dòng cần đo riêng.

**Danh sách chứng từ:** bậc 1 không đổi (42 ms). Bậc 2: đo S4 ở mục 9; nếu từ ngắn hiếm vượt 50 ms phần SQL ở loại lớn
nhất thì giao diện chờ Enter khi mọi từ đều dưới 3 ký tự (kết quả không đổi, chỉ đổi lúc gửi; cần chủ dự án duyệt vì là
đổi thao tác). Bậc 3: nếu nơi chạy có `pg_bigm`, thêm GIN bigram trên `search_text` cho loại trên 1 triệu bản ghi, giữ
GIN trigram; Postgres vẫn kiểm lại `LIKE` nên kết quả giữ nguyên.

### Rủi ro và lùi lại

Bước dò của nhật ký thêm một câu ở trường hợp xấu; chỉ bật khi plan chứng minh cần. `pg_bigm` là phụ thuộc ngoài, chỉ
bật theo từng nơi chạy; thiếu extension thì migration bỏ qua phần đó và danh sách vẫn đúng, chỉ chậm như hôm nay.

### Đã làm (2026-11-23): nhật ký chỉ đếm khi được hỏi

`AuditService.list` (`server/audit/service.ts`) đếm chỉ khi `count: true`; mặc định tắt, nên tab hoạt động của trang
bản ghi, vết phân quyền và xuất nhật ký không đếm nữa. `GET /api/audit/events` nhận `count=true|false`; không truyền
thì chỉ đếm khi không có `cursor`. `count` không nằm trong dấu vân tay của con trỏ. Trang Nhật ký
(`client/pages/settings/audit/events.tsx`) giữ tổng của trang đầu khi lật trang bằng `useKeptCount`, xin `count=true`
khi link mở thẳng một trang sau hoặc khi một trang cho thấy tổng giữ lại đã cũ, và `count=false` cho trang cuối khi đã biết tổng. Số câu: trang 1 vẫn 6, trang 2 từ 6
xuống 5 trên cả SQLite và Postgres. Phần soi plan từ hiếm (`EXPLAIN` trong `scripts/bench/audit-v2.mjs`) chưa làm.

## 7. Kiểm quyền mỗi request

### Đếm từ code

Mỗi request có kiểm quyền tạo một ngữ cảnh theo người (`authz.middleware()`); trong ngữ cảnh đó các câu sau chạy lần
lượt, mỗi câu một lần:

1. `findAssignments`: các Permission Set gán cho mọi chủ thể của người gọi (người, `authenticated`, đơn vị kèm tổ tiên,
   trưởng, phó), một câu OR theo index `(subjectType, subjectId)`
   (`node_modules/@nocobase/app-plugin-authorization/dist/server/stores/permission-sets.js:24-43`).
2. `getMany`: đọc các set đó cùng cột `grants` (JSON), rồi parse JSON mỗi request (`permission-sets.js:54-63`;
   gọi ở `node_modules/@nocobase/authorization/dist/plugins/permission-sets/plugin.js:162-178` và `:420-437`).
3. Luật giới hạn: `store.list()` một lần mỗi ngữ cảnh (`node_modules/@nocobase/authorization/dist/plugins/internal/rules.js:64-69`),
   một câu khi chưa có luật nào, hai câu khi có (`node_modules/@nocobase/app-plugin-authz-restriction-rules/dist/server/stores/restriction-rules.js:84-100`).
   Plugin đang đăng ký (`server/plugins.ts:44`) dù chưa dùng.
4. Phiên bản cây tổ chức để tính chủ thể "đơn vị" (`server/providers/organization.ts:106-115`, mục 3).

Cộng phiên đăng nhập (0 câu khi trúng bộ nhớ, 1 khi trượt) và dấu chỉ mục người khi request dùng nó: 4 tới 6 câu mỗi
request trước khi chạm tới việc của request. Danh sách chứng từ "khoảng 7 câu khi nóng" (build-decisions.md:896) vì vậy
phần lớn là phần chung này. Thời gian chưa đo; trên cùng máy mỗi câu theo khoá cỡ 0,1–0,3 ms cộng chờ pool. Ở bậc 3 với
Postgres ở máy riêng (thêm độ trễ mạng mỗi câu) và 1.000 người, phần này là hàng nghìn câu mỗi giây chỉ để kiểm quyền
(ước lượng theo số request mỗi người, chưa đo).

### Chọn

**Gom dấu, bậc 2.** Bảng `erpCacheStamps(key, version)` của mục 4 giữ thêm khoá `authz` (trigger trên
`authorizationPermissionSets`, `authorizationPermissionSetAssignments` và hai bảng luật giới hạn) và `users`. Mỗi request
đọc một câu gồm `orgState.version` và các dòng của `erpCacheStamps`, ghi nhớ trong request; tổ chức, chỉ mục người và
cache quyền đều so với kết quả câu đó. Từ bốn tới sáu câu xuống còn một câu dấu cộng các câu thật sự cần khi dấu đổi.

**Cache Permission Set, bậc 3 hoặc khi `pg_stat_statements` cho thấy hai câu trên đứng đầu.** Một `CachedPermissionSetStore`
bọc store của plugin: `findAssignments` nhớ theo khoá là danh sách chủ thể đã sắp, `getMany` nhớ theo khoá set; mỗi mục
mang dấu `authz` lúc đọc và bị bỏ khi dấu đổi; giới hạn LRU 5.000 mục. Store đi trong transaction (`withTransaction`)
không dùng cache, để lần đọc sau khi ghi trong cùng transaction vẫn thấy dữ liệu mới. Ghi, `transaction`, `list`, `get`
đi thẳng xuống store gốc. Luật giới hạn dùng cùng cách qua `options.store` mà plugin đã nhận
(`node_modules/@nocobase/app-plugin-authz-restriction-rules/dist/server/authorization.js:12`); chưa kiểm app có truyền
được option đó qua đăng ký plugin không. Permission Set thì store được tạo cứng
(`node_modules/@nocobase/app-plugin-authorization/dist/server/authorization.js:23`), nên cần một hunk vá (mục "Bản vá đề
xuất").

### Vì sao chức năng không đổi

Dấu do trigger trong database giữ, tăng trong cùng transaction với lần ghi quyền, nên request đọc dấu sau khi lần ghi
commit sẽ thấy dấu mới và đọc lại, đúng như hôm nay đọc thẳng. Không dùng TTL cho quyền, vì TTL làm việc thu hồi quyền
có hiệu lực trễ. Redis báo đổi chỉ là tăng tốc, không thay câu dấu (pub/sub có thể mất tin; xem mục dưới).

### Rủi ro và lùi lại

Trigger nằm trên bảng của plugin; plugin dựng lại bảng thì mất trigger và cache có thể cũ. Chặn bằng test khởi động kiểm
trigger tồn tại, và lúc khởi động app tự kiểm, thiếu thì tắt cache. Lùi lại: tắt cache bằng cấu hình, store gốc chạy như
cũ.

## 8. Bản vá `@nocobase/db`

### Hiện trạng

`patches/@nocobase__db@1.0.0-beta.29.patch` (378 dòng) sửa ba file `dist/src`; phần lớn là lớp
`SharedCollectionResolutions` mới viết chèn vào `collection/registry/registry.js` (hunk đầu thêm 41 dòng, hunk thứ sáu
thêm 77 dòng), cộng các điểm móc trong `database/internal/knex/connection.js` và
`metadata/internal/database-document-store.js`. Khoá trong `pnpm-workspace.yaml:68` là bản chính xác, nên `pnpm install`
dừng khi bản vá không áp được ([.agents/rules/database.md](../../.agents/rules/database.md), "Upgrading"). Giá mỗi lần
nâng cấp: áp lại tay từng hunk có dấu `PATCH`, chạy test trên SQLite và Postgres, rồi test hiệu năng Excel.

### Các cách làm

pnpm nhận khoá theo bản chính xác, theo dải bản, hoặc chỉ tên gói; bản vá chỉ có tên gói mà áp hỏng thì bị **bỏ qua im
lặng** trừ khi đặt `ignorePatchFailures: false` ([pnpm: patch](https://pnpm.io/cli/patch),
[pnpm 10.7.0](https://newreleases.io/project/npm/pnpm/release/10.7.0)). Với bản vá sửa hành vi transaction, im lặng là
nguy hiểm nhất. Cách bền nhất là upstream nhận bản sửa; chủ dự án quyết không gửi issue (2026-11-23).

### Chọn (bậc 1, vì giá trả ở mọi lần nâng cấp)

1. Giữ khoá theo bản chính xác.
2. Tổ chức lại bản vá: lớp `SharedCollectionResolutions` và các hàm phụ nằm trong một **file mới** do bản vá thêm vào
   (`dist/src/collection/registry/shared-resolutions.js`). File mới luôn áp được; hunk trên file cũ chỉ còn các điểm móc
   một vài dòng, nên khi upstream đổi file, phần phải gỡ tay nhỏ hơn nhiều. Nội dung và hành vi không đổi; test
   `tests/database/collection-cache-patch.test.ts` giữ nguyên.
3. Script kiểm khi nâng cấp `scripts/check-db-patch.mjs` (thiết kế): cài bản mới vào thư mục tạm, chạy `git apply --check`
   bản vá trên `dist` của nó, tìm dấu hiệu upstream đã tự chia sẻ cache (bước 1 của quy tắc nâng cấp), in danh sách hunk
   hỏng kèm dòng lân cận.
4. Hai hunk vá phạm vi của mục 2b (nếu làm) đi vào cùng file bản vá, ghi dấu `PATCH` riêng.
5. Gửi issue lên upstream theo bản nháp. Đây là việc đưa ra ngoài, cần chủ dự án đồng ý (Còn mở).

### Đã làm (2026-11-23)

Bước 1 đến 3. Bước 5 bỏ: chủ dự án quyết không gửi issue, bản vá ở lại trong app; bản nháp đã gỡ khỏi
`.agents/rules/database.md`. Bước 4 chưa có việc vì 2b chưa làm.

| File trong bản vá                                 | Trước                 | Sau                   |
| ------------------------------------------------- | --------------------- | --------------------- |
| `collection/registry/shared-resolutions.js` (mới) | không có              | 1 hunk, thêm 218 dòng |
| `collection/registry/registry.js`                 | 7 hunk, thêm 161 dòng | 8 hunk, thêm 24 dòng  |
| `database/internal/knex/connection.js`            | 7 hunk, thêm 44 dòng  | 7 hunk, thêm 20 dòng  |
| `metadata/internal/database-document-store.js`    | 3 hunk, thêm 11 dòng  | 3 hunk, giữ nguyên    |

Phần phải gỡ tay khi upstream đổi file cũ giảm từ 216 xuống 55 dòng thêm. Hành vi không đổi:
`tests/database/collection-cache-patch.test.ts` 16/16 trên SQLite và Postgres (vô hiệu `clear()` thì 6 ca hỏng),
`tests/server/excel-performance.test.ts` 2/2 trên Postgres. `scripts/check-db-patch.mjs <bản>` lấy gói gốc của bản đó qua
`pnpm patch --edit-dir` vào thư mục tạm, kiểm từng hunk bằng `git apply --check`, in hunk hỏng kèm dòng lân cận và in
cách bản mới dựng `CollectionRegistry` cho transaction; có hunk hỏng thì thoát mã 1. Chạy với 1.0.0-beta.29: mọi hunk
áp được.

## 9. Bộ phép đo HTTP đầu cuối

Chưa có số HTTP đầu cuối của danh sách và lưu chứng từ trên Postgres (architecture.md mục 5). Mục này thiết kế bộ đo;
**không chạy** trong đợt này.

### Dữ liệu sinh

Cần một loại chứng từ thật để gọi route; app chưa có. Bộ đo dùng bốn loại giả theo mẫu `tests/server/documents-fixture.ts`
(chuỗi BA → BB → BC → BD, một bảng dòng, hai trường tìm được, một nhóm thông tin), đăng ký bởi một provider chỉ nạp khi
`ERP2_BENCH=1` (việc làm sau, cần "làm đi" vì là code).

Sinh bằng SQL `generate_series` cho nhanh, theo hai cỡ: 100.000 và 1 triệu chứng từ (10 triệu chỉ chạy trên máy đích).

- Tổ chức: một gốc, 10 khối, 100 phòng, 400 tổ (511 đơn vị); 2.000 người (cỡ 100.000) hoặc 20.000 người (cỡ 1 triệu),
  mã người là UUID, mã đơn vị dạng `kt-hn-03`; mỗi người một đơn vị chính, 10% thêm một đơn vị phụ; mỗi đơn vị một trưởng,
  khối có phó.
- Vai trò: bốn Permission Set trên bốn loại, phạm vi Cá nhân 60% người, Cùng đơn vị 30% (K = 1–5), trưởng khối 8%
  (K ≈ 51), trưởng gốc và Tất cả 2% (K = 511).
- Chứng từ: chuỗi sâu 4, ngày tạo trải ba năm, trạng thái theo tỉ lệ thật (nháp 10%, chờ duyệt 10%, đã duyệt 70%, huỷ
  10%), `searchText` ghép từ danh sách tên công ty tiếng Việt và số chứng từ; 5% có người duyệt, 3% có đơn vị điều phối;
  `docRegistry`, `docLinks`, `docChainClosure` và năm danh sách phạm vi tính theo đúng luật chuỗi bằng câu SQL theo
  tập. Mỗi chứng từ hai dòng hàng.
- Mỗi người ảo một API key tạo qua dịch vụ của plugin API Keys trong script sinh (gọi API bằng `x-api-key`).
- Sinh xong `pg_dump -Fc` vào `storage/bench/seed-<cỡ>.dump` để lần sau khôi phục thay vì sinh lại.

### Máy và cách chạy

Container Postgres 17 riêng, không đụng `erp2-spike-pg` hay database dev:
`docker run --rm -d --name erp2-bench-pg --cpus=2 --memory=3g -p 127.0.0.1:55433:5432 postgres:17 -c shared_buffers=768MB -c shared_preload_libraries=pg_stat_statements`.
Máy dev 8 GB chỉ chạy cỡ 100.000 và phép đo vi mô của cỡ 1 triệu (từng câu SQL); số chỉ để so tương đối. Cỡ 1 triệu với
300 người ảo và cỡ 10 triệu chạy trên máy đúng bậc ở bảng của perf-program.md.

Mọi bước nặng chạy tuần tự dưới khoá chung: `flock /tmp/erp2-heavy.lock scripts/bench/http/run.sh --size 100k`. Script:
kiểm RAM trống tối thiểu 3 GB, không đủ thì dừng; dựng container; chạy migration của app vào database bench; khôi phục
hoặc sinh dữ liệu; `ANALYZE`; khởi động app bản build (`pnpm build` chỉ khi bản build cũ hơn code, rồi `pnpm start` một
tiến trình, `NODE_ENV=production`, cấu hình trỏ vào container); làm nóng 60 giây; chạy kịch bản; thu số; dừng app; xoá
container. Kết quả ghi `storage/bench/results/<ngày>-<cỡ>.json` cùng commit, cấu hình máy và bản Postgres.

Công cụ tải: k6 chạy bằng container `grafana/k6` mạng host, không thêm phụ thuộc vào app. Phía server thu
`pg_stat_statements` (top 20 theo tổng thời gian, số câu mỗi request), plan của từng câu danh sách bằng
`auto_explain` ngưỡng 20 ms, độ trễ event loop từ số đo SDK sẵn có (build-decisions.md:60), CPU và bộ nhớ bằng
`docker stats` và `pidstat`.

### Kịch bản

| Mã  | Làm gì                                                                                                     | Người ảo                    |
| --- | ---------------------------------------------------------------------------------------------------------- | --------------------------- |
| S1  | Trang đầu danh sách, thứ tự mặc định, theo phân bố phạm vi ở trên                                          | 10, 50, 300                 |
| S2  | Lật 10 trang liên tiếp; so offset trang 50 với con trỏ trang 50 (khi có 1b)                                | 10                          |
| S3  | Lọc trạng thái `in` cộng người phụ trách `@me`; lọc dòng hàng                                              | 50                          |
| S4  | Tìm từ phổ biến, từ hiếm, từ 2 ký tự hiếm, hai từ                                                          | 50                          |
| S5  | Tạo nháp (POST) rồi sửa (PATCH); tạo từ chứng từ nguồn                                                     | 10, 50                      |
| S6  | Trộn như thật: 70% danh sách, 15% mở bản ghi, 10% tìm, 5% lưu; nghĩ 3–5 giây giữa hai thao tác             | 50, 300 (1.000 ở máy bậc 3) |
| S7  | Vi mô: nạp bản chụp tổ chức ở 20.000 và 100.000 thành viên; chỉ mục người 100.000; xuất Excel 1 triệu dòng | 1                           |

Đạt khi: p95 phía server dưới 300 ms ở số người của bậc, phần SQL của danh sách p95 dưới 50 ms, event loop không bị giữ
quá 100 ms, lỗi bằng 0 (ngân sách chung của perf-program.md). S5 ghi thêm p99 để thấy lần dọn pending list của GIN.

## 10. Ba báo cáo kế toán trên PostgreSQL 17 (2026-12-04)

Ba test ngưỡng (`accounting-budget-performance`, `accounting-reports-b16-performance`) đỏ khi chạy cả bộ trên PostgreSQL lúc máy tải nặng. Đo lại trên PostgreSQL 17 tạm, máy rảnh (tải 1,2, không phiên vitest khác), mỗi test 5 lần.

| Báo cáo (ngưỡng) | Trước (máy rảnh) | Sau, 5 lần PostgreSQL | SQLite |
| --- | --- | --- | --- |
| Sổ nhật ký, 60.000 dòng (p95 < 300 ms) | p50 414, p95 441 | p50 102 đến 124, p95 133 đến 149 | xanh |
| Tờ khai GTGT, 20.000 hoá đơn (p95 < 400 ms) | p50 352, p95 470 | p50 243 đến 263, p95 287 đến 320 | xanh |
| Ngân sách, 1 triệu dòng (chênh < 100 ms) | p50 chênh 75, p95 chênh 97 đến 105, 3 trong 5 lần vượt | p50 chênh 50 đến 55, p95 chênh 33 đến 91, 5 trong 5 lần đạt | xanh |

Sổ nhật ký: ba truy vấn đọc cả tháng (hash aggregate 181 ms, SUM 91 ms, đếm chứng từ 141 ms) chạy lần lượt, trang khoá chỉ cần 101 khoá nhưng nhóm cả 60.000 dòng. Sửa: chỉ mục từng phần `gle_day_book (posting_date, voucher_type, voucher_no) WHERE is_cancelled = false` (migration 202612040100, có `down`), `orderBy` ghi tên bảng để chỉ mục cho đúng thứ tự (trang khoá còn 0,5 ms), và hai câu chân trang chạy song song với trang khoá. Thử gộp chân trang bằng hàm cửa sổ hoặc một truy vấn nhóm: PostgreSQL chuyển sang sort ra đĩa (500 ms), đã bỏ.

Tờ khai GTGT: câu tiền thuế không khấu trừ (65 ms) chờ hai câu kia xong mới chạy; nay chạy cùng. Đếm số hoá đơn mỗi nhóm bằng `COUNT(DISTINCT h.id)` thay vì nhóm hai tầng (bớt một lần sort 20.000 dòng). Kết quả giống nhau (test b16 trên cả hai loại CSDL).

Ngân sách: truy vấn chính (tổng thực chi của một tài khoản và trung tâm chi phí, 50.000 dòng) đã đi `Index Only Scan` 22 đến 33 ms, không đổi. Phần thừa là chuyển tên cột của 301 dòng ngân sách (khoảng 80 cột) từ snake_case sang camelCase bằng regex hàng chục nghìn lần; nay nhớ kết quả theo tên cột (`camelOf`).

Phép đo trước đây trên máy tải nặng (125 đến 145 ms, 500 ms, 395 đến 431 ms) cao hơn cả số máy rảnh; ngưỡng không đổi.

## Bản vá đề xuất

Chỉ làm khi số đo đòi (2b, 7) hoặc khi chủ dự án nói "làm đi" (8).

- **`@nocobase/db` 1.0.0-beta.29**, `dist/src/repository/policy/normalize.js:98-103`: cho phép `$jsonHas` và
  `$jsonHasSome` trong scope, vẫn từ chối các toán tử JSON khác. Một hunk khoảng 5 dòng, đi cùng file bản vá hiện có.
  Giá nâng cấp: thấp, đoạn kiểm toán tử ít đổi.
- **`@nocobase/app-plugin-authorization` 1.0.0-beta.38**, `dist/server/database/scope.js:60-82`: thêm hai toán tử đó vào
  danh sách cho phép. Một hunk 2 dòng; bản vá mới cho gói này.
- **`@nocobase/app-plugin-authorization` 1.0.0-beta.38**, `dist/server/authorization.js:23`: nhận một hàm bọc store từ
  option (`options.config?.permissionSetStore?.(store) ?? store`) để app cắm `CachedPermissionSetStore`. Một hunk 2 dòng,
  cùng file bản vá với hunk trên.
- **Tổ chức lại bản vá `@nocobase/db` đang có** (mục 8): đã làm 2026-11-23.

Mỗi bản vá kèm test riêng hỏng khi bản vá không còn tác dụng, và một mục trong `.agents/rules/database.md` (hoặc file
quy tắc mới cho plugin phân quyền) ghi chỗ vá và cách làm lại khi nâng cấp.

## Giao diện cần từ mảng nhiều tiến trình

Mảng nhiều tiến trình ([perf-multiprocess.md](perf-multiprocess.md)) thiết kế phần Redis; mảng này chỉ cần:

- Câu dấu `stamps.read()` thuộc mảng này: một lần mỗi request, trả `{ org, authz, users }` từ database (mục 7). Đây là
  nguồn sự thật, không phụ thuộc Redis.
- Kênh báo xoá D8 của perf-multiprocess.md (`cacheInvalidationToken`, `publish(cache, key?)`,
  `subscribe(cache, onKey, onReset)`) đủ dùng, không cần thêm gì: app phát `org`, `authz`, `users` sau commit của lần ghi
  tổ chức, quyền, người; `onReset` (nối lại sau khi mất kênh) thì xoá mọi cache của ba khoá đó. Lần ghi quyền và người do
  plugin làm thì trigger ở database tăng dấu, còn tin báo phát từ HTTP middleware nhật ký đã thấy các route đó
  (`server/audit/http-middleware.ts`); thiếu tin thì câu dấu vẫn bắt được.
- Khi kênh chạy ổn, cho phép bỏ câu dấu trong một cửa sổ ngắn (ví dụ 1 giây) cho request chỉ đọc; khi mất kết nối hay
  vừa khởi động lại, quay về đọc dấu mỗi request. Riêng quyền: chỉ bỏ câu dấu nếu chủ dự án chấp nhận độ trễ thu hồi bằng
  cửa sổ đó (Còn mở).

## Còn mở

1. 1b: chấp nhận khác biệt "không lặp dòng khi có chứng từ mới chen vào" và `total` giữ từ trang đầu; có vá Repository
   để con trỏ chạy cả trên cột rỗng được và cột chữ không, hay để offset cho các thứ tự đó.
2. 2b: chỉ làm khi phép đo với mã thật vượt ngân sách; cần rà xong mọi nơi tự đánh giá scope trong bộ nhớ.
3. 4: nếu thứ tự `vi-x-icu` lệch collator của Node, có chấp nhận sắp ở Node cho tối đa 2.000 kết quả không.
4. 5: ở bậc 3, xuất rất lớn giữ snapshot vài phút; đặt trần thời gian, hay chuyển sang keyset (đổi ngữ nghĩa với dòng bị
   sửa trong lúc xuất).
5. 6: duyệt thao tác "chờ Enter khi mọi từ dưới 3 ký tự" ở bậc 2; nơi chạy thật có cài được `pg_bigm` không.
6. 7: độ trễ thu hồi quyền chấp nhận được khi bỏ câu dấu nhờ Redis (mặc định đề xuất: không bỏ).
7. 8: đã quyết 2026-11-23, không gửi issue lên NocoBase; bản vá ở lại trong app.
8. Quy mô thật (số người, số đơn vị, cỡ loại lớn nhất) vẫn là giả định của perf-program.md; ngưỡng "30.000 người",
   "100.000 thành viên" ở trên đổi theo.

## Nguồn

- [PostgreSQL: pg_trgm](https://www.postgresql.org/docs/current/pgtrgm.html)
- [PostgreSQL: GIN](https://www.postgresql.org/docs/17/gin.html)
- [PostgreSQL: GIN built-in operator classes](https://www.postgresql.org/docs/16/gin-builtin-opclasses.html)
- [PostgreSQL: GIN tips (fastupdate, pending list)](https://www.postgresql.org/docs/16/gin-tips.html)
- [PostgreSQL: unaccent](https://www.postgresql.org/docs/18/unaccent.html)
- [PostgreSQL: ltree](https://postgresql.org/docs/current/ltree.html)
- [PostgreSQL wiki: Collations](https://wiki.postgresql.org/wiki/Collations)
- [pgsql-general: GIN và pg_trgm](https://postgresql.org/message-id/89c58efe-4892-5f2b-5a9c-4d876955a6f1%40enterprisedb.com)
- [pgsql-hackers: vì sao unaccent là STABLE](https://www.postgresql.org/message-id/20120826134701.GM10814%40momjian.us)
- [pgsql-bugs #18834: LIMIT làm planner chọn sai index](https://www.postgresql.org/message-id/18834-ec88fdda949458d0%40postgresql.org)
- [pganalyze: ORDER BY và LIMIT](https://pganalyze.com/blog/5mins-postgres-planner-order-by-limit)
- [Use The Index, Luke: No offset](https://use-the-index-luke.com/no-offset)
- [Cybertec: so sánh offset, keyset, cursor](https://www.cybertec-postgresql.com/en/?p=43728)
- [CYBERTEC pgconfigurator: Incremental Sort](https://pgconfigurator.cybertec-postgresql.com/docs/plan-nodes/incremental-sort)
- [GitLab: Pagination guidelines](https://docs.gitlab.com/development/database/pagination_guidelines/)
- [GitLab: Keyset pagination](https://docs.gitlab.com/development/database/keyset_pagination)
- [Tiger Data: GIN cho mảng](https://www.tigerdata.com/learn/optimizing-array-queries-with-gin-indexes-in-postgresql)
- [Microsoft: gin_pending_list_limit](https://techcommunity.microsoft.com/t5/microsoft-blog-for-postgresql/mastering-gin-pending-list-limit-how-this-parameter-shapes-gin/ba-p/4494203)
- [Neon: unaccent](https://neon.com/docs/extensions/unaccent)
- [node-postgres: Cursor](https://node-postgres.com/apis/cursor)
- [AWS: RDS for PostgreSQL hỗ trợ pg_bigm](https://aws.amazon.com/about-aws/whats-new/2021/04/amazon-rds-for-postgresql-supports-pg-bigm-extension-for-faster-full-text-search)
- [AWS: extension của RDS for PostgreSQL](https://docs.aws.amazon.com/AmazonRDS/latest/PostgreSQLReleaseNotes/postgresql-extensions.html)
- [pnpm: patch và patchedDependencies](https://pnpm.io/cli/patch)
- [pnpm 10.7.0: ignorePatchFailures](https://newreleases.io/project/npm/pnpm/release/10.7.0)
