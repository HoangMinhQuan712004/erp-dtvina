# Tình trạng hệ thống, bản 2: xem bằng biểu đồ (bàn với chủ 2026-12-12)

Chủ muốn nhìn tình trạng hệ thống dưới dạng biểu đồ. Bản lưới 13 ô biểu đồ bị chê xấu. Bản được chọn: một khung, mỗi thứ một dòng, mọi dòng chung một trục thời gian. Thay cho phần "Trang" của [.agents/rules/system-status.md](../../.agents/rules/system-status.md); sáu phép kiểm, việc 10 phút và cảnh báo Hộp thư giữ nguyên trừ chỗ ghi dưới đây.

Trạng thái: **đã dựng 2026-12-12** (xem `.agents/rules/system-status.md`, mục "Bản 2"). Dòng "App mở được" và phần đọc Uptime Kuma bỏ theo chủ chốt 2026-12-12 (mục 4): còn tám dòng.

## 1. Bố cục

- Đầu trang: một câu kết luận ("Mọi thứ đang chạy tốt" hoặc "2 chỗ cần xem: dung lượng đĩa, sao lưu"), bên phải là bộ chọn khoảng thời gian 24 giờ, 7 ngày, 30 ngày, 90 ngày (mặc định 7 ngày, nhớ theo người xem).
- Dưới câu kết luận: mỗi chỗ đang Cần xem hoặc Hỏng có một dòng chữ ghi hỏng từ lúc nào, vì sao, nên làm gì, và nút tới chỗ xử lý. Không có chỗ nào thì không có dòng nào.
- Khung biểu đồ: hàng trục thời gian ở trên cùng, rồi 9 dòng chia ba nhóm. Mỗi dòng: bên trái tên, số hiện tại, trạng thái (chữ có màu: Tốt xanh lá, Cần xem cam, Hỏng đỏ); bên phải biểu đồ. Vạch dọc giữa hai cột và giữa các ngày.
- Rê chuột (máy tính) hoặc chạm giữ (máy tính bảng, điện thoại) lên một biểu đồ: một đường dọc chạy qua mọi dòng, mỗi dòng hiện số ở đúng thời điểm đó.
- Bấm một dòng: khung chi tiết bên phải, biểu đồ lớn hơn, ngưỡng, các lần Cần xem hoặc Hỏng trong khoảng đang chọn, và việc nên làm.
- Khối "Dành cho người kỹ thuật" đã bỏ (chủ chê, 2026-12-12). Thay bằng dải tab trang chung ở trên cùng (`client/lib/page-tabs.ts`, dải `system`): Tình trạng | Việc nền | Tác vụ định kỳ | Lưu trữ tệp | Xác thực | API key | Cơ sở dữ liệu | Plugin. Dải hiện trên cả tám màn, mỗi người chỉ thấy tab mình được mở; Cài đặt không thêm dòng nào.
- Ở 390: mỗi dòng thành hai tầng, tên, số và trạng thái ở trên, biểu đồ hết bề ngang ở dưới. Trục thời gian chỉ ghi ngày đầu và ngày cuối.

## 2. Chín dòng

| Nhóm         | Dòng            | Biểu đồ                                                                                     | Cần xem                                       | Hỏng                          | Nguồn                                  |
| ------------ | --------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------- | ----------------------------- | -------------------------------------- |
| Máy chủ      | Dung lượng đĩa  | đường % đã dùng, nét đứt ngưỡng 85%                                                         | trống 5 đến 15% (như cũ)                      | trống dưới 5%                 | đo trong app (như cũ)                  |
| Máy chủ      | RAM             | đường % đã dùng, nét đứt 85%                                                                | dùng trên 85% suốt 15 phút                    | dùng trên 95% suốt 15 phút    | `/proc/meminfo` (MemAvailable)         |
| Máy chủ      | CPU             | đường %                                                                                     | trung bình 1 giờ trên 80%                     | trung bình 1 giờ trên 95%     | `/proc/stat`                           |
| Máy chủ      | Dung lượng CSDL | đường MB                                                                                    | số kết nối dùng trên 80% mức tối đa           | không kết nối được            | `pg_database_size`, `pg_stat_activity` |
| Ứng dụng     | Lỗi máy chủ     | cột đỏ số yêu cầu lỗi (mã 5xx) mỗi khoảng                                                   | có lỗi trong 24 giờ                           | từ 10 lỗi trong 10 phút       | đếm trong app (mục 3)                  |
| Ứng dụng     | Việc nền lỗi    | cột đỏ số việc lỗi                                                                          | như phép `jobs` cũ                            | như phép `jobs` cũ            | như cũ                                 |
| Ứng dụng     | Sao lưu         | mỗi đêm một cột: cao theo dung lượng, đỏ nếu lỗi                                            | như phép `backup` cũ                          | như phép `backup` cũ          | như cũ                                 |
| Ứng dụng     | Email lỗi       | cột đỏ số thư gửi lỗi                                                                       | như phép `email` cũ                           | như phép `email` cũ           | như cũ                                 |

