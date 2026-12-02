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

## Còn chậm và vì sao

- Báo cáo kế toán ở 685 nghìn dòng sổ cái: sổ cái chung 367 đến 450 ms, bảng cân đối thử 280 đến 330 ms. Theo ERPNext, không
  chặn trần (chủ 2026-12-01).
- Tìm chung ở 80 loại vẫn 0,7 đến 0,9 s với 501 câu SQL.
- Ghi (tạo, duyệt): 89 đến 94 câu SQL; còn lặp đọc cấu trúc bảng vật lý (khoảng 10 lần mỗi request) và đọc công ty,
  mặc định lặp. Chưa sửa.
- `GET /documents`: khoảng 52 ms CPU do khoảng 640 lần `authorize` khi tính loại xem được.
- Nhật ký kiểm toán trên PostgreSQL 169 đến 185 ms.

## Chưa kiểm chứng

Redis và nhiều tiến trình không được thử; PostgreSQL riêng chạy trên máy đang tải; `EXPLAIN` các truy vấn đầu bảng chưa làm;
Playwright của các trang bị chạm chưa chạy lại hết.
