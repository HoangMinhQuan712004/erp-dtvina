# Soát lại các màn Cài đặt do các phiên trước làm (2026-12-12)

Chủ: "tôi rất quan tâm đến ui/ux nên bạn đừng bị bias vào thông tin hiện tại mà mấy module nó có", rồi "mấy phiên trước làm rồi thì sao, soát lại đi". Áp nguyên tắc "Không bám vào cái đang có" ([lam-lai-5-module.md](lam-lai-5-module.md), Vòng 2) cho sáu màn Cài đặt hệ thống không nằm trong Vòng 2: Công ty, Tổ chức, Người dùng, Vai trò, Thông báo, Nhật ký. Sáu module Vòng 2 và nhóm cá nhân đang được các phiên Vòng 2 soát lại theo cùng nguyên tắc. Phần nghiệp vụ (Kế toán, Mua, Bán, Kho, Tài sản) ngoài phạm vi lần soát này.

Ảnh chụp dev ở 1536: `storage/ui-workflow/soat-phien-truoc/`. Dưới đây là chẩn đoán và hướng, không phải bố cục bắt buộc; người dựng vẫn tham khảo mẫu trên các trang thiết kế trước khi chọn.

## Công ty

Việc người dùng làm: nhập thông tin công ty một lần khi bắt đầu; sửa khi đổi địa chỉ hay logo; muốn biết nó hiện thế nào trên hoá đơn.

Đang bám dữ liệu: một biểu mẫu dài, mỗi trường một câu giải thích xám dưới nhãn ("In trên mọi chứng từ", "In trên bản in"…), ô nhập đứng tít bên phải cách nhãn nửa màn. Người dùng không thấy kết quả của việc mình nhập.

Hướng: bỏ các câu giải thích lặp; nhãn và ô gần nhau; bên cạnh là bản xem trước đầu trang in (logo, tên, mã số thuế, địa chỉ, liên hệ) cập nhật khi gõ. Trường trống hiện ngay chỗ trống trên bản xem trước.

## Tổ chức

Việc người dùng làm: tìm một đơn vị hay một người; thêm người vào đơn vị, đặt trưởng, phó; sửa cây đơn vị; xử lý người chưa có đơn vị.

Khá đúng việc: khối "Cần xử lý" đứng đầu. Còn bám dữ liệu: ba ô số to (Thành viên 3, Kiêm nhiệm 0, Bước gửi việc về 0) lặp lại con số đã có ở tiêu đề và tab; tên đơn vị dài gãy hai dòng trong cây hẹp.

Hướng: bỏ ba ô số (hoặc chỉ hiện khi khác 0 và có việc để làm); cây đủ rộng cho tên dài hoặc cắt có tooltip.

## Người dùng

Việc người dùng làm: tìm một người; mời người mới; đổi vai trò hay đơn vị; khoá tài khoản; xem ai chưa nhận lời mời.

Đang bám dữ liệu: cột "Trạng thái" toàn "Đang hoạt động" cùng một màu, chiếm một cột cho thông tin không có gì để làm; email lúc nằm cạnh tên, lúc xuống dòng, nên các hàng cao thấp lệch nhau; chip vai trò bị cắt ("Thử: chỉ xem báo…").

Hướng: chỉ nổi bật người có chuyện (bị khoá, chưa nhận lời mời, chưa có đơn vị, chưa có vai trò), người bình thường không mang chip trạng thái; email luôn cùng một chỗ; vai trò đọc được đủ tên hoặc gọn bằng số "+1" có tooltip.

## Vai trò

Việc người dùng làm: tạo vai trò cho một chức danh; xem vai trò này làm được gì, bằng lời thường; gán người; đổi quyền.

Đang bám dữ liệu: tab Quyền mở ra là cấu trúc quyền (chấm màu, "3/32", "⚠ 1", "+1", Lưới/Tổng quan, nút "Chú giải" để đọc được các ký hiệu). "Kế toán trưởng" mô tả là duyệt chứng từ kế toán, nhưng màn chỉ cho thấy Nhật ký, Đánh số, Excel: người dùng không biết đó là thiếu quyền hay màn hiện thiếu. Lần đầu mở trang trên dev, sau 3,5 giây vẫn chỉ có vòng quay của cả app (cần đo lại trên staging).

Hướng: đầu tab là vài câu "Người có vai trò này được: …" theo phân hệ, kèm chỗ thiếu so với mô tả; ký hiệu phải tự đọc được, không cần nút chú giải; lưới chi tiết là bước sau khi bấm "Sửa quyền".

## Thông báo

Việc người dùng làm: tắt bớt loại thông báo gây phiền; bật email cho loại quan trọng; xem một thông báo đã gửi chưa.

Khá đúng việc (ma trận loại × kênh, bật tắt ngay). Còn nặng chữ: mỗi dòng hai câu mô tả cộng "Gửi cho: …".

Hướng: một câu ngắn; "Gửi cho" thành chip người nhận; mô tả dài vào tooltip hay ngăn chi tiết.

## Nhật ký

Việc người dùng làm: ai đã đổi cái này; có gì bất thường (xoá, đổi quyền, đăng nhập lạ); xem lại việc của một người.

Đang bám dữ liệu: bảng mọi sự kiện, đầy dòng "Đăng nhập" của chính mình; cột "Kết quả" toàn "Thành công"; cột IP bị cắt ("127.0"); mỗi ô hai dòng nên dòng cao, ít dòng trên một màn.

Hướng: mặc định làm nổi các thay đổi (sửa, xoá, đổi quyền, đổi cài đặt), gộp đăng nhập thường; "Kết quả" chỉ hiện khi thất bại; mỗi dòng đọc như một câu "Super Admin xoá mẫu in Mẫu thử vòng 2, 14:25"; IP và thiết bị vào ngăn chi tiết.

## Làm tiếp

Sửa cùng tiêu chuẩn Vòng 2 (tham khảo shot cỡ thật, mục "Việc người dùng làm ở đây", đối chiếu quy tắc, giữ mọi tính năng). Giao khi một phiên Vòng 2 xong việc (tối đa ba phiên chạy cùng lúc).
