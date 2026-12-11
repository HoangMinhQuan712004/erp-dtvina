# Tham khảo MISA Kế toán: từ tên gọi đến giao diện

Trạng thái: **chờ duyệt** (2026-12-10). Chỉ nghiên cứu, chưa sửa dòng code nào. Bản so sánh cạnh nhau:
[so-sanh.html](../../storage/ui-workflow/tham-khao-misa/so-sanh.html).

Dòng sản phẩm ghi theo tên tệp ảnh: **AMIS 2026** (web, giao diện sáng), **AMIS 2023** (web, thanh bên tối), **ASP**
(web, bản cho đơn vị làm dịch vụ kế toán), **SME** (bản cài máy, ảnh mới nhất xem được là bản 2021). Ảnh erp2 chụp trên
staging bản `8c883e2d`, rộng 1440px.

"Lấy" nghĩa là tự thiết kế lại theo cách tổ chức đó bằng theme của mình, không chép biểu trưng, hình minh hoạ hay màu
thương hiệu của MISA.

## Kết luận

erp2 đã giống MISA ở thứ tự phân hệ (module) và bảng con khi rê chuột. Chỗ còn lệch rõ nhất, xếp theo mức người dùng
nhìn thấy:

| #   | Lệch                                                                | Đề xuất                                                                            |
| --- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 1   | Thanh phân hệ chỉ có biểu tượng, kèm thêm một cột menu              | Một cột rộng có tên đầy đủ, thu gọn được                                           |
| 2   | Chuyển giữa các loại chứng từ trong phân hệ bằng cột menu           | Hàng tab ngang: Quy trình, từng loại chứng từ, Báo cáo, Danh mục                   |
| 3   | Sơ đồ quy trình là các ô chữ, có ô gãy 3 đến 4 dòng                 | Trục ngang có nhánh trên dưới, biểu tượng lớn, báo cáo bên phải, dải danh mục dưới |
| 4   | Không có "Thêm nhanh", "Hay dùng", sắp thứ tự phân hệ               | Làm cả ba                                                                          |
| 5   | Danh sách chứng từ không có dòng tổng, thẻ tiền, thao tác trên dòng | Thêm cả ba                                                                         |
| 6   | Nhiều tên gọi khác thói quen của kế toán Việt                       | Đổi theo [bảng tên](#bảng-đối-chiếu-tên)                                           |
| 7   | Trang Tổng quan không có số liệu tài chính                          | Thêm khối tiền, công nợ theo hạn, doanh thu và chi phí                             |

Điểm 1, 2, 6 đảo quyết định cũ, xem [Đụng quyết định cũ của chủ](#đụng-quyết-định-cũ-của-chủ).

## 1. Đặt tên

### Tên và thứ tự phân hệ

| MISA SME (cài máy) | MISA AMIS (web)     | MISA ASP         | erp2                            |
| ------------------ | ------------------- | ---------------- | ------------------------------- |
| Bàn làm việc       | Tổng quan           | Tổng quan        | Trang chủ                       |
| Quỹ                | Tiền mặt            | Tiền mặt         | Quỹ và ngân hàng                |
| Ngân hàng          | Tiền gửi            | Tiền gửi         | (gộp ở trên)                    |
| Mua hàng           | Mua hàng            | Mua hàng         | Mua hàng                        |
| Bán hàng           | Bán hàng            | Bán hàng         | Bán hàng                        |
| Hóa đơn điện tử    | Quản lý hóa đơn     | Quản lý hóa đơn  | chưa có                         |
| Kho                | Kho                 | Kho              | Kho                             |
| Công cụ dụng cụ    | Công cụ dụng cụ     | Công cụ dụng cụ  | chưa có                         |
| Tài sản cố định    | Tài sản cố định     | Tài sản cố định  | Tài sản cố định                 |
| Tiền lương         | Tiền lương          | Tiền lương       | chưa có                         |
| Thuế               | Thuế                | Thuế             | Thuế                            |
| Giá thành          | Giá thành           | Giá thành        | chưa có                         |
| Tổng hợp           | Tổng hợp            | Tổng hợp         | Tổng hợp                        |
| Hợp đồng           | Ngân sách           |                  | Ngân sách                       |
|                    | Báo cáo             | Báo cáo          | Báo cáo                         |
|                    | Phân tích tài chính | Kiểm soát rủi ro | chưa có                         |
|                    | Danh mục            | Danh mục         | Danh mục                        |
|                    | Số dư ban đầu       | Số dư ban đầu    | Công nợ đầu kỳ (trong Tổng hợp) |

AMIS 2026 còn có AVA Kế toán, Kết nối bảo hiểm, Cộng đồng MISA, Báo cáo tập đoàn; ASP có Kết nối ứng dụng, Kết nối vay
vốn. Đây là dịch vụ riêng của MISA, không lấy.

### Mục trong bảng con

AMIS chia hai cột **Nghiệp vụ** và **Tiện ích**. erp2 chia bốn cột Chứng từ, Công cụ, Báo cáo, Danh mục.

| Phân hệ  | Nghiệp vụ (MISA)                                                                                                                                                   | Tiện ích (MISA)                                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tiền mặt | Thu, chi tiền; Kiểm kê; Dự báo dòng tiền                                                                                                                           | Tính tỷ giá xuất quỹ; lấy dữ liệu từ CUKCUK, eShop; Sinh chứng từ từ đề nghị                                                                          |
| Tiền gửi | Thu, chi tiền; Đối chiếu ngân hàng; Ngân hàng điện tử; Dự báo dòng tiền; Khế ước đi vay                                                                            |                                                                                                                                                       |
| Mua hàng | Đơn mua hàng; Hợp đồng mua; Mua hàng hóa, dịch vụ; Nhận hóa đơn; Trả lại hàng mua; Giảm giá hàng mua; Xử lý hóa đơn đầu vào; Biểu đồ                               | Đối trừ chứng từ; Đối trừ chứng từ nhiều đối tượng; Bỏ đối trừ; Bù trừ công nợ; lấy dữ liệu; Sinh chứng từ; Nhà cung cấp; Hàng hóa, dịch vụ           |
| Bán hàng | Báo giá; Đơn đặt hàng; Hợp đồng bán; Bán hàng hóa, dịch vụ; Hóa đơn; Trả lại hàng bán; Giảm giá hàng bán; Phân bổ doanh thu; Xử lý hóa đơn đầu ra; Thu nợ; Biểu đồ | Đối trừ chứng từ; Đối trừ nhiều đối tượng; Bù trừ công nợ; Chính sách giá; Nhắc nợ tự động; lấy dữ liệu; Sinh chứng từ; Khách hàng; Hàng hóa, dịch vụ |

**Đề xuất:** đổi tiêu đề cột "Chứng từ" thành **Nghiệp vụ**, "Công cụ" thành **Tiện ích**; giữ thêm hai cột Báo cáo và
Danh mục (MISA không có cột báo cáo, của mình tiện hơn).

### Tên tab trong phân hệ

| Phân hệ  | Dòng | Tab, theo thứ tự                                                                                                                                                                                     |
| -------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bán hàng | AMIS | Quy trình, Biểu đồ, Báo giá, Đơn đặt hàng, Hợp đồng bán hàng, Bán hàng, Hóa đơn, Tự động hạch toán HĐ, Trả lại hàng bán, Giảm giá hàng bán, Phân bổ doanh thu nhận trước, Đề nghị xuất hóa đơn, Khác |
| Bán hàng | ASP  | Báo giá, Đơn đặt hàng, Hợp đồng bán, Bán hàng, Hóa đơn, Trả lại hàng bán, Giảm giá hàng bán, Chứng từ nháp, Thu nợ, Báo cáo, Quy trình                                                               |
| Bán hàng | SME  | Đơn đặt hàng, Bán hàng, Xuất hóa đơn, Trả lại hàng bán, Giảm giá hàng bán, Thu nợ, Công nợ, Báo cáo phân tích, Quy trình                                                                             |
| Mua hàng | AMIS | Quy trình, Biểu đồ, Đơn mua hàng, Hợp đồng mua hàng, Mua hàng, Nhận hóa đơn, Trả lại hàng mua, Giảm giá hàng mua, Xử lý hóa đơn đầu vào, Báo cáo, Nhà cung cấp, Hàng hóa dịch vụ, Khác               |
| Tiền mặt | AMIS | Quy trình, Đề nghị chi tiền, Thu, chi tiền, Đề nghị quyết toán tạm ứng, Báo cáo, Kiểm kê, Dự báo dòng tiền                                                                                           |
| Tiền gửi | AMIS | Quy trình, Thu chi tiền, Đối chiếu ngân hàng, Ngân hàng điện tử, Dự báo dòng tiền, Khế ước đi vay, Báo cáo                                                                                           |
| Kho      | AMIS | Quy trình, Biểu đồ, Nhập kho, Xuất kho, Chuyển kho, Lệnh sản xuất, Lắp ráp/tháo dỡ, Kiểm kê, Báo cáo, Hàng hóa dịch vụ                                                                               |

### Tên chứng từ, nút, cột, trạng thái

- Chứng từ: Phiếu thu, Phiếu chi; Chứng từ bán hàng, Chứng từ bán dịch vụ (chữ "Hóa đơn" MISA để riêng cho hoá đơn điện
  tử); Chứng từ mua hàng, Nhận hóa đơn; Phiếu nhập kho, Phiếu xuất kho; Chứng từ nghiệp vụ khác.
- Nút: Thêm, Cất (lưu), Cất và In, Cất và Thêm, Hoãn, Hủy, Sửa, Sửa nhanh, Ghi sổ, Bỏ ghi, Nhân bản, Xóa, In, Tiện ích,
  Phát hành hóa đơn, Thu tiền, Lập phiếu xuất.
- Cột danh sách bán hàng: Ngày hạch toán, Số chứng từ, Số hóa đơn, Khách hàng, Tổng tiền thanh toán, TT lập hóa đơn, TT
  thanh toán, TT xuất hàng, Chức năng.
- Cột danh sách tiền mặt: Ngày hạch toán, Số chứng từ, Diễn giải, Số tiền, Đối tượng, Lý do thu/chi, Chức năng.
- Trạng thái: Đã lập / Chưa lập; Chưa thanh toán / Đã thanh toán; Chưa xuất / Đã xuất đủ; Đã lập hóa đơn / Chưa phát
  hành. Chứng từ chưa ghi sổ không có nhãn, cả dòng chữ cam.

### Tên báo cáo và danh mục

Báo cáo MISA mang số hiệu mẫu sổ (số hiệu thời Thông tư 200): S03a-DN Sổ nhật ký chung; S03b-DN Sổ cái; S06-DN Bảng cân
đối số phát sinh; S07-DN Sổ quỹ tiền mặt; S08-DN Sổ tiền gửi ngân hàng; S12-DN Thẻ kho; S21-DN Sổ tài sản cố định;
S23-DN Thẻ tài sản cố định; S31-DN Sổ chi tiết thanh toán với người mua (người bán); S35-DN Sổ chi tiết bán hàng; S38-DN
Sổ chi tiết các tài khoản; S61-DN Sổ theo dõi thuế GTGT; B01-DN, B02-DN, B03-DN, B09-DN cho báo cáo tài chính.

Danh mục MISA chia theo: Đối tượng; Vật tư hàng hóa; Tài khoản; Chi phí; Ngân hàng; Chi nhánh, phòng ban; Tài sản; Thuế;
Tiền lương; Khác.

**Đề xuất:** ghi số hiệu mẫu cạnh tên sổ như MISA, nhưng **số hiệu và tên lấy từ phụ lục Thông tư 99 hoặc 133** đang áp
dụng, không lấy S…-DN của MISA. Phải đối chiếu với thông tư trước khi làm; lần này chưa đối chiếu.

### Bảng đối chiếu tên

| Cùng một thứ             | MISA                                         | FAST / Bravo                                   | erp2 đang dùng                                | Đề xuất                                                      |
| ------------------------ | -------------------------------------------- | ---------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------ |
| Phân hệ tiền             | Tiền mặt, Tiền gửi                           | Tiền mặt – tiền gửi – tiền vay / Vốn bằng tiền | Quỹ và ngân hàng                              | Giữ gộp (đang chờ chủ quyết)                                 |
| Chứng từ thu chi         | Thu, chi tiền; Phiếu thu, Phiếu chi          | Phiếu thu, Phiếu chi, Giấy báo có, báo nợ      | Chứng từ thanh toán (chỗ khác: Phiếu thu chi) | Menu **Thu, chi tiền**; bản ghi **Phiếu thu**, **Phiếu chi** |
| Chứng từ tổng hợp        | Chứng từ nghiệp vụ khác                      | Phiếu kế toán                                  | Phiếu kế toán                                 | Giữ                                                          |
| Chứng từ bán             | Chứng từ bán hàng                            | Hóa đơn bán hàng (FAST)                        | Hoá đơn bán                                   | Giữ, đến khi có phân hệ hoá đơn điện tử                      |
| Chứng từ mua             | Chứng từ mua hàng, Nhận hóa đơn              | Phiếu nhập mua hàng, Hóa đơn mua hàng          | Hoá đơn mua                                   | Giữ                                                          |
| Làm chứng từ có hiệu lực | Ghi sổ                                       |                                                | Duyệt; trên bản nháp là Xác nhận              | Một chữ **Ghi sổ** cho chứng từ kế toán                      |
| Rút hiệu lực             | Bỏ ghi (rồi sửa được)                        |                                                | Huỷ, rồi Sửa đổi                              | Giữ: cách làm khác, đổi chữ gây hiểu sai                     |
| Lưu                      | Cất                                          |                                                | Lưu nháp, Lưu hoá đơn                         | Giữ "Lưu"                                                    |
| Tạo mới                  | Thêm                                         |                                                | Lập …                                         | Giữ "Lập …"                                                  |
| Thu nợ từ một hoá đơn    | Thu tiền                                     |                                                | Ghi nhận thanh toán                           | **Thu tiền** (bán), **Trả tiền** (mua)                       |
| Sao chép chứng từ        | Nhân bản                                     |                                                | Nhân bản                                      | Giữ                                                          |
| Trạng thái tiền          | Chưa thanh toán, Đã thanh toán               |                                                | Chưa trả, Đã trả                              | **Chưa thanh toán**, **Đã thanh toán**                       |
| Cột mã                   | Số chứng từ                                  |                                                | Số                                            | **Số chứng từ**                                              |
| Cột tiền                 | Tổng tiền thanh toán                         |                                                | Tổng thanh toán                               | **Tổng tiền thanh toán**                                     |
| Hàng bán                 | Vật tư hàng hóa; Hàng hóa, dịch vụ           |                                                | Mặt hàng                                      | Giữ                                                          |
| Danh mục tài khoản       | Hệ thống tài khoản                           |                                                | Tài khoản kế toán                             | **Hệ thống tài khoản**                                       |
| Chi phí                  | Khoản mục chi phí, Đối tượng tập hợp chi phí |                                                | Trung tâm chi phí                             | Giữ (khác nghĩa)                                             |
| Dự án                    | Công trình                                   |                                                | Dự án                                         | Giữ                                                          |
| Khớp tiền với hoá đơn    | Đối trừ chứng từ, Bỏ đối trừ                 | Phiếu bù trừ (Bravo)                           | Đối trừ công nợ, Gỡ đối trừ                   | **Đối trừ chứng từ**, **Bỏ đối trừ**                         |
| Số mở sổ                 | Số dư ban đầu                                | Số dư đầu kỳ                                   | Công nợ đầu kỳ                                | Giữ: màn này chỉ có công nợ                                  |
| Tuổi nợ                  | Phân tích công nợ phải thu theo tuổi nợ      | Công nợ theo hạn thanh toán                    | Tuổi nợ phải thu                              | Giữ (ngắn hơn)                                               |
| Sổ nhật ký               | Sổ nhật ký chung                             | Sổ nhật ký chung                               | Sổ nhật ký                                    | **Sổ nhật ký chung**                                         |
| Sổ tài khoản             | Sổ chi tiết các tài khoản                    | Sổ cái một tài khoản, Sổ kế toán chi tiết      | Sổ cái chi tiết                               | **Sổ chi tiết các tài khoản**                                |
| Sổ tiền                  | Sổ quỹ tiền mặt, Sổ tiền gửi ngân hàng       | Sổ quỹ, Sổ tiền gửi ngân hàng                  | chưa thấy trong menu                          | Việc còn thiếu, cần quyết riêng                              |

FAST xếp phân hệ: Hệ thống, Tổng hợp, Tiền mặt – tiền gửi – tiền vay, Bán hàng, Mua hàng, Tồn kho, Tài sản cố định, Công
cụ dụng cụ, Chi phí theo khoản mục, Giá thành, Báo cáo thuế, Báo cáo quản trị, Quản lý hóa đơn, Thuế TNCN; trong mỗi
phân hệ chia Cập nhật số liệu, Số dư đầu kỳ, Danh mục từ điển, Nhóm báo cáo, Tiện ích. Bravo: vốn bằng tiền, mua hàng,
bán hàng, tài sản và công cụ dụng cụ, giá thành, thuế, tiền lương, tổng hợp. Cả hai đều dùng "Tiện ích" và "Phiếu".

## 2. Khung giao diện

### Thanh phân hệ

| MISA AMIS 2026                                                                 | erp2                                                                      |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| ![](../../storage/ui-workflow/tham-khao-misa/misa-amis-2026-thanh-phan-he.png) | ![](../../storage/ui-workflow/tham-khao-misa/erp2-ban-hang-trang-chu.png) |

- MISA: một cột khoảng 180px (ASP khoảng 196px), nền trắng, biểu tượng và tên đầy đủ, mỗi dòng khoảng 33px. Trên cùng là
  nút **Thêm nhanh**, rồi khối **Hay dùng** (ô nét đứt "Ghim các tính năng hay dùng tại đây", nút "Hay dùng trang này"),
  rồi khối **Phân hệ**; dưới cùng nút thu gọn. Nút bút chì mở "Tùy chọn hiển thị thanh phân hệ".
- erp2: thanh 56px chỉ có biểu tượng cộng cột menu 224px, tổng 280px.

**Lấy:** một cột khoảng 190px, thu gọn thành thanh biểu tượng 56px. Bỏ cột menu thứ hai (việc của nó chuyển sang hàng
tab, mục 3). Nội dung rộng thêm khoảng 90px.

### Thêm nhanh, Hay dùng, sắp thứ tự

| Thêm nhanh (AMIS 2023)                                                      | Tùy chọn thanh phân hệ (AMIS 2026)                                                      |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| ![](../../storage/ui-workflow/tham-khao-misa/misa-amis-2023-them-nhanh.png) | ![](../../storage/ui-workflow/tham-khao-misa/misa-amis-2026-tuy-chon-thanh-phan-he.png) |

- Thêm nhanh: bảng 3 cột theo phân hệ. Tiền mặt (Thu, Chi tiền mặt); Tiền gửi (Thu, Chi tiền gửi); Kho (Nhập, Xuất,
  Chuyển kho); Mua hàng (Mua hàng, Mua dịch vụ); Bán hàng (Bán hàng, Bán dịch vụ); Tổng hợp (Chứng từ nghiệp vụ khác,
  Quyết toán tạm ứng); chân bảng "Tùy chỉnh".
- Tùy chọn: ba tab "Hiển thị các nhóm", "Hiển thị thứ tự phân hệ", "Danh sách hay dùng"; đánh dấu để hiện, kéo để đổi
  thứ tự, "Lấy lại mặc định".
- erp2 không có cả ba; gần nhất là Ctrl K.

**Lấy cả ba**, lưu theo từng người. Nút Thêm nhanh vuông góc bo nhẹ như mọi nút (không bo tròn viên thuốc), chỉ liệt kê
loại chứng từ erp2 có và người đó được tạo.

### Header

| MISA AMIS (chọn chi nhánh)                                                            | MISA AMIS (tìm kiếm)                                                            | erp2 (Ctrl K)                                                   |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| ![](../../storage/ui-workflow/tham-khao-misa/misa-amis-video-2023-chon-chi-nhanh.jpg) | ![](../../storage/ui-workflow/tham-khao-misa/misa-amis-video-2023-tim-kiem.jpg) | ![](../../storage/ui-workflow/tham-khao-misa/erp2-tim-kiem.png) |

- MISA: header màu đặc; tên công ty và chi nhánh (bấm để đổi, kèm chế độ Kế toán, Thủ kho, Thủ quỹ); nhãn bộ dữ liệu và
  năm; ô tìm kiếm luôn hiện, gợi ý chức năng và "Tìm kiếm chứng từ nâng cao (Alt Y)"; bánh răng, chuông, trợ giúp.
- erp2: nút thu cột, breadcrumb, chuông, trợ lý AI, ảnh đại diện. Không thấy đang làm việc ở công ty nào, năm nào.

**Lấy:** tên công ty và năm tài chính trên header; ô tìm kiếm hiện sẵn (vẫn mở Ctrl K). **Không lấy:** header màu đặc,
chế độ Thủ kho / Thủ quỹ (mình đã có phân quyền).

Menu bánh răng của MISA ([ảnh](../../storage/ui-workflow/tham-khao-misa/misa-amis-2023-menu-banh-rang.png)) gom Nghiệp
vụ, Tiện ích, Công ty của bạn, Thiết lập. Trang Cài đặt hệ thống của erp2 đã làm việc này, không đổi.

### Bảng con khi rê chuột

| MISA AMIS 2023                                                                     | erp2                                                                     |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| ![](../../storage/ui-workflow/tham-khao-misa/misa-amis-2023-bang-con-ban-hang.jpg) | ![](../../storage/ui-workflow/tham-khao-misa/erp2-bang-con-ban-hang.png) |

- MISA: nền tối, hai cột Nghiệp vụ và Tiện ích, danh mục của phân hệ nằm cuối cột Tiện ích. Đo theo ảnh động: mở sau
  khoảng 400 đến 500ms, đổi mục khoảng 300 đến 400ms. Chưa thấy bảng này trên giao diện trắng 2026.
- erp2: nền sáng, đầu bảng có tên và "Trang chủ", tối đa 4 cột, mở sau 150ms, đổi mục 0ms.

**Giữ của mình** (nhanh hơn và đủ hơn). Chỉ đổi hai tiêu đề cột theo mục 1.

## 3. Trang phân hệ

### Hàng tab

| MISA ASP                                                                      | erp2                                                                         |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| ![](../../storage/ui-workflow/tham-khao-misa/misa-asp-ban-hang-quy-trinh.png) | ![](../../storage/ui-workflow/tham-khao-misa/erp2-hoa-don-ban-danh-sach.png) |

MISA đặt mọi thứ của phân hệ trên một hàng tab; người dùng kéo thả để đổi thứ tự, ẩn tab ít dùng. erp2 đặt ở cột menu,
nhóm Danh mục gập, phải bấm hai lần.

**Lấy:** hàng tab: Quy trình, các màn nghiệp vụ (Bán hàng: Hoá đơn bán, Phiếu nhắc nợ, Thuê bao, Chạy thuê bao), Báo
cáo, Danh mục, và "Khác" khi tràn. Trang danh sách đang có tab trạng thái (Tất cả, Nháp, Chưa trả…) nên phải đổi tab
trạng thái thành bộ lọc dạng nút phân đoạn, tránh hai hàng tab chồng nhau. Điện thoại: hàng tab cuộn ngang.

### Quy trình

| MISA ASP (web)                                                                | MISA SME (cài máy)                                                            | erp2                                                                      |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| ![](../../storage/ui-workflow/tham-khao-misa/misa-asp-ban-hang-quy-trinh.png) | ![](../../storage/ui-workflow/tham-khao-misa/misa-sme-ban-hang-quy-trinh.png) | ![](../../storage/ui-workflow/tham-khao-misa/erp2-ban-hang-trang-chu.png) |

| Chi tiết       | MISA ASP                                                                                                                                                        | erp2                                                                                                                  |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Hình           | một trục ngang; Báo giá, Đơn đặt hàng, Hợp đồng gộp ngoặc ở đầu trục; nhánh trên (Ghi nhận doanh thu, Trả lại, Thu tiền) và nhánh dưới (Xuất hóa đơn, Giảm giá) | chuỗi ô ngang, cuối toả ba ô                                                                                          |
| Mỗi bước       | hình minh hoạ khoảng 42px, tên ở dưới                                                                                                                           | ô viền, biểu tượng nhỏ bên trái chữ; chữ dài bị gãy dòng ("Báo cáo đối chiếu ngân hàng" ở trang Quỹ gãy 3 đến 4 dòng) |
| Báo cáo        | khung bên phải, 5 báo cáo và "Tất cả báo cáo"                                                                                                                   | khung bên phải, Bán hàng chỉ có 1                                                                                     |
| Danh mục       | dải ngang ngay dưới sơ đồ: Khách hàng, Hàng hóa dịch vụ, Điều khoản thanh toán, Tiện ích                                                                        | danh sách dài phía dưới thẻ số liệu, phải cuộn mới thấy                                                               |
| Chiếm màn hình | cả tab, không kèm khối khác                                                                                                                                     | một khối, dưới còn thẻ số liệu, việc cần chú ý, danh sách                                                             |

SME vẽ theo làn vai trò (Nhân viên kinh doanh, Kế toán bán hàng, Kế toán thanh toán).

Sơ đồ Mua hàng của MISA ([ảnh](../../storage/ui-workflow/tham-khao-misa/misa-amis-2023-mua-hang-quy-trinh.png)) cùng kiểu:
trên trục là Đơn mua hàng, Nhận hàng, Trả lại, Trả tiền; dưới là Hợp đồng mua, Nhận hóa đơn, Giảm giá.

**Lấy:** tab Quy trình riêng; trục ngang có nhánh trên dưới; biểu tượng 40px trong ô màu phân hệ, tên nằm dưới tối đa
hai dòng; khung báo cáo bên phải; dải danh mục ngay dưới. **Không lấy:** hình minh hoạ của MISA, làn vai trò. Vẫn chỉ vẽ
bước erp2 có màn thật.

### Tổng quan

| MISA AMIS 2026                                                             | erp2                                                             |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| ![](../../storage/ui-workflow/tham-khao-misa/misa-amis-2026-tong-quan.png) | ![](../../storage/ui-workflow/tham-khao-misa/erp2-trang-chu.png) |

MISA: Tình hình tài chính (Tổng tiền, Tiền mặt, Tiền gửi, Phải thu, Phải trả, Doanh thu, Chi phí, Lợi nhuận, Tồn kho);
nợ phải thu và phải trả chia Quá hạn / Trong hạn; biểu đồ doanh thu, chi phí, lợi nhuận; hàng tồn kho; mặt hàng bán
chạy. Mỗi khối ghi "Số liệu tính đến HH:MM" và nút Tải lại. erp2: Chưa đọc, Cần làm, Người dùng, Đơn vị, Gần đây; số tiền
chỉ có ở trang chủ Tổng hợp.

**Lấy:** khối tiền, công nợ theo hạn, biểu đồ doanh thu và chi phí, kèm giờ số liệu, cho người được xem sổ; giữ Cần làm.
Thay hai thẻ Người dùng, Đơn vị. Tồn kho để khi có chứng từ kho.

## 4. Danh sách chứng từ

| MISA AMIS 2026, bán hàng                                                            | erp2, hoá đơn bán                                                                 |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| ![](../../storage/ui-workflow/tham-khao-misa/misa-amis-2026-ban-hang-danh-sach.png) | ![](../../storage/ui-workflow/tham-khao-misa/erp2-hoa-don-ban-cuoi-danh-sach.png) |

| MISA AMIS 2026, tiền mặt                                                            | erp2, thu chi                                                               |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| ![](../../storage/ui-workflow/tham-khao-misa/misa-amis-2026-tien-mat-danh-sach.png) | ![](../../storage/ui-workflow/tham-khao-misa/erp2-thanh-toan-danh-sach.png) |

| Chỗ           | MISA                                                                                                                  | erp2                           | Đề xuất                                                             |
| ------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------- |
| Thẻ số tiền   | Tiền mặt: Tổng thu, Tổng chi, Tồn quỹ. Khách hàng: Nợ quá hạn, Tổng phải thu, Đã thanh toán                           | không có                       | **Lấy**, bấm thẻ thì lọc                                            |
| Kỳ            | hiện sẵn trên thanh ("Đầu năm tới hiện tại")                                                                          | nằm trong Lọc                  | **Lấy**: nút chọn kỳ hiện sẵn                                       |
| Nút tạo       | nút chia "Thêm" gồm chứng từ bán hàng, bán dịch vụ, thu tiền theo hoá đơn, nhập từ Excel                              | một nút "Lập hoá đơn bán"      | Thêm mũi tên: Thu tiền, Nhập từ Excel                               |
| Dòng tổng     | dòng "Tổng" dưới bảng, "Tổng số: 55"                                                                                  | không có, chỉ số trang         | **Lấy** (tổng cả bộ lọc, không chỉ trang đang xem)                  |
| Thao tác dòng | một việc hợp trạng thái (Thu tiền, Phát hành hóa đơn, Xem) và mũi tên: Ghi sổ / Bỏ ghi, Xem, Xóa, Nhân bản, gửi email | không có, phải mở bản ghi      | **Lấy**, chỉ gồm việc erp2 đã có                                    |
| Chọn nhiều    | thanh "Đã chọn 2, Bỏ chọn, Ghi sổ, Bỏ ghi, Xóa"                                                                       | có ô chọn                      | Giữ                                                                 |
| Cột           | menu tiêu đề: sắp xếp, ghim cột, lọc theo cột                                                                         | sắp xếp, cài đặt cột, kéo rộng | Thêm ghim cột                                                       |
| Chưa ghi sổ   | cả dòng chữ cam                                                                                                       | nhãn trạng thái màu            | **Không lấy**                                                       |
| Lưới chi tiết | khung "Chi tiết" dưới danh sách hiện dòng hàng của chứng từ đang chọn                                                 | mở ngăn kéo                    | **Không lấy**: ngăn kéo đã làm việc đó, bảng chính không bị thấp đi |

Ảnh thêm:
[menu dòng](../../storage/ui-workflow/tham-khao-misa/misa-amis-2026-menu-dong.png),
[chọn nhiều và lưới chi tiết (ASP)](../../storage/ui-workflow/tham-khao-misa/misa-asp-ban-hang-chon-dong.png),
[lưới chi tiết (SME)](../../storage/ui-workflow/tham-khao-misa/misa-sme-2021-danh-sach-chi-tiet.jpg),
[menu cột](../../storage/ui-workflow/tham-khao-misa/misa-asp-menu-cot.png),
[bộ lọc](../../storage/ui-workflow/tham-khao-misa/misa-amis-2026-bo-loc.png).

## 5. Màn chứng từ

| MISA AMIS 2026, chứng từ bán hàng                                                  | erp2, lập hoá đơn bán                                                      |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| ![](../../storage/ui-workflow/tham-khao-misa/misa-amis-2026-chung-tu-ban-hang.png) | ![](../../storage/ui-workflow/tham-khao-misa/erp2-hoa-don-ban-tao-moi.png) |

| MISA AMIS 2026, phiếu thu                                                  | erp2, lập chứng từ thanh toán                                             |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| ![](../../storage/ui-workflow/tham-khao-misa/misa-amis-2026-phieu-thu.png) | ![](../../storage/ui-workflow/tham-khao-misa/erp2-thanh-toan-tao-moi.png) |

MISA mở toàn màn hình. Đầu phiếu: tên kèm số, chọn loại nghiệp vụ ngay cạnh tên, chọn Chưa thu tiền / Thu tiền ngay,
"Kiêm phiếu xuất", "Lập kèm hóa đơn"; trái là khách hàng và diễn giải, phải là Ngày hạch toán, Ngày chứng từ, Số chứng
từ; **tổng tiền thanh toán cỡ lớn ở góc phải**. Lưới hàng có tab Hàng tiền, Giá vốn, Phân bổ doanh thu (SME: Hàng tiền,
Thuế, Giá vốn, Thống kê, Khác). Chân: Hủy, Hoãn, Cất, Cất và In. Chế độ xem: ‹ ›, In, Tiện ích, Phát hành hóa đơn, Sửa,
Ghi sổ / Bỏ ghi, Lập phiếu xuất. Phiếu thu: loại ("Thu tiền khách hàng"), người nộp, lý do nộp, "Kèm theo … chứng từ
gốc", tab Hạch toán (Diễn giải, TK Nợ, TK Có, Số tiền).

| Chỗ                                                  | Đề xuất                                                                              |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Toàn màn hình hay ngăn kéo                           | **Không lấy**: giữ ngăn kéo                                                          |
| Tổng tiền lớn ở đầu phiếu                            | **Lấy**, nhất là phiếu thu chi: khi tạo mới khung "Tiền" bên phải đang trống         |
| Nút "+" thêm khách ngay cạnh ô                       | **Lấy**                                                                              |
| Lưu và lập tiếp                                      | **Lấy** (Cất và Thêm, Ctrl Shift S)                                                  |
| Người nộp, lý do nộp, số chứng từ gốc trên phiếu thu | **Lấy** nếu mẫu phiếu thu của thông tư yêu cầu; cần đối chiếu mẫu 01-TT, 02-TT trước |
| Thu tiền ngay trong chứng từ bán                     | Chưa lấy: đổi nghiệp vụ, hệ thống đang theo cách của ERPNext                         |
| Công tắc "Hiển thị tài khoản"                        | Không lấy: đã có tab Bút toán                                                        |

Phím tắt MISA: Ctrl 1 thêm; Ctrl S cất; Ctrl Shift S cất và thêm; Ctrl G ghi sổ; Ctrl P in; Ctrl Shift C nhân bản; Ctrl E
sửa; Ctrl D xoá; Ctrl Insert, Ctrl Delete thêm và xoá dòng; Ctrl Shift V dán từ Excel; F3 tìm hàng; F9 thêm nhanh danh
mục; Alt B, Alt N chứng từ trước, sau; Alt + số đổi tab. erp2 có Ctrl S, Esc.

**Lấy:** F9, Ctrl Shift S, Ctrl Insert, Ctrl Delete, dán từ Excel vào lưới, Alt B và Alt N.

## 6. Trang Báo cáo và trang Danh mục

| MISA AMIS, Báo cáo                                                                    | erp2, Báo cáo                                                  |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| ![](../../storage/ui-workflow/tham-khao-misa/misa-amis-2023-bao-cao-danh-dau-sao.png) | ![](../../storage/ui-workflow/tham-khao-misa/erp2-bao-cao.png) |

| MISA, chọn tham số                                                          | MISA, xem báo cáo S35-DN                                                | erp2, sổ cái                                                  |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------- |
| ![](../../storage/ui-workflow/tham-khao-misa/misa-amis-bao-cao-tham-so.png) | ![](../../storage/ui-workflow/tham-khao-misa/misa-amis-bao-cao-s35.png) | ![](../../storage/ui-workflow/tham-khao-misa/erp2-so-cai.png) |

MISA: tab Tất cả, Báo cáo đã lưu, Lịch gửi định kỳ; ô tìm; cột trái là loại báo cáo (đầu tiên là **Yêu thích**); bên phải
nhóm gập được, hai cột, mỗi dòng có nút xem mẫu và **ngôi sao**. Bấm báo cáo thì hỏi tham số trước ("Chọn tham số": chi
nhánh, kỳ, từ ngày, đến ngày, nhóm hàng) rồi "Xem báo cáo". erp2: một danh sách dài chia mục, có ô tìm, không có sao;
bấm vào là ra báo cáo luôn, tham số nằm trên đầu.

**Lấy:** đánh sao và mục Yêu thích đứng đầu; cột loại báo cáo bên trái để khỏi cuộn. **Không lấy:** hộp tham số chặn
trước (của mình nhanh hơn một bước), nút xem mẫu.

| MISA AMIS, Danh mục                                                       | erp2, Danh mục                                                  |
| ------------------------------------------------------------------------- | --------------------------------------------------------------- |
| ![](../../storage/ui-workflow/tham-khao-misa/misa-amis-2023-danh-muc.png) | ![](../../storage/ui-workflow/tham-khao-misa/erp2-danh-muc.png) |

MISA xếp 3 cột nhóm liên kết chữ, gần như thấy hết trong một màn. erp2 hai cột có biểu tượng, phải cuộn.

**Lấy:** 3 đến 4 cột, chia theo loại (Đối tượng, Hàng hoá, Tài khoản, Chi phí, Ngân hàng, Thuế, Khác) thay vì chia theo
phân hệ.

## 7. Màu, chữ, biểu tượng, mật độ

| MISA AMIS 2026                                                                      | erp2                                                                         |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| ![](../../storage/ui-workflow/tham-khao-misa/misa-amis-2026-ban-hang-danh-sach.png) | ![](../../storage/ui-workflow/tham-khao-misa/erp2-hoa-don-ban-danh-sach.png) |

- MISA: header xanh lá đặc (người dùng đổi được xanh dương, tím, hồng), thanh bên trắng, mục đang chọn nền xanh nhạt chữ
  xanh; nút chính xanh; số chứng từ là liên kết màu; đầu bảng nền xám xanh; có kẻ cột; chữ kiểu Inter; dòng khoảng 27
  đến 33px. Biểu tượng thanh bên nét mảnh, biểu tượng quy trình tô đặc.
- erp2: nền sáng, màu nhấn xanh dương, mỗi phân hệ một tông, dòng 32px, kẻ cột, nhãn trạng thái màu.

Mật độ và bảng đã ngang nhau. **Lấy:** số chứng từ tô màu liên kết để thấy là bấm được. **Không lấy:** màu thương hiệu,
header đặc, hình minh hoạ.

Tuỳ chọn hiển thị của MISA ([màu](../../storage/ui-workflow/tham-khao-misa/misa-amis-2023-thiet-lap-mau.png),
[số dòng mỗi ô](../../storage/ui-workflow/tham-khao-misa/misa-amis-2023-so-dong-moi-o.png)): không cần thêm.

## Thứ tự làm nếu được duyệt

1. Đổi tên (bảng đối chiếu tên). Chỉ sửa chữ, thấy ngay.
2. Thanh phân hệ có tên, hàng tab trong phân hệ, bỏ cột menu.
3. Vẽ lại Quy trình, dải danh mục.
4. Danh sách: dòng tổng, kỳ, thao tác dòng, thẻ tiền.
5. Thêm nhanh, Hay dùng, sắp thứ tự.
6. Tổng quan tài chính; Báo cáo đánh sao; Danh mục dày hơn; phím tắt.

## Đụng quyết định cũ của chủ

| Đề xuất                                            | Quyết định cũ                                                                                 | Mức                                            |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Một cột rộng có tên, bỏ cột menu                   | Khung hai tầng, thanh biểu tượng (2026-11-21, [sidebar.md](sidebar.md))                       | **Đảo**, cần chủ gật                           |
| Hàng tab ngang trong phân hệ                       | [dieu-huong-phan-he.md](dieu-huong-phan-he.md) ghi "không lấy" vì đã có cột menu (2026-12-10) | **Đảo**                                        |
| Tab trạng thái của danh sách thành nút phân đoạn   | Mẫu danh sách đang dùng                                                                       | Đổi, để tránh hai hàng tab                     |
| "Duyệt" thành "Ghi sổ"                             | Bảng chữ trong [i18n-vi.md](../../.agents/rules/i18n-vi.md): Submit là Duyệt (2026-12-02)     | **Đảo** với chứng từ kế toán                   |
| Hay dùng, sắp thứ tự phân hệ                       | Đã hoãn "để sau"                                                                              | Làm sớm hơn                                    |
| Quy trình dùng biểu tượng lớn                      | "Không lấy hình minh hoạ"                                                                     | Vẫn không chép hình, chỉ phóng biểu tượng      |
| Thêm nhanh, thao tác trên dòng, Lưu và lập tiếp    | Kế toán theo ERPNext, không tự thêm nút và luồng (2026-11-30)                                 | Chỉ là lối tắt tới việc đã có; vẫn cần chủ gật |
| Giữ ngăn kéo, không mở toàn màn hình               | Chủ thích ngăn kéo                                                                            | Không đảo                                      |
| Không lấy lưới chi tiết dưới danh sách             | [line-details.md](../../.agents/rules/line-details.md)                                        | Không đảo                                      |
| Giữ kẻ cột, nhãn trạng thái màu, nút không bo tròn | 2026-11-28, 2026-11-21                                                                        | Không đảo                                      |
| Cài đặt hệ thống đứng đầu thanh                    | 2026-11-21                                                                                    | Giữ; MISA để ở bánh răng trên header           |
| Gộp Quỹ và Ngân hàng                               | Đang chờ chủ quyết                                                                            | MISA tách hai                                  |

Không đề xuất nào đụng danh sách thuật ngữ được giữ tiếng Anh. Mọi tính năng đang có (cài đặt cột, kéo rộng cột, bộ lọc
đã lưu, Ctrl K, thu gọn cột) đều giữ.

## Nguồn

Chỉ gồm nguồn đã mở và xem, ngày 2026-12-10. Ảnh ở `storage/ui-workflow/tham-khao-misa/`.

AMIS Kế toán:

- [Cải tiến giao diện](https://helpact.misa.vn/kb/cai-tien-giao-dien-tren-phan-mem-amis-ke-toan/) (ảnh động bảng con, Thêm nhanh, Danh mục, Báo cáo)
- [Giao diện kế toán mới](https://helpact.misa.vn/kb/gioi-thieu-giao-dien-ke-toan-moi/)
- [Điểm thay đổi trên giao diện mới](https://amis.misa.vn/286927/gioi-thieu-cac-diem-thay-doi-tren-giao-dien-moi-cua-amis-ke-toan/)
- [Bán hàng hoá, dịch vụ trong nước](https://helpact.misa.vn/kb/banhanghoa_dichvu_trongnuoc/)
- [Xoá chứng từ](https://helpact.misa.vn/kb/lam-the-nao-de-xoa-chung-tu-tren-amis-ke-toan/)
- [Tuỳ chọn hiển thị thanh phân hệ](https://helpact.misa.vn/kb/cho-phep-nguoi-dung-gui-gop-y-tren-giao-dien-tuy-chon-hien-thi-thanh-phan-he/)
- [Bảng phím tắt](https://helpact.misa.vn/kb/bang_phim_tat/) và [bài 79481](https://helpact.misa.vn/?p=79481) (hai bài ghi khác phím "Cất và in")
- [Thu khác bằng tiền mặt](https://helpact.misa.vn/kb/thu-khac-bang-tien-mat/), [Khách hàng ứng trước](https://helpact.misa.vn/kb/khach_hang_ung_truoc_tien_mua_hang_bang_tien_mat/)
- [Sổ chi tiết bán hàng](https://helpact.misa.vn/kb/bao-cao-so-chi-tiet-ban-hang-mau-che-do/), [bài 74321](https://helpact.misa.vn/?p=74321), [bài 76741](https://helpact.misa.vn/?p=76741)
- [Tra cứu báo cáo kèm số hiệu mẫu](https://help.amis.vn/kb/tra_cuu_bao_cao_misa_sme_net_2012_tren_amis_vnke_toan_2_0)
- Video: [giao diện mới, 2026-08-04](https://www.youtube.com/watch?v=W_Sogql55iI), [tham quan giao diện, 2023-11-30](https://www.youtube.com/watch?v=kt1JvuBKeOk)

ASP: [Giao diện mới MISA ASP Kế toán](https://helpasp.misa.vn/accounting/kb/gioi-thieu-giao-dien-moi-cua-phan-mem-misa-asp-ke-toan/)

SME: [Bán hàng xuất khẩu](https://helpsme.misa.vn/2026/kb/banhang_xuatkhau/) (trang bản 2026 nhưng ảnh từ thời SME 2017,
2019), [video bán hàng SME.NET 2021](https://www.youtube.com/watch?v=kg-Aq-BNVrs)

Phần mềm khác (chỉ lấy tên gọi, không có ảnh giao diện):
[FAST Accounting 11, hướng dẫn sử dụng](http://dl2.fast.com.vn/fast_accounting/docs/Tai-lieu-HDSD-FA11.pdf),
[giới thiệu Fast Accounting Online 2026](https://faonline.vn/wp-content/uploads/2023/09/2026-Tai-lieu-gioi-thieu-FAO-full.pdf),
[BRAVO vốn bằng tiền](https://www.bravo.com.vn/bravo/bravo-erp-vn/ke-toan-von-bang-tien-tren-phan-mem-ke-toan-bravo/),
[BRAVO 8, tài chính kế toán](https://www.bravo.com.vn/bravo/bravo-erp-vn/nhung-diem-moi-cua-phan-he-quan-ly-tai-chinh-ke-toan-tren-bravo-8/)

Không lấy được:

- **SME bản web mới:** tìm không ra bài hay ảnh nào xác định được là bản này (chỉ thấy địa chỉ nội bộ
  `smecloud.misa.local` trong một ảnh động).
- **Ảnh thật của SME 2026 cài máy:** [video 2025-12-09](https://www.youtube.com/watch?v=UvHaYNXB018) chỉ có hoạt hình.
  Ảnh SME trong tài liệu là bản 2021 trở về trước.
- Bảng con khi rê chuột trên giao diện trắng 2026.
