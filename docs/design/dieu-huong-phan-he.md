# Điều hướng theo phân hệ

Trạng thái: **đã duyệt, đã làm cả ba đợt** (2026-12-10). Chưa làm: chữ dưới biểu tượng (chờ chủ quyết). Tài liệu này đổi cách chia phân hệ (nhóm chức năng
trên thanh bên) và thêm bảng con khi rê chuột; khung hai tầng trong [sidebar.md](sidebar.md) giữ nguyên.

Yêu cầu của chủ dự án (2026-12-10): "cách sắp của misa khá là thông minh và khoa học, kể cả lúc hover chuột vào navbar
rồi nó hiện ra nó cũng khoa học với thông minh".

## Tóm tắt

- Bốn phân hệ hiện nay (Bán hàng, Kho, Kế toán, Mua hàng) thành mười, xếp theo thứ tự công việc như MISA: Quỹ và ngân
  hàng, Mua hàng, Bán hàng, Kho, Tài sản cố định, Thuế, Tổng hợp, Ngân sách, Báo cáo, Danh mục.
- Rê chuột lên một phân hệ thì hiện bảng con nhiều cột, đi thẳng tới trang bất kỳ bằng một lần bấm.
- Trang chủ mỗi phân hệ có sơ đồ nghiệp vụ bấm được, chỉ vẽ luồng đã có màn thật.
- Đủ 131 trang trong menu hiện nay đều có chỗ mới, đã đối chiếu bằng script. Đường dẫn, tên route, quyền không đổi.

## Vấn đề hiện nay

Ảnh [erp2-hien-tai-ke-toan.png](../../storage/ui-workflow/dieu-huong/erp2-hien-tai-ke-toan.png) chụp ngày
2026-12-10:

- Phân hệ Kế toán chứa 114 trang chia 16 nhóm (mỗi công ty thấy một bộ thông tư nên ít hơn một chút). Riêng "Danh mục" 39 mục.
  Muốn tới Thẻ tài sản phải mở Kế toán, mở nhóm "Tài sản cố định", rồi mới bấm.
- Bán hàng và Mua hàng chỉ có hoá đơn và danh mục. Thu tiền, nhắc nợ, tuổi nợ của khách lại nằm ở Kế toán.
- Thanh phân hệ chỉ có biểu tượng, phải rê chuột đợi tooltip mới biết tên.

## Kiểm kê điều hướng hiện tại

Nguồn: `client/routes.ts`, `client/pages/catalogs/routes.ts` và `modules.ts`, `client/pages/accounting/*/routes.ts`,
`client/lib/navigation-transform.ts`, `client/layouts/module-navigation.ts`, `components/module-rail.tsx`.

Thanh phân hệ, từ trên xuống: logo (Trang chủ), Tìm kiếm, Hộp thư, Cài đặt hệ thống, Trang chủ, Bán hàng, Kho, Kế
toán, Mua hàng.

| Phân hệ hiện nay | Số trang trong menu | Nội dung                                                                                     |
| ---------------- | ------------------: | -------------------------------------------------------------------------------------------- |
| Bán hàng         |                   9 | Hoá đơn bán; 8 danh mục                                                                      |
| Kho              |                   5 | 5 danh mục                                                                                   |
| Kế toán          |                 114 | mọi chứng từ, ngân hàng, công cụ, tài sản, ngân sách, báo cáo (cả hai thông tư), 39 danh mục |
| Mua hàng         |                   3 | Hoá đơn mua; 2 danh mục                                                                      |

Trang ngoài các phân hệ, **không đổi chỗ**:

| Trang                                                                                                                                                                                                                                                                                                                  | Mở từ                                          |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Trang chủ `/`                                                                                                                                                                                                                                                                                                          | thanh phân hệ                                  |
| Hộp thư `/inbox`, Tìm kiếm `/search`                                                                                                                                                                                                                                                                                   | thanh phân hệ, chuông, Ctrl K                  |
| Việc của tôi `/todos`, Thông báo trình duyệt `/account/push-devices`, Excel của tôi `/excel`, Cài đặt cá nhân `/me`                                                                                                                                                                                                    | menu tài khoản                                 |
| Cài đặt hệ thống `/settings`: người dùng, vai trò, cơ cấu tổ chức, nhật ký, đánh số, quy trình, thông báo, nhập và xuất Excel, mẫu in, việc nền, Kế toán (Công ty, Thiết lập kế toán, Tỷ giá, Sơ đồ tài khoản, Khoá sổ, Báo cáo gửi tự động, Hàng chờ duyệt), Cài đặt chung (4 tab), trình duyệt cơ sở dữ liệu, plugin | bánh răng trên thanh phân hệ, giữ tầng 2 riêng |
| Đăng nhập, quên mật khẩu, `/device`, `/records/:type/:id`                                                                                                                                                                                                                                                              | không có menu                                  |

## Mười phân hệ mới

|   # | Phân hệ                     | Chữ trên thanh | Đường dẫn trang chủ   | Tông màu | Số trang |
| --: | --------------------------- | -------------- | --------------------- | -------- | -------: |
|   1 | Quỹ và ngân hàng            | Tiền           | `/funds` (mới)        | cyan     |       15 |
|   2 | Mua hàng                    | Mua hàng       | `/purchasing`         | blue     |        4 |
|   3 | Bán hàng                    | Bán hàng       | `/sales`              | orange   |       15 |
|   4 | Kho                         | Kho            | `/stock`              | teal     |        5 |
|   5 | Tài sản cố định             | Tài sản        | `/fixed-assets` (mới) | violet   |       15 |
|   6 | Thuế                        | Thuế           | `/tax` (mới)          | rose     |        7 |
|   7 | Tổng hợp (kế toán tổng hợp) | Tổng hợp       | `/accounting`         | green    |       22 |
|   8 | Ngân sách                   | Ngân sách      | `/budgeting` (mới)    | amber    |        2 |
|   9 | Báo cáo                     | Báo cáo        | `/reports` (mới)      | magenta  |       36 |
|  10 | Danh mục (dùng chung)       | Danh mục       | `/catalogs` (mới)     | lime     |       10 |

Không dựng: Quản lý hoá đơn (hoá đơn điện tử), Công cụ dụng cụ, Tiền lương, Giá thành, Hợp đồng, vì chưa có màn nào.
Khi có màn thật thì thêm vào đúng chỗ trong thứ tự của MISA.

Kho chỉ có danh mục nhưng đang là phân hệ thật (chủ dự án chốt 2026-11-25) nên giữ. Mặt hàng và Nhóm hàng vẫn có ở cả
Bán hàng lẫn Kho, mỗi nơi một đường dẫn như hiện nay.

## Ánh xạ từng trang

Quy tắc chia:

