# Giao diện kế toán giai đoạn 1

Tài liệu này là bước U0 của [kế hoạch kế toán](accounting-plan.md). Nó thiết kế mọi màn hình kế toán giai đoạn 1 để
các bước build U1 trở đi làm theo. Nghiệp vụ lấy từ [thiết kế kế toán](accounting.md), ô của từng màn lấy từ ba bảng
trường giai đoạn 1: [khai báo](accounting-fields/khai-bao.md), [hoá đơn](accounting-fields/hoa-don.md),
[sổ và thanh toán](accounting-fields/so-va-thanh-toan.md). Tài liệu chỉ ghi cách các ô ấy xếp lên màn hình, ô nào chỉ
đọc, ô nào tự điền, và trình duyệt phải làm gì khi người dùng sửa. Danh sách ô đầy đủ, nguồn và luật phía server vẫn
nằm ở bảng trường; chỗ nào tài liệu này nói "đủ ô" là đủ ô giai đoạn 1 của bảng ấy.

Tên ô viết theo tên trường ERPNext trong bảng trường (`posting_date`). Mã của erp2 dùng camelCase (`postingDate`),
bước build tự đổi. Bảng trường gọi `cost_center` là "Bộ phận"; app đã đặt tên danh mục là "Trung tâm chi phí", nên
màn hình dùng "Trung tâm chi phí" (đơn vị chịu chi phí).

Giao diện dựa trên thành phần đã có, không vẽ lại: `DataTable`, `RouteDrawer`, `RecordPage`, `SaveBar`, `FormDialog`,
`CatalogPicker`, `MoneyInput`, `TouchSwitch`, `DatePicker`, `StatusBadge`, `ToneChip`, `EmptyState`, `ScrollTabs`,
`FoldingFilterBar`, `StatStrip`. Luật dùng chúng nằm ở [.agents/rules/components.md](../../.agents/rules/components.md)
và [record-page.md](record-page.md); tài liệu này không chép lại.

## Mẫu tham khảo

Đã mở từng trang bằng trình duyệt không giao diện, chụp ảnh, đọc chữ trên trang. Ảnh để trong thư mục tạm, không đưa
vào repo.

1. **Carbon Design System, Data table** (carbondesignsystem.com/components/data-table/usage). Bố cục: tiêu đề và mô tả,
   thanh công cụ (tìm, sửa, bánh răng, nút chính có dấu cộng ở góc phải), hàng tiêu đề nền đậm, chân bảng phân trang.
   Thanh thao tác hàng loạt thay hẳn thanh công cụ khi có dòng được chọn. Lấy: mọi báo cáo kế toán có thanh công cụ
   riêng ngay trên bảng (lọc, nhóm theo, cột, Xuất Excel), giống `DataTable` đang làm; công cụ đối trừ dùng thanh hàng
   loạt để hiện "đã chọn n hoá đơn, tổng …".
2. **Carbon, Tree view** (carbondesignsystem.com/components/tree-view/usage). Mỗi cấp thụt một bậc, mũi tên mở gập chỉ ở
   nút có con, chọn là chọn cả dòng; có biến thể kèm icon thư mục và tệp. Lấy: cây tài khoản thụt lề và mũi tên, không
   dùng icon thư mục vì số hiệu tài khoản đã là dấu nhận diện; nút lá không có mũi tên nhưng giữ chỗ để chữ thẳng hàng.
3. **Odoo 18, Chart of accounts và Trial balance** (odoo.com/documentation/18.0, chart_of_accounts). Danh sách tài khoản
   phẳng cột Mã, Tên, Loại; cột trái lọc theo chữ số đầu 1 đến 9. Bảng cân đối số phát sinh gom theo nhóm tài khoản, dòng
   nhóm có mũi tên và số tổng, dòng "Total" cuối in đậm, mọi cột số căn phải. Lấy: thanh lọc nhanh theo loại 1 đến 9
   trên cây tài khoản ở điện thoại; bảng cân đối số phát sinh hiện dòng nhóm mở gập được, dòng tổng cuối đậm.
