# Những quyết định trong lúc build phần nền

Chủ dự án giao quyền tự quyết toàn bộ (2026-11-21) và dặn không dừng để hỏi. File này ghi lại mọi chỗ mình đã tự chốt,
để chủ dự án đọc lại và sửa nếu không đồng ý. Kế hoạch ở [build-plan.md](build-plan.md).

## Chung

- Sao lưu trước khi sửa: `/root/jobs/backups/erp2-baseline-20261121.tar.gz` (mã nguồn, không gồm `node_modules`,
  `storage`) và `/root/jobs/backups/database-baseline.sqlite`.
- Thư mục dự án không phải repo git, nên không dùng worktree; các phần làm tuần tự trên cùng cây thư mục. (Sau này dự
  án đã là repo git.)
- Không bật SigNoz trên máy dev (chủ dự án, 2026-11-21: "chưa cần bật signoz để thử"; máy cũng chỉ còn khoảng 1 GB RAM
  trống). Ba việc chạy thử đầu dùng bộ thu OpenTelemetry ghi ra file; việc thứ tư kiểm trên mã nguồn SigNoz.
- Hướng dẫn trong `.agents/skills/` lại có đoạn bảo dùng plugin duyệt thương mại (bị đồng bộ trả về). Không theo đoạn
  đó, vì approval.md đã chốt bộ duyệt riêng trên `@nocobase/lifecycle`. Không xoá lại đoạn đó vì lần này không được
  yêu cầu.

## Giai đoạn 0. Bốn việc chạy thử

