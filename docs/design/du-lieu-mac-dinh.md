# Dữ liệu mặc định khi cài mới (bàn với chủ dự án, chưa làm)

Chủ dự án (15/12): "trên phần mềm nó nên có rất nhiều cái mặc định nên có… cái này bạn nên bàn với tôi". Ảnh gửi kèm: Kho › Đơn vị tính trống.

Bản đầu của tài liệu này tôi tự nghĩ danh sách, không đối chiếu ERPNext, và chủ dự án chê là chưa tìm kỹ. Bản này dựa trên bốn nguồn kiểm được, ghi ở dưới.

## 1. Hiện trạng: đếm toàn bộ 309 bảng trên staging

Staging là bản cài mới đã qua thiết lập ban đầu. Đếm ngày 15/12; kết quả đầy đủ ở scratchpad `staging-counts.txt`.

| Danh mục | Số dòng |
| --- | --- |
| Tài khoản | 128 |
| Tiền tệ | 10 |
| Mẫu thuế mặt hàng (thuế GTGT) | 7 |
| Mẫu thuế bán / mua | 1 / 1 |
| Năm tài chính | 1 |
| Trung tâm chi phí | 2 |
| Quốc gia | 250 |
| Ngôn ngữ | 82 |
| Nhóm đơn vị tính | 17 |
| Ngành nghề | 51 |
| Phân khúc thị trường | 3 |
| Mẫu báo cáo tài chính | 8 (328 dòng chỉ tiêu) |
| Dãy đánh số | 84 |
| Mẫu in | 62 |
| Luồng duyệt | 6 |

**Chỉ có đúng một dòng gốc:** "Tất cả nhóm hàng", "Tất cả nhóm khách hàng", "Tất cả nhóm nhà cung cấp", "Tất cả khu vực", "Tất cả kho", "Tất cả vị trí".

**Bằng 0** (bảng danh mục có màn nhập):

| Bảng | Danh mục |
| --- | --- |
| `uoms` | Đơn vị tính |
| `mode_of_payments` | Hình thức thanh toán |
| `price_lists` | Bảng giá |
| `payment_terms`, `payment_terms_templates` | Điều khoản thanh toán |
| `banks` | Ngân hàng |
| `bank_account_types`, `bank_account_subtypes` | Loại tài khoản ngân hàng |
| `tax_categories` | Nhóm thuế |
| `asset_categories` | Loại tài sản |
| `dunning_types` | Loại nhắc nợ |
| `terms_and_conditions` | Điều khoản hợp đồng |
| `finance_books` | Sổ tài chính |
| `letter_heads` | Đầu trang |
| `print_headings` | Tiêu đề in |
| `org_units` | Cơ cấu tổ chức |
| `erp_role_profiles` | Hồ sơ vai trò |

## 2. ERPNext cài sẵn những gì, và app đã chép được gì

Nguồn: mã ERPNext trong `erpnext-dev-bench-1`:
- `erpnext/setup/setup_wizard/operations/install_fixtures.py` (`get_preset_records`, `install`, `install_defaults`, `add_uom_data`);
- `erpnext/setup/doctype/company/company.py` (`create_default_warehouses` dòng 499, `create_default_departments` dòng 558, `create_default_cost_center` dòng 859).

Seed `202612010310_catalog_masters.ts` của app chỉ chép quốc gia, ngôn ngữ, ngành nghề, phân khúc thị trường và **nhóm** đơn vị tính. Phần còn lại ERPNext cài mà app bỏ sót:

