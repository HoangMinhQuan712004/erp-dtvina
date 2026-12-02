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
