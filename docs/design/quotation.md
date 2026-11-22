# Thiết kế Báo giá

Trạng thái: đã bỏ (chủ dự án bỏ báo giá), giữ lại để tham khảo; không làm theo tài liệu này. Tài liệu này mô tả **nội dung một báo giá**: các trường, bảng dòng hàng, cách tính
tiền, trạng thái và thao tác, bản in. Bố cục trang theo khuôn chung [record-page.md](record-page.md), bảng theo [table.md](table.md), khung điều hướng
theo [sidebar.md](sidebar.md).

## Tham chiếu: Báo giá của ERPNext (cổng 8090, xem ngày 2026-11-20)

Mở báo giá `SAL-QTN-2026-00018` (nháp) và đọc định nghĩa doctype `Quotation`, `Quotation Item` trong container
`erpnext-dev-bench-1`.

- **Năm tab:** Chi tiết, Địa chỉ & Liên hệ, Điều khoản, Thêm thông tin, Kết nối. Cột phải có Chỉ định, Tệp đính kèm,
  Thẻ, Chia sẻ, người sửa cuối, người tạo.
- **Chi tiết:**
  - Đầu form: Báo giá cho (Khách hàng hoặc Khách tiềm năng), Khách hàng, Tên khách hàng, Ngày, Có hiệu lực đến, Loại
    đặt hàng.
  - Nhóm "Tiền tệ và Danh sách giá", gập sẵn.
  - Quét mã vạch.
  - Bảng Mục: Không., Mã Mặt hàng, Số lượng, Đơn giá, Số tiền; có các nút Thêm hàng, Thêm nhiều, Tải lên.
  - Tổng số lượng, Tổng cộng.
  - Thuế và Phí: mẫu thuế, rồi bảng thuế (Loại, Tài khoản, Thuế suất, Số tiền ròng, Số tiền, Tổng cộng).
  - Tổng: Tổng cộng, Bằng chữ, Tổng đã làm tròn, Điều chỉnh làm tròn.
- **Mở một dòng hàng** (nút bút chì) thì có thêm: mô tả, ảnh, đơn vị tính và hệ số quy đổi, giá theo bảng giá, chiết
  khấu %, chiết khấu tiền, mẫu thuế của mặt hàng, kho, tồn kho dự kiến, lợi nhuận gộp.
- **Địa chỉ & Liên hệ:** địa chỉ thanh toán, địa chỉ giao hàng, người liên hệ, địa chỉ công ty.
- **Điều khoản:** mẫu điều khoản thanh toán ("Trả ngay") với bảng lịch thanh toán, mẫu điều khoản và điều kiện, nội
  dung điều khoản.
- **Thêm thông tin:** cài đặt in, lý do bị mất, thông tin bổ sung (Incoterm, chiến dịch, nguồn).
- **Trạng thái:** Draft, Open, Replied, Partially Ordered, Ordered, Lost, Cancelled, Expired.
- **Ràng buộc và thao tác:**
  - "Có hiệu lực đến" không được trước Ngày. Bỏ trống thì lấy Ngày cộng số ngày mặc định trong CRM Settings.
  - Qua ngày hiệu lực thì báo giá thành Hết hạn.
  - Sau khi gửi có các nút: Tạo → Đơn hàng bán, Cập nhật mặt hàng, Đặt là bị mất (chọn lý do, đối thủ).
- **Chỗ chưa hợp với Việt Nam:** "Bằng chữ" ra tiếng Anh ("VND One Million, Thirty One Thousand…"), tiền VND vẫn hiện
  ",00".

### Quy trình duyệt của ERPNext

Workflow "Duyệt báo giá" trong database, đang bật:

| Từ        | Thao tác  | Sang      | Ai làm                        |
| --------- | --------- | --------- | ----------------------------- |
| Nháp      | Gửi duyệt | Chờ duyệt | Sales User                    |
| Chờ duyệt | Duyệt     | Đã duyệt  | Sales Manager, không tự duyệt |
| Chờ duyệt | Từ chối   | Từ chối   | Sales Manager, không tự duyệt |
| Từ chối   | Sửa lại   | Nháp      | Sales User                    |