Kết quả chi tiết ở [logging.md](logging.md#đã-thử-2026-11-21). Những chỗ mình tự chốt:

- Chạy thử trên Postgres 17 trong Docker (`erp2-spike-pg`, cổng `127.0.0.1:55432`) thay vì SQLite đang dùng, vì thiết kế
  nhắm Postgres và phần đo truy vấn chỉ có ý nghĩa trên Postgres.
- Tắt phần đo knex, fs, dns, net; phần đo pg chỉ ghi truy vấn nằm trong một yêu cầu. Lý do: knex lặp lại từng truy vấn,
  còn các việc nền sinh hàng loạt trace rỗng.
- Số đo độ trễ (p95 thêm khoảng 1 ms tuần tự, 6 ms khi 10 yêu cầu cùng lúc, giảm khoảng 4% số yêu cầu mỗi giây) coi là
  chấp nhận được, giữ SDK bật mặc định.
- Email cảnh báo bỏ dòng "3 mã yêu cầu gần nhất" vì SigNoz không làm được; thay bằng liên kết mở các trace liên quan.
- Việc thứ tư giao cho một agent phụ đọc mã nguồn SigNoz v0.151.0; mã nguồn tải về nằm trong scratchpad của phiên này,
  không vào dự án.

## Giai đoạn 1. Log kỹ thuật trong app

- **Cách nạp SDK.** `server/telemetry/instrument.ts`, nạp bằng `--import` trong Dockerfile và PM2. File chỉ bật SDK
  trong tiến trình chạy server (`standalone.ts`, `standalone.js` hoặc `nocobase start`), nên đặt nó trong
  `NODE_OPTIONS` không làm Vite hay các lệnh CLI khác nạp SDK. `pnpm dev` chưa bật sẵn SDK; muốn thử khi dev thì chạy
  `NODE_OPTIONS="--import tsx --import ./server/telemetry/instrument.ts" pnpm dev`. Lý do: không sửa lệnh dev của
  template.
- **Một mã cho cả ba nơi.** Middleware `server/telemetry/middleware.ts` đặt mã trace làm `requestId` trước bộ ghi log
  request, nên log, header `x-request-id`, thân lỗi và (từ giai đoạn 3) nhật ký cùng một mã. Không có trace (SDK tắt)
  thì vẫn sinh UUID như cũ. Đây là chỗ sửa `server/app.ts` của template, có ghi chú trong code.
- **Mã người dùng trong log.** Mỗi dòng log của một yêu cầu đã đăng nhập có `user_id`, `session_id`, `api_key` (nếu
  dùng API key). Không ghi tên hay email.
- **Yêu cầu chậm.** Quá 1 giây thì ghi mức cảnh báo. Bỏ qua các đường dẫn có `export`, `import`, `files`,
  `attachments`, `storage`, `download`, `upload`, `realtime`; span của chúng mang `erp.long_running=true` để cảnh báo
  p95 bỏ ra.
- **Lỗi trình duyệt.** `POST /api/clientErrors`: bắt buộc đăng nhập, thân tối đa 16 KB, 30 lần mỗi phút mỗi người (đếm
  trong tiến trình, vì app chạy một máy), các trường cố định, trường lạ bị từ chối. Trình duyệt gửi mỗi lỗi một lần mỗi
  phiên, tối đa 20 lỗi mỗi lần tải trang, bỏ phần query của đường dẫn. Không gửi giá trị trường hay chữ người dùng gõ.
- **"Mã lỗi" trên màn hình.** Toast lỗi có `requestId` hiện "Mã lỗi: …" và nút sao chép. Khung báo lỗi của các trang cài
  đặt cũng hiện mã. Sửa kèm một lỗi có sẵn: toaster tính mức ưu tiên trên mô tả gốc, nên toast có nút bên trong vẫn bị
  coi là "khẩn" và nút bị ẩn khỏi trình đọc màn hình.
- **Bộ thu.** `ops/otel-collector/config.yaml`: nhận OTLP/HTTP, đọc `storage/logs/*.log`, gắn nhãn bản cài, gửi tới
  `SIGNOZ_OTLP_ENDPOINT`, giữ hàng chờ trên đĩa tối đa 6 giờ khi SigNoz không với tới, giới hạn bộ nhớ 200 MB. Đã chạy
  thật: một dòng log đi qua bộ thu ra đủ nhãn, đúng mức và đúng mã trace.
- **Thiếu nhãn thì không chạy.** Collector tự nó sẽ chạy với nhãn rỗng, nên việc chặn đặt ở `ops/docker-compose.yml`:
  thiếu `ERP_CUSTOMER`, `ERP_PROJECT`, `ERP_ENVIRONMENT`, `ERP_SERVER_IP` hoặc `SIGNOZ_OTLP_ENDPOINT` thì `docker
compose` dừng và nêu tên biến. Chạy bộ thu ngoài compose thì không có lớp chặn này.
- **Cảnh báo.** `ops/signoz/alerts.mjs` khai năm cảnh báo bằng PromQL, kênh email, mẫu tiêu đề và nội dung; chạy lại thì
  cập nhật đúng chỗ. Cảnh báo "có lỗi mức error" dựa trên số đo `erp.log.errors` do bộ thu đếm từ log. Cảnh báo "mất dữ
  liệu" dựa trên số đo vòng lặp sự kiện vì số đo này gửi đều 15 giây một lần kể cả khi không ai dùng app. Cảnh báo đĩa
  cần bộ thu trên máy SigNoz có phần đo máy chủ (hostmetrics).
- **Chưa kiểm được:** chưa nạp cảnh báo vào một SigNoz đang chạy; câu PromQL và mẫu email mới kiểm theo mã nguồn và
  tài liệu SigNoz.
- Thêm vào `dependencies`: `@pydantic/logfire-node@0.24.0`, `import-in-the-middle@3.6.0` và các gói
  `@opentelemetry/*` (api, sdk-trace-base, sdk-metrics, hai bộ xuất OTLP proto, instrumentation). Thêm vào
  `devDependencies`: `@opentelemetry/context-async-hooks` (test), `yaml` (test đọc cấu hình bộ thu).

## Giai đoạn 2. Nền tảng

- **Gỡ luật chia sẻ và quyền mặc định** bằng `pnpm nocobase plugin remove` (gỡ gói, bỏ khỏi `server/plugins.ts`,
  `client/plugins.ts`) và bỏ khỏi `server/config/authorization.ts`. Xoá kèm trang "Phạm vi mặc định" mà template chuẩn bị
  sẵn: `client/pages/settings/default-access.tsx`, `default-access-form.tsx`, `default-access-model.ts`,
  `client/components/default-access-editor.tsx` và ba file test của chúng. Không khôi phục từ dự án được, nhưng còn trong
  bản sao lưu `/root/jobs/backups/erp2-baseline-20261121.tar.gz`.
- **Sửa test của template cho khớp:** các test ghim danh sách trang, quyền trang, nhóm cài đặt nay có Người dùng, Phân
  quyền và không có trang đăng ký, Phạm vi mặc định. Test tab của Phân quyền chỉ còn phần cơ chế chung (giữ bản nháp khi
  kiểm quyền lại, hỏi khi rời trang); phần chuyển giữa hai tab bỏ đi vì giờ chỉ còn một tab. Module Phân quyền bốn tab ở
  giai đoạn 6 có test tab riêng. Test phát lại thao tác của Phạm vi mặc định bỏ theo plugin.
- **Đăng ký trang Người dùng và Vai trò** có sẵn của template (`client/pages/settings/routes.ts`) vào `client/routes.ts`.
- **Tắt tự đăng ký:** `disableSignUp` trong `server/config/auth.ts`; không khai báo trang `/register` nữa (file trang vẫn
  để đó, không dùng); trang đăng nhập tự ẩn liên kết đăng ký vì nó đọc cấu hình server.
- **API key chỉ quản trị gốc tạo và sửa** (`server/security/api-key-guard.ts`). "Quản trị" ở đây là người có quyền
  không giới hạn (vai trò gốc). Người khác vẫn xem và xoá được key của chính mình (plugin cho phép), chỉ không tạo hay
  sửa được. Lý do chọn mức "quyền không giới hạn" thay vì một quyền riêng: chưa có module quản lý key; khi có thì đổi
  thành một mục cài đặt riêng.
- **Chặn key đổi lấy phiên:** yêu cầu có header `x-api-key` tới `/api/auth/list-sessions` bị từ chối (403), theo đúng
  cách Skill của plugin API Keys khuyên. Key vẫn gọi API bình thường.
- **`@nocobase/db-postgres`**: ghi nhầm ở đây là đã nằm sẵn trong `dependencies`. Thật ra nó nằm trong
  `devDependencies`; giai đoạn 3 mới chuyển sang `dependencies` (xem dưới).
- **Proxy tin cậy:** không làm ở giai đoạn này vì app-server không có khái niệm đó; làm ở giai đoạn 3 cùng việc lấy IP
  cho nhật ký (biến `TRUSTED_PROXIES`).
- **Manifest:** `public/assets/manifest.json` (2026-11-23: chuyển từ `public/manifest.webmanifest`, vì bản build chỉ
  gửi tệp dưới `/main/assets/`, mọi đường khác trả `index.html`, nên manifest ở gốc bị trả HTML; `pnpm dev` không lộ lỗi
  này vì Vite gửi cả `public/`; test ở `tests/project/web-manifest.test.ts`), ba icon vuông (180, 192, 512) tạo từ logo có sẵn bằng
  `scripts/make-app-icons.mjs` (máy không có công cụ xử lý ảnh nên viết script chỉ dùng thư viện có sẵn của Node).
  Đường dẫn trong manifest để tương đối nên chạy được dưới `/main` (`start_url`, `scope` là `../`, tức gốc app nhìn từ
  `/assets/`). Tên hiển thị tạm là "ERP"; đổi khi có tên sản phẩm.

## Giai đoạn 3. Nhật ký hệ thống

**Dữ liệu**

- Hai bảng `auditEvents` và `auditRetention` trong một migration (`202611211000_create_audit`). Seed
  `202611211001_audit_retention` tạo bốn nhóm "lâu dài", chỉ khi dòng đó chưa có.
- **Không chia bảng theo tháng.** Collection Builder không có lệnh chia bảng; đo trên 1 triệu dòng thì chỉ mục là đủ (số
  đo ở dưới). Ngoài bốn chỉ mục của audit.md, thêm ba:
  - (thời gian, mã): trang đầu và xoá theo hạn;
  - (phiên, thời gian): nút "Các thao tác khác trong phiên này";
  - (hành động, kết quả, thời gian): hai bộ lọc có sẵn "Đăng nhập sai" và "Bị từ chối quyền".
- Mã dòng là snowflake dạng chuỗi, lấy từ dịch vụ sinh mã của app.
- Thời gian lưu đến mili giây.
- `changes` là JSON gồm:
  - `fields`: trường cũ → mới;
  - `rows`: dòng con thêm, bớt, sửa;
  - `snapshot`: nội dung lúc xoá;
  - `secrets`: tên của bí mật đã đổi, không có giá trị;
  - `details`: thông tin khác, ví dụ số dòng đã xoá theo hạn.

**Ghi**

- Một dịch vụ duy nhất, `server/audit/service.ts`.
  - `record(connection, …)` ghi bằng kết nối giao dịch của người gọi: một câu INSERT, không đọc lại.
  - `recordStandalone(…)` ghi lần bị từ chối và lần đăng nhập sai, vì không có thay đổi nào đi kèm.
- Người làm, IP, thiết bị, phiên và mã yêu cầu được lấy từ ngữ cảnh yêu cầu phía server. Ngữ cảnh này mở rộng từ kho ngữ
  cảnh của phần telemetry, nên trùng `requestId` với log và trace.
- **IP:** biến `TRUSTED_PROXIES` liệt kê địa chỉ hoặc dải CIDR, ví dụ `127.0.0.1,10.0.0.0/8`
  (`server/security/client-address.ts`).
  - `X-Forwarded-For` chỉ được đọc khi chính kết nối đến từ một proxy trong danh sách đó.
  - Chuỗi proxy được đọc từ phải sang trái, bỏ qua các proxy tin cậy.
  - Không khai báo biến thì app chỉ lấy IP của kết nối.
  - Bản chạy thật sau Nginx phải khai báo biến này, nếu không mọi dòng sẽ mang IP của Nginx.
- **User-Agent:** tự viết một bộ tách nhỏ (`server/audit/user-agent.ts`), không thêm thư viện.
  - Nhận các trình duyệt và hệ điều hành văn phòng hay dùng, kể cả Cốc Cốc và Zalo.
  - Chuỗi gốc vẫn được giữ, nên sau này có thể tách lại bằng bộ tốt hơn.
- **Đường ghi của plugin.** Đăng nhập, đăng xuất, đổi và đặt lại mật khẩu, thu hồi phiên, tạo và sửa người dùng, API
  key và phân quyền đều do plugin tự trả lời. App không chen được vào giao dịch của plugin, nên ghi bằng một middleware
  HTTP chạy sau khi plugin đã trả lời thành công (`server/audit/http-middleware.ts`).
  - Đây là chỗ lệch với "ghi cùng giao dịch" của audit.md. Nếu ghi nhật ký lỗi thì thay đổi vẫn đã lưu; lỗi được ghi
    vào log để vận hành biết. (Sau này, 2026-11-22: thay bằng hộp chờ `auditOutbox`, không ghi được dòng chờ thì thao
    tác quản trị bị từ chối 503; xem [mục làm chặt nhật ký của plugin](#làm-chặt-sau-khép-lại-2026-11-22-nhật-ký-của-plugin-và-tệp-đính-kèm).)
  - Từ giai đoạn 6, các đường quản trị có route riêng của app, ghi trong cùng giao dịch; middleware khi đó chỉ còn lo
    đăng nhập và lần bị từ chối.
  - Thao tác quản trị qua API gốc hiện chỉ ghi tên route, chưa ghi giá trị cũ → mới.
- **Đăng nhập sai** ghi tên đăng nhập đã gõ và mã lý do, không bao giờ ghi mật khẩu.
- **Đăng nhập thành công** ghi mã của phiên vừa tạo. Server đọc lại phiên đó qua cookie mà phản hồi vừa đặt, tốn một
  lần đọc phiên cho mỗi lần đăng nhập. Nhờ vậy nút "Các thao tác khác trong phiên này" có cả dòng đăng nhập.
- **Bị từ chối quyền:** mọi phản hồi 403 dưới `/api` đều sinh một dòng, gồm cả lời gọi thẳng API và lỗi CSRF. Đối tượng
  là "METHOD route mẫu", ví dụ `GET /api/audit/events`, không chứa mã bản ghi thật.

**Quyền**

- Hai mục cài đặt, có phần riêng "Nhật ký" trong khu quản trị của màn Phân quyền:
  - `audit.events` gồm xem và xuất;
  - `audit.retention` gồm xem và đặt thời hạn giữ.
- Không có quyền, route hay nút nào để sửa hoặc xoá một dòng nhật ký. Test đã thử cả PATCH, PUT, DELETE.
- **Nhóm thông tin nhạy cảm:** mỗi loại đối tượng khai báo trường nào thuộc nhóm nào.
  - Lúc xem, người không có nhóm chỉ thấy `{ hidden: "N1" }`, giao diện hiện "Đã đổi N1".
  - Quyền xem nhóm được hỏi qua hành động `group.<nhóm>.view` của tài nguyên `doc.<loại>`. Tài nguyên này có từ giai
    đoạn 6; trước đó không ai có, nên giá trị luôn bị che.
  - Mỗi trang danh sách chỉ hỏi quyền một lần cho mỗi cặp loại và nhóm, có test giữ điều này.

**Lưu giữ**

- Lịch chạy mỗi ngày dùng bộ lập lịch có sẵn của app, giống cách dọn biên nhận gửi form.
- Xoá theo lô 1.000 dòng, mỗi lô một giao dịch, nghỉ 50 ms giữa các lô. Mỗi lần xoá có ít nhất một dòng thì ghi thêm
  một dòng "Xoá nhật ký quá hạn" kèm số dòng đã xoá theo nhóm.
- Đổi thời hạn ghi một dòng nhật ký cũ → mới, trong cùng giao dịch với thay đổi.
- Lưu bằng PUT gửi giá trị tuyệt đối, nên lưu lặp lại không đổi gì và không ghi thêm dòng. Vì vậy không cần khoá chống
  gửi trùng của cơ chế gửi form.
- Số ngày cho phép từ 1 đến 36.500, hoặc để trống là lâu dài.
- Bảng chưa có dòng của một nhóm thì coi nhóm đó là lâu dài; lần lưu đầu sẽ tạo dòng.

**Giao diện:** Cài đặt hệ thống → nhóm Hệ thống → Nhật ký, có hai tab, mỗi tab gắn một mục quyền.

- Bộ lọc nhanh gồm Tất cả, bốn nhóm và hai bộ lọc có sẵn.
- Lọc theo người, mã hành động, loại đối tượng, mã bản ghi, IP, kết quả, nguồn và khoảng ngày. Ngày gõ vào được hiểu
  trọn ngày theo giờ máy người xem.
- Phân trang bằng nút "Mới hơn" và "Cũ hơn" theo con trỏ, không có số trang và không đếm tổng, để trang sâu vẫn nhanh.
- Bấm một dòng mở ngăn bên phải có địa chỉ riêng (`/settings/audit/events/:eventId`). Ngăn gồm:
  - đủ các trường của dòng;
  - bảng cũ → mới;
  - liên kết tới bản ghi (hiện có cho người dùng);
  - nút "Các thao tác khác trong phiên này".
- Trên điện thoại, mỗi dòng hiện thành một thẻ.
- Thời gian hiện dạng `21/11/2026 04:31:32`, ngày trước giờ ở mọi ngôn ngữ.
- Mã hành động, loại đối tượng và lý do chưa có bản dịch thì hiện nguyên mã.
- Thêm sắc `danger` cho `StatusBadge`, dùng cho kết quả Bị từ chối. Bảng màu trạng thái đầy đủ làm ở giai đoạn 4.
- **Xuất Excel nhật ký để sang giai đoạn 12**, cùng phần Excel chung. Quyền "xuất" đã có sẵn.

**Thay đổi ngoài nhật ký**

- `@nocobase/db-postgres` chuyển từ `devDependencies` sang `dependencies`. Bản chạy thật dùng Postgres (platform.md),
  và lệnh `pnpm nocobase db apply` từ chối chạy khi driver chỉ nằm trong `devDependencies`. Bản `package.json` trước
  khi sửa còn trong thư mục tạm của phiên.
- Hai test của template được sửa cho khớp với giai đoạn 2. Lỗi này lẽ ra phải thấy từ giai đoạn 2, nhưng hồi đó không
  chạy hai file này:
  - `app-server.test.ts`: lời gọi tạo API key bằng cookie nay gửi kèm `Origin`, vì guard của app kiểm nguồn gửi; trình
    duyệt luôn gửi header này.
  - `member-role.test.ts`: tự đăng ký nay phải bị từ chối và không tạo ra người dùng nào.
- **Database dev của chủ dự án** (`storage/database.sqlite`).
  - Dev server đã tự chạy migration nhật ký trước khi tôi thêm chỉ mục (hành động, kết quả, thời gian). Tôi chạy
    `pnpm nocobase db redo --force` để làm lại lô 3. Lô này chỉ có migration nhật ký, bảng còn rỗng.
  - Seed không chạy lại, nên database dev chưa có dòng thời hạn nào; như trên, thiếu dòng nghĩa là lâu dài.
  - Seed thời hạn đã sửa sau khi chạy (chỉ sửa cho qua lint, hành vi không đổi), nên chạy `pnpm nocobase db repair
--force` cho hết cảnh báo checksum.
  - Bản sao trước khi làm lại ở `/tmp/claude-0/-root-jobs-erp2/8d93b5d3-e372-413c-b230-862b70309cdc/scratchpad/database.before-audit-redo.sqlite`.
- Thấy sẵn, không sửa: ngay ở trang đăng nhập, console báo "Encountered a script tag while rendering React component".
  Lỗi này có từ trước, không do nhật ký.

**Hiệu năng** (Postgres 17 Docker, 1 triệu dòng rải trong một năm, 781 MB gồm 372 MB chỉ mục,
`scripts/bench/audit-1m.sql`)

| Truy vấn (50 dòng)               | Thời gian |
| -------------------------------- | --------- |
| trang đầu, không lọc             | 7,3 ms    |
| lịch sử một bản ghi              | 2,9 ms    |
| việc của một người               | 7,9 ms    |
| đăng nhập sai (bộ lọc có sẵn)    | 0,9 ms    |
| theo một IP                      | 8,7 ms    |
| trang sâu, con trỏ lùi nửa năm   | 9,0 ms    |
| một lô xoá theo hạn (1.000 dòng) | 40 ms     |
| ghi một dòng                     | 7 ms      |

Ngân sách là dưới 100 ms. Đo lần đầu, trang sâu mất 45 giây vì điều kiện con trỏ viết thành một vế OR, Postgres không
dùng được làm điều kiện chỉ mục. Viết lại thành `occurredAt <= x AND (occurredAt < x OR id < y)` thì còn 1,5 ms. Bộ lọc
"Đăng nhập sai" ở trang sâu mất 3,5 giây khi chỉ có chỉ mục theo nhóm, nên thêm chỉ mục (hành động, kết quả, thời gian).

**Đã kiểm**

- Test server: `tests/server/audit.test.ts`, 8 test.
  - Ghi cùng giao dịch: lỗi sau khi ghi thì không còn dòng.
  - Không route nào sửa được dòng.
  - Đăng nhập sai ba lần có ba dòng, không có mật khẩu.
  - Admin tạo người dùng có dòng quản trị.
  - Đổi mật khẩu chỉ ghi "đã đổi".
  - Người không có quyền bị 403 và chính lần đó sinh dòng Bị từ chối, trùng mã yêu cầu.
  - Che nhóm nhạy cảm.
  - Xoá theo hạn đúng nhóm, theo lô, có dòng ghi lại.
  - Con trỏ đi hết các trang.
  - Hỏi quyền cố định mỗi trang.
  - IP sau proxy, User-Agent.
- Test migration lên và xuống: `tests/database/audit-migration.test.ts`.
- Test trang: `tests/client/audit-pages.test.tsx`, 5 test. Bảng và cột, con trỏ, ngăn chi tiết che N1, bộ lọc có sẵn
  gửi đúng `preset`, đổi thời hạn gửi giá trị tuyệt đối, chỉ xem khi không có quyền sửa.
- Toàn bộ `tests/server` và `tests/database` qua. Các test client về route, điều hướng cài đặt, tên quyền trang, phủ
  bản dịch qua.
- Chạy thật trên dev server bằng trình duyệt tự động, giao diện tiếng Việt:
  - Gõ sai tên đăng nhập, rồi đăng nhập admin.
  - Cài đặt hệ thống có thẻ Nhật ký; bấm vào thì thấy tab Nhật ký, có các dòng vừa sinh với IP 127.0.0.1, "Máy tính" và
    "Linux, Chrome 159.0".
  - Chọn "Đăng nhập sai" chỉ còn các dòng Bị từ chối, ngăn chi tiết hiện lý do và mã yêu cầu.
  - Tab Thời hạn giữ: đặt "Lấy dữ liệu ra" theo số ngày rồi Lưu, thấy thông báo "Đã lưu thời hạn giữ" và cột "Sửa lần
    cuối" cập nhật. Trong database có dòng "Đổi thời hạn giữ nhật ký" ghi null → 730.
  - Ở bề rộng 390 px, danh sách hiện thành thẻ, không cuộn ngang.

## Giai đoạn 4. Bảng dữ liệu và màu trạng thái

**Lưu cấu hình cột theo người**

- Bảng `userTableSettings` (migration `202611211100_create_user_table_settings`): người dùng, mã bảng, cấu hình JSON,
  thời điểm sửa. Khoá chính là cặp (người dùng, mã bảng), nên mỗi người mỗi bảng chỉ một dòng.
- Không đặt khoá ngoại sang bảng người dùng, vì bảng người dùng thuộc plugin. Người bị xoá còn sót vài dòng cấu hình,
  vô hại; chưa dọn.
- API `GET/PUT/DELETE /api/me/tableSettings/:tableId`:
  - đường dẫn không có mã người dùng, nên không ai đọc hay ghi được cấu hình của người khác;
  - chỉ cần đăng nhập, không cần quyền riêng: đây là sở thích cá nhân;
  - GET trả `null` khi người đó chưa đổi gì. PUT thay cả cấu hình. DELETE là "Về mặc định";
  - dữ liệu kiểm chặt: mã bảng là chữ, số, dấu chấm, gạch; độ rộng là số nguyên 64–2000; trường lạ bị từ chối.
- Chỉ lưu phần khác với code: thứ tự (khi khác), độ rộng, cột ẩn, cột dính. Cột đã lưu mà code bỏ thì bỏ qua; cột code
  mới thêm thì nối vào cuối và hiện. Cấu hình hỏng hoặc kiểu cũ thì coi như chưa có, không làm hỏng trang.
- **Không ghi nhật ký** việc đổi cột: đây là sở thích của một người, không phải thay đổi dữ liệu.
- **Hiệu năng:**
  - mỗi bảng đọc một lần mỗi lần tải trang; mở lại bảng trong cùng phiên không đọc nữa;
  - mỗi lần đổi ghi sau 500 ms im lặng, chỉ lần cuối của một loạt được gửi;
  - kéo độ rộng chỉ đổi trên màn hình, thả tay mới lưu.

  Chạy thật: bốn thao tác (kéo rộng, kéo hẹp, đổi thứ tự, hộp cấu hình) sinh đúng bốn lần ghi. Ghi lỗi thì thay đổi vẫn
  giữ trên màn hình tới hết phiên, lần đổi sau sẽ ghi lại.

**`DataTable`**

- `tableId` bắt buộc. Đã đặt mã cho năm bảng hiện có: `settings.users`, `settings.roles`, `settings.audit.events`,
  `settings.workflow.definitions`, `settings.workflow.executions`. `tableId={null}` dành cho bảng không có danh tính
  cố định, ví dụ bảng trong hộp thoại: cấu hình chỉ giữ trong lúc xem.
- **Sắp xếp:** bấm tiêu đề để đi qua tăng, giảm, rồi bỏ sắp xếp. Menu ▾ trên tiêu đề đã bỏ. `DataTableColumnHeader` giờ
  chỉ in tên cột; giữ lại để các định nghĩa cột cũ không phải sửa. Cột đang sắp không còn đổi màu xanh, chỉ còn mũi tên.
- **Đổi độ rộng:** kéo mép phải tiêu đề, tối thiểu 64 px. Chỉ dùng chuột hoặc ngón tay. Tay nắm được ẩn khỏi trình đọc
  màn hình, vì nếu không thì tên của nó dính vào tên cột. Bàn phím gõ độ rộng trong hộp "Cấu hình cột".
- **Đổi thứ tự:** kéo cả ô tiêu đề, phải kéo quá 6 px mới tính là kéo, nên một cú bấm vẫn là sắp xếp. Có vạch xanh 2 px
  báo chỗ sẽ thả. Bàn phím đổi thứ tự trong hộp cấu hình.
  - Phần này viết bằng sự kiện con trỏ thường, không dùng dnd-kit. Lý do: `DndContext` luôn gắn một vùng thông báo
    `role=status` vào trang, test bắt được ngay vì nó lẫn với thông báo "Đang tải" của danh sách. dnd-kit chỉ dùng
    trong hộp cấu hình, lúc hộp đang mở.
- **Dính cột:** chỉ bật trong hộp cấu hình. Cột dính giữ nguyên vị trí và dừng ở mép trái khi cuộn ngang tới.
  - Khoảng lệch được đo bằng `ResizeObserver`, chỉ khi có cột dính.
  - Khi có cột dính thì cột ô chọn cũng dính.
  - Cột dính cuối có vạch mảnh ở mép.
  - Cột thao tác "⋮" và ô bánh răng luôn dính phải. Bảng không có cột thao tác thì có thêm một cột hẹp chỉ để chứa bánh
    răng.
- **Hộp "Cấu hình cột":** thay nút "Hiển thị" trên thanh công cụ. `DataTableViewOptions` vẫn còn trong code nhưng không
  trang nào dùng; khi bấm Cập nhật thì lựa chọn của hộp đè lên lựa chọn tạm của nút cũ.
  - Mỗi dòng có tay nắm (kéo hoặc Space và phím mũi tên), ô hiện, tên cột, ô độ rộng (để trống là tự động), ô Dính.
  - Độ rộng sai (ngoài 64–2000) thì báo đỏ và khoá nút Cập nhật.
  - Không có gì đổi cho tới khi bấm Cập nhật.
  - Tên cột trong hộp lấy lần lượt từ: `meta.label`, rồi `getColumnLabel` của trang, rồi tiêu đề dạng chữ, rồi chính
    tiêu đề đang hiện trên bảng.
- **`meta` của cột:** khai báo thêm kiểu cho `ColumnMeta` của TanStack, gồm `label` (tên trong hộp) và `align: 'end'`
  (cột số, căn phải, chữ số đều nhau).
- **Giao diện** viết trong `client/styles.css`, áp cho mọi bảng, kể cả bảng của plugin:
  - không khung bao;
  - hàng tiêu đề nền `--hover`, cao 30 px, bo 8 px, chữ 14 px đậm vừa, màu `--muted-foreground`;
  - dòng cao 40 px, kẻ mảnh, đệm ngang 8 px;
  - rê chuột: nền `--hover` bo 8 px; dòng đang chọn đậm hơn một bậc;
  - cột dữ liệu đầu tiên đậm 600 màu `--foreground`, các cột khác màu `--secondary-foreground`.

  Đã đo trên trang Người dùng: tiêu đề 30 px, dòng 40 px, viền khung 0.

**Chọn nhiều dòng**

- Prop `bulkActions(rows)` trả các thao tác người xem được làm. Có prop thì bảng tự thêm cột ô chọn; không có thì không
  có ô chọn.
- Shift + bấm chọn hoặc bỏ cả đoạn, chỉ trong trang đang xem. Sang trang khác, hay dữ liệu đổi, thì bỏ chọn hết, để
  không bao giờ thao tác lên dòng người dùng không nhìn thấy.
- Khi có dòng được chọn, hàng tiêu đề thành:
  - "Đã chọn N mục";
  - menu "Thao tác". Thao tác xoá hay thao tác nguy hiểm khác nằm cuối, sau đường kẻ, chữ đỏ, và hỏi lại trước khi
    chạy;
  - nút "Bỏ chọn".
- **Lệch so với table.md:** table.md nói nút chính của trang đổi thành menu Thao tác. Ở đây menu nằm trong hàng tiêu đề
  của bảng, vì `DataTable` không nắm phần đầu trang. Nút chính của trang giữ nguyên.
- Chưa trang nào có thao tác hàng loạt, nên hiện chưa bảng nào có ô chọn.

**Màu trạng thái**

- Chín trạng thái của chứng từ, tên trong code: `draft`, `review`, `returned`, `approved`, `active`, `paused`,
  `completed`, `closed`, `cancelled`. Danh sách nằm ở `client/components/document-status.ts`.
- Mỗi trạng thái có hai token trong cả hai theme và hai giao diện: `--status-<tên>` (màu gốc) và
  `--status-<tên>-foreground` (chữ). Thêm `--status-mix`: 18% ở giao diện sáng, 24% ở giao diện tối.
- Nền nhãn = màu gốc pha vào nền thẻ theo `--status-mix`. Nhãn 12 px, bo tròn.
- `StatusBadge` nhận thêm `status=`, ưu tiên hơn `tone`. Thêm tone `danger` cho việc bị từ chối hoặc lỗi.
- Test `tests/client/status-palette.test.ts` đọc thẳng file theme. Nó kiểm:
  - đủ màu cho mọi trạng thái;
  - không màu nào trùng nhau hay trùng `--primary`;
  - chữ trên nền đạt từ 6:1 trở lên.

  Thấp nhất: 6,08 (sáng), 6,42 (tối).

**Thay đổi ngoài module bảng**

- `client/extensions/nocobase-workflow-management/` là mã nguồn lấy từ UI Registry. Hai danh sách trong đó được thêm
  `tableId`, vì prop này giờ bắt buộc. Khi nâng cấp mẫu, đối chiếu lại hai dòng này.
- Một số test của mẫu được sửa theo thiết kế mới:
  - test bảng và thẻ: sắp xếp bằng cú bấm thay cho menu;
  - test vai trò và nhật ký: số ô tiêu đề cộng thêm ô bánh răng;
  - `role-list.test.tsx` giờ render trong app (`renderWithApp`), vì bảng cần API client để đọc cấu hình.
- `.agents/rules/components.md`:
  - viết lại luật `RowActions`: cột thao tác dính phải;
  - mục cũ "Data table redesign (designed, not built)" thay bằng mô tả bảng đã làm;
  - thêm luật mới: không bọc bảng trong `DndContext`.

**Chưa làm, để ý sau**

- Hàng tiêu đề chưa dính trên cùng khi cuộn dọc cả trang. Khung bảng đã cuộn ngang, nên trình duyệt coi chính khung đó
  là nơi dính. Muốn dính theo trang thì bảng phải có vùng cuộn dọc riêng, sẽ đổi bố cục mọi trang. Để sau, khi có bảng
  dài thật.
- Trang Người dùng chưa có thẻ cho điện thoại (từ trước tới giờ vẫn vậy), nên trên điện thoại nó vẫn hiện bảng; trang
  vẫn không cuộn ngang. Các trang có thẻ vẫn giữ thẻ.

**Đã kiểm**

- Test server `tests/server/table-settings.test.ts`:
  - chưa đăng nhập thì 401;
  - mỗi người chỉ thấy cấu hình của mình, ghi của người này không đụng người kia;
  - ghi lần hai thay lần một;
  - Về mặc định chỉ xoá dòng của người gọi;
  - dữ liệu sai bị từ chối: độ rộng 10 hay 5000, kiểu sai, thêm `userId`, mã bảng sai.
- Test migration lên và xuống, kể cả không cho trùng (người, bảng): `tests/database/user-table-settings-migration.test.ts`.
- Test client `tests/client/data-table-columns.test.tsx`, 9 test:
  - cột đã bỏ bị bỏ qua, cột mới nối cuối, độ rộng bị kẹp lại trong giới hạn;
  - chỉ lưu phần khác;
  - Shift không lẫn trang;
  - cấu hình đã lưu được áp dụng, cột số căn phải, cột đầu đậm;
  - mỗi lần tải trang chỉ đọc một lần;
  - hộp cấu hình ẩn, dính, đặt độ rộng, báo độ rộng sai, ghi đúng một lần sau loạt đổi; Về mặc định gửi DELETE;
  - chọn đoạn bằng Shift, "Đã chọn 4 mục", menu đúng thứ tự, thao tác xoá hỏi lại, xong thì bỏ chọn;
  - sang trang thì bỏ chọn;
  - không có thao tác hàng loạt thì không có ô chọn.
- Đã chạy lại:
  - mọi test client có dùng bảng: danh sách, trang cài đặt, người dùng, vai trò, nhật ký, phủ bản dịch, route. 20 file,
    160 test qua;
  - toàn bộ `tests/server` và `tests/database`, 116 test qua;
  - `tests/project`.

  tsc (client, server, node), ESLint và Prettier trên các file đã đổi đều sạch.

- Database dev: dev server đang chạy đã tự áp migration khi khởi động lại; `db apply` báo không còn gì để chạy. Bản sao
  trước giai đoạn này ở `/tmp/claude-0/-root-jobs-erp2/8d93b5d3-e372-413c-b230-862b70309cdc/scratchpad/database.before-phase4.sqlite`.
- Chạy thật trên trang Người dùng của dev server, bằng trình duyệt tự động, giao diện tiếng Việt:
  - mở trang chỉ đọc cấu hình một lần;
  - bấm "Tên" ba lần: URL lần lượt `?sort=name&order=asc`, `…desc`, rồi không còn sắp xếp;
  - kéo mép cột Email: rộng 300 → 380 px; kéo hết về trái thì dừng ở 64 px;
  - kéo tiêu đề "Tên" sang sau "Trạng thái": thứ tự thành Email, Trạng thái, Tên. Sắp xếp trong URL không đổi;
  - mở bánh răng: hộp liệt kê đúng tên bốn cột. Đặt Email dính và rộng 700, bấm Cập nhật. Tải lại trang thì thứ tự,
    độ rộng và cột dính vẫn giữ;
  - thu cửa sổ còn 820 px rồi cuộn ngang 400 px: cột Email vẫn ở mép trái, bánh răng và "⋮" vẫn ở mép phải;
  - bấm Về mặc định: bảng về như cũ và gửi DELETE;
  - console chỉ còn cảnh báo "script tag" có từ trước. Lần chạy đầu có lỗi "Invalid hook call", do Vite vừa tối ưu
    lại thư viện dnd-kit mới dùng lần đầu; chạy lại thì hết.
- Sửa sau khi xem ảnh chụp:
  - kéo tiêu đề chưa đổi thứ tự được (đọc nhầm trạng thái cũ);
  - dòng cao 44 px vì đệm dọc của ô;
  - hộp cấu hình hiện mã `name` thay cho tên cột;
  - các dòng trong hộp có nền xám nặng.

## Giai đoạn 5. Tổ chức

**Dữ liệu** (migration `202611211200_create_organization`)

- Bốn bảng:
  - `orgUnits`: mã chuỗi (khoá chính, tối đa 64 ký tự), tên, trực thuộc, trưởng, thứ tự, đang hoạt động, thời điểm
    tạo và sửa;
  - `orgUnitDeputies`: cặp (đơn vị, người);
  - `orgMemberships`: cặp (đơn vị, người) và cờ đơn vị chính;
  - `orgState`: một dòng duy nhất giữ số phiên bản của cả cây.
- Khoá chính của hai bảng phó và thành viên là cặp (đơn vị, người), nên database tự chặn trùng. Có chỉ mục theo người
  để tìm "người này thuộc đâu".
- Không đặt khoá ngoại sang bảng người dùng (bảng của plugin) hay giữa các bảng tổ chức. Việc kiểm nằm trong dịch vụ,
  trong cùng giao dịch với lần ghi.
- **Mã đơn vị** gồm chữ, số, dấu chấm, gạch ngang, gạch dưới, và phải bắt đầu bằng chữ hoặc số. Mã không đổi được: API
  sửa không nhận trường `id`, và test kiểm điều đó.
- **"Mỗi người tối đa một đơn vị chính"** do dịch vụ giữ trong giao dịch: đặt đơn vị chính mới thì bỏ cái cũ trong
  cùng giao dịch. Database không có ràng buộc cho việc này, vì SQLite và Postgres viết chỉ mục duy nhất có điều kiện
  theo hai cách khác nhau.
  - Đơn vị đầu tiên của một người tự thành đơn vị chính.
  - Bỏ người khỏi đơn vị chính của họ thì đơn vị còn lại đầu tiên lên làm chính. Người còn thuộc đơn vị nào thì luôn có
    một đơn vị chính.
- **Bỏ thành viên là xoá dòng**, không đánh dấu. Lịch sử ai thuộc đơn vị nào, từ lúc nào, nằm trong nhật ký. Đơn vị thì
  không bao giờ xoá, chỉ tắt (đúng thiết kế).

**Dịch vụ** (`server/organization/`)

- `tree.ts` gồm các hàm thuần, không đọc database, test riêng được:
  - dựng ảnh chụp cây;
  - tính hiệu lực: đơn vị có hiệu lực khi nó và mọi cấp trên đều bật; nếu dữ liệu lỡ có vòng thì vẫn dừng;
  - chặn vòng;
  - cấp trên bậc N: khi trưởng đơn vị gửi thì bậc 1 là đơn vị trên;
  - bốn nguồn người duyệt. Thiếu trưởng thì đi lên. Thiếu phó thì trả rỗng, không đi lên. Người gửi luôn bị loại;
  - phạm vi "Cùng đơn vị";
  - chức vụ (Trưởng, Phó, Nhân viên) và đơn vị chính.

  Giai đoạn 8–10 sẽ gọi thẳng các hàm này.

- `service.ts` đọc và ghi.
  - **Hiệu năng:** cả cây được giữ trong bộ nhớ theo số phiên bản.
    - Mỗi request chỉ đọc số phiên bản đúng một lần. Ghi nhớ theo request dùng chung một promise, nên nhiều lần kiểm
      quyền chạy song song trong một request cũng chỉ đọc một lần.
    - Phiên bản chưa đổi thì không đọc lại cây.
    - Mọi lần ghi tăng phiên bản trong cùng giao dịch, nên tiến trình khác thấy cây mới ngay ở request kế tiếp.

    Test bằng cách đếm lời gọi: ba lần gọi song song trong một request chỉ đọc phiên bản một lần và không đọc lại cây.
    Cái giá là mỗi request có kiểm quyền tốn thêm một truy vấn `SELECT version` một dòng. Tôi chấp nhận, đổi lại không
    cần cơ chế xoá cache giữa các tiến trình.

  - Kiểm tra bên trong giao dịch (chặn vòng, mã trùng) đọc cây mới qua chính giao dịch đó, không dùng bản trong bộ nhớ.
  - Người được chọn làm trưởng, phó hay thành viên phải tồn tại và đang bật. Việc kiểm qua dịch vụ Users, trong cùng
    giao dịch.
  - Mỗi lần ghi:
    - một dòng nhật ký nhóm Quản trị: `org.unitCreate`, `org.unitUpdate`, `org.unitMove` (khi đổi trực thuộc),
      `org.unitActivate`, `org.unitDeactivate`, `org.memberAdd`, `org.memberRemove`, `org.primarySet`;
    - thêm một dòng `permission.orgChange` cho mỗi người được thêm hoặc bớt làm trưởng, phó, thành viên;
    - báo client của những người bị ảnh hưởng tải lại quyền, sau khi giao dịch commit.
  - Người bị ảnh hưởng được tính như sau:
    - chuyển hay tắt một đơn vị: người của cả nhánh bên dưới cùng trưởng và phó các cấp trên;
    - đổi đơn vị chính: không ai, vì đơn vị chính chỉ quyết định giá trị mặc định, không quyết định quyền.

**Phân quyền**

- Mục cài đặt `org.units` có hai quyền: xem, sửa. Mục này nằm trong nhóm riêng "Tổ chức" của màn phân quyền.
- Ba loại đối tượng gán vai trò:
  - `org.unit`: thành viên của đơn vị và của mọi đơn vị cấp dưới. Đơn vị đã tắt thì không tính;
  - `org.head` (`*`): ai đang làm trưởng ít nhất một đơn vị có hiệu lực;
  - `org.deputy` (`*`): tương tự, cho phó.
- Trưởng hoặc phó không phải thành viên thì không nhận vai trò gán cho đơn vị. Họ chỉ nhận qua `org.head` /
  `org.deputy`, và được tính vào phạm vi "Cùng đơn vị" (giai đoạn 6).
- Vai trò tính lại từ ảnh chụp cây ở mỗi request. Test trên server thật: thêm, bớt thành viên, tắt, bật đơn vị, bỏ
  trưởng đều có hiệu lực ngay ở request kế tiếp.
- Ô chọn đơn vị trong màn gán vai trò của plugin tìm theo tên hoặc mã, chỉ liệt kê đơn vị có hiệu lực. Đơn vị đã tắt
  mà còn được gán vai trò thì vẫn đọc ra tên, kèm chữ "Đã tắt", để còn thu hồi được.

**API** `/api/org/...`

- Gồm:
  - cây;
  - tạo đơn vị (201) và sửa đơn vị (204);
  - bật/tắt đơn vị;
  - thành viên: xem, thêm nhiều người một lần, bớt, đặt đơn vị chính;
  - danh sách chọn người: 20 người mỗi trang, tìm trên server;
  - thông tin tổ chức của một người.
- Quyền được kiểm trước khi kiểm dữ liệu gửi lên, nên người không có quyền không dò được gì qua thông báo lỗi.
- Lỗi nghiệp vụ trả `reason` (`PARENT_CYCLE`, `UNIT_EXISTS`, `USER_NOT_FOUND`…) để trang dịch ra câu dễ hiểu.
- **Danh sách chọn người cần quyền "Tổ chức: sửa"**, không cần quyền xem Người dùng. Lý do: người sửa sơ đồ tổ chức phải
  chọn được người mà không phải có thêm quyền quản lý người dùng. Danh sách chỉ trả tên và email của người đang bật.
- **Thông tin tổ chức của một người** đọc được khi có quyền xem Tổ chức hoặc quyền xem chính người đó, để mục "Đơn vị"
  hiện trong ngăn sửa người dùng.

**Giao diện:** Cài đặt hệ thống → nhóm Tài khoản và phân quyền → Tổ chức (`/settings/organization`)

- Tôi đặt trang vào nhóm này, cạnh Người dùng và Phân quyền, vì đơn vị quyết định ai nhận vai trò nào.
- Đơn vị và tab đang chọn nằm trên URL (`?unit=…&tab=…`): tải lại trang hay gửi link cho người khác vẫn mở đúng chỗ.
- **Cây đơn vị:**
  - cây ARIA, đi bằng phím mũi tên;
  - ô tìm theo tên hoặc mã; kết quả giữ cả chuỗi cấp trên;
  - mặc định ẩn đơn vị hết hiệu lực, công tắc "Hiện đơn vị đã tắt" để hiện. Đơn vị đang chọn không bao giờ bị ẩn;
  - nhãn "Đã tắt" (tự nó tắt) khác nhãn "Hết hiệu lực" (bật nhưng cấp trên tắt).
- **Kéo thả:** dùng kéo thả có sẵn của trình duyệt.
  - Rê qua chính đơn vị đó hoặc một đơn vị bên dưới thì không hiện chỗ thả.
  - Khi đang kéo có thêm dải "Thả vào đây để đưa lên cấp cao nhất".
  - Luôn hỏi xác nhận trước khi chuyển.
  - Không dùng chuột thì đổi trực thuộc ở ô "Trực thuộc" của tab Thông tin. Ô này cũng không cho chọn chính đơn vị hay
    cấp dưới của nó.
- **Tab Thông tin:**
  - mã chỉ đọc; tên; trực thuộc (hiện cả chuỗi, ví dụ "Phòng 1 / Phòng 2"); trưởng (có nút Bỏ trưởng); các phó; thứ
    tự hiển thị;
  - chỉ gửi những trường đã đổi;
  - rời trang khi còn thay đổi chưa lưu thì bị hỏi lại;
  - nút Tắt đơn vị có hỏi lại, trong câu hỏi nói rõ cả nhánh bên dưới hết hiệu lực và dữ liệu không bị xoá.
- **Tab Thành viên:**
  - bảng có `tableId` `settings.org.members`;
  - chọn nhiều người một lần, kèm ô "Đặt làm đơn vị chính";
  - người đã là thành viên không hiện lại trong ô chọn;
  - "⋮" gồm Đặt làm đơn vị chính và Bỏ khỏi đơn vị (có hỏi lại);
  - nhãn trong ô là "Chính" để không lặp với tiêu đề cột "Đơn vị chính".
- **Tab Vai trò của đơn vị:**
  - chỉ hiện với người xem được Vai trò (`authorization.permission-sets` read);
  - gán và thu hồi cần quyền gán (`assign`);
  - đi qua API gán vai trò có sẵn của plugin phân quyền. Giai đoạn 6 sẽ chuyển sang `/api/erp/permissions/*` cùng nhật
    ký đổi quyền, như kế hoạch;
  - vai trò mặc định mọi người đều có thì hiện "Mặc định cho mọi người", không có nút thu hồi;
  - vai trò quản trị không giới hạn không có trong danh sách để gán cho đơn vị.
  - Lệch thiết kế lúc đó: organization.md nói tab này cần "Người dùng: gán vai trò". Tôi dùng quyền Vai trò, vì API gán
    của plugin kiểm đúng quyền đó. Đã sửa về đúng thiết kế ở giai đoạn 13 (xem mục đó).
- Tab Nhận việc để giai đoạn 10, như kế hoạch (đã làm, xem mục giai đoạn 10).
- **Ô chọn người** (`user-picker.tsx`) dùng chung cho trưởng, phó, thành viên:
  - tìm trên server, 20 người mỗi lần;
  - chờ 250 ms sau phím cuối mới gửi; huỷ yêu cầu cũ khi gõ tiếp;
  - công ty hàng nghìn người cũng không phải tải cả danh bạ.
- **Ngăn sửa người dùng** có thêm mục "Đơn vị": chức vụ, thuộc đơn vị nào (đánh dấu đơn vị chính, đơn vị đã tắt),
  trưởng của, phó của.
  - Có link "Sửa ở trang Tổ chức" mở đúng tab Thành viên của đơn vị chính, chỉ hiện với người có quyền sửa Tổ chức.
  - Không đọc được hoặc dữ liệu sai dạng thì mục này ẩn đi, không làm hỏng form. Test có sẵn của ngăn sửa người dùng
    đã bắt được trường hợp này.

**Test và kiểm tra**

- `tests/server/organization-tree.test.ts`, 12 test, đúng ví dụ Phòng 1–5:
  - Đạt gửi thì bậc 1–4 là Dũng, Chi, Bình, An;
  - Dũng gửi thì bậc 1 là Phòng 4;
  - Phòng 4 thiếu trưởng thì đi lên Bình; Phòng 5 thiếu phó thì rỗng;
  - chuỗi trưởng tới một đơn vị;
  - chặn vòng;
  - tắt Phòng 2 thì 3, 4, 5 hết hiệu lực mà dữ liệu không đổi;
  - phạm vi "Cùng đơn vị" của Bình là Phòng 2–5, của Dũng là Phòng 5;
  - chức vụ.
- `tests/server/organization.test.ts`, 5 test trên app thật, mỗi test một database riêng:
  - 401 khi chưa đăng nhập, 403 khi không có quyền (kể cả khi dữ liệu gửi lên sai);
  - chặn vòng, mã trùng, không đổi được mã, người không tồn tại, không có route xoá;
  - vai trò gán cho Phòng 2 tới Đạt ở Phòng 5, mất khi bỏ thành viên hoặc tắt Phòng 2, có lại khi bật;
  - bỏ trưởng thì mất vai trò "mọi trưởng" ngay request sau;
  - có đủ các dòng nhật ký;
  - đơn vị chính chuyển đúng khi đặt mới và khi bỏ thành viên;
  - đếm lần đọc database (mục Hiệu năng ở trên).
- `tests/database/organization-migration.test.ts`: chạy migration lên rồi xuống trên database thật, kiểm khoá chính,
  giá trị mặc định, chặn trùng.
- `tests/client/organization-page.test.tsx`, 6 test:
  - cây, tìm kiếm, ẩn/hiện đơn vị đã tắt;
  - chỉ gửi trường đã đổi;
  - báo lỗi vòng bằng lời dễ hiểu;
  - ô trực thuộc không có cấp dưới;
  - kéo vào cấp dưới bị chặn; kéo hợp lệ phải xác nhận rồi mới gửi;
  - người chỉ có quyền xem: không sửa, không kéo, không có tab vai trò;
  - thêm thành viên kèm đơn vị chính, bỏ thành viên có hỏi lại.
- Ba test đã có được cập nhật baseline có chủ đích:
  - `client-routes` và `settings-navigation`: thêm trang Tổ chức;
  - `foundation-integration`: test này đăng ký trang Người dùng và Phân quyền hai lần (lỗi có từ trước, không do giai
    đoạn này), đã bỏ lần đăng ký thừa.
- Đã chạy lại:
  - toàn bộ `tests/server` và `tests/database`, 126 test qua, trong đó có test an toàn gán quyền;
  - toàn bộ `tests/client`, 90 file, 664 test qua;
  - tsc (client, server), ESLint, Prettier trên các file đã đổi đều sạch.
- **Chạy thật trên dev server**, trình duyệt tự động, giao diện tiếng Việt:
  - thẻ Tổ chức có ở trang Cài đặt và mở đúng trang;
  - chọn Phòng 2: URL thành `?unit=…`. Chọn trưởng và phó qua ô tìm, Lưu: chỉ gửi một PATCH, rồi đọc lại cây;
  - kéo Phòng 2 vào Phòng 5: không hiện hộp nào, không gửi gì;
  - kéo Phòng 4 vào Phòng 1: hỏi "Chuyển Phòng 4 … vào Phòng 1 …?", đồng ý thì Phòng 4 lên cấp 2 và Phòng 5 đi theo;
  - thêm Đạt vào Phòng 5: tự thành đơn vị chính;
  - gán một vai trò thử cho Phòng 2: server lưu đối tượng `org.unit`. Thu hồi được;
  - tắt Phòng 2: Phòng 3 hết hiệu lực và bị ẩn. Bật công tắc thì hiện lại với nhãn "Hết hiệu lực";
  - ngăn sửa của Đạt hiện "Đơn vị: Nhân viên, thuộc Phòng 5 (chính)";
  - ở 390 px không có thanh cuộn ngang: cây nằm trên, chi tiết nằm dưới. Giao diện tối hiển thị đúng;
  - console chỉ còn cảnh báo "script tag" có từ trước.
- **Dữ liệu thử còn lại trong database dev**, cần biết:
  - 6 bộ "Phòng 1–5 (thử …)" (mã bắt đầu bằng `UIT`): sáu lần chạy, hai lần dừng giữa chừng vì script chọn nhầm phần
    tử. Cả 6 đơn vị gốc đã tắt nên không còn tác dụng;
  - 18 người dùng `uitest…@example.test`, đã tắt hết;
  - vai trò thử đã xoá.

  Đọc lại database ở giai đoạn 13 (2026-11-21, chỉ đọc): có 26 đơn vị `UIT…` (năm bộ 5 đơn vị, một bộ 1); gốc
  `UIT0a520.1` và `UIT0c512.1` đã được bật lại lúc 07:23 và 07:55 (`org.unitActivate`), nên hai bộ đó còn hiệu lực;
  `uitest-dat-9b1c2` vẫn đang bật, 17 tài khoản `uitest…` kia đã tắt.

  Bản sao database trước lần chạy thử ở
  `/tmp/claude-0/-root-jobs-erp2/8d93b5d3-e372-413c-b230-862b70309cdc/scratchpad/database.before-phase5-ui.sqlite`.
  Tôi không chép đè lại khi dev server đang chạy, vì dễ làm hỏng file SQLite đang mở. Muốn sạch hẳn thì tắt `pnpm dev`
  rồi chép bản sao đó về `storage/database.sqlite`.

## Giai đoạn 6. Khung chứng từ, phân quyền và phạm vi dữ liệu

### 6a. Khung chứng từ (server)

**Dữ liệu** (migration `202611211300_create_document_framework`)

- Ba bảng chung:
  - `docRegistry`: mỗi bản ghi của mọi loại chứng từ và danh mục có một dòng, khoá là `<loại>:<mã>`. Dòng này giữ
    người tạo, người phụ trách, đơn vị, trạng thái, số chứng từ và hai danh sách phạm vi đã ghi xuống bản ghi. Nhờ vậy
    khi tính lại một chuỗi chỉ cần đọc hai bảng, không phải đọc từng bảng của từng loại;
  - `docLinks`: liên kết "tạo từ", kèm dòng nguồn, dòng đích và số lượng để sau này theo dõi lượng đã lập;
  - `docChainClosure`: mọi cặp tổ tiên và hậu duệ của chuỗi với độ sâu ngắn nhất, không có dòng tự trỏ. "Thẳng lên"
    và "thẳng xuống" mỗi chiều là một lần tìm theo chỉ mục.
- Trên Postgres, migration bật extension `pg_trgm` (xem mục hiệu năng). Khi rollback thì giữ lại extension, vì bảng
  khác có thể đang dùng.

**Năm cột danh sách trên mỗi bảng chứng từ là chuỗi văn bản `|id1|id2|`, không phải JSON như kế hoạch viết.**

- Lý do: phạm vi của plugin phân quyền (`assertScopeNodes`) chỉ nhận điều kiện thường trên cột của chính bảng. Mọi
  toán tử `$json*`, quan hệ và đường dẫn có dấu chấm đều bị từ chối, nên không có cách nào viết "mảng JSON chứa X"
  thành phạm vi. Tôi đã thử và nhận lỗi 500 ngay.
- Chuỗi `|id|` cho phép viết "chứa `|X|`" bằng `$includes`. Toán tử này dịch thành `LIKE`, có thoát `%` và `_`, nên
  chạy trên mọi dialect. Danh sách luôn được sắp xếp và không trùng.
- Tên cột: `scopeUsers`, `scopeUnits`, `viewerUsers`, `approverUsers`, `workUnits`. Kế hoạch gom người duyệt vào
  `viewerUserIds`. Tôi tách riêng `approverUsers`, vì người duyệt thấy đủ nhóm thông tin trên đúng chứng từ đó, còn
  người được giao việc thì không.
- `LIKE` không phân biệt hoa thường trên SQLite và MySQL, nên mã `P1` sẽ khớp cả `|p1|`. Vì vậy dịch vụ Tổ chức giờ
  chặn tạo đơn vị có mã trùng nếu không tính hoa thường (`UNIT_EXISTS`). Mã người dùng là số nên không bị ảnh hưởng.
- Các cột này không bao giờ trả ra API, không lọc hay sắp xếp được, và không nằm trong nhóm thông tin nào.

**Sổ đăng ký loại** (`server/documents/registry.ts`)

- `defineDocumentType` kiểm khai báo:
  - mã loại;
  - trường không được trùng cột chung;
  - trường của nhóm phải có thật, mỗi trường thuộc tối đa một nhóm;
  - thao tác riêng không được trùng thao tác chuẩn;
  - danh mục không có nguồn.
- **Chặn vòng bằng thứ tự đăng ký:** một loại chỉ được khai nguồn là loại đã đăng ký trước nó, nên đồ thị loại không
  thể có vòng. Không cần thuật toán tìm vòng. Độ sâu đồ thị loại tối đa 12.
- Danh mục có các thao tác Xem, Tạo, Sửa, Xoá, Nhân bản, Đổi người phụ trách, Xuất, Nhập. Chứng từ có thêm Gửi duyệt
  và Huỷ.
- Mỗi loại tự sinh một composite `doc.<key>`, một mục trong mục "business" của trang Vai trò (theo phân hệ), và một
  loại đối tượng của nhật ký kèm bản đồ trường sang nhóm.

**Ba phạm vi** (`server/documents/access.ts`) đăng ký là record access cho mọi collection:

- Phạm vi:
  - `erp.all`: không lọc;
  - `erp.unit`: `scopeUnits` chứa một trong các đơn vị của người xem, lấy theo `scopeUnits()` của Tổ chức (đơn vị
    thuộc, làm trưởng, làm phó, cộng cấp dưới). Không có đơn vị nào thì không thấy gì;
  - `erp.personal`: `scopeUsers` chứa người xem. Với danh mục là người tạo hoặc người phụ trách.
- Collection chưa đăng ký thì cả ba phạm vi trả "không thấy gì". Cách này an toàn khi có ai lỡ gán phạm vi cho bảng
  khác.
- Thao tác Tạo không có phạm vi. Nhóm thông tin chỉ có lựa chọn Tất cả: phạm vi bản ghi đã nằm ở thao tác Xem, nhóm
  chỉ quyết định thấy cột nào.

**Chuỗi** (`server/documents/chain.ts`)

- Tạo chứng từ từ nguồn sẽ:
  - thêm các dòng bao đóng: tổ tiên của nguồn cộng một bậc;
  - kiểm độ sâu 12;
  - ghi `docLinks`;
  - tính lại phạm vi.
- Xoá bản nháp: bị từ chối nếu nó đã có hậu duệ. Nếu không, xoá bao đóng, liên kết và dòng sổ, rồi tính lại phạm vi
  cho các tổ tiên.
- Tính lại phạm vi: đọc bao đóng lên, bao đóng xuống, các dòng sổ (truy vấn theo lô 500), rồi chỉ ghi những dòng đổi
  thật. Mỗi dòng đổi tốn hai lần ghi: dòng sổ và bản ghi.
  - Kế hoạch nói "tối đa 3 truy vấn cho cả chuỗi". Thực tế là 3 lần đọc cộng 2 lần ghi cho mỗi chứng từ đổi. Một
    lần ghi theo id mất khoảng 1 ms trên Postgres, nên chuỗi 4 chứng từ chưa tới 10 ms. Tôi để như vậy thay vì gộp
    câu UPDATE theo từng dialect.
  - Các truy vấn trong một giao dịch chạy lần lượt, không dùng `Promise.all`, vì một giao dịch chỉ có một kết nối.

**Dịch vụ chứng từ** (`server/documents/service.ts`) và route chung `/api/documents/:type/records`

- Có các route: danh sách, chi tiết, tạo (kèm nguồn), sửa, xoá, huỷ có lý do, đổi người phụ trách. Từng phân hệ sau
  này dùng lại các route này, không viết route CRUD riêng.
- Phạm vi xem = phạm vi của vai trò HOẶC nguồn tự động: có tên trong `approverUsers` hoặc `viewerUsers`, hoặc
  `workUnits` chứa đơn vị mà người xem làm trưởng hay phó.
- Phạm vi của từng thao tác (Sửa, Xoá, Huỷ, Đổi người phụ trách) lấy riêng theo vai trò, không cộng nguồn tự động.
  Người duyệt xem được nhưng không sửa được.
- Bản ghi xem được nhưng không được làm thao tác đó thì trả 403. Không xem được thì trả 404, như thể không tồn tại.
- **Nhật ký bị từ chối:** ghi dòng `access.denied` (nhóm Bảo mật, lý do `OUT_OF_SCOPE`, có loại và mã bản ghi) chỉ
  khi bản ghi có thật. Mã không có thật thì không ghi, vì không có gì cần bảo vệ. Lần trả 403 thì middleware nhật ký
  của giai đoạn 3 đã ghi sẵn.
- Dòng nhật ký bị từ chối được ghi sau khi giao dịch kết thúc. Trên SQLite chỉ có một kết nối, nên ghi trong lúc
  giao dịch đang mở sẽ treo mãi. Vì cùng lý do đó, quyền và cây tổ chức được tính trước khi mở giao dịch ghi.
- **Nhóm thông tin:**
  - server bỏ trường của nhóm bị ẩn khỏi danh sách và chi tiết;
  - lọc hay sắp xếp theo trường đó trả 400 `FIELD_NOT_ALLOWED`;
  - người có tên trong `approverUsers` thấy đủ nhóm trên đúng chứng từ đó. Việc này tốn thêm một truy vấn cho cả
    trang, không phải một truy vấn mỗi dòng;
  - sửa trường của nhóm cần mức "Xem và sửa".
- Luật trạng thái:
  - sửa và xoá chỉ khi ở Nháp hoặc Bị trả lại. Câu UPDATE có điều kiện trạng thái, nếu không cập nhật được dòng nào
    thì trả 409;
  - huỷ theo luật Huỷ, bị chặn khi còn hậu duệ có hiệu lực;
  - đổi người phụ trách tới khi chứng từ kết thúc, xong thì tính lại phạm vi cả chuỗi.
- **Danh mục không xoá mà tắt** (`active = false`), đúng thiết kế "Xoá là tắt".
- Đơn vị của chứng từ mới mặc định là đơn vị chính của người tạo. Chọn đơn vị khác thì người tạo phải là thành viên
  của đơn vị đó.
- **Tổng số trong danh sách có trần 1 000** (`total`, `totalCapped`), giao diện hiện "1 000+". Lý do ở mục hiệu năng.
- Sửa thêm một lỗi của giai đoạn 3: bộ che nhóm thông tin của nhật ký dùng `authz.can()`. Hàm này trả "không" cho
  mọi quyết định có điều kiện, nên kể cả người có quyền cũng không bao giờ thấy giá trị N1. Giờ hàm hỏi `authorize()`
  và chấp nhận mọi kết quả trừ từ chối, cả mức xem lẫn mức xem và sửa. Có test kiểm cả hai chiều.

**Test** (SQLite)

- `documents.test.ts`, 10 test chạy đúng bảng ba vai trò của data-scope.md: tình huống 1–8, danh mục, số truy vấn
  của danh sách và nhật ký che N1.
  - Bộ duyệt và phân việc chưa có, nên test giả lập "được giao" bằng cách ghi thẳng vào `viewerUsers` và
    `approverUsers`.
  - Ở tình huống 1, Hùng chỉ tạo được B-12 từ A-001 khi đã thấy A-001. Theo thiết kế, đó là lúc Hùng được giao việc
    lập B. Không được giao thì trả `SOURCE_NOT_FOUND`.
  - Danh sách tốn đúng cùng số truy vấn với 10 và với 1 000 chứng từ.
- `documents-registry.test.ts` (5 test): khai báo sai, chặn vòng, độ sâu, composite sinh ra, danh sách `|id|`.
- `document-framework-migration.test.ts`: lên và xuống trên database thật.

### 6e. Hiệu năng phạm vi (Postgres 16, Docker)

`scripts/bench/scope.mjs` sinh 100 000 chứng từ: 25 000 chuỗi sâu 4, 2 000 người, 200 đơn vị. Mỗi trường hợp chạy
200 lần. Đơn vị là ms, số ghi là p95. "Đếm có trần" là đếm tối đa 1 001 dòng.

| Phạm vi                | Khớp   | Trang 20 dòng, không index | Trang, GIN cả 5 cột | Đếm hết, GIN | Đếm có trần, GIN |
| ---------------------- | ------ | -------------------------- | ------------------- | ------------ | ---------------- |
| Tất cả                 | 100000 | 1,1                        | 0,9                 | 17           | 0,8              |
| Cá nhân                | 200    | 65                         | 6                   | 5            | 5                |
| Cùng đơn vị, 1 đơn vị  | 2000   | 1,8                        | 2,0                 | 6            | 5                |
| Cùng đơn vị, 25 đơn vị | 50000  | 3,1                        | 2,9                 | 198          | 13               |
| Cá nhân hoặc tự động   | 200    | 95                         | 6                   | 6            | 6                |

Kết luận:

- **Không index thì vượt ngân sách 50 ms** ở hai phạm vi hẹp, vì `LIKE '%…%'` phải quét cả bảng. Khi chỉ có GIN trên
  `scopeUsers` và `scopeUnits`, "cá nhân hoặc tự động" vẫn 95 ms: Postgres chỉ dùng được index khi mọi nhánh của OR
  đều có index. Có GIN `pg_trgm` trên cả năm cột thì mọi trường hợp dưới 7 ms.
- **Bắt buộc:** migration của mỗi bảng chứng từ trên Postgres tạo năm index GIN `gin_trgm_ops`. Cách viết ở
  `.agents/rules/documents.md`. Trên SQLite và MySQL không có index tương đương. Đó là các database cho bản nhỏ.
  Nếu sau này chạy MySQL với dữ liệu lớn thì phải đo lại.
- **Đếm hết với phạm vi rộng mất tới 200 ms**, nên danh sách đếm có trần 1 000: tối đa 13 ms.
- Ghi lại phạm vi cho một dòng mất khoảng 1 ms, nên một chuỗi 4 chứng từ chưa tới 5 ms.
- Chạy với database riêng `bench_scope` trong container `erp2-spike-pg`. Bảng thử bị xoá khi chạy xong. Chỉ còn lại
  database rỗng `bench_scope`, xoá được bằng `DROP DATABASE bench_scope`.

### 6c. Phân quyền (server)

- **Một vai trò là một Permission Set của plugin.** Trang này không có bảng vai trò riêng. Ma trận của vai trò được
  đổi qua lại với grant của plugin bằng các hàm thuần ở `server/permissions/matrix.ts`:
  - mỗi loại chứng từ là một grant composite `doc.<loại>`, phạm vi nằm trong policy `records`;
  - nhóm thông tin là thao tác `group.<g>.view` hoặc `.edit`;
  - grant thường không phải chứng từ thành mục Quản trị;
  - lúc lưu, grant có policy lạ, grant của plugin khác và grant của loại chưa đăng ký được giữ nguyên.
    Server tự kiểm lại các quan hệ (thao tác nào cũng cần Xem, Nhân bản và Nhập cần Tạo, Tạo một mình không có phạm vi,
    danh mục không có Cùng đơn vị) và từ chối ma trận sai bằng `MATRIX_INVALID`.
- **Mô tả công việc** của vai trò nằm ở bảng `erpRoleProfiles` (migration `202611211400_create_role_profiles`), vì
  Permission Set của plugin không có chỗ để ghi mô tả.
- **Mọi lần ghi vai trò** (tạo, sửa, xoá, gán) chạy trong một giao dịch, qua API Permission Set gắn vào giao dịch đó,
  cùng dòng nhật ký. Hai người lưu cùng lúc thì người sau nhận `ROLE_CONFLICT` (409), nhờ `expectedRevision`.
- **Chỗ ghi dòng nhật ký:**
  - gán cho một người thì dòng nằm trên người đó (`objectType: user`), để "Lịch sử quyền" của người đó thấy;
  - gán cho đơn vị, cho mọi trưởng hay mọi phó thì dòng nằm trên vai trò;
  - đổi trưởng, phó, thành viên ở trang Tổ chức ghi `permission.orgChange` trên người bị đổi (giai đoạn 5).
- **Gán ngoài trang Phân quyền cũng vào nhật ký.** HTTP middleware của nhật ký (`server/audit/http-middleware.ts`) ghi
  thêm các dòng sau khi plugin trả lời thành công:
  - `permission.assign` và `permission.unassign` cho route gán của plugin (tab Vai trò ở trang Tổ chức dùng route này);
  - `permission.userRoles` cho vai trò chọn ở form người dùng: tạo người dùng kèm `roleScopes`, hoặc
    `PUT /users/:id/roleScopes/:scope`.
    Các dòng này ghi sau giao dịch của plugin, giống các dòng quản trị khác ở giai đoạn 3.
- **Quyền thực tế** (`effective`) cộng mọi vai trò của người đó. Với từng thao tác, nó ghi rõ vai trò nào cho thao tác
  đó và người đó nhận vai trò bằng đường nào: trực tiếp, qua đơn vị, là trưởng, là phó, hay mặc định cho mọi người.
  **Kiểm tra một chứng từ** (`check`) trả lời xem được, sửa được hay không, vì phạm vi nào của vai trò nào, qua chứng
  từ nào trong chuỗi, hoặc vì lý do từ chối nào.
- **Mục cài đặt `erp.permissionLog`** (Xem) mở toàn bộ nhật ký đổi quyền. Không có quyền đó thì vẫn đọc được:
  - lịch sử của một vai trò, với quyền xem vai trò;
  - lịch sử của một người, với quyền xem người dùng.
- **Dòng nhật ký có tên người làm.** Dịch vụ phân quyền và dịch vụ tổ chức chỉ ghi mã người làm. Khi người làm chính
  là người gọi yêu cầu, dịch vụ nhật ký tự điền tên của họ (`server/audit/service.ts`), không tốn thêm truy vấn.

### 6d. Trang Phân quyền (giao diện)

Thiết kế chi tiết, bản duyệt thiết kế và các tiêu chí D1–D30 nằm ở `storage/ui-workflow/settings-permissions/`.

- **Trang Phân quyền thay trang Roles của template.** Route `settingsPermissions` ở `/settings/permissions` có bốn tab:
  Vai trò, So sánh vai trò, Người dùng, Nhật ký đổi quyền. Nhóm `permissionManagement` cùng các route `settingsRoles`,
  `settingsRoleCreate` và `settingsRoleEdit` bị bỏ đăng ký. File nguồn vẫn còn. Không cần di chuyển grant trang, vì
  các route đó dùng chung resource `settings:authorization.permission-sets`.
- **Tab Vai trò:**
  - các nút phân hệ có số đếm "đã cấp / tổng";
  - mỗi phân hệ có hai bảng, Danh mục và Chứng từ;
  - hai cách xem: Gọn (mức Không, Chỉ xem, Đầy đủ, Tuỳ chỉnh, kèm phạm vi và nhóm thông tin) và Từng thao tác (mỗi
    thao tác chuẩn một cột, có nút bật cả cột cho các dòng đang chọn);
  - một thanh lưu chung cho cả vai trò;
  - dòng đã sửa mang nhãn "Đã sửa, chưa lưu" có biểu tượng bút, không chỉ đổi màu;
  - lý do bị khoá (ví dụ "Cần quyền Tạo") ghi thành chữ trong ô chọn thao tác.
- **Mục Quản trị** lấy danh sách tài nguyên từ options của plugin (`authorization/permissionSets/options`), trừ các
  loại chứng từ. Grant trên tài nguyên không hiện ra ở đây, như quyền vào trang, được giữ nguyên khi lưu.
- **Mọi chỗ đang xem đều nằm trên địa chỉ trang:** tab, vai trò, tab con, phân hệ, cách xem, bộ lọc nhật ký.
  - Hộp thoại Vai trò mới và Nhân bản là route con `roles/new`; ngăn kéo người dùng là route con `users/:userId`.
  - Mọi lần đổi địa chỉ đều qua leave guard của trang, nên còn thay đổi chưa lưu thì trang hỏi trước. Đổi phân hệ, cách
    xem hay bộ lọc thì giữ bản nháp và không hỏi.
- **Tab Người dùng** chỉ để xem quyền. Tạo, sửa, khoá và đăng xuất tài khoản vẫn ở trang Users có sẵn: đầu trang có
  nút "Quản lý tài khoản", ngăn kéo có nút "Sửa tài khoản". Lý do: chuyển các route con của trang Users sang đây sẽ đổi
  mã trang của chúng. Đơn vị của người đó sửa ở trang Tổ chức.
- **Tab Vai trò ở trang Tổ chức** (`unit-roles.tsx`) giữ nguyên. Nó gán qua route của plugin, và middleware đã ghi
  các lần gán đó vào nhật ký đổi quyền. (Giai đoạn 13 chuyển nó sang route của app để kiểm đúng "Người dùng: gán vai
  trò".)
- **Hoãn:** xem trước "Đổi đơn vị chính", tức cho biết quyền của người đó sẽ đổi ra sao trước khi lưu.
- **Bổ sung khi kiểm trên trình duyệt:**
  - tên vai trò người dùng gõ được hiện nguyên văn, không đưa qua `t()`;
  - ô "Kiểm tra một chứng từ" không còn là form, để gõ số chứng từ rồi đóng ngăn kéo thì không bị hỏi "Bỏ thay đổi?";
  - hộp thoại tạo vai trò trả promise khi lưu, để overlay biết đang lưu và cho đóng;
  - nhật ký hiện tên mục quản trị thay cho mã tài nguyên;
  - có dòng giải thích khi chưa có loại chứng từ nào;
  - thêm nhóm chuỗi `docs.subsystems` và `docs.statuses`.

**Giới hạn đã biết:**

- Lịch sử của một vai trò không có các dòng gán vai trò đó cho từng người, vì các dòng đó nằm trên người được gán.
  Nhật ký đổi quyền đầy đủ thì có đủ.
- Người chỉ có quyền xem nhật ký đổi quyền, không có quyền xem vai trò, thì không vào được trang, vì một route chỉ có
  một `authz`.
- Nhật ký chỉ lọc được theo vai trò và theo ngày. Chưa lọc được theo người làm hay người bị đổi quyền. Muốn xem theo
  một người thì mở "Lịch sử quyền" trong ngăn kéo của người đó.
- So sánh vai trò chưa so mục Quản trị.
- Dòng gán vai trò cho một người không ghi tên người đó (`objectLabel`). Ở tab Nhật ký, dòng đó ghi "người này".

**Kiểm tra:**

- server: `permissions.test.ts`, `permissions-matrix.test.ts`, `permission-trail-routes.test.ts` (gán qua form người
  dùng và qua route plugin đều để lại dòng nhật ký, D29), cùng các test audit, organization và
  `authorization-assignment-safety`;
- client:
  - `permissions-model.test.ts`;
  - `permissions-page.test.tsx`: lưu với `expectedRevision`, xung đột 409, chỉ xem;
  - baseline route và điều hướng cài đặt cập nhật theo trang mới;
  - `permission-management-tabs.test.tsx` giữ một fixture của module Roles cũ để vẫn thử được leave guard của shell.
- Kiểm trên trình duyệt với dev server:
  - đã làm: tạo vai trò (cả mã sai và mã trùng), sửa rồi lưu, bỏ thay đổi khi chuyển tab, Lịch sử, Người được gán,
    nhân bản, xoá, So sánh, Người dùng kèm ngăn kéo và Kiểm tra, Nhật ký kèm bộ lọc, màn điện thoại 375 px (không
    tràn ngang);
  - còn thiếu: chưa có loại chứng từ thật nào, nên phần ma trận chứng từ mới thử bằng test.

## Giai đoạn 6+. Lọc, tìm kiếm, nhật ký bản 2 và sửa bảng dùng chung

### 6g. Lọc nâng cao: phần server

- Sổ đăng ký thêm `filterable`, `ref` (`user`, `unit`) cho trường và `lines` cho bảng dòng. Cột chung lọc được sẵn
  theo kế hoạch: chứng từ có trạng thái, số, ngày tạo, người phụ trách, đơn vị; danh mục có mã, đang dùng, ngày tạo,
  người phụ trách. Trường khác mà không khai báo thì bị 400 `FIELD_NOT_FILTERABLE`. Thứ tự kiểm: trường không có hoặc
  thuộc nhóm bị ẩn vẫn là `FIELD_NOT_ALLOWED` trước, rồi mới tới chưa khai báo lọc. Sắp xếp không bị giới hạn bởi
  `filterable`, theo quy tắc "cột nào cũng sắp được".
- Tôi tự chốt cách biết trường nào giữ mã người hay mã đơn vị: khai báo `ref` trên trường, không đoán theo tên. Bốn cột
  chung `ownerId`, `createdById`, `updatedById` (người) và `unitId` (đơn vị) có sẵn.
- `in`, `notIn`: chỉ trên trường chữ (gồm trạng thái), tối đa 100 giá trị do người chọn. `notIn` giữ cả dòng để trống
  ("không thuộc các giá trị này" thì ô trống cũng không thuộc). Repository không có phép `in`, nên `in` dịch thành OR
  của bằng, `notIn` thành rỗng HOẶC VÀ của khác.
- `@me`: server thay bằng người gọi, trên trường có `ref: 'user'`; trên trường khác thì là chữ thường.
- Đơn vị gồm cấp dưới: cờ `descendants` trên điều kiện, server mở rộng bằng cây trong bản chụp tổ chức (không thêm truy
  vấn), lấy mọi đơn vị con kể cả đơn vị đã tắt, vì chứng từ cũ vẫn có thể thuộc đơn vị đã tắt. "Bằng" một đơn vị có cấp
  dưới thành "thuộc danh sách", "khác" thành "không thuộc". Giới hạn 100 giá trị tính trên đơn vị người chọn, không
  tính đơn vị con.
- Dòng hàng: khai báo `lines` (khoá là tên quan hệ, bảng, trường). Migration của loại khai báo quan hệ `hasMany` từ bảng
  chứng từ sang bảng dòng; điều kiện `<dòng>.<trường>` dịch thành `relation(...).some(...)` của Repository, tức
  `EXISTS`. Policy đọc mở quan hệ đó, chỉ cho các trường lọc được của dòng. Điều kiện dòng chỉ thu hẹp, không vượt phạm
  vi chứng từ. Hai điều kiện dòng nối VÀ, mỗi điều kiện xét trên bất kỳ dòng nào của chứng từ (không bắt cùng một dòng).
  Trường của dòng chưa có nhóm thông tin.
- Một bảng (chứng từ hay dòng) chỉ thuộc một loại; đăng ký từ chối khi trùng.
- Index: quy tắc ghi ở `.agents/rules/documents.md`. Trên Postgres, "chứa" được Repository dịch thành
  `lower(cột) like lower(?)`, nên index trigram phải là `gin (lower(cột) gin_trgm_ops)`, không phải trên cột trần.
  `tests/server/documents-indexes.test.ts` duyệt mọi loại đã đăng ký, đối chiếu với index thật; hiện app chưa có loại
  thật nên phần đó trống, test còn chạy trên loại giả để kiểm chính nó và báo đúng một trường thiếu index. Phần trigram
  chỉ kiểm khi chạy trên Postgres; test chạy SQLite nên chưa kiểm được phần này.
- Hiệu năng (Postgres 17 Docker, 100.000 chứng từ, 300.000 dòng, `scripts/bench/scope.mjs`), p95 trang 20 dòng: trạng
  thái `in` 0,95 ms; cùng phạm vi Cá nhân 24 ms; "chứa" trên tiêu đề 1,3 ms; dòng hàng `EXISTS` 2,1 ms; dòng + trạng
  thái + Cá nhân 2,2 ms. Đếm có giới hạn p95 tối đa 24 ms. Đều dưới ngân sách 50 ms. Số truy vấn của một trang có lọc
  dòng hàng và `in` như nhau ở 10 và 1.000 chứng từ.
- Kiểm: `tests/server/documents-filter.test.ts` (6 test: `in`/`notIn` trên trạng thái, người, đơn vị, quá 100 giá trị,
  danh sách cho phép bằng; `@me` hai người hai kết quả, trên trường người của nghiệp vụ; đơn vị Phòng 2 gồm Phòng 4 và 5,
  tắt cờ thì không; dòng hàng khớp, không khớp, trường dòng không khai báo, dòng không có; người phạm vi Cá nhân không
  thấy gì thêm; tổng theo bộ lọc; trường không khai báo bị 400, nhóm ẩn vẫn `FIELD_NOT_ALLOWED`, cột nội bộ bị từ chối,
  sắp theo trường không lọc được vẫn được; đếm truy vấn), `tests/server/documents-registry.test.ts` (khai báo dòng và
  ref sai bị từ chối, bảng dòng trùng giữa hai loại), `tests/server/documents-indexes.test.ts`. Test cũ của chứng từ và
  phân quyền vẫn qua.
- Gặp một lần: test "một danh sách tốn cùng số truy vấn" của `documents.test.ts` hỏng khi chạy song song bốn file (16
  truy vấn lần đầu, 7 lần sau), chạy lại hai lần đều qua. Lần đo đầu gặp cache quyền còn nguội; test lọc mới làm nóng
  cache trước khi đo để không vướng chuyện này.
- Chưa kiểm trên trình duyệt: chỉ có loại giả.

- Sửa sau (2026-11-21, khi làm giai đoạn 7): phần chỉ chạy trên Postgres của `documents-indexes.test.ts` chưa từng
  được chạy, và fixture loại giả không tạo index trigram nên phần đó fail. Fixture giờ tạo GIN trigram trên
  `lower(cột)` của trường chữ lọc được (cả dòng hàng) và trên `search_text`, lấy tên bảng vật lý từ
  `collections.getPhysical`. Qua trên Postgres và SQLite.

### 6h. Tìm trong danh sách: phần server

- Hàm bỏ dấu ở `server/documents/search.ts` (tên file khác ví dụ trong kế hoạch). `normalizeSearch`: NFD bỏ dấu, "đ"
  thành "d", viết thường, ký tự `|` và khoảng trắng liên tiếp thành một dấu cách.
- Cột `searchText` gồm số chứng từ và số tham chiếu (danh mục: mã), rồi các trường `searchable` theo thứ tự khai báo,
  mỗi phần đã bỏ dấu, ngăn bằng `|`: `|po-001|ref-7|cong ty an phat|`. Tôi tự chốt thêm số tham chiếu vào phần luôn
  tìm được, vì người ta hay dán số của đối tác để tìm. Dấu ngăn cho phép xếp hạng chỉ bằng phép "bắt đầu bằng" và
  "chứa" trên một cột, không cần tính biểu thức trong câu SQL.
- Ghi cột: khi tạo và khi sửa, trong cùng câu UPDATE với giá trị, nên sửa bị từ chối hay lỗi thì cột không đổi. Phần
  đánh số chứng từ của giai đoạn sau phải ghi lại cột (đã ghi vào `.agents/rules/documents.md`).
- `searchable` chỉ trên trường chữ (string, text), không có `ref`, ngoài mọi nhóm thông tin, không trên dòng hàng. Đăng
  ký từ chối các trường hợp khác. Trường ref bị loại vì nó giữ mã người hay mã đơn vị, gõ tên không khớp.
- `q`: tối đa 200 ký tự, tối đa 8 từ khác nhau sau khi bỏ dấu; mỗi từ là một điều kiện "chứa" (Repository tự thoát `%`
  và `_`, nên "50%" chỉ khớp đúng "50%"). Nối VÀ với bộ lọc và phạm vi.
- Xếp hạng khi chưa chọn sắp xếp, ba phần không chồng nhau, mỗi phần theo thứ tự mặc định (mới nhất trước):
  1. số (danh mục: mã) đúng bằng cả cụm đã gõ, `searchText` bắt đầu bằng `|cụm|`;
  2. một trường tìm được nào đó bắt đầu bằng cụm, `searchText` chứa `|cụm`. Kế hoạch ghi "số hoặc tên"; tôi lấy mọi
     trường tìm được, vì loại nào cũng khai báo tên hoặc tiêu đề là trường tìm được, và cách này không cần thêm khai báo
     "trường tên";
  3. phần còn lại.
     Phân trang đi qua ba phần như cách sắp người dùng: chỉ đếm một phần khi trang bắt đầu sau nó, và đếm có giới hạn bằng
     vị trí trang. Phần 1 giữ tối đa 50 mã để loại khỏi phần 2 (số và mã vốn không trùng). Có `sort` thì bỏ xếp hạng.
- Chưa làm lệnh dựng lại `searchText` cho dữ liệu cũ: app chưa có loại thật, chưa có dữ liệu. Quy tắc ghi rằng đổi
  `searchable` trên loại đã có dữ liệu thì phải có migration mới điền lại cột.
- Hiệu năng (Postgres 17, 100.000 chứng từ, GIN trigram trên `search_text`), p95 trang 20 dòng: một từ phổ biến 1 ms,
  một từ hiếm 1 ms, hai từ 2,9 ms, cùng phạm vi Cá nhân 6,9 ms, cùng trạng thái `in` 0,9 ms, phần "đúng số" 12 ms. Đếm
  có giới hạn p95 tối đa 12 ms. Từ dưới 3 ký tự: phổ biến thì nhanh (trang đầy ngay), cùng phạm vi Cá nhân 5,8 ms; hiếm
  thì trigram không thu hẹp được, quét cả bảng, 42 ms. Vẫn dưới ngân sách 50 ms ở 100.000 bản ghi, nhưng tăng theo số
  bản ghi. Cách xử lý khi một loại vượt mức đó: giao diện 6i chỉ gửi `q` khi có ít nhất một từ từ 3 ký tự trở lên, hoặc
  gửi ngay khi người dùng nhấn Enter. Tôi chưa áp giới hạn này ở server, vì tìm số chứng từ ngắn (ví dụ "12") vẫn cần
  được.
- Kiểm: `tests/server/documents-search.test.ts` (5 test, khớp danh sách test của kế hoạch) và
  `tests/server/documents-registry.test.ts` (khai báo `searchable` sai bị từ chối, `searchFields` đúng thứ tự). Test
  index kiểm thêm GIN trigram trên `searchText` khi chạy Postgres. Test đặt kế hoạch ghi vào `documents.test.ts`, tôi để
  ở file riêng cho dễ đọc.
- Hai test đếm truy vấn (`documents.test.ts`, `documents-filter.test.ts`) giờ đo ba lần rồi lấy lần ít truy vấn nhất.
  Khi máy nặng, một lần đo đôi khi có thêm truy vấn do cache của plugin quyền hết hạn đúng lúc. Lấy lần ít nhất vẫn bắt
  được truy vấn tăng theo số bản ghi, vì lúc đó cả ba lần đều tăng.

### 6i. Lọc nâng cao và tìm kiếm: giao diện

Session UI riêng làm, theo design trong `storage/ui-workflow/6i-filters/design.md`; session chính kiểm lại và bù phần
server còn thiếu.

- **Nút Lọc** trên thanh công cụ hiện số điều kiện đang áp, kèm × xoá hết. Hộp lọc mỗi dòng một điều kiện: trường,
  phép so, giá trị, nút bỏ. Ô chọn trường tìm không dấu, chia nhóm "Chứng từ" hoặc "Danh mục" rồi mỗi bảng dòng hàng
  một nhóm. Phép so tuỳ kiểu trường. "Trong khoảng" và các kỳ có tên gửi thành hai điều kiện (từ, tới). Dòng chưa đủ giá
  trị ghi "Chưa xong" bằng chữ mờ, không đỏ, vì đó không phải lỗi, và không bao giờ được gửi.
- **Bộ lọc nhanh** là dòng đầu tiên của chính trường đó trong hộp lọc, nên thanh công cụ và hộp lọc luôn khớp. Ô chữ
  có nút chuyển "chứa" và "bằng đúng".
- **Người và đơn vị:** ô chọn người có "Tôi" đứng đầu, lưu là `@me`. Ô chọn đơn vị có "Gồm cả đơn vị cấp dưới", mặc định
  bật.
- **Ngày:** 17 kỳ dựng sẵn cộng lịch chọn khoảng. "N ngày qua" kết thúc hôm nay, "N ngày tới" bắt đầu hôm nay; tuần bắt
  đầu thứ Hai. Múi giờ lấy của trình duyệt, vì app chưa có cài đặt múi giờ. Một ngày trên trường ngày giờ gửi là khoảnh
  khắc đầu và cuối của ngày đó theo giờ máy.
- **URL:** `filter` là JSON các điều kiện, kỳ ghi bằng tên (`last30days`) nên tính lại mỗi lần mở link; đổi bộ lọc thêm
  một mục lịch sử (Back quay về bộ lọc trước), còn gõ tìm thì thay mục hiện tại. Tối đa 25 điều kiện trên URL, để sau khi
  khoảng và kỳ thành hai điều kiện vẫn dưới giới hạn 50 của server.
- **Điện thoại:** dòng điều kiện là bản nháp trong ngăn lọc, chỉ gửi khi bấm "Áp dụng"; đóng ngăn thì bỏ nháp. Bộ lọc
  cố định cũ (trang Nhật ký) vẫn ghi URL ngay; 6k chuyển trang đó sang điều kiện mới.
- **Ô tìm:** có nút × và phím `/` (bỏ qua khi đang gõ ở ô khác), chờ 300 ms sau lần gõ cuối, huỷ request cũ. Không áp
  thêm giới hạn "từ 3 ký tự" nêu ở 6h, vì đo được vẫn trong ngân sách. Không có kết quả thì nói rõ chữ đã gõ và các bộ
  lọc đang áp, kèm nút "Xoá tìm kiếm và bộ lọc".
- **`DocumentListPage`** (`client/components/document-list.tsx`) là component, chưa phải route: dựng cột, ô tìm, bộ lọc
  nhanh và hộp lọc từ `GET /api/documents/:type`. Mặc định bộ lọc nhanh là trạng thái, người phụ trách, ngày tạo (danh
  mục: đang dùng, người phụ trách). Chưa chọn sắp xếp thì không gửi `sort`, để xếp hạng tìm kiếm của server còn tác dụng.
- Tên nút lọc trên điện thoại (chỉ trình đọc màn hình đọc) bỏ dấu `·`: "Bộ lọc, 2 đang áp".
- **Bù ở server (session chính):** báo cáo 6i chỉ ra người xem thường không có quyền Người dùng hay Tổ chức, nên ô chọn
  người và đơn vị báo lỗi, còn ô trong bảng chỉ hiện mã. Tôi thêm:
  - `GET /api/documents/:type/options/:field`: gợi ý cho trường người hoặc đơn vị, 20 mục một lần, chỉ trả mã và tên
    (không email). Đòi vai trò có quyền xem loại đó, không tính nguồn xem tự động, vì với chứng từ ai cũng có nguồn tự
    động và endpoint này liệt kê danh bạ. Trường thuộc nhóm bị ẩn bị từ chối như khi lọc. `ids` để gọi tên các giá trị
    mà link mang theo.
  - `refs` trong danh sách (`data.refs`) và trong chi tiết (`meta.refs`): tên các người và đơn vị mà các trường mã trên
    trang đang giữ. Đơn vị lấy từ snapshot trong bộ nhớ, người một lần đọc dịch vụ Users. Chỉ các trường có trên bản
    ghi trả về, nên mã trong nhóm bị ẩn không bao giờ được gọi tên.
  - Client: `useDocumentSources(type, unitField)` thay cho đọc endpoint Tổ chức; ô trong bảng hiện tên từ `refs`.
  - Giới hạn: tìm người đi qua bộ tìm của plugin Users, bộ này phân biệt dấu ("Tuấn" ra, "tuan" không ra). Tìm đơn vị
    thì không dấu. Muốn tìm người không dấu thì phải sửa ở plugin, nên tôi chưa làm. (Đã gỡ ở giai đoạn 13: endpoint
    gợi ý dùng chỉ mục người không dấu của app, `server/users/directory.ts`, không cần sửa plugin.)
- Kiểm: tsc client, eslint và prettier trên các file đã đổi; vitest 28 file liên quan (215 test) do session UI chạy,
  session chính chạy lại 5 file (47 test) và `document-list.test.tsx` sau khi nối `refs` (11 test, thêm test tên từ
  `refs` và không gọi endpoint Tổ chức); `tests/server/documents-refs.test.ts` mới. **Chưa kiểm trên trình duyệt** vì
  chưa có loại chứng từ thật để mở; sẽ bấm thử hộp lọc trên trang Nhật ký ở 6k.

### 6j. Nhật ký bản 2: dữ liệu và server

- Migration `202611211500_audit_v2` chạy với `transaction: false`: trên Postgres thêm cột giữ khoá bảng tới lúc commit,
  một transaction bao cả lần điền lại 1 triệu dòng sẽ khoá nhật ký suốt thời gian đó. Bù lại, mỗi bước chạy lại được:
  cột chỉ thêm khi chưa có, điền lại chỉ lấy dòng `searchText` còn rỗng, index dùng `IF NOT EXISTS`. Dừng giữa chừng
  thì chạy lại là tiếp.
- Ngoài các cột của kế hoạch, tôi tự chốt thêm `apiKeyId` và `apiKeyName`. Kế hoạch ghi "tên key, chủ key và đơn vị của
  chủ key": chủ key là `actorId` sẵn có (phiên của key là phiên của chủ), đơn vị là đơn vị của chủ, còn tên key cần cột
  riêng để lọc và hiện được. Tên key đọc qua chính connection đang ghi, mỗi key 5 phút một lần, vì bảng `apikey` thuộc
  plugin API Keys và không có bản chụp trong bộ nhớ. Đây là lần đọc duy nhất `record` được làm. Ngoài lần đó, ghi một
  dòng vẫn là một câu INSERT (có test đếm truy vấn).
- Đơn vị chụp từ snapshot tổ chức đang có trong bộ nhớ (`OrganizationService.peek()`), không đọc thêm. `recordStandalone`
  nạp snapshot trước. Dòng ghi khi tiến trình chưa từng nạp snapshot thì không có đơn vị. Trong thực tế snapshot nạp
  ngay ở lần đọc quyền đầu tiên, trước mọi thao tác ghi.
- Đơn vị chính đứng đầu `actorUnits`; `actorUnitId`, `actorUnitName` là đơn vị chính. Cột Đơn vị sắp theo tên đó.
- Điền lại dòng cũ: bảng ánh xạ viết thẳng trong migration. Chứng từ cũ chỉ có module `doc.<loại>`, không có phân hệ, vì
  migration không đọc sổ đăng ký (sổ nằm trong code, đổi theo thời gian). Để bù, lọc theo phân hệ ở route tìm cả các
  module chứng từ mà sổ đăng ký hiện tại xếp vào phân hệ đó. Tài khoản lấy `username`, không có thì email, của bảng
  người dùng lúc chạy migration.
- Thiết bị sắp theo loại thiết bị rồi thời gian. Kế hoạch ghi "loại thiết bị rồi trình duyệt"; tôi bỏ trình duyệt vì
  thêm một cột vào khoá con trỏ và index chỉ để phân thứ tự trong cùng một loại, ít giá trị.
- Con trỏ: base64url của mảng (sắp, chiều, dấu vân tay bộ lọc, phần, giá trị, thời gian, mã). Dòng không có giá trị ở
  cột sắp là phần thứ hai, luôn đứng cuối ở cả hai chiều, mới nhất trước. Lý do: SQLite và Postgres xếp NULL khác nhau,
  tách thành hai phần thì kết quả giống nhau trên hai database và mỗi phần vẫn đi theo index. Trong cùng giá trị, thời
  gian và mã đi cùng chiều với cột sắp. Con trỏ của sắp xếp, chiều hay bộ lọc khác bị 400 `AUDIT_CURSOR_MISMATCH`.
- Tổng đếm tối đa 1.000 bằng cách lấy tối đa 1.001 mã. Danh sách nhiều giá trị (loại thao tác, người, thao tác, đơn
  vị) gửi bằng dấu phẩy, tối đa 100 giá trị. Đơn vị mặc định gồm cấp dưới; `unitDescendants=false` để tắt.
- Endpoint mới `GET /api/audit/modules`: các module của Cài đặt hệ thống và các loại chứng từ đã đăng ký, mỗi module
  một truy vấn `LIMIT 1` theo index (module, thời gian), giữ 60 giây. Chỉ cần quyền đọc nhật ký; kế hoạch ghi "lọc
  theo quyền", nhưng người đọc được nhật ký đã thấy mọi dòng, nên không lọc thêm.
- File test của migration là `tests/database/audit-v2-migration.test.ts`; test đọc ở file mới
  `tests/server/audit-v2.test.ts` để `audit.test.ts` không phình. Test sắp xếp đi hết cả 10 cột, mỗi cột hai chiều:
  Sau tới hết, Trước về lại từng trang, Trang cuối. Có dòng trùng thời gian và dòng rỗng. Qua trên SQLite và Postgres.
- Bench ở file mới `scripts/bench/audit-v2.mjs` thay vì sửa `audit-1m.sql`, vì cần đo cả lần điền lại theo lô do
  ứng dụng tính, việc mà SQL thuần không làm được.
- Hiệu năng (Postgres, 1 triệu dòng, trang 50 dòng), p95: trang đầu 3,6 ms; lọc module 11 ms; đơn vị gồm 5 đơn vị
  con 6,3 ms; sắp theo người thực hiện 2 ms, cùng lọc module 12 ms, trang sâu (sau dòng thứ 600.000) 2,1 ms; Trang cuối
  1,8 ms; tìm một từ phổ biến 17 ms, một từ hiếm 50 ms; đếm có giới hạn 1,2 ms, cùng từ hiếm 55 ms. Tìm từ hiếm cộng
  trang với đếm là khoảng 105 ms, vượt ngân sách 100 ms, nên đếm chạy song song với đọc trang. Không có cột sắp nào vượt
  ngân sách, nên không bắt chọn khoảng thời gian.
- Điền lại 1 triệu dòng mất 408 giây (1.000 lô), cộng 114 giây dựng 12 index. Vì migration không bọc transaction, bảng
  vẫn đọc ghi được trong lúc đó; nâng cấp một cài đặt có nhật ký lớn nên chạy ngoài giờ làm.
- Quy tắc ghi và đọc nhật ký, và cách viết migration trên bảng lớn, ở `.agents/rules/audit.md` (mới, có trong mục lục
  của AGENTS.md).

### 6l. Tìm kiếm chung: phần server

- `GET /api/search?q=…&limit=…`: `q` từ 2 tới 200 ký tự, `limit` tối đa 5. Phần xử lý ở
  `server/documents/global-search.ts` (`GlobalSearch`, token `globalSearchToken`). Sổ đăng ký có cờ `globalSearch`,
  mặc định bật.
- Mỗi loại gọi đúng `DocumentService.list` với `q`, nên phạm vi và nhóm ẩn áp như danh sách. Tôi tự chốt: loại không
  có vai trò xem nhưng người dùng có nguồn xem tự động (người duyệt, người được chia sẻ) vẫn được tìm, vì danh sách cũng
  cho họ xem các chứng từ đó.
- Server bỏ các nhóm đã trả lời mà không có kết quả; nhóm quá giờ hay lỗi vẫn trả về, kèm `state`. Thiết kế chỉ hiện
  nhóm và tab có kết quả, nên giao diện không phải lọc lại.
- Giới hạn 500 ms mỗi loại. Trên Postgres mỗi loại chạy trong transaction riêng với `SET LOCAL statement_timeout`, nên
  truy vấn thật sự dừng, và các loại chạy song song. Song song thì mỗi loại giữ một connection của pool; với nhiều loại
  hơn kích thước pool thì các loại sau phải chờ, nên khi số loại thật vượt khoảng 10 cần đo lại. Trên SQLite các loại
  chạy lần lượt; truy vấn quá giờ không dừng được, chỉ bị bỏ kết quả.
- "Mở chứng từ" (`exact`): tra sổ chứng từ bằng chính chữ đã gõ, rồi bằng bản viết hoa, mỗi lần là một tra cứu bằng
  phép bằng trên index, vì số chứng từ viết hoa mà người dùng hay gõ chữ thường. Mỗi kết quả kiểm lại qua đường đọc
  danh sách (lọc `number`), nên không ghi dòng "bị từ chối" vào nhật ký, và chứng từ ngoài phạm vi không lộ. Chỉ chứng
  từ có số; danh mục tìm theo mã trong nhóm của nó.
- Tab của một loại trên trang `/search` đọc danh sách của loại đó (`GET /api/documents/:type/records?q=`), có phân trang
  sẵn, nên endpoint chung không cần phân trang.
- Kiểm: `tests/server/global-search.test.ts` trên SQLite và Postgres: loại không xem được không có nhóm; phạm vi Cá
  nhân không thấy chứng từ của người khác, kể cả ở "Mở chứng từ"; người không có quyền gì nhận kết quả rỗng; một loại
  làm chậm 900 ms bị báo `timeout`, các loại khác vẫn trả, cả lần tìm dưới 1 giây (SQLite đo 548 ms); `q` 1 ký tự là
  400; chưa đăng nhập là 401. Đo với 5 loại giả của fixture, không phải 10 như kế hoạch ghi.

### 6k. Nhật ký bản 2: giao diện

Ghi chú thiết kế, mẫu tham khảo (GitHub, Datadog, Vercel, Attio, Netguru trên Dribbble, SaaSFrame, mã nguồn Frappe
`activity_log_list.js`), ảnh và script kiểm ở `storage/ui-workflow/6k-audit/`.

- Hai tab Hoạt động và Thời hạn lưu. Ô "Phân hệ / module" đứng đầu toolbar, là combobox nhóm theo phân hệ, tìm không
  dấu; chọn một module thì ẩn cột Module.
- Toolbar một hàng: tìm, Khoảng thời gian, Người thực hiện, nút Lọc của 6i và hai lối tắt "Đăng nhập sai", "Bị từ chối
  quyền" (loại trừ nhau vì server nhận một `preset`). Dưới 1536px lối tắt chỉ hiện icon kèm `aria-label` và tooltip.
  (Sau này: đợt A2 thay lối tắt bằng ô số liệu, rồi 2026-11-22 bỏ cả ô số liệu, xem mục đợt A2 bên dưới.)
- Bảng: thời gian hai dòng, người thực hiện có vòng chữ viết tắt cùng tài khoản và đơn vị, thao tác có ô icon theo loại
  thao tác (`--audit-*`, nay là alias của `--tone-*`), kết quả bị từ chối nhãn đỏ, lỗi nhãn cam, thành công là chữ
  thường. Thiết bị, Nguồn, Loại thao tác ẩn sẵn (`meta.defaultHidden`). Không bao giờ hiện mã nội bộ của đối tượng.
- Phân trang con trỏ trên chân bảng chung (`pageBounds`); tổng bị chặn thì hiện "Hơn 1.000 dòng" và tắt Trang cuối.
  Trang cuối có thể trùng vài dòng với trang trước, chấp nhận vì là bản chất của con trỏ.
- `DataTable` dùng chung có thêm `leadingFilter`, `pageBounds`, `meta.defaultHidden`, trường lọc nhận `operators`,
  `maxChoices`, `periodGroups`, và `DataTableSheetOnly`; sửa lỗi hộp cấu hình cột giữ cột đã gỡ.
- Danh mục mã thao tác `AUDIT_ACTIONS` ở client; test độ phủ đọc mã từ `server/` nên mã mới thiếu tên là fail.
- Main session bù ba chỗ server mà 6k báo thiếu: sắp xếp theo Loại thao tác (khoá `category`, migration
  `202611211610_audit_sort_category` thêm index `(category, occurredAt, id)`), lọc nhiều kết quả và nhiều nguồn cùng lúc
  (`results`, `sources`; trang bỏ `maxChoices: 1`), và `@me` trong `actorIds`. Test qua trên SQLite và Postgres.
- Còn thiếu ở server, để lại: endpoint liệt kê mã thao tác (`GET /api/audit/actions`); lookup người và đơn vị riêng cho
  nhật ký (đang dùng `erp/users` và `org/units`, cần quyền của hai trang đó); mã `authorization.*` sinh từ route
  wildcard nên mất tên thao tác thật; danh sách không trả tên hiện tại của đối tượng khi lúc ghi không có tên; nhãn đối
  tượng của thời hạn lưu ghi bằng tiếng Anh. Lựa chọn "Tôi" trong ô Người thực hiện để cho đợt làm lại giao diện.
- Kiểm: tsc toàn app sạch lúc session 6k kết thúc; 12 file test client 96/96; trình duyệt sáng, tối, 1440, 390, 375px.
  Chưa thấy "Hơn 1.000 dòng" trên trình duyệt (DB có khoảng 270 dòng), chưa xem tiếng Anh và tiếng Trung.

### 6l. Tìm kiếm chung: giao diện

Chi tiết thiết kế và bảng mẫu tham khảo (Linear, Raycast, GitHub, shadcn/cmdk, Superhuman, Notion, Frappe UI, ERPNext
awesome bar) ở `storage/ui-workflow/6l-search/design.md`.

- Ctrl+K / ⌘K mở palette ở mọi trang; có nút dưới brand trên rail và nút 44px trên header điện thoại. Bấm lại phím tắt
  thì đóng; đóng thì focus về chỗ cũ, trừ khi palette vừa mở trang khác.
- Palette gồm: trang vào gần đây (localStorage theo người và basename, giữ 10, hiện 5), Trang (module cài đặt và Hộp
  thư, khớp tiêu đề, tối đa 8), Mở chứng từ (khớp đúng số), Chứng từ và danh mục (xoay vòng giữa các loại, tối đa 8),
  Tìm trong danh sách đang mở, Xem tất cả kết quả. Khớp không dấu, "đ" như "d", mọi từ phải có; phần khớp in đậm.
- Mỗi hàng có ô icon tô màu theo loại (token ngữ nghĩa): trang `primary/10`, chứng từ khớp số `primary` đặc, chứng từ
  theo màu trạng thái của nó, danh mục `--chart-2`, tạo mới màu success, loại chưa tải xong màu warning. Đây là lần đầu
  áp quy tắc "ít nhất 5 mẫu tham khảo" của chủ dự án.
- Trang `/search` (`authz: 'skip'`, không phải quyền trang): tab Tất cả và một tab mỗi loại kèm số đếm; loại bị timeout
  vẫn hiện một khối "Loại này chưa tải xong" dẫn tới danh sách của nó.
- Chưa có route bản ghi nên mở chứng từ đi `/search?q=<số>&type=<loại>`; `client/lib/document-links.ts` là chỗ duy nhất
  sinh link, `DOCUMENT_TYPE_ROUTES` chờ các giai đoạn sau điền.
- `cmdk` ở devDependencies (chỉ client dùng).
- Khoảng trống server để lại: list không trả `label` như `/api/search`; describe trả 403 cho người chỉ xem qua nguồn tự
  động; chưa có API "loại tôi được tạo"; kết quả tìm chưa kèm URL bản ghi.
- Kiểm: tsc toàn app sạch; 11 file test shell/layout/palette 82/82 qua (sau khi `layout-i18n.test.tsx` mock palette,
  vì harness đó không mount phiên đăng nhập); trình duyệt sáng, tối, 390px. Chưa thấy với loại chứng từ thật.

### Đóng giai đoạn 6+

- Đã xong 6f tới 6l. Mỗi mục ở trên ghi lại các lần kiểm theo phạm vi. Trạng thái của table.md, sidebar.md và audit.md
  đã được cập nhật.
- Chưa bấm thử được vì chưa có loại chứng từ thật. Các phần này mới chỉ có test và dữ liệu giả:
  - lọc, tìm và gợi ý người hay đơn vị trên một danh sách chứng từ thật;
  - nhóm chứng từ trong Ctrl+K: Mở chứng từ, Tạo …, Tìm trong danh sách;
  - tab theo loại trên `/search`;
  - nhóm thông tin nhạy cảm bị ẩn trong nhật ký với một loại thật.
- Chủ dự án đánh giá phần nhìn của mọi trang là đơn điệu (2026-11-21). Vì vậy giai đoạn 6+ đóng lại kèm một việc mở:
  áp [visual-language.md](visual-language.md) cho mọi trang, cũ lẫn mới. Bước 1 và 2 (token và thành phần dùng chung)
  đang làm; các bước sau làm sau khi có báo cáo rà soát UX ba trang quản trị
  (`storage/ui-workflow/ux-review-admin/report.md`).

## Giai đoạn 7. Đánh số chứng từ: phần server

Mã ở `server/numbering/` (`pattern.ts` thuần, `service.ts` là `NumberingService`, token `numberingServiceToken`),
route `server/routes/numbering.ts`, migration `202611211600_create_numbering`. Trang quản trị chưa làm (phiên giao
diện sau). Quy tắc cho agent sau ở [.agents/rules/numbering.md](../../.agents/rules/numbering.md).

- **Múi giờ nghiệp vụ là hằng số `Asia/Ho_Chi_Minh`** (`NUMBERING_TIME_ZONE`). App chưa có cài đặt múi giờ; kỳ của
  bộ đếm (năm, tháng, ngày) đọc ngày chứng từ theo múi giờ này, để 23 giờ 30 ngày 31/12 giờ Việt Nam vẫn thuộc năm cũ
  dù server chạy UTC. Trường `date` (`YYYY-MM-DD`) lấy nguyên như đã ghi. Khi app có cài đặt múi giờ thì thay hằng
  số này.
- **Ngày của chứng từ:** loại khai `numbering.dateField` (trường date hoặc datetime) thì kỳ đọc từ trường đó; không
  khai thì lấy lúc tạo. Mặc định của sổ đăng ký: chứng từ `<KEY>-{YYYY}-{#####}` đặt lại theo năm, danh mục
  `<KEY>{#####}` không đặt lại. Mẫu mặc định được tạo lười (`<type>:default`) lần đầu loại cần số, nên không cần seed.
- **Chia hai bước quanh transaction lưu.** `plan` chạy trước transaction: đọc mẫu và cài đặt, chọn mẫu đầu tiên thoả
  điều kiện, tính kỳ và đơn vị. `issue` chạy trong transaction, là bước cuối trước khi chèn chứng từ: một câu
  `INSERT … ON CONFLICT (series_id, period_key, unit_key) DO UPDATE SET last_value = last_value + 1 RETURNING` trên
  Postgres và SQLite. Câu này vừa tạo dòng bộ đếm lần đầu vừa tăng nó, khoá dòng tới khi transaction kết thúc, nên các
  lần lưu song song xếp hàng trên dòng đó và không bao giờ chung số; lưu lỗi thì bộ đếm lùi theo. Khoá giữ ngắn nhất có
  thể vì mọi việc đọc đã làm xong trước khi mở transaction. Dialect khác dùng tăng, chèn nếu chưa có, rồi đọc lại.
- **Câu lệnh trong transaction đi thẳng qua knex với tên vật lý** (`numbering_counters`, `numbering_series`,
  `doc_registry`, đặt cứng trong service). Đo được: câu query builder đầu tiên trên một collection trong transaction
  đọc metadata của collection đó, 7 câu trên SQLite, nên đi qua query builder thì cấp số thêm 9 câu thay vì 1 hoặc 2.
  `tx.client()` trong `connection.transaction()` trả về knex của transaction (đã đọc mã `@nocobase/db` và có test: lưu
  bị lùi thì bộ đếm không tăng; nếu câu tăng chạy ngoài transaction thì trên SQLite sẽ chờ mãi).
- **Cache 30 giây mỗi tiến trình** cho mẫu và cài đặt của từng loại; thay đổi trong cùng tiến trình xoá cache ngay.
  Cache cũ không sinh trùng số được, vì bộ đếm luôn đọc và tăng trong database. Ba trường hợp cache cũ đã chặn:
  (1) tiến trình khác vừa sửa hay xoá một mẫu chưa cấp số: lần cấp đầu đánh dấu "đã cấp" bằng câu cập nhật có điều
  kiện mẫu và cách đặt lại còn như lúc đọc; không khớp thì báo `NUMBERING_SERIES_CHANGED`, transaction lùi, người dùng
  lưu lại; (2) tiến trình khác vừa có số nhập tay mà cache còn ghi "chưa có số tay": số sinh ra có thể trùng số tay,
  ràng buộc không trùng chặn lại (409 `NUMBER_TAKEN`), bộ đếm lùi và cache bị xoá nên lần lưu sau bỏ qua số đó;
  (3) đổi điều kiện, thứ tự, đang dùng ở tiến trình khác thì tối đa 30 giây sau mới có hiệu lực, chấp nhận được.
- **Kiểm tra phần chữ cố định:** mỗi mẫu phải bắt đầu bằng chữ cố định (`A-`), và hai mẫu của cùng loại bị chặn khi
  phần chữ cố định đầu của mẫu này là đầu của mẫu kia hoặc bằng nhau (`prefixesOverlap`). Mọi số của một mẫu bắt đầu
  bằng phần chữ đó, nên hai phần chữ khác nhau trước khi một bên hết thì hai mẫu không thể ra cùng số, bất kể mã thay
  thế phía sau sinh ra gì. Quy tắc này chặt hơn cần thiết (`A-{YYYY}` và `A-X{###}` bị chặn dù thực tế khó trùng)
  nhưng đơn giản và chắc. Mẫu ngừng dùng vẫn được so, vì có thể bật lại.
- **Đặt lại theo kỳ thì mẫu phải hiện kỳ đó:** theo năm cần `{YYYY}` hoặc `{YY}`, theo tháng cần thêm `{MM}`, theo
  ngày cần thêm `{DD}`. Không thì sang kỳ mới sẽ cấp lại đúng các số của kỳ trước.
- **Mẫu đã cấp số thì khoá chữ mẫu và cách đặt lại**, không xoá được, chỉ ngừng dùng; điều kiện và đang dùng vẫn sửa
  được. Lý do: số đã cấp phải còn khớp với dãy của bộ đếm. Cả sửa lẫn xoá đều kiểm lại "chưa cấp số" ngay trong câu
  ghi, để một số vừa cấp ở tiến trình khác không lọt.
- **Mẫu không mặc định phải có ít nhất một điều kiện; mẫu mặc định luôn cuối, luôn đang dùng, không điều kiện**, không
  xoá được. Như vậy lúc nào cũng có mẫu áp dụng, và một mẫu không điều kiện đặt trên cùng không che hết các mẫu khác.
  Mẫu mới đặt ngay trên mẫu mặc định. Đổi thứ tự phải liệt kê đủ mọi mẫu trừ mẫu mặc định, mỗi mẫu một lần.
- **Điều kiện:** `eq`, `ne`, `in` trên trường của chính loại đó, thêm `unitId` và `referenceNo` với chứng từ; tối đa 10
  điều kiện, tất cả phải đúng; so sánh dạng chữ như form gửi lên. Đủ cho "Trường K = X" và giống cách chọn luồng duyệt;
  so sánh lớn nhỏ để sau khi có nhu cầu thật.
- **Nhập số tay:** mặc định danh mục cho phép (ô mã của danh mục vốn để người dùng gõ), chứng từ không; quản trị bật
  tắt riêng từng loại, `null` là theo mặc định. Số tay phải không trùng, không làm đổi bộ đếm.
- **Cờ `manualUsed`:** chỉ khi một loại từng có số nhập tay thì số tự cấp mới được tra xem đã có chưa (thêm 1 câu), và
  gặp số đã có thì tăng tiếp, tối đa 1000 lần. Loại chưa từng có số tay không tốn câu tra nào.
- **Chốt cuối là ràng buộc không trùng trong database:** `(type, number)` trên sổ chứng từ (`uq_doc_registry_number`,
  thay index thường cũ; dòng cũ có số rỗng nên không cần kiểm) và `code` không trùng trên bảng của mỗi danh mục (mỗi
  migration của danh mục phải thêm). Vi phạm thành 409 `NUMBER_TAKEN`.
- **`{DV}` là id đơn vị**, vì id không đổi sau khi tạo (organization.md), còn tên thì đổi được; mã đơn vị chính là id
  quản trị tự đặt khi tạo. Mẫu có `{DV}` mà chứng từ không có đơn vị thì báo `NUMBERING_UNIT_REQUIRED`.
- **Đặt số tiếp theo** phải lớn hơn số lớn nhất đã cấp trong kỳ (và đơn vị) đó. Câu kiểm tăng bộ đếm trước để khoá
  dòng, nên một số cấp cùng lúc không lọt qua. Số tay lớn hơn không chặn việc đặt, vì số tự cấp sẽ bỏ qua nó.
- **Xem trước** chỉ dựng số 1 của mẫu đang soạn và không đụng database; "số tiếp theo" ở danh sách mẫu chỉ đọc bộ đếm.
- **Quyền:** mục cài đặt `numbering.series` với `read` và `update`, khai ở `server/providers/documents.ts`
  (`NUMBERING_SETTINGS`), phần riêng "Đánh số chứng từ" trong trang Vai trò. Mọi route nằm sau `auth.required()` và
  kiểm `settings:numbering.series`.
- **Nhật ký:** mỗi thay đổi quản trị ghi một dòng trong cùng transaction (`numbering.seriesCreate`, `seriesUpdate`,
  `seriesDelete`, `seriesOrder`, `counterSet`, `settingsUpdate`; đối tượng `numbering.series`), thuộc module
  `numbering` của Cài đặt hệ thống, giá trị cũ và mới trong `changes`. Cấp số khi lưu chứng từ không ghi dòng riêng, vì
  dòng `record.create` đã có số.
- **Trên mỗi chứng từ** lưu `number` và `numberingSeriesId` (cột chung mới trong `DOCUMENT_COLUMNS`); `searchText` và
  sổ chứng từ được ghi cùng câu chèn, nên tìm theo số chạy ngay.
- Kiểm: `tests/server/numbering.test.ts` (11 test) và `tests/database/numbering-migration.test.ts` (lên, xuống, lên lại
  trên database thật) qua trên cả SQLite và Postgres 17 (Docker). Các tình huống của kế hoạch: 50 lần lưu song song
  cùng mẫu ra đúng 0001 tới 0050, bộ đếm 50; ngày 31/12 rồi 01/01 về 1, quay lại năm cũ thì đi tiếp; `{DV}` mỗi đơn
  vị một dãy; mẫu theo điều kiện K = X, ngừng dùng thì về mặc định; số tay trùng bị 409; đặt số tiếp theo 42, gõ tay
  0043, tự cấp ra 0042 rồi 0044; đặt số tiếp theo thấp hơn hay bằng số đã cấp bị 400; phần chữ cố định chồng nhau bị
  chặn khi thêm và khi sửa; mẫu đã cấp số không xoá, không đổi chữ mẫu được; xem trước không làm tăng bộ đếm; danh mục
  để trống mã được cấp `X00001`. Thêm: số tay ở tiến trình khác lúc cache cũ bị chặn bằng ràng buộc rồi lần sau bỏ qua;
  lưu lỗi sau khi cấp số thì bộ đếm lùi (qua route, và gọi thẳng service trong transaction bị lùi); số câu trong
  `issue` tối thiểu của 3 lần là 1, lần đầu và khi có số tay là 2; route 401 khi chưa đăng nhập, 403 khi không có
  quyền, quyền xem đọc được nhưng mọi thao tác sửa bị 403; nhật ký có đủ 6 hành động, module `numbering`.
- Test cũ bị ảnh hưởng (chứng từ, lọc, ref, đăng ký, tìm kiếm, tìm chung, phân quyền, ma trận quyền, nhật ký đổi
  quyền, nhật ký 1 và 2, `authorization-assignment-safety`, migration khung chứng từ và nhật ký 2): 17 file, 73 test qua
  trên SQLite. Trên Postgres chạy 17 file song song thì 6 test quá 30 giây vì cùng một container; chạy lại 6 file đó
  với 2 worker thì qua, trừ `documents-indexes.test.ts`: fixture loại giả không tạo index trigram nên phần chỉ kiểm
  trên Postgres báo thiếu `testDocA.title`, `searchText`, `testDocALines.product`. Lỗi này có từ giai đoạn 6g (test đó
  chưa từng chạy trên Postgres), không do giai đoạn 7, chưa sửa.

### Giai đoạn 7: giao diện Đánh số

- Trang Cài đặt hệ thống › Đánh số chứng từ (`client/pages/settings/numbering/`), route `/settings/numbering`, ô
  ListOrdered tông orange, `authz` mục cài đặt `numbering.series` quyền read. Ba hộp thoại là route con cần quyền
  update: `new`, `:seriesId/edit`, `:seriesId/next`; tên hiển thị trong quyền trang lấy từ `presentation.title`. Loại
  đang chọn, ngày và đơn vị để xem số tiếp theo nằm trong URL (`?type=`, `?date=`, `?unit=`). Thiết kế, tám mẫu tham
  khảo (Dynamics 365 F&O, NetSuite, ERPNext, Odoo, SAP B1, Business Central, Zoho, QuickBooks) và tiêu chí kiểm ở
  `storage/ui-workflow/numbering-ui/design.md`.
- Bố cục hai ô như Database Explorer: trái là loại nhóm theo phân hệ, có ô tìm; phải là loại đang chọn với "Nhập số
  tay" (mặc định của loại, cho phép, không cho phép), ngày và đơn vị để xem số tiếp theo, danh sách mẫu. Tên loại, tên
  trường và phân hệ server gửi là khoá dịch thì dịch, không có khoá thì hiện nguyên văn.
- Danh sách mẫu đi theo đúng thứ tự hệ thống xét và không sắp xếp theo cột. Đây là ngoại lệ có chủ đích của luật "cột
  nào cũng sắp xếp được": mẫu đầu tiên thoả điều kiện được dùng, sắp theo cột sẽ làm người xem hiểu sai thứ tự xét.
  Đổi thứ tự bằng tay nắm kéo (từ khi danh sách rộng 48rem) hoặc Lên, Xuống trong menu của từng mẫu (mọi độ rộng, có
  bàn phím). Mẫu mặc định luôn cuối, không kéo, không ngừng dùng, không xoá.
- Hộp thoại mẫu: ô chữ mẫu, nút chèn mã tại con trỏ, mẫu tách thành chip có tên từng mã, xem trước số đầu tiên qua
  `POST …/preview` sau 300 ms ngừng gõ. Điều kiện 1 tới 10 dòng; danh sách trường lấy từ mô tả loại khi người xem đọc
  được, không thì là ô chữ tên trường. Mẫu đã cấp số khoá chữ mẫu và đặt lại, có khung giải thích cách làm.
- Điều kiện đọc bằng tên: trường theo tiêu đề trong mô tả loại, giá trị là id người hay đơn vị thì đọc tên qua
  `GET /api/documents/:type/options/:field?ids=` (endpoint bộ lọc của loại đang dùng), trường boolean đọc Có hoặc Không;
  không đọc được mô tả hay không biết giá trị thì hiện nguyên văn. Trong hộp thoại, trường đơn vị so một giá trị chọn
  bằng cây đơn vị, boolean chọn Có hoặc Không, id người hay danh sách đơn vị gõ tay thì có dòng "Tức là: tên". Loại
  chứng từ chưa có trường kiểu lựa chọn (registry chỉ có string, text, số, boolean, ngày), nên chưa có nhãn lựa chọn
  nào khác để hiện.
- Mọi lý do từ chối có chữ trong `numbering.errors.*` và nằm dưới đúng ô (`REASON_FIELDS` ở `model.ts`):
  `PATTERN_RESET` dưới ô đặt lại, các lỗi mẫu dưới ô mẫu, `NUMBERING_CONDITION_INVALID` dưới điều kiện,
  `NUMBERING_NEXT_TOO_LOW` dưới ô số mới, `NUMBERING_UNIT_REQUIRED` dưới ô đơn vị; còn lại ở đầu form.
- Đặt số tiếp theo: chọn ngày thuộc kỳ (mẫu không đặt lại thì không hỏi), đơn vị khi mẫu có `{DV}`, số tiếp theo hiện
  tại đọc lại theo ngày và đơn vị; client chặn số nhỏ hơn số đó, server vẫn chặn.
- Không dùng `useSubmission`: đây là các route riêng của module đánh số, không ghi qua Repository chuẩn và không nhận
  khoá thao tác; lưu lại cùng giá trị cho cùng kết quả.
- "Đã cấp số" là nút mở lời giải thích khi bấm hay chạm, không dựa vào di chuột. Hộp thoại trên điện thoại là tấm
  trượt từ đáy rộng hết màn (thay đổi chung ở `RouteOverlay`, xem mục điện thoại và máy tính bảng bên dưới).
- Dữ liệu: ứng dụng dev chưa đăng ký loại chứng từ nào (`defineDocumentType` mới chỉ dùng trong test), nên kiểm trên
  trình duyệt chặn và trả giả `/api/numbering/*` (`storage/ui-workflow/numbering-ui/responsive.mjs`); chưa thấy trang
  chạy với loại thật.

## Giai đoạn 8. Quy trình chứng từ: phần server

Mã ở `server/process/` (`declaration.ts` kiểu khai báo và kiểm tra, `lifecycle.ts` dựng lifecycle, `engine.ts` là
`ProcessEngine` sau token `processEngineToken`, `progress.ts` các câu khoá và tổng hợp, `parameters.ts` phiên bản tham
số, `documents.ts` phần dòng và nguồn mà `DocumentService` gọi, `approval.ts` chỗ cắm luồng duyệt), provider
`server/providers/process.ts`, route quản trị `server/routes/process.ts`, các route bước của một chứng từ thêm vào
`server/routes/documents.ts`, migration `202611211800_create_process`. Trang Cài đặt hệ thống › Quy trình chưa làm
(phiên giao diện sau). Quy tắc cho agent sau ở [.agents/rules/process.md](../../.agents/rules/process.md).

- **Dựng trên `@nocobase/lifecycle` 0.1.0-beta.6, mỗi loại chứng từ và mỗi phiên bản quy trình một lifecycle**, tên
  `doc.<loại>.v<n>`, khoá `doc.<loại>`, lưu tên vào cột `processDefinition` của chứng từ. Trạng thái, lúc đổi
  (`statusChangedAt`) và số phiên bản bản ghi (`lifecycleVersion`) do lifecycle ghi; tạo chứng từ cũng đi qua
  `runtime.create` trong transaction lưu. Lý do: thư viện đã có sẵn nhật ký bước, chặn ghi đè khi trang cũ
  (`expect.version`), chạy việc kéo theo sau khi commit có thử lại, và vẽ sơ đồ; tự làm lại là việc tốn nhất có thể.
  Đổi các bước là khai phiên bản mới (`process.version`, bản cũ để trong `process.previous`), chứng từ cũ chạy tiếp
  bản của nó, đúng process.md.
- **Phần duyệt chung cho mọi loại, phần thực hiện chỉ khi loại khai `process.execution`.** Bước của người: Gửi duyệt
  (`submit`, từ Nháp hoặc Bị trả lại), Rút lại (`withdraw`, cùng quyền `submit` như approval.md), Huỷ, Tạm dừng, Tiếp
  tục, Đóng. Bước của hệ thống (`manual: false`): Duyệt, Trả lại, Từ chối (cho giai đoạn 9) và bốn bước tự động Bắt
  đầu (Đã duyệt → Đang thực hiện), Về Đã duyệt, Hoàn tất, Mở lại (Hoàn tất → Đang thực hiện). Gọi bước hệ thống qua API
  bị 400 `INVALID_STEP`. Loại có phần thực hiện tự có thêm ba thao tác `pause`, `resume`, `close` trên trang Vai trò
  (trừ khi đã tự khai), loại không có thì không đổi gì, nên test đăng ký cũ giữ nguyên.
- **Mọi bước làm cùng một việc trong transaction của nó** (`onTransition`): sửa trạng thái trong sổ chứng từ, ghi một
  dòng nhật ký (`record.cancel` cho Huỷ, `record.transition` cho bước khác, `changes.fields.status` cũ → mới,
  `details.transition`), và nếu chứng từ vừa đổi nhóm (đang mở, đã tính, đã huỷ) thì cập nhật các chứng từ nguồn trực
  tiếp. Bước tự động ghi người làm là "Hệ thống" (`actorType: system`), `details.cause` là chứng từ gây ra nó (loại, id,
  số) và một dòng `auditLinks` tới chứng từ đó, nên lịch sử của B cũng thấy việc nó làm A đổi bước.
- **Lập tiếp và số còn lại.** Lập B từ A: khoá dòng của A trong `doc_registry` bằng `SELECT … FOR UPDATE` theo thứ tự
  khoá (SQLite một người ghi nên bỏ qua), đọc trạng thái từ chính dòng vừa khoá (phải Đã duyệt hoặc Đang thực hiện, nên
  Tạm dừng chặn lập mới), rồi một câu tổng hợp nhóm theo nguồn, loại phía dưới và dòng nguồn trên `doc_links` nối
  `doc_registry`, trừ mọi chứng từ chưa huỷ kể cả nháp. Hai người cùng lập B 60 từ A 100: người sau chờ khoá, đọc thấy
  60 đã lấy, bị 400 `QUANTITY_EXCEEDED` (đã chạy trên Postgres). Mỗi dòng của B ghi một `doc_links` có `source_line_id`,
  `target_line_id` và số lượng, cùng một dòng cấp chứng từ không có dòng nguồn (để đếm chứng từ phía dưới).
- **Cho phép vượt là tham số phần trăm của nguồn**, khai trên phần (`parts[].overrun`), đọc theo phiên bản tham số của
  chính A. Giới hạn một dòng = số lượng × (1 + %/100) − đã lấy. Không gửi `lines` khi lập thì B nhận mặc định đúng phần
  còn lại của từng dòng (A 100, B1 nháp 60 thì B2 là 40). `POST /api/documents/:type/draft` trả trước phần chép và
  bảng còn lại cho form, không lưu gì.
- **Dòng chứng từ là mới ở service** (giai đoạn 6 chưa ghi dòng): `lines` khi tạo và sửa, sửa là thay cả bảng dòng
  được gửi và kiểm lại số còn lại (bỏ chính nó ra), xem một chứng từ trả kèm `lines`, danh sách thì không. Bảng dòng cần
  thêm cột `sort`. Trường đầu chép từ nguồn khai ở `process.from[nguồn].fields`, chỉ chép trường người lập được sửa
  (trường thuộc nhóm thông tin không ở mức "Xem và sửa" thì bỏ), giá trị gõ tay đè giá trị chép.
- **Tiến độ lưu ngay trên chứng từ**, mỗi phần một cột `progress<Phần>` (decimal 7,2, có index, lọc và sắp được như cột
  chung), cập nhật khi một chứng từ phía dưới đổi nhóm. Theo số lượng: Σ min(đã làm của dòng, số lượng dòng) / Σ số
  lượng, chỉ tính chứng từ phía dưới từ Đã duyệt trở đi. Theo đếm (loại phía dưới không theo dõi số lượng): 100 khi có
  một chứng từ phía dưới đã tính. Mọi chứng từ nguồn của một thay đổi: một câu khoá, một câu tổng hợp cho mọi phần, một
  câu đọc nguồn và một câu đọc dòng theo dõi mỗi loại nguồn, không phụ thuộc số chứng từ phía dưới. Đo bằng test: số câu
  trong `settle` khi lập thêm B với 1 và với 20 B phía dưới bằng nhau và không quá 4 (tối thiểu của 3 lần). Các câu này
  đi thẳng knex với tên vật lý, như phần đánh số.
- **Khác process.md một chỗ lúc đó (đã sửa ở giai đoạn 13):** phần theo số lượng mà chứng từ nguồn không có gì để đo
  (không có dòng, hoặc tổng 0) thì tiến độ là 0 và không bao giờ tự Hoàn tất; người dùng Đóng nó. Giai đoạn 13 làm đúng
  process.md: phần đó đủ khi có một B được tính.
- **Bước tự động.** Sau mỗi thay đổi phía dưới: Đã duyệt có chứng từ phía dưới chưa huỷ (kể cả nháp) → Bắt đầu; Đang
  thực hiện không còn chứng từ nào chưa huỷ → Về Đã duyệt, mọi phần 100% → Hoàn tất; Hoàn tất mà một phần tụt dưới 100%
  → Mở lại (rồi Về Đã duyệt nếu không còn gì). Tạm dừng thì không tự đổi (huỷ một B lúc tạm dừng vẫn Tạm dừng). Tiếp tục
  về Đang thực hiện rồi hệ thống đưa tiếp về Đã duyệt hoặc Hoàn tất cho khớp phía dưới, nên hai trường hợp của
  process.md là một bước của người cộng một bước của hệ thống, cả hai trong nhật ký. Xoá một B nháp cũng cập nhật A.
- **Huỷ kiểm phía dưới trước trạng thái**, nên A Đang thực hiện bị từ chối với lý do `HAS_EFFECTIVE_DESCENDANTS`
  (người dùng hiểu phải huỷ B trước) thay vì "trạng thái không cho". Huỷ được ở Nháp, Đang duyệt, Bị trả lại, Đã duyệt
  và Tạm dừng khi phía dưới không còn gì hiệu lực; Đóng chỉ ở Đang thực hiện, Tạm dừng và cần ít nhất một chứng từ phía
  dưới chưa huỷ (không có thì 400 `NOTHING_BELOW`, bảo huỷ thay vì đóng). Huỷ và Đóng bắt buộc lý do, Tạm dừng thì tuỳ.
- **Luật nghiệp vụ của loại** khai ở `process.rules.<bước>`, nhận chứng từ, người làm, tham số của phiên bản chứng từ và
  danh sách chứng từ phía dưới; trả `false` hoặc `{ code, message }` thì bước bị 400 `RULE_REJECTED` với lời đó, và
  trang chi tiết thấy lý do trên nút (`blockers`).
- **Tham số có phiên bản ở bảng `processParameterVersions`** (không dùng phần tham số của thư viện: cách đọc ghi đè của
  nó đã bị đánh dấu bỏ, cách mới cần bộ lưu riêng phức tạp hơn nhu cầu). Lưu là thêm phiên bản mới, gửi kèm
  `expectedVersion`, lệch thì 409; ràng buộc không trùng (loại, phiên bản) chặn hai lần lưu cùng lúc. Chứng từ giữ
  `paramVersionId` lúc tạo; tạo trước lần lưu đầu thì giữ null và chạy theo mặc định khai báo. Nhật ký
  `process.parametersUpdate` ghi từng tham số cũ → mới, module `process` của Cài đặt hệ thống.
- **Việc kéo theo** khai ở `process.followUps` (tên, trạng thái chạy khi vào, số lần thử), thành effect `onEnter` của
  lifecycle tên `doc.<loại>.<tên>`. Chạy sau khi commit, nền, trên dịch vụ jobs của app (`createLifecycleJobs`, quét mỗi
  phút); mặc định 3 lần, cách 30 giây rồi gấp đôi. Thất bại không lùi bước. Hết lượt thì trạng thái `failed`, hiện trong
  lịch sử chạy (`failed=true`, cột `failedFollowUps`); "Chạy lại" (`POST /api/process/effectRuns/:id/retry`) xếp lại
  đúng lần chạy đó với cùng idempotency key và ghi nhật ký `process.runRetry`. Lần chạy xong và đã huỷ được xoá theo
  thời gian giữ nhóm "Dữ liệu" của nhật ký; giữ lâu dài thì không xoá; lần thất bại không bao giờ tự xoá.
- **Quyền:** mục cài đặt `process` với năm thao tác `read`, `parameters` (gồm Chạy lại), `approvalFlows`,
  `delegations`, `assignment`, phần riêng "Quy trình chứng từ" trên trang Vai trò (`PROCESS_SETTINGS` trong provider).
  Ba thao tác sau khai sẵn cho giai đoạn 9 và 10, chưa có route nào dùng. Bước của chứng từ kiểm quyền thao tác cùng
  tên trên `doc.<loại>` trong phạm vi của vai trò (403 khi thấy mà không được làm, 404 khi không thấy); bước tự động
  không cần quyền.
- **Lịch sử chạy chỉ liệt kê chứng từ người xem được**, đi qua đúng `DocumentService.list` của loại (thêm tuỳ chọn nội
  bộ `ids` cho bộ lọc "việc kéo theo thất bại"). Người không có vai trò trên loại nhận danh sách rỗng, không phải 403,
  vì nguồn xem tự động (người duyệt, người được giao) vẫn có thể cho họ thấy vài chứng từ. Lọc theo bước và "đang chờ
  duyệt" (Đang duyệt). Lọc theo tham số thời hạn và quét cảnh báo đứng lâu chưa làm vì chưa loại nào khai tham số thời
  hạn; để làm cùng loại đầu tiên cần.
- **Chỗ cắm luồng duyệt (giai đoạn 9):** interface `ApprovalGate` sau `approvalGateToken`: `submitTarget` (Gửi duyệt
  đi Đang duyệt hay Đã duyệt ngay, hỏi trước transaction rồi truyền vào bước qua input `$target` do server đặt),
  `afterStep` (mở hay đóng yêu cầu duyệt trong transaction của bước), `flowsOf`, `submitLabel`. Chưa đăng ký thì không
  loại nào có luồng: Gửi duyệt duyệt ngay và nhãn là "Xác nhận", đúng approval.md. Test đăng ký một gate giả: Gửi duyệt
  vào Đang duyệt, Rút lại về Nháp, hệ thống Duyệt thì sổ chứng từ theo.
- **Nhân bản** cần thao tác `duplicate` trên bản gốc và `create` trên loại: chứng từ mới chép trường người đó được sửa
  và các dòng, số mới, Nháp, đơn vị và người phụ trách của người nhân bản, tham số hiện hành, không liên kết nguồn, không
  số tham chiếu; nhật ký `record.create` có `details.duplicateOf`.
- **API cho trang sau:** `GET /api/process/types` và `/types/:type` (sơ đồ dạng mô tả cho component lifecycle-diagram và
  mermaid, các phần, tham số kèm giới hạn và giá trị hiện hành, phiên bản tham số, việc kéo theo, cách chép từ nguồn,
  luồng duyệt rỗng), `GET|PUT /types/:type/parameters`, `GET /types/:type/runs` và `/runs/:id`, retry ở trên. Của một
  chứng từ: `GET /api/documents/:type/records/:id/process` (bước, `version` để gửi lại, các bước làm được với
  `permitted`, `allowed`, `blockers`, nhật ký bước, việc kéo theo, tiến độ, tham số của phiên bản nó),
  `POST …/transitions/:transition` (`reason`, `expectVersion`, `requestId`), `POST …/duplicate`. Route Huỷ cũ giữ nguyên
  và nay đi qua lifecycle.
- **Route bước không dùng biên nhận `Idempotency-Key`** như các route chứng từ khác của app; bấm lại cùng một lần thì
  gửi cùng `requestId`, lifecycle trả lại kết quả cũ không làm lại.
- Fixture loại giả: A có phần thực hiện b (B theo số lượng dòng, tham số `overrunB` mặc định 0%), cột `progressB`; B có
  bảng dòng `items`, chép `title` và dòng từ A, phần thực hiện c (C theo đếm) và việc kéo theo `notify` khi Đã duyệt
  chạy qua một probe hỏng theo yêu cầu; mọi bảng giả có `statusChangedAt`, `processDefinition`, bảng dòng có `sort`.
  `setStatus` vẫn dùng để dựng trạng thái mà giai đoạn 9 mới có (Đang duyệt, Bị trả lại).
- Kiểm: `tests/server/process.test.ts` (13 test) và `tests/database/process-migration.test.ts` qua trên SQLite và
  Postgres (Docker). Bảng trạng thái × thao tác (Xoá, Huỷ, Đóng, Sửa, Lập tiếp) đủ 45 ô so với process.md, mỗi ô một
  chứng từ riêng; A 100 có B1 nháp 60 thì B2 mặc định 40 và B 1 nữa bị chặn; hai người lập B 60 cùng lúc thì một người
  bị chặn; vượt 5% khi tham số cho (105 qua, 106 bị chặn) và A tạo trước khi đổi tham số vẫn 0% (101 bị chặn); B đầu
  tiên đưa A sang Đang thực hiện, huỷ và xoá hết B thì A về Đã duyệt, nhật ký có "Hệ thống" kèm B gây ra; A Hoàn tất rồi
  huỷ một B thì về Đang thực hiện, tiến độ 60; lọc và sắp theo `progressB`; Tạm dừng chặn B mới, huỷ B lúc tạm dừng vẫn
  Tạm dừng, Tiếp tục về Đã duyệt hoặc Đang thực hiện tuỳ phía dưới, trang cũ bị 409; việc kéo theo hỏng 3 lần thì
  `failed`, B vẫn Đã duyệt, hiện ở lịch sử chạy, người chỉ có quyền xem chạy lại bị 403, chạy lại thì xong ở lần 4 cùng
  một key; nhân bản A đã huỷ ra số mới, Nháp, đủ dòng, nhân bản B không còn liên kết; route 401, 403, 404; chỗ cắm
  luồng duyệt; số câu của `settle` như trên. Test cũ (chứng từ, đăng ký, index, lọc, tìm, ref, đánh số, tìm chung, nhật
  ký 1 và 2, phân quyền, ma trận quyền, nhật ký đổi quyền, `authorization-assignment-safety`, mọi migration): 25 file,
  80 trên 81 test qua trên cả hai dialect; test còn lại (`permission-trail-routes`, chi tiết `added` và `removed` của
  dòng `permission.userRoles`) thuộc phần quản trị người dùng đang làm ở phiên khác, không do giai đoạn 8.

## Giai đoạn 9. Bộ duyệt: phần server

Mã ở `server/approval/` (`flow.ts` định nghĩa luồng và kiểm tra, `sources.ts` nguồn người duyệt, `state.ts` bản chụp
của một lần duyệt và luật nhóm, `notify.ts` thông báo, `service.ts` là `ApprovalService`), provider
`server/providers/approval.ts`, API `server/routes/approval.ts`, migration `202611211900_create_approval`. Giao diện
(tab Luồng duyệt, khối Tiến trình duyệt, ngăn duyệt trong Hộp thư) chưa làm. Quy tắc cho agent sau và danh sách API cho
trang Hộp thư ở [.agents/rules/approval.md](../../.agents/rules/approval.md).

- **Cắm vào chỗ chờ của giai đoạn 8, nhưng đổi hình chỗ cắm.** `submitTarget` thành `prepareSubmit` (chạy trước
  transaction của bước, đọc qua kết nối gốc: chọn luồng, xét điều kiện, chụp người duyệt) cộng `openRun` (ghi lần duyệt
  trong transaction của bước, nhận lại đúng kế hoạch đã lập), thêm `guard` cho Rút lại. `DocumentProcess.fire` giờ khoá
  dòng `doc_registry` của chứng từ trước khi chạy bước, để mọi thay đổi trên một lần duyệt đi cùng một thứ tự khoá: dòng
  sổ chứng từ rồi dòng `approval_runs` (`SELECT … FOR UPDATE`, SQLite bỏ qua). Kế hoạch đọc chứng từ trước transaction,
  nên `openRun` so lại `updatedAt`; khác thì 409 `CONFLICT`.
- **Chụp luồng là một cột JSON `approvalRuns.state`**: các cấp của phiên bản luồng, mỗi cấp các nhóm, mỗi nhóm danh sách
  người duyệt lấy lúc gửi, và trạng thái từng cấp. Điều kiện vào cấp xét một lần lúc gửi, cấp không thoả ghi `skipped`
  với lý do `condition`, cấp không còn người ghi lý do `empty`. Sửa luồng chỉ tạo phiên bản mới (`approvalFlowVersions`,
  không bao giờ sửa); lần duyệt đang chạy giữ bản của nó. Thêm, chuyển, uỷ quyền sửa danh sách người trong bản chụp
  của chính lần duyệt đó.
- **Luồng mặc định tự có khi tạo luồng đầu tiên của một loại**: không điều kiện, không cấp, `sort` 1.000.000 nên luôn
  cuối, không tắt, không xoá, không gắn điều kiện được. Luồng mới xếp sau các luồng đã có. Luồng đã có chứng từ đi qua
  thì không xoá, chỉ tắt. Nút ghi "Xác nhận" khi không luồng nào đang bật có cấp.
- **Tám kiểu nguồn cho sáu nguồn của approval.md**: người cụ thể, vai trò, trường người dùng của chứng từ (trường khai
  `ref: 'user'`), trưởng bậc N, phó bậc N, chuỗi trưởng, trưởng của đơn vị chỉ định, phó của đơn vị chỉ định; mỗi nguồn
  kèm được "đồng thời giữ vai trò". Hợp và giao tự viết, không dùng `resolveReviewerSelections` của lifecycle: hàm đó
  gắn với kiểu cấu hình tham số lifecycle đã bỏ, còn quy tắc ở đây chỉ vài dòng. Khác approval.md câu "Bộ máy vòng đời hỗ
  trợ sẵn cách gộp này". Người giữ vai trò đọc giống trang Phân quyền: gán thẳng cho người, cho đơn vị (gồm đơn vị con),
  cho mọi trưởng, mọi phó; gán cho "mọi người đã đăng nhập" bị bỏ qua vì người duyệt phải được chọn. Người gửi luôn bị
  loại, người đã tắt cũng bị loại, cả cấp chỉ một lần đọc danh bạ.
- **Không tìm được người**: nhóm trống mặc định bỏ qua, cấp mà mọi nhóm trống mặc định báo lỗi khi gửi (400
  `APPROVERS_NOT_FOUND`, chứng từ ở nguyên Nháp), hoặc bỏ qua nếu cấp đặt vậy. Người gửi là người duyệt duy nhất rơi đúng
  vào trường hợp này.
- **Việc duyệt**: một người một việc trong một cấp dù ở nhiều nhóm; quyết định tính cho mọi nhóm. Ngoài sáu trạng thái
  của approval.md có thêm hai trạng thái trung gian: `waiting` (đang chờ người được hỏi ý kiến trả lời) và `queued`
  (người thêm "sau tôi" chưa tới lượt). Cấp trở lại sau khi bị trả về là một lượt mới (`pass`), việc cũ giữ làm lịch sử.
  Nhóm qua sớm hoặc cấp kết thúc thì việc còn chờ sang `notNeeded`, trừ khi người đó còn ở một nhóm khác chưa qua.
- **Người duyệt trùng** được ghi `approved` ngay với `auto: previousLevel`, tính từ các cấp đã qua (kể cả cấp giữ kết
  quả khi gửi lại). Việc tự ghi không hiện trong "Tôi đã xử lý".
- **Từ chối và gửi lại.** Trả về người gửi: Bị trả lại, ghi cấp đã trả (`returnedLevel`). Cấp ngay trước hoặc cấp người
  từ chối chọn (`returnTo`, chỉ các cấp đã qua): chứng từ vẫn Đang duyệt, mở lại cấp đó và mọi cấp sau nó. Không có cấp
  nào đã qua để trả về thì về người gửi. "Kết thúc luôn": bước `reject`, chứng từ Đã huỷ, việc còn chờ Đã huỷ. Gửi lại
  khi cấp đã trả đặt "tới thẳng cấp này": dùng lại đúng phiên bản luồng cũ, các cấp trước ghi `carried` giữ người đã
  duyệt, cấp đó và các cấp sau chụp lại người duyệt lúc gửi lại.
- **Thêm người.** "Trước tôi" là hỏi ý kiến: việc của mình sang `waiting` tới khi mọi người được hỏi trả lời Đồng ý hoặc
  Không đồng ý. "Sau tôi": việc `queued` móc vào việc của mình, mình duyệt thì tới lượt họ, và kết quả của mình trong
  nhóm là kết quả của người cuối chuỗi. "Cùng tôi": chèn vào các nhóm của mình ngay sau mình. Chuyển: việc của mình
  `transferred`, người nhận thay chỗ mình trong nhóm. Người được thêm hay chuyển tới không được là người gửi (400
  `SELF_APPROVAL`). Người được hỏi ý kiến cũng vào `approverUsers` để mở được chứng từ, approval.md không nói rõ.
- **Cho ý kiến chỉ ghi nhật ký** (`approval.comment`, lý do là nội dung), không có bảng riêng: bảng bình luận là của giai
  đoạn 11. Chỉ người gửi và người từng có việc trên chứng từ được ghi.
- **Uỷ quyền** (`approvalDelegations`): tự đặt ở `/api/approvals/delegations`, quản trị đặt hộ với quyền `delegations`.
  Hai uỷ quyền của một người không được chồng thời gian (409). Bắt đầu ngay nếu giờ bắt đầu đã tới, nếu không thì lượt
  quét đầu tiên sau giờ đó; lúc bắt đầu báo cho người nhận, và nếu chọn thì chuyển các việc đang chờ (việc cũ
  `transferred`, việc mới ghi `delegatedFromId`). Việc mới tạo cho X trong khoảng uỷ quyền đi thẳng sang Y, một bước,
  trừ khi Y là người gửi. Nhật ký quyết định của Y ghi `onBehalfOf` là X.
- **Quét hạn mỗi phút** trên lịch `erp2.approval`, mỗi loại tối đa 500 dòng một lượt: nhắc một lần khi tới giờ nhắc;
  quá hạn xử lý đúng một lần (`overdueHandledAt`): không làm gì (ghi `approval.overdue`), đẩy lên trưởng của đơn vị
  chính của người duyệt (bậc 1 tính với chính người duyệt, nên trưởng đơn vị thì lên đơn vị trên), tự duyệt, tự từ chối
  (người làm là Hệ thống, `auto: overdue`). Không tìm được cấp trên, hoặc cấp trên là người gửi, thì chỉ ghi nhật ký.
  Lượt quét cũng gửi lại thông báo chưa gửi được sau 60 giây và bắt đầu các uỷ quyền tới giờ.
- **Thông báo** gửi sau khi commit, mã chống trùng mỗi việc (`approval:task:<id>`, `…:remind`,
  `approval:run:<id>:returned|approved`, `approval:delegation:<id>`), qua kênh in-app, web push và email đầu tiên đang
  bật trong `notification.channels`; "được duyệt" chỉ vào Hộp thư. Web push chỉ tới thiết bị đang bật và qua hook
  `erp2.approval` kiểm lại việc còn của người nhận ở mỗi lần gửi. Email chỉ kèm liên kết khi có `APP_PUBLIC_ORIGIN`. Lời
  văn theo ngôn ngữ mặc định của app, ở `server/locales` (lần đầu app có chữ phía server); tên loại chứng từ dịch từ khoá
  tiêu đề của loại, không có khoá ở server thì hiện khoá. Bảy kịch bản vào danh mục mẫu thông báo; danh mục hiện khi
  kênh của lời mời hoặc của duyệt đã cấu hình (`client/routes.ts` thêm một điều kiện "hoặc").
- **Hai người cùng bấm một việc**: khoá dòng như trên cộng câu cập nhật có điều kiện `status = 'pending'`; người sau
  nhận 409 `TASK_NOT_PENDING`. Đã chạy trên Postgres.
- **Hiệu năng đo bằng test.** Gửi duyệt 4 cấp, 10 người: các câu dữ liệu của `prepareSubmit` và `openRun` không quá 15
  (soi trên SQLite là 11: luồng, lần duyệt trước, phiên bản, hai câu danh bạ, chứng từ, ghi lần duyệt, uỷ quyền, ghi
  việc, cập nhật lần duyệt, cập nhật `approverUsers`; câu đọc cấu trúc bảng của tầng database không tính). Đếm việc chờ
  là một câu, kế hoạch dùng `ix_approval_tasks_assignee`. Quét 520 việc tới giờ nhắc: 500 rồi 20.
- **API** `/api/approvals/*`: việc của tôi (danh sách ba cách xem, đếm, chi tiết, bảy thao tác), tiến trình và ý kiến
  của một chứng từ (cần quyền xem chứng từ), uỷ quyền của tôi và của quản trị, luồng (đọc cần `settings:process`
  `read`, sửa cần `approvalFlows`). Việc của người khác luôn 404. Không thêm topic realtime cho danh sách việc: thông
  báo in-app đã làm Hộp thư tự tải lại.
- **Nhật ký**: quyết định là dòng `data` trên chứng từ, nằm trong module của loại chứng từ; luồng và uỷ quyền là dòng
  `admin` trong Cài đặt hệ thống › Quy trình.
- **Test giai đoạn 8 sửa theo**: test chỗ cắm trong `tests/server/process.test.ts` đăng ký cổng giả, nay dùng bộ duyệt
  thật (một cấp theo vai trò, duyệt qua `/api/approvals`), vì container chỉ nhận một lần đăng ký token.
- **Nhãn quyền của Quy trình**: ma trận quyền dịch `appText(key)` trong namespace `erp2` của `client/locales/*.ts`.
  Khoá giai đoạn 8 đặt ở `process.section`/`process.actions.*` trong khi provider gọi `process.permissions.*`, nên
  ma trận hiện chữ tự sinh ("Section", "Approval Flows"). Đã dời khoá về nhóm `process.permissions` (`section`,
  `process`, `actions.*`) như Tổ chức và Đánh số; `tests/server/permission-titles.test.ts` kiểm mọi khoá `appText` chữ
  cố định cùng các khoá ghép của Quy trình, Đánh số, Nhật ký có đủ ở en-US, vi-VN, zh-CN.

## Giai đoạn 9. Bộ duyệt: giao diện

Kế hoạch và mẫu tham khảo ở [approval.md](approval.md), phần "Giao diện: chi tiết", và `storage/ui-workflow/approval-ui/`.

- **Thành phần dùng chung** ở `client/components/approval/`: tiến trình duyệt, thanh quyết định (kiểu khối, kiểu gọn
  cho đầu trang chứng từ, kiểu dính đáy trên điện thoại), khung một việc, nút Gửi duyệt/Rút lại. Giai đoạn 11 nhúng
  chúng vào trang chứng từ; props đã thống nhất với phiên đó và không đổi mà không báo.
- **Hộp thư**: không sửa extension hộp thư. `client/pages/inbox.tsx` ghép `INBOX_REGISTRY`: một feed việc chờ duyệt
  ở đầu và một nhóm "Duyệt" trong bộ lọc loại với ba cách xem (Chờ tôi duyệt, Tôi đã xử lý, Tôi đã gửi). Giai đoạn 10
  thêm feed và nhóm "Việc được giao" vào cùng chỗ.
- **Cài đặt hệ thống › Quy trình** (tông lime), bốn tab: Quy trình, Luồng duyệt, Uỷ quyền, Lịch sử chạy. Sơ đồ dùng
  `#components/lifecycle-diagram`; nút bánh răng trên bước mở hộp sửa tham số thật. Để làm được, server thêm
  `bindings` vào khai báo tham số và gửi `parameterConfiguration` trong chi tiết loại. Lịch sử chạy dùng
  `WorkflowExecutionDetail` của template, giữ nguyên giao diện.
- **Trình sửa luồng** là trang con, không phải hộp thoại: cấp, nhóm, nguồn người duyệt, cách quyết (một người, tất cả,
  lần lượt, đủ số), điều kiện, hạn và nhắc, trả về đâu, xem phiên bản cũ ở chế độ chỉ đọc. Mọi thao tác đổi thứ tự là
  nút Lên/Xuống, không kéo thả. Lỗi phía client kiểm trước theo đúng luật server; lỗi `FLOW_INVALID` từ server nhảy
  tới ô có đường dẫn đó. Server trả tên người và đơn vị (`refs`) để câu tóm tắt không hiện id.
- **Server thêm cho giao diện**: `GET /approvals/documents/:type/:id/summary` (`hasRuns`, việc chờ của tôi),
  `/approvals/types/:type/fields`, `/approvals/userOptions`, tên người lưu ở phiên bản tham số và ở lịch sử chạy.
  Thông báo cho người gửi mở `/inbox?kind=approval&approvalItem=run:<type>:<record>:<run>`.
- **Nút Từ chối** dùng kiểu destructive: theme tô mọi nút viền có chữ màu Action Blue, đè mất `text-destructive`.
- **Kiểm tra màn hình có dữ liệu**: cơ sở dữ liệu dev chưa có loại chứng từ, nên
  `storage/ui-workflow/approval-ui/check/check-mocked.mjs` trả các endpoint duyệt và quy trình bằng phản hồi chụp từ
  server thật trên loại thử A, rồi kiểm từng phần tử ở iPhone 13, iPad dọc, iPad ngang và 1440.
- **Hoàn thiện (2026-11-21, phiên tiếp nối)**: sơ đồ quy trình ở trang một loại và ở chi tiết lần chạy bỏ khung cao cố
  định: khung cũ cắt mất các bước dưới, còn `LifecycleDiagram` vốn tự tính chiều cao để hiện đủ sơ đồ. Bước `$create`
  trong lịch sử hiện là "Tạo". Chi tiết một lần gửi trong Hộp thư có tiêu đề loại và số chứng từ, lấy từ danh sách
  "Tôi đã gửi" của loại đó (endpoint tiến trình không có số; không đổi hợp đồng của nó vì trang chứng từ đang dùng).
- **Chưa làm được**: không vận hành được ERPNext để đối chiếu (container dừng, đăng nhập bị chặn); tham khảo dựa trên
  các mẫu đã thu.

## Giai đoạn 10. Phân việc

Mã ở `server/assignment/` (`service.ts` là `AssignmentService`, `notify.ts` thông báo và mẫu thông báo), provider
`server/providers/assignment.ts`, API `server/routes/assignment.ts`, migration `202611212200_create_assignment`. Giao
diện ở `client/components/assignment/`, `client/pages/assignment/`, tab Nhận việc
(`client/pages/settings/organization/unit-intake.tsx`) và mục Phân việc của Quy trình
(`client/pages/settings/process/work-steps.tsx`). Quy tắc cho agent sau ở
[.agents/rules/assignment.md](../../.agents/rules/assignment.md).

**Còn mở, tự chốt (theo kế hoạch):**

- **Giao thẳng cho người đang nghỉ**: nếu người đó đang có uỷ quyền duyệt còn hiệu lực (khớp loại nguồn hoặc loại đích
  khi uỷ quyền giới hạn loại), việc mới đi theo người được uỷ quyền, đúng một bước, không đi tiếp nếu người đó cũng uỷ
  quyền. Không có uỷ quyền thì vào chính người đó. Người được giao (hoặc người được uỷ quyền) bị tắt tài khoản thì việc
  vào hàng chờ Điều phối của đơn vị. Nhật ký `work.create` ghi `how: delegate`.
- **Tách theo số lượng trong một dòng**: chưa làm. Chỉ tách theo dòng nguyên.
- **Báo cáo khối lượng việc theo người, theo đơn vị**: chưa làm. "Chia cho…" và tab Nhận việc đã hiện số việc chưa
  xong của từng người.

**Chốt thêm khi làm:**

- **Chỗ cắm**: phần thực hiện của một loại khai `work: { on?, splitLines? }` (`on` mặc định Đã duyệt). Bộ máy quy trình
  gọi `WorkGate.afterStep` trong transaction của mỗi bước; `DocumentService.create` gọi `prepareCreate` trước
  transaction và `created` trong đó; xoá chứng từ dưới gọi `removed`; "Tạo ▾" hỏi `creatable`.
- **Bước chưa bật, hoặc nguồn không ghi đơn vị nào** (luật theo đơn vị nguồn hay theo trường mà trường trống, hoặc đơn
  vị đã xoá) thì không sinh việc: ai có quyền Tạo và xem được nguồn thì tự lập, như trước giai đoạn 10.
- **Khoá**: mọi thay đổi một việc khoá dòng `doc_registry` của nguồn rồi dòng `work_items` (`FOR UPDATE`, SQLite bỏ
  qua), cùng thứ tự với bộ duyệt; ghi lại chỉ khi `seq` còn đúng bản đã đọc, sai thì 409 `ITEM_TAKEN` ("Việc đã có
  người nhận"). Nhờ vậy SQLite cũng chặn được hai người bấm Nhận cùng lúc.
- **Xoay vòng** giữ vị trí ở `orgUnits.intakeCursor`, ghi dưới khoá dòng đơn vị trong transaction của việc, không tăng
  phiên bản tổ chức. Người ở vị trí cũ đã rời danh sách thì bắt đầu lại từ người đầu. **Ít việc nhất** đếm việc đang
  giao (mọi loại) của mọi ứng viên trong một câu GROUP BY; bằng nhau thì theo thứ tự cố định của danh sách nhận (hoặc
  thứ tự thành viên khi danh sách trống).
- **Chia cho một người**: thành viên trực tiếp hoặc người điều phối của đơn vị đang giữ, đang hoạt động. **Chia cho
  đơn vị**: chỉ đơn vị trực thuộc ngay dưới, còn hiệu lực; đơn vị đó nhận theo cách của nó.
- **Chia lại** lấy việc về đơn vị cao nhất trên đường đi của việc mà người bấm điều phối; đường đi phía dưới bị cắt.
- **Trả lại** luôn về hàng chờ Điều phối của đơn vị đã giao, dù đơn vị chọn cách nào, kèm lý do (bắt buộc, tối đa 500
  ký tự); người điều phối thấy lý do trong Hàng chờ ("Bị trả lại") và ở chi tiết việc.
- **Xong** khi chứng từ dưới được lập, kể cả Nháp. Chứng từ dưới bị huỷ hay bị xoá thì việc về Đã giao cho người cũ, hạn
  làm tính lại từ lúc đó. Nguồn sang Tạm dừng: việc vẫn nằm đó, nhãn "Nguồn đang tạm dừng", nút Lập ẩn và server từ chối
  lập. Nguồn Huỷ hoặc Đóng: việc chưa xong thành Đã huỷ, báo người đang giữ.
- **Người rời đơn vị hoặc bị tắt**: không làm trong lúc ghi tổ chức (ghi tổ chức không biết tới việc), mà do lượt quét
  mỗi phút: việc đã giao của người không còn là thành viên hay người điều phối của đơn vị đã giao, hoặc bị tắt, về hàng
  chờ của đơn vị đó (`work.requeue`). Chậm tối đa một phút.
- **Hạn và nhắc**: quá hạn thì nhắc (hạn chia: người điều phối; hạn làm: người được giao); quá thêm một hạn nữa thì báo
  lên (hạn chia: trưởng đơn vị cấp trên; hạn làm: người điều phối). Mỗi lần quét tối đa 500 việc mỗi loại, mỗi việc một
  transaction ngắn. Việc đổi chỗ thì hạn tính lại.
- **Xem được nguồn**: `viewerUsers` của nguồn là người được giao của các việc chưa xong, `workUnits` là mọi đơn vị các
  việc chưa xong đã đi qua; dựng lại sau mỗi thay đổi. Người điều phối (trưởng, phó, người điều phối thêm) xem nguồn qua
  `workUnits`. Việc xong hoặc huỷ thì người đó thôi được xem qua luật này.
- **Thông báo**: khoá `work:<việc>:<seq>:<loại>:<người>`, gửi sau commit; kênh theo bảng của assignment.md. Push qua
  hook `erp2.assignment`, bỏ khi việc không còn liên quan tới người nhận.
- **Hộp thư**: khung Hộp thư chỉ có hai tab Tất cả và Cần làm, nên Hàng chờ là một cách xem trong mục "Phân việc" của
  bộ lọc loại (Của tôi, Hàng chờ, Đã xong), như ba cách xem của "Duyệt". Việc giao cho tôi là feed ở đầu, cạnh việc
  duyệt. Hàng chờ chỉ hiện với người điều phối và thành viên đơn vị chọn Hàng chờ chung. Cột Hàng chờ gộp thành ba vì
  cột danh sách của Hộp thư rộng 26rem: chọn, việc (nguồn, đơn vị, số dòng, bị trả lại), đến lúc và hạn chia. Menu Thao
  tác có Chia cho…, Tự làm, Tách dòng (một việc, bước cho tách).
- **Tab Nhận việc** ở Tổ chức: cách nhận, người nhận Giao thẳng, kiểu chia và danh sách người nhận Chia tự động (thứ
  tự đổi bằng nút Lên/Xuống, kèm số việc chưa xong), người điều phối mặc định (trưởng, phó) và người điều phối thêm.
  Đọc cần "Tổ chức: xem", lưu cần "Tổ chức: sửa".
- **Khối Chứng từ liên quan** trên trang chứng từ đọc `GET /api/work/documents/:type/:id`; phần hiển thị thuộc phiên
  trang chứng từ (giai đoạn 11).

**Kiểm tra**: `tests/server/assignment.test.ts` (mọi tình huống của kế hoạch, cộng hiệu năng: đếm Hộp thư một câu, ít
việc nhất một GROUP BY, quét 500 mỗi lượt) và `tests/database/assignment-migration.test.ts`, chạy trên SQLite và
Postgres 17 (`erp2-spike-pg`). Màn hình kiểm bằng `storage/ui-workflow/assignment/check-mocked.mjs` (dữ liệu dạng thật
cho `/api/work/*`, vì cơ sở dữ liệu dev chưa có loại chứng từ) ở iPhone 13, iPad dọc, iPad ngang và 1440.

## Sửa sau rà soát UX trang quản trị (2026-11-21): phần server

Rà soát UX ba trang Người dùng, Phân quyền và Tổ chức tìm ra các lỗ hổng ở server và logic. Mục này ghi phần server đã
sửa. Giao diện do hai phiên UI làm, dựa trên các endpoint dưới đây. Đường dẫn, đầu vào và lỗi của từng endpoint ở
`.agents/rules/users-permissions.md` và `.agents/rules/organization.md`.

### Xoá và lưu trữ (F1, F21)

- Chỉ xoá được thứ "chưa dùng". Thứ đã dùng thì chỉ tắt được, và server trả lý do. Mỗi lần xoá, một hay nhiều, đều đi
  qua `deletionCheck` trước. Lệnh xoá cũng tự kiểm lại, nên gọi thẳng vẫn bị chặn đúng lý do.
- Người dùng đã dùng là khi có ít nhất một trong các điều sau:
  - đã đăng nhập (`SIGNED_IN`);
  - có thao tác trong nhật ký (`HAS_ACTIVITY`);
  - đã tạo hoặc đang sở hữu chứng từ (`HAS_DOCUMENTS`);
  - có API key (`HAS_API_KEYS`).

  Chỗ trong tổ chức và vai trò không chặn việc xoá. Chúng bị gỡ cùng tài khoản, mỗi lần gỡ có một dòng nhật ký.

- Đơn vị đã dùng là khi có ít nhất một trong các điều sau:
  - có đơn vị con (`HAS_CHILDREN`); không xoá dây chuyền;
  - đang có người (`HAS_PEOPLE`) hoặc từng có người (`HAD_PEOPLE`);
  - được gán vai trò (`HAS_ROLE_ASSIGNMENTS`);
  - có chứng từ ghi đơn vị này (`HAS_DOCUMENTS`);
  - đã cấp số chứng từ (`HAS_NUMBER_COUNTERS`).

  Mã không tồn tại trả `UNIT_NOT_FOUND`. `DELETE` của plugin Users vẫn để "không cấu hình". Ứng dụng xoá qua
  endpoint của mình, trong một transaction, với dòng nhật ký `user.delete` lưu ảnh chụp tài khoản.

- Picker người và đơn vị không hiện thứ đã tắt, trừ khi gọi với `includeDisabled` hoặc `includeArchived`.
- Xoá vai trò kèm `removeAssignments` gỡ mọi lượt gán trong cùng transaction. Mỗi lượt gỡ có một dòng nhật ký, lý do
  `roleDeleted`. Việc này cần thêm quyền gán vai trò.

### Thao tác hàng loạt và đơn vị chính (F2, F22)

- Hàng loạt: gán và bỏ đơn vị cho một hoặc nhiều người, đổi vai trò cho nhiều người (`roles/:key/users`), tắt, bật và
  thu hồi phiên. Mỗi người được kiểm guard riêng. Ai bị chặn thì có lý do riêng, người khác vẫn chạy.
- Ghi nào làm một đơn vị thành đơn vị chính đều trả `replacedPrimary`, tức đơn vị chính vừa bị thay, hoặc `null`.
  Vì vậy `POST members` và `PUT primaryUnit` đổi từ 204 sang 200. Các test cũ đã sửa theo.

### Guard (F23)

- Không được tự tắt hoặc tự xoá mình. Không được làm mất quản trị viên hệ thống cuối cùng. Chỉ đếm người giữ trực tiếp
  bộ quyền không giới hạn và còn bật. Chỉ quản trị viên hệ thống mới sửa được tài khoản quản trị viên hệ thống
  (`PROTECTED_ACCOUNT`).
- Guard chặn cả route của plugin Users (`server/users/account-guard.ts`, gắn sau middleware nhật ký trong
  `server/app.ts`). Không dùng role scope riêng, vì cách đó sẽ thêm một ô trống vào form người dùng.

### Mật khẩu, mời qua email và lỗi theo ô (F3, F7)

- Chính sách mật khẩu (8 đến 128 ký tự) đọc từ plugin Authentication qua `GET /erp/users/passwordPolicy`.
- Trùng email, trùng tên đăng nhập và mật khẩu sai quy định trả `fieldViolations` theo đúng ô. Câu báo nêu tên người đang
  giữ giá trị đó, nhưng chỉ khi người gọi có quyền xem người dùng.
- Chưa làm: buộc đổi mật khẩu ở lần đăng nhập sau, vì plugin Authentication không hỗ trợ. Muốn có thì phải viết lớp
  riêng quanh phiên đăng nhập.
- Chưa làm: mời qua email, vì chưa cấu hình mailer.
- Bộ sinh mật khẩu thuộc phía client.

### Tìm không dấu và cột mới của danh sách người (F6)

- `server/users/directory.ts` giữ chỉ mục người trong bộ nhớ, đã bỏ dấu. Mỗi request chạy một truy vấn dấu (đếm, đếm
  bị tắt, đếm bị xoá, các mốc cập nhật lớn nhất). Dấu đổi thì nạp lại, và các lần nạp đồng thời dùng chung một lần đọc.
- Đo trên 10 000 người (`tests/server/user-search.test.ts`):

  | Đo                     | SQLite | Postgres |
  | ---------------------- | ------ | -------- |
  | Nạp chỉ mục và tìm     | 473 ms | 130 ms   |
  | Tìm lại                | 34 ms  | 11 ms    |
  | Tìm rộng (1 250 người) | 18 ms  | 16 ms    |
  | `GET /erp/users?q=`    | 173 ms | 152 ms   |
  | Tóm tắt                | 83 ms  | 88 ms    |
  | Sắp theo lần đăng nhập | 410 ms | 218 ms   |
  | Nạp lại sau thay đổi   | 197 ms | 160 ms   |

- Danh sách người có thêm các cột đơn vị chính, số đơn vị, chức danh, vị trí và lần đăng nhập cuối. Có thêm sắp xếp theo
  đơn vị chính, lần đăng nhập cuối, ngày tạo và tên đăng nhập, cùng hai bộ lọc `unit=none` và `signIn=never`. Mỗi trang
  dùng một truy vấn gộp cho mỗi loại dữ liệu, không truy vấn theo từng người.
- "Lần đăng nhập cuối" lấy mốc muộn hơn giữa lần đăng nhập thành công trong nhật ký và lần hoạt động cuối của phiên.
- Có thêm `GET /erp/users/summary` (tổng, đang bật, bị tắt, chưa có đơn vị, chưa đăng nhập, tạo trong tuần) và
  `GET /erp/users/:userId/sessions`.

### Mã chung cho đơn vị và vai trò (F9)

- Một quy tắc ở `server/shared/codes.ts`, dùng cho cả mã đơn vị và mã vai trò:
  - chữ a–z hoặc A–Z không dấu, số, dấu chấm, gạch ngang, gạch dưới;
  - bắt đầu bằng chữ hoặc số;
  - tối đa 64 ký tự;
  - không trùng, kể cả khi khác hoa thường.
- Cho phép chữ hoa vì đơn vị đang có trên dev và gợi ý trên form cũ đều dùng mã kiểu "KT". Nếu chỉ cho chữ thường thì
  dữ liệu đang chạy sẽ gãy.
- Server gợi ý mã từ tên (`GET /erp/codes/suggest`), bằng chữ thường, có hậu tố khi trùng, và kiểm mã
  (`GET /erp/codes/check`). Mã đơn vị không sửa được sau khi tạo.

### Tổ chức (F8, F11, F12)

- Trưởng đơn vị không đồng thời là phó của chính đơn vị đó (`HEAD_IS_DEPUTY`).
- Tạo đơn vị dưới một cha cụ thể. Chuyển đơn vị trước, sau hoặc vào trong một đơn vị khác (`POST /org/units/:unitId/move`).
  Chuyển vào chính nó hoặc vào nhánh con của nó bị chặn.
- Mỗi chỗ làm có chức danh (cột `title` của `orgMemberships`, migration `202611211700_admin_review_fixes`).

### Nhãn, nhật ký và ma trận quyền (F17, F18, F19, F20)

- Nhãn của plugin sửa bằng `overrides` trong locale của ứng dụng. Một khái niệm chỉ có một từ: bộ quyền gọi là "Vai trò",
  hành động `assign` gọi là "Gán vai trò". Trang Người dùng dùng Tắt/Bật như mọi chỗ khác. Trang từ chối truy cập không
  in id route nữa.
- Dòng nhật ký về một người ghi tên người đó. Lượt gán trực tiếp được nối sang vai trò (bảng `auditLinks`), nên lịch sử
  của vai trò thấy cả lượt gán trực tiếp. Dòng `permission.userRoles` ghi rõ `added` và `removed`.
- Danh mục quyền có thêm phần "Người dùng" (`userAccounts`). Các hành động rủi ro cao trong đó là xoá, tắt, đặt lại mật
  khẩu, gán vai trò và thu hồi phiên. Phiên UI vẽ phần này.
- So sánh 2 đến 4 vai trò: `GET /erp/permissions/compare` (đã gỡ 2026-11-23 cùng tab So sánh).

### Console (F27)

- next-themes chèn script dành cho render phía server, nên React báo lỗi trên mọi trang. Đã đánh dấu script là
  `application/json`.
- Đổi meta `apple-mobile-web-app-capable` sang `mobile-web-app-capable`.
- Hộp xác nhận dùng chung bị lồng `<p>` trong `<p>`. Đã render phần mô tả bằng `<div>`.

### Không làm và dữ liệu thử

- Không thêm cột `tone` cho đơn vị và vai trò. (Đã thay bằng quyết định sau trong cùng ngày: migration
  `202611212000_org_unit_tone` và `202611212100_role_profile_tone` thêm cột màu theo visual-language.md; đó là bản đang
  chạy.)
- Đã dọn qua API trên dev:
  - xoá ba người uxtest.chi, uxtest.binh, uxtest.dung và đơn vị UXT.KT.DEV, vì chúng chưa dùng;
  - giữ uxtest.an (đã đăng nhập, đang tắt);
  - giữ UXTcoty, UXT.KD, UXT.KT, UXT.RAC và tắt cả bốn, vì chúng có đơn vị con hoặc đã có người.
- Dữ liệu `uitest…` và "Phòng N (thử …)" của phiên khác vẫn còn. Chủ dự án quyết định có xoá hay không.
- Ghi thêm ở giai đoạn 13: phiên làm lại Người dùng tạo thêm `uxtest.lan` (nay đã tắt) và `uxtest.minh` (nay đã xoá mềm)
  bằng `storage/ui-workflow/redo-users-permissions/flow.mjs`. Vai trò "Kiểm thử nhật ký 6k" (`audit6k`) do bản kiểm
  trình duyệt của 6k (`storage/ui-workflow/6k-audit/check.mjs`) tạo và xoá, hai lần chạy (xoá lúc 12:09 và 12:12).

## Thay đổi ngoài kế hoạch

### Làm lại Người dùng và Phân quyền (2026-11-21)

- Chủ dự án phàn nàn: không gán được phòng ban ở trang Người dùng, không chọn nhiều người để gán, thông tin quá ít,
  giao diện đơn điệu. Thiết kế, tham khảo và ảnh ở `storage/ui-workflow/redo-users-permissions/`. Phần server ở mục
  "Sửa sau rà soát UX trang quản trị (2026-11-21): phần server".
- Mỗi người có một hồ sơ duy nhất (`client/pages/settings/user-admin/profile.tsx`), mở từ Người dùng
  (`/settings/users/:userId`) và từ Phân quyền, tab Người dùng (`/settings/permissions/users/:userId`, mở sẵn tab Vai
  trò và quyền). Route id và `authz` giữ nguyên; `user-detail.tsx` (chỉ là chuyển hướng) bị xoá; `user-drawer.tsx` đổi
  thành `permissions/person-access.tsx`, chỉ còn phần quyền thực tế. Tab của hồ sơ nằm trên URL (`?userTab=`).
- Danh sách Người dùng: đầu trang có 4 ô số bấm để lọc (đang hoạt động là mặc định, chưa thuộc đơn vị, chưa đăng nhập
  lần nào, đã tắt). Cột người là ảnh, tên, tên đăng nhập và email; tên không bao giờ bị cắt trước email. Đơn vị chính
  có chức danh, vai trò là chip. Bảng đổi `tableId` sang `settings.users.people` để độ rộng cột cũ không bóp cột người.
- Chọn nhiều người rồi gán đơn vị, thêm hoặc gỡ vai trò, bật, tắt, thu hồi phiên, xoá. Mỗi thao tác hàng loạt báo kết
  quả từng người, kể cả người bị chặn và lý do. Gán đơn vị chính báo trước những ai sẽ bị thay đơn vị chính cũ.
- Xoá theo chính sách "chưa từng dùng": hộp xoá chia hai nhóm xoá được và không xoá được (có lý do), gợi ý "Tắt N thay
  vì xoá". Thuật ngữ tiếng Việt là Tắt và Bật lại, theo phần server.
- Tạo tài khoản: mật khẩu theo quy tắc của server (8 đến 128), có nút tạo mật khẩu mạnh, hiện và chép; trùng email
  hoặc tên đăng nhập báo ngay ở ô, nói tên người đang giữ khi người xem được đọc tài khoản. Chọn được đơn vị chính và
  chức danh lúc tạo. Tạo xong mở hồ sơ. Sửa thông tin là hộp thoại nhỏ thay cho ngăn kéo.
- Phân quyền: danh sách vai trò bên trái có màu nhận diện, mô tả, số lượt gán và nhãn Toàn quyền; trên tablet và điện
  thoại là ô chọn. Hai ô số lọc vai trò chưa gán và vai trò toàn quyền. Ma trận có mục Người dùng với các thao tác rủi
  ro cao. So sánh 2 đến 4 vai trò, lọc chỗ khác nhau và thao tác rủi ro cao; trên điện thoại mỗi quyền là một khối.
  Xoá vai trò đang được gán liệt kê ai đang giữ và cho "Gỡ hết và xoá". Nhân bản điền sẵn tên và mô tả. Bỏ thay đổi
  của ma trận làm ngay, có Hoàn tác trong thông báo. Nhật ký đổi quyền ghi tên vai trò được thêm, gỡ.
- Tablet và điện thoại (yêu cầu của chủ dự án cùng ngày): hộp thoại thành bottom sheet dưới `sm` (`#lib/phone-sheet`).
  `DataTable` có thêm `cardsBelow='xl'` cho bảng không vừa tablet cạnh sidebar; Người dùng và tab Người dùng của Phân
  quyền dùng thẻ tới 1279px. `client/styles.css`: ô tìm của bảng, nút chính đầu trang và nút sắp xếp ở đầu cột cao
  44px khi dùng ngón tay. Tab cuộn ngang dùng `#components/scroll-tabs` có mũi tên khi còn tab bị khuất.
- Sau nghiệm thu: người chỉ có quyền xem không thấy ô chọn hàng; "Tắt thay vì xoá" chỉ hiện cho người có quyền tắt;
  thu hồi phiên (ở tab Phiên và sau khi đặt lại mật khẩu) gửi khoá thao tác, trước đó plugin trả 400. Chip người được
  gán trực tiếp có thêm tên đăng nhập hoặc email khi trùng tên. Tên trong tab Người dùng của Phân quyền là liên kết để
  mở bằng bàn phím, vai trò dùng màu nhận diện. Nhật ký đổi quyền gọi tên mục Người dùng và tên vai trò thay cho mã.
- Vòng hai sau nghiệm thu: hộp sửa thông tin không còn ô vai trò, vai trò chỉ đổi ở tab Vai trò của hồ sơ, gỡ vai
  trò xong có Hoàn tác trong thông báo. Tạo tài khoản chỉ cần quyền tạo; ô vai trò chỉ hiện cho người được gán vai trò.
  Đầu vai trò có mã, số quyền và ảnh người giữ; danh sách trống có nút Vai trò mới. Hồ sơ có số đếm trên tab Đơn vị,
  Vai trò, Phiên và thẻ Trạng thái tài khoản nói xoá hẳn được hay chỉ tắt được. Xác nhận Bật lại dùng màu chính.
- Màu vai trò (visual-language.md bước 5): cột `erpRoleProfiles.tone` (migration `202611212100_role_profile_tone`),
  một trong mười màu nhận diện hoặc trống để lấy màu theo mã. Hộp Vai trò mới có ô Màu (Tự động và mười ô màu), vai
  trò đã có đổi màu qua "Sửa thông tin" trong menu thao tác, cùng hộp đó sửa tên và mô tả. Chip và biểu tượng vai trò
  ở Người dùng, hồ sơ, tab Người dùng, danh sách vai trò và So sánh đều đọc màu này.
- Không làm: đổi mật khẩu bắt buộc ở lần đăng nhập sau và mời qua email, vì nền tảng chưa hỗ trợ.
- Hệ quả khi nâng cấp template: `client/styles.css` và `client/components/data-table/data-table.tsx` có thay đổi phải
  gộp lại.

### Cài đặt hệ thống có tầng 2 (2026-11-21)

- Chủ dự án yêu cầu: bấm Cài đặt hệ thống thì có sidebar tầng 2 như phân hệ. Skill settings-navigation của template cấm
  sidebar cố định cho phần cài đặt; theo lệnh chủ dự án, app đi khác quy tắc này ở đúng điểm đó. Thiết kế ở
  [sidebar.md](sidebar.md#cài-đặt-hệ-thống), cách dựng ở `.agents/rules/shell.md` (Two-tier navigation).
- Tầng 2 dựng từ cùng danh mục với trang thẻ, nên hai nơi luôn khớp và cùng theo quyền. Trang thẻ giữ lại làm mục
  "Tổng quan".
- Module nhiều phần vẫn chia tab trong trang, không tách mục con trên tầng 2, để tầng 2 ngắn và URL, quyền trang giữ
  nguyên.
- Đánh dấu mục: module chứa trang đang mở theo cây route; trang chi tiết của plugin đăng ký ngang hàng với module (trang
  hướng dẫn tính năng) thì theo đường dẫn.
- Hệ quả: mỗi lần nâng cấp template phải gộp lại thay đổi ở `client/layouts/app-layout.tsx` và
  `client/layouts/module-navigation.ts`. Test của template về điều hướng cài đặt không phải sửa.
- Kiểm: `tests/client/module-rail.test.tsx` thêm 3 test; 10 file test vỏ và cài đặt (67 test), độ phủ locale, tsc,
  eslint đều qua. Bấm thử trên app thật: từng mục tầng 2, ngăn kéo người dùng trong Phân quyền, trang hướng dẫn tính
  năng, về Trang chủ thì tầng 2 tắt, điện thoại 390px không có tầng 2.

### Độ rộng cột, hộp cấu hình cột và sắp xếp (2026-11-21)

- Chủ dự án chỉ ra ba chỗ: kéo một cột thì cột bên cạnh co giãn theo; hộp "Cấu hình cột" không hiện độ rộng; không
  thấy sắp xếp tăng giảm.
- Nguyên nhân: bảng luôn rộng 100% và chỉ cột đã kéo có độ rộng, các cột "tự động" bị trình duyệt bóp hoặc giãn cho
  đủ; cột chưa kéo nên hộp cấu hình chỉ có chữ mờ "Tự động"; sắp xếp chỉ là bấm tên cột, không có dấu hiệu khi chưa
  sắp, và các trang tắt gần hết.
- Đã sửa: đo độ rộng mọi cột lúc bảng hiện, rồi chuyển sang bố cục cố định với một ô đệm cuối bảng; hộp cấu hình hiện
  số của mọi cột, độ rộng đo được mà không sửa thì không lưu; mũi tên mờ khi rê chuột và menu ▾ "Sắp xếp tăng dần,
  giảm dần, Bỏ sắp xếp"; cột không sắp được có tooltip; tab Người dùng trong Phân quyền sắp theo tên tăng, giảm (API
  thêm tham số `order`).
- Bản đầu không làm Email và Trạng thái ở trang Người dùng vì API của plugin Người dùng chỉ sắp theo tên. Chủ dự án
  bác ngay sau đó ("phải là cột nào cũng sắp xếp được"), xem tiểu mục dưới.
- Menu ▾ chỉ dùng chuột, như tay kéo độ rộng; bàn phím vẫn sắp bằng nút tên cột. Cùng ngày chủ dự án bảo bỏ hẳn menu
  ▾: giờ chỉ bấm tên cột để sắp; khoá dịch của menu đã xoá, test đổi thành kiểm không có menu và bấm tên đi đủ ba
  trạng thái.
- Kiểm: `tests/client/data-table-widths.test.tsx` (3 test mới), 92 file test client (677 test) trước khi thêm test
  mới, test quyền và trail, tsc, eslint, prettier đều qua. Bấm thử trên app: kéo Email +120 rồi −200 thì chỉ Email đổi
  (482, rồi 282), ô đệm nhận phần thừa; hộp cấu hình hiện 157, 282, 137, 371; menu ▾ sắp giảm dần đổi URL thành
  `?sort=name&order=desc`; tab Người dùng của Phân quyền đảo thứ tự tên.

### Cột nào cũng sắp xếp được (2026-11-21)

- Chủ dự án yêu cầu mọi cột sắp được, không riêng Tên. Plugin Users và Authentication chỉ sắp theo tên, nên ứng dụng
  tự làm đường sắp, không sửa plugin.
- Bản đầu gom cả danh sách đã lọc qua service của plugin vào bộ nhớ rồi sắp, giới hạn 5.000 người. Chủ dự án hỏi lại
  về giới hạn đó; cách này không mở rộng được nên đã bỏ trong cùng ngày.
- Cách đang dùng: database lọc, sắp và chia trang, mỗi lần chỉ lấy đúng các mã người của một trang
  (`server/users/sorted-list.ts`); hồ sơ của trang đó vẫn đọc qua service của plugin, nên hình dạng bản ghi và vai trò
  vẫn là của plugin. Không còn giới hạn số người.
- Trang Người dùng đọc `GET /api/erp/users` (`server/routes/users-list.ts`) thay cho `GET /api/users`, nhận đúng bộ
  lọc của plugin (`q`, `status`, `roleScope`, `role`, trang) và báo lỗi bộ lọc vai trò như plugin; tự kiểm `user:*`
  `read`. Sắp theo Tên vẫn để plugin tự làm. Ghi (tạo, sửa, tắt, xoá) vẫn đi route của plugin.
- Tab Người dùng của Phân quyền: `GET /api/erp/permissions/users` nhận `sort` = `name`, `email`, `primaryUnit`,
  `position`, `roles`.
- Query builder chỉ cho sắp theo cột, và mỗi database xếp ô trống một kiểu. Vì vậy mỗi kiểu sắp là một dãy nhóm, mỗi
  nhóm một điều kiện và thứ tự riêng: Đang bật rồi Đã tắt; có đơn vị chính (theo tên đơn vị) rồi không có; Trưởng,
  Phó, Nhân viên rồi không có chức vụ; theo vai trò. Server đếm từng nhóm theo thứ tự và chỉ đọc phần trang cần. Nhóm
  ô trống luôn ở cuối cả hai chiều; trong nhóm và khi trùng giá trị thì theo tên rồi mã, để ranh giới trang không nhảy.
- Vai trò: sắp theo vai trò gán trực tiếp đứng đầu theo tên vai trò; vai trò có được qua đơn vị, trưởng, phó không
  tính vào thứ tự. Người không có vai trò gán trực tiếp đứng cuối. Mỗi vai trò một câu đếm, nên số câu truy vấn tăng
  theo số vai trò (vài chục), không theo số người.
- Đơn vị chính, Chức vụ: chỉ tính đơn vị đang có hiệu lực, lấy danh sách từ bản chụp tổ chức trong bộ nhớ, như cột
  hiển thị. Tên đơn vị và tên người sắp theo cách so chữ của database, giống cột Tên của plugin.
- Phụ thuộc phải canh khi nâng cấp: truy vấn đọc thẳng bảng `user`, `authorizationPermissionSetAssignments` của
  plugin và các bảng tổ chức của ứng dụng. `tests/server/users-sorting.test.ts` hỏng khi một cột trong đó đổi tên;
  đã ghi vào `.agents/rules/components.md`.
- Giới hạn còn lại: trên SQLite (môi trường dev) gõ `%` hoặc `_` vào ô tìm khi đang sắp theo cột khác Tên thì hai ký
  tự đó được hiểu là ký tự đại diện, vì SQLite không có ký tự thoát mặc định và query builder không thêm được. Trên
  PostgreSQL và MySQL chúng được thoát bằng dấu gạch ngược như tìm kiếm của plugin.
- Bảng Vai trò (cột Loại) và Thành viên của đơn vị (cột Đơn vị chính) sắp ở trình duyệt vì đã có đủ dòng.
- Không sắp: cột thao tác; cột thao tác của ma trận quyền, vì tiêu đề là nút bật cả cột. Nhật ký sắp mọi cột ở giai
  đoạn 6j (kế hoạch đã sửa: mỗi cột một index), vì API nhật ký đi trang bằng con trỏ trên bảng có thể hàng triệu dòng.
- Kèm theo: tra tên người dùng theo lô 200 mã được hạ xuống 100, vì plugin cắt trang ở 100 nên lô 200 bỏ sót người.
- Kiểm: `tests/server/users-sorting.test.ts` chạy trên database thật: Email hai chiều, Trạng thái hai chiều, một trang
  vắt qua hai nhóm (trang 2, cỡ 2, tổng 4), Vai trò, lọc trạng thái khi đang sắp, Tên do plugin sắp, lọc vai trò
  thiếu tham số bị 400 ở cả hai đường, 401 khi chưa đăng nhập, 403 khi không có quyền xem người dùng; tab Phân quyền
  sắp Đơn vị chính hai chiều (không có đơn vị ở cuối), Chức vụ theo cấp hai chiều, Email, Vai trò, Tên.

### Làm lại UI/UX các trang đã build (2026-11-21)

- Chủ dự án nhận xét bảng, thanh công cụ và phân trang "chìm vào màu nền". Đo được: nền trang là parchment `#f5f5f7`,
  hàng tiêu đề bảng `--hover` còn nhạt hơn nền, dòng trong suốt. Thiết kế và ảnh trước/sau ở
  `storage/ui-workflow/ui-redesign/`.
- Quyết định chính: vùng làm việc nền trắng, parchment chuyển sang sidebar (thanh icon và tầng 2), vẫn là `--muted`,
  `--secondary`. Giao diện tối: nền `#161617`, sidebar `#1d1d1f`, mục chọn `#2a2a2c`. Không gom từng bảng vào thẻ
  trắng, vì `DESIGN.md` coi trắng là nền chính, kiểu bảng không khung chỉ đứng được trên nền trắng, và một token sửa
  được mọi trang kể cả trang của plugin. Ghi ở [table.md](table.md#bề-mặt-của-bảng) và ánh xạ token trong
  `DESIGN.md`. Vệt gradient góc trên giữ nguyên.
- Bảng dùng chung: hàng tiêu đề nền `--muted`; đường kẻ khép dưới dòng cuối; chân bảng bên trái là tổng số dòng
  (`dataTable.totalRows`), khi có chọn thì "Đã chọn N/M"; bảng có `summary` không lặp số dòng. `meta.plain` cho cột
  đầu không phải tên bản ghi (thời gian của nhật ký) để nó không in đậm.
- Ô ngày: component mới `DatePicker` (`client/components/date-picker.tsx`, lịch shadcn trong popover), hiện
  ngày/tháng/năm theo ngôn ngữ, có nút xoá, thay ô `type='date'` của trình duyệt ở Nhật ký và Nhật ký đổi quyền.
  `react-day-picker`, `date-fns` chuyển sang devDependencies vì chỉ client dùng.
- Từng trang: Nhật ký bỏ đoạn ghi chú IP ở đầu trang (đã có trong ngăn chi tiết), "Thành công" là chữ thường, chỉ kết
  quả khác mới là nhãn màu, chọn góc nhìn đưa vào hàng lọc, các ô lọc cùng độ rộng; Nhật ký đổi quyền một hàng lọc
  không nhãn; Tổ chức thành một khung hai ô với đường chia bố cục, ô chi tiết trống có hình minh hoạ, trên điện thoại
  chọn đơn vị thì cuộn tới chi tiết và ẩn dòng hướng dẫn kéo thả; Người dùng bỏ dòng tổng số dưới bảng (đã ở chân
  bảng). Người dùng và Thành viên đơn vị có thẻ cho điện thoại.
- Không đổi: route, `authz`, id quyền, phần sắp xếp của Người dùng, Phân quyền, Thành viên đơn vị; Hộp thư và phần
  quản lý quy trình của template chỉ nhận token chung.
- Hệ quả khi nâng cấp template: `client/theme/themes/default.css`, `compact.css`, `index.html` (màu nền lúc tải) và
  `client/styles.css` có thay đổi phải gộp lại.
- Kiểm: tsc, eslint, prettier trên file đã sửa; vitest các test bảng, nhật ký, tổ chức, phân quyền, cài đặt, vỏ, token,
  độ phủ locale và test mới `tests/client/date-picker.test.tsx`. Ảnh sau 1440 và 390, sáng và tối, cộng trạng thái
  tương tác (chân bảng, lịch mở, chọn ngày đổi URL thành `from=2026-11-15`, ngăn chi tiết nhật ký, tổ chức trên điện
  thoại), 375×667 không tràn ngang.

### Làm lại giao diện, đợt A2 (2026-11-21)

- Phạm vi: Nhật ký (Hoạt động, ngăn chi tiết, Thời hạn lưu), Database Explorer, Mẫu thông báo, khung
  `SettingsModulePage`, các trang đăng nhập, hai bổ sung nhỏ cho `DataTable`. Theo
  [visual-language.md](visual-language.md); mẫu tham khảo, cái lấy và không lấy, kế hoạch và tiêu chí kiểm ở
  `storage/ui-workflow/visual-redo-a2/design.md`, ảnh ở `storage/ui-workflow/visual-redo-a2/screenshots/`.
- Nhật ký: đầu trang có ô History tông amber. Đầu tab Hoạt động có dải bốn ô số liệu bấm để lọc: Hôm nay, Đăng nhập
  sai, Bị từ chối quyền, Lỗi. Số lấy từ chính API danh sách (`pageSize=1`, `meta.total`, quá 1.000 thì "1.000+"), cùng
  phạm vi phân hệ/module và khoảng thời gian đang lọc, không thêm endpoint. Hai nút lối tắt cũ trên toolbar và nhóm
  "Lối tắt" trong sheet điện thoại bỏ vì ô số liệu thay chúng; URL `preset` giữ nguyên. Ba ô kết quả loại trừ nhau.
  (Sau này, 2026-11-22: chủ dự án bỏ hàng ô số và lọc sẵn; trang Nhật ký chỉ còn tìm, lọc và bảng, link `preset=` được
  đổi thành điều kiện của nút Lọc khi mở; xem [table.md](table.md#số-liệu-trên-trang-danh-sách).)
- Nhật ký, cột: người thực hiện có avatar tông băm từ id (System và API key là ô vuông slate), thêm cột Đơn vị (chip,
  "+N"), thao tác có ô icon tông loại thao tác. Tông đơn vị lấy theo đơn vị cấp 1 khi người xem đọc được cây tổ chức,
  không thì băm từ id đơn vị (`client/components/unit-tone.ts`). Lọc Người thực hiện có "Tôi" (`@me`). Rỗng lần đầu và
  rỗng vì lọc dùng `EmptyState`. Thời hạn lưu: mỗi nhóm có ô icon và một dòng nói nhóm ghi gì; bảng bốn dòng cố định
  này là form nên không thêm sắp xếp.
- Database Explorer: đầu trang ô Database tông cyan; dòng bảng có ô theo loại (bảng cyan, view violet, materialized
  view magenta), badge loại giữ nguyên; trường có ô theo nhóm kiểu; bốn cột của bảng trường sắp xếp được ở tiêu đề như
  `DataTable`. Không có kết nối, không có bảng, không có trường, chưa chọn bảng và tìm không ra dùng `EmptyState`;
  lỗi đọc vẫn là dòng báo lỗi có Thử lại.
- `SettingsModulePage` tự lấy tông theo tên route từ `client/pages/settings/module-tones.ts` và icon từ `navigation`
  của module. Vì vậy trang Phân quyền cũng có ô ShieldCheck tông violet ở đầu trang dù không thuộc đợt này. Mẫu
  thông báo lấy tông green (thêm vào bảng tông của visual-language) và thêm mô tả có sẵn; danh sách là block của
  plugin, không có tuỳ chọn cho dòng nên giữ nguyên.
- Đăng nhập: `AuthSplitLayout` có slot `mark` (thay đổi của ứng dụng, có chú thích). Đăng nhập và đăng ký hiện chữ cái
  đầu của tên ứng dụng trên ô primary, giống ô trang chủ ở rail; quên mật khẩu ô Mail amber, đặt lại mật khẩu ô
  KeyRound violet, duyệt thiết bị ô MonitorSmartphone cyan. Logo và tên NocoBase vẫn bỏ như đã chốt. Không thêm gợi ý
  luật mật khẩu vì plugin Authentication không đưa độ dài tối thiểu ra client.
- `DataTable`: thêm `emptyState` và `noResultsState` để trang đặt `EmptyState`; thêm `CellStack`, `PersonCell`,
  `TileCell` ở `client/components/data-table/cells.tsx`. Không đổi kiểu dáng bảng.
- Hệ quả khi nâng cấp template: `client/extensions/nocobase-auth-split-layout/auth-split-layout.tsx` và
  `client/components/data-table/data-table.tsx` có thay đổi phải gộp lại.

### Điện thoại và máy tính bảng, trang của đợt A2 và Đánh số (2026-11-21)

- Chủ dự án thấy Thời hạn lưu hỏng trên điện thoại: bảng 448px trong màn 390px (cột "Sửa lần cuối" bị cắt), cột loại
  thao tác mỗi dòng một hai chữ, mô tả đầu trang bị cắt "Hằng ng…", nút Lưu trông như bị vô hiệu. Bản kiểm trước chỉ đo
  tràn của cả trang nên không thấy, vì bảng cuộn trong khung riêng.
- Thời hạn lưu bỏ `<table>`: mỗi loại là một khối, vùng nội dung hẹp hơn 48rem (container query) thì là thẻ (ô icon,
  tên, câu giải thích, ô chọn và ô số ngày rộng hết thẻ, "Sửa lần cuối" chữ nhỏ), từ 48rem thì thành ba cột dưới hàng
  tiêu đề. Nút Lưu rời đầu trang xuống thanh lưu cuối form, luôn có câu lý do ("Chưa có thay đổi để lưu", "Đã đổi N
  loại, chưa lưu" hoặc lỗi số ngày); có thay đổi thì thanh dính đáy màn hình.
- `PageHeader`: mô tả hiện đủ ở mọi độ rộng, bỏ giới hạn hai dòng trên điện thoại (`tests/client/page-header.test.tsx`
  đổi theo).
- `RouteOverlay` (dùng cho mọi hộp thoại route): dưới 640px hộp thoại là tấm trượt từ đáy rộng hết màn, chừa vùng an
  toàn đáy. Ngăn kéo (drawer) vẫn như cũ, đã rộng hết màn trên điện thoại.
- `client/styles.css`, phần chạm: link chữ trong các trang đăng nhập ("Đăng nhập", "Quay lại đăng nhập", "Quên mật khẩu?")
  giữ nguyên dòng chữ nhưng vùng chạm cao 44px nhờ `::after` vô hình. Nút làm trigger của popover hay combobox (chọn
  ngày, chọn đơn vị) đã được luật chung của phiên theme phủ.
- Nhật ký, Hoạt động: tám cột không vừa máy tính bảng hai chiều cạnh thanh bên, nên dưới 1280px cũng dùng thẻ như trang
  Người dùng (`cardsBelow='xl'`); cột Đơn vị chỉ hiện khi có dòng trên trang có đơn vị; chữ gợi ý ô tìm rút ngắn
  ("Người, đối tượng, IP") vì bị cắt. Ngăn chi tiết: link tên người, "Mở bản ghi" và "Thông tin kỹ thuật" có vùng chạm
  44px. Database Explorer: dòng bảng 44px trên màn chạm.
- Đánh số: mở thẳng `/settings/numbering/new` (hay hộp thoại khác) khi chưa chọn loại, hoặc loại không đọc được, thì về
  trang để chọn loại hay đọc lỗi, thay vì quay mãi.
- Khung gợi ý (`AlertDescription`) trên điện thoại dùng `text-balance` của primitive nên dồn chữ vào nửa trái; trang
  Thời hạn lưu và Đánh số đặt `text-pretty`.
- Chưa làm: dữ liệu mẫu trong xem trước mẫu thông báo mời người dùng ("Sample administrator", "Sample workspace") viết
  cứng tiếng Anh trong server của plugin Users (`registerInvitationTemplate`), ứng dụng không có tuỳ chọn để thay nếu
  không sửa plugin.
- Đánh số: danh sách mẫu chia cột theo độ rộng của chính danh sách (48rem), không theo màn hình; cột tay nắm và menu
  44px trên màn chạm; tên loại không còn bị cắt.
- Kiểm bằng `storage/ui-workflow/numbering-ui/responsive.mjs`, cùng luật với bản kiểm của phiên chính
  (`main-check/responsive-check.mjs`): phần tử vượt màn hay vượt khung cuộn, mỗi dòng một chữ, tiêu đề hay mô tả bị cắt,
  vùng chạm dưới 44px. Hai chỗ đo khác bản của phiên chính: ô nhập trong `InputGroup` được đo bằng cả nhóm (nhóm là
  vùng chạm, theo `styles.css`), và bỏ qua phần tử 1 đến 2px (ô nhập ẩn của primitive, vùng đọc màn hình của dnd-kit).

### Làm lại giao diện, đợt A1 (2026-11-21)

- Phạm vi: bước 3 của [visual-language.md](visual-language.md) (khai báo tông module, rail), trang chủ Cài đặt hệ
  thống, Trang chủ, Hộp thư, Tìm kiếm, Ctrl+K và Thông báo trình duyệt. Mẫu tham khảo (ít nhất 5 trang thiết kế cho mỗi
  bề mặt và ERPNext chạy thật), cái lấy và không lấy, kế hoạch và tiêu chí kiểm ở
  `storage/ui-workflow/visual-redo-a1/design.md`, ảnh ở `storage/ui-workflow/visual-redo-a1/screenshots/`.
- Tông khai báo cạnh route: `navigation: withTone({ ..., tone })` trong `client/lib/module-tone.ts`, nên route của
  ứng dụng thiếu tông là lỗi kiểu. Route của plugin có tông trong `PLUGIN_MODULE_TONES` theo id route (foundation
  slate, Tính năng và tiện ích mở rộng magenta); trang không có `navigation` ở `SHELL_PAGE_TONES` (Hộp thư rose, Tìm
  kiếm blue, Thông báo trình duyệt rose). Trang chủ green, Cài đặt hệ thống slate, Quản lý thông báo green theo
  `SETTINGS_MODULE_TONES` của đợt A2 để một module chỉ có một tông. Test `tests/client/module-tones.test.ts` bắt mọi
  mục rail và module cài đặt có tông, hai mục cạnh nhau khác tông, và khớp bảng của A2.
- Rail: chỉ ô đang mở tô tông của nó (nền surface, chữ foreground, viền trong 1px); ô khác giữ xám. Làm bằng biến CSS
  `--tone-current*` và một rule trong `client/styles.css`, có chú thích ở `module-rail.tsx`.
- Trang chủ Cài đặt hệ thống: mỗi thẻ có ô icon 40px tông module, mô tả, và một dòng số liệu sống lấy từ API mà trang
  module đã đọc (người dùng và số bị khoá, vai trò và số chưa gán ai, đơn vị và số chưa có trưởng, sự kiện nhật ký 24
  giờ qua, số tính năng). Không thêm endpoint. Không có dải ô số liệu vì số đã nằm trên thẻ. Thẻ không đổ bóng.
- Trang chủ: đầu trang có ô Home tông green và ngày hôm nay. Dải ô số bấm được: Chưa đọc, Cần làm, và Người dùng, Đơn
  vị chỉ khi người xem có quyền đọc. Khối "Gần đây" lấy trang và chứng từ vừa mở từ Ctrl+K; rỗng thì `EmptyState` không
  nút. Phần giới thiệu làm việc với agent và thẻ tính năng giữ nội dung, bỏ nền gradient, bóng và hiệu ứng nhấc thẻ;
  ô icon của thẻ tính năng theo tông riêng. Tiêu đề h1 giờ là "Trang chủ", câu giới thiệu thành h2.
- Hộp thư: block trong `client/extensions/nocobase-inbox/` (mã của ứng dụng, không phải plugin) nhận thêm `icon` và
  `tone` cho đầu trang và trạng thái trống; rỗng dùng `EmptyState`, rỗng vì lọc có "Xoá bộ lọc". Không có dải ô số vì
  tab đã đếm chưa đọc và cần làm, và Trang chủ đã có hai số đó.
- Tìm kiếm và Ctrl+K: trang theo tông module, "xem tất cả" theo tông Tìm kiếm, danh mục và loại chứng từ theo tông
  loại (tông server tính cho loại, xem gạch đầu dòng cuối), chứng từ khớp đúng dùng ô `strong`, chứng từ vẫn theo
  màu trạng thái, loại không trả lời giữ cặp cảnh báo. Không còn ô nào dùng `primary`, vì `primary` chỉ cho hành động.
- Thông báo trình duyệt: đầu trang ô BellRing tông rose và ba ô số đọc chung query của plugin: thiết bị đã đăng ký,
  đang nhận, và trạng thái trình duyệt này (đang nhận, đang tắt, chưa đăng ký, bị chặn, không hỗ trợ) kèm một câu gợi ý.
  Block của plugin giữ nguyên, đặt trong cột rộng tối đa 2xl.
- Nhật ký chuyển sang tông thuộc đợt A2, không làm lại ở đây.
- Hệ quả khi nâng cấp template: `client/layouts/components/module-rail.tsx`, `client/styles.css`,
  `client/pages/home/index.tsx` và ba file của `client/extensions/nocobase-inbox/` có thay đổi phải gộp lại.
- Bổ sung sau khi main session kiểm: tông loại chứng từ không còn chỉ băm. `defineDocumentType` nhận `tone` tuỳ chọn;
  không có thì lấy tông phân hệ khai báo bằng `registry.declareSubsystemTone`, không có nữa mới băm từ khoá loại (cùng
  thuật toán với client, có test giữ hai bên bằng nhau). Server trả tông trong mô tả loại và `/api/search`; client ưu
  tiên tông đó, chứng từ vừa mở lưu kèm tông. Hai loại cùng phân hệ khác tông được bằng cách khai báo tông riêng.
  Không cần migration vì tông nằm trong code khai báo loại.

### Làm lại Tổ chức (2026-11-21)

- Chủ dự án chê trang Tổ chức: đơn vị rác không xoá được, ít thông tin, đơn điệu. Làm lại toàn bộ phần client theo thiết
  kế ở `storage/ui-workflow/redo-organization/design.md` (mẫu tham khảo, quyết định, tiêu chí). Server do session server
  làm riêng; trang chỉ gọi các endpoint đã có.
- Bố cục: đầu trang tông teal với bốn ô số liệu (Đơn vị, Thiếu trưởng, Đơn vị trống, Đã lưu trữ); ba ô sau lọc bảng.
  Ba cách xem trên địa chỉ `?view=`: Cây (cây cạnh thông tin đơn vị), Sơ đồ (thẻ có dải tông khối, avatar trưởng, số
  người, mở và gập nhánh, phóng to thu nhỏ), Bảng (mọi cột sắp xếp được, thao tác hàng loạt).
- Chọn một đơn vị thì mở trang thông tin đọc được (lãnh đạo, đơn vị con, con số, thành viên, vai trò), không còn form
  sửa đặt sẵn. Thêm và sửa là route dialog con `units/new` và `units/:unitId/edit`, quyền settings org.units update.
- Xoá theo chính sách của server: đơn vị chưa từng dùng thì xoá hẳn, cả nhánh chưa dùng thì xoá cả nhánh sau khi liệt kê
  đủ; đơn vị đã dùng thì nói lý do và cho lưu trữ thay. Chữ "Tắt" đổi thành "Lưu trữ" và "Khôi phục" ở mọi chỗ của trang.
- Kéo thả phân biệt đặt trên, đặt dưới và đưa vào trong, có vạch và khung báo chỗ thả; đổi cha thì hỏi trước, chỉ đổi
  thứ tự thì làm ngay và có Hoàn tác. Màn hình cảm ứng không kéo thả; menu dòng có Chuyển tới, Lên trên, Xuống dưới.
- Mã đơn vị gợi ý từ tên cho tới khi người dùng tự gõ, không bao giờ tự bỏ ký tự; gợi ý và lỗi dùng chung khoá
  `codes.*` với server. Trưởng và phó loại trừ nhau ngay trong ô chọn. Thêm người làm đơn vị chính thì hỏi trước nếu họ
  đang có đơn vị chính khác.
- Máy tính bảng và điện thoại (lệnh chủ dự án cùng ngày): dưới 1280px (điện thoại, máy tính bảng cả hai chiều, đúng
  ngưỡng vỏ app thôi ghim sidebar) cây và thông tin thay nhau trong một khung, có nút "Cây đơn vị" để quay lại, chọn
  đơn vị thì khung cuộn lên đầu; từ 1280px hai khung cạnh nhau. Bản rà soát responsive cho thấy hai khung trong khoảng
  1000px của iPad nằm ngang cắt cụt tên và mã, nên ngưỡng nâng từ 1024 lên 1280. Tên đơn vị trong cây xuống tối đa hai
  dòng, mã và nhãn xuống dòng thay vì bị cắt. Dưới 1280px bảng đơn vị và bảng thành viên hiện dạng thẻ, thanh thao tác
  hàng loạt của DataTable vẫn có ở dạng thẻ. Khung thông tin xếp theo độ rộng của chính nó (container query). Trên màn
  hình cảm ứng mọi nút, link, ô nhập của trang có vùng chạm từ 44px (phần nới vô hình bằng ::after, không đổi kích
  thước vẽ); mỗi dòng đơn vị con bấm được cả dòng. Dialog thêm, sửa phủ kín màn hình điện thoại; dialog "Chuyển tới"
  ngắn nên thành tấm dưới đáy vừa nội dung. Sơ đồ không có trên điện thoại, địa chỉ vẫn giữ `view=chart` và trang hiện
  cây; sơ đồ mở ở cỡ chữ đọc được, nút "Vừa khung" mới thu nhỏ hết cây.
- Đã sửa lỗi xoá cả nhánh: server xét cả tập đơn vị gửi lên nên dòng của đơn vị cha có thể báo xoá được; trước đây trang
  khi đó chỉ gửi xoá đơn vị cha và server từ chối. Nay đơn vị có đơn vị con luôn đi theo đường xoá cả nhánh.
- Thành phần mới dùng chung: `client/components/org-unit-picker.tsx` (chọn đơn vị có tìm không dấu, thụt theo cấp, bỏ
  đơn vị lưu trữ), dành cho cả trang Người dùng.
- Bổ sung cùng ngày (server session đã xong nên làm luôn ở `server/`): migration `202611212000_org_unit_tone` thêm cột
  `orgUnits.tone` (null thì băm từ mã); dialog thêm và sửa đơn vị cấp cao nhất có ô "Màu" với mười tông, đơn vị con
  theo màu khối. `GET /org/units` trả `tone` và `subtreeMemberCount` (người trong đơn vị và các đơn vị dưới, mỗi người
  một lần), nên "tính cả đơn vị con" không còn cộng trùng. `GET /org/summary` đếm số người không trùng trong các đơn vị
  còn hiệu lực cho ô "Đơn vị". `GET /org/units/:id/members?scope=subtree` liệt kê thành viên cả nhánh, mỗi dòng ghi
  đơn vị; tab Thành viên có công tắc "Gồm cả các đơn vị bên dưới", khi bật chỉ dòng của chính đơn vị mới sửa được.
- Trên điện thoại chân dialog thêm đơn vị giữ một hàng (Huỷ, Tạo): nút "Tạo và thêm tiếp" ẩn, thay bằng ô chọn "Thêm tiếp
  sau khi tạo" cuối form. Vùng chạm 44px của nút, ô nhập, tab giờ do khối `@media (pointer: coarse)` chung trong
  `client/styles.css` lo; trang chỉ còn nới vùng chạm cho link bản ghi và tooltip số người.

### Khung ứng dụng trên máy tính bảng (2026-11-21)

- Chủ dự án không chấp nhận khung trên iPad dọc (810px): rail cộng sidebar module chiếm khoảng một phần ba màn hình,
  breadcrumb gập thành "…". Đã chốt: sidebar module chỉ gắn cạnh trang khi trang còn ít nhất 998px (cửa sổ từ 1280px;
  lúc đầu là 760px, nâng lên sau khi audit thấy iPad ngang 1080/1180 bị ép trang xuống bố cục hẹp). Mọi iPad và cửa sổ
  1024px chỉ còn rail, nút đầu header mở danh sách của
  module trong drawer bên trái, chọn mục là drawer đóng. Tuỳ chọn thu gọn của người dùng chỉ đọc và ghi khi sidebar
  được gắn, nên mở rộng cửa sổ lại thì về đúng lựa chọn cũ.
- Breadcrumb từ 768px hiện đủ mọi cấp khi vừa, chỉ gập cấp giữa thành "…" khi đo thấy tràn; các cấp trước không cắt chữ.
- Khi dùng ngón tay (`pointer: coarse`) mọi đích chạm tối thiểu 44px: nút header, avatar, ô rail, dòng sidebar, các
  primitive shadcn qua `data-slot`; checkbox, radio, switch nới vùng chạm vô hình. Dùng chuột thì kích thước cũ giữ nguyên.
- Kiểm tra chặt bằng `storage/ui-workflow/visual-redo-a1/touch-check.mjs` ở iPhone 13, iPad dọc, iPad ngang. Chi tiết ở
  `.agents/rules/shell.md#tablet-layout`.

## Giai đoạn 11 (tệp đính kèm)

- Một collection chung `recordAttachments` (migration `202611221100_create_record_attachments`) cho tệp của mọi loại
  chứng từ và danh mục, theo cặp (`type`, `recordId`), index (`type`, `recordId`, `createdAt`). Đây là collection File
  Repository: chín cột bắt buộc của plugin File cộng `type`, `recordId`, `uploadedById`. Ba cột sau do Policy
  `create.defaults` của lần upload đóng dấu ở server, trình duyệt chỉ gửi tệp. Không làm bảng nối riêng, vì một tệp
  chỉ thuộc một bản ghi.
- Tệp lưu ở disk `local` (`server/config/drive.ts`), thư mục `record-attachments/`. Không bịa cấu hình S3.
- Không mount route có sẵn của plugin File (`defineFileRepositoryApiRoutes`) cho các tệp này: route nội dung của nó
  công khai với ai biết UUID. Thay vào đó app có route riêng dưới `/api/documents/:type/records/:id/attachments`
  (`GET` danh sách, `POST` upload multipart một `file`, `DELETE /:fileId`, `GET /:fileId/content`), vẫn gọi
  `ServerFileRepositoryManager.uploadOne` để plugin lo lưu tệp, tên tệp, MIME, kích thước và dọn tệp khi rollback.
  `contentUrl` là đường tải có kiểm quyền, kèm base path; trả `attachment`, `nosniff`, CSP `sandbox`. Preview của UI
  Library fetch cùng origin nên mang cookie phiên.
- Quyền: xem và tải theo quyền xem bản ghi (`DocumentService.get`, ngoài phạm vi là 404). Thêm và gỡ cần `update` trên
  chính bản ghi (`canAct`, thiếu là 403 `ACTION_DENIED`) và bản ghi đang sửa được, cùng luật với sửa bản ghi: chứng từ
  ở Nháp hoặc Bị trả lại, danh mục đang bật. Kiểm trước khi đọc body. Đang duyệt, Đã duyệt trở đi chỉ đọc, kể cả tệp.
- Mã lỗi khi trạng thái không cho sửa là `400 FAILED_PRECONDITION` `NOT_EDITABLE`, không phải 409 hay 412: bảng lỗi của
  HTTP API design quy định "yêu cầu hợp lệ nhưng trạng thái tài nguyên không cho" là `FAILED_PRECONDITION` 400, 409
  chỉ cho tạo trùng hoặc xung đột đồng thời, và không có 412. Sửa một chứng từ đang duyệt cũng trả đúng lỗi này, nên
  client dịch một chỗ.
- Chặn tệp chạy được và nội dung chủ động: theo đuôi (exe, bat, msi, js, sh, jar, html, svg…), theo MIME, và theo vài
  byte đầu (PE `MZ`, ELF, Mach-O) dù tên và MIME có vẻ vô hại. Trả `400 INVALID_ARGUMENT` `FILE_TYPE_NOT_ALLOWED`. Giữ
  cho phép XML vì hoá đơn điện tử là XML; tệp Office có macro cũng cho phép, vì chỉ tải về chứ không chạy. (Sau này,
  2026-11-22: đổi thành danh sách cho phép, chặn XML và mọi tệp Office có macro; xem [mục làm chặt nhật ký của plugin](#làm-chặt-sau-khép-lại-2026-11-22-nhật-ký-của-plugin-và-tệp-đính-kèm).)
- Giới hạn kích thước là `drive.disks.local.maxFileSizeMb` (mặc định 20 MiB) qua `assertFileUploadSize` của plugin,
  quá thì 413 `FILE_TOO_LARGE`; body multipart giới hạn thêm 64 KiB cho phần vỏ. Mỗi bản ghi tối đa 100 tệp
  (`ATTACHMENTS_FULL`), vừa cột phải 280px.
- Ghi audit `record.attach` và `record.detach` (category `data`, objectType là key của loại, objectId là id bản ghi,
  objectLabel là số chứng từ hoặc mã danh mục, tên tệp và kích thước trong `changes.details`), cùng transaction với
  dòng tệp. Gỡ tệp xoá dòng trước rồi mới xoá object trong storage; xoá object lỗi thì chỉ ghi cảnh báo.
- Client: `RecordAttachments({ type, recordId, canEdit, className })` ở `client/components/record-attachments.tsx`, tự
  tải danh sách, mỗi dòng có ô biểu tượng theo loại tệp (ảnh thì thumbnail), kích thước, người tải, thời gian tương
  đối (rê chuột thấy ngày giờ đủ), không dùng dấu chấm ngăn. Nút "+" là icon button có tên, cỡ 44px khi chạm do luật
  chung; thả tệp vào khối cũng thêm được. Mỗi tệp một request, kiểm kích thước ở client trước. Menu "⋮" của dòng có
  Xem, Tải xuống, Gỡ tệp (hỏi lại trước khi gỡ). Xem dùng `FilePreviewDialog` của UI Library. Không có tệp thì
  `EmptyState`.
- Chưa làm: xoá tệp khi xoá bản ghi (chứng từ nháp bị xoá vẫn để lại tệp; sau này đã làm, xem [mục làm chặt nhật ký của plugin](#làm-chặt-sau-khép-lại-2026-11-22-nhật-ký-của-plugin-và-tệp-đính-kèm)), dọn object mồ
  côi, quét virus, Range/206
  cho video dài. Khuôn `RecordPage` đã gắn khối này (khối "Tệp đính kèm" của cột phải, `canEdit` theo `editable`);
  chưa kiểm được trên một loại chứng từ thật vì app chưa đăng ký loại nào, chỉ kiểm qua fixture.

## Giai đoạn 11 (server)

Mã ở `server/record-page/` (`service.ts` gói dữ liệu của trang và Hoạt động, `comments.ts` bình luận, `notify.ts` thông
báo nhắc tên), provider `server/providers/record-page.ts`, route `server/routes/record-page.ts`, migration
`202611221000_create_record_comments`. Quy tắc cho agent sau ở
[.agents/rules/record-page.md](../../.agents/rules/record-page.md), mục Server.

- **Một lần gọi cho trang**: `GET /api/documents/:type/records/:id/page` trả bản ghi, `refs`, thông tin loại (key, kind,
  key dịch của tên, tone, subsystem), `permissions`, `process` (đúng như `GET …/process`, catalog là null), `related`
  (`ancestors`, `descendants`, `truncated`, `pending`), `approval` (`taskId`, `hasRuns`) và `commentCount`. Mọi thứ đi
  qua `DocumentService`, không đọc thẳng bảng chứng từ nào. Ngoài phạm vi xem là 404 kèm dòng bị từ chối trong nhật ký,
  y như đọc bản ghi.
- **Số truy vấn không tăng theo chuỗi**: thêm `DocumentService.related` đọc closure lên, closure xuống, dòng sổ chứng
  từ, rồi mỗi loại gặp trong chuỗi một truy vấn kiểm quyền xem (không phải mỗi chứng từ một truy vấn). Tối đa 100 chứng
  từ mỗi chiều, gần nhất trước, quá thì `truncated`. Test đo cùng số truy vấn khi có 1 và 10 chứng từ phía dưới. Thêm
  trường `depth` cho mỗi mục (kế hoạch không có) để client xếp và thụt theo tầng.
- **Chứng từ trong chuỗi mà người xem không được mở** chỉ còn loại của nó (`forbidden: true`, không id, số, trạng
  thái), để client ghi "Không có quyền xem". Thêm `DocumentService.canView` và `viewable`: kiểm quyền xem mà không ghi
  dòng bị từ chối, dùng khi kiểm thay cho người khác (người được nhắc tên, chứng từ được nhắc trong Hoạt động).
- **`permissions` là quyền của vai trò trên chính bản ghi cộng trạng thái hiện tại**, để nút hiện ra là bấm được: sửa
  và xoá khi Nháp hoặc Bị trả lại (danh mục: sửa luôn được, xoá khi đang bật), đổi người phụ trách khi chưa kết thúc,
  huỷ khi trạng thái cho huỷ và không còn chứng từ hiệu lực phía dưới, nhân bản cần thêm quyền Tạo. `comment` luôn
  true. Server vẫn là bên quyết định cuối khi bấm.
- **`pending` là các phần thực hiện chưa xong** lấy từ `processView.progress` (phần dưới 100%), chỉ khi chứng từ ở Đã
  duyệt, Đang thực hiện hoặc Tạm dừng. Phần "đang ở Tổ 1, chờ chia" của giai đoạn 10 gộp vào sau, xem mục Giai đoạn 11
  (khuôn trang, hoàn tất).
- **`approval`** gọi `ApprovalService.documentSummary` của phiên làm bộ duyệt (hai truy vấn có index); không có service
  hoặc là catalog thì `{ taskId: null, hasRuns: false }`.
- **Bảng `recordComments` dùng chung mọi loại**: `id`, `type`, `recordId`, `authorId`, `body` (`text`, route giới hạn
  4.000 ký tự sau khi trim), `mentions`, `createdAt`, `updatedAt`, `deletedAt`, index (`type`, `recordId`, `createdAt`,
  `id`) cho phân trang keyset mới nhất trước và cho đếm. `mentions` dùng chuỗi `|id1|id2|` như các danh sách phạm vi
  của chứng từ, không dùng JSON: tìm "bình luận nhắc tôi" sau này chỉ là `LIKE '%|id|%'`, chạy được mọi dialect.
- **Ai xem được bản ghi thì bình luận được**, không thêm thao tác "Bình luận" vào trang vai trò: bình luận là trao đổi
  về thứ người đó đã thấy. Chỉ người viết xoá được (người khác 403 `NOT_COMMENT_AUTHOR`), xoá mềm bằng `deletedAt` để
  thông báo nhắc tên không trỏ vào chỗ trống.
- **Gửi bình luận bắt buộc `Idempotency-Key`** (thiếu là 400 `OPERATION_KEY_REQUIRED`, domain `app` như các thao tác
  ghi chuẩn) và chạy qua `executeIdempotentMutation`: bình luận, dòng nhật ký và biên nhận trong một transaction, bấm
  lại cùng khoá trả lại đúng bình luận cũ với `Idempotency-Replayed: true`. Các route chứng từ khác chưa làm vậy; bình
  luận làm vì bấm hai lần sinh hai bình luận là lỗi người dùng thấy ngay.
- **Nhật ký**: `record.comment` khi viết, `record.commentDelete` khi xoá (thêm mã thứ hai ngoài kế hoạch, vì xoá cũng là
  thay đổi dữ liệu), category `data`, objectType là key của loại, objectId là id bản ghi, objectLabel là số chứng từ
  hoặc mã danh mục. Không chép nội dung bình luận vào nhật ký, chỉ `commentId` (và số người được nhắc) trong
  `changes.details`. Hai mã có trong `AUDIT_ACTIONS` và tên ở ba file locale client.
- **Nhắc tên**: tối đa 20 người, phải là tài khoản người đang bật (sai là 400 `MENTION_NOT_FOUND`). Sau commit, chỉ lần
  chạy đầu (không chạy lại khi replay), mỗi người được nhắc trừ người viết được báo nếu chính họ xem được bản ghi, xét
  bằng vai trò của họ (`authz.for` cùng `subjects.resolveFor`) và các nguồn tự động. Người không xem được thì không báo
  gì, không lộ bản ghi. Khoá idempotency `comment:<commentId>:mention:<userId>`.
- **Nội dung thông báo không có chữ nào của bình luận**, chỉ người viết, tên loại và số: thông báo được giữ lại, đi ra
  ngoài app qua push, và không tự ẩn khi người nhận mất quyền sau này; bình luận lại có thể chép giá trị của nhóm thông
  tin bị ẩn. Cùng luật với thông báo duyệt.
- **Kênh**: in-app và web push lấy theo `channelsOf` của bộ duyệt; không gửi email cho nhắc tên vì một cuộc trao đổi sẽ
  thành quá nhiều thư. Gửi lỗi thì ghi log, không có sweep gửi lại (khác bộ duyệt): nhắc tên là phụ, bình luận vẫn còn.
- **Đường dẫn trong thông báo** là `/records/<type>/<id>?comment=<commentId>`; server chưa biết route trang chi tiết
  của từng loại, nên client tự đổi đường này sang trang của loại. Kịch bản `erp2.recordComment.mention` có trong thư mục
  mẫu thông báo, xem trước bằng dữ liệu giả; key mô tả `recordComments.templates.*` ở locale client, chữ thông báo
  `recordComments.notices.mention` ở `server/locales`.
- **Hoạt động** (`GET …/activity`) đọc `AuditService.list` theo bản ghi với `includeLinked` (dòng của chứng từ khác mà
  bản ghi này gây ra bước tự động), mới nhất trước, chỉ dòng thành công: dòng bị từ chối là chuyện an ninh của trang
  Nhật ký, không phải của mọi người xem được bản ghi. Che nhóm thông tin bằng đúng `groupVisibility` của route nhật ký
  (import, không chép); trường bị che trả `'hidden'`. Người duyệt xem được mọi nhóm trên chứng từ nhưng ở Hoạt động vẫn
  bị che theo vai trò, vì hàm che của nhật ký không biết luật đó và không được nới.
- Hoạt động không nhắc tên chứng từ mà người xem không mở được: dòng về chứng từ khác như vậy bị bỏ; `cause`,
  `details.sources` và `details.duplicateOf` trỏ tới chứng từ đó chỉ còn loại (`forbidden`). Mỗi trang kiểm quyền một
  lần cho mỗi loại gặp. Thêm `category`, `reason`, `object` (dòng của chứng từ khác) và `changes.rows` (dòng hàng) ngoài
  hình kế hoạch, để client viết được câu "Hệ thống chuyển … do chứng từ B-001" và câu về dòng hàng.
- Test ở `tests/server/record-page.test.ts` (chạy qua trên SQLite và Postgres 17) và
  `tests/database/record-comments-migration.test.ts` (đặt ở `tests/database/` như mọi test migration khác).
- Chưa làm: tìm "bình luận nhắc tôi", sửa bình luận, sweep gửi lại thông báo nhắc tên lỗi, tên số của nguồn trong
  `details.sources` (chỉ có loại và id).

## Giai đoạn 11 (khuôn trang, hoàn tất)

Phần client là `client/components/record-page/` (`record-page.tsx` khuôn, `record-side.tsx` cột phải và khối gập,
`record-comments.tsx`, `record-activity.tsx`, `model.ts`, `context.ts`, `use-paged-feed.ts`, `status-path.tsx`),
`client/components/record-attachments.tsx` và trang chuyển tiếp `client/pages/records/forward.tsx`. Quy tắc cho agent
sau ở [.agents/rules/record-page.md](../../.agents/rules/record-page.md).

- **`RecordPage` là component, không phải route.** App chưa đăng ký loại chứng từ thật nào nên không có trang nào
  dùng nó; loại giả `orders` chỉ có trong test (`tests/client/record-page.test.tsx`) và fixture trình duyệt
  (`tests/fixtures/record-page.html`, route `/fixture/orders/:id` chỉ tồn tại trong fixture). Không thêm trang demo.
- **Hai cột theo bề rộng của chính trang, không theo viewport**: từ 768px bề rộng trang thì cột phải 280px đứng cạnh,
  dính dưới khối header và tự cuộn riêng; hẹp hơn thì gập thành khối "Tóm tắt" dưới header, đủ các khối theo đúng
  thứ tự của cột phải (thêm Tệp đính kèm và Người tạo/sửa cuối, tài liệu chỉ nêu năm khối đầu). Lý do: iPad dọc 810px
  trừ rail chỉ còn khoảng 740px, không đủ cho nội dung cộng 280px, nên nó dùng khối gập như điện thoại; iPad ngang có
  hai cột. Đây là "dưới `md`" của tài liệu tính theo trang.
- **Việc lập tiếp chưa xong kèm chỗ của việc** ("Lập B: đang ở Tổ 1, chờ chia"): gói dữ liệu của trang thêm
  `related.pending[].work`, tối đa 5 việc đang mở mỗi phần (chờ trước, đã giao sau): `status` (`queued`/`assigned`),
  `queueKind` (`dispatch` chờ chia, `pool` chờ nhận), tên đơn vị đang giữ, tên người được giao, hạn và `overdue`. Lấy
  bằng `AssignmentService.ofSource` (một truy vấn có index), snapshot tổ chức (cache theo version) và một lần đọc tên,
  nên số truy vấn vẫn không tăng theo chuỗi; chỉ đọc khi có phần chưa xong. Không gọi thêm
  `GET /api/work/documents/:type/:id` từ trang: quy tắc của khuôn là khối nhẹ đi trong một lần gọi. Ai xem được chứng từ
  nguồn thì thấy việc của nó ở đâu, đúng như route của phiên phân việc. Không sửa file của phiên phân việc.
- **Hoạt động có câu riêng cho các bước phân việc** (`work.create`, `dispatch`, `claim`, `return`, `done`, `cancel`…):
  dòng nhật ký của việc mang `objectType`/`objectId` là chứng từ nguồn nên đã nằm trong Hoạt động; trước đó chúng hiện
  dạng "đã làm: Chia việc".
- **Liên kết từ thông báo nhắc tên** `/records/<type>/<id>?comment=<id>` chuyển sang trang của loại và giữ query; khối
  Bình luận cuộn tới, focus và tô bình luận đó khi nó nằm trong trang bình luận đã tải. Bình luận cũ hơn 20 bình luận
  mới nhất thì chưa tự tải thêm để tìm.
- **Hai migration cùng mốc `202611221000`** (`create_excel` của phiên Excel và `create_record_comments` của giai đoạn
  này): giữ nguyên, không đổi tên. Cả hai đã chạy trên database dev với checksum; đổi tên làm migrator thấy một bản ghi
  mất nguồn và chạy lại tạo bảng `recordComments` đã có. Thứ tự vẫn xác định vì loader sắp theo cả tên tệp
  (`create_excel` trước `create_record_comments`), và hai migration không phụ thuộc nhau (bảng khác nhau, không khoá
  ngoại). Migration sau này dùng mốc chưa ai dùng.
- Chưa làm: tự tải thêm bình luận để tới bình luận được nhắc khi nó cũ; dùng khuôn trên một loại chứng từ thật (chờ
  loại đầu tiên được đăng ký); "Thao tác ▾" khi có nhiều bước chính ngoài Gửi duyệt/Xác nhận/Rút lại (hiện do
  `ApprovalSubmitActions` của phiên duyệt lo).

## Giai đoạn 12. Nhập và xuất Excel

Server ở `server/excel/` và `server/routes/excel.ts`, client ở `client/components/excel/`, `client/pages/excel/` và
`client/pages/settings/excel/`. Quy tắc cho agent sau ở
[.agents/rules/import-export.md](../../.agents/rules/import-export.md).

- **Mọi lần xuất, nhập và hoàn tác là một task chạy nền** (bảng `excelTasks`, job `erp2/excel-task`), kể cả xuất một
  trang: một đường duy nhất, client theo dõi bằng `GET /api/excel/tasks/:id` rồi tự tải. Chỉ lần xuất trên 1.000 dòng,
  lần nhập và hoàn tác mới báo vào Hộp thư (chỉ loại, các con số và link, không có giá trị nào của file).
- **Task chạy với danh tính của người bấm** và đi qua `DocumentService` như thao tác tay: phạm vi dữ liệu, nhóm thông
  tin, cấp số, kiểm tra, chuỗi chứng từ, nhật ký. Quyền được đọc lại khi task chạy.
- **Xuất kiểm truy vấn trước khi xếp hàng**: chạy truy vấn của bảng một lần với `limit: 1`, nên bộ lọc hay sắp xếp theo
  trường của nhóm bị ẩn bị từ chối ngay (400 `FIELD_NOT_ALLOWED`, như chính bảng từ chối) thay vì thành task lỗi; số
  đếm (khi chưa chạm trần) là tổng của task để có thanh tiến độ. Cột được yêu cầu mà người đó không đọc được thì bỏ
  im lặng, vì bảng của họ vốn không có cột đó.
- **"Xuất để sửa" cần thêm quyền `import`**, như tải file mẫu: cột của nó là cột người đó được nhập. Menu chỉ hiện mục
  này khi có quyền nhập; server cũng chặn (403).
- **File mẫu và "Xuất để sửa" cùng một bố cục**: dòng 1 ẩn chứa key trường (thứ import đọc), dòng 2 tiêu đề (`*` là bắt
  buộc), dòng 3 hướng dẫn, dữ liệu từ dòng 4, mỗi dòng hàng một dòng Excel. Khoá là mã danh mục hoặc Số tham chiếu.
- **Nhập: mỗi bản ghi một transaction**; dòng hàng lỗi bỏ cả chứng từ. Bản ghi đổi `updatedAt` từ lúc xem trước thì
  không ghi (`CHANGED_SINCE_PREVIEW`). Ô dòng hàng có mặt thì thay cả bảng dòng hàng; không có ô dòng hàng nào thì để
  nguyên dòng hàng.
- **Hoàn tác** một lần, sau khi nhập xong, bởi người nhập (còn quyền `import`) hoặc người có `erp.excel` › `undo`. Bản
  ghi có `updatedAt` khác dấu lúc nhập thì giữ nguyên với lý do `EDITED_SINCE`; danh mục thêm mới thì tắt, không xoá.
- **Nhật ký**: `excel.import`, `excel.importUndo` một dòng mỗi lần, cộng dòng `record.*` của từng bản ghi, tất cả mang
  `source: 'import'` và `importId`; `excel.export` hoặc `audit.export` một dòng mỗi lần xuất (category `export`);
  `excel.settingsUpdate`. Các mã có trong `AUDIT_ACTIONS` (module `excel` cho cài đặt, `documents` cho phần còn lại)
  và tên ở ba locale.
- **Hai migration cùng mốc `202611221000`**: đã ghi ở giai đoạn 11; `tests/database/excel-migration.test.ts` giữ thứ tự
  `create_excel` trước `create_record_comments`.
- Trang `/excel` là trang cá nhân, vào từ menu tài khoản (sửa `user-menu.tsx`, ghi ở `.agents/rules/shell.md`); trang
  nhập `/excel/import/:type` tự khai báo đường dẫn "Nhập và xuất Excel › Nhập <loại>" bằng `usePageBreadcrumb` vì
  breadcrumb của route không có `parent`.
- Chưa làm: Hoạt động của bản ghi chưa ghi "từ lần nhập #12" — dòng nhật ký đã có `source: 'import'` và `importId`,
  nhưng `GET …/activity` (phiên trang bản ghi) chưa trả hai trường này nên client chưa viết được câu đó; ánh xạ giá trị
  tham chiếu sai sang giá trị có sẵn như ERPNext; dừng giữa chừng một lần nhập đang chạy.
- Đo hiệu năng lần đầu (SQLite, máy 8 GB, 2026-11-21): xuất 100 000 dòng 56–58 giây, nhập 5 000 dòng khoảng 100 giây,
  và trong lúc xuất một request khác chờ 56 giây. Con số "bộ nhớ tăng 48,6 MB" của lần đó không đúng: bộ đếm bộ nhớ là
  một `setInterval` cũng bị chặn suốt lúc xuất, nên chỉ đo được lúc đầu và lúc cuối.
- **Nguyên nhân request khác phải chờ: event loop bị chặn, không phải khoá SQLite.** Đo bằng `monitorEventLoopDelay`:
  xuất 20 000 dòng trên SQLite giữ event loop liền 2,7 giây (cả lần xuất), nhập 500 dòng giữ liền 9,9 giây. Driver
  SQLite (better-sqlite3) chạy đồng bộ, nên một task chỉ `await` truy vấn thì không bao giờ nhường cho request khác;
  không có transaction nào giữ lâu (đọc trang không mở transaction). Trên Postgres driver bất đồng bộ nên không bị
  (tối đa 73 ms). Sửa: `tick` tiến độ, được gọi sau mỗi trang (xuất) và mỗi bản ghi (nhập, hoàn tác), nhường event loop
  bằng `setImmediate` trước. Test "other requests stay fast while a large export runs" (20 000 dòng) yêu cầu request
  khác và độ trễ event loop dưới 1 giây; bỏ phần sửa thì test hỏng ở 2,5 giây.
- **Xuất 100 000 dòng chậm vì đọc theo offset.** Mỗi trang 1 000 dòng sắp xếp lại cả bảng (dữ liệu đo có cùng
  `createdAt`, nên phải sắp cả 100 000 dòng theo `id` mỗi trang; sắp theo một cột không có index cũng vậy): 53 trong 60
  giây là SQLite, mỗi trang giữ event loop tới 0,9 giây. Sửa: `documents.list(…, { idsOnly: true })` đọc mọi id theo
  đúng thứ tự một lần (cùng phạm vi, bộ lọc, ô tìm, cách sắp), rồi đọc dòng theo từng 200 id (`list` chỉ nhận chừng đó;
  OR 1 000 id vượt độ sâu biểu thức của SQLite). Tìm theo từ mà không sắp thì vẫn đọc theo offset, vì thứ tự xếp hạng
  được dựng từng trang. Thêm `idsOnly` là sửa nhỏ vào `server/documents/service.ts`, không đổi đường cũ.
- Bộ nhớ đo lại sau một lần dọn rác cưỡng bức (`--expose_gc` bật trong test): xuất 100 000 dòng giữ thêm 16–19 MB.
  Không dọn thì heap dao động 180–590 MB vì rác chưa dọn, không phải dữ liệu bị giữ. exceljs 4.4 vẫn giữ cả sheet tới
  `commit()` (khoảng 17 MB cho 100 000 dòng), nên "xuất theo luồng" ở đây là ghi từng dòng chứ chưa phải đẩy file ra dần.
- Số đo sau khi sửa (`EXCEL_PERF_OUT`, 2026-11-22, mỗi CSDL chạy một lần):

  | 100 000 dòng xuất, 5 000 dòng nhập | SQLite trước | SQLite sau | Postgres sau | SQLite có vá db | Postgres có vá db |
  | ---------------------------------- | ------------ | ---------- | ------------ | --------------- | ----------------- |
  | Thời gian xuất                     | 56–58 s      | 26,1 s     | 22,9 s       | 25,6 s          | 23,5 s            |
  | Bộ nhớ giữ thêm khi xuất           | chưa đo đúng | 16,4 MB    | 18,7 MB      | 16,3 MB         | 11,7 MB           |
  | Event loop bị giữ lâu nhất         | khoảng 56 s  | 0,84 s     | 0,39 s       | 0,75 s          | 0,28 s            |
  | Request khác chờ lâu nhất          | 56 s         | 0,14 s     | 0,52 s       | 0,24 s          | 0,51 s            |
  | Xem trước khi nhập                 | 0,4 s        | 0,5 s      | 0,4 s        | 0,5 s           | 0,5 s             |
  | Nhập 5 000 dòng                    | khoảng 100 s | 99,8 s     | 218,5 s      | 64,9 s          | 41,7 s            |

  Hai cột "có vá db" đo ngày 2026-11-21 sau bản vá `@nocobase/db` ở dưới, mỗi CSDL một lần.

  Lần giữ event loop lâu nhất còn lại là câu đọc mọi id (100 000 dòng) cộng phần dựng dòng của repository.

- **Nhập: nguyên nhân nằm ở `@nocobase/db` 1.0.0-beta.29, đã vá (chủ dự án chọn, 2026-11-21).** Profile 300–500
  dòng: mỗi bản ghi là một transaction (để một dòng hàng lỗi bỏ cả chứng từ), và mỗi transaction tạo một
  `KnexDatabaseConnection` mới với `CollectionRegistry` mới, bộ nhớ đệm rỗng. Nên mỗi bản ghi đọc lại metadata và soi
  lại cấu trúc mọi bảng nó chạm (bảng loại, `auditEvents`): 2 lần soi một bản ghi, khoảng 33 ms trên Postgres (trong
  43 ms một bản ghi) và khoảng 3–5 ms trên SQLite, nơi mỗi COMMIT còn tốn khoảng 4 ms fsync. Phần của app (quyền, đánh
  số, audit, kiểm hợp lệ) chỉ vài ms.
- **Bản vá** `patches/@nocobase__db@1.0.0-beta.29.patch` (khai trong `patchedDependencies` của `pnpm-workspace.yaml`,
  chi tiết ở `.agents/rules/database.md`): mỗi connection gốc giữ một bộ kết quả phân giải collection dùng chung cho
  các transaction của nó, không chia giữa các connection hay tiến trình. Transaction chỉ dùng lại kết quả đọc dưới
  đúng phiên bản metadata nó đọc (bảng `__nocobase_collection_metadata_cache_*`, cùng luật với naming snapshot sẵn
  có), và chỉ khi nó cùng các transaction bao ngoài chưa invalidate gì hay chạy DDL. Kết quả nó tự nạp chỉ được công
  bố sau COMMIT ngoài cùng, khi phiên bản đọc lại ngay trước COMMIT không đổi và registry gốc không bị invalidate từ
  lúc nạp; rollback và savepoint không công bố gì. Mọi invalidate của registry gốc (migration, thay đổi metadata hay
  builder đã commit, `disconnect`, reset) và mọi lần chạy schema operation (cả trong transaction rồi rollback, vì
  MySQL commit DDL ngay) xoá sạch bộ dùng chung. Không che: DDL thô qua `connection.client()` ngoài migration (vốn đã
  không tới cache của registry gốc; gọi `collections.invalidate(name)`), và DDL thô do tiến trình khác chạy (khởi động
  lại server, như registry gốc vốn cần). Đổi phiên bản `@nocobase/db` thì phải làm lại hoặc bỏ bản vá; cách làm và
  bản nháp issue gửi upstream ở `.agents/rules/database.md`.
- **Kiểm:** `tests/database/collection-cache-patch.test.ts` (10 test: dùng lại; migration thêm cột bằng builder rồi
  bằng DDL thô, mỗi lần một transaction ghi cột mới; builder ở gốc và trong transaction; DDL trong transaction bị
  rollback và trong savepoint bị rollback; metadata đổi; invalidate giữa transaction; transaction đồng thời;
  rollback không công bố). Tắt việc xoá bộ dùng chung thì bước DDL thô hỏng (`Field "rawNote" does not exist`).
  SQLite: test server documents*, excel, process, approval, assignment, audit*, organization*, permissions*,
  record-page*, numbering*, authorization-assignment-safety cùng `tests/database` (42 file, 184 test). Postgres: excel,
  documents* và `tests/database` (28 file, 76 test). Test hiệu năng qua trên cả hai.
- Gộp nhiều bản ghi vào một transaction không giúp: mỗi bản ghi phải đứng riêng để một dòng lỗi chỉ bỏ chứng từ của
  nó.

### Đợt tối ưu nhập và xuất cho Postgres (2026-11-21)

Chủ dự án yêu cầu nhập và xuất nhanh nhất có thể trên Postgres (CSDL chạy thật). Đo bằng cách đếm từng câu SQL theo
bản ghi và lấy CPU profile quanh task, trên cả loại chứng từ A (2 dòng hàng mỗi chứng từ) chứ không chỉ danh mục X.

- **Savepoint đọc lại cấu trúc bảng.** Mỗi lần lưu chứng từ, lifecycle mở một savepoint, và bản vá cũ không cho
  savepoint dùng chung: mỗi chứng từ đọc lại metadata và soi lại 2 bảng (khoảng 55 ms một chứng từ trên Postgres, cả
  khi lưu tay). Nay savepoint bắt đầu từ chỉ mục tên và phiên bản metadata của transaction bao ngoài, đọc trước những
  gì transaction bao ngoài đã phân giải, và khi RELEASE thì giao phần nó tự nạp cho transaction bao ngoài, chỉ công bố
  sau COMMIT ngoài cùng. Mọi luật xoá cũ giữ nguyên (DDL, phiên bản metadata, rollback không công bố gì).
- **Bỏ bản sao sâu ở mỗi lần đọc định nghĩa collection.** `collections.get()` từng `structuredClone` cả kết quả phân
  giải ở mỗi lần gọi (khoảng 1,6 ms một bản ghi). Nay kết quả được sao một lần lúc nạp rồi đóng băng sâu, `get()` trả
  thẳng bản đóng băng; `getResolution()`, `getPhysical()`, `scan()` vẫn trả bản sao. Đã rà mọi package `@nocobase` và
  app: không chỗ nào sửa định nghĩa nhận được; nếu sau này có, nó ném `TypeError` thay vì lặng lẽ sửa bản riêng.
- **Chế độ nhập.** Nhập đi đúng đường lưu tay: quy tắc nghiệp vụ, đánh số, lifecycle, sổ chuỗi chứng từ, audit đều
  chạy. Chỉ bỏ việc chỉ người đang ngồi trước màn hình cần:
  - dòng `excelImportRecords` ghi trong chính transaction của bản ghi (`DocumentWriteHooks.inTransaction`): mỗi bản ghi
    một lần COMMIT, và bản ghi cùng dấu vết của lần nhập về nó cùng còn hoặc cùng mất, nên chạy lại sau sự cố không thể
    ghi một bản ghi hai lần. Riêng "gửi duyệt sau khi nhập" vẫn ghi dòng đó sau bước gửi, vì bước gửi đổi bản ghi;
  - cập nhật so `updatedAt` với dấu thời gian lúc xem trước ngay trên dòng mà lệnh cập nhật đọc dưới khoá
    (`DocumentWriteHooks.check`), thay cho một lần đọc cả bản ghi trước đó;
  - mọi lần tạo chứng từ (cả lưu tay): không xoá dòng hàng của chứng từ vừa tạo (chưa thể có), không tính lại phạm vi
    chuỗi của chứng từ không nối với gì (dòng sổ của nó đã mang đúng phạm vi).
    Tham số quy trình vẫn đọc ở mỗi chứng từ: chứng từ giữ phiên bản tham số đang hiệu lực lúc nó được tạo.
- **Xuất.** Đọc trang kế tiếp trong lúc ghi trang hiện tại, và nhường event loop đầu mỗi trang để câu đọc đó tới được
  database trước khi phần ghi (chạy đồng bộ) bắt đầu. Mỗi cột một đối tượng style dùng chung cho mọi ô: exceljs nhớ
  style theo đối tượng, trước đây mỗi ô một style mới nên phải dựng và so lại. Vẫn đọc mọi id theo thứ tự một lần rồi
  đọc theo lô 200 id, và vẫn ghi file từng dòng.
- **Câu SQL mỗi bản ghi** (Postgres): chứng từ A từ 26 xuống 14, danh mục X từ 7,7 xuống 7,6 (lần COMMIT tách riêng
  của dòng nhập không còn, nhưng câu INSERT của nó vẫn có).
- **Số đo** (`EXCEL_PERF_OUT`, mỗi CSDL một lần, cùng máy 8 GB). Cột "trước" của xuất và nhập danh mục là lần đo sau
  bản vá đầu. Cột "trước" của nhập chứng từ là ước tính từ mẫu đo (300 chứng từ trên Postgres: 53,8 ms một chứng từ;
  50 chứng từ trên SQLite: 35,7 ms), vì ca test 5.000 chứng từ mới được thêm trong đợt này:

  | Ca đo                                   | SQLite trước | SQLite sau | Postgres trước | Postgres sau |
  | --------------------------------------- | ------------ | ---------- | -------------- | ------------ |
  | Xuất 100 000 dòng                       | 25,6 s       | 23,2 s     | 23,5 s         | 16,3 s       |
  | Bộ nhớ giữ thêm khi xuất                | 16,3 MB      | 11,0 MB    | 11,7 MB        | 11,5 MB      |
  | Event loop bị giữ lâu nhất khi xuất     | 0,75 s       | 0,81 s     | 0,28 s         | 0,28 s       |
  | Request khác chờ lâu nhất khi xuất      | 0,24 s       | 0,08 s     | 0,51 s         | 0,24 s       |
  | Nhập 5 000 dòng danh mục X              | 64,9 s       | 41,6 s     | 41,7 s         | 29,3 s       |
  | Nhập 5 000 chứng từ A, 10 000 dòng hàng | khoảng 180 s | 69,4 s     | khoảng 270 s   | 59,2 s       |

  Ngân sách của ca chứng từ là 2 phút như ca danh mục. File 5.000 chứng từ có 10.000 dòng, quá giới hạn mặc định
  5.000 dòng (giới hạn đếm dòng, không đếm bản ghi), nên test nâng `maxImportRows` lên 10.000 trước khi tải lên.

- **Còn lại trên Postgres.** Chứng từ: khoảng 12 ms một chứng từ, phần lớn là chờ 14 câu SQL lần lượt (BEGIN, phiên
  bản metadata, SAVEPOINT, chứng từ, lịch sử chuyển trạng thái, RELEASE, bộ đếm số, tham số quy trình, sổ chuỗi, dòng
  hàng, audit, dòng nhập, COMMIT). Xuất: khoảng 30% thời gian còn chờ database; phần CPU chia đều cho exceljs, tầng
  repository (sao chép bộ lọc 200 id, đổi kiểu ngày giờ) và knex. Trên SQLite mỗi COMMIT còn tốn một lần fsync.
- **Kiểm:** `tests/database/collection-cache-patch.test.ts` thêm 6 test (savepoint đọc của transaction bao ngoài;
  công bố sau COMMIT ngoài cùng; savepoint hoặc transaction ngoài rollback không công bố gì; DDL và metadata trong
  savepoint; định nghĩa đóng băng). `tests/server/excel.test.ts` thêm "each record and the import's row of it commit
  together; a record changed after the preview is not written". `tests/server/excel-performance.test.ts` thêm ca 5.000
  chứng từ A. SQLite: test server documents*, excel, process, approval, assignment, audit*, organization*,
  permissions*, record-page*, numbering*, authorization-assignment-safety và `tests/database` (42 file, 191 test).
  Postgres: excel, documents* và `tests/database` (28 file, 83 test). Test hiệu năng qua trên cả hai.

## Giai đoạn 13. Khép lại

Kiểm theo phạm vi mọi file đã đổi từ commit đầu (`git diff --name-only 76cd2e7` cộng file chưa theo dõi), log ở
`storage/ui-workflow/phase-13/`. Kết quả cho chủ dự án ở [decisions-summary.md](decisions-summary.md).

- **Test đỏ của menu tài khoản** (`tests/client/user-menu-sign-out.test.tsx`, cùng nguyên nhân ở
  `tests/client/header-hover.test.tsx`): component không lỗi. `UserMenu` dùng `useIsMobile` (hook của shadcn) từ đợt khung
  máy tính bảng, hook này gọi `matchMedia(...).addEventListener`; hai test giả `matchMedia` chỉ có `addListener` kiểu cũ
  nên effect ném lỗi và cả menu không render. Sửa ở test (thêm `addEventListener`/`removeEventListener`, như
  `user-menu.test.tsx` đã làm). Tên "Open account menu" không đổi.
- **Test không khởi động được app sau khi cấu hình email**: app test trong tiến trình đọc `.env.local` của thư mục app
  nhưng không đọc `config.yml`, nên chỉ thấy `MAILERS_SYSTEM_PASSWORD` mà không có provider, và mọi test chạy app báo
  cấu hình không hợp lệ. Sửa ở `vitest.config.ts`: cả hai project đặt một mailer `system` giả, đủ trường, đã tắt
  (`smtp.invalid`), vì biến tiến trình đè `.env.local`. Test không bao giờ gửi qua hộp thư thật. Ghi ở
  `.agents/rules/workspace.md`, cùng đường dẫn khoá lệnh nặng `/tmp/erp2-heavy.lock`.
- **Baseline route chưa cập nhật** (`tests/client/client-routes.test.ts`, `tests/client/settings-navigation.test.ts`):
  giai đoạn 8 và 12 thêm route mà không cập nhật danh sách ghim. Đã thêm `excel`, `excelTask`, `excelImport`
  (`authz: 'skip'` như `pushDevices`, server tự kiểm), ba trang `settings:erp.excel`, đường dẫn `/settings/excel…`, và
  thẻ `processManagement`, `excelAdmin` của nhóm Hệ thống.
- **Lint**: `server/assignment/service.ts` có 21 lỗi (ép `unknown` sang chuỗi có thể ra `[object Object]`, một hàm nhận
  callback `any`); thay bằng hàm `scalar()` chỉ nhận chuỗi và số, và `openItemsOf(tx, type, id)` có kiểu. Hoạt động trên
  trang bản ghi dùng chỉ số mảng làm `key`; `ActivityLine` nay có `key` (tên trường, hoặc mã hành động).
- **Tìm người không dấu trong ô lọc chứng từ**: `GET /api/documents/:type/options/:field` với trường người dùng
  `UserDirectory` của app như mọi ô chọn người khác; tra theo `ids` vẫn qua plugin để còn đọc được người đã tắt. Test ở
  `tests/server/documents-refs.test.ts` ("TUAN" tìm ra "Tuấn").
- Xoá hai file sao lưu không dùng của phiên Excel trong `storage/ui-workflow/excel-import-export/scripts/`
  (`import.backup.tsx`, bản cũ của trang nhập; `user-menu.mine.tsx`, trùng với file đang dùng). `storage/` không theo dõi
  bằng git nên không lấy lại được.
- Dữ liệu thử ở giai đoạn 5 và mục "Không làm và dữ liệu thử" đã ghi thêm theo database đọc lại; cột `tone` có ghi chú
  là đã làm sau.

### Sửa ba chỗ lệch thiết kế (giai đoạn 13, sau khi khép lại)

Ba mục trong "Cần anh/chị xem lại" là chỗ bản build đi khác tài liệu đã duyệt; đã sửa cho code khớp tài liệu.

- **Tiến độ của phần theo số lượng khi nguồn không có gì để đo** (process.md, "Hoàn tất: mọi phần việc đã đủ"): A không
  dòng, hoặc mọi dòng số lượng 0, thì phần đó đủ khi có một B ở Đã duyệt trở đi tính vào phần (B không theo dòng nguồn),
  như phần theo số chứng từ. `settleOne` trong `server/process/engine.ts` cho 100% khi tổng bằng 0 mà có B được tính,
  không thì 0%. Hệ quả: A tự Hoàn tất ngay khi B đầu tiên được duyệt và không lập thêm B được, trừ khi huỷ B (khi đó
  về 0% và A về Đã duyệt). Test ở `tests/server/process.test.ts` cho cả A không dòng và A có một dòng số lượng 0. Kịch bản 4 của
  `tests/server/documents.test.ts` dựa vào quy tắc cũ: A-001 không dòng, B-12 đã duyệt, nên khi xoá B-15 bộ máy tính lại
  thì A-001 Hoàn tất và B-13 bị từ chối `SOURCE_NOT_READY`. Chỉ cho A-001 một dòng thì chưa đủ, vì B lập không kèm dòng
  sẽ nhận hết phần còn lại của A. Đã sửa ở test: A-001 có một dòng 10, B-12 lấy 3, nên A-001 vẫn Đang thực hiện; mục
  đích của kịch bản (phạm vi trong chuỗi) không đổi.
- **Tab Vai trò của đơn vị cần "Người dùng: gán vai trò"** (organization.md): thêm `GET
/api/erp/permissions/units/:unitId/roles` cùng `PUT` và `DELETE …/roles/:key`, kiểm quyền xem Tổ chức
  (`settings:org.units` read) và `user:*` `assign-role`; người chỉ có quyền Vai trò bị 403. Server ở
  `PermissionService.unitRoles` và `changeUnitRole`, đi qua `setAssignments` nên vết phân quyền ghi cùng transaction như
  mọi lần đổi quyền khác; gán lại một vai trò đã có không ghi gì. Vai trò toàn quyền bị từ chối (`ROLE_PROTECTED`). Vai
  trò mọi người đều có trả `everyone: true`, không có nút gỡ. Client chỉ còn một cờ `canAssignRoles` cho tab; liên kết
  "Ai đang có" sang trang Phân quyền vẫn chỉ hiện với ai xem được Vai trò. Test ở
  `tests/server/unit-roles-audit-lookups.test.ts` (401, 403 cho người chỉ có quyền Vai trò và người thiếu quyền xem Tổ
  chức, 200, vai trò toàn quyền, gán lặp, vết) và `tests/client/organization-page.test.tsx`. Hàm giả quyền trong test
  client này trước đó gửi `action` thay cho `actions`, nên mọi quyền giả đều bị bỏ qua; đã sửa.
- **Ô chọn người và đơn vị trong bộ lọc nhật ký** chỉ cần quyền xem Nhật ký: thêm `GET /api/audit/options/people` (qua
  `UserDirectory`, không dấu, có người đã tắt) và `GET /api/audit/options/units` (từ ảnh chụp tổ chức, không dấu theo tên
  và mã, có đơn vị đã lưu trữ), mỗi lần 20 kết quả, chỉ id và tên (đơn vị thêm `parentId`). Trang nhật ký không còn gọi
  `/api/erp/users` hay đọc cây tổ chức để chọn; cây vẫn được đọc để tô màu chip đơn vị khi người xem có quyền xem Tổ
  chức. Test có người chỉ có quyền Nhật ký (bị 403 ở hai endpoint cũ, 200 ở hai endpoint mới, "TUAN" ra "Tuấn").

## Làm chặt sau khép lại (2026-11-22): nhật ký của plugin và tệp đính kèm

Hai mục của [decisions-summary.md](decisions-summary.md), "Cần anh/chị xem lại", số 1 và số 9 (số 10 ở bản trước).

**Nhật ký của thao tác do plugin trả lời** (`server/audit/http-middleware.ts`, `server/audit/service.ts`, migration
`202611221200_create_audit_outbox`):

- Không bọc route của plugin bằng route của app: AGENTS.md cấm khai lại route của plugin, và plugin (Better Auth, Users,
  Authorization) tự mở transaction của nó nên dòng nhật ký không vào chung được. Thay vào đó dùng hộp chờ
  (`auditOutbox`): trước khi plugin chạy ghi một dòng chờ (dòng nhật ký dựng sẵn lúc còn biết người gọi, IP, trình
  duyệt); plugin trả lời xong thì ghi dòng thật và xoá dòng chờ trong một transaction, dòng đầu lấy luôn id của dòng chờ.
- Ghi lỗi thì dòng đã dựng được giữ trên dòng chờ (`final`); dựng chưa xong thì giữ nguyên dòng chờ. Việc quét mỗi phút
  (`erp2.audit-outbox`) chuyển dòng chờ cũ hơn hai phút vào nhật ký: dòng có `final` thì ghi đúng kết quả, không có thì
  ghi dòng chờ với `result: 'error'`, `reason: 'OUTCOME_UNKNOWN'` ("Không rõ kết quả"). Id nào đã có trong nhật ký thì
  không ghi lại, nên quét sau một lần dừng giữa chừng không sinh dòng trùng. Plugin trả 5xx mà không có dòng nào thì ghi
  dòng chờ với `error` `HTTP 5xx`, vì lỗi có thể đến sau khi plugin đã commit.
- Không ghi được dòng chờ (database khoá, hỏng) thì thao tác quản trị và đổi mật khẩu bị từ chối 503
  `AUDIT_UNAVAILABLE` trước khi plugin chạy: một thay đổi không ghi được dấu vết thì không làm. Đăng nhập và đăng xuất vẫn
  cho qua rồi ghi sau như cũ, vì chặn chúng làm người dùng bị khoá ngoài chỉ vì nhật ký, và chúng không đổi dữ liệu.
- Dòng từ chối (403) không qua hộp chờ: không có gì thay đổi để mất.
- Test `tests/server/audit-outbox.test.ts`: ghi lỗi sau khi plugin đã tạo người dùng (plugin vẫn trả 201, dòng nằm ở hộp
  chờ, quét ghi đúng `user.create` thành công, quét lần hai không ghi thêm); request chết giữa chừng thành "Không rõ kết
  quả"; dòng đã ghi không bị ghi trùng; không ghi được dòng chờ thì tạo người dùng bị 503 và người dùng không được tạo,
  còn đăng nhập vẫn được; trường hợp thường không để lại gì. Migration có `tests/database/audit-outbox-migration.test.ts`.

**Tệp đính kèm** (`server/documents/attachments.ts`, `server/routes/record-attachments.ts`,
`server/providers/record-attachments.ts`, `client/components/record-attachments.tsx`):

- Đổi danh sách chặn thành danh sách cho phép `ALLOWED_ATTACHMENT_TYPES`, mỗi đuôi kèm đúng một kiểu nội dung. Bỏ XML
  khỏi danh sách (quyết định cũ cho XML vì hoá đơn điện tử): trình duyệt hiển thị XML và chạy được XSLT hay SVG nhúng
  trong đó; hoá đơn điện tử gửi dạng ZIP hoặc PDF. Muốn nhận thêm loại nào thì thêm vào danh sách kèm chữ ký byte đầu.
- Kiểm bốn lớp trước khi lưu: đuôi phải có trong danh sách; kiểu tệp trình duyệt khai không được là nội dung chủ động
  (HTML, SVG, mọi XML, script, chương trình, Office `macroEnabled`); vài byte đầu không được là chương trình hay thẻ
  HTML/XML/SVG và phải khớp chữ ký của đuôi (PDF, zip của OOXML/ODF, OLE của Office cũ, PNG, JPEG…); tệp Office được đọc
  hết (tối đa 20 MiB) để tìm `vbaProject.bin`, `_VBA_PROJECT` (UTF-16, Office cũ) hay `Basic/` của OpenDocument, nên
  `.docm` đổi tên thành `.docx` vẫn bị chặn. Ô chọn tệp có `accept` theo đúng danh sách.
- Tải về: `Content-Type` lấy theo danh sách cho phép, không theo kiểu trình duyệt khai lúc tải lên; vẫn `attachment`,
  `nosniff`, CSP `sandbox`. Tệp cũ có đuôi ngoài danh sách trả `application/octet-stream`.
- Xoá chứng từ (Nháp hoặc Bị trả lại, kể cả khi hoàn tác một lần nhập Excel, vì đều qua `DocumentService.remove`) xoá
  dòng tệp trong cùng transaction qua móc mới `DocumentService.onRemoved`, rồi xoá tệp trong kho sau commit; lỗi xoá
  tệp chỉ ghi cảnh báo. Chứng từ không có xoá mềm hay khôi phục; danh mục "xoá" là tắt nên giữ nguyên tệp, bật lại thì
  còn đủ. Không thêm dòng nhật ký riêng cho từng tệp: dòng `record.delete` đã đại diện.
- Giữ 20 MiB mỗi tệp (cấu hình disk, không đổi `config.yml`).
- Test thêm ở `tests/server/record-attachments.test.ts`: XML, markup giả `.txt`, `.docm`, `.xlsm`, kiểu macroEnabled
  dưới tên `.xlsx`, `.docx` chứa `vbaProject.bin`, `.xls` có `_VBA_PROJECT`, đuôi lạ, PNG giả đều 400; PDF, DOCX, PNG,
  CSV hợp lệ thì nhận; kiểu nội dung khi tải; xoá chứng từ xoá dòng và tệp, còn khi transaction xoá thất bại thì giữ cả
  hai.
- Chưa làm: dọn tệp mồ côi trong kho, quét virus, xoá bình luận của chứng từ đã xoá.

## Vá plugin thông báo đẩy (2026-11-21)

Chủ dự án đồng ý vá. Plugin `@nocobase/app-plugin-notification-web-push` bản 0.1.0-beta.9 (bản mới nhất) từ chối mọi lần đăng ký thiết bị với 400 "invalid fields": schema `strictObject` không có trường `expirationTime` mà `PushSubscription.toJSON()` của Chrome, Edge, Firefox và Safari luôn gửi. Bản vá `patches/@nocobase__app-plugin-notification-web-push@0.1.0-beta.9.patch` nhận trường này (number hoặc null, không bắt buộc) và chỉ lưu endpoint và keys. Đã kiểm: bộ kiểm của plugin nhận gói kiểu Chromium; gửi thật qua `https://erpc.superbai.io` trả 200 rồi xoá thiết bị thử. Bỏ bản vá khi NocoBase phát hành bản sửa.

## Thông báo đẩy dễ nhận ra (2026-11-21)

Chủ sở hữu thấy thông báo trình duyệt chỉ có tiêu đề "Thông báo thử nghiệm", không biết của app nào, bấm vào không có gì xảy ra. Đã sửa:

- `server/plugins.ts` gọi `defineWebPushPlugin({ title, icon, badge, openLabel, laterLabel })`: biểu tượng app (`public/assets/icon-192.png`), badge trắng trên nền trong suốt cho thanh trạng thái Android (`public/assets/badge-96.png`, sinh bởi `scripts/make-app-icons.mjs`), hai nút "Mở" và "Để sau" trên trình duyệt hỗ trợ (Chrome, Edge; iPhone không có). Nhãn nút viết bằng tiếng Việt vì file chạy nền là một script tĩnh cho cả app; tiêu đề và nội dung thông báo thật vẫn theo ngôn ngữ người nhận.
- Bản vá plugin `patches/@nocobase__app-plugin-notification-web-push@0.1.0-beta.9.patch` thêm: tuỳ chọn `badge`, `openLabel`, `laterLabel`, `timestamp`; bản gửi thử có nội dung ("Thông báo đã bật" + "Thiết bị này sẽ nhận thông báo của ứng dụng. Bấm để mở ứng dụng."); sửa lỗi bấm vào thông báo không làm gì khi tab app mở từ trước lúc đăng ký (trình duyệt từ chối `navigate()` với tab file chạy nền chưa điều khiển, lỗi không được bắt). Giờ: đưa tab lên trước, chuyển trang nếu được, không thì gửi `webPush.open` cho tab tự mở (`client/lib/push-open.ts`, chỉ nhận URL cùng origin); không đưa tab lên được thì mở cửa sổ mới.
- Màu, font, bố cục thông báo do hệ điều hành vẽ, app không đổi được. Dòng "Google Chrome" đổi thành tên app khi người dùng cài app (PWA).
- Kiểm thử: `tests/server/push-worker.test.ts`, `tests/client/push-open.test.ts`.

## Lock concurrency trên Redis (2026-11-21)

Chủ dự án muốn plugin riêng tương đương gói thương mại `@nocobase/app-plugin-concurrency-redis`. Đã làm
`@erp2/app-plugin-concurrency-redis` (`packages/app-plugin-concurrency-redis/`); thiết kế đầy đủ ở
[redis-plugins.md](redis-plugins.md), mục "Concurrency trên Redis".

- Một Redis, không Redlock. Lấy `SET NX PX`, trả và gia hạn bằng Lua so token, gia hạn tự động mỗi ttl/3 cho cả Lock và
  Executor. TTL mặc định 30 s, gửi Redis tối thiểu 1 s. Lỗi Redis làm lượt lấy thất bại, không bao giờ coi là đã giữ.
- Không Token riêng: đăng ký adapter `redis` vào `concurrencyServiceToken` của plugin gốc. Đã đăng ký plugin trong
  `server/plugins.ts`; `config.yml` vẫn chọn `memory`, phiên chính bật Redis sau khi rà soát.
- Đánh số chứng từ và nhận việc giữ khoá dòng database (như Frappe làm với naming series); hiện không chỗ nào trong ứng
  dụng gọi dịch vụ concurrency, nên bật Redis không đổi hành vi của chúng. Hai bộ test đó đã chạy lại nguyên vẹn với
  Redis được chọn và đều đạt.

## Việc nền trên Redis (2026-11-21)

Chủ dự án muốn plugin riêng tương đương gói thương mại `@nocobase/app-plugin-jobs-redis`. Đã làm
`@erp2/app-plugin-jobs-redis` (`packages/app-plugin-jobs-redis/`); thiết kế đầy đủ ở [redis-plugins.md](redis-plugins.md),
mục "Jobs trên Redis".

- Port mã Redis mã nguồn mở của `@nocobase/jobs` trước commit `a0b45681ee` sang hợp đồng hiện tại (bullmq 6.3.6, ioredis
  5.11.1); đăng ký adapter `redis` vào `jobExecutorServiceToken` gốc. Không consumer nào đổi code.
- Thiết kế vận hành theo Frappe: trang quản trị kiểu `RQ Job` / `RQ Worker` / `Scheduled Job Type`, ghi lần chạy cuối
  của mỗi lịch, worker đặt tên `hostname:pid`, retention việc hỏng 7 ngày. Không lấy khử trùng theo `job_id`, giới hạn
  số việc chờ, dừng job từ trang quản trị hay tắt lịch toàn cục.
- Plugin không có route hay quyền; ứng dụng sở hữu `/api/backgroundJobs/*`, settings item `jobs.backend` (`read`,
  `retry`), module audit `jobs`. Việc hỏng hiện không kèm payload.
- Đã đăng ký plugin trong `server/plugins.ts`; `config.yml` vẫn chọn memory, phiên chính bật Redis sau khi rà soát.
  Route, provider và test của trang quản trị đã viết và test xong ngoài `server/`, chờ phiên chính đưa vào; trang client
  chưa làm. (Sau này: trang Cài đặt hệ thống › Việc nền đã có, `client/pages/settings/background-jobs/`; dev chạy trên
  Redis từ 2026-11-22; xem [decisions-summary.md](decisions-summary.md#làm-thêm-ngày-2026-11-22).)

## Realtime và queue trên Redis (2026-11-21)

Chủ dự án muốn plugin riêng tương đương gói thương mại `@nocobase/app-plugin-realtime-redis` và
`@nocobase/app-plugin-queue-redis`. Đã làm `@erp2/app-plugin-realtime-redis` (`packages/app-plugin-realtime-redis/`) và
`@erp2/app-plugin-queue-redis` (`packages/app-plugin-queue-redis/`); thiết kế ở [redis-plugins.md](redis-plugins.md),
mục "Realtime trên Redis" và "Queue trên Redis".

- Port mã mã nguồn mở trước khi tách gói (realtime `f28f1e85f8^`, queue `5ce4a7c307^`) sang hợp đồng hiện tại; giữ
  nguyên channel và định danh key để tương thích dữ liệu. Không Token riêng: đăng ký vào `realtimeBrokerRegistryToken`
  và `queueServiceToken` của host. Pin ioredis 5.11.1, bullmq 6.3.6.
- Lấy từ Frappe: phát/enqueue sau commit (quy tắc ở ranh giới nghiệp vụ), bỏ qua tin hỏng. Không lấy: một channel chung
  cho mọi site, delay nối lại cố định và mất sự kiện im lặng (dùng jitter có trần và `resync`), nuốt lỗi khi phát, queue
  có tên với timeout riêng.
- Session đăng nhập đang ở caching memory nên nhiều replica cần sticky routing; ghi vào Skill, rules và doc.
- Chưa đăng ký vào `server/plugins.ts` và chưa đổi `config.yml`: theo yêu cầu, phiên chính đăng ký và khởi động lại một
  lần sau khi rà soát để không làm dev server khởi động lại nhiều lần. (Sau này: cả bốn plugin Redis đã đăng ký trong
  `server/plugins.ts`; xem [decisions-summary.md](decisions-summary.md#làm-thêm-ngày-2026-11-22).)

## Tải lên và tải xuống tệp (2026-11-21)

Chủ dự án duyệt việc làm upload và download nhanh, an toàn bộ nhớ khi chạy production trên Postgres: tệp đính kèm của
bản ghi và file Excel (upload để nhập, tải file xuất, file mẫu, file lỗi). Code chung ở `server/shared/file-transfer.ts`;
quy tắc ở [.agents/rules/files.md](../../.agents/rules/files.md).

**Đo trước.** `tests/server/file-transfer-performance.test.ts` chạy app qua đúng adapter HTTP của `pnpm start`, client
nằm ở tiến trình con (đọc tệp từ đĩa, băm phần nhận được) nên bộ nhớ đo được là của server. Bộ nhớ "giữ" là heap cộng
buffer ngoài heap, lấy mẫu mỗi 100 ms sau một lần gc cưỡng bức. Giới hạn disk nâng lên 100 MiB trong test để đo tệp lớn
nhất quản trị có thể cho phép. Postgres, máy dev 7,8 GB dùng chung, loopback:

| Trường hợp                                | Trước                      | Sau                                                   |
| ----------------------------------------- | -------------------------- | ----------------------------------------------------- |
| Upload 20 MB, bộ nhớ giữ                  | 109 MB                     | 20 MB                                                 |
| Upload 100 MB, bộ nhớ giữ                 | 800 MB                     | 29–41 MB                                              |
| 10 upload 20 MB cùng lúc, bộ nhớ giữ      | 1.001 MB                   | 34–62 MB                                              |
| Event loop bị chặn lâu nhất (100 MB)      | 704 ms                     | 110 ms cùng cách đo; 16 ms đo riêng                   |
| Event loop bị chặn lâu nhất (10 × 20)     | 458 ms                     | 132 ms cùng cách đo; 41 ms đo riêng                   |
| Upload 101 MB vượt giới hạn, Excel        | đọc hết, giữ 404 MB, 400   | 413 sau 38 ms, không đọc body                         |
| Download 100 MB                           | 68 MB/s, giữ 54 MB         | 90 MB/s cùng cách đo, 149 MB/s đo riêng; giữ 25–34 MB |
| 10 download 20 MB cùng lúc                | 103 MB/s                   | 152 MB/s cùng cách đo; 192 MB/s đo riêng              |
| `Range` 1 MB cuối của tệp 100 MB          | 200, gửi 100 MB, 980 ms    | 206, gửi 1 MB, 27 ms                                  |
| Hỏi lại tệp 20 MB đã có (`If-None-Match`) | 200, gửi lại 20 MB, 175 ms | 304, 24 ms                                            |
| Upload 100 MB, tốc độ                     | 48 MB/s                    | 38 MB/s cùng cách đo; 77 MB/s đo riêng                |

Số "trước" về tốc độ đo trong lúc lấy mẫu bộ nhớ (mỗi lần gc cưỡng bức dừng loop khoảng 100 ms); số "sau" có cả hai: cùng
cách đo để so, và đo riêng không lấy mẫu. Upload chậm hơn chút ở cùng cách đo vì tệp được ghi hai lần (tệp tạm rồi
storage); vẫn nhanh hơn nhiều so với đường truyền internet thật, đổi lại bộ nhớ không còn tăng theo kích thước tệp.

**Nguyên nhân.** `parseBody()`/`formData()` đọc cả body vào bộ nhớ rồi mới tách multipart, mỗi tệp thành nhiều bản sao
(khoảng 8 lần kích thước); việc tách chạy đồng bộ nên chặn mọi request khác. Upload Excel còn không có giới hạn body:
101 MB bị đọc hết rồi mới báo quá cỡ. `bodyLimit` của Hono, với body không khai `Content-Length`, cũng gom cả body vào
bộ nhớ. Download không có Range, validator hay 304.

**Đã làm.**

- Upload: kiểm quyền trước (đính kèm: `update` và trạng thái sửa được; Excel: quyền `import` của loại, thêm ở route trước
  khi đọc body), rồi `receiveUpload` tách multipart theo luồng (`busboy` 1.6.0, dependency server) và ghi phần tệp ra
  tệp tạm ở thư mục tạm của hệ thống. `Content-Length` khai quá giới hạn cộng 64 KiB vỏ thì 413 ngay; body không khai độ
  dài bị cắt khi vượt; tệp đúng bằng giới hạn được nhận. Handler nhận `File` đọc từ đĩa (`fs.openAsBlob`), nên kiểm
  allowlist, chữ ký đầu tệp và `uploadOne` của File Repository vẫn như cũ. Quét macro VBA của tệp Office đọc theo từng
  khúc có phần gối, không giữ cả tệp. Tệp tạm luôn bị xoá trong `finally`; tên tệp đọc theo UTF-8.
- Download: `sendStoredFile` sau khi route đã kiểm quyền. `ETag` mạnh (đính kèm: id tệp, vì tệp đã lưu không bao giờ bị
  ghi đè; file Excel: băm key, độ dài, giờ sửa), `Last-Modified`, `Accept-Ranges`, `Content-Length`. `If-None-Match`
  hoặc `If-Modified-Since` khớp thì 304; một khoảng `Range` thì 206 qua đọc có khoảng của Drive, quá cuối thì 416,
  `If-Range` cũ hoặc nhiều khoảng thì trả cả tệp. Thân trả về là luồng kéo: chỉ đọc khúc tiếp khi socket nhận xong khúc
  trước.
- `Cache-Control: private, no-cache` thay `private, no-store`: trình duyệt được giữ bản sao nhưng mỗi lần dùng phải hỏi
  lại server, nên quyền bị thu hồi có hiệu lực ngay ở lần sau, còn bản sao còn đúng chỉ tốn một 304.
- `Content-Disposition` có tên ASCII dự phòng (bỏ dấu tiếng Việt) và tên UTF-8.
- Excel: `ExcelService.file()` trả key thay vì luồng đã mở; route lấy độ dài và giờ sửa qua `getMetaData` rồi dùng
  chung `sendStoredFile`. Quá giới hạn là 413 `FILE_TOO_LARGE` (domain `excel`, `metadata.maxMb`), trước là 400. File
  mẫu tạo trong bộ nhớ, có thêm `Content-Length`.
- Proxy gửi tệp thay Node (tuỳ chọn production): chỉ khi proxy báo nó làm được (`X-Sendfile-Type: X-Accel-Redirect` trên
  request) và app cho phép (`FILE_ACCEL_REDIRECT=1`), với tệp ở disk `fs`. App vẫn kiểm quyền như thường rồi trả 200 rỗng
  kèm `X-Accel-Redirect: /<disk>/<key>`; proxy tự đọc tệp và tự xử lý Range, ETag, 304. Cần cả hai phía nên cấu hình một
  phía không làm hỏng download. Cấu hình Caddy ở files.md; đã thử bằng một Caddy 2.11 riêng trên cổng tạm: 200 đúng byte,
  206, 304, header từ app giữ nguyên, header giả từ client bị ghi đè, khoảng 1 GB/s cho tệp 100 MB.
- Caddy đang chạy trên máy này (`/etc/caddy/sites/erpc.superbai.io.caddy`, chỉ đọc, không sửa) là `encode zstd gzip` và
  `reverse_proxy 127.0.0.1:13100`: chuyển body theo luồng, không giới hạn kích thước body, không gom response. `encode`
  chỉ nén kiểu văn bản và không nén câu trả lời 206.

**Không làm.**

- Không gộp tệp trùng nội dung theo hash: mỗi tệp đính kèm thuộc đúng một bản ghi, xoá và audit theo dòng; gộp sẽ cần đếm
  tham chiếu khi xoá.
- Không tạo thumbnail ở server: khối Tệp đính kèm xem trước ở trình duyệt.
- Không upload chia khúc hay resumable: giới hạn mặc định 20 MiB vừa một request. Nếu nâng giới hạn lên hàng trăm MB thì
  cần, vì request timeout của Node là 10 phút.
- Không mount route nội dung công khai của plugin File, không có URL tệp công khai: mọi tệp đều riêng tư.
- Không pnpm patch plugin File: app không mount route upload của plugin, mọi upload đi qua route của app.

**Chưa kiểm.** Offload chưa chạy với app thật sau Caddy (cần sửa Caddy và đặt storage ở chỗ user `caddy` đọc được;
storage hiện ở `/root/...`, quyền 700). Chưa đo qua internet thật. Upload vẫn ghi đĩa hai lần (tạm rồi storage) vì
`uploadOne` nhận `File`, không nhận đường dẫn.

## Gửi thông báo đẩy hàng loạt (2026-11-22)

Đo việc gửi web push khi một sự kiện phải tới 200, 1.000 và 5.000 thiết bị, rồi sửa chỗ nghẽn. Quy tắc ở
[.agents/rules/notifications.md](../../.agents/rules/notifications.md).

**Cách đo.** `tests/server/web-push-performance.test.ts` đi đúng đường của app: `ApprovalNotifier.deliver` gửi mỗi người
một notice (Hộp thư cộng mọi thiết bị đang bật, mỗi người hai thiết bị), plugin thông báo tạo một Delivery cho mỗi người
nhận và chạy từng Delivery bằng một job, kênh web push mã hoá (ECDH, AES-128-GCM, chữ ký VAPID) rồi POST. Dịch vụ push là
một server HTTPS giả chạy ở tiến trình con (`tests/server/push-fake-service.mjs`) với chứng chỉ sinh cho mỗi lần chạy;
subscription là khoá P-256 giả trên tên host push thật, agent https của test nối tên đó vào server giả, nên allow-list
endpoint và kiểm TLS của plugin vẫn chạy và không có gì ra ngoài máy. `PUSH_PERF_RTT_MS=40` giả lập dịch vụ ở xa: mỗi
request đợi một vòng, mỗi kết nối mới đợi thêm hai vòng (TCP, TLS 1.3). Bộ nhớ đo ở lượt thứ hai, gc cưỡng bức mỗi
250 ms. Postgres, jobs memory, máy dev dùng chung; số dao động khoảng 20% giữa các lần chạy.

| Trường hợp (Postgres)                         | Trước                           | Sau                           |
| --------------------------------------------- | ------------------------------- | ----------------------------- |
| 200 thiết bị, RTT 40 ms, xong hết             | 31,7 s                          | 4,4 s                         |
| 1.000 thiết bị, RTT 40 ms, xong hết           | 158 s                           | 19,9 s                        |
| 5.000 thiết bị, RTT 40 ms, xong hết           | khoảng 13 phút (ước, 6,3 lần/s) | 89 s                          |
| 1.000 thiết bị, RTT 40 ms, jobs Redis         |                                 | 21 s                          |
| 200 / 1.000 / 5.000 thiết bị, RTT 0, xong hết | 8,5 s / 45 s / 182 s            | 4,5 s / 17,8 s / 91 s         |
| Hộp thư của người cuối, 1.000 thiết bị RTT 40 | 158 s (đợi sau mọi lần đẩy)     | 19,8 s                        |
| Request song song tới dịch vụ push            | 1                               | tối đa 6 (giới hạn 8)         |
| Kết nối TLS mở, 5.000 thiết bị                | 5.000                           | 10–11                         |
| CPU của app, 5.000 thiết bị                   | 127 s                           | 100–102 s                     |
| Event loop bị chặn lâu nhất, 5.000 thiết bị   | 72 ms                           | 42 ms (RTT 0), 90 ms (RTT 40) |
| Bộ nhớ giữ thêm, 5.000 thiết bị               | 3,6 MB                          | dưới 1 MB                     |
| 429 có `Retry-After: 1`                       | hỏng sau 1 lần                  | 3 lần, cách nhau khoảng 1 s   |
| 503                                           | hỏng sau 1 lần                  | 3 lần, cách nhau 15 s         |
| 404 / 410                                     | xoá thiết bị                    | xoá thiết bị                  |

Thời gian người gọi đợi xếp hàng (approval chạy `deliver` trong `afterCommit`, request đợi nó): RTT 40, 500 người, trước
4,3 s, sau 7,9 s; 2.500 người sau 36 s. Ở RTT 0 việc xếp hàng chia CPU với các job đang gửi nên chậm hơn trước (2.500
người 38 s thành 91 s).

**Chỗ nghẽn.**

- Delivery chạy trên `jobs.default` với concurrency 1 mỗi tiến trình: cả app gửi từng cái một, mỗi lần đẩy đợi trọn vòng
  mạng tới dịch vụ push, và tin Hộp thư của người sau xếp sau mọi lần đẩy của người trước.
- Transport của plugin huỷ response ngay khi có status, làm đóng socket: mỗi thiết bị một kết nối TCP và TLS mới, thêm
  hai vòng mạng và một lần bắt tay TLS.
- `notification.retry` mặc định 1 lần: 429 và 5xx hỏng luôn; `Retry-After` bị bỏ qua.
- Mỗi Delivery khoảng 25 câu SQL và 3 transaction (claim, attempt, kết thúc, đọc lại trạng thái), khoảng 20 ms CPU trên
  Postgres, gần hết ở tầng query của `@nocobase/db` và knex. Mã hoá chỉ khoảng 1 ms mỗi thiết bị (0,3 ms là chữ ký VAPID).
  Ở RTT 0 đây là giới hạn: một tiến trình được khoảng 55 lần gửi mỗi giây, dù chạy song song bao nhiêu.
- SQLite (chỉ dùng khi dev): driver đồng bộ nên cả đợt xếp hàng chặn event loop (5,5 s cho 500 người) và chạy song song
  không nhanh hơn (1.000 thiết bị 46 s thành 41 s).

**Đã sửa.**

- `server/config/notification.ts`: `retry` 3 lần, cách 15 s; `retryAfterMs` của provider thay khoảng cách đó.
- Backend jobs riêng cho thông báo, concurrency 8, cùng adapter với `jobs.default` (Redis ở production), chọn bằng
  `notification.jobs`. Không nâng concurrency của backend chung vì nó cũng chạy xuất và nhập Excel, việc giữ nhiều bộ nhớ.
  8 vẫn nằm trong pool Postgres (10). Đây là cấu hình triển khai: `config.example.yml` có mẫu, `config.yml` của máy dev
  chưa đổi.
- Bản vá plugin web push (chuẩn bị trong thư mục patch đang mở, phiên chính commit): đọc rồi bỏ body của response để kết
  nối quay lại pool keep-alive, giới hạn 16 KiB; ký VAPID một lần cho mỗi origin dịch vụ push, dùng 12 giờ, ký lại khi còn
  1 giờ; `sendPushRequest` trả `{ status, retryAfterMs }` (`sendPush` giữ nguyên), service chuyển `retryAfterMs` cho 429
  và 5xx, trần 1 giờ; 404/410 vẫn xoá thiết bị, nay báo loại lỗi `recipient`.
- Đã thử xếp hàng nhiều notice cùng lúc trong `ApprovalNotifier.deliver` (4 cùng lúc): không nhanh hơn vì việc đó là CPU
  của chính tiến trình, nên bỏ.

**Chưa làm, đề xuất.** Việc xếp hàng cho hàng nghìn người nên chạy thành job riêng thay vì trong request của người duyệt
(sweep đã gửi lại notice chưa gửi, và key idempotency giữ mỗi notice chỉ có hiệu lực một lần). Phần 25 câu SQL mỗi Delivery
là của plugin thông báo và của tầng query; giảm nó cần sửa upstream (gom các lần đọc lại trạng thái, gửi theo lô), không vá
ở đây. Tách nhiều tiến trình với jobs Redis nhân thông lượng theo số tiến trình.

Kiểm thử: `tests/server/push-transport.test.ts` (dùng lại kết nối và chữ ký, `Retry-After`, kết quả cho 404/410/429/5xx;
cần bản vá), `tests/server/web-push-performance.test.ts` (chậm, chạy riêng dưới khoá; đầu file liệt kê biến môi trường).

## Mời người dùng (2026-11-21)

Trước đây quản trị viên chỉ mời được qua API của plugin Users. Giờ trang Cài đặt hệ thống › Người dùng có nút "Mời" và
trang con "Lời mời". Đã xem 11 mẫu (GitHub, Vercel, Linear, Slack, Notion, Atlassian, Stripe, GitLab, Figma,
DigitalOcean, Auth0/Supabase) và cách Frappe làm lời mời (danh sách riêng, bốn trạng thái, gửi lại và huỷ đều hỏi lại).

- **Chỗ đặt.** Đầu trang Người dùng có hai nút viền: "Lời mời" (kèm số lời mời chưa đóng) và "Mời"; nút chính vẫn là
  "Người dùng mới". Danh sách lời mời là trang con `settings/users/invitations` phủ lên danh sách người dùng, như hồ sơ,
  nên quay lại vẫn giữ bộ lọc. Không trộn lời mời vào bảng người dùng: bảng đó đếm và lọc tài khoản, lời mời chưa phải
  tài khoản.
- **Hộp thoại Mời.** Nhập nhiều email một lúc (mỗi dòng một địa chỉ hoặc ngăn bằng dấu phẩy, tối đa 50), vai trò ban
  đầu (chỉ khi có quyền gán vai trò; mặc định là vai trò mặc định của scope, vì nhận lời mời chỉ gán đúng các vai trò lưu
  trên lời mời), ngôn ngữ thư (mặc định ngôn ngữ đang dùng). Báo trước khi địa chỉ đã có lời mời đang chờ. Gửi xong,
  hộp thoại đổi sang kết quả từng địa chỉ: đã gửi thư, chưa gửi được (kèm link để chép), hoặc đã có tài khoản (link
  sang hồ sơ). Trên điện thoại là bottom sheet.
- **Trang Lời mời.** Bốn ô số lọc theo trạng thái: Đang chờ, Hết hạn, Đã nhận, Đã thu hồi; ô tìm theo email hoặc người
  mời. Cột: người được mời (kèm tài khoản đã tạo khi đã nhận), trạng thái, vai trò, email (đã gửi lúc nào, gửi không
  được, chỉ có link), thời hạn hoặc ngày đóng, người mời, ngày mời. Dưới `xl` là thẻ. Mỗi dòng có menu: Gửi lại, Tạo link
  mới (chỉ người đã gửi, theo luật của plugin), Thu hồi; lời mời đã nhận chỉ có "Mở hồ sơ". Cả ba thao tác đều hỏi lại
  và nói rõ link cũ ngừng hoạt động, hạn tính lại 7 ngày.
- **Màu trạng thái** lấy từ bảng màu ở [table.md](table.md) mục 4 theo nghĩa, không thêm màu mới: Đang chờ vàng (như
  Đang duyệt), Hết hạn cam (như Bị trả lại: cần làm lại), Đã nhận xanh lá (như Hoàn tất), Đã thu hồi đỏ (như Đã huỷ).
- **Quyền.** Nút Mời và trang Lời mời theo quyền `invite` của plugin Users (ô "Mời" trong ma trận quyền, mục Người
  dùng), không theo `create`: plugin kiểm `invite` ở mọi route lời mời, cộng `assign-role` khi lời mời có vai trò.
- **Server.** Plugin đã có đủ gửi, gửi lại, tạo link, thu hồi và trang nhận lời mời; app dùng nguyên. Chỉ thêm một route
  đọc `GET /api/erp/users/invitations` (`server/users/invitations.ts`), vì danh sách của plugin bỏ lời mời đã nhận và đã
  thu hồi. Route đọc bảng `userInvitations` của plugin, giữ lời mời đã đóng trong 90 ngày (tối đa 200), không bao giờ trả
  token hay link. Không ghi vào bảng đó.
- **Email** đi qua mailer `system` (Gmail SMTP) đã cấu hình; ghi chú cũ "chưa có mailer" trong
  `.agents/rules/users-permissions.md` đã sửa.
- Kiểm thử: `tests/server/user-invitations.test.ts`, `tests/client/user-invitations.test.tsx`.
- Đã thử trên app thật: mời ba địa chỉ thử `teamdev+invite-check-…@superbai.io` qua giao diện, thư đi thật (cột Email
  "Đã gửi"), vai trò Thành viên, ngôn ngữ tiếng Việt; thấy trong danh sách là "Đang chờ" rồi thu hồi cả ba, giờ là "Đã
  thu hồi". Ba dòng này tự rời danh sách sau 90 ngày; plugin không có thao tác xoá lời mời.

**Chưa kiểm.** Chưa nhận lời mời thật từ hộp thư (bấm link trong thư, đặt mật khẩu): phần đó là trang của plugin, đã có
test server cho "Đã nhận". Chưa thử tài khoản chỉ có quyền `invite` mà không có `assign-role` trên app thật (test trang
chưa phủ trường hợp này; server vẫn từ chối vai trò khi thiếu `assign-role`).

## Caddy tự gửi tệp (2026-11-22)

- Chủ dự án đồng ý cho proxy gửi tệp thay Node. Ổ `local` của app chuyển sang `/srv/erp2/files`, chỉ chứa tệp người dùng
  tải lên và tệp xuất; database, log và trạng thái việc nền vẫn ở `storage/` dưới `/root`, user `caddy` không đọc được.
- Bật bằng cả hai phía: `FILE_ACCEL_REDIRECT=1` trong `.env.local` và khối `handle_response` trong site Caddy
  (`.agents/rules/files.md`). Thiếu một phía thì Node vẫn tự gửi như trước.
- Lúc bật app chưa có tệp nào được lưu, nên không phải chuyển tệp cũ.
- Đo ngày 2026-11-22 trên máy này: hàm gửi tệp thật của app (`sendStoredFile`, ổ `local` ở `/srv/erp2/files`) sau một
  Caddy chạy bằng user `caddy` với đúng khối cấu hình của site. Một tệp 200 MB: Caddy gửi khoảng 1,1 GB/s, Node tự
  gửi khoảng 0,5 GB/s và tốn gần 1 giây CPU của tiến trình app. 200 lượt tải tệp 5 MB, 20 lượt cùng lúc: Caddy 0,9 s,
  Node 2,5 s và tốn 4,1 giây CPU; khi Caddy gửi, tiến trình app gần như không tốn CPU. Range (206) đúng ở cả hai.
  Chưa đo qua tên miền công khai vì app chưa có loại chứng từ nào có tệp; script đo ở
  `storage/ui-workflow/main-check/accel-bench/`.

## Vai trò tại đơn vị và các API mới của trang Vai trò (2026-11-23, phần server)

Phần server của [access-redesign.md](access-redesign.md). Không sửa plugin nào.

- **Vai trò biết mình là ai trong "Cùng đơn vị".** Bộ phân quyền chỉ đưa cho bộ tính phạm vi người xem, bảng, thao tác
  và `params` của lựa chọn. Vì vậy mỗi ô "Cùng đơn vị" giờ lưu dạng `{type:'recordAccess', key:'erp.unit', params:{role}}`.
  Mỗi vai trò mở rộng quyền riêng nên `params.role` cho biết đang tính cho vai trò nào. Vai trò lưu trước đó vẫn là khoá
  `erp.unit` trần, không giới hạn, cho tới khi lưu lại hoặc khi lần đầu ghi đơn vị cho nó (lúc đó app gắn lại tên vai
  trò vào quyền, trong cùng giao dịch). Sao chép vai trò thì gắn tên vai trò mới.
- **Bảng riêng `erpRoleUnitLimits`**, một dòng cho mỗi vai trò, người, đơn vị. Không ghi vào bảng gán của plugin. Dòng
  giữ `createdAt` của lượt gán trực tiếp; plugin thu hồi rồi gán lại (qua route của chính plugin) thì `createdAt` đổi, dòng
  cũ bị bỏ qua, người đó bắt đầu lại không giới hạn thay vì sống lại giới hạn cũ.
- **Cộng nguồn.** Còn nguồn không giới hạn của cùng vai trò (đơn vị họ thuộc, mọi trưởng, mọi phó, mọi người đã đăng
  nhập) thì không giới hạn. Loại chủ thể lạ không được tính là nguồn, để không bao giờ nới rộng. Đơn vị đã ghi tắt hết
  thì vai trò cho không chứng từ nào.
- **Đếm câu SQL.** Một yêu cầu đọc giới hạn của một người một lần; chỉ khi có giới hạn mới đọc thêm một lần các nguồn
  khác. Không bao giờ theo số vai trò. Cây tổ chức đọc qua snapshot đã nhớ theo yêu cầu. Code nằm ở
  `server/organization/role-units.ts` vì module chứng từ được phép phụ thuộc tổ chức, không được phụ thuộc phân quyền.
- **Vai trò bỏ qua kiểm quyền** (như `root`): chỉ quản trị hệ thống mới gán hay gỡ, trên mọi route đổi người giữ.
  Trước đây người có quyền gán vai trò gán được cả `root`, tức tự nâng quyền. Không cho ghi đơn vị trên vai trò này.
- **"Mọi người đã đăng nhập"** dùng `assign`/`revoke` công khai của plugin với chủ thể `authenticated`. Chỉ quản trị hệ
  thống bật hay tắt, không áp cho vai trò bỏ qua kiểm quyền, không bao giờ tự bật. Mỗi lần đổi ghi một dòng lịch sử
  trên vai trò.
- **Số người nhận** đếm người khác nhau, chỉ tài khoản đang bật, tách khỏi số lượt gán. Bảng "Ai thực sự nhận" mỗi
  người một dòng, các cách nhận theo thứ tự cố định: trực tiếp, đơn vị, trưởng, phó, mọi người.
- **Lịch sử quyền** dùng lại mã `permission.assign` và `permission.unassign` (client và bản dịch đã có), thêm
  `details.units` khi gán tại đơn vị và `details.units: {from, to}` khi chỉ đổi đơn vị. Đổi giống hệt thì không ghi.
- **Đơn vị đã ghi là đơn vị đang dùng**: xoá bị chặn với `HAS_ROLE_ASSIGNMENTS`. Xoá tài khoản hay xoá vai trò thì xoá
  các dòng của nó.
- **Đọc vai trò của một đơn vị** chỉ cần quyền xem Tổ chức; danh sách vai trò có thể gán chỉ trả khi có
  `user:*` assign-role. Hai route ghi cũ `PUT`/`DELETE /erp/permissions/units/:unitId/roles/:key` đã xoá cùng
  `changeUnitRole` sau khi client bỏ tab Vai trò của đơn vị; giờ trả 404. Gán vai trò cho đơn vị chỉ còn ở Vai trò ›
  Người nhận.
- **Người điều phối trong hồ sơ tổ chức của một người**: `GET /api/org/users/:userId` trả thêm `dispatcherOf`
  (`[{id, title}]`) cạnh `headOf`, `deputyOf`: các đơn vị người đó được thêm làm người điều phối (`orgUnitDispatchers`),
  chỉ đơn vị đang hiệu lực, đọc qua snapshot. Không gồm ghế trưởng, phó, vì hai trường kia đã có.
- **Bước nhận việc của một đơn vị**: `GET /api/work/units/:unitId/steps`, các bước đang bật có người nhận cố định là
  đơn vị đó. Bước chọn đơn vị theo luật không liệt kê được trước nên không có.
- **Không có xuất nhập Excel phân quyền** trong app, nên không có gì để thêm cột đơn vị. Khi làm tính năng đó thì thêm.

### Sửa sau rà soát độc lập (2026-11-23)

- **Thay người giữ vai trò không ghi lại dữ liệu cũ.** `PUT …/assignments` chỉ thay loại người giữ nào được gửi
  (`users`, `units`, `heads`, `deputies`); trường không gửi giữ nguyên. Thêm `revision` vào câu trả lời và
  `expectedRevision` tuỳ chọn, đổi rồi thì 409 `ASSIGNMENTS_CHANGED`. `revision` là băm của các dòng gán, không phải
  revision của plugin, để việc gán qua route của plugin cũng làm nó đổi. Người đang giữ vai trò tại đơn vị giữ nguyên
  đơn vị dù có được gửi lại hay không. Người bị gỡ rồi được gán lại thì bắt đầu ở mọi đơn vị, vì đơn vị đi cùng lượt
  gán đã bị thu hồi; tab cũ không còn gán lại được ai nữa vì nó không gửi `users` khi chỉ đổi trưởng, phó.
- **Email trong "Ai thực sự nhận"** chỉ trả và chỉ tìm theo khi người gọi có `user:*` read. Không có quyền đó thì ô tìm
  chỉ khớp tên, để không dò được email bằng cách tìm.
- **Chốt tài khoản quản trị hệ thống** của `assign-role` áp cho mọi route của trang Vai trò đổi người giữ hay đơn vị:
  chỉ quản trị hệ thống thêm, gỡ, đổi đơn vị của một quản trị hệ thống (`PROTECTED_ACCOUNT`).
- **Danh sách, hồ sơ và Kiểm tra một chứng từ cùng một luật**: giới hạn chỉ áp ở thao tác mà "Cùng đơn vị" có ghi tên
  vai trò, và là giới hạn của vai trò được ghi. Plugin còn hai đường lưu quyền (`POST`/`PATCH
/api/authorization/permissionSets`) không biết tên vai trò; quyền lưu qua đó không giới hạn ở cả ba chỗ.
- **Ghi đơn vị đồng thời**: mọi thay đổi người giữ, đơn vị của một vai trò khoá dòng vai trò của plugin trước rồi mới
  đọc, nên hai lần ghi cùng lúc chạy nối tiếp, không trùng khoá chính. Đã chạy test trên cả SQLite và Postgres.
- **Không báo xung đột giả cho nháp ma trận.** Lần ghi đơn vị đầu có thể phải gắn tên vai trò vào quyền, làm plugin tạo
  revision mới mà ma trận không đổi. Bảng `erpRoleRebinds` ghi revision bị thay; lưu ma trận từ đúng revision đó, khi
  sau đó không có gì khác đổi, vẫn được nhận.
- **Việc nền và giới hạn theo đơn vị**: không việc nền nào gọi phạm vi "Cùng đơn vị" theo từng người với số lần lớn.
  Xuất, nhập Excel chạy trong một vùng nhớ theo việc nên đọc giới hạn một lần mỗi việc. Thông báo nhắc tên trong bình
  luận kiểm từng người được nhắc ngay trong request, tốn 1–2 câu cho mỗi người được nhắc.

### Bỏ tab So sánh (2026-11-23)

- Ngày 2026-11-23 chủ dự án bỏ tab So sánh của trang Vai trò (không cần tính năng này); link cũ `?tab=compare` mở tab
  Vai trò. Endpoint `GET /api/erp/permissions/compare` và hàm `compare` của service cũng đã gỡ theo lệnh chủ dự án
  (gọi giờ trả 404).

### Làm lại giao diện trang Vai trò (2026-11-24)

- Ngày 2026-11-24 chủ dự án duyệt [roles-page-ui.md](roles-page-ui.md): khuôn danh sách và chi tiết dùng chung; tab
  Quyền có hai dạng Lưới và Tổng quan, cùng một giao diện cho xem và sửa (lần đầu Tổng quan, sau đó nhớ trên máy; điện
  thoại chỉ Tổng quan); Người nhận một bảng có Tại đơn vị trong hộp thêm; Lịch sử chung và Theo module ở chân danh sách
  vai trò; vai trò toàn quyền không có tab Quyền; Người dùng áp khuôn ngay sau, Tổ chức theo thiết kế riêng. Mô hình quyền
  không đổi. Kế hoạch chia ba phiên code và các endpoint cần thêm ở mục 9 của tài liệu đó.
