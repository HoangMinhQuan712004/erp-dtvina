# Bán hàng trọn vẹn: còn thiếu gì so với ERPNext (15/12/2026)

Tài liệu để bàn, chưa làm. Nguồn so sánh:
- app: `client/lib/module-map.ts` (cột phân hệ Bán hàng) và `database/main/collections/`;
- ERPNext: bản trong container `erpnext-dev-bench-1`, gồm `selling/workspace/selling.json`, `selling/doctype`, `selling/report`, `selling_settings.json`, và các chứng từ bán nằm ở `accounts/`, `stock/`, `setup/`.

## 1. App đang có

| Nhóm | Có trong app |
| --- | --- |
| Chứng từ | Hoá đơn bán, có cả trả lại hàng (hàng bán bị trả lại) và ghi nợ; thu tiền khách (Phiếu thu/Payment Entry); yêu cầu thanh toán; thư nhắc nợ (Dunning); thuê bao (Subscription) |
| Danh mục | Khách hàng, có tài khoản công nợ riêng và hạn mức nợ (credit limit, đã chặn khi vượt); nhóm khách hàng; khu vực (Territory); phân khúc thị trường; ngành nghề; mặt hàng; nhóm hàng; bảng giá với giá từng mặt hàng; mẫu thuế bán; điều khoản thanh toán; điều khoản và điều kiện |
| Báo cáo | Tuổi nợ phải thu; sổ chi tiết khách hàng; tổng hợp công nợ khách hàng |
| Thiết lập | Thiết lập bán hàng chỉ có 4 ô: cách đặt tên khách, nhóm khách mặc định, khu vực mặc định, bảng giá mặc định |

Khách hàng chỉ có một địa chỉ, một người liên hệ, một số điện thoại và một email, ghi thẳng trên hồ sơ.

App **chưa có sổ kho** (không có phiếu nhập/xuất, không có tồn kho). Phân hệ Kho hiện chỉ có danh mục.

## 2. ERPNext có mà app chưa có

### A. Chuỗi chứng từ bán: phần lõi

- **Báo giá (Quotation).** Gửi khách, có hạn hiệu lực. Khách đồng ý thì chuyển thành đơn bán; khách từ chối thì ghi lý do mất (Lost Reason). Ngày 20/11 anh từng bảo dừng phần báo giá; đề xuất này đưa nó trở lại vì không có nó thì chuỗi bán thiếu bước đầu.
- **Đơn bán hàng (Sales Order).** Chứng từ trung tâm. Theo dõi % đã giao và % đã lập hoá đơn. Trạng thái: Nháp, Chờ giao và lập hoá đơn, Chờ giao, Chờ lập hoá đơn, Hoàn thành, Tạm giữ, Đã đóng, Đã huỷ. Khi gửi duyệt thì kiểm hạn mức nợ. Sau khi đã ghi vẫn cho sửa dòng hàng ("Update Items").
- **Phiếu giao hàng (Delivery Note).** Xuất kho giao cho khách. Cần sổ kho, xem mục 3.
- **Hoá đơn tạm (Proforma Invoice).** Bản ERPNext mới có; bật bằng thiết lập.
- **Đơn khung (Blanket Order).** Hợp đồng nguyên tắc: số lượng và giá chốt cho cả kỳ, các đơn bán trừ dần.
- **Phiếu lắp đặt (Installation Note).** Dùng cho hàng cần lắp đặt sau giao.

Logic giao diện của ERPNext nên theo:
- Nút **"Tạo ▾"** trên mỗi chứng từ để tạo chứng từ kế tiếp, chép sẵn dòng hàng còn lại chưa giao hoặc chưa lập hoá đơn. App đã có khung "tạo từ" (`docLinks`).
- Nút **"Lấy dòng từ"**: lấy dòng hàng từ báo giá hoặc đơn bán sang chứng từ mới.
- **Tab "Liên kết" (Connections).** Đếm các chứng từ trước và sau trong chuỗi; bấm vào để mở.
- Trên dòng hàng: giá bảng giá, giá bán, % chiết khấu, biên lợi nhuận; số lượng đã giao và đã lập hoá đơn của từng dòng.
- Thiết lập bán hàng thêm các cờ, ví dụ:
  - bắt buộc có đơn bán hoặc phiếu giao trước khi lập hoá đơn;
  - giữ nguyên giá suốt chuỗi;
  - chặn bán dưới giá mua;
  - cho một mặt hàng xuất hiện nhiều dòng;
  - cho tạo đơn từ báo giá đã hết hạn.

  ERPNext có khoảng 35 cờ; app hiện có 4.

