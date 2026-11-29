# Giai đoạn 2, phần báo cáo: báo cáo tài chính, khuôn báo cáo, B01 B02 B03 theo Thông tư 99, tờ khai GTGT, báo cáo kiểm

Đặc tả việc B16 (S5 trong [accounting-completion-plan.md](../accounting-completion-plan.md)). **Chỉ tài liệu, chưa có mã.** Nguồn ERPNext: các báo cáo ở `/root/jobs/erpnext/erpnext/accounts/report/`
(`financial_statements.py` và `<báo cáo>/<báo cáo>.{py,js,json}`) và engine ở `accounts/doctype/financial_report_template/`. Số liệu ví dụ lấy bằng cách **chạy thật** các báo cáo trên ERPNext
`http://127.0.0.1:8090` (công ty "Công ty Cổ phần Cà phê Mộc Lam", năm 2026, chỉ đọc). Văn bản pháp lý: Thông tư 99/2025/TT-BTC (mục 6 ghi nguồn từng phần) và mẫu 01/GTGT (mục 7).

Chủ app đã giao "bám theo ERPNext": chỗ mã ERPNext trả lời thì chốt theo ERPNext; chỗ erp2 làm khác ghi **"lệch có ghi"** kèm lý do. Khuôn báo cáo và bảng trường của `account_category`,
`financial_report_template`, `financial_report_row` đã viết ở [gd2-nhac-no-lap-lai-bao-cao.md](gd2-nhac-no-lap-lai-bao-cao.md) mục 6; file này **không chép lại**, chỉ đặc tả cách các báo cáo dùng chúng
và lập khuôn TT99.

Giao diện (khung báo cáo, thanh lọc, chip, phân trang) theo mục "Làm lại 3" của [accounting-ui.md](../accounting-ui.md) (commit `db2e0ef`): một khung chung `ReportPage`, ô kỳ ở hàng tham số,
nút **Lọc** mở popover điều kiện, chip bật tắt, tuỳ chọn trình bày, dải số, bảng `DataTable` và chân phân trang bằng số. Mỗi báo cáo dưới đây chỉ nói **đặt thứ gì vào chỗ nào của khung đó**, không đặt kiểu riêng.

## Tóm tắt báo cáo và giai đoạn

| #   | Báo cáo (ERPNext)                                                                   | Việc ở erp2                                                            | Giai đoạn | Mục |
| --- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | --------- | --- |
| R1  | Balance Sheet (Bảng cân đối kế toán, kiểu cây tài khoản)                            | Báo cáo chuẩn theo cây tài khoản                                       | GĐ2 (B16) | 2   |
| R2  | Profit and Loss Statement (Báo cáo lãi lỗ)                                          | Báo cáo chuẩn theo cây tài khoản                                       | GĐ2 (B16) | 3   |
| R3  | Cash Flow (Lưu chuyển tiền tệ, kiểu `account_type`)                                 | Báo cáo chuẩn                                                          | GĐ2 (B16) | 4   |
| R4  | Custom Financial Statement và engine Financial Report Template                      | Chạy một khuôn bất kỳ; lưu, chạy lại, drill-down                       | GĐ2 (B16) | 5   |
| R5  | (Việt Nam) B01-DN Báo cáo tình hình tài chính                                       | Khuôn TT99 dựng sẵn trên R4, kèm bảng gán `account_category`           | GĐ2 (B16) | 6   |
| R6  | (Việt Nam) B02-DN Báo cáo kết quả hoạt động kinh doanh                              | như R5                                                                 | GĐ2 (B16) | 6   |
| R7  | (Việt Nam) B03-DN Báo cáo lưu chuyển tiền tệ, trực tiếp và gián tiếp                | như R5, thêm nguồn tuỳ biến cho phương pháp trực tiếp                  | GĐ2 (B16) | 6   |
| R8  | (Việt Nam) Tờ khai thuế GTGT 01/GTGT                                                | Dựng từ dòng thuế hoá đơn, nối bảng kê theo thuế suất (`taxStatement`) | GĐ2 (B16) | 7   |
| R9  | Day Book (Sổ nhật ký)                                                               | Báo cáo kiểm                                                           | GĐ2 (B16) | 8.2 |
| R10 | Voucher-wise Balance, Invalid Ledger Entries                                        | Báo cáo kiểm sổ (gộp thành một màn "Kiểm sổ")                          | GĐ2 (B16) | 8.3 |
| R11 | General and Payment Ledger Comparison                                               | **Đã có ở GĐ1** (`ledgerCheck`)                                        | GĐ1       | 8.4 |
| R12 | Bank Reconciliation Statement, Bank Clearance Summary                               | Trỏ về [gd2-ngan-hang.md](gd2-ngan-hang.md)                            | GĐ2 (B15) | 8.5 |
| R13 | Dimension-wise Accounts Balance                                                     | Theo chiều kế toán                                                     | GĐ2 (B16) | 9.2 |
| R14 | Profitability Analysis                                                              | Lãi lỗ theo bộ phận, dự án hoặc chiều                                  | GĐ2 (B16) | 9.3 |
| R15 | Financial Ratios                                                                    | Các tỷ số tài chính                                                    | GĐ2 (B16) | 9.4 |
| R16 | Gross and Net Profit                                                                | Lãi gộp và lãi ròng                                                    | GĐ2 (B16) | 9.5 |
| R17 | Consolidated Financial Statement, Consolidated Trial Balance, Consolidated A/R, A/P | Hợp nhất nhiều công ty                                                 | GĐ3       | 9.1 |
| R18 | Tax Withholding Details, TDS Computation Summary                                    | Thuế khấu trừ tại nguồn của Ấn Độ                                      | Không làm | 9.1 |
| R19 | Các báo cáo kế toán khác trong `report/`                                            | xếp từng báo cáo                                                       | xem 9.1   | 9.1 |
| R20 | customer_ledger_summary, supplier_ledger_summary, trial_balance_for_party           | Tổng hợp công nợ theo đối tượng                                        | GĐ2 (B16) | 9.6 |

Báo cáo GĐ1 đã làm (không đặc tả lại): Sổ cái, Sổ chi tiết công nợ, Bảng cân đối số phát sinh, Tuổi nợ phải thu và phải trả, Bảng kê hoá đơn theo thuế suất, Đối chiếu sổ cái với sổ công nợ.
Chúng nằm ở `server/accounting/reports/` và [so-va-thanh-toan.md](so-va-thanh-toan.md) mục 11. Báo cáo kiểu `Accounts Receivable`, `Accounts Payable`, `Payment Ledger` đã gộp vào Tuổi nợ và Sổ chi tiết công nợ.

## 1. Nền chung của báo cáo tài chính (`financial_statements.py`)

Ba báo cáo chuẩn R1 R2 R3 và engine R4 dùng chung mã `financial_statements.py`. Mục này ghi các luật chung; mỗi báo cáo ở mục sau chỉ ghi chỗ khác.

### 1.1 Kỳ báo cáo và nhiều kỳ so sánh (`get_period_list`, dòng 204 đến 289)

- Hai cách chọn kỳ (`filter_based_on`): **Fiscal Year** (từ năm tài chính đến năm tài chính, mặc định) hoặc **Date Range** (ngày bắt đầu, ngày kết thúc). Năm tài chính sai thứ tự hoặc ngày bắt đầu lớn hơn ngày kết thúc thì báo lỗi (`validate_fiscal_year`, `validate_dates`).
- `periodicity`: Yearly (mặc định), Half-Yearly, Quarterly, Monthly. Danh sách kỳ cắt từ ngày bắt đầu mỗi `months_to_add` tháng (12, 6, 3, 1); kỳ cuối bị kẹp vào ngày kết thúc. Với Date Range kỳ đầu cắt vào cuối tháng của ngày bắt đầu (`get_first_day`).
- Mỗi kỳ có `key` (`tháng_năm` chữ thường, ví dụ `dec_2026`; là tên cột số liệu) và `label`: tháng riêng lẻ không cộng dồn ghi `MMM YYYY`; còn lại ghi nhãn kỳ từ đầu kỳ đến cuối kỳ.
- **`accumulated_values`** (cộng dồn): bật thì cột kỳ sau gồm cả kỳ trước (số luỹ kế từ đầu **năm tài chính**; sang năm tài chính khác thì đặt lại, `reset_period_on_fy_change`). Mặc định **bật ở Balance Sheet**, **tắt ở Profit and Loss** (`balance_sheet.js`, `profit_and_loss_statement.js`).
- Cột Tổng của báo cáo nhiều kỳ: không cộng dồn thì cộng mọi kỳ, cộng dồn thì lấy kỳ cuối (`get_period_keys_for_total`, dòng 172 đến 201).
- **Lệch có ghi:** erp2 chỉ có hai kiểu chọn kỳ như ERPNext nhưng ô kỳ ở khung báo cáo là **một ô chọn kỳ** (năm tài chính, quý, tháng, khoảng ngày) và hộp "Nhiều kỳ" ở tuỳ chọn trình bày nhận `periodicity`; so sánh nhiều kỳ có trần **12 cột** (ERPNext không trần) để bảng không vỡ ở 768 và 390.

### 1.2 Bộ lọc chung (`public/js/financial_statements.js` và `<báo cáo>.js`)

| fieldname                              | Label ERPNext              | Nhãn Việt                | Kiểu                                             | Mặc định                                      | Bắt buộc           | Điều kiện hiện                  | Chỗ trong khung erp2                                                                                                               |
| -------------------------------------- | -------------------------- | ------------------------ | ------------------------------------------------ | --------------------------------------------- | ------------------ | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `company`                              | Company                    | Công ty                  | Link                                             | công ty mặc định của người dùng               | có                 | luôn                            | (app một công ty ở GĐ2: ẩn; GĐ3 nhiều công ty thì hiện ở tham số)                                                                  |
| `filter_based_on`                      | Filter Based On            | Chọn kỳ theo             | Select (Fiscal Year, Date Range)                 | Fiscal Year                                   | có                 | luôn                            | trong ô kỳ                                                                                                                         |
| `from_fiscal_year`, `to_fiscal_year`   | Start Year, End Year       | Từ năm, đến năm          | Link năm tài chính                               | năm tài chính hiện tại                        | có khi Fiscal Year | `filter_based_on = Fiscal Year` | trong ô kỳ                                                                                                                         |
| `period_start_date`, `period_end_date` | Start Date, End Date       | Từ ngày, đến ngày        | Date                                             | đầu và cuối năm tài chính hiện tại            | có khi Date Range  | `filter_based_on = Date Range`  | trong ô kỳ                                                                                                                         |
| `periodicity`                          | Periodicity                | Chu kỳ                   | Select (Monthly, Quarterly, Half-Yearly, Yearly) | Yearly                                        | có                 | luôn                            | tuỳ chọn trình bày "Mỗi cột là"                                                                                                    |
| `accumulated_values`                   | Accumulated Values         | Cộng dồn từ đầu năm      | Check                                            | 1 ở bảng cân đối, 0 ở lãi lỗ, bảng lưu chuyển | không              | luôn                            | chip bật tắt                                                                                                                       |
| `cost_center`                          | Cost Center                | Bộ phận                  | MultiSelectList                                  | trống (mọi bộ phận)                           | không              | luôn                            | điều kiện (popover **Lọc**), chọn nhóm gồm cả con (`get_cost_centers_with_children`, dòng 857)                                     |
| `project`                              | Project                    | Dự án                    | MultiSelectList                                  | trống                                         | không              | luôn                            | điều kiện                                                                                                                          |
| `group_by_dimension`                   | Group by Dimension         | Nhóm theo chiều kế toán  | Select (các chiều đang bật)                      | trống                                         | không              | `!report_template`              | tuỳ chọn trình bày "Chia cột theo chiều"                                                                                           |
| (chiều kế toán)                        | từng chiều                 | từng chiều               | MultiSelectList                                  | trống                                         | không              | luôn                            | điều kiện, mỗi chiều bật một chip điều kiện (B11, [gd2-so-ky-chieu.md](gd2-so-ky-chieu.md) mục 2.6: `dimension1` đến `dimension5`) |
| `finance_book`                         | Finance Book               | Sổ tài chính             | Link                                             | trống                                         | không              | luôn                            | **GĐ3**: ẩn ở GĐ2 (cột `finance_book` đã có, bảng đích chưa có)                                                                    |
| `include_default_book_entries`         | Include Default FB Entries | Gồm bút toán sổ mặc định | Check                                            | 1                                             | không              | luôn                            | **GĐ3**, ẩn                                                                                                                        |
| `presentation_currency`                | Currency                   | Tiền tệ trình bày        | Select                                           | tiền công ty                                  | không              | `!report_template`              | **GĐ3** (B17 ngoại tệ), ẩn ở GĐ2; lọc `ignore_reporting_currency` luôn bật                                                         |
| `show_zero_values`                     | Show zero values           | Hiện dòng bằng 0         | Check                                            | 0                                             | không              | `!report_template`              | chip bật tắt (khi chạy khuôn thì mỗi dòng khuôn có `hide_when_empty` riêng)                                                        |
| `report_template`                      | Report Template            | Khuôn báo cáo            | Link                                             | trống                                         | không              | luôn                            | tham số: chọn khuôn thì **giao cho engine** (mục 5)                                                                                |
| `show_account_details`                 | Account Detail Level       | Mức chi tiết tài khoản   | Select (Summary, Account Breakdown)              | Summary                                       | không              | `report_template`               | tuỳ chọn trình bày                                                                                                                 |
| `selected_view`                        | Select View                | Chế độ xem               | Select (Report, Growth; Margin ở lãi lỗ)         | Report                                        | không              | luôn                            | ô phân đoạn "Số                                                                                                                    | Tăng trưởng | Biên" |
| `ignore_account_closing_balance`       | (Accounts Settings)        | Bỏ qua số dư đóng sổ     | cài đặt hệ thống                                 | 0                                             | không              |                                 | **không phải bộ lọc**: cài đặt ở [gd2-so-ky-chieu.md](gd2-so-ky-chieu.md) mục 8.1; báo cáo đọc, không cho đổi tại màn              |

Sổ tài chính, tiền tệ trình bày và các dòng "GĐ3" chưa có bảng đích nên **không có trong bộ lọc của erp2 ở GĐ2**; API chấp nhận nhưng bỏ qua tham số và trả cờ `unsupported` để màn nói rõ.

### 1.3 Số dư lấy từ đâu (`set_gl_entries_by_account`, dòng 621 đến 692)

Luật chọn nguồn khi tính **số dư đến ngày** của tài khoản bảng cân đối (đúng với mọi báo cáo kiểu cây tài khoản):

1. Nếu cài đặt `ignore_account_closing_balance` tắt và người xem không bị hạn chế quyền theo dòng sổ cái (`has_gl_entry_restrictions`): tìm **Phiếu kết chuyển đã duyệt gần nhất** có `period_end_date < ngày bắt đầu báo cáo`.
   Có thì đọc `account_closing_balance` của phiếu đó (số luỹ kế đến `closing_date`), rồi cộng **sổ cái từ ngày sau phiếu** (`add_days(period_end_date, 1)`) đến cuối kỳ, và **bỏ cờ bút toán đầu kỳ** của sổ cái (đã nằm trong số luỹ kế).
2. Không có phiếu kết chuyển, hoặc cài đặt bật, hoặc người xem bị hạn chế quyền: đọc thẳng `gl_entries` từ ngày bắt đầu (bảng cân đối: từ đầu thời gian) đến cuối kỳ.
3. Báo cáo **lãi lỗ** luôn tính từ đầu năm tài chính (hoặc từ ngày bắt đầu) và **bỏ dòng sổ cái của phiếu kết chuyển** (`is_period_closing_voucher_entry = 0`, `apply_additional_conditions`, dòng 802 đến 810), nên lãi lỗ năm đã kết chuyển vẫn hiện đúng.
4. Mọi truy vấn bỏ dòng đã huỷ (`is_cancelled = 0`); dòng đảo của chứng từ huỷ khi sổ bất biến bật vẫn tính (đó là cách số huỷ có hiệu lực theo ngày huỷ).

**Erp2:** nguồn thứ nhất là bảng `account_closing_balance` do B10 làm ([gd2-so-ky-chieu.md](gd2-so-ky-chieu.md) mục 1.6); **trước khi B10 xong, mọi báo cáo ở file này đọc thẳng sổ cái** (nhánh 2) và đúng, chỉ chậm hơn khi sổ lớn. Mã đọc nguồn phải tách thành một hàm duy nhất
`readBalances({account, dateRange, ignoreClosing})` để chuyển nhánh khi B10 xong mà không sửa báo cáo.

### 1.4 Cây tài khoản, dấu và dòng tổng (`get_data`, `prepare_data`, `add_total_row`)

- Báo cáo đọc cây `account` theo `lft`, `rgt` (cây tài khoản đã có ở GĐ1). `calculate_values` cộng số dư lá; `accumulate_values_into_parents` cộng lên nhóm cha (dòng 444 đến 456).
- **Dấu theo gốc tài khoản** (`balance_must_be`, `prepare_data`, dòng 458 đến 502): gốc **Asset và Expense** là Nợ: số dương khi `debit - credit > 0`. Gốc **Liability, Equity, Income** là Có: nhân **−1** để dư Có ra số dương. Tài khoản Asset có dư Có hiện số âm.
  Tài khoản **hao mòn** (loại `Accumulated Depreciation`, gốc Asset) vì thế hiện số âm trong bảng cân đối, đúng kiểu TT99 "ghi trong ngoặc".
- **Dòng tổng** (`add_total_row`, dòng 527): "Tổng Tài sản (Ghi nợ)", "Tổng Nợ phải trả (Có)", "Tổng Vốn chủ sở hữu (Có)", "Tổng Thu nhập (Có)", "Tổng Chi phí (Ghi nợ)" lấy tổng các tài khoản gốc.
- **Ẩn dòng 0** (`filter_out_zero_value_rows`, dòng 504): mỗi tài khoản có cờ `has_value` (có số khác 0 ở bất kỳ kỳ nào); nhóm cha còn nếu một con còn; `show_zero_values` bật thì giữ hết.
- **Lệch có ghi:** erp2 làm tròn theo `precision` tiền tệ công ty ở bước cuối, không làm tròn từng dòng (ERPNext `flt(..., precision)` từng dòng) để tổng nhóm không lệch một đồng; kiểm bằng ví dụ ở mục 2.7 (tổng lẻ 0,20).

### 1.5 Nối sang sổ cái (drill-down chung)

Bấm một số ở dòng tài khoản mở **Sổ cái chi tiết** (GĐ1) với `accounts=[tài khoản]`, `from` và `to` của kỳ (cột đầu kỳ: từ ngày đầu năm; ERPNext `open_general_ledger` ở `financial_statements.js`). Bấm số ở nhóm cha mở Sổ cái với nhóm (đã gồm cả con).
Các bộ lọc bộ phận, dự án, chiều đi theo sang sổ cái. Dòng "Lãi lỗ tạm tính" không có drill-down; dòng tổng không có.

### 1.6 Quyền và giới hạn chung

- Mọi route có `auth.required()`, `authz.middleware()` và **tự kiểm** mục cài đặt `accounting.reports` (action `view`), 403 `ACCOUNTING_REPORTS_FORBIDDEN`, như báo cáo GĐ1 ([accounting.md](../../../.agents/rules/accounting.md), mục "Báo cáo kế toán").
- **Quyền xem theo từng báo cáo (mới):** trong mục `accounting.reports` thêm các action, người dùng cần `view` **và** action của nhóm báo cáo: `viewFinancial` (R1 R2 R3 R4 R13 R14 R15 R16), `viewStatutory` (R5 R6 R7 R8, báo cáo nộp cho nhà nước nên tách), `viewAudit` (R9 R10).
  Không cấp cho ai mặc định, không đổi vai "Thành viên" (luật gán vai ở AGENTS.md). Test kiểm: có `view` mà thiếu action nhóm thì 403 `ACCOUNTING_REPORTS_FORBIDDEN` với `metadata.action`.
- Trần: số dòng sổ cái đọc cho một lần chạy tối đa `FINANCIAL_STATEMENT_GL_ROWS_MAX = 2.000.000` (đo ở mục 10 để chỉnh); vượt thì 413 `ACCOUNTING_REPORT_TOO_LARGE` kèm `{rows, max}` và gợi ý thu hẹp kỳ hoặc **chạy nền** (mục 1.7). Không báo cáo nào dùng "Tải thêm".
- Xuất Excel: dùng `POST /api/accounting/reports/export` của GĐ1 (loại task `@report`), thêm `report` tên mới; chạy nền, không trần.

### 1.7 Hiệu năng chung theo [architecture.md](../../../.agents/rules/architecture.md)

- **Số câu truy vấn cố định** theo số kỳ, không theo số dòng (mục 4 "No N+1"): một câu `GROUP BY account` mỗi kỳ (hoặc một câu `GROUP BY account, kỳ` bằng `CASE WHEN`), cây cộng trong bộ nhớ như `trialBalance` của GĐ1.
- **Chỉ mục:** dùng lại `gle_report_account_order`, `gle_report_opening` của migration `202611281700_accounting_reports_indexes`; B16 thêm `gle_report_account_cc (account, cost_center, posting_date)` có điều kiện `is_cancelled = false` cho báo cáo lọc bộ phận,
  và `account_closing_balance (company, closing_date, account)` (B10 tạo). Không thêm chỉ mục nào mà `EXPLAIN` không cần: đo bằng `tests/server/accounting-reports-performance.test.ts` (thêm ca R1, R2, R5, R6).
- **Giới hạn kỳ:** tối đa 12 cột (mục 1.1); khoảng ngày tối đa **5 năm tài chính** mỗi lần chạy.
- **Chạy nền khi dữ liệu lớn:** nếu ước lượng `COUNT(*)` dòng sổ cái của kỳ (đọc `LIMIT 2.000.001` chỉ mục) vượt `FINANCIAL_STATEMENT_GL_ROWS_MAX` hoặc báo cáo có từ 6 cột kỳ trở lên cộng chiều, màn gọi `POST .../runs` (202, `Idempotency-Key`), việc chạy ở `server/excel`-kiểu task `@report`
  trên `@nocobase/jobs` (Redis ở sản xuất), kết quả lưu vào **tệp kết quả** có hạn dùng 24 giờ (cùng chỗ với tệp Excel) và màn hiện thanh tiến độ như lịch sử Excel. Dưới ngưỡng thì chạy trực tiếp, p95 mục tiêu 300 ms (R1) khi sổ 100.000 dòng.
- **Đa tiến trình:** không có bộ nhớ đệm trong tiến trình; kết quả chạy nền ở bảng task và tệp, không ở bộ nhớ.

## 2. R1: Balance Sheet (Bảng cân đối kế toán, theo cây tài khoản)

ERPNext: `balance_sheet/balance_sheet.{py,js,json}`; khi chọn `report_template` thì giao cho engine (mục 5). Đây là báo cáo **chuẩn theo cây tài khoản của công ty**, không theo mã số TT99; mẫu TT99 là R5 (mục 6).

### 2.1 Bộ lọc

Dùng bảng ở mục 1.2, thêm hai chỗ riêng của bảng cân đối:

| fieldname            | Label ERPNext      | Nhãn Việt           | Kiểu  | Mặc định | Bắt buộc | Điều kiện hiện     | Chỗ trong khung                   |
| -------------------- | ------------------ | ------------------- | ----- | -------- | -------- | ------------------ | --------------------------------- |
| `accumulated_values` | Accumulated Values | Cộng dồn từ đầu năm | Check | **1**    | không    | luôn               | chip bật tắt "Cộng dồn" (bật sẵn) |
| `show_zero_values`   | Show zero values   | Hiện dòng bằng 0    | Check | 0        | không    | `!report_template` | chip bật tắt                      |

Tham số ở hàng tham số: **kỳ** (mặc định năm tài chính hiện tại, chu kỳ Yearly); điều kiện: Bộ phận, Dự án, các chiều; tuỳ chọn trình bày: "Mỗi cột là" (Tháng, Quý, Nửa năm, Năm), "Chi tiết tài khoản" (Tóm tắt, Từng tài khoản), chế độ xem (Số, Tăng trưởng).
Bảng cân đối **không có** chip "Đã huỷ" hay "Đầu kỳ" (luôn bỏ dòng huỷ và luôn gồm bút toán đầu kỳ).

### 2.2 Cột

Cột đầu: `account` (Tài khoản: số hiệu đậm rồi tên, thụt theo cây; bấm mở Sổ cái). Sau đó mỗi kỳ một cột tiền (`key` của kỳ, nhãn `label`), và nếu không cộng dồn và nhiều kỳ thì thêm cột `total` (Tổng).
Chế độ Tăng trưởng thay số bằng % thay đổi so với kỳ trước (`compute_growth_view_data`, dòng 968 đến 999, làm tròn 2 chữ số), kỳ đầu để trống, chia cho 0 để trống. Ở 390 (dưới 768px) mỗi dòng tài khoản thành thẻ: tên tài khoản trên, số của kỳ cuối đậm dưới, các kỳ trước xếp hàng nhỏ.

### 2.3 Truy vấn và công thức

1. Lập danh sách kỳ (mục 1.1). Mốc `period_start_date` = ngày bắt đầu của **kỳ đầu** (`filters.period_start_date = period_list[0].year_start_date`, `balance_sheet.py:41`).
2. Ba lần `get_data` cho ba gốc: **Asset (Nợ), Liability (Có), Equity (Có)**, với `only_current_fiscal_year = False` (số dư cộng từ **đầu thời gian**, không đặt lại theo năm).
3. Số dư đến cuối mỗi kỳ: mục 1.3 (số dư đóng sổ cộng sổ cái sau phiếu kết chuyển cuối, hoặc sổ cái thẳng). Báo cáo **không** bỏ dòng kết chuyển; đó là cách số lãi lỗ năm trước nằm vào `421` sau khi kết chuyển.
4. **Dòng "Lãi lỗ tạm tính (Có)"** (`get_provisional_profit_loss`, dòng 120 đến 163): với mỗi kỳ
   `lãi_lỗ_tạm_tính = tổng_tài_sản − (tổng_nợ_phải_trả + tổng_vốn_chủ_sở_hữu)`; dòng "Tổng (Có)" = lãi lỗ tạm tính + (nợ + vốn). Chỉ hiện khi có kỳ nào khác 0. Dòng có cờ cảnh báo khi âm (`warn_if_negative`: số lỗ tô màu cảnh báo, không đổi dấu).
5. **Dòng "Lãi lỗ các năm chưa kết chuyển (Có)"** (`get_unclosed_profit_loss`, `check_opening_balance`): lấy `opening_balance` của ba dòng tổng = `tài_sản_đầu_kỳ − nợ_đầu_kỳ − vốn_đầu_kỳ`. Khác 0 (làm tròn 2 chữ số) nghĩa là **năm trước chưa kết chuyển**: báo cáo hiện thông điệp
   "Năm tài chính trước chưa kết chuyển" và, khi `accumulated_values` bật, thêm dòng nói trên bằng số đó, trừ số đó khỏi lãi lỗ tạm tính (để lãi lỗ tạm tính chỉ là lãi lỗ của kỳ hiện tại).
6. Ví dụ thông điệp: `message` đi kèm câu trả lời, màn hiện thành thanh cảnh báo trên bảng, không thay trang.
7. `report_summary` (bốn ô số, `get_report_summary`): Tổng tài sản, Tổng nợ phải trả, Tổng vốn chủ sở hữu, Lãi lỗ tạm tính của các kỳ (kỳ cuối nếu cộng dồn). Biểu đồ ba cột (tài sản, nợ, vốn) theo kỳ: dùng lại thành phần biểu đồ của app, không vẽ riêng.

**Dải số** của khung ("Bảng cân đối đã có dòng tổng", [accounting-ui.md](../accounting-ui.md)): bốn ô trên, nằm trong thẻ một hàng.

### 2.4 Nhóm, cây, dòng tổng

Cây ba gốc theo thứ tự `lft`. Trong TT99 erp2 (chart 5 gốc: Tài sản, Nợ phải trả, Vốn chủ sở hữu, Doanh thu và thu nhập khác, Chi phí) **chỉ ba gốc đầu** vào bảng cân đối;
`911` nằm dưới Vốn chủ sở hữu nên **hiện** trong bảng (số dư 0 khi đã kết chuyển, bị ẩn bởi luật ẩn dòng 0). Nhóm cha cộng con; có nút "Mở hết" "Gập hết" ở thanh công cụ của bảng; **không phân trang** (cây vài trăm dòng, như Bảng cân đối số phát sinh).

### 2.5 Drill-down

Mục 1.5. Dòng "Lãi lỗ tạm tính": bấm mở **R2 Lãi lỗ** cùng kỳ và cùng điều kiện (đó là chỗ số này đến từ). Dòng "Lãi lỗ các năm chưa kết chuyển": bấm mở R2 với kỳ các năm trước.

### 2.6 Hiệu năng, quyền

Mục 1.6 và 1.7. Riêng R1: số dư từ đầu thời gian là điểm dễ chậm. Trước B10, đọc `SELECT account, SUM(debit), SUM(credit) FROM gl_entries WHERE posting_date <= :to AND is_cancelled = false GROUP BY account` một lần cho **mọi** kỳ bằng `CASE` theo cột kỳ (một lượt quét, chỉ mục `gle_report_account_order`);
sau B10 đọc `account_closing_balance` rồi cộng phát sinh sau ngày đóng sổ. Quyền `viewFinancial`.

### 2.7 Ví dụ số (chạy thật trên ERPNext, năm 2026)

`Balance Sheet`, công ty "Công ty Cổ phần Cà phê Mộc Lam", `filter_based_on = Fiscal Year`, năm 2026, `Yearly`, `accumulated_values = 1`. Chỉ có bút toán 2026 (năm 2025 bảng cân đối rỗng, **chưa có Phiếu kết chuyển** nên đọc sổ cái thẳng):

| Dòng                           |                                                                          `dec_2026` |
| ------------------------------ | ----------------------------------------------------------------------------------: |
| Tài sản (gốc)                  |                                                                   40.574.856.114,08 |
| 111 Tiền mặt                   |                                                                      786.448.160,00 |
| 112 Tiền gửi không kỳ hạn      |                                                                   15.508.805.000,20 |
| 131 Phải thu của khách hàng    |                                                                    8.584.442.166,40 |
| 133 Thuế GTGT được khấu trừ    |                                                                       21.496.000,00 |
| 151 Hàng mua đang đi đường     |                                                                      153.410.474,20 |
| 152 Nguyên liệu, vật liệu      |                                                                    7.090.947.679,63 |
| 154 Chi phí SXKD dở dang       |                                                                    1.080.642.561,95 |
| 155 Sản phẩm                   |                                                                    1.026.842.958,62 |
| 156 Hàng hoá                   |                                                                       59.060.000,00 |
| 211 TSCĐ hữu hình              |                                                                   11.854.000.000,00 |
| 213 TSCĐ vô hình               |                                                                      180.000.000,00 |
| 214 Hao mòn TSCĐ               |                   **−5.771.238.886,92** (hao mòn hiện số âm, đúng luật dấu mục 1.4) |
| Nợ phải trả (gốc)              |                                                                    8.198.621.900,00 |
| 331 Phải trả cho người bán     |                                                                    1.376.766.100,00 |
| 333 Thuế và các khoản phải nộp |                                                                      639.854.800,00 |
| 338 Phải trả, phải nộp khác    |                                                                      182.001.000,00 |
| 341 Vay và nợ thuê tài chính   |                                                                    6.000.000.000,00 |
| Vốn chủ sở hữu (gốc)           | 28.721.622.071,60 (411 = 20.000.000.000; 413 = −17.538.651,40; 421 = 8.739.160.723) |
| **Lãi lỗ tạm tính (Có)**       |   **3.654.612.142,48** = 40.574.856.114,08 − (8.198.621.900,00 + 28.721.622.071,60) |
| Tổng (Có)                      |                                                                   40.574.856.114,08 |

