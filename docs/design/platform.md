# Nền tảng và vận hành

Trạng thái: đã làm (giai đoạn 2, 2026-11-21; chỗ đi khác ở [build-decisions.md](build-decisions.md)). Những quyết định kỹ thuật dùng chung cho mọi phân hệ, rút ra khi rà các plugin và gói đã
cài (2026-11-21).

## Máy chủ và cơ sở dữ liệu

- Chạy **một máy chủ**. Hàng việc nền, realtime, khoá và bộ nhớ đệm của bản hiện có chỉ chạy trong một tiến trình
  (`server/config/jobs.ts`, `queue.ts`, `caching.ts`). Muốn chạy nhiều máy chủ thì cần các plugin Redis bản thương mại;
  để sau.
- Bản chạy thật dùng **Postgres**. Hiện app dùng SQLite; khi chuyển phải đưa `@nocobase/db-postgres` vào `dependencies`.
- Mọi bảo đảm không trùng (số chứng từ, số còn lại) dựa vào giao dịch và ràng buộc của cơ sở dữ liệu, không dựa vào khoá
  trong bộ nhớ.

## Log kỹ thuật

- SDK Node của Logfire trong app gửi trace và số đo tới một bộ thu chạy cạnh app. Bộ thu này đọc thêm các file
  `storage/logs/`, rồi chuyển hết sang SigNoz tự cài.
- Hiện SigNoz chạy chung máy với app. Muốn chuyển SigNoz sang máy khác thì chỉ đổi địa chỉ ở bộ thu.
- Không gửi gì ra ngoài công ty. SigNoz cần tối thiểu 4 GB RAM. Chi tiết ở [logging.md](logging.md).

## HTTPS và thông báo trình duyệt

- Bản chạy thật phải có tên miền và HTTPS. Thiếu HTTPS thì thông báo trình duyệt không chạy. Địa chỉ dev hiện là HTTP.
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

- Cần thêm một thư viện đọc và ghi Excel phía server, đặt trong `dependencies`. Hiện chưa có.
- Nhập và xuất chạy nền, báo tiến độ bằng hàng việc nền sẵn có và khung `TaskProgress`.

## Tệp đính kèm

- Đường tải tệp của plugin File đang công khai. App phải tự chặn: chỉ người xem được chứng từ cha mới tải được tệp.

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
| Plugin File                      | tệp đính kèm, tệp nhập và xuất                                                                                         |
| UI Registry                      | `approval-ui` cho Tiến trình duyệt, `comment-thread` cho Bình luận                                                     |

## Đã chốt

- Một máy chủ, Postgres khi chạy thật; gỡ luật chia sẻ và quyền mặc định; chưa có In; tắt tự đăng ký; chỉ quản trị tạo
  API key (2026-11-21, theo đề xuất, chủ dự án không đổi).
- Thông báo việc duyệt qua Hộp thư, thông báo trình duyệt và email (2026-11-21).
