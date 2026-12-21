# Bán hàng đợt 6 — Nhóm ngành tính thuế và địa điểm kinh doanh

Làm phần "cột chuyển sang Bán hàng" của [loai-cong-ty-plan.md](../loai-cong-ty-plan.md) §3.7. Độc lập, sau đợt 0; xong trước đợt 3 thì hoá đơn dùng ngay, xong sau thì chỉ thêm cột. Không gồm sổ doanh thu hộ (12b), tờ khai 04/GTGT, tính thuế (nằm ở đợt "GTGT trực tiếp" của loại công ty).

Luật: bốn nhóm ngành tính thuế của Điều 12.2 Luật GTGT với tỷ lệ 1%, 5%, 3%, 2% (loai-cong-ty-plan §3.7; nguyên văn từng nhóm cần kiểm lại trong nguồn Luật GTGT trước khi nhập dữ liệu, chưa kiểm ở đặc tả này). Mã địa điểm kinh doanh theo hoá đơn điện tử: mã nơi bán hàng ghi trên hoá đơn (NĐ254/2026 Điều 10, nd254-2026.txt:214-223; không tìm thấy điều cụ thể về "địa điểm kinh doanh" trong dòng 214-223 nên **chưa có nguyên văn**, ghi cần xác minh).

## 1. Bảng

### 1.1 `taxIndustryGroups`

| cột | nhãn | kiểu | bắt buộc | ghi chú |
| --- | --- | --- | --- | --- |
| `code` | Mã nhóm | string 20 | ✓ duy nhất | `G1`..`G4` |
| `name` | Tên nhóm | string 255 | ✓ | phân phối, cung cấp hàng hoá / dịch vụ, xây dựng không thầu nguyên vật liệu / sản xuất, vận tải, dịch vụ có gắn hàng hoá / hoạt động kinh doanh khác (đúng thứ tự và tên theo nguồn) |
| `description` | Ghi chú | text | | |
| `active` | Đang dùng | boolean | | cờ chung của danh mục (nhóm cũng có) |

Hạt giống bốn nhóm; sửa tên không đổi mã.

### 1.2 `taxIndustryRates`

| cột | nhãn | kiểu | ghi chú |
| --- | --- | --- | --- |
| `documentId` | Nhóm | link | cột nối của bảng con danh mục (kèm `sort`), không phải `group` |
| `kind` | Loại thuế | `vat`/`pit` | GTGT, thu nhập cá nhân |
| `rate` | Tỷ lệ % | decimal(7,4) | |
| `effectiveFrom` | Áp dụng từ | date | khoá duy nhất `(documentId, kind, effectiveFrom)` |

Tra tỷ lệ theo `effectiveFrom ≤ ngày hoá đơn`. Hạt giống: tỷ lệ GTGT theo Điều 12 khoản 2, đã kiểm từng dòng (§6).

### 1.3 `businessLocations`

| cột | nhãn | kiểu | bắt buộc | ghi chú |
| --- | --- | --- | --- | --- |
| `code` | Mã | string 20 | ✓ duy nhất | |
| `name` | Tên | string 255 | ✓ | |
| `address`, `province` | Địa chỉ, Tỉnh | | | `province` link tỉnh/thành có sẵn |
| `isHead` | Là trụ sở chính | boolean | | **đúng một** địa điểm `isHead` (một app một công ty, nên không có cột công ty). Đánh dấu địa điểm khác là trụ sở thì dấu chuyển sang: địa điểm cũ mất dấu trong cùng giao dịch. Bỏ dấu của trụ sở duy nhất, tắt hoặc xoá trụ sở đang giữ dấu: 409 `SALES_LOCATION_ONE_HEAD` |
| `tcEinvoiceCode` | Mã địa điểm trên hoá đơn điện tử | string 20 | | **chưa có nguồn**: NĐ 254/2026 chỉ nhắc "địa điểm kinh doanh" một lần (`nd254-2026.txt:582`), không quy định dạng mã. Ô tự do, màn hình ghi chú "chưa có văn bản quy định dạng mã này"; không hạt giống, không kiểm dạng |
| `openedOn`, `closedOn` | Ngày mở, Ngày đóng | date | | |
| `active` | Đang dùng | boolean | | cờ chung của danh mục (nhóm cũng có) |

### 1.4 Cột thêm

