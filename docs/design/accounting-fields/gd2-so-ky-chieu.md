# Giai đoạn 2, phần 1: kỳ, chiều, thuế, ghi lại sổ, gộp tài khoản, đối trừ tự động, sổ bất biến

Trạng thái: **tài liệu đặc tả trường, chưa có mã.** Việc S4a của [accounting-completion-plan.md](../accounting-completion-plan.md). Đọc cùng
[accounting.md](../accounting.md) (mục 2.4, 3.7, 4.4, 5, 6, 12, 13) và [báo cáo tìm hiểu](../../research/erpnext-ke-toan.md). Nguồn: mã ERPNext tại
`erpnext/accounts/doctype/<tên>/<tên>.json` (mảng `fields`, đã bỏ trường bố cục Section Break, Column Break, Tab Break, HTML, Button,
Heading, Fold), tệp `.py` và `.js` cạnh nó, và vài hàm dùng chung ở `erpnext/accounts/` (`general_ledger.py`, `utils.py`, `party.py`,
`services/gl_validator.py`, `services/base_gl_composer.py`, `report/`), `erpnext/hooks.py`, `erpnext/controllers/`. Đường dẫn `file:dòng` bên dưới
tính từ `erpnext/accounts/` (trừ khi ghi khác), số dòng theo bản mã đang có ở `/root/jobs/erpnext`. Chỉ đọc tệp, không chạy ERPNext.

Mục đích như ba bảng trường GĐ1: mỗi màn hình nhập liệu có đúng và đủ trường như ERPNext, mỗi trường một giai đoạn, để việc build làm đủ,
không tự bớt, không tự thêm. Phần này gồm 25 doctype (24 doctype của đề, thêm `applicable_on_account` vì nó là bảng con bắt buộc của
`accounting_dimension_filter`). Các doctype khác của GĐ2 (nhắc nợ, yêu cầu thanh toán, mẫu phiếu, lặp định kỳ, thuê bao, ngân hàng, khuôn
báo cáo tài chính) nằm ở phần 2 của bảng trường GĐ2.

## Tóm tắt số trường theo giai đoạn

Đếm theo `fieldname` (đã bỏ trường bố cục), kiểm lại bằng `python3 -I` trên các tệp JSON: tổng và danh sách `fieldname` của mỗi bảng dưới đây
khớp từng chữ với tệp JSON. Cột "Trong cột GĐ3 (lưu từ GĐ2)" là số trường đã tính ở cột GĐ3 mà phải tạo cột ngay ở GĐ2.

| Doctype                                          | Số trường |     GĐ2 | GĐ3 (lưu từ GĐ2) |   Kho | Không làm |
| ------------------------------------------------ | --------: | ------: | ---------------: | ----: | --------: |
| `accounting_period`                              |         7 |       7 |                0 |     0 |         0 |
| `closed_document`                                |         2 |       2 |                0 |     0 |         0 |
| `period_closing_voucher`                         |        11 |       9 |                0 |     1 |         1 |
| `process_period_closing_voucher`                 |         7 |       6 |                0 |     0 |         1 |
| `process_period_closing_voucher_detail`          |         4 |       4 |                0 |     0 |         0 |
| `account_closing_balance`                        |        16 |       9 |                7 |     0 |         0 |
| `accounting_dimension`                           |         5 |       5 |                0 |     0 |         0 |
| `accounting_dimension_detail`                    |         7 |       7 |                0 |     0 |         0 |
| `accounting_dimension_filter`                    |         8 |       8 |                0 |     0 |         0 |
| `applicable_on_account`                          |         2 |       2 |                0 |     0 |         0 |
| `allowed_dimension`                              |         2 |       2 |                0 |     0 |         0 |
| `cost_center_allocation`                         |         5 |       4 |                0 |     0 |         1 |
| `cost_center_allocation_percentage`              |         2 |       2 |                0 |     0 |         0 |
| `tax_category`                                   |         2 |       2 |                0 |     0 |         0 |
| `tax_rule`                                       |        25 |      14 |                0 |     0 |        11 |
| `repost_accounting_ledger`                       |         7 |       5 |                0 |     0 |         2 |
| `repost_accounting_ledger_items`                 |         4 |       4 |                0 |     0 |         0 |
| `repost_allowed_types`                           |         1 |       1 |                0 |     0 |         0 |
| `repost_payment_ledger`                          |         8 |       7 |                0 |     0 |         1 |
| `repost_payment_ledger_items`                    |         2 |       2 |                0 |     0 |         0 |
| `ledger_merge`                                   |         8 |       8 |                0 |     0 |         0 |
| `ledger_merge_accounts`                          |         3 |       3 |                0 |     0 |         0 |
| `process_payment_reconciliation`                 |        14 |      13 |                0 |     0 |         1 |
| `process_payment_reconciliation_log`             |         8 |       8 |                0 |     0 |         0 |
| `process_payment_reconciliation_log_allocations` |        15 |      15 |                0 |     0 |         0 |
| **Cộng**                                         |   **175** | **149** |            **7** | **1** |    **18** |

## Quy ước đọc bảng

