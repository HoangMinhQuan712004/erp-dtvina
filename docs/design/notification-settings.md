# Cài đặt thông báo

Trạng thái: đã làm cả server và giao diện (2026-11-22, commit `554870d`, bổ sung ở `fb4fa04`): module Cài đặt hệ
thống › Thông báo với ba tab Loại thông báo, Kênh gửi, Lịch sử gửi. Chỗ cụ thể hơn hoặc khác bản thiết kế ở
[Đã làm](#đã-làm-2026-11-22).

Chủ dự án yêu cầu (2026-11-22): làm lại giao diện trang "Quản lý thông báo" vì không ưng; trang phải cấu hình được; có
cách gửi thử thông báo; bật, tắt được từng kênh Hộp thư (in-app), thông báo đẩy (web push) và email.

## Hiện trạng trước khi làm (2026-11-22)

- Trang ở Cài đặt hệ thống → Quản lý thông báo chỉ có một tab "Mẫu thông báo". Đó là block chỉ đọc của plugin
  notification: lưới thẻ theo danh mục, mỗi thẻ có tên, câu mô tả và các chip tên kênh tiếng Anh ("in-app",
  "web-push", "email"); bấm vào mở ngăn bên phải xem nội dung mẫu với dữ liệu giả. Plugin không có trình sửa mẫu, không
  có API bật, tắt và không có API gửi thử; đó là chủ ý của plugin: mẫu thuộc về code.
- Ứng dụng có 22 loại thông báo, nội dung dựng trong code của từng phần:

  | Nhóm           | Loại                                                                                                                  | Kênh hiện nay                                                                                                                      |
  | -------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
  | Tài khoản      | lời mời người dùng                                                                                                    | email                                                                                                                              |
  | Duyệt chứng từ | có việc duyệt mới, được thêm hoặc chuyển việc, được xin ý kiến, sắp quá hạn, bị trả lại, được duyệt, uỷ quyền bắt đầu | ba kênh; "được duyệt" chỉ Hộp thư                                                                                                  |
  | Phân việc      | vào hàng chờ, được giao, bị trả lại, bị lấy lại, bị huỷ, quá hạn nhận, quá hạn làm, chuyển lên cấp trên               | Hộp thư cho cả 8; thông báo đẩy cho 7 (trừ bị lấy lại); email cho 5 (được giao, bị trả lại, hai loại quá hạn, chuyển lên cấp trên) |
  | Trang chứng từ | được nhắc tên trong bình luận                                                                                         | Hộp thư và thông báo đẩy                                                                                                           |
  | Excel          | xuất xong, xuất lỗi, nhập xong, nhập lỗi, hoàn tác xong                                                               | Hộp thư                                                                                                                            |

  Kênh nào dùng cho loại nào đang viết cứng trong từng notifier (`server/approval/notify.ts`,
  `server/assignment/notify.ts`, `server/record-page/notify.ts`, `server/excel/notify.ts`, lời mời của plugin Users).

- Trang mẫu hiện nói sai một chỗ: "Chứng từ được duyệt" ghi "chỉ vào Hộp thư" nhưng liệt kê đủ ba kênh, vì danh sách
  kênh trên trang lấy từ cấu hình chung chứ không từ cái notifier thật sự gửi.
- Kênh gửi cấu hình trong `config.yml` và `.env.local` (máy chủ email, khoá web push). Giao diện không thấy kênh nào đang
  chạy, không có công tắc chung.
- Plugin notification đã lưu lịch sử gửi (Notification, Delivery, Attempt) và có API đọc `GET /api/notifications/logs`
  (quyền `page:notification.logs`), hàm `retryDelivery` cho lần gửi lỗi, và block giao diện `notification-logs-ui` trong
  UI Registry. Ứng dụng chưa dùng phần nào.

## Mục tiêu

1. Nhìn một màn hình biết: có những loại thông báo nào, mỗi loại đi qua kênh nào, kênh nào đang tắt hoặc chưa cấu hình.
2. Quản trị viên bật, tắt từng kênh cho từng loại, và tắt hẳn một kênh cho cả ứng dụng, không cần sửa code hay khởi
   động lại.
3. Gửi thử một loại thông báo tới chính mình, trên kênh mình chọn, thấy ngay kết quả từng kênh.
4. Xem lịch sử gửi: gửi cho ai, kênh nào, thành công hay lỗi, gửi lại lần lỗi.
5. Sửa câu chữ của từng loại thông báo trên giao diện, xem trước, gửi thử bản đang sửa, về mặc định khi cần.
6. Mặc định giữ nguyên hành vi hôm nay: chưa ai bật, tắt hay sửa gì thì gửi đúng như bây giờ.

Không làm trong đợt này (đề xuất, xem [Còn mở](#còn-mở)): sửa máy chủ email, khoá web push trên giao diện; mỗi người
tự chọn nhận gì.

## Bố cục

Module "Thông báo" trong Cài đặt hệ thống, nhóm Hệ thống, ba tab theo khuôn module có tab đã dùng ở các trang khác:

```text
Thông báo
[ Loại thông báo ]  [ Kênh gửi ]  [ Lịch sử gửi ]
```

### Tab "Loại thông báo" (mặc định)

Bảng ma trận: mỗi dòng một loại thông báo, ba cột kênh, mỗi ô một công tắc. Nhóm theo danh mục, mỗi nhóm có tiêu đề với
ô màu nhận diện của phần đó (Duyệt chứng từ, Phân việc, Excel… theo bảng màu module ở
[visual-language.md](visual-language.md)) và số "đang bật x/y".

```text
┌───────────────────────────────────────────────────────────────────────────────────────────────┐
│ [Tìm loại thông báo]  [Danh mục ▾]  [Chỉ loại có kênh tắt]                                     │
├──────────────────────────────────────────────┬────────────┬────────────────┬──────────────────┤
│ Loại thông báo                               │ ▣ Hộp thư  │ ◉ Thông báo đẩy │ ✉ Email          │
├──────────────────────────────────────────────┴────────────┴────────────────┴──────────────────┤
│ [■] Duyệt chứng từ                                                       đang bật 19/20      │
│   Có việc duyệt mới                          │   [ ON ]   │     [ ON ]     │     [ ON ]       │
│   Khi một cấp bắt đầu; gửi người duyệt       │            │                │                  │
│   Chứng từ được duyệt                        │   [ ON ]   │       —        │       —          │
│   ...                                                                                        │
│ [■] Tài khoản                                                                                │
│   Lời mời người dùng                         │     —      │       —        │  [ ON ] 🔒        │
└───────────────────────────────────────────────────────────────────────────────────────────────┘
```

- Dòng: tên loại (đậm vừa), một dòng phụ "khi nào, gửi ai" màu chữ phụ. Bấm vào tên mở ngăn chi tiết.
- Ô kênh:
  - công tắc khi loại đó dùng được kênh đó;
  - "—" khi loại đó không bao giờ đi qua kênh đó (code không dựng nội dung cho kênh này), có chú thích khi rê hoặc chạm;
  - công tắc khoá kèm biểu tượng ổ khoá khi kênh là bắt buộc (lời mời chỉ có email, tắt đi thì không mời được ai);
  - cả cột mờ, công tắc khoá, khi kênh đang tắt chung hoặc chưa cấu hình; tiêu đề cột có nhãn trạng thái màu
    (cam "Chưa cấu hình", xám "Đang tắt") và liên kết sang tab Kênh gửi.
- Bật, tắt lưu ngay, không có nút Lưu. Sau mỗi lần đổi hiện thông báo nhỏ "Đã tắt email cho 'Có việc duyệt mới'" kèm nút
  Hoàn tác trong vài giây. Mọi lần đổi ghi nhật ký hệ thống.
- Tắt kênh cuối cùng còn bật của một loại thì hỏi xác nhận: "Sau khi tắt, sẽ không ai nhận thông báo này". Riêng duyệt
  chứng từ và phân việc, câu xác nhận nói thêm: việc vẫn hiện trong "Việc cần làm" của Hộp thư, chỉ không có tin báo.
- Bộ lọc "Chỉ loại có kênh tắt" để rà nhanh những gì đã bị tắt.

Ngăn chi tiết (mở từ phải, có địa chỉ riêng như bây giờ):

- Đầu ngăn: tên, danh mục, khi nào gửi, gửi cho ai, ghi chú nghiệp vụ.
- Ba khối xem trước, mỗi kênh một khối, dựng giống hình thật để người xem hình dung đúng: thẻ tin trong Hộp thư, khung
  thông báo đẩy của điện thoại, khung email có tiêu đề và thân. Dữ liệu giả như hiện nay. Kênh tắt thì khối xem trước mờ
  và ghi "Đang tắt".
- Công tắc ba kênh lặp lại ở đây cho người đang xem một loại.
- Nút "Gửi thử cho tôi" (xem [Gửi thử](#gửi-thử)).
- "Chi tiết kỹ thuật" thu gọn: mã loại, phần gửi, biến dùng trong nội dung.

Điện thoại và máy tính bảng:

- Từ 768px: giữ bảng ma trận; cột tên co lại, câu "khi nào, gửi ai" xuống dòng.
- Dưới 768px: mỗi loại thành một thẻ: tên, câu phụ, rồi ba dòng "▣ Hộp thư [công tắc]" có nhãn kênh đi kèm công tắc
  (không để công tắc trơ không nhãn). Vùng chạm 44px. Ngăn chi tiết chiếm toàn màn hình.

### Tab "Kênh gửi"

Ba thẻ, mỗi kênh một thẻ:

| Thẻ           | Hiện gì                                                                                                          |
| ------------- | ---------------------------------------------------------------------------------------------------------------- |
| Hộp thư       | trạng thái; số loại đang dùng kênh này; công tắc chung                                                           |
| Thông báo đẩy | trạng thái (đã có khoá hay chưa); số thiết bị đã đăng ký nhận; số loại đang dùng; công tắc chung; gửi thử        |
| Email         | trạng thái (đã cấu hình máy chủ gửi hay chưa, loại SMTP hay dịch vụ); số loại đang dùng; công tắc chung; gửi thử |

- Không hiện mật khẩu, khoá, tên máy chủ, tài khoản đăng nhập hay địa chỉ người gửi. Chỉ "Đã cấu hình" hoặc "Chưa cấu
  hình", và nơi cấu hình (file cấu hình của máy chủ).
- Trạng thái màu tươi theo bảng màu trạng thái chung: xanh lá "Đang chạy", xám "Đang tắt", cam "Chưa cấu hình".
- Công tắc chung tắt kênh cho mọi loại mà không xoá lựa chọn từng loại; bật lại thì về đúng như trước. Tắt chung phải xác
  nhận.
- "Gửi thử kênh" gửi một tin ngắn cố định ("Đây là tin thử của kênh Email") tới chính mình, để biết kênh còn thông không,
  tách khỏi chuyện nội dung của loại nào.

### Tab "Lịch sử gửi"

Danh sách đọc `GET /api/notificationSettings/history` (lọc ở server, xem "Hợp đồng API"), chi tiết một tin đọc API log
của plugin; bảng là DataTable của ứng dụng chứ không phải block `notification-logs-ui`:

- Mỗi dòng một lần gửi: thời điểm, loại thông báo (tên đã dịch, không phải mã), kênh, trạng thái (đã gửi, đang gửi,
  thử lại, lỗi, không rõ) bằng nhãn màu tươi. Không hiện người nhận: plugin cố ý không trả người nhận ra API.
- Bấm vào xem từng lần thử, lỗi đã làm sạch (không có nội dung tin hay địa chỉ người nhận, như plugin đã che).
- Lần gửi lỗi có nút "Gửi lại" (`retryDelivery`). Trạng thái "không rõ" không có nút gửi lại, kèm câu giải thích: có thể
  người nhận đã nhận rồi.
- Lọc theo loại, kênh, trạng thái, khoảng thời gian; tin gửi thử có nhãn "Thử" và lọc riêng được.

## Nội dung

### Nội dung đang được dựng thế nào

- Mỗi loại có đúng hai câu: tiêu đề và nội dung, viết sẵn trong file ngôn ngữ của server (`server/locales/*.ts`) với chỗ
  điền dạng `{{number}}`. Ví dụ "Có việc duyệt mới": tiêu đề `Cần duyệt: {{type}} {{number}}`, nội dung
  `{{submitter}} gửi {{type}} {{number}} cho bạn duyệt.`
- Một hàm dựng cho mỗi phần (`renderNotice` của duyệt, tương tự ở phân việc, trang chứng từ, Excel), dùng chung cho lúc
  gửi thật và lúc xem trước. Cùng một tiêu đề và nội dung cho cả ba kênh: Hộp thư hiện cả hai; thông báo đẩy hiện tiêu
  đề và nội dung (điện thoại cắt bớt nếu dài); email lấy tiêu đề làm tiêu đề thư, nội dung làm thân thư dạng chữ thường
  rồi thêm đường dẫn mở chứng từ.
- Mọi người nhận cùng một ngôn ngữ: ngôn ngữ mặc định của ứng dụng (đang là tiếng Việt). Bản tiếng Anh, tiếng Trung
  trong file chỉ dùng khi đổi ngôn ngữ mặc định.
- Vài đoạn hệ thống tự ghép thêm: "(uỷ quyền từ {{from}})" khi việc duyệt đến qua uỷ quyền, "Hạn {{due}}." ở việc được
  giao có hạn, đường dẫn cuối email.
- Lời mời người dùng là email HTML của plugin Users, gộp mười ngôn ngữ trong một thư; không đi qua lớp này.

### Sửa trên giao diện

Trong ngăn chi tiết của một loại, khối "Nội dung":

- Mặc định hiện câu đang dùng, có nút "Sửa". Loại nào đã sửa có nhãn "Đã sửa" ở ngăn và ở dòng trong bảng ma trận, và lọc
  được "Chỉ loại đã sửa".
- Khi sửa: hai ô "Tiêu đề" (một dòng) và "Nội dung" (nhiều dòng). Dưới ô là danh sách biến của loại đó, mỗi biến một chip
  có tên dễ hiểu và giá trị mẫu, ví dụ "Số chứng từ (PTT-0142)"; bấm chip là chèn `{{number}}` vào chỗ con trỏ. Trong ô,
  biến hiện thành nhãn có màu để không ai sửa nhầm một nửa.
- Bên cạnh (dưới, trên điện thoại) là bản xem trước ba kênh cập nhật theo từng phím gõ với dữ liệu giả: thẻ Hộp thư,
  khung thông báo đẩy có đánh dấu chỗ điện thoại sẽ cắt, khung email có tiêu đề thư và đường dẫn tự thêm. Các đoạn hệ
  thống tự ghép hiện màu nhạt, ghi chú "tự thêm".
- "Gửi thử cho tôi" khi đang sửa gửi bản chưa lưu, để thử trước rồi mới lưu.
- "Lưu" và "Huỷ". Đóng ngăn khi còn thay đổi chưa lưu thì hỏi lại.
- "Về mặc định": hiện câu mặc định để so, xác nhận rồi xoá bản sửa.
- Dòng "Sửa lần cuối: tên người, lúc nào"; các lần sửa trước xem trong nhật ký hệ thống (câu cũ và câu mới).

Kiểm khi lưu:

- Chỉ dùng biến có trong danh sách của loại đó; gõ sai tên biến hoặc thiếu ngoặc thì báo ngay dưới ô, không cho lưu.
- Tiêu đề không trống, tối đa 120 ký tự; nội dung không trống, tối đa 1.000 ký tự. Tiêu đề quá khoảng 50 ký tự thì chỉ
  nhắc "điện thoại có thể cắt", vẫn cho lưu.
- Chữ thường, không HTML, không đường dẫn tự gõ: đường dẫn mở chứng từ do hệ thống thêm, để tin không dẫn ra ngoài.
- Thiếu biến số chứng từ hay loại chứng từ thì nhắc (người nhận khó biết tin nói về cái gì), vẫn cho lưu.

### Ở server

- Bảng `notification_templates_overrides`: mã loại, ngôn ngữ, tiêu đề, nội dung, ai sửa, lúc nào. Chỉ có dòng khi đã
  sửa; "về mặc định" là xoá dòng.
- Hàm dịch của các notifier hỏi bản sửa trước, không có thì lấy câu trong file ngôn ngữ như bây giờ. Thay biến bằng đúng
  cách đang dùng (không chạy code, không HTML). Nếu bản sửa lỗi vì lý do nào đó thì dùng câu mặc định và ghi log, không
  để mất tin.
- Bản sửa giữ trong bộ nhớ, làm mới qua realtime như công tắc kênh. Trang xem trước của plugin cũng đọc qua đây nên xem
  trước luôn đúng với cái sẽ gửi.
- Quyền: thao tác `update` của mục `notification.settings`. Mỗi lần lưu và về mặc định ghi nhật ký hệ thống.
- API: `GET /api/notificationSettings/scenarios/:scenarioId/content` (câu đang dùng, câu mặc định, danh sách biến),
  `PUT …/content` `{ title, body }`, `DELETE …/content`, và gửi thử nhận thêm `{ draft: { title, body } }`.

## Gửi thử

- Chỉ gửi cho chính người bấm: Hộp thư của họ, thiết bị đã đăng ký thông báo đẩy của họ, email trong tài khoản của họ.
  Không có ô nhập người nhận, để trang này không thành chỗ gửi tin cho người khác.
- Hộp thoại nhỏ: chọn kênh (mặc định các kênh đang bật của loại đó; kênh chưa cấu hình không chọn được; kênh mình không
  có đích, ví dụ chưa đăng ký thiết bị nào, ghi rõ "Bạn chưa bật thông báo đẩy trên thiết bị nào" và liên kết tới trang
  thiết bị của mình) rồi "Gửi".
- Nội dung: đúng hàm dựng nội dung thật của loại đó (gồm bản đã sửa, hoặc bản đang sửa chưa lưu) với dữ liệu giả của
  trang xem trước, tiêu đề có tiền tố "[Thử]".
  Liên kết trong tin dẫn về chính loại thông báo đó trên trang cài đặt, không dẫn tới chứng từ nào.
- Gửi thử được phép cả khi loại hoặc kênh đang tắt trong ma trận (để kiểm trước khi bật), nhưng không khi kênh chưa
  cấu hình.
- Kết quả hiện ngay trong hộp thoại, từng kênh một: "Đã gửi", "Lỗi: …" (lỗi đã làm sạch), "Đang gửi…" rồi tự cập nhật
  theo lịch sử gửi. Có liên kết "Xem trong lịch sử".
- Giới hạn: mỗi người tối đa 10 lần gửi thử mỗi 10 phút; vượt quá thì báo còn bao lâu. Mỗi lần gửi thử ghi nhật ký hệ
  thống.

## Quyền

- Tab Loại thông báo và Kênh gửi: một mục cài đặt mới `notification.settings` với thao tác `read` (xem), `update` (bật,
  tắt) và `test` (gửi thử). Quyền trang hiện có `notification.templates` gộp vào mục này; người đang có quyền trang
  cũ được chuyển sang `read` bằng migration để không ai mất quyền xem.
- Tab Lịch sử gửi: quyền có sẵn của plugin `page:notification.logs`; gửi lại cần `notification.settings/update`.
- Mặc định chỉ quản trị viên không giới hạn. Không cấp cho vai trò nào khác.
- Mọi API kiểm quyền ở server; ẩn nút trên giao diện chỉ là phụ.

## Cách làm ở server

- Mỗi notifier khai báo, cho từng loại: các kênh loại đó dựng được nội dung, kênh mặc định bật, kênh bắt buộc. Trang
  mẫu và ma trận đọc từ khai báo này, nên hết chuyện trang nói một đằng, gửi một nẻo.
- Bảng mới `notification_channel_settings`: phạm vi (`channel` cho công tắc chung, `scenario` cho từng loại), mã loại,
  kênh, bật hay tắt, ai đổi, lúc nào. Chỉ lưu những gì khác mặc định; xoá dòng là về mặc định. Migration riêng, có `down`.
- Một service `NotificationSwitchboard` trả lời "loại X, kênh Y có gửi không", đọc bảng trên, giữ trong bộ nhớ và làm
  mới qua realtime khi có người đổi (ứng dụng chạy nhiều tiến trình). Các notifier hỏi service này ngay trước khi dựng
  tin, tức lúc job của outbox gửi (perf-background.md, B1): tin còn nằm trong outbox lúc công tắc tắt thì không đi kênh
  đó; tin đã giao cho plugin Notification trước lúc tắt vẫn đi.
- API: xem [Hợp đồng API](#hợp-đồng-api).
- Gửi thử dùng `notificationService.send` với khoá idempotency riêng cho mỗi lần bấm, nguồn `erp2.notification-test`,
  để lần gửi thử nằm trong lịch sử như mọi lần gửi khác và lọc ra được.

## Hợp đồng API

Chốt 2026-11-22 khi bắt đầu làm; server và giao diện làm song song theo đúng mục này. Mọi route dưới
`/api/notificationSettings`, cần đăng nhập (401), lỗi theo body chuẩn với `domain: 'notificationSettings'`. Quyền là mục
cài đặt `notification.settings`: `read` cho mọi GET, `update` cho bật, tắt, sửa nội dung, gửi lại; `test` cho gửi thử
(403 `NOTIFICATION_SETTINGS_FORBIDDEN`). Mọi POST, PUT, DELETE cần header `Idempotency-Key` (400
`OPERATION_KEY_REQUIRED`); cùng khoá trả lại kết quả lần đầu với `Idempotency-Replayed: true`.

Kênh: `type ChannelKey = 'inbox' | 'push' | 'email'`. Chữ hiển thị (`Text`) là chuỗi hoặc `{ ns, key, defaultValue }`, như
danh mục mẫu của plugin; giao diện dịch bằng namespace đó.

```ts
interface ScenarioChannel {
  supported: boolean; // loại này dựng được tin cho kênh này
  required: boolean; // không cho tắt (lời mời: email)
  enabled: boolean; // công tắc của loại (mặc định hoặc đã đổi)
  overridden: boolean; // khác mặc định
  effective: boolean; // supported && enabled && kênh bật chung && kênh đã cấu hình
}
interface Scenario {
  id: string; // 'erp2.approval.assigned', 'users.invitation'
  group: 'account' | 'approval' | 'assignment' | 'record' | 'excel';
  category: Text;
  name: Text;
  trigger: Text;
  recipients: Text;
  channels: Record<ChannelKey, ScenarioChannel>;
  content: {
    editable: boolean;
    customized: boolean;
    updatedAt: string | null;
    updatedBy: { id: string; name: string } | null;
  };
}
interface Channel {
  channel: ChannelKey;
  configured: boolean; // có cấu hình kênh trên máy chủ
  enabled: boolean; // công tắc chung
  provider: 'in-app' | 'web-push' | 'smtp' | 'resend' | 'email' | null; // loại kênh, không phải tên máy chủ
  scenarios: { supported: number; effective: number };
  devices?: { mine: number; total: number }; // chỉ push: thiết bị đang bật
  myAddress?: boolean; // chỉ email: tài khoản của người hỏi có email
  updatedAt: string | null;
  updatedBy: { id: string; name: string } | null;
}
interface ScenarioContent {
  scenarioId: string;
  editable: boolean;
  locale: string; // ngôn ngữ tin được gửi, ví dụ 'vi-VN'
  title: string; // câu đang dùng (bản sửa hoặc mặc định), còn nguyên {{biến}}
  body: string;
  default: { title: string; body: string };
  customized: boolean;
  updatedAt: string | null;
  updatedBy: { id: string; name: string } | null;
  variables: { name: string; description: Text; sample: string }[];
  // Đoạn hệ thống tự thêm, chỉ để hiện màu nhạt, kèm các kênh có đoạn đó: "(uỷ quyền từ …)" và "Hạn …" nằm trong
  // nội dung nên đi mọi kênh của loại; đường link mở chứng từ chỉ có ở email.
  appended: { text: Text; channels: ChannelKey[] }[];
  limits: { title: 120; body: 1000; titleWarn: 50 };
  preview: { title: string; body: string }; // câu đang dùng với dữ liệu mẫu, kể cả đoạn tự thêm
}
interface TestResult {
  notificationId: string | null; // xem trạng thái ở GET /api/notifications/logs/{id} của plugin
  results: {
    channel: ChannelKey;
    status: 'queued' | 'skipped';
    reason?: 'NOT_CONFIGURED' | 'NOT_SUPPORTED' | 'NO_DEVICE' | 'NO_EMAIL';
  }[];
}
interface HistoryEntry {
  id: string; // mã lần gửi theo kênh (delivery), dùng cho Gửi lại
  notificationId: string; // chi tiết ở GET /api/notifications/logs/{id} của plugin
  sourceType: string; // mã loại, 'notificationTest' cho tin thử, tên phần ở dòng cũ
  sourceReferenceId: string | null; // tin thử: mã loại hoặc 'channel:<kênh>'
  channel: ChannelKey | null; // theo tên kênh đã cấu hình, không khớp thì theo loại kênh; null là kênh khác
  channelName: string;
  channelType: string;
  providerType: string;
  status:
    | 'pending'
    | 'preparing'
    | 'submitting'
    | 'retrying'
    | 'accepted'
    | 'failed'
    | 'unknown';
  attemptCount: number;
  nextRunAt: string | null;
  lastError: { message: string; code?: string; category?: string } | null; // bản làm sạch như API log của plugin
  createdAt: string;
  updatedAt: string;
}
```

| Route                                          | Vào                                                   | Ra                                                   | Lỗi riêng                                                                                                                    |
| ---------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `GET /scenarios`                               |                                                       | `{ data: Scenario[] }`                               |                                                                                                                              |
| `PUT /scenarios/:scenarioId/channels/:channel` | `{ enabled: boolean }`                                | `{ data: Scenario }`                                 | 404 `SCENARIO_NOT_FOUND`; 400 `CHANNEL_NOT_SUPPORTED`; 409 `CHANNEL_REQUIRED`                                                |
| `GET /channels`                                |                                                       | `{ data: Channel[] }`                                |                                                                                                                              |
| `PUT /channels/:channel`                       | `{ enabled: boolean }`                                | `{ data: Channel }`                                  |                                                                                                                              |
| `GET /scenarios/:scenarioId/content`           |                                                       | `{ data: ScenarioContent }`                          | 404 `SCENARIO_NOT_FOUND`                                                                                                     |
| `PUT /scenarios/:scenarioId/content`           | `{ title, body }`                                     | `{ data: ScenarioContent }`                          | 400 `CONTENT_NOT_EDITABLE`; 400 `INVALID_CONTENT` có `fieldViolations` (`title`/`body`: biến lạ, ngoặc hỏng, trống, quá dài) |
| `DELETE /scenarios/:scenarioId/content`        |                                                       | `{ data: ScenarioContent }`                          |                                                                                                                              |
| `POST /scenarios/:scenarioId/test`             | `{ channels: ChannelKey[], draft?: { title, body } }` | `{ data: TestResult }`                               | 429 `TEST_RATE_LIMITED`, `metadata.retryAfterSeconds`; 400 `INVALID_CONTENT` cho bản nháp                                    |
| `POST /channels/:channel/test`                 |                                                       | `{ data: TestResult }`                               | như trên                                                                                                                     |
| `POST /deliveries/:deliveryId/retry`           | `{ reason?: string }`                                 | `{ data: { deliveryId, status } }`                   | 404 `DELIVERY_NOT_FOUND`; 409 `DELIVERY_NOT_RETRYABLE`                                                                       |
| `GET /history`                                 | query, xem dưới                                       | `{ data: HistoryEntry[], meta: { nextPageToken? } }` | 403 `NOTIFICATION_HISTORY_FORBIDDEN`; 400 `INVALID_PAGE_TOKEN`                                                               |

`INVALID_CONTENT` (khi lưu và khi gửi thử bản nháp) còn có `metadata.unknownVariables: { title?: string[]; body?:
string[] }`: tên các biến lạ của từng ô, không kèm ngoặc, để giao diện tự dịch câu lỗi và nêu tên biến.

### Lịch sử gửi (`GET /history`)

Thêm 2026-11-22 vì API log của plugin không lọc được. Route đọc thẳng hai bảng của plugin, `notificationDispatches` và
`notificationDeliveries`, CHỈ ĐỌC (server/notification-settings/history.ts); Gửi lại vẫn qua `retryDelivery` của plugin.
Quyền giống API log của plugin: `page:notification.logs` `access`, thiếu thì 403 `NOTIFICATION_HISTORY_FORBIDDEN`; không
cần `notification.settings read`.

- Mỗi dòng là một lần gửi theo kênh, mới nhất trước, phân trang con trỏ theo `(createdAt, id)` của lần gửi. Lần gửi tạo
  cùng thời điểm với tin, nên thứ tự là thứ tự tin. Tin không có lần gửi nào thì không có dòng.
- Query: `sourceType` (nhiều mã loại, cách nhau dấu phẩy, tối đa 50), `channel` (`ChannelKey`: khớp tên kênh đã cấu hình
  qua `channelsOf`, hoặc loại kênh), `status` (trạng thái lần gửi), `tests=true` (chỉ tin thử; khi có cả `sourceType` thì
  lọc tin thử của các loại đó theo `sourceReferenceId`), `from` (từ, gồm), `to` (đến, không gồm), cả hai là ISO có múi
  giờ; `pageSize` mặc định 50, tối đa 100; `pageToken` lấy từ `meta.nextPageToken`. Các bộ lọc cộng dồn.
- Không bao giờ trả `recipientSnapshot`, `messageSnapshot`, lease, `providerIdempotency`, `idempotencyKey`, địa chỉ hay
  nội dung: các cột đó không được chọn trong câu truy vấn. `lastError` chỉ giữ `message`, `code`, `category` (loại lạ
  thành `unknown`), như `parseError` của plugin.
- Phụ thuộc khi nâng plugin: tên và cột của hai bảng trên.

Chi tiết một tin (ngăn bên phải) vẫn đọc API của plugin: `GET /api/notifications/logs/{logId}`, quyền
`page:notification.logs`. Mỗi dòng nhật ký có `sourceType`, `sourceReferenceId`, `idempotencyKey`, trạng thái và các lần gửi theo kênh, nhưng plugin cố ý không trả người nhận và nội dung. Từ nay tin thật của ứng dụng có `sourceType` là mã loại (`erp2.approval.assigned`…), nên giao diện hiện được tên loại; dòng cũ có `sourceType` là tên phần (`approval`, `assignment`…), hiện tên nhóm. Tin gửi thử có `sourceType: 'notificationTest'`, `sourceReferenceId` là mã loại hoặc `channel:<kênh>`.

Biến trong câu viết `{{tên}}`, tên chữ và số, không dấu cách. Giao diện tự thay biến bằng `sample` để xem trước bản nháp,
không gọi server mỗi phím gõ.

Đường dẫn trang: `/settings/notifications/types` (ngăn chi tiết `/settings/notifications/types/:scenarioId`),
`/settings/notifications/channels`, `/settings/notifications/history`. Địa chỉ cũ `/settings/notifications/templates`
và `…/templates/:templateId` chuyển sang địa chỉ mới. Hai tab đầu cần `settings notification.settings read`, tab lịch
sử cần `page:notification.logs access`.

## Đã làm (2026-11-22)

Code: server ở `server/notification-settings/` (`service.ts`, `content.ts`, `history.ts`), route
`server/routes/notification-settings.ts`, provider `server/providers/notification-settings.ts`, migration
`202611221300_create_notification_settings`; giao diện ở `client/pages/settings/notifications/`. Các notifier của duyệt,
phân việc, trang chứng từ và Excel đọc công tắc và nội dung đã sửa qua service này. Trang "Mẫu thông báo" cũ của plugin
không còn là tab: địa chỉ cũ `/settings/notifications/templates` và `…/templates/:templateId` chuyển sang ma trận hoặc
ngăn của loại cùng mã (`legacy.tsx`). Test: `tests/server/notification-settings*.test.ts`,
`tests/client/notification-settings.test.tsx`.

Khác hoặc cụ thể hơn bản thiết kế ở trên:

- Công tắc và nội dung đã sửa được đọc vào bộ nhớ, đọc lại sau 5 giây; tiến trình vừa đổi thì đọc lại ngay. Tiến trình
  khác theo kịp trong vòng 5 giây, không cần realtime. Bảng tên `notificationChannelSettings` và
  `notificationContentOverrides`; service là `NotificationSettingsService`.
- Không cần migration chuyển quyền trang cũ `notification.templates`: đã kiểm, chưa vai trò nào có quyền đó ngoài quản
  trị viên không giới hạn. Trang mẫu của plugin vẫn giữ quyền của nó.
- Kênh bắt buộc (email của lời mời) không theo công tắc chung: lời mời do plugin Users gửi qua mailer riêng.
- Giới hạn gửi thử tính theo từng tiến trình server.
- Gửi thử dùng khoá idempotency của plugin (`notificationTest:<người>:<khoá thao tác>`), nên bấm lại cùng khoá không gửi
  và không tính thêm lần.
- Biến của mỗi loại là các biến tin đó thật sự điền (ví dụ "uỷ quyền bắt đầu" có `from`, `start`, `end`). Ngoài các lỗi
  ở mục Nội dung, tiêu đề còn không được xuống dòng.

## Kiểm tra khi làm

- Route: chưa đăng nhập 401, thiếu quyền 403, đủ quyền 200 cho từng API; gửi thử không gửi được cho người khác.
- Migration: `up` và `down` trên cơ sở dữ liệu thật.
- Notifier: loại hoặc kênh tắt thì không gửi kênh đó, kênh khác vẫn gửi; tắt chung thắng công tắc từng loại; bật lại
  về như cũ; tiến trình khác nhận thay đổi.
- Trang: ma trận, xác nhận khi tắt kênh cuối, hoàn tác, gửi thử và kết quả từng kênh, lịch sử và gửi lại; kiểm ở 1440,
  1024, 768, 390 có cảm ứng.
- Nội dung: bản sửa dùng cho cả ba kênh và cho xem trước; biến sai bị từ chối; về mặc định trả câu cũ; bản sửa hỏng
  thì vẫn gửi bằng câu mặc định; tiến trình khác nhận bản sửa.
- Gửi thử thật trên site: Hộp thư, thông báo đẩy và email tới tài khoản quản trị.

## Tham khảo đã xem

| Nguồn                                                                                                                                    | Lấy gì                                                                        |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| [Shopify: sửa mẫu thông báo](https://help.shopify.com/en/manual/orders/notifications/edit-template)                                      | gửi thử chỉ tới tài khoản đang đăng nhập, dùng dữ liệu giả                    |
| [Knock: chạy thử workflow](https://docs.knock.app/send-notifications/testing-workflows)                                                  | thử một kênh hay cả loại; từ lần gửi trong lịch sử mở lại được                |
| [Novu: xem trước và thử trong trình sửa](https://novu.co/changelog/workflow-preview-and-testing-in-real-time-no-more-context-switching/) | xem trước và gửi thử ngay trong ngăn chi tiết, không phải đổi trang           |
| [Courier: xem trước bằng sự kiện thử](https://www.courier.com/docs/platform/content/notification-designer/how-to-preview-notification)   | xem trước theo từng kênh, mỗi kênh một khung riêng                            |
| [SuprSend: trung tâm tuỳ chọn thông báo](https://www.suprsend.com/post/notification-preference-center)                                   | ma trận loại × kênh hợp với 5–20 loại, 2–5 kênh; quá đó phải gom nhóm         |
| [shadcnblocks: bảng ma trận hai kênh](https://www.shadcnblocks.com/block/settings-notifications4)                                        | dạng bảng có nhãn cột kênh, công tắc thẳng hàng                               |
| [Linear: cài đặt thông báo](https://linear.app/docs/notifications)                                                                       | bật, tắt từng loại cho từng kênh; tách công tắc chung của kênh khỏi từng loại |

## Còn mở

- **Sửa máy chủ email, khoá web push trên giao diện.** Đề xuất giữ trong file cấu hình: đưa vào giao diện là lưu bí mật
  trong cơ sở dữ liệu và ai có quyền trang là đổi được nơi gửi thư của cả công ty.
- **Mỗi người tự chọn nhận gì** (ví dụ tắt email "có việc duyệt mới" cho riêng mình): chưa ai yêu cầu; cấu trúc bảng trên
  thêm phạm vi `user` được về sau.
