# Tham khảo: các ERP sắp xếp và gộp menu thế nào

Nghiên cứu ngày 2026-12-10, làm căn cứ quy hoạch lại điều hướng erp2. Chỉ nghiên cứu, chưa sửa code. "Tham khảo" ở đây
là để tự thiết kế, không chép.

Hai điều chủ dự án đã chốt, tài liệu này không bàn lại: menu hai lớp (lớp ngoài là thanh biểu tượng chỉ chứa phân hệ,
lớp trong là cột menu của phân hệ), và thiết lập của phân hệ nào thì nằm trong phân hệ đó.

## Kết luận

- ERPNext bản đang chạy trên máy (17.0.0-dev) có đúng khung hai lớp này, nên là mẫu sát nhất để đối chiếu.
- Cột menu tốt thì ngắn khi vừa mở: vài chứng từ dùng hằng ngày nằm phẳng ở trên, phần còn lại (báo cáo, danh mục,
  thiết lập) gập thành vài nhóm ở dưới, thiết lập đứng cuối.
- Thứ dùng chung (khách hàng, mặt hàng) được **xuất hiện ở nhiều phân hệ**, nhưng chỉ là một màn, một dữ liệu.
- Việc cuối kỳ nằm trong phân hệ kế toán như một việc làm, đa số không để trong thiết lập.
- Ô tìm kiếm là đường tắt tới mọi trang, nhờ vậy menu không cần liệt kê hết.

Nguồn và cách lấy bằng chứng:

| Nguồn                      | Bằng chứng                                                               |
| -------------------------- | ------------------------------------------------------------------------ |
| ERPNext 17.0.0-dev         | tự bấm trên bản chạy ở máy (tài khoản quản lý demo), đọc mã nguồn        |
| Odoo 18                    | tệp khai báo menu và ảnh tài liệu, lấy từ kho GitHub chính thức của Odoo |
| Business Central (BC)      | tài liệu learn.microsoft.com                                             |
| Zoho Books                 | tài liệu trợ giúp zoho.com                                               |
| Oracle NetSuite            | tài liệu docs.oracle.com                                                 |
| MISA AMIS                  | ảnh đã có, xem [tham-khao-misa.md](tham-khao-misa.md)                    |
| Linear, Stripe (SaaS thêm) | bài thay đổi của Linear, tài liệu Dashboard của Stripe                   |

## 1. Lớp ngoài có những gì, theo thứ tự nào

| Nguồn    | Lớp ngoài, theo thứ tự                                                                                                                                | Chia theo                                | Tiện ích chung ở đâu                                                                       |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------ |
| ERPNext  | thanh biểu tượng: Cấu hình, Kế toán, Bán hàng, Mua hàng, Kho, Sản xuất, Dự án, Tài sản, Chất lượng, CRM                                               | nghiệp vụ                                | logo (mọi ứng dụng), Tìm kiếm, Thông báo ở đầu thanh; người dùng ở đáy                     |
| Odoo     | màn lưới biểu tượng ứng dụng; vào một ứng dụng thì menu nằm ngang trên đầu                                                                            | ứng dụng (nghiệp vụ)                     | góc phải trên: tin nhắn, việc cần làm, chọn công ty, ảnh đại diện; Cài đặt là một ứng dụng |
| BC       | hàng ngang: tên công ty (về trang chủ), Finance, Cash Management, Sales, Purchasing…; hàng dưới là vài danh sách hay dùng                             | mảng việc, theo vai trò                  | thanh đen trên cùng: tìm kiếm, thông báo, bánh răng, trợ giúp                              |
| Zoho     | cột trái: Home, Items, Banking, rồi Sales, Purchases, rồi Time Tracking, e-Way Bills, Accountant, Reports, Documents                                  | trộn: nghiệp vụ, đối tượng và vai trò    | thanh trên: gần đây, tìm kiếm, chọn tổ chức, tạo nhanh, thông báo, bánh răng, hồ sơ        |
| NetSuite | hàng tab (quản trị): gần đây, lối tắt, trang chủ, Activities, Transactions, Lists, Reports, Analytics, …, Setup                                       | loại đối tượng; đổi theo vai trò         | thanh trên: tìm toàn cục, tạo mới, trợ giúp, đổi vai trò                                   |
| MISA     | cột trái: Thêm nhanh, Hay dùng; Tổng quan, Tiền mặt, Tiền gửi, Mua hàng, Bán hàng, …, Kho, …, Thuế, Giá thành, Tổng hợp, Ngân sách, Báo cáo; Danh mục | nghiệp vụ, theo thứ tự công việc kế toán | header: tìm kiếm, bánh răng, thông báo, trợ giúp                                           |

