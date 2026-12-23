# Nền tảng và vận hành

Trạng thái: đã làm (giai đoạn 2, 2026-11-21; chỗ đi khác ở [build-decisions.md](build-decisions.md)); cập nhật
2026-11-23 theo code: Redis, HTTPS, Excel, tệp đính kèm. Những quyết định kỹ thuật dùng chung cho mọi phân hệ, rút ra
khi rà các plugin và gói đã cài (2026-11-21).

## Máy chủ và cơ sở dữ liệu

- Quyết định ban đầu (2026-11-21) là chạy **một máy chủ**, vì hàng việc nền, queue, realtime và khoá có sẵn chỉ chạy
  trong một tiến trình. Sau đó app tự viết bốn plugin Redis (`packages/app-plugin-{jobs,queue,realtime,concurrency}-redis`,
  thiết kế ở [redis-plugins.md](redis-plugins.md)) thay cho gói thương mại. App dev chạy cả bốn trên Redis từ
  2026-11-22 (`jobs`, `queue`, `realtime`, `concurrency` trong `config.yml` chọn `redis`), và phiên đăng nhập lưu trong
  database (`auth.session.storeSessionInDatabase`), nên đã chạy thử hai tiến trình server cùng lúc
  ([redis-plugins.md](redis-plugins.md#kiểm-thật-sau-khi-bật-2026-11-22)). Bản chạy thật vẫn khai một tiến trình
  (`ecosystem.config.js`); muốn chạy nhiều tiến trình thì xem mục đó.
- Phần vẫn tính theo từng tiến trình: bộ nhớ đệm (`server/config/caching.ts`, `memory`), cây tổ chức và các cache đọc
  lại theo thời gian, giới hạn số lần gọi.
- Bản chạy thật dùng **Postgres**; `@nocobase/db-postgres` đã nằm trong `dependencies`. Máy dev vẫn dùng SQLite
  (`storage/database.sqlite`), test Postgres chạy trên container riêng.
- Mọi bảo đảm không trùng (số chứng từ, số còn lại) dựa vào giao dịch và ràng buộc của cơ sở dữ liệu, không dựa vào khoá
  trong bộ nhớ.

## Log kỹ thuật

- SDK Node của Logfire trong app gửi trace và số đo tới một bộ thu chạy cạnh app. Bộ thu này đọc thêm các file
  `storage/logs/`, rồi chuyển hết sang SigNoz tự cài.
- Hiện SigNoz chạy chung máy với app. Muốn chuyển SigNoz sang máy khác thì chỉ đổi địa chỉ ở bộ thu.
- Không gửi gì ra ngoài công ty. SigNoz cần tối thiểu 4 GB RAM. Chi tiết ở [logging.md](logging.md).

## HTTPS và thông báo trình duyệt

- Bản chạy thật phải có tên miền và HTTPS. Thiếu HTTPS thì thông báo trình duyệt không chạy. App dev đã có HTTPS qua
  `https://erpc.superbai.io` (Caddy chuyển về `127.0.0.1:13100`; `app.publicOrigin` trong `config.yml`).
- Thêm file manifest để iPhone (iOS 16.4 trở lên) thêm app vào Màn hình chính và nhận thông báo.
- Email thông báo gửi qua SMTP của một hộp thư hệ thống, cấu hình trong `config.yml`.

## Plugin gỡ ra

- **Luật chia sẻ**: trái với quyết định không có chia sẻ. Gỡ khỏi `server/config/authorization.ts` và khỏi danh sách
  plugin, rồi gỡ gói bằng `pnpm nocobase package remove`.
- **Quyền mặc định**: mở rộng dữ liệu cho mọi người có quyền mà không hiện trên trang Vai trò. Gỡ như trên, và không
  đăng ký trang đi kèm.
- **Luật giới hạn**: giữ, chưa dùng.

## In

- Giai đoạn đầu không có In và Tải PDF. App hiện không có phần in; plugin in mẫu chỉ là hướng dẫn, chưa có công cụ dựng
  file. Khi làm thì bản in phải theo đúng quyền xem và nhóm thông tin của người in.

## Excel

- Thư viện Excel phía server là `exceljs`, trong `dependencies`.
- Nhập và xuất chạy nền, báo tiến độ bằng hàng việc nền sẵn có và khung `TaskProgress`. Đã làm ở giai đoạn 12
  ([.agents/rules/import-export.md](../../.agents/rules/import-export.md)).

## Tệp của bình luận và ảnh mặt hàng

- Đường tải tệp của plugin File công khai, nên app không dùng nó: tệp đi qua route riêng có kiểm quyền, chỉ
  người xem được chứng từ cha mới tải được ([.agents/rules/files.md](../../.agents/rules/files.md)). Tệp nằm ở ổ
  `local` `/srv/erp2/files`; Caddy gửi tệp thay Node khi bật `FILE_ACCEL_REDIRECT=1` (đã bật 2026-11-22).

## Bảo mật

- Tắt tự đăng ký tài khoản (`server/config/auth.ts`); quản trị tạo tài khoản.
- Chỉ quản trị mới được tạo API key. Chặn việc dùng API key để đổi lấy phiên đăng nhập.
- Mọi đường ghi quyền, tổ chức, người dùng đi qua route của app để có nhật ký ([audit.md](audit.md)).

## Có sẵn, sẽ dùng

| Thứ có sẵn                       | Dùng cho                                                                                                               |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Bộ máy vòng đời                  | trạng thái, chọn người duyệt, tham số có phiên bản                                                                     |
| Hộp thư và thanh Duyệt / Từ chối | việc duyệt                                                                                                             |
| Thông báo trình duyệt, email     | báo việc duyệt, việc được giao, nhắc hạn                                                                               |
| Realtime                         | trang tự cập nhật, số việc chờ                                                                                         |
| Hàng việc nền, `TaskProgress`    | nhập, xuất Excel                                                                                                       |
| Lịch chạy                        | quét hạn duyệt, hạn chia và hạn làm của việc, các tham số thời hạn quy trình khai báo, xoá nhật ký quá hạn, dọn tệp cũ |
| Plugin File                      | tệp bình luận, ảnh, tệp Excel                                                                                          |
| UI Registry                      | `approval-ui` cho Tiến trình duyệt, `comment-thread` cho Bình luận                                                     |

Lúc build có ba chỗ đi khác bảng trên:

- Bộ máy vòng đời giữ trạng thái và luồng chuyển; tham số có phiên bản nằm ở bảng riêng `processParameterVersions`, còn
  hợp và giao người duyệt do app tự viết ([process.md](process.md), [approval.md](approval.md)).
- Tiến trình duyệt và Bình luận là component của app (`client/components/approval/`,
  `client/components/record-page/record-comments.tsx`), không lấy từ UI Registry.
- Các lần quét định kỳ (hạn duyệt, hạn việc, nhật ký quá hạn, `auditOutbox`) chạy bằng lịch của `@nocobase/jobs`, trên
  Redis khi backend jobs là `redis`.

## Đã chốt

- Một máy chủ, Postgres khi chạy thật; gỡ luật chia sẻ và quyền mặc định; chưa có In; tắt tự đăng ký; chỉ quản trị tạo
  API key (2026-11-21, theo đề xuất, chủ dự án không đổi). "Một máy chủ" sau đó được nới bằng plugin Redis của app,
  xem mục Máy chủ và cơ sở dữ liệu.
- Thông báo việc duyệt qua Hộp thư, thông báo trình duyệt và email (2026-11-21).