Nháp và Từ chối do Sales User sửa. Chờ duyệt và Đã duyệt chỉ Sales Manager sửa. "Đã duyệt" là lúc báo giá được gửi
(docstatus 1).

## Đề xuất cho báo giá của app

Giữ khuôn của ERPNext, bỏ những phần cần phân hệ khác (bảng giá, kho, CRM, đa tiền tệ) và làm cho đúng thói quen báo giá
ở Việt Nam.

### Trang báo giá theo khuôn trang chi tiết

Trang báo giá dùng khuôn chung [record-page.md](record-page.md). Phần riêng của báo giá:

| Phần của khuôn         | Báo giá                                                                                                        |
| ---------------------- | -------------------------------------------------------------------------------------------------------------- |
| Đường dẫn              | danh sách `/sales/quotations`, báo giá mới `/sales/quotations/new`, một báo giá `/sales/quotations/:id`        |
| Header                 | "Báo giá / Tên khách hàng" và nhãn trạng thái; nút chính là bước tiếp theo trong mục "Trạng thái và thao tác"  |
| Tab ghim               | Chi tiết, Khách hàng & Liên hệ, Điều khoản, Thêm thông tin                                                     |
| Cột phải: tóm tắt      | Tổng cộng thanh toán; Hiệu lực đến, kèm "còn N ngày" hoặc "đã quá hạn"; khách hàng (bấm sang trang khách hàng) |
| Cột phải: thao tác     | In / Tải PDF, Nhân bản                                                                                         |
| Cột phải: người và tệp | Người phụ trách, tệp đính kèm, người tạo, người sửa cuối                                                       |
| Dưới form              | Bình luận, Hoạt động                                                                                           |
| Xem bản in             | lớp phủ `/sales/quotations/:id/print`                                                                          |

Khách hàng, Mặt hàng, mẫu điều khoản và Cài đặt Bán hàng có trang riêng. Báo giá chỉ chọn rồi chép giá trị sang (tên,
địa chỉ, đơn giá, thuế suất), nên sửa danh mục sau này không làm đổi báo giá đã gửi.

### Đầu báo giá (tab Chi tiết)

| Trường          | Ghi chú                                                                                                                            |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Số báo giá      | tự sinh `BG-2026-0001`, đếm lại mỗi năm; chỉ đọc                                                                                   |
| Khách hàng \*   | chọn từ danh mục Khách hàng                                                                                                        |
| Tên khách hàng  | tự lấy từ khách hàng; sửa được, vì có khi in tên khác (tên chi nhánh, tên viết tắt)                                                |
| Mã số thuế      | tự lấy từ khách hàng, chỉ đọc                                                                                                      |
| Ngày báo giá \* | mặc định hôm nay                                                                                                                   |
| Hiệu lực đến    | mặc định Ngày báo giá cộng số ngày cài trong Cài đặt Bán hàng (đề xuất 15); không được trước Ngày báo giá                          |
| Người phụ trách | hiện ở cột phải; nhân viên kinh doanh, mặc định người tạo. Dùng để phân quyền "chỉ thấy báo giá của mình" và để in tên, điện thoại |
| Trạng thái      | nhãn màu cạnh tiêu đề trang, như ERPNext đặt "Nháp" cạnh tên báo giá                                                               |

### Dòng hàng

Bảng con theo [table.md](table.md): có bánh răng cấu hình cột, chọn nhiều dòng để Xoá / Sửa / Nhân bản, và các nút
Thêm hàng, Thêm nhiều.

