# Log kỹ thuật

Trạng thái: đã làm (giai đoạn 0 và 1, 2026-11-21; kết quả ở mục "Đã thử", quyết định ở
[build-decisions.md](build-decisions.md)). Cảnh báo SigNoz chưa nạp vào một SigNoz thật. Log kỹ thuật dùng để lập trình viên và người vận hành dò lỗi, xem app chạy có khoẻ
không. Muốn biết ai đã làm gì trong app thì xem nhật ký ([audit.md](audit.md)), không xem ở đây. Hai bên nối với nhau
qua mã yêu cầu (`requestId`).

## Cách làm: SDK Logfire gửi về SigNoz tự cài

- App cài **SDK Node của Logfire** (`@pydantic/logfire-node`, giấy phép MIT). Tắt hẳn việc gửi lên máy chủ của Logfire,
  không cần token Logfire.
- Dữ liệu chỉ gửi về **SigNoz**, cài trên máy của công ty. SigNoz lo việc xem, tìm, vẽ biểu đồ, cảnh báo và thời hạn
  giữ.
- Không có dữ liệu nào ra khỏi công ty.

```text
Máy chạy app                                            Máy chạy SigNoz (hiện tại: chính máy này)
┌───────────────────────────────────────────────┐       ┌──────────────────────┐
│ app + SDK ── trace, số đo ──► bộ thu cạnh app │──────►│ SigNoz               │
│ storage/logs/*.log ── đọc file ──► bộ thu     │  OTLP │ (xem, cảnh báo, giữ) │
└───────────────────────────────────────────────┘       └──────────────────────┘
```

| Loại dữ liệu                                                          | Đường đi                                                                           |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Trace (từng bước của một yêu cầu: route, truy vấn database, việc nền) | SDK tự đo, gửi qua `additionalSpanProcessors` với bộ xuất OTLP tới bộ thu cạnh app |
| Số đo (số yêu cầu, thời gian xử lý, bộ nhớ)                           | SDK đo, gửi qua `metrics.additionalReaders` tới bộ thu cạnh app                    |
| Log (các file trong `storage/logs/`)                                  | bộ thu cạnh app đọc thẳng các file JSON. App giữ nguyên bộ ghi log hiện có         |

SDK không gửi log sang chỗ khác được. Mình đã đọc mã nguồn bản 0.24.0: khi tắt gửi lên Logfire, phần xuất log của SDK
không làm gì cả, chỉ có trace và số đo là gắn thêm được nơi nhận. Vì vậy log đi đường riêng, qua bộ thu đọc file.

### Đổi máy SigNoz chỉ cần sửa một chỗ

- Trên máy chạy app luôn có một **bộ thu cạnh app** (OpenTelemetry Collector), dù SigNoz đặt ở đâu. Bộ thu này nhận
  trace và số đo từ SDK qua một cổng chỉ mở trên `localhost`, đọc các file log, rồi chuyển hết sang SigNoz.
- App luôn gửi tới bộ thu cạnh app, nên không bao giờ phải sửa cấu hình app khi đổi máy SigNoz.
- Địa chỉ SigNoz chỉ khai ở **một biến môi trường** của bộ thu, ví dụ `SIGNOZ_OTLP_ENDPOINT`:
  - hiện tại: SigNoz chạy cùng máy, biến trỏ tới SigNoz trên chính máy này;
  - sau này cài SigNoz sang máy khác: đổi biến sang địa chỉ máy đó rồi khởi động lại bộ thu, xong.
- Khi tách máy:
  - đường gửi giữa hai máy phải dùng TLS, kèm một khoá truy cập do SigNoz cấp. Khoá cũng khai bằng biến môi trường;
  - mở cổng nhận của SigNoz chỉ cho máy chạy app.
- Bộ thu giữ tạm dữ liệu trên đĩa khi SigNoz không với tới được, rồi gửi bù khi SigNoz lên lại. Dữ liệu chờ quá lâu thì
  bỏ, để không đầy đĩa.
- Bộ thu cạnh app nằm cùng file Docker Compose với app, nên cài app là có luôn bộ thu.
- SigNoz đi theo file cài riêng của nó. Chạy chung máy hay khác máy thì vẫn là hai file tách nhau.

