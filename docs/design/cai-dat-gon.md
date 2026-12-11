# Cài đặt gọn, dễ vận hành (chủ duyệt 2026-12-12)

Luật: **cài đặt chỉ chứa thứ thuộc cả công ty; việc làm nằm ở chỗ làm việc; thứ của riêng một người nằm ở menu góc phải.** Phần mềm tự báo chỗ hỏng thay vì bắt người dùng đi tìm.

Thay các điều cũ trái với tài liệu này: năm nhóm của cột Cài đặt hệ thống (2026-12-11), luật L9 của [quy-hoach-erp.md](quy-hoach-erp.md) cho riêng cột Cài đặt (các phân hệ vẫn giữ bảng bung).

Đường dẫn, tên route (id trang) và quyền trang giữ nguyên hết; đường dẫn cũ vẫn mở được. Không cấp quyền mới cho vai trò nào. Không xoá dữ liệu.

## 1. Cột Cài đặt hệ thống: 11 dòng, hiện phẳng, không bảng bung

| Khối | Dòng | Gồm các trang |
| --- | --- | --- |
| 1 | Công ty | `accountingCompany` + nhóm "Cách hiện số" (nội dung của Định dạng số) |
| 1 | Tổ chức, Người dùng, Vai trò | như hiện nay |
| 2 | Quy trình duyệt | như hiện nay |
| 2 | Đánh số chứng từ | như hiện nay |
| 2 | In ấn | dải tab: Mẫu in, Đầu thư, Điều khoản, Tiêu đề in, Thẻ dữ liệu, Nhật ký |
| 2 | Thông báo | như hiện nay |
| 2 | Nhật ký | dải tab: Hoạt động, Nhập và xuất Excel, Thời hạn lưu (Giới hạn Excel là hộp thoại của tab Nhập và xuất Excel, 2026-12-12) |
| 3 | AI | dải tab: Agent, Mô hình, Runner, Skill, Mức sử dụng |
| 3 | Tình trạng hệ thống | trang mới (mục 5); bảy màn kỹ thuật mở từ đây |

Một vạch giữa hai khối. Bánh răng trên thanh phân hệ bung ra đúng 11 dòng này, không tên nhóm. Ngăn kéo máy tính bảng, tấm trượt điện thoại và trang `/settings` cũng theo 11 dòng (trang `/settings` giữ ô tìm, xếp ba khối thẻ, và một dòng tóm tắt tình trạng hệ thống ở trên khi có chỗ cần xem).

Dòng sáng trong cột: mở trang nào thuộc dòng nào thì dòng đó sáng, kể cả bảy màn kỹ thuật (sáng Tình trạng hệ thống). Breadcrumb: Cài đặt hệ thống › In ấn › Đầu thư; Cài đặt hệ thống › Tình trạng hệ thống › Việc nền.

**Dải tab chung.** Khai ở một chỗ (`PAGE_TABS`: khoá, tên, danh sách tên route theo thứ tự); khung ứng dụng vẽ dải ở đầu vùng nội dung, trên tiêu đề trang, dùng `ScrollTabs` sẵn có. Chỉ hiện tab người xem được mở; còn một tab thì không hiện dải. Trang `SettingsModulePage` nằm trong dải chung thì không vẽ dải riêng nữa. Mỗi tab là một đường dẫn thật. Đổi tab dưới 100 ms, dải không nhấp nháy.

**Bỏ khỏi menu:** Ngôn ngữ in, Quốc gia (Ctrl+K vẫn tìm ra Quốc gia). Ô ngôn ngữ của khách hàng và nhà cung cấp chỉ còn Tiếng Việt, Tiếng Anh, Tiếng Trung: migration tắt 79 ngôn ngữ kia, bật ba ngôn ngữ này; ngôn ngữ mà bản ghi nào đang dùng thì không tắt.

**Luật chống phình**, có test: cột Cài đặt hệ thống tối đa 12 dòng; trang cài đặt mới không được khai vào dòng nào thì test đỏ với lời nhắc "thiết lập của phân hệ thuộc cột phân hệ".

## 2. Công ty

Trang riêng: tiêu đề "Công ty", biểu tượng toà nhà, không dải tab kế toán. Đi từ đâu (Cài đặt hay Ctrl+K) cũng ở Cài đặt hệ thống, breadcrumb Cài đặt hệ thống › Công ty. Kế toán không liệt kê Công ty nữa. Nhóm thứ tư "Cách hiện số" là các ô của `general/system`, lưu qua API của nó; người không có quyền đọc `general` thì không thấy nhóm này. `/settings/general/system` chuyển hướng về `/settings/accounting/company`. Người chỉ có quyền `general` mà không có quyền công ty vẫn phải mở được các ô đó (giữ trang cũ cho người ấy).