4. **Odoo 18, Payment terms** (customer_invoices/payment_terms). Bảng "Due terms" hai cột: "30.00 Percent" và "0 Days
   after invoice date", dòng thứ hai "70.00 Percent, 0 Days after end of next month", thùng rác cuối dòng, "Add a line"
   cuối bảng. Bút toán phải thu tách theo từng hạn. Lấy: trên điện thoại, mỗi dòng điều khoản đọc thành một câu ("30 %
   sau 0 ngày kể từ ngày hoá đơn"); lịch thanh toán của hoá đơn hiện từng đợt với hạn và số còn lại.
5. **Odoo 18, Payments** (accounting/payments). Hộp "Register payment" ghi nhận trả một phần, hỏi giữ phần còn lại là
   còn nợ hay xoá sổ vào tài khoản chênh lệch; màn "payments matching" ghép tiền vào hoá đơn. Lấy: khi số phân bổ ít hơn
   số còn nợ, giao diện nói rõ phần còn lại vẫn là còn nợ; nút "Xoá sổ phần chênh" là thao tác riêng, không tự làm.
6. **Dribbble, kết quả tìm "general ledger" và "accounting invoice"** (dribbble.com/search). Ba bài xem kỹ:
   "General Ledger Report" (TemiTope Aiyegbusi): báo cáo sổ cái nhóm theo tài khoản, dòng con thụt vào, Export và nút
   chính ở góc phải; "SaaS General Ledger UI" (Salim Era): danh sách bút toán bên trái, chi tiết chứng từ mở ở ngăn bên
   phải, báo cáo vẫn thấy phía sau; "Spacebook, Invoice and Accounting Software" (Shahid Mia): tổng tiền một khối căn
   phải dưới bảng dòng. Lấy: bấm một dòng báo cáo thì chứng từ mở trong ngăn kéo đè lên báo cáo, đóng là về đúng chỗ;
   khối tổng hoá đơn căn phải ngay dưới bảng thuế.
7. **Xero, trang Send invoices** (xero.com/us/accounting-software/send-invoices). Hoá đơn trên điện thoại: tiêu đề, một
   nút chính "Send", phần thân là mô tả, số lượng, thành tiền xếp dọc. Lấy: ở 390 px dòng hàng là thẻ, chỉ một nút chính
   theo trạng thái.
8. **MISA AMIS Kế toán** (amis.misa.vn/amis-ke-toan). Trang báo cáo: cột trái là nhóm báo cáo (Tiền mặt, Tiền gửi, Mua
   hàng, Bán hàng, Kho, Thuế, Tổng hợp), bên phải là tên báo cáo nhóm theo đề mục, ô tìm, ngôi sao yêu thích; tên báo cáo
   theo thói quen Việt Nam ("S35-DN: Sổ chi tiết bán hàng", "Tổng hợp công nợ phải thu khách hàng"). Lấy: khu Báo cáo
   trên trang chủ phân hệ Kế toán nhóm theo đề mục và có ô tìm; tên báo cáo dùng chữ kế toán Việt Nam quen dùng.

Không dùng được: SAP Fiori trả 403; QuickBooks lỗi HTTP/2; trang trợ giúp Xero chuyển sang đăng nhập; trang trợ giúp
MISA trả 404; Polaris của Shopify chuyển hướng; trang Business Central tải được nhưng không có ảnh màn hình.

Chưa xem trực tiếp màn erp2 trong lượt này. Phần erp2 dựa trên mã nguồn (`client/pages/catalogs/`,
`client/pages/settings/accounting/`, `client/components/`) và các luật đã ghi.

## Thao tác trên ERPNext

ERPNext ở cổng 8090, đăng nhập bằng tài khoản demo, chỉ đọc: không bấm Lưu, không duyệt, không huỷ. Chỗ phải chọn giá
trị để xem hành vi tự điền thì đặt giá trị trong trình duyệt rồi bỏ đi, không lưu. Đã chụp ở 1440 px và ba màn ở
390 px.

- **Cây tài khoản** (`/app/account/view/tree`). Thanh trên: ô tìm "Mã số", ô công ty, "Default Order", "Expand/Collapse",
  ô đánh dấu "Show all (including disabled)". Góc phải: chuyển "Chế độ xem dạng cây", "Xem", làm mới, menu ⋯, nút chính
  "Thêm Tài Khoản". Rê chuột lên nút thì hiện ✎ và ⋯; thẻ nổi ghi tên, chữ "Nhóm" và số dư. Số dư căn phải dạng
  "VND 40.574.856.114,08 Nợ"; số tài khoản là nhãn nhỏ; tài khoản đóng băng có nhãn Frozen. Bấm "Thêm Tài Khoản" mở hộp
  "Mới Tài Khoản": tên, số tài khoản (ghi chú "sẽ được bao gồm trong tên như tiền tố"), Là nhóm, Loại tài khoản; chọn
  loại Thuế thì hiện thêm thuế suất.
- **Cây trung tâm chi phí** và **cây nhóm khách hàng**: cùng khung; trung tâm chi phí có thêm "Convert to Group" và
  "Convert to Non-Group".
- **Hoá đơn bán ACC-SINV-2026-00316** (trả một phần). Sáu tab: Chi tiết, Thanh toán, Địa chỉ & Liên hệ, Điều khoản,
  Thêm thông tin, Kết nối. Đầu trang: nút "Xem" chỉ có "Sổ Kế toán", nút chính "Tạo" (Thanh toán, Trả hàng / Ghi có,
  Nhắc nợ…), "Chức năng", mũi tên trước sau, "Huỷ". Tab Chi tiết: bảng Mục (STT, mặt hàng, số lượng, đơn giá, thành
  tiền), mẫu thuế và bảng thuế (Loại, Tài khoản, Thuế suất, Số tiền ròng, Số tiền, Tổng), khối tổng, bằng chữ, làm tròn,
  tổng tạm ứng, số còn nợ. Tab Thanh toán: "Phân bổ tạm ứng tự động (FIFO)" và bảng Tạm ứng. Tab Điều khoản: mẫu điều
  khoản và lịch hai đợt (30 % hạn 18-11, 70 % hạn 18-12). "Sổ Kế toán" mở báo cáo General Ledger lọc theo số chứng từ:
  Nợ 1312, Có 5112, dòng đầu kỳ, tổng, cuối kỳ.
- **Hoá đơn bán mới.** Chọn mặt hàng khi chưa chọn khách thì bị báo phải chọn khách trước. Dưới bảng có "Thêm hàng",
  "Thêm nhiều", "Tải lên".
- **Hoá đơn mua ACC-PINV-2026-00091**: tab và khối tổng như hoá đơn bán; có số và ngày hoá đơn nhà cung cấp, Trả ngay,
  tạm giữ.
- **Chứng từ thanh toán ACC-PAY-2026-00238.** Kiểu Nhận, tài khoản ngân hàng công ty, đối tượng, từ 1311 sang 1122, số
  uỷ nhiệm chi; bảng tham chiếu (Loại, Tên, Hạn, Tổng, Còn nợ, Đã phân bổ); tổng đã phân bổ, chưa phân bổ, chênh lệch;
  nút Xoá sổ; "Sổ Cái".
- **Chứng từ thanh toán mới.** Chọn kiểu Nhận, loại Khách hàng, đối tượng "Đại lý cà phê Kim Ngân": trang tự điền tài
  khoản chi ra 1311, tài khoản thu vào 1121, tài khoản ngân hàng công ty, tên đối tượng. Số và ngày tham chiếu thành bắt
  buộc vì có tài khoản ngân hàng.
- **Phiếu kế toán ACC-JV-2026-00030 và phiếu mới.** Bảng Tài khoản, Loại đối tác, Đối tác, Ghi nợ, Ghi có; dòng tổng
  Nợ, tổng Có. Ô loại phiếu có 18 loại (Bút toán nhật ký, Bút toán Ngân hàng, Bút toán Tiền mặt, Phiếu Ghi nợ, Ghi chú
  tín dụng, Bút toán Đối ứng, Bút toán viết tắt, Mục mở…).
- **Công cụ đối soát thanh toán** (`/app/payment-reconciliation`). Ô đầu: Công ty, Loại đối tác, Đối tác, Tài khoản phải
  thu/phải trả, Tài khoản tạm ứng mặc định. Bộ lọc gập: ngày hoá đơn, ngày thanh toán, số tiền tối thiểu, tối đa, giới
  hạn, tài khoản ngân hàng/tiền mặt. Nút chính "Lấy các bút toán chưa đối soát", sau đó đổi thành Allocate, rồi
  Reconcile. Hai bảng Hoá đơn và Thanh toán có ô chọn; chân hiện tổng hoá đơn, tổng thanh toán, chênh lệch. Với khách
  "Hanbit" thấy dòng; khách không có gì thì báo "Không tìm thấy thanh toán chưa đối soát cho bên này".
- **Gỡ đối trừ, Công cụ tạo hoá đơn đầu kỳ, Kỳ kế toán, Phiếu kết chuyển**: mở danh sách và màn tạo. Công cụ đầu kỳ có
  Loại hoá đơn, "Tạo đối tác nếu thiếu", bảng hoá đơn, nút chính "Create Invoices"; bật tạo đối tác thì cột đối tác đổi
  nhãn.
- **Cài đặt kế toán**: tám tab (Hoá đơn và Thanh toán, Thanh toán, Hạn mức tín dụng, Tài sản, Đóng Tài khoản, Báo cáo,
  Others, Document Naming). **Công ty**: tab Chi tiết, Tài khoản, Đóng Tài khoản, Mua và Bán, Tồn kho và Sản xuất, Trang
  tổng quan. **Chart of Accounts Importer**: chọn công ty, tải tệp, "Download Template", xem trước cây trước khi nạp.
- **Báo cáo.** General Ledger: lọc công ty, sổ tài chính, từ ngày, đến ngày, tài khoản, số chứng từ; cột Ngày, Tài khoản,
  Nợ, Có, Số dư, Loại chứng từ, Loại phụ, Số chứng từ, Đối ứng, Loại đối tác, Đối tác, Trung tâm chi phí, Chứng từ được
  thanh toán, Số hoá đơn nhà cung cấp. Trial Balance: lọc năm tài chính, từ, đến, trung tâm chi phí, các ô đánh dấu (hiện
  số 0, hiện số ròng…); cột Mở Nợ, Mở Có, Nợ, Có, Đóng Nợ, Đóng Có; dạng cây. Accounts Receivable: thanh tuổi nợ có màu
  theo khoảng (<0, 0-30, 31-60, 61-90, 91-120, 121 trở lên) và hơn hai mươi bộ lọc. Bản tổng hợp theo đối tượng có cột
  tuổi nợ. Sales Register: mỗi tài khoản doanh thu và thuế một cột.
- **Ở 390 px.** Hoá đơn bán là một cột ô dài, sáu tab tràn ngang bị cắt, nút chính và ⋯ dồn lên đầu. Sổ cái là bảng rộng
  bị cắt, cuộn ngang, bộ lọc nằm sau ⋯. Cây tài khoản giữ thụt lề, tên dài bị cắt. Đây là chỗ erp2 làm khác: dòng thành
  thẻ, bộ lọc ra ngoài, cây đi từng cấp.

Hành vi phía trình duyệt đọc thêm trong mã JS của ERPNext (`account_tree.js`, `company.js`, `customer.js`,
`supplier.js`, `item_group.js`, `mode_of_payment.js`, `item_tax_template.js`, `taxes_and_totals.js`,
`sales_invoice.js`, `purchase_invoice.js`, `payment_entry.js`, `journal_entry.js`, `payment_reconciliation.js`,
`opening_invoice_creation_tool.js`). Từng hành vi ghi ở màn tương ứng bên dưới.

## Quy ước chung

### Bốn bề rộng

Mọi màn kiểm ở 1440, 1024, 768 và 390 px, có cảm ứng. Ngăn kéo chứng từ rộng hết cỡ lớn nhất trong `DRAWER_WIDTH`, mở
rộng thì gần trọn màn nhưng vẫn là lớp phủ. Dưới 768 px ngăn kéo chiếm trọn màn. Bảng dòng trong form là bảng khi khung
chứa rộng từ 40rem, hẹp hơn thì thành thẻ (như `PriceLinesEditor`). Cột phải 320 px của `RecordPage` xuống dưới phần
chính khi thân ngăn hẹp hơn `@container/drawer` cho phép. Vùng chạm ít nhất 44 px; không nút hình viên thuốc.

### Số tiền

Số tiền căn phải, chữ số đều (`tabular-nums`), nhóm nghìn bằng dấu chấm, không ghi "VND" trong ô bảng (tiêu đề cột ghi
"(VND)" một lần). Ô nhập dùng `MoneyInput`. Giai đoạn 1 chỉ một tiền tệ nên mọi ô tỷ giá, ô `base_*` và ô "theo tiền
công ty" ẩn. Số dư ghi kèm chữ "Nợ" hoặc "Có" thay cho dấu âm. Số âm trong báo cáo ghi dấu trừ, không tô đỏ; chỉ chênh
lệch phải bằng 0 mà khác 0 mới dùng màu lỗi.

### Tài khoản trong ô chọn

Ô chọn tài khoản hiện số hiệu ở một cột hẹp chữ đều bên trái và tên bên phải, tìm theo cả số và tên. Đây là chỗ khác
luật "chỉ hiện tên" của ô chọn danh mục, nêu ở mục cuối để chủ dự án chốt. Ô chỉ liệt kê tài khoản lá còn dùng, trừ ô
cha. Mỗi ô có bộ lọc riêng theo công dụng (`account_type`) và gốc (`root_type`), ghi ở từng màn. Thiếu tài khoản thì
dòng "Tạo …" không có: tài khoản là cây, tạo ở màn cây.

### Trạng thái chứng từ

Chứng từ kế toán đi theo quy trình chung ([process.md](../../.agents/rules/process.md)): Nháp, Đang duyệt, Bị trả lại,
Đã duyệt, Đã huỷ. Ghi sổ khi sang Đã duyệt, đảo sổ khi Huỷ, sửa là Huỷ rồi Nhân bản. Hoá đơn sau khi duyệt có trạng
thái thanh toán do server tính (Chưa trả, Trả một phần, Đã trả, Trả hàng, Đã có trả hàng); cột Trạng thái của danh sách
và nhãn trên đầu ngăn hiện trạng thái thanh toán thay chữ "Đã duyệt", như ERPNext chỉ hiện một trạng thái. Quá hạn
không phải trạng thái: hiện thêm chữ "Quá hạn" màu đỏ cạnh nhãn. Màu năm trạng thái thanh toán chờ chủ dự án chọn.

### Bốn trạng thái của màn

- **Đang tải**: khung xương đúng bố cục (hàng bảng, ô form), không xoay giữa màn. Tính lại tổng tiền chạy trong trình
  duyệt nên không có trạng thái tải; gọi server để tự điền (chi tiết mặt hàng, chi tiết đối tượng) thì ô đích hiện mờ
  và chặn Lưu tới khi xong.
- **Rỗng**: `EmptyState` nói vì sao rỗng và việc làm tiếp (một nút), không hình minh hoạ to.
- **Lỗi**: lỗi ô hiện dưới ô, lỗi dòng gắn theo vị trí `lines.<bảng>.<thứ tự>.<ô>` và cuộn tới dòng đầu tiên lỗi; lỗi
  nghiệp vụ mã `ACCOUNTING_*` hiện trong hộp nói rõ con số (ví dụ "Vượt hạn mức 12.000.000, công nợ hiện 95.000.000, hạn
  mức 100.000.000") và việc làm được; lỗi mạng giữ nguyên dữ liệu đang nhập và có nút Thử lại.
- **Quyền**: không có quyền xem thì route trả màn "không có quyền" của khung; có xem không có sửa thì form chỉ đọc, nút
  thao tác ẩn, không xám. Báo cáo cần `accounting.reports.view`; bấm dòng báo cáo mở chứng từ theo phạm vi của người
  xem, ngoài phạm vi thì báo "Bạn không có quyền xem chứng từ này", không mở ngăn rỗng.

### Chữ

Thuật ngữ nghiệp vụ tiếng Việt, lần đầu xuất hiện trên một màn có nghĩa trong ngoặc ở chữ phụ hoặc gợi ý ô (ví dụ "Đối
trừ (ghép tiền đã trả vào hoá đơn)"). Từ kỹ thuật giữ tiếng Anh. Mọi chữ đi qua khoá dịch ở `client/locales/`.

## 1. Cây tài khoản, cây trung tâm chi phí và khung cây dùng chung

### Mục đích

Xem, tìm và sửa cấu trúc của các danh mục dạng cây: hệ thống tài khoản, trung tâm chi phí (hai cây nhiều gốc), nhóm
hàng, nhóm khách hàng, khu vực, nhóm nhà cung cấp (một gốc). Màn cây chưa có; API đã có (`tree/children`,
`ancestors`, luật TREE\_\*).

### Vào màn

Trang danh sách của danh mục dạng cây có thêm công tắc xem "Cây | Bảng" ở thanh công cụ. Tài khoản và trung tâm chi phí
mở mặc định ở dạng Cây; bốn danh mục nhóm mở mặc định ở dạng Cây như ERPNext. Lựa chọn lưu theo người xem trong trình
duyệt. Dạng Bảng giữ nguyên `CatalogListPage` hiện có. Bấm một dòng ở cả hai dạng đều mở `CatalogRecordDrawer`.

### Bố cục

```text
1440 / 1024
┌──────────────────────────────────────────────────────────────────────────────┐
│ Hệ thống tài khoản                         [Cây|Bảng] [⚙] [+ Thêm tài khoản] │
│ [Tìm số hoặc tên…]  [Tài sản][Nợ phải trả][Vốn][Doanh thu][Chi phí]          │
│ [Mở hết] [Gập hết]  ☐ Hiện tài khoản ngừng dùng                              │
├──────┬───────────────────────────────────┬─────────────┬─────────────────┬───┤
│ Số   │ Tên tài khoản                     │ Công dụng   │ Số dư (VND)     │   │
├──────┼───────────────────────────────────┼─────────────┼─────────────────┼───┤
│      │ ▾ Tài sản                         │             │  12.480.000 Nợ  │ ⋮ │
│ 11   │   ▾ Tiền                          │             │   3.200.000 Nợ  │ ⋮ │
│ 111  │     ▸ Tiền mặt                    │ Tiền mặt    │   1.000.000 Nợ  │ ⋮ │
│ 112  │     ▾ Tiền gửi ngân hàng          │ Ngân hàng   │   2.200.000 Nợ  │ ⋮ │
│ 1121 │         Tiền gửi VND              │ Ngân hàng   │   2.200.000 Nợ  │ ⋮ │
│ 1281 │         Tiền gửi có kỳ hạn  [Đóng băng]          │               0 │ ⋮ │
└──────┴───────────────────────────────────┴─────────────┴─────────────────┴───┘

768: bỏ cột Công dụng (hiện trong ngăn bản ghi); số dư giữ.

390: đi từng cấp
┌──────────────────────────────┐
│ ‹ Tài sản › 11 › 112         │  thanh đường đi, bấm một chặng để lùi về
│ [Tìm số hoặc tên…]           │
│ [1][2][3][4][5][6][7][8][9]  │  lọc nhanh theo chữ số đầu
├──────────────────────────────┤
│ 1121                       › │  nút nhóm có ›, chạm vào nhóm là đi vào
│ Tiền gửi VND   2.200.000 Nợ  │
│ 1122                       › │
│ Tiền gửi ngoại tệ        0   │
└──────────────────────────────┘
       [+ Thêm tài khoản]        nút nổi cuối màn
```

Trên điện thoại cây không thụt lề mà đi từng cấp: chạm nút nhóm thì vào trong, chạm nút lá thì mở ngăn bản ghi, mũi
tên ⋮ của dòng vẫn có. Thụt lề sâu bốn năm cấp ở 390 px ăn hết chỗ của tên (đã thấy ở ERPNext trên điện thoại). Kết quả
tìm ở điện thoại là danh sách phẳng, dòng phụ ghi đường đi ("Tài sản › 11 › 112").

### Hàng và cột

- Cột Số chỉ có ở tài khoản (`account_number`) và trung tâm chi phí khi có số. Các cây nhóm không có cột này.
- Tên: thụt 1rem mỗi cấp, mũi tên chỉ ở nút nhóm, nút lá giữ chỗ mũi tên. Nút nhóm chữ đậm vừa. Nút ngừng dùng chữ mờ
  và nhãn "Ngừng dùng"; chỉ hiện khi bật "Hiện tài khoản ngừng dùng" (như "Show all" của ERPNext).
- Công dụng (`account_type`) là `ToneChip` trung tính; tài khoản thuế ghi thêm thuế suất ("Thuế 10 %").
- Nhãn "Đóng băng" khi `freeze_account` là Có.
- Số dư chỉ hiện khi Cài đặt kế toán bật `show_balance_in_coa` và người xem có `accounting.reports.view`. Nút nhóm hiện
  tổng của nhánh. Trước khi có sổ cái (B4) cột ẩn hẳn, không hiện số 0.
- Cây nhóm hàng, nhóm khách hàng, khu vực, nhóm nhà cung cấp chỉ có cột Tên và ⋮, cộng các cột chính của danh mục ở
  `CATALOG_CONFIGS` nếu có (ví dụ bảng giá mặc định của nhóm khách).

### Thao tác

Menu ⋮ của dòng, theo thứ tự:

1. **Thêm con** (chỉ nút nhóm): mở hộp tạo `md` với ô cha điền sẵn và khoá.
2. **Sửa**: mở ngăn bản ghi.
3. **Chuyển nhánh**: hộp nhỏ một ô "Nhóm cha mới", ô chọn chỉ liệt kê nút nhóm, bỏ chính nút và nhánh dưới nó
   (`exclude`). Lưu thì cả nhánh đi theo. Không kéo thả: ERPNext không có, và kéo thả trên cảm ứng dễ nhầm.
4. **Chuyển thành nhóm** / **Chuyển thành chi tiết**: như "Convert to Group/Non-Group" của ERPNext. Nút có con không
   chuyển thành chi tiết được (`TREE_GROUP_HAS_CHILDREN`); tài khoản đã có bút toán không chuyển thành nhóm được (lỗi
   của B4).
5. **Xem sổ cái** (chỉ tài khoản, cần quyền báo cáo): mở Sổ cái chi tiết lọc theo tài khoản, gồm cả nhánh.
6. **Ngừng dùng** / **Dùng lại**, **Xoá**: như danh mục thường. Xoá nút có con báo `TREE_HAS_CHILDREN`.

Thanh trên: ô tìm khớp số và tên, bấm kết quả thì gọi `ancestors` để mở các nhánh cha và tô nền dòng tìm thấy, cuộn tới
nó. Chip loại gốc (Tài sản, Nợ phải trả, Vốn chủ sở hữu, Doanh thu, Chi phí) chỉ có ở cây tài khoản, chọn một chip là chỉ
hiện gốc đó. "Mở hết" nạp từng cấp tới hết cây (tài khoản Thông tư 99 có 188 dòng nên nạp hết được); cây lớn hơn 2.000
nút thì "Mở hết" chỉ mở hai cấp đầu và nói rõ.

Nút chính "Thêm tài khoản" mở hộp tạo với ô cha trống; tài khoản và trung tâm chi phí có thêm "Thêm gốc" trong menu ⋯ của
trang, cho người được luật của loại cho phép.

### Hộp tạo tài khoản (hộp `md`)

Theo hộp "Mới Tài Khoản" của ERPNext, đủ ô giai đoạn 1 của Account:

- Nhóm chính: `parent_account` (bắt buộc trừ khi thêm gốc; chỉ nút nhóm), `account_name` (bắt buộc), `account_number`,
  `is_group` (`TouchSwitch`, chỉ sửa được lúc tạo).
- Công dụng: `account_type`, `tax_rate` (hiện khi không phải nhóm và công dụng là Thuế), `balance_must_be`,
  `freeze_account`.
- Chỉ đọc, tự điền từ cha: `root_type`, `report_type`, hiện thành một dòng chữ phụ "Thuộc gốc Tài sản, lên Bảng cân đối
  kế toán". Thêm gốc thì `root_type` là ô chọn bắt buộc và `report_type` tự suy ra.
- Ẩn: `account_currency` (VND), `company`.

Tạo xong thì nút mới hiện trong cây, nhánh cha mở ra, dòng mới tô nền hai giây. Có nút "Lưu và thêm tiếp" giữ nguyên ô
cha.

### Trung tâm chi phí

Cùng khung, đủ sáu ô giai đoạn 1 của Cost Center trong hộp tạo. Không có cột số dư. Có "Chuyển thành nhóm/chi tiết".

### Trạng thái

- Rỗng: cây tài khoản chưa có gốc nào thì `EmptyState` "Chưa có hệ thống tài khoản" với nút "Nạp hệ thống tài khoản" dẫn
  tới tab Sơ đồ tài khoản của Cài đặt kế toán (người có `accounting.settings`); người khác chỉ thấy chữ. Tìm không ra:
  "Không có tài khoản khớp …".
- Đang tải: mỗi nhánh khi mở hiện ba dòng xương thụt đúng cấp. Nhánh hơn 500 con thì cuối nhánh có "Xem thêm" (API trả
  `hasMore`).
- Lỗi: lỗi nạp nhánh hiện ngay trong nhánh với nút Thử lại, các nhánh khác không ảnh hưởng.
- Quyền: không có quyền sửa danh mục thì menu ⋮ chỉ còn Xem sổ cái và nút chính ẩn.

### Cần từ phía server

`tree/children` trả thêm số dư mỗi nút khi bật `show_balance_in_coa` (B4 hoặc B9, tính cả nhánh như ERPNext
`get_children` với `get_balance`); một API tìm trả nút kèm đường đi để điện thoại hiện dòng phụ.

## 2. Trình sửa dòng con dùng chung

### Mục đích

Một thành phần sửa bảng dòng con cho mọi danh mục và chứng từ kế toán, thay cho việc mỗi màn tự viết. Biểu mẫu khách hàng
đang mất ô hạn mức công nợ vì dòng con chưa có chỗ hiện; thành phần này trả lại.

### Thành phần

`LinesEditor`, tổng quát hoá từ `PriceLinesEditor` và giữ mọi hành vi của nó (bảng khi rộng từ 40rem, thẻ khi hẹp hơn,
Enter nhảy xuống dòng dưới, lỗi theo vị trí dòng). Khai báo mỗi cột: ô, nhãn, độ rộng, kiểu ô (chọn danh mục, tiền,
phần trăm, số, ngày, chọn cố định, công tắc, chỉ đọc), điều kiện hiện theo dòng (`depends_on`), điều kiện chỉ đọc theo
dòng, bộ lọc ô chọn theo dòng và theo đầu chứng từ (`pickWhere` nhận cả dòng lẫn đầu), hàm tự điền khi đổi một ô, ô
thuộc bảng hay chỉ thuộc phần chi tiết dòng. Khai báo bảng: số dòng tối thiểu, tối đa, có chọn nhiều để xoá, có đổi thứ
tự, dòng tổng ở chân.

```text
≥ 40rem
┌───┬──────────────────────┬───────────┬──────────────┬───────────────┬───┐
│ # │ Cột chính            │ Cột       │ Cột          │  Thành tiền   │   │
├───┼──────────────────────┼───────────┼──────────────┼───────────────┼───┤
│ 1 │ [ô chọn            ] │ [  2    ] │ [ 150.000  ] │      300.000  │ ⋮ │
│ 2 │ [ô chọn            ] │ [  1    ] │ [  90.000  ] │       90.000  │ ⋮ │
├───┴──────────────────────┴───────────┴──────────────┴───────────────┴───┤
│ [+ Thêm dòng]                                     Tổng      390.000     │
└──────────────────────────────────────────────────────────────────────────┘

< 40rem (thẻ)
┌──────────────────────────────┐
│ 1  Tên mặt hàng            ⋮ │
│ Số lượng [ 2 ]  Đơn giá [ ]  │
│ Thành tiền         300.000   │
│ 30 % sau 0 ngày kể từ ngày…  │  dòng tóm tắt đọc thành câu (nếu khai báo)
└──────────────────────────────┘
[+ Thêm dòng]  (rộng hết thẻ)
```

Menu ⋮ của dòng: Mở chi tiết dòng, Chèn dòng phía trên, Nhân đôi, Lên, Xuống, Xoá. Bảng có chọn nhiều thì hiện ô chọn ở
đầu dòng và thanh "Xoá n dòng đã chọn". Dòng có nhiều ô hơn số cột vừa bảng (dòng hàng hoá đơn) thì các ô còn lại nằm ở
**chi tiết dòng**: hộp `md` trên máy tính, tấm từ đáy trên điện thoại, có ‹ › để sang dòng trước sau như form dòng của
ERPNext. Bảng ít ô thì không có chi tiết dòng.

Bảng tối đa một dòng (giai đoạn 1 chỉ một công ty: dòng tài khoản đối tượng, hạn mức công nợ, mặc định mặt hàng, tài
khoản hình thức thanh toán) **không vẽ thành bảng** mà vẽ thành các ô thường trong một nhóm form; lưu vẫn là một dòng.
Để trống mọi ô thì không lưu dòng.

### Áp vào danh mục

Từng chỗ dưới đây đủ ô giai đoạn 1 của bảng dòng tương ứng trong bảng trường khai báo.

**Mẫu thuế bán, mẫu thuế mua** (dòng `taxes`): cột Cách tính (`charge_type`), Dòng tham chiếu (`row_id`, hiện khi tính
trên dòng trước), Tài khoản thuế (`account_head`), Thuế suất (`rate`), Tiền thuế (`tax_amount`, chỉ sửa khi Thực tế),
Diễn giải. Chi tiết dòng: Trung tâm chi phí, Đã gồm trong đơn giá (`included_in_print_rate`); phía mua thêm Tính thuế
cho (`category`) và Cộng hay trừ (`add_deduct_tax`) lên bảng. Hành vi theo `setup_tax_filters` của ERPNext:

- chưa chọn Cách tính thì ô tài khoản khoá, gợi ý "Chọn cách tính trước";
- ô tài khoản lọc công dụng Thuế, Chịu phí và gốc Chi phí (bán) hoặc Doanh thu, Định giá (mua), nút lá;
- chọn tài khoản thì điền Thuế suất từ `tax_rate` của tài khoản và Diễn giải bằng tên tài khoản nếu Diễn giải trống;
- Cách tính Thực tế thì Thuế suất về 0 và khoá, Tiền thuế mở; cách khác thì ngược lại;
- dòng đầu không được chọn cách tính trên dòng trước; `row_id` mặc định là dòng liền trên, phải nhỏ hơn số thứ tự
  dòng; đổi thứ tự dòng mà làm `row_id` sai thì dòng ấy báo lỗi tại chỗ;
- "Đã gồm trong đơn giá" khoá khi Thực tế (và khi `category` là Giá trị kho ở phía mua).

**Mẫu điều khoản thanh toán** (dòng `terms`): cột Điều khoản (`payment_term`), Tỷ lệ (`invoice_portion`), Tính hạn theo,
Số ngày, Số tháng (hiện theo kiểu tính hạn), Hình thức thanh toán. Chi tiết dòng: Diễn giải, Kiểu chiết khấu, Chiết khấu,
Tính hạn chiết khấu theo, Thời hạn chiết khấu. Chọn điều khoản thì chép mọi ô `fetch_from` từ điều khoản (vẫn sửa được
như ERPNext). Chân bảng hiện "Tổng tỷ lệ 100 %"; khác 100 % thì chữ màu lỗi và Lưu báo lỗi. Thẻ trên điện thoại có câu
tóm tắt "30 % sau 0 ngày kể từ ngày hoá đơn".

**Thuế theo mặt hàng** (Item Tax Template, dòng `taxes`): Loại thuế (`tax_type`, tài khoản lọc Thuế, Chịu phí, Doanh
thu, Chi phí, nút lá như `item_tax_template.js`), Thuế suất, Không áp dụng (`not_applicable`; bật thì thuế suất khoá).

**Hình thức thanh toán** (dòng `accounts`, một dòng): ô "Tài khoản mặc định", lọc công dụng Ngân hàng, Tiền mặt hoặc
Phải thu, nút lá (`mode_of_payment.js`).

**Khách hàng, nhóm khách hàng** (nhóm form "Kế toán"): dòng `accounts` một dòng thành hai ô "Tài khoản phải thu riêng"
(lọc Phải thu, gốc Tài sản) và "Tài khoản nhận trả trước riêng" (lọc Phải thu, gốc Nợ phải trả; hiện khi công ty bật ghi
trả trước vào tài khoản riêng); dòng `credit_limits` một dòng thành ô "Hạn mức công nợ" (`MoneyInput`, để trống là không
giới hạn; làm bằng `LinesEditor` kiểu `single`, vẫn lưu ở bảng con), còn `overdue_billing_threshold` chỉ hiện khi Cài đặt bật `enable_overdue_billing_threshold`. Khách hàng có
thêm `payment_terms`, `is_frozen`, `on_hold`, `release_date` (hiện khi `on_hold`); nhóm khách có `payment_terms`. Ô để
trống có chữ mờ nói giá trị thừa hưởng: "Theo nhóm: 1311" hoặc "Theo công ty: 131".

**Nhà cung cấp, nhóm nhà cung cấp**: dòng `accounts` như khách hàng nhưng lọc ngược: tài khoản phải trả (Phải trả, gốc Nợ
phải trả), trả trước riêng (Phải trả, gốc Tài sản); không có hạn mức. Nhà cung cấp có `payment_terms`, `is_frozen`,
`on_hold`, và `hold_type`, `release_date` hiện khi tạm giữ; nhóm nhà cung cấp có `payment_terms`.

**Mặt hàng, nhóm hàng** (nhóm form "Kế toán"): `item_defaults` / `item_group_defaults` một dòng thành các ô Tài khoản
doanh thu (gốc Doanh thu), Tài khoản chi phí (gốc Chi phí), Trung tâm chi phí bán, Trung tâm chi phí mua, Nhà cung cấp
mặc định, Bảng giá mặc định, Tài khoản chiết khấu. Các ô `vf_*` chỉ đọc của bảng trường không thành ô riêng mà thành chữ
mờ trong ô trống ("Theo nhóm hàng Cà phê: 5111"). Dòng `taxes` là bảng nhiều dòng: Mẫu thuế theo mặt hàng, Áp dụng từ
ngày, Giá thuần từ, Giá thuần đến. Mặt hàng có thêm `max_discount`.

### Trạng thái

- Rỗng: bảng chưa có dòng hiện một dòng chữ mờ "Chưa có dòng nào" và nút Thêm dòng, không `EmptyState` to.
- Lỗi: lỗi ô tô viền ô đó; thẻ trên điện thoại có lỗi thì cả thẻ có chữ lỗi ở đầu thẻ ("Dòng 3: thiếu tài khoản").
- Quyền: form chỉ đọc thì bảng là bảng hiển thị, không ô nhập, không ⋮.

## 3. Cài đặt kế toán

### Mục đích

Trang System settings › Kế toán (đã có ba tab Công ty, Thiết lập, Sơ đồ tài khoản). Thiết kế lại cách xếp ô, thêm tab
Khoá sổ và màn nạp hệ thống tài khoản có xem trước. Quyền `accounting.settings`: `read` xem, `update` sửa.

### Bố cục

```text
1440 / 1024
┌ Cài đặt hệ thống › Kế toán ────────────────────────────────────────────────┐
│ [Công ty] [Thiết lập] [Sơ đồ tài khoản] [Khoá sổ]                          │
├────────────────────────────────────────────────────────────────────────────┤
│ Công nợ                                                                    │
│  Tài khoản phải thu mặc định [1311 Phải thu KH trong nước ▾]  Phải trả [▾] │
│  Hạn mức công nợ mặc định [        ]   Mẫu điều khoản mặc định [▾]         │
│ Doanh thu và chi phí                                                       │
│  …                                                                         │
└──────────────────────────────────────────── [Huỷ thay đổi] [Lưu] (SaveBar) ┘

768: hai cột ô thành một cột ở nhóm có ô dài.  390: một cột, tab cuộn ngang (ScrollTabs).
```

Mỗi tab một form, `SaveBar` nổi khi có thay đổi, rời tab khi chưa lưu thì hỏi như mọi form.

### Tab Công ty

Đủ ô giai đoạn 1 của Company, xếp theo nhóm. Mọi ô tài khoản lọc nút lá, đúng công ty, theo `setup_queries` của
`company.js`:

- **Chung**: `default_currency` (chỉ đọc, VND), `cost_center` (trung tâm chi phí mặc định, nút lá). Hai ô
  `create_chart_of_accounts_based_on`, `chart_of_accounts` thuộc tab Sơ đồ tài khoản, không lặp ở đây.
- **Công nợ**: `default_receivable_account` (công dụng Phải thu), `default_payable_account` (Phải trả), `credit_limit`,
  `payment_terms`.
- **Doanh thu và chi phí**: `default_income_account` (gốc Doanh thu), `default_expense_account` (gốc Chi phí),
  `default_discount_account`, `write_off_account`, `bank_charges_account` (gốc Chi phí).
- **Làm tròn**: `round_off_account`, `round_off_cost_center` (nút lá), `round_off_for_opening`.
- **Tiền**: `default_cash_account` (công dụng Tiền mặt), `default_bank_account` (Ngân hàng).
- **Trả trước và đối trừ**: công tắc `book_advance_payments_in_separate_party_account`; bật thì hiện
  `default_advance_received_account` (Phải thu, gốc Nợ phải trả), `default_advance_paid_account` (Phải trả, gốc Tài sản)
  và `reconcile_on_advance_payment_date`; tắt thì các ô ấy ẩn nhưng giữ giá trị. `reconciliation_takes_effect_on` luôn
  hiện.
- `accounts_frozen_till_date` và `role_allowed_for_frozen_entries` nằm ở tab Khoá sổ.

Ô tài khoản đang trống mà bộ nạp có thể điền (theo số hiệu Thông tư 99) thì có dòng gợi ý "Bộ nạp gợi ý 5111" với nút
Dùng.

### Tab Thiết lập

Đủ 18 ô giai đoạn 1 của Accounts Settings, nhóm theo tab ERPNext gộp lại thành nhóm form:

- **Hoá đơn và thanh toán**: `check_supplier_invoice_uniqueness`, `unlink_payment_on_cancellation_of_invoice`,
  `confirm_before_resetting_posting_date`, `enable_discounts_and_margin`, `preview_mode`.
- **Thuế**: `add_taxes_from_item_tax_template`, `add_taxes_from_taxes_and_charges_template`, `round_row_wise_tax`,
  `book_tax_discount_loss`.
- **Hạn mức và quá hạn**: `credit_controller` (chọn vai trò), `enable_overdue_billing_threshold`;
  `role_allowed_to_bypass_overdue_billing` hiện khi bật.
- **Sổ và báo cáo**: `show_balance_in_coa`, `merge_similar_account_heads`, `ignore_is_opening_check_for_reporting`,
  `default_ageing_range` (ô chữ "30, 60, 90, 120", kiểm là dãy số tăng), hai ô độ dài ghi chú.

Công tắc dùng `TouchSwitch`, mỗi công tắc một dòng giải thích ngắn bằng tiếng Việt dưới nhãn (ERPNext có mô tả cho hầu
hết ô này).

### Tab Sơ đồ tài khoản (nạp hệ thống tài khoản)

```text
┌ Sơ đồ tài khoản ───────────────────────────────────────────────────────────┐
│ Hệ thống đang có 188 tài khoản, chưa có bút toán.                          │
│ Nạp lại sẽ xoá hệ thống hiện tại.                                          │
│                                                                            │
│ ( ) Mẫu có sẵn   [Thông tư 99/2025 ▾]                                      │
│ ( ) Từ tệp       [Chọn tệp CSV hoặc Excel]   Tải tệp mẫu                   │
│                                                        [Xem trước]         │
├────────────────────────────────────────────────────────────────────────────┤
│ Xem trước: 190 tài khoản, 5 gốc            2 lỗi                           │
│ ┌ Lỗi ───────────────────────────────────────────────────────────────────┐ │
│ │ Dòng 14  "3388 Phải trả khác": cha "338" không phải nhóm               │ │
│ │ Dòng 52  "711 Thu nhập khác": thiếu loại gốc                            │ │
│ └────────────────────────────────────────────────────────────────────────┘ │
│ [cây xem trước, chỉ đọc, cùng khung mục 1]                                 │
│                                            [Nạp hệ thống tài khoản] (khoá) │
└────────────────────────────────────────────────────────────────────────────┘
```

- Hai nguồn như Chart of Accounts Importer của ERPNext: mẫu đi kèm app, hoặc tệp CSV/Excel theo tệp mẫu tải về.
- "Xem trước" gửi tệp lên để server kiểm, không ghi gì; kết quả là cây chỉ đọc cùng khung mục 1 và danh sách lỗi theo số
  dòng tệp: thiếu gốc, thiếu loại gốc, số trùng, cha không có, cha không phải nhóm, vòng lặp. Bấm một lỗi thì cây cuộn
  tới dòng ấy.
- Còn lỗi thì nút "Nạp hệ thống tài khoản" khoá. Hết lỗi thì nút mở; bấm thì hộp xác nhận nói rõ sẽ xoá bao nhiêu tài
  khoản cũ, tạo bao nhiêu tài khoản mới, điền những tài khoản mặc định nào.
- Đã có bút toán (`LedgerProbe` trả "có") thì cả phần nạp ẩn, thay bằng câu "Đã có bút toán nên không nạp lại được. Sửa
  từng tài khoản ở Hệ thống tài khoản." và nút dẫn tới cây.
- Nạp xong: báo số tài khoản đã tạo, tài khoản mặc định đã điền, nút "Mở hệ thống tài khoản".

### Tab Khoá sổ

Ô `accounts_frozen_till_date` ("Khoá sổ đến hết ngày") và `role_allowed_for_frozen_entries` ("Vai trò được ghi vào kỳ đã
khoá"). Dưới ô ngày có câu giải thích: chứng từ có ngày hạch toán từ ngày này trở về trước không ghi, không huỷ được, trừ
người có vai trò trên. Đổi ngày khoá sổ về trước ngày đang đặt (mở lại kỳ đã khoá) thì hỏi xác nhận. Ba thay đổi gần
nhất lấy từ nhật ký hệ thống hiện dưới form với liên kết tới Nhật ký. Kỳ kế toán và phiếu kết chuyển là giai đoạn 2 (mục
13 của thiết kế kế toán) và sẽ thêm vào tab này; giai đoạn 1 không có chỗ trống cho chúng.

### Trạng thái

- Đang tải: xương form theo nhóm.
- Lỗi lưu: lỗi gắn từng ô; tài khoản không hợp lệ (sai công dụng, là nhóm) báo tại ô.
- Quyền: chỉ có `read` thì form chỉ đọc, phần nạp ẩn, tab Khoá sổ chỉ hiện ngày.

### Cần từ phía server

API xem trước nạp hệ thống tài khoản (kiểm, không ghi, trả cây và lỗi theo dòng tệp) và tệp mẫu CSV/Excel. Bộ nạp B2 đã
kiểm các lỗi này lúc nạp; chỉ cần tách bước kiểm ra.

## 4. Khung chứng từ kế toán

Bốn loại chứng từ (hoá đơn bán, hoá đơn mua, chứng từ thanh toán, phiếu kế toán) dùng chung một khung. Mục 5 đến 7 chỉ
ghi phần riêng.

### Danh sách

`DataTable` theo luật bảng: cột đầu là số chứng từ (đậm), cột Trạng thái, cột ngày hạch toán, đối tượng, số tiền căn
phải, thêm cột riêng từng loại. Bộ lọc chip: trạng thái, khoảng ngày, đối tượng, "Quá hạn" (hoá đơn). Nút chính "Tạo …".
Điện thoại: `renderCard` hai dòng: số và nhãn trạng thái; đối tượng, ngày, số tiền.

### Ngăn chứng từ

Mở trong `RouteDrawer` cỡ lớn nhất, nội dung là `RecordPage`.

```text
1440
┌──────────────────────────────────────────────────────────────────────────────────┐
│ HĐ-2026-00316  [Trả một phần] Quá hạn           [Ghi nhận thanh toán] [⋯]  [⤢] [×]│
│ Hanbit Coffee Distribution Co.                                                   │
│ [Chi tiết] [Thanh toán] [Bút toán] [Nhật ký]                                     │
├──────────────────────────────────────────────────────┬───────────────────────────┤
│ phần chính (form hoặc xem)                           │ Số tiền                   │
│                                                      │  Tổng thanh toán 33.000.000│
│                                                      │  Đã trả          10.000.000│
│                                                      │  Còn nợ          23.000.000│
│                                                      │  Hạn 18/12/2026  Quá hạn   │
│                                                      │ Đối tượng                 │
│                                                      │ Liên quan                 │
│                                                      │ Tệp đính kèm              │
│                                                      │ Bình luận                 │
└──────────────────────────────────────────────────────┴───────────────────────────┘

1024: ngăn rộng gần hết màn, cột phải giữ 320 px nếu thân ngăn còn đủ chỗ cho bảng dòng ở dạng bảng; không đủ thì
cột phải xuống dưới phần chính.
768 và 390: trọn màn; đầu ngăn rút còn số, nhãn, nút chính và ⋯; tab cuộn ngang; cột phải thành các khối dưới phần
chính, riêng khối Số tiền lên đầu thân ngăn dạng một dải ba số.
```

Đầu ngăn dính khi cuộn. Đúng một nút chính theo trạng thái; mọi thao tác khác vào ⋯. Nháp mở ở dạng form có `SaveBar`;
từ Đang duyệt trở đi là dạng xem. Khối "Liên quan" ở cột phải liệt kê chứng từ gắn với chứng từ này (thanh toán của hoá
đơn, hoá đơn trả hàng, hoá đơn gốc, phiếu đảo), mỗi dòng mở ngăn chồng lên. Không có khối người tạo, người sửa.

### Tab Bút toán

Thay nút "Xem ▸ Sổ Kế toán" của ERPNext. Đã duyệt: bảng dòng sổ cái của chứng từ (Tài khoản, Đối tượng, Trung tâm chi
phí, Nợ, Có, Diễn giải) và dòng tổng Nợ bằng Có; dưới bảng có "Mở trong Sổ cái chi tiết" (cần quyền báo cáo). Nháp: tab
tên "Bút toán (xem trước)", server dựng bút toán mà không ghi; bút toán chưa cân hoặc thiếu tài khoản thì hiện lỗi đó
thay bảng. Chứng từ đã huỷ hiện cả dòng gốc và dòng đảo, dòng đảo chữ mờ.

### Chuyển trạng thái

- Nút chính khi Nháp là bước của quy trình (gửi duyệt, hoặc duyệt thẳng khi loại không có luồng duyệt). Bước sang Đã
  duyệt là ghi sổ: hộp xác nhận nói "Ghi sổ … Sau khi ghi, muốn sửa phải huỷ rồi nhân bản." Khi Cài đặt bật
  `preview_mode` (cổng ghi sổ kiểm ngay lúc lưu, chưa ghi), lỗi bút toán hiện ngay khi lưu nháp, gắn vào tab Bút toán
  (xem trước), thay vì đợi tới lúc duyệt.
- Ngày hạch toán cũ hơn hôm nay mà chưa bật "Cho sửa ngày giờ hạch toán" và Cài đặt bật
  `confirm_before_resetting_posting_date`: hỏi "Đặt ngày hạch toán về hôm nay?" như ERPNext.
- Ngày hạch toán nằm trong kỳ đã khoá: server từ chối (`ACCOUNTING_*`), hộp lỗi ghi ngày khoá sổ và vai trò được phép.
- Huỷ: hộp xác nhận liệt kê thứ sẽ bị ảnh hưởng (thanh toán đang đối trừ vào hoá đơn sẽ bị gỡ nếu bật
  `unlink_payment_on_cancellation_of_invoice`; không bật thì báo phải gỡ trước).
- "Sửa" ở ⋯ của chứng từ đã duyệt là Huỷ rồi Nhân bản trong một thao tác, như quy trình chung.

### Trạng thái

- Rỗng: danh sách chưa có chứng từ thì `EmptyState` với nút tạo; có bộ lọc mà không ra thì nói bộ lọc nào đang bật.
- Đang tải: xương đầu ngăn, tab, bảng dòng.
- Lỗi: như quy ước chung; lỗi dòng cuộn tới dòng và mở chi tiết dòng nếu ô lỗi nằm ở đó.
- Quyền: theo `doc.<loại>` và phạm vi dữ liệu; tab Bút toán cần thêm `accounting.reports.view`, thiếu thì tab ẩn.

## 5. Hoá đơn bán và hoá đơn mua (cả trả hàng)

### Mục đích

Lập, duyệt (ghi sổ), theo dõi thanh toán của hoá đơn bán và hoá đơn mua, lập hoá đơn trả hàng và hoá đơn điều chỉnh tăng.

### Danh sách

Cột: Số, Trạng thái (kèm "Quá hạn"), Ngày hạch toán, Khách hàng (Nhà cung cấp), Hạn thanh toán, Tổng thanh toán, Còn
nợ. Hoá đơn mua thêm Số hoá đơn nhà cung cấp và nhãn "Tạm giữ". Chip lọc nhanh: Chưa trả, Quá hạn, Nháp. Hoá đơn trả
hàng có số tiền âm.

### Tab và nhóm ô

Ba tab nội dung cộng Nhật ký, thay sáu tab của ERPNext: **Chi tiết**, **Thanh toán**, **Bút toán**, **Nhật ký**. Địa
chỉ, liên hệ, thông tin thêm của ERPNext gộp vào nhóm "Thông tin thêm" cuối tab Chi tiết, gập sẵn.

Tab Chi tiết, hoá đơn bán (đủ ô giai đoạn 1 của mục 1.1 bảng trường hoá đơn):

- **Đầu hoá đơn**: Loại hoá đơn (điều khiển phân đoạn: Bán, Trả hàng, Điều chỉnh tăng; tương ứng `is_return`,
  `is_debit_note`, hai cờ loại trừ nhau theo `depends_on`), `customer` (bắt buộc), `posting_date`, `set_posting_time`
  (chỉ khi Nháp; bật mới sửa được ngày và `posting_time`), `due_date`, `return_against` (hiện khi Trả hàng hoặc Điều
  chỉnh tăng; chỉ đọc khi tạo từ hoá đơn gốc), `update_outstanding_for_self` (hiện khi trả hàng có hoá đơn gốc).
- **Dòng hàng** (`items`, mục 1.2): bảng cột STT, Mặt hàng, Số lượng, Đơn vị tính, Đơn giá, Chiết khấu %, Thành tiền,
  ⋮. Chi tiết dòng: Tên, Mô tả, Đơn vị tính, Hệ số quy đổi và Số lượng theo đơn vị kho (hiện khi đơn vị khác đơn vị kho),
  Đơn giá theo bảng giá (chỉ đọc), Loại và Mức cộng thêm, Đơn giá sau cộng thêm (khi bật `enable_discounts_and_margin`),
  Tiền chiết khấu, Tài khoản doanh thu, Trung tâm chi phí, Mẫu thuế theo mặt hàng, và chỉ đọc: Đơn giá thuần, Thành tiền
  thuần, Chiết khấu thêm đã phân bổ.
- **Thuế**: `taxes_and_charges` (mẫu thuế bán), bảng `taxes` cùng cột với mẫu thuế ở mục 2 cộng ba cột chỉ đọc Tiền
  chịu thuế, Tiền thuế, Cộng dồn. Dưới bảng là dòng gập "Thuế theo từng dòng hàng" (chỉ đọc, từ `item_wise_tax_details`).
- **Tổng** (khối căn phải dưới bảng thuế): Tổng số lượng, Tổng tiền hàng, Tổng thuần; Chiết khấu thêm tính trên, Chiết
  khấu thêm %, Tiền chiết khấu thêm, `is_cash_or_non_trade_discount` (hiện khi tính trên Tổng thanh toán); Tổng thuế và
  phí; **Tổng thanh toán**; Không làm tròn; Chênh lệch làm tròn và Tổng làm tròn (ẩn khi không làm tròn); Bằng chữ; Tổng
  trả trước đã cấn; **Còn nợ**. Chỉ ba ô chiết khấu thêm và công tắc làm tròn sửa được, còn lại chỉ đọc.
- **Kế toán** (gập sẵn khi Nháp mới): `debit_to` (bắt buộc), `cost_center`, `use_company_roundoff_cost_center`,
  `remarks`.
- **Thông tin thêm** (gập): `customer_name`, `tax_id`, `company_tax_id`, `territory`, `selling_price_list`, `po_no`,
  `po_date`, địa chỉ khách, người liên hệ, địa chỉ công ty (các ô chụp từ khách hàng là chỉ đọc).

Tab Thanh toán:

- **Điều khoản**: `payment_terms_template` và bảng `payment_schedule` (mục 1.5), ẩn khi Trả hàng. Bảng lịch cột Điều
  khoản, Hạn thanh toán, Tỷ lệ %, Số tiền, Hình thức, và khi đã duyệt thêm Đã trả, Còn lại; đợt quá hạn còn tiền có chữ
  "Quá hạn" đỏ. Chi tiết dòng: Diễn giải, chiết khấu trả sớm và hạn hưởng (hiện khi có chiết khấu), các ô chép từ điều
  khoản (chỉ đọc).
- **Tiền trả trước**: `allocate_advances_automatically` (Tự cấn tiền trả trước), `only_include_allocated_payments` (hiện
  khi bật tự cấn), nút "Lấy tiền trả trước" (khi tắt tự cấn) và bảng `advances` (mục 1.4): Chứng từ thanh toán, Ghi chú,
  Số tiền trả trước (chỉ đọc), Số cấn trừ (sửa được). Bảng không thêm dòng tay; dòng chỉ đến từ nút Lấy hoặc tự cấn.
- Khi đã duyệt: bảng "Các lần thanh toán" chỉ đọc lấy từ sổ công nợ (chứng từ, ngày, số tiền), mỗi dòng mở ngăn.

Hoá đơn mua khác hoá đơn bán ở các ô sau (mục 1.7 đến 1.10):

- Đầu: `supplier`, `bill_no`, `bill_date` (Số, Ngày hoá đơn nhà cung cấp, đứng ngay sau nhà cung cấp vì kế toán nhập từ
  hoá đơn giấy), Loại hoá đơn chỉ có Mua và Trả hàng.
- **Trả ngay** (`is_paid`): công tắc trong nhóm Đầu; bật thì hiện `mode_of_payment`, `cash_bank_account` (lọc Tiền mặt,
  Ngân hàng, gốc Tài sản), `paid_amount`, và tab Thanh toán ẩn nhóm Điều khoản. Nhóm Xoá nợ (`write_off_amount`; tài
  khoản và trung tâm chi phí xoá nợ hiện khi số tiền khác 0).
- Dòng hàng: Tài khoản chi phí thay tài khoản doanh thu.
- Dòng thuế: thêm cột Tính thuế cho, Cộng hay trừ; khối tổng thêm Thuế và phí cộng thêm, Thuế và phí trừ bớt.
- Kế toán: `credit_to` (Phải trả, nút lá).
- **Tạm giữ** (sau khi duyệt, không áp cho trả hàng): ⋯ có "Tạm giữ thanh toán" mở hộp hai ô `release_date` (sau hôm
  nay) và `hold_comment`; đang giữ thì đầu ngăn có chữ "Tạm giữ đến 30/11/2026" và ⋯ có "Bỏ tạm giữ", "Đổi ngày mở".

### Hành vi phía trình duyệt

Theo `sales_invoice.js`, `purchase_invoice.js`, `taxes_and_totals.js`:

- **Bộ lọc ô chọn**: `debit_to` công dụng Phải thu, nút lá; `credit_to` Phải trả, nút lá; tài khoản doanh thu gốc Doanh
  thu, nút lá; tài khoản chi phí gốc Chi phí (hoặc tài sản khi là hàng nhập kho, giai đoạn Kho); trung tâm chi phí nút lá;
  `return_against` hoá đơn đã duyệt, không phải trả hàng, cùng khách (nhà cung cấp); `taxes_and_charges` mẫu của công ty;
  mặt hàng còn dùng.
- **Chọn khách hàng** (nhà cung cấp): gọi server lấy chi tiết đối tượng rồi điền `customer_name`, `tax_id`, `debit_to`
  (tài khoản riêng của khách, không có thì công ty), `selling_price_list`, `payment_terms_template`, `territory`, địa chỉ,
  liên hệ; tính lại hạn thanh toán. Đối tượng đang bị chặn (`on_hold`, `is_frozen`) thì báo ngay dưới ô. Đổi khách khi đã
  có dòng hàng thì đơn giá theo bảng giá mới được lấy lại.
- **Chọn mặt hàng khi chưa chọn đối tượng**: báo "Chọn khách hàng trước" và không thêm dòng, như ERPNext.
- **Chọn mặt hàng**: gọi server lấy chi tiết mặt hàng rồi điền tên, mô tả, đơn vị, số lượng 1, đơn giá theo bảng giá,
  tài khoản doanh thu (chi phí), trung tâm chi phí, mẫu thuế theo mặt hàng (thứ tự mặt hàng, nhóm hàng, công ty). Khi bật
  `add_taxes_from_item_tax_template`, tài khoản thuế của mẫu theo mặt hàng chưa có trong bảng thuế thì thêm dòng thuế.
- **Thêm dòng hàng ở hoá đơn mua**: dòng mới chép tài khoản chi phí và trung tâm chi phí của dòng đầu.
- **Đổi trung tâm chi phí ở đầu hoá đơn**: chép xuống mọi dòng hàng.
- **Sửa số lượng, đơn giá, chiết khấu, dòng thuế, chiết khấu thêm**: tính lại toàn bộ ngay trong trình duyệt bằng cùng
  hàm tính của server; sửa đơn giá tay thì xoá chiết khấu và cộng thêm theo `taxes_and_totals`. Không đợi server.
- **Chọn mẫu thuế**: thay bảng thuế bằng dòng của mẫu (hỏi trước nếu bảng đang có dòng sửa tay).
- **Đổi ngày hạch toán** (hoặc `bill_date` ở hoá đơn mua): tính lại hạn thanh toán và lịch từ mẫu điều khoản.
- **Chọn mẫu điều khoản**: dựng lại lịch thanh toán từ mẫu và tổng làm tròn.
- **Sửa hạn thanh toán tay**: lịch một dòng thì sửa luôn hạn của dòng ấy; lịch nhiều dòng thì hỏi "Xoá mẫu điều khoản
  và lịch thanh toán để dùng hạn này?" như ERPNext.
- **Tổng thay đổi khi đã có lịch**: số tiền các đợt tính lại theo tỷ lệ.
- **Bật Trả ngay** (mua): xoá mẫu điều khoản và lịch; `paid_amount` mặc định bằng số còn phải trả; chọn hình thức thanh
  toán thì điền tài khoản tiền mặc định của hình thức.
- **Tự cấn tiền trả trước**: bật thì gọi server lấy khoản trả trước theo thứ tự cũ trước và điền bảng; tắt thì giữ bảng.

### Thao tác

Nút chính theo trạng thái: Nháp là bước quy trình (ghi sổ khi sang Đã duyệt); Đã duyệt còn nợ là "Ghi nhận thanh toán"
(mở chứng từ thanh toán mới, mục 6); Đã trả thì không có nút chính. Menu ⋯: Tạo hoá đơn trả hàng (mở hoá đơn trả hàng
mới chép dòng gốc với số lượng âm, khoá dòng gốc), Tạo hoá đơn điều chỉnh tăng (bán), Gỡ đối trừ (khi có thanh toán đã
cấn, mục 7), Tạm giữ (mua), Nhân bản, Sửa, Huỷ.

### Hạn mức công nợ

Hoá đơn bán vượt hạn mức thì server từ chối khi ghi sổ. Hộp lỗi ghi công nợ hiện tại, hoá đơn này, hạn mức, phần vượt.
Người có vai trò `credit_controller` thấy thêm nút "Vẫn ghi sổ"; người khác thấy câu "Nhờ người có vai trò … ghi sổ". Cột
phải khối Đối tượng hiện "Hạn mức còn lại" khi khách có hạn mức.

### Bố cục điện thoại

Dòng hàng là thẻ: tên mặt hàng, số lượng × đơn giá, thành tiền; chạm thẻ là mở chi tiết dòng (tấm từ đáy). Thuế là danh
sách thẻ gọn. Khối Tổng nằm cuối tab, còn **Tổng thanh toán** luôn hiện ở dải trên `SaveBar` khi Nháp, chạm để mở khối
tổng đầy đủ.

### Trạng thái

- Rỗng: hoá đơn mới chưa có dòng thì bảng dòng có "Chọn khách hàng rồi thêm mặt hàng".
- Lỗi thường gặp có chữ riêng: thiếu tài khoản doanh thu ở dòng (chỉ ra mặt hàng nào chưa khai tài khoản và nút mở mặt
  hàng), tổng lịch thanh toán khác tổng hoá đơn, số hoá đơn nhà cung cấp trùng (ghi số hoá đơn đã có, mở được).
- Quyền: như khung chứng từ; nút "Ghi nhận thanh toán" chỉ hiện khi người xem tạo được chứng từ thanh toán.

## 6. Chứng từ thanh toán

### Mục đích

Ghi tiền thu của khách, tiền chi cho nhà cung cấp và chuyển tiền giữa các tài khoản tiền của công ty; phân bổ tiền vào
hoá đơn; phần chưa phân bổ thành tiền trả trước.

### Danh sách

Cột: Số, Trạng thái, Kiểu (Thu, Chi, Chuyển nội bộ, ba nhãn chữ trung tính), Ngày, Đối tượng, Số tiền, Chưa phân bổ, Số
chứng từ ngân hàng. Nút chính "Tạo chứng từ thanh toán" có menu ba kiểu.

### Nhóm ô

Đủ ô giai đoạn 1 của mục 3.1 đến 3.4 bảng trường sổ và thanh toán:

- **Kiểu**: `payment_type` là điều khiển phân đoạn Thu tiền, Chi tiền, Chuyển nội bộ; `posting_date`; `mode_of_payment`.
- **Đối tượng** (ẩn khi Chuyển nội bộ): `party_type` phân đoạn Khách hàng, Nhà cung cấp; `party`; `party_name` chỉ đọc;
  `party_bank_account`.
- **Tiền**: `bank_account` (tài khoản ngân hàng công ty, khi Thu, Chi); `paid_from` và `paid_to` (bắt buộc, hiện theo
  `depends_on` của bảng trường); `paid_from_bank_account`, `paid_to_bank_account` chỉ đọc khi Chuyển nội bộ;
  `paid_amount` nhãn "Số tiền" (một tiền tệ nên `received_amount` luôn bằng và ẩn); `reference_no`, `reference_date`
  (bắt buộc khi một trong hai tài khoản là Ngân hàng; dấu sao hiện ngay khi điều kiện đúng); `cost_center`.
- **Phân bổ** (`references`, mục 3.2): bảng cột Loại, Chứng từ, Hạn, Tổng, Còn nợ, Phân bổ (sửa được), ⋮. Chi tiết dòng:
  Đợt thanh toán (`payment_term`, bắt buộc khi hoá đơn có lịch nhiều đợt và cài đặt phân bổ theo đợt), Còn nợ của đợt,
  Số hoá đơn nhà cung cấp, Tài khoản công nợ, chiết khấu trả sớm (chỉ đọc). Dưới bảng: nút "Lấy chứng từ còn nợ"; ba số
  Tổng đã phân bổ, Chưa phân bổ, Chênh lệch.
- **Khấu trừ** (`deductions`, mục 3.3): bảng Tài khoản, Trung tâm chi phí, Số tiền, Diễn giải; nút "Xoá sổ phần chênh".
  Nhóm gập khi trống.
- **Thuế** (hiện khi có đối tượng; gập): mẫu thuế bán hoặc mua theo loại đối tượng, bảng `taxes` (mục 3.4) cùng khuôn
  bảng thuế mục 2, thêm cột Đã gộp trong số tiền.
- **Diễn giải**: `custom_remarks` (công tắc tự nhập); `remarks` chỉ đọc khi tắt (server tự sinh).
- **Khác**: `is_opening` (hiện khi công ty ghi trả trước vào tài khoản riêng).

```text
1440, phần chính
┌ Kiểu [Thu tiền|Chi tiền|Chuyển nội bộ]  Ngày [27/11/2026]  Hình thức [Chuyển khoản ▾] ┐
│ Đối tượng [Khách hàng|Nhà cung cấp]  [Đại lý cà phê Kim Ngân ▾]                       │
│ Từ tài khoản [1311 Phải thu KH ▾]   Vào tài khoản [1121 Tiền gửi VND ▾]              │
│ Số tiền [ 50.000.000 ]   Số UNC [ 0458 ]  Ngày UNC [27/11/2026]                       │
├ Phân bổ ──────────────────────────────────────────────── [Lấy chứng từ còn nợ] ─────┤
│ Loại       Chứng từ        Hạn          Tổng        Còn nợ      Phân bổ             │
│ Hoá đơn    HĐ-2026-00316   18/12/2026   33.000.000  23.000.000  [23.000.000]     ⋮  │
│ Hoá đơn    HĐ-2026-00341   05/01/2027   40.000.000  40.000.000  [27.000.000]     ⋮  │
│                         Đã phân bổ 50.000.000   Chưa phân bổ 0   Chênh lệch 0      │
└─────────────────────────────────────────────────────────────────────────────────────┘
```

### Hành vi phía trình duyệt

Theo `payment_entry.js`:

- **Đổi kiểu**: Thu đặt loại đối tượng Khách hàng, Chi đặt Nhà cung cấp; Chuyển nội bộ xoá đối tượng, tài khoản và bảng
  phân bổ.
- **Chọn hình thức thanh toán**: điền tài khoản tiền mặc định của hình thức vào phía tiền (`paid_to` khi Thu,
  `paid_from` khi Chi).
- **Đổi loại đối tượng**: xoá đối tượng và mọi ô phía sau.
- **Chọn đối tượng**: gọi server lấy chi tiết đối tượng, điền tài khoản công nợ (phía đối tượng), `party_name`, tài khoản
  ngân hàng của đối tượng, tài khoản ngân hàng công ty mặc định và tài khoản tiền nếu trống; xoá bảng phân bổ.
- **Bộ lọc**: `paid_from` khi Thu là Phải thu, khi Chi và Chuyển nội bộ là Tiền mặt, Ngân hàng; `paid_to` ngược lại; nút
  lá. Cột Loại của dòng phân bổ chỉ cho loại hợp với đối tượng (khách: hoá đơn bán, phiếu kế toán; nhà cung cấp: hoá đơn
  mua, phiếu kế toán). Cột Chứng từ lọc đã duyệt, cùng đối tượng, còn nợ.
- **Chọn chứng từ ở dòng phân bổ**: điền Hạn, Tổng, Còn nợ, Tài khoản; Phân bổ mặc định bằng phần chưa phân bổ còn lại,
  không quá Còn nợ.
- **Sửa Số tiền hoặc một ô Phân bổ**: tính lại ngay Đã phân bổ, Chưa phân bổ, Chênh lệch. Chênh lệch khác 0 có màu lỗi và
  chặn ghi sổ.
- **Xoá sổ phần chênh**: thêm dòng khấu trừ bằng phần chênh vào tài khoản xoá nợ và trung tâm chi phí mặc định của công
  ty; không có tài khoản mặc định thì báo và mở Cài đặt kế toán.
- **Ghi nhận thanh toán từ hoá đơn**: chứng từ mới điền sẵn kiểu, đối tượng, tài khoản, một dòng phân bổ là hoá đơn ấy,
  số tiền bằng còn nợ; người dùng chỉ còn chọn tài khoản tiền và số chứng từ ngân hàng.

### Hộp "Lấy chứng từ còn nợ" (hộp `md`)

Ô như hộp của ERPNext: Ngày hạch toán từ (mặc định hôm nay trừ 30 ngày), đến (hôm nay); Hạn từ, đến; Số tiền lớn hơn,
nhỏ hơn; công tắc "Phân bổ số tiền" (mặc định bật: chia số tiền vào chứng từ theo hạn cũ trước). Bấm "Lấy" thì thay bảng
phân bổ. Không có kết quả: "Không có chứng từ còn nợ của {đối tượng} trong khoảng này", hộp giữ nguyên để nới bộ lọc.

### Trạng thái

- Phần chưa phân bổ lớn hơn 0 khi ghi sổ: hộp xác nhận nói phần đó thành tiền trả trước của đối tượng.
- Đối tượng không có chứng từ còn nợ: bảng phân bổ rỗng là bình thường, có chữ "Chưa phân bổ, toàn bộ là tiền trả
  trước".
- Lỗi: số chứng từ ngân hàng thiếu khi có tài khoản ngân hàng; phân bổ vượt còn nợ (server đọc lại còn nợ lúc lưu và báo
  dòng nào đã thay đổi).

## 7. Phiếu kế toán, đảo phiếu, đối trừ, gỡ đối trừ, hoá đơn đầu kỳ, khoá sổ

### 7.1 Phiếu kế toán

Danh sách cột: Số, Trạng thái, Loại phiếu, Ngày, Trả cho / Nhận từ, Tổng số tiền, nhãn "Phiếu đảo" khi là phiếu đảo.

Nhóm ô (đủ ô giai đoạn 1 mục 4.1, 4.2):

- **Đầu**: `voucher_type` (chỉ các loại giai đoạn 1 của bảng trường; loại của giai đoạn sau không hiện), `posting_date`,
  `cheque_no` và `cheque_date` (nhãn "Số, ngày chứng từ ngân hàng"; bắt buộc khi Bút toán ngân hàng), `pay_to_recd_from`,
  `mode_of_payment`, `is_opening`; `write_off_based_on` và `write_off_amount` (chỉ loại Xoá nợ); `bill_no`, `bill_date`,
  `due_date` (gập trong "Thông tin hoá đơn").
- **Dòng** (`accounts`): bảng cột Tài khoản, Loại đối tượng, Đối tượng, Nợ, Có, ⋮. Loại đối tượng và Đối tượng chỉ mở khi
  tài khoản là Phải thu hoặc Phải trả, khi đó bắt buộc; tài khoản khác thì hai ô là gạch ngang. Chi tiết dòng: Trung tâm
  chi phí (bắt buộc với tài khoản doanh thu, chi phí), Tài khoản ngân hàng, Loại và Số chứng từ tham chiếu, Hạn của
  chứng từ tham chiếu (chỉ đọc), Là khoản trả trước, Ghi chú dòng.
- **Chân bảng dính**: Tổng Nợ, Tổng Có, Chênh lệch (màu lỗi khi khác 0).
- **Diễn giải**: `custom_remark`, `remark` (chỉ đọc khi tự sinh); `reversal_of` và `is_system_generated` chỉ đọc, chỉ
  hiện khi có.

Hành vi theo `journal_entry.js`:

- Chọn loại Bút toán ngân hàng hoặc Tiền mặt khi bảng trống: thêm sẵn dòng tài khoản ngân hàng, tiền mặt mặc định của
  công ty.
- Chọn loại Mục mở (bút toán đầu kỳ): đặt `is_opening` Có và có nút "Lấy tài khoản bảng cân đối" điền mọi tài khoản bảng
  cân đối lá vào bảng để nhập số dư.
- Chọn loại Xoá nợ: hiện nút "Lấy hoá đơn còn nợ" theo `write_off_based_on`.
- Ô tài khoản lọc nút lá, đúng công ty. Chọn tài khoản thì điền loại đối tượng theo công dụng (Phải thu là Khách hàng,
  Phải trả là Nhà cung cấp) và tài khoản ngân hàng nếu có.
- Thêm dòng mới: điền sẵn phần chênh vào cột cần để cân (Nợ hay Có).
- Nhập Nợ ở một dòng thì Có của dòng ấy về 0 và ngược lại (server cũng không nhận cả hai).
- Cột Chứng từ tham chiếu lọc chứng từ đã duyệt, còn nợ, đúng tài khoản, đúng đối tượng của dòng. Chọn chứng từ thì điền
  số còn nợ vào cột cần (hoá đơn bán thì Có, hoá đơn mua thì Nợ).
- Tạo mới có ⋯ "Nhập nhanh": hộp `sm` gồm Ngày, Tài khoản Nợ, Tài khoản Có, Số tiền, Diễn giải, tạo phiếu hai dòng.

Phiếu hơn 100 dòng ghi sổ qua việc nền (bảng trường S3): nút chính đổi thành tiến độ (`TaskProgress`), ngăn vẫn đóng
được, xong thì báo trong Hộp thư.

### 7.2 Đảo phiếu

Phiếu đã duyệt, không phải phiếu đảo, chưa có phiếu đảo: ⋯ có "Đảo bút toán". Hộp `sm` hỏi ngày hạch toán của phiếu đảo
(mặc định hôm nay), tạo phiếu Nháp mới đổi Nợ thành Có, `reversal_of` trỏ về phiếu gốc, rồi mở phiếu ấy. Phiếu gốc ở khối
Liên quan có "Phiếu đảo: PKT-…"; phiếu đảo có "Đảo của phiếu: PKT-…". Đã có phiếu đảo thì mục này ẩn.

### 7.3 Đối trừ công nợ

Trang riêng trong phân hệ Kế toán ("Đối trừ công nợ (ghép tiền đã trả vào hoá đơn)"), không phải chứng từ.

```text
1440
┌ Đối trừ công nợ ───────────────────────────────────────────────────────────────────┐
│ [Khách hàng|Nhà cung cấp] [Đối tượng ▾] [TK phải thu 1311 ▾] [TK trả trước ▾]      │
│ ▸ Lọc thêm (ngày, số tiền, giới hạn, trung tâm chi phí, tìm theo số)               │
│                                              [Lấy chứng từ chưa đối trừ]           │
├──────────────────────────────────────┬─────────────────────────────────────────────┤
│ Hoá đơn còn nợ (12)                  │ Thanh toán chưa cấn (3)                     │
│ ☐ HĐ-…316  18/11  33.000.000 23.000.000│ ☐ TT-…238  20/11  Chưa cấn 15.000.000     │
│ ☑ HĐ-…341  05/12  40.000.000 40.000.000│ ☑ TT-…250  25/11  Chưa cấn 40.000.000     │
├──────────────────────────────────────┴─────────────────────────────────────────────┤
│ Đã chọn: hoá đơn 40.000.000   thanh toán 40.000.000   chênh lệch 0        [Ghép]   │
├ Dòng ghép ─────────────────────────────────────────────────────────────────────────┤
│ Hoá đơn      Thanh toán   Số ghép [40.000.000]  Trung tâm chi phí [▾]           ⋮ │
│                                                              [Đối trừ] (nút chính) │
└────────────────────────────────────────────────────────────────────────────────────┘

390: thanh đầu một cột; ba tab [Hoá đơn (12)] [Thanh toán (3)] [Ghép (1)]; dải "Đã chọn …" và nút Ghép dính đáy.
```

Ô đủ giai đoạn 1 mục 5.1 đến 5.4. Hành vi theo `payment_reconciliation.js`:

- Đổi loại đối tượng xoá đối tượng và hai bảng. Chọn đối tượng thì điền tài khoản công nợ và tài khoản trả trước mặc
  định của đối tượng; `default_advance_account` hiện và bắt buộc khi công ty ghi trả trước vào tài khoản riêng.
- Nút chính đổi theo bước như ERPNext: "Lấy chứng từ chưa đối trừ", rồi "Ghép" khi đã chọn ở cả hai bảng, rồi "Đối trừ"
  khi có dòng ghép. Mỗi lúc chỉ một nút chính.
- Hai bảng không thêm, không xoá dòng; chỉ chọn. Dải "Đã chọn" tính tổng và chênh lệch ngay.
- Ghép chia số theo thứ tự cũ trước như ERPNext; Số ghép sửa được nhưng không quá số chưa cấn và số còn nợ. Ghép với
  hoá đơn trả hàng thì hiện thêm ngày hạch toán phiếu ghi có (mặc định hôm nay).
- Giới hạn mặc định 50 hoá đơn, 50 thanh toán; vượt thì cuối bảng ghi "Còn chứng từ khác, tăng giới hạn ở Lọc thêm".
- Đối trừ xong: báo số dòng đã ghép, hai bảng nạp lại.
- Rỗng: "Không có chứng từ chưa đối trừ của {đối tượng}" như ERPNext, kèm gợi ý nới khoảng ngày nếu đang lọc ngày.
- Quyền: cần quyền tạo chứng từ thanh toán (đối trừ sửa liên kết của chứng từ thanh toán, phiếu kế toán).

### 7.4 Gỡ đối trừ

Có ở ⋯ của chứng từ thanh toán và phiếu kế toán đã đối trừ, và của hoá đơn đã được thanh toán. Hộp `md` liệt kê các
khoản đã cấn (Chứng từ, Tài khoản, Số đã cấn) có ô chọn; mở từ hoá đơn thì chỉ liệt kê khoản cấn vào hoá đơn ấy. Nút
"Gỡ đã chọn" có xác nhận. Bản ghi gỡ (Unreconcile Payment) không có màn danh sách riêng; mỗi lần gỡ hiện trong Nhật ký
của cả chứng từ thanh toán và hoá đơn.

### 7.5 Hoá đơn đầu kỳ

Trang "Công nợ đầu kỳ" trong phân hệ Kế toán, theo Opening Invoice Creation Tool:

- Đầu: `invoice_type` phân đoạn Bán, Mua; `create_missing_party` ("Tạo đối tượng nếu chưa có"); `cost_center`.
- Bảng `invoices` (mục 7.2): Đối tượng (bắt buộc khi tắt tạo đối tượng; bật thì cột đổi thành Tên đối tượng), Số hoá
  đơn, Ngày hạch toán, Hạn, Số còn nợ, Ngày hoá đơn nhà cung cấp (chỉ loại Mua); chi tiết dòng: Tài khoản tạm đầu kỳ (công
  dụng Tạm, trống thì lấy của công ty), Tên dòng hàng, Số lượng, Trung tâm chi phí.
- Chân: số hoá đơn, tổng còn nợ. Nút chính "Tạo hoá đơn". Từ 50 hoá đơn chạy qua việc nền, hiện tiến độ; xong hiện danh
  sách hoá đơn đã tạo và dòng lỗi (theo số dòng), dòng lỗi giữ lại trong bảng để sửa và tạo tiếp.
- Đổi loại hoá đơn khi bảng có dòng thì hỏi trước khi xoá bảng.

### 7.6 Kỳ kế toán, phiếu kết chuyển

Giai đoạn 2 theo mục 13 của thiết kế kế toán; bảng trường S3 không có ô giai đoạn 1 cho chúng. Phác: tab Khoá sổ của
Cài đặt kế toán thêm danh sách kỳ kế toán (tên, từ, đến, loại chứng từ bị đóng) và phiếu kết chuyển là một chứng từ có
ngăn như mục 4, nút chính "Kết chuyển", chạy qua việc nền. Không build ở giai đoạn 1.

### 7.7 Ngày khoá sổ

Ô ở tab Khoá sổ (mục 3). Trên chứng từ, chọn ngày hạch toán không quá ngày khoá sổ thì ô ngày báo ngay "Kỳ đã khoá sổ đến
31/10/2026" với người không có vai trò được phép; server vẫn kiểm khi ghi.

## 8. Báo cáo

### Khung chung

```text
1440
┌ Sổ cái chi tiết ───────────────────────────────────────── [Xuất Excel] [⋯] ┐
│ [01/11/2026 – 27/11/2026] [Tài khoản ▾] [Đối tượng ▾] [+ Lọc]  Nhóm [Theo TK ▾] [⚙] │
├────────────────────────────────────────────────────────────────────────────┤
│ Ngày      Chứng từ       Diễn giải            TK đối ứng   Nợ      Có    Số dư │
│ ▾ 1121 Tiền gửi VND                                                         │
│           Đầu kỳ                                                 1.200.000 Nợ│
│ 20/11     TT-2026-00238  Thu tiền Kim Ngân    1311     15.000.000    16.200.000 Nợ│
│           Cộng phát sinh                               15.000.000  0           │
│           Cuối kỳ                                                16.200.000 Nợ│
└────────────────────────────────────────────────────────────────────────────┘
```

- Bộ lọc dùng `FoldingFilterBar`: hai ba bộ lọc chính luôn hiện, còn lại ở "+ Lọc". Bộ lọc đổi thì chạy lại báo cáo, URL
  giữ bộ lọc để gửi được cho người khác.
- "Nhóm theo" là ô chọn ngay trên bảng. Dòng nhóm có mũi tên mở gập, dòng đầu kỳ, cộng phát sinh, cuối kỳ của nhóm in
  đậm vừa; dòng tổng cuối báo cáo đậm.
- Bánh răng chọn cột như `DataTable`. Số tiền căn phải, tiêu đề cột ghi "(VND)".
- Bấm dòng chứng từ: mở chứng từ trong ngăn kéo đè lên báo cáo, đóng ngăn là về đúng vị trí cuộn.
- "Xuất Excel" xuất đúng bộ lọc và nhóm đang xem, giữ dòng nhóm và dòng tổng, chạy qua việc xuất Excel chung
  ([import-export](../../.agents/rules/import-export.md)); báo cáo lớn chạy nền và báo trong Hộp thư.
- Điện thoại: bộ lọc là một nút "Lọc (3)" mở tấm từ đáy; bảng thành thẻ theo nhóm: đầu nhóm là tài khoản hoặc đối tượng
  với số cuối kỳ, mỗi thẻ con là một chứng từ (ngày, số, diễn giải, Nợ hoặc Có, số dư). Không cuộn ngang bảng rộng như
  ERPNext.
- Đang tải: xương bảng; báo cáo chạy hơn 2 giây thì hiện chữ "Đang tổng hợp …" và nút Huỷ.
- Rỗng: "Không có bút toán trong khoảng này" kèm bộ lọc đang bật; trước khi có sổ cái (B4) mọi báo cáo nói "Chưa có bút
  toán nào".
- Quyền: `accounting.reports.view`; thiếu thì trang báo không có quyền. Mở chứng từ theo phạm vi của người xem.

### 8.1 Sổ cái chi tiết

Theo General Ledger. Lọc: từ ngày, đến ngày (mặc định từ đầu tháng trước tới hôm nay như ERPNext), tài khoản (chọn
nhiều, chọn nút nhóm là lấy cả nhánh), số chứng từ, loại đối tượng và đối tượng, trung tâm chi phí, hiện chứng từ đã huỷ.
Nhóm theo: Không nhóm, Tài khoản, Đối tượng, Chứng từ (gộp). Cột: Ngày, Tài khoản, Nợ, Có, Số dư, Loại chứng từ, Số
chứng từ, Tài khoản đối ứng, Loại đối tượng, Đối tượng, Trung tâm chi phí, Diễn giải, Chứng từ được thanh toán, Số hoá đơn
nhà cung cấp; năm cột cuối ẩn mặc định. Đầu kỳ, cộng phát sinh, cuối kỳ theo nhóm.

### 8.2 Bảng cân đối số phát sinh

Theo Trial Balance. Lọc: năm tài chính, từ ngày, đến ngày (trong năm), trung tâm chi phí, hiện tài khoản số 0, hiện số
ròng (một cột Nợ hoặc Có thay hai cột). Cột: Số tài khoản, Tên, Đầu kỳ Nợ, Đầu kỳ Có, Phát sinh Nợ, Phát sinh Có, Cuối kỳ
Nợ, Cuối kỳ Có. Dạng cây theo hệ thống tài khoản, mở gập như mẫu Odoo; mặc định mở tới cấp 2 (tài khoản cấp 1 Thông tư
99). Dòng Tổng cuối; tổng Nợ khác tổng Có ở cột nào thì cột ấy có dấu cảnh báo. Bấm một tài khoản lá mở Sổ cái chi tiết
của tài khoản đó cùng khoảng ngày.

### 8.3 Tuổi nợ phải thu, tuổi nợ phải trả

Theo Accounts Receivable và Accounts Payable, mỗi báo cáo có hai dạng chọn ở đầu: **Chi tiết** (từng chứng từ) và **Tổng
hợp** (từng đối tượng, như bản Summary).

- Lọc chính: ngày báo cáo (mặc định hôm nay), đối tượng, tính tuổi theo (ngày hạch toán, ngày đến hạn; phải trả thêm ngày
  hoá đơn nhà cung cấp). Lọc thêm: khoảng tuổi (mặc định từ Cài đặt kế toán, 30, 60, 90, 120), nhóm khách hoặc nhóm nhà
  cung cấp (gồm nhánh), khu vực, mẫu điều khoản, trung tâm chi phí, tài khoản công nợ, theo đợt thanh toán, nhóm theo đối
  tượng.
- Trên bảng là thanh tuổi nợ: một thanh ngang chia theo khoảng tuổi, mỗi khoảng ghi số tiền; bấm một khoảng thì lọc bảng
  theo khoảng đó. Màu các khoảng đi theo bảng màu biểu đồ (từ nhạt tới đậm theo tuổi), không dùng màu trạng thái.
- Cột Chi tiết: Ngày, Đối tượng, Loại chứng từ, Số chứng từ, Hạn, Số tiền hoá đơn, Đã trả, Giảm trừ, Còn nợ, các cột
  khoảng tuổi, Tuổi (ngày), Trung tâm chi phí. Cột Tổng hợp: Đối tượng, Trả trước, Số tiền hoá đơn, Đã trả, Giảm trừ, Còn
  nợ, các cột khoảng tuổi, Hạn mức (phải thu), Nhóm, Khu vực.
- Bấm một đối tượng ở dạng Tổng hợp thì sang dạng Chi tiết lọc đối tượng đó.

### 8.4 Sổ chi tiết công nợ

Sổ cái chi tiết đặt sẵn: đối tượng là bộ lọc chính (bắt buộc chọn loại; đối tượng để trống là mọi đối tượng), nhóm theo
đối tượng, tài khoản lọc sẵn tài khoản Phải thu hoặc Phải trả. Cột: Ngày, Số chứng từ, Diễn giải, Tài khoản đối ứng, Hạn,
Phát sinh Nợ, Phát sinh Có, Số dư Nợ, Số dư Có; đầu kỳ, cộng, cuối kỳ mỗi đối tượng. Ngăn khách hàng, nhà cung cấp có liên
kết "Sổ chi tiết công nợ" mở báo cáo lọc sẵn đối tượng đó.

### 8.5 Bảng kê hoá đơn theo thuế suất

Hai báo cáo Bán ra và Mua vào (một trang, điều khiển phân đoạn ở đầu). Lọc: kỳ (tháng hoặc quý, chọn nhanh), đối tượng,
trung tâm chi phí. Nhóm cố định theo nhóm thuế suất: Không chịu thuế, Không kê khai tính nộp, 0 %, 5 %, 8 %, 10 %, thuế
suất khác; hai nhóm đầu nhận biết qua đánh dấu trên mẫu thuế theo mặt hàng (ô `vatKind` đã có). Cột: STT, Số hoá đơn, Ngày
hoá đơn, Tên người mua (người bán), Mã số thuế, Doanh số chưa thuế, Thuế GTGT, Ghi chú. Mỗi nhóm có dòng cộng; cuối có tổng
doanh số và tổng thuế. Một hoá đơn có nhiều thuế suất thì hiện ở nhiều nhóm, mỗi nhóm phần của nó (lấy từ thuế theo từng
dòng hàng). Hoá đơn trả hàng hiện số âm trong kỳ của nó.

## 9. Phân hệ, menu, trang chủ phân hệ

### Menu

- **Kế toán** (tông xanh lá, đã có): Hoá đơn bán, Hoá đơn mua, Chứng từ thanh toán, Phiếu kế toán, Đối trừ công nợ, Công
  nợ đầu kỳ, Báo cáo; các danh mục (Hệ thống tài khoản, Trung tâm chi phí, Năm tài chính, Mẫu thuế bán, Mẫu thuế mua, Thuế
  theo mặt hàng, Điều khoản thanh toán, Mẫu điều khoản, Ngân hàng, Tài khoản ngân hàng, Hình thức thanh toán) nằm trên
  trang chủ phân hệ như các phân hệ danh mục hiện nay.
- **Bán hàng** (cam): thêm Hoá đơn bán. **Mua hàng** (xanh dương): thêm Hoá đơn mua.
- Hoá đơn bán và hoá đơn mua mỗi loại một route duy nhất, thuộc phân hệ Kế toán; mục ở Bán hàng, Mua hàng là liên kết tới
  cùng route, như ERPNext để hoá đơn bán ở cả hai workspace. Nếu `navigation` không cho một trang có hai mục menu thì trang
  chủ Bán hàng, Mua hàng hiện thẻ dẫn tới route, không tạo route thứ hai.
- Cài đặt kế toán và Khoá sổ ở System settings như hiện nay; không thêm mục quản trị vào thanh bên.

### Trang chủ phân hệ Kế toán

```text
1440
┌ Kế toán ───────────────────────────────────────────────────────────────────────┐
│ [Phải thu 1,2 tỷ] [Phải trả 840 tr] [Tiền và ngân hàng 3,2 tỷ] [HĐ quá hạn 7]  │ StatStrip
├───────────────────────────────────────────────┬────────────────────────────────┤
│ Chứng từ                                      │ Mới cập nhật                   │
│  Hoá đơn bán  Hoá đơn mua  Thanh toán  Phiếu  │  HĐ-…341 Trả một phần  2 giờ   │
│ Công cụ                                       │  TT-…250 Đã duyệt     3 giờ    │
│  Đối trừ công nợ  Công nợ đầu kỳ              │                                │
│ Báo cáo                       [Tìm báo cáo]   │                                │
│  Sổ kế toán: Sổ cái chi tiết, Bảng CĐSPS      │                                │
│  Công nợ: Tuổi nợ phải thu, Tuổi nợ phải trả, │                                │
│           Sổ chi tiết công nợ                 │                                │
│  Thuế: Bảng kê bán ra, Bảng kê mua vào        │                                │
│ Danh mục                                      │                                │
│  Hệ thống tài khoản  Trung tâm chi phí  …     │                                │
└───────────────────────────────────────────────┴────────────────────────────────┘
1024: như trên, cột Mới cập nhật hẹp lại.  768 và 390: một cột; StatStrip hai số mỗi hàng (390: cuộn ngang được).
```

- StatStrip chỉ có ở đây (trang tổng hợp); số lấy từ sổ (B4, B9). Chưa có sổ thì StatStrip ẩn. Người không có quyền báo
  cáo không thấy StatStrip và khu Báo cáo.
- Khu Báo cáo nhóm theo đề mục như MISA, ô tìm lọc tên báo cáo.
- Mỗi thẻ chỉ hiện khi người xem có quyền mở trang đó.
- Trang chủ `authz: 'skip'` như các phân hệ hiện có.
- Trang chủ Bán hàng thêm thẻ Hoá đơn bán vào khu Chứng từ; Mua hàng thêm Hoá đơn mua. Mua hàng có StatStrip "Phải trả
  đến hạn" khi đã có sổ.

## Chia việc build

Mỗi nhóm một phiên, ngữ cảnh dưới khoảng 150k. Mỗi nhóm tự thêm mục menu, chữ trong `client/locales/`, quyền trang và test
của phần mình. Sau mỗi nhóm có một lượt kiểm trên trình duyệt ở bốn bề rộng (bước H của kế hoạch).

| Nhóm | Gồm                                                                                                                                                                                           | Phụ thuộc                                                                                       |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| U1   | Khung cây (mục 1): dạng Cây trên danh sách, đi từng cấp ở điện thoại, tìm theo tổ tiên, thêm con, chuyển nhánh, chuyển nhóm; áp cho sáu danh mục cây; hộp tạo tài khoản, trung tâm chi phí    | B1, B2 (đã xong). Cột số dư bật khi B4 có API số dư; trước đó ẩn                                |
| U2   | `LinesEditor` (mục 2) thay `PriceLinesEditor`; áp vào mẫu thuế bán, mẫu thuế mua, thuế theo mặt hàng, mẫu điều khoản, hình thức thanh toán                                                    | Xong 2026-11-28 (chi tiết dòng mở ngay dưới dòng, không mở hộp thoại; xem accounting-plan.md)   |
| U3   | (xong 2026-11-28) Ô kế toán dạng một dòng thành ô thường và chữ thừa hưởng: khách hàng (trả lại ô hạn mức), nhóm khách, nhà cung cấp, nhóm nhà cung cấp, mặt hàng, nhóm hàng; bảng thuế của mặt hàng, nhóm hàng | U2, B3b                                                                                         |
| U4   | (xong 2026-11-28) Cài đặt kế toán (mục 3): xếp lại tab Công ty và Thiết lập, tab Khoá sổ, xem trước nạp hệ thống tài khoản và lỗi theo dòng                                                                     | B2 (đã xong) cộng API xem trước nạp; kiểm khoá sổ khi ghi ở B8                                  |
| U5   | (xong 2026-11-28, trừ hộp Nhập nhanh và nút lấy tài khoản bảng cân đối của Phiếu đầu kỳ) Khung chứng từ (mục 4): danh sách, ngăn, tab Bút toán và xem trước, xác nhận ghi sổ, huỷ; phiếu kế toán và đảo phiếu (7.1, 7.2)                                                               | B4, B5, U2                                                                                      |
| U6   | Hoá đơn bán, hoá đơn mua, trả hàng, điều chỉnh tăng (mục 5): dòng hàng, thuế, tổng, lịch thanh toán, tiền trả trước, trạng thái thanh toán, tạm giữ; menu Bán hàng, Mua hàng                  | B6; tiền trả trước cần B7; hộp hạn mức cần B8; U5. Hàm tính tiền của B6 phải dùng được ở client |
| U7   | Chứng từ thanh toán (mục 6), "Ghi nhận thanh toán" từ hoá đơn, đối trừ công nợ (7.3), gỡ đối trừ (7.4)                                                                                        | B7, U5, U6                                                                                      |
| U8   | Công nợ đầu kỳ (7.5), báo ngày khoá sổ trên ô ngày (7.7), hộp vượt hạn mức nếu U6 chưa làm                                                                                                    | B8, U6                                                                                          |
| U9   | Khung báo cáo (mục 8), Sổ cái chi tiết, Sổ chi tiết công nợ, Bảng cân đối số phát sinh, Xuất Excel                                                                                            | B9, U5                                                                                          |
| U10  | Tuổi nợ phải thu, phải trả (hai dạng, thanh tuổi nợ), bảng kê theo thuế suất; trang chủ phân hệ Kế toán đầy đủ (StatStrip, khu Báo cáo)                                                       | B9, U9                                                                                          |

U1 đến U4 làm được ngay, song song với B4 đến B6. Cần từ phía server, ghi vào lời giao của bước B tương ứng: số dư theo nút
cây (B4), API xem trước nạp hệ thống tài khoản (U4 tự thêm hoặc B2 bổ sung), bút toán xem trước của chứng từ nháp (B4), chi
tiết đối tượng và chi tiết mặt hàng để tự điền (B6), hàm tính tiền và thuế đặt trong một package nội bộ để client và server
cùng gọi (B6), lấy chứng từ còn nợ và tiền trả trước (B7), API đối trừ và gỡ (B7), việc nền cho hoá đơn đầu kỳ và phiếu
lớn (B5, B8), các báo cáo có nhóm, tổng, xuất Excel (B9).

## Chỗ cần chủ dự án chọn

Chỉ những gì ERPNext không trả lời được. Điều phối đã chốt ngày 2026-11-27 (chủ dự án: bám ERPNext, không hỏi lại những gì
tự quyết được): mục 1 dùng đúng năm màu gợi ý; mục 2 hiện số hiệu ở cột riêng bên trái tên cho tài khoản và trung tâm chi
phí (ERPNext cũng ghép số vào tên); mục 3 dùng các cột ở mục 8.5, vì bảng kê bán ra, mua vào không còn là mẫu bắt buộc;
mục 4 theo ERPNext (sổ cái lọc theo đối tượng), chưa làm dạng in S31-DN.

1. **Màu năm trạng thái thanh toán của hoá đơn.** Luật bảng màu: mỗi trạng thái một màu tươi chưa dùng. Gợi ý: Chưa trả
   xanh dương `#3b82f6`, Trả một phần xanh lơ `#06b6d4`, Đã trả xanh chanh `#84cc16`, Trả hàng tím hồng `#d946ef`, Đã có
   trả hàng hổ phách `#f59e0b`. Hổ phách gần vàng của Đang duyệt, xanh chanh gần xanh lá của Hoàn tất; nếu muốn cách xa
   hơn thì cần chọn lại. Chữ "Tạm giữ" của hoá đơn mua đề xuất là chữ đánh dấu như "Quá hạn" (màu hồng của Tạm dừng),
   không phải trạng thái.
2. **Số hiệu tài khoản trong ô chọn.** Luật hiện tại: ô chọn chỉ hiện tên, không ghép mã. Kế toán Việt Nam gọi tài khoản
   bằng số (131, 3331) và ERPNext ghép số vào tên. Đề xuất hiện số ở cột riêng bên trái tên trong ô chọn tài khoản và
   trung tâm chi phí có số; các danh mục khác giữ luật cũ.
3. **Mẫu bảng kê theo thuế suất.** ERPNext không có báo cáo này. Cột đề xuất ở mục 8.5 theo bảng kê bán ra, mua vào quen
   dùng; nếu chủ dự án muốn bám một mẫu biểu cụ thể (ví dụ phụ lục tờ khai đang dùng) thì cần nói mẫu nào.
4. **Sổ chi tiết công nợ theo mẫu S31-DN hay theo ERPNext.** Mục 8.4 lấy sổ cái lọc theo đối tượng của ERPNext, đặt tên
   cột theo thói quen Việt Nam. Mẫu S31-DN của chế độ kế toán có thêm cột thời hạn được chiết khấu và in theo từng tài
   khoản; muốn đúng mẫu ấy thì báo, U9 làm thêm dạng in.