### Nhãn nhận diện bản cài

Mỗi bản cài của app gắn nhãn vào **mọi** trace, số đo và dòng log. Một SigNoz có thể nhận dữ liệu từ nhiều bản cài, nên
nhìn nhãn là biết dữ liệu đến từ dự án nào, của khách hàng nào, trên máy chủ nào.

| Nhãn          | Ví dụ             | Lấy từ                                                                                                                    |
| ------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Khách hàng    | Công ty X         | biến môi trường `ERP_CUSTOMER` của bộ thu cạnh app                                                                        |
| Dự án         | ERP X giai đoạn 1 | biến môi trường `ERP_PROJECT`                                                                                             |
| Môi trường    | Thật, Thử nghiệm  | biến môi trường `ERP_ENVIRONMENT`                                                                                         |
| Máy chủ       | tên máy           | bộ thu tự đọc tên máy                                                                                                     |
| IP máy chủ    | 10.0.0.5          | biến môi trường `ERP_SERVER_IP`. Khai tay vì máy có thể có nhiều IP, và tự tìm IP công khai thì phải gọi ra dịch vụ ngoài |
| Phiên bản app | 1.4.2             | SDK tự lấy từ `package.json`                                                                                              |

- Nhãn chỉ khai ở bộ thu cạnh app. Bộ thu gắn nhãn vào cả dữ liệu từ SDK lẫn log đọc từ file, nên không phải khai lại
  trong app.
- Thiếu một trong các biến `ERP_CUSTOMER`, `ERP_PROJECT`, `ERP_ENVIRONMENT`, `ERP_SERVER_IP` thì bộ thu không khởi
  động, và báo rõ thiếu biến nào. Như vậy không có dữ liệu nào vào SigNoz mà không rõ nguồn.
- Trong SigNoz lọc được theo từng nhãn, ví dụ chỉ xem lỗi của một khách hàng.

## Hiện trạng (kiểm ngày 2026-11-21)

- **Bộ ghi log.** App dùng bộ ghi có sẵn của NocoBase (pino). Mỗi dòng log là một bản ghi JSON, nằm ở `storage/logs/`:
  - `request.*.log`: mỗi lời gọi API một dòng;
  - `app.*.log`: các dòng còn lại, chia theo nguồn.
- **Lượng log.** Ngày 2026-11-20 có khoảng 2.250 dòng.
- **Cấu hình hiện tại:** giữ 7 ngày, tối đa 500 MB, và bộ ghi tự che mật khẩu, token, cookie.
- **Thiếu sót:**
  - log request không ghi ai gọi;
  - lỗi trên trình duyệt bị mất;
  - chỉ đọc được log trên máy chủ;
  - chưa có trace;
  - chưa có cảnh báo.
- **Cảnh báo lặp lại ở mỗi lần khởi động:**
  - `BETTER_AUTH_URL` chưa đặt. Đây là lỗi cấu hình thật, phải đặt trên máy chủ thật.
  - Hàng việc nền và khoá chỉ chạy trong một tiến trình. Đây là điều đã biết, vì đã chọn chạy một máy chủ
    ([platform.md](platform.md)). Từ 2026-11-22 app dev chạy các phần này trên Redis
    ([redis-plugins.md](redis-plugins.md)).

## Những việc phải làm trong app

- **Ghi người gọi.** Log request và trace mang thêm mã người dùng hoặc mã API key, cùng mã phiên. Chỉ ghi mã, không ghi
  tên hay email.
- **Một mã cho cả ba nơi.** Mã trace của OpenTelemetry được dùng luôn làm `requestId`. Từ một mã đi được giữa log,
  trace và nhật ký.
- **Mã lỗi cho người dùng.** Khi server trả lỗi, thông báo trên màn hình hiện thêm "Mã lỗi: …" kèm nút sao chép. Quản
  trị dán mã này vào SigNoz là ra đúng yêu cầu bị lỗi.
- **Lỗi trên trình duyệt.**
  - Gửi về route `POST /api/clientErrors`. Route này có xác thực, giới hạn tần suất và kiểm kích thước.
  - Server ghi lỗi vào log nguồn `client`, kèm trang đang mở, phiên bản app và mã người dùng.
  - Cùng một lỗi trong một phiên chỉ gửi một lần.
