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
| `active` | Đang dùng | boolean | | |

Hạt giống bốn nhóm; sửa tên không đổi mã.

### 1.2 `taxIndustryRates`

| cột | nhãn | kiểu | ghi chú |
| --- | --- | --- | --- |
| `group` | Nhóm | link | |
| `kind` | Loại thuế | `vat`/`pit` | GTGT, thu nhập cá nhân |
| `rate` | Tỷ lệ % | decimal(7,4) | |
| `effectiveFrom` | Áp dụng từ | date | khoá duy nhất `(group, kind, effectiveFrom)` |

Tra tỷ lệ theo `effectiveFrom ≤ ngày hoá đơn`. Hạt giống: tỷ lệ hiện hành theo nguồn; **chủ phải kiểm lại số liệu** trước khi chạy thật.

### 1.3 `businessLocations`

| cột | nhãn | kiểu | bắt buộc | ghi chú |
| --- | --- | --- | --- | --- |
| `code` | Mã | string 20 | ✓ duy nhất | |
| `name` | Tên | string 255 | ✓ | |
| `address`, `province` | Địa chỉ, Tỉnh | | | `province` link tỉnh/thành có sẵn |
| `isHead` | Trụ sở chính | boolean | | **đúng một** địa điểm `isHead` mỗi công ty |
| `tcEinvoiceCode` | Mã địa điểm trên hoá đơn điện tử | string 20 | | |
| `openedOn`, `closedOn` | Ngày mở, Ngày đóng | date | | |
| `active` | Đang dùng | boolean | | |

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
| `SALES_LOCATION_ONE_HEAD` | 409 | hai trụ sở hoặc xoá trụ sở duy nhất |
| `SALES_LOCATION_CLOSED` | 400 | hoá đơn lập sau `closedOn` hoặc trước `openedOn` |
| `SALES_TAX_GROUP_REQUIRED` | 400 | `taxMode = plain` mà dòng thiếu nhóm ngành (không tính được thuế trực tiếp) |
| `ALREADY_EXISTS` | 409 | trùng `code` |

## 3. Màn hình

Hai màn nhỏ trong Thiết lập bán hàng: "Nhóm ngành tính thuế" (bảng nhóm với tỷ lệ hiện hành, lịch sử tỷ lệ) và "Địa điểm kinh doanh" (danh sách, chỉ một trụ sở). Khuôn: các màn danh mục có sẵn (Kho, Đơn vị tính).

## 4. Migration

`202612240700_sales_tax_groups_locations.ts` (up/down): ba bảng mới, cột §1.4, hạt giống bốn nhóm, tỷ lệ, một địa điểm trụ sở từ thông tin công ty. Duy nhất `code`; chỉ mục `businessLocations (company, isHead)` duy nhất có điều kiện.

## 5. Test

- Một trụ sở duy nhất; đóng địa điểm; lập hoá đơn ngoài thời gian hoạt động.
- Tra tỷ lệ theo ngày áp dụng; thêm tỷ lệ mới không đổi hoá đơn cũ.
- `plain` thiếu nhóm ngành.
- Migration up/down.

## 6. Cần điều phối quyết

1. Số liệu bốn nhóm và tỷ lệ: cần xác minh nguyên văn Luật GTGT trước khi hạt giống (chưa kiểm ở đây).
2. Điều khoản về "địa điểm kinh doanh" trên hoá đơn: chưa tìm được nguyên văn.
