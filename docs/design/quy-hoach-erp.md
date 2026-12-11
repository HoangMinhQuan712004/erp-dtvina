# Quy hoạch sắp xếp và gộp điều hướng của erp2 (khung ERP)

Bản nháp đang làm, 2026-12-10. Chủ dự án yêu cầu: "nó liên quan tới hết tất cả module và màn, nên tôi cần kĩ, chủ yếu về
cách sắp xếp và gộp". Tài liệu này đi theo năm bước: người dùng và việc; tần suất từng trang; tham khảo; luật sắp xếp;
đếm số lần bấm. Xong mới vẽ khung và mockup.

Đã chốt với chủ:

- erp2 là ERP, không phải phần mềm riêng cho kế toán.
- Menu hai lớp. Lớp ngoài chỉ có phân hệ; lớp trong là cột menu của phân hệ.
- Thiết lập của phân hệ nào thì nằm trong phân hệ đó. Cài đặt hệ thống chỉ giữ phần dùng chung và phần kỹ thuật.
- Nhóm gì, đặt ở đâu thì **bám ERPNext và MISA** (chủ, 2026-12-10: "mục tiêu là nhóm và để nó ở chỗ mới hợp lý hơn,
  bạn nên tham khảo và bám vào erpnext và misa"). ERPNext cho cây phân hệ, các nhóm trong cột và chỗ đặt từng trang
  (đọc thẳng tệp sidebar trong mã nguồn). MISA cho tên tiếng Việt và cách gộp quen với kế toán Việt (Tổng hợp, Thu nợ,
  Số dư ban đầu). Chỗ hai bên khác nhau thì lấy ERPNext, trừ tên gọi. Odoo, Business Central và các nguồn khác chỉ để
  đối chứng.

## 1. Người dùng và việc của họ

Tần suất: **N** hằng ngày, **T** hằng tuần, **Th** cuối tháng, **Nă** cuối năm hoặc giữa niên độ, **K** khi khởi tạo hoặc
lâu lâu mới sửa, **H** hiếm (sửa lỗi, kỹ thuật).

| Vai trò            | Việc chính (tần suất)                                                                                                                                        | Phân hệ chính      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------ |
| Nhân viên bán hàng | Lập hoá đơn bán (N); tra khách hàng, mặt hàng, bảng giá (N); xem khách còn nợ bao nhiêu (N); nhắc nợ (T)                                                     | Bán hàng           |
| Nhân viên mua hàng | Lập hoá đơn mua (N); tra nhà cung cấp, mặt hàng (N); xem còn nợ nhà cung cấp (T)                                                                             | Mua hàng           |
| Thủ kho            | Tra mặt hàng, kho (N); sau này phiếu nhập, xuất, chuyển, kiểm kê                                                                                             | Kho                |
| Thủ quỹ            | Lập phiếu thu, phiếu chi (N); xem tồn quỹ (N)                                                                                                                | Kế toán (Tiền)     |
| Kế toán ngân hàng  | Nhập sao kê, giao dịch ngân hàng (N); đối chiếu ngân hàng (T, Th)                                                                                            | Kế toán (Tiền)     |
| Kế toán công nợ    | Thu tiền, trả tiền theo hoá đơn (N); đối trừ công nợ (N, T); tuổi nợ (T); sổ chi tiết, tổng hợp công nợ (Th)                                                 | Kế toán, Bán, Mua  |
| Kế toán tổng hợp   | Phiếu kế toán (N); phân bổ chi phí, khấu hao, đánh giá lại tỷ giá (Th); kết chuyển, khoá sổ (Th); sổ cái, cân đối phát sinh (Th); tờ khai GTGT (Th hoặc quý) | Kế toán            |
| Kế toán trưởng     | Duyệt chứng từ (N, trong Hộp thư); báo cáo tài chính (Nă, giữa niên độ); sổ sách (Th); năm tài chính, thiết lập kế toán (K)                                  | Kế toán, Hộp thư   |
| Giám đốc           | Duyệt (N); tổng quan tiền, công nợ, kết quả kinh doanh (T); báo cáo quản trị (Th)                                                                            | Trang chủ, Kế toán |
| Quản trị hệ thống  | Người dùng, vai trò, tổ chức (K); quy trình duyệt, đánh số, mẫu in, thông báo (K); AI, plugin, hạ tầng (H)                                                   | Cài đặt            |

Nhận xét rút ra:

- Mỗi người làm hằng ngày chỉ 3 đến 6 màn. Những màn đó phải tới được bằng **một lần bấm** từ cột menu của phân hệ.
- Việc cuối tháng của kế toán tổng hợp là một **chuỗi có thứ tự**: phân bổ, khấu hao, đánh giá lại tỷ giá, kết chuyển,
  khoá sổ, rồi lên sổ và báo cáo. Nên đặt gần nhau, theo đúng thứ tự đó.
- Thứ dùng chung nhiều nhất là **Khách hàng, Nhà cung cấp, Mặt hàng**. Người bán, người mua, kế toán đều tra hằng ngày.
- Thiết lập và danh mục phụ (loại tài khoản ngân hàng, hệ số ca, nhóm đơn vị tính…) chỉ đụng **khi khởi tạo**. Không cần
  chiếm chỗ trong cột.

## 2. Tần suất của từng trang hiện có

Kiểm kê từ `client/lib/module-map.ts` và trang Cài đặt: 131 trang nghiệp vụ, 10 trang chủ phân hệ, khoảng 30 trang cài đặt.
Mặt hàng và Nhóm hàng đang có hai đường dẫn (`/sales/items` và `/stock/items`) cho cùng một danh mục.

### Tiền và ngân hàng

- N: Chứng từ thanh toán (phiếu thu, phiếu chi), Giao dịch ngân hàng
- T: Nhập sao kê, Đối chiếu ngân hàng
- Th: Báo cáo đối chiếu ngân hàng, Ngày tiền về
- K: Tài khoản ngân hàng, Ngân hàng, Hình thức thanh toán, Luật giao dịch ngân hàng, Loại và Phân loại tài khoản ngân hàng,
  Số dư cuối kỳ theo sao kê
- Thỉnh thoảng: Yêu cầu thanh toán, Bảo lãnh ngân hàng

### Bán hàng

- N: Hoá đơn bán, Khách hàng, Mặt hàng
- T: Tuổi nợ phải thu, Phiếu nhắc nợ, Bảng giá
- Th: Chạy thuê bao, Thuê bao
- K: Nhóm khách hàng, Nhóm hàng, Khu vực, Phân khúc thị trường, Ngành, Gói thuê bao, Loại nhắc nợ

### Mua hàng

- N: Hoá đơn mua, Nhà cung cấp, Mặt hàng
- T: Tuổi nợ phải trả
- K: Nhóm nhà cung cấp

### Kho

- N: Mặt hàng, Kho
- K: Nhóm hàng, Đơn vị tính, Nhóm đơn vị tính

### Tài sản

- Th: Tài sản cố định (xem, khấu hao), Sổ khấu hao tài sản
- Thỉnh thoảng: Điều chuyển, Đánh giá lại, Sửa chữa, Vốn hoá, Bảo trì tài sản, Nhật ký bảo trì; Sổ tài sản cố định; Khấu hao
  và số dư tài sản
- K: Nhóm tài sản, Vị trí, Hệ số ca, Đội bảo trì, Phân ca khấu hao

### Thuế

- Th (hoặc quý): Tờ khai thuế GTGT, Bảng kê hoá đơn theo thuế suất
- K: Mẫu thuế bán hàng, Mẫu thuế mua hàng, Mẫu thuế theo mặt hàng, Nhóm thuế, Luật thuế

### Tổng hợp

- N: Phiếu kế toán, Đối trừ công nợ
- Th: Chạy phân bổ, Đánh giá lại chênh lệch tỷ giá, Kết chuyển cuối kỳ, Khoá sổ (đang ở Cài đặt › Kế toán)
- Thỉnh thoảng: Gỡ đối trừ, Tiến trình đối trừ tự động, Lặp lại tự động, Phân bổ trung tâm chi phí
- K: Công nợ đầu kỳ, Tài khoản kế toán (Hệ thống tài khoản), Nhóm tài khoản, Trung tâm chi phí, Năm tài chính, Kỳ kế toán,
  Chiều kế toán, Bộ lọc chiều kế toán, Dự án, Mẫu bút toán
- H: Ghi lại sổ cái, Ghi lại sổ công nợ, Gộp tài khoản, Hàng đợi duyệt phiếu

### Ngân sách

- K: Ngân sách
- Th: Ngân sách và thực tế

### Báo cáo

- Th: Sổ cái chi tiết, Bảng cân đối số phát sinh, Sổ nhật ký, Sổ chi tiết công nợ, Tổng hợp công nợ
- Nă (và giữa niên độ): các mẫu B01, B02, B03, B09 theo chế độ của công ty. Mỗi công ty chỉ thấy một chế độ: Thông tư 99
  có 6 mẫu năm cộng 6 mẫu giữa niên độ; Thông tư 133 có 8 mẫu.
- Thỉnh thoảng: Bảng cân đối kế toán, Lãi lỗ, Lưu chuyển tiền tệ (bản quản trị), Chỉ số tài chính, Lãi gộp và lãi ròng, Khả
  năng sinh lời, Số dư theo chiều, Kiểm sổ, Lần chạy báo cáo
- K: Khuôn báo cáo

### Danh mục dùng chung

- K: Tiền tệ, Tỷ giá, Sổ tài chính, Điều khoản thanh toán, Mẫu điều khoản thanh toán, Điều khoản và điều kiện, Đầu thư, Tiêu
  đề in, Ngôn ngữ in, Quốc gia

### Cài đặt

- K: Công ty, Thiết lập kế toán, Nạp hệ thống tài khoản, Tỷ giá (thiết lập), Email báo cáo; Cài đặt chung (Hệ thống, Bán
  hàng, Mua hàng, Kho); Tổ chức, Người dùng, Vai trò; Quy trình, Tác vụ định kỳ, Đánh số chứng từ, Mẫu in, Thông báo, Nhập
  và xuất Excel
- Thỉnh thoảng: Nhật ký
- H: Xác thực, API key, Agent, Dịch vụ mô hình, Runner, Skill, Mức sử dụng, Việc nền, Lưu trữ tệp, Trình duyệt cơ sở dữ
  liệu, Plugin

Tổng kết theo tần suất: chỉ khoảng **20 trang** là việc hằng ngày hoặc hằng tuần. Khoảng **25 trang** là việc cuối tháng,
cuối năm. Hơn **80 trang** là khởi tạo, thỉnh thoảng hoặc hiếm. Cột menu hiện liệt kê ngang hàng cả ba loại, đó là lý do
nó dài và rối.

## 3. Tham khảo

Chi tiết và ảnh ở [tham-khao-sap-xep-erp.md](tham-khao-sap-xep-erp.md). Nguồn: ERPNext bản chạy trên máy, Odoo 18,
Business Central, Zoho Books, NetSuite, MISA, Linear, Stripe. Những điều đa số cùng làm và erp2 lấy:

1. Lớp ngoài chia theo nghiệp vụ; tìm kiếm, thông báo, tài khoản đứng ngoài dãy phân hệ.
2. Trong phân hệ: việc hằng ngày trước, báo cáo sau, cấu hình cuối cùng. ERPNext vừa mở chỉ thấy 11 đến 13 dòng, phần
   còn lại gập.
3. Menu ngắn nhưng **có một nơi liệt kê đủ**: trang chủ phân hệ (ERPNext), trang báo cáo (Zoho, NetSuite, MISA), ô tìm
   kiếm (Ctrl K, Tell Me).
4. Đối tượng dùng hằng ngày lặp ở mọi phân hệ cần nó, cùng một màn; danh mục thuần thiết lập chỉ có một chỗ. ERPNext:
   mở Khách hàng từ Kế toán thì vẫn ở Kế toán; mở không kèm phân hệ thì về phân hệ chủ (Bán hàng).
5. Việc cuối kỳ là việc làm của kế toán, gọi đúng tên việc, không nằm trong thiết lập.
6. Menu lọc theo quyền; nhóm rỗng và phân hệ rỗng không hiện.

### Bám ERPNext và MISA: đã đọc gì, lấy gì

ERPNext, đọc trong `erpnext/*/sidebar/*/*.json` và `erpnext/workspace_sidebar/*.json`:

| Phân hệ ERPNext | Mục phẳng                                                                                                          | Nhóm gập                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| Accounts        | Dashboard, Chart of Accounts, Sales Invoice, Purchase Invoice, Payment Entry, Journal Entry                        | Reports, Banking, Taxes, Budgeting, Setup  |
| Buying          | Dashboard, Supplier, Material Request, RFQ, Supplier Quotation, Purchase Order, Purchase Receipt, Purchase Invoice | Reports, Items, Setup                      |
| Selling         | Dashboard, Customer, Quotation, Sales Order, Delivery Note, Sales Invoice                                          | Reports, Items, POS, Setup                 |
| Stock           | Dashboard, Item, Warehouse, Material Request, Stock Entry, Stock Reconciliation, Purchase Receipt, Delivery Note   | Reports, Tools, Serial & Batch, Setup      |
| Assets          | Dashboard, Asset, Depreciation Schedule, Asset Movement, Fixed Asset Register                                      | Reports, Value Changes, Maintenance, Setup |

- Thứ tự phân hệ trên trang chủ ERPNext: Accounting, Buying, Selling, Stock, Assets, rồi Manufacturing, Projects…;
  ERPNext Settings ở cuối.
- Nhóm Setup của từng phân hệ gộp **cả danh mục phân loại lẫn trang Settings**: Accounts Setup có Company, Fiscal Year,
  Chart of Cost Centers, Accounting Dimension, Mode of Payment, Payment Terms Template, Currency Exchange, Accounts
  Settings; Selling Setup có Customer Group, Territory, Sales Person, Selling Settings. Không có nhóm "Danh mục" riêng.
- Danh mục chính của phân hệ đứng phẳng (Customer, Supplier, Item, Warehouse, Asset). Mặt hàng có ở ba phân hệ; Sales
  Invoice có ở cả Accounts và Selling; Purchase Invoice ở cả Accounts và Buying; Purchase Receipt ở Buying và Stock.
- Không có nhóm "Cuối kỳ". Payment Reconciliation, Period Closing Voucher, Exchange Rate Revaluation nằm ở trang chủ
  Accounting và workspace Invoicing, không phải một chuỗi trong cột.
- Phân bổ trung tâm chi phí (Cost Center Allocation) nằm trong Budgeting.

MISA, từ [tham-khao-misa.md](tham-khao-misa.md):

- Phân hệ: Tiền mặt, Tiền gửi, Mua hàng, Bán hàng, Quản lý hoá đơn, Kho, Công cụ dụng cụ, Tài sản cố định, Tiền lương,
  Thuế, Giá thành, Tổng hợp, Ngân sách, Báo cáo, Danh mục, Số dư ban đầu. Mua đứng trước Bán; Tài sản cố định là phân hệ
  riêng; **Tổng hợp** gom việc kế toán chung và cuối kỳ (chứng từ nghiệp vụ khác, phân bổ, đánh giá lại ngoại tệ, kết
  chuyển lãi lỗ, khoá sổ).
- Bán hàng có Trả lại hàng bán, **Thu nợ**; Mua hàng có Trả lại hàng mua. Đối trừ chứng từ nằm trong Tiện ích của Bán
  hàng và Mua hàng. Khách hàng, Hàng hoá dịch vụ có ở cả Bán và Mua.
- Menu bánh răng gom Quản lý danh mục, Nhập số dư ban đầu, Công ty của bạn, Thiết lập vào **một chỗ**.

Hai bên cùng làm, erp2 lấy: Tài sản là phân hệ riêng; Mua, Bán, Kho, Tài sản theo thứ tự đó; danh mục phân loại và
thiết lập ở chung một chỗ; danh mục chính đứng phẳng; hoá đơn và mặt hàng hiện ở mọi phân hệ cần. Hai bên khác nhau:
Tiền và Thuế (MISA tách phân hệ, ERPNext để nhóm trong Accounts) lấy ERPNext; Đối trừ chứng từ (MISA ở Bán và Mua,
ERPNext ở phía kế toán) lấy ERPNext, vì erp2 làm kế toán theo ERPNext; việc cuối kỳ lấy tên và cách gom **Tổng hợp** của
MISA, vì ERPNext không có nhóm nào cho chúng trong cột.

## 4. Luật sắp xếp và gộp

**L1. Lớp ngoài.** Ba ô cố định ở đầu (Tìm kiếm, Hộp thư, Trang chủ), một vạch, rồi các phân hệ
theo thứ tự trang chủ ERPNext: **Kế toán, Mua hàng, Bán hàng, Kho, Tài sản**; sau này Sản xuất, Dự án, Nhân sự chen vào
đúng chỗ ERPNext đặt chúng. Mua trước Bán, Tài sản sau Kho là chỗ ERPNext và MISA cùng làm. Cài đặt hệ thống ở cuối
thanh. Bỏ các ô Quỹ và ngân hàng, Thuế, Tổng hợp, Ngân sách, Báo cáo, Danh mục; Tài sản cố định giữ ô riêng, đổi tên
thành **Tài sản**. Phân hệ gọi là **"Kế toán"** ở mọi chỗ (thanh, cột, breadcrumb), không dùng hai tên. Công cụ dụng cụ
(MISA có) chỉ thêm vào Tài sản khi làm, không dựng trước.

**L2. Khuôn cột, giống nhau ở mọi phân hệ.** Theo thứ tự:

1. Tổng quan (trang chủ phân hệ): sơ đồ quy trình, việc cần chú ý, mới cập nhật. Chủ 2026-12-11 chê Tổng quan nhồi mọi
   thứ và lần lượt bỏ: danh sách trang ("Mọi lối vào", Chứng từ, Công cụ, Danh mục), các ô số liệu, ba nút tạo nhanh và
   cột báo cáo. Sơ đồ vẽ kiểu MISA (mỗi luồng một thẻ, biểu tượng lớn có tên bên dưới); Cần chú ý và Mới cập nhật ở cột
   phải trên màn rộng, trên điện thoại Cần chú ý lên đầu.
2. Mục phẳng, như ERPNext: danh mục chính của phân hệ trước (Nhà cung cấp, Khách hàng, Mặt hàng, Tài sản cố định), rồi
   chứng từ hằng ngày theo dòng chảy. Riêng Kế toán theo đúng ERPNext Accounts: Hệ thống tài khoản, Hoá đơn bán, Hoá đơn
   mua, Thu, chi tiền, Phiếu kế toán.
3. Nhóm chuyên đề, lấy tên nhóm của ERPNext, gọi bằng tiếng Việt: Kế toán có Ngân hàng, Thuế, Tổng hợp, Ngân sách;
   Bán hàng có Mặt hàng, Thuê bao; Mua hàng có Mặt hàng; Tài sản có Thay đổi giá trị, Bảo trì. Mỗi nhóm chứa việc của
   chuyên đề đó **và danh mục riêng của nó** (tài khoản ngân hàng nằm trong Ngân hàng, mẫu thuế nằm trong Thuế), như
   Banking và Taxes của ERPNext.
4. Báo cáo: tối đa 6 báo cáo hay xem của phân hệ, dòng cuối "Tất cả báo cáo" mở trang báo cáo đã lọc theo phân hệ.
5. Thiết lập, đứng cuối, như nhóm Setup của ERPNext và menu bánh răng của MISA: đầu nhóm là trang thiết lập của
   phân hệ (Kế toán thêm Số dư ban đầu); dưới vạch "Danh mục" là danh mục phân loại lâu lâu mới sửa; Kế toán thêm vạch
   "Công cụ sửa sổ". Không còn nhóm "Danh mục" riêng.

**Chủ chốt 2026-12-11: cột chỉ hiện dòng nhóm.** Trong cột, mục 3, 4, 5 ở trên mỗi nhóm là **một dòng** (biểu tượng, tên,
dấu ›); không con số, không thả xuống, không liệt kê mục con. Rê chuột vào dòng đó thì hiện bảng các mục của riêng nhóm,
cùng kiểu với bảng con trên thanh (tiêu đề phụ, chia cột khi dài). Nhóm nào chỉ có một mục thì không làm nhóm, mục đó
đứng phẳng.

**L3. Tần suất quyết định chỗ, nghĩa quyết định nhóm.** Hằng ngày hoặc hằng tuần: phẳng. Cuối tháng, cuối năm: nhóm
chuyên đề hoặc Báo cáo. Khởi tạo: Thiết lập (vạch Danh mục). Hiếm, kỹ thuật: Thiết lập › Công cụ sửa sổ, và Ctrl K. Không
bao giờ đưa một trang vào nhóm sai nghĩa chỉ để cột ngắn lại (bản mockup trước đưa Yêu cầu thanh toán vào "Tiện ích" là
sai luật này).

**L4. Thứ dùng chung: một màn, nhiều lối vào.** Mỗi thứ có đúng một phân hệ chủ:

| Thứ                                    | Phân hệ chủ | Có lối vào ở                                                       |
| -------------------------------------- | ----------- | ------------------------------------------------------------------ |
| Khách hàng                             | Bán hàng    | Bán hàng (phẳng)                                                   |
| Nhà cung cấp                           | Mua hàng    | Mua hàng (phẳng)                                                   |
| Mặt hàng                               | Kho         | Kho (phẳng), Bán hàng và Mua hàng (nhóm Mặt hàng)                  |
| Nhóm hàng                              | Kho         | Kho (Thiết lập), Mua hàng (nhóm Mặt hàng)                          |
| Hoá đơn bán                            | Bán hàng    | Bán hàng, Kế toán (phẳng cả hai)                                   |
| Hoá đơn mua                            | Mua hàng    | Mua hàng, Kế toán (phẳng cả hai)                                   |
| Thu nợ                                 | Kế toán     | Bán hàng (phẳng): trang Thu, chi tiền lọc sẵn phiếu thu khách hàng |
| Điều khoản thanh toán                  | Kế toán     | Kế toán (Thiết lập)                                                |
| Báo cáo công nợ (tuổi nợ, sổ chi tiết) | Kế toán     | Bán hàng (phải thu), Mua hàng (phải trả)                           |
| Công ty                                | Cài đặt     | Cài đặt (Công ty và con người), Kế toán (Thiết lập)                |

Bảng này theo đúng chỗ ERPNext lặp: Khách hàng và Nhà cung cấp không có trong cột Accounts nên không lặp ở Kế toán (mở từ
hoá đơn, hoặc Ctrl K); Payment Terms Template chỉ nằm trong Accounts Setup. "Thu nợ" lấy từ Bán hàng của MISA. "Trả tiền
nhà cung cấp" bỏ, vì Mua hàng của cả ERPNext lẫn MISA đều không có.

Mở từ phân hệ nào thì thanh tô sáng phân hệ đó, cột là cột của phân hệ đó, breadcrumb ghi phân hệ đó (như ERPNext). Mở
từ Ctrl K, thông báo, liên kết trong chứng từ thì về phân hệ chủ. Đường dẫn URL, route id và quyền trang giữ nguyên.

**L5. Báo cáo: một trang chung, nhiều cửa.** Một trang báo cáo có ô tìm, ngôi sao, cột loại báo cáo. Mỗi phân hệ mở nó đã
lọc đúng loại của mình. Người đánh sao thì báo cáo đó lên mục Yêu thích đầu trang. Công ty theo Thông tư 99 không thấy
mẫu Thông tư 133 và ngược lại (như hiện nay).

**L6. Thiết lập.** Thiết lập của phân hệ nằm cuối cột phân hệ đó, và chỉ ở đó. Cài đặt hệ thống chỉ còn phần dùng chung
và kỹ thuật: từ 2026-12-12 (chủ, [cai-dat-gon.md](cai-dat-gon.md)) là 11 dòng phẳng chia ba khối, không nhóm, không bảng
bung, tối đa 12 dòng (test chặn). Nhóm "Thiết lập theo phân hệ" bỏ ngày 2026-12-11; Ctrl K và ô tìm ở trang Cài đặt hệ thống vẫn tìm ra các trang đó. Trang
thiết lập vẫn giữ đường dẫn dưới `/settings`; chỉ chỗ hiện trong menu đổi. AGENTS.md đang ghi mọi màn quản trị chỉ nằm
trong System settings: khi làm phải ghi ngoại lệ do chủ ra lệnh vào `.agents/rules/shell.md`.

**L7. Tổng hợp.** Nhóm "Tổng hợp" của Kế toán lấy tên và cách gom của phân hệ Tổng hợp trong MISA. Trên cùng là đối trừ
(Đối trừ chứng từ, Bỏ đối trừ, Đối trừ tự động) và Lặp lại tự động; dưới vạch "Cuối kỳ" là chuỗi xếp đúng thứ tự làm:
Chạy phân bổ, Đánh giá lại tỷ giá, Kết chuyển cuối kỳ, Khoá sổ. Khoá sổ chuyển từ Cài đặt sang đây. Phiếu kế toán vẫn
đứng phẳng như Journal Entry của ERPNext, dù MISA để chứng từ nghiệp vụ khác trong Tổng hợp.

**L8. Quyền.** Mục không được mở thì không hiện; nhóm rỗng không hiện; phân hệ rỗng không có ô trên thanh. Người chỉ có
một phân hệ đăng nhập xong vào thẳng Tổng quan của phân hệ đó.

**L9. Mở nhóm (chủ 2026-12-11, thay luật nhóm luôn mở).** Máy tính: rê chuột, bấm hoặc Enter vào dòng nhóm mở bảng bên
phải cột; Esc hoặc rời chuột thì tắt. Ngăn kéo máy tính bảng và tấm trượt điện thoại: chạm dòng nhóm thì nội dung trượt
sang danh sách của nhóm, đầu danh sách có nút "‹ tên phân hệ" để quay lại. Dòng nhóm chứa trang đang mở sáng lên, trong
bảng hay danh sách trang đó cũng sáng. Riêng cột Cài đặt hệ thống từ 2026-12-12 không có dòng nhóm nào: 11 dòng phẳng, một vạch giữa các khối
([cai-dat-gon.md](cai-dat-gon.md)); bánh răng bung ra đúng 11 dòng ấy. Không có gì phải nhớ trạng thái.

**L10. Thiết bị.** Từ 1280px: hai lớp như trên. 768 đến 1279px: thanh luôn hiện, cột mở thành ngăn kéo khi chạm biểu
tượng (luật Tablet layout hiện hành). Điện thoại: một tấm trượt, hàng phân hệ ở trên, cột menu của phân hệ đang đứng ở
dưới (luật Phone navigation hiện hành, đúng cách ERPNext làm).

## 5. Cột menu từng phân hệ theo luật

Dấu ▸ là một nhóm (từ 2026-12-11 không gập nữa; các số dòng và số lần bấm mở nhóm trong tài liệu này là của lúc nhóm còn gập). Trong ngoặc sau tên nhóm là nhóm tương ứng bên ERPNext hoặc MISA.

**Kế toán (12)**, theo ERPNext Accounts:

- Tổng quan
- Hệ thống tài khoản; Hoá đơn bán; Hoá đơn mua; Thu, chi tiền; Phiếu kế toán (đúng sáu mục phẳng của Accounts)
- ▸ Ngân hàng (Banking; MISA Tiền gửi): Giao dịch ngân hàng, Nhập sao kê, Đối chiếu ngân hàng, Ngày tiền về, Yêu cầu
  thanh toán, Bảo lãnh ngân hàng; vạch Danh mục: Tài khoản ngân hàng, Ngân hàng, Luật giao dịch ngân hàng, Loại tài khoản
  ngân hàng, Phân loại tài khoản ngân hàng, Số dư theo sao kê
- ▸ Thuế (Taxes; MISA Thuế): Tờ khai thuế GTGT, Bảng kê hoá đơn theo thuế suất; vạch Danh mục: Mẫu thuế bán hàng, Mẫu thuế
  mua hàng, Mẫu thuế theo mặt hàng, Nhóm thuế, Luật thuế
- ▸ Tổng hợp (MISA Tổng hợp): Đối trừ chứng từ, Bỏ đối trừ, Đối trừ tự động, Lặp lại tự động; vạch Cuối kỳ: Chạy phân bổ,
  Đánh giá lại tỷ giá, Kết chuyển cuối kỳ, Khoá sổ
- ▸ Ngân sách (Budgeting): Ngân sách, Phân bổ trung tâm chi phí, Ngân sách và thực tế
- ▸ Báo cáo (Reports): các mẫu B01, B02, B03, B09 của chế độ công ty, Sổ nhật ký chung, Sổ chi tiết các tài khoản, Bảng cân
  đối số phát sinh, Tất cả báo cáo
- ▸ Thiết lập (Setup; MISA menu bánh răng): Thiết lập kế toán (các tab Công ty, Thiết lập, Nạp hệ thống tài khoản, Tỷ giá,
  Email báo cáo), Số dư ban đầu (hiện là Công nợ đầu kỳ); vạch Danh mục: Năm tài chính, Kỳ kế toán, Trung tâm chi phí, Dự
  án, Chiều kế toán, Bộ lọc chiều kế toán, Nhóm tài khoản, Sổ tài chính, Mẫu bút toán, Hình thức thanh toán, Điều khoản
  thanh toán, Mẫu điều khoản thanh toán, Tiền tệ, Tỷ giá; vạch Công cụ sửa sổ: Ghi lại sổ cái, Ghi lại sổ công nợ, Gộp
  tài khoản, Hàng đợi duyệt phiếu

Vừa mở: Tổng quan, 5 mục phẳng, 6 nhóm = **12 dòng**. Tài sản ra phân hệ riêng nên cột ngắn hơn bản trước một dòng dù
thêm hai hoá đơn.

**Mua hàng (7)**, theo ERPNext Buying: Tổng quan; Nhà cung cấp; Hoá đơn mua; Trả lại hàng mua (MISA); ▸ Mặt hàng (Items:
Mặt hàng, Nhóm hàng); ▸ Báo cáo (Tuổi nợ phải trả, Sổ chi tiết công nợ nhà cung cấp, Tổng hợp công nợ phải trả, Tất cả
báo cáo); ▸ Thiết lập (Thiết lập mua hàng; vạch Danh mục: Nhóm nhà cung cấp). Lộ trình theo ERPNext: Đơn mua hàng, Phiếu
nhập mua chen giữa Nhà cung cấp và Hoá đơn mua.

**Bán hàng (10)**, theo ERPNext Selling: Tổng quan; Khách hàng; Hoá đơn bán; Trả lại hàng bán (MISA); Thu nợ (MISA, trang
Thu, chi tiền lọc sẵn); Phiếu nhắc nợ; ▸ Mặt hàng (Items: Mặt hàng, Bảng giá); ▸ Thuê bao (Thuê bao, Chạy thuê bao, Gói
thuê bao); ▸ Báo cáo (Tuổi nợ phải thu, Sổ chi tiết công nợ khách hàng, Tổng hợp công nợ phải thu, Tất cả báo cáo);
▸ Thiết lập (Thiết lập bán hàng; vạch Danh mục: Nhóm khách hàng, Khu vực, Phân khúc thị trường, Ngành, Loại nhắc nợ). Lộ
trình: Báo giá, Đơn hàng bán, Phiếu giao hàng chen giữa Khách hàng và Hoá đơn bán.

**Kho (4)**, theo ERPNext Stock: Tổng quan; Mặt hàng; Kho; ▸ Thiết lập (Thiết lập kho; vạch Danh mục: Nhóm hàng, Đơn vị tính, Nhóm
đơn vị tính). Phiếu nhập, xuất, chuyển kho, kiểm kê, thẻ kho đứng phẳng sau Kho khi làm (lộ trình), không dựng
trước.

**Tài sản (8)**, theo ERPNext Assets và phân hệ Tài sản cố định của MISA: Tổng quan; Tài sản cố định; Điều chuyển tài sản;
Phân ca khấu hao; ▸ Thay đổi giá trị (Value Changes: Đánh giá lại tài sản, Vốn hoá tài sản); ▸ Bảo trì (Maintenance: Bảo
trì tài sản, Nhật ký bảo trì, Sửa chữa tài sản, Đội bảo trì); ▸ Báo cáo (Sổ tài sản cố định, Sổ khấu hao tài sản, Khấu
hao và số dư tài sản, Tất cả báo cáo); ▸ Thiết lập (Nhóm tài sản, Vị trí, Hệ số ca). Hạch toán tài sản
vẫn ra Sổ cái của Kế toán như hiện nay; chỉ chỗ trong menu đổi.

**Cài đặt hệ thống** (làm lại 2026-12-11), theo phân hệ Setup của ERPNext (Company, Users đứng phẳng, còn lại là nhóm):

- Đầu cột "Cài đặt hệ thống" bấm được, mở trang Cài đặt hệ thống; không có dòng Tổng quan
- Công ty; Tổ chức; Người dùng; Vai trò
- ▸ Chứng từ và in ấn: Quy trình duyệt, Đánh số chứng từ, Điều khoản và điều kiện, Mẫu in, Đầu thư, Tiêu đề in, Ngôn
  ngữ in
- ▸ Dùng chung: Định dạng số, Quốc gia, Thông báo, Nhập và xuất Excel, Nhật ký
- ▸ AI: Agent, Dịch vụ mô hình, Runner, Skill, Mức sử dụng AI
- ▸ Kỹ thuật: vạch Bảo mật (Xác thực, API key); vạch Hạ tầng (Tác vụ định kỳ, Việc nền, Lưu trữ tệp, Cơ sở dữ liệu,
  Plugin)

Trang Công ty mở từ đây thì vẫn đứng trong Cài đặt hệ thống; mở từ Kế toán thì đứng trong Kế toán. "Cài đặt chung"
không còn: phần Hệ thống thành Thiết lập hệ thống, ba phần còn lại về ba phân hệ.

## 6. Đếm số lần bấm

Đếm từ một phân hệ khác, bấm chuột (không dùng Ctrl K, không dùng bảng con). "Mới" là lần đầu mở nhóm; "sau" là khi nhóm
đã nhớ trạng thái mở (từ 2026-12-11 là rê vào nhóm rồi bấm, L9). Bảng con khi rê chuột: cả hai cách đều là rê rồi 1 lần bấm.

| Việc                               | Menu đang chạy (10 phân hệ)                                  | Đề xuất                                                                 |
| ---------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------- |
| Lập phiếu thu                      | Tiền › Chứng từ thanh toán › Lập: 3                          | Kế toán › Thu, chi tiền › Lập: 3                                        |
| Lập hoá đơn bán                    | 3                                                            | 3                                                                       |
| Tra khách hàng khi đang bán hàng   | Bán hàng › mở Danh mục › Khách hàng: 3                       | Bán hàng › Khách hàng: **2**                                            |
| Đối trừ công nợ                    | Tổng hợp › Đối trừ công nợ: 2                                | Kế toán › Tổng hợp › Đối trừ: 3 mới, 2 sau                              |
| Đối chiếu ngân hàng                | Tiền › Đối chiếu: 2                                          | Kế toán › Ngân hàng › Đối chiếu: 3 mới, 2 sau                           |
| Kết chuyển rồi khoá sổ             | Tổng hợp › Kết chuyển: 2; Cài đặt › Kế toán › tab Khoá sổ: 3 | Kế toán › Tổng hợp › Kết chuyển: 3 mới, 2 sau; Khoá sổ ngay dưới: **1** |
| Xem B01                            | Báo cáo › B01: 2                                             | Kế toán › Báo cáo › B01: 3 mới, 2 sau                                   |
| Tờ khai thuế GTGT                  | Thuế › Tờ khai: 2                                            | 3 mới, 2 sau                                                            |
| Thêm tài khoản ngân hàng           | Tiền › mở Danh mục › Tài khoản ngân hàng: 3                  | Kế toán › Ngân hàng › Tài khoản ngân hàng: 3                            |
| Thiết lập bán hàng                 | Cài đặt › Cài đặt chung › tab Bán hàng: 3                    | Bán hàng › Thiết lập › Thiết lập bán hàng: 3 mới, 2 sau                 |
| Tuổi nợ phải thu (người bán hàng)  | Bán hàng › Tuổi nợ: 2                                        | Bán hàng › Báo cáo › Tuổi nợ: 3 mới, 2 sau                              |
| Chuyển giữa Bán hàng và Kế toán    | 1                                                            | 1                                                                       |
| Xem danh sách tài sản cố định      | Tài sản cố định › Tài sản: 2                                 | Tài sản › Tài sản cố định: 2                                            |
| Lập hoá đơn bán khi đang ở Kế toán | Bán hàng › Hoá đơn bán › Lập: 3                              | Hoá đơn bán ngay trong cột Kế toán › Lập: **2**                         |

Kết luận đếm:

- Việc hằng ngày bằng hoặc ít bấm hơn: tra khách hàng, lập hoá đơn từ Kế toán, khoá sổ đều bớt một lần.
- Việc cuối tháng và thiết lập nằm trong nhóm gập thêm **một lần bấm ở lần đầu**; đối trừ chứng từ cũng vậy, vì ERPNext
  không để nó phẳng trong Accounts. Sau đó nhóm nhớ trạng thái nên bằng menu cũ. Bảng con và Ctrl K vẫn là một lần.
- Đổi lại, thanh từ 10 ô xuống 5 ô; người bán hàng không còn thấy các ô kế toán; cột Kế toán vừa mở 12 dòng thay cho
  việc phải nhảy giữa sáu phân hệ con.