| ERPNext cài | Nội dung (tên gốc ERPNext) | App hiện có |
| --- | --- | --- |
| UOM, `uom_data.json` | 239 đơn vị (Nos, Unit, Box, Pair, Set, Kg, Gram, Litre, Meter, Hour, Day…, kèm nhiều đơn vị Anh–Mỹ như Acre, Bushel, Barleycorn) | 0. App chép 17 nhóm nhưng không chép đơn vị |
| UOM Conversion Factor, `uom_conversion_data.json` | 235 hệ số quy đổi | 0 |
| Item Group | Products, Raw Material, Services, Sub Assemblies, Consumable | Chỉ dòng gốc |
| Customer Group | Individual, Commercial, Non Profit, Government | Chỉ dòng gốc |
| Supplier Group | Services, Local, Raw Material, Electrical, Hardware, Pharmaceutical, Distributor | Chỉ dòng gốc |
| Territory | Nước của công ty (Vietnam), Rest Of The World | Chỉ dòng gốc |
| Warehouse (theo công ty) | Stores, Work In Progress, Finished Goods, Goods In Transit (kiểu Transit) | Chỉ dòng gốc |
| Mode of Payment | Cash (kiểu Cash), Credit Card, Wire Transfer, Bank Draft (kiểu Bank) | 0 |
| Price List | Standard Buying, Standard Selling, theo tiền của công ty | 0 |
| Department (theo công ty) | Accounts, Marketing, Sales, Purchase, Operations, Production, Dispatch, Customer Service, Human Resources, Management, Quality Management, Research & Development | `org_units` = 0 |
| Designation | 31 chức danh (Accountant, CEO, CFO, Sales Representative…) | Không có danh mục này |
| Sales Stage, Opportunity Type, Project Type, Activity Type, UTM Source, Sales Partner Type | Các bước bán hàng, loại cơ hội… | Không có module CRM, bỏ qua |
| Stock Entry Type | 13 loại phiếu kho | Kho dùng mục đích cố định trong code, không phải danh mục |
| Print Heading | Credit Note, Debit Note | 0 |
| Email Template | Dispatch Notification | Không áp dụng |

Thuế: `country_wise_tax.json` của ERPNext cho Vietnam chỉ có một dòng "VAT 10%". App đã có đủ 7 mẫu thuế GTGT theo luật Việt Nam, đầy đủ hơn ERPNext.

## 3. Luật Việt Nam liên quan

- **Khấu hao tài sản cố định:** Thông tư 45/2013/TT-BTC vẫn còn hiệu lực. Thông tư 30/2025/TT-BTC đã sửa một số điều, và Quyết định 3165/QĐ-BTC ngày 12/9/2025 đính chính Thông tư 30/2025. Khung thời gian khấu hao nằm ở Phụ lục I Thông tư 45/2013.
  - Muốn nạp danh mục loại tài sản thì phải đọc văn bản hợp nhất có tính Thông tư 30/2025, không lấy bản 2013 gốc.
  - Thông tư 30/2025 có đổi khung thời gian hay không thì tôi chưa đọc tới, cần đọc văn bản gốc.
- **Tỉnh thành:** Nghị quyết 202/2025/QH15 có hiệu lực từ 12/6/2025; chính quyền mới hoạt động từ 1/7/2025. Cả nước còn 34 đơn vị cấp tỉnh (28 tỉnh, 6 thành phố).
- **MISA** (tìm trên trang trợ giúp MISA):
  - Dữ liệu theo Thông tư 133 có sẵn danh mục "Khoản mục chi phí" để tính giá thành, kèm danh mục "Mục thu/chi".
  - Trang trợ giúp không đăng danh sách cụ thể; muốn chép thì phải mở một bộ dữ liệu MISA mới để xem.
  - App mình chưa có hai danh mục này.

## 4. Đề xuất

**Bước 1 — bù đúng phần ERPNext cài mà app bỏ sót** (mục 2). Theo luật đã chốt: ERPNext quyết định, không phải bàn lại.
- Tên dịch sang tiếng Việt, như seed hiện có đang làm.
- Đơn vị tính chép đủ 239 đơn vị và 235 hệ số của ERPNext. Thêm các đơn vị Việt Nam ERPNext không có: Chiếc, Hộp, Thùng, Bao, Kiện, Cuộn, Tấm, Cây, Chai, Lon, Gói, Tạ, Tấn, Lạng.
- Phòng ban: tạo đơn vị dưới gốc tổ chức theo 12 phòng ERPNext. Việc này đụng module Tổ chức (`.agents/rules/organization.md`), cần chủ dự án đồng ý.
- Mỗi dòng chỉ tạo khi chưa có dòng cùng tên; không bao giờ ghi đè dòng người dùng đã sửa (cùng luật seed hiện nay).
- Bộ cài mới chạy khi tạo công ty. Công ty đã có (staging) nhận qua một migration dữ liệu mới.

