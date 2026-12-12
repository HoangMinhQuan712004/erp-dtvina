# Tình trạng hệ thống, bản 2: xem bằng biểu đồ (bàn với chủ 2026-12-12)

Chủ muốn nhìn tình trạng hệ thống dưới dạng biểu đồ. Bản lưới 13 ô biểu đồ bị chê xấu. Bản được chọn: một khung, mỗi thứ một dòng, mọi dòng chung một trục thời gian. Thay cho phần "Trang" của [.agents/rules/system-status.md](../../.agents/rules/system-status.md); sáu phép kiểm, việc 10 phút và cảnh báo Hộp thư giữ nguyên trừ chỗ ghi dưới đây.

Trạng thái: **đã dựng 2026-12-12** (xem `.agents/rules/system-status.md`, mục "Bản 2"). Phần đọc `/metrics` của Uptime Kuma đã làm xong nhưng chưa nối: máy ERP chưa có đường vào và chưa có khoá API, nên dòng "App mở được" đang hiện "Chưa nối" cho tới khi điền `UPTIME_KUMA_URL` và `UPTIME_KUMA_API_KEY`.

## 1. Bố cục

- Đầu trang: một câu kết luận ("Mọi thứ đang chạy tốt" hoặc "2 chỗ cần xem: dung lượng đĩa, sao lưu"), bên phải là bộ chọn khoảng thời gian 24 giờ, 7 ngày, 30 ngày, 90 ngày (mặc định 7 ngày, nhớ theo người xem).
- Dưới câu kết luận: mỗi chỗ đang Cần xem hoặc Hỏng có một dòng chữ ghi hỏng từ lúc nào, vì sao, nên làm gì, và nút tới chỗ xử lý. Không có chỗ nào thì không có dòng nào.
- Khung biểu đồ: hàng trục thời gian ở trên cùng, rồi 9 dòng chia ba nhóm. Mỗi dòng: bên trái tên, số hiện tại, trạng thái (chữ có màu: Tốt xanh lá, Cần xem cam, Hỏng đỏ); bên phải biểu đồ. Vạch dọc giữa hai cột và giữa các ngày.
- Rê chuột (máy tính) hoặc chạm giữ (máy tính bảng, điện thoại) lên một biểu đồ: một đường dọc chạy qua mọi dòng, mỗi dòng hiện số ở đúng thời điểm đó.
- Lúc app không mở được (theo Uptime Kuma) là một dải đỏ nhạt dọc qua mọi dòng.
- Bấm một dòng: khung chi tiết bên phải, biểu đồ lớn hơn, ngưỡng, các lần Cần xem hoặc Hỏng trong khoảng đang chọn, và việc nên làm.
- Khối "Dành cho người kỹ thuật" đã bỏ (chủ chê, 2026-12-12). Thay bằng dải tab trang chung ở trên cùng (`client/lib/page-tabs.ts`, dải `system`): Tình trạng | Việc nền | Tác vụ định kỳ | Lưu trữ tệp | Xác thực | API key | Cơ sở dữ liệu | Plugin. Dải hiện trên cả tám màn, mỗi người chỉ thấy tab mình được mở; Cài đặt không thêm dòng nào.
- Ở 390: mỗi dòng thành hai tầng, tên, số và trạng thái ở trên, biểu đồ hết bề ngang ở dưới. Trục thời gian chỉ ghi ngày đầu và ngày cuối.

## 2. Chín dòng

| Nhóm         | Dòng            | Biểu đồ                                                                                     | Cần xem                                       | Hỏng                          | Nguồn                                  |
| ------------ | --------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------- | ----------------------------- | -------------------------------------- |
| Từ bên ngoài | App mở được     | dải ô xanh/đỏ theo từng khoảng; số bên trái là % mở được, kèm thời gian phản hồi trung bình | phản hồi trung bình trên 2 giây trong 15 phút | Uptime Kuma báo không mở được | Uptime Kuma (mục 4)                    |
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

## 4. Uptime Kuma

Đã chạy trên máy chủ thứ hai (103.245.237.58), kiểm mỗi phút ba thứ: `/main/api/healthz` của staging, trang web staging, ping máy chủ ERP. **Không gửi email** (chủ bỏ ngày 12/12); nó chỉ cung cấp số liệu cho dòng "App mở được".