## 3. Kế toán

Thiết lập kế toán còn hai tab: **Tài khoản mặc định**, **Cách hạch toán** (tên mới của tab Thiết lập). Những thứ kia:

| Trang | Về đâu |
| --- | --- |
| Sơ đồ tài khoản (nạp) | Nút "Nạp bộ tài khoản" ở đầu trang Hệ thống tài khoản; trang nạp giữ đường dẫn, breadcrumb Kế toán › Hệ thống tài khoản › Nạp bộ tài khoản. Nút "Hệ thống tài khoản" ở trang thiết lập bỏ |
| Nguồn tỷ giá | Dải tab chung với danh mục Tỷ giá: Bảng tỷ giá, Lấy tự động. Dòng menu là Tỷ giá |
| Khoá sổ | Trang riêng trong Tổng hợp › Cuối kỳ: tiêu đề Khoá sổ, không dải tab thiết lập |
| Email báo cáo | Nhóm Báo cáo, dòng "Gửi báo cáo qua email", tiêu đề riêng |
| Hàng đợi duyệt phiếu | Bỏ khỏi menu và dải tab. Vẫn mở từ thông báo, từ phiếu đang chờ và Ctrl+K, tiêu đề riêng |

Không còn trang nào trong số này đứng dưới tiêu đề "Thiết lập kế toán".

## 4. Menu góc phải

Tên và email, rồi: Cài đặt cá nhân, Ngôn ngữ, Giao diện, vạch, Đăng xuất.

- **Thông báo trình duyệt** thành một mục trong Cài đặt cá nhân (`/me/...`); `/account/push-devices` vẫn mở được.
- **Việc của tôi** về Hộp thư: dải tab chung hai tab Hộp thư, Việc của tôi. Thông báo và liên kết tới `/todos` giữ nguyên.
- **Excel của tôi**: dòng cuối trong nút Excel của mọi bảng, "Các lần xuất, nhập của tôi"; và Ctrl+K.

## 5. Tình trạng hệ thống

`/settings/system-status`, quyền đọc như Việc nền. Trả lời một câu: mọi thứ có đang chạy không.

Đầu trang một câu: "Mọi thứ đang chạy tốt" hoặc "2 chỗ cần xem". Dưới là danh sách, chỗ hỏng lên trước; mỗi dòng: tên, trạng thái (Tốt / Cần xem / Hỏng), một câu nói bằng lời thường, và nút tới chỗ xử lý.

| Dòng | Tốt khi | Cần xem | Hỏng |
| --- | --- | --- | --- |
| Sao lưu | có bản trong 36 giờ | bản sao chưa chép ra máy khác | quá 36 giờ, hoặc lần gần nhất lỗi |
| Gửi email | đã cấu hình, 24 giờ qua không lỗi | chưa cấu hình, hoặc có thư lỗi | mọi thư 24 giờ qua đều lỗi (từ 3 thư) |
| Việc chạy nền | có tiến trình nhận việc, không việc hỏng | có việc hỏng trong 24 giờ | mất Redis hoặc không tiến trình nào nhận việc |
| Lưu tệp | ghi, đọc được | — | không kết nối được |
| AI | runner đang nối | chưa có runner | runner mất kết nối quá 10 phút |
| Dung lượng đĩa | trống trên 15% | 5 đến 15% | dưới 5% |

Dưới cùng là khối "Dành cho người kỹ thuật": bảy màn cũ (Xác thực, API key, Tác vụ định kỳ, Việc nền, Lưu trữ tệp, Cơ sở dữ liệu, Plugin), mỗi màn một dòng.

**Báo khi hỏng.** Việc nền 10 phút một lần chạy các phép kiểm. Một dòng chuyển sang Hỏng ở hai lần liền thì báo vào Hộp thư của quản trị viên hệ thống; khi hết hỏng báo một lần nữa. Không báo lặp. Loại thông báo mới nằm trong trang Thông báo. Đúng khi chạy nhiều tiến trình.

**Sao lưu** chạy ngoài ứng dụng (`scripts/deploy/backup.sh`, cron 02:30). Xong hoặc lỗi thì kịch bản ghi một dòng vào bảng của ứng dụng (giờ, kết quả, dung lượng, đã chép ra máy khác chưa). Kịch bản phải vẫn chạy được với bản ứng dụng cũ chưa có bảng này. Máy dev không có dòng nào thì hiện "Chưa theo dõi sao lưu" mức Cần xem.