**Bước 2 — thứ Việt Nam cần mà ERPNext không có.** Mỗi mục cần chủ dự án gật:

| Mục | Nội dung | Ghi chú |
| --- | --- | --- |
| a | Danh sách ngân hàng Việt Nam (tên, mã SWIFT, mã BIN Napas) | `banks` = 0 |
| b | Điều khoản thanh toán thông dụng | Ngay; 15, 30, 45 ngày; cuối tháng |
| c | Loại tài sản cố định theo Phụ lục I Thông tư 45/2013 đã sửa bởi Thông tư 30/2025 | Phải khớp văn bản tuyệt đối |
| d | Khu vực | 34 tỉnh thành dưới "Việt Nam" |
| e | Khoản mục chi phí và Mục thu/chi kiểu MISA | Là danh mục mới, việc lớn riêng |

## 4b. Hai chế độ kế toán: Thông tư 99 và Thông tư 133

Đọc từ hai sơ đồ tài khoản của app: `server/accounting/charts/vn_tt99_2025.json` (184 tài khoản) và `vn_tt133_2016.json` (123 tài khoản).

**Không phụ thuộc chế độ** (cài một kiểu cho mọi công ty):
- tên đơn vị tính và hệ số quy đổi;
- nhóm hàng, nhóm khách hàng, nhóm nhà cung cấp, khu vực;
- tên bảng giá; tên hình thức thanh toán;
- ngân hàng; điều khoản thanh toán;
- phòng ban;
- nhóm tài sản cố định và khung thời gian khấu hao (luật thuế áp chung cho cả hai chế độ).

**Phụ thuộc chế độ:** những thứ gắn số tài khoản.

| Thứ cài sẵn | Thông tư 99 | Thông tư 133 |
| --- | --- | --- |
| Tiền mặt, chuyển khoản | 111, 112 (không có tài khoản cấp 2) | 1111, 1121 |
| Loại tài sản cố định | 211 hữu hình, 212 thuê tài chính, 213 vô hình | 2111, 2112, 2113 (cấp 2 dưới 211) |
| Hao mòn | 2141, 2142, 2143, 2147 | Giống TT99 |
| Khoản mục chi phí (kiểu MISA) | 621, 622, 623, 627 (6271–6278), 641, 642 | Không có 621/622/627/641; dồn vào 154, và 642 tách 6421 bán hàng, 6422 quản lý |
| Nhóm hàng, kho | 151, 152, 153, 154, 155, 156, 157 | Cùng số |
| Chi phí trả trước | 242 "Chi phí chờ phân bổ" | 242 "Chi phí trả trước" |

**Cách làm:** theo khuôn app đang dùng cho tài khoản mặc định (`<chart>.defaults.json`) và thuế (`<chart>.taxes.json`).
- Phần không phụ thuộc chế độ cài khi tạo công ty.
- Phần gắn tài khoản nằm trong file theo từng chế độ, cạnh sơ đồ tài khoản. Nó được nạp cùng lúc nạp sơ đồ tài khoản (trang `/settings/accounting/chart`), và chỉ trỏ tới số tài khoản có trong sơ đồ vừa nạp.
- Đổi chế độ khi chưa có chứng từ ghi sổ: các danh mục này được trỏ lại theo sơ đồ mới cùng lúc.
- Sơ đồ người dùng tự tải lên: không nạp phần gắn tài khoản. Người dùng tự gắn, giống thuế hiện nay.

## 5. Cần chủ dự án chốt

Bước 1 làm luôn. Bước 2 chọn mục nào trong a–e.