- **Không ghi nội dung nghiệp vụ.** Không ghi giá trị trường, thân yêu cầu hay thân phản hồi vào log hoặc trace. Bộ che
  dữ liệu nhạy cảm của SDK được bật, cùng với danh sách che của bộ ghi log.
- **Khởi động SDK trước app.** NocoBase 3 dùng ESM, nên SDK phải nạp bằng `--import` trước khi server chạy, thì các phần
  đo tự động (http, database, pino) mới bắt được.

## SigNoz

- **Cài:** mã nguồn mở, giấy phép MIT, trừ thư mục `ee/` và `cmd/enterprise/` là bản trả phí. Dùng bản cộng đồng tự
  cài bằng Docker, không mất phí giấy phép. Lưu dữ liệu trong ClickHouse.
- **Máy:**
  - hiện tại chạy chung máy với app, sau này có thể chuyển sang máy riêng như mục "Đổi máy SigNoz chỉ cần sửa một chỗ";
  - SigNoz cần tối thiểu 4 GB RAM; chạy thật nên 8 GB RAM và 4 CPU, tính thêm vào phần app đang dùng;
  - máy dev hiện có 7 GB RAM nhưng chỉ còn khoảng 1 GB trống.
- **Đăng nhập:** SigNoz có tài khoản riêng. Chỉ người vận hành có tài khoản. App không có quyền "Log kỹ thuật" nào.
- **Yêu cầu chậm:**
  - một yêu cầu API chạy quá **1 giây** được ghi ở mức cảnh báo, để tra lại sau;
  - chỉ báo động khi **p95 quá 1 giây trong 10 phút liền**, tức là trong 10 phút có hơn 5% số yêu cầu chậm quá 1 giây.
    Một yêu cầu chậm lẻ tẻ thì không báo;
  - không tính các việc vốn dài: xuất và nhập Excel, tải tệp, kết nối realtime. Những việc này chạy nền hoặc giữ kết
    nối lâu.
- **Cảnh báo** đặt trong SigNoz:

  | Khi nào                                       | Mức          |
  | --------------------------------------------- | ------------ |
  | có lỗi mức `error` trong 5 phút               | Cảnh báo     |
  | hơn 5% yêu cầu trả lỗi 5xx trong 5 phút       | Nghiêm trọng |
  | p95 quá 1 giây trong 10 phút                  | Cảnh báo     |
  | SigNoz không nhận được dữ liệu từ app 10 phút | Nghiêm trọng |
  | đĩa của máy chạy SigNoz đầy quá 80%           | Cảnh báo     |
  - Cảnh báo gửi qua **email** tới một hộp thư nhóm của người vận hành, bằng SMTP của công ty.
  - Cảnh báo tính riêng cho từng bản cài (gom theo khách hàng, dự án, môi trường, máy chủ). Một khách hàng lỗi thì chỉ
    email về khách hàng đó, không lẫn với bản cài khác.
  - Mỗi cảnh báo gửi tối đa một lần mỗi giờ khi chưa được xử lý, và gửi thêm một email khi đã hết.
  - Chưa dùng kênh chat. Khi công ty có kênh chat chung thì thêm kênh đó trong SigNoz, không phải sửa app.

- **Nội dung email cảnh báo:**

  ```text
  Tiêu đề: [Nghiêm trọng] Công ty X / ERP X giai đoạn 1 / Thật: Hơn 5% yêu cầu bị lỗi

  Khách hàng    Công ty X
  Dự án         ERP X giai đoạn 1
  Môi trường    Thật
  Máy chủ       erp-x-01 (10.0.0.5)
  Phiên bản     1.4.2
  Cảnh báo      Hơn 5% yêu cầu bị lỗi máy chủ (5xx) trong 5 phút
  Giá trị       8,2% (ngưỡng 5%)
  Bắt đầu lúc   21/11/2026 14:05 (giờ Việt Nam)
  Ví dụ lỗi     3 mã yêu cầu gần nhất, bấm vào mở trace trong SigNoz
  Xem chi tiết  liên kết tới cảnh báo trong SigNoz, đã lọc sẵn theo bản cài này
  ```

  - Tiêu đề có sẵn khách hàng, dự án và môi trường, nên lọc được hộp thư theo khách hàng.
  - Email hết cảnh báo cũng có đủ các dòng trên, kèm thời điểm hết và tổng thời gian kéo dài.
  - Email không có nội dung nghiệp vụ, tên hay email người dùng, thân yêu cầu hay stack lỗi. Muốn xem chi tiết thì mở
    SigNoz.

