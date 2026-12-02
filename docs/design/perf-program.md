# Đợt thiết kế hiệu năng

Trạng thái: bốn tài liệu đã viết và nghiệm thu (2026-11-23); chủ dự án đã quyết các mục ở [Cần chủ dự án
quyết](#cần-chủ-dự-án-quyết) và nói "làm đi" cùng ngày. Bậc 1, hai lỗi có sẵn (B1, B1a) và gỡ plugin Mail đã
làm ngày 2026-11-23 (1e1e28e, 45e3a88, eee2d98, ae4c7f8), mỗi phần có review độc lập; số đo trước và sau nằm trong
từng tài liệu theo tầng. Còn chờ: bộ đo k6 trên Postgres và đo bundle, làm nền cho bậc 2; bậc 2 và 3 làm khi app chạy
nhiều tiến trình. Nền là [architecture.md](architecture.md) (cái đang có, chỗ nghẽn xếp hạng) và
[performance-research.md](performance-research.md) (hướng có nguồn).

Mục tiêu của chủ dự án: app không nghẽn khi dữ liệu và số người dùng tăng; được chỉnh plugin miễn chức năng không đổi
mà hiệu năng tăng.

## Quy mô giả định

Chủ dự án chưa chốt quy mô đích và phần cứng (architecture.md, Còn mở). Để có ngân sách mà đo, đợt này giả định ba bậc;
mỗi đề xuất ghi nó cần cho bậc nào. Chủ dự án đổi số thì chỉ đổi bảng này.

| Bậc | Người dùng cùng lúc | Chứng từ (tổng) | Người nhận lớn nhất của một thông báo | Máy                                                  |
| --- | ------------------- | --------------- | ------------------------------------- | ---------------------------------------------------- |
| 1   | 50                  | 100.000         | 500                                   | một máy 4 vCPU, 8 GB: app, Postgres, Redis chung máy |
| 2   | 300                 | 1 triệu         | 2.500                                 | một máy 8 vCPU, 16 GB; SigNoz ở máy riêng            |
| 3   | 1.000               | 10 triệu        | 10.000                                | app nhiều tiến trình; Postgres và Redis ở máy riêng  |

Ngân sách chung cho mọi bậc: thao tác thường của người dùng p95 dưới 300 ms phía server; không thao tác nào bắt người
bấm chờ việc của người khác (thông báo, xuất, quét); event loop không bị giữ quá 100 ms; một tiến trình chết thì việc
của nó được chạy lại.

## Các mảng và tài liệu

| Mảng                                                      | Tài liệu                                     | Chỗ nghẽn trong architecture.md mục 6   |
| --------------------------------------------------------- | -------------------------------------------- | --------------------------------------- |
| Nhiều tiến trình, trạng thái dùng chung, kết nối database | [perf-multiprocess.md](perf-multiprocess.md) | 2, 3, 13, 14, 15                        |
| Thông báo và việc nền                                     | [perf-background.md](perf-background.md)     | 1, 4, 5, 6                              |
| Đường dữ liệu và database                                 | [perf-database.md](perf-database.md)         | 7, 8, 9, 11, cộng các phép đo còn thiếu |
| Giao diện và tải trang                                    | [perf-client.md](perf-client.md)             | 10, cộng bundle và tải trang đầu        |

## Mỗi đề xuất phải có

1. Vấn đề, kèm bằng chứng (file:dòng, số đo và nguồn).
2. Các cách làm, mỗi cách dẫn nguồn uy tín (tài liệu chính thức, blog kỹ thuật của công ty có tiếng); ghi rõ chỗ nào
   là hiểu biết chung chưa kiểm.
3. Cách chọn, vì sao, và nó cần cho bậc nào.
4. Vì sao chức năng không đổi: hành vi người dùng thấy, quyền, nhật ký, thứ tự thông báo. Có vá plugin thì ghi plugin,
   bản, chỗ vá, và giá phải trả mỗi lần nâng cấp.
5. Ngân sách và cách đo lại (script, dữ liệu, máy).
6. Rủi ro và cách lùi lại.

## Luật cho các session

Tài liệu viết tiếng Việt, thuật ngữ giữ tiếng Anh, văn xuôi ngắn, không dùng dấu chấm giữa để ngăn thông tin. Không sửa
code, config hay tài liệu của mảng khác; không commit (người điều phối nghiệm thu và commit). Máy 8 GB dùng chung: không
chạy vitest, Playwright, tsc, eslint hay test hiệu năng; cần đo thì ghi vào mục đo của tài liệu để làm sau.

## Nghiệm thu (2026-11-23)

Người điều phối đọc lại code cho các khẳng định làm đổi hướng thiết kế: phiên và dấu thu hồi phiên của Better Auth nằm
trong caching memory của từng tiến trình (`isRevokedSession` đọc secondary storage); snowflake chỉ có worker 0 tới 31
(`@nocobase/snowflake`, `SNOWFLAKE_MAX_WORKER_ID`), nên chú thích "0 to 1023" trong `server/config/snowflake.ts` sai;
plugin Authentication đọc lại `disabledAt` mỗi request nên khoá tài khoản có hiệu lực ở mọi tiến trình; `@nocobase/db`
cấm `$json*` trong scope và Repository đã có `cursor`; script đo phạm vi `scripts/bench/scope.mjs` dùng mã kiểu `u17`
thay vì UUID; `DataTable` vẽ dòng ngay trong thân nó. Đã sửa một số sai: perf-client.md ghi 154 chỗ dùng `useListData`,
thực tế khoảng 51 chỗ gọi trong 36 file.

Chỗ hai tài liệu lệch nhau, đã chốt:

- Tiến trình chỉ chạy việc nền: theo D5 của perf-multiprocess.md (công tắc cấp tiến trình `JOBS_REDIS_CONSUME` phủ cả
  job lẫn lịch), từ bậc 2 khi chạy từ hai tiến trình; B3a của perf-background.md dẫn về D5.
- Giới hạn song song của tìm kiếm chung: theo B4 của perf-background.md (K trong cấu hình, 3 khi pool 10, đồng hồ mỗi loại
  tính từ lúc có kết nối, hạn cả request 1,2 s); D6 dẫn về B4.

Chỗ chưa ai nhận: index một phần cho câu quét quá hạn và nhắc (B5 giao cho perf-database.md nhưng tài liệu đó chưa có);
làm cùng B5. Thư mục `dist/client` cho Caddy tự gửi tài nguyên (S2 của perf-client.md) phải đặt chỗ user `caddy` đọc
được, như ổ tệp ở `/srv/erp2/files`; chốt khi làm D4.

Ngoài hiệu năng, đọc code thấy hai lỗi có sẵn nên sửa sớm dù chưa tới bậc nào: thông báo phân việc và thông báo nhắc tên
mất hẳn nếu tiến trình chết giữa commit và lúc xếp hàng (B1 sửa); lượt quét gửi lại thông báo duyệt có thể thử lại mãi
khi plugin báo xung đột khoá (B1a sửa). Nghi vấn bản build trả HTML cho
`/main/manifest.webmanifest` đã đúng và đã sửa ngày 2026-11-23: manifest chuyển vào `public/assets/manifest.json`.

## Thứ tự làm khi có lệnh

Đo trước khi sửa những gì ngân sách còn là giả định: bộ đo k6 trên Postgres (perf-database.md mục 9), đo bundle
(perf-client.md B1), số câu thật mỗi Delivery, M1 tới M7 của perf-multiprocess.md. Đo chạy tuần tự dưới
`flock /tmp/erp2-heavy.lock`.

Bậc 1, rẻ và không đổi kiến trúc: outbox thông báo (B1, B1a); danh sách lấy thừa một dòng và chỉ đếm ở trang đầu (1a),
index `(created_at, id)` bắt buộc (1c); cây tổ chức trong transaction dùng lại bản trong bộ nhớ (3a); bộ đếm dấu cho chỉ
mục người (4); nhật ký thôi đếm ở trang sau (6); dọn bản vá `@nocobase/db` (8); `DataTable` memo từng dòng và giữ tham
chiếu dòng (C1, C2); lịch sử Excel ngừng hỏi khi tab ẩn (P1); trang bản ghi đọc song song (Q1); cache icon không hash (S1);
sửa chú thích snowflake.

Bậc 2, khi chạy nhiều tiến trình: test thu hồi phiên rồi plugin caching Redis (D2, D1); lease snowflake (D3); pm2 fork
nhiều tiến trình và tiến trình nền (D4, D5); pool (D6); báo xoá cache (D8, D9); quy trình deploy (D10); vá plugin
Notification (B2, B2a); hai hàng Excel (B3); quét chạy hết hàng (B5); phân trang con trỏ (1b); đo lại phạm vi (2a, có thể
2b); xuất stream (5); gom dấu kiểm quyền (7); bundle nạp trước (Q3), chunk vendor (B3 của perf-client.md), Caddy gửi tài
nguyên (S2).

Bậc 3: PgBouncer (D7), tiến độ Excel qua realtime (P3), gộp request trùng (Q4), cache Permission Set (7), chỉ mục tìm chung
(B4a), `pg_bigm`.

## Cần chủ dự án quyết

Mỗi mục ghi đề xuất của người điều phối; chi tiết ở tài liệu được dẫn. Chủ dự án quyết ngày 2026-11-23: theo mọi đề
xuất (mục 1 tới 8 và mục 10), không gửi issue ở mục 9, và cho làm. Mục 10: `pg_bigm` để tới bậc 3 mới hỏi lại nơi
chạy thật; từ dưới 3 ký tự chờ Enter khi làm bậc 2.

1. Quy mô đích và phần cứng bản chạy thật. Đề xuất: giữ ba bậc giả định ở trên cho tới khi có số thật.
2. Đăng nhập phụ thuộc Redis khi chạy nhiều tiến trình (perf-multiprocess.md D1). Đề xuất: chấp nhận; cách khác thêm một
   câu SQL mỗi request và bộ đếm vẫn lệch.
3. Vá plugin Notification (perf-background.md B2), khoảng nửa ngày làm lại mỗi lần nâng plugin. Đề xuất: đồng ý, làm ở
   bậc 2 sau khi đếm câu thật.
4. App có dùng hộp thư của plugin Mail không. Đề xuất: không dùng thì bỏ đăng ký để bỏ vòng 1 giây ở mọi tiến trình.
5. Phân trang con trỏ (perf-database.md 1b): trang sau không lặp dòng khi có chứng từ mới chen vào, tổng giữ từ trang đầu.
   Đề xuất: chấp nhận.
6. Tìm kiếm chung hạ trần đếm trên tab từ "1.000+" xuống "100+" (perf-background.md B4). Đề xuất: chấp nhận.
7. Mỗi người một việc Excel lớn chạy cùng lúc (perf-background.md B3). Đề xuất: chấp nhận.
8. Tiến độ Excel khi đang xếp hàng hỏi 5 giây, "Đang chờ" sang thanh tiến độ trễ tối đa 4 giây (perf-client.md P2).
   Đề xuất: chấp nhận.
9. Gửi issue lên NocoBase về cache Collection (perf-database.md mục 8). Chủ dự án quyết 2026-11-23: không gửi; giữ bản
   vá `@nocobase/db` trong app.
10. Nơi chạy thật cài được `pg_bigm` không (chỉ cần ở bậc 3), và từ ngắn dưới 3 ký tự chờ Enter ở bậc 2 (perf-database.md
    mục 6).

## Kiểm chức năng sau bốn phiên tối ưu (2026-12-02, phiên kiểm)

Chạy Playwright trên dev (127.0.0.1:13100) theo lô dưới `flock`, mỗi lô tối đa 25 phút, một worker. Kết quả theo tệp trong `tests/playwright/`:

- Form chứng từ có ô tiền và bảng dòng: `accounting-journal-flows`, `-journal-extra-flows`, `-invoices-flows`, `-payments-flows`, `-opening-flows`, `-ub19-flows`, `-ub20-1/2/3-flows`, `-add-e2/e3/e4-flows`, `-p3-flows`, `-p5-flows`: xanh, trừ hai ca ở dưới.
- Báo cáo và bộ lọc: `accounting-a1-filters`, `-reports-filters`, `-reports-flows`, `-report-output`, `-report-output2`: xanh. In: `print-flows`, `print-language-flows`, `accounting-inan-flows`: xanh.
- Bảng: `table-wide-headings`, `table-sticky-head`, `table-heading-font`, `catalog-list-fit`, `control-shape`, `dialog-footer`, `touch-focus`; Người dùng, vai trò, lưới quyền: `identity-dialogs`, `roles-page`, `user-profile`, `permission-alignment`, `permission-matrix`, `price-lines`, `todo-flows`: xanh, trừ `permission-matrix` ca "stays smooth on 50 modules".
- Ca đỏ do test, đã sửa: `accounting-ub20-3-flows` chọn hoá đơn mua từ 50 dòng đầu của API, còn ô chọn chỉ liệt kê 20 hoá đơn mới nhất đã duyệt; nay test gõ số hoá đơn vào ô tìm. Không liên quan thay đổi hiệu năng.
- Ca chập chờn, không do hiệu năng: `accounting-ub20-3-flows` (một trong ba lần chạy lại hỏng ở bước cuối, giá trị còn lại lệch đúng hai kỳ khấu hao đang đến hạn; nguyên nhân chưa xác định, mã tài sản không nằm trong các tệp bị đợt hiệu năng sửa), `accounting-inan-flows` "send now… no rows" (hỏng một lần lúc máy tải, chạy lại xanh).
- Còn đỏ: `permission-matrix.test.ts:288` đòi ô tick trung vị dưới 100 ms trên bản dev; đo được 102, 104, 122 ms khi tải máy 1,5 đến 2,6. Lưới quyền không dùng `DataTable` và các thay đổi hiệu năng không chạm nó; chưa so được với trước đợt vì không dựng được bản cũ cạnh bản đang chạy. Quy tắc `.agents/rules/permission-matrix.md` đòi đo trên bản production; cần đo lại ở đó.

Ô tiền giữ chữ riêng (`useBufferedCommit`), bấm tay bằng script ở 1440 chuột và 390 chạm trên phiếu kế toán mới: gõ rồi Lưu nháp ngay, gõ rồi Ctrl S, gõ rồi Tab, gõ rồi "Thêm dòng" liền, gõ rồi đóng form: số lưu đúng, dòng mới nhận đúng phần chênh (3.456.678 sau khi gõ 111 ở dòng 2), hộp "Còn 3 ô chưa lưu" hiện.

In theo mẫu khi LibreOffice giữ nóng: hoá đơn bán, phiếu thu, ba báo cáo (bảng cân đối, kết quả kinh doanh, B01): PDF đọc bằng `pdftotext` có đúng số chứng từ; in liền hai lần cho cùng chữ (lần đầu 1,2 s, lần sau 0,23 s); ba yêu cầu song song xong 0,3 đến 0,6 s. Không còn LibreOffice mồ côi sau khi giết tiến trình chủ: `tests/server/print-warm-converter.test.ts` xanh.