| Cột          | Ghi chú                                                                  |
| ------------ | ------------------------------------------------------------------------ |
| STT          | tự đánh                                                                  |
| Mặt hàng \*  | chọn từ danh mục; hiện "mã: tên"                                         |
| Số lượng \*  | lớn hơn 0                                                                |
| Đơn vị tính  | tự lấy từ mặt hàng                                                       |
| Đơn giá      | tự lấy giá bán mặc định của mặt hàng, sửa được                           |
| Chiết khấu % | 0–100, mặc định 0                                                        |
| Thuế suất    | 0 %, 5 %, 8 %, 10 % hoặc "Không chịu thuế"; tự lấy từ mặt hàng, sửa được |
| Thành tiền   | Số lượng × Đơn giá × (1 − Chiết khấu %), làm tròn đến đồng; chỉ đọc      |

Mở một dòng (bút chì) thì có thêm: Mô tả (văn bản định dạng, in ra dưới tên hàng) và Ghi chú nội bộ (không in).

### Tổng tiền

- Tổng số lượng.
- Cộng tiền hàng: tổng Thành tiền.
- Chiết khấu thêm trên cả báo giá: theo % hoặc số tiền, chia đều cho các dòng theo tỉ lệ để tính thuế cho đúng, như
  "Additional Discount" của ERPNext.
- Tiền thuế GTGT: một dòng cho mỗi mức thuế có trong báo giá, ví dụ "Thuế GTGT 8 %: 76.400". Phần này thay cho mẫu thuế
  và bảng thuế của ERPNext, vì ở đây chỉ có GTGT.
- Tổng cộng thanh toán.
- Bằng chữ, tiếng Việt: "Một triệu không trăm ba mươi mốt nghìn bốn trăm đồng".
- VND không có phần thập phân.

Mọi con số do server tính lại khi lưu. Số trình duyệt gửi lên chỉ để hiển thị tạm.

### Tab Khách hàng & Liên hệ

- Địa chỉ khách hàng: tự lấy từ khách hàng, sửa được trên báo giá này.
- Người liên hệ: họ tên, chức vụ, điện thoại, email.
- Địa chỉ giao hàng: không bắt buộc.

### Tab Điều khoản

- Điều kiện thanh toán: chọn mẫu ("Thanh toán ngay", "Đặt cọc 50 %, còn lại khi giao hàng"…), sửa được.
- Thời gian giao hàng: văn bản ngắn, ví dụ "7 ngày làm việc kể từ khi xác nhận đơn".
- Điều khoản và điều kiện: chọn mẫu rồi sửa (văn bản định dạng).

### Tab Thêm thông tin

- Ghi chú nội bộ: không in.
- Lý do từ chối: chỉ hiện khi báo giá bị từ chối. Chọn một hoặc nhiều lý do từ danh mục, cộng ghi chú.

### Trạng thái và thao tác

Đã chốt dùng quy trình duyệt như ERPNext (xem "Quy trình duyệt của ERPNext" ở trên). Có hai vai trò: **Nhân viên kinh
doanh** (NV) và **Quản lý kinh doanh** (QL).

| Trạng thái    | Ai sửa được      | Thao tác                                                                                           |
| ------------- | ---------------- | -------------------------------------------------------------------------------------------------- |
| Nháp          | NV phụ trách, QL | Gửi duyệt (NV), Xem bản in, Nhân bản, Xoá                                                          |
| Chờ duyệt     | QL               | Duyệt (QL), Trả lại (QL, bắt ghi lý do), Rút lại về Nháp (NV đã gửi duyệt)                         |
| Bị trả lại    | NV phụ trách, QL | Sửa lại (về Nháp), Xem lý do trả lại, Nhân bản, Xoá                                                |
| Đã duyệt      | không ai         | Gửi khách (NV), In / Tải PDF, Huỷ (QL), Tạo bản sửa đổi, Nhân bản                                  |
| Đã gửi        | không ai         | In / Tải PDF, Khách chấp nhận, Khách từ chối (bắt chọn lý do), Huỷ (QL), Tạo bản sửa đổi, Nhân bản |
| Chấp nhận     | không ai         | In, Nhân bản. Sau này thêm "Tạo đơn bán" khi có Đơn hàng bán                                       |
| Khách từ chối | không ai         | In, Nhân bản                                                                                       |
| Hết hạn       | không ai         | In, Nhân bản, Gia hạn (QL: đặt lại Hiệu lực đến, quay về trạng thái trước khi hết hạn)             |
| Đã huỷ        | không ai         | In, Nhân bản                                                                                       |