- **Thời hạn giữ:** 7 ngày cho cả log, trace và số đo, đặt trong SigNoz. File trong `storage/logs/` cũng giữ 7 ngày như
  hiện nay.
- **SigNoz ngừng chạy:** app vẫn chạy bình thường. Bộ thu giữ tạm rồi gửi bù; không có yêu cầu nào của app bị chặn.

## Đã thử (2026-11-21)

Thử trên máy dev: app chạy trên Postgres 17, SDK gửi tới một bộ thu OpenTelemetry ghi ra file. Không bật SigNoz (chủ dự
án dặn). Mã thử ở `scripts/telemetry-spike/`.

1. **SDK 0.24.0 chạy được** với NocoBase 3 khi nạp bằng `node --import` trước server. Có span HTTP, span truy vấn
   Postgres nằm trong cùng trace của yêu cầu, số đo thời gian HTTP và database, số đo vòng lặp sự kiện và bộ nhớ của
   Node. Bộ che của SDK hoạt động. Ba chỗ phải chỉnh so với cấu hình mặc định:
   - Hono không được đo tự động, span chỉ tên là "GET". App tự đặt tên span và `http.route` theo mẫu route
     (`GET /api/users/:userId`, không phải đường dẫn thật có mã bản ghi).
   - Phần đo knex lặp lại từng truy vấn mà phần đo pg đã ghi, nên tắt knex. Tắt cả fs, dns, net cho đỡ nhiễu.
   - Các việc chạy nền hỏi database định kỳ (hàng thư gửi, lịch chạy) sinh ra rất nhiều trace rỗng. Phần đo pg chỉ ghi
     truy vấn nằm trong một yêu cầu (`requireParentSpan`).
   - SDK không xuất log (log của pino không đi qua SDK), đúng như thiết kế: log đi đường đọc file.
2. **Mã trace có trong log pino**, nhưng chỉ khi đăng ký thêm bộ nạp `import-in-the-middle`, vì pino được nạp bằng
   `import`. SDK không tự đăng ký bộ nạp này; file nạp của app đăng ký nó. NocoBase vốn sinh `requestId` riêng (UUID),
   nên app thay `requestId` bằng mã trace ngay đầu mỗi yêu cầu. Từ đó dòng log, header `x-request-id`, thân lỗi và
   "Mã lỗi" trên màn hình là một mã.
3. **Độ trễ thêm** (2.000 yêu cầu mỗi kiểu, có và không có SDK):

   | Yêu cầu                            | Không SDK: p50 / p95 / p99 | Có SDK: p50 / p95 / p99 | Yêu cầu/giây |
   | ---------------------------------- | -------------------------- | ----------------------- | ------------ |
   | `/api/healthz`, tuần tự            | 0,73 / 1,08 / 1,93 ms      | 0,95 / 1,37 / 2,81 ms   | 1.254 → 964  |
   | `/api/users` 20 dòng, tuần tự      | 11,2 / 14,9 / 17,8 ms      | 10,9 / 15,9 / 27,4 ms   | 86 → 86      |
   | `/api/users` 20 dòng, 10 đồng thời | 77,9 / 94,2 / 102,7 ms     | 71,7 / 99,9 / 121,1 ms  | 132 → 127    |

   Tóm lại: thêm khoảng 0,3 ms ở p95 cho yêu cầu rỗng, khoảng 1 ms ở p95 cho một danh sách đọc database khi chạy tuần tự,
   6 ms ở p95 khi 10 yêu cầu cùng lúc; p99 thêm 10 đến 20 ms; số yêu cầu mỗi giây của danh sách giảm khoảng 4%. p50 của
   danh sách dao động trong sai số đo. Mức này chấp nhận được.
   `OTEL_SDK_DISABLED=true` tắt hẳn SDK nếu cần.

   **Mặc định tắt (2026-12-03).** SDK chỉ khởi động khi có bộ thu được chỉ tên: đặt `OTEL_COLLECTOR_ENDPOINT`
   (ví dụ `http://127.0.0.1:4318`), hoặc `OTEL_SDK_DISABLED=false` để dùng địa chỉ mặc định đó. Không đặt biến nào thì
   `server/telemetry/instrument.ts` không nạp gì và không mở kết nối nào, nên máy dev (bộ thu vốn không chạy) và mọi
   môi trường Docker chạy y như chưa có telemetry; log ra tệp và console không đổi. `OTEL_SDK_DISABLED=true` luôn thắng.
   Máy nào đã chạy bộ thu cạnh app (PM2 trên VPS) phải đặt `OTEL_COLLECTOR_ENDPOINT` trong môi trường của tiến trình.
   Điều kiện nằm ở `server/telemetry/enabled.ts`, kiểm bởi `tests/project/telemetry-default-off.test.ts`.