App lấy số liệu của Kuma qua `/metrics` (có khoá API của Kuma) 5 phút một lần, ghi vào cùng bảng. Để máy ERP gọi được, máy chủ thứ hai cần mở đường vào `/metrics`, chỉ cho địa chỉ IP của máy ERP: dùng tên miền con có HTTPS nếu chủ tạo (ví dụ `uptime.superbai.io`), không thì một cổng riêng chỉ mở cho IP đó. Khoá API lưu ở cấu hình triển khai, không nằm trong mã.

### 4b. Cách nối mở, bán cho khách được (chủ 2026-12-12, thay cách trên)

Chủ: "tôi cần giải pháp mở để sau này nếu bán còn đi setup cho khách hàng được". Đường hầm SSH riêng giữa hai máy của mình và `/metrics` không dùng: đường hầm không đem đi được, còn khoá `/metrics` mở toàn bộ monitor của một Kuma, nên một Kuma chung theo dõi nhiều khách thì khách này thấy cả khách kia.

**Cách mới: đọc trang trạng thái của Kuma.** Đây là tính năng sẵn có của Kuma (bản 2.5.12 đang chạy có `GET /api/status-page/heartbeat/<slug>`, trả từng nhịp kiểm của mỗi monitor: lên/xuống, giờ, thời gian phản hồi, cùng tỉ lệ chạy 24 giờ). Mỗi khách một trang trạng thái riêng, chỉ chứa monitor của khách đó. App chỉ cần hai giá trị: địa chỉ Kuma và tên trang (slug); không khoá, không mở cổng riêng, không danh sách IP. App đọc 5 phút một lần, ghi vào cùng bảng số liệu như các dòng khác.

**Ba kiểu triển khai, cùng một mã:**
- Kuma chung của mình (máy thứ hai, qua tên miền con có HTTPS): bán kèm dịch vụ giám sát.
- Kuma của khách, đặt trên máy khác máy chạy app.
- Không có Kuma: dòng "App mở được" ghi "Chưa nối", kèm liên kết tới hướng dẫn.

**Cài cho một khách (năm bước, làm trong giao diện Kuma, không cần vào máy):** tạo ba monitor (`/main/api/healthz`, trang web, ping máy chủ); tạo trang trạng thái với slug là mã khách cộng một đoạn ngẫu nhiên; thêm ba monitor vào trang; trong app, quản trị mở Tình trạng hệ thống, ô "Nối giám sát bên ngoài", dán địa chỉ và slug, bấm "Kiểm tra" để thấy các monitor tìm được rồi lưu. Biến môi trường `UPTIME_KUMA_URL` và `UPTIME_KUMA_STATUS_PAGE` vẫn đặt được khi triển khai; có biến thì ô trong app chỉ hiện, không sửa.

**Đánh đổi:** trang trạng thái của Kuma không có mật khẩu; ai biết slug thì xem được tên monitor và tỉ lệ chạy (không có dữ liệu nghiệp vụ). Slug có đoạn ngẫu nhiên để không đoán được.

**Cần chủ:** một tên miền con trỏ về máy thứ hai (ví dụ `giamsat.superbai.io`) và đồng ý thêm một site nginx có HTTPS trên máy đó, chỉ chuyển tới Kuma.

**Giới hạn chủ đã chấp nhận:** khi cả app hoặc cả máy ERP sập thì không có thư nào báo; chỉ thấy dải đỏ khi mở lại trang. Cảnh báo Hộp thư chỉ chạy khi app còn sống.

## 5. Cảnh báo

Giữ cách cũ (Hộp thư của quản trị hệ thống, báo sau 2 lần Hỏng liên tiếp, báo lại khi hết). Thêm vào đó các dòng mới: RAM, CPU, Dung lượng CSDL (mất kết nối), Lỗi máy chủ.

## 6. Kiểm thử khi dựng

Mức từng dòng mới theo ngưỡng; API series 401/403/200 và số điểm tối đa; gộp 5 phút thành 1 giờ; đếm lỗi đúng khi hai tiến trình; migration up/down; trang ở 1440, 1024, 768, 390 có đường dọc chạy qua mọi dòng; trang không rung khi đổi khoảng thời gian (dưới 100 ms vì dữ liệu nhỏ).
