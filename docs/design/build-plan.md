# Kế hoạch build phần nền

Lập ngày 2026-11-21 từ [README.md](README.md) và các tài liệu nó trỏ tới. Thứ tự theo sơ đồ "Phần nào cần phần nào" của
README; bốn việc chạy thử của [logging.md](logging.md#phải-thử-trước-khi-chốt) đưa lên đầu. Chủ dự án giao quyền tự
quyết toàn bộ và dặn lập kế hoạch xong thì làm luôn. Mọi quyết định trong lúc làm ghi ở
[build-decisions.md](build-decisions.md).

Thứ tự: giai đoạn 0 → 6, rồi **giai đoạn 6+** (6f–6l: sửa bảng dùng chung, lọc nâng cao, tìm trong danh sách, nhật ký
bản 2, tìm kiếm chung), rồi 7 → 13. Giai đoạn 6+ chen vào theo lệnh chủ dự án ngày 2026-11-21: các thiết kế này phải
build và sửa xong trước Đánh số chứng từ. Ký hiệu 6f… nối tiếp 6a–6e của build-decisions.md, nên số 7–13 giữ nguyên.

## Quy ước chung

- Chứng từ để thử là các loại giả A, B, C, D và danh mục giả X, chỉ có trong `tests/` (chủ dự án, 2026-11-21).
- Mỗi giai đoạn kết thúc bằng test của chính nó, chạy theo phạm vi file đã đổi. Không chạy `pnpm check` toàn app.
- Migration của mỗi giai đoạn có tiền tố ngày giờ riêng, để thứ tự chạy khớp thứ tự phụ thuộc.
- Chuỗi người dùng đọc đi qua khoá dịch (`client/locales/{en-US,zh-CN,vi-VN}.ts`, `server/locales/`).
- Từ giai đoạn 3, mọi đường ghi quản trị đi qua route của app và ghi nhật ký trong cùng giao dịch.
- Test server chạy app thật trên database riêng (`createAppTest`), mất khoảng 9 giây một file. Test Postgres dùng một
  Postgres Docker nhỏ (`127.0.0.1:55432`) khi có; không có thì bỏ qua và ghi rõ.

## Hiệu năng: nguyên tắc và ngân sách

Số đo gốc (giai đoạn 0, Postgres trên máy dev, một tiến trình, chưa có SDK): `GET /api/users` 20 dòng p50 11,2 ms, p95
14,9 ms; 10 yêu cầu đồng thời được 132 yêu cầu/giây. Ngân sách dưới đây tính trên máy này.

| Chỗ                          | Ngân sách                                         | Cách giữ                                                                                                                      |
| ---------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Mỗi yêu cầu có phân quyền    | thêm tối đa 2 truy vấn cho tổ chức                | cây đơn vị đọc một lần, giữ trong bộ nhớ theo số phiên bản; ghi tổ chức thì tăng phiên bản (một máy chủ, theo platform.md)    |
| Danh sách chứng từ           | số truy vấn cố định, không đổi theo số dòng       | phạm vi lọc trên cột của chính bảng; test đếm truy vấn với 10 và 1.000 dòng                                                   |
| Phạm vi Cá nhân, Cùng đơn vị | p95 dưới 50 ms với 100.000 chứng từ trên Postgres | mỗi chứng từ mang mảng JSON mã người và mã đơn vị của cả chuỗi, chỉ mục GIN; đo bằng `scripts/bench/scope.mjs` trước khi chốt |
| Ghi nhật ký                  | một câu INSERT trong giao dịch sẵn có             | không đọc lại, không gọi dịch vụ ngoài; tách User-Agent bằng thư viện chạy trong tiến trình                                   |
| Bảng nhật ký lớn             | xem 50 dòng dưới 100 ms với 1 triệu dòng          | phân trang theo con trỏ (thời gian, mã) thay cho số trang lớn; đếm tổng có giới hạn; bốn chỉ mục của audit.md                 |
| Xoá nhật ký quá hạn          | không khoá bảng                                   | xoá theo lô 1.000 dòng theo chỉ mục thời gian, nghỉ giữa các lô                                                               |
| Số chứng từ, số còn lại      | không trùng, không vượt dưới tải đồng thời        | ràng buộc không trùng và khoá dòng (`FOR UPDATE` trên Postgres) trong giao dịch; không dùng khoá trong bộ nhớ                 |
| Hộp thư: số việc chờ         | một truy vấn đếm có chỉ mục, không giao dịch      | chỉ mục (người được giao, trạng thái); cập nhật qua realtime, không hỏi định kỳ                                               |
| Quét hạn duyệt và hạn việc   | mỗi phút, mỗi lần tối đa 500 việc                 | chỉ mục (trạng thái, hạn); xử lý theo lô, mỗi việc một giao dịch ngắn                                                         |
| Chia tự động "ít việc nhất"  | một truy vấn GROUP BY                             | đếm việc chưa xong của mọi ứng viên trong một câu                                                                             |
| Xuất Excel                   | bộ nhớ không tăng theo số dòng                    | ghi luồng (streaming), đọc theo lô 1.000 dòng bằng con trỏ, chạy nền                                                          |
| Nhập Excel                   | 5.000 dòng mặc định                               | đọc luồng, kiểm theo lô, mỗi chứng từ một giao dịch, tiến độ qua hàng việc nền                                                |
| Lọc và tìm trong danh sách   | p95 dưới 50 ms với 100.000 chứng từ trên Postgres | chỉ trường khai báo có index; "chứa" và `searchText` dùng GIN trigram; dòng hàng qua `EXISTS` có index; đo bằng `scope.mjs`   |
| Tìm kiếm chung               | trả lời dưới 1 giây dù một loại chậm              | mỗi loại tối đa 5 kết quả và có giới hạn thời gian riêng; loại quá giờ bị bỏ qua và báo chưa tải xong                         |
| Log kỹ thuật                 | thêm khoảng 1 ms p95 khi chạy tuần tự (đã đo)     | tắt đo knex, fs, dns, net; truy vấn chỉ đo khi nằm trong một yêu cầu; gửi theo lô                                             |

## Giai đoạn 0. Bốn việc chạy thử của logging

Trạng thái: xong (2026-11-21); kết quả ở [logging.md](logging.md#đã-thử-2026-11-21).

Không bật SigNoz (chủ dự án, 2026-11-21). Dùng một bộ thu OpenTelemetry ghi ra file và một Postgres Docker nhỏ.

| Việc | Làm gì                                                 | Kiểm bằng cách nào                                                                                     |
| ---- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| 0.1  | SDK 0.24.0 nạp bằng `--import`, app chạy trên Postgres | file xuất có span HTTP, span truy vấn Postgres nằm trong cùng trace, số đo HTTP và database            |
| 0.2  | Mã trace trong log pino                                | dòng log request có `trace_id` trùng trace trong file xuất                                             |
| 0.3  | Độ trễ thêm                                            | `scripts/telemetry-spike/bench.mjs`: 2.000 yêu cầu healthz và 2.000 yêu cầu danh sách, có và không SDK |
| 0.4  | Mẫu email cảnh báo của SigNoz                          | đọc mã nguồn và tài liệu SigNoz; kết luận từng ý của mẫu email                                         |

Xong thì cập nhật [logging.md](logging.md): kết quả, số đo, chỗ đổi so với thiết kế.

## Giai đoạn 1. Log kỹ thuật trong app

Trạng thái: xong (2026-11-21). Cảnh báo SigNoz chưa nạp vào một SigNoz đang chạy.

**Làm:** `server/telemetry/instrument.ts` nạp trước server (đăng ký hook ESM, SDK, tắt gửi Logfire, OTLP tới bộ thu cạnh
app, tắt đo knex/fs/dns/net, truy vấn chỉ đo khi có span cha, bật bộ che); lệnh dev/start/Docker/PM2 thêm `--import`
(sau này: chỉ Dockerfile và PM2 nạp SDK, `pnpm dev` giữ nguyên `nocobase dev`, muốn đo khi dev thì đặt `NODE_OPTIONS`;
xem [build-decisions.md](build-decisions.md#giai-đoạn-1-log-kỹ-thuật-trong-app));
middleware gắn `http.route` và tên span theo mẫu route Hono; mã trace làm `requestId` (header `x-request-id` trả về
trình duyệt); log request thêm `userId`, `apiKeyId`, `sessionId`; yêu cầu quá 1 giây ghi mức cảnh báo (trừ xuất, nhập,
tải tệp, realtime); `POST /api/clientErrors`; bộ bắt lỗi trình duyệt; "Mã lỗi" và nút sao chép trong thông báo lỗi; bộ thu
(`ops/otel-collector/config.yaml`), `ops/docker-compose.yml` gồm app và bộ thu; tệp cảnh báo SigNoz (`ops/signoz/`).

**Tình huống:**

1. Không có bộ thu: app vẫn chạy, không lỗi, không chậm (bộ xuất bỏ lô sau thời gian chờ).
2. `OTEL_SDK_DISABLED=true`: không nạp SDK, `requestId` vẫn có (sinh UUID như cũ).
3. Lỗi 500 ở một route: dòng log mức `error` có `trace_id` = `requestId` trả về; trình duyệt hiện "Mã lỗi: …".
4. Gọi `/api/clientErrors` không đăng nhập: 401. Thân quá 16 KB: 413. Quá 30 lần/phút một người: 429. Hợp lệ: 204, log
   nguồn `client` có trang, phiên bản app, mã người dùng, không có tên hay email.
5. Cùng một lỗi trình duyệt lặp 10 lần trong một phiên: gửi một lần.
6. Thiếu một trong bốn biến nhãn của bộ thu: bộ thu dừng và in tên biến thiếu.
7. Truy vấn có mật khẩu, token: bộ che thay bằng `[Scrubbed…]` (đã thấy ở 0.1).
8. Yêu cầu 1,2 giây: log mức cảnh báo; yêu cầu xuất Excel 5 giây: không cảnh báo.

**Hiệu năng:** số đo ở logging.md mục "Đã thử": p95 thêm khoảng 1 ms tuần tự, 6 ms khi 10 yêu cầu cùng lúc.

**Test:** `tests/server/client-errors.test.ts`, `tests/server/request-telemetry.test.ts`,
`tests/client/error-code-toast.test.tsx`, `tests/project/otel-collector-config.test.ts` (sau này: file thật là
`tests/project/ops-telemetry.test.ts`).

## Giai đoạn 2. Nền tảng

Trạng thái: xong (2026-11-21).

**Làm:** gỡ `app-plugin-authz-sharing-rules` và `app-plugin-authz-default-access` bằng `pnpm nocobase package remove`;
tắt tự đăng ký (`server/config/auth.ts`, ẩn trang đăng ký); chỉ quản trị tạo API key, chặn đổi API key lấy phiên;
`@nocobase/db-postgres` vào `dependencies`; khai báo proxy tin cậy (`TRUSTED_PROXIES`); `public/manifest.webmanifest`;
đăng ký trang Người dùng và Vai trò có sẵn.

**Tình huống:** POST đăng ký trả lỗi; người dùng thường POST tạo API key bị 403, quản trị được; gọi lấy phiên bằng
`x-api-key` bị từ chối; app khởi động sạch không còn hai plugin và test an toàn phân quyền vẫn qua; trang Người dùng
mở được cho quản trị, bị chặn với người thường.

## Giai đoạn 3. Nhật ký hệ thống ([audit.md](audit.md))

Trạng thái: xong (2026-11-21); bản 2 làm ở 6j, 6k.

**Dữ liệu:** `auditEvents` (mã snowflake dạng chuỗi, `occurredAt` mili giây, nhóm, loại người làm, người làm, tên lúc
ghi, làm thay, hành động, loại và mã đối tượng, nhãn lúc ghi, `changes` JSON, kết quả, lý do, nguồn, IP, User-Agent,
thiết bị, hệ điều hành, trình duyệt, phiên, `requestId`, mã lần nhập); bốn chỉ mục của audit.md cộng chỉ mục
`occurredAt` cho xoá theo hạn. `auditRetention` (nhóm, số ngày, người sửa, lúc sửa); seed bốn nhóm "lâu dài".

**Dịch vụ:** `AuditService.record(connection, event)` ghi bằng connection của giao dịch người gọi;
`recordStandalone(event)` cho lần bị từ chối và đăng nhập sai; `diff(old, new, fields)` tạo thay đổi cũ → mới, dòng con
thêm/bớt/sửa; đăng ký "loại đối tượng" để biết nhãn, nhóm thông tin nhạy cảm, có ghi lượt xem không. Ngữ cảnh yêu cầu
lấy IP từ kết nối, chỉ đọc `X-Forwarded-For` khi kết nối đến từ proxy tin cậy.

**Ghi tự động:** đăng nhập thành công, sai (kèm tên đã gõ), đăng xuất, thu hồi phiên, khoá/mở/tắt/bật tài khoản, đổi và
đặt lại mật khẩu, tạo/thu hồi API key, bị từ chối quyền (mọi `ApiError` `PERMISSION_DENIED` của route app).

**Giao diện:** Cài đặt hệ thống → Nhật ký, hai tab; bảng Thời gian, Người làm, Hành động, Đối tượng, Kết quả, IP, Thiết
bị; lọc nhanh theo nhóm, Đăng nhập sai, Bị từ chối quyền; lọc theo người, hành động, loại, bản ghi, thời gian, IP, kết
quả, nguồn; ngăn bên phải với bảng cũ → mới và "Các thao tác khác trong phiên này"; xuất Excel phần đang lọc (giai đoạn
12); ghi chú IP và User-Agent chỉ là dấu vết.

**Tình huống:**

1. Route ghi chứng từ ném lỗi sau khi ghi nhật ký: cả chứng từ lẫn dòng nhật ký đều không còn.
2. Không route nào sửa hay xoá được một dòng (không có PATCH/DELETE; Repository API không mở bảng này).
3. Gửi `X-Forwarded-For: 1.2.3.4` từ một máy không phải proxy tin cậy: ghi IP thật của kết nối.
4. Đăng nhập sai 3 lần: 3 dòng nhóm Đăng nhập và bảo mật, kết quả Bị từ chối, có tên đăng nhập đã gõ, không có mật khẩu.
5. Đổi mật khẩu: dòng ghi "đã đổi", không có giá trị.
6. Người không có nhóm N1 xem dòng có trường của N1: thấy "Đã đổi N1", không thấy giá trị.
7. Đặt thời hạn Dữ liệu 30 ngày, có dòng 31 ngày tuổi và 29 ngày tuổi: lịch chạy xoá dòng 31 ngày, để dòng 29 ngày, và
   ghi một dòng "Xoá nhật ký quá hạn" kèm số dòng.
8. Người không có quyền Nhật ký: xem → GET trả 403 và tự sinh một dòng Bị từ chối.

**Hiệu năng:** test đếm truy vấn của danh sách nhật ký (cố định); `scripts/bench/audit-1m.sql` chèn 1 triệu dòng vào
Postgres rồi đo trang đầu, trang có lọc người, lọc bản ghi.

**Quyết định trước:** không chia bảng theo tháng ở vòng này vì builder không có DDL chia bảng; dùng chỉ mục theo thời
gian và xoá theo lô. Ghi lý do vào build-decisions.md.

## Giai đoạn 4. Bảng danh sách và màu trạng thái ([table.md](table.md))

Trạng thái: xong (2026-11-21). Chưa làm hàng tiêu đề dính khi cuộn dọc cả trang.

**Làm:** sửa `DataTable` theo tám mục Đề xuất; sắp xếp bằng tiêu đề ba trạng thái; kéo độ rộng (tối thiểu 64 px) và thứ
tự; dính cột qua bánh răng; hộp "Cấu hình cột" (kéo bằng chuột và bàn phím, hiện/ẩn, độ rộng, dính, Đặt lại, Cập nhật);
chọn nhiều dòng với Shift, "N mục đã chọn", menu Thao tác; prop `tableId` bắt buộc; migration `userTableSettings` (người,
mã bảng, cấu hình JSON, không trùng cặp); `GET/PUT/DELETE /api/me/tableSettings/:tableId` chỉ của chính người gọi; chín
token `--status-*` và `StatusBadge`; sửa luật `RowActions` dính phải trong `.agents/rules/components.md`.

**Tình huống:** cấu hình đã lưu có cột không còn trong code thì bỏ qua cột đó; cột mới trong code chưa có trong cấu hình
thì thêm cuối; kéo cột rồi tải lại vẫn giữ; người A không đọc được cấu hình của B (route không nhận mã người); Shift
chọn đoạn qua hai trang không lẫn; điện thoại vẫn là thẻ; độ tương phản chữ trạng thái ≥ 6:1.

**Hiệu năng:** cấu hình bảng đọc một lần mỗi lần mở trang và giữ trong bộ nhớ đệm của trình duyệt; ghi khi bấm Cập nhật
hoặc kết thúc kéo (gộp trong 500 ms), không ghi mỗi pixel.

## Giai đoạn 5. Tổ chức ([organization.md](organization.md))

Trạng thái: xong (2026-11-21); giao diện làm lại sau rà soát UX cùng ngày.

**Dữ liệu:** `orgUnits` (mã chuỗi cố định, tên, trực thuộc, trưởng, thứ tự, đang hoạt động, các cột nhận việc thêm ở
giai đoạn 10), `orgUnitDeputies`, `orgMemberships` (không trùng cặp; tối đa một đơn vị chính mỗi người, giữ bằng giao
dịch và kiểm khi ghi).

**Dịch vụ:** `OrganizationService`: đọc cả cây một lần rồi giữ trong bộ nhớ theo phiên bản (`orgVersion` tăng sau mỗi
lần ghi, cùng giao dịch); hiệu lực theo chuỗi cấp trên; chặn vòng; `unitsOf(user)` gồm thành viên, trưởng, phó; cấp dưới;
`superiorUnit(baseUnit, level, actor)`; bốn nguồn người duyệt; `positionOf(user)` (Trưởng, Phó, Nhân viên).

**Phân quyền:** ba loại đối tượng gán vai trò: `org.unit` (thành viên của đơn vị và mọi cấp dưới), `org.head` (`*`),
`org.deputy` (`*`). Hai quyền quản trị Tổ chức: xem, sửa.

**Giao diện:** Cài đặt hệ thống → Tổ chức: cây bên trái (tìm, lọc đã tắt, kéo thả đổi trực thuộc có hỏi xác nhận), bốn
tab bên phải (Thông tin, Thành viên, Vai trò của đơn vị, Nhận việc ở giai đoạn 10); mục Đơn vị trên ngăn người dùng.

**Tình huống:** đúng ví dụ Phòng 1–5 của organization.md (bậc 1–4 khi Đạt gửi; khi Dũng gửi thì bậc 1 là Phòng 4); phòng
thiếu trưởng thì đi lên; thiếu phó thì rỗng; kéo Phòng 2 vào Phòng 5 bị chặn vì tạo vòng; tắt Phòng 2 thì Phòng 3, 4, 5
hết hiệu lực mà dữ liệu không đổi; vai trò gán cho Phòng 2 tới Đạt ở Phòng 5; thôi trưởng thì mất vai trò "mọi trưởng"
từ yêu cầu kế tiếp; đặt đơn vị chính mới thì đơn vị chính cũ tự bỏ; mã đơn vị không đổi được; mỗi thay đổi một dòng nhật
ký và dòng nhật ký đổi quyền khi có thêm/bớt thành viên, trưởng, phó.

**Hiệu năng:** test đếm truy vấn: một yêu cầu có phân quyền chỉ đọc cây một lần khi phiên bản chưa đổi, không đọc lại khi
gọi nhiều nguồn trong cùng yêu cầu.

## Giai đoạn 6. Khung chứng từ, phân quyền và phạm vi dữ liệu

Trạng thái: xong (2026-11-21); chưa có loại chứng từ thật, kiểm bằng loại giả trong `tests/`.

Theo [permissions.md](permissions.md) và [data-scope.md](data-scope.md).

**Sổ đăng ký:** lập trình viên khai báo mỗi loại chứng từ hoặc danh mục bằng `defineDocumentType({ key, collection,
kind: 'document' | 'catalog', title, fields, fieldGroups, actions riêng, sources (chuỗi), tracked quantities, lifecycle
})`. Đăng ký tự sinh: một composite `doc.<key>` gồm thao tác chuẩn, thao tác riêng và hai thao tác cho mỗi nhóm thông
tin (`group.<g>.view`, `group.<g>.edit`).

**Cột chung trên mỗi bảng chứng từ** (khai trong migration của từng loại, có hàm sinh sẵn trong `tests/` cho loại giả):
`number`, `numberingSeriesId`, `referenceNo`, `unitId`, `ownerId`, `createdById`, `updatedById`, `status`,
`scopeUserIds` JSON, `scopeUnitIds` JSON, `viewerUserIds` JSON, `workUnitIds` JSON, `paramVersionId`, `lifecycleVersion`.
(Sau này: năm cột chuỗi `|id1|id2|` `scopeUsers`, `scopeUnits`, `viewerUsers`, `approverUsers`, `workUnits` thay cho
JSON, vì phạm vi của plugin phân quyền không nhận toán tử JSON; xem
[build-decisions.md](build-decisions.md#giai-đoạn-6-khung-chứng-từ-phân-quyền-và-phạm-vi-dữ-liệu).)

**Chuỗi:** bảng `docLinks` (loại và mã nguồn, loại và mã đích, dòng nguồn, dòng đích, lượng) và bảng bao đóng
`docChainClosure` (tổ tiên, hậu duệ, độ sâu); giới hạn độ sâu 12; chặn vòng khi khai báo. Mỗi lần tạo, huỷ, xoá chứng từ,
đổi người phụ trách hay đơn vị: tính lại `scopeUserIds` và `scopeUnitIds` cho các chứng từ thẳng trên và thẳng dưới
bằng truy vấn theo lô (không rẽ ngang).

**Ba phạm vi** đăng ký làm record access: `erp.all` (mọi bản ghi), `erp.unit` (`scopeUnitIds` có một trong các đơn vị
người xem thuộc, làm trưởng hay phó, cộng cấp dưới), `erp.personal` (`scopeUserIds` có người xem). Danh mục chỉ có
`erp.all` và `erp.personal` (`createdById` hoặc `ownerId`).

**Nguồn quyền tự động** (chỉ cho Xem): `viewerUserIds` chứa người đang hoặc đã được giao duyệt và người đang được giao
việc; `workUnitIds` chứa đơn vị đang giữ hoặc đã giao xuống việc chưa xong, người điều phối của các đơn vị đó được xem.
Dịch vụ chứng từ ghép phạm vi của vai trò với nguồn tự động bằng HOẶC trước khi đọc.

**Nhóm thông tin:** server bỏ trường của nhóm bị ẩn ở danh sách, chi tiết, lọc, sắp xếp, tổng, xuất; người được giao duyệt
thấy đủ nhóm trên đúng chứng từ đó; sửa trường của nhóm cần `group.<g>.edit`.

**Route bọc phân quyền:** mọi thao tác ghi vai trò, gán vai trò (người, đơn vị, mọi trưởng, mọi phó) đi qua
`/api/erp/permissions/*` có nhật ký đổi quyền; route gốc của plugin chỉ để quản trị gốc. Dịch vụ "Quyền thực tế" và
"Kiểm tra một chứng từ" trả lời kèm nguồn.

**Giao diện:** Cài đặt hệ thống → Phân quyền: tab Vai trò (Gọn và Từng thao tác, chọn phân hệ, tìm module, sửa hàng loạt,
tự giữ quan hệ Xem/Tạo/Nhân bản, thanh lưu đếm thay đổi, báo xung đột khi người khác vừa lưu), tab con Quyền, Người được
gán, Lịch sử; tab So sánh vai trò; tab Người dùng (danh sách có đơn vị chính, chức vụ, vai trò; ngăn chi tiết); tab Nhật ký
đổi quyền.

**Tình huống** (dùng đúng bảng ba vai trò của data-scope.md):

1. Lan (vai trò 1) tạo A-001; Hùng (vai trò 2) tạo B-12 từ A-001: Lan xem được B-12; Hùng xem được A-001 nhưng không có
   trường N1; Hùng thấy mọi B của đơn vị mình.
2. Mai (vai trò 3) tạo C-07 từ B-12 và D-20 từ C-07: Mai xem B-12 và A-001, không thấy N1.
3. D-20 gom C-07 (chuỗi A-001) và C-09 (chuỗi A-002 của người khác): Lan thấy D-20, không thấy C-09, A-002.
4. Huỷ B-12: vẫn trong chuỗi; xoá một bản nháp: ra khỏi chuỗi, mảng phạm vi được tính lại.
5. Lan giữ vai trò 1 và 2: nhóm N1 cộng theo vai trò; sửa B-12 được khi B-12 còn Nháp.
6. Người duyệt được giao A-001 mà vai trò không có loại A: xem được đúng A-001, thấy đủ nhóm, không sửa được.
7. Gọi thẳng API sửa chứng từ ngoài phạm vi: 404 (không lộ chứng từ có tồn tại), có dòng nhật ký Bị từ chối.
8. Lọc theo trường của N1 khi không có N1: server từ chối lọc theo trường đó.
9. Gán vai trò cho đơn vị, xem "Quyền thực tế" của một thành viên cấp dưới: nguồn ghi "qua đơn vị Phòng 2".
10. Hai quản trị cùng sửa một vai trò: người lưu sau nhận 409 và được tải lại.

**Hiệu năng:** `scripts/bench/scope.mjs` sinh 100.000 chứng từ, chuỗi sâu 4, 200 đơn vị, 2.000 người trên Postgres; đo
danh sách 20 dòng với từng phạm vi; ngân sách p95 50 ms. Nếu vượt thì đổi cách lưu trước khi làm giai đoạn sau, và ghi
lại. Tính lại mảng phạm vi khi tạo chứng từ: tối đa 3 truy vấn cho cả chuỗi.

## Giai đoạn 6+. Lọc, tìm kiếm, nhật ký bản 2 và sửa bảng dùng chung

Trạng thái: xong cả 6f tới 6l (2026-11-21).

Chủ dự án chốt các thiết kế dưới đây ngày 2026-11-21 và dặn làm xong trước giai đoạn 7. Thứ tự theo phụ thuộc: bảng
dùng chung trước vì mọi giao diện sau dựng trên nó; phần server của lọc và tìm trước giao diện; tìm trong danh sách
trước tìm kiếm chung vì tầng hai dùng lại cột `searchText` của tầng một; nhật ký bản 2 làm migration trước giao diện,
và giao diện của nó dùng lại nút Lọc và khoảng thời gian của 6i.

App chưa có loại chứng từ thật. Phần nào chỉ chạy trên chứng từ thì kiểm bằng loại giả A, B, C, D và danh mục X trong
`tests/` (server qua `createAppTest`, giao diện qua test client với phản hồi giả). Phần đó chưa bấm thử được trên
trình duyệt; mỗi mục ghi rõ.

Đã xong trước giai đoạn này, chỉ ghi nhận: Cài đặt hệ thống có tầng 2 sidebar
([sidebar.md](sidebar.md#cài-đặt-hệ-thống),
[build-decisions.md](build-decisions.md#cài-đặt-hệ-thống-có-tầng-2-2026-11-21)). Trang Nhật ký đổi ở 6k vẫn là một
mục của tầng 2, tab nằm trong trang.

### 6f. Sửa `DataTable` (đã giao cho session chính)

Session chính đang làm mục này. Ở đây chỉ ghi để kiểm lại khi đóng giai đoạn 6+.

**Làm:**

1. Kéo rộng một cột thì chỉ cột đó đổi; bảng rộng bằng tổng độ rộng các cột, thừa thì cuộn ngang, thiếu thì để trống
   bên phải, không giãn các cột khác.
2. Hộp "Cấu hình cột" hiện độ rộng thật của mọi cột, kể cả cột chưa từng kéo.
3. Sắp xếp: tiêu đề cột sắp được có dấu hiệu khi rê chuột; bấm tên cột để đi qua tăng, giảm, bỏ sắp xếp. Không có
   menu ▾ bên cạnh tên cột (chủ dự án bỏ, 2026-11-21).
4. Cột nào cũng sắp được (chủ dự án chốt lại 2026-11-21, thay cho bản trước chỉ sắp theo Tên). Trang Người dùng đọc
   route riêng `GET /api/erp/users`, nhận đúng bộ lọc của plugin Users và trả đúng dạng của nó; sắp theo Tên thì
   plugin tự chia trang, sắp theo Email, Trạng thái, Vai trò thì database lọc, sắp và chia trang, không giới hạn số
   người (`server/users/sorted-list.ts`). Tab Người dùng của Phân quyền nhận
   `sort` cho Tên, Đơn vị chính, Chức vụ (theo cấp: Trưởng, Phó, Nhân viên), Vai trò. Bảng Vai trò và Thành viên của
   đơn vị sắp ở trình duyệt vì đã có đủ dòng. Ngoại lệ duy nhất: cột thao tác của ma trận quyền, vì tiêu đề của nó là
   nút bật cả cột. Sắp xếp của Nhật ký làm ở 6j, vì API nhật ký đi trang bằng con trỏ.

**File:** `client/components/data-table/` (`data-table.tsx`, `column-header.tsx`, `sort-menu.tsx`,
`column-settings-dialog.tsx`, `column-settings.ts`), `client/pages/settings/users.tsx`,
`client/pages/settings/permissions/users-tab.tsx`, khoá dịch ở `client/locales/`.

**Kiểm khi đóng giai đoạn:** `tests/client/data-table-columns.test.tsx` và `tests/client/data-table.test.tsx` có test
cho độ rộng chỉ đổi một cột, độ rộng trong hộp cấu hình, bấm tiêu đề đi đủ ba trạng thái và không có menu ▾; test trang Người dùng
và tab Người dùng của Phân quyền gửi đúng `sort`, `order`. Bấm thử trên trình duyệt ở 1440px: kéo một cột, tải lại vẫn
giữ; rê chuột thấy dấu hiệu sắp xếp; cột không sắp được không có menu sắp xếp.

### 6g. Lọc nâng cao: phần server ([table.md](table.md#lọc-nâng-cao))

**Làm:**

- Sổ đăng ký: `DocumentFieldDefinition` thêm `filterable`. Cột chung lọc được sẵn: trạng thái, số chứng từ, ngày tạo,
  người phụ trách, đơn vị. Tôi tự chốt: server không biết cột nào hiện ở danh sách, nên loại chứng từ đánh `filterable`
  cho các trường nó đưa ra danh sách; trường của một nhóm thông tin vẫn lọc được với người có nhóm đó (giữ luật
  `FIELD_NOT_ALLOWED` hiện có).
- Dòng hàng: `DocumentTypeDefinition` thêm khai báo bảng dòng (bảng, khoá về chứng từ, các trường và trường nào lọc
  được). Hiện sổ đăng ký chưa có dòng hàng, nên đây là phần mới của khung; loại giả A có thêm bảng dòng trong
  `tests/server/documents-fixture.ts`.
- `server/documents/service.ts`: thêm `in`, `notIn` (tối đa 100 giá trị) cho trạng thái, người, đơn vị; giá trị `@me`
  của trường người được thay bằng người gọi ở server (tôi tự chốt: server hiểu ký hiệu này, để Xuất Excel ở giai đoạn 12
  và cách xem đã lưu sau này cùng một nghĩa); lọc đơn vị nhận cờ "gồm cả cấp dưới" và mở rộng bằng cây tổ chức đã có
  trong bộ nhớ (`OrganizationService`), không thêm truy vấn; điều kiện trên trường dòng hàng thành `EXISTS` sang bảng
  dòng; từ chối trường không khai báo `filterable` (lỗi 400 mới, ví dụ `FIELD_NOT_FILTERABLE`), không chỉ ẩn trên giao
  diện.
- `server/routes/documents.ts`: mở rộng `apiValidator()` và `describeRoute()` của `GET /api/documents/:type/records`
  cho phép mới và trường dòng hàng. Khoảng thời gian có sẵn do trình duyệt đổi thành hai điều kiện, server không cần
  biết tên khoảng.
- `.agents/rules/documents.md`: migration của loại chứng từ phải có index cho mọi trường lọc được, GIN trigram cho trường
  chữ trên Postgres, và index trên khoá về chứng từ cùng các trường lọc được của bảng dòng.

**Test:** mở rộng `tests/server/documents.test.ts` và `tests/server/documents-registry.test.ts`: `in`/`notIn` trên trạng
thái, người, đơn vị; `@me` của hai người khác nhau ra hai kết quả; đơn vị Phòng 2 gồm cấp dưới tới Phòng 5, tắt cờ thì
không; A có dòng hàng mặt hàng X khớp, A không có dòng nào khớp thì không; trường không khai báo bị 400; trường của nhóm
bị ẩn vẫn bị `FIELD_NOT_ALLOWED`; lọc trên trường dòng hàng không vượt phạm vi dữ liệu. Một test mới trong
`tests/database/` duyệt mọi loại đã đăng ký trên Postgres và đối chiếu trường lọc được với index thật.

**Hiệu năng:** test đếm truy vấn với 10 và 1.000 dòng vẫn cố định khi có lọc dòng hàng; `scripts/bench/scope.mjs` thêm
các ca `in` trạng thái, "chứa" trên trường chữ, `EXISTS` dòng hàng, cùng phạm vi Cá nhân; ngân sách p95 50 ms ở
100.000 chứng từ. Tổng vẫn đếm tối đa `TOTAL_CAP`.

**Chưa kiểm trên trình duyệt:** chỉ có loại giả; kiểm hết bằng test server.

### 6h. Tìm trong danh sách: phần server ([table.md](table.md#tìm-trong-danh-sách))

**Làm:**

- Sổ đăng ký: trường thêm `searchable`. Đăng ký từ chối trường `searchable` nằm trong một nhóm thông tin.
- Hàm bỏ dấu dùng chung (file mới, ví dụ `server/documents/search-text.ts`): NFD bỏ dấu, "đ" thành "d", viết thường,
  gộp khoảng trắng. Dùng cho cả cột lẫn chữ người dùng gõ.
- Cột `searchText` trên mỗi bảng chứng từ và danh mục: dịch vụ chứng từ ghi lại cột này trong cùng transaction mỗi lần
  tạo, sửa. Cột thêm vào `INTERNAL_COLUMNS` (không trả ra API, không lọc trực tiếp).
- Tham số `q` của `GET /api/documents/:type/records`: tách từ, mỗi từ một điều kiện "chứa" trên `searchText`, nối bằng
  VÀ, rồi VÀ với bộ lọc và phạm vi dữ liệu. Thứ tự khi chưa chọn sắp xếp: khớp đúng số chứng từ, rồi số hoặc tên bắt
  đầu bằng chữ gõ, rồi sắp xếp mặc định.
- `.agents/rules/documents.md`: migration của loại phải có `searchText` và index GIN trigram trên Postgres; cập nhật
  `DOCUMENT_COLUMNS`, `CATALOG_COLUMNS` và `createDocumentTable` của fixture.

**Test:** `tests/server/documents.test.ts`: "cong ty an phat" khớp "Công Ty An Phát" ở bất kỳ thứ tự từ nào; "đ" và
"d"; thiếu một từ thì không khớp; sửa bản ghi rồi tìm theo giá trị mới; giao dịch lỗi thì `searchText` không đổi; khớp
đúng số đứng đầu; có `sort` thì dùng `sort`; `q` cùng bộ lọc và phạm vi; khai báo `searchable` trên trường của nhóm bị
từ chối khi đăng ký.

**Hiệu năng:** `scope.mjs` thêm ca `q` một từ và ba từ ở 100.000 bản ghi, ngân sách p95 50 ms. Trigram không giúp được
từ dưới 3 ký tự; đo riêng ca này, vượt ngân sách thì ghi cách xử lý vào build-decisions.md trước khi làm 6i.

**Chưa kiểm trên trình duyệt:** như 6g.

### 6i. Giao diện lọc và tìm trong `DataTable`

Theo [table.md](table.md#lọc-nâng-cao) và [table.md](table.md#tìm-trong-danh-sách).

**Làm:**

- Nút "Lọc" trên thanh công cụ (đếm điều kiện, nút × xoá hết) mở popover điều kiện: chọn trường có tìm và chia hai nhóm
  (chứng từ, dòng hàng); phép so sánh theo kiểu trường; dòng thiếu giá trị đánh dấu chưa xong và chưa gửi; lọc nhanh
  hiện thành dòng trong popover và hai bên khớp nhau; ô lọc nhanh kiểu chữ có nút "chứa"/"bằng đúng".
- Khoảng thời gian có sẵn, tính theo múi giờ người xem; ô chọn người có "Tôi"; ô chọn đơn vị có "gồm cả đơn vị cấp
  dưới", mặc định bật.
- URL: `client/hooks/use-table-url-state.ts` thêm khoá bộ lọc và `q`; khoảng thời gian lưu bằng tên (`last30days`), "Tôi"
  lưu bằng ký hiệu; Back quay về bộ lọc trước.
- Điện thoại: dòng điều kiện nằm trong ngăn lọc hiện có (`DataTableFilterSheet`), có nút "Áp dụng"; ngăn lọc thôi ghi
  URL ngay khi đổi.
- Tìm: ô tìm chờ ngừng gõ 300ms, nút ×, phím `/` khi không đang gõ ở ô khác; trạng thái không có kết quả kèm nút "Xoá
  tìm kiếm và bộ lọc".
- Một trang danh sách chứng từ dùng chung, dựng popover từ khai báo trường của loại, để loại thật đầu tiên không phải
  viết lại. Tôi tự chốt: khai báo trường cho giao diện lấy từ một endpoint mô tả loại (mới, trong
  `server/routes/documents.ts`, chỉ trả trường người gọi được thấy), không sao chép sang client.

**File:** `client/components/data-table/` (`filters.tsx`, `search.tsx`, `data-table.tsx`, file mới cho popover và
khoảng thời gian), `client/hooks/use-table-url-state.ts`, `client/hooks/use-list-data.ts`, khoá dịch ở
`client/locales/{en-US,zh-CN,vi-VN}.ts`. Primitive còn thiếu (ví dụ `calendar`) thêm bằng `yes n | pnpm exec shadcn
add <name>`.

**Test:** test client mới từ `tests/client/page-harness.test.tsx` với phản hồi giả: thêm, sửa, xoá điều kiện gửi đúng
`filter`; lọc nhanh và popover khớp hai chiều; dòng thiếu giá trị không gửi; `last30days` mở lại hôm sau vẫn là 30
ngày; URL có "Tôi" không chứa mã người; điện thoại chỉ gửi khi bấm "Áp dụng"; `/` đưa focus vào ô tìm nhưng không khi
đang gõ ở ô khác; trống kết quả có nút xoá. `tests/client/app-locale-coverage.test.ts` qua.

**Hiệu năng:** mỗi lần áp điều kiện là một lần gọi danh sách; gõ trong ô giá trị chữ cũng chờ 300ms; không gọi khi
dòng chưa xong.

**Chưa kiểm trên trình duyệt:** trang danh sách chứng từ chỉ có khi có loại thật. Nút Lọc, popover và khoảng thời gian
được bấm thử thật ở trang Nhật ký (6k).

### 6j. Nhật ký bản 2: dữ liệu và server ([audit.md](audit.md#dữ-liệu-phác-thảo))

**Migration** mới trong `database/main/migrations/`, tiền tố ngày giờ sau `202611211400_create_role_profiles`, tự đủ
như mọi migration:

- Cột mới của `auditEvents` (tên dự kiến): `subsystem`, `module`, `actorAccount`, `actorUnitId`, `actorUnitName`,
  `actorUnits` (JSON: mã, tên, đơn vị chính), `searchText`.
- Index: (module, thời gian), (phân hệ, thời gian), (đơn vị người thực hiện, thời gian) theo audit.md; thêm
  (cột sắp, thời gian, mã) cho từng cột sắp được ở mục Sắp xếp dưới đây; GIN trigram trên `searchText` khi là
  Postgres.
- Điền lại dòng cũ: phân hệ và module theo hành động và loại đối tượng, bằng bảng ánh xạ viết thẳng trong migration
  (không import danh mục đang dùng); tài khoản theo người dùng hiện tại; `searchText` từ các cột sẵn có; đơn vị để trống.
  Cập nhật theo lô 1.000 dòng theo khoá chính để không khoá bảng 1 triệu dòng.
- `down` bỏ index rồi bỏ cột, theo thứ tự ngược.

**Ghi:** `server/audit/service.ts`: khai báo loại đối tượng thêm phân hệ và module; hành động không có loại đối tượng
(đăng nhập, đăng xuất, mật khẩu, khoá tài khoản) vào Cài đặt hệ thống › Tài khoản và đăng nhập; chứng từ lấy
`subsystem` của sổ đăng ký, module là chính loại. Tài khoản lấy từ người dùng của phiên; đơn vị chụp từ snapshot tổ
chức đã giải **trước** khi mở transaction (luật SQLite của `.agents/rules/documents.md`); API key ghi tên key, chủ key và
đơn vị của chủ key. Vẫn một câu INSERT, không đọc thêm.

**Đọc:** `server/routes/audit.ts` và `AuditService.list`:

- Lọc mới: phân hệ, module, người thực hiện (nhiều người), đơn vị kèm "gồm cấp dưới" (mở rộng bằng cây trong bộ nhớ),
  thao tác nhiều giá trị, loại thao tác, `q` (bỏ dấu như 6h, trên `searchText`). Bỏ ô gõ `objectType`/`objectId` khỏi
  giao diện; tham số vẫn giữ cho nút "Các thao tác khác trên đối tượng này".
- Danh sách cho ô Phân hệ / module: duyệt các module đã khai báo, mỗi module một `EXISTS … LIMIT 1` theo index (module,
  thời gian), lọc theo quyền; giữ trong bộ nhớ ngắn hạn.
- Sắp xếp: cột nào cũng sắp được (chủ dự án, 2026-11-21). Tham số `sort` nhận Thời gian, Module, Người thực hiện (theo
  tên chụp lúc ghi), Đơn vị (tên đơn vị chính chụp lúc ghi), Thao tác (theo mã, nên cùng thao tác đứng liền nhau nhưng
  không theo thứ tự chữ cái của tên tiếng Việt), Đối tượng (theo nhãn chụp lúc ghi), Kết quả, Nguồn, IP, Thiết bị (theo
  loại thiết bị rồi trình duyệt), kèm chiều. Mỗi cột một index (cột, thời gian, mã). Mặc định Thời gian mới nhất.
- Con trỏ mang (khoá sắp xếp, giá trị cột sắp, thời gian, mã) và chiều. "Sau" so sánh theo đúng chiều sắp; "Trước" đảo
  phép so sánh và thứ tự rồi lật lại kết quả; "Trang cuối" đọc ngược từ cuối không cần con trỏ. Con trỏ của một sắp
  xếp hay bộ lọc khác bị từ chối (400), giao diện về trang đầu.
- Tổng đếm tối đa 1.000 (`total`, `totalCapped`), như danh sách chứng từ.

**Test:** `tests/database/audit-migration.test.ts`: `up` và `down` trên database thật, điền lại đúng module cho từng
loại hành động, dòng cũ có đơn vị rỗng. `tests/server/audit.test.ts`: đơn vị chụp lúc làm không đổi khi người chuyển
phòng; người kiêm nhiệm đủ đơn vị, chính đứng đầu; "Hệ thống" không có tài khoản; API key ghi chủ key; lọc từng tham số
mới; sắp từng cột hai chiều, đi Sau rồi Trước trả đúng trang cũ, Trang cuối đúng; con trỏ lệch sắp xếp bị 400; ghi một
dòng vẫn là một câu INSERT (đếm truy vấn).

**Hiệu năng:** `scripts/bench/audit-1m.sql` thêm cột mới vào dữ liệu và đo: trang đầu, lọc module, lọc đơn vị gồm cấp
dưới, `q`, sắp theo người thực hiện có và không có lọc module, Trang cuối; ngân sách 100 ms. Sắp khác Thời gian mà vượt
ngân sách khi có lọc thì bắt chọn khoảng thời gian, ghi vào build-decisions.md. Đo thời gian migration điền lại trên 1
triệu dòng.

### 6k. Nhật ký bản 2: giao diện ([audit.md](audit.md#giao-diện))

**Làm:** hai tab Hoạt động và Thời hạn lưu, mô tả trang mới; ô Phân hệ / module (danh sách nhóm theo phân hệ, có tìm,
không dùng cây); thanh lọc một hàng (tìm, Khoảng thời gian, Người thực hiện, nút Lọc của 6i với Đơn vị, Thao tác, Loại
thao tác, Kết quả, Nguồn, IP; hai nút bật tắt Đăng nhập sai, Bị từ chối quyền); bảng với cột Module và Người thực hiện
hai dòng, cột ẩn sẵn, Kết quả chỉ tô màu khi bị từ chối hoặc lỗi, Đối tượng không hiện mã nội bộ; sắp xếp Thời gian,
và mọi cột còn lại bằng bấm tiêu đề như 6f; phân trang chung của `DataTable` (bỏ "Mới hơn", "Cũ hơn"; "Hơn
1.000 dòng" thì tắt Trang cuối và gợi ý thu hẹp thời gian); ngăn "Chi tiết thao tác" với phần "Thông tin kỹ thuật" gập
sẵn; đổi từ ngữ theo bảng "Cách dùng từ"; mọi bộ lọc và sắp xếp trên URL.

**File:** `client/pages/settings/audit/` (`events.tsx`, `event-detail.tsx`, `labels.ts`, `model.ts`, `retention.tsx`,
`routes.ts`), khoá dịch ở `client/locales/`. Tên tab mới cần nhãn quyền trang: kiểm
`client/pages/settings/page-permission-titles.ts`, không đổi mã route hay quyền.

**Test:** `tests/client/audit-pages.test.tsx` cho từng ô lọc gửi đúng tham số, cột Module ẩn khi đã chọn một module,
Trước/Sau/Trang cuối dùng con trỏ, "Hơn 1.000 dòng"; độ phủ bản dịch bắt được mã thao tác chưa có tên;
`tests/client/page-permission-titles.test.ts` qua.

**Kiểm trên trình duyệt:** làm được vì trang đã có dữ liệu thật: lọc theo Cài đặt hệ thống › Phân quyền sau khi sửa
một vai trò; lọc Đăng nhập sai sau khi gõ sai mật khẩu; chọn 7 ngày qua; sắp theo Người thực hiện rồi đi Sau, Trước;
mở chi tiết; điện thoại 390px có ô Phân hệ / module đứng đầu ngăn lọc. Module của chứng từ chỉ kiểm bằng test vì chưa
có loại thật.

### 6l. Tìm kiếm chung ([sidebar.md](sidebar.md#tìm-kiếm-chung))

**Server:** route mới `server/routes/search.ts` (ví dụ `GET /api/search`, `auth.required()`, `apiValidator()`,
`describeRoute()`), phần xử lý ở `server/documents/` (file mới). Chỉ chạy trên các loại người gọi được xem và cho phép
tìm chung; gọi đúng đường đọc danh sách của dịch vụ chứng từ với `q`, mỗi loại tối đa 5 kết quả; Postgres chạy song
song, SQLite lần lượt; mỗi loại có giới hạn thời gian (tôi tự chốt 500 ms, kèm `statement_timeout` cục bộ trên Postgres
để truy vấn thật sự dừng), quá giờ thì trả loại đó là chưa tải xong. Có cả kết quả "khớp đúng một số chứng từ" cho dòng
Mở chứng từ. Sổ đăng ký thêm cờ cho phép tìm chung, mặc định bật.

**Giao diện:**

- Primitive `command` của shadcn/ui thêm bằng CLI (`yes n | pnpm exec shadcn add command`), không tự viết.
- Bảng lệnh: Ctrl+K/Cmd+K và nút Tìm kiếm trên thanh icon (`client/layouts/components/module-rail.tsx`), nút ở header
  trên điện thoại (`layout-header.tsx`); sáu nhóm theo đúng thứ tự thiết kế; gần đây lưu trong trình duyệt theo từng
  người (hook mới ở `client/hooks/`, bọc try/catch); 2 ký tự và 200ms; trang và "Tạo …" lọc ngay trên máy từ danh mục
  route đã lọc theo quyền; focus trở về chỗ cũ khi đóng. Thành phần mới ở `client/components/`.
- Trang `/search`: khai trong `client/routes.ts` có `authz`, nhãn quyền trang, component ở `client/pages/search/`
  (mới); tab Tất cả và mỗi loại một tab, bảng `DataTable` có phân trang, nút "Mở trong danh sách" mang `q`, chữ khớp in
  đậm.

**Test:** `tests/server/` (file mới): người không xem được loại B không có nhóm B; phạm vi dữ liệu và nhóm ẩn áp như
danh sách; loại quá giờ báo chưa tải xong mà các loại khác vẫn trả; chưa đăng nhập 401. Test client: thứ tự nhóm, bàn
phím, gần đây tách theo người, dòng "Tìm '…' trong <danh sách>" điền `q`, trang `/search` giữ `q` và `type` khi tải lại.

**Hiệu năng:** mỗi loại dùng `searchText` có index của 6h, không quét bảng; đo endpoint với 10 loại giả trên Postgres,
ngân sách dưới 1 giây kể cả khi một loại bị làm chậm.

**Kiểm trên trình duyệt:** Ctrl+K, nhóm Trang, phím tắt và focus kiểm được ngay. Nhóm Chứng từ, Mở chứng từ, Tạo mới và
trang `/search` có kết quả chỉ kiểm bằng test cho tới khi có loại thật.

### Đóng giai đoạn 6+

Kiểm lại từng điểm của 6f do session chính làm; chạy test theo phạm vi các file đã đổi của 6g–6l, typecheck và lint các
file đó; ghi chỗ lệch thiết kế và các giả định "tôi tự chốt" ở trên vào build-decisions.md; cập nhật dòng "Trạng thái"
và "Đã chốt" của table.md, sidebar.md, audit.md; liệt kê phần chưa bấm thử được vì chưa có loại chứng từ thật.

## Giai đoạn 7. Đánh số chứng từ ([numbering.md](numbering.md))

Trạng thái: xong cả server và trang quản trị (2026-11-21).

**Dữ liệu:** `numberingSeries` (loại, mẫu, điều kiện JSON, thứ tự, đặt lại, đang dùng, đã cấp số chưa),
`numberingCounters` (mẫu, khoá kỳ, mã đơn vị hoặc rỗng, số cuối; không trùng bộ ba), `numberingSettings` (loại, cho nhập
số tay).

**Cấp số:** trong giao dịch lưu chứng từ: chọn mẫu đầu tiên thoả điều kiện; tính khoá kỳ theo ngày chứng từ; tăng bộ đếm
bằng một câu cập nhật nguyên tử (Postgres `UPDATE … RETURNING`, có khoá dòng; tạo dòng bộ đếm bằng chèn có xử lý trùng);
dựng số; nếu số đã có (do nhập tay) thì tăng tiếp; ràng buộc không trùng `(loại, number)` là chốt cuối.

**Tình huống:** 50 giao dịch song song cấp số cùng mẫu không trùng, không nhảy số khi không lỗi; sang năm mới về 1; mẫu
có `{DV}` mỗi đơn vị một dãy; mẫu theo điều kiện Trường K = X; số tay trùng bị từ chối; số tay A-2026-0043 rồi tự cấp
thì bỏ qua 0043; đặt số tiếp theo thấp hơn số lớn nhất đã dùng bị từ chối; hai mẫu có cùng phần chữ cố định bị chặn khi
lưu; mẫu đã cấp số không xoá được; xem trước số tiếp theo không làm tăng bộ đếm; danh mục để trống mã thì tự cấp.

**Hiệu năng:** cấp số thêm tối đa 2 truy vấn vào giao dịch lưu; giữ khoá dòng bộ đếm ngắn nhất có thể (cấp số là bước
cuối trước khi chèn chứng từ).

## Giai đoạn 8. Quy trình chứng từ ([process.md](process.md))

Trạng thái: xong (2026-11-21); giao diện Quy trình làm cùng giai đoạn 9.

**Bộ máy:** dùng `@nocobase/lifecycle` cho phần duyệt chung (Nháp, Đang duyệt, Bị trả lại, Đã duyệt, Đã huỷ) và phần thực
hiện riêng (Đang thực hiện, Tạm dừng, Hoàn tất, Đã đóng). Bước tự chuyển do hệ thống làm, ghi "Hệ thống" kèm chứng từ
gây ra.

**Dịch vụ chứng từ chung:** tạo (cấp số, điền đơn vị chính, người phụ trách là người tạo, chụp phiên bản tham số), sửa
(chỉ Nháp, Bị trả lại), xoá (chỉ Nháp, Bị trả lại, số không dùng lại), huỷ (luật Huỷ), đóng, nhân bản (bản mới hoàn toàn),
đổi người phụ trách, lập từ nguồn (khoá dòng nguồn, trừ mọi chứng từ dưới chưa huỷ, cho vượt theo tham số), tiến độ (chỉ
tính chứng từ dưới từ Đã duyệt), tự chuyển Đang thực hiện/Hoàn tất/quay về.

**Tham số:** `processParameterVersions` (loại, phiên bản, giá trị JSON, người lưu, lúc lưu); chứng từ giữ phiên bản lúc
tạo; đổi tham số ghi nhật ký cũ → mới.

**Việc kéo theo:** khai trong code; chạy sau khi bước chuyển lưu xong, qua hàng việc nền có thử lại; lỗi hẳn thì hiện ở
Lịch sử chạy, nút "Chạy lại".

**Giao diện:** Cài đặt hệ thống → Quy trình, ba tab: Quy trình (mỗi loại một dòng; sơ đồ, tham số, các luồng, Phân việc,
phiên bản tham số), Luồng duyệt (giai đoạn 9), Lịch sử chạy (lọc theo loại, bước, lần duyệt đang chờ; chỉ chứng từ người
xem thấy được). Năm quyền quản trị. (Sau này: bốn tab, Uỷ quyền tách thành tab riêng; xem
[build-decisions.md](build-decisions.md#giai-đoạn-9-bộ-duyệt-giao-diện).)

**Tình huống:** bảng trạng thái × thao tác (Xoá, Huỷ, Đóng, Sửa, Lập tiếp) đối chiếu từng ô với process.md; A có 100, B1
lập 60 nháp thì B2 mặc định 40; hai người lập B cùng lúc mỗi người 60 thì một người bị từ chối; vượt 5% khi tham số cho
phép; lập B đầu tiên thì A sang Đang thực hiện; huỷ mọi B thì A về Đã duyệt; A Hoàn tất rồi huỷ một B thì về Đang thực
hiện; Tạm dừng thì không lập B mới, Tiếp tục về đúng bước; đổi tham số sau khi tạo A không đổi luật của A; việc kéo theo
lỗi 3 lần rồi Chạy lại thành công; nhân bản A đã huỷ ra số mới, Nháp, không có liên kết nguồn.

**Hiệu năng:** tính tiến độ bằng một truy vấn tổng theo nhóm cho mọi lượng theo dõi; cột tiến độ lưu sẵn trên chứng từ
(cập nhật khi chứng từ dưới đổi trạng thái) để bảng lọc và sắp xếp được mà không tính lại.

## Giai đoạn 9. Bộ duyệt ([approval.md](approval.md))

Trạng thái: xong cả server và giao diện (2026-11-21).

**Dữ liệu:** `approvalFlows`, `approvalFlowVersions` (JSON, không sửa), `approvalRuns`, `approvalTasks`,
`approvalDelegations`; chỉ mục `approvalTasks(assigneeId, status)`, `(status, dueAt)`, `(status, remindAt)`,
`(runId)`.

**Bộ máy:** chọn luồng đầu tiên thoả điều kiện; xét điều kiện vào cấp lúc gửi; chụp người duyệt của mọi cấp lúc gửi; nhóm
song song, bốn cách quyết; sáu nguồn người duyệt kèm lọc "đồng thời giữ vai trò"; loại người gửi; người duyệt trùng tự
ghi đã duyệt; trả về bốn kiểu; gửi lại hai kiểu; thêm trước/sau/cùng; chuyển; cho ý kiến; rút lại; huỷ; uỷ quyền một bước;
quét hạn mỗi phút với bốn cách xử lý; thông báo theo bảng của approval.md, mã chống gửi trùng mỗi việc.

**Giao diện:** Hộp thư mục Việc duyệt (Chờ tôi duyệt, Tôi đã xử lý, Tôi đã gửi; lọc loại, quá hạn; ngăn chi tiết; Duyệt,
Từ chối; Uỷ quyền); khối Tiến trình duyệt; tab Luồng duyệt (danh sách theo loại, cấp xếp dọc kéo đổi thứ tự, sơ đồ, lịch
sử phiên bản, Uỷ quyền hộ). (Sau này: các cấp đổi thứ tự bằng nút Lên/Xuống, không kéo thả; Uỷ quyền hộ là tab riêng; xem
[build-decisions.md](build-decisions.md#giai-đoạn-9-bộ-duyệt-giao-diện).)

**Tình huống:** ví dụ "chứng từ loại A 80 triệu" từng bước; ví dụ bốn nhóm của mục "Nhóm trong cấp"; luồng không cấp nào
thì duyệt ngay, nút "Xác nhận"; mọi cấp bị bỏ qua thì duyệt ngay; nhóm "Lần lượt" giao từng người; Đủ 2/3 có 2 người từ
chối thì cấp bị từ chối; người nằm trong hai nhóm chỉ một việc; người gửi là người duyệt duy nhất thì xử lý như không tìm
được; uỷ quyền X đang uỷ quyền tiếp cho Y thì dừng ở X; X là người gửi thì việc giữ lại; rút lại khi chưa ai quyết, bị
chặn khi đã có người quyết; huỷ trong lúc duyệt thì việc chờ sang Đã huỷ; sửa luồng trong lúc đang chạy không ảnh hưởng
lần duyệt; quá hạn với bốn cách xử lý; hai người cùng bấm Duyệt cùng một việc thì chỉ một lần có hiệu lực; thông báo
không chứa trường của nhóm thông tin.

**Hiệu năng:** đếm việc chờ của Hộp thư là một truy vấn có chỉ mục; gửi duyệt với 4 cấp, 10 người duyệt tối đa 15 truy
vấn; quét hạn theo lô 500.

## Giai đoạn 10. Phân việc ([assignment.md](assignment.md))

Trạng thái: xong (2026-11-21). Theo kế hoạch chưa làm tách theo số lượng và báo cáo khối lượng việc.

**Dữ liệu:** `workSteps` và `workStepVersions`; `workItems` (bước, nguồn, dòng, đơn vị giữ, người được giao, trạng thái,
lúc đến, hạn chia, hạn làm, chứng từ dưới); cột nhận việc trên `orgUnits`; `orgUnitDispatchers`, `orgUnitAutoAssignees`;
chỉ mục `workItems(holderUnitId, status)`, `(assigneeId, status)`, `(status, dueAt)`.

**Bộ máy:** sinh việc khi nguồn tới bước; bốn cách nhận, lồng qua đơn vị trực thuộc; xoay vòng giữ vị trí trên đơn vị
(khoá dòng đơn vị); ít việc nhất đếm mọi việc chưa xong; chia, tự làm, nhận (khoá dòng việc, người sau thấy "đã có người
nhận"), trả lại, chia lại, tách dòng; xong khi lập chứng từ dưới; nguồn huỷ/đóng thì việc huỷ; nguồn tạm dừng thì chưa
lập được; người rời đơn vị hoặc bị tắt thì việc về hàng chờ; cập nhật `viewerUserIds`, `workUnitIds` của nguồn; hạn và
nhắc; thông báo theo bảng của assignment.md.

**Còn mở, tự chốt:** giao thẳng cho người đang nghỉ thì đi theo uỷ quyền duyệt của họ nếu đang có (một bước), không thì
vào người đó; chưa làm tách theo số lượng; chưa làm báo cáo khối lượng việc. Ghi vào build-decisions.md.

**Giao diện:** Hộp thư: việc được giao cạnh việc duyệt ("Lập B", "Trả lại"), tab Hàng chờ (bảng, lọc đơn vị, Chia cho…
kèm số việc chưa xong, Tự làm, Tách dòng, Nhận); tab Nhận việc ở Tổ chức; mục Phân việc ở Quy trình.

**Tình huống:** ví dụ A-001 → Phòng 1 → Tổ 1 → Hùng; giao thẳng cho Mai; chia tự động xoay vòng ba người; ít việc nhất
khi hai người bằng nhau thì theo thứ tự cố định; Hàng chờ chung hai người bấm Nhận cùng lúc; trả lại về hàng chờ đơn vị đã
giao; người không được giao không thấy loại B trong "Tạo ▾"; người được giao xem được nguồn dù vai trò không có Xem.

## Giai đoạn 11. Khuôn trang chi tiết ([record-page.md](record-page.md))

Trạng thái: xong (2026-11-21) thành component `RecordPage`; chưa trang thật nào dùng.

**Làm:** `RecordPage` (header, hàng tab theo `detailTab`, cột phải 280 px, khối gập dưới `md`); khối Tóm tắt, Thao tác
nhanh, Tiến độ, Tiến trình duyệt, Chứng từ liên quan (kèm "Không có quyền xem" và việc chưa xong), Người phụ trách, Tệp
đính kèm, Người tạo/sửa cuối; Bình luận (bảng `recordComments`, nhắc tên); Hoạt động (đọc từ nhật ký, câu "Lan đã đổi …").

**Tình huống:** tab trong URL; lỗi ở tab ẩn có chấm đỏ và tự chuyển tab; rời trang khi chưa lưu thì hỏi; chứng từ Đang
duyệt chỉ đọc; người duyệt thấy Duyệt và Từ chối thay nút chính.

**Hiệu năng:** một lần gọi lấy chứng từ kèm các khối nhẹ; Hoạt động và Bình luận tải riêng, phân trang.

## Giai đoạn 12. Nhập và xuất Excel ([permissions.md](permissions.md#5-xuất-excel))

Trạng thái: xong (2026-11-21). Đạt hai ngân sách. Lần đo đầu nhập 5.000 dòng sát ngưỡng (khoảng 100 giây so với 120
giây); sau đợt tối ưu nhập 5.000 dòng danh mục còn 29 giây trên Postgres và 42 giây trên SQLite, 5.000 chứng từ có
dòng hàng 59 và 69 giây ([build-decisions.md](build-decisions.md#đợt-tối-ưu-nhập-và-xuất-cho-postgres-2026-11-21)); chưa làm câu "từ lần nhập #N" trong Hoạt động, ánh xạ giá trị tham chiếu sai, dừng lần nhập đang chạy.

**Làm:** thư viện `exceljs` vào `dependencies`; xuất theo phạm vi, nhóm, bộ lọc, cột đang dùng, chọn dòng/trang/toàn bộ;
"Xuất để sửa"; nhập theo mã, xem trước cũ → mới, chạy nền có tiến độ, lịch sử nhập, hoàn tác; nhật ký một dòng cho lần
nhập và một dòng cho mỗi bản ghi; xuất nhật ký.

**Tình huống:** cột nhóm bị ẩn không có trong file mẫu và file xuất; ô trống giữ giá trị cũ; một dòng hàng lỗi thì cả
chứng từ bị bỏ; chứng từ đã gửi duyệt không cập nhật được; hoàn tác bỏ qua bản ghi đã bị sửa tiếp và nêu lý do; 5.001
dòng bị từ chối.

**Hiệu năng:** xuất 100.000 dòng với bộ nhớ tăng dưới 100 MB; nhập 5.000 dòng dưới 2 phút trên máy dev.

## Giai đoạn 13. Khép lại

Trạng thái: xong (2026-11-21). Kết quả kiểm và phần chưa kiểm được ở
[decisions-summary.md](decisions-summary.md) và [build-decisions.md](build-decisions.md) mục "Giai đoạn 13".

Ghi [build-decisions.md](build-decisions.md); cập nhật trạng thái các tài liệu thiết kế; ghi hướng dẫn cho agent sau vào
`.agents/rules/` kèm mục lục trong `AGENTS.md`; chạy test theo phạm vi, typecheck, lint các file đã đổi; báo những gì chưa
kiểm được.