4. **Mẫu email của SigNoz** (đọc mã nguồn SigNoz v0.151.0, chưa chạy SigNoz):
   - Đưa được nhãn vào tiêu đề và nội dung: tiêu đề đặt bằng header `Subject` của kênh email, nội dung bằng mẫu HTML;
     nhãn có dấu chấm đọc bằng `{{ index .CommonLabels "erp.customer" }}`.
   - Đổi được sang giờ Việt Nam (`tz "Asia/Ho_Chi_Minh"`), gửi email khi hết cảnh báo (`sendResolved`), nhắc lại mỗi
     giờ (`renotify`), gom theo bản cài (`groupBy` theo bốn nhãn).
   - SigNoz không tự điền giá trị và ngưỡng vào email; mỗi cảnh báo phải tự khai hai chú thích `value` và
     `threshold.value`.
   - **Không làm được:** liệt kê 3 mã yêu cầu ví dụ, và liên kết tới cảnh báo đã lọc sẵn theo bản cài. Thay bằng: liên
     kết "Mở các trace liên quan" SigNoz tự thêm (đã lọc theo nhãn của cảnh báo và khoảng thời gian), và liên kết tới
     cảnh báo trong SigNoz.
   - Cảnh báo và kênh email nạp vào SigNoz bằng API từ `ops/signoz/alerts.mjs`, không bấm tay.

**Đổi so với thiết kế ở trên:** email cảnh báo không có dòng "3 mã yêu cầu gần nhất"; dòng "Ví dụ lỗi" là liên kết mở các
trace liên quan, dòng "Xem chi tiết" mở cảnh báo trong SigNoz (chưa lọc theo bản cài). Cảnh báo "có lỗi mức error" đếm
bằng bộ thu: bộ thu đổi số dòng log lỗi thành số đo `erp.log.errors`, nên cả năm cảnh báo cùng kiểu và cùng nhãn.

## Đã chốt

- Dùng SDK Node của Logfire. Không gửi gì lên Logfire. Gửi về SigNoz tự cài (2026-11-21).
- SigNoz giữ log, trace và số đo 7 ngày (2026-11-21).
- Hiện tại SigNoz chạy chung máy với app. Thiết kế phải cho phép chuyển SigNoz sang máy khác chỉ bằng cách đổi địa chỉ
  ở bộ thu cạnh app (2026-11-21).
- Yêu cầu chậm và cảnh báo theo mục SigNoz: mốc 1 giây, báo khi p95 quá 1 giây trong 10 phút; năm loại cảnh báo; gửi
  email tới hộp thư nhóm vận hành qua SMTP của công ty (2026-11-21).
- Mỗi bản cài gắn nhãn khách hàng, dự án, môi trường, máy chủ, IP; email cảnh báo theo mẫu ở mục SigNoz (2026-11-21).

- Kết quả chạy thử và các chỗ chỉnh ở mục "Đã thử" (2026-11-21).

## Còn mở

- Địa chỉ hộp thư nhóm nhận cảnh báo. Khi có thì chạy `ALERT_EMAIL=… node ops/signoz/alerts.mjs`, không phải sửa code.
- Chưa nạp thử cảnh báo vào một SigNoz đang chạy. Lần đầu cài SigNoz thì chạy `alerts.mjs` và gửi thử một cảnh báo.
