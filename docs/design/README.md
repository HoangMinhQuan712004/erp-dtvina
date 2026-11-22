# Tài liệu thiết kế

Trạng thái chung: phần nền đã build xong (giai đoạn 0 tới 13 của [build-plan.md](build-plan.md), 2026-11-21); chưa có
loại chứng từ thật nào. Quyết định khi build ở [build-decisions.md](build-decisions.md), bản tóm tắt cho chủ dự án ở
[decisions-summary.md](decisions-summary.md). Phần mới vẫn chỉ được làm khi chủ dự án nói "làm đi". Ví dụ trong
mọi tài liệu dùng tên chung (loại A, B, C, D; Vai trò 1, 2; nhóm N1; Phòng 1, Tổ 1). Chưa quyết có phân hệ, loại chứng
từ hay vai trò cụ thể nào.

## Các tài liệu

| Tài liệu                                             | Nói về                                                                            |
| ---------------------------------------------------- | --------------------------------------------------------------------------------- |
| [platform.md](platform.md)                           | máy chủ, cơ sở dữ liệu, plugin gỡ ra, bảo mật, những phần có sẵn sẽ dùng          |
| [organization.md](organization.md)                   | cây đơn vị, trưởng, phó, thành viên, cấp trên                                     |
| [permissions.md](permissions.md)                     | vai trò, thao tác chuẩn, quyền quản trị, giao diện Phân quyền, nhập và xuất Excel |
| [data-scope.md](data-scope.md)                       | phạm vi dữ liệu, chuỗi chứng từ, nhóm thông tin nhạy cảm, luật tự động            |
| [process.md](process.md)                             | trạng thái, phần thực hiện, Huỷ, Đóng, Xoá, tiến độ, chuỗi chứng từ, tham số      |
| [approval.md](approval.md)                           | luồng duyệt, cấp, nhóm, uỷ quyền, thao tác của người duyệt, Hộp thư               |
| [assignment.md](assignment.md)                       | phân việc: việc lập tiếp, bốn cách nhận việc, hàng chờ                            |
| [numbering.md](numbering.md)                         | đánh số chứng từ                                                                  |
| [audit.md](audit.md)                                 | nhật ký hệ thống                                                                  |
| [logging.md](logging.md)                             | log kỹ thuật: SDK Logfire, bộ thu cạnh app, SigNoz, cảnh báo                      |
| [table.md](table.md)                                 | bảng danh sách, màu trạng thái                                                    |
| [record-page.md](record-page.md)                     | khuôn trang chi tiết                                                              |
| [drawer.md](drawer.md)                               | ngăn bên phải mở bản ghi, co giãn được, áp cho các module (đang bàn)              |
| [sidebar.md](sidebar.md)                             | thanh điều hướng hai tầng (đã làm)                                                |
| [notification-settings.md](notification-settings.md) | cài đặt thông báo: bật, tắt kênh, sửa nội dung, gửi thử, lịch sử gửi (chờ duyệt)  |
| [visual-language.md](visual-language.md)             | ba lớp màu, bảng màu nhận diện, thành phần dùng chung cho mọi module              |
| [decisions-summary.md](decisions-summary.md)         | tóm tắt các quyết định khi build phần nền, để chủ dự án đọc lại một lần           |
| [quotation.md](quotation.md)                         | đã bỏ, không dùng                                                                 |

## Phần nào cần phần nào

```text
platform ─┬─ audit (mọi phần sau ghi vào đây)
          ├─ logging
          └─ organization ── permissions + data-scope ── process + numbering ─┬─ approval
                                                                             └─ assignment
table, record-page: giao diện dùng chung, làm song song
```

- Audit nên có sớm, vì mọi phần sau đều ghi nhật ký.
- Hiện chưa cần loại chứng từ nào (chủ dự án, 2026-11-21). Process, approval và assignment được thử bằng chứng từ giả
  trong test; loại chứng từ thật chọn sau.
- Logging có bốn việc phải chạy thử trước khi chốt ([logging.md](logging.md#phải-thử-trước-khi-chốt)).

## Còn mở, không chặn việc lên kế hoạch

- [assignment.md](assignment.md#còn-mở): giao thẳng khi người nhận nghỉ, tách theo số lượng, báo cáo khối lượng việc.
- [audit.md](audit.md#còn-mở): loại nào ghi lượt xem, thời hạn giữ từng nhóm.
- [logging.md](logging.md#còn-mở): hộp thư nhóm nhận cảnh báo.
