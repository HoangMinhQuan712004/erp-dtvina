# Giai đoạn 3, phần 3b: ngân sách, phân bổ theo kỳ, phân bổ doanh thu và chi phí nhiều kỳ

Trạng thái: **đặc tả trường; phần máy chủ của B18 (ngân sách, mục 1, 2, 6.2) đã làm xong (2026-11-30), giao diện U-B18 chưa làm; phần máy chủ của phân bổ nhiều kỳ (mục 3, B19) đã làm xong (2026-11-30), giao diện U-B19 chưa làm.** Chỗ erp2 lệch ERPNext ghi ở mục B18 của [accounting.md của quy tắc](../../../.agents/rules/accounting.md). Việc S6 của [accounting-completion-plan.md](../accounting-completion-plan.md); đầu vào cho **B18** (ngân sách) và **B19** (phân bổ nhiều kỳ). Đọc cùng
[accounting.md](../accounting.md) (mục 4 chứng từ, mục 6 phần nâng cao, mục 10 quyền, mục 13 giai đoạn), [accounting.md của quy tắc](../../../.agents/rules/accounting.md) (đường ghi sổ ở "Sổ cái và đường ghi sổ (B4)")
và [báo cáo tìm hiểu](../../research/erpnext-ke-toan.md). Nguồn: mã ERPNext tại `erpnext/accounts/doctype/<tên>/<tên>.json` (mảng `fields`, đã bỏ trường bố cục Section Break, Column Break, Tab Break,
HTML, Button, Heading, Fold), tệp `.py` và `.js` cạnh nó, `erpnext/controllers/budget_controller.py`, `erpnext/accounts/deferred_revenue.py` và `erpnext/accounts/services/deferred_accounting.py`. Đường dẫn
`file:dòng` bên dưới tính từ `erpnext/accounts/doctype/<doctype>/` (trừ khi ghi khác), số dòng theo bản mã đang có ở `/root/jobs/erpnext`. Tôi chỉ đọc mã, không chạy ERPNext; mọi ví dụ số là số tính tay theo luật ở mã.

Mục đích như các bảng trường trước: mỗi màn hình nhập liệu có đúng và đủ trường như ERPNext, mỗi trường một giai đoạn, để việc build làm đủ, không tự bớt, không tự thêm.
Ngoại tệ, đánh giá lại, sổ tài chính và bảo lãnh ngân hàng nằm ở [gd3-ngoai-te.md](gd3-ngoai-te.md); tài sản cố định ở [gd3-tai-san.md](gd3-tai-san.md).

**Vì sao ngân sách và phân bổ nhiều kỳ cùng một tệp.** Cả hai là "bút toán do hệ thống kiểm hoặc sinh theo thời gian từ một khai báo": ngân sách là **kiểm** ở đường ghi sổ theo các kỳ đã chia sẵn;
phân bổ nhiều kỳ là **sinh** bút toán theo các kỳ chia từ ngày bắt đầu đến ngày kết thúc dịch vụ. Cả hai dùng chung một cách chia kỳ theo tháng, một cách đọc "đã dùng bao nhiêu từ sổ cái", và việc nền theo tháng. Tách khỏi
tệp ngoại tệ vì không dính tỷ giá (chỉ đụng cột `base_*` khi hoá đơn là ngoại tệ, xem mục 3).

## Tóm tắt số trường theo giai đoạn

Đếm theo `fieldname` (đã bỏ trường bố cục); đã đối chiếu từng `fieldname` với tệp JSON (danh sách khớp từng chữ). Cột "Kho" là trường làm cùng giai đoạn Kho (vì phụ thuộc yêu cầu mua hàng và đơn mua mà erp2 chưa có).

| Doctype                           | Số trường |    GĐ3 |   Kho | Không làm |
| --------------------------------- | --------: | -----: | ----: | --------: |
| `budget`                          |        29 |     19 |     9 |         1 |
| `budget_distribution`             |         4 |      4 |     0 |         0 |
| `budget_account`                  |         2 |      0 |     0 |         2 |
| `monthly_distribution`            |         3 |      0 |     0 |         3 |
| `monthly_distribution_percentage` |         2 |      0 |     0 |         2 |
| `process_deferred_accounting`     |         7 |      6 |     0 |         1 |
| **Cộng**                          |    **47** | **29** | **9** |     **9** |

Các trường phân bổ nhiều kỳ **nằm ở bảng khác** (dòng hoá đơn, mặt hàng, công ty, cài đặt kế toán) đã ghi ở GĐ3 trong [hoa-don.md](hoa-don.md) và [khai-bao.md](khai-bao.md), không đếm lại; mục 3 liệt kê và nói luật của chúng.

## Quy ước đọc bảng

