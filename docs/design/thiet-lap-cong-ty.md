# Tách trang Công ty và sửa sáu lỗi (chủ duyệt 2026-12-11)

Trang Công ty hiện nhồi 12 nhóm, phần lớn là tài khoản kế toán. Tách như sau.

| Trang | Nội dung |
| --- | --- |
| Cài đặt hệ thống › Công ty | Thông tin chung (tên, mã số thuế, địa chỉ, quốc gia, đồng tiền), Liên hệ (điện thoại, email, website), Bản in (logo, đầu thư chứng từ, đầu thư báo cáo) |
| Kế toán › Thiết lập › Tài khoản mặc định (trang mới) | Mọi ô chọn tài khoản và trung tâm chi phí mặc định |
| Kế toán › Thiết lập kế toán | Hạn mức công nợ, điều khoản thanh toán, người duyệt vượt ngân sách, đối trừ, đánh giá lại tỷ giá, sổ tài chính |
| Thiết lập bán hàng, mua hàng | Điều khoản bán, điều khoản mua mặc định |

## 1. Công ty

- Ba nhóm, khoảng một màn hình: không có cột mục lục bên trái, không có dòng cuối trang nêu tên tab khác.
- Cột mới `companies.address` (migration mới). Migration chép địa chỉ, điện thoại, email từ `printSettings` (id `main`) sang công ty khi ô của công ty đang trống. Bản in đọc mọi thứ từ công ty; bỏ tab "Thiết lập" của Mẫu in cùng các đường API của nó; bảng `printSettings` để nguyên, không xoá.
- Logo phải dùng thật: in ở đầu báo cáo kế toán (Excel, PDF) khi đầu thư của báo cáo không có ảnh. Kiểm bộ in Word có đặt được ảnh không; không thì thôi, ghi rõ trong rules.
- Bỏ khỏi màn hình (cột giữ nguyên): ngày thành lập, số đăng ký, mô tả, đồng tiền báo cáo.

## 2. Tài khoản mặc định (trang mới)

- `/settings/accounting/default-accounts`, route `accountingDefaultAccounts`, cùng module, cùng quyền, cùng API `accounting/company`. Đứng ngay sau Công ty trong nhóm tab và trong module-map; có trong Ctrl+K.
- Nhóm: Công nợ; Doanh thu và chi phí; Tiền; Làm tròn; Ngoại tệ; Thuế hàng nhập khẩu; Phân bổ nhiều kỳ; Tài sản cố định.
- Gợi ý dưới ô nói bằng lời nghiệp vụ ô đó dùng lúc nào ("Hoá đơn bán ghi nợ khách vào tài khoản này"). Bỏ hết câu kỹ thuật kiểu "Tài khoản chi tiết loại Phải thu, gốc Tài sản". Không nêu số tài khoản chỉ có ở một chế độ (TT133 không có 627, 641).
- Ô xoá nợ: "Phần tiền lẻ còn thiếu khi thu, trả. Nợ khó đòi thì lập dự phòng rồi xoá bằng bút toán." Không dùng lời "nợ không đòi được".

## 3. Thiết lập kế toán

Các ô của công ty chuyển sang đây lưu qua `accounting/company`; ô cũ lưu qua API cũ. Một nút Lưu: chỉ gọi API nào có ô đổi; ô nào lưu xong hết dấu đã sửa; API thứ hai bị từ chối thì báo ở đúng ô, ô đã lưu không mất. Hoàn tác trả lại cả hai.

Ô chuyển sang: `creditLimit`, `paymentTerms`, `exceptionBudgetApproverRole`, `reconciliationTakesEffectOn`, `reconcileOnAdvancePaymentDate` (xem mục 5), `autoExchangeRateRevaluation`, `autoErrFrequency`, `submitErrJv`, `defaultFinanceBook`.

## 4. Bán hàng, mua hàng

`defaultSellingTerms` ở Thiết lập bán hàng, `defaultBuyingTerms` ở Thiết lập mua hàng, lưu qua `accounting/company`; chỉ hiện khi người xem có quyền đọc thiết lập kế toán, chỉ sửa được khi có quyền sửa.

## 5. Sáu lỗi

1. **711, 811 và trung tâm chi phí khấu hao đang trống nên không bán, không thanh lý được tài sản.** Thêm vào bộ mặc định của cả hai thông tư: thu nhập thanh lý 711, chi phí thanh lý 811; trung tâm chi phí khấu hao lấy trung tâm chi phí mặc định của công ty như ERPNext. Migration điền cho công ty đang trống, dò theo số tài khoản. Ô người dùng đã chọn thì không đụng.
2. **Ô chênh lệch tỷ giá chưa thực hiện là 413 nhưng chỉ cho chọn doanh thu, chi phí.** Cho chọn tài khoản vốn, cả ở màn hình lẫn máy chủ.
3. **"Ghi tiền trả trước vào tài khoản riêng" bật lên không có tài khoản hợp lệ.** Thông tư để tiền trả trước ở 131, 331, nên bỏ cả nhóm Trả trước khỏi màn hình (công tắc, hai tài khoản và mọi ô chỉ có nghĩa khi công tắc bật). Công ty đang bật thì migration tắt. Cột giữ nguyên.
4. Lời ô xoá nợ: mục 2.
5. Địa chỉ, điện thoại, email hỏi hai nơi: mục 1.
6. Bốn ô không dùng: mục 1 (logo dùng thật, ba ô kia bỏ).

## 6. Phải giữ

Dấu đã sửa và giá trị cũ, thanh lưu, câu hỏi khi rời trang, Hoàn tác sau lưu, tự cuộn tới ô bị từ chối, chữ "Đã lưu n ô", nhật ký, Ctrl+K tìm ra từng ô và nhảy đúng trang đúng ô, cảnh báo trên Tổng quan và mọi nơi dẫn tới một ô của trang Công ty (phải dẫn tới trang mới của ô đó).