| bảng | cột | nhãn | ghi chú |
| --- | --- | --- | --- |
| `items` | `taxIndustryGroup` | Nhóm ngành tính thuế | link; mặc định theo loại hàng của công ty |
| `salesInvoiceItems` | `taxIndustryGroup` | Nhóm ngành tính thuế | từ mặt hàng khi lập; sửa được trước duyệt |
| `salesInvoices` | `businessLocation` | Địa điểm kinh doanh | mặc định = trụ sở; bắt buộc khi có từ hai địa điểm |
| `deliveryNotes` | `businessLocation` | Kho/địa điểm giao | tuỳ chọn |

`taxMode` đã có ở đợt 0.

## 2. Luật kiểm

| Mã | HTTP | Khi nào |
| --- | --- | --- |
| `SALES_LOCATION_ONE_HEAD` | 409 | bỏ dấu trụ sở duy nhất, hoặc tắt/xoá trụ sở đang giữ dấu (đánh dấu địa điểm khác thì dấu chuyển, không lỗi) |
| `SALES_TAX_RATE_DUPLICATE` | 409 | hai tỷ lệ cùng loại thuế cùng ngày áp dụng trong một nhóm |
| `SALES_LOCATION_CLOSED` | 400 | hoá đơn lập sau `closedOn` hoặc trước `openedOn` |
| `SALES_TAX_GROUP_REQUIRED` | 400 | `taxMode = plain` mà dòng thiếu nhóm ngành (không tính được thuế trực tiếp) |
| `ALREADY_EXISTS` / `NAME_TAKEN` | 409 | trùng mã / trùng tên (danh mục có đánh số nay trả `NAME_TAKEN` khi trùng tên, không còn `NUMBER_TAKEN`) |

## 3. Màn hình

Hai màn nhỏ trong Thiết lập bán hàng: "Nhóm ngành tính thuế" (bảng nhóm với tỷ lệ hiện hành, lịch sử tỷ lệ) và "Địa điểm kinh doanh" (danh sách, chỉ một trụ sở). Khuôn: các màn danh mục có sẵn (Kho, Đơn vị tính).

## 4. Migration

Hai migration vì dev DB đã chạy bản đầu của 800 (sửa nó làm các quyền đã lưu nhắc cột chưa có, server không lên):

- `202612270800_sales_tax_groups_locations.ts`: bảng `taxIndustryGroups`, `taxIndustryRates` (bảng con: `documentId`, `sort`, duy nhất `(documentId, kind, effectiveFrom)`), `businessLocations` và chỉ mục duy nhất có điều kiện `uq_business_locations_head` trên `is_head` khi `is_head = true`. `down` xoá chỉ mục rồi ba bảng.
- `202612270801_sales_tax_group_links.ts`: bốn cột liên kết của §1.4 (string 64, rỗng được, có chỉ mục), và trên PostgreSQL các chỉ mục trigram cho `name`, `search_text` của hai bảng mới (`documents-indexes` đòi). `down` xoá ngược lại.
- Hạt giống `202612270810_sales_tax_industry_groups.ts`: bốn nhóm (G1..G4) và tỷ lệ GTGT từ 01/07/2025 kèm file:dòng luật, một địa điểm "Trụ sở chính" (mã `TS`, địa chỉ lấy từ thông tin công ty nếu có). Chỉ GTGT, không hạt giống thuế TNCN vì chưa kiểm nguyên văn.

## 5. Test

- Một trụ sở duy nhất; đóng địa điểm; lập hoá đơn ngoài thời gian hoạt động.
- Tra tỷ lệ theo ngày áp dụng; thêm tỷ lệ mới không đổi hoá đơn cũ.
- `plain` thiếu nhóm ngành.
- Migration up/down.

## 6. Đã chốt

1. Số liệu bốn nhóm và tỷ lệ đã kiểm từng dòng với `vbhn114-luat-gtgt.txt` (Điều 12 khoản 2): dòng 156, 162 đến 166; hiệu lực 01/07/2025 ở dòng 7, 241, 242. Bảng đối chiếu nằm ở báo cáo của đợt và ở chú thích hạt giống.
2. Điều khoản về "địa điểm kinh doanh" trên hoá đơn: chỉ có `nd254-2026.txt:582`, không có dạng mã. Mã trên hoá đơn điện tử là ô tự do (xem §1.3).