- **Không tự duyệt:** người gửi duyệt không được duyệt hay trả lại báo giá của chính mình, kể cả khi họ có vai trò QL,
  giống `allow_self_approval = 0` của ERPNext.
- **Trả lại:** dùng chữ "Trả lại" để không lẫn với "Khách từ chối". Lý do trả lại hiện ở đầu tab Chi tiết cho tới khi
  báo giá được gửi duyệt lần sau.
- **Hết hạn:** mỗi đêm, báo giá Đã duyệt hoặc Đã gửi mà đã qua Hiệu lực đến sẽ tự chuyển sang Hết hạn. Việc này chạy bằng
  tác vụ lịch hẹn giờ.
- **Tạo bản sửa đổi:** như "Amend" của ERPNext.
  - Bản cũ chuyển sang Đã huỷ.
  - Bản mới là Nháp mang số `BG-2026-0001-1`, có liên kết "Sửa đổi từ" về bản cũ.
  - Bản mới phải được duyệt lại.
- **Xoá** chỉ áp dụng cho Nháp và Bị trả lại.
- **Bản in:** từ Đã duyệt trở đi mới là bản chính thức. Nháp, Chờ duyệt và Bị trả lại in ra có chữ chìm "BẢN NHÁP".
- **Thông báo trong hộp thư của app:**
  - Gửi duyệt thì báo cho các QL.
  - Duyệt hoặc Trả lại thì báo cho NV phụ trách.
  - Báo giá sắp hết hạn (còn 3 ngày) thì báo cho NV phụ trách.
- **Nút chính trên header** theo trạng thái và quyền:
  - NV thấy "Gửi duyệt" khi báo giá ở Nháp, "Gửi khách" khi Đã duyệt.
  - QL thấy menu "Thao tác ▾" (Duyệt, Trả lại) khi báo giá Chờ duyệt.

Sơ đồ vòng đời, các bước được phép và lịch sử chuyển trạng thái nằm trong Cài đặt hệ thống, theo quy tắc của app.

### Bản in

Mẫu Word, xuất ra PDF, gồm:

- logo và thông tin công ty;
- tiêu đề "BÁO GIÁ", số, ngày, hiệu lực;
- thông tin khách hàng và người liên hệ;
- bảng hàng (STT, tên và mô tả, ĐVT, SL, đơn giá, CK, thành tiền);
- tổng theo từng mức thuế, tổng cộng, bằng chữ;
- điều kiện thanh toán, thời gian giao hàng, điều khoản;
- người phụ trách và chỗ ký.

### Cài đặt Bán hàng (trong Cài đặt hệ thống)

- Số ngày hiệu lực mặc định.
- Mẫu điều kiện thanh toán.
- Mẫu điều khoản.
- Danh mục lý do từ chối.
- Thông tin công ty để in.
- Mẫu in.

## Chưa làm ở vòng đầu

- Báo giá cho khách tiềm năng.
- Bảng giá và quy tắc giá.
- Đa tiền tệ.
- Lịch thanh toán nhiều đợt.
- Hàng combo.
- Kho và tồn kho.
- Lợi nhuận gộp.
- Quét mã vạch.
- Tạo đơn bán.

## Đã chốt

- Dùng quy trình duyệt như ERPNext: Nháp → Chờ duyệt → Đã duyệt (hoặc Bị trả lại → Nháp) → Đã gửi → Chấp nhận / Khách
  từ chối / Hết hạn. Không tự duyệt.
- Trang báo giá theo khuôn chung [record-page.md](record-page.md), có phần Tóm tắt ở cột phải.