Hai phép cũ không có dòng biểu đồ: **Lưu tệp** và **AI (runner)**. Vẫn kiểm 10 phút một lần, vẫn tính vào câu kết luận và vẫn báo Hộp thư; khi không Tốt thì hiện ở danh sách chỗ cần xem trên đầu trang. Lượt dùng AI xem ở trang AI, tab Mức sử dụng.

## 3. Số liệu lưu lại

- Việc nền 5 phút một lần (lịch chạy một nơi trên hệ thống jobs sẵn có, đúng khi nhiều tiến trình) ghi một số đo cho mỗi dòng vào bảng mới `systemStatusSamples` (dòng, thời điểm, giá trị). Giữ bản 5 phút 7 ngày; sau đó gộp thành mỗi giờ một số, giữ 90 ngày. Cỡ bảng chỉ vài MB.
- Đếm lỗi máy chủ: một middleware đếm mọi phản hồi 5xx vào Redis theo từng phút (cộng dồn từ mọi tiến trình), việc 5 phút đọc rồi ghi vào bảng.
- Biểu đồ đọc qua một API mới `GET /api/systemStatus/series?range=7d`, cùng quyền đọc như trang hiện nay, trả sẵn số đã gộp theo khoảng nên mỗi dòng không quá 200 điểm.

## 4. Canh app từ bên ngoài: dịch vụ trên mạng, không nối vào app (chủ chốt 2026-12-12)

Chủ cần cách mở, cài cho khách được, và đơn giản nhất. Đã cân ba hướng: đường hầm SSH tới Uptime Kuma (không đem đi được), đọc trang trạng thái của Kuma qua tên miền con (khách nào cũng phải có trang công khai, phần đọc không phải API chính thức của Kuma), và Kuma chỉ để cảnh báo. Chủ chọn **dịch vụ canh trên mạng** (2026-12-12, "cách 2").

- **Không nối gì vào app.** Dòng "App mở được" và dải đỏ "lúc app không mở được" bỏ khỏi trang Tình trạng; phần đọc Kuma (`server/config/uptime-kuma.ts`, hai biến `UPTIME_KUMA_*`, nguồn Kuma trong `server/system-status/`) gỡ hết. Lý do: lúc app sập thì trang trong app cũng không mở được, đúng lúc cần nhất; ERPNext và Odoo cũng chỉ kiểm bên trong ở trang tình trạng của họ, canh từ ngoài là việc của bên vận hành.
- **Dịch vụ:** UptimeRobot, bản miễn phí (trang chính thức ghi dùng cho kinh doanh được; tới 50 địa chỉ, kiểm 5 phút một lần; có bài nói tài khoản mới chỉ 10, chưa kiểm). Better Stack (10 địa chỉ, 3 phút) là dự phòng. Tài khoản do chủ tạo bằng email của đội; không ai khác đăng ký thay.
- **Cài cho một khách:** thêm một địa chỉ theo dõi `https://<tên miền của khách>/main/api/healthz`, kiểu HTTP, báo về email của đội. Bên khách không cài gì.
- **Kuma trên máy thứ hai** không còn dùng cho việc này; khoá đọc `/metrics` đã tạo thì thu hồi.

**Giới hạn chủ đã chấp nhận:** khi cả app hoặc cả máy ERP sập thì không có thư nào báo; chỉ thấy dải đỏ khi mở lại trang. Cảnh báo Hộp thư chỉ chạy khi app còn sống.

## 5. Cảnh báo

Giữ cách cũ (Hộp thư của quản trị hệ thống, báo sau 2 lần Hỏng liên tiếp, báo lại khi hết). Thêm vào đó các dòng mới: RAM, CPU, Dung lượng CSDL (mất kết nối), Lỗi máy chủ.

## 6. Kiểm thử khi dựng

Mức từng dòng mới theo ngưỡng; API series 401/403/200 và số điểm tối đa; gộp 5 phút thành 1 giờ; đếm lỗi đúng khi hai tiến trình; migration up/down; trang ở 1440, 1024, 768, 390 có đường dọc chạy qua mọi dòng; trang không rung khi đổi khoảng thời gian (dưới 100 ms vì dữ liệu nhỏ).