- Mỗi trang thuộc **đúng một** phân hệ. Phân hệ đó quyết định ô được tô trên thanh và breadcrumb.
- Trong một phân hệ, nhóm luôn theo thứ tự **Chứng từ, Công cụ, Báo cáo, Danh mục** (MISA chia "Nghiệp vụ" và "Tiện
  ích"; mình dùng đúng các chữ đang có trong app). Nhóm rỗng thì không hiện. Riêng Báo cáo và Danh mục chia theo loại.
- Báo cáo gắn với một nghiệp vụ (tuổi nợ, thuế, tài sản, ngân sách, đối chiếu ngân hàng) nằm ở phân hệ đó. Báo cáo của
  cả công ty (tài chính, sổ sách, công nợ tổng hợp) nằm ở phân hệ Báo cáo.
- Danh mục gắn với một nghiệp vụ nằm ở phân hệ đó. Danh mục dùng chung nằm ở phân hệ Danh mục.

Nhóm "Tự động" hiện nay giải thể: Chạy thuê bao sang Bán hàng, Chạy phân bổ và Lặp lại tự động vào Công cụ của Tổng
hợp.

Một chỗ sửa chữ: hai mục đang cùng tên "Đối chiếu ngân hàng" (công cụ và báo cáo). Báo cáo đổi thành **"Báo cáo đối
chiếu ngân hàng"**.

Hai chế độ kế toán: nhóm Thông tư 99 và Thông tư 133 vẫn ẩn hiện theo công ty và năm tài chính
(`client/lib/accounting-framework-routes.ts`, không đổi).

### 1. Quỹ và ngân hàng (15 trang)

| Nhóm trong bảng con | Trang                         | Đang nằm ở          | Đường dẫn (giữ nguyên)                    |
| ------------------- | ----------------------------- | ------------------- | ----------------------------------------- |
| Chứng từ            | Chứng từ thanh toán           | Kế toán › Chứng từ  | `/accounting/payment-entries`             |
| Chứng từ            | Yêu cầu thanh toán            | Kế toán › Chứng từ  | `/accounting/payment-requests`            |
| Chứng từ            | Giao dịch ngân hàng           | Kế toán › Ngân hàng | `/accounting/bank-transactions`           |
| Chứng từ            | Bảo lãnh ngân hàng            | Kế toán › Chứng từ  | `/accounting/bank-guarantees`             |
| Công cụ             | Nhập sao kê                   | Kế toán › Ngân hàng | `/accounting/bank-statements`             |
| Công cụ             | Đối chiếu ngân hàng           | Kế toán › Ngân hàng | `/accounting/bank-reconciliation`         |
| Công cụ             | Ngày tiền về                  | Kế toán › Ngân hàng | `/accounting/bank-clearance`              |
| Báo cáo             | Đối chiếu ngân hàng           | Kế toán › Ngân hàng | `/accounting/reports/bank-reconciliation` |
| Danh mục            | Tài khoản ngân hàng           | Kế toán › Danh mục  | `/accounting/bank-accounts`               |
| Danh mục            | Ngân hàng                     | Kế toán › Danh mục  | `/accounting/banks`                       |
| Danh mục            | Hình thức thanh toán          | Kế toán › Danh mục  | `/accounting/modes-of-payment`            |
| Danh mục            | Luật giao dịch ngân hàng      | Kế toán › Danh mục  | `/accounting/bank-transaction-rules`      |
| Danh mục            | Số dư cuối kỳ theo sao kê     | Kế toán › Danh mục  | `/accounting/bank-account-balances`       |
| Danh mục            | Loại tài khoản ngân hàng      | Kế toán › Danh mục  | `/accounting/bank-account-types`          |
| Danh mục            | Phân loại tài khoản ngân hàng | Kế toán › Danh mục  | `/accounting/bank-account-subtypes`       |

### 2. Mua hàng (4 trang)

| Nhóm trong bảng con | Trang             | Đang nằm ở          | Đường dẫn (giữ nguyên)              |
| ------------------- | ----------------- | ------------------- | ----------------------------------- |
| Chứng từ            | Hoá đơn mua       | Mua hàng › Chứng từ | `/purchasing/purchase-invoices`     |
| Báo cáo             | Tuổi nợ phải trả  | Kế toán › Công nợ   | `/accounting/reports/aging-payable` |
| Danh mục            | Nhà cung cấp      | Mua hàng › Danh mục | `/purchasing/suppliers`             |
| Danh mục            | Nhóm nhà cung cấp | Mua hàng › Danh mục | `/purchasing/supplier-groups`       |

### 3. Bán hàng (15 trang)

| Nhóm trong bảng con | Trang                | Đang nằm ở          | Đường dẫn (giữ nguyên)                 |
| ------------------- | -------------------- | ------------------- | -------------------------------------- |
| Chứng từ            | Hoá đơn bán          | Bán hàng › Chứng từ | `/sales/sales-invoices`                |
| Chứng từ            | Phiếu nhắc nợ        | Kế toán › Chứng từ  | `/accounting/dunnings`                 |
| Chứng từ            | Thuê bao             | Kế toán › Chứng từ  | `/accounting/subscriptions`            |
| Công cụ             | Chạy thuê bao        | Kế toán › Tự động   | `/accounting/process-subscriptions`    |
| Báo cáo             | Tuổi nợ phải thu     | Kế toán › Công nợ   | `/accounting/reports/aging-receivable` |
| Danh mục            | Khách hàng           | Bán hàng › Danh mục | `/sales/customers`                     |
| Danh mục            | Nhóm khách hàng      | Bán hàng › Danh mục | `/sales/customer-groups`               |
| Danh mục            | Mặt hàng             | Bán hàng › Danh mục | `/sales/items`                         |
| Danh mục            | Nhóm hàng            | Bán hàng › Danh mục | `/sales/item-groups`                   |
| Danh mục            | Bảng giá             | Bán hàng › Danh mục | `/sales/price-lists`                   |
| Danh mục            | Khu vực              | Bán hàng › Danh mục | `/sales/territories`                   |
| Danh mục            | Phân khúc thị trường | Bán hàng › Danh mục | `/sales/market-segments`               |
| Danh mục            | Ngành                | Bán hàng › Danh mục | `/sales/industry-types`                |
| Danh mục            | Gói thuê bao         | Kế toán › Danh mục  | `/accounting/subscription-plans`       |
| Danh mục            | Loại nhắc nợ         | Kế toán › Danh mục  | `/accounting/dunning-types`            |

### 4. Kho (5 trang)

| Nhóm trong bảng con | Trang            | Đang nằm ở | Đường dẫn (giữ nguyên)  |
| ------------------- | ---------------- | ---------- | ----------------------- |
| Danh mục            | Mặt hàng         | Kho        | `/stock/items`          |
| Danh mục            | Nhóm hàng        | Kho        | `/stock/item-groups`    |
| Danh mục            | Kho              | Kho        | `/stock/warehouses`     |
| Danh mục            | Đơn vị tính      | Kho        | `/stock/uoms`           |
| Danh mục            | Nhóm đơn vị tính | Kho        | `/stock/uom-categories` |

### 5. Tài sản cố định (15 trang)

| Nhóm trong bảng con | Trang                     | Đang nằm ở                | Đường dẫn (giữ nguyên)                          |
| ------------------- | ------------------------- | ------------------------- | ----------------------------------------------- |
| Chứng từ            | Tài sản cố định           | Kế toán › Tài sản cố định | `/accounting/assets`                            |
| Chứng từ            | Điều chuyển tài sản       | Kế toán › Tài sản cố định | `/accounting/asset-movements`                   |
| Chứng từ            | Đánh giá lại tài sản      | Kế toán › Tài sản cố định | `/accounting/asset-value-adjustments`           |
| Chứng từ            | Sửa chữa tài sản          | Kế toán › Tài sản cố định | `/accounting/asset-repairs`                     |
| Chứng từ            | Vốn hoá tài sản           | Kế toán › Tài sản cố định | `/accounting/asset-capitalizations`             |
| Chứng từ            | Phân ca khấu hao          | Kế toán › Tài sản cố định | `/accounting/asset-shifts`                      |
| Chứng từ            | Bảo trì tài sản           | Kế toán › Tài sản cố định | `/accounting/asset-maintenances`                |
| Chứng từ            | Nhật ký bảo trì           | Kế toán › Tài sản cố định | `/accounting/maintenance-logs`                  |
| Báo cáo             | Sổ tài sản cố định        | Kế toán › Báo cáo tài sản | `/accounting/reports/asset-register`            |
| Báo cáo             | Sổ khấu hao tài sản       | Kế toán › Báo cáo tài sản | `/accounting/reports/asset-depreciation-ledger` |
| Báo cáo             | Khấu hao và số dư tài sản | Kế toán › Báo cáo tài sản | `/accounting/reports/asset-balances`            |
| Danh mục            | Nhóm tài sản              | Kế toán › Danh mục        | `/accounting/asset-categories`                  |
| Danh mục            | Vị trí                    | Kế toán › Danh mục        | `/accounting/locations`                         |
| Danh mục            | Hệ số ca                  | Kế toán › Danh mục        | `/accounting/asset-shift-factors`               |
| Danh mục            | Đội bảo trì               | Kế toán › Tài sản cố định | `/accounting/maintenance-teams`                 |

### 6. Thuế (7 trang)

| Nhóm trong bảng con | Trang                          | Đang nằm ở             | Đường dẫn (giữ nguyên)               |
| ------------------- | ------------------------------ | ---------------------- | ------------------------------------ |
| Báo cáo             | Tờ khai thuế GTGT (01/GTGT)    | Kế toán › Báo cáo thuế | `/accounting/reports/vat-return`     |
| Báo cáo             | Bảng kê hoá đơn theo thuế suất | Kế toán › Báo cáo thuế | `/accounting/reports/tax-statement`  |
| Danh mục            | Mẫu thuế bán hàng              | Kế toán › Danh mục     | `/accounting/sales-tax-templates`    |
| Danh mục            | Mẫu thuế mua hàng              | Kế toán › Danh mục     | `/accounting/purchase-tax-templates` |
| Danh mục            | Mẫu thuế theo mặt hàng         | Kế toán › Danh mục     | `/accounting/item-tax-templates`     |
| Danh mục            | Nhóm thuế                      | Kế toán › Danh mục     | `/accounting/tax-categories`         |
| Danh mục            | Luật thuế                      | Kế toán › Danh mục     | `/accounting/tax-rules`              |

### 7. Tổng hợp (22 trang)

| Nhóm trong bảng con | Trang                          | Đang nằm ở         | Đường dẫn (giữ nguyên)                     |
| ------------------- | ------------------------------ | ------------------ | ------------------------------------------ |
| Chứng từ            | Phiếu kế toán                  | Kế toán › Chứng từ | `/accounting/journal-entries`              |
| Chứng từ            | Đánh giá lại chênh lệch tỷ giá | Kế toán › Chứng từ | `/accounting/exchange-rate-revaluations`   |
| Chứng từ            | Kết chuyển cuối kỳ             | Kế toán › Công cụ  | `/accounting/period-closings`              |
| Chứng từ            | Công nợ đầu kỳ                 | Kế toán › Công cụ  | `/accounting/opening-invoices`             |
| Công cụ             | Đối trừ công nợ                | Kế toán › Công cụ  | `/accounting/reconciliation`               |
| Công cụ             | Gỡ đối trừ                     | Kế toán › Công cụ  | `/accounting/unreconcile-payments`         |
| Công cụ             | Tiến trình đối trừ tự động     | Kế toán › Công cụ  | `/accounting/auto-reconciliations`         |
| Công cụ             | Chạy phân bổ                   | Kế toán › Tự động  | `/accounting/process-deferred`             |
| Công cụ             | Lặp lại tự động                | Kế toán › Tự động  | `/accounting/auto-repeats`                 |
| Công cụ             | Phân bổ trung tâm chi phí      | Kế toán › Danh mục | `/accounting/cost-center-allocations`      |
| Công cụ             | Ghi lại sổ cái                 | Kế toán › Công cụ  | `/accounting/repost-accounting-ledgers`    |
| Công cụ             | Ghi lại sổ công nợ             | Kế toán › Công cụ  | `/accounting/repost-payment-ledgers`       |
| Công cụ             | Gộp tài khoản                  | Kế toán › Danh mục | `/accounting/ledger-merges`                |
| Danh mục            | Tài khoản kế toán              | Kế toán › Danh mục | `/accounting/accounts`                     |
| Danh mục            | Nhóm tài khoản                 | Kế toán › Danh mục | `/accounting/account-categories`           |
| Danh mục            | Trung tâm chi phí              | Kế toán › Danh mục | `/accounting/cost-centers`                 |
| Danh mục            | Năm tài chính                  | Kế toán › Danh mục | `/accounting/fiscal-years`                 |
| Danh mục            | Kỳ kế toán                     | Kế toán › Danh mục | `/accounting/accounting-periods`           |
| Danh mục            | Chiều kế toán                  | Kế toán › Danh mục | `/accounting/accounting-dimensions`        |
| Danh mục            | Bộ lọc chiều kế toán           | Kế toán › Danh mục | `/accounting/accounting-dimension-filters` |
| Danh mục            | Dự án                          | Kế toán › Danh mục | `/accounting/projects`                     |
| Danh mục            | Mẫu bút toán                   | Kế toán › Danh mục | `/accounting/journal-entry-templates`      |

### 8. Ngân sách (2 trang)

| Nhóm trong bảng con | Trang                | Đang nằm ở          | Đường dẫn (giữ nguyên)                |
| ------------------- | -------------------- | ------------------- | ------------------------------------- |
| Chứng từ            | Ngân sách            | Kế toán › Ngân sách | `/accounting/budgets`                 |
| Báo cáo             | Ngân sách và thực tế | Kế toán › Ngân sách | `/accounting/reports/budget-variance` |

### 9. Báo cáo (36 trang)

| Nhóm trong bảng con        | Trang                                              | Đang nằm ở                           | Đường dẫn (giữ nguyên)                   |
| -------------------------- | -------------------------------------------------- | ------------------------------------ | ---------------------------------------- |
| Báo cáo tài chính          | Bảng cân đối kế toán                               | Kế toán › Báo cáo tài chính          | `/accounting/reports/balance-sheet`      |
| Báo cáo tài chính          | Lãi lỗ                                             | Kế toán › Báo cáo tài chính          | `/accounting/reports/profit-and-loss`    |
| Báo cáo tài chính          | Lưu chuyển tiền tệ                                 | Kế toán › Báo cáo tài chính          | `/accounting/reports/cash-flow`          |
| Báo cáo tài chính          | Thuyết minh báo cáo tài chính                      | Kế toán › Báo cáo tài chính          | `/accounting/reports/financial-notes`    |
| Báo cáo tài chính          | Chỉ số tài chính                                   | Kế toán › Báo cáo tài chính          | `/accounting/reports/ratios`             |
| Báo cáo tài chính          | Lần chạy báo cáo                                   | Kế toán › Báo cáo tài chính          | `/accounting/reports/report-runs`        |
| Thông tư 99                | B01 Tình hình tài chính                            | Kế toán › Thông tư 99                | `/accounting/reports/tt99-b01`           |
| Thông tư 99                | B02 Kết quả kinh doanh                             | Kế toán › Thông tư 99                | `/accounting/reports/tt99-b02`           |
| Thông tư 99                | B03 Lưu chuyển tiền tệ                             | Kế toán › Thông tư 99                | `/accounting/reports/tt99-b03`           |
| Thông tư 99                | B01 Tình hình tài chính (không hoạt động liên tục) | Kế toán › Thông tư 99                | `/accounting/reports/tt99-b01klt`        |
| Thông tư 99                | B02 Kết quả kinh doanh (không hoạt động liên tục)  | Kế toán › Thông tư 99                | `/accounting/reports/tt99-b02klt`        |
| Thông tư 99                | B03 Lưu chuyển tiền tệ (không hoạt động liên tục)  | Kế toán › Thông tư 99                | `/accounting/reports/tt99-b03klt`        |
| Giữa niên độ (Thông tư 99) | B01a Tình hình tài chính (đầy đủ)                  | Kế toán › Giữa niên độ (Thông tư 99) | `/accounting/reports/tt99-b01a`          |
| Giữa niên độ (Thông tư 99) | B02a Kết quả kinh doanh (đầy đủ)                   | Kế toán › Giữa niên độ (Thông tư 99) | `/accounting/reports/tt99-b02a`          |
| Giữa niên độ (Thông tư 99) | B03a Lưu chuyển tiền tệ (đầy đủ)                   | Kế toán › Giữa niên độ (Thông tư 99) | `/accounting/reports/tt99-b03a`          |
| Giữa niên độ (Thông tư 99) | B01b Tình hình tài chính (tóm lược)                | Kế toán › Giữa niên độ (Thông tư 99) | `/accounting/reports/tt99-b01b`          |
| Giữa niên độ (Thông tư 99) | B02b Kết quả kinh doanh (tóm lược)                 | Kế toán › Giữa niên độ (Thông tư 99) | `/accounting/reports/tt99-b02b`          |
| Giữa niên độ (Thông tư 99) | B03b Lưu chuyển tiền tệ (tóm lược)                 | Kế toán › Giữa niên độ (Thông tư 99) | `/accounting/reports/tt99-b03b`          |
| Thông tư 133               | B01a Tình hình tài chính                           | Kế toán › Thông tư 133               | `/accounting/reports/tt133-b01a`         |
| Thông tư 133               | B01b Tình hình tài chính                           | Kế toán › Thông tư 133               | `/accounting/reports/tt133-b01b`         |
| Thông tư 133               | B01 Tình hình tài chính (không hoạt động liên tục) | Kế toán › Thông tư 133               | `/accounting/reports/tt133-b01klt`       |
| Thông tư 133               | B01 Tình hình tài chính (siêu nhỏ)                 | Kế toán › Thông tư 133               | `/accounting/reports/tt133-b01sn`        |
| Thông tư 133               | B02 Kết quả kinh doanh                             | Kế toán › Thông tư 133               | `/accounting/reports/tt133-b02`          |
| Thông tư 133               | B02 Kết quả kinh doanh (siêu nhỏ)                  | Kế toán › Thông tư 133               | `/accounting/reports/tt133-b02sn`        |
| Thông tư 133               | B03 Lưu chuyển tiền tệ                             | Kế toán › Thông tư 133               | `/accounting/reports/tt133-b03`          |
| Thông tư 133               | F01 Bảng cân đối tài khoản                         | Kế toán › Thông tư 133               | `/accounting/reports/tt133-f01`          |
| Sổ sách                    | Sổ cái chi tiết                                    | Kế toán › Sổ sách                    | `/accounting/reports/general-ledger`     |
| Sổ sách                    | Bảng cân đối số phát sinh                          | Kế toán › Sổ sách                    | `/accounting/reports/trial-balance`      |
| Sổ sách                    | Sổ nhật ký                                         | Kế toán › Sổ sách                    | `/accounting/reports/day-book`           |
| Sổ sách                    | Kiểm sổ                                            | Kế toán › Sổ sách                    | `/accounting/reports/audit-books`        |
| Công nợ                    | Sổ chi tiết công nợ                                | Kế toán › Công nợ                    | `/accounting/reports/party-ledger`       |
| Công nợ                    | Tổng hợp công nợ                                   | Kế toán › Công nợ                    | `/accounting/reports/party-summary`      |
| Lãi lỗ và phân tích        | Lãi gộp và lãi ròng                                | Kế toán › Lãi lỗ và phân tích        | `/accounting/reports/gross-net`          |
| Lãi lỗ và phân tích        | Khả năng sinh lời                                  | Kế toán › Lãi lỗ và phân tích        | `/accounting/reports/profitability`      |
| Lãi lỗ và phân tích        | Số dư theo chiều                                   | Kế toán › Lãi lỗ và phân tích        | `/accounting/reports/dimension-balance`  |
| Thiết lập báo cáo          | Khuôn báo cáo                                      | Kế toán › Danh mục                   | `/accounting/financial-report-templates` |

### 10. Danh mục (10 trang)

| Nhóm trong bảng con | Trang                     | Đang nằm ở         | Đường dẫn (giữ nguyên)                |
| ------------------- | ------------------------- | ------------------ | ------------------------------------- |
| Tiền tệ             | Tiền tệ                   | Kế toán › Danh mục | `/accounting/currencies`              |
| Tiền tệ             | Tỷ giá                    | Kế toán › Danh mục | `/accounting/currency-exchanges`      |
| Tiền tệ             | Sổ tài chính              | Kế toán › Danh mục | `/accounting/finance-books`           |
| Thanh toán          | Điều khoản thanh toán     | Kế toán › Danh mục | `/accounting/payment-terms`           |
| Thanh toán          | Mẫu điều khoản thanh toán | Kế toán › Danh mục | `/accounting/payment-terms-templates` |
| In và địa phương    | Điều khoản và điều kiện   | Kế toán › Danh mục | `/accounting/terms-and-conditions`    |
| In và địa phương    | Đầu thư                   | Kế toán › Danh mục | `/accounting/letter-heads`            |
| In và địa phương    | Tiêu đề in                | Kế toán › Danh mục | `/accounting/print-headings`          |
| In và địa phương    | Ngôn ngữ                  | Kế toán › Danh mục | `/accounting/languages`               |
| In và địa phương    | Quốc gia                  | Kế toán › Danh mục | `/accounting/countries`               |

## Thanh phân hệ

```text
┌────────┬───────────────┬──────────────────────────────────┐
│  logo  │ Bán hàng      │  Bán hàng › Hoá đơn bán          │
│   🔍   │  Trang chủ    │                                  │
│   ✉    │ Chứng từ      │                                  │
│ ────── │  Hoá đơn bán  │          nội dung trang          │
│ Cài đặt│  Phiếu nhắc nợ│                                  │
│Trang chủ│ Thuê bao     │                                  │
│  Tiền  │ Công cụ     ▸ │                                  │
│Mua hàng│ Báo cáo     ▸ │                                  │
│[Bán hàng] Danh mục  ▸ │                                  │
│  Kho   │               │                                  │
│   …    │               │                                  │
│ ────── │               │                                  │
│Danh mục│               │                                  │
└────────┴───────────────┴──────────────────────────────────┘
   72px       208px
```

- **Thay đổi:** mỗi ô có biểu tượng và chữ ngắn 11px bên dưới (như MISA, ai cũng đọc được ngay mười phân hệ). Thanh
  rộng 72px thay vì 56px, cột menu 208px thay vì 224px, tổng vẫn 280px nên ngưỡng gắn cột (cửa sổ từ 1280px) không đổi.
- Ô của logo, Tìm kiếm, Hộp thư giữ nguyên, không có chữ. Cài đặt hệ thống vẫn đứng đầu danh sách (chốt 2026-11-21).
- Cửa sổ thấp hơn 760px (laptop 1366×768): ẩn chữ, ô trở về 34px như hiện nay, tooltip tên trở lại. Thấp hơn nữa thì
  danh sách cuộn như hiện nay.
- Cột menu hiện đúng các nhóm của bảng con. "Chứng từ" luôn mở; "Công cụ", "Báo cáo" mở sẵn; "Danh mục" đóng sẵn khi
  hơn 5 mục. Phân hệ Báo cáo chỉ mở sẵn nhóm đầu. Kho là danh sách phẳng như hiện nay. Nhóm chứa trang đang xem luôn
  mở.

## Bảng con khi rê chuột

```text
 Bán hàng ┌───────────────────────────────────────────────────────────────┐
 [ ô đang │ 🛒 Bán hàng                                     Trang chủ →    │
   rê ]   │                                                                │
          │ Chứng từ          Công cụ          Báo cáo           Danh mục  │
          │ Hoá đơn bán       Chạy thuê bao    Tuổi nợ phải thu  Khách hàng│
          │ Phiếu nhắc nợ                                        Nhóm khách│
          │ Thuê bao                                             Mặt hàng  │
          │                                                      …         │
          └───────────────────────────────────────────────────────────────┘
```

### Nội dung và hình dạng

- Đầu bảng: biểu tượng, tên đầy đủ của phân hệ, liên kết "Trang chủ" của phân hệ.
- Mỗi nhóm một cột 220px, tối đa 4 cột, nhóm ngắn xếp chồng (Báo cáo có tới 7 nhóm). Cột Danh mục hơn 10 mục thì chia
  đôi. Bảng không rộng quá `100vw − 88px`, không cao quá `100vh − 16px`, dư thì cuộn bên trong.
- Mở sang phải, đè lên cột menu và trang, đỉnh ngang ô đang rê, tự đẩy lên cho vừa màn hình. Nền popover của theme
  (sáng và tối), viền mảnh, một bóng nhẹ, không làm mờ trang phía sau.
- Mỗi dòng là một liên kết chỉ có chữ, cao 32px (44px khi chạm). Trang đang xem được đánh dấu như trong cột menu. Mở
  tab mới bằng Ctrl bấm được.
- Cài đặt hệ thống cũng có bảng con (các nhóm của trang thẻ). Trang chủ và Hộp thư không có.

### Độ trễ

| Việc                                                        | Giá trị                                             |
| ----------------------------------------------------------- | --------------------------------------------------- |
| Rê vào một ô khi chưa có bảng nào                           | mở sau 150ms con trỏ nằm trên ô                     |
| Đang mở, rê sang ô khác                                     | đổi ngay, 0ms                                       |
| Con trỏ đang đi chéo từ ô vào bảng, lướt qua ô khác         | giữ bảng cũ (tam giác an toàn), tối đa 300ms        |
| Rời cả ô lẫn bảng                                           | đóng sau 300ms; quay lại trong thời gian đó thì giữ |
| Esc, bấm một mục, bấm ra ngoài, đổi trang, cửa sổ mất focus | đóng ngay                                           |

Không có hiệu ứng trượt hay mờ dần (chủ dự án, 2026-11-22). 150ms là thời gian chờ để không bật nhầm khi con trỏ chỉ đi
ngang; sau mốc đó bảng phải vẽ xong trong 100ms. NN/g khuyên chờ 500ms cho trang web công cộng; app dùng cả ngày nên
chọn ngắn hơn, để một hằng số, chỉnh được sau khi dùng thử.

Bảng chỉ tự mở khi con trỏ thật sự di chuyển: ngăn kéo đóng lại làm con trỏ đứng yên rơi lên thanh thì không mở (cùng
lỗi và cách chặn đã làm cho menu tài khoản, shell.md "The account menu never opens by itself").

### Bấm vào ô phân hệ

Bằng chuột: đi tới trang chủ phân hệ (như hiện nay), bảng đóng.

### Bàn phím

- Tab tới thanh; mũi tên lên xuống đi giữa các ô. Nhận focus **không** tự mở bảng.
- Enter: tới trang chủ phân hệ.
- Mũi tên phải: mở bảng, focus vào mục đầu. Trong bảng: lên xuống trong cột, trái phải sang cột bên.
- Esc, hoặc mũi tên trái ở cột đầu: đóng, focus về ô vừa rời. Tab ra khỏi mục cuối thì đóng.
- Ô có `aria-haspopup`, `aria-expanded`; bảng là vùng `nav` có tiêu đề từng nhóm và danh sách liên kết thường.

### Máy tính bảng (768px trở lên, chạm)

Không có rê chuột, nên **chạm ô phân hệ thì mở bảng con**, không đổi trang. Chạm lại ô đó hoặc chạm "Trang chủ" ở đầu
bảng thì vào trang chủ phân hệ; chạm ra ngoài thì đóng. Nhận biết bằng loại con trỏ của chính lần chạm (`pointerType`),
nên máy vừa có chuột vừa có màn cảm ứng đều đúng. Bảng ở 768px còn 2 đến 3 cột. Nút mở ngăn kéo menu ở header vẫn giữ.

### Điện thoại (dưới 768px)

Không có bảng con. Ngăn kéo hai tầng như hiện nay: tầng 1 là Trang chủ, Hộp thư, Cài đặt và mười phân hệ (13 dòng, khoảng
660px); tầng 2 là các nhóm của phân hệ đó, giống cột menu.

## Trang chủ phân hệ

Giữ mọi khối đang có, thêm sơ đồ nghiệp vụ lên trên. Thứ tự:

1. Tiêu đề và các nút "Tạo nhanh" (giữ).
2. **Quy trình** (2/3 bề ngang): sơ đồ bấm được. Bên phải (1/3): danh sách báo cáo của phân hệ.
3. Thẻ số liệu và "Cần chú ý" (giữ).
4. Dải danh mục của phân hệ, và "Mới cập nhật" (giữ).

Trang chủ Kế toán hiện nay tách ra: ba thẻ Phải thu, Phải trả, Tiền và ngân hàng giữ ở Tổng hợp; ô "Tìm báo cáo" và
danh sách báo cáo theo nhóm thành trang chủ phân hệ Báo cáo, liệt kê **mọi** báo cáo của mọi phân hệ như trang Báo cáo
của MISA. Trang chủ phân hệ Danh mục liệt kê mọi danh mục theo phân hệ, như trang Danh mục của MISA. Hai trang này là
chỗ duy nhất một trang được liệt kê ngoài phân hệ của nó; bấm vào thì thanh và breadcrumb theo phân hệ chủ.

### Sơ đồ từng phân hệ

Chỉ vẽ quan hệ đang chạy thật trong app. Mỗi ô mở danh sách của trang đó.

```text
Bán hàng
  Thuê bao ──(Chạy thuê bao)──▶ Hoá đơn bán ──▶ Thu tiền (Chứng từ thanh toán)
                                     ├──▶ Yêu cầu thanh toán
                                     └──▶ Phiếu nhắc nợ (hoá đơn quá hạn)

Mua hàng
  Hoá đơn mua ──▶ Yêu cầu thanh toán ──▶ Trả tiền (Chứng từ thanh toán)

Quỹ và ngân hàng
  Thu, chi tiền (Chứng từ thanh toán) ───────────────┐
  Nhập sao kê ──▶ Giao dịch ngân hàng ──▶ Đối chiếu ngân hàng ──▶ Báo cáo đối chiếu

Tài sản cố định
  Vốn hoá tài sản ──▶ Thẻ tài sản ──▶ Điều chuyển, Sửa chữa, Đánh giá lại, Phân ca khấu hao
                           ├──▶ Bảo trì tài sản ──▶ Nhật ký bảo trì
                           └──▶ Sổ tài sản cố định

Thuế
  Hoá đơn bán ┐
              ├──▶ Bảng kê theo thuế suất ──▶ Tờ khai thuế GTGT (01/GTGT)
  Hoá đơn mua ┘

Tổng hợp
  Phiếu kế toán ──▶ Chạy phân bổ ──▶ Đánh giá lại tỷ giá ──▶ Kết chuyển cuối kỳ ──▶ Khoá sổ ──▶ Báo cáo tài chính

Ngân sách
  Ngân sách ──▶ Ngân sách và thực tế
```

Kho, Báo cáo, Danh mục không có sơ đồ. Không vẽ Đơn hàng bán, Đơn mua hàng, Phiếu nhập kho, Phiếu xuất kho vì chưa có.
Trước khi dựng, người làm phải kiểm lại từng mũi tên trong code; mũi tên nào không có thao tác thật thì bỏ.

Ô thuộc phân hệ khác (Thu tiền trong sơ đồ Bán hàng) mở trang ở phân hệ chủ của nó. "Khoá sổ" mở trang trong Cài đặt hệ
thống, chỉ hiện cho người có quyền cài đặt kế toán.

Dựng bằng HTML và CSS, không thêm thư viện. Điện thoại: các bước xếp dọc. Người không được mở một trang thì ô đó không
hiện, các ô còn lại nối tiếp nhau; còn dưới hai ô thì ẩn cả sơ đồ.

Đã dựng 2026-12-10 (`client/lib/module-process.ts`). Khác sơ đồ trên sau khi kiểm trong code:

- Thuế: tờ khai 01/GTGT tính thẳng từ hoá đơn đã duyệt, không qua bảng kê, nên hai báo cáo đứng song song.
- Tổng hợp: Phiếu kế toán, Chạy phân bổ, Đánh giá lại tỷ giá cùng đi vào Kết chuyển cuối kỳ rồi Báo cáo tài chính.
  Khoá sổ là thiết lập riêng nên đứng một mình, không có mũi tên.
- Trang chủ Quỹ và ngân hàng, Ngân sách chưa có nút tạo nhanh vì hai loại chứng từ này chưa khai trong
  `DOCUMENT_TYPE_ROUTES`.

Làm lại 2026-12-11 (chủ chốt phương án B, ảnh ở `storage/ui-workflow/tong-quan-moi/`). Thay cho phần hình vẽ ở trên:

- Năm Tổng quan là năm phân hệ của thanh trái. Kế toán có hai thẻ Cuối kỳ và Ngân hàng ("Thu, chi tiền" nối thẳng vào
  Đối chiếu, mỗi trang chỉ hiện một lần). Kho có sơ đồ: Nhóm hàng, Đơn vị tính, Kho → Mặt hàng → Hoá đơn mua, Hoá đơn
  bán, Tài sản.
- Không còn nút tạo nhanh và cột báo cáo trên Tổng quan.
- Điện thoại: sơ đồ giữ dạng ngang, ô nhỏ lại, tên tối đa hai dòng.

## Quyền

- Bảng con, cột menu, sơ đồ, hai trang liệt kê, bảng lệnh Ctrl K đều dựng từ **cùng một cây điều hướng đã lọc quyền** của
  shell. Không kiểm quyền thêm ở chỗ nào khác, không gọi thêm API.
- Phân hệ không còn trang nào được mở thì không có ô. Nhóm rỗng không hiện.
- Đang tải quyền thì thanh chưa hiện phân hệ (như hiện nay).
- **Không đổi** tên route, route id, `authz`, id quyền trang, đường dẫn. Không cần chuyển hướng nào. Link cũ, thông báo,
  trang đã ghim, "gần đây" đều chạy.
- Đường dẫn mới chỉ là sáu trang chủ phân hệ (`/funds`, `/fixed-assets`, `/tax`, `/budgeting`, `/reports`, `/catalogs`),
  `authz: 'skip'` như trang chủ phân hệ hiện nay: chỉ hiện những gì người đó được xem.
- Trình sửa vai trò (tab Quyền) không đổi trong đợt này.

Trang cũ vẫn nằm dưới `/accounting/…` dù thuộc phân hệ khác. Đây là giá của việc không đổi đường dẫn, người dùng chỉ
thấy trên thanh địa chỉ.

## Breadcrumb

`Phân hệ mới › Trang › Bản ghi`, ví dụ `Tài sản › Tài sản cố định › TS-0001`, dù đường dẫn là `/accounting/assets/…`.
Cấp đầu dùng tên đầy đủ ("Tài sản cố định", "Quỹ và ngân hàng") và mở trang chủ phân hệ mới. Dòng nhỏ tên phân hệ trên
header điện thoại, ô biểu tượng của nút điều hướng, tông màu trong bảng lệnh cũng theo phân hệ mới.

## Chữ hiển thị

Khoá mới trong `client/locales/{vi-VN,en-US,zh-CN}.ts`. Tên trang và nhóm đang có thì dùng lại khoá cũ.

| Khoá (gợi ý)                                                    | vi-VN                                | en-US                                  | zh-CN                      |
| --------------------------------------------------------------- | ------------------------------------ | -------------------------------------- | -------------------------- |
| `modules.funds.title` / `.short`                                | Quỹ và ngân hàng / Tiền              | Cash and bank / Cash                   | 现金与银行 / 资金          |
| `modules.purchasing`                                            | Mua hàng                             | Buying                                 | 采购                       |
| `modules.sales`                                                 | Bán hàng                             | Selling                                | 销售                       |
| `modules.stock`                                                 | Kho                                  | Stock                                  | 库存                       |
| `modules.fixedAssets.title` / `.short`                          | Tài sản cố định / Tài sản            | Fixed assets / Assets                  | 固定资产 / 资产            |
| `modules.tax`                                                   | Thuế                                 | Tax                                    | 税务                       |
| `modules.accounting`                                            | Tổng hợp                             | General ledger                         | 总账                       |
| `modules.budget`                                                | Ngân sách                            | Budget                                 | 预算                       |
| `modules.reports`                                               | Báo cáo                              | Reports                                | 报表                       |
| `modules.catalogs`                                              | Danh mục                             | Master data                            | 基础资料                   |
| `menu.documents`, `menu.tools`, `menu.reports`, `menu.catalogs` | Chứng từ, Công cụ, Báo cáo, Danh mục | Documents, Tools, Reports, Master data | 单据, 工具, 报表, 基础资料 |
| `menu.moduleHome`                                               | Trang chủ                            | Home                                   | 首页                       |
| `moduleHome.process`                                            | Quy trình                            | Process                                | 业务流程                   |
| `accountingBank.report.title` (sửa)                             | Báo cáo đối chiếu ngân hàng          | Bank reconciliation statement          | 银行对账单                 |

Tên Mua hàng, Bán hàng, Kho giữ bản en-US và zh-CN đang dùng nếu khác bảng trên. Chữ dưới biểu tượng được xuống hai
dòng, không cắt "…"; kiểm cả ba ngôn ngữ ở 72px.

## Cách dựng (cho đợt làm)

- Một tệp khai báo duy nhất, `client/lib/module-map.ts`: thứ tự phân hệ, mỗi phân hệ có biểu tượng, tông màu, trang chủ,
  và các nhóm liệt kê **tên route**. `organizeNavigation` xếp lại cây đã lọc quyền theo bản đồ này. Cây route không đổi,
  nên thanh, cột, bảng con, điện thoại, Ctrl K cùng theo một nguồn.
- Test bắt buộc: mọi trang có `navigation` trong các phân hệ nghiệp vụ xuất hiện đúng một lần trong bản đồ. Trang mới
  quên khai báo thì test đỏ (khi chạy thật vẫn rơi vào Tổng hợp để không biến mất).
- Bảng con: thành phần mới `components/module-flyout.tsx`, dựa trên Popover hoặc Navigation Menu của shadcn; thay tooltip
  của ô có bảng. Chỉ vẽ khi mở.
- Breadcrumb: `components/breadcrumbs.tsx` thay cấp phân hệ theo bản đồ.
- Cập nhật `.agents/rules/shell.md` (mục Business modules, Module menu groups), `sidebar.md`, và các test
  `business-module-menu`, `module-rail`, `module-tones`, `phone-navigation`.
- Đo trên bản build: từ lúc hết 150ms tới lúc bảng vẽ xong dưới 100ms, cả ở CPU x1 lẫn phân hệ nhiều mục nhất (Báo cáo).
  Kiểm ở 1440, 1366×768, 1024 chạm, 768 chạm, 390 chạm; sáng và tối.

Chia ba đợt, đợt nào xong cũng dùng được: (1) bản đồ phân hệ, thanh có chữ, cột menu, breadcrumb, điện thoại;
(2) bảng con rê chuột, chạm, bàn phím; (3) trang chủ phân hệ có sơ đồ.

Giữ nguyên mọi tính năng hiện có của vỏ: thu gọn cột (và nhớ lựa chọn), ngăn kéo máy tính bảng, Ctrl K, chuông, số chưa
đọc, tông màu phân hệ, nhóm nhớ trạng thái đóng mở.

## Tham khảo

Chỉ liệt kê nguồn đã mở và xem ảnh ngày 2026-12-10. Ảnh ở `storage/ui-workflow/dieu-huong/`.

### MISA

Ảnh: `misa-01` đến `misa-08`. Nguồn: bài
[Cải tiến giao diện trên AMIS Kế toán](https://helpact.misa.vn/kb/cai-tien-giao-dien-tren-phan-mem-amis-ke-toan/)
(có ảnh động lúc rê chuột),
[Giao diện mới MISA ASP Kế toán](https://helpasp.misa.vn/accounting/kb/gioi-thieu-giao-dien-moi-cua-phan-mem-misa-asp-ke-toan/),
[Tuỳ chọn hiển thị thanh phân hệ](https://helpact.misa.vn/kb/cho-phep-nguoi-dung-gui-gop-y-tren-giao-dien-tuy-chon-hien-thi-thanh-phan-he/),
[Các điểm thay đổi trên giao diện mới](https://amis.misa.vn/286927/gioi-thieu-cac-diem-thay-doi-tren-giao-dien-moi-cua-amis-ke-toan).

- **Thứ tự phân hệ:** Tổng quan, Tiền mặt, Tiền gửi, Mua hàng, Bán hàng, Quản lý hoá đơn, Kho, Công cụ dụng cụ, Tài sản
  cố định, Tiền lương, Thuế, Giá thành, Tổng hợp, Ngân sách, Báo cáo; dưới đường kẻ là Danh mục, Số dư ban đầu.
- **Bảng con:** hiện bên phải ô đang rê, nền tối, hai cột "Nghiệp vụ" và "Tiện ích". Ví dụ Bán hàng, Nghiệp vụ: Báo giá,
  Đơn đặt hàng, Hợp đồng bán, Bán hàng hoá dịch vụ, Hoá đơn, Trả lại, Giảm giá, Phân bổ doanh thu, Xử lý hoá đơn đầu ra,
  Thu nợ, Biểu đồ. Tiện ích: Đối trừ chứng từ, Bù trừ công nợ, Chính sách giá, Nhắc nợ tự động, lấy dữ liệu từ phần mềm
  khác, rồi hai danh mục Khách hàng, Hàng hoá dịch vụ. Không có cột báo cáo.
- **Trang phân hệ:** hàng tab (Quy trình, từng loại chứng từ, Báo cáo). Tab Quy trình: sơ đồ biểu tượng nối theo một
  đường ngang, cột Báo cáo bên phải, dải danh mục bên dưới.
- **Trang Danh mục và Báo cáo:** liệt kê tất cả, chia cột theo loại; Báo cáo đánh sao được.
- **Lấy:** thứ tự phân hệ theo nghiệp vụ; bảng con chia cột có tiêu đề, chứa cả danh mục của phân hệ; sơ đồ cộng báo cáo
  cộng danh mục ở trang phân hệ; thanh phân hệ có chữ; trang gom tất cả báo cáo và danh mục.
- **Không lấy:** nền tối và hình minh hoạ (mình dùng theme của mình); hàng tab ngang (cột menu đã làm việc đó); ghim
  "Hay dùng" và tự sắp thứ tự phân hệ (để sau); Tiền mặt và Tiền gửi tách đôi (xem Cần chủ quyết).
- Chưa lấy được ảnh chụp bản cài máy MISA SME; các ảnh trên là bản web AMIS và ASP.

### Nguồn khác

| Nguồn đã mở                                                                                                                                                                      | Thấy gì                                                                                                               | Lấy                                                                    | Không lấy                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------- |
| ERPNext chạy tại máy, workspace Selling và Invoicing (`erpnext-01`, `02`), mã `erpnext/workspace_sidebar/*.json`                                                                 | thanh biểu tượng cộng cột của một workspace; chứng từ trước, rồi nhóm gập; trang chủ có số liệu và danh sách báo cáo  | khung hai tầng (đang có), thứ tự chứng từ trước, báo cáo gần nghiệp vụ | tách mỗi việc một workspace; danh sách hơn 20 báo cáo trong cột |
| [Odoo demo](https://demo.odoo.com/), Accounting, menu Reporting và Configuration (`odoo-01`, `02`)                                                                               | menu bấm mới mở, một cột dài chia tiêu đề nhỏ, Reporting phải cuộn                                                    | tiêu đề nhóm nhỏ, tên nhóm theo loại việc                              | một cột dài; bắt buộc bấm                                       |
| [Zoho Books: Navigating](https://www.zoho.com/books/help/getting-started/navigating-zoho-books.html) (`zoho-01`)                                                                 | thanh bên có chữ và biểu tượng, mục có mũi tên để mở mục con                                                          | thanh có chữ; tách Sales, Purchases, Banking                           | mục con xổ ngay trong thanh                                     |
| [Business Central: thiết kế Role Center](https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-designing-role-centers) (`bc-01`, hình sơ đồ) | menu phân hệ trên cùng mở ra liên kết, trang chủ có số việc cần làm rồi hành động                                     | trang chủ theo vai, việc cần chú ý (đang có)                           | menu ngang trên cùng                                            |
| [Smashing: khi menu rê chuột hỏng](https://www.smashingmagazine.com/2021/05/frustrating-design-patterns-mega-dropdown-hover-menus/) (`smashing-01` đến `03`)                     | tam giác an toàn của Amazon; bảng nhiều cột; trên điện thoại thành danh sách xổ                                       | tam giác an toàn, độ trễ đóng, điện thoại không dùng bảng              | bảng rộng kín màn hình                                          |
| [shadcn Navigation Menu](https://ui.shadcn.com/docs/components/navigation-menu) (`shadcn-01`)                                                                                    | bảng hai cột mở khi rê                                                                                                | thành phần nền sẵn có, bàn phím                                        | mô tả hai dòng dưới mỗi mục (làm bảng dài gấp đôi)              |
| [NN/g: Mega menus](https://www.nngroup.com/articles/mega-menus-work-well/) và tóm tắt tìm kiếm về độ trễ                                                                         | chia nhóm rõ trong bảng lớn; khuyên chờ khoảng 500ms (con số này đọc qua kết quả tìm kiếm, chưa đối chiếu nguyên bài) | chia nhóm, có thời gian chờ                                            | 500ms                                                           |

Không mở được: các trang QuickBooks (quickbooks.intuit.com và firmofthefuture.com từ chối trình duyệt tự động). Trang
giới thiệu menu mới của Xero mở được nhưng chỉ có hình quảng cáo, không thấy menu thả, nên không tính.

## Cần chủ quyết

1. **Thanh phân hệ có chữ** (72px), thay thanh chỉ biểu tượng 56px đang dùng từ 2026-11-21. Đề xuất: có chữ. Mười phân hệ
   chỉ bằng biểu tượng thì không nhận ra được, và đây là phần làm MISA dễ đọc.
2. **Gộp quỹ và ngân hàng** thành một phân hệ "Tiền", trong khi MISA tách "Tiền mặt" và "Tiền gửi". Đề xuất: gộp. Thu chi
   tiền mặt và tiền gửi đang chung một màn Chứng từ thanh toán, và chưa có sổ quỹ hay kiểm kê quỹ; tách ra thì phân hệ
   Tiền mặt gần như rỗng.

Những điểm còn lại đã chốt trong tài liệu: giữ khung hai tầng (2026-11-21), giữ Bán hàng và Kho (2026-11-25), giữ Cài đặt
hệ thống đứng đầu, giữ đường dẫn và quyền.