NetSuite theo vai trò kế toán có bộ tab khác hẳn: Activities, Customers, Revenue, Vendors, Payroll and HR, Financial,
Reports, Documents, Setup, Support.

![ERPNext, thanh biểu tượng và cột menu Kế toán](../../storage/ui-workflow/tham-khao-sap-xep/erpnext-ke-toan.png)

![Zoho Books, cột trái và thanh trên](../../storage/ui-workflow/tham-khao-sap-xep/zoho-thanh-ben.png)

![NetSuite, header và hàng tab](../../storage/ui-workflow/tham-khao-sap-xep/netsuite-thanh-menu.png)

![Odoo, màn lưới ứng dụng và góc phải trên](../../storage/ui-workflow/tham-khao-sap-xep/odoo-man-hinh-ung-dung.png)

![MISA AMIS, cột phân hệ](../../storage/ui-workflow/tham-khao-misa/misa-amis-2026-thanh-phan-he.png)

**Rút ra cho erp2:** chia lớp ngoài theo nghiệp vụ, thứ tự theo dòng việc. Tiện ích chung (tìm kiếm, hộp thư, tài
khoản) tách khỏi dãy phân hệ, đặt ở đầu hoặc đáy thanh. "Báo cáo" và "Danh mục" không phải phân hệ nghiệp vụ; MISA và
Zoho để chúng ở lớp ngoài, ERPNext, Odoo và BC thì không. Xem [Cần chủ quyết](#cần-chủ-quyết).

## 2. Trong một phân hệ chia nhóm thế nào

ERPNext, đếm từ tệp khai báo menu. Mọi nhóm đóng sẵn:

| Phân hệ  | Mục phẳng (luôn thấy)                                                                                                 | Nhóm gập (số mục), theo thứ tự                                      | Thấy khi mở / tổng |
| -------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------ |
| Kế toán  | 7: Trang chủ, Tổng quan, Hệ thống tài khoản, Hoá đơn bán, Hoá đơn mua, Thanh toán, Bút toán                           | Báo cáo (10), Ngân hàng (3), Thuế (5), Ngân sách (4), Cấu hình (10) | 12 / 39            |
| Bán hàng | 7: Trang chủ, Tổng quan, Khách hàng, Báo giá, Đơn bán, Phiếu giao, Hoá đơn bán                                        | Báo cáo (5), Mặt hàng (3), POS (3), Cấu hình (4)                    | 11 / 22            |
| Mua hàng | 9: Trang chủ, Tổng quan, Nhà cung cấp, Yêu cầu vật tư, Yêu cầu báo giá, Báo giá NCC, Đơn mua, Phiếu nhập, Hoá đơn mua | Báo cáo (6), Mặt hàng (3), Cấu hình (3)                             | 12 / 21            |
| Kho      | 9: Trang chủ, Tổng quan, Mặt hàng, Kho hàng, Yêu cầu vật tư, Bút toán kho, Đối soát kho, Phiếu nhập, Phiếu giao       | Báo cáo (5), Công cụ (4), Serial và Lô (3), Cấu hình (6)            | 13 / 27            |

Thứ tự luôn là: trang chủ, danh mục chính của phân hệ, chứng từ theo dòng chảy, báo cáo, nhóm chuyên đề, cấu hình; mục
"Thiết lập" nằm cuối nhóm Cấu hình.

![ERPNext Bán hàng, mở các nhóm](../../storage/ui-workflow/tham-khao-sap-xep/erpnext-ban-hang-mo-het-nhom.png)

![ERPNext Kho, trạng thái mặc định](../../storage/ui-workflow/tham-khao-sap-xep/erpnext-kho.png)

Các nguồn khác:

| Nguồn    | Cách chia trong phân hệ                                                                                                                                                                                                     | Chứng từ hay dùng và ít dùng                            | "Xem thêm"                               |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ---------------------------------------- |
| Odoo     | 5 đến 6 menu. Kế toán: Dashboard, Customers, Vendors, Accounting, Reporting, Configuration. Bán hàng: Orders, To Invoice, Products, Reporting, Configuration. Kho: Overview, Operations, Products, Reporting, Configuration | menu việc ở trước, Reporting và Configuration luôn cuối | không                                    |
| BC       | mỗi mảng một danh sách phẳng: Sales 16, Finance 14, Purchasing 13, Cash Management 12, Setup & Extensions 5                                                                                                                 | 5 danh sách hay dùng nhất kéo lên hàng thứ hai          | tự đánh dấu trang để thêm vào menu       |
| Zoho     | mục lớp ngoài bấm mũi tên để mở mục con                                                                                                                                                                                     | tắt được loại chứng từ không dùng, menu tự ẩn           | không thấy                               |
| NetSuite | menu nhiều tầng: Transactions có khoảng 17 nhóm con, mỗi việc lại mở tiếp List, Search                                                                                                                                      | không tách                                              | dấu ba chấm khi màn hẹp; có menu lối tắt |
| MISA     | bảng con hai cột Nghiệp vụ và Tiện ích; Bán hàng 11 và 10 mục                                                                                                                                                               | việc chính một cột, việc phụ và danh mục một cột        | tab "Khác" khi tràn                      |
| Linear   | mục cá nhân và mục chung                                                                                                                                                                                                    | người dùng tự kéo đổi thứ tự, ẩn                        | có menu "More"                           |
| Stripe   | phần lõi (số dư, giao dịch, khách hàng, sản phẩm), phần lối tắt (đã ghim, vừa xem), phần sản phẩm                                                                                                                           | ghim cái hay dùng                                       | có nút "More"                            |

![Odoo Kế toán, menu ngang trong ứng dụng](../../storage/ui-workflow/tham-khao-sap-xep/odoo-accounting-menu.png)

![Odoo Kho, menu Configuration chia mục](../../storage/ui-workflow/tham-khao-sap-xep/odoo-kho-menu-cau-hinh.png)

![BC, menu của một mảng](../../storage/ui-workflow/tham-khao-sap-xep/bc-menu-nhom.png)

![NetSuite, menu Transactions nhiều tầng](../../storage/ui-workflow/tham-khao-sap-xep/netsuite-menu-giao-dich.png)

![MISA, bảng con Bán hàng](../../storage/ui-workflow/tham-khao-misa/misa-amis-2023-bang-con-ban-hang.jpg)

![Bán hàng: Zoho cho tắt loại chứng từ không dùng](../../storage/ui-workflow/tham-khao-sap-xep/zoho-bat-tat-chuc-nang.png)

![Linear, tuỳ chỉnh thanh bên](../../storage/ui-workflow/tham-khao-sap-xep/linear-tuy-chinh-thanh-ben.png)

**Rút ra cho erp2:** một khuôn cột dùng cho mọi phân hệ, kể cả Nhân sự và Sản xuất sau này:

1. Trang chủ phân hệ.
2. Chứng từ dùng hằng ngày, phẳng, khoảng 4 đến 7 mục, theo dòng chảy; kèm một hai danh mục chính (Khách hàng).
3. Nhóm gập: Cuối kỳ và công cụ, Báo cáo, Danh mục.
4. Thiết lập, đứng cuối.

Đích: vừa mở thấy không quá khoảng 12 dòng. Chứng từ ít dùng đưa vào nhóm gập, không cần nút "Xem thêm" riêng.

## 3. Báo cáo và danh mục đặt ở đâu

### Báo cáo

| Nguồn    | Cách đặt                                                                                                                          | Tìm, yêu thích                           | Số lần bấm tới một báo cáo           |
| -------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------ |
| ERPNext  | hai tầng: nhóm "Báo cáo" trong cột chỉ có 5 đến 10 cái hay dùng; trang chủ phân hệ liệt kê đủ theo thẻ                            | Ctrl K gõ tên                            | trong phân hệ: 2; từ phân hệ khác: 3 |
| Odoo     | menu "Reporting" trong từng ứng dụng                                                                                              | không thấy trong ảnh                     | trong ứng dụng: 2                    |
| BC       | nút Reports ở trang chủ và trên từng danh sách; trang khám phá lọc riêng báo cáo                                                  | có ô tìm; đánh dấu trang để đưa lên menu | tìm theo tên: mở ô tìm, gõ, chọn     |
| Zoho     | **một mục Reports** ở lớp ngoài, vào trang tổng chia loại (Business Overview, Sales, Inventory, Receivables…); hẹn gửi định kỳ    | không kiểm được ngôi sao                 | 2                                    |
| NetSuite | tab Reports, kèm **trang Reports** có ô tìm, loại gập được, báo cáo đã lưu, vừa chạy                                              | ô "Find Link"                            | khoảng 3 (tab, mở loại, bấm)         |
| MISA     | mục Báo cáo ở lớp ngoài: cột loại, mục **Yêu thích** đứng đầu, ngôi sao từng dòng; trang phân hệ có khung vài báo cáo và "Tất cả" | ô tìm và ngôi sao                        | 2, rồi hộp chọn tham số              |

![ERPNext, trang chủ Kế toán liệt kê đủ báo cáo và công cụ theo thẻ](../../storage/ui-workflow/tham-khao-sap-xep/erpnext-ke-toan-ca-trang.png)

![ERPNext, Ctrl K tìm báo cáo](../../storage/ui-workflow/tham-khao-sap-xep/erpnext-tim-kiem-bao-cao.png)

![BC, trang khám phá mọi trang theo vai trò](../../storage/ui-workflow/tham-khao-sap-xep/bc-role-explorer.png)

![BC, ô tìm Tell Me](../../storage/ui-workflow/tham-khao-sap-xep/bc-tell-me.png)

![NetSuite, trang Reports](../../storage/ui-workflow/tham-khao-sap-xep/netsuite-trang-bao-cao.png)

![MISA, trung tâm báo cáo có ngôi sao](../../storage/ui-workflow/tham-khao-misa/misa-amis-2023-bao-cao-danh-dau-sao.png)

**Rút ra cho erp2:** không liệt kê hàng chục báo cáo trong cột. Một trang báo cáo duy nhất có ô tìm, ngôi sao, chia
loại theo phân hệ; mỗi phân hệ có mục "Báo cáo" mở đúng loại của mình. Người hay xem tới bằng 2 lần bấm.

### Danh mục

| Nguồn    | Cách đặt                                                                                          |
| -------- | ------------------------------------------------------------------------------------------------- |
| ERPNext  | danh mục chính nằm phẳng trên đầu cột; danh mục phụ trong nhóm "Cấu hình" hoặc "Mặt hàng"         |
| Odoo     | đối tượng chính (Customers, Products) nằm trong menu việc; danh mục thiết lập trong Configuration |
| BC       | khách hàng, nhà cung cấp, mặt hàng, tài khoản ở hàng hay dùng; còn lại trong menu của mảng        |
| NetSuite | một tab "Lists" chung cho mọi danh mục (trung tâm Classic)                                        |
| MISA     | trang "Danh mục" ba cột theo loại, thấy hết trong một màn; kèm lối tắt trong từng phân hệ         |

![MISA, trang Danh mục](../../storage/ui-workflow/tham-khao-misa/misa-amis-2023-danh-muc.png)

**Rút ra cho erp2:** tách hai loại. Danh mục dùng hằng ngày (Khách hàng, Nhà cung cấp, Mặt hàng) đặt thẳng trong cột
phân hệ. Danh mục lâu lâu mới sửa (nhóm, đơn vị tính, điều khoản, tiền tệ) gập vào nhóm "Danh mục" của phân hệ dùng nó
nhiều nhất.

## 4. Thứ dùng chung

| Thứ                   | ERPNext                              | Odoo                                             | BC                   | MISA                               |
| --------------------- | ------------------------------------ | ------------------------------------------------ | -------------------- | ---------------------------------- |
| Khách hàng            | Bán hàng, CRM                        | Sales (menu Orders), Accounting (menu Customers) | hàng hay dùng, Sales | Bán hàng, Tiền gửi, trang Danh mục |
| Mặt hàng              | Kho, Bán hàng, Mua hàng              | Sales, Inventory, Accounting                     | hàng hay dùng, Sales | Bán hàng, Mua hàng, Kho, Danh mục  |
| Điều khoản thanh toán | Kế toán, nhóm Cấu hình               | Accounting, Configuration                        | Cash Management      | Danh mục                           |
| Tiền tệ               | Kế toán (tỷ giá, trong Cấu hình)     | Accounting, Configuration                        | Finance              | Danh mục                           |
| Công nợ phải thu      | báo cáo có ở cả Kế toán lẫn Bán hàng |                                                  |                      |                                    |

Quy luật: **đối tượng hay dùng lặp lại ở mọi phân hệ cần nó; danh mục thuần thiết lập chỉ có một chỗ.**

Mở từ phân hệ khác thì sao (ERPNext, đã bấm thử):

- `/desk/accounts/customer`: cột menu và thanh biểu tượng vẫn là Kế toán, đầu trang ghi "Khách hàng" (cột Kế toán
  không có mục này nên không dòng nào sáng).
- `/desk/selling/customer`: cùng danh sách đó, cột menu là Bán hàng.
- `/desk/customer` (không nói phân hệ): tự chuyển về Bán hàng, là phân hệ chủ của khách hàng.

![Khách hàng mở từ Kế toán, vẫn ở Kế toán](../../storage/ui-workflow/tham-khao-sap-xep/erpnext-khach-hang-tu-ke-toan.png)

NetSuite ghi trong tài liệu: chọn một mục menu thì tab đó vẫn sáng để biết đang ở ngữ cảnh nào. Odoo, BC, Zoho chưa
kiểm được điều này.

**Rút ra cho erp2:** một màn, nhiều lối vào. Mở từ phân hệ nào thì tô sáng phân hệ đó và breadcrumb (đường dẫn phân
cấp) ghi phân hệ đó. Mở từ tìm kiếm, thông báo hay liên kết thì về phân hệ chủ, mỗi thứ dùng chung được khai đúng một
phân hệ chủ.

## 5. Thiết lập

| Nguồn    | Thiết lập của phân hệ                                                                      | Trang cài đặt chung còn gì                                                                                                                                           |
| -------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ERPNext  | **trong phân hệ**: nhóm "Cấu hình" cuối cột, mục "Thiết lập" cuối cùng                     | phân hệ "Cấu hình": Công ty, Người dùng, Tổ chức, Quyền, In ấn, Email, Dữ liệu, Tích hợp; thêm nhóm "Thiết lập" dẫn tới thiết lập của từng phân hệ (lối vào thứ hai) |
| Odoo     | **trong ứng dụng**: menu Configuration cuối cùng, chỉ quản lý thấy, Settings đứng đầu      | ứng dụng Settings, cột trái chia theo ứng dụng, đầu tiên là General Settings                                                                                         |
| BC       | chưa kiểm được trang thiết lập từng mảng nằm ở menu nào                                    | bánh răng; nhóm Setup & Extensions: Assisted Setup, Manual Setup, Service Connections, Extensions, Workflows                                                         |
| Zoho     | **ở trang chung**, chia theo chứng từ (Sales: Quotes, Sales Orders, Invoices…; Purchases…) | bánh răng: hồ sơ tổ chức, số dư đầu kỳ, người dùng, tuỳ chọn, tiền tệ, thuế, mẫu in, tự động hoá                                                                     |
| NetSuite | ở tab Setup chung (ví dụ kỳ kế toán: Setup > Accounting)                                   | tab Setup                                                                                                                                                            |
| MISA     | nút "Tùy chọn" ngay trên trang phân hệ                                                     | bánh răng: Công ty của bạn, Thiết lập, kèm Tiện ích dữ liệu                                                                                                          |
| Linear   | mỗi nhóm làm việc có trang thiết lập riêng                                                 | chia Account, Features, Administration, Your teams                                                                                                                   |

![Odoo, trang Settings chung có cột theo ứng dụng](../../storage/ui-workflow/tham-khao-sap-xep/odoo-cai-dat-chung.png)

![ERPNext, phân hệ Cấu hình chung](../../storage/ui-workflow/tham-khao-sap-xep/erpnext-setup-mo-cai-dat.png)

![ERPNext, Cấu hình trong phân hệ Kế toán](../../storage/ui-workflow/tham-khao-sap-xep/erpnext-ke-toan-mo-nhom.png)

![Zoho, trang cài đặt chung (ảnh tài liệu, giao diện cũ)](../../storage/ui-workflow/tham-khao-sap-xep/zoho-cai-dat.png)

![MISA, menu bánh răng](../../storage/ui-workflow/tham-khao-misa/misa-amis-2023-menu-banh-rang.png)

**Rút ra cho erp2:** đúng hướng chủ đã chốt, giống ERPNext và Odoo. Mỗi phân hệ có mục "Thiết lập" cuối cột. Cài đặt hệ
thống chỉ còn thứ không thuộc phân hệ nào: công ty, người dùng, vai trò, cơ cấu tổ chức, đánh số, mẫu in, thông báo,
nhập xuất, nhật ký, việc nền, plugin. Hiện erp2 còn để Thiết lập kế toán, Tỷ giá, Sơ đồ tài khoản, Khoá sổ, Báo cáo gửi
tự động trong Cài đặt hệ thống; các mục này nên về phân hệ kế toán.

## 6. Việc chạy hàng loạt và việc cuối kỳ

| Nguồn    | Nằm ở đâu                                                   | Tên gọi                                                                                                                                                                |
| -------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ERPNext  | thẻ trên trang chủ Kế toán, không nằm trong cột             | "Đối chiếu" (đối soát, xử lý đối soát hàng loạt, huỷ đối soát), "Mở & Đóng" (kỳ kế toán, đánh giá lại tỷ giá, chứng từ đóng kỳ), "Công cụ sổ cái" (ghi lại sổ, gộp sổ) |
| Odoo     | menu Accounting (menu việc, không phải Configuration)       | Lock Dates (khoá sổ)                                                                                                                                                   |
| BC       | trang Accounting Periods; việc hàng loạt chạy giống báo cáo | "Close Year", "Close Income Statement" (batch job: kết chuyển)                                                                                                         |
| Zoho     | mục **Accountant**                                          | Transaction Locking (khoá theo từng phân hệ hoặc tất cả), Bulk Update                                                                                                  |
| NetSuite | Setup > Accounting > Manage GL > Manage Accounting Periods  | **Period Close Checklist** (danh sách việc đóng kỳ, làm lần lượt: khoá phải trả, khoá phải thu, rà soát, đóng)                                                         |
| MISA     | cột "Tiện ích" của từng phân hệ và menu bánh răng           | Đối trừ chứng từ, Bù trừ công nợ, Tính tỷ giá xuất quỹ; Ghi sổ/bỏ ghi theo lô, Đánh lại số chứng từ                                                                    |

![Zoho, khoá sổ theo phân hệ](../../storage/ui-workflow/tham-khao-sap-xep/zoho-khoa-so.png)

Ảnh thẻ "Đối chiếu", "Mở & Đóng", "Công cụ sổ cái" của ERPNext là nửa dưới ảnh trang chủ Kế toán ở mục 3.

**Rút ra cho erp2:** việc đối trừ nằm trong phân hệ có công nợ đó (Bán hàng, Mua hàng, Tiền). Việc đóng kỳ (kết chuyển,
đánh giá lại tỷ giá, khoá sổ, ghi lại sổ) gom một nhóm "Cuối kỳ" trong kế toán tổng hợp, xếp theo thứ tự phải làm. Khoá
sổ là việc làm hằng tháng, không phải thiết lập.

## 7. Theo vai trò

| Nguồn    | Người chỉ có quyền một phần thấy gì                                                                                                                                 | Trang chủ theo vai trò                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| ERPNext  | mục không có quyền bị lọc; nhóm không còn mục thì biến mất; phân hệ rỗng không có biểu tượng. Tài khoản demo không thấy nhóm Tổ chức, Quyền, Dữ liệu trong Cấu hình | không, mỗi phân hệ một trang chủ                                                        |
| Odoo     | từng menu khai nhóm quyền: Reporting và Configuration của Bán hàng chỉ quản lý thấy                                                                                 | không thấy                                                                              |
| BC       | **menu khác nhau theo vai trò**; tự đổi vai trò được; xem được vai trò khác trong trang khám phá                                                                    | **Role Center** (trang chủ theo vai trò): việc đang chờ, số tiền quá hạn, nút tạo nhanh |
| Zoho     | vai trò Staff thấy mọi mục trừ Reports, Settings, Accountant                                                                                                        | không thấy                                                                              |
| NetSuite | mỗi vai trò một "center" với bộ tab riêng                                                                                                                           | trang chủ là bảng tổng hợp (dashboard)                                                  |

![BC, trang chủ vai trò kế toán](../../storage/ui-workflow/tham-khao-sap-xep/bc-role-center-ke-toan.png)

![BC, trang chủ vai trò quản lý, có thêm menu Setup](../../storage/ui-workflow/tham-khao-sap-xep/bc-role-center-quan-ly.png)

![BC, danh sách vai trò chọn được](../../storage/ui-workflow/tham-khao-sap-xep/bc-danh-sach-vai-tro.png)

**Rút ra cho erp2:** giữ cách lọc theo quyền, ẩn nhóm rỗng và phân hệ rỗng. Chưa cần menu riêng cho từng vai trò. Người
chỉ có một phân hệ thì đăng nhập xong vào thẳng trang chủ phân hệ đó; trang chủ nên là "việc đang chờ tôi".

## 8. Máy tính bảng và điện thoại

| Nguồn   | Máy tính bảng                              | Điện thoại                                                                                                                                       |
| ------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| ERPNext | ở 820px và 1024px vẫn đủ hai lớp           | cột biến mất; thanh đáy Trang chủ, Tìm kiếm, Thông báo, Hồ sơ; nút góc trái mở **tấm trượt từ dưới**: hàng phân hệ ngang trên, menu phân hệ dưới |
| BC      | cột điều hướng bên trái, nội dung bên phải | thanh đáy có nút menu, trang chủ, yêu thích; trang chủ là các ô số việc                                                                          |

Odoo, Zoho, NetSuite, MISA: chưa lấy được ảnh bản điện thoại.

![ERPNext, máy tính bảng dọc 820px](../../storage/ui-workflow/tham-khao-sap-xep/erpnext-may-tinh-bang.png)

![ERPNext, máy tính bảng ngang 1024px](../../storage/ui-workflow/tham-khao-sap-xep/erpnext-may-tinh-bang-ngang.png)

| ERPNext, trang phân hệ 390px                                                          | ERPNext, mở menu                                                                | BC trên điện thoại                                                 |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| ![](../../storage/ui-workflow/tham-khao-sap-xep/erpnext-dien-thoai-trang-phan-he.png) | ![](../../storage/ui-workflow/tham-khao-sap-xep/erpnext-dien-thoai-nut-goc.png) | ![](../../storage/ui-workflow/tham-khao-sap-xep/bc-dien-thoai.png) |

![BC trên máy tính, máy tính bảng, điện thoại](../../storage/ui-workflow/tham-khao-sap-xep/bc-dien-thoai-may-tinh-bang.png)

**Rút ra cho erp2:** máy tính bảng giữ hai lớp. Điện thoại gộp hai lớp vào một tấm: hàng phân hệ ở trên để đổi một chạm,
menu của phân hệ ở dưới, mở ra là đang đứng ở phân hệ hiện tại.

## Những quy luật chung

Những điều đa số cùng làm:

1. **Lớp ngoài chia theo nghiệp vụ** (ERPNext, Odoo, BC, MISA, phần lớn Zoho). Chia theo loại đối tượng (NetSuite
   Classic) chỉ dùng cho quản trị, vai trò thường được bộ tab khác.
2. **Tìm kiếm, thông báo, tài khoản đứng ngoài dãy phân hệ**, ở một chỗ cố định.
3. **Trong phân hệ: việc hằng ngày trước, báo cáo sau, cấu hình cuối cùng** (ERPNext, Odoo; BC và MISA tách việc chính
   khỏi phần còn lại).
4. **Menu ngắn, có nơi liệt kê đủ**: trang chủ phân hệ (ERPNext), trang khám phá (BC), trang báo cáo (NetSuite, Zoho,
   MISA).
5. **Ô tìm kiếm tới được mọi trang** (ERPNext Ctrl K, BC Tell Me, NetSuite và Zoho tìm toàn cục).
6. **Báo cáo gom lại, có ô tìm**; đánh dấu yêu thích hoặc ghim là phần cộng thêm (MISA, BC).
7. **Đối tượng dùng chung lặp ở nhiều phân hệ**, cùng một màn.
8. **Menu lọc theo quyền**; mục không được dùng thì không hiện.
9. **Việc cuối kỳ thuộc về kế toán**, gọi tên rõ theo việc (khoá sổ, đóng kỳ, kết chuyển). NetSuite là ngoại lệ vì để
   dưới Setup.
10. **Điện thoại đưa điều hướng xuống đáy màn** (ERPNext, BC).

Điều các nguồn **không** thống nhất: thiết lập phân hệ nằm trong phân hệ (ERPNext, Odoo, MISA) hay ở trang chung (Zoho,
NetSuite). Chủ đã chọn cách thứ nhất.

## Cần chủ quyết

Thiết kế hiện tại ([dieu-huong-phan-he.md](dieu-huong-phan-he.md)) có "Báo cáo" và "Danh mục" là hai trong mười ô lớp
ngoài, trong khi quyết định mới là lớp ngoài chỉ chứa phân hệ. Đề xuất: bỏ hai ô đó; danh mục về cột của từng phân hệ,
trang báo cáo chung mở từ mục "Báo cáo" trong phân hệ, trang chủ và Ctrl K.

Lưu ý khi làm: AGENTS.md hiện yêu cầu mọi màn quản trị nằm dưới `/settings`. Đưa thiết lập vào phân hệ theo lệnh chủ thì
phải sửa luôn câu đó.

## Nguồn

Mở ngày 2026-12-10. Ảnh mới ở `storage/ui-workflow/tham-khao-sap-xep/`.

**ERPNext** (http://localhost:8090, tài khoản quản lý demo): `/desk`, trang chủ Kế toán, Bán hàng, Kho, Cấu hình,
`/desk/setup/erpnext-settings`
([ảnh](../../storage/ui-workflow/tham-khao-sap-xep/erpnext-trang-erpnext-settings.png)), Khách hàng qua ba đường dẫn,
Hoá đơn bán, Ctrl K; các bề rộng 390, 820, 1024, 1440px. Mã: `erpnext/*/sidebar/*/*.json`,
`frappe/desk/doctype/sidebar/sidebar.py`.

**Odoo 18** (GitHub): `odoo/odoo` nhánh 18.0, `addons/account/views/account_menuitem.xml`,
`addons/sale/views/sale_menus.xml`, `addons/stock/views/stock_menu_views.xml`; `odoo/documentation` nhánh 18.0:
`finance/accounting/reporting/year_end.rst` và các ảnh `accounting-menu.png`,
`reservation-methods-operations-type-menu.png`, `multi-companies-menu-dashboard.png`, `developer_mode/settings.png`.

**Business Central** (`https://learn.microsoft.com/en-us/…`):
[role explorer](https://learn.microsoft.com/en-us/dynamics365/business-central/ui-role-explorer),
[Tell Me](https://learn.microsoft.com/en-us/dynamics365/business-central/ui-search),
[thiết kế Role Center](https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-designing-role-centers),
[các loại trang](https://learn.microsoft.com/en-us/training/modules/user-interface-dynamics-365-business-central/7-pages),
[đổi vai trò](https://learn.microsoft.com/en-us/dynamics365/business-central/ui-change-basic-settings),
[hồ sơ vai trò](https://learn.microsoft.com/en-us/dynamics365/business-central/admin-users-profiles-roles),
[đánh dấu trang](https://learn.microsoft.com/en-us/dynamics365/business-central/ui-bookmarks),
[báo cáo](https://learn.microsoft.com/en-us/dynamics365/business-central/ui-work-report),
[đóng sổ](https://learn.microsoft.com/en-us/dynamics365/business-central/year-close-books),
[thiết lập](https://learn.microsoft.com/en-us/dynamics365/business-central/setup),
[điện thoại](https://learn.microsoft.com/en-us/training/modules/alternative-interfaces-dynamics-365-business-central/2-smartphone),
[cỡ màn hình](https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-designing-different-screen-sizes-tablet-and-phone),
[trang khám phá (ảnh, bài lưu trữ 2019)](https://learn.microsoft.com/en-us/dynamics365-release-plan/2019wave2/dynamics365-business-central/easy-access-capability-overview).

**Zoho Books** (`https://www.zoho.com/us/books/help/…`):
[điều hướng](https://www.zoho.com/us/books/help/getting-started/navigating-zoho-books.html),
[cài đặt](https://www.zoho.com/us/books/help/settings/),
[tuỳ chọn](https://www.zoho.com/us/books/help/settings/preferences.html),
[người dùng và vai trò](https://www.zoho.com/us/books/help/settings/users.html),
[báo cáo](https://www.zoho.com/us/books/help/reports/),
[quản lý báo cáo](https://www.zoho.com/us/books/help/reports/manage-reports.html),
[Accountant](https://www.zoho.com/us/books/help/accountant/accountant.html),
[khoá sổ](https://www.zoho.com/us/books/help/accountant/transaction-lock.html).

**NetSuite** (`https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/…`):
[menu điều hướng](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_4323290738.html),
[header](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_N474479.html),
[center](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_N132466.html),
[Accounting Center](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/article_1105102942.html),
[Classic Center](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/article_1105102602.html),
[menu Reports](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/bridgehead_N699047.html),
[trang Reports](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_N700985.html),
[danh sách đóng kỳ](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_N1455781.html),
[kỳ kế toán](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_N1445839.html).

**MISA:** ảnh và nguồn trong [tham-khao-misa.md](tham-khao-misa.md).

**SaaS:** [Linear, thanh bên tuỳ chỉnh](https://linear.app/changelog/2024-12-18-personalized-sidebar),
[Stripe Dashboard](https://docs.stripe.com/dashboard/basics) (chỉ đọc chữ, không có ảnh menu).

**Không mở được hoặc không làm:**

- `www.odoo.com/documentation` trả 403 cho trình duyệt tự động, nên lấy từ GitHub của Odoo.
- Trang 404: Zoho `accountant/transaction-locking`, `users-and-roles/`, trợ giúp điều hướng Zoho Inventory,
  `books/help/mobile-app/`; BC `product-reports`, `admin-setup-business-central-mobile-app`, `across-business-intelligence`,
  `quickstart-personalize`, `reports/report-overview`, bài đào tạo `2-role-center`; NetSuite `section_N133870`,
  `chapter_N132466`, `section_N1451400`.
- SAP Business One: không nghiên cứu, đã chọn NetSuite.
- Tài khoản quản trị ERPNext không đăng nhập được, nên mọi ảnh là góc nhìn của tài khoản quản lý demo.