### B. Giá và khuyến mãi

- **Quy tắc giá (Pricing Rule).** Giảm giá hoặc đổi giá theo khách, nhóm khách, khu vực, mặt hàng, nhóm hàng, số lượng hay khoảng ngày, tự áp khi nhập dòng.
- **Chương trình khuyến mãi (Promotional Scheme).** Nhiều bậc giảm giá, hoặc tặng hàng (mua X tặng Y).
- **Mã giảm giá (Coupon Code).**
- **Bộ sản phẩm (Product Bundle).** Bán một mã, kho xuất nhiều món.
- **Quy tắc phí vận chuyển (Shipping Rule).** Phí giao hàng tính theo giá trị đơn, khối lượng hoặc quốc gia.

### C. Đội bán hàng

- **Nhân viên bán hàng (Sales Person).** Sắp xếp theo cây, có chỉ tiêu doanh số theo nhóm hàng và theo kỳ.
- **Đội bán (Sales Team)** trên từng chứng từ: chia % đóng góp, tính hoa hồng.
- **Đại lý hoặc cộng tác viên (Sales Partner).** Có % hoa hồng và chỉ tiêu.
- **Chỉ tiêu khu vực.** So kế hoạch với thực tế theo nhóm hàng.

### D. Liên hệ và địa chỉ

- **Địa chỉ (Address) và Người liên hệ (Contact)** là danh mục riêng. Một khách có nhiều địa chỉ (xuất hoá đơn, giao hàng) và nhiều người liên hệ; một liên hệ có thể gắn với nhiều khách. Chứng từ chọn địa chỉ và liên hệ từ đó.
- **Mặt hàng riêng theo khách (Party Specific Item).** Giới hạn khách nào chỉ được mua những mặt hàng nào.

### E. Báo cáo bán hàng (ERPNext có 25)

- **Bán hàng:**
  - Phân tích bán hàng (Sales Analytics);
  - Sổ chi tiết bán hàng (Sales Register);
  - Sổ bán hàng theo mặt hàng;
  - Lãi gộp (Gross Profit), cần giá vốn từ kho;
  - Phân tích đơn bán;
  - Xu hướng báo giá, đơn bán, hoá đơn;
  - Doanh số theo khu vực;
  - Báo giá bị mất;
  - Lịch sử bán theo mặt hàng.
- **Khách hàng:**
  - Khách không còn mua;
  - Khách chưa từng mua;
  - Khách mới và khách quay lại;
  - Số dư tín dụng của khách;
  - Giá bán theo từng khách;
  - Tình trạng điều khoản thanh toán của đơn bán.
- **Đội bán:** giao dịch, hoa hồng và mức đạt chỉ tiêu theo nhân viên, đại lý và khu vực.
- **Trang chủ phân hệ.** Ba ô số: đơn chờ giao, đơn chờ lập hoá đơn, doanh số năm. Một biểu đồ phân tích đơn bán.

### F. Bán lẻ tại quầy (POS) và khách hàng thân thiết

Gồm:
- hồ sơ POS;
- mở ca và đóng ca;
- hoá đơn POS gộp cuối ca;
- chương trình tích điểm (Loyalty Program).

### G. CRM (ERPNext để ở phân hệ riêng)

Gồm:
- khách tiềm năng (Lead);
- cơ hội bán (Opportunity);
- chiến dịch;
- đối thủ;
- hợp đồng.

## 3. Phụ thuộc lớn: Kho