Như [gd3-ngoai-te.md, "Quy ước đọc bảng"](gd3-ngoai-te.md#quy-ước-đọc-bảng): cột `fieldname`, nhãn ERPNext, cột erp2 (camelCase), nhãn tiếng Việt, kiểu, options, bắt buộc, mặc định, `depends_on`
(gồm cả điều kiện bắt buộc và chỉ đọc), cột "Chỉ đọc / sao chép / ghi chú" (từ khoá **chỉ đọc**, **sửa được sau duyệt**, **không sao chép** lấy thẳng từ cờ trong JSON) và giai đoạn (`3`, `Kho` hoặc `Không làm` kèm lý do).

Bốn điểm riêng của phần này:

- **Một công ty, một tiền tệ công ty (VND).** Ngân sách tính bằng tiền công ty. Hoá đơn ngoại tệ đi vào ngân sách theo cột `base_*` (tiền công ty) của dòng sổ cái; xem mục 3.
- **Ngân sách kiểm trên sổ cái, không trên chứng từ.** Mọi chứng từ ghi sổ cái đều qua một cửa kiểm duy nhất ở đường ghi sổ (bước 1 trong thứ tự mười bước, [accounting.md của quy tắc](../../../.agents/rules/accounting.md): "Thứ tự kiểm
  (`prepareEntries`): 1 ngân sách (guard)"). Hiện guard `validateBudget` **chưa nối** (ghi ở mục "Sổ cái và đường ghi sổ (B4)").
- **Việc dài chạy nền.** Phân bổ nhiều kỳ đi qua `@nocobase/jobs`, **idempotent**, không `setInterval`, không để hai tiến trình cùng làm một dòng
  ([architecture.md](../../../.agents/rules/architecture.md), [redis-plugins.md](../../../.agents/rules/redis-plugins.md)). Mục 4.4 nói cụ thể.
- **Quyền.** ERPNext phân quyền theo vai trò đứng trên từng doctype. Erp2 theo [accounting.md mục 10](../accounting.md#10-quyền): `doc.<loại>` cho chứng từ và danh mục, `accounting.settings` cho cài đặt,
  `accounting.reports.view` cho báo cáo. Mỗi doctype dưới đây ghi quyền ERPNext và đề xuất ánh xạ.

---

## 1. Ngân sách (Budget)

Bản mã ERPNext đang có là **cấu trúc mới (phiên bản 16)**: **mỗi ngân sách một tài khoản**, trải trên một hay nhiều năm tài chính, chia thành các kỳ. Cấu trúc cũ (một ngân sách chứa bảng nhiều tài khoản, chia theo "Monthly Distribution")
đã được vá thành các ngân sách mới ở `patches/v16_0/migrate_budget_records_to_new_structure.py`. Erp2 **chỉ làm cấu trúc mới**; bảng con `budget_account` và doctype `monthly_distribution` **Không làm** (mục 1.3, 1.4).
Cài đặt cũ `use_legacy_budget_controller` (mặc định tắt ở bản mã này) cũng **Không làm** ([khai-bao.md](khai-bao.md) đã ghi "erp2 chỉ làm bộ mới").

### 1.1 `budget` — Ngân sách (Budget)

Màn hình nhập, GĐ3, **có duyệt** (duyệt mới có hiệu lực kiểm; `docstatus = 1` là điều kiện của mọi truy vấn kiểm, `budget_controller.py:164`). `autoname = naming_series:`; theo dõi thay đổi. Quyền ERPNext: **chỉ**
`Accounts Manager` đọc-viết-tạo-xoá-duyệt-huỷ. Đề xuất cho erp2: `doc.budget` (xem, tạo, sửa, duyệt, huỷ) cho kế toán trưởng; người có quyền xem báo cáo ngân sách đọc. Người lập chứng từ **không** cần quyền ở bảng này để bị kiểm
(kiểm chạy theo đường ghi sổ chứ không theo quyền của người lập).

| fieldname                                                      | Label ERPNext                                                        | Cột erp2                                                | Nhãn tiếng Việt                                             | Kiểu     | Options                                    | Bắt buộc | Mặc định           | `depends_on`                                                                             | Chỉ đọc / sao chép / ghi chú                                                                                                                                                                                                                         | GĐ        |
| -------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------- | -------- | ------------------------------------------ | -------- | ------------------ | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `budget_against`                                               | Budget Against                                                       | `budgetAgainst`                                         | Lập ngân sách theo                                          | Select   | / Cost Center / Project                    | có       | `Cost Center`      | chỉ đọc khi `eval: doc.revision_of`                                                      | `Cost Center` (bộ phận chi phí), `Project` (dự án); ERPNext thêm mỗi chiều kế toán đang bật vào danh sách này (`accounting_dimension.py:164-214`); erp2 thêm năm chiều `dimension1..5` của B11, xem "Chỗ chưa chắc" 2; đã lập từ bản sửa thì chỉ đọc | 3         |
| `company`                                                      | Company                                                              | `company`                                               | Công ty                                                     | Link     | Company                                    | có       |                    | chỉ đọc khi `eval: doc.revision_of`                                                      | một công ty: giá trị cố định, ẩn                                                                                                                                                                                                                     | 3         |
| `cost_center`                                                  | Cost Center                                                          | `costCenter`                                            | Bộ phận chi phí                                             | Link     | Cost Center                                |          |                    | hiện khi `eval:doc.budget_against == 'Cost Center'`; chỉ đọc khi `eval: doc.revision_of` | hiện khi lập theo bộ phận; nếu bộ phận là nhóm thì ngân sách áp cho **mọi bộ phận con** (`build_budget_keys`, `controllers/budget_controller.py:111-129`)                                                                                            | 3         |
| `project`                                                      | Project                                                              | `project`                                               | Dự án                                                       | Link     | Project                                    |          |                    | hiện khi `eval:doc.budget_against == 'Project'`; chỉ đọc khi `eval: doc.revision_of`     | hiện khi lập theo dự án                                                                                                                                                                                                                              | 3         |
| `amended_from`                                                 | Amended From                                                         | `amendedFrom`                                           | Sửa từ                                                      | Link     | Budget                                     |          |                    |                                                                                          | chỉ đọc; không sao chép; trường nội bộ Frappe; erp2 dùng "sửa ngân sách" bằng `revision_of`                                                                                                                                                          | Không làm |
| `applicable_on_material_request`                               | Applicable on Material Request                                       | `applicableOnMaterialRequest`                           | Áp dụng cho yêu cầu mua hàng                                | Check    |                                            |          | `0`                |                                                                                          | erp2 chưa có yêu cầu mua hàng (Material Request); làm cùng giai đoạn Kho                                                                                                                                                                             | Kho       |
| `action_if_annual_budget_exceeded_on_mr`                       | Action if Annual Budget Exceeded on MR                               | `actionIfAnnualBudgetExceededOnMr`                      | Hành động khi vượt ngân sách năm (yêu cầu mua)              | Select   | / Stop / Warn / Ignore                     |          | `Stop`             | hiện khi `eval:doc.applicable_on_material_request == 1`                                  | sửa được sau duyệt; `Stop`/`Warn`/`Ignore`; như trên                                                                                                                                                                                                 | Kho       |
| `action_if_accumulated_monthly_budget_exceeded_on_mr`          | Action if Accumulated Monthly Budget Exceeded on MR                  | `actionIfAccumulatedMonthlyBudgetExceededOnMr`          | Hành động khi vượt ngân sách luỹ kế tháng (yêu cầu mua)     | Select   | / Stop / Warn / Ignore                     |          | `Warn`             | hiện khi `eval:doc.applicable_on_material_request == 1`                                  | sửa được sau duyệt; như trên                                                                                                                                                                                                                         | Kho       |
| `applicable_on_purchase_order`                                 | Applicable on Purchase Order                                         | `applicableOnPurchaseOrder`                             | Áp dụng cho đơn mua                                         | Check    |                                            |          | `0`                |                                                                                          | erp2 chưa có đơn mua; làm cùng giai đoạn Kho; bật thì bắt buộc bật "chi phí thực tế" (`validate_applicable_for`, `budget.py:176`)                                                                                                                    | Kho       |
| `action_if_annual_budget_exceeded_on_po`                       | Action if Annual Budget Exceeded on PO                               | `actionIfAnnualBudgetExceededOnPo`                      | Hành động khi vượt ngân sách năm (đơn mua)                  | Select   | / Stop / Warn / Ignore                     |          | `Stop`             | hiện khi `eval:doc.applicable_on_purchase_order == 1`                                    | sửa được sau duyệt; như trên                                                                                                                                                                                                                         | Kho       |
| `action_if_accumulated_monthly_budget_exceeded_on_po`          | Action if Accumulated Monthly Budget Exceeded on PO                  | `actionIfAccumulatedMonthlyBudgetExceededOnPo`          | Hành động khi vượt ngân sách luỹ kế tháng (đơn mua)         | Select   | / Stop / Warn / Ignore                     |          | `Warn`             | hiện khi `eval:doc.applicable_on_purchase_order == 1`                                    | sửa được sau duyệt; như trên                                                                                                                                                                                                                         | Kho       |
| `applicable_on_booking_actual_expenses`                        | Applicable on booking actual expenses                                | `applicableOnBookingActualExpenses`                     | Áp dụng cho chi phí thực tế khi ghi sổ                      | Check    |                                            |          | `0`                |                                                                                          | nếu không bật gì thì tự bật cái này (`budget.py:189-193`); đây là kiểm duy nhất chạy ở GĐ3                                                                                                                                                           | 3         |
| `action_if_annual_budget_exceeded`                             | Action if Annual Budget Exceeded on Actual                           | `actionIfAnnualBudgetExceeded`                          | Hành động khi vượt ngân sách năm (chi phí thực tế)          | Select   | / Stop / Warn / Ignore                     |          | `Stop`             | hiện khi `eval:doc.applicable_on_booking_actual_expenses == 1`                           | sửa được sau duyệt; `Stop` chặn ghi sổ; `Warn` báo nhưng cho qua; `Ignore` bỏ qua                                                                                                                                                                    | 3         |
| `action_if_accumulated_monthly_budget_exceeded`                | Action if Accumulated Monthly Budget Exceeded on Actual              | `actionIfAccumulatedMonthlyBudgetExceeded`              | Hành động khi vượt ngân sách luỹ kế tháng (chi phí thực tế) | Select   | / Stop / Warn / Ignore                     |          | `Warn`             | hiện khi `eval:doc.applicable_on_booking_actual_expenses == 1`                           | sửa được sau duyệt; như trên                                                                                                                                                                                                                         | 3         |
| `naming_series`                                                | Series                                                               | `namingSeries`                                          | Mẫu đánh số                                                 | Select   | BUDGET-.########                           | có       | `BUDGET-.########` |                                                                                          | không sao chép; đặt một lần; erp2 dùng mẫu đánh số theo điều kiện đã có ([numbering.md](../../../.agents/rules/numbering.md)); mặc định ERPNext `BUDGET-.########`                                                                                   | 3         |
| `applicable_on_cumulative_expense`                             | Applicable on Cumulative Expense                                     | `applicableOnCumulativeExpense`                         | Áp dụng cho chi phí luỹ kế                                  | Check    |                                            |          | `0`                |                                                                                          | luỹ kế là cộng yêu cầu mua, đơn mua và chi phí thực tế (`handle_cumulative_overlimit`, `budget_controller.py:401`); khi chưa có hai loại đầu thì luỹ kế bằng chi phí thực tế, trùng một kiểm; làm cùng giai đoạn Kho                                 | Kho       |
| `action_if_annual_exceeded_on_cumulative_expense`              | Action if Anual Budget Exceeded on Cumulative Expense                | `actionIfAnnualExceededOnCumulativeExpense`             | Hành động khi vượt ngân sách năm (luỹ kế)                   | Select   | / Stop / Warn / Ignore                     |          |                    | hiện khi `eval:doc.applicable_on_cumulative_expense == 1`                                | như trên                                                                                                                                                                                                                                             | Kho       |
| `action_if_accumulated_monthly_exceeded_on_cumulative_expense` | Action if Accumulative Monthly Budget Exceeded on Cumulative Expense | `actionIfAccumulatedMonthlyExceededOnCumulativeExpense` | Hành động khi vượt ngân sách luỹ kế tháng (luỹ kế)          | Select   | / Stop / Warn / Ignore                     |          |                    | hiện khi `eval:doc.applicable_on_cumulative_expense == 1`                                | như trên                                                                                                                                                                                                                                             | Kho       |
| `budget_distribution`                                          | Budget Distribution                                                  | `budgetDistribution`                                    | Phân bổ ngân sách theo kỳ                                   | Table    | Budget Distribution                        |          |                    |                                                                                          | bảng con `budget_distribution`; tự dựng khi lưu (`allocate_budget`, `budget.py:242`)                                                                                                                                                                 | 3         |
| `account`                                                      | Account                                                              | `account`                                               | Tài khoản                                                   | Link     | Account                                    | có       |                    | chỉ đọc khi `eval: doc.revision_of`                                                      | bắt buộc; lá, cùng công ty, loại lãi lỗ (thu nhập hoặc chi phí) (`validate_account`, `budget.py:151`); chỉ đọc khi đã là bản sửa                                                                                                                     | 3         |
| `budget_amount`                                                | Budget Amount                                                        | `budgetAmount`                                          | Số tiền ngân sách                                           | Currency |                                            | có       |                    |                                                                                          | bắt buộc; lớn hơn 0 (`validate_budget_amount`, `budget.py:82`); bản mã này là **một tài khoản cho mỗi ngân sách**                                                                                                                                    | 3         |
| `revision_of`                                                  | Revision Of                                                          | `revisionOf`                                            | Sửa từ ngân sách                                            | Data     |                                            |          |                    |                                                                                          | chỉ đọc; không sao chép; tên ngân sách cũ; đặt bởi `revise_budget` (`budget.py:881`)                                                                                                                                                                 | 3         |
| `distribute_equally`                                           | Distribute Equally                                                   | `distributeEqually`                                     | Chia đều                                                    | Check    |                                            |          | `1`                |                                                                                          | bật: dựng lại các kỳ chia đều; tắt: người dùng sửa số từng kỳ (`budget.py:258-313`)                                                                                                                                                                  | 3         |
| `from_fiscal_year`                                             | From Fiscal Year                                                     | `fromFiscalYear`                                        | Từ năm tài chính                                            | Link     | Fiscal Year                                | có       |                    | chỉ đọc khi `eval: doc.revision_of`                                                      | bắt buộc; năm phải thuộc công ty (`validate_fiscal_year_company`, `budget.py:92`)                                                                                                                                                                    | 3         |
| `to_fiscal_year`                                               | To Fiscal Year                                                       | `toFiscalYear`                                          | Đến năm tài chính                                           | Link     | Fiscal Year                                | có       |                    | chỉ đọc khi `eval: doc.revision_of`                                                      | bắt buộc; không trước năm bắt đầu                                                                                                                                                                                                                    | 3         |
| `budget_start_date`                                            | Budget Start Date                                                    | `budgetStartDate`                                       | Ngày bắt đầu                                                | Date     |                                            |          |                    |                                                                                          | ẩn; tính từ `from_fiscal_year.year_start_date` (`set_fiscal_year_dates`, `budget.py:99`)                                                                                                                                                             | 3         |
| `budget_end_date`                                              | Budget End Date                                                      | `budgetEndDate`                                         | Ngày kết thúc                                               | Date     |                                            |          |                    |                                                                                          | ẩn; tính từ `to_fiscal_year.year_end_date`                                                                                                                                                                                                           | 3         |
| `distribution_frequency`                                       | Distribution Frequency                                               | `distributionFrequency`                                 | Tần suất phân bổ                                            | Select   | Monthly / Quarterly / Half-Yearly / Yearly | có       | `Monthly`          | chỉ đọc khi `eval: doc.revision_of`                                                      | `Monthly` / `Quarterly` / `Half-Yearly` / `Yearly`; mặc định `Monthly`                                                                                                                                                                               | 3         |
| `budget_distribution_total`                                    | Budget Distribution Total                                            | `budgetDistributionTotal`                               | Tổng đã phân bổ                                             | Currency |                                            |          |                    |                                                                                          | chỉ đọc; không sao chép; tổng `amount` của các kỳ                                                                                                                                                                                                    | 3         |

#### Dòng phân bổ theo kỳ: `budget_distribution`

Bảng con `budget_distribution`. Số trường: 4.

| fieldname    | Label ERPNext | Cột erp2    | Nhãn tiếng Việt | Kiểu     | Options | Bắt buộc | Mặc định | `depends_on` | Chỉ đọc / sao chép / ghi chú                                                                          | GĐ  |
| ------------ | ------------- | ----------- | --------------- | -------- | ------- | -------- | -------- | ------------ | ----------------------------------------------------------------------------------------------------- | --- |
| `start_date` | Start Date    | `startDate` | Từ ngày         | Date     |         | có       |          |              | chỉ đọc; chỉ đọc; đầu kỳ (ngày đầu tháng; kỳ cuối có thể ngắn hơn nếu năm tài chính không tròn tháng) | 3   |
| `end_date`   | End Date      | `endDate`   | Đến ngày        | Date     |         | có       |          |              | chỉ đọc; chỉ đọc; cuối kỳ                                                                             | 3   |
| `amount`     | Amount        | `amount`    | Số tiền         | Currency |         | có       |          |              | `ngân sách × tỷ lệ / 100`, làm tròn 3 chữ số (`add_allocated_amount`, `budget.py:353`)                | 3   |
| `percent`    | Percent       | `percent`   | Tỷ lệ (%)       | Percent  |         | có       |          |              | chia đều: `100 / số kỳ`; người dùng sửa thì phải cộng đủ 100 (sai số 0,10)                            | 3   |

#### Luật kiểm và tính tự động khi lưu

`validate` (`budget.py:70`) theo thứ tự:

1. **Đối tượng bắt buộc** (`:71`): lập theo bộ phận chi phí thì phải chọn bộ phận; theo dự án thì phải chọn dự án.
2. **`validate_budget_amount`** (`:82`): số tiền lớn hơn 0.
3. **`validate_fiscal_year`** (`:86`) và `validate_fiscal_year_company` (`:92`): năm tài chính chọn phải dùng cho công ty (ERPNext có bảng `Fiscal Year Company`; erp2 một công ty nên luôn đúng).
4. **`set_fiscal_year_dates`** (`:99`): `budget_start_date = ngày đầu của from_fiscal_year`, `budget_end_date = ngày cuối của to_fiscal_year`; bắt đầu sau kết thúc thì từ chối ("From Fiscal Year cannot be greater than To Fiscal Year").
5. **`validate_duplicate`** (`:112`): không được có ngân sách khác (không huỷ, `docstatus < 2`) **cùng công ty, cùng đối tượng (bộ phận hoặc dự án hoặc chiều), cùng tài khoản và có khoảng năm chồng lên** (`DuplicateBudgetError`).
   Hai khoảng chồng khi `năm bắt đầu của cái kia ≤ ngày kết thúc mới` và `năm kết thúc của cái kia ≥ ngày bắt đầu mới`.
6. **`validate_account`** (`:151`): tài khoản bắt buộc; không được là tài khoản nhóm; cùng công ty; **loại báo cáo "Lãi lỗ"** (thu nhập hoặc chi phí), vì ngân sách chỉ có nghĩa với tài khoản kết quả kinh doanh.
7. **`set_null_value`** (`:170`): lập theo bộ phận thì xoá `project`; lập theo dự án thì xoá `cost_center`.
8. **`validate_applicable_for`** (`:176`): bật "yêu cầu mua" thì phải bật cả "đơn mua" và "chi phí thực tế"; bật "đơn mua" thì phải bật "chi phí thực tế"; không bật gì thì tự bật "chi phí thực tế". Nghĩa: các phạm vi lồng nhau
   (yêu cầu mua ⊂ đơn mua ⊂ chi phí thực tế).
9. **`validate_existing_expenses`** (`:194`; bỏ qua nếu là bản sửa mới tạo): tổng chi phí thực tế đã có trong khoảng `budget_start_date` đến `budget_end_date` ở tài khoản và đối tượng này **không được vượt** số tiền ngân sách mới
   ("Spending for Account … has already exceeded the new allocated budget"). `get_actual_expense` (`:757`) cộng nợ trừ có của sổ cái trong khoảng, gồm cả bộ phận con nếu bộ phận là nhóm.

`before_save` (`:235`): `allocate_budget` (chia kỳ) rồi `budget_distribution_total = Σ amount`. `on_update` (`:239`): `validate_distribution_totals` (`:357`): tổng `amount` các kỳ lệch số tiền ngân sách quá 0,10 thì từ chối ("Total distributed amount must be equal to
Budget Amount"), tổng `percent` lệch 100 quá 0,10 thì từ chối. (Kiểm này **bỏ qua** khi bản ghi sẽ được dựng lại các kỳ.)

**Chia kỳ** (`allocate_budget`, `:242-313`):

- Khi nào dựng lại các kỳ (`should_regenerate_budget_distribution`, `:281`): chưa có kỳ nào; hoặc một trong `from_fiscal_year`, `to_fiscal_year`, `budget_amount`, `distribution_frequency` đổi so với bản đã lưu; hoặc cờ `distribute_equally` đang bật.
- Dựng (`_regenerate_distribution`, `:300`): `get_budget_periods` (`:315`) đi từ **đầu tháng của `budget_start_date`** tới `budget_end_date`, mỗi bước cộng 1, 3, 6 hoặc 12 tháng theo `distribution_frequency`; kỳ cuối cắt ở `budget_end_date`.
  Mỗi kỳ chia **đều**: `percent = 100 / số kỳ` (làm tròn 3 chữ số), `amount = ngân sách × percent / 100` (làm tròn 3 chữ số). Hai tổng có thể lệch vài phần nghìn nên kiểm cho dung sai 0,10.
- **Tắt "Chia đều"** và đã có kỳ: người dùng sửa `amount` hoặc `percent` từng kỳ; chỉ **đổi số tiền ngân sách** (các thứ khác giữ nguyên) thì `amount` mỗi kỳ tính lại theo `percent` (`_recalculate_manual_distribution`, `:277`).
- **Bản sửa** (`revision_of` có giá trị) mà tắt "Chia đều" thì **bỏ qua** việc chia (`_should_skip_allocation`, `:255`): giữ nguyên các kỳ của bản gốc đã sao chép.

**Sửa ngân sách** (`revise_budget`, `:881`): ngân sách đã duyệt không sửa thẳng. Nút "Sửa" **huỷ** bản cũ (nếu đã duyệt), **sao chép** thành bản nháp mới có `revision_of = tên bản cũ`, mở ra để người dùng đổi số tiền
và các kỳ rồi duyệt lại. Ở bản sửa các trường `budget_against`, `company`, `cost_center`, `project`, `account`, `from_fiscal_year`, `to_fiscal_year`, `distribution_frequency` **chỉ đọc** (`read_only_depends_on: revision_of`).
`allow_on_submit` ở sáu trường `action_if_*` nghĩa là **đổi hành động `Stop`/`Warn`/`Ignore` được sau khi đã duyệt** mà không cần sửa ngân sách.

#### Kiểm ở đường ghi sổ

Chạy ở `make_gl_entries` (`accounts/general_ledger.py:42-49`) cho **mọi chứng từ ghi sổ cái**, **trừ** phiếu kết chuyển (`voucher_type = Period Closing Voucher`) và trừ khi huỷ; và chạy **trước** bù chiều, kỳ kế toán và ngày khoá sổ.
(Đúng thứ tự mười bước của erp2: ngân sách là bước 1.) Với yêu cầu mua và đơn mua nó chạy lúc duyệt (`buying_controller.py:1405`, `validate_budget`); phần Kho.

`BudgetValidation` (`controllers/budget_controller.py:13`), nhận **bản đồ dòng sổ cái** (`gl_map`) của chứng từ:

1. **Lấy các khoá cần kiểm** (`build_validation_map`, `:42`): khoá có dạng `(chiều, giá trị chiều, tài khoản)` với chiều là `cost_center`, `project` hoặc một chiều kế toán (`get_dimensions`, `:153`).
   - **Khoá ngân sách** (`build_budget_keys`, `:111`): từ mọi ngân sách **đã duyệt**, cùng công ty, có `budget_start_date ≤ ngày chứng từ ≤ budget_end_date` (`get_budget_records`, `:164`). Nếu đối tượng là **nhóm** (bộ phận cha) thì sinh một khoá
     **cho mỗi bộ phận con** cùng ngân sách (`get_child_nodes`, `:101`): một ngân sách ở bộ phận cha bao cả bộ phận con.
   - **Khoá của chứng từ** (`build_item_keys`, `:134`): với mỗi dòng sổ cái có giá trị ở chiều nào đó, một khoá `(chiều, giá trị, tài khoản của dòng)`.
   - Chỉ kiểm phần **giao** của hai bên (`overlap`, `:76`): khoá có cả ngân sách lẫn dòng chứng từ.
2. **`initialize_dict`** (`:47`): với mỗi khoá giao, gom số tiền ngân sách, **ngân sách luỹ kế đến ngày chứng từ** (`get_accumulated_monthly_budget`, `budget.py:807`: **tổng `amount` mọi kỳ có `start_date ≤ ngày chứng từ`**; kỳ đã bắt đầu thì tính cả kỳ,
   dù chứng từ nằm giữa kỳ), và các số "đã dùng".
3. **`validate_for_overbooking`** (`:84`): với mỗi khoá giao: lấy số đã đặt mua, đã yêu cầu mua (Kho); xử lý một lần với các số đó (kiểm "trước khi chạm sổ cái"); với chứng từ là bản đồ dòng sổ cái:
   `current_actual_exp_amount = Σ (nợ − có)` của các dòng chứng từ thuộc khoá; rồi **`get_actual_expense`** (`:274`) = tổng `(nợ − có)` của sổ cái cho tài khoản và giá trị chiều đó **trong năm tài chính của ngày chứng từ**
   (`fiscal_year` và khoảng đầu cuối năm; không tính dòng đã huỷ); sau đó xử lý lần hai.
4. **`handle_actual_expense_overlimit`** (`:377`) → `handle_individual_doctype_action` (`:312`), áp dụng khi `applicable_on_booking_actual_expenses`:
   - **Vượt cả năm**: `(đã dùng + của chứng từ này) − số tiền ngân sách > 0` → thông báo "Annual Budget for Account {tài khoản} against {chiều}: {giá trị} is {ngân sách}. It will be exceeded by {số vượt}" → thực hiện `action_if_annual_budget_exceeded`.
   - **Vượt luỹ kế tháng**: `(đã dùng + của chứng từ này) − ngân sách luỹ kế > 0` → "Accumulated Monthly Budget … will be exceeded by …" → `action_if_accumulated_monthly_budget_exceeded`.
   - **`execute_action`** (`:299`): **người có "vai trò duyệt ngoại lệ ngân sách"** (`Company.exception_budget_approver_role`) thì mọi hành động chỉ còn **báo** (`Warn`), dù đặt `Stop` hay `Ignore` (hàm trả ngay sau khi báo, `:299-304`); ngược lại `Warn` thì báo, `Stop` thì **từ chối** ghi sổ (`BudgetError`, "Budget Exceeded"), `Ignore` bỏ qua.
5. **Luỹ kế** (`handle_cumulative_overlimit`, `:401`): nếu `applicable_on_cumulative_expense` thì cộng **đặt mua + yêu cầu mua + chi phí thực tế + của chứng từ này** so với ngân sách năm và luỹ kế tháng, hành động theo hai cột `action_if_*_on_cumulative_expense`. Phần Kho.
6. **Khoảng năm**: số tiền ngân sách là cho **cả khoảng** `from_fiscal_year` đến `to_fiscal_year`, nhưng `get_actual_expense` chỉ cộng **một năm tài chính** (năm của ngày chứng từ). Ngân sách nhiều năm vì vậy đo "đã dùng một năm" với "ngân sách mấy năm"
   nên kiểm năm **lỏng hơn** thực chất; xem "Chỗ chưa chắc" 4.

**Cách làm đúng khi có từ hai tiến trình.** ERPNext **không khoá** ngân sách khi kiểm (hai chứng từ cùng lúc có thể cùng thấy "còn dư" rồi cùng vượt). Erp2 đưa kiểm vào **giao dịch ghi sổ** nên làm được tốt hơn: sau khi tìm ra các khoá giao,
**khoá hàng ngân sách** (`SELECT … FOR UPDATE`, theo thứ tự tên để không bế tắc) rồi mới cộng sổ cái; hai chứng từ cùng ngân sách ghi **lần lượt**, chứng từ sau đọc được số của chứng từ trước đã giao dịch xong. Chứng từ không chạm
tài khoản nào có ngân sách thì **không khoá gì** (tìm bằng một truy vấn có chỉ mục theo (công ty, tài khoản) trên ngân sách đã duyệt, đệm theo công ty). Đây là chỗ lệch có chủ ý so với ERPNext, ghi ở mục 7.

**Dung lượng.** Truy vấn cộng sổ cái theo (tài khoản, chiều, năm) dùng chỉ mục sổ cái hiện có (`account`, `postingDate`); với công ty có nhiều dòng sổ cái, kiểm này cộng **mỗi lần ghi sổ** và có thể chậm; B18 phải đo ở khối lượng
của [architecture.md](../../../.agents/rules/architecture.md) trước khi bật mặc định (đề xuất: bảng cộng dồn theo (ngân sách, tháng) cập nhật cùng giao dịch ghi sổ nếu truy vấn cộng quá chậm; ghi ở "Chỗ chưa chắc" 5).

#### Bút toán sinh ra

**Không có.** Ngân sách không ghi sổ cái; nó chỉ kiểm. Nên không có ví dụ bút toán; ví dụ dưới đây là một lần kiểm.

**Ví dụ số.** Ngân sách 2026 cho tài khoản **6427 Chi phí dịch vụ mua ngoài**, bộ phận "Hành chính": `budget_amount = 120.000.000`, chia đều 12 tháng (mỗi kỳ **10.000.000**, tỷ lệ 8,333), `Stop` cả hai (năm và luỹ kế tháng),
chỉ áp dụng cho chi phí thực tế. Chi phí thực tế của 6427 ở bộ phận Hành chính từ 01/01 đến nay: **28.000.000**.

- Ngày 15/03, hoá đơn mua có dòng chi phí 6427 **4.000.000** ở bộ phận Hành chính. Ngân sách luỹ kế đến 15/03 = tổng các kỳ có `start_date ≤ 15/03` = tháng 1, 2, 3 = **30.000.000**.
  - Vượt năm? `28.000.000 + 4.000.000 = 32.000.000 − 120.000.000 < 0`: không.
  - Vượt luỹ kế tháng? `32.000.000 − 30.000.000 = 2.000.000 > 0`: **có** → "Accumulated Monthly Budget for Account 6427 against Cost Center Hành chính is 30.000.000. It will be exceeded by 2.000.000" → `Stop`: **từ chối ghi sổ hoá đơn**.
- Cùng hoá đơn, nếu người lập có vai trò duyệt ngoại lệ ngân sách: chỉ báo, hoá đơn vẫn ghi sổ.
- Tháng 12: luỹ kế = 120.000.000 = cả năm, hai kiểm trùng nhau.

#### Việc nền

Không có. (ERPNext cũng không có việc nền cho ngân sách; báo cáo `budget_variance_report` đọc sổ cái trực tiếp, xem "Chỗ chưa chắc" 6.)

### 1.2 Phân bổ theo tháng: `budget_distribution`

Đã gộp vào 1.1 (bảng con). Hai điểm riêng: các kỳ do hệ thống dựng, người dùng chỉ sửa khi tắt "Chia đều"; và **kỳ không nhất thiết là tháng** (có thể quý, nửa năm, năm).
Kiểm luỹ kế tháng dùng **đầu kỳ** (`start_date ≤ ngày chứng từ`), nên với kỳ quý thì "luỹ kế tháng" thực chất là luỹ kế đến **hết quý đang chạy**, không phải tháng; tên cột trong ERPNext vẫn là "monthly".

### 1.3 `budget_account` — Dòng tài khoản của ngân sách cũ (Budget Account)

Bảng con của cấu trúc cũ. **Không làm** cả 2 trường: bản mã này không còn trường nào trỏ tới nó; mỗi dòng cũ đã thành một ngân sách riêng khi chạy bản vá. Erp2 không có dữ liệu cũ để nhập, nên không cần.

| fieldname       | Label ERPNext | Cột erp2       | Nhãn tiếng Việt   | Kiểu     | Options                          | Bắt buộc | Mặc định | `depends_on` | Chỉ đọc / sao chép / ghi chú                                                                                                                                                                                                                       | GĐ        |
| --------------- | ------------- | -------------- | ----------------- | -------- | -------------------------------- | -------- | -------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `account`       | Account       | `account`      | Tài khoản         | Link     | Account                          | có       |          |              | bảng con của cấu trúc ngân sách **cũ** (một ngân sách nhiều tài khoản); bản mã này chuyển mỗi dòng thành một ngân sách riêng (`patches/v16_0/migrate_budget_records_to_new_structure.py`); `budget.json` không còn trường nào trỏ tới bảng con này | Không làm |
| `budget_amount` | Budget Amount | `budgetAmount` | Số tiền ngân sách | Currency | Company:company:default_currency | có       |          |              | như trên                                                                                                                                                                                                                                           | Không làm |

### 1.4 `monthly_distribution` — Bảng phân bổ theo tháng (Monthly Distribution) và `monthly_distribution_percentage`

Cấu trúc cũ gắn một "bảng phân bổ theo tháng" (12 tỷ lệ cộng 100%) vào ngân sách. Bản mã này **không còn gắn** (ngân sách mới có `budget_distribution` riêng); `monthly_distribution` còn lại chỉ phục vụ chỉ tiêu bán hàng (`selling/report/*_target_variance_*`)
và bản vá chuyển cấu trúc. Erp2 **Không làm** cả hai (3 và 2 trường), vì không có chỉ tiêu bán hàng và không có dữ liệu cũ. Nếu sau này cần mẫu "mùa vụ" dùng lại cho nhiều ngân sách, nên thêm **mẫu tỷ lệ kỳ** như thay đổi mới,
không khôi phục doctype này; ghi ở "Chỗ chưa chắc" 3.

| fieldname         | Label ERPNext                    | Cột erp2         | Nhãn tiếng Việt  | Kiểu  | Options                         | Bắt buộc | Mặc định | `depends_on` | Chỉ đọc / sao chép / ghi chú                                                                                                                                                                                             | GĐ        |
| ----------------- | -------------------------------- | ---------------- | ---------------- | ----- | ------------------------------- | -------- | -------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- |
| `distribution_id` | Distribution Name                | `distributionId` | Tên bảng phân bổ | Data  |                                 | có       |          |              | duy nhất; bản mã này **không còn gắn ngân sách** (cấu trúc cũ gắn `monthly_distribution` vào Budget; mới dùng `budget_distribution`); chỉ còn dùng cho chỉ tiêu bán hàng (mục tiêu của người bán, vùng) mà erp2 không có | Không làm |
| `fiscal_year`     | Fiscal Year                      | `fiscalYear`     | Năm tài chính    | Link  | Fiscal Year                     |          |          |              | như trên                                                                                                                                                                                                                 | Không làm |
| `percentages`     | Monthly Distribution Percentages | `percentages`    | Tỷ lệ theo tháng | Table | Monthly Distribution Percentage |          |          |              | như trên                                                                                                                                                                                                                 | Không làm |

| fieldname               | Label ERPNext         | Cột erp2               | Nhãn tiếng Việt   | Kiểu  | Options | Bắt buộc | Mặc định | `depends_on` | Chỉ đọc / sao chép / ghi chú | GĐ        |
| ----------------------- | --------------------- | ---------------------- | ----------------- | ----- | ------- | -------- | -------- | ------------ | ---------------------------- | --------- |
| `month`                 | Month                 | `month`                | Tháng             | Data  |         | có       |          |              | chỉ đọc; như trên            | Không làm |
| `percentage_allocation` | Percentage Allocation | `percentageAllocation` | Tỷ lệ phân bổ (%) | Float |         |          |          |              | như trên                     | Không làm |

---

## 2. Cài đặt công ty cho ngân sách

Một trường GĐ3 đã ghi ở [khai-bao.md](khai-bao.md), mục Company: `exceptionBudgetApproverRole` (`exception_budget_approver_role`, Link `Role`, **không có mặc định**): người có vai trò này **không bị chặn** bởi `Stop`, chỉ bị báo (xem 1.1).
Ở erp2 lấy từ danh sách vai trò của phần quyền ([users-permissions.md](../../../.agents/rules/users-permissions.md)). Cài đặt kế toán `use_legacy_budget_controller` **Không làm**.

---

## 3. Phân bổ doanh thu và chi phí nhiều kỳ (Deferred Revenue / Expense)

**Khái niệm.** Bán một dịch vụ thu tiền trước cho nhiều tháng (bảo trì 12 tháng) thì doanh thu **chưa thực hiện** ở thời điểm lập hoá đơn; mỗi tháng chuyển một phần từ tài khoản "doanh thu chờ phân bổ" (3387) sang doanh thu thật (511).
Mua một thứ trả trước nhiều tháng (bảo hiểm 12 tháng) thì chi phí **chờ phân bổ** (242); mỗi tháng chuyển một phần sang chi phí thật (642x). Đó là **phân bổ nhiều kỳ** (_deferred accounting_, hạch toán hoãn lại).

Các nơi chứa trường, **đã ở GĐ3 (giai đoạn `3` thường, không phải "lưu từ GĐ1") trong các bảng trường GĐ1**; tôi đã tìm tên các cột này trong `database/main/migrations/` và `server/`: **chưa có cột nào** (trừ `voucherDetailNo` ở sổ cái), B19 thêm bằng migration:

| Bảng                            | Cột (camelCase)                                                                                                                                                               | Nhãn tiếng Việt                                                                              | Kiểu                 | Luật                                                                                                                          |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| mặt hàng                        | `enableDeferredRevenue`                                                                                                                                                       | Phân bổ doanh thu nhiều kỳ                                                                   | Check                | bật thì dòng hoá đơn bán mặc định bật và nạp `no_of_months`; [khai-bao.md](khai-bao.md)                                       |
| mặt hàng                        | `noOfMonths`                                                                                                                                                                  | Số tháng phân bổ doanh thu                                                                   | Int                  | `service_end_date = service_start_date + số tháng` (trình duyệt tính, `sales_invoice.js` / `item.js`); erp2 tính ở máy chủ    |
| mặt hàng                        | `enableDeferredExpense`, `noOfMonthsExp`                                                                                                                                      | Phân bổ chi phí nhiều kỳ, số tháng                                                           | Check, Int           | như trên cho hoá đơn mua                                                                                                      |
| mặt hàng, mặc định theo công ty | `deferredRevenueAccount`, `deferredExpenseAccount`                                                                                                                            | Tài khoản doanh thu chờ phân bổ, chi phí chờ phân bổ                                         | Link `Account`       | chỉ khi mặt hàng bật phân bổ; mặc định công ty                                                                                |
| công ty                         | `defaultDeferredRevenueAccount`, `defaultDeferredExpenseAccount`                                                                                                              | Tài khoản chờ phân bổ mặc định                                                               | Link `Account`       | TT99: **3387** và **242** ([he-thong-tai-khoan-tt99.md](he-thong-tai-khoan-tt99.md)); cần để lấy mặc định khi dòng không chọn |
| dòng hoá đơn bán                | `enableDeferredRevenue`, `deferredRevenueAccount`, `serviceStartDate`, `serviceEndDate`, `serviceStopDate`                                                                    | Phân bổ doanh thu; Tài khoản doanh thu chờ phân bổ; Ngày bắt đầu, kết thúc, **dừng** dịch vụ | Check, Link, Date ×3 | [hoa-don.md](hoa-don.md) dòng 261-265 (GĐ3); hiện khi `enableDeferredRevenue`                                                 |
| dòng hoá đơn mua                | `enableDeferredExpense`, `deferredExpenseAccount`, `serviceStartDate`, `serviceEndDate`, `serviceStopDate`                                                                    | tương tự                                                                                     |                      | [hoa-don.md](hoa-don.md) (GĐ3)                                                                                                |
| cài đặt kế toán                 | `automaticallyProcessDeferredAccountingEntry` (mặc định `1`), `bookDeferredEntriesViaJournalEntry` (`0`), `submitJournalEntries` (`0`), `bookDeferredEntriesBasedOn` (`Days`) | Tự chạy phân bổ; Ghi bằng phiếu kế toán; Tự duyệt phiếu; Chia theo ngày/tháng                |                      | [khai-bao.md](khai-bao.md); mục 3.4                                                                                           |
| phiếu kế toán                   | `processDeferredAccounting`                                                                                                                                                   | Chạy phân bổ                                                                                 | Link                 | [so-va-thanh-toan.md](so-va-thanh-toan.md) GĐ3; khoá tới mục 4.1                                                              |

### 3.1 Luật ở hoá đơn (lúc lưu và duyệt)

Dịch vụ `DeferredAccountingService` (`accounts/services/deferred_accounting.py:17`) gọi từ `validate` của hoá đơn bán và hoá đơn mua:

- **`validate_income_expense_account`** (`:20`): dòng bật phân bổ mà **chưa có tài khoản chờ phân bổ** thì lấy mặc định của công ty (`default_deferred_revenue_account` hoặc `default_deferred_expense_account`); công ty cũng chưa có thì từ chối
  ("Please update deferred revenue/expense account in item row or default account in company master").
- **`validate_start_and_end_date`** (`:36`): dòng bật phân bổ **bắt buộc** có ngày bắt đầu và ngày kết thúc dịch vụ; bắt đầu không sau kết thúc; **ngày ghi sổ hoá đơn không sau ngày kết thúc dịch vụ** (không phân bổ dịch vụ đã hết hạn).
- **`clear_stale_deferred_fields`** (`:59`): tắt phân bổ ở dòng đã có thì xoá hai ngày dịch vụ.
- **`validate_service_stop_date`** (`deferred_revenue.py:25`; gọi `sales_invoice.py:354`, `purchase_invoice.py:289`): `service_stop_date` không trước ngày bắt đầu, không sau ngày kết thúc; **một khi đã có** (và đã có dòng sổ) thì **không đổi được** sang ngày khác
  ("Cannot change Service Stop Date for item in row"). Ngày dừng dùng để **cắt ngắn** dịch vụ giữa chừng (khách huỷ hợp đồng): từ sau ngày dừng không phân bổ thêm.

### 3.2 Ghi sổ lúc duyệt hoá đơn: tiền đi vào tài khoản chờ, không vào doanh thu

Dòng có `enable_deferred_revenue` (và **không phải hoá đơn trả hàng**, `is_return`) ghi **doanh thu vào `deferred_revenue_account` thay vì `income_account`** (`sales_invoice/services/gl_composer.py:122, 381`); dòng bật `enable_deferred_expense` ghi chi phí vào
`deferred_expense_account` thay vì `expense_account` (`purchase_invoice/services/gl_composer.py:347`). Hoá đơn trả hàng thì ghi thẳng vào doanh thu hoặc chi phí (không phân bổ), vì phần đã phân bổ trước đó không đảo tự động.
Chiết khấu dòng cũng đi vào tài khoản chờ (`_append_item_discount_gl_entries`).

### 3.3 `process_deferred_accounting` — Chạy phân bổ nhiều kỳ (Process Deferred Accounting)

Màn hình nhập, GĐ3, **có duyệt**. `autoname = ACC-PDA-.#####`. Một lần chạy phân bổ cho một loại (doanh thu hoặc chi phí) trong một khoảng ngày. Hai cách tạo: **người dùng tạo tay** (chọn loại, khoảng ngày, ngày ghi sổ, tuỳ chọn tài khoản), hoặc **hệ thống tự tạo**
mỗi tháng (mục 3.5). Duyệt thì sinh bút toán (`on_submit`), huỷ thì đảo (`on_cancel`). Quyền ERPNext: `Accounts Manager` và `System Manager` toàn quyền; `Accounts User` đọc-viết-tạo-xoá-duyệt (không huỷ). Đề xuất: `doc.processDeferredAccounting`
(tạo, duyệt, huỷ) cho kế toán trưởng; kế toán viên tạo và duyệt.

| fieldname      | Label ERPNext      | Cột erp2      | Nhãn tiếng Việt       | Kiểu   | Options                     | Bắt buộc | Mặc định | `depends_on`              | Chỉ đọc / sao chép / ghi chú                                                                                                                        | GĐ        |
| -------------- | ------------------ | ------------- | --------------------- | ------ | --------------------------- | -------- | -------- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `type`         | Type               | `type`        | Loại                  | Select | / Income / Expense          | có       |          |                           | `Income` (doanh thu chờ phân bổ sang doanh thu) hoặc `Expense` (chi phí chờ phân bổ sang chi phí); bắt buộc                                         | 3         |
| `amended_from` | Amended From       | `amendedFrom` | Sửa từ                | Link   | Process Deferred Accounting |          |          |                           | chỉ đọc; không sao chép; trường nội bộ Frappe; erp2 huỷ và lập lại                                                                                  | Không làm |
| `start_date`   | Service Start Date | `startDate`   | Ngày bắt đầu dịch vụ  | Date   |                             | có       |          |                           | bắt buộc; không sau `end_date` (`validate`, `process_deferred_accounting.py:35`)                                                                    | 3         |
| `end_date`     | Service End Date   | `endDate`     | Ngày kết thúc dịch vụ | Date   |                             | có       |          |                           | bắt buộc                                                                                                                                            | 3         |
| `posting_date` | Posting Date       | `postingDate` | Ngày ghi sổ           | Date   |                             | có       | `Today`  |                           | mặc định hôm nay; ngày giới hạn trên của các bút toán phân bổ (không ghi quá ngày này)                                                              | 3         |
| `account`      | Account            | `account`     | Tài khoản             | Link   | Account                     |          |          | hiện khi `eval: doc.type` | lọc theo tài khoản chờ phân bổ (3387 hoặc 242); hiện khi đã chọn `type`; trống thì chạy theo công ty (`build_conditions`, `deferred_revenue.py:56`) | 3         |
| `company`      | Company            | `company`     | Công ty               | Link   | Company                     | có       |          |                           | một công ty: giá trị cố định, ẩn                                                                                                                    | 3         |

#### Luật kiểm và tính tự động

- **`validate`** (`process_deferred_accounting.py:35`): ngày kết thúc không trước ngày bắt đầu.
- **`on_submit`** (`:39`): `build_conditions` (`deferred_revenue.py:56`) → loại `Income` gọi `convert_deferred_revenue_to_income`, loại `Expense` gọi `convert_deferred_expense_to_expense`. Điều kiện lọc dòng hoá đơn: tài khoản chờ phân bổ bằng `account`
  nếu đã chọn, ngược lại theo công ty.
- **`convert_deferred_revenue_to_income`** (`deferred_revenue.py:112`) và **`convert_deferred_expense_to_expense`** (`:74`): chọn các hoá đơn (đã duyệt) có dòng bật phân bổ, `service_start_date ≤ ngày kết thúc` và `service_end_date ≥ ngày bắt đầu`
  và `amount > 0`; với mỗi hoá đơn gọi **`book_deferred_income_or_expense`** (`:373`) với `posting_date` là ngày kết thúc của chạy. Có lỗi khi ghi một hoá đơn thì **ghi nhận lỗi, đặt cờ lỗi, bỏ qua hoá đơn đó** và tiếp tục
  hoá đơn khác; cuối chạy nếu có lỗi gửi thư báo (`send_mail`, `:594`: "Deferred accounting failed for some invoices … submit manually after resolving errors").
- **`on_cancel`** (`:46`): lấy mọi dòng sổ cái có `against_voucher_type = Process Deferred Accounting` và `against_voucher = tên` rồi **đảo** chúng (`make_gl_entries(cancel=1)`); phiếu kế toán sinh ra theo cách ghi bằng phiếu kế toán thì **không** được tự huỷ ở đây
  (xem "Chỗ chưa chắc" 8).

#### Thuật toán ghi một hoá đơn (`book_deferred_income_or_expense`, `deferred_revenue.py:373`)

Cho **mỗi dòng** hoá đơn bật phân bổ, lặp theo từng tháng đến ngày ghi:

1. **Tìm ngày bắt đầu kỳ cần ghi** (`get_booking_dates`, `:149`): nếu đã có dòng sổ cái (hoặc dòng phiếu kế toán) trên **tài khoản chờ phân bổ** của dòng này, lấy ngày ghi **mới nhất** + 1 ngày; chưa có thì lấy `service_start_date`.
   Ngày kết thúc kỳ = **ngày cuối tháng** của ngày bắt đầu; chạm `service_end_date` thì cắt ở đó và đánh dấu **kỳ cuối** (`last_gl_entry`); chạm `service_stop_date` thì cũng cắt và đánh dấu kỳ cuối; vượt ngày ghi (`posting_date`) thì cắt ở ngày ghi.
   Ngày bắt đầu vượt ngày kết thúc thì **không ghi gì**.
2. **Tính số tiền** theo cài đặt `book_deferred_entries_based_on`:
   - **`Days` (mặc định)** — `calculate_amount` (`:280`): `tổng ngày = service_end_date − service_start_date + 1`; `ngày kỳ này = ngày kết thúc kỳ − ngày bắt đầu kỳ + 1`;
     `số tiền = base_net_amount × ngày kỳ này / tổng ngày` (làm tròn theo tiền công ty). **Kỳ cuối**: `số tiền = base_net_amount − số đã ghi` (nuốt phần lẻ làm tròn).
   - **`Months`** — `calculate_monthly_amount` (`:225`): `tổng tháng = (năm kết thúc − năm bắt đầu) × 12 + (tháng kết thúc − tháng bắt đầu) + 1`; `hệ số tỷ lệ = (ngày kết thúc dịch vụ − ngày bắt đầu dịch vụ) /
(ngày cuối tháng của ngày kết thúc − ngày đầu tháng của ngày bắt đầu)`; `số tháng thực = làm tròn 1 chữ số(tổng tháng × hệ số tỷ lệ)`; `số tiền một tháng = base_net_amount / số tháng thực`, không vượt phần còn lại.
     Kỳ **không tròn tháng** (đầu tháng giữa, hoặc cuối tháng non) nhân thêm `làm tròn 1 chữ số(số ngày thực / số ngày của tháng đó)`. Kỳ cuối vẫn là phần còn lại.
   - Số **đã ghi** (`get_already_booked_amount`, `:306`) = tổng (nợ hoặc có) trên tài khoản chờ phân bổ **của đúng dòng này** (`voucher_detail_no`) từ sổ cái **cộng** các phiếu kế toán tham chiếu dòng này (chưa huỷ).
3. **Sổ đóng** (`accounts_frozen_till_date` của công ty): ngày ghi nằm trong thời gian đã khoá thì **dời ngày ghi sang cuối tháng đầu tiên sau ngày khoá** và nhớ lại ngày kỳ gốc để lặp tiếp đúng kỳ.
4. **Ghi hai dòng** (`make_gl_entries`, `:519`; hoặc `book_revenue_via_journal_entry`, `:604` khi bật "ghi bằng phiếu kế toán"): bên doanh thu: **Nợ tài khoản chờ phân bổ, Có tài khoản doanh thu của dòng** (hoá đơn bán); bên chi phí: **Có tài khoản chờ phân bổ,
   Nợ tài khoản chi phí của dòng** (hoá đơn mua). Cùng bộ phận chi phí và dự án của dòng, `voucher_detail_no = dòng hoá đơn`, `against_voucher = chạy phân bổ`. Số tiền bằng 0 thì không ghi.
   - Cách **ghi sổ cái thẳng** (mặc định ERPNext) dùng **chính hoá đơn làm chứng từ gốc** của dòng sổ cái; cách **ghi bằng phiếu kế toán** (`bookDeferredEntriesViaJournalEntry`) sinh phiếu loại **`Deferred Revenue`** (bán) hoặc **`Deferred Expense`** (mua), có
     `reference_type` và `reference_detail_no` tới dòng hoá đơn, và `process_deferred_accounting` tới chạy này; có duyệt luôn hay để nháp theo `submit_journal_entries`.
5. **Lặp**: nếu ngày kết thúc kỳ còn trước ngày ghi và chưa phải kỳ cuối, **gọi lại chính nó** cho tháng kế (đệ quy), đến hết các tháng ngày ghi bao phủ. Một lần chạy nên **ghi bù** đủ mọi tháng còn thiếu từ lần ghi trước.
6. **Lỗi**: giao dịch ghi một dòng lỗi thì cuộn lại, ghi log, đặt cờ lỗi chung và **dừng ghi các tháng còn lại của dòng đó**, nhưng không ảnh hưởng dòng khác.

**Bút toán và ví dụ số.** Hoá đơn bán dịch vụ bảo trì 12 tháng, **36.000.000** (chưa thuế), dịch vụ **01/01/2026 đến 31/12/2026** (365 ngày), hạch toán theo `Days`.

_Lúc duyệt hoá đơn_ (ngày 05/01):

| Tài khoản                      |         Nợ |         Có |
| ------------------------------ | ---------: | ---------: |
| 131 Phải thu của khách hàng    | 36.000.000 |            |
| **3387 Doanh thu chờ phân bổ** |            | 36.000.000 |

_Cuối tháng 1, chạy phân bổ ngày 31/01_ (31 ngày): `36.000.000 × 31 / 365 = 3.057.534` (làm tròn VND):

| Tài khoản                                  |        Nợ |        Có |
| ------------------------------------------ | --------: | --------: |
| 3387 Doanh thu chờ phân bổ                 | 3.057.534 |           |
| 511 Doanh thu bán hàng và cung cấp dịch vụ |           | 3.057.534 |

Tháng 2 (28 ngày): `36.000.000 × 28 / 365 = 2.761.644`. … Tháng 12 (**kỳ cuối**): số tiền = 36.000.000 − tổng các tháng trước, để cộng đủ **36.000.000** và số dư 3387 về 0.
Theo `Months`: mỗi tháng **3.000.000**, 12 lần; kỳ cuối vẫn là phần còn lại.

Hoá đơn **mua** bảo hiểm 24.000.000 trả 12 tháng từ 01/03/2026 (theo `Months`): lúc duyệt Nợ **242** 24.000.000, Có 331 24.000.000 (thuế bỏ cho gọn); mỗi tháng Nợ **6427** (tài khoản chi phí của dòng) 2.000.000, Có 242 2.000.000.

**Dừng giữa chừng.** Khách huỷ hợp đồng ngày 30/06: đặt `service_stop_date = 30/06`; kỳ tháng 6 là kỳ cuối (cắt ở ngày dừng), số tiền = phần còn lại **của cả dòng** (36.000.000 − đã ghi) **không phải** phần tỷ lệ tháng 6;
sau kỳ này không còn dòng nào. Nghĩa là **toàn bộ phần chưa phân bổ dồn vào tháng cuối** (đây là ERPNext làm; muốn trả lại khách thì lập hoá đơn trả hàng, xem 3.2). Ghi ở "Chỗ chưa chắc" 9.

### 3.4 Cài đặt kế toán cho phân bổ

Bốn cột đã ở [khai-bao.md](khai-bao.md) (GĐ3), mô tả nhắc lại cho việc build:

| Cột erp2                                      | ERPNext                                           | Mặc định | Luật                                                                       |
| --------------------------------------------- | ------------------------------------------------- | -------- | -------------------------------------------------------------------------- |
| `automaticallyProcessDeferredAccountingEntry` | `automatically_process_deferred_accounting_entry` | `1`      | bật: việc nền hằng tháng tự chạy; tắt: chỉ chạy tay (mục 3.5)              |
| `bookDeferredEntriesViaJournalEntry`          | `book_deferred_entries_via_journal_entry`         | `0`      | bật: ghi bằng phiếu kế toán; tắt: ghi thẳng sổ cái (xem "Chỗ chưa chắc" 7) |
| `submitJournalEntries`                        | `submit_journal_entries`                          | `0`      | hiện khi bật cột trên; bật thì phiếu tự duyệt                              |
| `bookDeferredEntriesBasedOn`                  | `book_deferred_entries_based_on`                  | `Days`   | `Days` hoặc `Months` (xem 3.3)                                             |

### 3.5 Việc nền và lịch chạy

ERPNext móc `erpnext.accounts.deferred_revenue.process_deferred_accounting` vào lịch `monthly_long` (`hooks.py:581`). Hàm (`deferred_revenue.py:487`): nếu `automatically_process_deferred_accounting_entry` bật, với **mỗi công ty và mỗi loại** (`Income`, `Expense`),
tạo và **duyệt luôn** một chạy phân bổ có `start_date = hôm nay − 1 tháng`, `end_date = hôm qua`, `posting_date = hôm nay`. Chạy lúc 00:00 ngày 1 hằng tháng, nên ngày `end_date` thường là ngày cuối tháng trước.

Erp2 làm như sau để đúng khi có từ hai tiến trình:

- Một lịch theo giờ thực thi `erp2.accounting-deferred` (không phải một lần một tháng): mỗi lần chạy xét **tháng tính xong gần nhất** (tháng trước) và **các tháng còn thiếu** từ lần phân bổ trước, để chạy muộn hoặc sau khi tắt máy vẫn bù đủ.
  Bật theo `automaticallyProcessDeferredAccountingEntry`.
- **Khoá duy nhất** cho mỗi (công ty, loại, tháng kết thúc) trong bảng `deferredRuns`; người đầu nhận việc bằng `INSERT … ON CONFLICT DO NOTHING`, người sau thấy đã có thì bỏ. Tạo và duyệt chạy phân bổ qua dịch vụ lập chứng từ của loại này
  (không ghi thẳng bảng), một giao dịch ngắn cho một chạy.
- **Chống ghi hai lần theo từng dòng hoá đơn** (đây là chỗ quan trọng nhất): thuật toán "tìm ngày ghi cuối rồi ghi tiếp" (3.3 bước 1) **không an toàn** khi hai tiến trình cùng đọc "ngày ghi cuối" rồi cùng ghi. Erp2 thêm bảng `deferredBookings`
  khoá duy nhất `(loại hoá đơn, hoá đơn, dòng, ngày kết thúc kỳ)`: mỗi kỳ của mỗi dòng **chèn một dòng đánh dấu trước khi ghi** (cùng giao dịch với bút toán); trùng khoá thì **kỳ đó đã được ghi** và bỏ qua. Nhờ vậy hai chạy chồng nhau
  (một chạy tay, một chạy tự động) không cùng ghi một kỳ.
- Một lần chạy lớn (hàng nghìn dòng): chia thành **lô** theo hoá đơn (ví dụ 50 hoá đơn một giao dịch), nhận lô bằng cập nhật nguyên tử có hạn nhận (như `erp2.accounting-repost`, xem [accounting.md của quy tắc](../../../.agents/rules/accounting.md), mục B10, B12, B14);
  lỗi một lô không làm hỏng lô khác; chạy lại bỏ qua kỳ đã có dấu.
- Bỏ qua hoá đơn chưa duyệt hoặc đã huỷ (`docstatus ≠ 1`).
- Lỗi ghi một dòng: ghi vào bảng chạy (`status = partial`, danh sách lỗi theo dòng), thông báo vai trò kế toán trưởng bằng mẫu "phân bổ nhiều kỳ có lỗi" (thay `send_mail`, `:594`).
- **Cần kỳ kế toán chưa đóng**: tháng đã đóng sổ (kỳ kế toán hoặc ngày khoá) thì ghi dời sang tháng mở kế tiếp như ERPNext (3.3 bước 3), kèm ghi chú ở chạy.

#### Quyền

Như đầu mục 3.3. Việc nền chạy với tư cách hệ thống (không cần người dùng), giống các việc nền B10, B12, B14.

---

## 4. Các trường GĐ3 đã ghi sẵn

Đã ghi ở các bảng trường GĐ1 với giai đoạn `3` (thường, không phải "lưu từ GĐ1"); đã đối chiếu `database/main/migrations/`: **chưa có cột nào**, ngoại trừ ở sổ cái.

| Bảng             | Cột                                                                                                                                           | Hiện trạng ở erp2                                                                                                                                                                                                                                                                                                                       | B18/B19 làm gì                                          |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| công ty          | `exceptionBudgetApproverRole`                                                                                                                 | **chưa có cột**                                                                                                                                                                                                                                                                                                                         | B18: thêm cột, dùng ở guard ngân sách                   |
| công ty          | `defaultDeferredRevenueAccount`, `defaultDeferredExpenseAccount`                                                                              | **chưa có cột**                                                                                                                                                                                                                                                                                                                         | B19: thêm cột, dùng làm mặc định                        |
| cài đặt kế toán  | bốn cột mục 3.4                                                                                                                               | **chưa có cột**                                                                                                                                                                                                                                                                                                                         | B19: thêm                                               |
| mặt hàng         | `enableDeferredRevenue`, `noOfMonths`, `enableDeferredExpense`, `noOfMonthsExp`; ô kế toán `deferredRevenueAccount`, `deferredExpenseAccount` | **chưa có cột** (ô kế toán của mặt hàng ở B3b mới làm các ô GĐ1, [accounting.md của quy tắc](../../../.agents/rules/accounting.md) mục "Ngân hàng, hình thức thanh toán, thuế, ô kế toán của mặt hàng (B3b)")                                                                                                                           | B19: thêm cột, ô nhập, nạp vào dòng hoá đơn             |
| dòng hoá đơn bán | `enableDeferredRevenue`, `deferredRevenueAccount`, `serviceStartDate`, `serviceEndDate`, `serviceStopDate`                                    | **chưa có cột**                                                                                                                                                                                                                                                                                                                         | B19: thêm cột, mở ô và luật mục 3.1                     |
| dòng hoá đơn mua | `enableDeferredExpense`, `deferredExpenseAccount`, `serviceStartDate`, `serviceEndDate`, `serviceStopDate`                                    | **chưa có cột**                                                                                                                                                                                                                                                                                                                         | B19: thêm cột                                           |
| phiếu kế toán    | `processDeferredAccounting`; loại phiếu `deferredRevenue`, `deferredExpense`                                                                  | loại phiếu **đã có** ([journal-types.ts:36-37](../../../server/accounting/journal-types.ts)), luật `journal-rules.ts:577-578` nhận hai loại này; **cột `processDeferredAccounting` chưa có** ([202611281100_accounting_journal_entry.ts:15](../../../database/main/migrations/202611281100_accounting_journal_entry.ts) ghi "Not here") | B19: thêm cột, khoá thật                                |
| sổ cái           | `voucherDetailNo`                                                                                                                             | cột có, đã có chỉ mục (`ix_gl_entries_voucher_detail`)                                                                                                                                                                                                                                                                                  | B19: ghi `voucherDetailNo` của dòng hoá đơn khi phân bổ |

---

## 5. Thứ tự build và phụ thuộc

Theo kế hoạch ([accounting-completion-plan.md](../accounting-completion-plan.md), đợt B). Hai việc độc lập nhau, có thể giao hai người.

**B18: ngân sách** (mục 1, 2): bảng `budgets`, `budgetDistributions`; guard `validateBudget` ở bước 1 của đường ghi sổ; công ty `exceptionBudgetApproverRole`; hành động `Stop`/`Warn` với thông báo; ô lập ngân sách trong Cài đặt kế toán.
Phụ thuộc: **B11** (chiều kế toán, bộ phận chi phí, dự án: **đã build**), **B10** (năm tài chính và kỳ: đã build). Không phụ thuộc B17.

- Đo được: ví dụ mục 1.1 (hai chứng từ cùng ngân sách ghi lần lượt, chứng từ vượt luỹ kế tháng bị từ chối ở `Stop`, chỉ báo ở `Warn`, báo ở người có vai trò ngoại lệ); khoá hàng ngân sách không làm hai chứng từ cùng ghi vượt;
  bộ phận cha bao bộ phận con.

**B19: phân bổ nhiều kỳ** (mục 3): bảng `processDeferredAccountings`, `deferredRuns`, `deferredBookings`; luật hoá đơn mục 3.1 và ghi sổ mục 3.2; thuật toán mục 3.3; việc nền mục 3.5; loại phiếu `deferredRevenue`/`deferredExpense`.
Phụ thuộc: hoá đơn bán và mua (GĐ1, xong), phiếu kế toán (xong), `@nocobase/jobs` và lịch (có), **B17 chỉ nếu hoá đơn ngoại tệ cần phân bổ** (cột `base_*`; xem mục 6.1).

- Đo được: ví dụ mục 3.3 (12 bút toán, tổng đúng 36.000.000, số dư 3387 về 0); chạy phân bổ hai lần cùng tháng không ghi hai lần; huỷ hoá đơn thì huỷ phân bổ; hai tiến trình cùng chạy một tháng chỉ ghi một lần mỗi dòng.

---

## 6. Ảnh hưởng tới phần đã build

### 6.1 Bảng và cột phải thêm hoặc sửa

| Nơi                            | Đổi                                                                                                                                                                                                   | Việc     |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| mới                            | `budgets`, `budgetDistributions`, `processDeferredAccountings`, `deferredRuns`, `deferredBookings`; migration có `down`                                                                               | B18, B19 |
| dòng hoá đơn bán, mua          | thêm các cột mục 4 (chưa có) và **chỉ mục** theo (`enableDeferredRevenue`, `serviceEndDate`) (và tương tự bên mua) cho truy vấn chọn hoá đơn cần phân bổ                                              | B19      |
| sổ cái                         | chỉ mục theo `voucherDetailNo` **đã có**; kiểm thêm chỉ mục (`account`, `voucherType`, `voucherNo`) cho `get_already_booked_amount`                                                                   | B19      |
| phiếu kế toán                  | cột `processDeferredAccounting` thành khoá thật                                                                                                                                                       | B19      |
| công ty                        | thêm cột `exceptionBudgetApproverRole` (khoá tới vai trò) và hai tài khoản chờ phân bổ mặc định                                                                                                       | B18, B19 |
| **hoá đơn bán và hoá đơn mua** | **đường ghi sổ** (`invoice-build` hoặc `posting`): dòng bật phân bổ ghi vào `deferredRevenueAccount` hoặc `deferredExpenseAccount` thay vì tài khoản doanh thu hoặc chi phí (mục 3.2); hiện ghi thẳng | B19      |
| phiếu thanh toán, mọi chứng từ | không đổi                                                                                                                                                                                             |          |

### 6.2 Đường ghi sổ

- **Guard `validateBudget`** (bước 1, `prepareEntries`): nối thật. Đầu vào: dòng sổ cái cần ghi (tài khoản, bộ phận, dự án, chiều, nợ trừ có, ngày), loại chứng từ (bỏ qua `periodClosingVoucher` và huỷ). Kết quả: `Stop` ném lỗi mã `ACCOUNTING_BUDGET_EXCEEDED`
  kèm tài khoản, đối tượng, ngân sách, số vượt; `Warn` trả về **cảnh báo** để màn hình hiện (đường ghi sổ chưa có kênh cảnh báo; thêm). Thứ tự mười bước **giữ nguyên**.
- **Ghi hoá đơn có phân bổ** (mục 6.1): ghi vào tài khoản chờ; các dòng thuế và công nợ không đổi.
- **Phân bổ**: ghi bằng **phiếu kế toán** `deferredRevenue` hoặc `deferredExpense` (mục 3.4, đề xuất bật luôn), đi qua `posting.ts` như mọi phiếu; **không** ghi dòng sổ cái dưới tên hoá đơn.

### 6.3 Báo cáo, màn hình đổi

| Nơi                             | Đổi                                                                                                                                                                                          |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cài đặt hệ thống kế toán        | thêm: Ngân sách, Chạy phân bổ nhiều kỳ (theo [settings-navigation](../../../.agents/skills/nocobase-app-development/references/settings-navigation.md): không thêm mục sidebar mới)          |
| hoá đơn bán, hoá đơn mua        | mở ô "Phân bổ nhiều kỳ" và ba ngày dịch vụ trên dòng; hiện "Đã phân bổ / còn lại" (đọc từ sổ cái)                                                                                            |
| báo cáo                         | **Ngân sách và thực tế** (bản đồng cấp `budget_variance_report` của ERPNext): xem "Chỗ chưa chắc" 6                                                                                          |
| thông báo                       | mẫu: ngân sách `Warn` (gửi người lập chứng từ?), phân bổ có lỗi ([notification-templates.md](../../../.agents/rules/notification-templates.md): đăng ký ở nguồn, xem trước bằng dữ liệu giả) |
| bảng cân đối kế toán TT99 (B01) | không đổi khuôn; số dư 3387 và 242 vào chỉ tiêu có sẵn                                                                                                                                       |

### 6.4 Lệch ERPNext có chủ ý đang có và phải **gỡ**

- [accounting.md của quy tắc](../../../.agents/rules/accounting.md), mục "Sổ cái và đường ghi sổ (B4)": "`validateBudget` (giai đoạn 3)" chưa nối: **gỡ khi làm B18**.
- Mục "Hoá đơn bán và hoá đơn mua (B6b)": các cột phân bổ nhiều kỳ lưu nhưng không dùng: **gỡ khi làm B19**.

---

## 7. Lệch có chủ ý so với ERPNext (phải ghi lại khi build)

1. **Khoá hàng ngân sách khi kiểm** (mục 1.1): ERPNext không khoá; erp2 khoá để hai tiến trình không cùng vượt.
2. **Ghi phân bổ luôn bằng phiếu kế toán** (đề xuất, mục 6.2): ERPNext mặc định ghi thẳng sổ cái dưới tên hoá đơn.
3. **Chống ghi hai lần theo `deferredBookings`** (mục 3.5): ERPNext tin vào "ngày ghi cuối".
4. **Chỉ cấu trúc ngân sách mới**; `budget_account` và `monthly_distribution` Không làm.
5. **Phân bổ chạy theo giờ có bù tháng thiếu** thay vì đúng một lần mỗi tháng.
6. Các điểm khác chưa có lệch: nếu build phát hiện lệch mới thì ghi vào đây, kèm lý do.

---

## 8. Chỗ chưa chắc

Mỗi điểm nêu các lựa chọn và lựa chọn mà ERPNext đang làm.

1. **Ngân sách theo chiều kế toán.** (a) Chỉ `Cost Center` và `Project` như JSON gốc; (b) thêm năm chiều `dimension1..5` của B11 vào `budget_against` (**ERPNext đang làm**: mỗi chiều kế toán tạo thêm vào danh sách `budget_against`, `accounting_dimension.py:164-214`, và `BudgetValidation` kiểm mọi chiều, `:153`).
   Đề xuất (b), cần một cột cho mỗi chiều ở `budgets` (đúng với cột `dimension1..5` hiện có ở mọi bảng chứng từ).
2. **Quản lý thay đổi chiều.** Chiều bị tắt hoặc xoá khi đã có ngân sách trỏ vào: cho phép (ERPNext xoá tuỳ chọn trong `budget_against`) hay chặn? Đề xuất chặn khi còn ngân sách đã duyệt.
3. **Mẫu "mùa vụ" cho nhiều ngân sách.** `monthly_distribution` Không làm. Nếu chủ app có ngân sách theo mùa vụ lặp lại hằng năm (nhiều kỳ khác nhau), cần một danh mục mẫu tỷ lệ kỳ; lựa chọn: (a) không có, người dùng sửa tay từng ngân sách (**ERPNext bản mới đang làm**);
   (b) thêm danh mục mới. Mã không nói người dùng ERPNext hay cần.
4. **Ngân sách nhiều năm.** `budget_amount` là cho cả khoảng nhưng `get_actual_expense` chỉ cộng **một** năm (năm của ngày chứng từ, `budget_controller.py:274-291`), nên với khoảng hai năm trở lên kiểm "vượt cả năm" **lỏng**. (a) Giữ nguyên như ERPNext;
   (b) cộng đúng khoảng ngân sách (`budget_start_date` đến `budget_end_date`) trong kiểm năm, **đúng nghĩa của ngân sách** (đề xuất); (c) cấm ngân sách nhiều năm (một năm tài chính mỗi ngân sách). Chọn (b) thì **lệch có chủ ý** ghi ở mục 7.
5. **Hiệu năng kiểm ngân sách.** Cộng sổ cái mỗi lần ghi sổ có thể chậm khi công ty có hàng triệu dòng. (a) Truy vấn cộng trực tiếp có chỉ mục (**ERPNext đang làm**); (b) bảng cộng dồn theo (ngân sách, tháng) cập nhật cùng giao dịch ghi sổ.
   Mã ERPNext không cho biết ngưỡng nào thì chậm; cần đo. Đề xuất bắt đầu (a), đo ở khối lượng của [architecture.md](../../../.agents/rules/architecture.md), chuyển (b) nếu quá 100 ms ở p95.
6. **Báo cáo "Ngân sách và thực tế".** ERPNext có `budget_variance_report` (so ngân sách với thực tế theo kỳ, theo bộ phận hoặc dự án); không có trong danh sách S6 nên tôi **không** viết bảng trường. Có làm không và làm ở B18 hay B16 (báo cáo)?
   Đề xuất làm ở B18, vì ngân sách không có màn hình xem "đã dùng bao nhiêu" thì người dùng không biết lý do bị chặn.
7. **Ghi phân bổ: sổ cái thẳng hay phiếu kế toán.** (a) Ghi thẳng sổ cái dưới tên hoá đơn (**ERPNext đang làm**, mặc định `book_deferred_entries_via_journal_entry = 0`); (b) luôn phiếu kế toán (**đề xuất**).
   Lý do: erp2 chỉ ghi sổ cái từ **chứng từ đã lưu** qua `posting.ts` (một đường); ghi dòng sổ cái dưới tên hoá đơn đã duyệt buộc phải có "thêm dòng vào chứng từ đã duyệt", mà hoá đơn đã duyệt là bất biến ([accounting.md của quy tắc](../../../.agents/rules/accounting.md), "Sổ bất biến").
   Chọn (b) thì cột cài đặt `bookDeferredEntriesViaJournalEntry` luôn bật và ẩn (hoặc bỏ).
8. **Huỷ chạy phân bổ.** `on_cancel` (`process_deferred_accounting.py:46`) đảo dòng sổ cái nhưng **không huỷ phiếu kế toán** ghi theo cách (b). (a) Giữ như ERPNext (đề xuất sai nếu chọn (b) ở điểm 7: sẽ để lại phiếu mồ côi); (b) huỷ luôn các phiếu kế toán có
   `processDeferredAccounting = chạy này` (đề xuất, đi cùng điểm 7).
9. **Dừng dịch vụ giữa chừng và trả hàng.** `service_stop_date` khiến **kỳ cuối nuốt cả phần còn lại** (mục 3.3) thay vì trả lại phần chưa dùng cho khách. Hoá đơn trả hàng cho dòng phân bổ **ghi thẳng doanh thu** (`is_return`, mục 3.2), không đảo tài khoản chờ, và **hoá đơn gốc vẫn tiếp tục phân bổ** (việc chạy chọn mọi hoá đơn đã duyệt còn trong thời hạn dịch vụ, không xét hoá đơn trả hàng).
   Ví dụ: hoá đơn bán 36.000.000 đã phân bổ 18.000.000; khách trả hàng toàn bộ: lúc ghi trả hàng 511 bị **Nợ 36.000.000** nên doanh thu **âm tạm thời** (18.000.000 đã ghi có trừ 36.000.000), rồi các tháng sau phân bổ nốt 18.000.000 ở hoá đơn gốc đưa 511 và 3387 về 0. Tổng cuối đúng, **số giữa kỳ sai** (doanh thu âm, 3387 còn dư).
   (a) Giữ nguyên (**ERPNext đang làm**; xử lý tay bằng cách đặt `service_stop_date`); (b) thêm luật: hoá đơn trả hàng cho dòng phân bổ tự đặt ngày dừng và hoàn đúng phần đã phân bổ ở 511 và phần chưa phân bổ ở 3387 (đề xuất; **luật mới, ERPNext không có**); (c) cấm trả hàng dòng đang phân bổ.
   Cần chủ app chọn trước khi B19.
10. **Phân bổ trên hoá đơn ngoại tệ.** `calculate_amount` tính cả `amount` (tiền hoá đơn) lẫn `base_amount` (tiền công ty) và dùng `base_amount` cho dòng sổ cái, `amount` cho cột ngoại tệ của dòng (`deferred_revenue.py:280-304`). Phụ thuộc B17;
    nếu B19 làm trước B17 thì chỉ cần tiền công ty (hoá đơn VND), và hoá đơn ngoại tệ có dòng phân bổ bị chặn cho tới B17.
11. **Số dòng trích `file:dòng`** lấy từ bản ERPNext ở `/root/jobs/erpnext`; tôi **chỉ đọc mã, không chạy ERPNext**, nên các ví dụ số là số tính tay theo luật ở mã, chưa đối chiếu bằng cách chạy. Một chỗ tôi cố ý **không** đọc kỹ: `get_already_booked_amount` (`:306-371`) có nhánh cộng
    phiếu kế toán; tôi đọc phần sổ cái và phần phiếu kế toán đầu, không đọc hết điều kiện lọc cuối.

### Quyết định của điều phối

Điều phối chốt ngày 2026-11-29. Không điểm nào là chủ app chọn. Nguyên tắc: làm như ERPNext bản ở `/root/jobs/erpnext`; chỉ lệch khi luật Việt Nam bắt buộc hoặc khi chạy nhiều tiến trình đòi hỏi.

1. **Ngân sách theo chiều:** như ERPNext, mọi chiều đang bật đều vào `budget_against`.
2. **Chiều bị tắt khi còn ngân sách trỏ vào:** như ERPNext.
3. **Phân bổ theo tháng:** như bản ERPNext cục bộ. Bản đó bỏ `monthly_distribution` thì erp2 cũng bỏ.
4. **Ngân sách nhiều năm:** như ERPNext.
5. **Kiểm ngân sách:**
   - luật như ERPNext;
   - truy vấn dùng chỉ mục và đạt ngưỡng của `architecture.md`;
   - khoá hàng ngân sách khi ghi để đúng với hai tiến trình. Đây là lệch kỹ thuật, có ghi.
6. **Báo cáo "Ngân sách và thực tế"** (Budget Variance Report): ERPNext có, nên làm trong B18.
7. **Phân bổ nhiều kỳ:** như ERPNext. Có cài đặt `book_deferred_entries_via_journal_entry`, mặc định ghi thẳng sổ cái như ERPNext.
8. **Huỷ chạy phân bổ:** như ERPNext.
9. **Dừng dịch vụ giữa chừng, trả hàng:** như ERPNext.
10. **Phân bổ trên hoá đơn ngoại tệ:** như ERPNext, làm sau khi B17 xong.
11. **Số dòng trích dẫn:** giữ như đã ghi.