Như [so-va-thanh-toan.md, "Quy ước đọc bảng"](so-va-thanh-toan.md#quy-ước-đọc-bảng): cột `fieldname`, nhãn ERPNext, nhãn tiếng Việt, kiểu,
options (Link thì là doctype đích, Select thì là các giá trị), bắt buộc, mặc định, `depends_on` / `mandatory_depends_on`, chỉ đọc hoặc tự tính, giai đoạn.
Giai đoạn là một trong 2, 3, Kho, Không làm. Trường chỉ phục vụ giai đoạn sau nhưng cột phải tạo ngay ghi "3 (lưu từ GĐ2)". Trường
Không làm và Kho luôn kèm lý do ở cột "Chỉ đọc / tự tính".

Ba điểm riêng của phần này:

- **Cột chiều kế toán không có trong JSON.** ERPNext thêm cột cho từng chiều vào các doctype ở [mục 2.6](#26-erpnext-thêm-cột-chiều-vào-doctype-nào-và-erp2-làm-thế-nào).
  Bảng dưới không đếm chúng; mục 2.6 liệt kê bảng nào của erp2 phải có `dimension1` đến `dimension5` và `project`.
- **Nhãn "Link → Role", "Link → DocType".** Ở erp2 `Role` là vai trò của hệ phân quyền, `DocType` là loại chứng từ hoặc danh mục đã khai (khoá chuỗi
  như `salesInvoice`), không phải tên bảng.
- **Quyền.** ERPNext phân quyền theo vai trò đứng trên từng doctype. Erp2 theo [accounting.md mục 10](../accounting.md#10-quyền): `doc.<loại>`
  cho từng chứng từ và danh mục, `accounting.settings` cho cài đặt. Mỗi doctype dưới đây ghi quyền ERPNext và đề xuất ánh xạ.

---

## 1. Kỳ kế toán và kết chuyển

Ba doctype `accounting_period`, `period_closing_voucher`, `account_closing_balance` đã có ở
[so-va-thanh-toan.md mục 2.4, 8](so-va-thanh-toan.md#24-account_closing_balance--số-dư-đóng-sổ-account-closing-balance). Đã đối chiếu lại với JSON: đủ
7, 11 và 16 trường, giai đoạn không đổi. Mục này viết lại bảng cho trọn (để việc B10 chỉ đọc một tệp), thêm hai doctype chạy nền
(`process_period_closing_voucher` và dòng con) và các luật mà bảng GĐ1 chưa nói:

1. `account_closing_balance` ghi **hai dòng cho mỗi tài khoản lãi lỗ** (một dòng kết chuyển cờ 1, một dòng đảo cờ 0), và khoá gộp có cả tiền tệ tài khoản
   và cờ (mục 1.6).
2. Phiếu kết chuyển bản mã này **mặc định chạy bộ cũ** (`use_legacy_controller_for_pcv` mặc định 1), bộ "mới" chạy nền theo ngày. `process_period_closing_voucher` không
   được mã nào tự tạo (mục 1.4 và "Chỗ chưa chắc").
3. Huỷ phiếu có nhánh nền khi hơn 5.000 dòng sổ cái (`period_closing_voucher.py:699-712`); kiểm khoá sổ và chặn phiếu sau khi huỷ.
4. Kiểm kỳ kế toán chạy ở **hai chỗ** (lúc lưu chứng từ và trong đường ghi sổ), danh sách loại chứng từ bị đóng là hook của ERPNext (18 loại).

### 1.1 `accounting_period` — Kỳ kế toán (Accounting Period)

Màn hình nhập, GĐ2, **không submit** (lưu là có hiệu lực). ERPNext: `autoname = field:period_name` nhưng `autoname()` ghi đè thành
`<tên kỳ> - <ký hiệu công ty>` (`doctype/accounting_period/accounting_period.py:57-59`); danh sách hiện `start_date`, `end_date`, `company`, `disabled`; theo dõi thay đổi (`track_changes`).

| fieldname          | Label ERPNext    | Nhãn tiếng Việt       | Kiểu  | Options         | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                                                                          | GĐ  |
| ------------------ | ---------------- | --------------------- | ----- | --------------- | -------- | -------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --- |
| `period_name`      | Period Name      | Tên kỳ                | Data  |                 | có       |          |                                       | duy nhất (`unique`); tên bản ghi = tên kỳ + ' - ' + ký hiệu công ty (`accounting_period.py:57-59`)                                         | 2   |
| `start_date`       | Start Date       | Từ ngày               | Date  |                 | có       |          |                                       | hiện trong danh sách                                                                                                                       | 2   |
| `end_date`         | End Date         | Đến ngày              | Date  |                 | có       |          |                                       | không sau hôm nay (`accounting_period.py:47-52`)                                                                                           | 2   |
| `company`          | Company          | Công ty               | Link  | Company         | có       |          |                                       | một công ty: giá trị cố định, ẩn                                                                                                           | 2   |
| `disabled`         | Disabled         | Tắt                   | Check |                 |          | `0`      |                                       | kỳ tắt thì không đóng gì; **vẫn tính khi kiểm chồng kỳ** (`:61-79` không lọc `disabled`)                                                   | 2   |
| `closed_documents` | Closed Documents | Loại chứng từ bị đóng | Table | Closed Document | có       |          |                                       | tự nạp mọi loại từ hook `period_closing_doctypes` với `closed = 1` khi tạo mà bảng trống (`:54-55, 93-102`)                                | 2   |
| `exempted_role`    | Exempted Role    | Vai trò được miễn     | Link  | Role            |          |          |                                       | chỉ **một** vai trò; người có vai trò này vẫn ghi sổ được trong kỳ đóng (`accounting_period.py:139-143`, `services/gl_validator.py:61-65`) | 2   |

#### Luật kiểm và tính tự động

- `validate` (`accounting_period.py:39-41`): `validate_dates` (`:43-52`) và `validate_overlap` (`:61-79`).
  - Từ ngày không sau Đến ngày; Đến ngày không ở tương lai: "Accounting Period cannot be created for a future date". Hệ quả: không đóng trước một kỳ chưa tới.
  - Không chồng kỳ khác của cùng công ty: điều kiện `start_date <= end_date mới` và `end_date >= start_date mới`, bỏ chính nó, **không lọc kỳ đã tắt**. Hai kỳ chạm nhau một ngày cũng là chồng.
- `before_insert` (`:54-55`): nạp danh sách loại chứng từ nếu bảng trống. `get_doctypes_for_closing` (`:81-91`) trả `{document_type, closed: 1}` cho từng loại của hook
  `hooks.py:392-411`:
  `Sales Invoice, Purchase Invoice, Journal Entry, Bank Clearance, Stock Entry, Dunning, Invoice Discounting, Payment Entry, Period Closing Voucher,
Process Deferred Accounting, Asset, Asset Capitalization, Asset Repair, Delivery Note, Landed Cost Voucher, Purchase Receipt, Stock Reconciliation,
Subcontracting Receipt` (18 loại).
  Ô chọn loại ở giao diện chỉ cho đúng 18 loại này (`.js:27-31` gọi `controllers/queries.py:1169-1175`).
- **Hiệu lực ở hai chỗ.**
  1. Lúc lưu chứng từ (hook `validate` của 18 loại, `hooks.py:423-425`): `validate_accounting_period_on_doc_save` (`accounting_period.py:105-149`). Ngày dùng để so: `Asset`
     ngoài loại "Existing Asset" dùng `available_for_use_date`, `Asset Repair` dùng `completion_date`, `Period Closing Voucher` dùng `period_end_date`,
     còn lại `posting_date`; **Bank Clearance bỏ qua**. Tìm kỳ chưa tắt, cùng công ty, chứa ngày, có dòng `closed = 1` đúng loại chứng từ; có thì chặn
     "You cannot create a {loại} within the closed Accounting Period {kỳ}", trừ người có `exempted_role`.
  2. Trong đường ghi sổ: `validate_accounting_period(gl_map)` (`services/gl_validator.py:42-71`): so theo `voucher_type` và `posting_date` của **dòng đầu** gl_map, chạy ở bước 3 của
     [so-va-thanh-toan.md 2.1](so-va-thanh-toan.md#21-gl_entry--dòng-sổ-cái-gl-entry) và **cũng chạy khi huỷ** (`general_ledger.py:682`, theo ngày gốc của chứng từ; sổ bất biến vẫn theo ngày gốc ở bước này).
     Lý do chặn: "You cannot create or cancel any accounting entries within the closed Accounting Period".
- Chỗ khác với ngày khoá sổ của công ty (GĐ1): kỳ kế toán đóng **theo loại chứng từ** (đóng hoá đơn nhưng vẫn cho phiếu kế toán điều chỉnh), có vai trò miễn, và **không** chặn Administrator trái với ngày
  khoá sổ.
- Lưu **bản nháp** chứng từ cũng bị chặn (hook chạy ở `validate`, không chờ duyệt) trừ Bank Clearance. Bản guard GĐ1 `validateAccountingPeriod` của erp2 chỉ nhận phía ghi sổ; phía lưu chứng từ là việc mới (xem mục 11).

#### Bút toán sinh ra

Không có. Doctype chỉ chặn.

#### Việc nền

Không có.

#### Quyền

ERPNext: System Manager, Accounts Manager, Accounts User đều đọc, ghi, tạo, xoá. **Một người dùng Accounts User có thể tạo, sửa, xoá kỳ**, tức mở hay đóng sổ. Đề xuất erp2: quyền `doc.accountingPeriod` (đọc, tạo, sửa, xoá) cấp cho vai trò quản lý
kế toán; vai trò kế toán viên chỉ đọc. Ô `exempted_role` chọn vai trò như `role_allowed_for_frozen_entries` ở cài đặt kế toán.

### 1.2 `closed_document` — Loại chứng từ bị đóng (Closed Document)

Bảng con của `accounting_period.closed_documents`.

| fieldname       | Label ERPNext | Nhãn tiếng Việt | Kiểu  | Options | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                           | GĐ  |
| --------------- | ------------- | --------------- | ----- | ------- | -------- | -------- | ------------------------------------- | ------------------------------------------------------------------------------------------- | --- |
| `document_type` | Document Type | Loại chứng từ   | Link  | DocType | có       |          |                                       | chỉ chọn trong danh sách đóng được (18 loại ở 1.1); erp2 chỉ liệt kê loại đã có hoặc sắp có | 2   |
| `closed`        | Closed        | Đã đóng         | Check |         |          | `0`      |                                       | `0` thì loại đó vẫn ghi được trong kỳ (kỳ chỉ đóng loại tích `1`)                           | 2   |

Phân loại 18 loại theo erp2: có ở GĐ1 `Sales Invoice, Purchase Invoice, Journal Entry, Payment Entry`; GĐ2 `Period Closing Voucher, Bank Clearance, Dunning`; GĐ3 `Process Deferred Accounting, Asset,
Asset Capitalization, Asset Repair`; Kho `Stock Entry, Delivery Note, Landed Cost Voucher, Purchase Receipt, Stock Reconciliation, Subcontracting Receipt`; Không làm `Invoice Discounting`.
Danh sách đóng của erp2 là **một hằng trong mã theo loại chứng từ đã đăng ký ghi sổ** (mỗi loại chứng từ có khai `accounting` ở
[posting-types.ts](../../../server/accounting/posting-types.ts) mới có mặt), không phải hook của app khác.

### 1.3 `period_closing_voucher` — Phiếu kết chuyển cuối kỳ (Period Closing Voucher)

Màn hình nhập, GĐ2. ERPNext: submittable, `autoname = ACC-PCV-.YYYY.-.#####`, `title_field = closing_account_head`, tìm theo `fiscal_year, period_start_date, period_end_date`.

| fieldname                | Label ERPNext                   | Nhãn tiếng Việt                       | Kiểu       | Options                          | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on`           | Chỉ đọc / tự tính                                                                                                                                        | GĐ        |
| ------------------------ | ------------------------------- | ------------------------------------- | ---------- | -------------------------------- | -------- | -------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `transaction_date`       | Transaction Date                | Ngày lập                              | Date       |                                  |          | `Today`  |                                                 | mặc định hôm nay (`.js:6`)                                                                                                                               | 2         |
| `fiscal_year`            | Fiscal Year                     | Năm tài chính                         | Link       | Fiscal Year                      | có       |          |                                                 | chọn xong thì điền `period_start_date` và `period_end_date` bằng `get_period_start_end_date` (`.py:891-903`, `.js:24-40`)                                | 2         |
| `amended_from`           | Amended From                    | Sửa từ                                | Link       | Period Closing Voucher           |          |          |                                                 | chỉ đọc; Không làm: trường nội bộ Frappe cho chứng từ sửa, erp2 không có "sửa chứng từ đã huỷ"                                                           | Không làm |
| `company`                | Company                         | Công ty                               | Link       | Company                          | có       |          |                                                 | một công ty: giá trị cố định, ẩn                                                                                                                         | 2         |
| `closing_account_head`   | Closing Account Head            | Tài khoản nhận kết chuyển             | Link       | Account                          | có       |          |                                                 | gốc Nợ phải trả hoặc Vốn (`Liability`/`Equity`), tài khoản chi tiết, không đóng băng, đúng công ty, tiền công ty (`.py:162-194`; lọc ô chọn `.js:12-21`) | 2         |
| `stock_value_difference` | Accepted Stock Value Difference | Chênh lệch giá trị kho được chấp nhận | Currency   | Company:company:default_currency |          |          | `dep: eval:doc.stock_value_difference`          | chỉ đọc, không chép khi sao; Kho: chỉ khi công ty có tồn kho (`.py:196-343`, dung sai 1 % `.py:37`)                                                      | Kho       |
| `remarks`                | Remarks                         | Diễn giải                             | Small Text |                                  | có       |          |                                                 | chép vào `remarks` của mọi dòng sổ cái kết chuyển                                                                                                        | 2         |
| `gle_processing_status`  | GL Entry Processing Status      | Trạng thái ghi sổ                     | Select     | In Progress / Completed / Failed |          |          | `dep: eval:doc.docstatus!=0`                    | chỉ đọc; đặt `In Progress` khi duyệt (`.py:346`), `Completed` khi xong, `Failed` khi lỗi (`.py:870-881`)                                                 | 2         |
| `error_message`          | Error Message                   | Thông báo lỗi                         | Text       |                                  |          |          | `dep: eval:doc.gle_processing_status=='Failed'` | chỉ đọc; chép lỗi của việc nền (`.py:877-881`)                                                                                                           | 2         |
| `period_end_date`        | Period End Date                 | Ngày cuối kỳ                          | Date       |                                  | có       |          |                                                 | không quá cuối năm tài chính (`.py:91-92`); là ngày hạch toán của các dòng kết chuyển và `closing_date` của số dư đóng sổ                                | 2         |
| `period_start_date`      | Period Start Date               | Ngày đầu kỳ                           | Date       |                                  | có       |          |                                                 | phải bằng ngày sau ngày cuối của phiếu đã duyệt liền trước **trong cùng năm tài chính**, hoặc đầu năm tài chính (`.py:78-86`)                            | 2         |

#### Luật kiểm và tính tự động

`validate` (`period_closing_voucher.py:62-68`), theo thứ tự:

1. `validate_start_and_end_date` (`:73-92`): lấy đầu và cuối năm tài chính; `period_start_date` phải bằng `get_previous_closed_period_in_current_year` + 1 ngày (`:906-917`: phiếu đã duyệt cùng công ty,
   cùng năm tài chính, `period_end_date` lớn nhất) hoặc đầu năm; không lớn hơn ngày cuối; ngày cuối không quá cuối năm.
2. `check_if_previous_period_closed` (`:94-116`): `get_last_closing` (`:118-125`) là phiếu đã duyệt cùng công ty có `period_end_date < period_start_date` mới nhất.
   Phiếu đó phải `gle_processing_status = Completed`, nếu không từ chối "has GL Entry Processing Status ... Complete or cancel it before closing the next period". Nếu kỳ không nối
   tiếp (ngày đầu khác ngày sau ngày cuối phiếu trước) thì tìm dòng sổ cái đầu tiên chưa đóng (`get_first_unclosed_date`, `:127-143`: cùng công ty, trong khoảng, chưa huỷ,
   **không đầu kỳ**, không thuộc phiếu kết chuyển) và từ chối "Previous period is not closed. Close the period from {ngày} first".
3. `block_if_future_closing_voucher_exists` (`:145-160`): đã có phiếu đã duyệt cùng công ty có ngày cuối **sau** ngày cuối này thì chặn tạo (và chặn huỷ khi `docstatus = 2`): "another Period Closing Entry exists after".
4. `check_closing_account` (`:162-188`): gốc phải là Liability hoặc Equity; cùng công ty; không phải tài khoản nhóm; không tắt; `validate_frozen_account` (tài khoản đóng băng chỉ vai trò được phép).
   `check_closing_account_currency` (`:190-194`): tiền tệ của tài khoản bằng tiền công ty.
5. `validate_accounts_not_frozen` (`:70-71`): `check_freezing_date(period_end_date)`, tức ngày khoá sổ của công ty.

`before_submit` (`:196-343`) chỉ khi công ty có kế toán kho liên tục và có dòng sổ kho: số dư các tài khoản kho phải khớp báo cáo giá trị kho (sai số
dưới 1 % thì hỏi, ghi vào `stock_value_difference`) và phải có "Stock Closing Entry" cùng ngày. Đây là Kho; erp2 chưa có kho nên bỏ qua, ô giữ lại.

`on_submit` (`:345-361`): đặt `gle_processing_status = In Progress` (`db_set`, bỏ qua kiểm), rồi

- **bộ cũ** (`use_legacy_controller_for_pcv = 1`, **mặc định 1**, `doctype/accounts_settings/accounts_settings.json:635-639`): `make_gl_entries` (`:403-417`): ước lượng số dòng `GL Entry` hơn 100.000 thì
  `enqueue_task(process_gl_and_closing_entries, timeout=1800)` (`:854-859`); không thì `post_closing_entries` chạy ngay;
- **bộ mới** (`use_legacy_controller_for_pcv = 0`): `mapreduce` chia kỳ thành các khoảng ngày (`get_data_for_mapreduce`, `:720-721`), mỗi khoảng
  tính số dư gộp theo (tài khoản, bộ phận, sổ tài chính, dự án, các chiều) cho lãi lỗ và bảng cân đối (`process_date_range`, `:920-965`), gộp
  (`aggregate_partial_result`, `:968-975`), rồi `summarize_and_post_ledger` → `post_summarized_ledger` (`:988-1046`).
  Số khoảng: ước lượng số dòng sổ cái nhân 2, mỗi việc không quá 2.000.000 dòng; `step_size` = số ngày chia số việc, làm tròn lên (`:794-798`).

Cả hai đường cho cùng kết quả (mục "Bút toán sinh ra"). Lỗi thì `run_and_record_failure` (`:870-881`) **lui về savepoint `period_closing`** và ghi `Failed` kèm `error_message`; hàm này **chỉ bọc** việc nền, không bọc nhánh chạy ngay.

`on_cancel` (`:363-383`): chặn nếu có phiếu sau (`block_if_future_closing_voucher_exists`), kiểm ngày khoá (`validate_accounts_not_frozen`); bộ mới thì huỷ việc `mapreduce` và các
`Process Period Closing Voucher` của phiếu (`:385-388`); đặt `In Progress`; `cancel_gl_entries` (`:698-712`): hơn **5.000** dòng sổ cái chưa huỷ thì xếp việc nền
`process_cancellation` (hàng `long`), không thì `reverse_closing_entries` chạy ngay (`:430-437`): `make_reverse_gl_entries(posting_date = period_end_date)`, `delete_closing_entries` (xoá cả loạt số dư đóng sổ của phiếu, `:884-888`), `Completed`.
`on_trash` (`:390-401`) xoá các `Process Period Closing Voucher` của phiếu.

**Hậu quả sau khi duyệt:** `validate_against_pcv` (`services/gl_validator.py:137-149`, bước 8d của đường ghi sổ) chặn mọi bút toán có ngày hạch toán `<=` ngày cuối của phiếu đã duyệt mới nhất, và chặn mọi bút toán đầu kỳ ("Period Closed").
Và kiểm kỳ kế toán ở 1.1 chặn chính phiếu nếu nằm trong kỳ đóng loại `Period Closing Voucher`.

#### Bút toán sinh ra

Ví dụ: kỳ 01/01 đến 31/12, một bộ phận `KD` (chưa chia chiều nào). Trong kỳ, lãi lỗ: doanh thu 5111 Có 1.000.000, giá vốn 632 Nợ 600.000, chi phí quản lý 642 Nợ 150.000. Tài khoản nhận
4212 (lợi nhuận chưa phân phối). `get_gle_for_pl_account` (`:460-488`): dư Nợ thì ghi Có và ngược lại, `voucher_type = Period Closing Voucher`, `posting_date = period_end_date`, `is_opening = No`;
`get_gle_for_closing_account` (`:490-516`): một dòng bằng tổng ròng của tổ hợp chiều, Nợ nếu ròng Nợ (lỗ), Có nếu ròng Có (lãi). Ghi qua `make_gl_entries(merge_entries=False)` (`:424`).

| Tài khoản                     | Bộ phận |            Nợ |            Có | `is_period_closing_voucher_entry` (cờ trong gl_map) |
| ----------------------------- | ------- | ------------: | ------------: | --------------------------------------------------- |
| 5111 Doanh thu                | KD      |     1.000.000 |               | 1                                                   |
| 632 Giá vốn                   | KD      |               |       600.000 | 1                                                   |
| 642 Chi phí quản lý           | KD      |               |       150.000 | 1                                                   |
| 4212 Lợi nhuận chưa phân phối | KD      |               |       250.000 | 1                                                   |
| **Cộng**                      |         | **1.000.000** | **1.000.000** |                                                     |

Nếu lỗ (ví dụ giá vốn 1.200.000): dòng 4212 ghi **Nợ** 200.000 đủ cân. Số dòng sổ cái do phiếu sinh ra = số tài khoản lãi lỗ có số dư của mỗi tổ hợp chiều **cộng một**. Tổ hợp mà mọi tài khoản lãi lỗ
có số dư ròng 0 thì không sinh gì (`has_balance`, `:1049-1053`, và `if not pl_entries: continue` `:450-451`).

Đường ghi sổ chung không áp mọi bước cho phiếu này (xem so-va-thanh-toan 2.1): bỏ kiểm ngân sách (`general_ledger.py:46`), bỏ chia theo phân bổ bộ phận (`:145`), bỏ sổ công nợ (`:57`), bỏ `validate_against_pcv` (`:400`),
bỏ `check_mandatory`, `validate_cost_center`, `validate_party`, `validate_currency` của dòng sổ (`gl_entry.py:89`). **Vẫn** chạy bù chiều (`make_acc_dimensions_offsetting_entry`, `general_ledger.py:52`),
kiểm kỳ kế toán (`:53`, loại `Period Closing Voucher`), kiểm cân, kiểm ngày khoá và `validate_allowed_dimensions` (`general_ledger.py:404`).

Đồng thời `make_closing_entries` (mục 1.6) ghi số dư đóng sổ.

#### Việc nền

Hai việc chạy ngoài lúc người bấm duyệt:

| Việc                                  | Khi nào                                                | Ghi chú erp2                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Ghi dòng kết chuyển và số dư đóng sổ  | duyệt; bộ cũ hơn 100.000 dòng sổ cái, hoặc bộ mới luôn | **Phải qua việc nền của erp2** (`@nocobase/jobs`, [architecture.md mục 6](../../../.agents/rules/architecture.md)): kết chuyển một năm của một công ty lớn giữ kết nối lâu. Tính tổng theo khoảng ngày để mỗi việc ngắn; ghi sổ cái và số dư đóng sổ trong **một giao dịch** ở bước cuối; mã việc dẫn xuất từ `id` phiếu để chạy lại không ghi hai lần |
| Huỷ: đảo dòng kết chuyển và xoá số dư | huỷ; hơn 5.000 dòng sổ cái                             | nền khi vượt ngưỡng; một giao dịch                                                                                                                                                                                                                                                                                                                     |

Trạng thái `gle_processing_status`: `In Progress` suốt lúc việc nền chạy, người dùng thấy thanh tiến độ qua kênh thời gian thực. Phiếu `Failed` có `error_message`; người dùng xử lý rồi huỷ phiếu và lập lại (ERPNext không có "chạy lại" cho phiếu hỏng ở bộ cũ).

#### Quyền

ERPNext: System Manager, Accounts Manager đủ quyền kể cả duyệt, huỷ, sửa đổi. Đề xuất erp2: `doc.periodClosingVoucher` (tạo, duyệt, huỷ) chỉ cho vai trò quản lý kế toán, không cho kế toán viên. Phiếu kết chuyển đổi số liệu mọi báo cáo; huỷ phiếu gỡ chốt sổ.

### 1.4 `process_period_closing_voucher` — Tiến trình kết chuyển (Process Period Closing Voucher)

Doctype chạy nền của phiếu kết chuyển: một bản ghi cho mỗi phiếu, **mỗi ngày của kỳ một dòng** (hai dòng nếu tính cả lãi lỗ và bảng cân đối) cho biết ngày đó đã tính xong chưa, kèm số dư gộp của ngày.
ERPNext: submittable, `autoname = format:Process-PCV-{###}`, không theo dõi thay đổi. Mã chạy ở `doctype/process_period_closing_voucher/process_period_closing_voucher.py`.

| fieldname             | Label ERPNext                 | Nhãn tiếng Việt                 | Kiểu   | Options                                           | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                                                                                                                                                                 | GĐ        |
| --------------------- | ----------------------------- | ------------------------------- | ------ | ------------------------------------------------- | -------- | -------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `parent_pcv`          | PCV                           | Phiếu kết chuyển                | Link   | Period Closing Voucher                            | có       |          |                                       | mỗi phiếu chỉ một bản ghi chưa huỷ (`.py:46-51`); phiếu phải đã duyệt và chưa xử lý (`.py:66-78`)                                                                                                                                 | 2         |
| `status`              | Status                        | Trạng thái                      | Select | Queued / Running / Paused / Completed / Cancelled |          | `Queued` |                                       | không chép khi sao; ghi đè về `Queued` mỗi lần lưu (`.py:53`)                                                                                                                                                                     | 2         |
| `amended_from`        | Amended From                  | Sửa từ                          | Link   | Process Period Closing Voucher                    |          |          |                                       | chỉ đọc; Không làm: trường nội bộ Frappe cho chứng từ sửa                                                                                                                                                                         | Không làm |
| `p_l_closing_balance` | P&L Closing Balance           | Số dư lãi lỗ đã tổng hợp        | JSON   |                                                   |          |          |                                       | không chép khi sao; ghi bởi bước tổng hợp (`.py:402-431`): dạng `{khoá chiều: {tài khoản: {nợ, có}}}` đã đổi khoá thành chuỗi (`.py:379-390`)                                                                                     | 2         |
| `normal_balances`     | Dates to Process              | Các ngày cần tính (kỳ hiện tại) | Table  | Process Period Closing Voucher Detail             |          |          |                                       | không chép khi sao; sinh khi lưu: mỗi ngày của kỳ hai dòng (lãi lỗ, bảng cân đối) (`.py:87-99`)                                                                                                                                   | 2         |
| `z_opening_balances`  | Opening Balances              | Các ngày số dư đầu kỳ           | Table  | Process Period Closing Voucher Detail             |          |          |                                       | không chép khi sao; chỉ khi là phiếu **đầu tiên** của công ty: mỗi ngày từ ngày sổ cái đầu tiên đến cuối, dòng bảng cân đối của bút toán đầu kỳ (`.py:101-115`). Tên `z_` để xếp sau `normal_balances` khi sắp theo `parentfield` | 2         |
| `bs_closing_balance`  | Balance Sheet Closing Balance | Số dư bảng cân đối đã tổng hợp  | JSON   |                                                   |          |          |                                       | ghi bởi `calculate_balance_sheet_balance` (`.py:434-450`)                                                                                                                                                                         | 2         |

#### Luật kiểm và tính tự động

- `validate` (`:44-54`): phiếu cha đã duyệt; phiếu cha chưa `Completed`, chưa có dòng sổ cái chưa huỷ của chính nó và chưa có số dư đóng sổ (`validate_parent_pcv`, `:66-78`); không có bản ghi cùng phiếu cha chưa huỷ; sinh lại hai bảng ngày.
- `on_submit` → `start_pcv_processing` (`:168-177`): đổi `Queued/Running` → `Running` và xếp các dòng ngày theo lô **4 dòng cùng lúc** (`threads = 4`, `:124-165`).
- `process_individual_date` (`:597-668`): cho một ngày và một loại báo cáo, đọc `GL Entry` đúng ngày đó (không huỷ, không thuộc phiếu kết chuyển, cờ đầu kỳ theo `parentfield`), nhóm theo (tài khoản, bộ phận, sổ tài chính, dự án, các chiều), ghi JSON vào `closing_balance` của dòng và `Completed`; xong thì `schedule_next_date` (`:306-376`) lấy dòng `Queued` kế tiếp (`FOR UPDATE SKIP LOCKED`) hoặc, khi mọi dòng `Completed`, xếp việc `summarize_and_post_ledger_entries`.
- `summarize_and_post_ledger_entries` (`:487-513`): khoá bản ghi `for_update`, gộp số dư các ngày, ghi dòng sổ cái kết chuyển (như mục 1.3), ghi số dư đóng sổ (1.6), đặt `Completed` ở **cả hai** doctype.
- Điều khiển: `pause_pcv_processing` (`:181-196`, đưa dòng `Queued/Running` về `Paused`), `resume_pcv_processing` (`:218-238`), `cancel_pcv_processing` (`:200-214`, chỉ khi doctype đã bị huỷ); mỗi nút kiểm quyền `write` hoặc `cancel`.
- Dòng ngày kẹt `Running` (việc chết): nút Tạm dừng chuyển nó sang `Paused`, rồi Tiếp tục đưa lại `Queued` (comment `:189`).

**Chưa nối vào phiếu.** Không có dòng mã nào trong ERPNext tạo `Process Period Closing Voucher` (chỉ có `period_closing_voucher.py:386-401` huỷ, xoá chúng, và `.js:8` bỏ qua doctype này khi huỷ hàng loạt);
`on_submit` của phiếu ở bộ mới dùng `mapreduce`, không dùng doctype này. Doctype này có kiểm "chưa xử lý" nên **nếu phiếu đã chạy xong qua bộ cũ hay `mapreduce` thì không tạo được bản ghi** (`:71-78`).
Xem "Chỗ chưa chắc" mục 1: erp2 dùng nó như **sổ tiến trình** của việc nền (mục "Việc nền").

#### Bút toán sinh ra

Như phiếu kết chuyển (1.3) và số dư đóng sổ (1.6); doctype này không tự sinh bút toán.

#### Việc nền

Đây chính là việc nền. Với erp2 (theo [architecture.md mục 6](../../../.agents/rules/architecture.md)):

- Mỗi dòng ngày là một việc nhỏ, **idempotent**: tính lại một ngày cho cùng kết quả, ghi đè `closing_balance`; mã việc `<id phiếu>:<ngày>:<loại>`. Việc chết thì được chạy lại sau 30 đến 90 giây (không cần nút "Tạm dừng" để cứu dòng kẹt, nhưng nút giữ lại cho người).
- Thay "4 việc cùng lúc" của ERPNext bằng giới hạn của backend việc nền (concurrency của executor); không dùng `commit` giữa chừng. Mỗi dòng ngày một giao dịch ngắn.
- Việc tổng hợp cuối giữ khoá (`for_update`) bản ghi tiến trình và ghi **sổ cái kết chuyển + số dư đóng sổ + trạng thái** trong một giao dịch. Việc này **không** dùng savepoint cục bộ như `run_and_record_failure`.
- Trạng thái và tiến độ (số ngày xong trên tổng) phát qua kênh thời gian thực; thanh tiến độ theo `(normal + opening đã xong) / (normal + opening)` (`.js:62-69`).

#### Quyền

ERPNext: System Manager, Accounts Manager (đọc, ghi, tạo, xoá, duyệt, huỷ). Đề xuất erp2: không có màn riêng; hiện như tab "Tiến trình" trong màn phiếu kết chuyển, cùng quyền `doc.periodClosingVoucher`.

### 1.5 `process_period_closing_voucher_detail` — Ngày cần tính (Process Period Closing Voucher Detail)

Bảng con của `normal_balances` và `z_opening_balances`.

| fieldname         | Label ERPNext   | Nhãn tiếng Việt | Kiểu   | Options                                           | Bắt buộc | Mặc định          | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                                                                                                                                                     | GĐ  |
| ----------------- | --------------- | --------------- | ------ | ------------------------------------------------- | -------- | ----------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| `processing_date` | Processing Date | Ngày xử lý      | Date   |                                                   |          |                   |                                       | một ngày của kỳ (hoặc của khoảng sổ cái cho dòng số dư đầu kỳ)                                                                                                                                                        | 2   |
| `status`          | Status          | Trạng thái      | Select | Queued / Running / Paused / Completed / Cancelled |          | `Queued`          |                                       | `Running` khi xếp việc, `Completed` khi ngày tính xong (`.py:142-147`, `:657-662`)                                                                                                                                    | 2   |
| `closing_balance` | Closing Balance | Số dư gộp       | JSON   |                                                   |          |                   |                                       | kết quả nhóm theo (tài khoản, chiều): danh sách `{account, cost_center, finance_book, project, ...dimension, debit, credit, debit_in_account_currency, credit_in_account_currency, account_currency}` (`.py:623-655`) | 2   |
| `report_type`     | Report Type     | Loại báo cáo    | Select | Profit and Loss / Balance Sheet                   |          | `Profit and Loss` |                                       | lãi lỗ hay bảng cân đối: chọn tài khoản theo `report_type` của tài khoản (`.py:614-616`)                                                                                                                              | 2   |

### 1.6 `account_closing_balance` — Số dư đóng sổ (Account Closing Balance)

Bảng nội bộ, GĐ2, ghi cùng phiếu kết chuyển. ERPNext: submittable, không có màn nhập. Đọc bởi báo cáo (cuối mục).

| fieldname                          | Label ERPNext                       | Nhãn tiếng Việt               | Kiểu     | Options                            | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                                                     | GĐ             |
| ---------------------------------- | ----------------------------------- | ----------------------------- | -------- | ---------------------------------- | -------- | -------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------- |
| `closing_date`                     | Closing Date                        | Ngày đóng sổ                  | Date     |                                    |          |          |                                       | bằng `period_end_date` của phiếu (`account_closing_balance.py:77-91`); chỉ mục                                        | 2              |
| `account`                          | Account                             | Tài khoản                     | Link     | Account                            |          |          |                                       | mỗi (tài khoản, tiền tệ tài khoản, bộ phận, dự án, sổ tài chính, cờ, chiều) một dòng (`:122-145`); chỉ mục            | 2              |
| `cost_center`                      | Cost Center                         | Bộ phận                       | Link     | Cost Center                        |          |          |                                       | một chiều trong khoá                                                                                                  | 2              |
| `debit`                            | Debit Amount                        | Nợ luỹ kế                     | Currency | Company:company:default_currency   |          |          |                                       | luỹ kế đến ngày đóng sổ: số dư kỳ này cộng số dư đóng sổ của phiếu liền trước (`:47-70, 99-119`)                      | 2              |
| `credit`                           | Credit Amount                       | Có luỹ kế                     | Currency | Company:company:default_currency   |          |          |                                       | như trên                                                                                                              | 2              |
| `account_currency`                 | Account Currency                    | Tiền tệ tài khoản             | Link     | Currency                           |          |          |                                       | từ tài khoản; **nằm trong khoá gộp** (`:124`)                                                                         | 3 (lưu từ GĐ2) |
| `debit_in_account_currency`        | Debit Amount in Account Currency    | Nợ luỹ kế theo tiền tài khoản | Currency | account_currency                   |          |          |                                       | như trên                                                                                                              | 3 (lưu từ GĐ2) |
| `credit_in_account_currency`       | Credit Amount in Account Currency   | Có luỹ kế theo tiền tài khoản | Currency | account_currency                   |          |          |                                       | như trên                                                                                                              | 3 (lưu từ GĐ2) |
| `project`                          | Project                             | Dự án                         | Link     | Project                            |          |          |                                       | một chiều trong khoá                                                                                                  | 2              |
| `company`                          | Company                             | Công ty                       | Link     | Company                            |          |          |                                       | từ phiếu; chỉ mục                                                                                                     | 2              |
| `finance_book`                     | Finance Book                        | Sổ tài chính                  | Link     | Finance Book                       |          |          |                                       | một chiều trong khoá                                                                                                  | 3 (lưu từ GĐ2) |
| `period_closing_voucher`           | Period Closing Voucher              | Phiếu kết chuyển              | Link     | Period Closing Voucher             |          |          |                                       | phiếu sinh dòng này; huỷ phiếu xoá cả loạt (`period_closing_voucher.py:884-888`); chỉ mục                             | 2              |
| `is_period_closing_voucher_entry`  | Is Period Closing Voucher Entry     | Là dòng do kết chuyển         | Check    |                                    |          | `0`      |                                       | 1 với dòng đảo lãi lỗ và dòng tài khoản nhận; **nằm trong khoá gộp** (`:129`)                                         | 2              |
| `debit_in_reporting_currency`      | Debit Amount in Reporting Currency  | Nợ luỹ kế theo tiền báo cáo   | Currency | Company:company:reporting_currency |          |          |                                       | nhân tỷ giá tiền báo cáo ngày đóng sổ khi công ty có tiền báo cáo (`:185-221`); thiếu tỷ giá thì từ chối (`:200-206`) | 3 (lưu từ GĐ2) |
| `credit_in_reporting_currency`     | Credit Amount in Reporting Currency | Có luỹ kế theo tiền báo cáo   | Currency | Company:company:reporting_currency |          |          |                                       | như trên                                                                                                              | 3 (lưu từ GĐ2) |
| `reporting_currency_exchange_rate` | Reporting Currency Exchange Rate    | Tỷ giá tiền báo cáo           | Float    |                                    |          |          |                                       | độ chính xác 9 chữ số thập phân                                                                                       | 3 (lưu từ GĐ2) |

**Cột chiều** (không có trong JSON): ERPNext thêm một cột cho mỗi chiều (`accounting_dimension_doctypes` có `Account Closing Balance`, `hooks.py:666`); erp2 tạo ngay `dimension1` đến `dimension5` (mục 2.6) và gộp theo cả năm cột như khoá của ERPNext (`:141-143`).

#### Luật

Không có `validate` riêng; mã ghi là các hàm trong `doctype/account_closing_balance/account_closing_balance.py`.

- **Ghi** (`make_closing_entries`, `:47-70`): `closing_entries` là các dòng do phiếu sinh ra (mục dưới), cộng **toàn bộ dòng số dư đóng sổ của phiếu đã duyệt liền trước**
  (`get_previous_closing_entries`, `:148-182`: phiếu cùng công ty có `period_end_date < closing_date` mới nhất), rồi gộp theo khoá. Mỗi dòng ghi là số dư **luỹ kế** đến `closing_date`.
  Ghi hàng loạt từng lô 10.000 dòng (`bulk_insert`, `:65-70`), `validate` của từng dòng vẫn chạy (`:94`).
- **Khoá gộp** (`generate_key`, `:122-145`): `(account, account_currency, cost_center, project, finance_book, is_period_closing_voucher_entry, ...các cột chiều)`. Vì `company` không có trong khoá, một công ty một lần.
- **Dòng mỗi phiếu ghi** (`period_closing_voucher.py:626-685`; cùng ở `process_period_closing_voucher.py:453-484, 516-533`):
  1. dòng lãi lỗ **cờ 1**: bản sao các dòng sổ cái kết chuyển (đảo số dư về 0);
  2. dòng lãi lỗ **cờ 0**: mỗi dòng trên **đổi chỗ Nợ và Có** (số dư thật của kỳ), `is_period_closing_voucher_entry = 0`;
  3. dòng bảng cân đối: mỗi tài khoản bảng cân đối có `debit - credit != 0` trong kỳ, theo tổ hợp chiều, cờ 0; **phiếu đầu tiên** của công ty còn tính cả bút toán đầu kỳ (`is_opening = Yes`) (`:533-536`, `:687-696`);
  4. dòng tài khoản nhận: bản sao dòng sổ cái của tài khoản nhận, cờ 1.
     Hai dòng cờ 1 và cờ 0 của cùng tài khoản lãi lỗ **không bù nhau trong bảng**: khoá khác cờ nên ở lại hai dòng. Cộng cả hai thì tài khoản lãi lỗ về 0 (đúng như sổ cái sau kết chuyển); chỉ lấy cờ 0 thì ra lãi lỗ thật của năm.
     Kỳ sau gộp luỹ kế nên lãi lỗ năm trước (cờ 0 và cờ 1 bù nhau) còn nằm mãi trong bảng, cùng cờ.
- **Đọc** (báo cáo): chọn phiếu đã duyệt gần nhất có `period_end_date < ngày bắt đầu báo cáo`, đọc dòng của phiếu đó, rồi cộng phát sinh sổ cái từ ngày sau đó
  (`report/financial_statements.py:638-668`, `report/trial_balance/trial_balance.py:168-219`). Báo cáo muốn "lãi lỗ thật, không kết chuyển" lọc `is_period_closing_voucher_entry = 0`
  (`report/financial_statements.py:806-810`). Bỏ qua bảng khi `ignore_account_closing_balance` bật (cài đặt, GĐ2) hoặc khi người xem bị hạn chế quyền theo dòng sổ cái (`has_gl_entry_restrictions`).
  Khi báo cáo chạy trong giữa năm tài chính (từ ngày đầu báo cáo lớn hơn ngày sau `period_end_date` của phiếu), sổ cái được cộng thêm từ ngày sau phiếu (`trial_balance.py:199-210`).

#### Bút toán sinh ra

Với ví dụ ở 1.3, thêm số dư bảng cân đối giả định 131 Phải thu Nợ 5.000.000 và 112 Tiền gửi Nợ 8.000.000 và 411 Vốn Có 12.750.000 (cộng với 4212 Có 250.000 thì cân 13.000.000 Nợ, 13.000.000 Có), phiếu đầu tiên. Số dư đóng sổ ghi:

| Tài khoản | Cờ  |        Nợ |         Có | Ghi chú                            |
| --------- | --- | --------: | ---------: | ---------------------------------- |
| 5111      | 1   | 1.000.000 |            | đảo lãi lỗ                         |
| 5111      | 0   |           |  1.000.000 | doanh thu thật của kỳ              |
| 632       | 1   |           |    600.000 | đảo                                |
| 632       | 0   |   600.000 |            | giá vốn thật                       |
| 642       | 1   |           |    150.000 | đảo                                |
| 642       | 0   |   150.000 |            | chi phí thật                       |
| 4212      | 1   |           |    250.000 | tài khoản nhận (sổ cái kết chuyển) |
| 131       | 0   | 5.000.000 |            | bảng cân đối                       |
| 112       | 0   | 8.000.000 |            | bảng cân đối                       |
| 411       | 0   |           | 12.750.000 | bảng cân đối                       |

Tổng Nợ 14.750.000 bằng Tổng Có 14.750.000 khi đủ cả hai cờ. Năm sau, mọi dòng trên được **cộng vào** số dư mới (luỹ kế) rồi ghi lại dưới phiếu mới.

#### Việc nền

Ghi trong cùng giao dịch và cùng việc với phiếu kết chuyển (mục 1.3 và 1.4). Số dòng lớn (mỗi tổ hợp tài khoản × chiều một dòng) nên ghi từng lô 10.000, vẫn trong một giao dịch.

#### Quyền

ERPNext: Accounts User, Accounts Manager, Auditor chỉ đọc. Không ai sửa tay. Đề xuất erp2: không có màn riêng, không API ghi; báo cáo đọc bằng quyền `accounting.reports.view`.

---

## 2. Chiều kế toán

Chiều kế toán là danh mục tuỳ chọn (ví dụ "Kênh bán", "Lô hàng") mà mỗi dòng sổ cái và mỗi dòng chứng từ được gắn một giá trị, để báo cáo cắt theo chiều đó. Cùng ý nghĩa với Bộ phận và Dự án
(hai chiều có sẵn). Bốn doctype: `accounting_dimension` (khai chiều), `accounting_dimension_detail` (mặc định và luật theo công ty), `accounting_dimension_filter` (cho phép hoặc hạn chế
giá trị theo tài khoản) và hai bảng con của bộ lọc. Cột chiều trên các bảng chứng từ và sổ không nằm trong JSON mà do mã tạo (mục 2.6).

### 2.1 `accounting_dimension` — Chiều kế toán (Accounting Dimension)

Màn hình nhập, GĐ2, không submit. ERPNext: `autoname = field:label`, theo dõi thay đổi, danh sách hiện `label`.

| fieldname            | Label ERPNext           | Nhãn tiếng Việt       | Kiểu  | Options                     | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                                                                                                            | GĐ  |
| -------------------- | ----------------------- | --------------------- | ----- | --------------------------- | -------- | -------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| `label`              | Dimension Name          | Tên chiều             | Data  |                             |          |          |                                       | duy nhất (`unique`); là tên bản ghi                                                                                                                                          | 2   |
| `fieldname`          | Fieldname               | Tên cột               | Data  |                             |          |          |                                       | ẩn; tự sinh từ nhãn: chữ thường, thay khoảng trắng bằng `_` (`accounting_dimension.py:50-56, 87-106`); không trùng tên cột có sẵn của doctype nào trong danh sách ở 2.6      | 2   |
| `document_type`      | Reference Document Type | Danh mục tham chiếu   | Link  | DocType                     | có       |          |                                       | chỉ đọc sau khi lưu (`read_only_depends_on`); chỉ chọn doctype thường, không phải bảng con, không phải singleton, không phải Dự án / Bộ phận / Công ty (`.js:6-22`); chỉ mục | 2   |
| `disabled`           | Disable                 | Tắt                   | Check |                             |          | `0`      |                                       | chỉ đọc, ẩn; đổi bằng nút Tắt/Bật (`accounting_dimension.py:238-255`: **chỉ** đặt `read_only` trên cột chiều của các doctype, không xoá cột, không chặn ghi sổ)              | 2   |
| `dimension_defaults` | Dimension Defaults      | Mặc định theo công ty | Table | Accounting Dimension Detail |          |          |                                       | một dòng cho mỗi công ty; tạo tự động một dòng cho mỗi công ty hiện có khi lưu lần đầu (`:108-114`)                                                                          | 2   |

#### Luật kiểm và tính tự động

- `validate` (`accounting_dimension.py:44-48`): `validate_doctype` (`:50-85`) và `validate_fieldname` (`:87-106`).
  - `document_type` không thuộc danh sách chặn (các doctype lõi của Frappe, `Accounting Dimension`, `Accounting Dimension Detail`, `Project`, `Cost Center`, `Company`); nếu doctype
    đích đã có một bản ghi chiều cùng `document_type` thì chặn; tên cột sinh ra không được trùng cột có sẵn (ví dụ chiều đặt tên "Account" sẽ trùng).
- `on_update` (`:116-122`): tạo cột chiều trong **mọi** doctype ở danh sách 2.6, **chạy nền** (`frappe.enqueue(start_dimension_creation, queue="long")`; hơn 5 phút thì người dùng thấy
  thông báo xong qua kênh thời gian thực). Cột là "custom field" `Link` tới `document_type`, `allow_on_submit` nếu doctype cho phép ghi lại sổ (`make_dimension_in_accounting_doctypes`, `:138-172`).
  Ngoại lệ ngân sách (`Budget`): cột nằm cùng chỗ nhưng bắt buộc theo chiều (`:175-204`); GĐ3.
- `on_trash` (`:124-128`): xoá các cột chiều đã tạo (custom field) khỏi mọi doctype. **Dữ liệu đã ghi vào cột bị mất.** Erp2 **không bắt chước**: không xoá chiều đã có dòng sổ (mục 2.6).
- `get_accounting_dimensions` (`:262-272`): trả danh sách chiều chưa tắt cho mọi chỗ dùng (báo cáo, đường ghi sổ, bộ lọc). `get_dimensions` (`:312-346`): trả (danh sách chiều, mặc định theo công ty) cho giao diện.
- `accounting_dimension_doctypes` ở `accounts_controller.py:584-613` kiểm: chiều có trường `company` thì giá trị chiều trên chứng từ phải cùng công ty; erp2 một công ty nên bỏ.

Giá trị chiều trên dòng sổ cái đi từ chứng từ xuống (`services/base_gl_composer.py:67-77`): dòng lấy giá trị ở **dòng hàng** nếu có, nếu không lấy ở **đầu chứng từ**. Dòng sổ công nợ lấy lại các giá trị này
(`utils.py:2128-2131`).

#### Bút toán sinh ra

Không trực tiếp. Chiều chỉ gắn nhãn cho dòng sổ cái; ngoại lệ là bút toán bù chiều ở 2.2.

#### Việc nền

Tạo cột chiều ở ERPNext là việc nền vì phải sửa 53 bảng. Ở erp2 **không có việc này lúc chạy** (mục 2.6): năm cột sinh sẵn trong migration, gán chiều vào khe chỉ là một dòng dữ liệu, tức thì.

#### Quyền

ERPNext: System Manager, Accounts Manager (đọc, ghi, tạo, xoá). Đề xuất erp2: `accounting.settings` (khai chiều là việc cấu hình hệ thống).

### 2.2 `accounting_dimension_detail` — Mặc định theo công ty (Accounting Dimension Detail)

Bảng con của `accounting_dimension.dimension_defaults`.

| fieldname                                       | Label ERPNext                                 | Nhãn tiếng Việt                     | Kiểu         | Options              | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on`                                | Chỉ đọc / tự tính                                                                         | GĐ  |
| ----------------------------------------------- | --------------------------------------------- | ----------------------------------- | ------------ | -------------------- | -------- | -------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | --- |
| `company`                                       | Company                                       | Công ty                             | Link         | Company              |          |          |                                                                      | một công ty: giá trị cố định, ẩn                                                          | 2   |
| `reference_document`                            | Reference Document                            | Danh mục tham chiếu                 | Link         | DocType              |          |          |                                                                      | chỉ đọc, ẩn; chép từ chiều cha                                                            | 2   |
| `default_dimension`                             | Default Dimension                             | Giá trị mặc định                    | Dynamic Link | `reference_document` |          |          |                                                                      | giá trị điền sẵn vào chứng từ mới của công ty                                             | 2   |
| `mandatory_for_bs`                              | Mandatory For Balance Sheet                   | Bắt buộc cho tài khoản bảng cân đối | Check        |                      |          | `0`      |                                                                      | ghi sổ vào tài khoản bảng cân đối mà thiếu giá trị chiều thì chặn (`gl_entry.py:189-217`) | 2   |
| `mandatory_for_pl`                              | Mandatory For Profit and Loss Account         | Bắt buộc cho tài khoản lãi lỗ       | Check        |                      |          | `0`      |                                                                      | như trên cho tài khoản lãi lỗ                                                             | 2   |
| `automatically_post_balancing_accounting_entry` | Automatically post balancing accounting entry | Tự ghi bút toán bù chiều            | Check        |                      |          | `0`      |                                                                      | bật thì đường ghi sổ thêm các dòng bù (`general_ledger.py:77-138`)                        | 2   |
| `offsetting_account`                            | Offsetting Account                            | Tài khoản bù                        | Link         | Account              |          |          | **bắt buộc khi** `automatically_post_balancing_accounting_entry` bật | chỉ chọn tài khoản chi tiết, công ty này, gốc Tài sản hoặc Nợ phải trả (`.js:25-36`)      | 2   |

#### Luật kiểm và tính tự động

- **Bắt buộc theo loại tài khoản** (`gl_entry.py:189-217`, `validate_dimensions_for_pl_and_bs`): với dòng sổ cái của tài khoản có `report_type` Balance Sheet và chiều có `mandatory_for_bs`, hoặc Profit and Loss và `mandatory_for_pl`,
  mà dòng thiếu giá trị chiều thì chặn "Accounting Dimension {chiều} is required for Balance Sheet / Profit and Loss account". Bỏ qua dòng của phiếu kết chuyển (`gl_entry.py:89`). Chạy ở bước kiểm từng dòng sổ.
- **Bút toán bù chiều** (`make_acc_dimensions_offsetting_entry`, `general_ledger.py:77-138`, gọi ở bước 2 sau `process_gl_map`, trước kiểm kỳ kế toán `:52-53`):
  1. với mỗi chiều có `automatically_post_balancing_accounting_entry` bật cho công ty, tính mỗi dòng sổ cái có giá trị chiều;
  2. mỗi dòng có chiều sinh một dòng bù: **Nợ ↔ Có hoán đổi**, tài khoản = `offsetting_account`, **cùng giá trị chiều** của dòng gốc, **không** có bên thứ ba và `against_voucher` (đặt rỗng);
  3. nếu một dòng mang nhiều giá trị chiều (ví dụ 2 chiều khác nhau cùng bật), số tiền bù **chia đều theo số chiều** của dòng đó;
  4. chỉ chạy khi chiều có **nhiều hơn một giá trị** trong chứng từ (một giá trị duy nhất thì bù lại bằng chính nó và bị bỏ qua).
     Mục đích: mỗi giá trị chiều tự cân Nợ = Có, nên báo cáo bảng cân đối theo chiều không lệch. Ví dụ ở mục "Bút toán sinh ra".

#### Bút toán sinh ra

Hoá đơn bán có chiều "Kênh": dòng 1 kênh A tiền hàng 600.000, dòng 2 kênh B tiền hàng 400.000; thuế 0. Công thức ghi sổ:

| Tài khoản     |        Nợ |      Có | Kênh | Ghi chú                 |
| ------------- | --------: | ------: | ---- | ----------------------- |
| 131 Phải thu  | 1.000.000 |         | A    | đầu chứng từ lấy kênh A |
| 511 Doanh thu |           | 600.000 | A    |                         |
| 511 Doanh thu |           | 400.000 | B    |                         |

Kênh A cộng Nợ 1.000.000, Có 600.000: lệch 400.000. Kênh B Có 400.000, lệch 400.000 ngược chiều. Bật bù chiều với tài khoản bù 138 Phải thu khác: thêm

| Tài khoản |      Nợ |        Có | Kênh |
| --------- | ------: | --------: | ---- |
| 138 (bù)  |         | 1.000.000 | A    |
| 138 (bù)  | 600.000 |           | A    |
| 138 (bù)  | 400.000 |           | B    |

Kênh A: Nợ 1.000.000 + 600.000 = 1.600.000, Có 600.000 + 1.000.000 = 1.600.000. Kênh B: Nợ 400.000, Có 400.000. Mỗi kênh tự cân; 138 cộng chung bằng 0.

#### Việc nền

Không.

#### Quyền

Như `accounting_dimension` (`accounting.settings`).

### 2.3 `accounting_dimension_filter` — Bộ lọc chiều kế toán (Accounting Dimension Filter)

Màn hình nhập, GĐ2, không submit. ERPNext: `autoname = format:{accounting_dimension}-{#####}`, theo dõi thay đổi. Không có trong [khai-bao.md](khai-bao.md): bổ sung ở đây. Cho phép hoặc
hạn chế **tập giá trị** của một chiều trên các tài khoản, và đánh dấu tài khoản nào bắt buộc nhập chiều.

| fieldname                     | Label ERPNext                         | Nhãn tiếng Việt      | Kiểu   | Options                                                                                       | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on`                                                                   | Chỉ đọc / tự tính                                                                                       | GĐ  |
| ----------------------------- | ------------------------------------- | -------------------- | ------ | --------------------------------------------------------------------------------------------- | -------- | -------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | --- |
| `accounting_dimension`        | Accounting Dimension                  | Chiều kế toán        | Select | **Cost Center, Project, và `document_type` của mọi chiều đã khai** (nạp bằng JS, `.js:24-37`) | có       |          |                                                                                                         | tên doctype của chiều; erp2: khoá chiều (Bộ phận, Dự án hoặc khe `dimension1..5`)                       | 2   |
| `allow_or_restrict`           | Allow Or Restrict Dimension           | Cho phép hay hạn chế | Select | `Allow` / `Restrict`                                                                          | có       |          | hiện khi `apply_restriction_on_values == 1`                                                             | `Allow`: chỉ giá trị trong danh sách dùng được; `Restrict`: giá trị trong danh sách **không** dùng được | 2   |
| `accounts`                    | Applicable On Account                 | Tài khoản áp dụng    | Table  | Applicable On Account                                                                         | có       |          |                                                                                                         | mỗi tài khoản chỉ có ở **một** bộ lọc cho cùng một chiều (`accounting_dimension_filter.py:38-69`)       | 2   |
| `dimensions`                  | Applicable Dimension                  | Giá trị áp dụng      | Table  | Allowed Dimension                                                                             |          |          | hiện khi có chiều và `apply_restriction_on_values`; **bắt buộc khi** `apply_restriction_on_values == 1` | danh sách giá trị cho phép hoặc hạn chế                                                                 | 2   |
| `disabled`                    | Disabled                              | Tắt                  | Check  |                                                                                               |          | `0`      |                                                                                                         | tắt thì bộ lọc không còn hiệu lực (`get_dimension_filter_map` bỏ qua, `:72-106`)                        | 2   |
| `company`                     | Company                               | Công ty              | Link   | Company                                                                                       | có       |          |                                                                                                         | một công ty: giá trị cố định, ẩn; lọc ô tài khoản theo công ty                                          | 2   |
| `apply_restriction_on_values` | Apply restriction on dimension values | Hạn chế theo giá trị | Check  |                                                                                               |          | `1`      |                                                                                                         | bỏ tích thì bộ lọc chỉ dùng để đánh dấu "bắt buộc", không có danh sách giá trị                          | 2   |
| `fieldname`                   | Fieldname                             | Tên cột              | Data   |                                                                                               |          |          |                                                                                                         | ẩn; tự điền = tên cột của chiều (`accounting_dimension_filter.py:38-45`); erp2: khoá khe                | 2   |

#### Luật kiểm và tính tự động

- `validate` (`accounting_dimension_filter.py:38-69`): điền `fieldname` từ chiều (Cost Center → `cost_center`, Project → `project`, còn lại theo tên cột của chiều); một tài khoản chỉ nằm trong **một** bộ lọc cho
  cùng chiều (kể cả bộ lọc khác công ty, trừ chính bộ lọc đang lưu và bộ lọc tắt): "Accounting Dimension Filter ... already applied on Account ...".
- **Hiệu lực** (`validate_allowed_dimensions`, `services/gl_validator.py:152-187`, gọi ở bước kiểm trong đường ghi sổ): với mỗi chiều có bộ lọc và mỗi dòng sổ cái của tài khoản có trong bộ lọc: (a) `is_mandatory` thì dòng phải có giá trị chiều;
  (b) `Allow` mà giá trị không thuộc danh sách thì chặn; (c) `Restrict` mà giá trị thuộc danh sách thì chặn. **Vẫn chạy khi ghi lại sổ** (`from_repost`). Bản đồ bộ lọc `get_dimension_filter_map` (`:72-106`)
  gom (tài khoản, tên cột) → (cho phép hay hạn chế, bắt buộc, danh sách giá trị) và được **nhớ trong bộ nhớ đệm của mỗi lần ghi sổ**.
- Ghi chú ở giao diện: "On checking Is Mandatory the accounting dimension will become mandatory against that specific account for all accounting transactions" (`.js:6-10`). Khác `mandatory_for_bs/pl` ở 2.2:
  đây là bắt buộc theo **từng tài khoản**, không theo loại báo cáo.

#### Bút toán sinh ra, việc nền

Không.

#### Quyền

ERPNext: System Manager, Accounts Manager, Accounts User (đọc, ghi, tạo, xoá). Đề xuất erp2: `accounting.settings`, không cho kế toán viên (bộ lọc quyết định cái gì ghi sổ được).

### 2.4 `applicable_on_account` — Tài khoản áp dụng (Applicable On Account)

Bảng con của `accounting_dimension_filter.accounts`. Không có trong đề nhưng là bảng con bắt buộc của bộ lọc.

| fieldname               | Label ERPNext | Nhãn tiếng Việt | Kiểu  | Options | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                      | GĐ  |
| ----------------------- | ------------- | --------------- | ----- | ------- | -------- | -------- | ------------------------------------- | ---------------------------------------------------------------------- | --- |
| `applicable_on_account` | Accounts      | Tài khoản       | Link  | Account | có       |          |                                       | lọc theo công ty của bộ lọc (`.js:18-24`)                              | 2   |
| `is_mandatory`          | Is Mandatory  | Bắt buộc        | Check |         |          | `0`      |                                       | tích thì mọi dòng sổ cái vào tài khoản này phải có giá trị chiều (2.3) | 2   |

### 2.5 `allowed_dimension` — Giá trị chiều áp dụng (Allowed Dimension)

Bảng con của `accounting_dimension_filter.dimensions`.

| fieldname              | Label ERPNext        | Nhãn tiếng Việt | Kiểu         | Options                | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                               | GĐ  |
| ---------------------- | -------------------- | --------------- | ------------ | ---------------------- | -------- | -------- | ------------------------------------- | ------------------------------------------------------------------------------- | --- |
| `accounting_dimension` | Accounting Dimension | Chiều kế toán   | Link         | DocType                |          |          |                                       | chỉ đọc; chép từ bộ lọc cha                                                     | 2   |
| `dimension_value`      | (không nhãn)         | Giá trị         | Dynamic Link | `accounting_dimension` |          |          |                                       | chỉ giá trị không phải nhóm, đúng công ty nếu danh mục có công ty (`.js:41-62`) | 2   |

### 2.6 ERPNext thêm cột chiều vào doctype nào và erp2 làm thế nào

**ERPNext.** Mỗi chiều là một custom field tạo lúc chạy, trong **53 doctype** của hook `accounting_dimension_doctypes` (`erpnext/hooks.py:621-676`). Hàm `create_accounting_dimensions_for_doctype(doctype)`
(`accounting_dimension.py:349-373`) tạo đủ các chiều đang có cho một doctype mới đăng ký (gọi khi cài app có doctype mới), `make_dimension_in_accounting_doctypes` (`:138-172`) tạo một chiều mới ở mọi doctype.
Danh sách (nhóm theo vai trò) và cách erp2 xử lý:

| Nhóm                  | Doctype ERPNext trong danh sách                                                                                                                                                                      | Bảng erp2 tương ứng (phải có `dimension1..5` và `project`)                                                                                                                                      |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sổ                    | GL Entry, Payment Ledger Entry, Account Closing Balance                                                                                                                                              | `glEntries`, `paymentLedgerEntries` (đã có từ GĐ1); `accountClosingBalances` (B10 tạo mới, có sẵn)                                                                                              |
| Hoá đơn và thuế       | Sales Invoice, Sales Invoice Item, Sales Taxes and Charges, Purchase Invoice, Purchase Invoice Item, Purchase Taxes and Charges                                                                      | `salesInvoices`, `salesInvoiceItems`, `salesInvoiceTaxes`, `purchaseInvoices`, `purchaseInvoiceItems`, `purchaseInvoiceTaxes`                                                                   |
| Thanh toán, bút toán  | Payment Entry, Payment Entry Deduction, Advance Taxes and Charges, Journal Entry Account, Payment Reconciliation, Payment Reconciliation Allocation, Payment Request, Journal Entry Template Account | `paymentEntries`, `paymentEntryDeductions`, `advanceTaxesAndCharges`, `journalEntryAccounts`; đối trừ ở GĐ1 không lưu bảng riêng (dùng bảng phân bổ); GĐ2 bảng yêu cầu thanh toán, mẫu bút toán |
| Công cụ khác          | Opening Invoice Creation Tool (+ Item), Subscription (+ Plan), Asset, Asset Repair, Asset Capitalization, Budget, Bank Clearance, v.v.                                                               | `openingInvoiceRuns` (+ bảng dòng); thuê bao GĐ2 (phần 2); các loại tài sản và ngân sách GĐ3                                                                                                    |
| Kho, đặt hàng, bán lẻ | Stock Entry, Delivery Note, Purchase Receipt, Sales Order, Purchase Order, Quotation, POS Invoice, Stock Ledger Entry, v.v.                                                                          | không làm ở kế toán (Kho và Bán hàng làm khi có phân hệ)                                                                                                                                        |

Danh sách đầy đủ tại `hooks.py:621-676` (53 mục). Doctype nào có "Item" và "Taxes and Charges" cũng có cột chiều ở dòng con; giá trị dòng con ưu tiên hơn đầu chứng từ (xem 2.1).

**Erp2 phải làm bằng migration** (không tạo cột lúc chạy: [database.md](../../../.agents/rules/database.md), "A migration is immutable history", AGENTS.md mục Database):

> **Đã đổi 2026-12-01 (chieu, G5):** năm khe cố định `dimension1..5` và `slot` không còn. Mỗi chiều có `fieldname` riêng (tên bỏ dấu, chữ thường) và cột cùng tên được THÊM vào 16 bảng lúc tạo chiều, GỠ lúc xoá, như ERPNext; migration `202612010400`. Các đoạn dưới nói về năm khe là lịch sử thiết kế; luật hiện hành ở `.agents/rules/accounting.md` (B11, mục 1) và `.agents/rules/database.md` (Runtime columns).

1. **Năm khe cố định.** Sổ cái và sổ công nợ đã có `dimension1` đến `dimension5` và `project` ([migration 202611281000](../../../database/main/migrations/202611281000_accounting_ledger.ts)).
   Một **bảng danh mục chiều** `accountingDimensions` (phụ lục B11) ghi mỗi chiều đang dùng với `slot` (1 đến 5), `label` (Tên chiều), `documentType` (danh mục tham chiếu: khoá danh mục đã khai ở [khai-bao.md](khai-bao.md)),
   `disabled`. Khai một chiều chỉ **gán một khe còn trống**; tối đa 5 chiều tuỳ chọn (cộng Bộ phận và Dự án). Không có ALTER TABLE lúc chạy.
2. **Thêm cột vào chứng từ bằng một migration mới** (B11): `dimension1..5` (cùng kiểu với cột sổ cái) và `project` trên mọi bảng chứng từ ở bảng trên. `down` bỏ đúng các cột đó. Migration `202611281100` có ghi "Not here: project (stage 2)":
   nay thêm.
3. **`project`** ở erp2 chưa có danh mục Dự án: chiều Dự án và Bộ phận có sẵn trong ERPNext là danh mục riêng. B11 phải thêm danh mục Dự án (một danh mục tối thiểu `projects` với mã, tên, trạng thái, ngày bắt đầu và kết thúc) hoặc ghi
   `project` là chuỗi nhập tự do; **quyết định ở "Chỗ chưa chắc" mục 4**.
4. **Chiều tuỳ chọn không thể tạo cột mới sau khi 5 khe đầy.** Muốn nhiều hơn năm, việc build sau cho phép một migration thêm khe (cột `dimension6`…), không tạo lúc chạy; ghi rõ ở "Chỗ chưa chắc".
5. **Gắn chiều vào đường ghi sổ**: dòng chứng từ (lấy giá trị dòng hàng, không có thì đầu chứng từ) → dòng sổ cái → dòng sổ công nợ (`paymentLedgerEntries`) → số dư đóng sổ (nhóm theo cả năm khe, B10). Mọi báo cáo thêm bộ lọc theo chiều ở mục 11.
6. **Tắt chiều** chỉ làm cột chỉ đọc trên các màn nhập, không xoá cột và không xoá dữ liệu (như `toggle_disabling`). **Xoá chiều** erp2 chỉ cho khi chưa có dòng sổ cái dùng khe đó; ERPNext xoá cột và mất dữ liệu (`on_trash`).
7. **`accounts_settings.enable_accounting_dimensions`** (đã nêu ở khai-bao.md): bật thì màn nhập hiện cột chiều; **không** là điều kiện cho đường ghi sổ.
8. **Ngược với ERPNext:** ERPNext cho sửa chiều của chứng từ đã duyệt (`allow_on_submit`, `accounts_settings.py:213-281`) và tự đẩy việc ghi lại sổ (`accounts_controller.py:1577-1602`). Erp2 cho sửa chiều của chứng từ đã
   duyệt **qua màn Ghi lại sổ** (mục 5), cùng cơ chế với ERPNext.

---

## 3. Phân bổ trung tâm chi phí (Cost Center Allocation)

Chia một dòng sổ cái ghi vào **bộ phận chính** thành nhiều dòng theo tỷ lệ cho **các bộ phận con**, ở lúc ghi sổ, theo bản phân bổ hiệu lực tại ngày hạch toán.

### 3.1 `cost_center_allocation` — Phân bổ bộ phận (Cost Center Allocation)

Màn hình nhập, GĐ2, **submit được** (duyệt rồi mới có hiệu lực). ERPNext: `autoname = CC-ALLOC-.#####`, không theo dõi thay đổi. Các trường đã có ở [khai-bao.md](khai-bao.md) (4 GĐ2 và 1 Không làm): đã kiểm lại.

| fieldname                | Label ERPNext                      | Nhãn tiếng Việt  | Kiểu  | Options                           | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                           | GĐ        |
| ------------------------ | ---------------------------------- | ---------------- | ----- | --------------------------------- | -------- | -------- | ------------------------------------- | ------------------------------------------------------------------------------------------- | --------- |
| `main_cost_center`       | Main Cost Center                   | Bộ phận chính    | Link  | Cost Center                       | có       |          |                                       | bộ phận bị chia; không phải bộ phận nhóm, không là bộ phận con của chính nó (`.py:187-224`) | 2         |
| `valid_from`             | Valid From                         | Hiệu lực từ ngày | Date  |                                   | có       | `Today`  |                                       | phải sau ngày dòng sổ cái cuối của bộ phận chính (`.py:89-107`)                             | 2         |
| `company`                | Company                            | Công ty          | Link  | Company                           | có       |          |                                       | tự điền từ bộ phận chính (`fetch_from`); một công ty: giá trị cố định, ẩn                   | 2         |
| `allocation_percentages` | Cost Center Allocation Percentages | Tỷ lệ phân bổ    | Table | Cost Center Allocation Percentage | có       |          |                                       | tổng tỷ lệ đúng 100                                                                         | 2         |
| `amended_from`           | Amended From                       | Sửa từ           | Link  | Cost Center Allocation            |          |          |                                       | chỉ đọc; Không làm: trường nội bộ Frappe cho chứng từ sửa                                   | Không làm |

#### Luật kiểm và tính tự động

`validate` (`cost_center_allocation.py:60-69`), theo thứ tự:

1. `validate_total_allocation_percentage` (`:71-87`): tổng `percentage` bằng 100 (so làm tròn tới độ chính xác cài đặt, bỏ qua sai số dấu phẩy động).
2. `validate_from_date_based_on_existing_gle` (`:89-107`): đã có dòng sổ cái chưa huỷ của bộ phận chính ở ngày `>= valid_from` thì chặn: "Cannot create a Cost Center Allocation valid from {ngày}; existing GL Entries ...".
3. `validate_backdated_allocation` (`:129-158`): `valid_from` lùi về trước một bản phân bổ cùng bộ phận đã tồn tại thì **cảnh báo** (không chặn) vì sẽ làm bản cũ hết hiệu lực sớm hơn.
4. `validate_main_cost_center` (`:187-208`): bộ phận chính không được là bộ phận con trong một bản phân bổ khác đã duyệt, và ngược lại (không lồng nhau).
5. `validate_child_cost_centers` (`:210-224`): bộ phận con không trùng bộ phận chính, không trùng nhau trong cùng bản, không chính nó là bộ phận chính của bản khác.
6. `check_duplicate_cost_center` (`:109-127`, trong `validate_cost_centers`, `:160-185`): trùng (bộ phận chính, `valid_from`) với bản đã duyệt khác thì chặn.
7. Bộ phận không phải nhóm và cùng công ty (`:160-185`).

Duyệt không sinh dòng sổ cái. Huỷ bản phân bổ không có kiểm riêng: bản huỷ mất hiệu lực với các dòng ghi sổ **sau đó**, dòng đã chia giữ nguyên (cần xác nhận ở "Chỗ chưa chắc").

**Chỗ đường ghi sổ chia dòng** (`general_ledger.py:156-191`, `203-226`, `229-254`), bước 4 của đường ghi sổ chung (sau bù chiều, trước kiểm kỳ; guard `distributeByCostCenterAllocation` của erp2):

- Bản phân bổ áp là bản **đã duyệt, cùng bộ phận chính, `valid_from <= ngày hạch toán`** mới nhất (sắp `valid_from desc`, rồi `creation desc`) (`:229-254`). Nhớ trong bộ đệm một lần ghi sổ.
- Với mỗi dòng sổ cái có `cost_center` = bộ phận chính: nhân bản dòng cho từng bộ phận con, `debit` và `credit` = số gốc × tỷ lệ (và cả `debit_in_account_currency`, `credit_in_account_currency`), **làm tròn luỹ kế**
  (`:203-226`): dòng thứ k nhận `làm tròn(tổng tỷ lệ đến k × số) − tổng đã chia cho k−1 dòng`; nhờ đó tổng các phần **đúng bằng** số gốc, phần lệch dồn vào dòng cuối. Các thông tin còn lại giữ nguyên.
- Dòng làm tròn (tài khoản chênh làm tròn `round_off_account`) và dòng phiếu kết chuyển **không** bị chia (`:145`: bỏ qua chia cho Period Closing Voucher; dòng làm tròn đi vào bộ phận con **đầu tiên**, `:156-191`).
- **Kiểm ngân sách chạy trên bộ phận chính trước khi chia** (`:46`, `:156-191`), không phải trên từng bộ phận con; erp2 GĐ3 làm theo thứ tự đó.
- Dòng sổ công nợ (`paymentLedgerEntries`) **không** chia: chỉ cần chia dòng sổ cái. Bộ phận trên dòng công nợ ở lại bộ phận chính.

#### Bút toán sinh ra

Hoá đơn chi phí văn phòng 1.000 đồng vào 642 ở bộ phận chính `VP`; bản phân bổ `VP` → `A` 33,33%, `B` 33,33%, `C` 33,34%. Phiếu Nợ 642 (bộ phận `VP`) 1.000 sinh ba dòng:

| Tài khoản | Bộ phận |    Nợ | Tính                                                     |
| --------- | ------- | ----: | -------------------------------------------------------- |
| 642       | A       |   333 | làm tròn(33,33% × 1.000 = 333,3) = 333                   |
| 642       | B       |   334 | làm tròn(66,66% × 1.000 = 666,6) − 333 = 667 − 333 = 334 |
| 642       | C       |   333 | 1.000 − 667 = 333                                        |
| **Cộng**  |         | 1.000 |                                                          |

Ba dòng cộng đúng 1.000; không có dòng nào ở bộ phận `VP`. Dòng Có bên đối ứng (331 chẳng hạn) không có bộ phận nên không bị chia.

#### Việc nền

Không.

#### Quyền

ERPNext: System Manager, Accounts Manager, Accounts User đều đủ quyền kể cả duyệt, huỷ, sửa đổi. Đề xuất erp2: `doc.costCenterAllocation` (tạo, duyệt, huỷ) cấp cho vai trò quản lý kế toán; kế toán viên chỉ đọc (phân bổ đổi báo cáo chi phí của cả công ty).

### 3.2 `cost_center_allocation_percentage` — Tỷ lệ phân bổ (Cost Center Allocation Percentage)

Bảng con của `cost_center_allocation.allocation_percentages`.

| fieldname     | Label ERPNext  | Nhãn tiếng Việt | Kiểu    | Options     | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                            | GĐ  |
| ------------- | -------------- | --------------- | ------- | ----------- | -------- | -------- | ------------------------------------- | ------------------------------------------------------------ | --- |
| `cost_center` | Cost Center    | Bộ phận con     | Link    | Cost Center | có       |          |                                       | không phải nhóm; không trùng bộ phận chính; không trùng nhau | 2   |
| `percentage`  | Percentage (%) | Tỷ lệ (%)       | Percent |             | có       |          |                                       | độ chính xác theo cài đặt; tổng các dòng đúng 100            | 2   |

---

## 4. Nhóm thuế và luật chọn thuế

Hai doctype đã có ở [khai-bao.md](khai-bao.md) với nhãn GĐ2 (Tax Category 2 trường; Tax Rule 25 trường, 14 GĐ2 và 11 Không làm). Đã đối chiếu lại với JSON: đủ, giai đoạn không đổi. Mục này viết lại bảng cho trọn và thêm
luật chọn mẫu thuế, chỗ nó được áp vào hoá đơn.

### 4.1 `tax_category` — Nhóm thuế (Tax Category)

Màn hình nhập, GĐ2, không submit. ERPNext: `autoname = field:title`, theo dõi thay đổi. Dùng để phân loại đối tượng (khách, nhà cung cấp, địa chỉ) và hoá đơn cho luật chọn thuế.

| fieldname  | Label ERPNext | Nhãn tiếng Việt | Kiểu  | Options | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                               | GĐ  |
| ---------- | ------------- | --------------- | ----- | ------- | -------- | -------- | ------------------------------------- | --------------------------------------------------------------- | --- |
| `title`    | Title         | Tên nhóm thuế   | Data  |         | có       |          |                                       | duy nhất; là tên bản ghi                                        | 2   |
| `disabled` | Disabled      | Tắt             | Check |         |          | `0`      |                                       | tắt thì không chọn được ở khách, nhà cung cấp, địa chỉ, hoá đơn | 2   |

Nhóm thuế gắn ở: khách và nhà cung cấp (trường `tax_category`), địa chỉ (`tax_category`), hoá đơn bán và mua (đã ghi GĐ2 ở [hoa-don.md](hoa-don.md)), luật thuế (4.2). Không có luật tính tự động riêng.
Quyền: ERPNext System Manager, Accounts Manager rwcd, Accounts User đọc, nhiều vai trò bán, mua, kho chỉ chọn. Đề xuất erp2: `accounting.settings`; mọi người dùng nhập hoá đơn chọn được.

### 4.2 `tax_rule` — Luật thuế (Tax Rule)

Màn hình nhập, GĐ2, không submit, không theo dõi thay đổi. ERPNext: `autoname = ACC-TAX-RULE-.YYYY.-.#####`. Mỗi luật nói: với tổ hợp điều kiện (khách hay nhà cung cấp, nhóm, nhóm thuế, ngày, công ty…) thì dùng **mẫu thuế** nào.

| fieldname               | Label ERPNext         | Nhãn tiếng Việt         | Kiểu   | Options                             | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                                                                                 | GĐ        |
| ----------------------- | --------------------- | ----------------------- | ------ | ----------------------------------- | -------- | -------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `tax_type`              | Tax Type              | Loại thuế               | Select | `Sales` / `Purchase`                |          | `Sales`  |                                       | quyết định cặp trường mẫu thuế, đối tượng, nhóm đối tượng bên dưới                                                                                | 2         |
| `use_for_shopping_cart` | Use for Shopping Cart | Dùng cho giỏ hàng       | Check  |                                     |          | `1`      |                                       | Không làm: chỉ cho giỏ hàng thương mại điện tử, erp2 không có                                                                                     | Không làm |
| `sales_tax_template`    | Sales Tax Template    | Mẫu thuế bán            | Link   | Sales Taxes and Charges Template    |          |          | hiện khi `tax_type == Sales`          | kết quả của luật khi bán                                                                                                                          | 2         |
| `purchase_tax_template` | Purchase Tax Template | Mẫu thuế mua            | Link   | Purchase Taxes and Charges Template |          |          | hiện khi `tax_type == Purchase`       | kết quả của luật khi mua                                                                                                                          | 2         |
| `customer`              | Customer              | Khách hàng              | Link   | Customer                            |          |          | hiện khi bán                          | điều kiện                                                                                                                                         | 2         |
| `supplier`              | Supplier              | Nhà cung cấp            | Link   | Supplier                            |          |          | hiện khi mua                          | điều kiện                                                                                                                                         | 2         |
| `item`                  | Item                  | Mặt hàng                | Link   | Item                                |          |          |                                       | điều kiện; **đường tự chọn thuế của ERPNext không truyền mặt hàng** (`party.py:842-888`), nên trường này không có tác dụng ở mục 4.3; vẫn tạo cột | 2         |
| `billing_city`          | Billing City          | Thành phố thanh toán    | Data   |                                     |          |          |                                       | Không làm: tách theo địa chỉ thanh toán, VN dùng nhóm thuế gắn địa chỉ; đã có nhóm thuế                                                           | Không làm |
| `billing_county`        | Billing County        | Quận huyện thanh toán   | Data   |                                     |          |          |                                       | Không làm, như trên                                                                                                                               | Không làm |
| `billing_state`         | Billing State         | Tỉnh thanh toán         | Data   |                                     |          |          |                                       | Không làm, như trên                                                                                                                               | Không làm |
| `billing_zipcode`       | Billing Zipcode       | Mã bưu chính thanh toán | Data   |                                     |          |          |                                       | Không làm, như trên                                                                                                                               | Không làm |
| `billing_country`       | Billing Country       | Quốc gia thanh toán     | Link   | Country                             |          |          |                                       | Không làm, như trên                                                                                                                               | Không làm |
| `tax_category`          | Tax Category          | Nhóm thuế               | Link   | Tax Category                        |          |          |                                       | điều kiện; lấy từ khách, nhà cung cấp hoặc địa chỉ (4.3)                                                                                          | 2         |
| `customer_group`        | Customer Group        | Nhóm khách hàng         | Link   | Customer Group                      |          |          | hiện khi bán                          | tự điền từ khách (`fetch_from customer.customer_group`)                                                                                           | 2         |
| `supplier_group`        | Supplier Group        | Nhóm nhà cung cấp       | Link   | Supplier Group                      |          |          | hiện khi mua                          | tự điền từ nhà cung cấp                                                                                                                           | 2         |
| `item_group`            | Item Group            | Nhóm mặt hàng           | Link   | Item Group                          |          |          |                                       | điều kiện; cũng không được truyền ở 4.3, như `item`                                                                                               | 2         |
| `shipping_city`         | Shipping City         | Thành phố giao hàng     | Data   |                                     |          |          |                                       | Không làm, như địa chỉ thanh toán                                                                                                                 | Không làm |
| `shipping_county`       | Shipping County       | Quận huyện giao hàng    | Data   |                                     |          |          |                                       | Không làm                                                                                                                                         | Không làm |
| `shipping_state`        | Shipping State        | Tỉnh giao hàng          | Data   |                                     |          |          |                                       | Không làm                                                                                                                                         | Không làm |
| `shipping_zipcode`      | Shipping Zipcode      | Mã bưu chính giao hàng  | Data   |                                     |          |          |                                       | Không làm                                                                                                                                         | Không làm |
| `shipping_country`      | Shipping Country      | Quốc gia giao hàng      | Link   | Country                             |          |          |                                       | Không làm                                                                                                                                         | Không làm |
| `from_date`             | From Date             | Từ ngày                 | Date   |                                     |          |          |                                       | luật chỉ áp khi ngày chứng từ trong khoảng                                                                                                        | 2         |
| `to_date`               | To Date               | Đến ngày                | Date   |                                     |          |          |                                       | như trên; không nhỏ hơn Từ ngày                                                                                                                   | 2         |
| `priority`              | Priority              | Ưu tiên                 | Int    |                                     |          | `1`      |                                       | số lớn thắng khi cùng số điều kiện khớp                                                                                                           | 2         |
| `company`               | Company               | Công ty                 | Link   | Company                             |          |          |                                       | một công ty: giá trị cố định, ẩn                                                                                                                  | 2         |

#### Luật kiểm và tính tự động

- `validate` (`doctype/tax_rule/tax_rule.py:69-87`): ba bước. (1) `validate_tax_template` (`:73-87`): loại Bán thì xoá mẫu mua, nhà cung cấp, nhóm nhà cung cấp, và nếu đã chọn khách thì xoá nhóm khách (khách thắng nhóm); loại Mua thì ngược lại; phải còn một mẫu thuế: "Tax Template is mandatory". (2) `from_date` không lớn hơn `to_date`. (3) `validate_filters` (`:89-141`): tìm luật khác có **cùng mọi điều kiện** (loại thuế, khách, nhóm khách, nhà cung cấp, nhóm nhà cung cấp, mặt hàng, nhóm mặt hàng, địa chỉ thanh toán và giao hàng, nhóm thuế, công ty; giá trị trống tính như nhau) và **khoảng ngày chồng nhau** (nếu chỉ có một đầu thì so với đầu còn lại của luật kia); hễ luật tìm thấy có **cùng ưu tiên** thì chặn "Tax Rule Conflicts with {luật}".
  Hai luật cùng điều kiện, chồng ngày nhưng **khác ưu tiên** thì cho phép.
- `get_party_details` (`:144-165`) và `get_tax_rule_party_details` (`:168-204`): từ khách hoặc nhà cung cấp lấy nhóm khách hoặc nhóm nhà cung cấp, nhóm thuế, địa chỉ đầu tiên theo thứ tự; địa chỉ không dùng ở VN nên erp2 chỉ lấy nhóm thuế.

### 4.3 Luật chọn mẫu thuế, `get_tax_template` (`tax_rule.py:207-275`)

Hàm nhận bộ điều kiện `args` {tax_type, company, customer hoặc supplier, customer_group hoặc supplier_group, tax_category, billing__, shipping__, ... } và ngày chứng từ; trả mẫu thuế hay rỗng.

1. Lọc: với **mỗi khoá có trong `args`**, giữ luật có giá trị khoá trùng **hoặc bỏ trống**; khoá không có trong `args` thì không lọc. 2. Ngày: giữ luật `from_date` bỏ trống hoặc `<=` ngày chứng từ, và `to_date` bỏ trống hoặc `>=` ngày chứng từ.
2. Đếm `no_of_keys_matched` = số khoá của `args` mà luật **điền** (điền đúng giá trị).
3. Sắp theo `no_of_keys_matched` giảm dần, rồi `priority` giảm dần; lấy luật đầu.
4. Mẫu thuế đã tắt (`disabled` ở `Sales/Purchase Taxes and Charges Template`) thì trả **rỗng** (không rơi sang luật thứ hai).

Luật càng cụ thể (khớp nhiều khoá) càng thắng; cùng độ cụ thể thì `priority` lớn thắng. Luật bỏ trống khoá nào thì áp cho mọi giá trị khoá đó.

**Chỗ áp vào hoá đơn.** `set_taxes` (`party.py:842-888`) gọi `get_tax_template` với {party, company, tax_category (của hoá đơn, nếu không thì của khách / nhà cung cấp / địa chỉ — `get_address_tax_category`, `:824-838`),
nhóm khách hoặc nhóm nhà cung cấp, địa chỉ, loại thuế}. Nó **không truyền mặt hàng, nhóm mặt hàng**. Gọi ở:

- `get_party_details` (`party.py:165-178`): khi chọn khách hoặc nhà cung cấp trên hoá đơn, nếu hoá đơn chưa có mẫu thuế (`taxes_and_charges`) thì đặt mẫu theo luật; bắt đầu từ `default` của khách nếu luật không ra gì (`:165-178`).
- JS: đổi khách, nhóm thuế, ngày hoá đơn hay công ty trên hoá đơn đều gọi lại (`party.js:227-300`) và `services/taxes.py:49-76` (dịch vụ máy chủ của hoá đơn).
- Hoá đơn bán và mua ở erp2: B12 thêm cột `taxCategory` vào `salesInvoices` và `purchaseInvoices` (`hoa-don.md` đã ghi); đổi nhóm thuế đẩy mẫu thuế mới vào bảng thuế **chỉ khi người dùng chưa sửa** bảng thuế.

Ví dụ: luật A (`Sales`, nhóm thuế "Xuất khẩu", mẫu "VAT 0%", ưu tiên 1); luật B (`Sales`, khách C1, mẫu "VAT 8%", ưu tiên 1); luật C (`Sales`, nhóm khách "Doanh nghiệp", mẫu "VAT 10%", ưu tiên 5).
Hoá đơn khách C1 thuộc nhóm "Doanh nghiệp", nhóm thuế "Xuất khẩu": A khớp 1 khoá (nhóm thuế), B khớp 1 (khách), C khớp 1 (nhóm khách): cả ba bằng 1 khoá; thắng bởi ưu tiên: C (5). Muốn A thắng cần đặt A ưu tiên cao hơn.
Nếu A điền thêm `customer_group = Doanh nghiệp` thì khớp 2 khoá, thắng cả B và C bất kể ưu tiên.

#### Bút toán sinh ra, việc nền

Không. Luật chỉ chọn mẫu thuế; bút toán thuế sinh theo hoá đơn như [hoa-don.md](hoa-don.md).

#### Quyền

ERPNext: chỉ Accounts Manager (đọc, ghi, tạo, xoá). Đề xuất erp2: `accounting.settings`.

---

## 5. Ghi lại sổ (Repost)

Hai loại ghi lại. **Ghi lại sổ cái** xoá rồi sinh lại dòng sổ cái và sổ công nợ của một số chứng từ đã duyệt (dùng khi sửa chiều, tài khoản lỗi, sau khi đổi cấu hình). **Ghi lại sổ công nợ** chỉ sinh lại sổ công nợ.

### 5.1 `repost_accounting_ledger` — Ghi lại sổ cái (Repost Accounting Ledger)

Màn hình nhập, GĐ2, **submit được**. ERPNext: `autoname` mặc định, theo dõi thay đổi.

| fieldname                  | Label ERPNext                   | Nhãn tiếng Việt        | Kiểu   | Options                                                                              | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                                        | GĐ        |
| -------------------------- | ------------------------------- | ---------------------- | ------ | ------------------------------------------------------------------------------------ | -------- | -------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------- | --------- |
| `company`                  | Company                         | Công ty                | Link   | Company                                                                              |          |          |                                       | một công ty: giá trị cố định, ẩn                                                                         | 2         |
| `amended_from`             | Amended From                    | Sửa từ                 | Link   | Repost Accounting Ledger                                                             |          |          |                                       | chỉ đọc; Không làm: trường nội bộ Frappe cho chứng từ sửa                                                | Không làm |
| `vouchers`                 | Vouchers                        | Chứng từ cần ghi lại   | Table  | Repost Accounting Ledger Items                                                       |          |          |                                       | tối đa **50** dòng (`.py:20`, `:48-61`)                                                                  | 2         |
| `delete_cancelled_entries` | Delete Cancelled Ledger Entries | Xoá các dòng sổ đã huỷ | Check  |                                                                                      |          | `0`      |                                       | xoá hẳn dòng sổ cái và sổ công nợ **đã huỷ** của chứng từ (`utils.py:1754-1774`); xem 8.4 về sổ bất biến | 2         |
| `error_log`                | Error Log                       | Nhật ký lỗi            | Code   |                                                                                      |          |          |                                       | chỉ đọc, không chép; gộp lỗi từng chứng từ                                                               | 2         |
| `status`                   | Status                          | Trạng thái             | Select | (trống) / Queued / In Progress / Partially Reposted / Completed / Failed / Cancelled |          |          | hiện khi `docstatus >= 1`             | chỉ đọc, không chép; `_derive_status` (`.py:357-366`)                                                    | 2         |
| `scheduled_job`            | Scheduled Job                   | Việc đã xếp            | Link   | RQ Job                                                                               |          |          |                                       | chỉ đọc, ẩn; Không làm: liên kết tới hàng đợi RQ của Frappe, erp2 dẫn xuất mã việc từ `id` chứng từ      | Không làm |

#### Luật kiểm và tính tự động

- `validate` (`repost_accounting_ledger.py:48-61`): tối đa 50 chứng từ; **chặn khi năm tài chính đã đóng**: nếu phiếu kết chuyển đã duyệt mới nhất có `period_end_date >= ngày hạch toán` của một chứng từ thì chặn
  (`validate_closing_voucher`, `:63-88`: "Cannot repost ... Period Closing Voucher exists"). Cũng kiểm loại chứng từ nằm trong cài đặt `repost_allowed_types` (`:443-457`, 5.3), và kiểm chứng từ chưa huỷ (`:495-510`).
- `get_vouchers_based_on_filters` / thêm chứng từ (`:90-133`): màn hình chọn theo loại và khoảng ngày; `generate_preview` (`:154-171`) xem trước **dòng sổ cái sẽ sinh ra** (chạy `get_gl_map` không ghi).
- `on_submit` / `start` (`:200-239`): đặt `Queued`, xếp việc nền; mã việc dẫn xuất từ tên chứng từ nên bấm hai lần không chạy hai lần; chưa đủ điều kiện kiểm hoãn (`deferred check`, `:470-492`) thì chặn (cảnh báo nếu chứng từ có phân bổ doanh thu hoãn).
- **Việc nền `repost`** (`:287-354`): `status = In Progress`; khoá các chứng từ (`for_update`); với **mỗi chứng từ một savepoint**:
  1. `_repost_vouchers` (`:389-441`): nếu `delete_cancelled_entries`, xoá dòng sổ cái và sổ công nợ đã huỷ của chứng từ; **huỷ ghi** dòng cũ (xoá các dòng chưa huỷ của chứng từ) bằng `delete_gl_entries`-tương đương; rồi gọi `make_gl_entries` sinh lại **từ dữ liệu hiện tại của chứng từ** (kể cả chiều đã sửa, tài khoản đã đổi);
     `validate_allowed_dimensions` **vẫn chạy** (`from_repost`);
  2. đặt dòng `Reposted`; chứng từ bị bỏ qua (đã huỷ, loại không cho phép) đặt `Skipped`; lỗi thì lui savepoint, ghi `Failed` và `traceback`;
  3. cuối: `_derive_status`: tất cả `Reposted` → `Completed`; có `Failed` và có `Reposted` → `Partially Reposted`; tất cả `Failed` → `Failed`.
- `on_cancel`: đặt `Cancelled`, huỷ việc đang chờ.

#### Bút toán sinh ra

Hoá đơn bán HĐ-0001 đã duyệt ngày 03/11 có dòng 511 Có 1.000.000 **chưa** có kênh bán. Kế toán sửa chiều kênh ở dòng hàng thành "Online" (hoá đơn cho sửa chiều sau duyệt). Phiếu ghi lại sổ chọn HĐ-0001:

| Trước | Tài khoản |        Nợ |        Có | Kênh |
| ----- | --------- | --------: | --------: | ---- |
| cũ    | 131       | 1.000.000 |           |      |
| cũ    | 511       |           | 1.000.000 |      |

Phiếu xoá hai dòng cũ (bằng ghi), rồi sinh lại:

| Sau | Tài khoản |        Nợ |        Có | Kênh   |
| --- | --------- | --------: | --------: | ------ |
| mới | 131       | 1.000.000 |           | Online |
| mới | 511       |           | 1.000.000 | Online |

Sổ công nợ sinh lại cùng chiều. Số tiền không đổi nên không đổi báo cáo theo tài khoản; chỉ báo cáo theo kênh đổi.

#### Việc nền

**Phải chạy qua việc nền của erp2** (`@nocobase/jobs`, [architecture.md mục 6](../../../.agents/rules/architecture.md)): mỗi chứng từ một việc, mã việc `<id phiếu>:<loại>:<số>`, **idempotent** (ghi lại hai lần cho cùng kết quả). Mỗi chứng từ xoá sổ cũ và ghi sổ mới trong **một** giao dịch;
một chứng từ lỗi không kéo cả phiếu. Tiến độ phát qua kênh thời gian thực. Không `setInterval`.

#### Quyền

ERPNext: **chỉ System Manager** (đủ quyền kể cả duyệt, huỷ). Đề xuất erp2: `accounting.repost` riêng, cấp cho quản trị hệ thống và kế toán trưởng (ghi lại sổ đổi số liệu kỳ trước).

### 5.2 `repost_accounting_ledger_items` — Chứng từ ghi lại (Repost Accounting Ledger Items)

Bảng con của `repost_accounting_ledger.vouchers`.

| fieldname      | Label ERPNext | Nhãn tiếng Việt | Kiểu         | Options                               | Bắt buộc | Mặc định  | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                             | GĐ  |
| -------------- | ------------- | --------------- | ------------ | ------------------------------------- | -------- | --------- | ------------------------------------- | --------------------------------------------- | --- |
| `voucher_type` | Voucher Type  | Loại chứng từ   | Link         | DocType                               | có       |           |                                       | chỉ loại trong cài đặt cho phép ghi lại (5.3) | 2   |
| `voucher_no`   | Voucher No    | Số chứng từ     | Dynamic Link | `voucher_type`                        | có       |           |                                       | chứng từ đã duyệt                             | 2   |
| `status`       | Status        | Trạng thái      | Select       | Pending / Reposted / Skipped / Failed |          | `Pending` |                                       | chỉ đọc, không chép; do việc nền đặt          | 2   |
| `traceback`    | Traceback     | Chi tiết lỗi    | Code         |                                       |          |           |                                       | chỉ đọc, không chép                           | 2   |

### 5.3 `repost_allowed_types` — Loại chứng từ cho ghi lại (Repost Allowed Types)

Bảng con của cài đặt kế toán (`accounts_settings.repost_allowed_types`). Đã có ở [khai-bao.md](khai-bao.md).

| fieldname       | Label ERPNext | Nhãn tiếng Việt | Kiểu | Options | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                                                                                                                                                                    | GĐ  |
| --------------- | ------------- | --------------- | ---- | ------- | -------- | -------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --- |
| `document_type` | Doctype       | Loại chứng từ   | Link | DocType |          |          |                                       | các loại cho ghi lại; hook mặc định `Sales Invoice, Purchase Invoice, Journal Entry, Payment Entry, Purchase Receipt` (`hooks.py`); giao diện cũng đặt `allow_on_submit` cho cột chiều của loại này (`accounts_settings.py:213-281`) | 2   |

Erp2: mặc định gồm hoá đơn bán, hoá đơn mua, phiếu kế toán, phiếu thanh toán (bốn loại GĐ1; không có Purchase Receipt vì Kho chưa làm). Danh sách nằm ở `accountSettings` dạng chuỗi (một dòng cho mỗi loại), không là bảng riêng.

### 5.4 `repost_payment_ledger` — Ghi lại sổ công nợ (Repost Payment Ledger)

Màn hình nhập, GĐ2, **submit được**. Dựng lại **chỉ sổ công nợ** (`paymentLedgerEntries`) cho mọi chứng từ từ một ngày; không chạm sổ cái.

| fieldname          | Label ERPNext     | Nhãn tiếng Việt        | Kiểu      | Options                               | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                                                                      | GĐ        |
| ------------------ | ----------------- | ---------------------- | --------- | ------------------------------------- | -------- | -------- | ------------------------------------- | -------------------------------------------------------------------------------------- | --------- |
| `posting_date`     | Posting Date      | Từ ngày hạch toán      | Date      |                                       | có       | `Today`  |                                       | lấy mọi chứng từ đã duyệt có ngày hạch toán `>=` ngày này (`.py:93-111`)               | 2         |
| `voucher_type`     | Voucher Type      | Loại chứng từ          | Link      | DocType                               |          |          |                                       | chỉ một trong Sales Invoice, Purchase Invoice, Payment Entry, Journal Entry (`.py:13`) | 2         |
| `amended_from`     | Amended From      | Sửa từ                 | Link      | Repost Payment Ledger                 |          |          |                                       | chỉ đọc; Không làm: trường nội bộ Frappe cho chứng từ sửa                              | Không làm |
| `company`          | Company           | Công ty                | Link      | Company                               | có       |          |                                       | một công ty: giá trị cố định, ẩn                                                       | 2         |
| `repost_vouchers`  | Selected Vouchers | Chứng từ chọn          | Table     | Repost Payment Ledger Items           |          |          |                                       | nạp từ ngày và loại, hoặc nhập tay khi `add_manually`                                  | 2         |
| `repost_status`    | Repost Status     | Trạng thái             | Select    | (trống) / Queued / Failed / Completed |          |          |                                       | chỉ đọc                                                                                | 2         |
| `add_manually`     | Add Manually      | Chọn chứng từ bằng tay | Check     |                                       |          | `0`      |                                       | bỏ lấy theo ngày, nhập từng chứng từ                                                   | 2         |
| `repost_error_log` | Repost Error Log  | Nhật ký lỗi            | Long Text |                                       |          |          | hiện khi có nhật ký                   | ghi lỗi của lần chạy                                                                   | 2         |

#### Luật kiểm và tính tự động

- `validate`: loại chứng từ và danh sách hợp lệ; `get_vouchers` (`repost_payment_ledger.py:93-111`) lấy mọi chứng từ đã duyệt từ ngày chọn, theo loại.
- `on_submit` (`:117-119`) xếp việc nền `execute_repost_payment_ledger` (`:122-135`): `repost_status = Queued` rồi chạy `start_payment_ledger_repost` (`:24-53`): với **từng** chứng từ, `delete_payment_ledger_entries` rồi `create_payment_ledger_entry` từ dữ liệu
  chứng từ hiện tại (hàm dựng sổ công nợ ở [so-va-thanh-toan.md 2.2](so-va-thanh-toan.md#22-payment_ledger_entry--dòng-sổ-công-nợ-payment-ledger-entry)); lỗi từng chứng từ không dừng cả lô; xong `Completed`, có lỗi `Failed` và ghi `repost_error_log`.
- Dùng khi sổ công nợ lệch sổ cái (sau sự cố, sau đổi cấu hình): [`ledgerCheck`](so-va-thanh-toan.md) của GĐ1 phát hiện lệch, Ghi lại sổ công nợ sửa.

#### Bút toán sinh ra

Không sinh dòng sổ cái. Dòng sổ công nợ được xoá và sinh lại đúng như lúc duyệt; sửa phần lệch (ví dụ dòng sổ công nợ HĐ-0002 thiếu 500.000 thì sinh lại đủ).

#### Việc nền

Qua việc nền của erp2, như 5.1. Lô lớn (mọi chứng từ từ đầu năm) chia theo 500 chứng từ mỗi việc; mỗi chứng từ một giao dịch.

#### Quyền

ERPNext: System Manager đủ quyền; Accounts Manager đọc, ghi, tạo, sửa, duyệt; Accounts User đọc, ghi, tạo. Đề xuất erp2: `accounting.repost`, như 5.1.

### 5.5 `repost_payment_ledger_items` — Chứng từ ghi lại sổ công nợ (Repost Payment Ledger Items)

Bảng con của `repost_payment_ledger.repost_vouchers`.

| fieldname      | Label ERPNext | Nhãn tiếng Việt | Kiểu         | Options        | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính | GĐ  |
| -------------- | ------------- | --------------- | ------------ | -------------- | -------- | -------- | ------------------------------------- | ----------------- | --- |
| `voucher_type` | Voucher Type  | Loại chứng từ   | Link         | DocType        |          |          |                                       |                   | 2   |
| `voucher_no`   | Voucher No    | Số chứng từ     | Dynamic Link | `voucher_type` |          |          |                                       |                   | 2   |

---

## 6. Gộp tài khoản (Ledger Merge)

Gộp một hay nhiều tài khoản vào một tài khoản đích: chuyển mọi dòng sổ và mọi tham chiếu sang đích rồi xoá tài khoản nguồn.

### 6.1 `ledger_merge` — Gộp tài khoản (Ledger Merge)

Màn hình nhập, GĐ2, không submit (bấm nút Gộp). ERPNext: `autoname = format:{account_name} merger on {creation}`, theo dõi thay đổi.

| fieldname        | Label ERPNext     | Nhãn tiếng Việt   | Kiểu   | Options                                                 | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on`    | Chỉ đọc / tự tính                                          | GĐ  |
| ---------------- | ----------------- | ----------------- | ------ | ------------------------------------------------------- | -------- | -------- | ---------------------------------------- | ---------------------------------------------------------- | --- |
| `account`        | Account           | Tài khoản đích    | Link   | Account                                                 | có       |          | hiện khi có `root_type`                  | chỉ ghi một lần; tài khoản giữ lại sau gộp                 | 2   |
| `merge_accounts` | Accounts to Merge | Tài khoản gộp vào | Table  | Ledger Merge Accounts                                   | có       |          |                                          | các tài khoản nguồn                                        | 2   |
| `company`        | Company           | Công ty           | Link   | Company                                                 | có       |          |                                          | chỉ ghi một lần; một công ty: cố định, ẩn                  | 2   |
| `status`         | Status            | Trạng thái        | Select | Pending / Success / Partial Success / Error             |          |          |                                          | chỉ đọc                                                    | 2   |
| `root_type`      | Root Type         | Loại gốc          | Select | (trống) / Asset / Liability / Income / Expense / Equity | có       |          |                                          | chỉ ghi một lần; lọc tài khoản đích và nguồn cùng loại gốc | 2   |
| `account_name`   | Account Name      | Tên tài khoản     | Data   |                                                         | có       |          | hiện khi có `account`                    | chỉ đọc, chép từ tài khoản đích                            | 2   |
| `is_group`       | Is Group          | Là nhóm           | Check  |                                                         |          | `0`      | hiện khi có `account`                    | chỉ đọc, chép từ tài khoản đích                            | 2   |
| `account_type`   | Account Type      | Loại tài khoản    | Data   |                                                         |          |          | hiện khi có `account` và không phải nhóm | chỉ đọc, chép từ tài khoản đích                            | 2   |

#### Luật kiểm và tính tự động

- Nút Gộp (`ledger_merge.py:35-56`, `start_merge`): chặn nếu đang có bản gộp khác chạy; xếp việc nền; đặt `Pending`.
- Việc nền (`:66-105`): với **mỗi dòng nguồn một savepoint**: gọi `merge_account` (`account.py:668-688`); thành công đặt `merged = 1`; lỗi lui savepoint và ghi lỗi. Cuối: tất cả xong `Success`; có xong có lỗi `Partial Success`; tất cả lỗi `Error`.
- `merge_account` (`account.py:668-688`, kiểm ở `:691-742`): tài khoản nguồn và đích **cùng loại gốc, cùng công ty, cùng `account_type`, cùng `is_group`, cùng tiền tệ**; nếu là nhóm thì cùng cha; đích không bị đóng băng; tài khoản bảng cân đối không đổi `report_type`.
  Thực hiện bằng **`frappe.rename_doc(merge=1)`**: ghi đè mọi liên kết trỏ tới tài khoản nguồn (dòng sổ cái, dòng chứng từ, mặc định công ty, khuôn báo cáo...) rồi xoá tài khoản nguồn.
- **Yên tĩnh hệ thống** (`_ensure_idle_system`, `account.py:766-800`): không cho gộp nếu có dòng sổ cái ghi trong **5 phút** gần đây; khoá bảng sổ cái trong lúc gộp.
- Khi gộp, số dư nguồn **cộng thẳng** vào đích (không có bút toán): các dòng sổ cái đổi tài khoản.

#### Bút toán sinh ra

Không có bút toán mới; **dòng sổ cái đổi tài khoản**. Ví dụ tài khoản A (1121 Tiền gửi VCB cũ) dư Nợ 5.000.000, tài khoản B (1122 Tiền gửi VCB) dư Nợ 3.000.000. Gộp A vào B:

| Trước    | Dòng sổ cái      | Sau |
| -------- | ---------------- | --- |
| A        | Nợ 5.000.000     | B   |
| B        | Nợ 3.000.000     | B   |
| **Dư B** | **Nợ 8.000.000** |     |

Mọi dòng của A giờ ghi tên B; A bị xoá. Số dư cuối bằng 8.000.000.

#### Việc nền

**Phải qua việc nền của erp2.** Gộp đổi hàng triệu dòng sổ: một việc cho cả bản gộp, mỗi tài khoản nguồn một giao dịch; mã việc dẫn xuất từ `id` bản gộp. Erp2 không có `rename_doc`: cần **sổ đăng ký các cột khoá ngoại tới tài khoản** (mọi bảng có cột
`account`, `parentAccount`, `defaultXxxAccount`... gồm cả bảng GĐ2 mới) để cập nhật đầy đủ; thiếu bảng thì gộp để lại dòng treo. Bản gộp **kiểm yên tĩnh** bằng cờ "đang gộp" mà đường ghi sổ đọc (không bằng khoá bảng).

#### Quyền

ERPNext: System Manager (đọc, ghi, tạo, xoá), Accounts Manager (đọc, ghi, tạo). Đề xuất erp2: `accounting.settings` và chỉ quản trị hệ thống thật sự; đổi hàng loạt dòng sổ.

### 6.2 `ledger_merge_accounts` — Tài khoản gộp vào (Ledger Merge Accounts)

Bảng con của `ledger_merge.merge_accounts`.

| fieldname      | Label ERPNext | Nhãn tiếng Việt | Kiểu  | Options | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                  | GĐ  |
| -------------- | ------------- | --------------- | ----- | ------- | -------- | -------- | ------------------------------------- | ---------------------------------- | --- |
| `account`      | Account       | Tài khoản nguồn | Link  | Account | có       |          |                                       | lọc cùng loại gốc và công ty       | 2   |
| `merged`       | Merged        | Đã gộp          | Check |         |          | `0`      |                                       | chỉ đọc; việc nền đặt `1` khi xong | 2   |
| `account_name` | Account Name  | Tên tài khoản   | Data  |         | có       |          |                                       | chỉ đọc; chép từ tài khoản         | 2   |

---

## 7. Đối trừ tự động (Process Payment Reconciliation)

Đối trừ thủ công ở GĐ1 ([so-va-thanh-toan.md](so-va-thanh-toan.md)) chạy khi người bấm. Đối trừ tự động chạy **theo lịch**: tìm chứng từ ghi nợ và ghi có của một đối tượng trong bộ lọc, ghép theo thứ tự cũ trước, và đối trừ.

### 7.1 `process_payment_reconciliation` — Tiến trình đối trừ (Process Payment Reconciliation)

Màn hình nhập, GĐ2, **submit được**. ERPNext: `autoname = format:ACC-PPR-{#####}`, `title_field = company`. Một bản ghi = một bộ lọc cần đối trừ; duyệt là đưa vào hàng chờ.

| fieldname                    | Label ERPNext              | Nhãn tiếng Việt              | Kiểu         | Options                                                                                     | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on`                 | Chỉ đọc / tự tính                                                                     | GĐ        |
| ---------------------------- | -------------------------- | ---------------------------- | ------------ | ------------------------------------------------------------------------------------------- | -------- | -------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------- | --------- |
| `status`                     | Status                     | Trạng thái                   | Select       | (trống) / Queued / Running / Paused / Completed / Partially Reconciled / Failed / Cancelled |          |          |                                                       | chỉ đọc, sửa được sau duyệt (`allow_on_submit`); đặt `Queued` khi duyệt (`.py:67-71`) | 2         |
| `company`                    | Company                    | Công ty                      | Link         | Company                                                                                     | có       |          |                                                       | một công ty: giá trị cố định, ẩn                                                      | 2         |
| `party_type`                 | Party Type                 | Loại đối tượng               | Link         | DocType                                                                                     | có       |          |                                                       | khách hay nhà cung cấp (loại đối tượng khai ở GĐ1)                                    | 2         |
| `party`                      | Party                      | Đối tượng                    | Dynamic Link | `party_type`                                                                                | có       |          |                                                       |                                                                                       | 2         |
| `receivable_payable_account` | Receivable/Payable Account | Tài khoản phải thu/phải trả  | Link         | Account                                                                                     | có       |          |                                                       | tự điền từ mặc định công ty hoặc đối tượng; chỉ tài khoản đúng loại đối tượng         | 2         |
| `from_invoice_date`          | From Invoice Date          | Hoá đơn từ ngày              | Date         |                                                                                             |          |          |                                                       | lọc                                                                                   | 2         |
| `to_invoice_date`            | To Invoice Date            | Hoá đơn đến ngày             | Date         |                                                                                             |          |          |                                                       | lọc                                                                                   | 2         |
| `from_payment_date`          | From Payment Date          | Thanh toán từ ngày           | Date         |                                                                                             |          |          |                                                       | lọc                                                                                   | 2         |
| `to_payment_date`            | To Payment Date            | Thanh toán đến ngày          | Date         |                                                                                             |          |          |                                                       | lọc                                                                                   | 2         |
| `cost_center`                | Cost Center                | Bộ phận                      | Link         | Cost Center                                                                                 |          |          |                                                       | lọc; đồng thời là bộ phận cho dòng chênh lệch                                         | 2         |
| `bank_cash_account`          | Bank/Cash Account          | Tài khoản tiền               | Link         | Account                                                                                     |          |          |                                                       | lọc chứng từ thanh toán theo tài khoản tiền                                           | 2         |
| `error_log`                  | Error Log                  | Nhật ký lỗi                  | Long Text    |                                                                                             |          |          | hiện khi có nhật ký                                   | lỗi của lần chạy                                                                      | 2         |
| `amended_from`               | Amended From               | Sửa từ                       | Link         | Process Payment Reconciliation                                                              |          |          |                                                       | chỉ đọc; Không làm: trường nội bộ Frappe cho chứng từ sửa                             | Không làm |
| `default_advance_account`    | Default Advance Account    | Tài khoản ứng trước mặc định | Link         | Account                                                                                     |          |          | hiện khi có `party`; **bắt buộc khi** có `party_type` | tài khoản ứng trước khi đối trừ khoản trả trước; xem "Chỗ chưa chắc" mục 5            | 2         |

#### Luật kiểm và tính tự động

- `validate` (`process_payment_reconciliation.py:43-63`): các tài khoản, đối tượng, ngày hợp lệ; **không** có hai bản ghi chưa xong **cùng bộ lọc** (công ty, loại đối tượng, đối tượng, tài khoản, khoảng ngày, bộ phận, tài khoản tiền): "Process Payment Reconciliation ... already running".
- `on_submit` đặt `Queued`; `on_cancel` (`:73-77`) đặt `Cancelled` và dừng việc.
- **Lịch chạy** `trigger_reconciliation_for_queued_docs` (`:196-242`): chạy mỗi `auto_reconciliation_job_trigger` phút (mặc định 15, từ 1 đến 59; cron `0/N * * * *` do `sync_auto_reconcile_config`, `utils.py:2783-2815` đặt): lấy bản ghi `Queued` hoặc
  `Running` **theo bộ lọc khác nhau** (khác nhau theo công ty, đối tượng, tài khoản), tối đa `reconciliation_queue_size` bộ lọc một lượt (mặc định 5, từ 5 đến 100, `accounts_settings.py:189-200`); chỉ bật khi `auto_reconcile_payments = 1`.
  Một bộ lọc đang chạy (`is_any_doc_running`, `:552-574`) thì bỏ qua.
- `trigger_job_for_doc` (`:143-193`): xếp việc `reconcile_based_on_filters` cho một bản ghi, đặt `Running`; mỗi lần trả nhật ký `Process Payment Reconciliation Log` (7.2).
- `reconcile_based_on_filters` (`:245-308`): với một bộ lọc:
  1. dựng bộ đối trừ thủ công (`get_pr_instance`, `:99-122`): lấy tối đa **1.000** hoá đơn chưa trả và **1.000** thanh toán chưa phân bổ khớp bộ lọc;
  2. `fetch_and_allocate` (`:339-393`): ghép **FIFO**: chứng từ cũ nhất trước, thanh toán cũ nhất trước, mỗi cặp phân bổ `min(còn lại hoá đơn, còn lại thanh toán)`;
  3. nếu đối trừ khác tiền tệ: `check_multi_currency` (`:521-549`) chặn (GĐ2 chỉ một tiền tệ);
  4. `reconcile` (`:396-518`): đổi sang bộ phân bổ lên bộ đối trừ thủ công, chạy `reconcile_allocations`; **theo từng lô**, mỗi lô một giao dịch; cập nhật `reconciled`, `Partially Reconciled` nếu còn lại, `Completed` nếu xong.
- **Chặn song song với thủ công** (`payment_reconciliation.py:603-614`): khi tự động đang bật (`auto_reconcile_payments`) và một việc cho cùng đối tượng đang chạy, bấm Đối trừ thủ công cho đối tượng đó bị chặn "A Reconciliation Job {tên} is running for the same filters".
- Kết quả: bản ghi `Log` ghi từng phân bổ, trạng thái, lỗi.

#### Bút toán sinh ra

Như đối trừ thủ công ([so-va-thanh-toan.md](so-va-thanh-toan.md)): chỉ thay dòng sổ công nợ (huỷ liên kết dòng cũ, sinh dòng đối trừ) và, nếu có chênh lệch, dòng sổ cái chênh lệch. Ví dụ: đối tượng KH-01 có hoá đơn HĐ-1 4.000.000 (01/11) và HĐ-2 5.000.000 (10/11),
thanh toán TT-1 6.000.000 (12/11) chưa phân bổ. FIFO:

| Thứ tự | Hoá đơn | Thanh toán |   Phân bổ | Còn lại hoá đơn | Còn lại thanh toán |
| ------ | ------- | ---------- | --------: | --------------: | -----------------: |
| 1      | HĐ-1    | TT-1       | 4.000.000 |               0 |          2.000.000 |
| 2      | HĐ-2    | TT-1       | 2.000.000 |       3.000.000 |                  0 |

Hoá đơn HĐ-1 hết nợ; HĐ-2 còn nợ 3.000.000; TT-1 hết. Bản ghi `Partially Reconciled` nếu còn hoá đơn khác mà không còn thanh toán, `Completed` khi hết thứ để ghép.

#### Việc nền

**Hoàn toàn chạy nền, qua việc nền của erp2.** Một việc **định kỳ** (lịch `0/N * * * *`, `N` theo cài đặt) chọn các bản ghi chờ; mỗi bản ghi một việc riêng; lịch không chạy trùng nhờ nền việc của erp2
(architecture.md mục 6: "lịch định kỳ không chạy trùng"), không `setInterval`. Việc đối trừ phải **idempotent** theo (bản ghi, hoá đơn, thanh toán): chạy lại không phân bổ hai lần. Tiến độ qua kênh thời gian thực.

#### Quyền

ERPNext: Accounts Manager và Accounts User đủ quyền kể cả duyệt, huỷ. Đề xuất erp2: `doc.processPaymentReconciliation` cho kế toán công nợ; bật hay tắt tự động là `accounting.settings`.

### 7.2 `process_payment_reconciliation_log` — Nhật ký đối trừ (Process Payment Reconciliation Log)

Chỉ đọc, ghi bởi việc nền. ERPNext: `autoname = format:PPR-LOG-{##}`.

| fieldname            | Label ERPNext            | Nhãn tiếng Việt    | Kiểu      | Options                                                                   | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính | GĐ  |
| -------------------- | ------------------------ | ------------------ | --------- | ------------------------------------------------------------------------- | -------- | -------- | ------------------------------------- | ----------------- | --- |
| `allocations`        | Allocations              | Các phân bổ        | Table     | Process Payment Reconciliation Log Allocations                            |          |          |                                       | chỉ đọc           | 2   |
| `reconciled`         | Reconciled               | Đã đối trừ         | Check     |                                                                           |          | `0`      |                                       | chỉ đọc           | 2   |
| `total_allocations`  | Total Allocations        | Tổng phân bổ       | Int       |                                                                           |          |          |                                       | chỉ đọc           | 2   |
| `allocated`          | Allocated                | Đã phân bổ         | Check     |                                                                           |          | `0`      |                                       | chỉ đọc           | 2   |
| `reconciled_entries` | Reconciled Entries       | Số dòng đã đối trừ | Int       |                                                                           |          |          |                                       | chỉ đọc           | 2   |
| `error_log`          | Reconciliation Error Log | Nhật ký lỗi        | Long Text |                                                                           |          |          | hiện khi có nhật ký                   | chỉ đọc           | 2   |
| `process_pr`         | Parent Document          | Bản ghi cha        | Link      | Process Payment Reconciliation                                            | có       |          |                                       | chỉ đọc           | 2   |
| `status`             | Status                   | Trạng thái         | Select    | Running / Paused / Reconciled / Partially Reconciled / Failed / Cancelled |          |          |                                       | chỉ đọc           | 2   |

Quyền ERPNext: Accounts Manager và Accounts User đọc và xoá. Đề xuất erp2: đọc theo quyền của bản ghi cha; xoá không cho (nhật ký là dấu vết).

### 7.3 `process_payment_reconciliation_log_allocations` — Phân bổ trong nhật ký (Process Payment Reconciliation Log Allocations)

Bảng con của `process_payment_reconciliation_log.allocations`; có theo dõi thay đổi.

| fieldname                | Label ERPNext           | Nhãn tiếng Việt          | Kiểu         | Options                   | Bắt buộc | Mặc định | `depends_on` / `mandatory_depends_on` | Chỉ đọc / tự tính                  | GĐ  |
| ------------------------ | ----------------------- | ------------------------ | ------------ | ------------------------- | -------- | -------- | ------------------------------------- | ---------------------------------- | --- |
| `reference_type`         | Reference Type          | Loại chứng từ thanh toán | Link         | DocType                   | có       |          |                                       | chỉ đọc                            | 2   |
| `reference_name`         | Reference Name          | Số chứng từ thanh toán   | Dynamic Link | `reference_type`          | có       |          |                                       | chỉ đọc                            | 2   |
| `reference_row`          | Reference Row           | Dòng chứng từ            | Data         |                           |          |          |                                       | chỉ đọc, ẩn                        | 2   |
| `invoice_type`           | Invoice Type            | Loại hoá đơn             | Link         | DocType                   | có       |          |                                       | chỉ đọc                            | 2   |
| `invoice_number`         | Invoice Number          | Số hoá đơn               | Dynamic Link | `invoice_type`            | có       |          |                                       | chỉ đọc                            | 2   |
| `allocated_amount`       | Allocated Amount        | Số tiền phân bổ          | Currency     | `currency`                | có       |          |                                       |                                    | 2   |
| `unreconciled_amount`    | Unreconciled Amount     | Số chưa đối trừ          | Currency     | `currency`                |          |          |                                       | chỉ đọc, ẩn                        | 2   |
| `amount`                 | Amount                  | Số tiền                  | Currency     | `currency`                |          |          |                                       | chỉ đọc, ẩn                        | 2   |
| `is_advance`             | Is Advance              | Là ứng trước             | Data         |                           |          |          |                                       | chỉ đọc, ẩn                        | 2   |
| `difference_amount`      | Difference Amount       | Chênh lệch               | Currency     | `Currency` (kiểu tiền tệ) |          |          |                                       | chỉ đọc                            | 2   |
| `difference_account`     | Difference Account      | Tài khoản chênh lệch     | Link         | Account                   |          |          |                                       | chỉ đọc                            | 2   |
| `exchange_rate`          | Exchange Rate           | Tỷ giá                   | Float        |                           |          |          |                                       | chỉ đọc; một tiền tệ nên 1         | 2   |
| `currency`               | Currency                | Tiền tệ                  | Link         | Currency                  |          |          |                                       | ẩn                                 | 2   |
| `reconciled`             | Reconciled              | Đã đối trừ               | Check        |                           |          | `0`      |                                       | `1` khi đối trừ xong dòng này      | 2   |
| `gain_loss_posting_date` | Difference Posting Date | Ngày ghi chênh lệch      | Date         |                           |          |          |                                       | ngày hạch toán của dòng chênh lệch | 2   |

---

## 8. Sổ bất biến (Immutable Ledger)

Khi cài đặt kế toán bật `enable_immutable_ledger`, ERPNext **không xoá và không sửa** dòng sổ cái đã ghi: huỷ chứng từ không đánh dấu dòng cũ là đã huỷ mà **ghi thêm dòng đảo** (Nợ ↔ Có) với ngày hạch toán là ngày huỷ. Cài đặt có sẵn ở
[khai-bao.md](khai-bao.md) (`enable_immutable_ledger`, GĐ2). Mục này ghi lại cách nó chặn và cách erp2 làm.

### 8.1 Cài đặt và các trường liên quan

Trường đã ở bảng cài đặt kế toán; **không tính vào bảng tóm tắt** của tệp này (đã đếm ở khai-bao.md).

| fieldname                        | Nhãn tiếng Việt                 | Kiểu  | Mặc định | Ghi chú                                                                                                                         | GĐ  |
| -------------------------------- | ------------------------------- | ----- | -------- | ------------------------------------------------------------------------------------------------------------------------------- | --- |
| `enable_immutable_ledger`        | Bật sổ bất biến                 | Check | `0`      | bật có hộp xác nhận (`accounts_settings.js:17-33`); đã có cột trong `accountSettings` từ GĐ1 (cờ đã đọc ở `posting.ts:515-632`) | 2   |
| `ignore_account_closing_balance` | Bỏ qua số dư đóng sổ            | Check | `0`      | báo cáo đọc thẳng từ sổ cái, không dùng số dư đóng sổ (1.6)                                                                     | 2   |
| `pcv_job_timeout`                | Hạn chạy việc kết chuyển (giây) | Int   | `3600`   | hạn của mỗi việc ngày (1.4)                                                                                                     | 2   |

### 8.2 Cách ERPNext chặn sửa sổ

**Không có một lệnh chặn.** Nhiều chỗ cùng làm:

1. **`make_reverse_gl_entries`** (`general_ledger.py:647-765`) khi huỷ: với cài đặt tắt, các dòng cũ được đánh dấu `is_cancelled = 1` và dòng đảo sinh ra cùng ngày; với cài đặt **bật** (`:686-692` và đoạn thân):
   - **không** cập nhật `is_cancelled` của dòng cũ (dòng cũ giữ nguyên);
   - dòng đảo có `is_cancelled = 0`, **ngày hạch toán = ngày huỷ** (tham số `posting_date`, hoặc `frappe.form_dict.posting_date`, hoặc hôm nay), không phải ngày gốc;
   - kiểm ngày khoá sổ và phiếu kết chuyển dùng **ngày huỷ**, không phải ngày gốc (`:686-692`); kiểm kỳ kế toán (`:682`) vẫn dùng ngày gốc;
   - sổ công nợ cũng vậy: dòng đảo `delinked = 0` ngày mới (`utils.py:2195-2200`);
   - dòng mới ghi bỏ qua kiểm liên kết (`ignore_links`, `:417-418`).
2. **`accounts_controller.py:531-537`**: xoá một chứng từ đã huỷ bị chặn khi sổ bất biến bật: không còn dấu vết dòng sổ nào của chứng từ bị mất.
3. **`GLEntry.on_cancel`** (`gl_entry.py:328-331`) **luôn** từ chối: không ai huỷ một dòng sổ cái trực tiếp, bất kể cài đặt.
4. **Báo cáo Sổ cái** (`report/general_ledger/general_ledger.py:526, 621`): thêm `creation` vào khoá gộp "chứng từ + tài khoản + ngày", để dòng gốc và dòng đảo cùng ngày **không bị gộp triệt tiêu**; người xem thấy cả hai.
5. `is_immutable_ledger_enabled` (`utils.py:2859`) là hàm đọc cài đặt dùng chung.

**Lỗ hổng của ERPNext**: `delete_cancelled_entries` ở màn ghi lại sổ cái (`utils.py:1754-1774`) **xoá hẳn** dòng sổ cái và sổ công nợ đã huỷ **không kiểm** sổ bất biến. Erp2 **chặn**: khi sổ bất biến bật, `delete_cancelled_entries` bị từ chối và ghi lại sổ chỉ **ghi thêm** (dòng đảo ngày hôm nay rồi dòng mới ngày hôm nay).

### 8.3 Việc còn lại ở erp2

Phần lớn đã có từ GĐ1 (`enableImmutableLedger` đã ở `accountSettings`, nhánh huỷ ở `posting.ts:515-632`). B10 làm nốt:

- kiểm ngày khoá sổ và phiếu kết chuyển theo **ngày huỷ** khi sổ bất biến bật (so với ngày gốc khi tắt);
- báo cáo Sổ cái thêm `creation` (`createdAt` và `id`) vào khoá gộp khi sổ bất biến bật, để không triệt tiêu dòng gốc và dòng đảo; thêm cột tuỳ chọn hiện cả dòng đảo;
- hộp xác nhận khi bật, và chặn **tắt** sau khi đã có dòng đảo (tắt khiến các dòng đảo ngày huỷ lẫn với dòng huỷ kiểu cũ): ERPNext không chặn; erp2 cần quyết định (mục "Chỗ chưa chắc");
- chặn xoá chứng từ đã huỷ khi bật;
- `deleteCancelledEntries` bị từ chối khi bật (8.2).

### 8.4 Ví dụ

Hoá đơn bán HĐ-0003 ngày 03/11, 131 Nợ 1.100.000, 511 Có 1.000.000, 3331 Có 100.000. Huỷ ngày 05/12. Sổ bất biến bật:

| Ngày hạch toán | Tài khoản |        Nợ |        Có | Ghi chú                 |
| -------------- | --------- | --------: | --------: | ----------------------- |
| 03/11          | 131       | 1.100.000 |           | dòng gốc, **không đổi** |
| 03/11          | 511       |           | 1.000.000 | dòng gốc                |
| 03/11          | 3331      |           |   100.000 | dòng gốc                |
| 05/12          | 131       |           | 1.100.000 | đảo, `is_cancelled = 0` |
| 05/12          | 511       | 1.000.000 |           | đảo                     |
| 05/12          | 3331      |   100.000 |           | đảo                     |

Báo cáo từ 01/11 đến 30/11 vẫn tính doanh thu hoá đơn; báo cáo tháng 12 trừ đúng khoản đó. Kỳ 11 đã kết chuyển không bị đổi; nếu kỳ 12 vẫn mở thì cho huỷ, nếu đã đóng thì chặn theo ngày huỷ.
Tắt cài đặt: dòng gốc bị đánh dấu `is_cancelled = 1` và dòng đảo ghi cùng ngày 03/11.

#### Quyền

`accounting.settings`; bật hay tắt là quyết định của kế toán trưởng.

---

## 9. Các trường GĐ2 đã ghi sẵn trong ba bảng trường GĐ1

Ba bảng trường GĐ1 đã đánh dấu một số trường là GĐ2. Danh sách dưới đây để việc build GĐ2 làm đủ; **chỗ gốc vẫn là bảng trường GĐ1** (nhãn, kiểu, luật nằm ở đó, không chép lại).
Trường nào thuộc doctype của tệp này thì đã viết lại ở mục nêu trong cột "Ở đâu".

### 9.1 [hoa-don.md](hoa-don.md): 14 trường

| Mục gốc                   | Trường                                                           | Ở đâu                                                                                                                  |
| ------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 1.1 Hoá đơn bán (đầu)     | `project`, `tax_category`, `from_date`, `to_date`, `auto_repeat` | `project` ở mục 2.6; `tax_category` ở mục 4.1 và 4.3; ba trường còn lại (kỳ, lặp định kỳ) ở phần 2 của bảng trường GĐ2 |
| 1.2 Dòng hàng hoá đơn bán | `project`                                                        | mục 2.6                                                                                                                |
| 1.3 Dòng thuế hoá đơn bán | `project`                                                        | mục 2.6                                                                                                                |
| 1.7 Hoá đơn mua (đầu)     | `tax_category`, `from_date`, `to_date`, `auto_repeat`, `project` | như 1.1                                                                                                                |
| 1.8 Dòng hàng hoá đơn mua | `project`                                                        | mục 2.6                                                                                                                |
| 1.9 Dòng thuế hoá đơn mua | `project`                                                        | mục 2.6                                                                                                                |

### 9.2 [so-va-thanh-toan.md](so-va-thanh-toan.md): 52 trường

| Mục gốc                             | Trường                                                                                                                                                            |  Số | Ở đâu                                                  |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | --: | ------------------------------------------------------ |
| 2.1 Dòng sổ cái                     | `project`                                                                                                                                                         |   1 | mục 2.6                                                |
| 2.2 Dòng sổ công nợ                 | `project`                                                                                                                                                         |   1 | mục 2.6                                                |
| 2.4 / 8.x Số dư đóng sổ             | `closing_date`, `account`, `cost_center`, `debit`, `credit`, `project`, `company`, `period_closing_voucher`, `is_period_closing_voucher_entry`                    |   9 | mục 1.6                                                |
| 3.1 Phiếu thanh toán                | `contact_person`, `contact_email`, `clearance_date`, `project`, `letter_head`, `print_heading`, `payment_order`, `auto_repeat`, `payment_order_status`            |   9 | `project` mục 2.6; còn lại phần 2 (ngân hàng, in, lặp) |
| 3.2 Dòng phân bổ thanh toán         | `payment_request`, `payment_request_outstanding`                                                                                                                  |   2 | phần 2 (yêu cầu thanh toán)                            |
| 3.3 Dòng khấu trừ thanh toán        | `dunning`                                                                                                                                                         |   1 | phần 2 (nhắc nợ)                                       |
| 3.4 Thuế trên chứng từ (ứng trước)  | `project`                                                                                                                                                         |   1 | mục 2.6                                                |
| 4.1 Phiếu kế toán                   | `clearance_date`, `letter_head`, `select_print_heading`, `payment_order`, `auto_repeat`, `from_template`                                                          |   6 | phần 2 (ngân hàng, in, lặp, mẫu phiếu)                 |
| 4.2 Dòng phiếu kế toán              | `project`                                                                                                                                                         |   1 | mục 2.6                                                |
| 5.1 Công cụ đối trừ                 | `project`                                                                                                                                                         |   1 | mục 2.6                                                |
| 7.1, 7.2 Công cụ tạo hoá đơn đầu kỳ | `project` (mỗi bảng một)                                                                                                                                          |   2 | mục 2.6                                                |
| 8.1 Kỳ kế toán                      | `period_name`, `start_date`, `end_date`, `company`, `disabled`, `closed_documents`, `exempted_role`                                                               |   7 | mục 1.1                                                |
| 8.2 Loại chứng từ bị đóng           | `document_type`, `closed`                                                                                                                                         |   2 | mục 1.2                                                |
| 8.3 Phiếu kết chuyển                | `transaction_date`, `fiscal_year`, `company`, `closing_account_head`, `remarks`, `gle_processing_status`, `error_message`, `period_end_date`, `period_start_date` |   9 | mục 1.3                                                |

Tổng: 1 + 1 + 9 + 9 + 2 + 1 + 1 + 6 + 1 + 1 + 2 + 7 + 2 + 9 = **52**. (Bảng gốc ở đầu tệp so-va-thanh-toan.md ghi số này theo từng doctype; đã khớp.)

### 9.3 [khai-bao.md](khai-bao.md): 64 trường

| Doctype                                     |    Số | Trường                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Ở đâu                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------- | ----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Account                                     |     2 | `include_in_gross`, `account_category`                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | phần 2 (khuôn báo cáo tài chính)                                                                                                                                                                                                                                                                                                                                                   |
| Accounts Settings                           |    16 | `enable_common_party_accounting`, `auto_reconcile_payments`, `enable_party_matching`, `enable_fuzzy_matching`, `ignore_account_closing_balance`, `enable_immutable_ledger`, `create_pr_in_draft_status`, `auto_reconciliation_job_trigger`, `reconciliation_queue_size`, `pcv_job_timeout`, `enable_accounting_dimensions`, `fetch_payment_schedule_in_payment_request`, `transfer_match_days`, `automatically_run_rules_on_unreconciled_transactions`, `repost_allowed_types`, `disable_include_dimensions` | Phần này dùng: `auto_reconcile_payments`, `auto_reconciliation_job_trigger`, `reconciliation_queue_size` (mục 7), `ignore_account_closing_balance`, `pcv_job_timeout`, `enable_immutable_ledger` (mục 8.1), `enable_accounting_dimensions`, `disable_include_dimensions` (mục 2), `repost_allowed_types` (mục 5.3). Còn lại: phần 2 (ngân hàng, thanh toán yêu cầu, đối đối tượng) |
| Repost Allowed Types                        |     1 | `document_type`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | mục 5.3                                                                                                                                                                                                                                                                                                                                                                            |
| Cost Center Allocation                      |     4 | `main_cost_center`, `valid_from`, `company`, `allocation_percentages`                                                                                                                                                                                                                                                                                                                                                                                                                                        | mục 3.1                                                                                                                                                                                                                                                                                                                                                                            |
| Cost Center Allocation Percentage           |     2 | `cost_center`, `percentage`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | mục 3.2                                                                                                                                                                                                                                                                                                                                                                            |
| Accounting Dimension                        |     5 | `label`, `fieldname`, `document_type`, `disabled`, `dimension_defaults`                                                                                                                                                                                                                                                                                                                                                                                                                                      | mục 2.1                                                                                                                                                                                                                                                                                                                                                                            |
| Accounting Dimension Detail                 |     7 | `company`, `reference_document`, `default_dimension`, `mandatory_for_bs`, `mandatory_for_pl`, `automatically_post_balancing_accounting_entry`, `offsetting_account`                                                                                                                                                                                                                                                                                                                                          | mục 2.2                                                                                                                                                                                                                                                                                                                                                                            |
| Bank Transaction Mapping                    |     2 | (xem khai-bao.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | phần 2 (ngân hàng)                                                                                                                                                                                                                                                                                                                                                                 |
| Customer, Supplier                          | 2 + 2 | (xem khai-bao.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `tax_category` ở mục 4.1; còn lại phần 2                                                                                                                                                                                                                                                                                                                                           |
| Item Tax                                    |     1 | (xem khai-bao.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | mục 4                                                                                                                                                                                                                                                                                                                                                                              |
| Bank, Bank Account                          | 1 + 1 | (xem khai-bao.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | phần 2 (ngân hàng)                                                                                                                                                                                                                                                                                                                                                                 |
| Sales / Purchase Taxes and Charges Template | 1 + 1 | (xem khai-bao.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | mục 4.3                                                                                                                                                                                                                                                                                                                                                                            |
| Tax Category                                |     2 | `title`, `disabled`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | mục 4.1                                                                                                                                                                                                                                                                                                                                                                            |
| Tax Rule                                    |    14 | `tax_type`, `sales_tax_template`, `purchase_tax_template`, `customer`, `supplier`, `item`, `tax_category`, `customer_group`, `supplier_group`, `item_group`, `from_date`, `to_date`, `priority`, `company`                                                                                                                                                                                                                                                                                                   | mục 4.2                                                                                                                                                                                                                                                                                                                                                                            |

Cộng 2 + 16 + 1 + 4 + 2 + 5 + 7 + 2 + 2 + 2 + 1 + 1 + 1 + 1 + 1 + 2 + 14 = **64**. Các dòng "(xem khai-bao.md)" trỏ về tên trường ở chỗ gốc; phần 1 này không làm lại các trường đó.

---

## 10. Thứ tự build và phụ thuộc

Thứ tự theo kế hoạch ([accounting-completion-plan.md](../accounting-completion-plan.md), đợt B). Đề xuất chia B10 đến B13 như sau; các việc UI (U11…) đi sau từng việc máy chủ.

**B10: kỳ kế toán, kết chuyển, số dư đóng sổ, sổ bất biến** (mục 1, 8). Làm đầu vì sau nó mọi bút toán bị chặn theo kỳ, và các báo cáo đổi nguồn.

- bảng: `accountingPeriods`, `accountingPeriodClosedDocuments`, `periodClosingVouchers`, `processPeriodClosingVouchers` (+ dòng ngày), `accountClosingBalances` (có sẵn `dimension1..5` và `project`: không để B11 sửa lại bảng này);
- guard `validateAccountingPeriod` (ghi sổ) và hook lúc lưu chứng từ; guard `validatePeriodClosing` (`validateAgainstPcv`);
- việc nền kết chuyển và việc huỷ (mục 1.3, 1.4);
- báo cáo bảng cân đối số phát sinh đọc số dư đóng sổ (mục 11); cài đặt `ignoreAccountClosingBalance`, `pcvJobTimeout`; phần còn lại của sổ bất biến (8.3).
- Phụ thuộc: không cần B11 xong trước, vì bảng số dư đóng sổ đã có sẵn cột chiều và `project` (cột `project` là chuỗi hay khoá danh mục tuỳ quyết định ở "Chỗ chưa chắc" mục 4).
- **Đã build phần máy chủ (2026-11-29, B10 GĐ2):** mọi mục trên, kèm route tiến trình và chạy lại (`.agents/rules/accounting.md`, mục "Kỳ kế toán, phiếu kết chuyển…"). Giao diện U11-B10 đã build (2026-11-29): kỳ kế toán, phiếu kết chuyển có tiến độ theo ngày và "Chạy tiếp", hai cài đặt mới, tuỳ chọn kết chuyển ở Bảng cân đối, chip "Bút toán đảo" ở Sổ cái (`.agents/rules/accounting.md`, mục "Màn B10 (U11)").

**B11: chiều kế toán và phân bổ bộ phận** (mục 2, 3). Có thể chạy song song B10 vì chỉ chạm sổ cái từ phía đầu vào; khác nhau ở chỗ nào đụng cùng guard: cần xếp trước hoặc sau trong cùng một đợt sửa `posting.ts`.

- bảng: `accountingDimensions` (+ mặc định theo công ty), `accountingDimensionFilters` (+ tài khoản, giá trị), `costCenterAllocations` (+ tỷ lệ), `projects` (nếu quyết định có);
- migration thêm `dimension1..5` và `project` vào **mọi bảng chứng từ** (mục 2.6, danh sách bảng ở 11.1), có `down`;
- guard `addDimensionOffsetEntries`, `validateRequiredDimensions`, `distributeByCostCenterAllocation`; bộ lọc chiều ở các báo cáo.
- Phụ thuộc: sổ cái và sổ công nợ có sẵn cột; cần danh mục chiều trước (khe gán cho `documentType`).
- **Đã build phần máy chủ (2026-11-29, B11 GĐ2):** mọi mục trên, kèm danh mục Dự án (quyết định 4), `GET /api/accounting/dimensions` và bộ lọc dự án, chiều ở Sổ cái, Sổ đối tượng, Bảng cân đối số phát sinh, Tuổi nợ, Bảng kê thuế (`.agents/rules/accounting.md`, mục "Chiều kế toán…"). Huỷ bản phân bổ (quyết định 7): đọc mã ERPNext, chỉ làm bút toán mới thôi chia. Chưa có giao diện (U11-B11).

**B12: nhóm thuế và luật thuế, ghi lại sổ, gộp tài khoản** (mục 4, 5, 6). Ba phần độc lập nhau, có thể giao ba việc con.

**Tình trạng (2026-11-29): phần máy chủ của B12 đã xong** (cả ba phần; còn giao diện, việc U11-B12). Chỗ khác với văn bản trên (so khớp nhóm thuế chính xác, mặc định mẫu thuế của khách, kiểm đích bị đóng băng khi gộp, chạy ghi lại sổ công nợ không dừng lô) ghi ở `.agents/rules/accounting.md`, mục B12.

- thuế: `taxCategories`, `taxRules`; cột `taxCategory` trên khách, nhà cung cấp, địa chỉ, hai hoá đơn; hàm `getTaxTemplate`; **không** phụ thuộc kỳ, chiều;
- ghi lại sổ: `repostAccountingLedgers` (+ dòng), `repostPaymentLedgers` (+ dòng), cài đặt `repostAllowedTypes`; việc nền; **phụ thuộc B10** (chặn theo kỳ đóng và phiếu kết chuyển) và **B11** (để sửa chiều rồi ghi lại);
- gộp tài khoản: `ledgerMerges` (+ tài khoản); cần **sổ đăng ký cột khoá ngoại tới tài khoản** bao gồm mọi bảng B10 và B11 vừa tạo; làm **cuối** của B12 để đủ bảng.

**B13 (2026-11-29): phần máy chủ đã build**, xem `.agents/rules/accounting.md` mục B13.

**B13: đối trừ tự động** (mục 7), cùng nhắc nợ và yêu cầu thanh toán (phần 2). Phụ thuộc đối trừ thủ công ở GĐ1; không phụ thuộc B10 đến B12 ngoài việc việc nền chung đã có.

- bảng: `processPaymentReconciliations`, `processPaymentReconciliationLogs` (+ phân bổ); cài đặt `autoReconcilePayments`, `autoReconciliationJobTrigger`, `reconciliationQueueSize`; lịch định kỳ.

Cạnh tranh cùng tệp: B10, B11, B12 đều sửa `server/accounting/posting.ts` (các guard), `server/accounting/settings.ts` và migration `accountSettings`; xếp việc **tuần tự theo thứ tự B10, B11, B12** hoặc cho mỗi việc một nhánh và phân giải chung. Cả bốn đều cần `.agents/rules/accounting.md` cập nhật.

---

## 11. Ảnh hưởng tới phần GĐ1 đã build

### 11.1 Bảng phải thêm cột

| Bảng                                                                                                                          | Cột thêm                                                                                                                                                                                                                       | Việc               |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------ |
| `salesInvoices`, `salesInvoiceItems`, `salesInvoiceTaxes`, `purchaseInvoices`, `purchaseInvoiceItems`, `purchaseInvoiceTaxes` | `dimension1..5`, `project`                                                                                                                                                                                                     | B11                |
| `paymentEntries`, `paymentEntryDeductions`, `advanceTaxesAndCharges`, `journalEntryAccounts`, `openingInvoiceRuns` (+ dòng)   | `dimension1..5`, `project`                                                                                                                                                                                                     | B11                |
| `salesInvoices`, `purchaseInvoices`                                                                                           | `taxCategory`                                                                                                                                                                                                                  | B12                |
| khách, nhà cung cấp, địa chỉ (danh mục)                                                                                       | `taxCategory`                                                                                                                                                                                                                  | B12                |
| `accountSettings`                                                                                                             | `ignoreAccountClosingBalance`, `pcvJobTimeout`, `autoReconcilePayments`, `autoReconciliationJobTrigger`, `reconciliationQueueSize`, `enableAccountingDimensions`, `disableIncludeDimensions` và danh sách `repostAllowedTypes` | B10, B11, B12, B13 |
| Mới tạo (không có ở GĐ1)                                                                                                      | `accountingPeriods`, `periodClosingVouchers`, `accountClosingBalances`, `accountingDimensions`, ..., xem mục 10                                                                                                                | B10 đến B13        |

Sổ cái (`glEntries`) và sổ công nợ (`paymentLedgerEntries`) đã có `dimension1..5` và `project`: **không đổi**.

### 11.2 Đường ghi sổ đổi gì

Các guard slot đã có trong `PostingGuards` (`posting-types.ts:267`), hiện rỗng (`validateBudget`, `addDimensionOffsetEntries`, `validateAccountingPeriod`, `distributeByCostCenterAllocation`, `validatePeriodClosing`, `validateRequiredDimensions`).
Điền như sau, giữ nguyên thứ tự bước ở [accounting.md mục 5](../accounting.md):

- `addDimensionOffsetEntries`: mục 2.2; sau khi gộp dòng, trước kiểm kỳ;
- `distributeByCostCenterAllocation`: mục 3.1; bỏ qua phiếu kết chuyển;
- `validateAccountingPeriod`: mục 1.1; chạy cả khi huỷ; **thêm** kiểm lúc lưu chứng từ nháp (chỗ mới, ngoài đường ghi sổ);
- `validateRequiredDimensions` (bắt buộc theo loại báo cáo và theo tài khoản): mục 2.2, 2.3; vẫn chạy khi ghi lại sổ;
- `validatePeriodClosing`: mục 1.3 (hậu quả sau duyệt); dùng **ngày huỷ** khi sổ bất biến bật (8.3);
- huỷ chứng từ: nhánh sổ bất biến đã có; thêm kiểm ngày huỷ.

### 11.3 Báo cáo đổi

| Báo cáo ([accounting-reports.ts](../../../server/routes/accounting-reports.ts)) | Đổi                                                                                                                                                            |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `trialBalance`                                                                  | số dư đầu kỳ đọc **số dư đóng sổ** của phiếu gần nhất rồi cộng phát sinh sổ cái sau đó (mục 1.6); thêm bộ lọc chiều và tuỳ chọn "không kết chuyển" (cờ 0)      |
| `generalLedger`, `partyLedger`                                                  | thêm bộ lọc theo `dimension1..5`, `project`; khi sổ bất biến bật, khoá gộp có thêm `createdAt` và `id` (8.3); loại dòng kết chuyển khi chọn "Không kết chuyển" |
| `aging`, `taxStatement`, `ledgerCheck`                                          | thêm bộ lọc chiều (bỏ qua nếu không cần); `ledgerCheck` thêm nút "Ghi lại sổ công nợ" khi phát hiện lệch (mục 5.4)                                             |
| Báo cáo mới của GĐ2 phần 2 (bảng cân đối, kết quả kinh doanh, lưu chuyển tiền)  | đọc số dư đóng sổ và bộ lọc chiều ngay từ đầu                                                                                                                  |

---

## 12. Chỗ chưa chắc

1. **Phiếu kết chuyển: bộ cũ hay bộ mới, và `process_period_closing_voucher`.** Cài đặt mặc định `use_legacy_controller_for_pcv = 1` (`accounts_settings.json:635-639`), tức ERPNext mặc định chạy bộ **cũ**; [khai-bao.md](khai-bao.md) ghi erp2 chỉ làm bộ mới.
   Hơn nữa không có mã nào của ERPNext tạo `Process Period Closing Voucher` (chỉ phiếu kết chuyển xoá hoặc huỷ chúng), và nó từ chối phiếu đã `Completed` hoặc đã có dòng sổ (`validate_parent_pcv`), tức không dùng được cho phiếu đã duyệt chạy trực tiếp.
   Tài liệu này giữ doctype ở GĐ2 và dùng làm **sổ tiến trình** của việc nền (một dòng một ngày); cần chủ dự án xác nhận không chạy bộ cũ ở erp2 và chấp nhận chia phiếu kết chuyển thành hai bước (duyệt, rồi tiến trình). Phương án thay: bỏ doctype tiến trình và chia việc theo khoảng ngày trong bộ nhớ việc nền, không lưu dòng ngày.
2. **Năm khe chiều.** Erp2 cố định năm cột `dimension1..5` ở sổ (khai-bao.md ghi). ERPNext không giới hạn. Nếu chủ dự án cần hơn năm chiều tuỳ chọn, một migration phải thêm khe cho mọi bảng chứng từ (11.1), sổ và số dư đóng sổ; đây không phải việc lúc chạy.
3. **`item`, `item_group` của luật thuế** không được `set_taxes` truyền vào (`party.py:842-888`), nên luật điền hai trường này không có tác dụng ở hoá đơn; ERPNext vẫn có hai cột. Erp2 giữ cột (đúng bảng) nhưng ghi "không dùng khi chọn thuế ở hoá đơn".
   Có thể ERPNext dùng chúng ở chỗ khác (báo giá, đơn hàng chọn thuế theo mặt hàng) mà tôi chưa tìm; chưa kiểm hết `hooks` và `controllers`.
4. **Danh mục Dự án.** Erp2 chưa có danh mục `projects` (migration `202611281100` ghi "project (stage 2)"). Cần quyết định: làm danh mục nhỏ (mã, tên, trạng thái, ngày) ở B11, hay để `project` là chuỗi nhập tự do. Chưa có chiều Bộ phận nào bị ảnh hưởng: bộ phận đã là danh mục.
5. **`default_advance_account` ở đối trừ tự động.** ERPNext bắt buộc trường này khi có loại đối tượng. [so-va-thanh-toan.md "Chỗ chưa chắc" mục 6](so-va-thanh-toan.md) còn nhánh "ứng trước nằm tài khoản riêng" chưa quyết định ở erp2. Tạm giữ cột; hành vi khi khác tài khoản phải thu, phải trả cần chủ dự án chọn.
6. **Sổ bất biến:** (a) `delete_cancelled_entries` của ERPNext xoá hẳn dòng không kiểm cài đặt; erp2 chặn (8.2), lệch ERPNext có chủ ý, cần ghi ở `.agents/rules/accounting.md`. (b) Có cho **tắt** sổ bất biến sau khi đã có dòng đảo không: ERPNext cho, erp2 chưa chọn (8.3).
7. **Huỷ bản phân bổ bộ phận** (3.1): không tìm thấy kiểm riêng trong mã; giả định hiệu lực chỉ mất với dòng ghi sau; chưa chạy thử.
8. **Số dòng trích `file:dòng`** lấy từ bản ERPNext ở `/root/jobs/erpnext`; tôi **chỉ đọc mã, không chạy ERPNext** nên các ví dụ số là số tính tay theo luật ở mã, chưa đối chiếu với kết quả ERPNext chạy thật. Nếu bản ERPNext được nâng cấp, dòng sẽ lệch.
9. **Quyền kỳ kế toán:** ERPNext cho Accounts User tạo, sửa, xoá kỳ (tức đóng hoặc mở kỳ). Đề xuất erp2 hạ xuống vai trò quản lý; nếu chủ dự án muốn bám ERPNext tuyệt đối thì giữ như ERPNext.

### Quyết định của điều phối (2026-11-28)

Chủ dự án đã ra lệnh "bám theo erpnext", nên mỗi mục trên được chốt theo ERPNext. Chỗ nào lệch thì do erp2 không làm giống được, và lý do ghi ngay tại mục đó. Không mục nào là chủ dự án chọn cắt.

1. **Kết chuyển.** Làm đường không-cũ của ERPNext: duyệt phiếu, rồi chạy một việc nền chia theo ngày; `process_period_closing_voucher` dùng làm sổ tiến trình, mỗi ngày một dòng. Công tắc `use_legacy_controller_for_pcv` không làm. Hai đường ra cùng một kết quả sổ, và luật nhiều tiến trình ở `.agents/rules/architecture.md` buộc việc dài phải chạy nền. Đây là lệch có ghi: phiên B10 ghi vào `.agents/rules/accounting.md`.
2. **Chiều kế toán.** Giữ năm khe cố định. Erp2 không tạo cột lúc chạy được, nên khi cần hơn năm khe thì viết một migration mới. Lệch có ghi.
3. **`item` và `item_group` của luật thuế.** Giữ cột và giữ hành vi như ERPNext: không dùng khi chọn thuế ở hoá đơn.
4. **Dự án.** B11 làm danh mục `projects` gồm các trường định danh của ERPNext Project dùng cho kế toán. Mọi ô `project` là liên kết tới danh mục này, như ERPNext. Phân hệ Dự án đầy đủ (công việc, chấm công, tính giá) nằm ngoài phạm vi kế toán, như Kho.
5. **`default_advance_account`.** A1 đang làm `book_advance_payments_in_separate_party_account` đúng như ERPNext. Đối trừ tự động dùng lại kết quả đó.
6. **Sổ bất biến.** (a) Khi bật sổ bất biến, erp2 không cho xoá hẳn dòng sổ, mà ghi lệch có ghi. ERPNext tự mâu thuẫn ở chỗ này. (b) Cho tắt sổ bất biến như ERPNext.
7. **Huỷ bản phân bổ bộ phận.** B11 thử thật trên ERPNext ở :8090 (chỉ đọc), rồi làm giống.
8. **Quyền.** Giữ như ERPNext: người dùng kế toán được tạo, sửa và xoá kỳ kế toán.