Các phần sau đều cần sổ kho, mà app chưa có:
- phiếu giao hàng;
- "cập nhật kho" ngay trên hoá đơn bán;
- hàng bán bị trả lại nhập kho lại;
- tồn kho để giữ hàng cho đơn bán;
- giá vốn cho báo cáo lãi gộp;
- bộ sản phẩm;
- danh sách soạn hàng (Pick List) và phiếu đóng gói (Packing Slip).

Muốn bán hàng **trọn vẹn** theo nghĩa của ERPNext thì phải làm sổ kho trước, hoặc làm song song. Sổ kho gồm: phiếu kho, sổ cái kho, tồn theo kho, cách tính giá vốn (bình quân hoặc nhập trước xuất trước), và bút toán kho sang sổ cái.

## 4. Riêng Việt Nam: hoá đơn điện tử

Doanh nghiệp Việt Nam bán hàng phải xuất hoá đơn điện tử qua nhà cung cấp được cấp phép (theo Nghị định 123/2020/NĐ-CP, đã sửa đổi). ERPNext không có phần này vì đây là luật riêng của Việt Nam.
- Hoá đơn bán của app hiện là chứng từ kế toán, chưa phát hành hoá đơn điện tử.
- Theo luật dự án, phần này phải đối chiếu từng điều với nguyên văn nghị định và thông tư hướng dẫn trước khi thiết kế. Chưa đối chiếu nên ở đây chưa nêu chi tiết.

## 5. Đề xuất thứ tự

| Đợt | Nội dung | Cần gì trước |
| --- | --- | --- |
| 1 | Báo giá → Đơn bán → Hoá đơn bán: nút "Tạo ▾", "Lấy dòng từ", tab Liên kết, % đã giao và % đã lập hoá đơn, trạng thái, kiểm hạn mức nợ, đủ cờ của Thiết lập bán hàng | Không |
| 2 | Địa chỉ và Người liên hệ thành danh mục riêng; chuyển dữ liệu khách hiện có sang | Không |
| 3 | Báo cáo bán hàng không cần kho, kèm trang chủ phân hệ với ô số và biểu đồ | Đợt 1 |
| 4 | Quy tắc giá, khuyến mãi, mã giảm giá, phí vận chuyển, đơn khung | Đợt 1 |
| 5 | Nhân viên bán hàng, đội bán, đại lý, hoa hồng, chỉ tiêu, kèm báo cáo đội bán | Đợt 1 |
| 6 | Sổ kho rồi Phiếu giao hàng, cập nhật kho trên hoá đơn, trả hàng nhập kho, bộ sản phẩm, lãi gộp | Sổ kho |
| 7 | Hoá đơn điện tử | Đối chiếu luật, chọn nhà cung cấp |
| Để sau | POS và tích điểm; CRM | Chủ dự án quyết |

Mỗi đợt làm như các phân hệ trước:
- danh sách trường lấy từ ERPNext, mỗi điểm kiểm trong mã nguồn ERPNext;
- vẽ mẫu, được duyệt rồi mới làm;
- có quy trình duyệt và sơ đồ cho chứng từ có trạng thái;
- có quyền theo vai trò;
- kiểm ở 4 khổ màn hình.

## Đã hẹn với chủ, phải có khi làm Bán hàng (16/12/2026)

Gom từ các tài liệu khác để không sót. Khi bắt đầu Bán hàng, đối chiếu từng dòng.

- Tắt Kế toán vẫn chạy đủ: hoá đơn, công nợ khách, thu tiền ([tat-phan-he.md](tat-phan-he.md)).
- Màn bán tại quầy gọn ([loai-cong-ty.md](loai-cong-ty.md)).
- Nhóm ngành tính thuế trên mặt hàng và dòng bán; danh sách địa điểm kinh doanh của công ty; doanh thu tách theo hai thứ đó ([loai-cong-ty.md](loai-cong-ty.md)).
- Thuế GTGT trực tiếp trên doanh thu: bán ra dùng hoá đơn bán hàng không tách thuế ([loai-cong-ty.md](loai-cong-ty.md)).
- Ngoại tệ trên báo giá và đơn bán ([ngoai-te.md](ngoai-te.md)).
- Hoá đơn điện tử làm ngay sau bước loại công ty; chứng từ bán phải để sẵn chỗ cho số và trạng thái hoá đơn.
