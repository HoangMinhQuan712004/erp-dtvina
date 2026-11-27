# Tài liệu thiết kế

Trạng thái chung: phần nền đã build xong (giai đoạn 0 tới 13 của [build-plan.md](build-plan.md), 2026-11-21). Ngày
2026-11-22 làm thêm theo lệnh chủ dự án: bốn plugin Redis, cài đặt thông báo, ngăn bên phải co giãn, lọc dạng chip, bỏ
hàng thẻ số ở trang thao tác (tóm tắt ở [decisions-summary.md](decisions-summary.md#làm-thêm-ngày-2026-11-22)). Chưa có
loại chứng từ thật nào. Quyết định khi build ở [build-decisions.md](build-decisions.md), bản tóm tắt cho chủ dự án ở
[decisions-summary.md](decisions-summary.md). Phần mới vẫn chỉ được làm khi chủ dự án nói "làm đi". Ví dụ trong
mọi tài liệu dùng tên chung (loại A, B, C, D; Vai trò 1, 2; nhóm N1; Phòng 1, Tổ 1). Chưa quyết có phân hệ, loại chứng
từ hay vai trò cụ thể nào.

## Các tài liệu

| Tài liệu                                             | Nói về                                                                                                                         |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| [platform.md](platform.md)                           | máy chủ, cơ sở dữ liệu, plugin gỡ ra, bảo mật, những phần có sẵn sẽ dùng                                                       |
| [architecture.md](architecture.md)                   | kiến trúc lúc chạy: thành phần, đường request, việc nền, cache, chỗ nghẽn                                                      |
| [performance-research.md](performance-research.md)   | ghi chú nghiên cứu hiệu năng có nguồn, đối chiếu với code (chưa phải quyết định)                                               |
| [perf-program.md](perf-program.md)                   | đợt thiết kế hiệu năng: quy mô giả định, nghiệm thu, thứ tự làm, việc cần quyết                                                |
| [organization.md](organization.md)                   | cây đơn vị, trưởng, phó, thành viên, cấp trên                                                                                  |
| [organization-ui.md](organization-ui.md)             | trang Tổ chức: cây, thành viên, tìm người, dữ liệu lớn (đề xuất 2026-11-24)                                                    |
| [permissions.md](permissions.md)                     | vai trò, thao tác chuẩn, quyền quản trị, giao diện Phân quyền, nhập và xuất Excel                                              |
| [access-redesign.md](access-redesign.md)             | làm lại Người dùng, Vai trò, Tổ chức; gán vai trò tại đơn vị (2026-11-23)                                                      |
| [roles-page-ui.md](roles-page-ui.md)                 | trang Vai trò, ma trận Lưới và Tổng quan, khuôn danh sách (chốt 2026-11-24)                                                    |
| [data-scope.md](data-scope.md)                       | phạm vi dữ liệu, chuỗi chứng từ, nhóm thông tin nhạy cảm, luật tự động                                                         |
| [process.md](process.md)                             | trạng thái, phần thực hiện, Huỷ, Đóng, Xoá, tiến độ, chuỗi chứng từ, tham số                                                   |
| [approval.md](approval.md)                           | luồng duyệt, cấp, nhóm, uỷ quyền, thao tác của người duyệt, Hộp thư                                                            |
| [assignment.md](assignment.md)                       | phân việc: việc lập tiếp, bốn cách nhận việc, hàng chờ                                                                         |
| [numbering.md](numbering.md)                         | đánh số chứng từ                                                                                                               |
| [audit.md](audit.md)                                 | nhật ký hệ thống                                                                                                               |
| [logging.md](logging.md)                             | log kỹ thuật: SDK Logfire, bộ thu cạnh app, SigNoz, cảnh báo                                                                   |
| [table.md](table.md)                                 | bảng danh sách, màu trạng thái                                                                                                 |
| [record-page.md](record-page.md)                     | khuôn trang chi tiết                                                                                                           |
| [record-side.md](record-side.md)                     | làm lại cột phụ của trang bản ghi: khối, tệp, bình luận, cuộn (đề xuất 2026-11-25)                                             |
| [drawer.md](drawer.md)                               | ngăn bên phải mở bản ghi, co giãn, phóng hết cỡ, áp cho các module (đã làm)                                                    |
| [dialogs.md](dialogs.md)                             | họ hộp thoại: kiểm kê, ba hướng, quy tắc chung, thẳng hàng (đề xuất 2026-11-24)                                                |
| [catalogs.md](catalogs.md)                           | 8 danh mục đầu tiên (mặt hàng, khách hàng, bảng giá...) trong phân hệ Bán hàng và Kho (build 2026-11-25)                       |
| [sidebar.md](sidebar.md)                             | thanh điều hướng hai tầng (đã làm)                                                                                             |
| [notification-settings.md](notification-settings.md) | cài đặt thông báo: bật, tắt kênh, sửa nội dung, gửi thử, lịch sử gửi (đã làm)                                                  |
| [redis-plugins.md](redis-plugins.md)                 | bốn plugin Redis của app: jobs, queue, realtime, concurrency (đã làm, dev đã bật)                                              |
| [visual-language.md](visual-language.md)             | ba lớp màu, bảng màu nhận diện, thành phần dùng chung cho mọi module                                                           |
| [decisions-summary.md](decisions-summary.md)         | tóm tắt các quyết định khi build phần nền, để chủ dự án đọc lại một lần                                                        |
| [accounting.md](accounting.md)                       | kế toán: tài khoản, sổ cái, sổ công nợ, đường ghi sổ, hoá đơn, thu chi, thuế, khoá sổ, báo cáo (thiết kế 2026-11-27, chưa làm) |
| [accounting-plan.md](accounting-plan.md)             | kế hoạch build kế toán giai đoạn 1, bảng trường ERPNext, nhật ký giao việc (đang làm)                                          |
| [quotation.md](quotation.md)                         | đã bỏ, không dùng                                                                                                              |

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
- Bốn việc chạy thử của logging đã xong ở giai đoạn 0 ([logging.md](logging.md#đã-thử-2026-11-21)).

## Còn mở, không chặn việc lên kế hoạch

- [assignment.md](assignment.md#còn-mở): giao thẳng khi người nhận nghỉ, tách theo số lượng, báo cáo khối lượng việc.
- [audit.md](audit.md#còn-mở): loại nào ghi lượt xem, thời hạn giữ từng nhóm.
- [logging.md](logging.md#còn-mở): hộp thư nhóm nhận cảnh báo.