Kiểm chéo: lãi lỗ tạm tính **bằng** "Lợi nhuận trong năm" của R2 cùng kỳ (3.654.612.142,48, mục 3.7): hai báo cáo khớp nhau. Số lẻ `0,20` ở 112 (1123 Tiền gửi USD) cho thấy tổng chỉ đúng nếu làm tròn ở cuối (mục 1.4).

---

## 3. R2: Profit and Loss Statement (Báo cáo lãi lỗ, theo cây tài khoản)

ERPNext: `profit_and_loss_statement/profit_and_loss_statement.{py,js,json}`; khi chọn `report_template` thì giao cho engine. Mẫu kết quả hoạt động kinh doanh TT99 là R6 (mục 6).

### 3.1 Bộ lọc

Như mục 1.2, với khác biệt: `accumulated_values` mặc định **0**; **không** có `finance_book` riêng ở GĐ2; thêm chế độ xem **Margin** (biên so với tổng thu nhập): chế độ xem là ô phân đoạn **Số | Tăng trưởng | Biên**.
Hàng tham số: kỳ (mặc định năm tài chính), chu kỳ Yearly. Điều kiện: Bộ phận, Dự án, chiều. Chip: Hiện số 0, Cộng dồn (tắt sẵn). Tuỳ chọn trình bày: Mỗi cột là, Chi tiết tài khoản.

### 3.2 Cột

Như R1. Chế độ **Margin** (`compute_margin_view_data`, dòng 1001 đến 1040): mỗi dòng thành `giá_trị / giá_trị_của_dòng_gốc_cơ_sở × 100` làm tròn 2 chữ số (cơ sở = dòng "Tổng Thu nhập"); chia cho 0 để trống.

### 3.3 Truy vấn và công thức (`profit_and_loss_statement.py`)

1. Lập kỳ; ngày bắt đầu **đầu năm tài chính**.
2. `get_data(company, "Income", "Credit", ..., ignore_closing_entries=True)` và `get_data(company, "Expense", "Debit", ..., ignore_closing_entries=True)`. `ignore_closing_entries=True` bỏ dòng sổ cái của phiếu kết chuyển (mục 1.3 điểm 3).
3. **Lợi nhuận trong năm** (`get_net_profit_loss`, `profit_and_loss_statement.py:153`): mỗi kỳ `thu_nhập − chi_phí`, với `thu_nhập` là dòng tổng Income (dư Có thành dương) và `chi_phí` là dòng tổng Expense (dư Nợ thành dương), mỗi số làm tròn 3 chữ số; nhãn `Profit for the year` (một nhãn cho cả lãi và lỗ; số âm là lỗ và dòng có cờ cảnh báo `warn_if_negative`).
4. Nhiều kỳ: cột `total`: cộng dồn thì lấy kỳ cuối, không cộng dồn thì cộng mọi kỳ.
5. Nhãn lệch: ERPNext hiện hai khối "Thu nhập" rồi "Chi phí" rồi dòng lợi nhuận; erp2 giữ đúng thứ tự đó trên cây TT99 (gốc Doanh thu và thu nhập khác rồi gốc Chi phí).

### 3.4 Nhóm, cây, dòng tổng

Hai khối cây, mỗi khối có dòng tổng ("Tổng Thu nhập (Có)", "Tổng Chi phí (Ghi nợ)") rồi một dòng lợi nhuận hoặc lỗ. Không phân trang.

### 3.5 Drill-down

Mục 1.5. Số ở dòng tài khoản mở Sổ cái với **chip bật "Đầu kỳ" tắt** và tài khoản đó; vì báo cáo bỏ dòng kết chuyển còn sổ cái không bỏ, **drill-down thêm tham số `excludeClosing=true`** để số ở sổ cái khớp số ở báo cáo (GĐ1 `generalLedger` chưa có tham số này: ghi ở "Ảnh hưởng tới phần GĐ1").

### 3.6 Hiệu năng, quyền

Mục 1.6 và 1.7; một câu `GROUP BY account` cho mỗi kỳ trên chỉ mục `gle_report_account_order`; kỳ không dài hơn một năm nên hiếm khi cần chạy nền. Quyền `viewFinancial`.

### 3.7 Ví dụ số (ERPNext, năm 2026, `accumulated_values = 0`)

| Dòng                                       |                                                                     `dec_2026` |
| ------------------------------------------ | -----------------------------------------------------------------------------: |
| Doanh thu và thu nhập (gốc)                |                                                              10.855.989.799,00 |
| 511 Doanh thu bán hàng và cung cấp dịch vụ | 10.837.262.072,00 (5111 = 12.768.000; 5112 = 10.822.178.072; 5113 = 2.316.000) |
| 515 Doanh thu hoạt động tài chính          |                                                                  18.727.727,00 |
| Chi phí (gốc)                              |                                                               7.201.377.656,52 |
| 622 Chi phí nhân công trực tiếp            |                                                                 −73.569.900,00 |
| 627 Chi phí sản xuất chung                 |                                                                  55.829.666,66 |
| 632 Giá vốn hàng bán                       |                                                               6.126.541.167,60 |
| 641 Chi phí bán hàng                       |                                                                 767.673.722,26 |
| 642 Chi phí quản lý doanh nghiệp           |                                                                 324.903.000,00 |
| **Lợi nhuận trong năm**                    |                    **3.654.612.142,48** = 10.855.989.799,00 − 7.201.377.656,52 |

Dòng 622 âm (−73.569.900) và 627 còn số dư là chi phí sản xuất **chưa kết chuyển sang 154**; chúng vào lãi lỗ chuẩn của R2 nhưng **không** vào B02 TT99 (mục 6.3, ví dụ 6.3.1). Hiệu 17.740.233,34 giữa 3.654.612.142,48 và B02 (3.636.871.909,14) chính là số chi phí sản xuất chưa kết chuyển.

---

## 4. R3: Cash Flow (Lưu chuyển tiền tệ, theo `account_type`)

ERPNext: `cash_flow/cash_flow.{py,js,json}`. Với khuôn thì giao cho engine; mẫu TT99 là R7 (mục 6.4).

### 4.1 Bộ lọc

Như mục 1.2 (không có `finance_book` ở GĐ2), `accumulated_values` mặc định **1**, và hai bộ lọc riêng:

| fieldname                          | Label ERPNext                    | Nhãn Việt                   | Kiểu  | Mặc định | Bắt buộc | Điều kiện hiện        | Chỗ trong khung |
| ---------------------------------- | -------------------------------- | --------------------------- | ----- | -------- | -------- | --------------------- | --------------- |
| `show_opening_and_closing_balance` | Show Opening and Closing Balance | Hiện tiền đầu kỳ và cuối kỳ | Check | 0        | không    | `!group_by_dimension` | chip bật tắt    |
| `include_default_book_entries`     | Include Default FB Entries       | Gồm bút toán sổ mặc định    | Check | 1        | không    | luôn                  | GĐ3, ẩn         |

### 4.2 Truy vấn: cấu hình ở đâu

ERPNext **không có doctype ánh xạ**: ba phần cố định trong mã `get_cash_flow_accounts()` (`cash_flow.py:177 đến 209`), mỗi phần liệt kê các **loại tài khoản (`account_type`)**:

| Phần                                    | Dòng                                                | `account_type` đọc                                                                                                                                                                                                                   |
| --------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Lưu chuyển tiền từ hoạt động kinh doanh | Khấu hao                                            | `Depreciation` (tài khoản chi phí khấu hao như 6274, 6414, 6424; cộng lại khoản không bằng tiền)                                                                                                                                     |
|                                         | Thay đổi ròng trong phải thu                        | `Receivable`                                                                                                                                                                                                                         |
|                                         | Thay đổi ròng trong phải trả                        | `Payable`                                                                                                                                                                                                                            |
|                                         | Thay đổi ròng trong hàng tồn kho                    | `Stock`                                                                                                                                                                                                                              |
|                                         | Thay đổi ròng trong các tài khoản bảng cân đối khác | mọi tài khoản **bảng cân đối** không thuộc loại trên, không phải `Cash`, `Bank`, không phải tài khoản của dòng đầu tư và tài trợ (`OTHER_BALANCE_SHEET_ACCOUNTS`, `get_row_account_condition`, dòng 227 đến 238) cộng `Depreciation` |
| Lưu chuyển tiền từ hoạt động đầu tư     | Thay đổi ròng trong tài sản cố định                 | `Fixed Asset`                                                                                                                                                                                                                        |
| Lưu chuyển tiền từ hoạt động tài trợ    | Thay đổi ròng trong vốn chủ sở hữu                  | `Equity`                                                                                                                                                                                                                             |

Công thức: mỗi dòng = **phát sinh trong kỳ** của các tài khoản loại đó (`get_account_type_based_gl_data`, dòng 288 đến 318): `SUM(credit) − SUM(debit)` của dòng sổ cái trong kỳ (nên tài sản tăng ra số âm, nghĩa là tiền ra, nợ tăng ra số dương), **bỏ** dòng của chứng từ Phiếu kết chuyển và **bỏ bút toán đầu kỳ** (`is_opening != "Yes"`, trừ khi cài đặt `ignore_is_opening_check_for_reporting` bật); riêng loại `Depreciation` nhân −1 (chi phí khấu hao Nợ thành số cộng lại). Dòng đầu tiên của phần kinh doanh là "Lợi nhuận trong năm" (R2 cùng kỳ) làm điểm xuất phát của phần kinh doanh. "Tiền ròng" mỗi phần = tổng dòng của phần. **"Thay đổi ròng trong Tiền" = tổng ba phần** và có dòng tổng. Quy ước tự kiểm của ERPNext: các dòng "Thay đổi ròng trong các tài khoản bảng cân đối khác" được định nghĩa **là mọi tài khoản bảng cân đối còn lại** để tổng bằng đúng phát sinh của Tiền và Ngân hàng.
`show_opening_and_closing_balance` thêm hai dòng: "Opening" = số dư đầu kỳ của tài khoản loại `Cash` và `Bank` (`get_opening_balance`, dòng 455 đến 484) và "Closing (Opening + Total)".

### 4.3 Cấu hình của erp2

Mã tài khoản TT99 đã có `account_type` trên chart `vn_tt99_2025.json` (`Cash` ở 111, `Bank` ở 112, `Receivable` ở 131, `Payable` ở 331, `Stock` ở 151 đến 158, `Depreciation` ở 6234, 6274, 6414, 6424, `Fixed Asset` ở 211 đến 213, 217, 215121, `Equity` ở 411x).
**Chỗ thiếu của chart**: tài khoản `113` Tiền đang chuyển **không có loại `Cash`**, nên R3 không tính nó là tiền; B16 gắn loại `Cash` cho `113` ở `vn_tt99_2025.json` qua migration (không sửa tệp của migration cũ) và ghi ở "Ảnh hưởng tới phần GĐ1". Các khoản tương đương tiền (1281 ngắn hạn) ngoài R3; R7 có.

### 4.4 Cột, nhóm, drill-down, hiệu năng, quyền

Cột: `section` (nhãn dòng), mỗi kỳ một cột tiền, `total`. Dòng tiêu đề phần, dòng con thụt lề, dòng "Tiền ròng từ ...". Bấm vào số của một dòng mở **R1 cùng kỳ** lọc các tài khoản của dòng đó (không có Sổ cái ở dòng nhóm vì một dòng gồm nhiều tài khoản); nếu một dòng chỉ có một tài khoản thì mở Sổ cái.
Không phân trang. Hiệu năng: bốn câu `GROUP BY account` (một cho từng nhóm loại) trên kỳ; quyền `viewFinancial`.

### 4.5 Ví dụ số (ERPNext, năm 2026, `show_opening_and_closing_balance = 1`)

| Dòng                                                |            `dec_2026` |
| --------------------------------------------------- | --------------------: |
| Lợi nhuận trong năm                                 |      3.654.612.142,48 |
| Khấu hao                                            |         31.883.888,91 |
| Thay đổi ròng trong phải thu                        |       −980.844.787,40 |
| Thay đổi ròng trong phải trả                        |       −244.558.900,00 |
| Thay đổi ròng trong hàng tồn kho                    |        −19.627.832,40 |
| Thay đổi ròng trong các tài khoản bảng cân đối khác |        841.938.648,61 |
| **Tiền ròng từ hoạt động**                          |  **3.283.403.160,20** |
| Tiền ròng từ đầu tư                                 |                     0 |
| Tiền ròng từ tài trợ                                |                     0 |
| **Thay đổi ròng trong Tiền**                        |      3.283.403.160,20 |
| Opening                                             |     13.011.850.000,00 |
| **Closing (Opening + Total)**                       | **16.295.253.160,20** |

Kiểm chéo: 16.295.253.160,20 = 786.448.160,00 (111) + 15.508.805.000,20 (112) của R1 (mục 2.7). Tiền ròng từ đầu tư và tài trợ bằng 0 vì dữ liệu mẫu không có bút toán tài sản cố định và vốn **ngoài bút toán đầu kỳ**; số 13.011.850.000 ở dòng Opening là tiền ở bút toán đầu kỳ, mà R3 **không tính là dòng tiền** (bỏ `is_opening = Yes`).
R3 chuẩn của ERPNext không phân loại vay (341) vào tài trợ nên 6.000.000.000 vay (nếu phát sinh trong kỳ) nằm trong "các tài khoản bảng cân đối khác"; **đó chính là chỗ R7 TT99 phải làm tốt hơn** (mục 6.4: ms33).
---

## 5. R4: Khuôn báo cáo và engine (Custom Financial Statement)

ERPNext: `custom_financial_statement/custom_financial_statement.{py,js,json}` chỉ là vỏ: gọi `FinancialReportEngine().execute(filters)` (`financial_report_engine.py:213`). Ba báo cáo chuẩn R1 R2 R3 cũng gọi engine khi chọn `report_template`.
Bảng trường của khuôn và dòng khuôn, luật kiểm, các bước của engine đã viết ở [gd2-nhac-no-lap-lai-bao-cao.md](gd2-nhac-no-lap-lai-bao-cao.md) mục 6.1 đến 6.4; mục này nói **cách chạy một khuôn từ màn, drill-down, lưu và chạy lại**, và **những thứ engine của erp2 có thêm** để dựng được B01 B02 B03.

### 5.1 Bộ lọc

| fieldname                                                                                       | Label ERPNext        | Nhãn Việt              | Kiểu                                                    | Mặc định                                                     | Bắt buộc | Điều kiện hiện           | Chỗ trong khung                                                                                |
| ----------------------------------------------------------------------------------------------- | -------------------- | ---------------------- | ------------------------------------------------------- | ------------------------------------------------------------ | -------- | ------------------------ | ---------------------------------------------------------------------------------------------- |
| `report_template`                                                                               | Report Template      | Khuôn báo cáo          | Link `financial_report_template` (khuôn chưa tắt)       | trống ở R1 R2 R3; **bắt buộc ở R4**                          | có (R4)  | luôn                     | hàng tham số, **hộp chọn đầu tiên** (tên khuôn ở đầu trang; R5 R6 R7 là R4 với khuôn khoá sẵn) |
| `filter_based_on`, `from_fiscal_year`, `to_fiscal_year`, `period_start_date`, `period_end_date` | như mục 1.2          |                        |                                                         |                                                              |          |                          | ô kỳ                                                                                           |
| `periodicity`                                                                                   | Periodicity          | Chu kỳ                 | Select                                                  | Yearly                                                       | có       |                          | "Mỗi cột là"                                                                                   |
| `accumulated_values`                                                                            | Accumulated Values   | Cộng dồn               | Check                                                   | 0                                                            | không    |                          | chip                                                                                           |
| `show_account_details`                                                                          | Account Detail Level | Mức chi tiết tài khoản | Select (Summary, Account Breakdown)                     | Summary                                                      | không    | `report_template`        | tuỳ chọn trình bày                                                                             |
| `selected_view`                                                                                 | Select View          | Chế độ xem             | Select (Report, Growth)                                 | Report                                                       | không    |                          | ô phân đoạn                                                                                    |
| `cost_center`, `project`, chiều                                                                 | như mục 1.2          |                        |                                                         |                                                              |          |                          | điều kiện                                                                                      |
| `ignore_account_closing_balance`                                                                | (cài đặt)            |                        |                                                         |                                                              |          |                          | không phải bộ lọc                                                                              |
| `compare_with`                                                                                  | **(erp2 có thêm)**   | So sánh với            | Select (Số đầu năm, Cùng kỳ năm trước, Kỳ trước, Không) | theo khuôn: B01 "Số đầu năm", B02 và B03 "Cùng kỳ năm trước" | không    | khuôn đặt `columnLayout` | tuỳ chọn trình bày                                                                             |

`compare_with` là chỗ **lệch có ghi**: ERPNext so sánh bằng cách chọn nhiều kỳ (`from_fiscal_year`, `to_fiscal_year` khác nhau, hoặc `periodicity` ngắn hơn); mẫu TT99 có cột **"Số cuối năm, Số đầu năm"** (B01) và **"Năm nay, Năm trước"** (B02, B03) cố định.
Hai kiểu này đặt vào **khuôn** (`columnLayout`: `asAt` cho B01, `period` cho B02 và B03); tuỳ chọn trên màn cho đổi cột thứ hai giữa "Số đầu năm" và "Cùng kỳ năm trước" (B01), hay "Cùng kỳ năm trước" và "Không" (B02, B03).
Bảng trường `financial_report_template` thêm một cột `column_layout` (Select `period` hoặc `asAt`, mặc định `period`) và cột `compare_default`; ghi ở "Ảnh hưởng tới phần GĐ1" (cột của bảng GĐ2 mới, không đụng bảng GĐ1).

### 5.2 Cột

Cột đầu: `account` hoặc `display_name` (mã số và tên chỉ tiêu: mã số ở cột riêng "Mã số", đúng mẫu TT99 có cột "Mã số", "Thuyết minh"). Sau đó mỗi kỳ (hoặc ngày chốt) một cột tiền, cột `total` nếu nhiều kỳ không cộng dồn.
Cột "Thuyết minh" của TT99 để trống ở GĐ2 (**Bản thuyết minh B09 Không làm**, mục 6.1). Kiểu giá trị theo `fieldtype` của dòng (tiền, số, phần trăm). Dòng ẩn (`hidden_calculation`) và dòng `hide_when_empty` theo mục 6.4 bước 5 của tài liệu khuôn.

### 5.3 Truy vấn: engine đọc gì

Theo [gd2-nhac-no-lap-lai-bao-cao.md](gd2-nhac-no-lap-lai-bao-cao.md) mục 6.4. Chỗ cần nói rõ về **nguồn số**:

- Dòng **Account Data**: `Opening Balance` và `Closing Balance` đọc theo mục 1.3 (số dư đóng sổ của phiếu gần nhất cộng sổ cái sau đó; hoặc sổ cái thẳng khi `ignore_account_closing_balance` bật, khi chưa có phiếu kết chuyển, hoặc người xem bị hạn chế quyền theo dòng);
  `Period Movement (Debits - Credits)` luôn đọc **sổ cái** của kỳ (không đọc số dư đóng sổ vì cần phát sinh, `_get_gl_movements`, `:654`) và **bỏ dòng của phiếu kết chuyển** trừ tài khoản `closing_account_head`.
- Bộ lọc tài khoản lấy **tài khoản lá thoả bộ lọc và mọi con cháu** của tài khoản nhóm khớp (`get_filtered_accounts`, `:478`). Lọc theo `account_category` cho **tài khoản con kế thừa nhóm cha** khi con chưa có `account_category` (mục 6.6): kế thừa là việc của mã đọc cây, không ghi vào con.
- Một lượt truy vấn cho **mọi** dòng Account Data của khuôn (`collect_all_data`, `:389`): số câu không tăng theo số dòng khuôn (B01 có khoảng 150 dòng nhưng chỉ vài câu).

### 5.4 Nguồn tuỳ biến (thay cho Custom API): `Custom Source`

ERPNext cho dòng gọi **hàm Python đã whitelisted** (`Custom API`). Erp2 **không** cho gọi hàm tuỳ ý. Thay bằng **sổ đăng ký nguồn tuỳ biến** (quyết định của điều phối: "nguồn tuỳ biến của engine"): mỗi nguồn là một hàm TypeScript đăng ký ở `server/providers/` bằng token,
có **tên có tiền tố** (`tt99.partyBalance`), **lược đồ tham số** (`zod`, kiểm khi lưu khuôn và khi chạy), **hàm tính** và **hàm drill-down**. Dòng khuôn có `data_source = Custom Source` (giá trị mới của Select; `Custom API` của ERPNext **đổi tên** thành `Custom Source`, không còn gọi hàm ngoài) và `calculation_formula` là JSON `{"source":"tt99.partyBalance","params":{...}}`.

Hợp đồng của một nguồn:

| Phần               | Nội dung                                                                                                                                                                           |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Đầu vào            | `ctx` (công ty, kỳ, điều kiện bộ phận, dự án, chiều, quyền người xem; **chỉ qua `readBalances` và các hàm đọc sổ có sẵn**, không nhận câu SQL thô), `params` đã kiểm, danh sách kỳ |
| Đầu ra             | với mỗi kỳ: `value` (số tiền, đã đúng dấu theo luật hiển thị) và `details` (tuỳ chọn: danh sách đối tượng, tài khoản, chứng từ cấu thành, tối đa 500 dòng, để drill-down)          |
| Drill-down         | trả một **bộ lọc màn đích** (`{screen:'aging'                                                                                                                                      | 'generalLedger' | 'partyLedger' | 'journalList', filters}`) để bấm vào số thì mở đúng báo cáo GĐ1 |
| Ràng buộc          | thuần đọc; không ghi; chạy trong cùng giao dịch đọc nhất quán; số câu truy vấn không tăng theo số dòng kết quả; quá trần `rows` thì 413                                            |
| Kiểm khi lưu khuôn | tên nguồn có đăng ký; `params` qua lược đồ; vòng phụ thuộc vẫn bị chặn như dòng thường                                                                                             |

Danh sách nguồn dựng sẵn ở B16 (đặc tả từng nguồn ở mục 6.5): `tt99.partyBalance`, `tt99.balanceBySide`, `tt99.plMovement`, `tt99.unclosedProfit`, `tt99.cashDirect`, `tt99.fxRevaluation`, `tt99.accountMovement`, `tt99.disposalGainLoss`, `tt99.profitBeforeTax`.
Plugin hay mã ứng dụng sau này thêm nguồn bằng cùng token; không có đường thêm từ giao diện. Mục "Chỗ chưa chắc" 3 ghi hệ quả với [gd2-nhac-no-lap-lai-bao-cao.md](gd2-nhac-no-lap-lai-bao-cao.md) mục 6.3 và 9.6 (Custom API **Không làm** thành nguồn tuỳ biến).

### 5.5 Cách chạy một khuôn, từ bấm đến kết quả

1. Màn nhận bộ lọc (mục 5.1), gọi `POST /api/accounting/reports/financialStatement` (đọc, không đổi dữ liệu nên là POST chỉ vì bộ lọc dài; có `Idempotency-Key` khi chạy nền).
2. Máy chủ kiểm quyền (`accounting.reports.view` và action theo khuôn: khuôn có `report_type` Balance Sheet, Profit and Loss, Cash Flow đòi `viewFinancial`; khuôn dựng sẵn TT99 đòi `viewStatutory`; khuôn người dùng soạn đòi `viewFinancial`).
3. Kiểm bộ lọc (bước 1 của engine), dựng kỳ, nạp khuôn và dòng, sắp thứ tự phụ thuộc (topo), gom truy vấn, tính dòng, định dạng (bước 2 đến 5 của tài liệu khuôn).
4. Trả `{ data: { columns, rows, message, chart, summary, runId? } }`. `rows` là dòng đã định dạng (cấu trúc phẳng, mỗi dòng có `depth`, `bold`, `italic`, `color`, `hidden`, `drill`). Số dòng của khuôn vài trăm nên **không phân trang** (như cây tài khoản); khuôn quá 1.000 dòng thì phân trang số như khung chung.
5. Màn dựng bảng: dải số lấy từ `summary` do khuôn nêu (B01: Tổng tài sản, Tổng nguồn vốn, chênh lệch; B02: Doanh thu thuần, Lợi nhuận gộp, Lợi nhuận trước thuế, Lợi nhuận sau thuế; B03: Lưu chuyển tiền thuần hoạt động kinh doanh, đầu tư, tài chính, Tiền cuối kỳ).
6. **Dòng kiểm** của khuôn (mục 6.2 đến 6.4): dòng "Chênh lệch" có `hide_when_empty` tô màu cảnh báo khi khác 0 (bảng không cân), kèm lời gợi ý ngắn; không chặn xem báo cáo.

### 5.6 Drill-down

| Bấm vào                                                   | Mở gì                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Số của dòng **Account Data** (một kỳ)                     | **Sổ cái chi tiết** với `accounts` = các tài khoản lá khớp bộ lọc dòng (nhiều tài khoản), `from`, `to` của kỳ (cột đầu kỳ: đầu thời gian đến ngày trước kỳ), bộ phận, dự án, chiều mang theo; ERPNext `open_general_ledger` truyền `child_accounts` y như vậy. Số tài khoản vượt 200 thì chỉ truyền bộ lọc `account_category` và Sổ cái nhận tham số nhóm. Loại `Receivable` mở **Tuổi nợ phải thu**, `Payable` mở **Tuổi nợ phải trả** (đúng ERPNext `open_general_ledger`) |
| Số của dòng **Calculated Amount**                         | hộp "Cách tính" (popover rộng 24rem): công thức, từng thành phần là một liên kết cuộn tới dòng thành phần trong bảng; chia cho 0 thì hiện tên dòng và cách sửa                                                                                                                                                                                                                                                                                                               |
| Số của dòng **Custom Source**                             | màn đích của nguồn (mục 5.4): `tt99.partyBalance` mở Tuổi nợ đã lọc theo nhóm, bên (Nợ hoặc Có) và hạn                                                                                                                                                                                                                                                                                                                                                                       |
| Tên dòng                                                  | chuyển hộp "Dòng khuôn" (xem, không sửa) cho người có `accounting.settings`; người khác không thấy liên kết                                                                                                                                                                                                                                                                                                                                                                  |
| Số ở dòng **Account Breakdown** (chi tiết theo tài khoản) | Sổ cái của tài khoản đó                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

### 5.7 Lưu và chạy lại

Hai nhu cầu khác nhau, hai cơ chế (ERPNext cũng tách: bộ lọc đã lưu và **Prepared Report**):

1. **Bộ lọc đã lưu** (nút "Bộ lọc đã lưu" ở hàng tham số, theo [accounting-ui.md](../accounting-ui.md) "Mô hình lọc chung"): lưu theo (người dùng, báo cáo): khuôn, kiểu kỳ **tương đối** ("Năm tài chính hiện tại", "Quý trước", "Từ đầu năm đến nay") hay kỳ cố định, chu kỳ, cờ, điều kiện. Lưu bằng cơ chế bộ lọc đã lưu chung của khung báo cáo (accounting-ui.md, "Mô hình lọc chung"; B16 dùng lại, không thêm bảng riêng cho báo cáo tài chính); tên duy nhất theo người dùng.
2. **Lần chạy đã chốt** (`accounting_report_run`, bảng nội bộ mới ở B16): ghi lại **kết quả đã tính** để mở lại đúng số đã nộp, vì sổ bất biến không đổi số cũ nhưng **sổ vẫn nhận chứng từ mới** sau đó. Cột: `id`, `report` (tên báo cáo), `template` (khuôn), `parameters` (JSON bộ lọc đã chuẩn hoá: kỳ tuyệt đối), `status` (`queued`, `running`, `done`, `failed`, `cancelled`), `progress`, `result_file` (tham chiếu tệp kết quả JSON, nén),
   `result_hash` (SHA-256 của kết quả), `row_count`, `locked` (Check: đã chốt, chỉ người có `accounting.settings` bỏ chốt), `created_by`, `created_at`, `finished_at`, `error`. Chỉ mục `(report, created_at, id)` và `(created_by, created_at, id)`.
   Nút **"Chạy lại"** ở hàng đầu một lần chạy lập lần chạy **mới** cùng `parameters`, không ghi đè; hai lần chạy so nhau được bằng hộp "So với lần chạy" (hiện chênh lệch từng dòng, nhìn "sổ đã đổi gì từ lần chốt trước"). Dùng cho nộp báo cáo tài chính và cho báo cáo lớn chạy nền (mục 1.7).
   Nhật ký kiểm: tạo, chốt, bỏ chốt, xoá lần chạy (đi qua `audit.md`). Giữ **2 năm**, xoá bằng việc nền hằng đêm trừ lần chạy `locked`.

### 5.8 Hiệu năng, quyền

Mục 1.6 và 1.7. Riêng engine: số câu truy vấn của một lần chạy cố định (một lượt Account Data, cộng một câu mỗi nguồn tuỳ biến). Ba khuôn TT99 đo bằng test hiệu năng trên sổ 100.000 dòng với mục tiêu p95 dưới 500 ms cho B01 và B02 (một kỳ và so sánh), dưới 1.500 ms cho B03 trực tiếp (nguồn `tt99.cashDirect` đọc đối ứng). Quyền: xem theo mục 5.5 bước 2; sửa khuôn thuộc `accounting.settings`.
---

## 6. R5, R6, R7: B01, B02, B03 theo Thông tư 99/2025/TT-BTC

Ba khuôn dựng sẵn trên engine (mục 5), **seed** ở migration B16 và nạp lại bằng nút "Nạp khuôn TT99" ở Cài đặt (không ghi đè khuôn đã sửa: tạo bản mới có hậu tố ngày). `report_type` của khuôn: Balance Sheet (B01), Profit and Loss Statement (B02), Cash Flow (B03 hai khuôn).
Quyền xem `viewStatutory` (mục 1.6).

### 6.1 Căn cứ và nguyên tắc chung của TT99

Nguồn đã đọc (không tìm được bản `.doc` hay PDF có lớp chữ trên trang chính thức; văn bản gốc có trên các trang sao chép, đối chiếu giữa các nguồn; xem "Chỗ chưa chắc" 1):