## 6. Quyết định sau khi phần B soạn xong (15/12, điều phối duyệt)

Dữ liệu ở `storage/ui-workflow/vong-3/du-lieu-mac-dinh/b/`, nguồn ở `nguon.md` cùng thư mục.

- **Thông tư 30/2025** không đổi Phụ lục I. Khung khấu hao vẫn theo Thông tư 45/2013 (văn bản hợp nhất 19/VBHN-BTC).
- **Đối chiếu nguyên văn (15/12, sau khi chủ dự án cho tải):** đã đọc toàn văn Thông tư 45/2013 trên caselaw.vn, Phụ lục I đủ 56 dòng, và một bản Google Docs của Phụ lục I. So từng dòng với `tai-san-tt99.json` và `tai-san-tt133.json`: 0 dòng lệch về tên và số năm. Bản PDF trên vbpl.vn và moj.gov.vn đã gỡ (404).
- **Nhóm H** (súc vật, vườn cây lâu năm):
  - Thông tư 99: súc vật làm việc và cây lâu năm cho sản phẩm định kỳ hạch toán vào 211 / 2141 (hỏi đáp của Bộ Tài chính, portal.mof.gov.vn/hoidapcstc 158393). Tài khoản 215 chỉ dành cho súc vật nuôi cho sản phẩm định kỳ và cây trồng theo mùa vụ, không phải loại tài sản cố định của Phụ lục I.
  - Vì vậy giữ 211 / 2141 cho cả nhóm H như file đã soạn. Ý ghi trước đó "chuyển sang 215" là sai, đã bỏ.
  - Thông tư 133: 2111 / 2141.
- **Khoản mục sản xuất của Thông tư 133:** dùng ba tên chi phí nguyên vật liệu trực tiếp, chi phí nhân công trực tiếp, chi phí sản xuất chung, cùng gợi ý tài khoản 154. Đây là cách gọi khoản mục giá thành chuẩn, không tự chế.
- **e:** làm hai danh mục mới "Khoản mục chi phí" (dạng cây, có tài khoản gợi ý) và "Mục thu/chi" (có mã dòng B03 theo chế độ), kèm migration, rồi tạo hai chiều phân tích trỏ tới chúng.
- **B03 trực tiếp:** đọc mục thu/chi trên dòng chứng từ trước; dòng không có mục thì tính theo quy tắc tài khoản đối ứng như hiện nay. Làm ở đợt cắm dữ liệu, sau phần A.

### Sau khi đối chiếu nguyên văn (B2, 15/12)

Chi tiết ở `b/doi-chieu-nguyen-van.md`.

- Sáu file JSON khớp từng chữ với Công báo. Mỗi dòng có `source` và `verified`.
- **H.1 "Các loại súc vật":** giữ đúng một dòng như Phụ lục I, gắn 211 / 2141. Thông tư 99 có câu nguyên văn: "Cây lâu năm cho sản phẩm định kỳ và súc vật làm việc được phản ánh vào Tài khoản 211 - TSCĐ hữu hình." Mô tả của loại tài sản ghi thêm: súc vật nuôi cho sản phẩm định kỳ hạch toán vào 2151 (tài sản sinh học), không dùng loại này. Không tách dòng, để không đổi chữ của Phụ lục I.
- **H.3 "Thảm cỏ, thảm cây xanh":** Phụ lục I xếp nhóm H vào tài sản cố định hữu hình, nên gắn 211 (TT99) / 2111 (TT133). Thông tư không có câu riêng cho thảm cỏ; đây là suy luận, ghi rõ trong `source`.
- **TT133 thêm khoản mục "Chi phí sử dụng máy thi công":** có nguyên văn ở Điều 26 khoản 1.d, giữ.
- **Lỗi chữ ở dòng tổng B03** (TT99 thiếu khoảng trắng; TT133 thiếu phần ngoặc công thức ở dòng 50, 70): đang sửa ở phiên riêng, brief `brief-b03.md`.