| Nội dung                                                                                                                                       | Nguồn                                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thông tư 99/2025/TT-BTC ngày 27/10/2025 (thân văn bản: Điều 11 hệ thống tài khoản, Điều 17 hệ thống báo cáo tài chính, Điều 20 nguyên tắc lập) | https://einvoice.vn/van-ban-hddt/thong-tu-99-2025-tt-btc-hd-che-do-ke-toan và bản chép tại Google Docs `1pVNpXGJEpTA1nRM2pM4IzomKqqulmWNz`                                                                                        |
| Phụ lục II (hệ thống tài khoản) và Phụ lục IV (biểu mẫu và hướng dẫn lập BCTC)                                                                 | https://thuvienphapluat.vn/phap-luat-nha-dat/tai-ve-toan-bo-phu-luc-thong-tu-992025ttbtc-thay-the-thong-tu-200-2014-tu-01012026-10694.html (danh sách tải) và bản chép Google Docs                                                |
| **Mẫu B01-DN** (cột "Mã số")                                                                                                                   | bản chép Phụ lục IV mục 1, https://einvoice.vn/tin-tuc/bieu-mau-bctc-theo-tt-99 và https://ketoanleanh.edu.vn/kinh-nghiem-ke-toan/mau-bao-cao-luu-chuyen-tien-te-theo-thong-tu-99-2025-tt-btc.html                                |
| Hướng dẫn lập B01-DN theo từng mã số                                                                                                           | https://helpact.misa.vn/kb/nguyen-tac-va-cach-lay-so-lieu-bang-can-doi-ke-toan-theo-thong-tu-99-2025-tt-btc/ (AMIS: "Nguyên tắc và cách lấy số liệu Báo cáo tình hình tài chính theo Thông tư 99/2025/TT-BTC")                    |
| **Mẫu B02-DN** và hướng dẫn                                                                                                                    | https://ketoanleanh.edu.vn/kinh-nghiem-ke-toan/mau-bao-cao-ket-qua-hoat-dong-kinh-doanh-theo-thong-tu-99-2025-tt-btc.html và https://ketoanthienung.net/cach-lap-bao-cao-ket-qua-hoat-dong-kinh-doanh-theo-thong-tu-99.htm        |
| **Mẫu B03-DN** (gián tiếp), **B03a-DN** (giữa niên độ, trực tiếp và gián tiếp) và hướng dẫn                                                    | https://ketoanthienung.net/cach-lap-bao-cao-luu-chuyen-tien-te-theo-thong-tu-99.htm và https://thuvienphapluat.vn/ma-so-thue/phap-luat-thue/nguyen-tac-lap-va-trinh-bay-bao-cao-luu-chuyen-tien-te-tu-01012026-ra-sao-213959.html |

Điều khoản dùng làm căn cứ:

- **Điều 17 khoản 1 đến 4**: hệ thống báo cáo gồm B01, B02, B03, B09 (thuyết minh); mẫu ở Phụ lục IV; "những chỉ tiêu không có số liệu được miễn trình bày ... **nhưng không được đánh lại 'Mã số' chỉ tiêu**".
- **Điều 20 khoản 4 điểm a, b, d**: phân loại tài sản và nợ ngắn hạn (còn lại từ 12 tháng trở xuống hoặc trong một chu kỳ kinh doanh) và dài hạn; **tái phân loại** kỳ sau.
- **Điều 20 khoản 5**: tài sản và nợ phải trả trình bày riêng; chỉ bù trừ khi cùng một đối tượng, vòng quay nhanh, đáo hạn ngắn, cùng loại giao dịch. Nên "số dư Nợ chi tiết của 131" là theo **từng khách hàng** (không bù giữa các khách).
- **Phụ lục IV**, phần hướng dẫn lập từng chỉ tiêu: nguồn số của mỗi mã số (cột "Căn cứ" ở mục 6.6).
- **Điều 11 và Phụ lục II**: số hiệu tài khoản (đã có ở [he-thong-tai-khoan-tt99.md](he-thong-tai-khoan-tt99.md)).

Nguyên tắc dựng khuôn (chốt):

1. **Mỗi mã số là một `reference_code` = `ms_<mã>`** (mã phải bắt đầu bằng chữ, [gd2-nhac-no-lap-lai-bao-cao.md](gd2-nhac-no-lap-lai-bao-cao.md) 6.5). Mã có hậu tố chữ (`411a`, `420b`) giữ nguyên chữ thường (`ms_411a`).
2. Cột: B01 hai cột **Số cuối năm, Số đầu năm** (`column_layout = asAt`); B02 và B03 hai cột **Năm nay, Năm trước** (`period`). Cột "Thuyết minh" để trống (B09 thuyết minh **Không làm**: cần văn bản tự do và nhiều mẫu bảng nhập tay; chủ app chưa giao). Mã số hiện ở cột riêng.
3. **Số âm ghi trong ngoặc** (Phụ lục IV chú thích (2) của B01): khuôn có `negative_style = parentheses` (cột thêm của `financial_report_template`); dòng có dấu `(*)` ra số âm tự nhiên nhờ dấu của số dư (dư Có của tài khoản tài sản là âm).
4. **Dòng không có số liệu được ẩn** (`hide_when_empty = 1`) **trừ dòng tổng** (`100`, `200`, `280`, `300`, `400`, `440` và `10`, `20`, `30`, `50`, `60`, `20`, `30`, `40`, `50`, `70` của B03): mã số vẫn là mã của mẫu, không đánh lại.
5. Đơn vị tính **đồng** ở GĐ2 (chưa có chọn nghìn đồng hay triệu đồng; ghi ở "Chỗ chưa chắc" 5).
6. **Ngắn hạn, dài hạn** (Điều 20 khoản 4): nợ phải thu và phải trả theo **đối tượng** (131, 331) tách theo **hạn còn lại** của từng khoản bằng `due_date` của dòng sổ công nợ (nguồn `tt99.partyBalance`, mục 6.5.1): tái phân loại tự động mỗi cuối kỳ.
   Các tài khoản khác (vay, dự phòng, ký quỹ, chi phí chờ phân bổ...) sổ cái **không có hạn**: mặc định **ngắn hạn**; muốn dài hạn thì công ty **tạo tài khoản con** (ví dụ `3411-DH`) và đặt `account_category` của con sang nhóm dài hạn (ví dụ `TT99-339 Vay và nợ thuê tài chính dài hạn`). Đây là **lệch có ghi**: ERPNext không phân biệt ngắn và dài hạn trên báo cáo chuẩn (IFRS template của nó chia theo nhóm tài khoản, không theo hạn).
7. Mọi dòng B01 có cột "Số đầu năm" = **số cuối của ngày cuối năm tài chính trước** (`asAt`), không phải số đầu kỳ của sổ: khớp luật "Số đầu năm" của mẫu.
8. **Hệ thống tài khoản TT99 của erp2** có 5 gốc (Tài sản, Nợ phải trả, Vốn chủ sở hữu, Doanh thu và thu nhập khác, Chi phí), `911` nằm dưới Vốn chủ sở hữu, tài khoản điều chỉnh (hao mòn, dự phòng) nằm dưới gốc mà nó điều chỉnh ([he-thong-tai-khoan-tt99.md](he-thong-tai-khoan-tt99.md)). Báo cáo đọc theo `account_category`, không theo vị trí cây, nên cấu trúc cây không ảnh hưởng chỉ tiêu.

Ký hiệu trong cột "Công thức" của các bảng dưới:

| Ký hiệu                                      | Nghĩa                                                                                                                                                                                                                             |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ms_<mã>`                                    | giá trị của dòng có mã số đó, cùng kỳ                                                                                                                                                                                             |
| `AD[<mã>]`                                   | dòng **Account Data**: bộ lọc `["account_category","=","TT99-<mã> ..."]`, số dư cuối (`Closing Balance`) tại ngày chốt; nhóm gốc Nợ phải trả và Vốn chủ sở hữu **đảo dấu** (`reverse_sign`) nên dư Có ra số dương, dư Nợ ra số âm |
| `S[<mã>..., Nợ hoặc Có]`                     | nguồn tuỳ biến `tt99.balanceBySide`: lấy **mỗi tài khoản lá** của các nhóm, giữ số dư Nợ (hoặc Có) của tài khoản đó, bỏ số dư phía kia, rồi cộng (mục 6.5.2)                                                                      |
| `P[<mã>, Nợ hoặc Có, ngắn hạn hoặc dài hạn]` | nguồn tuỳ biến `tt99.partyBalance`: số dư theo **từng đối tượng** của các tài khoản thuộc nhóm, lấy các đối tượng có số dư phía đó, tách theo hạn (mục 6.5.1)                                                                     |
| `PL[<nhóm B02-..>, Có hoặc Nợ]`              | nguồn tuỳ biến `tt99.plMovement`: phát sinh trong kỳ của tài khoản doanh thu hoặc chi phí thuộc nhóm, bỏ dòng kết chuyển (mục 6.5.3)                                                                                              |
| `U[...]`                                     | nguồn tuỳ biến `tt99.unclosedProfit` (mục 6.5.4)                                                                                                                                                                                  |
| `M[<mã>...; Nợ trừ Có hoặc Có trừ Nợ]`       | nguồn tuỳ biến `tt99.accountMovement`: biến động số dư (phát sinh trong kỳ) của tài khoản bảng cân đối thuộc nhóm, bỏ bút toán đầu kỳ và dòng kết chuyển (mục 6.5.5)                                                              |
| `CD[<mã>]`                                   | nguồn tuỳ biến `tt99.cashDirect`: dòng tiền của chỉ tiêu theo tài khoản đối ứng (mục 6.5.6)                                                                                                                                       |
| `FX[...]`, `DG[...]`, `PBT`                  | `tt99.fxRevaluation`, `tt99.disposalGainLoss`, `tt99.profitBeforeTax` (mục 6.5.7)                                                                                                                                                 |
| `[<mã>]`                                     | nhóm tài khoản `TT99-<mã> <tên>` (mục 6.6)                                                                                                                                                                                        |

### 6.2 R5: B01-DN, Báo cáo tình hình tài chính

Khuôn: `TT99 B01-DN Báo cáo tình hình tài chính`, `column_layout = asAt`, cột "Số cuối năm" (ngày chốt, mặc định ngày cuối năm tài chính) và "Số đầu năm" (ngày cuối năm tài chính trước).
Bộ lọc: ngày chốt (ô kỳ ở dạng "Tính đến"), `compare_with` (Số đầu năm), điều kiện Bộ phận, Dự án, chiều (bộ phận lọc **không** áp cho các dòng đã gom theo đối tượng và lãi lỗ chưa kết chuyển; báo "Lọc bộ phận chỉ áp cho dòng tài khoản" ở hộp `?`); chip "Hiện dòng 0".

| Mã số | Chỉ tiêu (đúng tên mẫu)                                     | Loại dòng khuôn              | Công thức hoặc bộ lọc                              |
| ----- | ----------------------------------------------------------- | ---------------------------- | -------------------------------------------------- |
| 100   | A - TÀI SẢN NGẮN HẠN                                        | Calculated Amount            | `ms_110+ms_120+ms_130+ms_140+ms_150+ms_160`        |
| 110   | I. Tiền và các khoản tương đương tiền                       | Calculated Amount            | `ms_111+ms_112`                                    |
| 111   | 1. Tiền                                                     | Account Data (số dư cuối)    | `AD[111]`                                          |
| 112   | 2. Các khoản tương đương tiền                               | Account Data (số dư cuối)    | `AD[112]`                                          |
| 120   | II. Đầu tư tài chính ngắn hạn                               | Calculated Amount            | `ms_121+ms_122+ms_123+ms_124+ms_125+ms_126`        |
| 121   | 1. Chứng khoán kinh doanh                                   | Account Data (số dư cuối)    | `AD[121]`                                          |
| 122   | 2. Dự phòng giảm giá chứng khoán kinh doanh (*)             | Account Data (số dư cuối)    | `AD[122] (dư Có ra số âm)`                         |
| 123   | 3. Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn                 | Account Data (số dư cuối)    | `AD[123]`                                          |
| 124   | 4. Dự phòng đầu tư nắm giữ đến ngày đáo hạn ngắn hạn (*)    | Account Data (số dư cuối)    | `AD[124]`                                          |
| 125   | 5. Đầu tư ngắn hạn khác                                     | Account Data (số dư cuối)    | `AD[125]`                                          |
| 126   | 6. Dự phòng tổn thất các khoản đầu tư ngắn hạn khác (*)     | Account Data (số dư cuối)    | `AD[126]`                                          |
| 130   | III. Các khoản phải thu ngắn hạn                            | Calculated Amount            | `ms_131+ms_132+ms_133+ms_134+ms_135+ms_136+ms_137` |
| 131   | 1. Phải thu ngắn hạn của khách hàng                         | Custom Source                | `P[131, Nợ, ngắn hạn]`                             |
| 132   | 2. Trả trước cho người bán ngắn hạn                         | Custom Source                | `P[311, Nợ, ngắn hạn]`                             |
| 133   | 3. Phải thu nội bộ ngắn hạn                                 | Custom Source                | `S[133, Nợ]`                                       |
| 134   | 4. Phải thu theo tiến độ hợp đồng xây dựng                  | Custom Source                | `S[318, Nợ]`                                       |
| 135   | 5. Phải thu ngắn hạn khác                                   | Custom Source                | `S[135 và 315 và 320, Nợ]`                         |
| 136   | 6. Dự phòng phải thu ngắn hạn khó đòi (*)                   | Account Data (số dư cuối)    | `AD[136]`                                          |
| 137   | 7. Tài sản thiếu chờ xử lý                                  | Account Data (số dư cuối)    | `AD[137]`                                          |
| 140   | IV. Hàng tồn kho                                            | Calculated Amount            | `ms_141+ms_142`                                    |
| 141   | 1. Hàng tồn kho                                             | Account Data (số dư cuối)    | `AD[141]`                                          |
| 142   | 2. Dự phòng giảm giá hàng tồn kho (*)                       | Account Data (số dư cuối)    | `AD[142]`                                          |
| 150   | V. Tài sản sinh học ngắn hạn                                | Calculated Amount            | `ms_151+ms_152+ms_153`                             |
| 151   | 1. Súc vật nuôi lấy sản phẩm một lần ngắn hạn               | Account Data (số dư cuối)    | `AD[151]`                                          |
| 152   | 2. Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần ngắn hạn | Account Data (số dư cuối)    | `AD[152]`                                          |
| 153   | 3. Dự phòng tổn thất tài sản sinh học ngắn hạn (*)          | Account Data (số dư cuối)    | `AD[153]`                                          |
| 160   | VI. Tài sản ngắn hạn khác                                   | Calculated Amount            | `ms_161+ms_162+ms_163+ms_164+ms_165`               |
| 161   | 1. Chi phí chờ phân bổ ngắn hạn                             | Account Data (số dư cuối)    | `AD[161]`                                          |
| 162   | 2. Thuế GTGT được khấu trừ                                  | Account Data (số dư cuối)    | `AD[162]`                                          |
| 163   | 3. Thuế và các khoản khác phải thu Nhà nước                 | Custom Source                | `AD[163] + S[314, Nợ]`                             |
| 164   | 4. Giao dịch mua bán lại trái phiếu Chính phủ               | Custom Source                | `S[164, Nợ]`                                       |
| 165   | 5. Tài sản ngắn hạn khác                                    | Account Data (số dư cuối)    | `AD[165]`                                          |
| 200   | B - TÀI SẢN DÀI HẠN                                         | Calculated Amount            | `ms_210+ms_220+ms_230+ms_240+ms_250+ms_260+ms_270` |
| 210   | I. Các khoản phải thu dài hạn                               | Calculated Amount            | `ms_211+ms_212+ms_213+ms_214+ms_215+ms_216`        |
| 211   | 1. Phải thu dài hạn của khách hàng                          | Custom Source                | `P[131, Nợ, dài hạn]`                              |
| 212   | 2. Trả trước cho người bán dài hạn                          | Custom Source                | `P[311, Nợ, dài hạn]`                              |
| 213   | 3. Vốn kinh doanh ở đơn vị trực thuộc                       | Account Data (số dư cuối)    | `AD[213]`                                          |
| 214   | 4. Phải thu nội bộ dài hạn                                  | Account Data (số dư cuối)    | `AD[214]`                                          |
| 215   | 5. Phải thu dài hạn khác                                    | Account Data (số dư cuối)    | `AD[215]`                                          |
| 216   | 6. Dự phòng phải thu dài hạn khó đòi (*)                    | Account Data (số dư cuối)    | `AD[216]`                                          |
| 220   | II. Tài sản cố định                                         | Calculated Amount            | `ms_221+ms_224+ms_227`                             |
| 221   | 1. Tài sản cố định hữu hình                                 | Calculated Amount            | `ms_222+ms_223`                                    |
| 222   | - Nguyên giá                                                | Account Data (số dư cuối)    | `AD[222]`                                          |
| 223   | - Giá trị hao mòn lũy kế (*)                                | Account Data (số dư cuối)    | `AD[223]`                                          |
| 224   | 2. Tài sản cố định thuê tài chính                           | Calculated Amount            | `ms_225+ms_226`                                    |
| 225   | - Nguyên giá                                                | Account Data (số dư cuối)    | `AD[225]`                                          |
| 226   | - Giá trị hao mòn lũy kế (*)                                | Account Data (số dư cuối)    | `AD[226]`                                          |
| 227   | 3. Tài sản cố định vô hình                                  | Calculated Amount            | `ms_228+ms_229`                                    |
| 228   | - Nguyên giá                                                | Account Data (số dư cuối)    | `AD[228]`                                          |
| 229   | - Giá trị hao mòn lũy kế (*)                                | Account Data (số dư cuối)    | `AD[229]`                                          |
| 230   | III. Tài sản sinh học dài hạn                               | Calculated Amount            | `ms_231+ms_236+ms_237+ms_238`                      |
| 231   | 1. Súc vật nuôi cho sản phẩm định kỳ                        | Calculated Amount            | `ms_232+ms_233`                                    |
| 232   | a) Chưa đến giai đoạn trưởng thành                          | Account Data (số dư cuối)    | `AD[232]`                                          |
| 233   | b) Đến giai đoạn trưởng thành                               | Calculated Amount            | `ms_234+ms_235`                                    |
| 234   | - Nguyên giá                                                | Account Data (số dư cuối)    | `AD[234]`                                          |
| 235   | - Giá trị khấu hao lũy kế (*)                               | Account Data (số dư cuối)    | `AD[235]`                                          |
| 236   | 2. Súc vật nuôi lấy sản phẩm một lần dài hạn                | Account Data (số dư cuối)    | `AD[236]`                                          |
| 237   | 3. Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần dài hạn  | Account Data (số dư cuối)    | `AD[237]`                                          |
| 238   | 4. Dự phòng tổn thất tài sản sinh học dài hạn (*)           | Account Data (số dư cuối)    | `AD[238]`                                          |
| 240   | IV. Bất động sản đầu tư                                     | Calculated Amount            | `ms_241+ms_242`                                    |
| 241   | - Nguyên giá                                                | Account Data (số dư cuối)    | `AD[241]`                                          |
| 242   | - Giá trị hao mòn lũy kế (*)                                | Account Data (số dư cuối)    | `AD[242]`                                          |
| 250   | V. Tài sản dở dang dài hạn                                  | Calculated Amount            | `ms_251+ms_252`                                    |
| 251   | 1. Chi phí sản xuất, kinh doanh dở dang dài hạn             | Account Data (số dư cuối)    | `AD[251]`                                          |
| 252   | 2. Chi phí xây dựng cơ bản dở dang                          | Account Data (số dư cuối)    | `AD[252]`                                          |
| 260   | VI. Đầu tư tài chính dài hạn                                | Calculated Amount            | `ms_261+ms_262+ms_263+ms_264+ms_265+ms_266`        |
| 261   | 1. Đầu tư vào công ty con                                   | Account Data (số dư cuối)    | `AD[261]`                                          |
| 262   | 2. Đầu tư vào công ty liên doanh, liên kết                  | Account Data (số dư cuối)    | `AD[262]`                                          |
| 263   | 3. Đầu tư góp vốn vào đơn vị khác                           | Account Data (số dư cuối)    | `AD[263]`                                          |
| 264   | 4. Dự phòng tổn thất đầu tư vào đơn vị khác dài hạn (*)     | Account Data (số dư cuối)    | `AD[264]`                                          |
| 265   | 5. Đầu tư nắm giữ đến ngày đáo hạn dài hạn                  | Account Data (số dư cuối)    | `AD[265]`                                          |
| 266   | 6. Dự phòng đầu tư nắm giữ đến ngày đáo hạn dài hạn (*)     | Account Data (số dư cuối)    | `AD[266]`                                          |
| 270   | VII. Tài sản dài hạn khác                                   | Calculated Amount            | `ms_271+ms_272+ms_273+ms_274`                      |
| 271   | 1. Chi phí chờ phân bổ dài hạn                              | Account Data (số dư cuối)    | `AD[271]`                                          |
| 272   | 2. Tài sản thuế thu nhập hoãn lại                           | Account Data (số dư cuối)    | `AD[272]`                                          |
| 273   | 3. Thiết bị, vật tư, phụ tùng thay thế dài hạn              | Account Data (số dư cuối)    | `AD[273]`                                          |
| 274   | 4. Tài sản dài hạn khác                                     | Account Data (số dư cuối)    | `AD[274]`                                          |
| 280   | TỔNG CỘNG TÀI SẢN (280 = 100 + 200)                         | Calculated Amount            | `ms_100+ms_200`                                    |
| 300   | C - NỢ PHẢI TRẢ                                             | Calculated Amount            | `ms_310+ms_330`                                    |
| 310   | I. Nợ ngắn hạn                                              | Calculated Amount            | `ms_311+...+ms_325`                                |
| 311   | 1. Phải trả người bán ngắn hạn                              | Custom Source                | `P[311, Có, ngắn hạn]`                             |
| 312   | 2. Người mua trả tiền trước ngắn hạn                        | Custom Source                | `P[131, Có, ngắn hạn]`                             |
| 313   | 3. Phải trả cổ tức, lợi nhuận                               | Account Data (số dư cuối)    | `AD[313] (đảo dấu)`                                |
| 314   | 4. Thuế và các khoản phải nộp Nhà nước ngắn hạn             | Custom Source                | `S[314, Có]`                                       |
| 315   | 5. Phải trả người lao động                                  | Custom Source                | `S[315, Có]`                                       |
| 316   | 6. Chi phí phải trả ngắn hạn                                | Custom Source                | `S[316, Có]`                                       |
| 317   | 7. Phải trả nội bộ ngắn hạn                                 | Custom Source                | `S[317, Có]`                                       |
| 318   | 8. Phải trả theo tiến độ hợp đồng xây dựng ngắn hạn         | Custom Source                | `S[318, Có]`                                       |
| 319   | 9. Doanh thu chờ phân bổ ngắn hạn                           | Custom Source                | `S[319, Có]`                                       |
| 320   | 10. Phải trả ngắn hạn khác                                  | Custom Source                | `S[320, Có]`                                       |
| 321   | 11. Vay và nợ thuê tài chính ngắn hạn                       | Custom Source                | `S[321, Có]`                                       |
| 322   | 12. Dự phòng phải trả ngắn hạn                              | Custom Source                | `S[322, Có]`                                       |
| 323   | 13. Quỹ khen thưởng, phúc lợi                               | Account Data (số dư cuối)    | `AD[323] (đảo dấu)`                                |
| 324   | 14. Quỹ bình ổn giá                                         | Account Data (số dư cuối)    | `AD[324] (đảo dấu)`                                |
| 325   | 15. Giao dịch mua bán lại trái phiếu Chính phủ              | Custom Source                | `S[164, Có]`                                       |
| 330   | II. Nợ dài hạn                                              | Calculated Amount            | `ms_331+...+ms_344`                                |
| 331   | 1. Phải trả người bán dài hạn                               | Custom Source                | `P[311, Có, dài hạn]`                              |
| 332   | 2. Người mua trả tiền trước dài hạn                         | Custom Source                | `P[131, Có, dài hạn]`                              |
| 333   | 3. Thuế và các khoản phải nộp Nhà nước dài hạn              | Custom Source                | `S[333, Có]`                                       |
| 334   | 4. Chi phí phải trả dài hạn                                 | Custom Source                | `S[334, Có]`                                       |
| 335   | 5. Phải trả nội bộ về vốn kinh doanh                        | Account Data (số dư cuối)    | `AD[335] (đảo dấu)`                                |
| 336   | 6. Phải trả nội bộ dài hạn                                  | Custom Source                | `S[336, Có]`                                       |
| 337   | 7. Doanh thu chờ phân bổ dài hạn                            | Custom Source                | `S[337, Có]`                                       |
| 338   | 8. Phải trả dài hạn khác                                    | Custom Source                | `S[338, Có]`                                       |
| 339   | 9. Vay và nợ thuê tài chính dài hạn                         | Custom Source                | `S[339, Có]`                                       |
| 340   | 10. Trái phiếu chuyển đổi                                   | Account Data (số dư cuối)    | `AD[340] (đảo dấu)`                                |
| 341   | 11. Cổ phiếu ưu đãi                                         | Account Data (số dư cuối)    | `AD[341] (đảo dấu)`                                |
| 342   | 12. Thuế thu nhập hoãn lại phải trả                         | Account Data (số dư cuối)    | `AD[342] (đảo dấu)`                                |
| 343   | 13. Dự phòng phải trả dài hạn                               | Custom Source                | `S[343, Có]`                                       |
| 344   | 14. Quỹ phát triển khoa học và công nghệ                    | Account Data (số dư cuối)    | `AD[344] (đảo dấu)`                                |
| 400   | D - VỐN CHỦ SỞ HỮU                                          | Calculated Amount            | `ms_411+ms_412+...+ms_419+ms_420`                  |
| 411   | 1. Vốn góp của chủ sở hữu                                   | Calculated Amount            | `ms_411a+ms_411b`                                  |
| 411a  | - Cổ phiếu phổ thông có quyền biểu quyết                    | Account Data (số dư cuối)    | `AD[411a] (đảo dấu)`                               |
| 411b  | - Cổ phiếu ưu đãi                                           | Account Data (số dư cuối)    | `AD[411b] (đảo dấu)`                               |
| 412   | 2. Thặng dư vốn                                             | Account Data (số dư cuối)    | `AD[412] (đảo dấu; dư Nợ ra số âm)`                |
| 413   | 3. Quyền chọn chuyển đổi trái phiếu                         | Account Data (số dư cuối)    | `AD[413] (đảo dấu)`                                |
| 414   | 4. Vốn khác của chủ sở hữu                                  | Account Data (số dư cuối)    | `AD[414] (đảo dấu)`                                |
| 415   | 5. Cổ phiếu mua lại của chính mình (*)                      | Account Data (số dư cuối)    | `AD[415] (đảo dấu; dư Nợ ra số âm)`                |
| 416   | 6. Chênh lệch đánh giá lại tài sản                          | Account Data (số dư cuối)    | `AD[416] (đảo dấu)`                                |
| 417   | 7. Chênh lệch tỷ giá hối đoái                               | Account Data (số dư cuối)    | `AD[417] (đảo dấu; dư Nợ ra số âm)`                |
| 418   | 8. Quỹ đầu tư phát triển                                    | Account Data (số dư cuối)    | `AD[418] (đảo dấu)`                                |
| 419   | 9. Quỹ khác thuộc vốn chủ sở hữu                            | Account Data (số dư cuối)    | `AD[419] (đảo dấu)`                                |
| 420   | 10. Lợi nhuận sau thuế chưa phân phối                       | Calculated Amount            | `ms_420a+ms_420b`                                  |
| 420a  | - LNST chưa phân phối lũy kế đến cuối kỳ trước              | Account Data + Custom Source | `AD[420a] (đảo dấu) + U[các năm trước]`            |
| 420b  | - LNST chưa phân phối kỳ này                                | Account Data + Custom Source | `AD[420b] (đảo dấu) + U[năm nay]`                  |
| 440   | TỔNG CỘNG NGUỒN VỐN (440 = 300 + 400)                       | Calculated Amount            | `ms_300+ms_400`                                    |

**Các dòng kiểm và lãi lỗ**:

- Dòng ẩn `ms_check = ms_280 − ms_440` (`hide_when_empty`, `|giá trị| <= 0,01`): khi khác 0 hiện dòng "Chênh lệch kiểm 280 trừ 440" tô cảnh báo (tương đương dòng "Lãi lỗ tạm tính" của R1 khi bảng không cân); thường do tài khoản chưa gán nhóm có số dư (mục 6.6) hoặc `33882` (tài khoản tạm đầu kỳ) còn số dư.
- **Dòng 420a và 420b** (vốn chủ sở hữu, lợi nhuận chưa phân phối): `AD[420a]` đọc `4211`, `AD[420b]` đọc `4212` (căn cứ: "Số liệu ... là số dư Có của TK 4211 ... 4212", Phụ lục IV, hướng dẫn B01 mã số 420a và 420b), **cộng** `U[...]` (lãi lỗ **chưa kết chuyển**, mục 6.5.4) để B01 vẫn cân khi chưa kết chuyển.
  `U[các năm trước]` vào 420a, `U[năm nay]` vào 420b. Sau khi Phiếu kết chuyển cuối kỳ chạy (B10), các tài khoản doanh thu và chi phí về 0 và số đó nằm ở tài khoản nhận (4212 hoặc 4211 theo cấu hình phiếu), `U` tự về 0; **không cộng trùng**.
- Mã số `413` của vốn chủ sở hữu (Quyền chọn chuyển đổi trái phiếu) dùng `4113`; mã số `417` (Chênh lệch tỷ giá hối đoái) dùng tài khoản `413` (**số hiệu tài khoản và mã số chỉ tiêu trùng chữ số nhưng khác nghĩa**, nên cột `account_category` ghi tên đủ `TT99-417 Chênh lệch tỷ giá hối đoái`, không ghi số).

**Ví dụ số (dùng dữ liệu ERPNext 2026 của mục 2.7, ánh xạ sang TT99):** chart của ERPNext demo là hệ thống TT99 cùng số hiệu nên các nhóm khớp. Giả định phần vay `341` ngắn hạn (chưa tách tài khoản con) và `33882` demo (tên "Hàng đã nhận chưa có hóa đơn" ở demo, **khác** `33882` của erp2 là "Tài khoản tạm đầu kỳ") tính vào `ms_320`:

| Mã số   | Chỉ tiêu                                                                                                                    |                             Số cuối năm 2026 |
| ------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------: |
| 111     | Tiền (111 + 112)                                                                                                            |                            16.295.253.160,20 |
| 131     | Phải thu ngắn hạn của khách hàng                                                                                            |                             8.584.442.166,40 |
| 141     | Hàng tồn kho (151, 152, 154, 155, 156)                                                                                      |                             9.410.903.674,40 |
| 162     | Thuế GTGT được khấu trừ                                                                                                     |                                21.496.000,00 |
| **100** | **A - Tài sản ngắn hạn**                                                                                                    | **34.312.095.001,00** (khớp "Loại 1" của R1) |
| 222     | TSCĐ hữu hình, nguyên giá                                                                                                   |                            11.854.000.000,00 |
| 223     | Hao mòn TSCĐ hữu hình                                                                                                       |                           (5.601.238.886,92) |
| 228     | TSCĐ vô hình, nguyên giá                                                                                                    |                               180.000.000,00 |
| 229     | Hao mòn TSCĐ vô hình                                                                                                        |                             (170.000.000,00) |
| **200** | **B - Tài sản dài hạn**                                                                                                     |         **6.262.761.113,08** (khớp "Loại 2") |
| **280** | **Tổng cộng tài sản**                                                                                                       |                        **40.574.856.114,08** |
| 311     | Phải trả người bán ngắn hạn                                                                                                 |                             1.376.766.100,00 |
| 314     | Thuế và các khoản phải nộp Nhà nước ngắn hạn                                                                                |                               639.854.800,00 |
| 320     | Phải trả ngắn hạn khác                                                                                                      |                               182.001.000,00 |
| 321     | Vay và nợ thuê tài chính ngắn hạn                                                                                           |                             6.000.000.000,00 |
| **300** | **C - Nợ phải trả**                                                                                                         |                         **8.198.621.900,00** |
| 411a    | Cổ phiếu phổ thông có quyền biểu quyết                                                                                      |                            20.000.000.000,00 |
| 417     | Chênh lệch tỷ giá hối đoái                                                                                                  |                              (17.538.651,40) |
| 420a    | LNST chưa phân phối lũy kế đến cuối kỳ trước (4211)                                                                         |                             8.739.160.723,00 |
| 420b    | LNST chưa phân phối kỳ này (`U[năm nay]`: lãi lỗ **chưa kết chuyển** của năm 2026, mọi tài khoản doanh thu, chi phí và 911) |                             3.654.612.142,48 |
| **400** | **D - Vốn chủ sở hữu**                                                                                                      |                        **32.376.234.214,08** |
| **440** | **Tổng cộng nguồn vốn**                                                                                                     |                        **40.574.856.114,08** |
| (kiểm)  | 280 trừ 440                                                                                                                 |                                         0,00 |

Tổng nguồn vốn = 8.198.621.900,00 + 32.376.234.214,08 = 40.574.856.114,08 = tổng tài sản. Các số **trùng ERPNext** ở mục 2.7: `Loại 1`, `Loại 2`, nợ phải trả, lãi lỗ tạm tính (= `ms_420b`).

### 6.3 R6: B02-DN, Báo cáo kết quả hoạt động kinh doanh

Khuôn: `TT99 B02-DN Báo cáo kết quả hoạt động kinh doanh`, `column_layout = period`, cột "Năm nay" (kỳ chọn, mặc định năm tài chính) và "Năm trước" (cùng kỳ năm trước). Nguồn số của mọi dòng là **phát sinh của tài khoản doanh thu và chi phí**, **không đọc `911`**: luật này cho phép lập B02 khi chưa kết chuyển và khi đã kết chuyển.

| Mã số | Chỉ tiêu (đúng tên mẫu)                                                          | Loại dòng khuôn           | Công thức hoặc bộ lọc                   |
| ----- | -------------------------------------------------------------------------------- | ------------------------- | --------------------------------------- |
| 01    | 1. Doanh thu bán hàng và cung cấp dịch vụ                                        | Custom Source (phát sinh) | `PL[B02-01, Có, bỏ đối ứng 911 và 521]` |
| 02    | 2. Các khoản giảm trừ doanh thu                                                  | Custom Source (phát sinh) | `PL[B02-02, Nợ, bỏ đối ứng 911 và 511]` |
| 10    | 3. Doanh thu thuần về bán hàng và cung cấp dịch vụ (10 = 01 - 02)                | Calculated Amount         | `ms_01-ms_02`                           |
| 11    | 4. Giá vốn hàng bán                                                              | Custom Source (phát sinh) | `PL[B02-11, Nợ]`                        |
| 20    | 5. Lợi nhuận gộp về bán hàng và cung cấp dịch vụ (20 = 10 - 11)                  | Calculated Amount         | `ms_10-ms_11`                           |
| 21    | 6. Lãi/lỗ của hoạt động bán, thanh lý bất động sản đầu tư                        | Custom Source (phát sinh) | `PL[B02-21, Có trừ Nợ]`                 |
| 22    | 7. Doanh thu hoạt động tài chính                                                 | Custom Source (phát sinh) | `PL[B02-22, Có]`                        |
| 23    | 8. Chi phí tài chính                                                             | Custom Source (phát sinh) | `PL[B02-23, Nợ] + PL[B02-24, Nợ]`       |
| 24    | - Trong đó: Chi phí đi vay                                                       | Custom Source (phát sinh) | `PL[B02-24, Nợ]`                        |
| 25    | 9. Chi phí bán hàng                                                              | Custom Source (phát sinh) | `PL[B02-25, Nợ]`                        |
| 26    | 10. Chi phí quản lý doanh nghiệp                                                 | Custom Source (phát sinh) | `PL[B02-26, Nợ]`                        |
| 30    | 11. Lợi nhuận thuần từ hoạt động kinh doanh {30 = 20 + 21 + 22 - (23 + 25 + 26)} | Calculated Amount         | `ms_20+ms_21+ms_22-(ms_23+ms_25+ms_26)` |
| 31    | 12. Thu nhập khác                                                                | Custom Source (phát sinh) | `PL[B02-31, Có]`                        |
| 32    | 13. Chi phí khác                                                                 | Custom Source (phát sinh) | `PL[B02-32, Nợ]`                        |
| 40    | 14. Lợi nhuận khác (40 = 31 - 32)                                                | Calculated Amount         | `ms_31-ms_32`                           |
| 50    | 15. Tổng lợi nhuận kế toán trước thuế (50 = 30 + 40)                             | Calculated Amount         | `ms_30+ms_40`                           |
| 51    | 16. Chi phí thuế TNDN hiện hành                                                  | Custom Source (phát sinh) | `PL[B02-51, Nợ]`                        |
| 52    | 17. Chi phí thuế TNDN hoãn lại                                                   | Custom Source (phát sinh) | `PL[B02-52, Nợ]`                        |
| 60    | 18. Lợi nhuận sau thuế thu nhập doanh nghiệp (60 = 50 - 51 - 52)                 | Calculated Amount         | `ms_50-ms_51-ms_52`                     |
| 70    | 19. Lãi cơ bản trên cổ phiếu (*)                                                 | (không có dòng)           | `không có trong khuôn dựng sẵn`         |
| 71    | 20. Lãi suy giảm trên cổ phiếu (*)                                               | (không có dòng)           | `không có trong khuôn dựng sẵn`         |

Ghi chú các dòng:

- `ms_70` và `ms_71` (lãi cơ bản, lãi suy giảm trên cổ phiếu, "chỉ áp dụng tại công ty cổ phần") **không có trong khuôn dựng sẵn**: cần số cổ phiếu bình quân gia quyền, cổ tức cổ phiếu ưu đãi và số điều chỉnh; chưa có bảng nhập. Theo Điều 17 khoản 4 chỉ tiêu không có số liệu được miễn trình bày. **Lệch có ghi**, B09 cũng Không làm.
- **Loại bỏ bút toán kết chuyển** (`PL[...]` mục 6.5.3): bỏ dòng của Phiếu kết chuyển cuối kỳ và mọi dòng mà **chứng từ có dòng đối ứng là `911`** (kết chuyển thủ công `Nợ 511 Có 911`, `Nợ 911 Có 632`...). Với `511` bỏ thêm dòng có đối ứng `521` (kết chuyển giảm trừ doanh thu) và với `521` bỏ dòng có đối ứng `511`, vì mã số 01 và 02 theo TT99 lấy **phát sinh trước kết chuyển** (Phụ lục IV, hướng dẫn B02 mã số 01 và 02).
- `ms_23` gồm cả `ms_24` ("Trong đó: Chi phí đi vay"): hai nhóm `TT99-B02-23` và `TT99-B02-24` **loại trừ nhau**; công ty gán tài khoản con lãi vay của `635` sang `TT99-B02-24`.
- `ms_21`: tài khoản con của `511` và `632` ghi riêng lãi lỗ bán BĐSĐT (**không có tài khoản mặc định** trong chart nên mặc định 0 và ẩn).
- **Chi phí sản xuất** (`621`, `622`, `623`, `627`) **không có nhóm**: cuối kỳ kết chuyển sang `154` rồi sang `632`. Tài khoản này còn số dư (như ví dụ) thì **không** vào B02 nhưng vào `U[...]` của B01, nên B01 vẫn cân còn B02 lệch; dòng kiểm B02 nói rõ.
- Dòng kiểm ẩn `ms_check = tổng phát sinh (Có trừ Nợ) mọi tài khoản doanh thu và chi phí (bỏ kết chuyển) − ms_60`: khác 0 thì hiện "Chênh lệch kiểm: tài khoản doanh thu, chi phí chưa gán nhóm hoặc chưa kết chuyển sang 154" kèm danh sách tài khoản (drill-down vào Sổ cái).

**Ví dụ số (ERPNext 2026, mục 3.7, tính theo TT99):**

| Mã số  | Chỉ tiêu                                                           |                                                                                           Năm nay |
| ------ | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------: |
| 01     | Doanh thu bán hàng và cung cấp dịch vụ (511)                       |                                                                                 10.837.262.072,00 |
| 02     | Các khoản giảm trừ doanh thu                                       |                                                                                                 0 |
| 10     | Doanh thu thuần                                                    |                                                                                 10.837.262.072,00 |
| 11     | Giá vốn hàng bán (632)                                             |                                                                                  6.126.541.167,60 |
| 20     | Lợi nhuận gộp                                                      |                                                                                  4.710.720.904,40 |
| 22     | Doanh thu hoạt động tài chính (515)                                |                                                                                     18.727.727,00 |
| 25     | Chi phí bán hàng (641)                                             |                                                                                    767.673.722,26 |
| 26     | Chi phí quản lý doanh nghiệp (642)                                 |                                                                                    324.903.000,00 |
| 30     | Lợi nhuận thuần từ hoạt động kinh doanh                            |                                                                                  3.636.871.909,14 |
| 50     | Tổng lợi nhuận kế toán trước thuế                                  |                                                                                  3.636.871.909,14 |
| 60     | Lợi nhuận sau thuế thu nhập doanh nghiệp                           |                                                                                  3.636.871.909,14 |
| (kiểm) | tổng doanh thu, chi phí của ERPNext (3.654.612.142,48) trừ `ms_60` | **17.740.233,34** = chi phí sản xuất chưa kết chuyển: 627 (55.829.666,66) và 622 (−73.569.900,00) |

Công thức dòng 30: 4.710.720.904,40 + 0 + 18.727.727,00 − (0 + 767.673.722,26 + 324.903.000,00) = 3.636.871.909,14.

### 6.4 R7: B03-DN, Báo cáo lưu chuyển tiền tệ (hai khuôn)

Điều 17 và Phụ lục IV cho **hai phương pháp** cho phần lưu chuyển tiền từ hoạt động kinh doanh: **trực tiếp** và **gián tiếp**; phần **đầu tư** và **tài chính** (mã 21 đến 36) và các dòng 50, 60, 61, 70 **giống nhau**. Erp2 seed **hai khuôn**: `TT99 B03-DN phương pháp gián tiếp` và `TT99 B03-DN phương pháp trực tiếp`; màn chọn khuôn ở ô "Phương pháp" (mặc định gián tiếp, như mẫu B03-DN in ở Phụ lục IV mục 3).
Cột "Năm nay", "Năm trước" (`period`). Mã số và tên chỉ tiêu đúng mẫu (mẫu **gián tiếp** trích từ Phụ lục IV phần B03-DN; mẫu **trực tiếp** cùng bộ mã 01 đến 07, 20 trích từ phần hướng dẫn lập, xem "Chỗ chưa chắc" 2).

#### 6.4.1 Phương pháp gián tiếp

| Mã số | Chỉ tiêu (đúng tên mẫu)                                                                          | Loại dòng khuôn                 | Công thức hoặc bộ lọc                                                                  |
| ----- | ------------------------------------------------------------------------------------------------ | ------------------------------- | -------------------------------------------------------------------------------------- |
| 01    | 1. Lợi nhuận trước thuế                                                                          | Custom Source                   | `PBT = B02 ms_50 cùng kỳ`                                                              |
| 02    | - Khấu hao TSCĐ và BĐSĐT                                                                         | Custom Source (biến động số dư) | `M[223, 226, 229, 242, 235; Có, bỏ đối ứng 241 và 353 và 356 và 252]`                  |
| 03    | - Các khoản dự phòng                                                                             | Custom Source (biến động số dư) | `M[122, 124, 126, 136, 142, 153, 216, 238, 264, 266, 322, 343; Có trừ Nợ]`             |
| 04    | - Lãi, lỗ chênh lệch tỷ giá hối đoái do đánh giá lại các khoản mục tiền tệ có gốc ngoại tệ       | Custom Source                   | `FX[ngoài tiền, lãi trừ lỗ] đảo dấu`                                                   |
| 05    | - Lãi, lỗ từ hoạt động đầu tư, tài chính                                                         | Custom Source                   | `-(PL[B02-22, Có, bỏ tỷ giá đánh giá lại] + DG[lãi trừ lỗ thanh lý, nhượng bán])`      |
| 06    | - Chi phí đi vay                                                                                 | Custom Source (phát sinh)       | `PL[B02-24, Nợ]`                                                                       |
| 07    | - Các khoản điều chỉnh khác                                                                      | Custom Source (biến động số dư) | `M[344, 324; Có đối ứng chi phí, trừ Nợ đối ứng thu nhập]`                             |
| 08    | 3. Lợi nhuận từ hoạt động kinh doanh trước thay đổi vốn lưu động                                 | Calculated Amount               | `ms_01+ms_02+...+ms_07`                                                                |
| 09    | - Tăng, giảm các khoản phải thu                                                                  | Custom Source (biến động số dư) | `-M[131, 133, 135, 137, 162, 163; Nợ trừ Có], loại tài khoản 1332 và nhóm B03DT, B03TC`                |
| 10    | - Tăng, giảm hàng tồn kho                                                                        | Custom Source (biến động số dư) | `-M[141; Nợ trừ Có]`                                                                   |
| 11    | - Tăng, giảm các khoản phải trả (Không kể lãi vay phải trả, thuế thu nhập doanh nghiệp phải nộp) | Custom Source (biến động số dư) | `M[311, 314, 315, 316, 317, 318, 319, 320; Có trừ Nợ], loại 3334, chứng từ có dòng ở 1332, B03LV, B03DT, B03TC` |
| 12    | - Tăng, giảm chi phí chờ phân bổ                                                                 | Custom Source (biến động số dư) | `-M[161, 271; Nợ trừ Có]`                                                              |
| 13    | - Tăng, giảm chứng khoán kinh doanh                                                              | Custom Source (biến động số dư) | `-M[121; Nợ trừ Có]`                                                                   |
| 14    | - Chi phí đi vay đã trả                                                                          | Custom Source (dòng tiền)       | `-CD[04] (số tiền chi trả lãi vay, mục 6.4.3)`                                         |
| 15    | - Thuế thu nhập doanh nghiệp đã nộp                                                              | Custom Source (dòng tiền)       | `CD[05] (âm)`                                                                          |
| 16    | - Tiền thu khác từ hoạt động kinh doanh                                                          | Custom Source (dòng tiền)       | `CD[06]`                                                                               |
| 17    | - Tiền chi khác cho hoạt động kinh doanh                                                         | Custom Source (dòng tiền)       | `CD[07] (âm)`                                                                          |
| 20    | Lưu chuyển tiền thuần từ hoạt động kinh doanh                                                    | Calculated Amount               | `ms_08+ms_09+...+ms_17`                                                                |
| 21    | 1. Tiền chi để mua sắm, xây dựng TSCĐ và các tài sản dài hạn khác                                | Custom Source (dòng tiền)       | `CD[21] (âm)`                                                                          |
| 22    | 2. Tiền thu từ thanh lý, nhượng bán TSCĐ và các tài sản dài hạn khác                             | Custom Source (dòng tiền)       | `CD[22]`                                                                               |
| 23    | 3. Tiền chi cho vay, mua các công cụ nợ của đơn vị khác                                          | Custom Source (dòng tiền)       | `CD[23] (âm)`                                                                          |
| 24    | 4. Tiền thu hồi cho vay, bán lại các công cụ nợ của đơn vị khác                                  | Custom Source (dòng tiền)       | `CD[24]`                                                                               |
| 25    | 5. Tiền chi đầu tư góp vốn vào đơn vị khác                                                       | Custom Source (dòng tiền)       | `CD[25] (âm)`                                                                          |
| 26    | 6. Tiền thu hồi đầu tư góp vốn vào đơn vị khác                                                   | Custom Source (dòng tiền)       | `CD[26]`                                                                               |
| 27    | 7. Tiền thu lãi cho vay, cổ tức và lợi nhuận được chia                                           | Custom Source (dòng tiền)       | `CD[27]`                                                                               |
| 30    | Lưu chuyển tiền thuần từ hoạt động đầu tư                                                        | Calculated Amount               | `ms_21+ms_22+...+ms_27`                                                                |
| 31    | 1. Tiền thu từ phát hành cổ phiếu, nhận vốn góp của chủ sở hữu                                   | Custom Source (dòng tiền)       | `CD[31]`                                                                               |
| 32    | 2. Tiền trả lại vốn góp cho các chủ sở hữu, mua lại cổ phiếu đã phát hành                        | Custom Source (dòng tiền)       | `CD[32] (âm)`                                                                          |
| 33    | 3. Tiền thu từ đi vay                                                                            | Custom Source (dòng tiền)       | `CD[33]`                                                                               |
| 34    | 4. Tiền trả nợ gốc vay                                                                           | Custom Source (dòng tiền)       | `CD[34] (âm)`                                                                          |
| 35    | 5. Tiền trả nợ gốc thuê tài chính                                                                | Custom Source (dòng tiền)       | `CD[35] (âm)`                                                                          |
| 36    | 6. Cổ tức, lợi nhuận đã trả cho chủ sở hữu                                                       | Custom Source (dòng tiền)       | `CD[36] (âm)`                                                                          |
| 40    | Lưu chuyển tiền thuần từ hoạt động tài chính                                                     | Calculated Amount               | `ms_31+ms_32+...+ms_36`                                                                |
| 50    | Lưu chuyển tiền thuần trong kỳ (50 = 20 + 30 + 40)                                               | Calculated Amount               | `ms_20+ms_30+ms_40`                                                                    |
| 60    | Tiền và tương đương tiền đầu kỳ                                                                  | Account Data (số dư đầu kỳ)     | `AD[111] + AD[112], số dư đầu kỳ (Opening Balance)`                                    |
| 61    | Ảnh hưởng của thay đổi tỷ giá hối đoái quy đổi ngoại tệ                                          | Custom Source                   | `FX[tiền, lãi trừ lỗ]`                                                                 |
| 70    | Tiền và tương đương tiền cuối kỳ (70 = 50 + 60 + 61)                                             | Calculated Amount               | `ms_50+ms_60+ms_61`                                                                    |

Ghi chú:

- **`ms_08 = 01 + ... + 07`** và **`ms_20 = 08 + 09 + ... + 17`** (Phụ lục IV, hướng dẫn B03 mã số 08 và 20).
- Mã 14 đến 17 lấy **thẳng từ dòng tiền** (`CD`) vì mẫu gián tiếp cũng yêu cầu số tiền thực chi lãi vay, thuế TNDN và thu chi khác; mã 04 của khuôn trực tiếp và mã 14 của khuôn gián tiếp cùng một nguồn.
- Mã 02 loại số khấu hao nằm trong chi phí xây dựng cơ bản dở dang (đối ứng 241 và 252) và số hao mòn ghi giảm quỹ đã hình thành TSCĐ (đối ứng 353 và 356), theo đoạn "Trong mọi trường hợp, doanh nghiệp đều phải loại trừ ..." (Phụ lục IV, B03 mã số 02).
  Khuôn dùng **trường hợp không bóc tách** khấu hao trong hàng tồn kho (mã 02 gồm khấu hao còn nằm trong hàng tồn kho, mã 10 gồm cả phần đó): đơn giản và đúng theo Phụ lục IV; lệch có ghi vì ERPNext cộng ngược khoản `Depreciation` theo số phát sinh Nợ của tài khoản chi phí.
- **Thuế GTGT đầu vào của tài sản dài hạn (B16 phần 2, bước 0):** thuế mua tài sản bằng tiền nằm trong số tiền chi ở mã 21 (khoản chi thực tế gồm thuế), nên nếu mã 09 lại tính biến động `1332` (thuế GTGT được khấu trừ của TSCĐ) thì tính hai lần và `check_cash` lệch đúng bằng số thuế. Khuôn loại **tài khoản `1332`** khỏi mã 09 và loại **chứng từ có dòng ở `1332`** khỏi mã 11 (chứng từ kết chuyển thuế `Nợ 3331, Có 1332` không thuộc hoạt động kinh doanh); hai phía cùng loại nên không để lại lệch. Căn cứ: Phụ lục IV B03 mã 09 chỉ tính các khoản phải thu của hoạt động kinh doanh, còn khoản chi mua sắm tài sản dài hạn thuộc mã 21; chart của TT99 tách riêng `1332` cho đúng mục đích này. Chứng từ hạch toán thuế tài sản vào `1331` thì không tách được: sửa sang `1332`.
- Mã 09 và 11 loại các khoản liên quan hoạt động đầu tư và tài chính (phải thu về thanh lý TSCĐ, phải trả mua sắm TSCĐ, phải trả cổ tức) bằng cách **không đưa nhóm** `TT99-B03DT` và `TT99-B03TC` vào bộ lọc; công ty tạo tài khoản con rồi gán nhóm này cho các khoản đó (mặc định không có).
  Mã 11 loại thêm `3334` (thuế TNDN phải nộp, vào mã 15) và nhóm `TT99-B03LV` (lãi vay phải trả, vào mã 14), đúng chú thích "Không kể lãi vay phải trả, thuế thu nhập doanh nghiệp phải nộp" trên chính tên chỉ tiêu.
- Dòng kiểm: `ms_check = ms_70 − (AD[111]+AD[112] số dư cuối)` (khớp mã 110 của B01); khác 0 hiện "Chênh lệch kiểm: dòng tiền chưa phân loại" kèm danh sách chứng từ chưa phân loại (mục 6.5.6).

#### 6.4.2 Phương pháp trực tiếp

| Mã số | Chỉ tiêu (đúng tên mẫu)                                     | Loại dòng khuôn           | Công thức hoặc bộ lọc   |
| ----- | ----------------------------------------------------------- | ------------------------- | ----------------------- |
| 01    | 1. Tiền thu từ bán hàng, cung cấp dịch vụ và doanh thu khác | Custom Source (dòng tiền) | `CD[01]`                |
| 02    | 2. Tiền chi trả cho người cung cấp hàng hóa và dịch vụ      | Custom Source (dòng tiền) | `CD[02] (âm)`           |
| 03    | 3. Tiền chi trả cho người lao động                          | Custom Source (dòng tiền) | `CD[03] (âm)`           |
| 04    | 4. Chi phí đi vay đã trả                                    | Custom Source (dòng tiền) | `CD[04] (âm)`           |
| 05    | 5. Thuế TNDN đã nộp                                         | Custom Source (dòng tiền) | `CD[05] (âm)`           |
| 06    | 6. Tiền thu khác từ hoạt động kinh doanh                    | Custom Source (dòng tiền) | `CD[06]`                |
| 07    | 7. Tiền chi khác cho hoạt động kinh doanh                   | Custom Source (dòng tiền) | `CD[07] (âm)`           |
| 20    | Lưu chuyển tiền thuần từ hoạt động kinh doanh               | Calculated Amount         | `ms_01+ms_02+...+ms_07` |

Phần đầu tư, tài chính, mã 50 đến 70 của khuôn trực tiếp là các dòng `ms_21` đến `ms_70` của bảng gián tiếp (cùng công thức); không lặp lại.

#### 6.4.3 Bảng phân loại dòng tiền theo tài khoản đối ứng (`tt99.cashDirect`)

Dòng tiền = các dòng sổ cái của tài khoản **thuộc nhóm** `TT99-111 Tiền` hoặc `TT99-112 Các khoản tương đương tiền` (111, 112, 113 và tài khoản con tương đương tiền); với mỗi **chứng từ** có dòng tiền, mỗi **dòng đối ứng** (dòng khác của cùng chứng từ) gán vào **một** mã số theo bảng dưới. Chiều: thu (Nợ tiền) hay chi (Có tiền).
Chứng từ chỉ có dòng tiền với tiền (chuyển tiền giữa 111, 112, 113) **không tính** (không phải dòng tiền). Căn cứ: "Số liệu để ghi vào chỉ tiêu này lấy từ sổ kế toán các Tài khoản 111, 112, 113, sau khi đối chiếu với sổ kế toán các tài khoản ..." (Phụ lục IV, hướng dẫn B03, từng mã số).

| Mã  | Chiều | Dòng đối ứng thuộc nhóm hay tài khoản                                                                                                                                                                    | Căn cứ trong hướng dẫn |
| --- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| 01  | thu   | `TT99-131` (Có 131), `TT99-B02-01` (Có 511), `TT99-121` (bán chứng khoán kinh doanh), `TT99-319` (Có 3387), `TT99-318` (Có 337); dòng thuế GTGT đầu ra (`33311`) đi theo dòng cùng chứng từ              | mã số 01               |
| 02  | chi   | `TT99-311` (Nợ 331), `TT99-141` (Nợ 15x), `TT99-162` (Nợ 133), `TT99-B02-11`, `TT99-B02-25`, `TT99-B02-26`, `TT99-121` (mua chứng khoán kinh doanh), `TT99-316` (Nợ 335, không phải lãi vay), `TT99-322` | mã số 02               |
| 03  | chi   | `TT99-315` (Nợ 334)                                                                                                                                                                                      | mã số 03               |
| 04  | chi   | `TT99-B02-23`, `TT99-B02-24`, `TT99-B03LV` (lãi vay đã trả); lãi vay đã vốn hoá (đối ứng `241`, `154`) đi sang mã 21                                                                                     | mã số 04               |
| 05  | chi   | tài khoản `3334` (Nợ 3334)                                                                                                                                                                               | mã số 05               |
| 06  | thu   | `TT99-B02-31` (Có 711, **nếu chứng từ không có dòng thanh lý tài sản**), `TT99-162` và `TT99-163` (hoàn thuế), `TT99-135` (thu hồi tạm ứng, ký quỹ), `TT99-320`, `TT99-323` (nhận quỹ), `TT99-344`       | mã số 06               |
| 07  | chi   | `TT99-B02-32` (Nợ 811), `TT99-314` trừ `3334` (nộp thuế, phí khác), `TT99-135` (chi tạm ứng, ký quỹ), `TT99-323`, `TT99-344` (chi quỹ)                                                                   | mã số 07               |
| 21  | chi   | `TT99-222`, `225`, `228`, `241`, `252`, `232`, `234`, `236`, `237` (mua sắm TSCĐ, XDCB, tài sản sinh học), `TT99-B03DT` (trả nhà thầu)                                                                   | mã số 21               |
| 22  | thu   | chứng từ có dòng thuộc `TT99-222`, `225`, `228`, `241` (thanh lý, nhượng bán) kèm `TT99-B02-31` và thuế GTGT; toàn bộ chứng từ vào mã 22                                                                 | mã số 22               |
| 23  | chi   | `TT99-123`, `TT99-125`, `TT99-265` (cho vay, mua công cụ nợ), `TT99-164`                                                                                                                                 | mã số 23               |
| 24  | thu   | cùng nhóm với mã 23 (thu hồi)                                                                                                                                                                            | mã số 24               |
| 25  | chi   | `TT99-261`, `262`, `263`                                                                                                                                                                                 | mã số 25               |
| 26  | thu   | `TT99-261`, `262`, `263`                                                                                                                                                                                 | mã số 26               |
| 27  | thu   | `TT99-B02-22` (Có 515 lãi cho vay, lãi tiền gửi, cổ tức, lợi nhuận được chia)                                                                                                                            | mã số 27               |
| 31  | thu   | `TT99-411a`, `TT99-411b`, `TT99-412`, `TT99-414`                                                                                                                                                         | mã số 31               |
| 32  | chi   | `TT99-411a`, `TT99-411b`, `TT99-415` (mua lại cổ phiếu), `TT99-412`                                                                                                                                      | mã số 32               |
| 33  | thu   | `TT99-321`, `TT99-339`, `TT99-340`, `TT99-341`                                                                                                                                                           | mã số 33               |
| 34  | chi   | `3411`, `3431` và con (nợ gốc vay, trái phiếu)                                                                                                                                                           | mã số 34               |
| 35  | chi   | tài khoản `3412` (nợ thuê tài chính)                                                                                                                                                                     | mã số 35               |
| 36  | chi   | `TT99-420a`, `TT99-420b`, `TT99-313`                                                                                                                                                                     | mã số 36               |

Luật gán:

1. **Thứ tự ưu tiên khi một chứng từ có nhiều dòng đối ứng thuộc nhiều mã** (mã nhỏ nhất theo thứ tự): đầu tư (21 đến 27) rồi tài chính (31 đến 36) rồi kinh doanh (01 đến 07); **trong cùng một hoạt động** mỗi dòng đối ứng vào mã của nó bằng **số tiền của dòng đó**. Dòng thuế (`TT99-162`, `33311`, `3331x`) và dòng chiết khấu đi theo mã của dòng hàng cùng chứng từ (phân bổ tỷ lệ theo số tiền dòng hàng).
2. Chứng từ có dòng tiền nhưng **không có dòng đối ứng nào khớp bảng**: hiện trong "Chưa phân loại" của dòng kiểm kèm số chứng từ để người dùng gán nhóm cho tài khoản (không tự đưa vào mã 07 hay 16).
3. Dòng tiền thuần của nhiều dòng tiền trong cùng chứng từ (Nợ 111 và Có 112) **bỏ**.
4. **Lệch có ghi:** ERPNext Cash Flow chuẩn không phân loại theo đối ứng mà theo biến động số dư của loại tài khoản (mục 4); TT99 yêu cầu dòng tiền thật nên cần nguồn này; mục "Chỗ chưa chắc" 4.

**Ví dụ số (sổ nhỏ biết trước):** đầu kỳ tiền 2.000.000 (111). Tám chứng từ trong kỳ:

| #   | Chứng từ               | Bút toán                                             | Mã                              |                                 Số tiền |
| --- | ---------------------- | ---------------------------------------------------- | ------------------------------- | --------------------------------------: |
| 1   | Bán hàng thu tiền ngay | Nợ 112 1.100.000; Có 511 1.000.000; Có 33311 100.000 | 01                              |                               1.100.000 |
| 2   | Thu nợ khách hàng      | Nợ 112 5.500.000; Có 131 5.500.000                   | 01                              |                               5.500.000 |
| 3   | Trả người bán          | Nợ 331 2.200.000; Có 112 2.200.000                   | 02                              |                              −2.200.000 |
| 4   | Trả lương              | Nợ 334 1.000.000; Có 111 1.000.000                   | 03                              |                              −1.000.000 |
| 5   | Nộp thuế TNDN          | Nợ 3334 300.000; Có 112 300.000                      | 05                              |                                −300.000 |
| 6   | Mua máy                | Nợ 211 8.000.000; Nợ 1331 800.000; Có 112 8.800.000  | 21                              | −8.800.000 (dòng thuế đi theo dòng 211) |
| 7   | Vay ngân hàng          | Nợ 112 5.000.000; Có 3411 5.000.000                  | 33                              |                               5.000.000 |
| 8   | Rút tiền mặt           | Nợ 111 500.000; Có 112 500.000                       | (bỏ: chuyển giữa tiền với tiền) |                                       0 |

B03 trực tiếp: `ms_01` = 6.600.000; `ms_02` = −2.200.000; `ms_03` = −1.000.000; `ms_05` = −300.000; **`ms_20` = 3.100.000**; `ms_21` = −8.800.000; **`ms_30` = −8.800.000**; `ms_33` = 5.000.000; **`ms_40` = 5.000.000**;
`ms_50` = 3.100.000 − 8.800.000 + 5.000.000 = **−700.000**; `ms_60` = 2.000.000; `ms_61` = 0; **`ms_70` = 1.300.000** = số dư cuối của 111 + 112 (B01 mã 110). Dòng kiểm 0.

### 6.5 Nguồn tuỳ biến dựng sẵn cho TT99

Tất cả đọc qua `readBalances` (mục 1.3) và các hàm đọc sổ có sẵn; hợp đồng ở mục 5.4. Tham số nào ghi "mặc định" thì khuôn có thể bỏ.

#### 6.5.1 `tt99.partyBalance`: số dư theo từng đối tượng

Tham số: `categories` (một nhóm), `side` (`debit` hoặc `credit`), `term` (`short`, `long`, `all`; mặc định `all`), `asAt` (ngày chốt).

1. Đọc `payment_ledger_entries` (không `delinked`, không huỷ) của tài khoản thuộc nhóm đến `asAt`, `GROUP BY account, party_type, party` lấy `SUM(amount)`; chỉ mục `ple_report_account_party`.
2. **Số dư của đối tượng** `> 0` (Nợ) hoặc `< 0` (Có) làm tròn theo `precision`. Chọn các đối tượng có số dư đúng phía `side`; **không bù trừ giữa các đối tượng** (Điều 20 khoản 5; hướng dẫn mã 131: "số dư Nợ chi tiết của Tài khoản 131 mở theo từng khách hàng").
3. **Tách hạn**: với mỗi đối tượng đã chọn, gom các khoản còn nợ theo `(against_voucher_type, against_voucher_no)` (cùng cách tìm hoá đơn còn nợ của Tuổi nợ), giữ các khoản cùng phía với số dư đối tượng;
   phần **dài hạn** = tổng các khoản có `due_date > asAt + 12 tháng` (khoản không có `due_date` coi là ngắn hạn), không vượt số dư đối tượng; phần ngắn hạn = còn lại. `term = long` lấy phần dài hạn; `short` lấy ngắn hạn; `all` lấy cả.
4. Cộng các đối tượng. `details`: tối đa 500 đối tượng đầu theo số dư.
5. **Chu kỳ kinh doanh thông thường dài hơn 12 tháng**: không xử lý, ghi ở "Chỗ chưa chắc" 6.
6. Drill-down: **Tuổi nợ** (phải thu hoặc phải trả theo nhóm) lọc tài khoản của nhóm, "Tính đến" = `asAt`; nếu `details` ≤ 200 thì thêm lọc đối tượng.
7. Trần: số đối tượng đọc tối đa `AGING_ROWS_MAX` (50.000, như Tuổi nợ); vượt thì 413. Số câu: 2 (gom đối tượng, gom khoản còn nợ của đối tượng đã chọn).

#### 6.5.2 `tt99.balanceBySide`: số dư theo phía của từng tài khoản

Tham số: `categories[]` (nhiều nhóm), `side`. Với mỗi tài khoản lá thuộc các nhóm (kể cả con kế thừa nhóm cha), lấy số dư cuối `asAt` (mục 1.3), **giữ phần số dư đúng phía** (`max(số dư, 0)` cho Nợ, `max(−số dư, 0)` cho Có) rồi cộng. Dùng cho các chỉ tiêu mà hướng dẫn ghi "số dư Có chi tiết của Tài khoản 333, 334, 335, 338 ..." (mỗi tài khoản chi tiết đúng phía; tài khoản dư phía kia sang chỉ tiêu khác, ví dụ dư Nợ 333 sang mã 163).
Một câu `GROUP BY account` (số dư cuối) rồi tính trong bộ nhớ.

#### 6.5.3 `tt99.plMovement`: phát sinh doanh thu và chi phí

Tham số: `categories[]`, `side` (`credit` cho doanh thu, `debit` cho chi phí; cho nhóm `B02-21` `net` = Có trừ Nợ), `excludeCounter[]` (tài khoản đối ứng bị bỏ, mặc định `["911"]`), `from`, `to`.
Phát sinh = `SUM(credit) − SUM(debit)` (doanh thu) hoặc `SUM(debit) − SUM(credit)` (chi phí) của tài khoản lá thuộc nhóm trong kỳ, **bỏ** dòng huỷ, dòng của Phiếu kết chuyển (`is_period_closing_voucher_entry`) và dòng của chứng từ có **dòng cùng chứng từ** thuộc `excludeCounter`
(xác định bằng nối với chính `gl_entries` theo `(voucher_type, voucher_no)` và `account IN (...)`; **không** đọc cột chữ `against` vì nó ghi tên chứ không ghi số hiệu). Một câu cho mọi dòng B02.
Đối ứng bị bỏ riêng cho `511` là `["911","521"]`, cho `521` là `["911","511"]`.

#### 6.5.4 `tt99.unclosedProfit`: lãi lỗ chưa kết chuyển

Tham số: `scope` (`priorYears`: từ đầu thời gian đến ngày trước đầu năm tài chính chứa `asAt`; `currentYear`: từ đầu năm tài chính đến `asAt`), `asAt`.
Giá trị = `SUM(credit) − SUM(debit)` của **mọi** tài khoản gốc Doanh thu và thu nhập khác, Chi phí **và `911`**, trong khoảng, **gồm mọi dòng kể cả dòng kết chuyển** (sau Phiếu kết chuyển các tài khoản này về 0 và số lợi nhuận nằm ở tài khoản nhận nên không cộng trùng; kết chuyển thủ công sang 911 rồi 4212 cũng đúng).
Đây là dòng "Lãi lỗ tạm tính" của R1 viết lại cho B01. Một câu `GROUP BY` theo gốc tài khoản.

#### 6.5.5 `tt99.accountMovement`: biến động số dư

Tham số: `categories[]`, `excludeCategories[]`, `excludeAccounts[]`, `side` (`debit_minus_credit` hoặc `credit_minus_debit`), `counterRoot` (tuỳ chọn: chỉ dòng có đối ứng thuộc gốc Chi phí hoặc Thu nhập, cho mã 07).
Giá trị = `SUM` phát sinh trong kỳ của tài khoản lá thuộc nhóm (trừ nhóm và tài khoản bị loại), **bỏ** bút toán đầu kỳ (`is_opening`) và dòng kết chuyển, huỷ. Đây là `Closing − Opening` của các tài khoản bảng cân đối **ngoài bút toán đầu kỳ**: cùng luật với Cash Flow của ERPNext (`is_opening != "Yes"`).

#### 6.5.6 `tt99.cashDirect`: dòng tiền theo đối ứng

Tham số: `indicator` (mã số trong bảng 6.4.3), kỳ. Thuật toán: (1) chọn dòng sổ cái tiền (tài khoản thuộc nhóm `TT99-111` và `TT99-112`) trong kỳ, bỏ huỷ, kết chuyển, và bút toán đầu kỳ; (2) gom theo chứng từ; (3) nối các dòng đối ứng cùng chứng từ (không phải tiền) rồi phân loại theo bảng 6.4.3;
(4) phân bổ dòng thuế theo tỷ lệ; (5) cộng theo mã và chiều. Trả `details` = chứng từ cấu thành (500 đầu). Phần "Chưa phân loại" cộng riêng để dòng kiểm.
Trần: số dòng tiền quét tối đa 500.000; vượt thì chạy nền. Chỉ mục: `gle_report_account_order` cho dòng tiền (chọn theo tài khoản và ngày) và chỉ mục theo `(voucher_type, voucher_no)` đã có để nối đối ứng; số câu 3 cố định.

#### 6.5.7 Ba nguồn nhỏ

- **`tt99.fxRevaluation`** (`scope` = `cash` hoặc `nonCash`; `kind` = `gain` hoặc `loss`): dòng sổ cái của chứng từ **Đánh giá lại tỷ giá** (B17, ngoại tệ GĐ2) trên tài khoản 515 và 635; `cash` là phần của tài khoản thuộc nhóm tiền (mã 61), `nonCash` là phần còn lại (mã 04). **Trước khi B17 xong, trả 0** và dòng ẩn.
- **`tt99.disposalGainLoss`**: lãi trừ lỗ thanh lý, nhượng bán TSCĐ, BĐSĐT, khoản đầu tư: dòng `711`, `811`, `632` (tài khoản con) của chứng từ có dòng đối ứng thuộc `TT99-222`, `225`, `228`, `241`, `261`, `262`, `263`, `123`, `265`; kỳ báo cáo.
- **`tt99.profitBeforeTax`**: giá trị `ms_50` của khuôn B02 chạy cùng kỳ (engine gọi lại chính nó, không đọc trùng: kết quả B02 dùng chung trong một lần chạy).

### 6.6 Bảng gán `account_category` cho từng tài khoản (quyết định của điều phối, mục 4)

Hai bảng. Bảng 1 là **danh sách nhóm** (`account_category`, mục 6.1 của tài liệu khuôn): một nhóm cho mỗi chỉ tiêu lá của B01 và B02, cộng ba nhóm đặc biệt của B03. Tên nhóm có dạng `TT99-<mã chỉ tiêu> <tên>` (hoặc `TT99-B02-<mã> ...` cho B02, `TT99-B03DT`, `TT99-B03TC`, `TT99-B03LV`).
Bảng 2 là **bảng gán** của từng tài khoản lá trong `server/accounting/charts/vn_tt99_2025.json` (156 tài khoản lá; nhóm cha **không gán**, con kế thừa nhóm cha khi chưa tự có nhóm, mục 5.3); B16 điền khoá `account_category` vào các nút của tệp này (`chart.ts:58` đã đọc khoá).
Có **139** tài khoản lá được gán và **17** tài khoản không gán (lý do ở bảng).

**Bảng 1. Nhóm tài khoản (`account_category`)** (108 nhóm):

| `account_category_name`                                                      | `root_type` | Tài khoản gán mặc định                                               |
| ---------------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------- |
| `TT99-111 Tiền`                                                              | Asset       | 111, 112, 113                                                        |
| `TT99-112 Các khoản tương đương tiền`                                        | Asset       | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-121 Chứng khoán kinh doanh`                                            | Asset       | 121                                                                  |
| `TT99-122 Dự phòng giảm giá chứng khoán kinh doanh`                          | Asset       | 2291                                                                 |
| `TT99-123 Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn`                          | Asset       | 1281, 1282, 1283, 1288                                               |
| `TT99-124 Dự phòng đầu tư nắm giữ đến ngày đáo hạn ngắn hạn`                 | Asset       | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-125 Đầu tư ngắn hạn khác`                                              | Asset       | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-126 Dự phòng tổn thất các khoản đầu tư ngắn hạn khác`                  | Asset       | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-131 Phải thu của khách hàng`                                           | Asset       | 131                                                                  |
| `TT99-133 Phải thu nội bộ`                                                   | Asset       | 1362, 1363, 1368                                                     |
| `TT99-135 Phải thu khác`                                                     | Asset       | 141, 244, 1388                                                       |
| `TT99-134 Phải thu theo tiến độ hợp đồng xây dựng`                           | Asset       | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-136 Dự phòng phải thu khó đòi`                                         | Asset       | 2293                                                                 |
| `TT99-137 Tài sản thiếu chờ xử lý`                                           | Asset       | 1381                                                                 |
| `TT99-141 Hàng tồn kho`                                                      | Asset       | 151, 152, 153, 154, 155, 156, 157, 158                               |
| `TT99-142 Dự phòng giảm giá hàng tồn kho`                                    | Asset       | 2294                                                                 |
| `TT99-151 Súc vật nuôi lấy sản phẩm một lần ngắn hạn`                        | Asset       | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-152 Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần ngắn hạn`          | Asset       | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-153 Dự phòng tổn thất tài sản sinh học ngắn hạn`                       | Asset       | 2295                                                                 |
| `TT99-161 Chi phí chờ phân bổ`                                               | Asset       | 242                                                                  |
| `TT99-162 Thuế GTGT được khấu trừ`                                           | Asset       | 1331, 1332                                                           |
| `TT99-163 Thuế và các khoản khác phải thu Nhà nước`                          | Asset       | 1383                                                                 |
| `TT99-164 Giao dịch mua bán lại trái phiếu Chính phủ`                        | Asset       | 171                                                                  |
| `TT99-165 Tài sản ngắn hạn khác`                                             | Asset       | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-213 Vốn kinh doanh ở đơn vị trực thuộc`                                | Asset       | 1361                                                                 |
| `TT99-222 Tài sản cố định hữu hình, nguyên giá`                              | Asset       | 211                                                                  |
| `TT99-223 Hao mòn TSCĐ hữu hình`                                             | Asset       | 2141                                                                 |
| `TT99-225 Tài sản cố định thuê tài chính, nguyên giá`                        | Asset       | 212                                                                  |
| `TT99-226 Hao mòn TSCĐ thuê tài chính`                                       | Asset       | 2142                                                                 |
| `TT99-228 Tài sản cố định vô hình, nguyên giá`                               | Asset       | 213                                                                  |
| `TT99-229 Hao mòn TSCĐ vô hình`                                              | Asset       | 2143                                                                 |
| `TT99-232 Súc vật nuôi cho sản phẩm định kỳ chưa đến giai đoạn trưởng thành` | Asset       | 21511                                                                |
| `TT99-234 Súc vật nuôi cho sản phẩm định kỳ trưởng thành, nguyên giá`        | Asset       | 215121                                                               |
| `TT99-235 Súc vật nuôi cho sản phẩm định kỳ trưởng thành, khấu hao lũy kế`   | Asset       | 215122                                                               |
| `TT99-236 Súc vật nuôi lấy sản phẩm một lần dài hạn`                         | Asset       | 2152                                                                 |
| `TT99-237 Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần dài hạn`           | Asset       | 2153                                                                 |
| `TT99-238 Dự phòng tổn thất tài sản sinh học dài hạn`                        | Asset       | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-241 Bất động sản đầu tư, nguyên giá`                                   | Asset       | 217                                                                  |
| `TT99-242 Bất động sản đầu tư, hao mòn lũy kế`                               | Asset       | 2147                                                                 |
| `TT99-251 Chi phí sản xuất, kinh doanh dở dang dài hạn`                      | Asset       | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-252 Chi phí xây dựng cơ bản dở dang`                                   | Asset       | 2411, 2412, 2413, 2414                                               |
| `TT99-261 Đầu tư vào công ty con`                                            | Asset       | 221                                                                  |
| `TT99-262 Đầu tư vào công ty liên doanh, liên kết`                           | Asset       | 222                                                                  |
| `TT99-263 Đầu tư góp vốn vào đơn vị khác`                                    | Asset       | 2281                                                                 |
| `TT99-264 Dự phòng tổn thất đầu tư vào đơn vị khác dài hạn`                  | Asset       | 2292                                                                 |
| `TT99-265 Đầu tư nắm giữ đến ngày đáo hạn dài hạn`                           | Asset       | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-266 Dự phòng đầu tư nắm giữ đến ngày đáo hạn dài hạn`                  | Asset       | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-271 Chi phí chờ phân bổ dài hạn`                                       | Asset       | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-272 Tài sản thuế thu nhập hoãn lại`                                    | Asset       | 243                                                                  |
| `TT99-273 Thiết bị, vật tư, phụ tùng thay thế dài hạn`                       | Asset       | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-274 Tài sản dài hạn khác`                                              | Asset       | 2288                                                                 |
| `TT99-311 Phải trả người bán`                                                | Liability   | 331                                                                  |
| `TT99-313 Phải trả cổ tức, lợi nhuận`                                        | Liability   | 332                                                                  |
| `TT99-314 Thuế và các khoản phải nộp Nhà nước`                               | Liability   | 3332, 3333, 3334, 3335, 3336, 3337, 3339, 33311, 33312, 33381, 33382 |
| `TT99-315 Phải trả người lao động`                                           | Liability   | 334                                                                  |
| `TT99-316 Chi phí phải trả`                                                  | Liability   | 335                                                                  |
| `TT99-317 Phải trả nội bộ`                                                   | Liability   | 3362, 3363, 3368                                                     |
| `TT99-318 Thanh toán theo tiến độ hợp đồng xây dựng`                         | Liability   | 337                                                                  |
| `TT99-319 Doanh thu chờ phân bổ`                                             | Liability   | 3387                                                                 |
| `TT99-320 Phải trả, phải nộp khác`                                           | Liability   | 344, 3381, 3382, 3383, 3384, 3386, 33881                             |
| `TT99-321 Vay và nợ thuê tài chính, trái phiếu thường`                       | Liability   | 3411, 3412, 3431                                                     |
| `TT99-322 Dự phòng phải trả`                                                 | Liability   | 3521, 3522, 3523, 3525                                               |
| `TT99-323 Quỹ khen thưởng, phúc lợi`                                         | Liability   | 3531, 3532, 3533, 3534                                               |
| `TT99-324 Quỹ bình ổn giá`                                                   | Liability   | 357                                                                  |
| `TT99-325 Giao dịch mua bán lại trái phiếu Chính phủ (bên bán)`              | Liability   | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-335 Phải trả nội bộ về vốn kinh doanh`                                 | Liability   | 3361                                                                 |
| `TT99-340 Trái phiếu chuyển đổi`                                             | Liability   | 3432                                                                 |
| `TT99-341 Cổ phiếu ưu đãi phân loại là nợ phải trả`                          | Liability   | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-342 Thuế thu nhập hoãn lại phải trả`                                   | Liability   | 347                                                                  |
| `TT99-344 Quỹ phát triển khoa học và công nghệ`                              | Liability   | 3561, 3562                                                           |
| `TT99-411a Cổ phiếu phổ thông có quyền biểu quyết`                           | Equity      | 41111                                                                |
| `TT99-411b Cổ phiếu ưu đãi`                                                  | Equity      | 41112                                                                |
| `TT99-412 Thặng dư vốn`                                                      | Equity      | 4112                                                                 |
| `TT99-413 Quyền chọn chuyển đổi trái phiếu`                                  | Equity      | 4113                                                                 |
| `TT99-414 Vốn khác của chủ sở hữu`                                           | Equity      | 4118                                                                 |
| `TT99-415 Cổ phiếu mua lại của chính mình`                                   | Equity      | 419                                                                  |
| `TT99-416 Chênh lệch đánh giá lại tài sản`                                   | Equity      | 412                                                                  |
| `TT99-417 Chênh lệch tỷ giá hối đoái`                                        | Equity      | 413                                                                  |
| `TT99-418 Quỹ đầu tư phát triển`                                             | Equity      | 414                                                                  |
| `TT99-419 Quỹ khác thuộc vốn chủ sở hữu`                                     | Equity      | 418                                                                  |
| `TT99-420a LNST chưa phân phối lũy kế đến cuối kỳ trước`                     | Equity      | 4211                                                                 |
| `TT99-420b LNST chưa phân phối kỳ này`                                       | Equity      | 4212                                                                 |
| `TT99-214 Phải thu nội bộ dài hạn`                                           | Asset       | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-215 Phải thu dài hạn khác`                                             | Asset       | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-216 Dự phòng phải thu dài hạn khó đòi`                                 | Asset       | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-333 Thuế và các khoản phải nộp Nhà nước dài hạn`                       | Liability   | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-334 Chi phí phải trả dài hạn`                                          | Liability   | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-336 Phải trả nội bộ dài hạn`                                           | Liability   | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-337 Doanh thu chờ phân bổ dài hạn`                                     | Liability   | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-338 Phải trả dài hạn khác`                                             | Liability   | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-339 Vay và nợ thuê tài chính dài hạn`                                  | Liability   | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-343 Dự phòng phải trả dài hạn`                                         | Liability   | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-B03DT Phải thu, phải trả hoạt động đầu tư`                             | Asset       | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-B03TC Phải thu, phải trả hoạt động tài chính`                          | Liability   | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-B03LV Lãi vay phải trả`                                                | Liability   | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-B02-01 Doanh thu bán hàng và cung cấp dịch vụ`                         | Income      | 511                                                                  |
| `TT99-B02-02 Các khoản giảm trừ doanh thu`                                   | Income      | 521                                                                  |
| `TT99-B02-11 Giá vốn hàng bán`                                               | Expense     | 6321, 6322                                                           |
| `TT99-B02-21 Lãi lỗ bán, thanh lý bất động sản đầu tư`                       | Income      | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-B02-22 Doanh thu hoạt động tài chính`                                  | Income      | 515                                                                  |
| `TT99-B02-23 Chi phí tài chính`                                              | Expense     | 635                                                                  |
| `TT99-B02-24 Chi phí đi vay`                                                 | Expense     | không có (chỉ gán cho tài khoản con do công ty tạo)                  |
| `TT99-B02-25 Chi phí bán hàng`                                               | Expense     | 6411, 6412, 6413, 6414, 6415, 6417, 6418                             |
| `TT99-B02-26 Chi phí quản lý doanh nghiệp`                                   | Expense     | 6421, 6422, 6423, 6424, 6425, 6426, 6427, 6428                       |
| `TT99-B02-31 Thu nhập khác`                                                  | Income      | 711                                                                  |
| `TT99-B02-32 Chi phí khác`                                                   | Expense     | 811                                                                  |
| `TT99-B02-51 Chi phí thuế TNDN hiện hành`                                    | Expense     | 82111, 82112                                                         |
| `TT99-B02-52 Chi phí thuế TNDN hoãn lại`                                     | Expense     | 8212                                                                 |

**Bảng 2. Gán từng tài khoản lá.** Cột "Căn cứ" trỏ **hướng dẫn lập chỉ tiêu** ở Phụ lục IV của Thông tư 99/2025/TT-BTC (nguồn ở mục 6.1). Tên tài khoản theo Phụ lục II đã nạp trong `vn_tt99_2025.json`.

| Tài khoản (lá) | Tên trong `vn_tt99_2025.json`                                                                  | `account_category`                                                           | Chỉ tiêu dùng nhóm này                              | Căn cứ trong Thông tư 99/2025/TT-BTC                                                                |
| -------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 111            | Tiền mặt                                                                                       | `TT99-111 Tiền`                                                              | 111; 110                                            | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 111                                                          |
| 112            | Tiền gửi không kỳ hạn                                                                          | `TT99-111 Tiền`                                                              | 111; 110                                            | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 111                                                          |
| 113            | Tiền đang chuyển                                                                               | `TT99-111 Tiền`                                                              | 111; 110                                            | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 111                                                          |
| 121            | Chứng khoán kinh doanh                                                                         | `TT99-121 Chứng khoán kinh doanh`                                            | 121; B03: 13                                        | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 121                                                          |
| 1281           | Tiền gửi có kỳ hạn                                                                             | `TT99-123 Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn`                          | 123; con 1281 ≤ 3 tháng gán 112; > 12 tháng gán 265 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 112, 123, 265                                                |
| 1282           | Trái phiếu                                                                                     | `TT99-123 Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn`                          | 123; con dài hạn gán 265                            | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 123, 265                                                     |
| 1283           | Cho vay                                                                                        | `TT99-123 Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn`                          | 123; con dài hạn gán 265                            | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 123, 265                                                     |
| 1288           | Các khoản đầu tư khác nắm giữ đến ngày đáo hạn                                                 | `TT99-123 Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn`                          | 123; con dài hạn gán 265                            | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 123, 265                                                     |
| 131            | Phải thu của khách hàng                                                                        | `TT99-131 Phải thu của khách hàng`                                           | 131, 211 (dư Nợ); 312, 332 (dư Có)                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 131, 211, 312, 332                                           |
| 1331           | Thuế GTGT được khấu trừ của hàng hóa, dịch vụ                                                  | `TT99-162 Thuế GTGT được khấu trừ`                                           | 162                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 162                                                          |
| 1332           | Thuế GTGT được khấu trừ của TSCĐ                                                               | `TT99-162 Thuế GTGT được khấu trừ`                                           | 162                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 162                                                          |
| 1361           | Vốn kinh doanh ở đơn vị trực thuộc                                                             | `TT99-213 Vốn kinh doanh ở đơn vị trực thuộc`                                | 213                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 213                                                          |
| 1362           | Phải thu nội bộ về chênh lệch tỷ giá                                                           | `TT99-133 Phải thu nội bộ`                                                   | 133; 214 (dài hạn)                                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 133, 214                                                     |
| 1363           | Phải thu nội bộ về chi phí đi vay đủ điều kiện được vốn hoá                                    | `TT99-133 Phải thu nội bộ`                                                   | 133; 214 (dài hạn)                                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 133, 214                                                     |
| 1368           | Phải thu nội bộ khác                                                                           | `TT99-133 Phải thu nội bộ`                                                   | 133; 214 (dài hạn)                                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 133, 214                                                     |
| 1381           | Tài sản thiếu chờ xử lý                                                                        | `TT99-137 Tài sản thiếu chờ xử lý`                                           | 137                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 137                                                          |
| 1383           | Thuế TTĐB của hàng nhập khẩu                                                                   | `TT99-163 Thuế và các khoản khác phải thu Nhà nước`                          | 163                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 163                                                          |
| 1388           | Phải thu khác                                                                                  | `TT99-135 Phải thu khác`                                                     | 135; 215 (dài hạn)                                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 135, 215                                                     |
| 141            | Tạm ứng                                                                                        | `TT99-135 Phải thu khác`                                                     | 135; 215 (dài hạn)                                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 135, 215                                                     |
| 151            | Hàng mua đang đi đường                                                                         | `TT99-141 Hàng tồn kho`                                                      | 141; B03: 10                                        | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 141                                                          |
| 152            | Nguyên liệu, vật liệu                                                                          | `TT99-141 Hàng tồn kho`                                                      | 141; B03: 10                                        | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 141                                                          |
| 153            | Công cụ, dụng cụ                                                                               | `TT99-141 Hàng tồn kho`                                                      | 141; con thiết bị, phụ tùng dài hạn gán 273         | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 141, 273                                                     |
| 154            | Chi phí sản xuất, kinh doanh dở dang                                                           | `TT99-141 Hàng tồn kho`                                                      | 141; con dài hạn gán 251                            | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 141, 251                                                     |
| 155            | Sản phẩm                                                                                       | `TT99-141 Hàng tồn kho`                                                      | 141; B03: 10                                        | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 141                                                          |
| 156            | Hàng hóa                                                                                       | `TT99-141 Hàng tồn kho`                                                      | 141; B03: 10                                        | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 141                                                          |
| 157            | Hàng gửi đi bán                                                                                | `TT99-141 Hàng tồn kho`                                                      | 141; B03: 10                                        | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 141                                                          |
| 158            | Nguyên liệu, vật tư tại kho bảo thuế                                                           | `TT99-141 Hàng tồn kho`                                                      | 141; B03: 10                                        | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 141                                                          |
| 171            | Giao dịch mua, bán lại trái phiếu chính phủ                                                    | `TT99-164 Giao dịch mua bán lại trái phiếu Chính phủ`                        | 164 (dư Nợ); 325 (dư Có)                            | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 164, 325                                                     |
| 211            | Tài sản cố định hữu hình                                                                       | `TT99-222 Tài sản cố định hữu hình, nguyên giá`                              | 222                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 222                                                          |
| 212            | Tài sản cố định thuê tài chính                                                                 | `TT99-225 Tài sản cố định thuê tài chính, nguyên giá`                        | 225                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 225                                                          |
| 213            | Tài sản cố định vô hình                                                                        | `TT99-228 Tài sản cố định vô hình, nguyên giá`                               | 228                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 228                                                          |
| 2141           | Hao mòn TSCĐ hữu hình                                                                          | `TT99-223 Hao mòn TSCĐ hữu hình`                                             | 223                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 223                                                          |
| 2142           | Hao mòn TSCĐ thuê tài chính                                                                    | `TT99-226 Hao mòn TSCĐ thuê tài chính`                                       | 226                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 226                                                          |
| 2143           | Hao mòn TSCĐ vô hình                                                                           | `TT99-229 Hao mòn TSCĐ vô hình`                                              | 229                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 229                                                          |
| 2147           | Hao mòn BĐSĐT                                                                                  | `TT99-242 Bất động sản đầu tư, hao mòn lũy kế`                               | 242                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 242                                                          |
| 21511          | Súc vật nuôi cho sản phẩm định kỳ chưa đạt đến giai đoạn trưởng thành                          | `TT99-232 Súc vật nuôi cho sản phẩm định kỳ chưa đến giai đoạn trưởng thành` | 232                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 232                                                          |
| 215121         | Nguyên giá                                                                                     | `TT99-234 Súc vật nuôi cho sản phẩm định kỳ trưởng thành, nguyên giá`        | 234                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 234                                                          |
| 215122         | Giá trị khấu hao lũy kế                                                                        | `TT99-235 Súc vật nuôi cho sản phẩm định kỳ trưởng thành, khấu hao lũy kế`   | 235                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 235                                                          |
| 2152           | Súc vật nuôi lấy sản phẩm một lần                                                              | `TT99-236 Súc vật nuôi lấy sản phẩm một lần dài hạn`                         | 236; con ngắn hạn gán 151                           | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 151, 236                                                     |
| 2153           | Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần                                                | `TT99-237 Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần dài hạn`           | 237; con ngắn hạn gán 152                           | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 152, 237                                                     |
| 217            | Bất động sản đầu tư                                                                            | `TT99-241 Bất động sản đầu tư, nguyên giá`                                   | 241                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 241                                                          |
| 221            | Đầu tư vào công ty con                                                                         | `TT99-261 Đầu tư vào công ty con`                                            | 261                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 261                                                          |
| 222            | Đầu tư vào công ty liên doanh, liên kết                                                        | `TT99-262 Đầu tư vào công ty liên doanh, liên kết`                           | 262                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 262                                                          |
| 2281           | Đầu tư góp vốn vào đơn vị khác                                                                 | `TT99-263 Đầu tư góp vốn vào đơn vị khác`                                    | 263                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 263                                                          |
| 2288           | Đầu tư khác                                                                                    | `TT99-274 Tài sản dài hạn khác`                                              | 274; con ngắn hạn gán 165                           | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 165, 274                                                     |
| 2291           | Dự phòng giảm giá chứng khoán kinh doanh                                                       | `TT99-122 Dự phòng giảm giá chứng khoán kinh doanh`                          | 122                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 122                                                          |
| 2292           | Dự phòng tổn thất đầu tư vào đơn vị khác                                                       | `TT99-264 Dự phòng tổn thất đầu tư vào đơn vị khác dài hạn`                  | 264; con gán 124, 126, 266                          | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 124, 126, 264, 266                                           |
| 2293           | Dự phòng phải thu khó đòi                                                                      | `TT99-136 Dự phòng phải thu khó đòi`                                         | 136; con dài hạn gán 216                            | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 136, 216                                                     |
| 2294           | Dự phòng giảm giá hàng tồn kho                                                                 | `TT99-142 Dự phòng giảm giá hàng tồn kho`                                    | 142; con gán 251, 273 (trừ vào chỉ tiêu đó)         | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 142, 251, 273                                                |
| 2295           | Dự phòng tổn thất tài sản sinh học                                                             | `TT99-153 Dự phòng tổn thất tài sản sinh học ngắn hạn`                       | 153; con dài hạn gán 238                            | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 153, 238                                                     |
| 2411           | Mua sắm TSCĐ                                                                                   | `TT99-252 Chi phí xây dựng cơ bản dở dang`                                   | 252                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 252                                                          |
| 2412           | Xây dựng cơ bản                                                                                | `TT99-252 Chi phí xây dựng cơ bản dở dang`                                   | 252                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 252                                                          |
| 2413           | Sửa chữa, bảo dưỡng định kỳ TSCĐ                                                               | `TT99-252 Chi phí xây dựng cơ bản dở dang`                                   | 252                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 252                                                          |
| 2414           | Nâng cấp, cải tạo TSCĐ                                                                         | `TT99-252 Chi phí xây dựng cơ bản dở dang`                                   | 252                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 252                                                          |
| 242            | Chi phí chờ phân bổ                                                                            | `TT99-161 Chi phí chờ phân bổ`                                               | 161; con dài hạn gán 271                            | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 161, 271                                                     |
| 243            | Tài sản thuế thu nhập hoãn lại                                                                 | `TT99-272 Tài sản thuế thu nhập hoãn lại`                                    | 272                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 272                                                          |
| 244            | Ký quỹ, ký cược                                                                                | `TT99-135 Phải thu khác`                                                     | 135; 215 (dài hạn)                                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 135, 215, 274                                                |
| 331            | Phải trả cho người bán                                                                         | `TT99-311 Phải trả người bán`                                                | 311, 331 (dư Có); 132, 212 (dư Nợ)                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 311, 331, 132, 212                                           |
| 332            | Phải trả cổ tức, lợi nhuận                                                                     | `TT99-313 Phải trả cổ tức, lợi nhuận`                                        | 313                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 313                                                          |
| 33311          | Thuế GTGT đầu ra                                                                               | `TT99-314 Thuế và các khoản phải nộp Nhà nước`                               | 314; 333 (dài hạn); 163 (dư Nợ)                     | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 314, 333, 163                                                |
| 33312          | Thuế GTGT hàng nhập khẩu                                                                       | `TT99-314 Thuế và các khoản phải nộp Nhà nước`                               | 314; 333 (dài hạn); 163 (dư Nợ)                     | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 314, 333, 163                                                |
| 3332           | Thuế tiêu thụ đặc biệt                                                                         | `TT99-314 Thuế và các khoản phải nộp Nhà nước`                               | 314; 333 (dài hạn); 163 (dư Nợ)                     | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 314, 333, 163                                                |
| 3333           | Thuế xuất, nhập khẩu                                                                           | `TT99-314 Thuế và các khoản phải nộp Nhà nước`                               | 314; 333 (dài hạn); 163 (dư Nợ)                     | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 314, 333, 163                                                |
| 3334           | Thuế thu nhập doanh nghiệp                                                                     | `TT99-314 Thuế và các khoản phải nộp Nhà nước`                               | 314; 333 (dài hạn); 163 (dư Nợ)                     | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 314, 333, 163                                                |
| 3335           | Thuế thu nhập cá nhân                                                                          | `TT99-314 Thuế và các khoản phải nộp Nhà nước`                               | 314; 333 (dài hạn); 163 (dư Nợ)                     | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 314, 333, 163                                                |
| 3336           | Thuế tài nguyên                                                                                | `TT99-314 Thuế và các khoản phải nộp Nhà nước`                               | 314; 333 (dài hạn); 163 (dư Nợ)                     | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 314, 333, 163                                                |
| 3337           | Thuế nhà đất, tiền thuê đất                                                                    | `TT99-314 Thuế và các khoản phải nộp Nhà nước`                               | 314; 333 (dài hạn); 163 (dư Nợ)                     | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 314, 333, 163                                                |
| 33381          | Thuế bảo vệ môi trường                                                                         | `TT99-314 Thuế và các khoản phải nộp Nhà nước`                               | 314; 333 (dài hạn); 163 (dư Nợ)                     | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 314, 333, 163                                                |
| 33382          | Các loại thuế khác                                                                             | `TT99-314 Thuế và các khoản phải nộp Nhà nước`                               | 314; 333 (dài hạn); 163 (dư Nợ)                     | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 314, 333, 163                                                |
| 3339           | Phí, lệ phí và các khoản phải nộp khác                                                         | `TT99-314 Thuế và các khoản phải nộp Nhà nước`                               | 314; 333 (dài hạn); 163 (dư Nợ)                     | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 314, 333, 163                                                |
| 334            | Phải trả người lao động                                                                        | `TT99-315 Phải trả người lao động`                                           | 315 (dư Có); 135, 215 (dư Nợ)                       | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 315, 135, 215                                                |
| 335            | Chi phí phải trả                                                                               | `TT99-316 Chi phí phải trả`                                                  | 316; 334 (dài hạn)                                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 316, 334                                                     |
| 3361           | Phải trả nội bộ về vốn kinh doanh                                                              | `TT99-335 Phải trả nội bộ về vốn kinh doanh`                                 | 335                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 335                                                          |
| 3362           | Phải trả nội bộ về chênh lệch tỷ giá                                                           | `TT99-317 Phải trả nội bộ`                                                   | 317; 336 (dài hạn)                                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 317, 336                                                     |
| 3363           | Phải trả nội bộ về chi phí đi vay đủ điều kiện được vốn hoá                                    | `TT99-317 Phải trả nội bộ`                                                   | 317; 336 (dài hạn)                                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 317, 336                                                     |
| 3368           | Phải trả nội bộ khác                                                                           | `TT99-317 Phải trả nội bộ`                                                   | 317; 336 (dài hạn)                                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 317, 336                                                     |
| 337            | Thanh toán theo tiến độ hợp đồng xây dựng                                                      | `TT99-318 Thanh toán theo tiến độ hợp đồng xây dựng`                         | 318 (dư Có); 134 (dư Nợ)                            | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 318, 134                                                     |
| 3381           | Tài sản thừa chờ giải quyết                                                                    | `TT99-320 Phải trả, phải nộp khác`                                           | 320; 338 (dài hạn); 135, 215 (dư Nợ)                | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 320, 338                                                     |
| 3382           | Kinh phí công đoàn                                                                             | `TT99-320 Phải trả, phải nộp khác`                                           | 320; 338 (dài hạn); 135, 215 (dư Nợ)                | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 320, 338                                                     |
| 3383           | Bảo hiểm xã hội                                                                                | `TT99-320 Phải trả, phải nộp khác`                                           | 320; 338 (dài hạn); 135, 215 (dư Nợ)                | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 320, 338                                                     |
| 3384           | Bảo hiểm y tế                                                                                  | `TT99-320 Phải trả, phải nộp khác`                                           | 320; 338 (dài hạn); 135, 215 (dư Nợ)                | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 320, 338                                                     |
| 3386           | Bảo hiểm thất nghiệp                                                                           | `TT99-320 Phải trả, phải nộp khác`                                           | 320; 338 (dài hạn); 135, 215 (dư Nợ)                | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 320, 338                                                     |
| 3387           | Doanh thu chờ phân bổ                                                                          | `TT99-319 Doanh thu chờ phân bổ`                                             | 319; 337 (dài hạn)                                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 319, 337                                                     |
| 33881          | Các khoản phải trả, phải nộp khác                                                              | `TT99-320 Phải trả, phải nộp khác`                                           | 320; 338 (dài hạn); 135, 215 (dư Nợ)                | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 320, 338                                                     |
| 33882          | Tài khoản tạm đầu kỳ                                                                           | (không gán)                                                                  | không có                                            | Tài khoản tạm đầu kỳ (loại Temporary): phải về 0 sau khi nhập số đầu kỳ; B16 cảnh báo nếu còn số dư |
| 3411           | Các khoản đi vay                                                                               | `TT99-321 Vay và nợ thuê tài chính, trái phiếu thường`                       | 321; 339 (dài hạn)                                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 321, 339                                                     |
| 3412           | Nợ thuê tài chính                                                                              | `TT99-321 Vay và nợ thuê tài chính, trái phiếu thường`                       | 321; 339 (dài hạn)                                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 321, 339                                                     |
| 3431           | Trái phiếu thường                                                                              | `TT99-321 Vay và nợ thuê tài chính, trái phiếu thường`                       | 321; 339 (dài hạn)                                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 321, 339                                                     |
| 3432           | Trái phiếu chuyển đổi                                                                          | `TT99-340 Trái phiếu chuyển đổi`                                             | 340                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 340                                                          |
| 344            | Nhận ký quỹ, ký cược                                                                           | `TT99-320 Phải trả, phải nộp khác`                                           | 320; 338 (dài hạn)                                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 320, 338                                                     |
| 347            | Thuế thu nhập hoãn lại phải trả                                                                | `TT99-342 Thuế thu nhập hoãn lại phải trả`                                   | 342                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 342                                                          |
| 3521           | Dự phòng bảo hành sản phẩm, hàng hóa                                                           | `TT99-322 Dự phòng phải trả`                                                 | 322; 343 (dài hạn)                                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 322, 343                                                     |
| 3522           | Dự phòng bảo hành công trình xây dựng                                                          | `TT99-322 Dự phòng phải trả`                                                 | 322; 343 (dài hạn)                                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 322, 343                                                     |
| 3523           | Dự phòng tái cơ cấu doanh nghiệp                                                               | `TT99-322 Dự phòng phải trả`                                                 | 322; 343 (dài hạn)                                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 322, 343                                                     |
| 3525           | Dự phòng phải trả khác                                                                         | `TT99-322 Dự phòng phải trả`                                                 | 322; 343 (dài hạn)                                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 322, 343                                                     |
| 3531           | Quỹ khen thưởng                                                                                | `TT99-323 Quỹ khen thưởng, phúc lợi`                                         | 323                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 323                                                          |
| 3532           | Quỹ phúc lợi                                                                                   | `TT99-323 Quỹ khen thưởng, phúc lợi`                                         | 323                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 323                                                          |
| 3533           | Quỹ phúc lợi đã hình thành TSCĐ                                                                | `TT99-323 Quỹ khen thưởng, phúc lợi`                                         | 323                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 323                                                          |
| 3534           | Quỹ thưởng ban quản lý điều hành công ty                                                       | `TT99-323 Quỹ khen thưởng, phúc lợi`                                         | 323                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 323                                                          |
| 3561           | Quỹ phát triển khoa học và công nghệ                                                           | `TT99-344 Quỹ phát triển khoa học và công nghệ`                              | 344                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 344                                                          |
| 3562           | Quỹ phát triển khoa học và công nghệ đã hình thành tài sản                                     | `TT99-344 Quỹ phát triển khoa học và công nghệ`                              | 344                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 344                                                          |
| 357            | Quỹ bình ổn giá                                                                                | `TT99-324 Quỹ bình ổn giá`                                                   | 324                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 324                                                          |
| 41111          | Cổ phiếu phổ thông có quyền biểu quyết                                                         | `TT99-411a Cổ phiếu phổ thông có quyền biểu quyết`                           | 411a; 411                                           | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 411a                                                         |
| 41112          | Cổ phiếu ưu đãi                                                                                | `TT99-411b Cổ phiếu ưu đãi`                                                  | 411b; 411 (con phân loại nợ: gán 341)               | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 411b, 341                                                    |
| 4112           | Thặng dư vốn                                                                                   | `TT99-412 Thặng dư vốn`                                                      | 412                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 412                                                          |
| 4113           | Quyền chọn chuyển đổi trái phiếu                                                               | `TT99-413 Quyền chọn chuyển đổi trái phiếu`                                  | 413                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 413                                                          |
| 4118           | Vốn khác                                                                                       | `TT99-414 Vốn khác của chủ sở hữu`                                           | 414                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 414                                                          |
| 412            | Chênh lệch đánh giá lại tài sản                                                                | `TT99-416 Chênh lệch đánh giá lại tài sản`                                   | 416                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 416                                                          |
| 413            | Chênh lệch tỷ giá hối đoái                                                                     | `TT99-417 Chênh lệch tỷ giá hối đoái`                                        | 417 (dư Nợ ghi âm)                                  | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 417                                                          |
| 414            | Quỹ đầu tư phát triển                                                                          | `TT99-418 Quỹ đầu tư phát triển`                                             | 418                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 418                                                          |
| 418            | Các quỹ khác thuộc vốn chủ sở hữu                                                              | `TT99-419 Quỹ khác thuộc vốn chủ sở hữu`                                     | 419                                                 | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 419                                                          |
| 419            | Cổ phiếu mua lại của chính mình                                                                | `TT99-415 Cổ phiếu mua lại của chính mình`                                   | 415 (ghi âm)                                        | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 415                                                          |
| 4211           | Lợi nhuận sau thuế chưa phân phối lũy kế đến cuối năm trước                                    | `TT99-420a LNST chưa phân phối lũy kế đến cuối kỳ trước`                     | 420a                                                | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 420a                                                         |
| 4212           | Lợi nhuận sau thuế chưa phân phối năm nay                                                      | `TT99-420b LNST chưa phân phối kỳ này`                                       | 420b                                                | Phụ lục IV, B01-DN, hướng dẫn chỉ tiêu 420b                                                         |
| 911            | Xác định kết quả kinh doanh                                                                    | (không gán)                                                                  | không có                                            | Xác định kết quả: bút toán kết chuyển bị loại khỏi B02 (xem 6.3), không có chỉ tiêu riêng           |
| 511            | Doanh thu bán hàng và cung cấp dịch vụ                                                         | `TT99-B02-01 Doanh thu bán hàng và cung cấp dịch vụ`                         | 01                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 01                                                           |
| 515            | Doanh thu hoạt động tài chính                                                                  | `TT99-B02-22 Doanh thu hoạt động tài chính`                                  | 22                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 22                                                           |
| 521            | Các khoản giảm trừ doanh thu                                                                   | `TT99-B02-02 Các khoản giảm trừ doanh thu`                                   | 02                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 02                                                           |
| 711            | Thu nhập khác                                                                                  | `TT99-B02-31 Thu nhập khác`                                                  | 31                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 31                                                           |
| 621            | Chi phí nguyên liệu, vật liệu trực tiếp                                                        | (không gán)                                                                  | không có                                            | Chi phí sản xuất: kết chuyển sang 154 (rồi 632) trước khi lập B02; không có chỉ tiêu riêng          |
| 622            | Chi phí nhân công trực tiếp                                                                    | (không gán)                                                                  | không có                                            | như 621                                                                                             |
| 6231           | Chi phí nhân công                                                                              | (không gán)                                                                  | không có                                            | như 621                                                                                             |
| 6232           | Chi phí vật liệu                                                                               | (không gán)                                                                  | không có                                            | như 621                                                                                             |
| 6233           | Chi phí dụng cụ sản xuất                                                                       | (không gán)                                                                  | không có                                            | như 621                                                                                             |
| 6234           | Chi phí khấu hao máy thi công                                                                  | (không gán)                                                                  | không có                                            | như 621                                                                                             |
| 6237           | Chi phí dịch vụ mua ngoài                                                                      | (không gán)                                                                  | không có                                            | như 621                                                                                             |
| 6238           | Chi phí bằng tiền khác                                                                         | (không gán)                                                                  | không có                                            | như 621                                                                                             |
| 6271           | Chi phí nhân viên phân xưởng                                                                   | (không gán)                                                                  | không có                                            | như 621                                                                                             |
| 6272           | Chi phí vật liệu                                                                               | (không gán)                                                                  | không có                                            | như 621                                                                                             |
| 6273           | Chi phí dụng cụ sản xuất                                                                       | (không gán)                                                                  | không có                                            | như 621                                                                                             |
| 6274           | Chi phí khấu hao TSCĐ                                                                          | (không gán)                                                                  | không có                                            | như 621                                                                                             |
| 6275           | Thuế, phí, lệ phí                                                                              | (không gán)                                                                  | không có                                            | như 621                                                                                             |
| 6277           | Chi phí dịch vụ mua ngoài                                                                      | (không gán)                                                                  | không có                                            | như 621                                                                                             |
| 6278           | Chi phí bằng tiền khác                                                                         | (không gán)                                                                  | không có                                            | như 621                                                                                             |
| 6321           | Giá vốn hàng bán (chi tiết)                                                                    | `TT99-B02-11 Giá vốn hàng bán`                                               | 11                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 11                                                           |
| 6322           | Chênh lệch giá trị kho                                                                         | `TT99-B02-11 Giá vốn hàng bán`                                               | 11                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 11                                                           |
| 635            | Chi phí tài chính                                                                              | `TT99-B02-23 Chi phí tài chính`                                              | 23; con chi phí lãi vay gán 24                      | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 23, 24                                                       |
| 6411           | Chi phí nhân viên                                                                              | `TT99-B02-25 Chi phí bán hàng`                                               | 25                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 25                                                           |
| 6412           | Chi phí vật liệu, bao bì                                                                       | `TT99-B02-25 Chi phí bán hàng`                                               | 25                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 25                                                           |
| 6413           | Chi phí dụng cụ, đồ dùng                                                                       | `TT99-B02-25 Chi phí bán hàng`                                               | 25                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 25                                                           |
| 6414           | Chi phí khấu hao TSCĐ                                                                          | `TT99-B02-25 Chi phí bán hàng`                                               | 25                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 25                                                           |
| 6415           | Thuế, phí, lệ phí                                                                              | `TT99-B02-25 Chi phí bán hàng`                                               | 25                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 25                                                           |
| 6417           | Chi phí dịch vụ mua ngoài                                                                      | `TT99-B02-25 Chi phí bán hàng`                                               | 25                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 25                                                           |
| 6418           | Chi phí bằng tiền khác                                                                         | `TT99-B02-25 Chi phí bán hàng`                                               | 25                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 25                                                           |
| 6421           | Chi phí nhân viên quản lý                                                                      | `TT99-B02-26 Chi phí quản lý doanh nghiệp`                                   | 26                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 26                                                           |
| 6422           | Chi phí vật liệu quản lý                                                                       | `TT99-B02-26 Chi phí quản lý doanh nghiệp`                                   | 26                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 26                                                           |
| 6423           | Chi phí đồ dùng văn phòng                                                                      | `TT99-B02-26 Chi phí quản lý doanh nghiệp`                                   | 26                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 26                                                           |
| 6424           | Chi phí khấu hao TSCĐ                                                                          | `TT99-B02-26 Chi phí quản lý doanh nghiệp`                                   | 26                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 26                                                           |
| 6425           | Thuế, phí và lệ phí                                                                            | `TT99-B02-26 Chi phí quản lý doanh nghiệp`                                   | 26                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 26                                                           |
| 6426           | Chi phí dự phòng                                                                               | `TT99-B02-26 Chi phí quản lý doanh nghiệp`                                   | 26                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 26                                                           |
| 6427           | Chi phí dịch vụ mua ngoài                                                                      | `TT99-B02-26 Chi phí quản lý doanh nghiệp`                                   | 26                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 26                                                           |
| 6428           | Chi phí bằng tiền khác                                                                         | `TT99-B02-26 Chi phí quản lý doanh nghiệp`                                   | 26                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 26                                                           |
| 811            | Chi phí khác                                                                                   | `TT99-B02-32 Chi phí khác`                                                   | 32                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 32                                                           |
| 82111          | Chi phí thuế thu nhập doanh nghiệp hiện hành theo quy định của Luật thuế thu nhập doanh nghiệp | `TT99-B02-51 Chi phí thuế TNDN hiện hành`                                    | 51                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 51                                                           |
| 82112          | Chi phí thuế thu nhập doanh nghiệp bổ sung theo quy định về thuế tối thiểu toàn cầu            | `TT99-B02-51 Chi phí thuế TNDN hiện hành`                                    | 51                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 51                                                           |
| 8212           | Chi phí thuế TNDN hoãn lại                                                                     | `TT99-B02-52 Chi phí thuế TNDN hoãn lại`                                     | 52                                                  | Phụ lục IV, B02-DN, hướng dẫn chỉ tiêu 52                                                           |

Ghi chú về bảng gán:

1. **Một tài khoản, một nhóm.** Chỉ tiêu cần hai cách đọc (ví dụ `131` vào mã 131, 211 theo hạn, và 312, 332 theo phía) dùng **cùng nhóm** với nguồn tuỳ biến (mục 6.5); chỉ tiêu cần tài khoản con khác nhóm (ngắn hạn, dài hạn) dùng **tài khoản con do công ty tạo** gán nhóm khác. Không tạo tài khoản con ở `vn_tt99_2025.json`.
2. **Chỗ hướng dẫn nhầm số hiệu** (đã đổi sang tài khoản đúng của `vn_tt99_2025.json`): hướng dẫn của AMIS ghi "TK 1281 – Đầu tư vào đơn vị khác" ở mã 125 và "TK 4112 – Cổ phiếu ưu đãi" ở mã 341 và 411b, "TK 4112 – Thặng dư vốn" ở mã 412, "TK 2292" cho nhiều dự phòng:
   chart có `4112 Thặng dư vốn` và `41112 Cổ phiếu ưu đãi`, nên 41112 vào `TT99-411b` và mã 341 (cổ phiếu ưu đãi phân loại là nợ phải trả) dùng **tài khoản con** của 41112 hoặc 3431 do công ty tạo (không có tài khoản mặc định). `1383` ghi "Thuế TNDN đã nộp thừa" ở hướng dẫn mã 163 nhưng chart ghi "Thuế TTĐB của hàng nhập khẩu": **giữ theo số hiệu** (1383 vào mã 163 đúng như hướng dẫn); ghi ở "Chỗ chưa chắc" 7.
3. **`2292` vào mã 264** (dự phòng đầu tư vào đơn vị khác dài hạn) mặc định; dự phòng đầu tư nắm giữ đến hạn (124 ngắn hạn, 266 dài hạn) và đầu tư khác (126) dùng **tài khoản con**. Tương tự `2294` mặc định vào 142; phần dự phòng của chi phí SXKD dở dang dài hạn (251) và thiết bị phụ tùng dài hạn (273) dùng tài khoản con gán nhóm `TT99-251`, `TT99-273` (trừ vào chỉ tiêu đó, đúng chữ hướng dẫn).
4. **`33882` Tài khoản tạm đầu kỳ** (loại `Temporary`) và **`911`** không gán: `33882` phải về 0 sau khi nhập số dư đầu kỳ (dòng kiểm B01 báo nếu không); `911` nằm trong `tt99.unclosedProfit`.
5. **Tài khoản `113` Tiền đang chuyển** gán `TT99-111` (hướng dẫn mã 111 gồm "Tài khoản 113 – Tiền đang chuyển") và cần loại `Cash` ở chart (mục 4.3).
6. Kiểm khi B16 xong: mọi tài khoản lá **có số dư hoặc phát sinh** mà không có nhóm (kể cả kế thừa) và không phải `621` đến `627`, `911`, `33882` thì **dòng kiểm** của B01 hoặc B02 báo; ca test duyệt đủ 156 tài khoản (mục 10).

### 6.7 Kiểm mã số và nguồn

- Mã số B01 (126 mã), B02 (21 mã), B03 gián tiếp (37 mã) và phần riêng của B03 trực tiếp (8 mã: 01 đến 07 và 20) trong các bảng trên **đã đối chiếu bằng chương trình** với văn bản mẫu Phụ lục IV đã trích (tập mã trích từ mẫu và tập mã của file này khớp từng mã, không thiếu, không thừa; cách kiểm ghi ở mục 10).
- Công thức tổng (ví dụ `100 = 110 + 120 + 130 + 140 + 150 + 160`, `280 = 100 + 200`, `440 = 300 + 400`, `10 = 01 − 02`, `20 = 10 − 11`, `30 = 20 + 21 + 22 − (23 + 25 + 26)`, `40 = 31 − 32`, `50 = 30 + 40`, `60 = 50 − 51 − 52`, `50 = 20 + 30 + 40` và `70 = 50 + 60 + 61` của B03) trích từ chính tên chỉ tiêu trong mẫu hoặc câu "Mã số X = ..." của hướng dẫn.

---

## 7. R8: Tờ khai thuế GTGT 01/GTGT

ERPNext **không có** tờ khai này (nó có "Sales Register", "Purchase Register" và, với Ấn Độ, GSTR); đây là phần Việt Nam, dựng từ dòng thuế hoá đơn mà GĐ1 đã làm cho **Bảng kê hoá đơn theo thuế suất** (`taxStatement`, `server/accounting/reports/tax-statement.ts`).

**Mẫu áp dụng:** mẫu 01/GTGT ban hành kèm Thông tư 89/2026/TT-BTC, dùng cho kỳ khai từ 01/7/2026 (có thêm các chỉ tiêu **[32b]** và **[34a]** so với mẫu của Thông tư 80/2021/TT-BTC; các chỉ tiêu [23a], [24a] nhập khẩu và [39a] bàn giao dự án vẫn có).
Nguồn đã đọc (không có bản mẫu chính thức dạng chữ; số liệu các chỉ tiêu đối chiếu giữa các nguồn): hướng dẫn kê khai từng chỉ tiêu https://www.ketoan.vn/ke-toan-thue/thue-gtgt/huong-dan-ke-khai-to-khai-thue-gtgt-chi-tiet/ (bản đã cập nhật theo Thông tư 89), https://thuvienphapluat.vn/phap-luat-doanh-nghiep/bai-viet/khai-thue-gtgt-thang-7-2026-mau-01-gtgt-thong-tu-89-hay-thong-tu-80-22821.html,
https://nguoitroly.com/05-thay-doi-chi-tieu-mau-to-khai-gtgt-so-01-gtgt-theo-thong-tu-89-2026-tt-btc-ra-sao.html, https://ketoan.ags-vina.com/2026/08/oi-chieu-toan-bo-chi-tieu-to-khai.html và https://asp.misa.vn/tt/kien-thuc/to-khai-thue-gtgt/. Xem "Chỗ chưa chắc" 8.

### 7.1 Bộ lọc

| fieldname      | Nhãn ERPNext (gần nhất) | Nhãn tiếng Việt | Kiểu                                                               | Mặc định                                                      | Bắt buộc | Hiện khi                                                                                        |
| -------------- | ----------------------- | --------------- | ------------------------------------------------------------------ | ------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------- |
| `period_kind`  | (không có)              | Kỳ khai         | Chọn: Tháng, Quý                                                   | theo thiết lập công ty (`vatFilingPeriod`; chưa có thì Tháng) | có       | luôn                                                                                            |
| `period`       | From Date, To Date      | Kỳ              | Tháng hoặc quý (ô kỳ ở hàng tham số, accounting-ui.md "Làm lại 3") | kỳ trước kỳ hiện tại                                          | có       | luôn                                                                                            |
| `amendment`    | (không có)              | Lần khai        | Chọn: Chính thức, Bổ sung lần 1, 2, ...                            | Chính thức                                                    | có       | luôn                                                                                            |
| `cost_centers` | Cost Center             | Bộ phận         | Chọn nhiều                                                         | trống (cả công ty)                                            | không    | luôn (khai chung một mã số thuế nên bộ lọc chỉ để xem, **không** dùng khi chốt: chốt đòi trống) |

Chỉ khai theo tháng hoặc quý theo quy định; khoảng ngày tuỳ ý **không** có. Kỳ khai quý chỉ ở công ty chọn quý (ghi ở thiết lập; GĐ2 chưa làm màn chọn, mặc định tháng, "Chỗ chưa chắc" 9).

### 7.2 Nguồn số và công thức các chỉ tiêu

Số của kỳ lấy từ **hoá đơn đã duyệt** (cùng nguồn `taxStatement`) theo `posting_date` của hoá đơn bán và `bill_date` (nếu trống thì `posting_date`) của hoá đơn mua, **cùng kỳ với bảng kê GĐ1** để hai màn khớp nhau; hoá đơn trả lại là số âm.
Bốn **nhóm thuế** của `taxStatement` (`exempt`, `notDeclared`, `rate0`, `rate5`, `rate8`, `rate10`, `other`) ánh xạ thế này. Dòng "Nhóm nguồn" chỉ **cột Ghi chú** đối chiếu với `taxStatement.groups`.

| Chỉ tiêu     | Tên theo mẫu                                                                    | Công thức hoặc nguồn                                                                                                                                                                                   | Nguồn trong erp2                                  |
| ------------ | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| [21]         | Không phát sinh hoạt động mua, bán trong kỳ                                     | ô đánh dấu; **tự đề nghị** khi không có hoá đơn nào trong kỳ (gỡ được)                                                                                                                                 | `taxStatement.count` cả hai chiều = 0             |
| [22]         | Thuế GTGT còn được khấu trừ kỳ trước chuyển sang                                | **[43] của tờ khai chính thức kỳ trước** (nếu có lần khai cuối của kỳ trước thì lấy; nếu không có thì nhập tay, kèm cảnh báo)                                                                          | `accounting_report_run` loại `vatReturn` kỳ trước |
| [23]         | Giá trị hàng hoá, dịch vụ mua vào                                               | tổng `taxable` của hoá đơn mua thuộc nhóm `rate0`, `rate5`, `rate8`, `rate10`, `other` (có thuế GTGT, kể cả nhập khẩu)                                                                                 | `taxStatement(purchase).groups`                   |
| [24]         | Thuế GTGT của hàng hoá, dịch vụ mua vào                                         | tổng `tax` của chính các nhóm trên                                                                                                                                                                     | như [23]                                          |
| [23a], [24a] | Hàng hoá, dịch vụ nhập khẩu (giá trị, thuế)                                     | **nhập tay** (hoá đơn mua nhập khẩu chưa có cờ riêng ở GĐ1; đề xuất cột `isImport` ở dòng hoá đơn mua, GĐ2 làm nếu chủ app xác nhận: "Chỗ chưa chắc" 10)                                               | nhập tay                                          |
| [25]         | Tổng số thuế GTGT được khấu trừ kỳ này                                          | phần của [24] **được khấu trừ**: dòng hoá đơn mua có `vatDeductible = đúng` (mặc định đúng; cột mới trên dòng thuế mua, đặt sai cho hàng không được khấu trừ như xe quá hạn mức, chi phí không hợp lệ) | tổng `tax` các dòng được khấu trừ                 |
| [26]         | Hàng hoá, dịch vụ bán ra không chịu thuế GTGT                                   | tổng `taxable` nhóm `exempt` của hoá đơn **bán** (mẫu thuế có `vatKind = exempt`)                                                                                                                      | `taxStatement(sales).groups.exempt`               |
| [27]         | Hàng hoá, dịch vụ bán ra chịu thuế GTGT                                         | `[29] + [30] + [32] + [32a] - [32b]`                                                                                                                                                                   | tính                                              |
| [28]         | Thuế GTGT của hàng hoá, dịch vụ bán ra chịu thuế                                | `[31] + [33]`                                                                                                                                                                                          | tính                                              |
| [29]         | ... chịu thuế suất 0%                                                           | `taxable` nhóm `rate0`                                                                                                                                                                                 | `groups.rate0`                                    |
| [30]         | ... chịu thuế suất 5%                                                           | `taxable` nhóm `rate5`                                                                                                                                                                                 | `groups.rate5`                                    |
| [31]         | Thuế GTGT của [30]                                                              | `tax` nhóm `rate5`                                                                                                                                                                                     | `groups.rate5`                                    |
| [32]         | ... chịu thuế suất 10%                                                          | `taxable` nhóm `rate10` **cộng** nhóm `rate8` (xem ghi chú 2)                                                                                                                                          | `groups.rate10` + `groups.rate8`                  |
| [32a]        | Hàng hoá, dịch vụ bán ra không tính thuế                                        | `taxable` nhóm `notDeclared` (mẫu thuế có `vatKind = notDeclared`: **không kê khai, tính nộp** thuế)                                                                                                   | `groups.notDeclared`                              |
| [32b]        | ... không tính vào giá tính thuế GTGT                                           | **nhập tay** (chưa có nguồn: khoản không tính vào giá tính thuế, ví dụ phần trích bồi thường; GĐ2 để trống)                                                                                            | nhập tay                                          |
| [33]         | Thuế GTGT của [32]                                                              | `tax` nhóm `rate10` cộng `rate8`                                                                                                                                                                       | như [32]                                          |
| [34a]        | Hàng hoá, dịch vụ bán ra không thuộc phạm vi điều chỉnh của pháp luật thuế GTGT | `taxable` nhóm mới `outOfScope` (mẫu thuế có `vatKind = outOfScope`, xem 7.4)                                                                                                                          | `groups.outOfScope`                               |
| [34]         | Tổng doanh thu bán ra                                                           | `[26] + [27] + [34a]`                                                                                                                                                                                  | tính                                              |
| [35]         | Tổng thuế GTGT của hàng bán ra                                                  | `[28]`                                                                                                                                                                                                 | tính                                              |
| [36]         | Thuế GTGT phát sinh trong kỳ                                                    | `[35] - [25]`                                                                                                                                                                                          | tính (dương là phải nộp, âm là chưa khấu trừ hết) |
| [37]         | Điều chỉnh giảm thuế GTGT còn được khấu trừ của các kỳ trước                    | **nhập tay** (từ tờ khai bổ sung; số dương)                                                                                                                                                            | nhập tay                                          |
| [38]         | Điều chỉnh tăng thuế GTGT còn được khấu trừ của các kỳ trước                    | **nhập tay** (từ tờ khai bổ sung; số dương)                                                                                                                                                            | nhập tay                                          |
| [39a]        | Thuế GTGT nhận bàn giao được khấu trừ trong kỳ                                  | **nhập tay** (số thuế dự án đầu tư bàn giao; số dương)                                                                                                                                                 | nhập tay                                          |
| [40a]        | Thuế GTGT phải nộp của hoạt động sản xuất kinh doanh trong kỳ                   | `max(0, [36] - [22] + [37] - [38] - [39a])`                                                                                                                                                            | tính                                              |
| [40b]        | Thuế GTGT mua vào của dự án đầu tư được bù trừ                                  | **nhập tay**, kiểm `0 <= [40b] <= [40a]`                                                                                                                                                               | nhập tay                                          |
| [40]         | Thuế GTGT còn phải nộp trong kỳ                                                 | `[40a] - [40b]`                                                                                                                                                                                        | tính                                              |
| [41]         | Thuế GTGT chưa khấu trừ hết kỳ này                                              | `max(0, -([36] - [22] + [37] - [38] - [39a]))` (hiện **số dương**)                                                                                                                                     | tính                                              |
| [42]         | Thuế GTGT đề nghị hoàn                                                          | **nhập tay**, kiểm `0 <= [42] <= [41]` (đề nghị hoàn thì phải kèm hồ sơ hoàn thuế)                                                                                                                     | nhập tay                                          |
| [43]         | Thuế GTGT còn được khấu trừ chuyển kỳ sau                                       | `[41] - [42]`                                                                                                                                                                                          | tính                                              |

Ghi chú:

1. **Hai nhóm không đến thuế tách riêng**: [26] (không chịu thuế) và [32a] (không kê khai, tính nộp) và [29] (thuế suất 0%) là **ba dòng khác nhau trên mẫu**, đều không có thuế GTGT đầu ra nhưng khác về quyền khấu trừ đầu vào và về cách kê khai; mẫu thuế phân biệt bằng `vatKind` (`byRate`, `exempt`, `notDeclared`, thêm `outOfScope`) chứ **không** bằng thuế suất 0 (thuế suất 0% có `vatKind = byRate` và `rate = 0`).
2. **Thuế suất 8% (giảm thuế theo nghị quyết của Quốc hội)** và `other`: mẫu 01/GTGT chỉ có hai dòng chịu thuế 5% và 10%; hàng giảm còn 8% khai ở [32] **kèm phụ lục giảm thuế** (mẫu của nghị quyết), phần thuế dòng [33] giảm theo phụ lục. Erp2 GĐ2 **không làm phụ lục này**: dòng 8% vào [32] theo giá trị và [33] theo **thuế thực tính 8%** (đã thấp hơn 10%), đủ để [36] đúng số phải nộp; ô ghi chú ở tờ khai báo "có hàng 8%: lập phụ lục giảm thuế ngoài hệ thống".
   Nhóm `other` (thuế suất không phải 0, 5, 8, 10) **chặn chốt** với thông báo "hoá đơn thuế suất khác chưa khai được; sửa mẫu thuế" (khai vào [32] sai là sai tờ khai) và hiện trong màn kiểm.
3. Chỉ tiêu "nhập tay" nằm ở cột **"Điều chỉnh"** cạnh số tính, người có quyền `finalizeTaxReturn` sửa được (ghi nhật ký kiểm: trước và sau, lý do bắt buộc ghi), và số cuối = số tính + điều chỉnh với những chỉ tiêu có nguồn; chỉ tiêu không có nguồn ([23a], [24a], [32b], [37], [38], [39a], [40b], [42]) là ô nhập thẳng.
4. **Làm tròn:** mỗi dòng thuế làm tròn theo đơn vị tiền của công ty ngay khi ghi hoá đơn, tờ khai **chỉ cộng** (không tính lại thuế từ giá trị); số chỉ tiêu ghi đồng, không lẻ.
5. [25] **chỉ phần được khấu trừ**: [24] lớn hơn [25] khi có dòng không khấu trừ; màn hiển thị hiệu `[24] - [25]` ở dòng đối chiếu "thuế đầu vào không được khấu trừ" để người dùng soát.

### 7.3 Màn hình và luồng

Đặt trong nhóm "Báo cáo thuế" của phân hệ Kế toán, tên **"Tờ khai thuế GTGT (01/GTGT)"**, khung `ReportPage` như báo cáo khác:

- **Hàng tham số:** ô kỳ (Tháng hoặc quý), chọn "Lần khai". **Không** có phân trang vì chỉ tiêu cố định (dải 30 dòng).
- **Dải số trên bảng:** [34] Tổng doanh thu, [35] Thuế bán ra, [25] Thuế được khấu trừ, [36] Thuế phát sinh, [40] hoặc [41].
- **Bảng:** cột Chỉ tiêu (có mã `[..]`), Giá trị (đồng), Thuế (đồng) (cho các cặp [23] đến [24], [29] đến [31]...), Điều chỉnh, Nguồn (chip: "Tính", "Nhập tay"); các dòng **gom theo mục** của mẫu: A (không phát sinh), B (khấu trừ kỳ trước), C (mua vào), D (bán ra), E (xác định nghĩa vụ). Dòng tổng tô đậm.
- **Drill-down:** từ ô của mỗi chỉ tiêu có nguồn mở **Bảng kê hoá đơn theo thuế suất** (GĐ1) với `kind`, kỳ và nhóm đã lọc sẵn (ô [32] mở hai nhóm 8% và 10%); ô [25] mở danh sách dòng mua được khấu trừ.
- **Dòng đối chiếu** (không chặn, hiện dưới bảng, mỗi dòng có "Xem" sang Sổ cái): (a) thuế đầu ra [35] với phát sinh Có tài khoản `33311` trong kỳ trừ phát sinh Nợ (kể cả phiếu điều chỉnh thuế); (b) thuế đầu vào [25] với phát sinh Nợ `133`; (c) tổng doanh thu [34] với phát sinh Có `511` cộng `515` cộng `711` của hoá đơn đã tính thuế. Chênh lệch khác 0 hiện cảnh báo "Đối chiếu sổ cái lệch X" (do chứng từ hạch toán tay vào 33311, 133 chẳng hạn).
- **Chốt:** nút **"Chốt tờ khai"** (cần `finalizeTaxReturn`): lập một `accounting_report_run` loại `vatReturn` (mục 5.7: kết quả, băm, khoá) kèm `manual` (các điều chỉnh và ô nhập tay, lý do), không cho chốt khi còn hoá đơn nhóm `other`; chốt xong [43] là nguồn của [22] kỳ sau.
  "Bổ sung lần n" lập từ lần chính thức: chạy lại cùng kỳ (sổ đã nhận chứng từ mới), hiện **chênh lệch với lần trước** ([37] hoặc [38] đề xuất bằng chênh lệch [43]) để người dùng nhập.
- **Xuất:** Excel qua `POST /api/accounting/reports/export` (mục 1.6), **không sinh tệp XML cho HTKK** ở GĐ2 (ghi "Chỗ chưa chắc" 11).

### 7.4 Bổ sung vào phần GĐ1

1. `VAT_KINDS` (`server/accounting/types.ts:441`) thêm **`outOfScope`**; hoá đơn dòng thuế mẫu này thành nhóm `outOfScope` của bảng kê (thêm vào `RATE_GROUPS`, `tax-statement.ts`: sau `notDeclared`, trước `rate0`), không có thuế, `rate = null`. Migration thêm giá trị cho cột chọn; mẫu thuế dựng sẵn thêm "Không thuộc phạm vi chịu thuế GTGT".
2. Cột `vat_deductible` (Check, mặc định đúng) ở dòng thuế của hoá đơn mua, đọc ở bảng kê khi `kind = purchase` để ra [25] (cột tuỳ chọn "Được khấu trừ" của bảng kê).
3. Bảng kê hiện **chỉ có** `taxable` và `tax` của từng nhóm; tờ khai dùng `groups` nên **không** đổi hàm, chỉ thêm tham số `deductibleOnly` (đọc cột trên) cho [25].
4. Bảng `accounting_report_run` (mục 5.7) thêm cột `manual` (JSON, rỗng với báo cáo khác) và loại `vatReturn` vào `report`.

### 7.5 Truy vấn, hiệu năng, quyền

Số câu cố định: hai lần gọi `taxStatement` (bán, mua) mỗi lần một câu gom theo nhóm thuế **không phân trang dòng** (chỉ đọc `groups`, không đọc `rows`, nên chi phí theo số hoá đơn của kỳ nhưng một câu `GROUP BY`; `TAX_STATEMENT_ROWS_MAX` vẫn là trần của danh sách) và hai câu cho dòng đối chiếu sổ cái (33311 và 133, một `SUM` mỗi câu);
chỉ mục `gle_report_account_order`. Mục tiêu p95 dưới 400 ms với 20.000 hoá đơn trong tháng (đo ở mục 10).
Quyền: `view` và `viewStatutory` để xem, `finalizeTaxReturn` (mới) để chốt, sửa điều chỉnh và lập bổ sung. Không cấp cho ai mặc định.

### 7.6 Ví dụ số (sổ nhỏ biết trước)

Tháng 11, hoá đơn đã duyệt, đơn vị đồng:

| Hoá đơn | Nhóm                        |   Giá trị |    Thuế |
| ------- | --------------------------- | --------: | ------: |
| Bán A   | rate10                      | 1.000.000 | 100.000 |
| Bán B   | rate5                       |   500.000 |  25.000 |
| Bán C   | rate0                       |   200.000 |       0 |
| Bán D   | exempt                      |   300.000 |       0 |
| Bán E   | notDeclared                 |   100.000 |       0 |
| Mua F   | rate10, được khấu trừ       |   500.000 |  50.000 |
| Mua G   | rate10, không được khấu trừ |   100.000 |  10.000 |

Kết quả: [26] = 300.000; [29] = 200.000; [30] = 500.000; [31] = 25.000; [32] = 1.000.000; [33] = 100.000; [32a] = 100.000; [32b] = 0;
[27] = 200.000 + 500.000 + 1.000.000 + 100.000 - 0 = **1.800.000**; [28] = 25.000 + 100.000 = **125.000**; [34a] = 0; [34] = 300.000 + 1.800.000 + 0 = **2.100.000**; [35] = 125.000;
[23] = 600.000; [24] = 60.000; [25] = **50.000**; [36] = 125.000 - 50.000 = **75.000**. Với [22] = 10.000 (kỳ trước còn được khấu trừ): [40a] = max(0, 75.000 - 10.000) = 65.000; [40b] = 0; **[40] = 65.000**; [41] = 0; [42] = 0; [43] = 0.
Ca ngược: nếu không có Bán A và Bán B thì [35] = 0; [36] = 0 - 50.000 = -50.000; với [22] = 10.000, [36] - [22] = -60.000 nên [40a] = 0, [41] = 60.000; đề nghị hoàn [42] = 20.000 thì [43] = 40.000 chuyển sang [22] của kỳ sau.
Đối chiếu sổ cái: 33311 Có 125.000, 133 Nợ 50.000 (G không vào 133 vì không được khấu trừ; thuế của G vào giá vốn): khớp [35] và [25].

---

## 8. Báo cáo kiểm và sổ bất biến

Ba báo cáo kiểm của ERPNext gộp ở một màn **"Kiểm sổ"** (tab: Sổ nhật ký, Chứng từ lệch, Dòng sổ không hợp lệ, Đối chiếu sổ công nợ), quyền `viewAudit` (mục 1.6). Mỗi tab theo khung `ReportPage` (phân trang bằng số).

### 8.1 Sổ bất biến: tác động lên mọi báo cáo

Khi `enable_immutable_ledger` bật ([gd2-so-ky-chieu.md](gd2-so-ky-chieu.md) mục 8): huỷ chứng từ **không** đánh dấu dòng gốc `is_cancelled`, mà ghi **dòng đảo** (`is_cancelled = 0`) với ngày hạch toán là ngày huỷ. Hệ quả cho báo cáo (luật chung, ghi một lần ở đây):

1. **Mọi báo cáo số tiền** (R1 đến R8) đọc `is_cancelled = 0` như cũ và vì vậy **tự đúng**: dòng gốc và dòng đảo cùng tồn tại, cộng lại bằng 0; kỳ chưa huỷ vẫn tính, kỳ huỷ trừ ra (ví dụ mục 8.4 của tài liệu trên). **Không có** chỗ nào báo cáo lọc theo ngày gốc.
2. **Báo cáo liệt kê dòng sổ (Sổ cái, Sổ nhật ký)** phải **không gộp triệt tiêu** dòng gốc và dòng đảo cùng ngày: khoá gộp của Sổ cái thêm `creation` (đã ghi ở so-ky-chieu 8.3; B10 làm). Sổ nhật ký ở đây giữ nguyên từng dòng nên không có gộp.
3. **Báo cáo kiểm phân biệt dòng đảo với dòng gốc:** cờ `reversal` trên dòng sổ (cột có sẵn của sổ cái? nếu chưa có, B16 suy từ cặp dòng cùng chứng từ có `Nợ` và `Có` đổi chỗ; đề xuất cột `reversal_of` do B10 thêm, "Chỗ chưa chắc" 12). Báo cáo kiểm dùng cờ này để tô và lọc.
4. **Phiếu kết chuyển** (B10) dùng cờ của chính nó (`is_period_closing_voucher_entry`), không bị lẫn dòng đảo.

### 8.2 R9: Day Book (Sổ nhật ký)

ERPNext `day_book/day_book.py` (2026): mỗi **chứng từ** một khối, các dòng **chân** (leg) của chứng từ: nhóm theo `(voucher_type, voucher_no, account, party_type, party)` của dòng chưa huỷ, chọn **dòng chính** (leg lớn nhất theo số tiền) để đặt chứng từ vào đúng tài khoản; cột "Đối ứng" là các tài khoản còn lại.
Đây là **Sổ nhật ký chung** (mẫu S03a-DN của TT99) theo thời gian, **không** theo tài khoản.

Bộ lọc:

| fieldname              | Nhãn ERPNext       | Nhãn tiếng Việt   | Kiểu       | Mặc định                             | Bắt buộc | Hiện khi         |
| ---------------------- | ------------------ | ----------------- | ---------- | ------------------------------------ | -------- | ---------------- |
| `from_date`, `to_date` | From Date, To Date | Từ ngày, Đến ngày | Date       | đầu và cuối tháng hiện tại           | có       | luôn (từ <= đến) |
| `voucher_type`         | Voucher Type       | Loại chứng từ     | Chọn       | trống                                | không    | luôn             |
| `voucher_no`           | Voucher No         | Số chứng từ       | Text       | trống                                | không    | luôn             |
| `accounts`             | Account            | Tài khoản         | Chọn nhiều | trống                                | không    | luôn             |
| `party_type`, `party`  | Party Type, Party  | Đối tượng         | Chọn, tìm  | trống                                | không    | luôn             |
| `cost_centers`         | Cost Center        | Bộ phận           | Chọn nhiều | trống                                | không    | luôn             |
| `with_reversal`        | (không có)         | Hiện dòng đảo     | Check      | bật khi sổ bất biến bật, tắt khi tắt | không    | luôn             |

Cột: Ngày hạch toán, Loại chứng từ, Số chứng từ, Tài khoản (số hiệu và tên), Đối tượng, Diễn giải, Nợ, Có, Đối ứng, Bộ phận. Mỗi chứng từ là một **nhóm** (dòng đầu nhóm: ngày, loại, số, tổng Nợ và Có) mở ra các dòng; **phân trang bằng số theo chứng từ**, không theo dòng, mặc định 100 chứng từ mỗi trang để không cắt giữa một bút toán.
**Truy vấn:** keyset theo `(posting_date, voucher_type, voucher_no)`; hai câu cho mỗi trang (danh sách khoá chứng từ của trang, rồi dòng của các chứng từ đó bằng `IN`); chỉ mục `(posting_date, voucher_type, voucher_no)` của sổ cái (đã có `gle_report_account_order` và chỉ mục theo chứng từ; không thêm). Tổng Nợ và Có cuối bảng đọc bằng một câu `SUM` cùng bộ lọc. Drill-down: số chứng từ mở chứng từ gốc; tài khoản mở Sổ cái.
Ví dụ: tháng có hoá đơn bán HĐ-0003 (131 Nợ 1.100.000; 511 Có 1.000.000; 3331 Có 100.000) và phiếu thu PT-0007 (111 Nợ 1.100.000; 131 Có 1.100.000): hai khối, mỗi khối tổng Nợ bằng tổng Có (1.100.000); cuối bảng Nợ 2.200.000 = Có 2.200.000.
Quyền: `viewAudit`. Xuất Excel được.

### 8.3 R10: Chứng từ lệch Nợ Có và Dòng sổ không hợp lệ

**Voucher-wise Balance** (ERPNext `voucher_wise_balance`): `SELECT voucher_type, voucher_no, SUM(debit), SUM(credit) FROM gl_entries WHERE is_cancelled = 0 GROUP BY voucher_type, voucher_no HAVING SUM(debit) <> SUM(credit)`; lọc `voucher_type`, `from_date`, `to_date`. Bắt buộc công ty (erp2 có một công ty: bỏ).
Erp2: ghi sổ luôn cân (kiểm trong giao dịch ghi sổ), nên báo cáo này **lẽ ra rỗng**; có nghĩa khi dữ liệu nhập qua migration hoặc kịch bản ngoài. Cột: Loại chứng từ, Số chứng từ, Tổng Nợ, Tổng Có, Chênh lệch. Dòng đỏ.
Kiểm dùng **làm tròn theo đơn vị tiền** (`|Nợ - Có| > 0,5 × đơn vị nhỏ nhất`) như `posting-math`, không so bằng nhau tuyệt đối, để tránh lệch do số thực.

**Invalid Ledger Entries** (ERPNext `invalid_ledger_entries`): dòng sổ cái và sổ công nợ **còn hiệu lực** mà **chứng từ gốc đã huỷ hoặc không còn** (xoá tay, chứng từ nháp).
Bộ lọc: `from_date`, `to_date` (bắt buộc, từ <= đến), `account` (nhiều), `voucher_no`, `voucher_type` (chọn một trong loại có sổ cái). Cột: Ngày hạch toán, Loại chứng từ, Số chứng từ, Tài khoản, Nợ, Có, Lý do ("chứng từ đã huỷ" hoặc "chứng từ không tồn tại").
**Truy vấn của ERPNext** (`identify_cancelled_vouchers`): đọc `(voucher_type, voucher_no)` của dòng sổ `is_cancelled = 0` trong kỳ, rồi hỏi bảng của từng loại xem còn `docstatus = 1`.
**Erp2 làm khác để không đọc theo chứng từ từng cái:** với mỗi loại chứng từ có sổ (một danh sách cố định, khoảng 12 loại), một câu `SELECT ... FROM gl_entries g WHERE g.voucher_type = :type AND g.is_cancelled = 0 AND g.posting_date BETWEEN :from AND :to AND NOT EXISTS (SELECT 1 FROM <bảng> d WHERE d.id = g.voucher_no AND d.docstatus = 'approved')` với `LIMIT` bằng trần; số câu bằng số loại chứng từ, không theo số chứng từ.
**Lệch có ghi:** ERPNext đọc hết rồi so trong bộ nhớ; erp2 chuyển so sánh xuống cơ sở dữ liệu vì sổ lớn. **Với sổ bất biến bật**, dòng đảo có chứng từ là chứng từ đã huỷ; báo cáo **không** coi là không hợp lệ khi chứng từ đã huỷ và có dòng đảo cân hết (dòng gốc + dòng đảo bù nhau); chỉ báo khi tổng Nợ trừ Có của chứng từ đã huỷ khác 0.
Trần 10.000 dòng; vượt thì báo "thu hẹp kỳ". Quyền `viewAudit`.

### 8.4 R11: Đối chiếu sổ cái với sổ công nợ

**Đã có ở GĐ1** (`ledgerCheck`, `server/accounting/reports/ledger-check.ts`). Giữ nguyên, đặt thành tab thứ tư của màn "Kiểm sổ" và đổi quyền sang `viewAudit` (GĐ1 dùng `view`; **người có `view` hiện tại mất quyền mở tab này**: ghi ở mục 11 và migration cấp `viewAudit` cho vai đã có `view`? **Không**, theo AGENTS.md không tự cấp; chủ app cấp lại).

### 8.5 R12: Báo cáo ngân hàng

**Bank Reconciliation Statement** và **Bank Clearance Summary** (và `cheques_and_deposits_incorrectly_cleared`) **thuộc B15** và đặc tả ở [gd2-ngan-hang.md](gd2-ngan-hang.md); file này không lặp lại, chỉ nối: màn "Báo cáo" có hai mục "Đối chiếu ngân hàng" và "Tổng hợp thanh khoản" trỏ về trang của B15; quyền `viewFinancial`.

---

## 9. Các báo cáo kế toán khác của ERPNext

### 9.1 Phân loại

Mọi báo cáo trong `erpnext/accounts/report/` (kiểm trên cây mã đang dùng làm nguồn, 57 thư mục báo cáo) xếp vào một trong năm loại. Cột "Việc" là thứ erp2 làm.

| Báo cáo ERPNext                                                                                                                                                                                                                                  | Việc ở erp2                                                     | Phân loại   | Lý do                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------ |
| `balance_sheet`, `profit_and_loss_statement`, `cash_flow`                                                                                                                                                                                        | R1, R2, R3                                                      | GĐ2         | mục 2 đến 4                                                                                      |
| `custom_financial_statement` (và khuôn)                                                                                                                                                                                                          | R4, R5, R6, R7                                                  | GĐ2         | mục 5, 6                                                                                         |
| `dimension_wise_accounts_balance_report`                                                                                                                                                                                                         | R13                                                             | GĐ2         | mục 9.2                                                                                          |
| `profitability_analysis`                                                                                                                                                                                                                         | R14                                                             | GĐ2         | mục 9.3                                                                                          |
| `financial_ratios`                                                                                                                                                                                                                               | R15                                                             | GĐ2         | mục 9.4                                                                                          |
| `gross_and_net_profit_report`                                                                                                                                                                                                                    | R16                                                             | GĐ2         | mục 9.5                                                                                          |
| `customer_ledger_summary`, `supplier_ledger_summary`, `trial_balance_for_party`                                                                                                                                                                  | R20 "Tổng hợp công nợ theo đối tượng"                           | GĐ2         | mục 9.6; thay cho sổ tổng hợp công nợ của TT99 (S31-DN, S33-DN)                                  |
| `day_book`                                                                                                                                                                                                                                       | R9                                                              | GĐ2         | mục 8.2                                                                                          |
| `voucher_wise_balance`, `invalid_ledger_entries`                                                                                                                                                                                                 | R10                                                             | GĐ2         | mục 8.3                                                                                          |
| `general_and_payment_ledger_comparison`                                                                                                                                                                                                          | R11                                                             | GĐ1 (đã có) | `ledgerCheck`                                                                                    |
| `general_ledger`, `trial_balance`, `payment_ledger`, `accounts_receivable`, `accounts_payable` và hai bản `_summary`                                                                                                                             | Sổ cái, Bảng cân đối số phát sinh, Sổ chi tiết công nợ, Tuổi nợ | GĐ1 (đã có) | [so-va-thanh-toan.md](so-va-thanh-toan.md) mục 11                                                |
| `sales_register`, `purchase_register`                                                                                                                                                                                                            | Bảng kê hoá đơn theo thuế suất                                  | GĐ1 (đã có) | `taxStatement`; bảng kê theo thuế suất thay sổ đăng ký bán, mua của ERPNext                      |
| `bank_reconciliation_statement`, `bank_clearance_summary`, `cheques_and_deposits_incorrectly_cleared`                                                                                                                                            | B15                                                             | GĐ2 (B15)   | [gd2-ngan-hang.md](gd2-ngan-hang.md)                                                             |
| `consolidated_financial_statement`, `consolidated_trial_balance`, `consolidated_accounts_receivable`, `consolidated_accounts_payable` và hai bản `_summary`                                                                                      | Hợp nhất nhiều công ty                                          | GĐ3         | erp2 một công ty (`companies` một hàng); chờ nhiều công ty                                       |
| `budget_variance_report`                                                                                                                                                                                                                         | So sánh ngân sách với thực tế                                   | GĐ3         | chờ phân hệ ngân sách ([accounting-completion-plan.md](../accounting-completion-plan.md))        |
| `deferred_revenue_and_expense`                                                                                                                                                                                                                   | Doanh thu và chi phí phân bổ                                    | GĐ3         | chờ chức năng ghi nhận hoãn                                                                      |
| `payment_period_based_on_invoice_date`                                                                                                                                                                                                           | Kỳ thanh toán theo ngày hoá đơn                                 | GĐ3         | số ngày thu tiền bình quân; tính từ sổ công nợ khi có nhu cầu                                    |
| `asset_depreciation_ledger`, `asset_depreciations_and_balances`                                                                                                                                                                                  | Báo cáo tài sản cố định                                         | Kho         | chờ phân hệ tài sản ([accounting-completion-plan.md](../accounting-completion-plan.md))          |
| `gross_profit`, `item_wise_sales_register`, `item_wise_purchase_register`, `sales_partners_commission`, `delivered_items_to_be_billed`, `received_items_to_be_billed`, `billed_items_to_be_received`, `non_billed_report`, `order_billing_as_on` | Báo cáo theo mặt hàng và kho                                    | Kho         | cần giá vốn theo kho và phiếu giao nhận; thuộc phân hệ Bán hàng và Kho                           |
| `account_balance`                                                                                                                                                                                                                                | Số dư tài khoản đến ngày                                        | Không làm   | trùng Bảng cân đối số phát sinh (cùng kỳ, một tài khoản)                                         |
| `trial_balance_simple`                                                                                                                                                                                                                           | Bảng cân đối số phát sinh rút gọn                               | Không làm   | trùng `trialBalance` GĐ1                                                                         |
| `calculated_discount_mismatch`                                                                                                                                                                                                                   | Chiết khấu tính lệch                                            | Không làm   | kiểm lỗi riêng của ERPNext; erp2 tính chiết khấu một chỗ và kiểm ở ghi sổ                        |
| `inactive_sales_items`                                                                                                                                                                                                                           | Mặt hàng không bán                                              | Không làm   | báo cáo bán hàng, không phải kế toán                                                             |
| `sales_invoice_trends`, `purchase_invoice_trends`, `sales_payment_summary`, `pos_register`                                                                                                                                                       | Xu hướng, bán lẻ POS                                            | Không làm   | không có POS; xu hướng là phân tích kinh doanh, thuộc phân hệ Bán hàng nếu cần                   |
| `share_balance`, `share_ledger`                                                                                                                                                                                                                  | Cổ phần cổ đông                                                 | Không làm   | chưa có cổ đông; B01 mã 411a, 411b lấy từ sổ cái                                                 |
| `tax_withholding_details`, `tds_computation_summary`                                                                                                                                                                                             | Thuế khấu trừ tại nguồn (TDS) của Ấn Độ                         | Không làm   | luật thuế Ấn Độ; thuế nhà thầu và thuế TNCN của Việt Nam khai theo tờ khai riêng (ngoài phạm vi) |

### 9.2 R13: Dimension-wise Accounts Balance (Số dư tài khoản theo chiều)

ERPNext `dimension_wise_accounts_balance_report`: bảng tài khoản (cây) với **một cột cho mỗi giá trị của chiều** đã chọn (bộ phận, dự án, hoặc chiều kế toán), và cột Tổng; số dư là `Nợ - Có` của dòng sổ có chiều đó **trong năm tài chính**.

| fieldname              | Nhãn ERPNext     | Nhãn tiếng Việt   | Kiểu                                           | Mặc định                       | Bắt buộc | Hiện khi                                     |
| ---------------------- | ---------------- | ----------------- | ---------------------------------------------- | ------------------------------ | -------- | -------------------------------------------- |
| `fiscal_year`          | Fiscal Year      | Năm tài chính     | Chọn                                           | năm hiện tại                   | có       | luôn                                         |
| `from_date`, `to_date` | (từ năm)         | Từ ngày, Đến ngày | Date                                           | đầu và cuối năm tài chính      | có       | luôn (trong năm tài chính)                   |
| `dimension`            | Dimension        | Chiều             | Chọn: Bộ phận, Dự án, các chiều kế toán đã bật | Bộ phận                        | có       | luôn                                         |
| `dimension_values`     | (không có)       | Giá trị chiều     | Chọn nhiều                                     | trống = tất cả (tối đa 12 cột) | không    | luôn                                         |
| `finance_book`         | Finance Book     | Sổ tài chính      | Chọn                                           | trống                          | không    | khi `accountSettings` bật sổ tài chính (GĐ2) |
| `show_zero_values`     | Show zero values | Hiện dòng 0       | Check                                          | tắt                            | không    | luôn                                         |
| `account_level`        | (không có)       | Cấp tài khoản     | Chọn 1 đến 5, Tất cả                           | Tất cả                         | không    | luôn                                         |

Cột: Tài khoản (cây: số hiệu và tên), một cột mỗi giá trị chiều, Tổng. Số dư **dấu theo chiều Nợ - Có** (ERPNext không đảo dấu theo loại gốc, nên tài khoản tài sản dương, nợ phải trả âm): **lệch có ghi** — erp2 theo ERPNext vì đây là báo cáo "số dư theo chiều"; bật chip "Đảo dấu theo loại tài khoản" (mặc định tắt) cho ai muốn dư Có ra dương.
Tổng ở dòng cây là cộng con (như `accumulate_values_into_parents`); **tổng dòng** = tổng các cột, chỉ cộng giá trị chiều **được chọn**, không phải mọi giá trị.
**Truy vấn:** một câu `GROUP BY account, <cột chiều>` trên sổ cái `is_cancelled = 0`, `posting_date BETWEEN`, giá trị chiều `IN (...)`; số câu cố định (hai: sổ cái và cây tài khoản). Chiều là **bộ phận** thì dùng `gle_report_account_cc` (mục 1.7). Chiều tuỳ biến cần chỉ mục `(account, <cột chiều>, posting_date)` có điều kiện; khi chủ app bật chiều mới (GĐ2 B11 "chiều kế toán") hệ thống tạo chỉ mục này (nhắc ở B11, ghi ở mục 11).
Phân trang: không (cây theo cấp); trần 12 cột chiều và `FINANCIAL_STATEMENT_GL_ROWS_MAX`.
Drill-down: ô số mở Sổ cái lọc theo tài khoản, chiều và kỳ. Quyền `viewFinancial`.
Ví dụ (số giả định nhỏ): tài khoản 511, bộ phận KD1 Có 6.000.000 và KD2 Có 4.000.000 → hai cột là −6.000.000 và −4.000.000 (Nợ − Có), Tổng −10.000.000; bật "Đảo dấu theo loại tài khoản" thì ra 6.000.000, 4.000.000 và 10.000.000.

### 9.3 R14: Profitability Analysis (Lãi lỗ theo bộ phận, dự án, chiều)

ERPNext `profitability_analysis`: cây của **bộ phận** (hoặc dự án, chiều) với ba cột: **Thu nhập**, **Chi phí**, **Lãi lỗ gộp** (`Thu nhập − Chi phí`), theo năm tài chính; đọc dòng sổ của tài khoản gốc Doanh thu (`Income`) và Chi phí (`Expense`) có chiều, bỏ dòng `is_cancelled`, và (ERPNext) **bỏ Phiếu kết chuyển**.

| fieldname                             | Nhãn ERPNext         | Nhãn tiếng Việt                  | Kiểu                                | Mặc định     | Bắt buộc                          | Hiện khi                   |
| ------------------------------------- | -------------------- | -------------------------------- | ----------------------------------- | ------------ | --------------------------------- | -------------------------- |
| `based_on`                            | Based On             | Theo                             | Chọn: Bộ phận, Dự án, Chiều kế toán | Bộ phận      | có                                | luôn                       |
| `accounting_dimension`                | Accounting Dimension | Chiều kế toán                    | Chọn                                | trống        | có khi `based_on` = Chiều kế toán | `based_on` = Chiều kế toán |
| `fiscal_year`, `from_date`, `to_date` | Fiscal Year, ...     | Năm tài chính, Từ ngày, Đến ngày | Chọn, Date                          | năm hiện tại | có                                | luôn                       |
| `finance_book`                        | Finance Book         | Sổ tài chính                     | Chọn                                | trống        | không                             | khi bật sổ tài chính       |
| `show_zero_values`                    | (không có)           | Hiện dòng 0                      | Check                               | tắt          | không                             | luôn                       |

Cột: Tên (cây bộ phận hoặc dự án, chiều phẳng), Tiền tệ (bỏ: một tiền tệ), **Thu nhập**, **Chi phí**, **Lãi lỗ gộp**, Tỷ suất (Lãi lỗ ÷ Thu nhập, mặc định ẩn). Cây bộ phận cộng dồn lên cha. Dòng cuối "Tổng".
**Lệch có ghi:** ERPNext gộp dòng không chiều thành "không có" không hiện; erp2 thêm dòng **"Không gắn chiều"** để tổng khớp với B02 (người xem thấy phần lãi lỗ chưa phân bổ).
Truy vấn: một câu `GROUP BY <cột chiều>, account_root_type` trên dòng sổ cái của tài khoản gốc Doanh thu và Chi phí; ngoài Phiếu kết chuyển và dòng đối ứng `911`. Cùng chỉ mục của R13. Quyền `viewFinancial`. Drill-down: ô mở Sổ cái lọc theo chiều, loại tài khoản (doanh thu, chi phí) và kỳ.
Ví dụ (số giả định nhỏ): bộ phận KD1 thu nhập 6.000.000, chi phí 4.000.000 → lãi lỗ gộp 2.000.000; bộ phận KD2 thu nhập 4.000.000, chi phí 1.500.000 → 2.500.000; "Không gắn chiều" thu nhập 0, chi phí 500.000 → −500.000; **Tổng** thu nhập 10.000.000, chi phí 6.000.000, lãi lỗ 4.000.000 = tổng doanh thu trừ chi phí của B02 cùng kỳ (chưa tính chi phí sản xuất chưa kết chuyển).

### 9.4 R15: Financial Ratios (Chỉ số tài chính)

ERPNext `financial_ratios`: theo **năm tài chính** (từ năm đến năm, cột mỗi năm), ba nhóm: **thanh khoản** (Current Ratio, Quick Ratio), **khả năng thanh toán** (Debt Equity, Gross Profit, Net Profit, Return on Asset, Return on Equity), **vòng quay** (Fixed Asset Turnover, Debtor Turnover, Creditor Turnover, Inventory Turnover).
Mỗi tỷ số lấy từ nhóm tài khoản (`account_type`: Current Asset, Fixed Asset, Current Liability, Cost of Goods Sold, Direct Expense, Direct Income) cộng số dư cuối từng năm.

| fieldname                            | Nhãn ERPNext         | Nhãn tiếng Việt | Kiểu               | Mặc định     | Bắt buộc | Hiện khi                       |
| ------------------------------------ | -------------------- | --------------- | ------------------ | ------------ | -------- | ------------------------------ |
| `from_fiscal_year`, `to_fiscal_year` | Start Year, End Year | Từ năm, Đến năm | Chọn năm tài chính | năm hiện tại | có       | luôn (từ <= đến; tối đa 5 năm) |

Chu kỳ **năm** (ERPNext để chu kỳ ẩn). Cột: Chỉ số (bốn dòng tiêu đề nhóm đậm), một cột mỗi năm (hai số lẻ). Số chia bằng 0 hiện "—" (ERPNext để 0).

**Cách erp2 lấy nhóm** (không có `account_type` kiểu ERPNext; dùng `account_category` của TT99, mục 6.6):

| Số hạng          | Nhóm `account_category`                         | Công thức (số dư cuối năm, trừ khi ghi) |
| ---------------- | ----------------------------------------------- | --------------------------------------- |
| Tài sản ngắn hạn | `ms_100` của B01                                | `B01 mã 100`                            |
| Hàng tồn kho     | `ms_141`                                        | `B01 mã 141`                            |
| Nợ ngắn hạn      | các nhóm `ms_311` đến `ms_323` ngắn hạn của B01 | `B01 các mã nợ ngắn hạn`                |
| Tài sản cố định  | `ms_221` đến `ms_230`                           | `B01 mã 220`                            |
| Doanh thu thuần  | `ms_10` của B02                                 | `B02 mã 10`                             |
| Giá vốn          | `ms_11`                                         | `B02 mã 11`                             |
| Lãi sau thuế     | `ms_60`                                         | `B02 mã 60`                             |
| Tổng tài sản     | `ms_280`                                        | `B01 mã 280`                            |
| Nợ phải trả      | `ms_300`                                        | `B01 mã 300`                            |
| Vốn chủ sở hữu   | `ms_400`                                        | `B01 mã 400`                            |

| Chỉ số                                     | Công thức                                                                   |
| ------------------------------------------ | --------------------------------------------------------------------------- |
| Hệ số thanh toán hiện hành (Current Ratio) | Tài sản ngắn hạn ÷ Nợ ngắn hạn                                              |
| Hệ số thanh toán nhanh (Quick Ratio)       | (Tài sản ngắn hạn − Hàng tồn kho) ÷ Nợ ngắn hạn                             |
| Nợ trên vốn (Debt Equity Ratio)            | Nợ phải trả ÷ Vốn chủ sở hữu                                                |
| Tỷ suất lợi nhuận gộp                      | (Doanh thu thuần − Giá vốn) ÷ Doanh thu thuần                               |
| Tỷ suất lợi nhuận ròng                     | Lãi sau thuế ÷ Doanh thu thuần                                              |
| Lợi nhuận trên tổng tài sản (ROA)          | Lãi sau thuế ÷ Tổng tài sản                                                 |
| Lợi nhuận trên vốn chủ (ROE)               | Lãi sau thuế ÷ Vốn chủ sở hữu                                               |
| Vòng quay tài sản cố định                  | Doanh thu thuần ÷ Tài sản cố định                                           |
| Vòng quay phải thu                         | Doanh thu thuần ÷ Phải thu khách hàng **bình quân** (đầu năm và cuối năm)   |
| Vòng quay phải trả                         | Chi phí trực tiếp (giá vốn cộng chi phí mua) ÷ Phải trả người bán bình quân |
| Vòng quay hàng tồn kho                     | Giá vốn ÷ Hàng tồn kho bình quân                                            |

**Lệch có ghi:** (a) ERPNext tính tỷ số Return on Equity và Net Profit trên `profit_after_tax` lấy từ tài khoản; erp2 lấy từ B01 và B02 đã dựng (cùng số liệu với báo cáo nộp), nên chỉ số luôn khớp báo cáo tài chính; (b) ERPNext chia tỷ lệ **không nhân 100** (số 0,41); erp2 hiện **phần trăm** cho các tỷ suất (lợi nhuận) và số lần cho hệ số và vòng quay; (c) "Nợ ngắn hạn" tách nhờ tài khoản con (mục 6.1 mục 6); không tách thì nợ vay dài hạn nằm trong ngắn hạn và hệ số thanh toán thấp hơn thực tế, nên màn hiện ghi chú.
Truy vấn: **không đọc sổ cái trực tiếp**; chạy lại các khuôn B01 và B02 cho mỗi năm (mục 5, `Custom Source` dùng chung), tối đa 5 năm nên 10 lần chạy khuôn, mỗi lần là số câu cố định. Quyền `viewFinancial`.
Ví dụ (ERPNext 2026 theo TT99): doanh thu thuần 10.837.262.072,00; giá vốn 6.126.541.167,60; lợi nhuận gộp 4.710.720.904,40 nên tỷ suất lợi nhuận gộp **43,47%**; lãi sau thuế 3.636.871.909,14 nên tỷ suất lợi nhuận ròng **33,56%**; tài sản ngắn hạn 34.312.095.001,00 và nợ ngắn hạn 8.198.621.900,00 nên hệ số thanh toán hiện hành **4,19**; nợ phải trả 8.198.621.900,00 và vốn chủ sở hữu 32.376.234.214,08 nên nợ trên vốn **0,25**.

### 9.5 R16: Gross and Net Profit (Lãi gộp và lãi ròng)

ERPNext `gross_and_net_profit_report`: báo cáo lãi lỗ **nhiều kỳ** với hai dòng tổng: **Lãi gộp** (thu nhập và chi phí của các tài khoản đánh dấu "Tính vào lãi gộp" `include_in_gross`) và **Lãi ròng** (cả thu nhập và chi phí). Dùng các bộ lọc kỳ chung (mục 1.2).
Erp2 làm **như một khuôn của engine** (mục 5): khuôn `Lãi gộp và lãi ròng` dựng sẵn gồm các dòng: Doanh thu thuần, Giá vốn, **Lãi gộp**, Chi phí khác (bán hàng, quản lý, tài chính), Thu nhập khác, **Lãi ròng**; `include_in_gross` thay bằng nhóm B02 của TT99 (Doanh thu thuần `ms_10` trừ Giá vốn `ms_11` = Lãi gộp, `ms_20`). Bộ lọc, cột, kỳ: giống R2 (mục 3).
Nếu khuôn rỗng hoặc người dùng sửa thì chạy bình thường như khuôn khác. Quyền `viewFinancial`. Ví dụ: cùng số mục 6.3: Lãi gộp 4.710.720.904,40; lãi ròng trước thuế 3.636.871.909,14.
**Lệch có ghi:** ERPNext phân "gộp" theo cờ trên từng tài khoản (`include_in_gross`); erp2 không thêm cờ ấy, dùng nhóm TT99 đã có, tránh hai cách định nghĩa lãi gộp.

### 9.6 R20: Tổng hợp công nợ theo đối tượng

Gộp ba báo cáo ERPNext (`customer_ledger_summary`, `supplier_ledger_summary`, `trial_balance_for_party`) thành một: **mỗi đối tượng một dòng**, cột **Số dư đầu kỳ, Phát sinh Nợ, Phát sinh Có, Số dư cuối kỳ** (kiểu Bảng cân đối số phát sinh theo đối tượng), kèm cột "Hoá đơn trong kỳ", "Đã thanh toán", "Trả lại" của `customer_ledger_summary`.

| fieldname              | Nhãn ERPNext                  | Nhãn tiếng Việt                      | Kiểu                                      | Mặc định                             | Bắt buộc | Hiện khi |
| ---------------------- | ----------------------------- | ------------------------------------ | ----------------------------------------- | ------------------------------------ | -------- | -------- |
| `party_type`           | Party Type                    | Loại đối tượng                       | Chọn: Khách hàng, Nhà cung cấp, Nhân viên | Khách hàng                           | có       | luôn     |
| `parties`              | Party                         | Đối tượng                            | Chọn nhiều (có tìm)                       | trống                                | không    | luôn     |
| `from_date`, `to_date` | From Date, To Date            | Từ ngày, Đến ngày                    | Date                                      | đầu và cuối năm tài chính            | có       | luôn     |
| `accounts`             | Receivable or Payable Account | Tài khoản công nợ                    | Chọn nhiều                                | tất cả tài khoản cùng loại đối tượng | không    | luôn     |
| `cost_centers`         | Cost Center                   | Bộ phận                              | Chọn nhiều                                | trống                                | không    | luôn     |
| `hide_zero`            | (không có)                    | Ẩn đối tượng không phát sinh và dư 0 | Check                                     | bật                                  | không    | luôn     |

Phân trang bằng số (500 đối tượng một trang), sắp xếp theo mã đối tượng, chân bảng hiện tổng toàn bộ (một câu `SUM` riêng). Đọc `payment_ledger_entries` (chỉ mục `ple_report_account_party`), một câu `GROUP BY party` cho dư đầu kỳ và phát sinh bằng `CASE WHEN`; số câu 2 cố định.
Drill-down: ô đối tượng mở Sổ chi tiết công nợ của GĐ1; ô số mở với kỳ và đối tượng đã lọc. Quyền `viewFinancial`.
**Lệch có ghi:** TT99 có hai sổ riêng (S31-DN, S33-DN); erp2 để một báo cáo có `party_type` chọn được, in được cả hai. Nhân viên (tạm ứng) là mở rộng của erp2 (ERPNext chỉ khách hàng và nhà cung cấp ở `customer_ledger_summary` và `supplier_ledger_summary`).
Ví dụ: khách K1 dư đầu 5.000.000, hoá đơn 1.100.000, thu 3.000.000 → dư cuối 3.100.000 (Nợ).

---

## 10. Thứ tự build và phụ thuộc

B16 làm **sau B10** (kỳ kế toán, Phiếu kết chuyển, số dư đóng sổ) vì R1 đến R7 đọc `account_closing_balance` và cần quy ước kết chuyển; làm sau B15 không bắt buộc (hai báo cáo ngân hàng thuộc B15) và có thể song song với B11, B17 miễn đủ bảng ở cột "Cần".

| Bước | Việc                                                                                                                                                                                                                                         | Cần                        | Ghi chú                                                                                              |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------- |
| 1    | Migration: `account.account_category` và bảng nhóm (gd2-nhac-no-lap-lai-bao-cao.md 6), `financial_report_template`, `financial_report_row`, `accounting_report_run` (cột `manual`), cột `vat_deductible`, giá trị `outOfScope` của `vatKind` | B10 (khung kỳ)             | một migration nhiều bước, `down` đảo từng bước; kiểm trên cả SQLite và PostgreSQL                    |
| 2    | `readBalances()` (một hàm đọc số dư: `account_closing_balance` nếu có và `ignore_account_closing_balance` tắt, ngược lại sổ cái)                                                                                                             | B10                        | mục 1.3; cho R1 đến R7 dùng chung                                                                    |
| 3    | R1, R2, R3 (báo cáo chuẩn theo cây tài khoản)                                                                                                                                                                                                | bước 2                     | `Custom Source` chưa cần                                                                             |
| 4    | Engine R4 và registry `Custom Source` (mục 5.4)                                                                                                                                                                                              | bước 2                     | chưa có nguồn TT99                                                                                   |
| 5    | Nạp `account_category` cho `vn_tt99_2025.json` (mục 6.6) và bộ nạp sơ đồ gán nhóm khi nạp                                                                                                                                                    | bước 1                     | công ty đã có tài khoản thì nút "Gán nhóm theo TT99" cập nhật theo số hiệu, không ghi đè nhóm đã sửa |
| 6    | Nguồn tuỳ biến TT99 (6.5), khuôn B01, B02, B03 (6.2 đến 6.4)                                                                                                                                                                                 | bước 4, 5                  | `fxRevaluation` trả 0 đến khi B17 xong (mục 6.5.7)                                                   |
| 7    | R8 tờ khai GTGT (xong 2026-11-29)                                                                                                                                                                                                            | bước 1, `taxStatement` GĐ1 | mục 7.4 trước (`outOfScope`, `vat_deductible`), rồi màn                                              |
| 8    | Kiểm sổ (R9, R10, R11) và sổ bất biến trong báo cáo (xong 2026-11-29)                                                                                                                                                                        | B10 (sổ bất biến)          | mục 8.1 cần cờ dòng đảo                                                                              |
| 9    | R13 đến R16, R20 (xong 2026-11-29)                                                                                                                                                                                                           | bước 3 và 6                | R13, R14 cần chiều của B11 (bộ phận dùng được ngay)                                                  |
| 10   | Quyền: thêm action `finalizeTaxReturn` vào `accounting.reports` (quyết định 3: không tách `viewFinancial`, `viewStatutory`, `viewAudit`)                                                                                                     | bước 3                     | không cấp cho ai; thông báo chủ app                                                                  |
| 11   | Đo hiệu năng và test                                                                                                                                                                                                                         | tất cả                     | bên dưới                                                                                             |

**Tiến độ (2026-11-29, B16 phần 1, phần máy chủ):** bước 1 đến 6 và bước 10 đã làm (migration `202611292200_accounting_financial_reports`; cột `vat_deductible` và giá trị `outOfScope` để lại cho phần 2), kèm test `accounting-financial` (12), `accounting-financial-performance` và `database/accounting-financial-migration`. Bước 7 đến 9 đã làm ở B16 phần 2 (cùng ngày), kèm đo hiệu năng R8, R9; xem `.agents/rules/accounting.md` mục B16 phần 2. Chi tiết, chỗ lệch ERPNext và việc của giao diện ở `.agents/rules/accounting.md` mục B16 phần 1.

**Đo hiệu năng** (`tests/server/accounting-reports-performance.test.ts`, kế thừa phần GĐ1; chạy một mình với khoá `flock /tmp/erp2-heavy.lock`):

- sổ cái 100.000 dòng, 188 tài khoản: R1 một kỳ p95 dưới 300 ms, R2 dưới 300 ms, R5 (B01) và R6 (B02) dưới 500 ms cả hai cột, R7 trực tiếp dưới 1.500 ms, R8 dưới 400 ms (20.000 hoá đơn), R9 dưới 300 ms mỗi trang;
- **số câu truy vấn cố định** (khẳng định bằng đếm câu trong test, không theo số tài khoản, số kỳ hay số chứng từ);
- `EXPLAIN` mỗi câu chính dùng chỉ mục đã nêu (không quét toàn bảng);
- chạy với `FINANCIAL_STATEMENT_GL_ROWS_MAX` đặt thấp để kiểm đường 413 và đường chạy nền;
- chạy cả hai tiến trình (hai worker) cho `accounting_report_run`: không chạy trùng, chốt và bỏ chốt đúng.

**Các test bắt buộc ngoài hiệu năng** (đều theo mẫu `tests/server/`; tên mô tả hành vi):

- Mỗi báo cáo: có `view` thiếu `viewFinancial` hoặc `viewStatutory` hoặc `viewAudit` thì 403 `ACCOUNTING_REPORTS_FORBIDDEN`; chưa đăng nhập thì 401; lọc đúng.
- B01: `280 = 440` sau khi nạp đủ sổ ví dụ (có và không có Phiếu kết chuyển); tái phân loại 131 theo hạn; 131 có số dư Có chuyển sang nợ phải trả (mã 311 hoặc 312 theo `S` 6.5.2); tài khoản chưa gán nhóm có số dư thì dòng kiểm hiện.
- B02: số B02 ở hai chế độ (chưa kết chuyển, đã kết chuyển) **bằng nhau**; kết chuyển thủ công sang `911` không đổi số.
- B03: sổ nhỏ ở mục 6.4.3 ra đúng `ms_70 = 1.300.000`; một chứng từ không phân loại được hiện ở "Chưa phân loại" và làm dòng kiểm khác 0.
- R8: sổ nhỏ ở mục 7.6 ra [36] = 75.000, [40] = 65.000; [26] bằng `taxStatement(sales).groups.exempt.taxable`, [32a] bằng nhóm `notDeclared`, [29] bằng nhóm `rate0`; không thể chốt khi có nhóm `other`; chốt xong [22] của kỳ sau lấy [43].
- Khuôn: phát hiện vòng tham chiếu, `reference_code` trùng, nguồn tuỳ biến không đăng ký; chạy lại lần chạy đã chốt ra đúng số và băm.
- Mã số: một test đọc ba khuôn dựng sẵn, so tập mã số với **danh sách mã trích từ mẫu** (tệp dữ liệu `tests/fixtures/tt99-indicator-codes.json`: 126 mã B01, 21 mã B02, 37 mã B03 gián tiếp, 8 mã riêng B03 trực tiếp) để không lệch mã khi sửa khuôn; không đánh lại mã số.

**Cách đối chiếu mã số khi soạn tài liệu** (chương trình tạm, không nằm trong repo): đọc văn bản mẫu B01, B02, B03 đã trích, rút cột "Mã số" bằng biểu thức chính quy và so với các bảng ở mục 6.2 đến 6.4; không lệch mã nào. B16 chuyển phép so này thành test ở trên.

---

## 11. Ảnh hưởng tới phần GĐ1

Chỉ liệt kê chỗ B16 **đụng vào** phần GĐ1 đã chạy; mọi thay đổi đều qua migration mới, không sửa migration cũ.

| Chỗ                                                            | Việc                                                                                                  | Phạm vi                                                                                                                                                                  |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `server/accounting/types.ts:441`, `VAT_KINDS`                  | thêm `outOfScope`                                                                                     | cột chọn của mẫu thuế; mẫu thuế dựng sẵn thêm một mục "Không thuộc phạm vi chịu thuế GTGT"                                                                               |
| `server/accounting/reports/tax-statement.ts`                   | `RATE_GROUPS` thêm `outOfScope`; `groups` và `rows` tính thêm nhóm này; thêm tham số `deductibleOnly` | hợp đồng API của bảng kê **thêm** giá trị nhóm; màn bảng kê phải hiện nhóm mới (nếu không có hoá đơn nào thì ẩn)                                                         |
| Dòng thuế hoá đơn mua                                          | cột `vat_deductible` (Check, mặc định đúng)                                                           | migration thêm cột; hoá đơn đã duyệt giữ giá trị mặc định                                                                                                                |
| `account.account_category` và nạp sơ đồ (`chart.ts:58`)        | điền khoá `account_category` cho từng nút `vn_tt99_2025.json`                                         | tài khoản **đã có** trong công ty: nút "Gán nhóm theo TT99" một lần                                                                                                      |
| Phiếu kết chuyển (B10)                                         | đặt cờ `is_period_closing_voucher_entry` trên dòng sổ                                                 | R1 đến R7 đọc cờ này; B10 phải ghi cờ như ERPNext                                                                                                                        |
| `accounting.reports`                                           | thêm action `viewFinancial`, `viewStatutory`, `viewAudit`, `finalizeTaxReturn`                        | người **chỉ có** `view` hiện **mất** quyền ở các báo cáo mới và tab "Đối chiếu sổ công nợ" (R11) cho tới khi chủ app cấp action tương ứng; báo cho chủ app, không tự cấp |
| `ledgerCheck` (R11)                                            | đưa vào màn "Kiểm sổ" và đổi quyền sang `viewAudit`                                                   | đường API cũ giữ tên, đổi bước kiểm quyền                                                                                                                                |
| `server/accounting/posting.ts`                                 | **không đổi**                                                                                         | B16 chỉ đọc sổ; sổ bất biến ở B10                                                                                                                                        |
| `.agents/rules/accounting.md`                                  | thêm mục "Báo cáo tài chính" ghi: ba loại báo cáo, quy tắc `account_category`, nguồn tuỳ biến, quyền  | khi B16 xong; mục "lệch ERPNext có chủ ý" gỡ các lệch mà B10 và B17 làm hết lý do (accounting-completion-plan.md dòng 58)                                                |
| `docs/design/accounting-fields/gd2-nhac-no-lap-lai-bao-cao.md` | không chép lại; thêm `negative_style` cho `financial_report_template` (mục 6.1 của file này)          | một cột; cập nhật bảng trường ở đó                                                                                                                                       |
| `docs/design/accounting-ui.md`                                 | không đổi; mục "Làm lại 3" đã đủ cho khung báo cáo                                                    | Các nút "Nạp khuôn TT99", "Chốt", "So với lần chạy" là thêm trong khung, ghi bằng U11                                                                                    |

Bảng GĐ1 **không** có cột nào bị bỏ hay đổi nghĩa.

---

## 12. Chỗ chưa chắc

Mỗi điểm dưới đây cần người có thẩm quyền quyết (chủ app hoặc kế toán trưởng) hoặc cần kiểm lại trước khi coi là chốt.

1. **Văn bản gốc Thông tư 99.** Không tải được bản PDF hay `.doc` có lớp chữ từ trang chính thức; số liệu mẫu và hướng dẫn lấy từ các bản chép (einvoice.vn, Google Docs, helpact.misa.vn, ketoanthienung.net, ketoanleanh.edu.vn) và **đối chiếu giữa các nguồn**.
   Mã số B01, B02, B03 khớp giữa mẫu và hướng dẫn; **chữ** của tên chỉ tiêu theo bản chép phổ biến nhất. Kế toán trưởng nên đối chiếu một lần với bản PDF chính thức trước khi dùng nộp báo cáo.
2. **Mẫu B03 trực tiếp.** Phụ lục IV in mẫu B03-DN theo phương pháp **gián tiếp**; khung trực tiếp với mã 01 đến 07 và 20 lấy từ phần hướng dẫn lập (và mẫu giữa niên độ B03a). Nếu mẫu chính thức của phương pháp trực tiếp có thêm mã (ví dụ tách "Tiền thu khác" khỏi "Thu từ cho vay") thì bảng 6.4.2 cần thêm.
3. **Hướng dẫn nhầm số hiệu tài khoản.** Hướng dẫn AMIS ghi `1281`, `4112`, `341`, `1383` ở chỗ không khớp `vn_tt99_2025.json` (mục 6.6, ghi chú 2). Đã theo số hiệu **thực của chart**; cần kế toán trưởng xác nhận ba chỗ: `41112` vào mã 411b, `1383` vào mã 163, và `2292` làm nhóm dự phòng đầu tư dài hạn khác.
4. **Dòng tiền theo đối ứng (B03).** Bảng 6.4.3 là cách **đọc đúng chữ hướng dẫn**; chỗ đa nghĩa (một chứng từ có nhiều dòng đối ứng cùng chiều, hoá đơn có chiết khấu thanh toán, bù trừ công nợ không qua tiền) có thể cho số khác với phần mềm khác. Test mục 10 chỉ bao ca đơn giản; nên chạy thử một năm dữ liệu thật rồi so với B03 tay của kế toán.
5. **Đơn vị tiền** của B01 đến B03: GĐ2 in **đồng**. Kế toán nhiều công ty in nghìn đồng hay triệu đồng; cần chọn thêm ở khuôn (`unit_divisor`) khi chủ app muốn.
6. **Chu kỳ kinh doanh dài hơn 12 tháng** (mục 6.5.1 bước 5): tách ngắn hạn, dài hạn bằng 12 tháng cố định kể từ ngày chốt. Công ty có chu kỳ dài hơn phải sửa tham số `term` của khuôn.
7. **`1383`** (mục 6.6): hướng dẫn mã 163 ghi "thuế thu nhập doanh nghiệp đã nộp thừa" nhưng chart ghi `1383` là thuế tiêu thụ đặc biệt của hàng nhập khẩu; chưa biết đúng nghĩa nào ở bản chính thức.
8. **Mẫu 01/GTGT của Thông tư 89/2026.** Không có bản mẫu dạng chữ; các chỉ tiêu [32b], [34a] và công thức [27] lấy từ hướng dẫn kê khai đã cập nhật (một nguồn có công thức `[27] = [29]+[30]+[32]+[32a]−[32b]` mà **chưa thấy** nguồn thứ hai xác nhận); nên đối chiếu với mẫu chính thức trước khi dùng nộp.
9. **Kỳ khai quý** và thiết lập `vatFilingPeriod`: chưa có ở `companies`; GĐ2 chỉ làm tháng nếu chủ app không bổ sung.
10. **Hàng nhập khẩu** ([23a], [24a]): cần cờ trên hoá đơn mua và tờ khai hải quan; đề xuất cột `is_import`, chưa quyết (nhập tay trong lúc chờ).
11. **Tệp XML nộp qua HTKK** hoặc thuế điện tử: **không làm** ở GĐ2; chỉ xuất Excel. Nếu cần, thêm sau với mẫu XML chính thức của cơ quan thuế.
12. **Cờ dòng đảo** của sổ bất biến (mục 8.1 điểm 3): chưa rõ B10 có thêm cột `reversal_of` hay không; nếu không, báo cáo kiểm suy từ cặp dòng đối xứng cùng chứng từ (chậm hơn).
13. **Hiệu năng trên dữ liệu thật:** các ngưỡng p95 ở mục 10 là mục tiêu **chưa đo** (phần mềm chưa có); đo khi B16 làm, chỉnh `FINANCIAL_STATEMENT_GL_ROWS_MAX` theo kết quả.
14. **Tài khoản `113` (tiền đang chuyển)** chưa có `account_type = Cash` trong chart; R3 và B03 cần; xác nhận sửa chart hay chỉ gán nhóm.

### Quyết định của điều phối (2026-11-29)

Các điểm cần quyết ở mục 12, điều phối chốt như sau. Không điểm nào là chủ dự án chọn.

1. **`vatKind = outOfScope` và cột `vat_deductible` trên dòng thuế của hoá đơn mua: làm.** Tờ khai 01/GTGT bắt buộc tách thuế đầu vào được khấu trừ, và tách hàng không thuộc diện kê khai. Không có hai trường này thì không lập đúng tờ khai. Migration mới thêm cột; mặc định `vat_deductible = true` để giữ đúng số liệu cũ.
2. **Cờ hàng nhập khẩu cho chỉ tiêu [23a], [24a]: làm.** Cờ đặt trên hoá đơn mua, mặc định tắt.
3. **Quyền: không tách quyền xem.** Mọi báo cáo GĐ2 dùng quyền `accounting.reports.view` sẵn có. Như vậy người đang xem được báo cáo không mất quyền nào, kể cả tab đối chiếu công nợ. Chỉ thêm một action mới, `finalizeTaxReturn` (chốt tờ khai), vì đó là thao tác ghi. Action mới không cấp cho ai và không gắn vào `authenticated:*` hay `member`. Quản trị gán qua màn quyền.
4. **Văn bản Thông tư 99 và công thức [27]:** phiên build B16 đối chiếu thêm một nguồn độc lập trước khi chốt. Màn B01, B02, B03 và 01/GTGT ghi dòng "Số liệu cần kế toán trưởng soát trước khi nộp" cho tới khi có người soát.
